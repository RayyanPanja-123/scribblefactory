"""Run one CLI command in-process, and the part-scoped action every mutating route is built on."""


from fastapi import HTTPException
from pydantic import ValidationError

from api.core import part_json, part_path
from api.events import publish
from api.jobs import check_free
from pipeline.scribble import cli


def cli_call(*argv: str) -> None:
    """Run one CLI command in-process: its gates and validation become 409s."""
    try:
        args = cli.build_parser().parse_args(argv)
        args.func(args)
    except (cli.UserError, ValidationError) as e:
        raise HTTPException(409, str(e))
    except SystemExit:  # argparse rejected an argument (already validated by the request model; defensive)
        raise HTTPException(409, f"invalid arguments: {' '.join(argv)}")


def part_action(slug: str, part: str, *argv: str) -> dict:
    pdir = part_path(slug, part)
    check_free(slug, part)
    cli_call(*argv)
    publish("part-changed", {"slug": slug, "part": part})
    return part_json(pdir)
