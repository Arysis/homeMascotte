"""Constants for Home Mascotte."""

from enum import StrEnum

DOMAIN = "home_mascotte"
VERSION = "0.1.0"

URL_BASE = f"/{DOMAIN}"
URL_USER = f"/{DOMAIN}_user"
PANEL_PATH = "mascotte"

SIGNAL_SCENE = f"{DOMAIN}_scene"

# How long a light may take to confirm before the cord "breaks".
CONFIRM_TIMEOUT = 3.0


class Mood(StrEnum):
    """What the mascot is doing."""

    IDLE = "idle"
    LISTEN = "listen"
    THINK = "think"
    ACT = "act"
    TALK = "talk"
    DOUBT = "doubt"


class Step(StrEnum):
    """Steps of a gesture."""

    GRAB = "grab"
    PULL = "pull"
    FAIL = "fail"
