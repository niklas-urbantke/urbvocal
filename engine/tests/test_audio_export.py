import numpy as np
import pytest
import soundfile as sf

from urbvocal_engine.audio_export import EncodeOptions, MixInput, render_mix, unique_path


def test_mix_is_scaled_below_full_scale(tmp_path, write_tone):
    a = write_tone("a.wav", 0.8)
    b = write_tone("b.wav", 0.8)
    target = tmp_path / "mix.wav"

    render_mix([MixInput(a, 1.0), MixInput(b, 1.0)], target, EncodeOptions(format="wav", bit_depth=24))

    data, rate = sf.read(str(target))
    assert rate == 44100
    assert np.max(np.abs(data)) <= 1.0
    assert np.max(np.abs(data)) > 0.9


def test_muted_inputs_are_skipped(tmp_path, write_tone):
    a = write_tone("a.wav", 0.5)
    b = write_tone("b.wav", 0.5, frequency=1000)
    target = tmp_path / "solo.flac"

    render_mix([MixInput(a, 1.0), MixInput(b, 0.0)], target, EncodeOptions(format="flac", bit_depth=16))

    original, _ = sf.read(str(a))
    result, _ = sf.read(str(target))
    assert np.allclose(original, result, atol=1e-3)


def test_mp3_export_creates_file(tmp_path, write_tone):
    a = write_tone("a.wav", 0.5)
    target = tmp_path / "out.mp3"
    render_mix([MixInput(a, 1.0)], target, EncodeOptions(format="mp3", mp3_bitrate=192))
    assert target.stat().st_size > 1000


def test_all_muted_is_rejected(tmp_path, write_tone):
    a = write_tone("a.wav", 0.5)
    with pytest.raises(ValueError):
        render_mix([MixInput(a, 0.0)], tmp_path / "x.wav", EncodeOptions())


def test_unique_path_appends_counter(tmp_path):
    (tmp_path / "Song - Gesang.wav").write_bytes(b"")
    assert unique_path(tmp_path, "Song - Gesang", "wav").name == "Song - Gesang (2).wav"


def test_typed_extension_selects_format(tmp_path):
    from urbvocal_engine.audio_export import resolve_target_file

    target, options = resolve_target_file(tmp_path / "Mein Mix.MP3", EncodeOptions(format="wav"))
    assert target.name == "Mein Mix.MP3" and options.format == "mp3"


def test_missing_extension_is_appended(tmp_path):
    from urbvocal_engine.audio_export import resolve_target_file

    target, options = resolve_target_file(tmp_path / "Karaoke Version 2", EncodeOptions(format="flac"))
    assert target.name == "Karaoke Version 2.flac" and options.format == "flac"
