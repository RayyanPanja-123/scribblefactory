"""CLI handlers for a series' cast: add, edit, approve, and the held-props parser."""




from .io import (atomic_write_json, cast_body_problems, cast_render_current, prop_kinds, save_series, unknown_cast_props)
from .schemas import CastMember, utcnow
from .cli_parser import VOICE_TEST_TEXT, Parser  # noqa: F401 (re-exported)
from .cli_common import UserError, library_root, load_existing_series


def cmd_cast_add(args) -> int:
    f, series = load_existing_series(args)
    if any(c.id == args.id for c in series.cast):
        raise UserError(f"cast id {args.id!r} already exists in {args.slug}")
    new = CastMember(id=args.id, name=args.name, top={"color": args.color}, eyes=args.eyes, body=args.body,
                     headless=args.headless == "yes")
    if problems := cast_body_problems([new], library_root(args)):
        raise UserError(problems[0])
    series.cast.append(new)
    save_series(f, series)
    print(f"added {args.id} to {args.slug} cast")
    return 0


def cmd_cast_edit(args) -> int:
    f, series = load_existing_series(args)
    i = next((i for i, c in enumerate(series.cast) if c.id == args.id), None)
    if i is None:
        raise UserError(f"cast id {args.id!r} not in {args.slug} (cast: {', '.join(c.id for c in series.cast) or '-'})")
    # flag -> (section, field) of the cast entry; section None = top level
    fields = {"name": (None, "name"), "eyes": (None, "eyes"), "default_expression": (None, "default_expression"),
              "top": ("top", "style"), "top_color": ("top", "color"), "accent": ("top", "accent_color"),
              "number": ("top", "number"), "headwear": ("headwear", "kind"), "headwear_color": ("headwear", "color"),
              "legwear": ("legwear", "kind"), "legwear_color": ("legwear", "color"),
              "props": (None, "props"), "body": (None, "body"), "headless": (None, "headless")}
    changes = {k: getattr(args, k) for k in fields if getattr(args, k) is not None}
    if not changes:
        raise UserError("nothing to change: give at least one of " + ", ".join(f"--{k.replace('_', '-')}" for k in fields))
    old = series.cast[i]
    data = old.model_dump()
    for k, v in changes.items():
        section, name = fields[k]
        (data[section] if section else data)[name] = None if v == "none" and name in ("accent_color", "number") else v
    if args.props is not None:
        data["props"] = parse_props(args.props)
    if args.headless is not None:
        data["headless"] = args.headless == "yes"
    if args.body and args.headless is None:
        data["headless"] = False  # a new body starts with its head on (the new one may have no stump)
    new = CastMember.model_validate(data)  # validates colours, kinds, number
    if problems := cast_body_problems([new], library_root(args)):
        raise UserError(problems[0])
    if unknown := unknown_cast_props([new], library_root(args)):
        raise UserError(f"unknown prop {unknown[0].split(': ')[1]!r} (props: {', '.join(prop_kinds(library_root(args)))})")
    if new.look() != old.look() and old.approved_at:
        new.approved_at = None
        print(f"note: {args.id}'s look changed, so its approval was cleared: re-render it (cast-sheet {args.slug} {args.id}), "
              f"then approve-cast {args.slug} {args.id}")
    series.cast[i] = new
    # write directly: save_series would restore the approval cleared above (it only ever adds approvals)
    atomic_write_json(f, series.model_dump(mode="json"))
    print(f"updated {args.id}: {', '.join(f'{k}={v}' for k, v in changes.items())}")
    return 0


def parse_props(text: str) -> list[dict]:
    """--props "clipboard:right,stopwatch:left" | "none" -> [{"kind", "hand"}] (the schema checks kinds and hands)"""
    if text.strip() == "none":
        return []
    out = []
    for item in filter(None, (x.strip() for x in text.split(","))):
        kind, _, hand = item.partition(":")
        if not hand:
            raise UserError(f"--props: {item!r} needs a hand, e.g. {kind}:right")
        out.append({"kind": kind.strip(), "hand": hand.strip()})
    if not out:
        raise UserError('--props: give "kind:hand,..." or none')
    return out


def cmd_approve_cast(args) -> int:
    f, series = load_existing_series(args)
    c = next((c for c in series.cast if c.id == args.cast_id), None)
    if c is None:
        raise UserError(f"cast id {args.cast_id!r} not in {args.slug} (cast: {', '.join(x.id for x in series.cast) or '-'})")
    if c.approved_at:
        print(f"{c.id} already approved at {c.approved_at:%Y-%m-%d %H:%M} UTC (kept)")
        return 0
    if not cast_render_current(f.parent, c):
        raise UserError(f"{c.id} has no render of its current look: run cast-sheet {args.slug} {c.id}, check it, "
                        f"then approve")
    c.approved_at = utcnow()
    save_series(f, series)
    print(f"{c.id} approved")
    return 0
