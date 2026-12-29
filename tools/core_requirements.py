"""Print what the tested parts of Home Assistant need, at their exact version."""

import json
from pathlib import Path

import homeassistant

COMPONENTS = (
    "assist_pipeline",
    "conversation",
    "ffmpeg",
    "frontend",
    "http",
    "stt",
    "tts",
    "wake_word",
)
PINNED = ("habluetooth", "bluetooth-adapters", "bleak", "dbus-fast")

root = Path(homeassistant.__file__).parent
wanted = {
    requirement
    for name in COMPONENTS
    for requirement in json.loads(
        (root / "components" / name / "manifest.json").read_text()
    ).get("requirements", [])
}
wanted |= {
    line
    for line in (root / "package_constraints.txt").read_text().splitlines()
    if line.split("==")[0] in PINNED
}
print("\n".join(sorted(wanted)))
