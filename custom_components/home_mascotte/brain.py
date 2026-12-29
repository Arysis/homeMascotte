"""The brain: where the mascot is, its mood, and the gesture it plays.

Screens never decide anything. They receive a numbered scene and play it.
"""

from __future__ import annotations

from collections.abc import AsyncIterable, Callable
from dataclasses import dataclass, field
import logging
from pathlib import Path
import random
from time import monotonic
from typing import TYPE_CHECKING, Any

from homeassistant.components import conversation
from homeassistant.components.light import DOMAIN as LIGHT_DOMAIN
from homeassistant.components.weather import DOMAIN as WEATHER_DOMAIN
from homeassistant.const import (
    ATTR_DOMAIN,
    ATTR_ENTITY_ID,
    ATTR_SERVICE,
    ATTR_SERVICE_DATA,
    EVENT_CALL_SERVICE,
    EVENT_STATE_CHANGED,
    STATE_OFF,
    STATE_ON,
    STATE_UNAVAILABLE,
    STATE_UNKNOWN,
)
from homeassistant.core import Context, Event, HomeAssistant, callback
from homeassistant.helpers import (
    area_registry as ar,
    device_registry as dr,
    entity_registry as er,
)
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.storage import Store

from . import catalog, voice as voices
from .const import (
    CONFIRM_TIMEOUT,
    DOMAIN,
    LOST_DELAY,
    SIGNAL_SCENE,
    SLEEP_AFTER,
    VERSION,
    WANDER_DELAY,
    WANDER_QUIET,
    Mood,
    Step,
)

if TYPE_CHECKING:
    from . import MascotteConfigEntry

# Not part of the documented developer API: the mascot must keep working,
# with fewer moods, if Home Assistant moves them.
try:
    from homeassistant.components.conversation.chat_log import (
        async_subscribe_chat_logs,
        current_chat_log,
    )
except ImportError:
    async_subscribe_chat_logs = None
    current_chat_log = None

_LOGGER = logging.getLogger(__name__)

SUN = "sun.sun"
EXPECTED = {"turn_on": STATE_ON, "turn_off": STATE_OFF}


@dataclass(slots=True, eq=False)
class Screen:
    """One display: a card or the full page, attached to an area."""

    area_id: str | None
    send: Callable[[dict[str, Any]], None]


@dataclass(slots=True)
class Gesture:
    """The cord being pulled."""

    id: int
    expected: str
    step: Step = Step.GRAB
    entities: set[str] = field(default_factory=set)

    def as_dict(self) -> dict[str, Any]:
        """Return the gesture for the screens."""
        return {
            "id": self.id,
            "type": "cord",
            "step": self.step,
            "on": self.expected == STATE_ON,
        }


class Brain:
    """Hold the single position of the mascot and tell the screens what to play."""

    def __init__(self, hass: HomeAssistant, entry: MascotteConfigEntry) -> None:
        """Prepare the brain."""
        self.hass = hass
        self.entry = entry
        self.mood = Mood.IDLE
        self.text: str | None = None
        self.problem: str | None = None
        self.speech: dict[str, Any] | None = None
        self.voice: dict[str, str] = {}
        self.gesture: Gesture | None = None
        self.area_id: str | None = None
        self.mascot = catalog.DEFAULT_MASCOT
        self.rooms: dict[str, str] = {}
        self.wander = True
        self.weather = ""
        self.models: dict[str, dict[str, catalog.Model]] = {}
        self._number = 0
        self._from: str | None = None
        self._rush = False
        self._last_attention = monotonic()
        self._gesture_number = 0
        self._speech_number = 0
        self._heard: str | None = None
        self._screens: list[Screen] = []
        self._own_contexts: set[str] = set()
        self._decor: dict[str, dict[str, bool]] = {}
        self._outside: dict[str, Any] = {}
        self._lights: dict[str, set[str]] | None = None
        self._unsub: list[Callable[[], None]] = []
        self._cancel_rest: Callable[[], None] | None = None
        self._cancel_confirm: Callable[[], None] | None = None
        self._cancel_life: Callable[[], None] | None = None
        self._cancel_lost: Callable[[], None] | None = None
        self._store: Store[dict[str, Any]] = Store(hass, 1, DOMAIN)

    # Life cycle

    async def async_start(self) -> None:
        """Load the choices and start following the house."""
        await self.async_reload_models()
        saved = await self._store.async_load() or {}
        self.mascot = saved.get("mascot", self.mascot)
        self.rooms = saved.get("rooms", {})
        self.wander = saved.get("wander", True)
        self.weather = saved.get("weather", "")
        self.voice = saved.get("voice", {})
        self.area_id = saved.get("area_id")
        if self.area_id not in self.areas:
            self.area_id = next(iter(self.areas), None)

        bus = self.hass.bus
        self._unsub = [
            bus.async_listen(EVENT_CALL_SERVICE, self._on_service),
            bus.async_listen(EVENT_STATE_CHANGED, self._on_state),
            bus.async_listen(er.EVENT_ENTITY_REGISTRY_UPDATED, self._on_registry),
            bus.async_listen(dr.EVENT_DEVICE_REGISTRY_UPDATED, self._on_registry),
            bus.async_listen(ar.EVENT_AREA_REGISTRY_UPDATED, self._on_registry),
        ]
        if async_subscribe_chat_logs is not None:
            self._unsub.append(async_subscribe_chat_logs(self.hass, self._on_chat))
        self._decor = self._read_decor()
        self._outside = self._read_outside()
        self._plan_life()

    @callback
    def async_stop(self) -> None:
        """Stop following the house."""
        for unsub in self._unsub:
            unsub()
        self._unsub.clear()
        self._cancel_timer("_cancel_rest")
        self._cancel_timer("_cancel_confirm")
        self._cancel_timer("_cancel_life")
        self._cancel_timer("_cancel_lost")
        # The screens subscribe again, to the brain that comes next.
        for screen in self._screens:
            screen.send({"type": "stopped"})
        self._screens.clear()

    async def async_reload_models(self) -> None:
        """Read the models again, to pick up files added by the user."""
        folder = Path(self.hass.config.path(DOMAIN))
        self.models = await self.hass.async_add_executor_job(catalog.load, folder)

    @callback
    def _save(self) -> None:
        self._store.async_delay_save(
            lambda: {
                "mascot": self.mascot,
                "rooms": self.rooms,
                "area_id": self.area_id,
                "wander": self.wander,
                "weather": self.weather,
                "voice": self.voice,
            },
            1,
        )

    # What the screens see

    @property
    def areas(self) -> dict[str, str]:
        """Return the areas of the house, id to name."""
        return {
            area.id: area.name for area in ar.async_get(self.hass).async_list_areas()
        }

    @callback
    def scene(self) -> dict[str, Any]:
        """Return what the mascot is playing now."""
        return {
            "n": self._number,
            "area_id": self.area_id,
            "from": self._from,
            "rush": self._rush,
            "mood": self.mood,
            "text": self.text,
            "problem": self.problem,
            "speech": self.speech,
            "gesture": self.gesture.as_dict() if self.gesture else None,
        }

    def _room_model(self, area_id: str, name: str) -> catalog.Model:
        rooms = self.models["rooms"]
        return rooms.get(self.rooms.get(area_id, "")) or rooms[catalog.room_for(name)]

    @callback
    def snapshot(self) -> dict[str, Any]:
        """Return everything a screen needs to start."""
        mascots = self.models["mascots"]
        return {
            "type": "snapshot",
            "version": VERSION,
            "scene": self.scene(),
            "decor": self._decor,
            "outside": self._outside,
            "weather": self.weather,
            "weathers": [
                {"id": state.entity_id, "name": state.name}
                for state in self.hass.states.async_all(WEATHER_DOMAIN)
            ],
            "wander": self.wander,
            "voice": self.voice,
            "mascot": (
                mascots.get(self.mascot) or mascots[catalog.DEFAULT_MASCOT]
            ).as_dict(),
            "areas": [
                {
                    "id": area_id,
                    "name": name,
                    "room": self._room_model(area_id, name).as_dict(),
                    "custom": area_id in self.rooms,
                }
                for area_id, name in self.areas.items()
            ],
            "mascots": [model.as_dict() for model in mascots.values()],
            "rooms": [model.as_dict() for model in self.models["rooms"].values()],
        }

    @callback
    def add_screen(self, screen: Screen) -> Callable[[], None]:
        """Attach a screen and send it the whole situation."""
        self._screens.append(screen)
        if screen.area_id in self.areas and not any(
            other.area_id == self.area_id for other in self._screens
        ):
            # Nobody could see the mascot: it shows up where someone is looking.
            self._move(screen.area_id)
            self._send_scene()
        self._send(screen, self.snapshot())

        @callback
        def remove() -> None:
            if screen not in self._screens:
                return
            self._screens.remove(screen)
            if self.area_id not in self._watched_areas():
                self._cancel_timer("_cancel_lost")
                self._cancel_lost = async_call_later(
                    self.hass, LOST_DELAY, self._on_lost
                )
            for other in self._screens:
                if other.area_id == screen.area_id:
                    self._send(other, {"type": "scene", "scene": self.scene()})

        return remove

    @callback
    def _send(self, screen: Screen, message: dict[str, Any]) -> None:
        # Two screens in one area: only the first one gets the mascot.
        main = next((s for s in self._screens if s.area_id == screen.area_id), None)
        screen.send({**message, "main": main is screen})

    @callback
    def _broadcast(self, message: dict[str, Any]) -> None:
        for screen in list(self._screens):
            self._send(screen, message)

    @callback
    def _send_scene(self) -> None:
        self._number += 1
        self._broadcast({"type": "scene", "scene": self.scene()})
        async_dispatcher_send(self.hass, SIGNAL_SCENE)

    # Orders from people

    async def async_ask(self, text: str, area_id: str | None, context: Context) -> str:
        """Pass a request on to Assist, as said from an area."""
        self._last_attention = monotonic()
        device_id = None
        if area_id in self.areas:
            self._move(area_id, rush=True)
            device_id = self._screen_device(area_id)
        self._set_mood(Mood.LISTEN)
        self._own_contexts.add(context.id)
        try:
            result = await conversation.async_converse(
                self.hass,
                text,
                conversation_id=None,
                context=context,
                language=self.hass.config.language,
                agent_id=self._agent_id(),
                device_id=device_id,
            )
        except Exception:
            self._set_mood(Mood.DOUBT)
            self._rest_after(4)
            raise
        finally:
            self._own_contexts.discard(context.id)
        speech = result.response.speech.get("plain", {}).get("speech", "")
        self._talk(speech, aloud=True)
        return speech

    async def async_listen(
        self,
        stream: AsyncIterable[bytes],
        area_id: str,
        context: Context,
        *,
        wake: bool,
        conversation_id: str | None = None,
        on_event: Callable[[str], None],
    ) -> dict[str, Any]:
        """Hear a request in an area, after the wake word or right away."""
        attentive = False
        result: dict[str, Any] = {"error": None, "again": False}

        @callback
        def attend() -> None:
            nonlocal attentive
            attentive = True
            self._last_attention = monotonic()
            self._move(area_id, rush=True)
            self._set_mood(Mood.LISTEN)
            on_event("listening")

        @callback
        def follow(event: str, data: dict[str, Any]) -> None:
            if (
                event == "wake_word-end"
                and data.get("wake_word_output")
                or event == "stt-start"
                and not attentive
            ):
                attend()
            elif event == "stt-vad-end":
                on_event("heard")
                self._set_mood(Mood.THINK)
            elif event == "stt-end":
                on_event("heard")
                self._heard = data["stt_output"]["text"]
                self._set_mood(Mood.THINK, self._heard)
            elif event == "intent-end":
                output = data["intent_output"]
                result["again"] = output.get("continue_conversation", False)
                result["conversation_id"] = output.get("conversation_id")
                speech = output["response"].get("speech", {})
                self._heard = None
                self._talk(speech.get("plain", {}).get("speech", ""), aloud=True)
            elif event == "error":
                result["error"] = voices.ERRORS.get(data.get("code", ""), "failed")

        self._own_contexts.add(context.id)
        finished = False
        try:
            await voices.async_run(
                self.hass,
                stream,
                follow,
                wake=wake,
                context=context,
                conversation_id=conversation_id,
                device_id=self._screen_device(area_id),
            )
            finished = True
        finally:
            self._own_contexts.discard(context.id)
            self._heard = None
            if not finished and attentive and self.mood in (Mood.LISTEN, Mood.THINK):
                self._set_mood(Mood.IDLE)
        if result["error"] and attentive:
            self._set_mood(Mood.DOUBT, problem=result["error"])
            self._rest_after(4)
        return result

    @callback
    def async_spoken(self, speech_id: int) -> None:
        """The screen has finished saying a text."""
        if not self.speech or self.speech["id"] != speech_id:
            return
        self.speech = None
        self._last_attention = monotonic()
        # While a device has not confirmed yet, the confirmation decides what follows.
        if self.mood is Mood.TALK and self._cancel_confirm is None:
            self._rest_after(1.5)

    def _agent_id(self) -> str | None:
        """Return the agent of the preferred Assist pipeline."""
        pipeline = voices.async_pipeline(self.hass)
        return pipeline.conversation_engine if pipeline else None

    def _screen_device(self, area_id: str) -> str:
        """Return the device that stands for the mascot in an area.

        Assist uses its area to understand "turn on the light".
        """
        registry = dr.async_get(self.hass)
        device = registry.async_get_or_create(
            config_entry_id=self.entry.entry_id,
            identifiers={(DOMAIN, area_id)},
            name=f"Mascotte {self.areas[area_id]}",
            entry_type=dr.DeviceEntryType.SERVICE,
        )
        if device.area_id != area_id:
            registry.async_update_device(device.id, area_id=area_id)
        return device.id

    @callback
    def async_call(self, area_id: str) -> None:
        """Bring the mascot to an area."""
        if area_id not in self.areas:
            raise ValueError(f"Unknown area {area_id}")
        self._last_attention = monotonic()
        moved = self._move(area_id, rush=True)
        if self.mood is Mood.SLEEP:
            self._set_mood(Mood.IDLE)
        elif moved:
            self._send_scene()

    @callback
    def async_set_wander(self, wander: bool) -> None:
        """Let the mascot walk around the house, or keep it where it is."""
        self.wander = wander
        self._save()
        self._broadcast(self.snapshot())
        async_dispatcher_send(self.hass, SIGNAL_SCENE)

    @callback
    def async_set_weather(self, entity_id: str) -> None:
        """Choose the weather seen through the windows ("" goes back to auto)."""
        if entity_id and not entity_id.startswith(f"{WEATHER_DOMAIN}."):
            raise ValueError(f"Not a weather entity: {entity_id}")
        self.weather = entity_id
        self._save()
        self._outside = self._read_outside()
        self._broadcast(self.snapshot())

    @callback
    def async_set_voice(self, voice: dict[str, str], sample: str = "") -> None:
        """Choose the voice ({} is the one of Assist), and let it be heard."""
        voices.async_validate(self.hass, voice)
        self.voice = voice
        self._save()
        self._broadcast(self.snapshot())
        if sample:
            self._last_attention = monotonic()
            self._talk(sample, aloud=True)

    @callback
    def async_choose(
        self, mascot: str | None, area_id: str | None, room: str | None
    ) -> None:
        """Change the mascot, or the room model of an area ("" goes back to auto)."""
        if mascot is not None:
            if mascot not in self.models["mascots"]:
                raise ValueError(f"Unknown mascot {mascot}")
            self.mascot = mascot
        if area_id is not None and room is not None:
            if area_id not in self.areas:
                raise ValueError(f"Unknown area {area_id}")
            if not room:
                self.rooms.pop(area_id, None)
            elif room in self.models["rooms"]:
                self.rooms[area_id] = room
            else:
                raise ValueError(f"Unknown room {room}")
        self._save()
        self._broadcast(self.snapshot())

    # Moods

    @callback
    def _move(self, area_id: str, *, rush: bool = False) -> bool:
        if area_id == self.area_id:
            return False
        self._from = self.area_id
        self._rush = rush
        self.area_id = area_id
        self._save()
        return True

    @callback
    def _cancel_timer(self, name: str) -> None:
        if cancel := getattr(self, name):
            cancel()
            setattr(self, name, None)

    @callback
    def _set_mood(
        self,
        mood: Mood,
        text: str | None = None,
        *,
        problem: str | None = None,
        speech: dict[str, Any] | None = None,
    ) -> None:
        self._cancel_timer("_cancel_rest")
        self.mood = mood
        self.text = text
        self.problem = problem
        # Any other mood cuts the speech short.
        self.speech = speech
        self._send_scene()

    @callback
    def _rest_after(self, seconds: float) -> None:
        @callback
        def rest(_now: Any) -> None:
            self._cancel_rest = None
            self.gesture = None
            self._set_mood(Mood.IDLE)

        self._cancel_timer("_cancel_rest")
        self._cancel_rest = async_call_later(self.hass, seconds, rest)

    @callback
    def _talk(self, text: str, *, aloud: bool = False) -> None:
        speech = None
        if aloud and (url := voices.async_speech(self.hass, text, self.voice)):
            self._speech_number += 1
            speech = {"id": self._speech_number, "url": url}
        self._set_mood(Mood.TALK, text, speech=speech)
        # While a light has not confirmed yet, the confirmation decides what follows.
        if self._cancel_confirm is None:
            self._rest_after(self._talk_time())

    def _talk_time(self) -> float:
        """Return how long the text stays, in seconds."""
        seconds = max(3.0, len(self.text or "") / 13)
        # Aloud, the screen tells when it is over: this is only for lost screens.
        return seconds * 2 + 10 if self.speech else seconds

    @callback
    def _on_chat(self, _conversation_id: str, event: str, data: dict[str, Any]) -> None:
        """Follow any Assist conversation, whichever agent answers."""
        if event in ("created", "updated"):
            # Some versions add the request before announcing the conversation.
            content = (data.get("chat_log", {}).get("content") or [{}])[-1]
            if content.get("role") == "user" and self.mood is not Mood.THINK:
                self._set_mood(Mood.THINK, self._heard)
            return
        if event != "content_added":
            return
        content = data.get("content", {})
        if content.get("role") == "user":
            self._set_mood(Mood.THINK, self._heard)
        elif (
            content.get("role") == "assistant"
            and content.get("content")
            and not content.get("tool_calls")
        ):
            self._talk(content["content"])

    # Its own life

    def _watched_areas(self) -> set[str]:
        """Return the areas where a screen is showing."""
        return {s.area_id for s in self._screens if s.area_id in self.areas}

    @callback
    def _plan_life(self) -> None:
        self._cancel_timer("_cancel_life")
        self._cancel_life = async_call_later(
            self.hass, random.uniform(*WANDER_DELAY), self._on_life
        )

    @callback
    def _on_life(self, _now: Any) -> None:
        """Take a walk, fall asleep, or simply stay."""
        self._cancel_life = None
        self._plan_life()
        if self.mood is not Mood.IDLE or self.gesture:
            return
        alone = monotonic() - self._last_attention
        here = self._decor.get(self.area_id or "", {})
        if alone > SLEEP_AFTER and here.get("night") and not here.get("light"):
            self._set_mood(Mood.SLEEP)
            return
        others = sorted(self._watched_areas() - {self.area_id})
        if not self.wander or not others or alone < WANDER_QUIET:
            return
        # Rooms with the light on are where people are likely to be.
        weights = [3 if self._decor[a]["light"] else 1 for a in others]
        self._move(random.choices(others, weights)[0])
        self._send_scene()

    @callback
    def _on_lost(self, _now: Any) -> None:
        """Its screen was closed: join one that is still showing."""
        self._cancel_lost = None
        watched = self._watched_areas()
        if watched and self.area_id not in watched:
            self._move(min(watched))
            self._send_scene()

    # Lights

    def _asked_to_assist(self, event: Event) -> bool:
        """Tell a request made to Assist from an automation or a wall switch."""
        if event.context.id in self._own_contexts:
            return True
        # Listeners run inside the task that calls the service.
        return current_chat_log is not None and current_chat_log.get() is not None

    @callback
    def _on_service(self, event: Event) -> None:
        """Grab the cord as soon as Assist acts on a light."""
        if event.data[ATTR_DOMAIN] not in (LIGHT_DOMAIN, "homeassistant"):
            return
        expected = EXPECTED.get(event.data[ATTR_SERVICE])
        if expected is None or not self._asked_to_assist(event):
            return
        targets = event.data[ATTR_SERVICE_DATA].get(ATTR_ENTITY_ID) or []
        if isinstance(targets, str):
            targets = [targets]
        waiting = {
            entity_id
            for entity_id in targets
            if entity_id.startswith(f"{LIGHT_DOMAIN}.")
            and (state := self.hass.states.get(entity_id))
            and state.state != expected
        }
        if not waiting:
            return
        current = self.gesture
        if current and current.expected == expected and self._cancel_confirm:
            current.entities |= waiting
            return
        self._gesture_number += 1
        self.gesture = Gesture(self._gesture_number, expected, entities=waiting)
        self._cancel_timer("_cancel_confirm")
        self._cancel_confirm = async_call_later(
            self.hass, CONFIRM_TIMEOUT, self._on_timeout
        )
        self._set_mood(Mood.ACT, self.text)

    @callback
    def _on_state(self, event: Event) -> None:
        """Pull the cord when a light really changed, and keep the decor true."""
        entity_id: str = event.data[ATTR_ENTITY_ID]
        if entity_id == SUN or entity_id.startswith(f"{WEATHER_DOMAIN}."):
            self._refresh_outside()
        if entity_id != SUN and not entity_id.startswith(f"{LIGHT_DOMAIN}."):
            return
        new = event.data["new_state"]
        gesture = self.gesture
        if (
            gesture
            and gesture.step is Step.GRAB
            and entity_id in gesture.entities
            and new
            and new.state == gesture.expected
        ):
            self._cancel_timer("_cancel_confirm")
            gesture.step = Step.PULL
            self._send_scene()
            self._rest_after(self._talk_time())
        self._refresh_decor()

    @callback
    def _on_timeout(self, _now: Any) -> None:
        """No light answered: the cord stays in the mascot's hand."""
        self._cancel_confirm = None
        if self.gesture:
            _LOGGER.debug("No confirmation from %s", self.gesture.entities)
            self.gesture.step = Step.FAIL
            self._set_mood(Mood.DOUBT)
            self._rest_after(5)

    # Decor

    @callback
    def _on_registry(self, event: Event) -> None:
        self._lights = None
        self._refresh_decor()
        if event.event_type == ar.EVENT_AREA_REGISTRY_UPDATED:
            if self.area_id not in self.areas:
                self.area_id = next(iter(self.areas), None)
            self._broadcast(self.snapshot())

    def _lights_by_area(self) -> dict[str, set[str]]:
        if self._lights is None:
            lights: dict[str, set[str]] = {}
            devices = dr.async_get(self.hass)
            for entry in er.async_get(self.hass).entities.values():
                if entry.domain != LIGHT_DOMAIN or entry.disabled_by or entry.hidden_by:
                    continue
                area_id = entry.area_id
                if not area_id and entry.device_id:
                    device = devices.async_get(entry.device_id)
                    area_id = device.area_id if device else None
                if area_id:
                    lights.setdefault(area_id, set()).add(entry.entity_id)
            self._lights = lights
        return self._lights

    def _read_decor(self) -> dict[str, dict[str, bool]]:
        states = self.hass.states
        night = states.is_state(SUN, "below_horizon")
        lights = self._lights_by_area()
        return {
            area_id: {
                "light": any(
                    states.is_state(entity_id, STATE_ON)
                    for entity_id in lights.get(area_id, ())
                ),
                "night": night,
            }
            for area_id in self.areas
        }

    def _read_outside(self) -> dict[str, Any]:
        """Return the real sun and weather of the house, for the windows."""
        states = self.hass.states
        sun = states.get(SUN)
        attributes = sun.attributes if sun else {}
        condition = None
        chosen = states.get(self.weather) if self.weather else None
        for state in (chosen, *states.async_all(WEATHER_DOMAIN)):
            if state and state.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                condition = state.state
                break
        return {
            "elevation": attributes.get("elevation"),
            "azimuth": attributes.get("azimuth"),
            "weather": condition,
        }

    @callback
    def _refresh_outside(self) -> None:
        outside = self._read_outside()
        if outside != self._outside:
            self._outside = outside
            self._broadcast({"type": "outside", "outside": outside})

    @callback
    def _refresh_decor(self) -> None:
        decor = self._read_decor()
        if decor != self._decor:
            self._decor = decor
            self._broadcast({"type": "decor", "decor": decor})
            here = decor.get(self.area_id or "", {})
            if self.mood is Mood.SLEEP and (here.get("light") or not here.get("night")):
                self._last_attention = monotonic()
                self._set_mood(Mood.IDLE)
