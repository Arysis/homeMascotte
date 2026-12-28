"""Let the mascot walk around the house, or not."""

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from . import MascotteConfigEntry
from .entity import MascotteEntity


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MascotteConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add the switch."""
    async_add_entities([WanderSwitch(entry.runtime_data, "wander")])


class WanderSwitch(MascotteEntity, SwitchEntity):
    """Whether it moves between screens on its own."""

    @property
    def is_on(self) -> bool:
        """Return the choice."""
        return self.brain.wander

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Let it walk."""
        self.brain.async_set_wander(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Keep it where it is."""
        self.brain.async_set_wander(False)
