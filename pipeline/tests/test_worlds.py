"""worlds: sets laid out on one map (schemas/library.py World, io.save_world, the stage hashes)"""
import pytest
from pydantic import ValidationError

from pipeline.scribble import io
from pipeline.scribble.schemas import CustomSet, World


def world(**kw):
    base = {"id": "plains", "name": "Plains", "places": [{"set": "countryside", "at": [0, 0]},
                                                         {"set": "dirt_road", "at": [90, -10], "heading": 20}]}
    return World(**{**base, **kw})


def test_world_rules():
    assert world().places[1].heading == 20
    with pytest.raises(ValidationError, match="appears twice"):
        world(places=[{"set": "orchard", "at": [0, 0]}, {"set": "orchard", "at": [50, 0]}])
    with pytest.raises(ValidationError, match="less than 20 units apart"):
        world(places=[{"set": "orchard", "at": [0, 0]}, {"set": "stadium", "at": [10, 5]}])
    with pytest.raises(ValidationError, match="stands on the stage of countryside"):
        world(landmarks=[{"shape": "mound", "at": [3, 0, -2], "size": [20, 0.5], "color": "#888888"}])
    with pytest.raises(ValidationError, match="takes 2 size values"):
        world(landmarks=[{"shape": "mound", "at": [0, 0, -80], "size": [20], "color": "#888888"}])
    peak = world(landmarks=[{"shape": "mountain", "at": [0, 0, -150], "size": [60, 55], "color": "#6fae4a"}])
    assert peak.landmarks[0].shape == "mountain"
    with pytest.raises(ValidationError, match="mountain takes 2 size values"):
        world(landmarks=[{"shape": "mountain", "at": [0, 0, -150], "size": [60], "color": "#6fae4a"}])
    far = world(landmarks=[{"shape": "mound", "at": [0, 0, -120], "size": [60, 0.6], "color": "#8a7f6a"}])
    assert far.model_dump()["landmarks"][0]["outline"] is True
    assert "landmarks" not in world().model_dump()  # left out when empty


def test_routes():
    road = {"id": "high-road", "start": "countryside", "end": "dirt_road", "via": [[40, -30]], "surface": "road", "width": 4}
    w = world(routes=[road])
    assert w.routes[0].surface == "road" and "routes" not in world().model_dump()
    with pytest.raises(ValidationError, match="not a place of this world"):
        world(routes=[{**road, "end": "orchard"}])
    with pytest.raises(ValidationError, match="two different places"):
        world(routes=[{**road, "end": "countryside"}])
    with pytest.raises(ValidationError, match="route ids must be unique"):
        world(routes=[road, {**road, "surface": "river"}])
    with pytest.raises(ValidationError):
        world(routes=[{**road, "surface": "air"}])


def test_save_world_checks_sets(tmp_path):
    io.save_world(tmp_path, world())
    assert io.world_of_set(tmp_path, "dirt_road").id == "plains"
    assert io.world_of_set(tmp_path, "orchard") is None
    with pytest.raises(ValueError, match="unknown set 'nowhere'"):
        io.save_world(tmp_path, world(id="x", places=[{"set": "nowhere", "at": [0, 0]}]))
    io.save_world(tmp_path, world(id="other", name="Other", places=[{"set": "dirt_road", "at": [40, 0]}]))  # shared across worlds
    io.save_world(tmp_path, world(name="Plains again"))  # the same id replaces
    assert sorted((w.id, w.name) for w in io.load_worlds(tmp_path).worlds) == [("other", "Other"), ("plains", "Plains again")]
    io.delete_world(tmp_path, "plains")
    io.delete_world(tmp_path, "other")
    assert io.load_worlds(tmp_path).worlds == []


def test_set_in_a_world_cannot_be_deleted(tmp_path):
    io.save_set(tmp_path, CustomSet(id="farm", name="Farm", kind="outdoor", floor="#8cc152", back="#9fd3f5"))
    io.save_world(tmp_path, world(places=[{"set": "farm", "at": [0, 0]}]))
    with pytest.raises(ValueError, match="farm is still placed in world plains"):
        io.delete_set(tmp_path, "farm")
    io.delete_world(tmp_path, "plains")
    io.delete_set(tmp_path, "farm")


def test_no_worlds_leaves_hashes_alone(tmp_path):
    assert io.catalog_bytes(tmp_path, "worlds.json") is None  # a library without worlds hashes as before
