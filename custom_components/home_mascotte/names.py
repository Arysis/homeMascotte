"""Names of the house that were misheard, "coulour" for "couloir".

Used only once Assist has given up: a request it understands is never touched.
"""

from __future__ import annotations

from collections.abc import Iterable
from difflib import SequenceMatcher
import re
import unicodedata

from homeassistant.components.homeassistant.exposed_entities import async_should_expose
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import (
    area_registry as ar,
    entity_registry as er,
    floor_registry as fr,
)

CLOSE = 0.75
# Two names as close as that: better to say nothing than to pick the wrong one.
MARGIN = 0.08
FAR = CLOSE - MARGIN
SHORTEST = 4
TRIES = 3

# Never opened or disarmed on a guess.
SENSITIVE = ("alarm_control_panel", "lock")


def _plain(text: str) -> str:
    """Return the letters and digits alone, without accents."""
    text = unicodedata.normalize("NFD", text.lower())
    return "".join(c for c in text if c.isalnum())


def _words(text: str) -> tuple[str, ...]:
    return tuple(_plain(word) for word in re.findall(r"\w+", text))


def _digits(text: str) -> str:
    return "".join(c for c in text if c.isdigit())


@callback
def async_names(hass: HomeAssistant) -> set[str]:
    """Return the names that Assist knows: rooms, floors and exposed devices."""
    names: set[object] = set()
    for place in (
        *ar.async_get(hass).async_list_areas(),
        *fr.async_get(hass).async_list_floors(),
    ):
        names |= {place.name, *place.aliases}
    registry = er.async_get(hass)
    for state in hass.states.async_all():
        if state.domain in SENSITIVE or not async_should_expose(
            hass, "conversation", state.entity_id
        ):
            continue
        names.add(state.name)
        if entry := registry.async_get(state.entity_id):
            names |= set(entry.aliases)
    # Home Assistant also keeps a marker among the aliases.
    return {name for name in names if isinstance(name, str) and name.strip()}


def corrections(text: str, names: Iterable[str]) -> list[str]:
    """Return what may have been said, the most likely first."""
    known = {plain: name for name in names if (plain := _plain(name))}
    words = [match.span() for match in re.finditer(r"\w+", text)]
    longest = max((len(re.findall(r"\w+", n)) for n in known.values()), default=0) + 1
    groups = [
        (first, last)
        for first in range(len(words))
        for last in range(first, min(first + longest, len(words)))
    ]
    # Names that were heard well stay, alone or as a part of a longer one.
    exact = {_words(name) for name in known.values()}
    right = {
        word
        for first, last in groups
        if _words(text[words[first][0] : words[last][1]]) in exact
        for word in range(first, last + 1)
    }
    found: list[tuple[float, int, int, str]] = []
    for first, last in groups:
        start, end = words[first][0], words[last][1]
        said = _plain(text[start:end])
        if len(said) < SHORTEST:
            continue
        heard = set(_words(text[start:end]))
        kept = {
            _plain(text[slice(*words[i])]) for i in range(first, last + 1) if i in right
        }
        scores = sorted(
            (
                (SequenceMatcher(None, said, plain).ratio(), name)
                for plain, name in known.items()
                # Most names are far too long or too short: a big house stays fast.
                if 2 * min(len(said), len(plain)) >= FAR * (len(said) + len(plain))
                # "Chambre 1" is not a way to say "Chambre 2".
                and len(plain) >= SHORTEST
                and _digits(plain) == _digits(said)
            ),
            reverse=True,
        )
        if not scores or scores[0][0] < CLOSE:
            continue
        meant = set(_words(scores[0][1]))
        if not kept <= meant or meant <= heard:
            continue
        if len(scores) > 1 and scores[0][0] - scores[1][0] < MARGIN:
            continue
        found.append((scores[0][0], start, end, scores[0][1]))
    found.sort(key=lambda item: -item[0])

    # The same place may be found through several groups of words: keep the best.
    best: list[tuple[float, int, int, str]] = []
    for item in found:
        if all(item[2] <= other[1] or item[1] >= other[2] for other in best):
            best.append(item)
    best = best[:TRIES]

    def replace(items: Iterable[tuple[float, int, int, str]]) -> str:
        result = text
        for _, start, end, name in sorted(items, key=lambda i: -i[1]):
            result = result[:start] + name + result[end:]
        return result

    tries = [replace([item]) for item in best]
    if len(best) > 1:
        tries.append(replace(best))
    return tries
