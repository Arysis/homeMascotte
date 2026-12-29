"""Names that were misheard."""

from homeassistant.helpers import area_registry as ar, entity_registry as er
import pytest

from custom_components.home_mascotte.const import DOMAIN
from custom_components.home_mascotte.names import async_names, corrections

from .test_brain import LAMP, house, screen, steps  # noqa: F401
from .test_voice import assist, listen, scenes  # noqa: F401

HOUSE = [
    "Couloir",
    "Cuisine",
    "Chambre",
    "Chambre 1",
    "Chambre 2",
    "Chambre parentale",
    "Salle de bain",
    "Lampe",
]


@pytest.mark.parametrize(
    ("said", "meant"),
    [
        ("allume la lumière du coulour", "allume la lumière du Couloir"),
        ("allume la lumière du cou loir", "allume la lumière du Couloir"),
        ("éteins la cousine", "éteins la Cuisine"),
        ("ferme la salle de bin", "ferme la Salle de bain"),
        ("allume la chambe 2", "allume la Chambre 2"),
        ("allume la chambre parantale", "allume la Chambre parentale"),
        ("allume la lampa du coulour", "allume la Lampe du Couloir"),
    ],
)
def test_finds_the_name(said, meant):
    """Small mistakes, cut words, and two at once."""
    assert meant in corrections(said, HOUSE)


@pytest.mark.parametrize(
    ("said", "names"),
    [
        ("allume la cuisine", HOUSE),  # already a name
        ("allume la chambre 3", HOUSE),  # another number is another room
        ("raconte une histoire", HOUSE),
        ("allume le balcan", ["Balcon", "Balcan 2", "Balcin"]),  # two are as close
        ("allume la lampe", []),
    ],
)
def test_does_not_guess(said, names):
    """Better not understood than the wrong device."""
    assert corrections(said, names) == []


async def corridor(hass):
    """Put the lamp in a corridor."""
    area = ar.async_get(hass).async_create("Couloir")
    er.async_get(hass).async_update_entity(LAMP, area_id=area.id)
    await hass.async_block_till_done()


async def test_typed(hass, house, screen):
    """The gesture is played, and the first failure is never shown."""
    salon, _ = await house()
    await corridor(hass)
    watcher, _ = await screen(salon)
    result, events = await watcher.call(
        type=f"{DOMAIN}/ask", text="allume la lumière du coulour", area_id=salon
    )
    assert result["result"]["speech"] == "Allumé"
    assert hass.states.get(LAMP).state == "on"
    assert "pull" in steps(events)
    assert not any("Désolé" in (s["text"] or "") for s in scenes(events))


async def test_spoken(hass, assist, screen):
    """The same by voice, and only the right answer is said."""
    salon, _, ears, *_ = await assist()
    await corridor(hass)
    ears.text = "Allume la lumière du coulour."
    watcher, _ = await screen(salon)
    end, events = await listen(watcher, salon)
    assert end["error"] is None
    assert hass.states.get(LAMP).state == "on"
    texts = [s["text"] for s in scenes(events)]
    assert "Allume la lumière du Couloir." in texts
    assert len([s for s in scenes(events) if s["speech"]]) >= 1
    assert not any("Désolé" in (text or "") for text in texts)


async def test_still_lost(hass, assist, screen):
    """Nothing sounds like it: Assist says so, once."""
    salon, _, ears, *_ = await assist()
    ears.text = "allume la lumière du donjon"
    watcher, _ = await screen(salon)
    _, events = await listen(watcher, salon)
    assert "donjon" in scenes(events)[-1]["text"]
    assert scenes(events)[-1]["speech"]
    assert hass.states.get(LAMP).state == "off"


async def test_never_guesses_a_lock(hass, house):
    """A door is not opened on a guess, nor something hidden from Assist."""
    await house()
    hass.states.async_set("lock.entree", "locked", {"friendly_name": "Entrée"})
    hass.states.async_set("light.secret", "off", {"friendly_name": "Secret"})
    from homeassistant.components.homeassistant.exposed_entities import (
        async_expose_entity,
    )

    async_expose_entity(hass, "conversation", "lock.entree", True)
    async_expose_entity(hass, "conversation", "light.secret", False)
    names = async_names(hass)
    assert {"Salon", "Chambre", "Lampe"} <= names
    assert not {"Entrée", "Secret"} & names
