from urbvocal_engine.separation import collect_stems, normalize_stem_name


def test_aliases_are_normalized():
    assert normalize_stem_name("Vocals") == "vocals"
    assert normalize_stem_name("Instrumental") == "instrumental"
    assert normalize_stem_name("No Vocals") == "instrumental"
    assert normalize_stem_name("Lead Guitar") == "lead_guitar"


def test_vocals_and_other_become_instrumental(tmp_path):
    for stem in ("Vocals", "Other"):
        (tmp_path / f"song_({stem})_model.wav").write_bytes(b"x")
    produced = ["song_(Vocals)_model.wav", "song_(Other)_model.wav"]

    stems = collect_stems(tmp_path, produced)

    assert set(stems) == {"vocals", "instrumental"}
    assert stems["instrumental"].name == "instrumental.wav"
    assert stems["instrumental"].exists()


def test_four_stems_keep_their_names(tmp_path):
    produced = []
    for stem in ("Vocals", "Drums", "Bass", "Other"):
        name = f"song_({stem})_htdemucs_ft.wav"
        (tmp_path / name).write_bytes(b"x")
        produced.append(str(tmp_path / name))

    stems = collect_stems(tmp_path, produced)

    assert set(stems) == {"vocals", "drums", "bass", "other"}


def test_folders_are_expanded_to_audio_files(tmp_path):
    from urbvocal_engine.jobs import expand_inputs

    album = tmp_path / "Album"
    (album / "CD 2").mkdir(parents=True)
    (album / "b.mp3").write_bytes(b"x")
    (album / "CD 2" / "a.FLAC").write_bytes(b"x")
    (album / "cover.jpg").write_bytes(b"x")

    found = expand_inputs([str(album)])

    assert [p.name for p in found] == ["b.mp3", "a.FLAC"] or [p.name for p in found] == ["a.FLAC", "b.mp3"]
    assert all(p.suffix.lower() in {".mp3", ".flac"} for p in found)
