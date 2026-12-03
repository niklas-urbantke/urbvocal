"""Kuratierte Voreinstellungen für die Trennung.

Die Oberfläche bietet nicht die über hundert Einzelmodelle von audio-separator
an, sondern wenige Voreinstellungen mit klarem Zweck. Wer mehr will, kann im
Expertenmodus ein beliebiges Einzelmodell wählen (siehe custom_preset).

Die Texte für Name und Beschreibung liegen in der Oberfläche (i18n), hier steht
nur die technische Seite.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field


@dataclass(frozen=True)
class Preset:
    id: str
    # Einzelmodell oder Liste für ein Ensemble
    models: tuple[str, ...]
    # Stems, die am Ende vorliegen, in Anzeigereihenfolge
    stems: tuple[str, ...]
    # Name eines Ensemble-Presets aus audio-separator, sonst None
    ensemble_preset: str | None = None
    # Grobe Einordnung für die Oberfläche: 1 schnell bis 3 langsam
    cost: int = 1
    recommended: bool = False
    tags: tuple[str, ...] = field(default_factory=tuple)

    def to_dict(self) -> dict:
        data = asdict(self)
        data["models"] = list(self.models)
        data["stems"] = list(self.stems)
        data["tags"] = list(self.tags)
        return data


PRESETS: tuple[Preset, ...] = (
    Preset(
        id="vocals_best",
        models=(
            "mel_band_roformer_instrumental_fv7z_gabox.ckpt",
            "bs_roformer_instrumental_resurrection_unwa.ckpt",
        ),
        stems=("vocals", "instrumental"),
        ensemble_preset="instrumental_clean",
        cost=3,
        recommended=True,
        tags=("two_stems", "ensemble"),
    ),
    Preset(
        id="vocals_standard",
        models=("model_bs_roformer_ep_317_sdr_12.9755.ckpt",),
        stems=("vocals", "instrumental"),
        cost=2,
        tags=("two_stems",),
    ),
    Preset(
        id="vocals_fast",
        models=("UVR-MDX-NET-Inst_HQ_5.onnx",),
        stems=("vocals", "instrumental"),
        cost=1,
        tags=("two_stems",),
    ),
    Preset(
        id="karaoke",
        models=(
            "mel_band_roformer_karaoke_aufr33_viperx_sdr_10.1956.ckpt",
            "mel_band_roformer_karaoke_gabox_v2.ckpt",
            "mel_band_roformer_karaoke_becruily.ckpt",
        ),
        stems=("vocals", "instrumental"),
        ensemble_preset="karaoke",
        cost=3,
        tags=("two_stems", "ensemble"),
    ),
    Preset(
        id="four_stems",
        models=("htdemucs_ft.yaml",),
        stems=("vocals", "drums", "bass", "other"),
        cost=2,
        tags=("multi_stems",),
    ),
    Preset(
        id="six_stems",
        models=("htdemucs_6s.yaml",),
        stems=("vocals", "drums", "bass", "guitar", "piano", "other"),
        cost=2,
        tags=("multi_stems",),
    ),
)

_BY_ID = {preset.id: preset for preset in PRESETS}

DEFAULT_PRESET_ID = "vocals_best"


def get_preset(preset_id: str) -> Preset | None:
    return _BY_ID.get(preset_id)


def custom_preset(model_filename: str) -> Preset:
    """Voreinstellung für ein frei gewähltes Einzelmodell. Die Stems ergeben sich erst beim Trennen."""
    return Preset(id=f"custom:{model_filename}", models=(model_filename,), stems=(), cost=2, tags=("custom",))


def resolve_preset(preset_id: str) -> Preset | None:
    if preset_id.startswith("custom:"):
        model = preset_id.removeprefix("custom:").strip()
        return custom_preset(model) if model else None
    return get_preset(preset_id)
