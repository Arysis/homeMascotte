"""Mood of the mascot."""

from typing import ClassVar

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from . import MascotteConfigEntry
from .const import Mood
from .entity import MascotteEntity


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MascotteConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add the sensor."""
    async_add_entities([MoodSensor(entry.runtime_data, "mood")])


class MoodSensor(MascotteEntity, SensorEntity):
    """What the mascot is doing."""

    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options: ClassVar[list[str]] = list(Mood)

    @property
    def native_value(self) -> str:
        """Return the mood."""
        return self.brain.mood.value
