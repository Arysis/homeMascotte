"""Area of the mascot, so that automations can move it."""

from homeassistant.components.select import SelectEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from . import MascotteConfigEntry
from .entity import MascotteEntity


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MascotteConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add the select."""
    async_add_entities([AreaSelect(entry.runtime_data, "area")])


class AreaSelect(MascotteEntity, SelectEntity):
    """Where the mascot is."""

    @property
    def options(self) -> list[str]:
        """Return the names of the areas."""
        return list(self.brain.areas.values())

    @property
    def current_option(self) -> str | None:
        """Return the name of its area."""
        return self.brain.areas.get(self.brain.area_id or "")

    async def async_select_option(self, option: str) -> None:
        """Send it to an area."""
        for area_id, name in self.brain.areas.items():
            if name == option:
                self.brain.async_call(area_id)
                return
