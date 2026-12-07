"""Story packages (docs/story-package.md): one paste -> assets, cast, series, parts."""


from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from api.core import lib
from api.events import publish
from api.jobs import check_no_jobs
from pipeline.scribble import package

router = APIRouter()


class PackageText(BaseModel):
    text: str


class PackageIssue(BaseModel):
    section: str  # META, PROPS ... CAST, "PART 2 SCRIPT", "PART 2 VOICE", START, END
    line: int | None  # in the pasted text
    message: str


class PackageItem(BaseModel):
    id: str
    name: str
    data: dict  # the item as it will be saved (props.json ... series.json cast entry): the review page previews it


class PackagePart(BaseModel):
    number: int
    title: str
    words: int
    story: str  # story.md
    voice: str  # script-for-tts.txt


class PackageSeries(BaseModel):
    title: str
    slug: str
    was: str | None  # the slug it asked for, when that was taken


class PackageResult(BaseModel):
    ok: bool
    series: PackageSeries | None
    props: list[PackageItem]
    sets: list[PackageItem]
    creatures: list[PackageItem]
    actions: list[PackageItem]
    wardrobe: list[PackageItem] = []
    cast: list[PackageItem]
    renames: dict[str, dict[str, str]]  # props / sets / creatures / actions: package id -> imported id
    parts: list[PackagePart]
    warnings: list[PackageIssue]
    errors: list[PackageIssue]


@router.post("/api/packages/validate", response_model=PackageResult)
def validate_package(body: PackageText):
    """dry run: what the package would create, its warnings and errors (section + pasted-text line). Writes nothing."""
    return package.summary(package.parse(body.text, lib()))


@router.post("/api/packages/import", response_model=PackageResult)
def import_package(body: PackageText):
    """all or nothing: new assets, then the series with its cast and parts (story.md + script-for-tts.txt).
    Never overwrites: a clashing id or slug gets a suffix. 409 when the package has errors (validate lists them)."""
    check_no_jobs()  # it writes the library's item files, which feed every render
    try:
        r = package.import_package(body.text, lib())
    except package.PackageError as e:
        raise HTTPException(409, f"package has errors, nothing was written: {e}")
    for kind in ("props", "sets", "creatures", "actions", "wardrobe"):
        publish(f"{kind}-changed", {"id": None})
    publish("series-changed", {"slug": r["series"]["slug"]})
    return package.summary(r)
