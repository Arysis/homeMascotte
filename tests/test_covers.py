"""The crank: shutters that answer well, late, or never."""

from homeassistant.components.homeassistant.exposed_entities import async_expose_entity
from homeassistant.helpers import entity_registry as er
import pytest
from pytest_homeassistant_custom_component.common import async_mock_service

from custom_components.home_mascotte.const import DOMAIN

from .test_brain import forget, house, later, screen  # noqa: F401


@pytest.fixture
def shutter(hass):
    """Add shutters to an area, moved by hand by the tests."""
    calls = [
        async_mock_service(hass, "cover", service)
        for service in ("open_cover", "close_cover", "set_cover_position")
    ]

    def add(area_id, name="volet", state="closed", **attributes):
        registry = er.async_get(hass)
        entity_id = registry.async_get_or_create(
            "cover", "test", name, suggested_object_id=name
        ).entity_id
        registry.async_update_entity(entity_id, area_id=area_id, name=name)
        attributes = {
            "friendly_name": name,
            "device_class": "shutter",
            "supported_features": 15,
            **attributes,
        }

        def move(state, **more):
            hass.states.async_set(entity_id, state, {**attributes, **more})

        move(state)
        async_expose_entity(hass, "conversation", entity_id, True)
        return move

    add.calls = calls
    return add


async def ask(watcher, text, area_id):
    result, _ = await watcher.call(type=f"{DOMAIN}/ask", text=text, area_id=area_id)
    assert result["success"], result


def brain_of(hass):
    return hass.config_entries.async_entries(DOMAIN)[0].runtime_data


async def test_turns_while_the_shutter_moves(hass, house, screen, shutter):  # noqa: F811
    """The crank follows a shutter that tells every step."""
    salon, _ = await house()
    move = shutter(salon, current_position=0)
    watcher, _ = await screen(salon)
    brain = brain_of(hass)
    await ask(watcher, "ouvre les volets", salon)
    assert len(shutter.calls[0]) == 1
    assert brain.gesture.as_dict() == {
        "id": 1,
        "type": "crank",
        "step": "grab",
        "on": True,
    }
    move("opening", current_position=0)
    await hass.async_block_till_done()
    assert brain.gesture.step == "turn"
    assert brain._decor[salon]["cover"] == {"position": 0, "moving": 1}

    # Slower than a sentence: the bubble goes, the crank stays.
    move("opening", current_position=40)
    await later(hass, 30)
    assert (brain.mood, brain.text, brain.gesture.step) == ("act", None, "turn")

    move("open", current_position=100)
    await hass.async_block_till_done()
    assert brain.gesture.step == "done"
    assert brain._decor[salon]["cover"] == {"position": 100, "moving": 0}
    await later(hass, 10)
    assert (brain.mood, brain.gesture) == ("idle", None)


async def test_waits_for_a_shutter_that_only_tells_the_end(
    hass,
    house,  # noqa: F811
    screen,  # noqa: F811
    shutter,
):
    """No news for twenty seconds is not a failure."""
    salon, _ = await house()
    move = shutter(salon, state="open")
    watcher, _ = await screen(salon)
    brain = brain_of(hass)
    await ask(watcher, "ferme les volets", salon)
    await later(hass, 20)
    assert (brain.gesture.step, brain.gesture.on) == ("grab", False)
    move("closed")
    await hass.async_block_till_done()
    assert brain.gesture.step == "done"


async def test_fails_when_nothing_ever_moves(hass, house, screen, shutter):  # noqa: F811
    """Neither the shutter nor its position changed."""
    salon, _ = await house()
    shutter(salon)
    watcher, _ = await screen(salon)
    brain = brain_of(hass)
    await ask(watcher, "ouvre les volets", salon)
    await later(hass, 50)
    assert (brain.gesture.step, brain.mood) == ("fail", "doubt")


async def test_one_way_motor(hass, house, screen, shutter):  # noqa: F811
    """A motor that cannot answer is believed, and its place remembered."""
    salon, _ = await house()
    shutter(salon, state="unknown", assumed_state=True)
    watcher, first = await screen(salon)
    assert first["decor"][salon]["cover"]["position"] == 100
    brain = brain_of(hass)
    await ask(watcher, "ferme les volets", salon)
    await later(hass, 4)
    assert brain.gesture.step == "done"
    assert brain._decor[salon]["cover"]["position"] == 0


async def test_waits_for_every_shutter(hass, house, screen, shutter):  # noqa: F811
    """Two shutters: one gesture, over when both have arrived."""
    salon, _ = await house()
    one = shutter(salon, "gauche", "open", current_position=100)
    two = shutter(salon, "droite", "open", current_position=100)
    watcher, _ = await screen(salon)
    brain = brain_of(hass)
    await ask(watcher, "ferme les volets", salon)
    assert brain.gesture.id == 1
    one("closed", current_position=0)
    await hass.async_block_till_done()
    assert brain.gesture.step == "turn"
    assert brain._decor[salon]["cover"]["position"] == 50
    two("closed", current_position=0)
    await hass.async_block_till_done()
    assert brain.gesture.step == "done"


async def test_part_way_and_stopped_by_hand(hass, house, screen, shutter):  # noqa: F811
    """A percentage is a place like any other, and a stop is an end."""
    salon, _ = await house()
    move = shutter(salon, current_position=0)
    watcher, _ = await screen(salon)
    brain = brain_of(hass)
    await ask(watcher, "ouvre les volets à 50%", salon)
    assert shutter.calls[2][0].data["position"] == 50
    # Some report a place without ever saying that they move.
    move("open", current_position=20)
    await hass.async_block_till_done()
    assert brain.gesture.step == "turn"
    move("open", current_position=49)
    await hass.async_block_till_done()
    assert brain.gesture.step == "done"

    await later(hass, 10)
    await ask(watcher, "ferme les volets", salon)
    move("closing", current_position=40)
    move("open", current_position=30)
    await hass.async_block_till_done()
    assert brain.gesture.step == "done"


async def test_no_gesture_without_a_reason(hass, house, screen, shutter):  # noqa: F811
    """Already open, moved by a switch, or a gate: the crank stays still."""
    salon, chambre = await house()
    move = shutter(salon, state="open")
    shutter(chambre, "grille", device_class="gate")
    watcher, first = await screen(salon)
    assert first["decor"][chambre]["cover"] is None
    brain = brain_of(hass)
    await ask(watcher, "ouvre les volets", salon)
    await ask(watcher, "ouvre la grille", salon)
    assert len(shutter.calls[0]) == 2
    move("closing")
    await hass.async_block_till_done()
    assert brain.gesture is None
    assert brain._decor[salon]["cover"] == {"position": 50, "moving": -1}


async def test_a_new_request_replaces_the_crank(hass, house, screen, shutter):  # noqa: F811
    """It lets go of the crank to pull the cord."""
    salon, _ = await house()
    move = shutter(salon)
    watcher, _ = await screen(salon)
    brain = brain_of(hass)
    await ask(watcher, "ouvre les volets", salon)
    move("opening")
    await ask(watcher, "allume la lumière", salon)
    assert (brain.gesture.type, brain.gesture.step) == ("cord", "pull")
    move("open")
    await hass.async_block_till_done()
    assert brain.gesture.type == "cord"
    forget(hass)
