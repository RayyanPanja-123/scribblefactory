"""CLI handlers for voices: series and cast voices, voice source, the TTS server settings and cache."""


import json
import shutil
from pathlib import Path


from . import db, settings
from .io import (all_parts, load_part, save_part,
                 save_series)
from .cli_parser import VOICE_TEST_TEXT, Parser  # noqa: F401 (re-exported)
from .cli_common import UserError, library_root, load_existing_series, part_dir


def cmd_set_voice(args) -> int:
    if args.name is None and args.tts is None and args.fx is None:
        raise UserError("set-voice needs --name, --tts and/or --fx")
    f, series = load_existing_series(args)
    if args.name is not None:
        series.voice.voice_name = args.name
    if args.tts == "none":
        series.voice.tts = None
    elif args.tts is not None:
        from .schemas import TtsVoice
        known = settings.load(library_root(args))["tts_voices"]
        if args.tts not in known:
            raise UserError(f"unknown TTS voice {args.tts!r} (known: {', '.join(known)}; scribble tts-voices refreshes "
                            "the list from the server)")
        old = series.voice.tts
        series.voice.tts = TtsVoice(id=args.tts, speed=args.speed, fx=old.fx if old else None)  # keeps its effect
    if args.fx is not None:
        from .schemas import VoiceFx
        if not series.voice.tts:
            raise UserError("--fx needs a TTS narrator voice (--tts)")
        series.voice.tts.fx = None if args.fx == "off" else VoiceFx(preset=args.fx)
    save_series(f, series)
    v = series.voice
    print(f"{args.slug} voice: {v.voice_name!r}, TTS narrator: {f'{v.tts.id} at {v.tts.speed}x' if v.tts else 'default'}")
    return 0


def cmd_cast_voice(args) -> int:
    """a cast member's TTS voice for their spoken lines ("<id>: line"); none: the narrator's voice reads them"""
    f, series = load_existing_series(args)
    c = next((c for c in series.cast if c.id == args.id), None)
    if c is None:
        raise UserError(f"cast id {args.id!r} not in {args.slug} (cast: {', '.join(x.id for x in series.cast) or '-'})")
    if args.voice == "none":
        c.voice = None
    else:
        from .schemas import TtsVoice
        known = settings.load(library_root(args))["tts_voices"]
        if args.voice not in known:
            raise UserError(f"unknown TTS voice {args.voice!r} (known: {', '.join(known)}; scribble tts-voices "
                            "refreshes the list from the server)")
        c.voice = TtsVoice(id=args.voice, speed=args.speed, fx=c.voice.fx if c.voice else None)
    save_series(f, series)  # the look is unchanged: the approval stays
    print(f"{args.slug} {c.id} voice: {f'{c.voice.id} at {c.voice.speed}x' if c.voice else 'the narrator'}")
    return 0


def cmd_voice_test(args) -> int:
    """a line spoken by any server voice through a voice preset, written to a WAV: for trying presets and voices"""
    from . import tts, voicefx
    from .schemas import VoiceFx
    lib = library_root(args)
    voice = args.voice or settings.load(lib)["tts_voice"]
    fx = None if args.preset == "off" else VoiceFx(preset=args.preset)
    raw = tts.clips(lib, [(args.text, voice, args.speed)], tts.config(lib))[0]
    out = Path(args.out or f"voice-test-{args.preset}-{voice}.wav")
    shutil.copyfile(voicefx.process(raw, fx, tts.cache_dir(lib), lib), out)
    print(f"{out}  ({voice}, preset {args.preset})")
    return 0


def cmd_set_voice_source(args) -> int:
    pdir = part_dir(args)
    p = load_part(pdir / "part.json")
    p.voice_source = args.source
    save_part(pdir / "part.json", p)
    print(f"{args.slug} {args.part} voice: {args.source}"
          + (" (run --stage tts makes voice.mp3)" if args.source == "tts" else " (upload voice.mp3)"))
    return 0


def cmd_record_compile(args) -> int:
    from . import recording
    from .schemas import Approvals
    from .stages.runner import StageError
    pdir = part_dir(args)
    try:
        recording.compile(pdir)
    except StageError as e:
        raise UserError(str(e))
    p = load_part(pdir / "part.json")  # a new voice, as an upload is: it checks again and everything after it is approved again
    p.stages.import_check.status = "pending"
    p.approvals = Approvals()
    save_part(pdir / "part.json", p, drop_approvals=True)
    (pdir / "stills-sheet.png").unlink(missing_ok=True)
    return 0


def cmd_tts_settings(args) -> int:
    lib, values = library_root(args), {}
    if args.url is not None:
        values["tts_url"] = args.url.strip().rstrip("/")
    if args.voice is not None:
        values["tts_voice"] = args.voice
    if args.gap is not None:
        if not 0 <= args.gap <= 2:
            raise UserError("--gap: 0..2 seconds")
        values["tts_line_gap"] = args.gap
    if args.tag is not None:
        values["tts_model_tag"] = args.tag
    if values:
        db.put_settings(lib, values)
    s = settings.load(lib)
    for k in ("tts_url", "tts_voice", "tts_voices", "tts_line_gap", "tts_model_tag", "tts_server_fp"):
        print(f"{k}: {s[k]}")
    return 0


def cmd_tts_voices(args) -> int:
    """the server's voices (GET /v1/voices, saved to settings), or the last list seen when it does not answer"""
    from . import tts
    lib = library_root(args)
    cfg = tts.config(lib)
    if not tts.server_state(lib, cfg):
        print(f"warning: {cfg['url']} not answering; the voices it had last time:")
    print("\n".join(cfg["voices"]))
    return 0


def cmd_tts_cache_prune(args) -> int:
    """delete cached clips no part's voice-tts.json uses (a clip of an edited line, an old voice or tag)"""
    from . import tts
    lib = library_root(args)
    used = set()
    for _, pdir in all_parts(lib):
        m = pdir / "voice-tts.json"
        if m.is_file():
            used |= {ln["clip"] for ln in json.loads(m.read_text(encoding="utf-8"))["lines"]}
    gone = [f for f in tts.cache_dir(lib).glob("*.wav") if f.stem not in used]
    size = sum(f.stat().st_size for f in gone)
    for f in gone:
        if args.yes:
            f.unlink()
    print(f"{'deleted' if args.yes else 'would delete'} {len(gone)} unused clips ({size / 1e6:.1f} MB)"
          + ("" if args.yes else "; --yes to delete"))
    return 0
