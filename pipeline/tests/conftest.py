"""Every test session opens the real library's database read-only: a test that reaches it by mistake can read but
never write. Tests needing real data take a copy (helpers.library_copy)."""

import pytest

from pipeline.scribble import db, validate
from pipeline.scribble.stages import shots
from pipeline.tests.helpers import REAL_LIBRARY

db.read_only(REAL_LIBRARY)


@pytest.fixture
def long_shots(monkeypatch):
    """tests written for 3 s shots (a walk needs room, a fixture story has 2 s shots): the old 90-frame cap.
    The real cap (45) has its own tests in test_shots and test_validate."""
    monkeypatch.setattr(validate, "MAX_SHOT_FRAMES", 90)
    monkeypatch.setattr(shots, "MAX_SHOT_FRAMES", 90)
