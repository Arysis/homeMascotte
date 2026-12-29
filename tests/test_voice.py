"""The ears and the voice, with pretend engines behind a real Assist pipeline."""

import asyncio
from unittest.mock import patch

from homeassistant.components import stt, tts, wake_word
from homeassistant.setup import async_setup_component
import pytest

from custom_components.home_mascotte.const import DOMAIN

from .test_brain import LAMP, house, later, screen, steps  # noqa: F401

LOUD = b"\x10\x27" * 1600


class Ears(stt.SpeechToTextEntity):
    """Understand the same thing each time, once the sound stops."""

    _attr_name = "Ears"
    entity_id = "stt.ears"
    text = "allume la lumière"
    supported_languages = ["fr"]
    supported_formats = [stt.AudioFormats.WAV]
    supported_codecs = [stt.AudioCodecs.PCM]
    supported_bit_rates = [stt.AudioBitRates.BITRATE_16]
    supported_sample_rates = [stt.AudioSampleRates.SAMPLERATE_16000]
    supported_channels = [stt.AudioChannels.CHANNEL_MONO]

    async def async_process_audio_stream(self, metadata, stream):
        self.heard = b"".join([chunk async for chunk in stream])
        return stt.SpeechResult(self.text, stt.SpeechResultState.SUCCESS)


class Throat(tts.TextToSpeechEntity):
    """Say anything."""

    _attr_name = "Throat"
    entity_id = "tts.throat"
    supported_languages = ["fr"]
    default_language = "fr"
    supported_options = ["voice"]
    said = None

    def async_get_supported_voices(self, language):
        return [tts.Voice("lea", "Léa"), tts.Voice("tom", "Tom")]

    async def async_get_tts_audio(self, message, language, options):
        self.said = (message, options.get("voice"))
        return "mp3", b"sound"


class Wake(wake_word.WakeWordDetectionEntity):
    """Wake up at the first sound."""

    _attr_name = "Wake"
    entity_id = "wake_word.wake"

    async def get_supported_wake_words(self):
        return [
            wake_word.WakeWord("other", "Other"),
            wake_word.WakeWord("nabu", "Nabu", "Okay Nabu"),
        ]

    async def _async_process_audio_stream(self, stream, wake_word_id):
        async for _chunk, stamp in stream:
            return wake_word.DetectionResult(wake_word_id, "Okay Nabu", stamp)
        return None


@pytest.fixture
async def assist(hass, house):
    """The house, with an Assist pipeline that hears, speaks and wakes up."""

    async def build(**changes):
        areas = await house()
        assert await async_setup_component(hass, "assist_pipeline", {})
        engines = Ears(), Throat(), Wake()
        for component, engine in zip((stt, tts, wake_word), engines, strict=True):
            await hass.data[component.DATA_COMPONENT].async_add_entities([engine])
        from homeassistant.components import assist_pipeline as ap

        await ap.async_update_pipeline(
            hass,
            ap.async_get_pipeline(hass),
            **{
                "conversation_language": "fr",
                "language": "fr",
                "stt_engine": "stt.ears",
                "stt_language": "fr",
                "tts_engine": "tts.throat",
                "tts_language": "fr",
                "tts_voice": "lea",
                "wake_word_entity": "wake_word.wake",
                "wake_word_id": "nabu",
                **changes,
            },
        )
        return *areas, *engines

    with (
        patch("homeassistant.components.tts._get_cache_files", return_value={}),
        patch("homeassistant.components.tts.SpeechManager.async_init_cache"),
    ):
        yield build


async def listen(watcher, area_id, until=("end",), sound=LOUD, **options):
    """Speak into the microphone of a screen, and collect what happens."""
    result, events = await watcher.call(
        type=f"{DOMAIN}/listen", area_id=area_id, sample_rate=16000, **options
    )
    if not result["success"]:
        return result, events
    seen = []
    while not seen or seen[-1]["type"] not in until:
        event = await asyncio.wait_for(watcher.event(), 5)
        seen.append(event)
        if event["type"] == "ready" and sound is not None:
            handler = bytes([event["handler"]])
            await watcher.client.send_bytes(handler + sound)
            await watcher.client.send_bytes(handler)
    return seen[-1], seen


def scenes(events):
    return [e["scene"] for e in events if e["type"] == "scene"]


async def test_obeys_a_voice(hass, hass_client, assist, screen):
    """Microphone, gesture, then the voice of Assist, until the screen has said it."""
    salon, _, ears, throat, _ = await assist()
    watcher, _ = await screen(salon)
    end, events = await listen(watcher, salon)
    assert end["error"] is None
    assert ears.heard == LOUD
    assert hass.states.get(LAMP).state == "on"
    assert "pull" in steps(events)
    assert scenes(events)[0]["mood"] == "listen"
    assert "allume la lumière" in [s["text"] for s in scenes(events)]

    last = scenes(events)[-1]
    assert last["mood"] == "talk"
    answer = await (await hass_client()).get(last["speech"]["url"])
    assert answer.status == 200
    assert throat.said == (last["text"], "lea")

    # It keeps talking as long as the screen has not finished.
    brain = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    await later(hass, 8)
    assert brain.mood == "talk"
    await watcher.call(type=f"{DOMAIN}/spoken", speech_id=last["speech"]["id"])
    await later(hass, 2)
    assert brain.mood == "idle"


async def test_wakes_with_the_word_of_assist(hass, assist, screen):
    """The wake word of the pipeline brings it to the room that said it."""
    salon, chambre, *_ = await assist()
    await screen(salon)
    watcher, first = await screen(chambre)
    assert first["scene"]["area_id"] == salon
    end, events = await listen(watcher, chambre, wake=True, sound=LOUD * 3)
    assert events[0]["phrase"] == "Okay Nabu"
    assert end["error"] is None
    assert scenes(events)[0]["mood"] == "listen"
    assert scenes(events)[0]["area_id"] == chambre

    # Another screen heard the same word: only one answers.
    end, events = await listen(watcher, chambre, wake=True)
    assert end["error"] == "duplicate"
    assert not scenes(events)


async def test_waits_in_silence(hass, assist, screen):
    """Waiting for the word changes nothing, and stops with the screen."""
    salon, *_ = await assist()
    watcher, _ = await screen(salon)
    await listen(watcher, salon, until=("ready",), sound=None, wake=True)
    brain = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    assert brain.mood == "idle"
    result, _ = await watcher.call(type="unsubscribe_events", subscription=watcher.id)
    assert result["success"]

    # The same when it was already listening.
    await listen(watcher, salon, until=("listening",), sound=None)
    assert brain.mood == "listen"
    await watcher.call(type="unsubscribe_events", subscription=watcher.id)
    await hass.async_block_till_done()
    assert brain.mood == "idle"


async def test_understands_nothing(hass, assist, screen):
    """Only noise: it says so with its face."""
    salon, _, ears, *_ = await assist()
    ears.text = ""
    watcher, _ = await screen(salon)
    end, events = await listen(watcher, salon)
    assert end["error"] == "unheard"
    last = scenes(events)[-1]
    assert (last["mood"], last["problem"]) == ("doubt", "unheard")


async def test_explains_what_assist_lacks(hass, house, assist, screen):
    """No speech-to-text in Assist, or no such room."""
    salon, *_ = await assist(stt_engine=None, stt_language=None)
    watcher, _ = await screen(salon)
    end, _ = await listen(watcher, salon)
    assert end["error"]["code"] == "no_stt"
    end, _ = await listen(watcher, "nowhere")
    assert end["error"]["code"] == "not_found"


async def test_without_assist_pipeline(hass, house, screen):
    """Typed requests work without any voice."""
    salon, _ = await house()
    watcher, _ = await screen(salon)
    end, _ = await listen(watcher, salon)
    assert end["error"]["code"] == "no_stt"
    _, events = await watcher.call(
        type=f"{DOMAIN}/ask", text="allume la lumière", area_id=salon
    )
    assert scenes(events)[-1]["speech"] is None


async def test_another_voice(hass, assist, screen):
    """A voice of its own, none at all, and back to Assist if it disappears."""
    salon, *_ = await assist()
    watcher, first = await screen(salon)
    assert first["voice"] == {}

    async def choose(voice, **more):
        return await watcher.call(type=f"{DOMAIN}/choose", voice=voice, **more)

    tom = {"engine": "tts.throat", "language": "fr", "voice": "tom"}
    result, events = await choose(tom, sample="Bonjour")
    assert result["success"]
    assert events[0]["voice"] == tom
    assert scenes(events)[-1]["speech"]["url"]
    streams = hass.data["tts_manager"].token_to_stream
    assert list(streams.values())[-1].options["voice"] == "tom"

    for wrong in ({"engine": "tts.gone"}, {**tom, "language": "xx"}):
        result, _ = await choose(wrong)
        assert not result["success"]

    result, events = await choose({"engine": "none"}, sample="Bonjour")
    assert result["success"]
    assert scenes(events)[-1]["speech"] is None

    brain = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    brain.voice = {"engine": "tts.gone"}
    brain._talk("Bonjour", aloud=True)
    assert brain.speech
    assert list(streams.values())[-1].options["voice"] == "lea"
    result, _ = await choose({})
    assert result["success"]


async def test_a_new_request_cuts_the_speech(hass, assist, screen):
    """It stops talking to listen."""
    salon, *_ = await assist()
    watcher, _ = await screen(salon)
    _, events = await listen(watcher, salon)
    assert scenes(events)[-1]["speech"]
    _, events = await listen(watcher, salon, until=("listening",), sound=None)
    assert scenes(events)[0]["speech"] is None


async def test_speaks_while_the_shutter_moves(hass, assist, screen):
    """The sentence ends long before the crank: it goes on turning in silence."""
    salon, *_ = await assist()
    watcher, _ = await screen(salon)
    brain = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    hass.states.async_set("cover.volet", "closed", {"current_position": 0})
    brain._grab_crank(["cover.volet"], 100)
    brain._talk("J'ouvre", aloud=True)
    assert brain.speech
    await watcher.call(type=f"{DOMAIN}/spoken", speech_id=brain.speech["id"])
    await later(hass, 2)
    assert (brain.mood, brain.gesture.type) == ("act", "crank")
