"""Add the library items the Test Lab "02 Sound tests" part needs: two outdoor sets with ambience, a world joining them with
wind, an action that plays a sound on every pass, and a card item with a bed and a beat that throws sparks. Only `test-*` ids,
added or replaced; nothing else is touched or deleted. Uses sounds already in library/sfx (night_crickets, ship_horn, click,
fire_whoosh, howling_wind).
Run (project venv): python scripts/seed_sound_tests.py <library dir>"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from pipeline.scribble import io, sfx  # noqa: E402
from pipeline.scribble.schemas.library import (Ambience, ActionSound, CustomAction, CustomSet, ItemSound, World,  # noqa: E402
                                               WorldObject, WorldPlace, Route)

library = Path(sys.argv[1])
have = set(sfx.by_id(library))
need = {"night_crickets", "ship_horn", "click", "fire_whoosh", "howling_wind"}
if missing := sorted(need - have):
    sys.exit(f"missing sounds in {library}/sfx: {', '.join(missing)}")


def outdoor(sid, name, floor, sky, ambience):
    pieces = [{"shape": "cyl", "at": [-3, 1.5, -3], "size": [0.1, 0.15, 3], "color": "#7b5132"},
              {"shape": "ball", "at": [-3, 3.1, -3], "size": [0.9], "color": "#4caf50"},
              {"shape": "box", "at": [3, 0.6, -3], "size": [1.6, 1.2, 1.0], "color": "#8a5a32"},
              {"shape": "mound", "at": [10, -1, -40], "size": [14, 0.3], "color": "#98a86e", "backdrop": True}]
    return CustomSet(id=sid, name=name, kind="outdoor", floor=floor, back=sky, pieces=pieces, ambience=ambience,
                     use_for="Test Lab: a place with its own sound bed")


io.save_set(library, outdoor("test-forge", "Test Forge", "#9a8a6a", "#c8d6e0", [Ambience(sound="night_crickets", volume=0.8)]))
io.save_set(library, outdoor("test-harbour", "Test Harbour", "#5a8ab0", "#b9dff2", [Ambience(sound="ship_horn", volume=0.6)]))
io.save_world(library, World(
    id="sound-world", name="Sound World", use_for="Test Lab: the distance mix (two places with ambience, wind from the sky)",
    places=[WorldPlace(set="test-forge", at=(0, 0)), WorldPlace(set="test-harbour", at=(120, 20))],
    routes=[Route(id="quay-road", start="test-forge", end="test-harbour", via=[(60, -10)], surface="road", width=4)],
    high_ambience=[Ambience(sound="howling_wind", volume=0.7)]))
io.save_action(library, CustomAction(
    id="test-hammer", name="Test Hammer", use_for="Test Lab: a sound on every pass", duration=1.0, loop=True,
    keys=[{"t": 0, "arms": [[-16, 0], [150, 20]]}, {"t": 0.5, "arms": [[-16, 0], [20, 10]], "ease": "back-out"}, {"t": 1.0, "arms": [[-16, 0], [150, 20]]}],
    sounds=[ActionSound(at=0.5, sound="click", volume=1.0)]))
io.save_object(library, WorldObject(
    id="test-brazier", name="Test Brazier", look="card", draw="crystal", size=1.2, layer="mid", states=["lit", "out"],
    emitters=[{"kind": "fire", "at": [0, 0.5], "when": ["lit"], "scale": 1}],
    sounds=[ItemSound(sound="fire_whoosh", volume=0.5, when=["lit"]),
            ItemSound(sound="click", volume=0.7, when=["lit"], every=1.2, burst="sparks")]))
print("added: sets test-forge, test-harbour; world sound-world; action test-hammer; item test-brazier")
