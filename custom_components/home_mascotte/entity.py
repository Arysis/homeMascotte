"""Shared base of the mascot's entities."""

from homeassistant.core import callback
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import Entity

from .brain import Brain
from .const import DOMAIN, SIGNAL_SCENE


class MascotteEntity(Entity):
    """An entity that follows the brain."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, brain: Brain, key: str) -> None:
        """Set the identity."""
        self.brain = brain
        self._attr_translation_key = key
        self._attr_unique_id = f"{brain.entry.entry_id}_{key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, brain.entry.entry_id)},
            name="Mascotte",
            entry_type=DeviceEntryType.SERVICE,
        )

    async def async_added_to_hass(self) -> None:
        """Follow the scenes."""

        @callback
        def update() -> None:
            self.async_write_ha_state()

        self.async_on_remove(async_dispatcher_connect(self.hass, SIGNAL_SCENE, update))
