"""Commands used by the card and the page."""

from typing import Any

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
import voluptuous as vol

from .brain import Brain, Screen
from .const import DOMAIN


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register the commands."""
    for command in (ws_subscribe, ws_ask, ws_call, ws_choose):
        websocket_api.async_register_command(hass, command)


def _brain(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> Brain | None:
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    if entries:
        return entries[0].runtime_data
    connection.send_error(msg["id"], "not_ready", "Home Mascotte is not set up")
    return None


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/subscribe",
        vol.Optional("area_id"): vol.Any(str, None),
    }
)
@websocket_api.async_response
async def ws_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Attach a screen."""
    if (brain := _brain(hass, connection, msg)) is None:
        return
    await brain.async_reload_models()

    @callback
    def send(message: dict[str, Any]) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], message))

    connection.send_result(msg["id"])
    connection.subscriptions[msg["id"]] = brain.add_screen(
        Screen(msg.get("area_id"), send)
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/ask",
        vol.Required("text"): vol.All(str, vol.Length(min=1, max=500)),
        vol.Optional("area_id"): vol.Any(str, None),
    }
)
@websocket_api.async_response
async def ws_ask(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Pass a typed request on to Assist."""
    if (brain := _brain(hass, connection, msg)) is None:
        return
    speech = await brain.async_ask(
        msg["text"], msg.get("area_id"), connection.context(msg)
    )
    connection.send_result(msg["id"], {"speech": speech})


@websocket_api.websocket_command(
    {vol.Required("type"): f"{DOMAIN}/call", vol.Required("area_id"): str}
)
@callback
def ws_call(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Bring the mascot to an area."""
    if (brain := _brain(hass, connection, msg)) is None:
        return
    try:
        brain.async_call(msg["area_id"])
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/choose",
        vol.Optional("mascot"): str,
        vol.Optional("wander"): bool,
        vol.Optional("weather"): str,
        vol.Inclusive("area_id", "room"): str,
        vol.Inclusive("room", "room"): str,
    }
)
@websocket_api.require_admin
@callback
def ws_choose(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Change the mascot or the look of a room."""
    if (brain := _brain(hass, connection, msg)) is None:
        return
    try:
        if "wander" in msg:
            brain.async_set_wander(msg["wander"])
        if "weather" in msg:
            brain.async_set_weather(msg["weather"])
        if "mascot" in msg or "area_id" in msg:
            brain.async_choose(msg.get("mascot"), msg.get("area_id"), msg.get("room"))
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    connection.send_result(msg["id"])
