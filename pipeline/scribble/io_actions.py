"""library custom actions: load, save, delete, who uses one."""

import re
from .schemas import (ACTIONS, ActionLibrary, CustomAction)
from .io_catalog import (_load_library, _put, _remove, prop_kinds)
from .io_series import (_stories_with)


def load_actions(library) -> ActionLibrary:
    """library/actions.json (custom actions: keyframes the stickman plays, shared by every series); none yet: empty"""
    return _load_library(library, "actions.json", ActionLibrary)


def custom_actions(library) -> dict[str, CustomAction]:
    """library/actions.json by id: what @do may ask for besides the built-in actions"""
    return {a.id: a for a in load_actions(library).actions}


def custom_moves(library) -> dict[str, float]:
    """custom action id -> its move (units/s, - backward) for the ones that cross the stage (validate's moves)"""
    return {k: a.move for k, a in custom_actions(library).items() if a.move}


def action_users(library, action_id: str) -> list[str]:
    """"<slug>/<part id>" for every story.md in the library with an @do clause using this action"""
    used = re.compile(rf":\s*{re.escape(action_id)}\s*(,|$)")  # a clause's action follows its colon
    return _stories_with(library, lambda line: line.startswith("@do") and used.search(line))


def save_action(library, action: CustomAction) -> None:
    """add or replace a custom action (in-place moves: no cast approval depends on them). requires_prop must name
    library props (ValueError)"""
    if missing := [k for k in action.requires_prop if k not in prop_kinds(library)]:
        raise ValueError(f"requires_prop: not in the prop library: {', '.join(missing)}")
    _put(library, "actions.json", load_actions(library), "actions", action)


def delete_action(library, action_id: str) -> None:
    """remove a custom action; refused (ValueError) while any story.md uses it in an @do"""
    _remove(library, "actions.json", load_actions(library), "actions", action_id,
            ("used by", lambda: action_users(library, action_id)))


def unknown_actions(story, library) -> list[str]:
    """actor actions in a story.json that are neither built in nor in library/actions.json (the engine would throw)"""
    known = set(ACTIONS) | set(custom_actions(library))
    return sorted({a.action for s in story.shots for a in s.actors} - known)
