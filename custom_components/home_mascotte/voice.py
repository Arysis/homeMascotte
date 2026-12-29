"""Ears and voice: Assist listens and speaks, the mascot lends its body.

Speech-to-text, wake word and voice are the ones of the preferred Assist pipeline.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterable, Callable
import logging
from typing import Any

from homeassistant.core import Context, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError

_LOGGER = logging.getLogger(__name__)

SILENT = "none"

# Codes of Assist, and what the screens know how to explain.
ERRORS = {
    "wake-engine-missing": "no_wake",
    "wake-provider-missing": "no_wake",
    "stt-provider-missing": "no_stt",
    "stt-no-text-recognized": "unheard",
    "duplicate_wake_up_detected": "duplicate",
}


class VoiceError(HomeAssistantError):
    """Assist cannot listen."""

    def __init__(self, code: str) -> None:
        """Keep the code for the screens."""
        super().__init__(f"Assist cannot listen: {code}")
        self.code = code


@callback
def async_pipeline(hass: HomeAssistant) -> Any:
    """Return the preferred Assist pipeline, if there is one."""
    # Assist pipelines are optional: typed requests work without them.
    if "assist_pipeline" not in hass.config.components:
        return None
    from homeassistant.components import assist_pipeline

    try:
        return assist_pipeline.async_get_pipeline(hass)
    except assist_pipeline.PipelineNotFound:
        return None


async def async_check(hass: HomeAssistant, wake: bool) -> str | None:
    """Make sure Assist can listen, and return the wake word phrase."""
    pipeline = async_pipeline(hass)
    if pipeline is None or not pipeline.stt_engine:
        raise VoiceError("no_stt")
    if not wake:
        return None
    from homeassistant.components import wake_word

    entity_id = pipeline.wake_word_entity or wake_word.async_default_entity(hass)
    entity = entity_id and wake_word.async_get_wake_word_detection_entity(
        hass, entity_id
    )
    if not entity:
        raise VoiceError("no_wake")
    try:
        async with asyncio.timeout(5):
            words = await entity.get_supported_wake_words()
    except TimeoutError:
        raise VoiceError("no_wake") from None
    if pipeline.wake_word_id:
        words = [word for word in words if word.id == pipeline.wake_word_id]
    return (words[0].phrase or words[0].name) if words else None


async def async_run(
    hass: HomeAssistant,
    stream: AsyncIterable[bytes],
    on_event: Callable[[str, dict[str, Any]], None],
    *,
    wake: bool,
    context: Context,
    conversation_id: str | None,
    device_id: str,
) -> None:
    """Listen once: wait for the wake word if asked, then a request, and obey it.

    The sound must be 16 kHz, 16 bits, mono.
    """
    from homeassistant.components import assist_pipeline as ap, stt

    pipeline = async_pipeline(hass)
    if pipeline is None:
        raise VoiceError("no_stt")
    await ap.async_pipeline_from_audio_stream(
        hass,
        context=context,
        event_callback=lambda event: on_event(event.type.value, event.data or {}),
        stt_metadata=stt.SpeechMetadata(
            language=pipeline.stt_language or pipeline.language,
            format=stt.AudioFormats.WAV,
            codec=stt.AudioCodecs.PCM,
            bit_rate=stt.AudioBitRates.BITRATE_16,
            sample_rate=stt.AudioSampleRates.SAMPLERATE_16000,
            channel=stt.AudioChannels.CHANNEL_MONO,
        ),
        stt_stream=stream,
        pipeline_id=pipeline.id,
        conversation_id=conversation_id,
        # No timeout: the screen decides how long it stays attentive.
        wake_word_settings=ap.WakeWordSettings(audio_seconds_to_buffer=0),
        device_id=device_id,
        start_stage=ap.PipelineStage.WAKE_WORD if wake else ap.PipelineStage.STT,
        # The mascot speaks by itself, to be able to use another voice.
        end_stage=ap.PipelineStage.INTENT,
    )


@callback
def _create(
    hass: HomeAssistant, engine: str, language: str | None, voice: str | None
) -> Any:
    from homeassistant.components import tts

    options = {tts.ATTR_PREFERRED_FORMAT: "mp3"}
    if voice:
        options[tts.ATTR_VOICE] = voice
    return tts.async_create_stream(hass, engine, language, options)


@callback
def async_validate(hass: HomeAssistant, voice: dict[str, str]) -> None:
    """Refuse a voice that Home Assistant does not have."""
    if not voice or voice["engine"] == SILENT:
        return
    if "tts" not in hass.config.components:
        raise ValueError("No text-to-speech")
    try:
        _create(hass, voice["engine"], voice.get("language"), voice.get("voice"))
    except HomeAssistantError as err:
        raise ValueError(str(err)) from err


@callback
def async_speech(hass: HomeAssistant, text: str, voice: dict[str, str]) -> str | None:
    """Return the address of a text said aloud, or None to stay silent.

    An empty voice is the one of Assist, which also replaces a voice that is gone.
    """
    if (
        not text.strip()
        or voice.get("engine") == SILENT
        or "tts" not in hass.config.components
    ):
        return None
    wanted = []
    if voice:
        wanted.append((voice["engine"], voice.get("language"), voice.get("voice")))
    if (pipeline := async_pipeline(hass)) and pipeline.tts_engine:
        wanted.append((pipeline.tts_engine, pipeline.tts_language, pipeline.tts_voice))
    for engine, language, name in wanted:
        try:
            stream = _create(hass, engine, language, name)
        except HomeAssistantError as err:
            _LOGGER.warning("Voice %s of %s is not available: %s", name, engine, err)
            continue
        stream.async_set_message(text)
        return stream.url
    return None
