from urbvocal_engine.presets import DEFAULT_PRESET_ID, PRESETS, get_preset, resolve_preset


def test_default_preset_exists_and_is_recommended():
    preset = get_preset(DEFAULT_PRESET_ID)
    assert preset is not None and preset.recommended


def test_preset_ids_are_unique():
    ids = [preset.id for preset in PRESETS]
    assert len(ids) == len(set(ids))


def test_ensembles_list_several_models():
    for preset in PRESETS:
        if preset.ensemble_preset:
            assert len(preset.models) >= 2


def test_custom_preset_resolves_model():
    preset = resolve_preset("custom:htdemucs.yaml")
    assert preset is not None and preset.models == ("htdemucs.yaml",)
    assert resolve_preset("custom:") is None
    assert resolve_preset("gibt_es_nicht") is None
