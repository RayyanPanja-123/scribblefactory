# ruff: noqa: F401  (re-exports: the commands cli_parser looks up here, and names other code imports from cli)
"""scribblefactory CLI. Run: python -m pipeline.scribble.cli <command> [--library DIR]

Exit codes: 0 ok, 1 user error or stage failed, 2 not implemented.

The handlers live in cli_series / cli_cast / cli_voice / cli_pipeline / cli_review (shared helpers in cli_common) and
the argparse tree in cli_parser; this module is the entry point and re-exports them.
"""

import sys

from pydantic import ValidationError

from . import cli_parser
from .cli_parser import VOICE_TEST_TEXT, Parser
from .cli_common import (
    UserError,
    library_root,
    load_existing_series,
    part_dir,
    series_dir,
)
from .cli_series import (
    cmd_delete_part,
    cmd_delete_series,
    cmd_export,
    cmd_new_part,
    cmd_new_series,
    cmd_status,
    cmd_to_gallery,
)
from .cli_cast import (
    cmd_approve_cast,
    cmd_cast_add,
    cmd_cast_edit,
)
from .cli_voice import (
    cmd_cast_voice,
    cmd_record_compile,
    cmd_set_voice,
    cmd_set_voice_source,
    cmd_tts_cache_prune,
    cmd_tts_settings,
    cmd_tts_voices,
    cmd_voice_test,
)
from .cli_pipeline import (
    cmd_cast_sheet,
    cmd_check_story,
    cmd_render,
    cmd_render_stills,
    cmd_run,
    cmd_set_engine,
    cmd_set_style,
)
from .cli_review import (
    cmd_approve,
    cmd_clean_frames,
    cmd_cleanup,
    cmd_mark_posted,
    cmd_reopen,
    cmd_set_aspect,
    cmd_set_caption_words,
    cmd_set_captions,
    cmd_set_cta,
)


def build_parser() -> Parser:
    return cli_parser.build(sys.modules[__name__])


def main(argv=None) -> int:
    for stream in (sys.stdout, sys.stderr):  # a redirected Windows console is cp1252: never crash on a message
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")
    args = build_parser().parse_args(argv)
    try:
        return args.func(args)
    except (UserError, ValidationError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
