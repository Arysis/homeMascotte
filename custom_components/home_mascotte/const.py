"""Constants for Home Mascotte."""

from enum import StrEnum

DOMAIN = "home_mascotte"
VERSION = "0.6.0"

URL_BASE = f"/{DOMAIN}"
URL_USER = f"/{DOMAIN}_user"
PANEL_PATH = "mascotte"

SIGNAL_SCENE = f"{DOMAIN}_scene"

# How long a light may take to confirm before the cord "breaks".
CONFIRM_TIMEOUT = 3.0
# A shutter may only speak once it has arrived, so it gets much longer.
COVER_TIMEOUT = 45.0
COLOR_TIMEOUT = 6.0
MEDIA_TIMEOUT = 12.0
CLIMATE_TIMEOUT = 20.0  # radiator valves sleep between two messages

# "Good night": how long it stays in each room to put the light out.
TOUR_STEP = 3.8

# Its own life. All in seconds.
WANDER_DELAY = (30.0, 90.0)
WANDER_QUIET = 25.0  # stays near people after a request
SLEEP_AFTER = 600.0
LOST_DELAY = 4.0  # a page being reloaded comes back sooner than that


class Mood(StrEnum):
    """What the mascot is doing."""

    IDLE = "idle"
    LISTEN = "listen"
    THINK = "think"
    ACT = "act"
    TALK = "talk"
    DOUBT = "doubt"
    SLEEP = "sleep"


class Step(StrEnum):
    """Steps of a gesture."""

    GRAB = "grab"
    PULL = "pull"
    TURN = "turn"
    DONE = "done"
    FAIL = "fail"
