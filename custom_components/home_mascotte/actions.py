"""What the mascot can act out, read from the commands sent to the house.

One command becomes one `Action`: which gesture to play, and how to tell that the
device really obeyed. Shutters have their own rules, in `covers.py`.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, field
import re
from typing import Any
import unicodedata

from homeassistant.components.climate import (
    ATTR_CURRENT_TEMPERATURE,
    ATTR_HVAC_ACTION,
    ATTR_HVAC_MODE,
    ATTR_HVAC_MODES,
    ATTR_PRESET_MODE,
    ATTR_TARGET_TEMP_HIGH,
    ATTR_TARGET_TEMP_LOW,
    DOMAIN as CLIMATE_DOMAIN,
    SERVICE_SET_HVAC_MODE,
    SERVICE_SET_PRESET_MODE,
    SERVICE_SET_TEMPERATURE,
    HVACAction,
    HVACMode,
)
from homeassistant.components.light import (
    ATTR_BRIGHTNESS,
    ATTR_BRIGHTNESS_PCT,
    ATTR_COLOR_NAME,
    ATTR_COLOR_TEMP_KELVIN,
    ATTR_HS_COLOR,
    ATTR_RGB_COLOR,
    ATTR_SUPPORTED_COLOR_MODES,
    ATTR_XY_COLOR,
    DOMAIN as LIGHT_DOMAIN,
    ColorMode,
)
from homeassistant.components.media_player import (
    ATTR_MEDIA_VOLUME_LEVEL,
    ATTR_MEDIA_VOLUME_MUTED,
    DOMAIN as MEDIA_DOMAIN,
    MediaPlayerDeviceClass,
    MediaPlayerState,
)
from homeassistant.components.scene import DOMAIN as SCENE_DOMAIN
from homeassistant.components.script import DOMAIN as SCRIPT_DOMAIN
from homeassistant.const import (
    ATTR_ASSUMED_STATE,
    ATTR_DEVICE_CLASS,
    ATTR_TEMPERATURE,
    SERVICE_TOGGLE,
    SERVICE_TURN_OFF,
    SERVICE_TURN_ON,
    STATE_OFF,
    STATE_ON,
    STATE_UNAVAILABLE,
    STATE_UNKNOWN,
)
from homeassistant.core import HomeAssistant, State
from homeassistant.util import color as color_util

from .const import CLIMATE_TIMEOUT, COLOR_TIMEOUT, CONFIRM_TIMEOUT, MEDIA_TIMEOUT

type Check = Callable[[State], bool]

NOWHERE = (STATE_UNAVAILABLE, STATE_UNKNOWN)
RESTING = (*NOWHERE, STATE_OFF, "standby")
HEATING = (HVACMode.HEAT, HVACMode.HEAT_COOL, HVACMode.AUTO)
WARM_PRESETS = ("comfort", "boost", "home", "activity")
COLORFUL = (
    ColorMode.HS,
    ColorMode.RGB,
    ColorMode.RGBW,
    ColorMode.RGBWW,
    ColorMode.XY,
)
NIGHT = re.compile(r"\b(nuits?|dodo|coucher|sommeil|nights?|sleep|bedtime)\b")
# Many boxes plugged to a television do not say that they are one.
TELEVISION = re.compile(r"\b(tv|tele|television|chromecast|shield)\b")


@dataclass(slots=True)
class Action:
    """A gesture to play, until one of the devices has obeyed."""

    type: str
    expected: Any  # two commands that expect the same thing are one gesture
    checks: dict[str, Check]
    on: bool = True
    timeout: float = CONFIRM_TIMEOUT
    # Some devices never answer: they are taken at their word.
    believe: bool = False
    more: dict[str, Any] = field(default_factory=dict)


def _plain(text: str) -> str:
    text = unicodedata.normalize("NFD", text.lower())
    text = "".join(c for c in text if not unicodedata.combining(c))
    return text.replace("_", " ")


def read(
    hass: HomeAssistant, domain: str, service: str, data: Mapping[str, Any]
) -> Action | None:
    """Turn a command into an action, if there is something to act out."""
    targets = data.get("entity_id") or []
    if isinstance(targets, str):
        targets = [targets]
    if domain == SCRIPT_DOMAIN and not targets:
        targets = [f"{SCRIPT_DOMAIN}.{service}"]
        service = SERVICE_TURN_ON
    # "homeassistant.turn_on" is followed by one command for each other domain.
    wanted = LIGHT_DOMAIN if domain == "homeassistant" else domain
    states = [
        state
        for entity_id in targets
        if entity_id.startswith(f"{wanted}.") and (state := hass.states.get(entity_id))
    ]
    if not states or (reader := READERS.get(wanted)) is None:
        return None
    return reader(states, service, data)


# Lights


def _asked_color(data: Mapping[str, Any]) -> tuple[int, int, int] | None:
    """Return the color of a command, however it is written."""
    if rgb := data.get(ATTR_RGB_COLOR):
        return tuple(rgb)
    if hs := data.get(ATTR_HS_COLOR):
        return color_util.color_hs_to_RGB(*hs)
    if xy := data.get(ATTR_XY_COLOR):
        return color_util.color_xy_to_RGB(*xy)
    if name := data.get(ATTR_COLOR_NAME):
        try:
            return tuple(color_util.color_name_to_rgb(name))
        except ValueError:
            return None
    if kelvin := data.get(ATTR_COLOR_TEMP_KELVIN):
        return tuple(round(c) for c in color_util.color_temperature_to_rgb(kelvin))
    return None


def _level(state: State) -> int:
    """Return the brightness of a light, from 0 to 100."""
    if state.state != STATE_ON:
        return 0
    brightness = state.attributes.get(ATTR_BRIGHTNESS)
    return 100 if brightness is None else round(brightness / 2.55)


def _modes(state: State) -> set[str]:
    return set(state.attributes.get(ATTR_SUPPORTED_COLOR_MODES) or ())


def _same_color(asked: tuple[int, int, int], shown: Any) -> bool:
    if not shown:
        return False
    hue, sat = color_util.color_RGB_to_hs(*asked)
    hue2, sat2 = color_util.color_RGB_to_hs(*shown)
    apart = abs(hue - hue2) % 360
    return abs(sat - sat2) <= 8 and (sat < 8 or min(apart, 360 - apart) <= 8)


def _light(states: list[State], service: str, data: Mapping[str, Any]) -> Action | None:
    if service == SERVICE_TOGGLE:
        service = SERVICE_TURN_OFF if states[0].state == STATE_ON else SERVICE_TURN_ON
    if service not in (SERVICE_TURN_ON, SERVICE_TURN_OFF):
        return None
    color = level = None
    if service == SERVICE_TURN_ON:
        color = _asked_color(data)
        level = data.get(ATTR_BRIGHTNESS_PCT)
        if level is None and (brightness := data.get(ATTR_BRIGHTNESS)) is not None:
            level = brightness / 2.55
        if level is not None:
            level = round(level)
            if level == 0:
                service, color = SERVICE_TURN_OFF, None

    # Home Assistant drops what a light cannot do: so does the mascot.
    kelvin = ATTR_COLOR_TEMP_KELVIN in data
    painted = [
        state
        for state in states
        if _modes(state) & {*COLORFUL, *([ColorMode.COLOR_TEMP] if kelvin else [])}
    ]
    dimmed = [
        state for state in states if _modes(state) - {ColorMode.ONOFF, ColorMode.WHITE}
    ]
    if service == SERVICE_TURN_ON and color and painted:

        def tinted(before: State) -> Check:
            shown = before.attributes.get(ATTR_RGB_COLOR)

            # Bulbs round colors their own way: any new one is an answer.
            def check(state: State) -> bool:
                now = state.attributes.get(ATTR_RGB_COLOR)
                return state.state == STATE_ON and (
                    _same_color(color, now) or (bool(shown) and now != shown)
                )

            return check

        checks = {
            state.entity_id: tinted(state)
            for state in painted
            if state.state != STATE_ON
            or not _same_color(color, state.attributes.get(ATTR_RGB_COLOR))
        }
        if checks:
            return Action(
                "paint",
                (color, level),
                checks,
                timeout=COLOR_TIMEOUT,
                more={"color": list(color)},
            )
    if service == SERVICE_TURN_ON and level is not None and dimmed:
        lit = [state for state in dimmed if state.state == STATE_ON]
        checks = {
            state.entity_id: lambda new: (
                new.state == STATE_ON and abs(_level(new) - level) <= 3
            )
            for state in lit
            if abs(_level(state) - level) > 3
        }
        if checks:
            now = sum(map(_level, lit)) / len(lit)
            return Action("dim", level, checks, level > now, COLOR_TIMEOUT)

    expected = STATE_ON if service == SERVICE_TURN_ON else STATE_OFF
    checks = {
        state.entity_id: lambda new: new.state == expected
        for state in states
        if state.state != expected
    }
    if not checks:
        return None
    return Action("cord", expected, checks, expected == STATE_ON)


def lamp(states: Iterable[State]) -> dict[str, Any]:
    """Sum up the lights of an area as the one lamp of the room."""
    lit = [state for state in states if state.state == STATE_ON]
    if not lit:
        return {"level": 0, "color": None}
    colors = [rgb for state in lit if (rgb := state.attributes.get(ATTR_RGB_COLOR))]
    return {
        "level": round(sum(map(_level, lit)) / len(lit)),
        "color": [round(sum(part) / len(colors)) for part in zip(*colors, strict=True)]
        if colors
        else None,
    }


# Heating


def _heats(state: State) -> bool:
    """Tell a heater from what only cools the air."""
    modes = state.attributes.get(ATTR_HVAC_MODES) or ()
    return any(mode in HEATING for mode in modes)


def _climate(
    states: list[State], service: str, data: Mapping[str, Any]
) -> Action | None:
    cold = (HVACMode.COOL, HVACMode.DRY, HVACMode.FAN_ONLY)
    states = [state for state in states if _heats(state) and state.state not in cold]
    if not states:
        return None
    first = states[0]
    if service == SERVICE_SET_TEMPERATURE:
        key = next(
            (
                key
                for key in (
                    ATTR_TEMPERATURE,
                    ATTR_TARGET_TEMP_LOW,
                    ATTR_TARGET_TEMP_HIGH,
                )
                if data.get(key) is not None
            ),
            None,
        )
        if key is None:
            return None
        expected = float(data[key])
        before = first.attributes.get(key)
        if before is None:
            before = first.attributes.get(ATTR_CURRENT_TEMPERATURE)
        on = before is None or expected > before

        # Some thermostats only move by whole or half degrees.
        def check(state: State) -> bool:
            now = state.attributes.get(key)
            return now is not None and abs(now - expected) <= 0.5 and now != before

    elif service == SERVICE_SET_HVAC_MODE:
        expected = data.get(ATTR_HVAC_MODE)
        if expected not in (*HEATING, HVACMode.OFF):
            return None
        on = expected != HVACMode.OFF

        def check(state: State) -> bool:
            return state.state == expected

    elif service == SERVICE_SET_PRESET_MODE:
        expected = data.get(ATTR_PRESET_MODE)
        on = expected in WARM_PRESETS

        def check(state: State) -> bool:
            return state.attributes.get(ATTR_PRESET_MODE) == expected

    elif service in (SERVICE_TURN_ON, SERVICE_TURN_OFF):
        expected = service
        on = service == SERVICE_TURN_ON

        def check(state: State) -> bool:
            return state.state not in NOWHERE and (state.state != HVACMode.OFF) == on

    else:
        return None
    if service == SERVICE_SET_TEMPERATURE:
        waiting = [s for s in states if s.attributes.get(key) != expected]
    else:
        waiting = [s for s in states if not check(s)]
    if not waiting:
        return None
    return Action(
        "stove",
        expected,
        {state.entity_id: check for state in waiting},
        on,
        CLIMATE_TIMEOUT,
    )


def stove(states: Iterable[State]) -> dict[str, Any] | None:
    """Sum up the heaters of an area as one stove: its fire, from 0 to 100."""
    heaters = [state for state in states if _heats(state)]
    if not heaters:
        return None
    return {"fire": max(map(_fire, heaters))}


def _fire(state: State) -> int:
    if state.state in RESTING:
        return 0
    action = state.attributes.get(ATTR_HVAC_ACTION)
    if action in (HVACAction.HEATING, HVACAction.PREHEATING):
        return 100
    if action in (HVACAction.COOLING, HVACAction.DRYING, HVACAction.OFF):
        return 0
    if action is None and state.state in HEATING:
        target = state.attributes.get(ATTR_TEMPERATURE)
        now = state.attributes.get(ATTR_CURRENT_TEMPERATURE)
        if target is not None and now is not None and target > now:
            return 100
    return 25 if state.state in HEATING else 0


# Music and television


def _is_tv(state: State) -> bool:
    kind = state.attributes.get(ATTR_DEVICE_CLASS)
    return kind == MediaPlayerDeviceClass.TV or (
        kind is None and bool(TELEVISION.search(_plain(state.name)))
    )


def _playing(state: State) -> bool:
    return state.state in (MediaPlayerState.PLAYING, MediaPlayerState.BUFFERING)


def _awake(state: State) -> bool:
    return state.state not in RESTING


# What each command does, and whether it adds or removes something.
MEDIA = {
    "media_play": ("play", True),
    "play_media": ("play", True),
    "media_pause": ("pause", False),
    "media_stop": ("pause", False),
    "media_next_track": ("next", True),
    "media_previous_track": ("previous", False),
    "volume_up": ("louder", True),
    "volume_down": ("softer", False),
    "volume_set": ("volume", True),
    "volume_mute": ("volume", False),
    "select_source": ("source", True),
    "turn_on": ("power", True),
    "turn_off": ("power", False),
}


def _media(states: list[State], service: str, data: Mapping[str, Any]) -> Action | None:
    first = states[0]
    if service == "media_play_pause":
        service = "media_pause" if _playing(first) else "media_play"
    elif service == SERVICE_TOGGLE:
        service = "turn_off" if _awake(first) else "turn_on"
    if service not in MEDIA:
        return None
    act, on = MEDIA[service]
    if service == "volume_set":
        asked = data.get(ATTR_MEDIA_VOLUME_LEVEL, 0)
        on = asked > (first.attributes.get(ATTR_MEDIA_VOLUME_LEVEL) or 0)
        act = "louder" if on else "softer"
    elif service == "volume_mute":
        on = not data.get(ATTR_MEDIA_VOLUME_MUTED, True)
        act = "louder" if on else "softer"

    def expect(before: State) -> Check:
        if service in ("media_play", "media_pause", "media_stop"):
            return lambda new: new.state not in NOWHERE and _playing(new) == on
        if act == "power":
            return lambda new: new.state not in NOWHERE and _awake(new) == on
        # A new song or a new volume: whatever changed is the answer.
        return lambda new: (
            new.state not in NOWHERE
            and (new.state, new.attributes) != (before.state, before.attributes)
        )

    checks = {state.entity_id: expect(state) for state in states}
    if service in ("media_play", "media_pause", "media_stop") or act == "power":
        checks = {
            state.entity_id: checks[state.entity_id]
            for state in states
            if state.attributes.get(ATTR_ASSUMED_STATE)
            or not checks[state.entity_id](state)
        }
    if not checks:
        return None
    return Action(
        "remote" if _is_tv(first) else "music",
        (service, data.get(ATTR_MEDIA_VOLUME_LEVEL)),
        checks,
        on,
        MEDIA_TIMEOUT,
        # Already at full volume, or an infrared remote: nothing will change.
        believe=act not in ("play", "pause", "power")
        or all(state.attributes.get(ATTR_ASSUMED_STATE) for state in states),
        more={"act": act},
    )


def players(states: Iterable[State]) -> tuple[dict | None, dict | None]:
    """Sum up the players of an area as one radio and one television."""
    states = list(states)
    televisions = [state for state in states if _is_tv(state)]
    speakers = [state for state in states if not _is_tv(state)]
    return (
        {"playing": any(map(_playing, speakers))} if speakers else None,
        {"on": any(map(_awake, televisions))} if televisions else None,
    )


# Scenes and scripts


def _scene(
    states: list[State], service: str, _data: Mapping[str, Any]
) -> Action | None:
    if service != SERVICE_TURN_ON:
        return None
    night = any(NIGHT.search(_plain(f"{s.name} {s.entity_id}")) for s in states)

    def expect(before: State) -> Check:
        return lambda new: new.last_updated != before.last_updated

    return Action(
        "scene",
        tuple(state.entity_id for state in states),
        {state.entity_id: expect(state) for state in states},
        not night,
        believe=True,
        more={"night": night, "rooms": []},
    )


READERS: dict[str, Callable[..., Action | None]] = {
    LIGHT_DOMAIN: _light,
    CLIMATE_DOMAIN: _climate,
    MEDIA_DOMAIN: _media,
    SCENE_DOMAIN: _scene,
    SCRIPT_DOMAIN: _scene,
}
