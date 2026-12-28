"""Home Mascotte: one mascot that lives on the screens of the house."""

from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from . import websocket
from .brain import Brain
from .const import DOMAIN, PANEL_PATH, URL_BASE, URL_USER, VERSION

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)
PLATFORMS = [Platform.SELECT, Platform.SENSOR, Platform.SWITCH]

type MascotteConfigEntry = ConfigEntry[Brain]

CARD_URL = f"{URL_BASE}/www/home-mascotte.js?v={VERSION}"


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Serve the files and register the commands, once per run."""
    here = Path(__file__).parent
    user = Path(hass.config.path(DOMAIN))

    def _make_user_folders() -> None:
        for kind in ("mascots", "rooms"):
            (user / kind).mkdir(parents=True, exist_ok=True)

    await hass.async_add_executor_job(_make_user_folders)
    await hass.http.async_register_static_paths(
        [
            StaticPathConfig(f"{URL_BASE}/www", str(here / "www"), True),
            StaticPathConfig(f"{URL_BASE}/assets", str(here / "assets"), True),
            StaticPathConfig(URL_USER, str(user), False),
        ]
    )
    websocket.async_register(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: MascotteConfigEntry) -> bool:
    """Start the mascot."""
    brain = Brain(hass, entry)
    await brain.async_start()
    entry.runtime_data = brain
    entry.async_on_unload(brain.async_stop)

    frontend.add_extra_js_url(hass, CARD_URL)
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_PATH,
        webcomponent_name="home-mascotte-panel",
        sidebar_title="Mascotte",
        sidebar_icon="mdi:home-heart",
        module_url=CARD_URL,
    )
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: MascotteConfigEntry) -> bool:
    """Stop the mascot."""
    if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        return False
    frontend.async_remove_panel(hass, PANEL_PATH)
    frontend.remove_extra_js_url(hass, CARD_URL)
    return True
