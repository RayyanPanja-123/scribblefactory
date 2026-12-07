"""library props: save, delete, and who holds or uses one."""

import re
from pathlib import Path
from .schemas import (CustomProp)
from .io_actions import (load_actions)
from .io_catalog import (_put, _remove, load_props, prop_kinds)
from .io_series import (_cast_names, _cast_using, _clear_approvals, _stories_with)
from .io_world import (load_objects)


def unknown_cast_props(cast, library) -> list[str]:
    """'<cast id>: <kind>' for each held prop, its own or a look's, that is not in library/props.json"""
    known = set(prop_kinds(library))
    return [f"{c.id}: {p.kind}" for c in cast for ps in [c.props, *(lk.props or [] for lk in c.looks.values())]
            for p in ps if p.kind not in known]


def prop_holders(library, kind: str) -> list[tuple[Path, str]]:
    """(series.json, cast id) for every cast member, in every series of the library, holding a prop of this kind"""
    return _cast_using(library, "props", kind)


def save_prop(library, prop: CustomProp) -> list[str]:
    """add or replace a custom prop. A changed drawing changes the look of everyone holding it, so their cast
    approvals are cleared (like cast-edit). Returns "<slug>/<cast id>" for each approval cleared."""
    old = _put(library, "props.json", load_props(library), "props", prop)
    look = lambda p: (p.shapes, p.angle, p.grip)  # noqa: E731 - what a holder is drawn with (name and use_for are not)
    return _clear_approvals(prop_holders(library, prop.id)) if old and look(old) != look(prop) else []


def prop_users(library, kind: str) -> list[str]:
    """"<slug>/<part id>" for every story.md in the library with an @do line naming this prop (eat / give)"""
    # ponytail: whole-word match, so a cast id equal to the prop id also counts (blocks a delete, never breaks one)
    word = re.compile(rf"(?<![\w-]){re.escape(kind)}(?![\w-])")
    return _stories_with(library, lambda line: line.startswith("@do") and word.search(line))


def delete_prop(library, prop_id: str) -> None:
    """remove a custom prop; refused (ValueError) while any cast member holds it or any story's @do uses it"""
    _remove(library, "props.json", load_props(library), "props", prop_id,
            ("held by", lambda: _cast_names(prop_holders(library, prop_id))),
            ("used by @do in", lambda: prop_users(library, prop_id)),
            ("the held prop of World Item", lambda: [o.id for o in load_objects(library).objects if o.prop == prop_id]),
            ("required by action", lambda: [a.id for a in load_actions(library).actions if prop_id in a.requires_prop]))
