"""What the brain knows about shutters, blinds and curtains.

Covers are slower and less talkative than lights: some report every step, some
only the end, and some never answer at all.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from typing import Any

from homeassistant.components.cover import (
    ATTR_CURRENT_POSITION,
    ATTR_POSITION,
    DOMAIN as COVER_DOMAIN,
    CoverDeviceClass,
    CoverState,
)
from homeassistant.const import (
    ATTR_ASSUMED_STATE,
    ATTR_DEVICE_CLASS,
    SERVICE_CLOSE_COVER,
    SERVICE_OPEN_COVER,
    SERVICE_SET_COVER_POSITION,
    STATE_UNAVAILABLE,
    STATE_UNKNOWN,
)
from homeassistant.core import HomeAssistant, State

OPEN = 100
CLOSED = 0

# A garage door or a gate has nothing to do with the window of the room.
AT_A_WINDOW = {
    None,
    CoverDeviceClass.BLIND,
    CoverDeviceClass.CURTAIN,
    CoverDeviceClass.SHADE,
    CoverDeviceClass.SHUTTER,
}
MOVING = {CoverState.OPENING: 1, CoverState.CLOSING: -1}
TOLERANCE = 2  # motors rarely stop at the exact percentage


def asked_position(service: str, data: Mapping[str, Any]) -> int | None:
    """Return the position a service call asks for, if it asks for one."""
    if service == SERVICE_OPEN_COVER:
        return OPEN
    if service == SERVICE_CLOSE_COVER:
        return CLOSED
    if service == SERVICE_SET_COVER_POSITION:
        return data.get(ATTR_POSITION)
    return None


def silent(state: State) -> bool:
    """Tell a cover that never says where it is, such as a one-way radio motor."""
    return state.state == STATE_UNKNOWN or bool(
        state.attributes.get(ATTR_ASSUMED_STATE)
    )


def direction(state: State | None) -> int:
    """Return 1 while a cover opens, -1 while it closes, 0 when it is still."""
    return MOVING.get(state.state, 0) if state else 0


class Covers:
    """Where each cover is, as far as anyone can tell."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Start with no memory."""
        self.hass = hass
        self._last: dict[str, int] = {}

    def get(self, entity_id: str) -> State | None:
        """Return the state of a cover, if it is one that dresses a window."""
        if not entity_id.startswith(f"{COVER_DOMAIN}."):
            return None
        state = self.hass.states.get(entity_id)
        if state and state.attributes.get(ATTR_DEVICE_CLASS) in AT_A_WINDOW:
            return state
        return None

    def position(self, state: State) -> int:
        """Return a position from 0 (closed) to 100 (open)."""
        known = state.attributes.get(ATTR_CURRENT_POSITION)
        if known is not None:
            position = round(known)
        elif state.state == CoverState.CLOSED:
            position = CLOSED
        elif state.state == CoverState.OPEN:
            position = OPEN
        elif direction(state):
            position = 50
        else:
            return self._last.get(state.entity_id, OPEN)
        self._last[state.entity_id] = position
        return position

    def believe(self, entity_id: str, position: int) -> None:
        """Remember where a silent cover was sent."""
        self._last[entity_id] = position

    def arrived(self, state: State, target: int) -> bool:
        """Tell if a cover stands where it was asked to go."""
        return (
            state.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN)
            and not direction(state)
            and abs(self.position(state) - target) <= TOLERANCE
        )

    def picture(self, entity_ids: Iterable[str]) -> dict[str, int] | None:
        """Sum up the covers of an area as the one seen in its window."""
        states = [state for i in sorted(entity_ids) if (state := self.get(i))]
        if not states:
            return None
        moving = sum(direction(state) for state in states)
        return {
            "position": round(sum(map(self.position, states)) / len(states)),
            "moving": (moving > 0) - (moving < 0),
        }
