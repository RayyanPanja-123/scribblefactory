"""library/voices.json: voice presets (audio effects on a narrator's clips)."""

from typing import Literal
from pydantic import Field, field_validator
from .base import Strict, VoicePresetId


class VoiceCompressor(Strict):
    threshold_db: float = Field(default=-18.0, ge=-60, le=0)
    ratio: float = Field(default=4.0, ge=1, le=20)
    attack_ms: float = Field(default=5.0, ge=0.01, le=2000)
    release_ms: float = Field(default=50.0, ge=0.01, le=9000)


class VoicePreset(Strict):
    """one voice effect preset (library catalog voice_presets): the settings of voicefx.apply_voice_preset"""
    id: VoicePresetId
    name: str = Field(min_length=1, max_length=80)
    voice: str | None = Field(default=None, max_length=60, description="Kokoro voice the editor previews it with (not applied to series)")
    compressor: VoiceCompressor = VoiceCompressor()
    silence_thresh_db: float = Field(default=-38, ge=-90, le=-10, description="below this level is silence")
    silence_min_ms: float = Field(default=100, ge=10, le=2000, description="only pauses longer than this are cut")
    max_pause_ms: float = Field(default=30, ge=0, le=1000, description="a cut pause is left this long")
    pitch_flatten_factor: float = Field(default=0.5, ge=0, le=1, description="0 keeps the intonation, 1 is a monotone")
    pitch_shift_semitones: float = Field(default=2.0, ge=-12, le=12)
    highpass_hz: float = Field(default=90, ge=0, le=500)
    presence_boost_hz: float = Field(default=2800, ge=500, le=10000)
    presence_boost_db: float = Field(default=3.0, ge=-12, le=12)
    speed_rate: float = Field(default=1.18, ge=0.5, le=2, description="tempo, pitch unchanged")
    target_lufs: float = Field(default=-14.0, ge=-30, le=-6)
    true_peak_db: float = Field(default=-1.0, ge=-6, le=0)
    sfx_loop_bpm: float = Field(default=142, ge=40, le=300, description="beat of an appended SFX tail")
    sfx_repeats: int = Field(default=3, ge=1, le=16)


class VoicePresetLibrary(Strict):
    schema_version: Literal[1] = 1
    voice_presets: list[VoicePreset] = []  # named like its catalog kind, as every library model

    @field_validator("voice_presets")
    @classmethod
    def _unique(cls, v):
        if dupes := sorted({o.id for o in v if sum(q.id == o.id for q in v) > 1}):
            raise ValueError(f"voice preset ids must be unique: {', '.join(dupes)}")
        return v
