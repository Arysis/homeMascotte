"""The brain, seen from a screen."""

from datetime import timedelta

from homeassistant.components import conversation
from homeassistant.core import Context
from homeassistant.helpers import area_registry as ar, entity_registry as er
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
)

from custom_components.home_mascotte.catalog import room_for
from custom_components.home_mascotte.const import DOMAIN

LAMP = "light.lampe"


@pytest.fixture
async def house(hass):
    """Two rooms, and one lamp in the living room."""
    hass.config.language = "fr"
    assert await async_setup_component(hass, "homeassistant", {})
    assert await async_setup_component(
        hass, "input_boolean", {"input_boolean": {"l": None}}
    )

    def template(turn_on):
        return {
            "template": {
                "light": {
                    "name": "Lampe",
                    "unique_id": "lampe",
                    "state": "{{ is_state('input_boolean.l', 'on') }}",
                    "turn_on": turn_on,
                    "turn_off": {
                        "action": "input_boolean.turn_off",
                        "target": {"entity_id": "input_boolean.l"},
                    },
                }
            }
        }

    async def build(broken=False):
        action = (
            {"event": "nothing"}
            if broken
            else {
                "action": "input_boolean.turn_on",
                "target": {"entity_id": "input_boolean.l"},
            }
        )
        assert await async_setup_component(hass, "template", template(action))
        await hass.async_block_till_done()
        areas = ar.async_get(hass)
        salon = areas.async_create("Salon")
        chambre = areas.async_create("Chambre")
        er.async_get(hass).async_update_entity(LAMP, area_id=salon.id)
        from homeassistant.components.homeassistant.exposed_entities import (
            async_expose_entity,
        )

        async_expose_entity(hass, "conversation", LAMP, True)
        entry = MockConfigEntry(domain=DOMAIN)
        entry.add_to_hass(hass)
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        return salon.id, chambre.id

    return build


class Watcher:
    """A screen that remembers what it was told."""

    def __init__(self, client):
        self.client = client
        self.id = 0

    async def call(self, **msg):
        """Send a command and collect events until its result."""
        self.id += 1
        await self.client.send_json({"id": self.id, **msg})
        seen = []
        while True:
            got = await self.client.receive_json()
            if got["type"] == "result":
                return got, seen
            seen.append(got["event"])

    async def event(self):
        return (await self.client.receive_json())["event"]


@pytest.fixture
async def screen(hass, hass_ws_client):
    async def attach(area_id):
        watcher = Watcher(await hass_ws_client(hass))
        result, _ = await watcher.call(type=f"{DOMAIN}/subscribe", area_id=area_id)
        assert result["success"]
        return watcher, await watcher.event()

    return attach


def steps(events):
    return [
        e["scene"]["gesture"]["step"]
        for e in events
        if e["type"] == "scene" and e["scene"]["gesture"]
    ]


async def test_pulls_the_cord_after_the_light_changed(hass, house, screen):
    """Asked from the living room, "allume la lumière" means its lamp."""
    salon, _ = await house()
    watcher, first = await screen(salon)
    assert first["type"] == "snapshot"
    assert first["scene"]["area_id"] == salon
    assert first["main"]

    result, events = await watcher.call(
        type=f"{DOMAIN}/ask", text="allume la lumière", area_id=salon
    )
    assert result["success"], result
    assert hass.states.get(LAMP).state == "on"
    assert steps(events)[0] == "grab"
    assert "pull" in steps(events)
    moods = [e["scene"]["mood"] for e in events if e["type"] == "scene"]
    assert moods[:3] == ["listen", "think", "act"]
    assert moods[-1] == "talk"
    # The cord is grabbed before the decor lights up.
    kinds = [
        "decor" if e["type"] == "decor" else (e["scene"]["gesture"] or {}).get("step")
        for e in events
    ]
    assert kinds.index("grab") < kinds.index("decor")
    numbers = [e["scene"]["n"] for e in events if e["type"] == "scene"]
    assert numbers == sorted(set(numbers))


async def test_cord_breaks_when_the_light_stays_off(hass, house, screen):
    """Assist says yes, the lamp does nothing: the mascot must not celebrate."""
    salon, _ = await house(broken=True)
    watcher, _ = await screen(salon)
    _, events = await watcher.call(
        type=f"{DOMAIN}/ask", text="allume la lumière", area_id=salon
    )
    assert "pull" not in steps(events)
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=3.5))
    await hass.async_block_till_done()
    event = await watcher.event()
    assert event["scene"]["gesture"]["step"] == "fail"
    assert event["scene"]["mood"] == "doubt"


async def test_any_assist_dialog_counts_but_not_a_switch(hass, house, screen):
    """The gesture follows Assist, not automations or wall switches."""
    salon, _ = await house()
    watcher, _ = await screen(salon)
    await hass.services.async_call(
        "light", "turn_on", {"entity_id": LAMP}, blocking=True
    )
    await hass.async_block_till_done()
    event = await watcher.event()
    assert event["type"] == "decor"
    assert event["decor"][salon]["light"]

    await conversation.async_converse(
        hass, "éteins la lampe", None, Context(), language="fr"
    )
    await hass.async_block_till_done()
    _, events = await watcher.call(type=f"{DOMAIN}/call", area_id=salon)
    assert "pull" in steps(events)


async def test_only_one_mascot(hass, house, screen):
    """One area at a time, and one screen per area."""
    salon, chambre = await house()
    one, first = await screen(salon)
    _, second = await screen(salon)
    three, third = await screen(chambre)
    assert (first["main"], second["main"], third["main"]) == (True, False, True)
    assert third["scene"]["area_id"] == salon

    _, events = await three.call(type=f"{DOMAIN}/call", area_id=chambre)
    assert events[-1]["scene"]["area_id"] == chambre
    assert (await one.event())["scene"]["area_id"] == chambre
    result, _ = await three.call(type=f"{DOMAIN}/call", area_id="nowhere")
    assert not result["success"]


async def test_choose_models_and_reload(hass, house, screen):
    """Choices are kept, and unknown models refused."""
    salon, _ = await house()
    watcher, first = await screen(salon)
    rooms = {a["id"]: a["room"]["id"] for a in first["areas"]}
    assert rooms[salon] == "living_room"
    _, events = await watcher.call(
        type=f"{DOMAIN}/choose", mascot="goutte", area_id=salon, room="neutral"
    )
    assert events[-1]["mascot"]["id"] == "goutte"
    result, _ = await watcher.call(type=f"{DOMAIN}/choose", mascot="../x")
    assert not result["success"]

    entry = hass.config_entries.async_entries(DOMAIN)[0]
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=10))
    await hass.async_block_till_done()
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert entry.runtime_data.mascot == "goutte"
    assert entry.runtime_data.rooms == {salon: "neutral"}


async def test_entities(hass, house):
    """Automations can read the mood and move the mascot."""
    await house()
    assert hass.states.get("sensor.mascotte_humeur").state == "idle"
    await hass.services.async_call(
        "select",
        "select_option",
        {"entity_id": "select.mascotte_piece", "option": "Chambre"},
        blocking=True,
    )
    assert hass.states.get("select.mascotte_piece").state == "Chambre"


@pytest.mark.parametrize(
    ("name", "room"),
    [
        ("Salle de séjour", "living_room"),
        ("Chambre Léa", "bedroom"),
        ("Garage", "neutral"),
    ],
)
def test_room_guess(name, room):
    """Rooms are guessed from names."""
    assert room_for(name) == room
