"""The other gestures: colors, heating, music, television and scenes."""

from homeassistant.components.homeassistant.exposed_entities import async_expose_entity
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component
import pytest
from pytest_homeassistant_custom_component.common import async_mock_service

from custom_components.home_mascotte.const import DOMAIN

from .test_brain import forget, house, later, screen  # noqa: F401

BULB = {
    "supported_color_modes": ["rgb", "color_temp"],
    "color_mode": "color_temp",
    "brightness": 255,
    "rgb_color": (255, 180, 110),
}
HEATER = {
    "hvac_modes": ["heat", "off"],
    "temperature": 18,
    "current_temperature": 19,
    "supported_features": 385,
    "min_temp": 7,
    "max_temp": 30,
}
SPEAKER = {"device_class": "speaker", "supported_features": 21437, "volume_level": 0.3}


@pytest.fixture
def device(hass):
    """Add a device to an area, whose state is set by hand by the tests."""

    def add(area_id, entity_id, state, **attributes):
        domain, name = entity_id.split(".")
        registry = er.async_get(hass)
        registry.async_get_or_create(domain, "test", name, suggested_object_id=name)
        registry.async_update_entity(entity_id, area_id=area_id, name=name)
        attributes = {"friendly_name": name, **attributes}

        def move(state, **more):
            hass.states.async_set(entity_id, state, {**attributes, **more})

        move(state)
        async_expose_entity(hass, "conversation", entity_id, True)
        return move

    return add


@pytest.fixture
async def ask(hass, house, screen):  # noqa: F811
    """Return the brain and a way to talk to it from the living room."""
    salon, chambre = await house()
    er.async_get(hass).async_remove("light.lampe")
    for domain in ("climate", "media_player"):
        assert await async_setup_component(hass, domain, {})
    watcher, _ = await screen(salon)
    brain = hass.config_entries.async_entries(DOMAIN)[0].runtime_data

    async def say(text):
        result, _ = await watcher.call(type=f"{DOMAIN}/ask", text=text, area_id=salon)
        assert result["success"], result

    say.brain, say.salon, say.chambre = brain, salon, chambre
    return say


def playing(brain):
    """Sum up the gesture."""
    gesture = brain.gesture
    return gesture and (gesture.type, str(gesture.step), gesture.on)


async def test_paints_the_lamp(hass, ask, device):
    """It waits for the bulb, which rounds the color its own way."""
    bulb = device(ask.salon, "light.globe", "on", **BULB)
    calls = async_mock_service(hass, "light", "turn_on")
    await ask("mets le globe en rouge")
    assert calls[0].data["rgb_color"] == (255, 0, 0)
    assert playing(ask.brain) == ("paint", "grab", True)
    assert ask.brain.gesture.as_dict()["color"] == [255, 0, 0]
    bulb("on", brightness=250)
    await hass.async_block_till_done()
    assert playing(ask.brain) == ("paint", "grab", True)
    bulb("on", rgb_color=(255, 9, 3))
    await hass.async_block_till_done()
    assert playing(ask.brain) == ("paint", "done", True)
    assert ask.brain._decor[ask.salon]["lamp"] == {"level": 100, "color": [255, 9, 3]}


async def test_dims_the_lamp(hass, ask, device):
    """Up or down, and it says so when nothing changes."""
    bulb = device(ask.salon, "light.globe", "on", **BULB)
    async_mock_service(hass, "light", "turn_on")
    await ask("règle la luminosité du globe à 20%")
    assert playing(ask.brain) == ("dim", "grab", False)
    bulb("on", brightness=52)
    await hass.async_block_till_done()
    assert playing(ask.brain) == ("dim", "done", False)
    assert ask.brain._decor[ask.salon]["lamp"]["level"] == 20
    await later(hass, 10)
    await ask("règle la luminosité du globe à 80%")
    assert playing(ask.brain) == ("dim", "grab", True)
    await later(hass, 7)
    assert playing(ask.brain) == ("dim", "fail", True)
    assert ask.brain.mood == "doubt"


async def test_a_white_bulb_is_not_painted(hass, ask, device):
    """Home Assistant ignores the color, so there is nothing to act out."""
    device(ask.salon, "light.globe", "on", supported_color_modes=["brightness"])
    calls = async_mock_service(hass, "light", "turn_on")
    await ask("mets le globe en rouge")
    assert calls
    assert ask.brain.gesture is None


async def test_feeds_the_stove(hass, ask, device):
    """The fire follows what the heater says that it does."""
    heater = device(ask.salon, "climate.radiateur", "heat", **HEATER)
    assert ask.brain._decor[ask.salon]["stove"] == {"fire": 25}
    calls = async_mock_service(hass, "climate", "set_temperature")
    await ask("règle la température à 21 degrés")
    assert calls[0].data["temperature"] == 21
    assert playing(ask.brain) == ("stove", "grab", True)
    # A radiator valve takes its time: it speaks meanwhile, then goes on.
    await later(hass, 8)
    assert playing(ask.brain) == ("stove", "grab", True)
    heater("heat", temperature=21)
    await hass.async_block_till_done()
    assert playing(ask.brain) == ("stove", "done", True)
    assert ask.brain._decor[ask.salon]["stove"] == {"fire": 100}
    await later(hass, 10)
    await ask("règle la température à 17 degrés")
    assert playing(ask.brain) == ("stove", "grab", False)
    await later(hass, 25)
    assert playing(ask.brain) == ("stove", "fail", False)


async def test_an_air_conditioner_is_not_a_stove(hass, ask, device):
    """It only cools: no fire."""
    device(ask.salon, "climate.clim", "cool", **HEATER | {"hvac_modes": ["cool"]})
    assert ask.brain._decor[ask.salon]["stove"] is None
    async_mock_service(hass, "climate", "set_temperature")
    await ask("règle la température à 21 degrés")
    assert ask.brain.gesture is None


async def test_music(hass, ask, device):
    """Play, next, and a volume that was already right."""
    speaker = device(ask.salon, "media_player.enceinte", "paused", **SPEAKER)
    for service in ("media_play", "media_next_track", "volume_set"):
        async_mock_service(hass, "media_player", service)
    await hass.services.async_call(
        "media_player", "media_play", {"entity_id": "media_player.enceinte"}
    )
    assert ask.brain.gesture is None  # not asked to Assist
    await ask("reprends la musique sur enceinte")
    assert playing(ask.brain) == ("music", "grab", True)
    speaker("playing")
    await hass.async_block_till_done()
    assert playing(ask.brain) == ("music", "done", True)
    assert ask.brain._decor[ask.salon]["music"] == {"playing": True}
    assert ask.brain._decor[ask.salon]["tv"] is None
    await later(hass, 10)
    await ask("mets le volume de enceinte à 30%")
    await ask("règle le volume de enceinte à 30%")
    assert playing(ask.brain) == ("music", "grab", False)
    await later(hass, 13)
    assert playing(ask.brain) == ("music", "done", False)


async def test_television(hass, ask, device):
    """A television is known by its class, or else by its name."""
    tv = device(ask.salon, "media_player.tele", "off", supported_features=21437)
    async_mock_service(hass, "media_player", "turn_on")
    await ask("allume la tele")
    assert playing(ask.brain) == ("remote", "grab", True)
    tv("unavailable")
    await hass.async_block_till_done()
    assert playing(ask.brain) == ("remote", "grab", True)
    tv("idle")
    await hass.async_block_till_done()
    assert playing(ask.brain) == ("remote", "done", True)
    assert ask.brain._decor[ask.salon]["tv"] == {"on": True}


@pytest.fixture
async def scenes(hass, ask, device):
    """Two lamps, one scene for the night, and a script."""
    assert await async_setup_component(
        hass, "input_boolean", {"input_boolean": {"s": None}}
    )
    await async_setup_component(
        hass,
        "scene",
        {
            "scene": [
                {
                    "platform": "homeassistant",
                    "states": [
                        {
                            "name": "Bonne nuit",
                            "entities": {"light.globe": "off", "light.chevet": "off"},
                        }
                    ],
                }
            ]
        },
    )
    await async_setup_component(
        hass,
        "script",
        {
            "script": {
                "soiree": {
                    "alias": "Ambiance soirée",
                    "sequence": [
                        {
                            "action": "light.turn_on",
                            "target": {"entity_id": "light.globe"},
                        }
                    ],
                }
            }
        },
    )
    await hass.async_block_till_done()
    lamps = [
        device(ask.salon, "light.globe", "on", **BULB),
        device(ask.chambre, "light.chevet", "on", **BULB),
    ]
    for entity_id in ("scene.bonne_nuit", "script.soiree"):
        async_expose_entity(hass, "conversation", entity_id, True)
    return lamps


async def test_good_night(hass, ask, scenes, screen):  # noqa: F811
    """It puts the light out here, in the other rooms, then sleeps where asked."""
    await screen(ask.chambre)
    off = async_mock_service(hass, "light", "turn_off")
    brain = ask.brain
    await ask("bonne nuit")
    assert len(off) >= 1  # by the scene, that has a single gesture
    assert playing(brain) == ("scene", "done", False)
    assert brain.gesture.as_dict()["rooms"] == [ask.chambre]
    for lamp in scenes:
        lamp("off")
    await later(hass, 5)
    assert brain.area_id == ask.chambre
    assert (brain.gesture.as_dict()["rooms"], brain.gesture.step) == ([], "done")
    await later(hass, 5)
    assert (brain.area_id, brain.mood, brain.gesture) == (ask.salon, "sleep", None)
    # Only a light that comes on wakes it, even in the day.
    scenes[1]("on")
    await hass.async_block_till_done()
    assert brain.mood == "sleep"
    scenes[0]("on")
    await hass.async_block_till_done()
    assert brain.mood == "idle"


async def test_a_request_ends_the_tour(hass, ask, scenes, screen):  # noqa: F811
    """Someone calls: the rest of the night waits."""
    await screen(ask.chambre)
    async_mock_service(hass, "light", "turn_off")
    await ask("bonne nuit")
    ask.brain.async_call(ask.salon)
    assert ask.brain.gesture is None
    await later(hass, 5)
    await later(hass, 5)
    assert (ask.brain.area_id, ask.brain.mood) == (ask.salon, "idle")


async def test_a_script_is_magic(hass, ask, scenes):
    """What a script does to the lamps is not one more gesture."""
    calls = async_mock_service(hass, "light", "turn_on")
    scenes[0]("off")
    await ask("active ambiance soirée")
    assert calls
    assert playing(ask.brain) == ("scene", "done", True)
    assert ask.brain.gesture.as_dict()["night"] is False
    await later(hass, 10)
    assert (ask.brain.mood, ask.brain.gesture) == ("idle", None)
    forget(hass)
