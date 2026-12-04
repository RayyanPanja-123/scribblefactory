"""voice presets become a library catalog (voice_presets): the built-in "In This Town (Deadpan Meme Narration)" is added once
to every library, only where the id is free, so it can be edited like any other preset.

Revision ID: 0008
Revises: 0007
"""
import json
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0008"
down_revision: Union[str, Sequence[str], None] = "0007"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

PRESET = {
    "id": "in_this_town_deadpan", "name": "In This Town (Deadpan Meme Narration)",
    "compressor": {"threshold_db": -18.0, "ratio": 4.0, "attack_ms": 5.0, "release_ms": 50.0},
    "silence_thresh_db": -38, "silence_min_ms": 100, "max_pause_ms": 300, "pitch_flatten_factor": 0.55,
    "pitch_shift_semitones": -1.0, "highpass_hz": 90, "presence_boost_hz": 2800, "presence_boost_db": 3.0,
    "speed_rate": 1.18, "target_lufs": -15.7, "true_peak_db": -2.5, "sfx_loop_bpm": 142, "sfx_repeats": 3,
}


def upgrade() -> None:
    conn = op.get_bind()
    have = conn.execute(sa.text("select 1 from catalog_item where kind = 'voice_presets' and item_id = :i"), {"i": PRESET["id"]}).first()
    if not have:
        conn.execute(sa.text("insert into catalog_item (kind, item_id, data) values ('voice_presets', :i, :d)"),
                     {"i": PRESET["id"], "d": json.dumps(PRESET)})


def downgrade() -> None:
    pass  # ordinary library data now
