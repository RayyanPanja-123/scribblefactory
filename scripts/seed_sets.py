"""Add the sets in a seed file to a library's set catalog; sets whose id already exists are left alone (--update replaces them,
only the ids in the seed file). Never deletes.
Run (project venv): python scripts/seed_sets.py [--update] <library dir> [pipeline/scribble/seed/sets-heist.json]"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from pipeline.scribble import io  # noqa: E402
from pipeline.scribble.schemas import SetLibrary  # noqa: E402

update = "--update" in sys.argv
args = [a for a in sys.argv[1:] if a != "--update"]
library = Path(args[0])
seed = Path(args[1] if len(args) > 1 else Path(__file__).resolve().parent.parent / "pipeline/scribble/seed/sets-heist.json")
have = {s.id for s in io.load_sets(library).sets}
for s in SetLibrary.model_validate_json(seed.read_bytes()).sets:
    if s.id in have and not update:
        print("kept   ", s.id)
    else:
        io.save_set(library, s)
        print("updated" if s.id in have else "added  ", s.id)
