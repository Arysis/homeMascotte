"""List the 3D models, shipped with the integration or added by the user."""

from dataclasses import asdict, dataclass
from pathlib import Path
import unicodedata
from urllib.parse import quote

from .const import URL_BASE, URL_USER, VERSION

DEFAULT_MASCOT = "maisonnette"
NEUTRAL_ROOM = "neutral"

SHIPPED = {
    "mascots": {"maisonnette": "Maisonnette", "goutte": "Goutte"},
    "rooms": {"living_room": "Salon", "bedroom": "Chambre", "neutral": "Neutre"},
}

# Words found in an area name (without accents) and the room model they call for.
ROOM_WORDS = {
    "living_room": ("salon", "sejour", "living", "lounge", "tele"),
    "bedroom": ("chambre", "bedroom", "dortoir", "nursery"),
}


@dataclass(frozen=True, slots=True)
class Model:
    """One .glb file."""

    id: str
    name: str
    url: str

    def as_dict(self) -> dict[str, str]:
        """Return the model for the screens."""
        return asdict(self)


def load(user_dir: Path) -> dict[str, dict[str, Model]]:
    """Read both catalogs from disk. Blocking: run it in the executor."""
    result: dict[str, dict[str, Model]] = {}
    for kind, shipped in SHIPPED.items():
        models = {
            key: Model(key, name, f"{URL_BASE}/assets/{kind}/{key}.glb?v={VERSION}")
            for key, name in shipped.items()
        }
        for file in sorted((user_dir / kind).glob("*.glb")):
            key = f"user:{file.stem}"
            stamp = int(file.stat().st_mtime)
            models[key] = Model(
                key,
                file.stem.replace("_", " ").replace("-", " ").strip().capitalize(),
                f"{URL_USER}/{kind}/{quote(file.name)}?v={stamp}",
            )
        result[kind] = models
    return result


def room_for(area_name: str) -> str:
    """Guess a room model from the name of an area."""
    plain = (
        unicodedata.normalize("NFD", area_name.lower())
        .encode("ascii", "ignore")
        .decode()
    )
    for room, words in ROOM_WORDS.items():
        if any(word in plain for word in words):
            return room
    return NEUTRAL_ROOM
