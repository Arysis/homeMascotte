"""Config flow: nothing to fill in, everything is set from the mascot's page."""

from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import DOMAIN


class MascotteConfigFlow(ConfigFlow, domain=DOMAIN):
    """Add the mascot to the house."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for a simple confirmation."""
        if user_input is None:
            return self.async_show_form(step_id="user")
        return self.async_create_entry(title="Mascotte", data={})
