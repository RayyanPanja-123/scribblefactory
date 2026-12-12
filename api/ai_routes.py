"""What a chat AI needs to write a story: the story guide (by topic) and the live library list.
One source for the web app's copy buttons and the MCP server (api/mcp_http.py). Read only."""

import json

from fastapi import APIRouter, HTTPException
from fastapi.responses import PlainTextResponse

from api.catalogs import (
    action_catalog,
    creature_catalog,
    object_catalog,
    prop_catalog,
    set_catalog,
    wardrobe_catalog,
    world_catalog,
)
from api.core import ROOT, all_series
from api.sounds import sfx_catalog
from api.tts_routes import voices
from pipeline.scribble.io import load_series
from pipeline.scribble.schemas import WARDROBE_SLOTS

router = APIRouter()
DOCS = ROOT / "docs"
WRITER = DOCS / "story-writter"
FILMW = DOCS / "film-writer"
SCHEMAS = ["props", "sets", "creatures", "actions", "wardrobe", "objects"]

# topic -> files, in the order the web app's storyGuide() always used
GUIDE_FILES = {
    "story": [WRITER / "STORY_GUIDE.md"],
    "tts": [WRITER / "tts.md", WRITER / "tts-shorts.md", WRITER / "tts-long.md"],
    "library": [WRITER / "library.md"],
    "cast": [WRITER / "cast.md"],
    "script": [WRITER / "script.md"],
    "stage": [WRITER / "stage.md"],
    "film": [FILMW / "FILM_GUIDE.md"],
    "film-shots": [FILMW / "shots.md"],
    "film-kits": [FILMW / "kits.md"],       # + the live catalog
    "film-sound": [FILMW / "sound.md"],     # + the live sound list
    "film-review": [FILMW / "review.md"],
    "film-kit-dev": [FILMW / "kit-dev.md"],
}
FILM_TOPICS = [k for k in GUIDE_FILES if k.startswith("film")]
TOPICS = ["full", *(k for k in GUIDE_FILES if k not in FILM_TOPICS), *FILM_TOPICS, "package", "schemas"]


def _read(p) -> str:
    return p.read_text(encoding="utf-8").rstrip()


def _package() -> str:
    t = _read(DOCS / "story-package.md").replace("\n## ", "\n### ")
    return t.replace("# Story Package v1", "## Story Package format (v1)", 1)


def _schemas() -> str:
    lines = ["## Library item schemas (JSON Schema; one item of each list goes in the package section of the same name)"]
    lines += [f"{k.upper()}: {json.dumps(json.loads(_read(DOCS / 'schemas' / f'{k}.schema.json')), separators=(',', ':'))}" for k in SCHEMAS]
    return "\n\n".join(lines)


def film_catalog() -> str:
    from api.film_routes import catalog_text  # late: film_routes needs the pipeline's film stage

    return catalog_text(json.loads((ROOT / "film" / "catalog" / "kits.json").read_text(encoding="utf-8"))["kits"])


def guide_text(topic: str = "full") -> str:
    if topic == "package":
        return _package()
    if topic == "schemas":
        return _schemas()
    if topic in GUIDE_FILES:
        text = "\n\n".join(_read(p) for p in GUIDE_FILES[topic])
        if topic == "film-kits":
            return text + "\n" + film_catalog()
        if topic == "film-sound":
            return text + "\n" + "\n".join(f"- {e.id}: {e.purpose or e.name}" for e in sfx_catalog().sfx if not e.missing)
        return text
    if topic == "full":
        base = [_read(p) for k in ("story", "tts", "library", "cast", "script") for p in GUIDE_FILES[k]]
        return "\n\n".join([*base, "---", _package(), "---", _schemas(), ""])
    raise KeyError(topic)


def _use(x: dict) -> str:
    return f"; use for: {x['use_for']}" if x.get("use_for") else ""


def _wx(w) -> str:
    return f"{w['kind']} {w['intensity']}" if w else ""


def _tick(x: dict, extra: str = "") -> str:
    return f"`{x['id']}` ({x['name']}{extra}{_use(x)})"


def _set(x: dict) -> str:
    extra = (f", default weather {_wx(x['default_weather'])}" if x.get("default_weather") else "") + \
            (f", ambience {' + '.join(a['sound'] for a in x['ambience'])}" if x.get("ambience") else "")
    return _tick(x, extra)


def _cast(x: dict) -> str:
    looks = list((x.get("looks") or {}).keys())
    return f"`{x['id']}` ({x['name']}{'; looks: ' + ', '.join(f'`{k}`' for k in looks) if looks else ''})"


def _item(o: dict) -> str:
    if o.get("look") == "card":
        st = f"; states {'/'.join(o['states'])}" if o.get("states") else ""
        snd = "; has its own sound (bed or beat), no @sfx needed" if o.get("sounds") else ""
        return f"{o['id']} [drawn; {o.get('layer') or 'mid'}{st}{snd}]"
    return f"{o['id']} [built, set only; {o['category']}; {', '.join(o['capabilities']) or 'static'}; carry={o['carry_mode']}]"


def _action(a: dict) -> str:
    req = f"; ONLY while the character holds {' or '.join(a['requires_prop'])}: @hold it first" if a.get("requires_prop") else ""
    snd = "; makes its own sound in step with the movement, no @sfx needed" if a.get("sounds") else ""
    return f"`{a['id']}` ({a['name']}{_use(a)}{req}{snd})"


def library_list(standalone: bool = True) -> str:
    """the "LIBRARY INVENTORY" a story AI must read before using any id (mirror of the old web libraryRecords())"""
    dump = lambda m: m.model_dump(mode="json")  # noqa: E731
    sets, props, objs = dump(set_catalog()), dump(prop_catalog()), dump(object_catalog())["objects"]
    creatures, actions, wardrobe = dump(creature_catalog()), dump(action_catalog()), dump(wardrobe_catalog())
    worlds, sfx, tts = dump(world_catalog())["worlds"], dump(sfx_catalog())["sfx"], voices()
    indoor = [s for s in sets["custom"] if s["kind"] == "indoor"]
    outdoor = [s for s in sets["custom"] if s["kind"] == "outdoor"]
    casts = []
    for d in all_series():
        s = load_series(d / "series.json")
        if s.cast:
            casts.append(f"  - {s.title}: {', '.join(_cast(dump(c)) for c in s.cast)}")
    out = ["# LIBRARY INVENTORY",
           f"SETS ({len(sets['builtin']) + len(sets['custom'])})",
           f"built-in: {', '.join(s['id'] for s in sets['builtin'])}"
           + (f" | indoor: {', '.join(map(_set, indoor))}" if indoor else "")
           + (f" | outdoor: {', '.join(map(_set, outdoor))}" if outdoor else "")]
    if worlds:
        out += [f"WORLDS ({len(worlds)}; sets laid out on one map: film any of its sets as usual, @cam wide ascend on world shows the whole map)",
                "; ".join(f"`{w['id']}` ({w['name']}{_use(w)}): sets {', '.join(p['set'] for p in w['places'])}"
                          + (f"; routes for @go <place> via <route>: {', '.join(f'`{r['id']}` ({r['start']} to {r['end']}, {r['surface']})' for r in w['routes'])}" if w.get("routes") else "")
                          for w in worlds)]
    out += ['a set with "ambience" plays those sounds on its own while it is on screen: do not add @sfx for the same thing',
            "weather: clear, rain, snow, fog, wind, storm; intensity light, medium, heavy",
            "mood (@mood): tense, dark, flashback, bright, dawn, dusk, night, off",
            f"PROPS ({len(props['custom'])})", ", ".join(_tick(p) for p in props["custom"]),
            f"WORLD ITEMS ({len(objs)}; drawn ones go on stage with @item <tag>: <id>)",
            " | ".join(map(_item, objs)) if objs else "none yet",
            f"CREATURES ({len(creatures['builtin']) + len(creatures['custom'])})",
            ", ".join(f"{c['id']} ({c['rig']}{_use(c)})" for c in [*creatures["builtin"], *creatures["custom"]]),
            f"ACTIONS (@do; {len(actions['do']) + len(actions['custom'])})",
            f"built-in: {', '.join(actions['do'])}" + (f" | custom: {', '.join(map(_action, actions['custom']))}" if actions["custom"] else ""),
            "WARDROBE"]
    allw = [*wardrobe["builtin"], *wardrobe["custom"]]
    out.append(" | ".join(f"{s} " + (", ".join(f"`{w['id']}`" for w in allw if w["slot"] == s) or "(none yet)") for s in WARDROBE_SLOTS))
    anchor = {"end_on_line": "; ends as the line starts", "after_line": "; plays after the line is said"}
    out.append(f"SOUNDS (@sfx; {len(sfx)}): " + (", ".join(f"`{s['id']}` ({s['purpose'] or s['name']}{anchor.get(s['anchor'], '')})" for s in sfx) or "none yet"))
    out += ["CAST" + ("" if casts else ": none yet"), *casts]
    if tts["voices"]:
        en = [v for v in tts["voices"] if not v.get("lang") or v["lang"].startswith("en")]
        other = [v["id"] for v in tts["voices"] if v.get("lang") and not v["lang"].startswith("en")]
        names = ", ".join(f"`{v['id']}`" + (f" ({v['label']})" if v["label"] != v["id"] else "") for v in en)
        out += [f"TTS VOICES (cast voice acting: a cast member's \"voice\"; narrator default `{tts['default']}`)",
                " | ".join(x for x in (names, f"other languages: {', '.join(other)}" if other else "") if x)]
    out += ["", "Use ids exactly as listed. Unlisted items " + ("must be designed new." if standalone else "go in the Story Package.")]
    return "\n".join(out)


@router.get("/api/ai/guide", response_class=PlainTextResponse)
def get_guide(topic: str = "full"):
    """the story guide for a chat AI: topic full (everything), story, tts, library, cast, script, stage, package or schemas; for films: film, film-shots, film-kits, film-sound, film-review or film-kit-dev"""
    try:
        return guide_text(topic)
    except KeyError:
        raise HTTPException(404, f"unknown topic {topic!r}: {', '.join(TOPICS)}")


@router.get("/api/ai/library-list", response_class=PlainTextResponse)
def get_library_list(standalone: bool = True):
    """every set, prop, creature, action, wardrobe item, sound, world item, cast member and TTS voice by id"""
    return library_list(standalone)
