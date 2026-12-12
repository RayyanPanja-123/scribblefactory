"""The CLI's argparse tree (pipeline.scribble.cli.build_parser). Commands are looked up on the cli module passed in,
so the handlers stay in cli.py and a test can still patch cli.cmd_*."""

import argparse
import sys
from typing import get_args

from .schemas import Expression
from .stages import STAGES

VOICE_TEST_TEXT = ("In this town everyone goes out to party on Friday night except me because I stay inside and practice "
                   "my dribbling. Huss. Huss. Huss.")


class Parser(argparse.ArgumentParser):
    def error(self, message):  # argparse defaults to exit 2, which we reserve for "not implemented"
        self.print_usage(sys.stderr)
        self.exit(1, f"error: {message}\n")


def _series_commands(sub, common, cmds) -> None:
    """series and parts: create, delete, export, move to the gallery"""
    c = sub.add_parser("new-series", parents=[common], help="create library/<slug>/series.json")
    c.add_argument("slug")
    c.add_argument("--title", required=True)
    c.set_defaults(func=cmds.cmd_new_series)

    c = sub.add_parser("new-part", parents=[common], help="add the next part to a series")
    c.add_argument("slug")
    c.add_argument("--title")
    c.set_defaults(func=cmds.cmd_new_part)

    c = sub.add_parser("delete-series", parents=[common],
                       help="delete a series: its whole folder, every part included (dry run unless --yes)")
    c.add_argument("slug")
    c.add_argument("--yes", action="store_true", help="really delete")
    c.set_defaults(func=cmds.cmd_delete_series)

    c = sub.add_parser("export", parents=[common],
                       help="write the database as JSON (settings without the Gemini key, catalogs, series, parts) "
                            "laid out as an old library: for backups and git diffs (default: library/export)")
    c.add_argument("--out", help="folder to write (replaced whole)")
    c.set_defaults(func=cmds.cmd_export)

    c = sub.add_parser("to-gallery", parents=[common],
                       help="move a series posted to YouTube and Instagram to the gallery: keep titles and "
                            "links, delete the rest (dry run unless --yes)")
    c.add_argument("slug")
    c.add_argument("--yes", action="store_true", help="really move it")
    c.set_defaults(func=cmds.cmd_to_gallery)

    c = sub.add_parser("delete-part", parents=[common],
                       help="delete a part: its whole folder and its series.json entry (dry run unless --yes)")
    c.add_argument("slug")
    c.add_argument("part")
    c.add_argument("--yes", action="store_true", help="really delete")
    c.set_defaults(func=cmds.cmd_delete_part)


def _cast_commands(sub, common, cmds) -> None:
    """a series' cast"""
    c = sub.add_parser("cast-add", parents=[common], help="add a character to a series cast")
    c.add_argument("slug")
    c.add_argument("id")
    c.add_argument("--name", required=True)
    c.add_argument("--color", required=True, help="outfit colour #rrggbb")
    c.add_argument("--eyes", choices=["dots", "half_closed"], default="dots")
    c.add_argument("--body", default="human", help="creature id (built in or library/creatures.json); human: the stickman")
    c.add_argument("--headless", choices=["yes", "no"], default="no", help="creatures with a stump: no head")
    c.set_defaults(func=cmds.cmd_cast_add)

    c = sub.add_parser("cast-edit", parents=[common], help="change a cast member (a new look clears its approval)")
    c.add_argument("slug")
    c.add_argument("id")
    c.add_argument("--name")
    c.add_argument("--top", choices=["plain", "suit", "tank", "shirt", "dress"])
    c.add_argument("--top-color", "--color", dest="top_color", help="top colour #rrggbb")
    c.add_argument("--accent", help="suit tie / dress hat ribbon colour #rrggbb, or none")
    c.add_argument("--number", help="chest number, 1-3 digits, or none")
    c.add_argument("--headwear", choices=["none", "flat_cap", "postman_cap", "bowler", "straw_hat", "wide_hat"])
    c.add_argument("--headwear-color", help="#rrggbb")
    c.add_argument("--legwear", choices=["none", "shorts", "ragged_shorts", "trousers"])
    c.add_argument("--legwear-color", help="#rrggbb")
    c.add_argument("--props", help='held props "kind:hand,kind:hand" (max 2, one per hand; ids in '
                                    'library/props.json), e.g. "clipboard:right,stopwatch:left", or none')
    c.add_argument("--default-expression", choices=list(get_args(Expression)))
    c.add_argument("--eyes", choices=["dots", "half_closed"])
    c.add_argument("--body", help="creature id (built in or library/creatures.json); human: the stickman")
    c.add_argument("--headless", choices=["yes", "no"], help="creatures with a stump: no head")
    c.set_defaults(func=cmds.cmd_cast_edit)


def _voice_commands(sub, common, cmds) -> None:
    """voices and the TTS server"""
    c = sub.add_parser("set-voice", parents=[common], help="set the series voice name and/or TTS narrator voice")
    c.add_argument("slug")
    c.add_argument("--name")
    c.add_argument("--tts", help="the narrator's Kokoro voice id (settings tts_voices), or none: settings tts_voice")
    c.add_argument("--speed", type=float, default=1.0, help="with --tts: 0.5..2.0")
    c.add_argument("--fx", help="'off', in_this_town or a voice preset id: audio effect on the narrator's clips (the preset's "
                   "defaults; fine-tune in the web app)")
    c.set_defaults(func=cmds.cmd_set_voice)

    c = sub.add_parser("voice-test", parents=[common], help="speak a line with any TTS voice through a voice preset, into a WAV")
    c.add_argument("preset", help="a voice preset id (the Voices page), in_this_town, or off for the plain voice")
    c.add_argument("--voice", help="a Kokoro voice id (settings tts_voices); default: settings tts_voice")
    c.add_argument("--speed", type=float, default=1.0)
    c.add_argument("--text", default=VOICE_TEST_TEXT)
    c.add_argument("--out", help="the WAV to write; default voice-test-<preset>-<voice>.wav here")
    c.set_defaults(func=cmds.cmd_voice_test)

    c = sub.add_parser("cast-voice", parents=[common],
                       help="a cast member's TTS voice for their spoken lines (\"<id>: line\" in story.md)")
    c.add_argument("slug")
    c.add_argument("id")
    c.add_argument("voice", help="a server voice id (scribble tts-voices), or none: the narrator's voice")
    c.add_argument("--speed", type=float, default=1.0, help="0.5..2.0")
    c.set_defaults(func=cmds.cmd_cast_voice)

    c = sub.add_parser("set-voice-source", parents=[common],
                       help="a part's voice: recorded (upload voice.mp3) or tts (the tts stage makes it)")
    c.add_argument("slug")
    c.add_argument("part")
    c.add_argument("source", choices=["recorded", "tts"])
    c.set_defaults(func=cmds.cmd_set_voice_source)

    c = sub.add_parser("record-compile", parents=[common],
                       help="the approved recorded lines (Voice > Record narration) -> cleaned and joined into voice.mp3")
    c.add_argument("slug")
    c.add_argument("part")
    c.set_defaults(func=cmds.cmd_record_compile)

    c = sub.add_parser("tts-settings", parents=[common], help="show / set the TTS server settings")
    c.add_argument("--url", help="the Kokoro server, e.g. http://192.168.1.6:8765 ('' turns TTS off)")
    c.add_argument("--voice", help="default narrator voice id")
    c.add_argument("--gap", type=float, help="seconds of silence between script lines")
    c.add_argument("--tag", help="cache tag: change it to make every clip again")
    c.set_defaults(func=cmds.cmd_tts_settings)

    c = sub.add_parser("tts-voices", parents=[common], help="list the TTS server's voices")
    c.set_defaults(func=cmds.cmd_tts_voices)

    c = sub.add_parser("tts-cache-prune", parents=[common], help="delete cached TTS clips no part uses")
    c.add_argument("--yes", action="store_true", help="delete (default: only report)")
    c.set_defaults(func=cmds.cmd_tts_cache_prune)


def _pipeline_commands(sub, common, cmds) -> None:
    """style, status and the pipeline stages up to rendering"""
    c = sub.add_parser("set-style", parents=[common], help="set the series style preset (refused once locked)")
    c.add_argument("slug")
    c.add_argument("--preset", required=True)
    c.set_defaults(func=cmds.cmd_set_style)

    c = sub.add_parser("status", parents=[common], help="show series and part status")
    c.add_argument("slug")
    c.set_defaults(func=cmds.cmd_status)

    c = sub.add_parser("run", parents=[common], help="run one pipeline stage for a part")
    c.add_argument("slug")
    c.add_argument("part")
    c.add_argument("--stage", required=True, choices=list(STAGES))
    c.add_argument("--force", action="store_true", help="re-run even if up to date")
    c.set_defaults(func=cmds.cmd_run)

    c = sub.add_parser("set-engine", parents=[common],
                       help="a part's engine: stick (the story engine) or film (a bespoke Three.js film in film/)")
    c.add_argument("slug")
    c.add_argument("part")
    c.add_argument("engine", choices=["stick", "film"])
    c.set_defaults(func=cmds.cmd_set_engine)

    c = sub.add_parser("check-story", parents=[common],
                       help="check story.md (directives, cast, sets, actions, props, approvals, changed words) "
                            "without voice or timing; exit 0 ready, 1 problems")
    c.add_argument("slug")
    c.add_argument("part")
    c.set_defaults(func=cmds.cmd_check_story)

    c = sub.add_parser("render", parents=[common], help="full render in parallel chunks (resumable) -> frames/")
    c.add_argument("slug")
    c.add_argument("part")
    c.add_argument("--workers", type=int, default=None,
                   help="parallel browser processes (default: library/settings.json, auto: recommended for this PC)")
    c.add_argument("--force", action="store_true", help="delete all frames and render again")
    c.add_argument("--swiftshader", action="store_true", help="software WebGL instead of the GPU")
    c.add_argument("--keep-plan", action="store_true", help="render the current story.json without planning it again")
    c.set_defaults(func=cmds.cmd_render)

    c = sub.add_parser("cast-sheet", parents=[common],
                       help="render cast members (default: all) -> <series>/cast/<id>.png, <id>-idle.png")
    c.add_argument("slug")
    c.add_argument("ids", nargs="*", help="only these cast ids")
    c.set_defaults(func=cmds.cmd_cast_sheet)

    c = sub.add_parser("render-stills", parents=[common], help="render one still per shot -> part-NN/stills-sheet.png")
    c.add_argument("slug")
    c.add_argument("part")
    c.add_argument("--keep-plan", action="store_true", help="render the current story.json without planning it again")
    c.set_defaults(func=cmds.cmd_render_stills)


def _review_commands(sub, common, cmds) -> None:
    """approvals, series settings, posting, cleanup"""
    c = sub.add_parser("approve", parents=[common], help="approve a part's voice, stills or final")
    c.add_argument("slug")
    c.add_argument("part")
    c.add_argument("what", choices=["voice", "stills", "final"])
    c.set_defaults(func=cmds.cmd_approve)

    c = sub.add_parser("cleanup", parents=[common],
                       help="delete what only made final.mp4 (frames, audio stems, captions.ass) "
                            "of a part whose final is approved; approving the final does this automatically")
    c.add_argument("slug")
    c.add_argument("part")
    c.set_defaults(func=cmds.cmd_cleanup)

    c = sub.add_parser("approve-cast", parents=[common], help="approve a cast member after checking the cast sheet")
    c.add_argument("slug")
    c.add_argument("cast_id")
    c.set_defaults(func=cmds.cmd_approve_cast)

    c = sub.add_parser("set-captions", parents=[common], help="burned-in captions on or off for a series")
    c.add_argument("slug")
    c.add_argument("state", choices=["on", "off"])
    c.set_defaults(func=cmds.cmd_set_captions)

    c = sub.add_parser("set-caption-words", parents=[common], help="most words on screen at once in a series' captions (2-7, default 5)")
    c.add_argument("slug")
    c.add_argument("words", type=int, choices=range(2, 8))
    c.set_defaults(func=cmds.cmd_set_caption_words)

    c = sub.add_parser("set-cta", parents=[common], help="spooky like & subscribe flicker on or off for a series (needs captions on)")
    c.add_argument("slug")
    c.add_argument("state", choices=["on", "off"])
    c.set_defaults(func=cmds.cmd_set_cta)

    c = sub.add_parser("set-aspect", parents=[common], help="frame shape for a series: 9:16 (Shorts) or 16:9")
    c.add_argument("slug")
    c.add_argument("aspect", choices=["9:16", "16:9"])
    c.set_defaults(func=cmds.cmd_set_aspect)

    c = sub.add_parser("mark-posted", parents=[common], help="record a posted link")
    c.add_argument("slug")
    c.add_argument("part")
    c.add_argument("platform", choices=["youtube", "instagram"])
    c.add_argument("--url", required=True)
    c.add_argument("--date", help="YYYY-MM-DD (default: today, UTC)")
    c.add_argument("--force", action="store_true", help="replace an existing entry")
    c.set_defaults(func=cmds.cmd_mark_posted)

    c = sub.add_parser("reopen", parents=[common], help="start a part over: clear its posts, approvals and stages")
    c.add_argument("slug")
    c.add_argument("part")
    c.set_defaults(func=cmds.cmd_reopen)

    c = sub.add_parser("clean-frames", parents=[common],
                       help="delete frames/ once final.mp4 is finished; --posted: of every posted part")
    c.add_argument("slug", nargs="?")
    c.add_argument("part", nargs="?")
    c.add_argument("--posted", action="store_true", help="every part approved final and posted on YouTube and "
                                                         "Instagram (of <slug>, else the whole library); dry run")
    c.add_argument("--yes", action="store_true", help="with --posted: really delete")
    c.set_defaults(func=cmds.cmd_clean_frames)


def build(cmds) -> Parser:
    """the parser; cmds is the module holding the cmd_* handlers"""
    common = Parser(add_help=False)
    common.add_argument("--library", help="library root (default: $SCRIBBLE_LIBRARY or ./library)")
    p = Parser(prog="python -m pipeline.scribble.cli")
    sub = p.add_subparsers(dest="command", required=True)
    for add in (_series_commands, _cast_commands, _voice_commands, _pipeline_commands, _review_commands):
        add(sub, common, cmds)
    return p
