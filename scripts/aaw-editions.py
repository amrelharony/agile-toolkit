"""
Turn the owner's illustrated Agile at Work Weekly editions into folders the
portal's import page reads (Settings > Comics > Import a batch).

    python scripts/aaw-editions.py --source <zip|folder> [--source ...] --out <folder>
        [--manuscript <master.md> ...] [--from N] [--to N] [--part-size 400]
        [--hold AAW-335 ...] [--themes scripts/aaw_track_themes.json]
    python scripts/aaw-editions.py --check --source <zip|folder> [--source ...]
        [--manuscript <master.md> ...] [--from N] [--to N] [--hold ...]

A source is a zip, a folder, or a zip holding more zips. Every edition_index.csv
found at any depth is one batch: its panel_index.csv sits beside it, and every
file either names is relative to that folder:

    edition_index.csv  edition_id,title,panel_count,strip_width,strip_height,
                       manuscript_ratio,strip_file,field_note_file,strip_sha256
                       [,manuscript_file]
    panel_index.csv    edition_id,panel,file,left,top,right,bottom,width,height,sha256

The consolidated download is an archive of archives with an index of its own:
an edition_index.csv with source_zip_member, strip_member and panel_members
columns. Wherever a zip or folder holds one, that index decides. Each of its
rows is one edition, read from the nested zip its source_zip_member names: the
strip_member, checked against the row's strip_bytes and strip_sha256; the
panel_members, in reading order; and the field_note_member of the zip that
field_note_zip_member names. The other zips in the index's folder and below it
(backups, galleries) are never read, so they add no duplicates; the report
counts them. Zips elsewhere in the source (a part zip beside an unzipped
archive) are read as any others. An edition listed twice in the index is an
error, and only its first row is read. A nested zip is opened only when it
holds an edition this run keeps (--from/--to, --hold), once, and is gone again
after. Its own index, whatever its name's case, is in one of three layouts:

    A  edition_index.csv and panel_index.csv, as a batch's above
    B  Panel_Index.csv  edition,title,format,panel,strip_path,panel_path,
                        width_px,height_px,left,top,right,bottom,panel_sha256
    C  Panel_Index.csv  edition,title,panel,format,width,height,file,sha-256

Every panel needs a row there (same edition, panel number and file) whose
sha256 matches its bytes and whose width and height are its PNG's, and the
panel counts of both indexes must agree. A and B give each panel's box. C gives
none, so its boxes come from the corner rule the archive's strips follow: each
panel is a crop of its strip pushed into a corner, P1 top left, P2 top right,
P3 bottom left and P4 bottom right; a pair is P1 and P2; a single panel is the
whole strip; all placed by the PNG sizes of the strip and its panels. A C
edition whose panels can't sit so (a single panel smaller than its strip, a
panel bigger than it, panels that would overlap, a count other than 1, 2 or 4)
is skipped. The strip's ratio is A's manuscript_ratio or the "(1:1)" in B's and
C's format. A field-note file named for its edition (field_notes/AAW-049.md) is
read whole; from a combined one (Tuesday_Field_Notes.md) comes the section whose
## or ### heading starts with the row's field_note_catalog_id, else its
edition_id (AAW-100 isn't AAW-1000), up to the next heading.

This writes, in parts of at most --part-size editions (the importer takes 400):

    <out>/part-01/editorial/stories.json  the editions, in the shape import-weekly.ts reads
    <out>/part-01/art/AAW-001-P01.png ... each panel's bytes exactly, never re-encoded
    <out>/report.md, <out>/report.json    what was found, written, held and skipped, and why

In stories.json each edition's strip is {width, height, ratio}; its share_crop
(the 1200 x 630 share image's source) and each panel's box are {x, y, width,
height}, whole strip pixels from the strip's top left corner. Text fields hold
plain text: markdown bold, italics, inline code and backslash escapes are
unwrapped, keeping their words.

The field note comes from the zip (its field_notes/ file, or the one an
archive's row names), else the manuscript's, and is split at "Try this week:"
into the lesson and the Try line. Track, cast and each panel's staging and
dialogue come from the edition's own manuscript/ file, else from the
--manuscript master files ("## AAW-1601 - Title" sections).
Dialogue is 'Speaker: "line"' pairs, optionally separated by " | ", " / " or
"| Dialogue:"; a storyboard line is "Panel N (Role): ..." or, for one panel,
"Single Panel (Role): ...". Cast and speakers are mapped to the 30 canonical
names: unknown cast is dropped, unknown speakers are kept as written, and both
are listed. --themes maps each track to one or two of the site's theme codes; a
track it doesn't know gets none and is listed, so the file can be extended. An
edition is marked reviewed only when its storyboard has a staging line for every
panel of its art, every panel's dialogue was read in full and every speaker is
one of the cast; otherwise the report lists it under "Not reviewed", with why.

When an edition is in more than one source, the latest wins: by the YYYY-MM-DD
date in the name of the zip or folder holding its edition_index.csv (an archived
edition's nested zip; never a parent's; with none, the date of its newest file),
then its Part_NN number, then its newest file's time, then the order the
--source options were given.
Every duplicate is listed with the rule that decided it. Copies that differ yet
tie on all of these (two zips in one folder source, say) are an error. An
edition outside the run with a copy in an archive's nested zip that the run
didn't open is listed unranked (that zip's newest file is unknown), its art
compared by the strips' checksums alone.

Every panel's and strip's SHA-256 is checked against the csvs. An edition with a
missing, unreadable or mismatched file is skipped and listed, and the run ends
non-zero, as it does for a --hold that matches no edition in the sources (a
typo would let through the edition it meant to hold); warnings (a long Try
line, a note outside 40-80 words, an unreviewed edition) don't. --check does
all of it and prints the report, writing nothing: run it on new zips first.
--from/--to keep only those edition numbers, and --hold leaves editions out.
The output folder must be new or empty, and outside this repository or any
other git working tree: the art is the owner's and is never committed.

Standard library only.
"""

import argparse
import csv
import hashlib
import io
import json
import math
import os
import posixpath
import re
import shutil
import struct
import sys
import tempfile
import time
import zipfile
import zlib
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = os.path.realpath(HERE.parent)
DEFAULT_THEMES = HERE / "aaw_track_themes.json"

MAX_PART_SIZE = 400  # MAX_IMPORT_STORIES in src/lib/comics/import-weekly.ts
SHARE_RATIO = 1200 / 630  # the share image, as shareCrop in src/lib/comics/image-pipeline.ts
TOP_ROW_SLACK = 12
TRY_MAX = 400
LESSON_MAX = 800  # STORY_LIMITS.lesson
TITLE_MAX = 120  # STORY_LIMITS.title
NOTE_WORDS = (40, 80)
LISTED = 40  # entries per list in report.md; report.json has them all
MAX_DEPTH = 4  # zips inside zips

# The canonical cast, exactly as src/lib/vip/cast.generated.ts names it.
CAST = (
    "Amr",
    "Ahwa Cup",
    "Zombie Backlog",
    "Dependable Beaver",
    "Capacity Camel",
    "Scope Creep Cat",
    "Requirement Chameleon",
    "Dinosaur",
    "Rubber Duck Analyst",
    "Value Falcon",
    "Firefighter Fox",
    "Data Ghost",
    "Feature Factory Hamster",
    "Silo Hedgehog",
    "HiPPO",
    "Meeting Monkey",
    "Experiment Mouse",
    "Overengineering Octopus",
    "Perfectionist Owl",
    "Captain Blocker Ox",
    "Customer Voice Parrot",
    "Vanity Metrics Peacock",
    "Deadline Rabbit",
    "Dependency Spider",
    "Agile Sticky",
    "Technical Debt Termite",
    "Retrospective Turtle",
    "Blame Game Wolf",
    "Assurance Badger",
    "Automation Raccoon",
)
# Besides each name's last word ("Parrot", "Raccoon", "Sticky"), which is unique.
EXTRA_ALIASES = {
    "Ninja": "Amr",  # retired names, per the manuscripts' house rules
    "DoD Beaver": "Dependable Beaver",
    "Tired Zombie": "Zombie Backlog",
    "Zombie": "Zombie Backlog",
    "Ahwa": "Ahwa Cup",
    "Rubber Duck": "Rubber Duck Analyst",
    "Duck": "Rubber Duck Analyst",
    "Scope Creep": "Scope Creep Cat",
    "Feature Factory": "Feature Factory Hamster",
    "Captain Blocker": "Captain Blocker Ox",
    "Blocker Ox": "Captain Blocker Ox",
    "Sticky Note": "Agile Sticky",
    "Tech Debt Termite": "Technical Debt Termite",
    "Debt Termite": "Technical Debt Termite",
    "Vanity Peacock": "Vanity Metrics Peacock",
    "Customer Parrot": "Customer Voice Parrot",
}

EDITION_ID = re.compile(r"^\s*AAW-(\d{1,6})\s*$", re.I)
DATE = re.compile(r"(?<!\d)(\d{4}-\d{2}-\d{2})(?!\d)")
PART = re.compile(r"(?<![A-Za-z])part[ _-]?(\d+)", re.I)
HEADING = re.compile(r"^\s{0,3}(#{1,6})\s+(.*\S)\s*$")
# Three or more digits: "### AAW-29 - Assurance Badger" is a cast entry, not an edition.
EDITION_HEADING = re.compile(r"^AAW-(\d{3,})\b\s*(?:[\u2014\u2013\-\u00b7:|]+\s*)?(.*)$")
ESCAPE = re.compile(r"\\([!-/:-@\[-`{-~])")  # markdown backslash escapes (Google Docs adds them)
ESCAPED = 0xE000  # an escaped character waits in the private use area while markup is unwrapped
CODE_MARK, CODE_MARK_LAST = 0xE100, 0xF8FF  # and so does each inline code span, kept as written
ESCAPES = re.compile(r"[\ue000-\ue07f]")
CODE_MARKS = re.compile(r"[\ue100-\uf8ff]")
CODE_SPAN = re.compile(r"(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)")
BOLD = re.compile(r"\*\*")
# "\[Disabled\]" exported as display maths: "$$ Disabled $$" (AAW-018 P3 in the 1600 master).
DISPLAY_MATH = re.compile(r"\$\$\s*([^$\d\s][^$]*?)\s*\$\$(?:\s+(?=[.,;:!?]))?")
STRONG_UNDERSCORE = re.compile(r"(?<![\w])__(?![\s_])(.+?)(?<![\s_])__(?!\w)")
EMPHASIS = re.compile(r"(?<![\w*])\*(?![\s*])(.+?)(?<![\s*])\*(?![\w*])|(?<![\w])_(?![\s_])(.+?)(?<![\s_])_(?!\w)")
RULE = re.compile(r"^[-*_]{3,}$")
FIELD_LINE = re.compile(r"\b(?:track|pillar|cast)\s*:", re.I)
# "Panel 2 (Turn): ..." or, in a one-panel edition, "Single Panel (Diagram Satire): ..."
PANEL_LINE = re.compile(
    r"^\s*(?:[*+\-\u2022]\s+)?(?:Single[\s\-]+Panel|Panel\s+(\d+))\s*(?:\(([^)]*)\))?\s*[:.\-\u2013\u2014]\s*(.*)$",
    re.I,
)
DIALOGUE_SPLIT = re.compile(r"\s*\|\s*Dialogue\s*:\s*", re.I)
DIALOGUE_LOOSE = re.compile(r"(?:^|\s)Dialogue\s*:\s*", re.I)
NO_DIALOGUE = re.compile(r"^[(\[]?\s*(?:none|silent|no dialogue|no speech|n/a)\b", re.I)
# A speaker starts with neither a space nor a pair separator, so "/ Name" can't be one.
SPEAKER = r"[^\s:\"\u201c\u201d|/][^:\"\u201c\u201d|]{0,79}?"
# Between pairs: nothing, " | ", " / " (or a run of them) or "| Dialogue:".
PAIR_GAP = r"(?:[|/][|/\s]*)?(?:Dialogue\s*:\s*)?"
PAIR_STRICT = re.compile(
    rf"(?P<speaker>{SPEAKER})\s*:\s*(?:\"(?P<a>.*?)\"|\u201c(?P<b>.*?)\u201d)"
    rf"(?=\s*(?:\([^)]*\)\s*)?(?:[\s.,;|/\u2013\u2014\-]*$|{PAIR_GAP}{SPEAKER}\s*:\s*[\"\u201c]))",
    re.I,
)
PAIR_LOOSE = re.compile(rf"(?P<speaker>{SPEAKER})\s*:\s*[\"\u201c](?P<a>.*?)[\"\u201d]")
# What may sit between and around pairs without being dialogue the parse missed.
PAIR_RESIDUE = re.compile(r"\([^)]*\)|\bDialogue\s*:", re.I)
MISSED = re.compile(r"[\w\"\u201c\u201d]")
# A parsed line holding another 'Speaker: "' may have swallowed the next pair: someone checks it.
SWALLOWED = re.compile(r":\s*[\"\u201c]")
SPEAKER_TRIM = " \t,;&.\u2013\u2014-/|"
TRY = re.compile(r"\*{0,2}\s*try this week\s*\*{0,2}\s*:\s*\*{0,2}\s*", re.I)
THEME_CODE = re.compile(r"^T(?:0[1-9]|1[0-2])$")
TRACK_KEY = re.compile(r"^[A-Za-z]{1,3}\d{1,3}$")
KNOWN_RATIOS = (("1:1", 1.0), ("16:9", 16 / 9), ("4:3", 4 / 3), ("3:4", 3 / 4), ("9:16", 9 / 16),
                ("3:2", 3 / 2), ("2:3", 2 / 3), ("2:1", 2.0))
EDITION_COLUMNS = ("edition_id", "panel_count", "strip_width", "strip_height")
PANEL_COLUMNS = ("edition_id", "panel", "file", "left", "top", "width", "height", "sha256")
# A consolidated archive's own index: these columns tell it from a batch's edition_index.csv.
ARCHIVE_COLUMNS = ("source_zip_member", "strip_member", "panel_members")
ARCHIVE_REQUIRED = ("edition_id",) + ARCHIVE_COLUMNS + (
    "strip_bytes", "strip_sha256", "archived_panel_count", "storyboard_panel_count")
# A nested zip's panel index in any of the archive's three layouts: each field and the columns that hold it.
NESTED_FIELDS = {
    "edition": ("edition_id", "edition"),
    "panel": ("panel",),
    "file": ("file", "panel_path"),
    "width": ("width", "width_px"),
    "height": ("height", "height_px"),
    "sha256": ("sha256", "sha-256", "panel_sha256"),
}
BOX_COLUMNS = ("left", "top", "right", "bottom")
FORMAT_RATIO = re.compile(r"\(\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*\)")  # "4-Panel (1:1)"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


# ---------------------------------------------------------------- small helpers


def episode_id(n):
    return f"AAW-{n:03d}"


def parse_id(raw):
    m = EDITION_ID.match(raw or "")
    if not m:
        return None
    n = int(m.group(1))
    return n if n >= 1 else None


def js_round(x):
    """Math.round, so the numbers match what the site computes."""
    return math.floor(x + 0.5)


def as_int(value):
    value = (value or "").strip()
    try:
        return int(value)
    except ValueError:
        f = float(value)  # raises ValueError for anything else
        if not f.is_integer():
            raise
        return int(f)


def plain(text):
    """
    Text with its markdown unwrapped, every word kept: **bold**, *italics* and
    _italics_ lose their markers, `code` its backticks (what's inside stays as
    written, "ALLOW *:*" and "edit_ci_tests" included), and a backslash escape
    leaves the character it escapes. Bracketed words a markdown export turned
    into display maths ("$$ Disabled $$") get their brackets back.
    """
    text = DISPLAY_MATH.sub(r"[\1]", text)
    text = ESCAPE.sub(lambda m: chr(ESCAPED + ord(m.group(1))), text)
    spans = []

    def hold(m):
        if CODE_MARK + len(spans) > CODE_MARK_LAST:
            return m.group(2)
        inner = m.group(2)
        if len(inner) > 2 and inner[0] == inner[-1] == " " and inner.strip():
            inner = inner[1:-1]  # "`` `x` ``" is `x`
        spans.append(inner)
        return chr(CODE_MARK + len(spans) - 1)

    text = CODE_SPAN.sub(hold, text)
    text = BOLD.sub("", text)
    text = STRONG_UNDERSCORE.sub(r"\1", text)
    previous = None
    while previous != text:  # "*a _b_ c*" unwraps from the outside in
        previous = text
        text = EMPHASIS.sub(lambda m: m.group(1) if m.group(1) is not None else m.group(2), text)
    text = text.replace("`", "")  # a backtick left unpaired
    text = CODE_MARKS.sub(
        lambda m: spans[ord(m.group()) - CODE_MARK] if ord(m.group()) - CODE_MARK < len(spans) else m.group(), text)
    return ESCAPES.sub(lambda m: chr(ord(m.group()) - ESCAPED), text)


def _key(name):
    return re.sub(r"\s+", " ", name).strip().casefold()


def build_aliases():
    table = {_key(n): n for n in CAST}
    by_last = defaultdict(list)
    for name in CAST:
        by_last[_key(name.split()[-1])].append(name)
    for word, names in by_last.items():
        if len(names) == 1:
            table.setdefault(word, names[0])
    for alias, name in EXTRA_ALIASES.items():
        table.setdefault(_key(alias), name)
    return table


ALIASES = build_aliases()


def canonical(name):
    """The canonical cast name for a name or an alias of one, or None."""
    key = re.sub(r"\([^)]*\)", " ", name or "")
    key = _key(key.strip(" \t*_`'\".,;:-\u2013\u2014/|"))
    if key.startswith("the "):
        key = key[4:]
    return ALIASES.get(key)


def ratio_label(width, height):
    if width <= 0 or height <= 0:
        return f"{width}x{height}"
    r = width / height
    for label, value in KNOWN_RATIOS:
        if abs(r - value) / value < 0.02:
            return label
    return f"{width}x{height}"


def share_crop(boxes):
    """
    The 1200 x 630 share image's source rectangle, in strip pixels: the top row
    of panels, cut to that shape as the site's shareCrop does (centred when too
    wide, a quarter of the way down when too tall).
    """
    top = min(b["top"] for b in boxes)
    row = [b for b in boxes if b["top"] - top <= TOP_ROW_SLACK]
    x0 = min(b["left"] for b in row)
    x1 = max(b["right"] for b in row)
    y1 = max(b["bottom"] for b in row)
    w, h = x1 - x0, y1 - top
    if w / h > SHARE_RATIO:
        cw = js_round(h * SHARE_RATIO)
        return {"x": x0 + js_round((w - cw) / 2), "y": top, "width": cw, "height": h}
    ch = js_round(w / SHARE_RATIO)
    return {"x": x0, "y": top + js_round((h - ch) * 0.25), "width": w, "height": ch}


def png_size(data):
    """A PNG's (width, height), read from its IHDR, or None when it isn't a PNG."""
    if len(data) < 24 or not data.startswith(PNG_SIGNATURE) or data[12:16] != b"IHDR":
        return None
    width, height = struct.unpack(">II", data[16:24])
    return (width, height) if width and height else None


def panel_box(left, top, width, height, right=None, bottom=None):
    return {"left": left, "top": top, "width": width, "height": height,
            "right": left + width if right is None else right,
            "bottom": top + height if bottom is None else bottom}


def corner_boxes(strip_w, strip_h, sizes):
    """
    The boxes of a layout C edition, whose index gives none, by the corner rule the
    archive's strips follow: every panel is a crop of its strip pushed into a
    corner, P1 top left, P2 top right, P3 bottom left and P4 bottom right; a pair
    is P1 and P2; a single panel is the whole strip. sizes are the panels' (width,
    height) in reading order. (boxes, None), or (None, why they can't sit so).
    """
    count = len(sizes)
    if count not in (1, 2, 4):
        return None, f"{count} panels: the corner rule places 1, 2 or 4"
    for p, (w, h) in enumerate(sizes, 1):
        if w > strip_w or h > strip_h:
            return None, f"panel {p} is {w}x{h}, bigger than its {strip_w}x{strip_h} strip"
    if count == 1 and sizes[0] != (strip_w, strip_h):
        w, h = sizes[0]
        return None, f"its single panel is {w}x{h}, not its strip's {strip_w}x{strip_h}"
    corners = [(0, 0)]  # P1, or the single panel
    if count >= 2:
        corners.append((strip_w - sizes[1][0], 0))
    if count == 4:
        corners.append((0, strip_h - sizes[2][1]))
        corners.append((strip_w - sizes[3][0], strip_h - sizes[3][1]))
    boxes = [panel_box(x, y, w, h) for (x, y), (w, h) in zip(corners, sizes)]
    for i, a in enumerate(boxes):
        for j in range(i + 1, len(boxes)):
            b = boxes[j]
            if a["left"] < b["right"] and b["left"] < a["right"] and a["top"] < b["bottom"] and b["top"] < a["bottom"]:
                return None, (f"panels {i + 1} and {j + 1} would overlap in its {strip_w}x{strip_h} strip "
                              "by the corner rule")
    return boxes, None


def source_order(own, newest=""):
    """
    (date, has part, part, newest file time) for a batch, from its own name (the
    zip or folder holding its csvs, and the folders between them, never a
    parent's): the date in that name, else its newest file's; then Part_NN.
    """
    dates = DATE.findall(own)
    parts = PART.findall(own)
    date = dates[-1] if dates else newest[:10]
    return (date, 1 if parts else 0, int(parts[-1]) if parts else 0, newest)


ORDER_RULES = ("date", "part number", "part number", "newest file time", "order given", "scan order")


def decided_by(winner, runner_up):
    """Which part of the ranking put the winner ahead."""
    for i, (a, b) in enumerate(zip(winner, runner_up)):
        if a != b:
            return ORDER_RULES[i]
    return ORDER_RULES[-1]


def art_differs(copies):
    """
    Whether the copies' art differs, by the checksums they list; None when that
    can't be told: their strips match, but an archived copy's panels went unread
    (its zip wasn't opened, or not for that edition).
    """
    sigs = {c.art_sig for c in copies}
    if len({sig[0] for sig in sigs}) > 1:
        return True
    if any(sig[1] is None for sig in sigs):
        return None
    return len(sigs) > 1


def resolve(base, rel):
    """A path relative to a csv's folder, or None if it leaves the container."""
    rel = (rel or "").strip().replace("\\", "/").lstrip("/")
    if not rel:
        return None
    path = posixpath.normpath(posixpath.join(base, rel) if base else rel)
    if path == ".." or path.startswith("../"):
        return None
    return path


def is_junk(name):
    return name.startswith("__MACOSX/") or posixpath.basename(name).startswith("._")


def inside(name, base):
    """Whether a container's member is in the folder base, at any depth ('' is the container's top)."""
    return not base or name.startswith(base + "/")


# ---------------------------------------------------------------- notes and manuscripts


def clean_note(text):
    """A field note as one plain paragraph: headings, rules, bold and escapes gone."""
    kept = []
    for line in text.splitlines():
        s = line.strip()
        if not s or HEADING.match(s) or RULE.match(s):
            continue
        kept.append(s.lstrip(">").strip())
    return re.sub(r"\s+", " ", plain(" ".join(kept))).strip()


def split_note(note):
    """(lesson, try line or None), split at "Try this week:"."""
    m = TRY.search(note)
    if not m:
        return note, None
    return note[: m.start()].strip(), note[m.end():].strip() or None


def note_section(text, key):
    """
    One edition's part of a combined field-note file: the lines under the first ##
    or ### heading that starts with key as a whole token (AAW-100 isn't AAW-1000),
    up to the next heading of level 1 to 3. None when no heading starts so.
    """
    token = re.compile(re.escape(key.strip()) + r"(?![\w-])", re.I)
    body = None
    for line in text.splitlines():
        m = HEADING.match(line)
        level = len(m.group(1)) if m else 0
        if body is not None:
            if m and level <= 3:
                break
            body.append(line)
        elif level in (2, 3) and token.match(plain(m.group(2)).strip()):
            body = []
    return None if body is None else "\n".join(body)


def iter_sections(lines, wanted=None):
    """
    Every edition section in a manuscript as (n, title, body lines), skipping code
    fences and the template's "[Title]" placeholder. A section runs to the next
    edition heading or the next heading at its own level or above. With wanted,
    only those editions' bodies are kept.
    """
    fence = False
    cur = None  # [n, title, level, body or None]
    for raw in lines:
        line = raw.rstrip("\r\n")
        stripped = line.lstrip()
        if stripped.startswith("```") or stripped.startswith("~~~"):
            fence = not fence
        elif not fence:
            m = HEADING.match(line)
            if m:
                level = len(m.group(1))
                edition = EDITION_HEADING.match(plain(m.group(2)).strip())
                if cur and (edition or level <= cur[2]):
                    if cur[3] is not None:
                        yield cur[0], cur[1], cur[3]
                    cur = None
                if edition:
                    title = edition.group(2).strip()
                    if not title.startswith("["):
                        n = int(edition.group(1))
                        keep = wanted is None or n in wanted
                        cur = [n, title, level, [] if keep else None]
                    continue
        if cur and cur[3] is not None:
            cur[3].append(line)
    if cur and cur[3] is not None:
        yield cur[0], cur[1], cur[3]


def header_fields(lines):
    """The "Track: ... | Cast: ..." line's fields, keyed in lower case."""
    for line in lines:
        text = plain(line).strip().lstrip("*-+\u2022 ").strip()
        if not FIELD_LINE.search(text):
            continue
        fields = {}
        for part in text.split("|"):
            key, sep, value = part.partition(":")
            if sep:
                fields.setdefault(key.strip().strip("*").strip().lower(), value.strip())
        return fields
    return {}


def split_dialogue(text):
    parts = DIALOGUE_SPLIT.split(text, maxsplit=1)
    if len(parts) == 1:
        parts = DIALOGUE_LOOSE.split(text, maxsplit=1)
    staging = parts[0].strip().rstrip("|").strip()
    return staging, (parts[1].strip() if len(parts) > 1 else None)


def read_storyboard(lines):
    """{panel: {role, staging, dialogue text or None}} from "Panel N (Role): ... | Dialogue: ..." lines."""
    found, cur = {}, None
    for line in lines:
        text = plain(line).strip()
        if not text:
            continue
        m = PANEL_LINE.match(text)
        if m:
            p = int(m.group(1)) if m.group(1) else 1  # "Single Panel"
            if p in found:  # a repeat: the first one stands
                cur = None
                continue
            cur = found[p] = {"role": (m.group(2) or "").strip(), "text": m.group(3).strip()}
        elif cur is not None:
            cur["text"] += " " + text.lstrip("*-+\u2022 ").strip()
    out = {}
    for p, c in found.items():
        # Joined first: the export put each "$$" on a line of its own.
        staging, dialogue = split_dialogue(DISPLAY_MATH.sub(r"[\1]", c["text"]))
        out[p] = {"role": c["role"], "staging": staging, "dialogue": dialogue}
    return out


def read_section(title, body):
    """One edition's manuscript section: title, track, cast, storyboard and field note."""
    pre, subs, fence = [], [], False
    for line in body:
        stripped = line.lstrip()
        if stripped.startswith("```") or stripped.startswith("~~~"):
            fence = not fence
        m = None if fence else HEADING.match(line)
        if m:
            subs.append((plain(m.group(2)).strip().casefold(), []))
            continue
        (subs[-1][1] if subs else pre).append(line)
    fields = header_fields(pre) or header_fields(
        line for name, lines in subs if "prompt" not in name for line in lines
    )
    track = fields.get("track") or fields.get("pillar") or ""
    cast = [c.strip() for c in re.split(r"[,;]|\s/\s", fields.get("cast", "")) if c.strip()]
    story = next((lines for name, lines in subs if "storyboard" in name), None)
    note = next((lines for name, lines in subs if "field note" in name), None)
    return {
        "title": title,
        "track": track,
        "cast": cast,
        "has_storyboard": story is not None,
        "panels": read_storyboard(story) if story is not None else {},
        "field_note": "\n".join(note) if note is not None else None,
        "other_edition": None,  # set when an edition's own file is headed for another edition
    }


def section_from_file(text, n):
    """
    An edition's own manuscript file: its section for n, else all of it when it
    has no edition headings. A file whose headings are all for other editions
    gives its first section, marked with that edition's number.
    """
    sections = list(iter_sections(text.splitlines()))
    for sn, title, body in reversed(sections):
        if sn == n:
            return read_section(title, body)
    if sections:
        section = read_section(sections[0][1], sections[0][2])
        section["other_edition"] = sections[0][0]
        return section
    return read_section("", text.splitlines())


def load_masters(paths, wanted):
    """{n: (title, body, file name)} for the wanted editions. A later section wins."""
    found, seen = {}, defaultdict(int)
    for path in paths:
        with open(path, encoding="utf-8-sig", errors="replace") as f:
            for n, title, body in iter_sections(f, wanted):
                seen[n] += 1
                found[n] = (title, body, os.path.basename(path))
    return found, sorted(n for n, count in seen.items() if count > 1)


def parse_dialogue(text):
    """
    ([(speaker, line)], whether some of it wasn't read): a text that isn't None
    yet gives no lines, leaves words or quotes outside the pairs it read, or
    gives a line that swallowed the next 'Speaker: "', wasn't read in full.
    """
    if text is None:
        return [], False
    t = text.strip()
    if not t or NO_DIALOGUE.match(t):
        return [], False
    matches = list(PAIR_STRICT.finditer(t))
    pairs = [(m.group("speaker"), m.group("a") if m.group("a") is not None else m.group("b")) for m in matches]
    if not pairs:
        matches = list(PAIR_LOOSE.finditer(t))
        pairs = [(m.group("speaker"), m.group("a")) for m in matches]
    leftover, end = [], 0
    for m in matches:
        leftover.append(t[end:m.start()])
        end = m.end()
    leftover.append(t[end:])
    missed = bool(MISSED.search(PAIR_RESIDUE.sub(" ", " ".join(leftover))))
    out = []
    for speaker, line in pairs:
        speaker = speaker.strip(SPEAKER_TRIM)
        line = line.strip()
        if SWALLOWED.search(line):
            missed = True
        if speaker and line:
            out.append((speaker, line))
    return out, missed or not out


# ---------------------------------------------------------------- themes


def norm_label(text):
    return re.sub(r"\s+", " ", text.replace("\u00b7", " \u00b7 ")).strip().casefold()


def track_code(track):
    head, dot, _ = track.partition("\u00b7")
    if dot:
        return head.strip().upper() or None
    m = re.match(r"^\s*([A-Za-z]{1,3}\d{1,3})\b", track)
    return m.group(1).upper() if m else None


class Themes:
    """Track code ("M17") or full track label to one or two theme codes."""

    def __init__(self, path):
        try:
            with open(path, encoding="utf-8") as f:
                data = json.load(f)
        except (OSError, ValueError) as err:
            sys.exit(f"Couldn't read the themes file {path}: {err}")
        if not isinstance(data, dict):
            sys.exit(f"{path} should map tracks to theme codes.")
        self.codes, self.labels = {}, {}
        for key, value in data.items():
            if key.startswith("_"):
                continue
            codes = [value] if isinstance(value, str) else value
            if (not isinstance(codes, list) or not 1 <= len(codes) <= 2
                    or not all(isinstance(c, str) and THEME_CODE.match(c) for c in codes)):
                sys.exit(f"{path}: {key} should map to one or two theme codes, T01 to T12.")
            if TRACK_KEY.match(key.strip()):
                self.codes[key.strip().upper()] = list(codes)
            else:
                self.labels[norm_label(key)] = list(codes)

    def lookup(self, track):
        if not track:
            return None
        hit = self.labels.get(norm_label(track))
        if hit is None:
            code = track_code(track)
            hit = self.codes.get(code) if code else None
        return list(hit) if hit is not None else None


# ---------------------------------------------------------------- containers


class Folder:
    def __init__(self, root, skip=()):
        skip = {os.path.normcase(os.path.realpath(s)) for s in skip if s}
        self.files = {}
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = sorted(
                d for d in dirnames
                if os.path.normcase(os.path.realpath(os.path.join(dirpath, d))) not in skip
            )
            rel = os.path.relpath(dirpath, root)
            prefix = () if rel == "." else Path(rel).parts
            for name in sorted(filenames):
                member = "/".join(prefix + (name,))
                if not is_junk(member):
                    self.files[member] = os.path.join(dirpath, name)
        self.lower = {k.lower(): k for k in self.files}

    def names(self):
        return list(self.files)

    def find(self, name):
        if not name:
            return None
        return name if name in self.files else self.lower.get(name.lower())

    def read(self, name):
        with open(self.files[name], "rb") as f:
            return f.read()

    def newest(self, base):
        """The newest modified time of the files under base, as 'YYYY-MM-DD HH:MM:SS', or ''."""
        prefix = base + "/" if base else ""
        times = []
        for name, path in self.files.items():
            if name.startswith(prefix):
                try:
                    times.append(os.path.getmtime(path))
                except OSError:
                    pass
        return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(max(times))) if times else ""


class Zip:
    def __init__(self, zf):
        self.zf = zf
        self.infos = {}
        for info in zf.infolist():
            name = info.filename.replace("\\", "/").lstrip("/")
            if info.is_dir() or name.endswith("/") or is_junk(name):
                continue
            self.infos.setdefault(name, info)
        self.lower = {k.lower(): k for k in self.infos}

    def names(self):
        return list(self.infos)

    def find(self, name):
        if not name:
            return None
        return name if name in self.infos else self.lower.get(name.lower())

    def read(self, name):
        return self.zf.read(self.infos[name])

    def open(self, name):
        return self.zf.open(self.infos[name])

    def newest(self, base):
        """The newest member time under base, as 'YYYY-MM-DD HH:MM:SS', or ''."""
        prefix = base + "/" if base else ""
        stamps = [info.date_time for name, info in self.infos.items() if name.startswith(prefix)]
        return "%04d-%02d-%02d %02d:%02d:%02d" % max(stamps) if stamps else ""


# What reading a damaged, encrypted or oddly compressed zip member can raise.
READ_ERRORS = (zipfile.BadZipFile, zlib.error, EOFError, RuntimeError, NotImplementedError, OSError, ValueError)


def read_table(box, name):
    """(its header in lower case, its rows, None), or (None, None, why it can't be read)."""
    try:
        text = box.read(name).decode("utf-8-sig")
    except UnicodeDecodeError:
        return None, None, f"{name} isn't UTF-8"
    except READ_ERRORS as err:
        return None, None, f"{name} can't be read ({err})"
    reader = csv.DictReader(io.StringIO(text, newline=""))
    if not reader.fieldnames:
        return None, None, f"{name} is empty"
    reader.fieldnames = [(f or "").strip().lower() for f in reader.fieldnames]
    rows = [
        {k: v.strip() for k, v in row.items() if k and isinstance(v, str)}
        for row in reader
    ]
    return reader.fieldnames, rows, None


def read_csv(box, name, required):
    header, rows, problem = read_table(box, name)
    if problem:
        return None, problem
    missing = [c for c in required if c not in header]
    if missing:
        return None, f"{name} has no {', '.join(missing)} column"
    return rows, None


# ---------------------------------------------------------------- scanning


class Copy:
    """One edition as one source has it."""

    def __init__(self, n, raw_id, row, source, order):
        self.n, self.raw_id, self.row, self.source, self.order = n, raw_id, row, source, order
        self.panel_rows = []
        self.panels = []  # {panel, ext, box, staged}
        self.errors = []
        self.warnings = []
        self.sha_mismatches = []
        self.panel_count = self.strip_w = self.strip_h = 0
        self.field_note = None
        self.manuscript = None
        self.art_sig = None  # (strip sha256, ((panel, sha256), ...)), the panels None while unread
        self.text_sig = None
        self.zip_unopened = False  # an archived copy whose nested zip this run didn't open: no newest file


class NestedIndex:
    """A consolidated archive's nested zip's own panel index, in layout A, B or C."""

    def __init__(self):
        self.layout = self.name = self.problem = None
        self.base = ""
        self.cols = {}  # field -> the column holding it
        self.rows = defaultdict(list)  # n -> its rows
        self.titles, self.ratios = {}, {}


def listed_art_sig(copy, idx):
    """An archived copy's art as its archive row and its zip's own index list it, as a batch's art_sig."""
    cols = idx.cols
    return (
        copy.row.get("strip_sha256", "").lower(),
        tuple(sorted((r.get(cols["panel"], ""), r.get(cols["sha256"], "").lower()) for r in idx.rows.get(copy.n, []))),
    )


class Scan:
    def __init__(self, keep, stage_dir, temp_root, skip_dirs):
        self.keep = keep  # n -> bool: in range and not held
        self.stage_dir = stage_dir
        self.temp_root = temp_root
        self.skip_dirs = skip_dirs
        self.copies = []
        self.sources = []
        self.problems = []
        self.orphans = []
        self.seq = 0
        self.arg = 0  # which --source this is, counting from 1

    def source(self, path):
        self.arg += 1
        name = os.path.basename(os.path.normpath(path))
        if os.path.isdir(path):
            self.container(Folder(path, self.skip_dirs), [name], 0)
        else:
            self.open_zip(path, [name], 0)

    def open_zip(self, path, chain, depth):
        try:
            zf = zipfile.ZipFile(path)
        except READ_ERRORS as err:
            self.problems.append(f"{' > '.join(chain)}: not a readable zip ({err})")
            return
        with zf:
            self.container(Zip(zf), chain, depth)

    @staticmethod
    def read(box, name, errors):
        """A file's bytes, or None with the reason added to errors."""
        try:
            return box.read(name)
        except READ_ERRORS as err:
            errors.append(f"unreadable file {name} ({err})")
            return None

    def nested_path(self, box, name):
        """
        A zip member of box as a file on disk: (path, whether it's a temporary copy
        to remove). A zip inside a zip goes out to a temporary file. Raises
        READ_ERRORS when it can't be read.
        """
        if isinstance(box, Folder):
            return box.files[name], False
        fd, tmp = tempfile.mkstemp(suffix=".zip", dir=self.temp_root)
        os.close(fd)
        try:
            with box.open(name) as src, open(tmp, "wb") as dst:
                shutil.copyfileobj(src, dst, 1 << 20)
        except BaseException:
            os.remove(tmp)
            raise
        return tmp, True

    def container(self, box, chain, depth):
        names = box.names()
        archives = []
        for name in sorted(n for n in names if posixpath.basename(n).lower() == "edition_index.csv"):
            header, rows, _ = read_table(box, name)
            if header and all(c in header for c in ARCHIVE_COLUMNS):
                archives.append((name, header, rows))
            else:
                self.index(box, chain, name)
        zips = sorted(n for n in names if n.lower().endswith(".zip"))
        if archives:
            # A consolidated archive: its own index decides which zips in its folder are read, and how.
            named, entries = set(), []
            for name, header, rows in archives:
                src, zips_named = self.archive(box, chain, name, header, rows)
                entries.append((posixpath.dirname(name), src))
                named |= zips_named
            rest = []
            for z in zips:
                if z in named:
                    continue
                owners = [entry for entry in entries if inside(z, entry[0])]
                if owners:  # the nearest archive's, and not read
                    max(owners, key=lambda entry: len(entry[0]))[1]["unnamed_zips"].append(z)
                else:  # elsewhere in the container (beside an unzipped archive, say): read as any other
                    rest.append(z)
            zips = rest
        for name in zips:
            inner = chain + [name]
            if depth >= MAX_DEPTH:
                self.problems.append(f"{' > '.join(inner)}: zips nested deeper than {MAX_DEPTH}, not read")
                continue
            try:
                path, temporary = self.nested_path(box, name)
            except READ_ERRORS as err:
                self.problems.append(f"{' > '.join(inner)}: can't be read ({err})")
                continue
            try:
                self.open_zip(path, inner, depth + 1)
            finally:
                if temporary:
                    os.remove(path)

    # ------------------------------------------------------------ a consolidated archive

    def archive(self, box, chain, csv_name, header, rows):
        """
        A consolidated archive's own index: one Copy per row, read from the nested zip
        the row names, each zip opened once and only when it holds an edition this
        run keeps. Returns its report entry and the zips it names.
        """
        base = posixpath.dirname(csv_name)
        label = " > ".join(chain + [csv_name])
        src = {
            "label": label,
            "kind": "archive index",
            "editions": 0,
            "zips": 0,  # the nested zips its rows name
            "zips_read": 0,  # of those, the ones this run opened
            "layouts": {"A": 0, "B": 0, "C": 0},  # editions read, by their zip's layout
            "corner_rule": 0,  # editions read from layout C, whose boxes come from the corner rule
            "unnamed_zips": [],  # the zips in its folder it doesn't name: never read
            "date": None,
            "dated_by": None,
            "part": None,
            "newest_file": None,
        }
        self.sources.append(src)
        missing = [c for c in ARCHIVE_REQUIRED if c not in header]
        if missing:
            self.problems.append(f"{label}: an archive index with no {', '.join(missing)} column")
            return src, set()
        named, jobs, by_zip, first_line, kept = set(), defaultdict(list), defaultdict(list), {}, []
        for line, row in enumerate(rows, 2):  # line 1 is the header
            raw = row.get("edition_id", "")
            n = parse_id(raw)
            if n is None:
                self.problems.append(f"{label}: edition id {raw!r} isn't AAW-<number>")
                continue
            if n in first_line:
                self.problems.append(f"{label}: {raw.strip()} again on line {line} (first on line "
                                     f"{first_line[n]}); only the first is read")
                continue
            first_line[n] = line
            zip_listed = row.get("source_zip_member", "")
            zip_name = box.find(resolve(base, zip_listed))
            note_listed = row.get("field_note_zip_member") or zip_listed
            note_zip = box.find(resolve(base, note_listed)) if row.get("field_note_member") else None
            named.update(z for z in (zip_name, note_zip) if z)
            own = posixpath.basename(zip_name or zip_listed)
            self.seq += 1
            copy = Copy(n, raw.strip(), dict(row), " > ".join(chain + [zip_name or zip_listed or csv_name]),
                        source_order(own) + (self.arg, self.seq))
            # Its zip's newest file and its panels' checksums are known only once its zip is opened.
            copy.art_sig = (row.get("strip_sha256", "").lower(), None)
            copy.zip_unopened = True
            self.copies.append(copy)
            src["editions"] += 1
            if zip_name:
                by_zip[zip_name].append(copy)
            if not self.keep(n):
                continue
            kept.append(copy)
            if not zip_name:
                copy.errors.append(f"missing file {zip_listed}" if zip_listed else "no source_zip_member")
                continue
            jobs[zip_name].append(("art", copy))
            if row.get("manuscript_member"):
                jobs[zip_name].append(("manuscript", copy))
            if row.get("field_note_member"):
                if note_zip:
                    jobs[note_zip].append(("note", copy))
                else:
                    copy.errors.append(f"missing file {note_listed}")
        src["zips"] = len(named)
        for zip_name in sorted(jobs):
            self.nested(box, chain, zip_name, jobs[zip_name], by_zip.get(zip_name, []), src)
        for copy in kept:
            copy.text_sig = hashlib.sha256(
                f"{copy.field_note or ''}\0{copy.manuscript or ''}".encode("utf-8")
            ).hexdigest()
        return src, named

    def nested(self, box, chain, zip_name, jobs, copies, archive_src):
        """One nested zip of an archive: open it once and do every job this run has in it."""
        label = " > ".join(chain + [zip_name])
        archive_src["zips_read"] += 1
        involved = list(dict.fromkeys(copy for _, copy in jobs))
        try:
            path, temporary = self.nested_path(box, zip_name)
        except READ_ERRORS as err:
            for copy in involved:
                copy.errors.append(f"{zip_name} can't be read ({err})")
            return
        try:
            try:
                zf = zipfile.ZipFile(path)
            except READ_ERRORS as err:
                for copy in involved:
                    copy.errors.append(f"{zip_name} isn't a readable zip ({err})")
                return
            with zf:
                self.nested_jobs(Zip(zf), label, zip_name, jobs, copies, archive_src)
        finally:
            if temporary:
                os.remove(path)

    def nested_jobs(self, nbox, label, zip_name, jobs, copies, archive_src):
        """The jobs in one open nested zip: each edition's art, field note or manuscript."""
        own = posixpath.basename(zip_name)
        newest = nbox.newest("")
        order = source_order(own, newest) + (self.arg,)
        for copy in copies:  # dated by this zip's own name, then its newest file, as a batch is
            copy.order = order + (copy.order[-1],)
            copy.zip_unopened = False
        arts = [copy for kind, copy in jobs if kind == "art"]
        idx = self.nested_index(nbox, label) if arts else None
        if idx and not idx.problem:
            for copy in copies:
                if not self.keep(copy.n):  # outside this run: its art as listed, for the duplicates
                    copy.art_sig = listed_art_sig(copy, idx)
        self.sources.append({
            "label": label,
            "archive": archive_src["label"],
            "layout": idx.layout if idx else None,
            "date": order[0] or None,
            "dated_by": None if not order[0] else "name" if DATE.search(own) else "newest file",
            "part": order[2] if order[1] else None,
            "newest_file": newest or None,
            "editions": len(arts),
        })
        if arts:
            key = idx.layout or "unknown"
            archive_src["layouts"][key] = archive_src["layouts"].get(key, 0) + len(arts)
            if idx.layout == "C":
                archive_src["corner_rule"] += len(arts)
        for kind, copy in jobs:
            if kind == "art":
                self.verify_archived(nbox, idx, zip_name, copy)
            elif kind == "note":
                self.archived_note(nbox, copy)
            else:
                listed = copy.row.get("manuscript_member", "")
                found = nbox.find(resolve("", listed))
                if not found:
                    copy.errors.append(f"missing file {listed}")
                else:
                    copy.manuscript = self.read_text(nbox, found, copy)

    def nested_index(self, nbox, label):
        """A nested zip's own index, found whatever its case, and its layout."""
        idx = NestedIndex()
        name = nbox.find("panel_index.csv")
        if name is None:
            found = sorted(n for n in nbox.names() if posixpath.basename(n).lower() == "panel_index.csv")
            if len(found) != 1:
                idx.problem = (f"{len(found)} panel index files in it" if found
                               else "no Panel_Index.csv or panel_index.csv in it")
                return idx
            name = found[0]
        idx.name, idx.base = name, posixpath.dirname(name)
        header, rows, problem = read_table(nbox, name)
        if problem:
            idx.problem = problem
            return idx
        editions = nbox.find(posixpath.join(idx.base, "edition_index.csv"))
        present = set(header)
        idx.layout = "A" if editions else "B" if present.intersection(BOX_COLUMNS) else "C"
        idx.cols = {field: next((c for c in options if c in present), None) for field, options in NESTED_FIELDS.items()}
        missing = ["/".join(NESTED_FIELDS[field]) for field, column in idx.cols.items() if column is None]
        missing += [c for c in {"A": ("left", "top"), "B": BOX_COLUMNS, "C": ()}[idx.layout] if c not in present]
        if missing:
            idx.problem = f"{name} has no {', '.join(missing)} column"
            return idx
        for r in rows:
            raw = r.get(idx.cols["edition"], "")
            n = parse_id(raw)
            if n is None:
                self.problems.append(f"{label}: {name} edition id {raw!r} isn't AAW-<number>")
                continue
            idx.rows[n].append(r)
            if r.get("title"):
                idx.titles.setdefault(n, r["title"])
            m = FORMAT_RATIO.search(r.get("format", ""))
            if m:
                idx.ratios.setdefault(n, f"{m.group(1)}:{m.group(2)}")
        if editions:
            erows, problem = read_csv(nbox, editions, ("edition_id",))
            if problem:
                idx.problem = problem
                return idx
            for r in erows:
                n = parse_id(r.get("edition_id"))
                if n is not None and r.get("title"):
                    idx.titles[n] = r["title"]
                if n is not None and r.get("manuscript_ratio"):
                    idx.ratios[n] = r["manuscript_ratio"]
        return idx

    def verify_archived(self, nbox, idx, zip_name, copy):
        """
        An archived edition's strip and panels, checked against the archive's row and
        the nested zip's own index, shaped as a batch's are.
        """
        row, errors, n = copy.row, copy.errors, copy.n
        if idx.problem:
            errors.append(f"{zip_name}: {idx.problem}")
            return
        row["title"] = row.get("title") or idx.titles.get(n, "")
        row["manuscript_ratio"] = idx.ratios.get(n, "")
        members = [m.strip() for m in row.get("panel_members", "").split(";") if m.strip()]
        if not members:
            errors.append("the archive index lists no panel_members")
            return
        copy.panel_count = len(members)
        listed_rows = idx.rows.get(n, [])
        try:
            counts = (("panel_members", len(members)),
                      ("archived_panel_count", as_int(row.get("archived_panel_count"))),
                      ("storyboard_panel_count", as_int(row.get("storyboard_panel_count"))),
                      (f"{idx.name} rows", len(listed_rows)))
        except ValueError:
            errors.append("the archive index has a bad archived_panel_count or storyboard_panel_count")
            return
        if len({count for _, count in counts}) > 1:
            errors.append("panel counts disagree: " + ", ".join(f"{what} {count}" for what, count in counts))
        cols, by_p = idx.cols, {}
        for r in listed_rows:
            try:
                p = as_int(r.get(cols["panel"]))
            except ValueError:
                errors.append(f"{idx.name} has a bad panel number {r.get(cols['panel'])!r}")
                return
            if p in by_p:
                errors.append(f"{idx.name} lists panel {p} twice")
                return
            by_p[p] = r
        copy.art_sig = listed_art_sig(copy, idx)

        strip_listed = row.get("strip_member", "")
        strip_sha = row.get("strip_sha256", "").lower()
        found = nbox.find(resolve("", strip_listed))
        if not found:
            errors.append(f"missing file {strip_listed}")
        else:
            data = self.read(nbox, found, errors)
            if data is not None:
                try:
                    want = as_int(row.get("strip_bytes"))
                except ValueError:
                    want = None
                    errors.append("the archive index has a bad strip_bytes")
                if want is not None and len(data) != want:
                    errors.append(f"{strip_listed} is {len(data)} bytes, the archive index says {want}")
                if not strip_sha:
                    errors.append("no strip_sha256 in the archive index")
                elif hashlib.sha256(data).hexdigest() != strip_sha:
                    errors.append(f"sha256 mismatch for {strip_listed}")
                    copy.sha_mismatches.append(strip_listed)
                size = png_size(data)
                if size is None:
                    errors.append(f"{strip_listed} isn't a PNG")
                else:
                    copy.strip_w, copy.strip_h = size

        sizes = []
        for p, member in enumerate(members, 1):
            found = nbox.find(resolve("", member))
            if not found:
                errors.append(f"missing file {member}")
                continue
            r = by_p.get(p)
            if r is None:
                errors.append(f"{idx.name} has no row for {copy.raw_id} panel {p}")
                continue
            listed = r.get(cols["file"], "")
            if nbox.find(resolve(idx.base, listed)) != found:
                errors.append(f"{idx.name} gives panel {p} as {listed or '(no file)'}, the archive index as {member}")
                continue
            data = self.read(nbox, found, errors)
            if data is None:
                continue
            want = r.get(cols["sha256"], "").lower()
            if not want:
                errors.append(f"panel {p} has no sha256 in {idx.name}")
                continue
            if hashlib.sha256(data).hexdigest() != want:
                errors.append(f"sha256 mismatch for {member}")
                copy.sha_mismatches.append(member)
                continue
            size = png_size(data)
            if size is None:
                errors.append(f"{member} isn't a PNG")
                continue
            try:
                width, height = as_int(r.get(cols["width"])), as_int(r.get(cols["height"]))
                box_ = None
                if idx.layout != "C":
                    box_ = panel_box(as_int(r.get("left")), as_int(r.get("top")), width, height,
                                     as_int(r["right"]) if r.get("right") else None,
                                     as_int(r["bottom"]) if r.get("bottom") else None)
            except ValueError:
                errors.append(f"{idx.name} row for panel {p} has a bad number")
                continue
            if size != (width, height):
                errors.append(f"{member} is {size[0]}x{size[1]}, {idx.name} says {width}x{height}")
                continue
            sizes.append(size)
            panel = {"panel": p, "ext": posixpath.splitext(found)[1].lower() or ".png", "box": box_, "staged": None}
            if self.stage_dir:
                staged = os.path.join(self.stage_dir, f"{copy.order[-1]}-P{p:02d}{panel['ext']}")
                with open(staged, "wb") as f:
                    f.write(data)
                panel["staged"] = staged
            copy.panels.append(panel)

        if idx.layout == "C" and len(copy.panels) == len(members) and copy.strip_w:
            boxes, problem = corner_boxes(copy.strip_w, copy.strip_h, sizes)
            if problem:
                errors.append(problem)
            else:
                for panel, box_ in zip(copy.panels, boxes):
                    panel["box"] = box_

    def archived_note(self, nbox, copy):
        """
        An archived edition's field note: a file named for the edition is read whole,
        a combined one (Tuesday_Field_Notes.md) gives the edition's section.
        """
        row = copy.row
        listed = row.get("field_note_member", "")
        found = nbox.find(resolve("", listed))
        if not found:
            copy.errors.append(f"missing file {listed}")
            return
        text = self.read_text(nbox, found, copy)
        if text is None:
            return
        catalog = row.get("field_note_catalog_id", "")
        stem = posixpath.splitext(posixpath.basename(found))[0]
        if parse_id(stem) == copy.n or (catalog and stem.casefold() == catalog.casefold()):
            copy.field_note = text
            return
        key = catalog or copy.raw_id
        section = note_section(text, key)
        if section is None:
            copy.errors.append(f"no {key} section in {listed}")
        else:
            copy.field_note = section

    # ------------------------------------------------------------ a batch

    def index(self, box, chain, csv_name):
        base = posixpath.dirname(csv_name)
        label = " > ".join(chain + ([base] if base else []))
        rows, problem = read_csv(box, csv_name, EDITION_COLUMNS)
        if problem:
            self.problems.append(f"{label}: {problem}")
            return
        # Dated by its own name: the zip or folder holding the csvs and the folders
        # inside it, never the folder or zip that holds that.
        own = posixpath.basename(chain[-1].replace("\\", "/")) + (f"/{base}" if base else "")
        newest = box.newest(base)
        order = source_order(own, newest) + (self.arg,)
        by_n, panel_problem = defaultdict(list), None
        pname = box.find(posixpath.join(base, "panel_index.csv") if base else "panel_index.csv")
        if pname is None:
            panel_problem = "no panel_index.csv beside its edition_index.csv"
        else:
            prows, problem = read_csv(box, pname, PANEL_COLUMNS)
            if problem:
                panel_problem = problem
            else:
                for r in prows:
                    n = parse_id(r.get("edition_id"))
                    if n is None:
                        self.problems.append(f"{label}: panel_index edition id {r.get('edition_id')!r} isn't AAW-<number>")
                    else:
                        by_n[n].append(r)
        src = {
            "label": label,
            "date": order[0] or None,
            "dated_by": None if not order[0] else "name" if DATE.search(own) else "newest file",
            "part": order[2] if order[1] else None,
            "newest_file": newest or None,
            "editions": 0,
        }
        self.sources.append(src)
        seen = set()
        for row in rows:
            raw = row.get("edition_id", "")
            n = parse_id(raw)
            if n is None:
                self.problems.append(f"{label}: edition id {raw!r} isn't AAW-<number>")
                continue
            seen.add(n)
            src["editions"] += 1
            self.seq += 1
            copy = Copy(n, raw.strip(), row, label, order + (self.seq,))
            copy.panel_rows = by_n.get(n, [])
            copy.art_sig = (
                row.get("strip_sha256", "").lower(),
                tuple(sorted((r.get("panel", ""), r.get("sha256", "").lower()) for r in copy.panel_rows)),
            )
            self.copies.append(copy)
            if not self.keep(n):
                continue
            if panel_problem:
                copy.errors.append(panel_problem)
            else:
                self.verify(box, base, copy)
        orphans = sorted(set(by_n) - seen)
        if orphans:
            shown = ", ".join(episode_id(n) for n in orphans[:12])
            self.orphans.append(f"{label}: panel_index rows for editions not in edition_index: {shown}")

    def verify(self, box, base, copy):
        row, errors = copy.row, copy.errors
        try:
            copy.panel_count = as_int(row.get("panel_count"))
            copy.strip_w = as_int(row.get("strip_width"))
            copy.strip_h = as_int(row.get("strip_height"))
        except ValueError:
            errors.append("edition_index has a bad panel_count, strip_width or strip_height")
            return
        rows = []
        for r in copy.panel_rows:
            try:
                p = as_int(r.get("panel"))
                left, top = as_int(r.get("left")), as_int(r.get("top"))
                width, height = as_int(r.get("width")), as_int(r.get("height"))
                right = as_int(r["right"]) if r.get("right") else left + width
                bottom = as_int(r["bottom"]) if r.get("bottom") else top + height
            except ValueError:
                errors.append(f"panel_index row for panel {r.get('panel')!r} has a bad number")
                return
            if width <= 0 or height <= 0:
                errors.append(f"panel_index gives panel {p} no size")
                return
            box_ = {"left": left, "top": top, "width": width, "height": height, "right": right, "bottom": bottom}
            rows.append((p, r, box_))
        rows.sort(key=lambda t: t[0])
        if not rows:
            errors.append("no rows in panel_index.csv")
            return
        numbers = [p for p, _, _ in rows]
        if numbers != list(range(1, len(numbers) + 1)):
            errors.append(f"panel numbers are {numbers}, not 1 to {len(numbers)}")
        if len(rows) != copy.panel_count:
            errors.append(f"panel_count says {copy.panel_count} but panel_index has {len(rows)} panels")

        for p, r, box_ in rows:
            listed = r.get("file", "")
            found = box.find(resolve(base, listed))
            if not found:
                errors.append(f"missing file {listed or f'(none listed for panel {p})'}")
                continue
            data = self.read(box, found, errors)
            if data is None:
                continue
            want = r.get("sha256", "").lower()
            if not want:
                errors.append(f"panel {p} has no sha256 in panel_index")
                continue
            if hashlib.sha256(data).hexdigest() != want:
                errors.append(f"sha256 mismatch for {listed}")
                copy.sha_mismatches.append(listed)
                continue
            panel = {"panel": p, "ext": posixpath.splitext(found)[1].lower() or ".png", "box": box_, "staged": None}
            if self.stage_dir:
                staged = os.path.join(self.stage_dir, f"{copy.order[-1]}-P{p:02d}{panel['ext']}")
                with open(staged, "wb") as f:
                    f.write(data)
                panel["staged"] = staged
            copy.panels.append(panel)

        strip_file = row.get("strip_file", "")
        strip_sha = row.get("strip_sha256", "").lower()
        if strip_file:
            found = box.find(resolve(base, strip_file))
            if not found:
                errors.append(f"missing file {strip_file}")
            elif strip_sha:
                data = self.read(box, found, errors)
                if data is not None and hashlib.sha256(data).hexdigest() != strip_sha:
                    errors.append(f"sha256 mismatch for {strip_file}")
                    copy.sha_mismatches.append(strip_file)

        copy.field_note = self.text(box, base, copy, row.get("field_note_file", ""), f"field_notes/{copy.raw_id}.md")
        copy.manuscript = self.text(box, base, copy, row.get("manuscript_file", ""), f"manuscript/{copy.raw_id}.md")
        copy.text_sig = hashlib.sha256(
            f"{copy.field_note or ''}\0{copy.manuscript or ''}".encode("utf-8")
        ).hexdigest()

    def text(self, box, base, copy, listed, fallback):
        if listed:
            found = box.find(resolve(base, listed))
            if not found:
                copy.errors.append(f"missing file {listed}")
                return None
        else:
            found = box.find(resolve(base, fallback))
            if not found:
                return None
        return self.read_text(box, found, copy)

    def read_text(self, box, found, copy):
        data = self.read(box, found, copy.errors)
        if data is None:
            return None
        try:
            return data.decode("utf-8-sig")
        except UnicodeDecodeError:
            copy.warnings.append(f"{found} isn't UTF-8; read with replacement characters")
            return data.decode("utf-8", "replace")


# ---------------------------------------------------------------- building the episodes


def new_report():
    return {
        "generated_by": "scripts/aaw-editions.py",
        "mode": None,
        "out": None,
        "range": {"from": None, "to": None},
        "part_size": None,
        "sources": [],
        "manuscripts": [],
        "source_problems": [],
        "counts": {},
        "parts": [],
        "held": [],
        "held_not_found": [],
        "skipped": [],
        "sha_mismatches": [],
        "duplicates": [],
        "ambiguous_duplicates": [],
        "manuscript_duplicates": [],
        "unknown_cast": {},
        "unknown_speakers": {},
        "unparsed_dialogue": [],
        "unmapped_tracks": {},
        "no_track": [],
        "panel_count_mismatches": [],
        "unreviewed": [],
        "warnings": {
            "try_over_400": [],
            "note_words": [],
            "no_try_line": [],
            "no_field_note": [],
            "lesson_over_800": [],
            "title_over_120": [],
            "orphan_panel_rows": [],
            "other": [],
        },
    }


def tally(table, key, eid):
    entry = table.setdefault(key, {"count": 0, "editions": []})
    entry["count"] += 1
    if eid not in entry["editions"]:
        entry["editions"].append(eid)


def build_episode(copy, section, themes, rep):
    eid = episode_id(copy.n)
    title = plain(copy.row.get("title", "")).strip() or (section["title"] if section else "") or eid
    if len(title) > TITLE_MAX:
        rep["warnings"]["title_over_120"].append({"episode_id": eid, "chars": len(title)})

    zip_note = clean_note(copy.field_note) if copy.field_note else ""
    ms_note = clean_note(section["field_note"]) if section and section["field_note"] else ""
    if zip_note:
        note, note_from = zip_note, "zip"
    elif ms_note:
        note, note_from = ms_note, "manuscript"
    else:
        note, note_from = "", None
        rep["warnings"]["no_field_note"].append(eid)
    lesson, try_action = split_note(note)
    if note:
        words = len(note.split())
        if not NOTE_WORDS[0] <= words <= NOTE_WORDS[1]:
            rep["warnings"]["note_words"].append({"episode_id": eid, "words": words})
        if try_action is None:
            rep["warnings"]["no_try_line"].append(eid)
    if try_action and len(try_action) > TRY_MAX:
        rep["warnings"]["try_over_400"].append({"episode_id": eid, "chars": len(try_action)})
    if len(lesson) > LESSON_MAX:
        rep["warnings"]["lesson_over_800"].append({"episode_id": eid, "chars": len(lesson)})

    cast = []
    for name in section["cast"] if section else []:
        known = canonical(name)
        if known is None:
            tally(rep["unknown_cast"], name, eid)
        elif known not in cast:
            cast.append(known)

    track = section["track"] if section else ""
    theme_ids = themes.lookup(track)
    if theme_ids is None:
        theme_ids = []
        if track:
            tally(rep["unmapped_tracks"], track, eid)
        elif section is not None:  # without a manuscript, "not reviewed" already says so
            rep["no_track"].append(eid)

    pc = copy.panel_count
    board = section["panels"] if section else {}
    reasons = []
    if section is None:
        reasons.append("no manuscript")
    elif not section["has_storyboard"]:
        reasons.append("no storyboard in its manuscript")
    elif not board:
        reasons.append("its storyboard has no Panel lines")
    elif sorted(board) != list(range(1, pc + 1)):
        reasons.append(f"storyboard has panels {sorted(board)}, the art has {pc}")
        rep["panel_count_mismatches"].append(
            {"episode_id": eid, "storyboard_panels": len(board), "panel_count": pc}
        )
    elif any(not board[p]["staging"] for p in board):
        reasons.append("a storyboard panel has no staging")
    if section is not None and section.get("other_edition"):
        other = episode_id(section["other_edition"])
        reasons.insert(0, f"its manuscript file is headed {other}, not {eid}")
        rep["warnings"]["other"].append(
            f"{eid}: its manuscript file has no {eid} section; its first section, {other}'s, was used")

    art_files, panels = [], []
    unparsed_panels, unknown = [], []
    for panel in copy.panels:
        p = panel["panel"]
        art_files.append(f"art/{eid}-P{p:02d}{panel['ext']}")
        script = board.get(p)
        lines, unparsed = parse_dialogue(script["dialogue"]) if script else ([], False)
        if unparsed:
            rep["unparsed_dialogue"].append({"episode_id": eid, "panel": p, "text": script["dialogue"]})
            unparsed_panels.append(p)
        dialogue = []
        for speaker, line in lines:
            known = canonical(speaker)
            if known is None:
                tally(rep["unknown_speakers"], speaker, eid)
                unknown.append(f"{speaker} (P{p})")
            dialogue.append({"speaker": known or speaker, "line": line})
        b = panel["box"]
        panels.append({
            "panel": p,
            "visual": script["staging"] if script else "",
            "dialogue": dialogue,
            "embedded_text": [],
            "box": {"x": b["left"], "y": b["top"], "width": b["width"], "height": b["height"]},
        })
    if unparsed_panels:
        reasons.append(f"dialogue not read in full in panel {', '.join(map(str, unparsed_panels))}")
    if unknown:
        reasons.append(f"speaker not in the cast: {', '.join(unknown)}")
    reason = "; ".join(reasons) or None
    if reason:
        rep["unreviewed"].append({"episode_id": eid, "reason": reason})

    episode = {
        "episode_id": eid,
        "production_number": copy.n,
        "working_title": title,
        "lesson": lesson,
        "squad_question": "",
    }
    if try_action:
        episode["try_action"] = try_action
    episode.update({
        "cast_names": cast,
        "theme_ids": theme_ids,
        "art_files": art_files,
        "reviewed": reason is None,
        "auto_corner": True,
        "strip": {
            "width": copy.strip_w,
            "height": copy.strip_h,
            "ratio": copy.row.get("manuscript_ratio", "") or ratio_label(copy.strip_w, copy.strip_h),
        },
        "share_crop": share_crop([p["box"] for p in copy.panels]),
        "panels": panels,
    })
    layout = f"{pc}-panel {episode['strip']['ratio']}"
    return episode, layout, note_from


def assemble(scan, opts, themes, rep):
    by_n = defaultdict(list)
    for copy in scan.copies:
        by_n[copy.n].append(copy)
    winners = {n: max(copies, key=lambda c: c.order) for n, copies in by_n.items()}
    in_range = [n for n in sorted(by_n) if opts.lo <= n <= opts.hi]
    run = [n for n in in_range if n not in opts.hold]

    for n in sorted(by_n):
        copies = sorted(by_n[n], key=lambda c: c.order)
        if len(copies) < 2:
            continue
        winner = winners[n]
        kept = scan.keep(n)
        not_opened = [c for c in copies if c.zip_unopened]
        # Outside the run, an archived copy whose zip wasn't opened has no newest file to rank it by.
        ranked = kept or not not_opened
        dup = {
            "episode_id": episode_id(n),
            "in_run": kept,
            "copies": [c.source for c in (copies if ranked else sorted(copies, key=lambda c: c.order[-1]))],
            "winner": winner.source if ranked else None,
            "decided_by": decided_by(winner.order, copies[-2].order) if ranked else None,
            "not_opened": [c.source for c in not_opened],
            "art_differs": art_differs(copies),
            "text_differs": (len({c.text_sig for c in copies}) > 1) if kept else None,
            "superseded_problems": [f"{c.source}: {e}" for c in copies if c is not winner for e in c.errors],
        }
        rep["duplicates"].append(dup)
        if kept and dup["decided_by"] == "scan order" and (dup["art_differs"] is not False or dup["text_differs"]):
            rep["ambiguous_duplicates"].append(
                f"{dup['episode_id']}: {winner.source} and {copies[-2].source} differ, and neither has a later "
                f"date, a higher part, a newer file or a later --source; {winner.source} was used. "
                "Pass the one you want as a separate, later --source, or --hold it")

    rep["held"] = [episode_id(n) for n in in_range if n in opts.hold]
    rep["held_not_found"] = [episode_id(n) for n in sorted(opts.hold) if n not in by_n]

    need = {n for n in run if not winners[n].errors
            and (winners[n].manuscript is None or not (winners[n].field_note or "").strip())}
    masters, master_dups = ({}, [])
    if need and opts.manuscripts:
        masters, master_dups = load_masters(opts.manuscripts, need)
    rep["manuscript_duplicates"] = [episode_id(n) for n in master_dups]

    episodes, layouts = [], defaultdict(int)
    from_ms = {"edition file": 0, "master": 0, "none": 0}
    from_note = {"zip": 0, "manuscript": 0, "none": 0}
    for n in run:
        copy = winners[n]
        for w in copy.warnings:
            rep["warnings"]["other"].append(f"{episode_id(n)}: {w}")
        if copy.errors:
            rep["skipped"].append({"episode_id": episode_id(n), "source": copy.source, "problems": copy.errors})
            for name in copy.sha_mismatches:
                rep["sha_mismatches"].append({"episode_id": episode_id(n), "file": name, "source": copy.source})
            continue
        if copy.manuscript is not None:
            section, ms = section_from_file(copy.manuscript, n), "edition file"
        elif n in masters:
            section, ms = read_section(masters[n][0], masters[n][1]), "master"
        else:
            section, ms = None, "none"
        from_ms[ms] += 1
        episode, layout, note_from = build_episode(copy, section, themes, rep)
        from_note[note_from or "none"] += 1
        layouts[layout] += 1
        episodes.append((copy, episode))

    rep["warnings"]["orphan_panel_rows"] = scan.orphans
    rep["source_problems"] = scan.problems + ([] if by_n else ["No editions found in the sources."])
    reviewed = sum(1 for _, e in episodes if e["reviewed"])
    rep["counts"] = {
        "editions_found": len(by_n),
        "copies_found": len(scan.copies),
        "in_range": len(in_range),
        "held": len(rep["held"]),
        "ready": len(episodes),
        "written": 0,
        "skipped": len(rep["skipped"]),
        "reviewed": reviewed,
        "unreviewed": len(episodes) - reviewed,
        "by_layout": dict(sorted(layouts.items(), key=lambda kv: (-kv[1], kv[0]))),
        "manuscript_from": from_ms,
        "field_note_from": from_note,
    }
    return episodes


def write_parts(out, episodes, part_size, rep):
    chunks = [episodes[i:i + part_size] for i in range(0, len(episodes), part_size)]
    width = max(2, len(str(len(chunks))))
    for number, chunk in enumerate(chunks, 1):
        folder = f"part-{number:0{width}d}"
        os.makedirs(os.path.join(out, folder, "art"))
        os.makedirs(os.path.join(out, folder, "editorial"))
        for copy, episode in chunk:
            for panel, name in zip(copy.panels, episode["art_files"]):
                os.replace(panel["staged"], os.path.join(out, folder, *name.split("/")))
        with open(os.path.join(out, folder, "editorial", "stories.json"), "w", encoding="utf-8") as f:
            json.dump({"source": "aaw-editions", "episodes": [e for _, e in chunk]}, f, ensure_ascii=False, indent=2)
        rep["parts"].append({
            "folder": folder,
            "editions": len(chunk),
            "first": chunk[0][1]["episode_id"],
            "last": chunk[-1][1]["episode_id"],
            "panels": sum(len(e["art_files"]) for _, e in chunk),
        })
    rep["counts"]["written"] = len(episodes)


# ---------------------------------------------------------------- the report


def md_list(lines, items, fmt):
    for item in items[:LISTED]:
        lines.append(f"- {fmt(item)}")
    if len(items) > LISTED:
        lines.append(f"- ... and {len(items) - LISTED} more (report.json has them all)")


def md_tally(lines, table):
    rows = sorted(table.items(), key=lambda kv: (-kv[1]["count"], kv[0]))
    md_list(lines, rows, lambda kv: f"{kv[0]}: {kv[1]['count']} "
            f"({', '.join(kv[1]['editions'][:6])}{', ...' if len(kv[1]['editions']) > 6 else ''})")


def archive_line(s):
    """
    "<zip> > edition_index.csv (archive index): 1600 editions in 124 zips; layout A
    597, B 798, C 205; C's boxes from the corner rule; 4 zips it doesn't name not read"
    """
    zips = s["zips"]
    parts = [f"{s['label']} (archive index): {s['editions']} editions in {zips} zip{'' if zips == 1 else 's'}"]
    if s["zips_read"] != zips:
        parts.append(f"{s['zips_read']} opened, {zips - s['zips_read']} holding nothing this run keeps not opened")
    layouts = ", ".join(f"{name} {count}" for name, count in s["layouts"].items() if count)
    if layouts:
        parts.append(f"layout {layouts}")
    if s["corner_rule"]:
        parts.append("C's boxes from the corner rule")
    unnamed = len(s["unnamed_zips"])
    if unnamed:
        parts.append(f"{unnamed} zip{'' if unnamed == 1 else 's'} it doesn't name not read")
    return "; ".join(parts)


def duplicate_line(d):
    if d["winner"] is None:
        line = (f"{d['episode_id']}: in {', '.join(d['copies'])}; not ranked, this run didn't open "
                f"{', '.join(d['not_opened'])}")
    else:
        others = ", ".join(x for x in d["copies"] if x != d["winner"]) or "the same source"
        line = f"{d['episode_id']}: {d['winner']} wins over {others} by {d['decided_by']}"
    line += f"; art {({True: 'differs', False: 'identical', None: 'not compared'})[d['art_differs']]}"
    if d["text_differs"] is not None:
        line += f", text {'differs' if d['text_differs'] else 'identical'}"
    if not d["in_run"]:
        line += " (outside this run)"
    if d["superseded_problems"]:
        line += f"; superseded copy problems: {'; '.join(d['superseded_problems'])}"
    return line


def render_report(rep):
    c = rep["counts"]
    lines = ["# Agile at Work Weekly editions: import report", ""]
    lines.append(f"Mode: {'check, nothing written' if rep['mode'] == 'check' else 'written to ' + str(rep['out'])}")
    rng = rep["range"]
    lines.append(f"Range: AAW-{rng['from']:03d} to AAW-{rng['to']:03d}" if rng["to"] < 10**7
                 else f"Range: from AAW-{rng['from']:03d}")
    lines.append("")
    lines.append(f"## Sources ({len(rep['sources'])})")
    for s in rep["sources"]:
        if s.get("kind") == "archive index":
            lines.append(f"- {archive_line(s)}")
            unnamed = s["unnamed_zips"]
            for name in unnamed[:LISTED]:
                lines.append(f"  - not read, the index doesn't name it: {name}")
            if len(unnamed) > LISTED:
                lines.append(f"  - ... and {len(unnamed) - LISTED} more (report.json has them all)")
            continue
        dated = (s["date"] if s["dated_by"] == "name" else
                 f"no date in its name; newest file {s['newest_file']}" if s["date"] else "no date: oldest")
        tags = ", ".join(t for t in (dated, f"part {s['part']}" if s["part"] is not None else None) if t)
        if s.get("archive"):
            layout = f", layout {s['layout']}" if s["layout"] else ""
            lines.append(f"  - {s['label']}: {s['editions']} editions{layout} ({tags})")
        else:
            lines.append(f"- {s['label']}: {s['editions']} editions ({tags})")
    for m in rep["manuscripts"]:
        lines.append(f"- manuscript: {m}")
    lines += ["", "## Summary", ""]
    lines.append(f"- Editions found: {c['editions_found']} ({c['copies_found']} copies across the sources)")
    lines.append(f"- In range: {c['in_range']}; held: {c['held']}; skipped with errors: {c['skipped']}")
    lines.append(f"- {'Written' if rep['mode'] == 'write' else 'Ready to write'}: {c['ready']} "
                 f"(reviewed {c['reviewed']}, not reviewed {c['unreviewed']})")
    for layout, count in c["by_layout"].items():
        lines.append(f"  - {layout}: {count}")
    ms, fn = c["manuscript_from"], c["field_note_from"]
    lines.append(f"- Manuscript from: edition file {ms['edition file']}, master {ms['master']}, none {ms['none']}")
    lines.append(f"- Field note from: zip {fn['zip']}, manuscript {fn['manuscript']}, none {fn['none']}")
    for part in rep["parts"]:
        lines.append(f"- {part['folder']}: {part['editions']} editions, {part['first']} to {part['last']}, "
                     f"{part['panels']} panels")

    def section(title, items, fmt):
        if items:
            lines.extend(["", f"## {title} ({len(items)})", ""])
            md_list(lines, items, fmt)

    section("Source problems (errors)", rep["source_problems"], str)
    section("Skipped with errors", rep["skipped"],
            lambda s: f"{s['episode_id']} ({s['source']}): {'; '.join(s['problems'])}")
    section("SHA-256 mismatches", rep["sha_mismatches"], lambda s: f"{s['episode_id']}: {s['file']} ({s['source']})")
    section("Held but not in any source (errors: a typo here lets the edition through)", rep["held_not_found"], str)
    section("Duplicates nothing tells apart (errors)", rep["ambiguous_duplicates"], str)
    section("Held", rep["held"], str)
    section("Duplicates (the latest source wins)", rep["duplicates"], duplicate_line)
    section("Editions in more than one manuscript section (the later one used)", rep["manuscript_duplicates"], str)
    if rep["unknown_cast"]:
        lines.extend(["", f"## Unknown cast, dropped ({len(rep['unknown_cast'])} names)", ""])
        md_tally(lines, rep["unknown_cast"])
    if rep["unknown_speakers"]:
        lines.extend(["", f"## Unknown speakers, kept as written, their editions not reviewed "
                      f"({len(rep['unknown_speakers'])} names)", ""])
        md_tally(lines, rep["unknown_speakers"])
    section("Dialogue not read in full as Speaker: \"line\" pairs (not reviewed)", rep["unparsed_dialogue"],
            lambda d: f"{d['episode_id']} P{d['panel']}: {d['text'][:120]}")
    if rep["unmapped_tracks"]:
        lines.extend(["", f"## Tracks with no themes ({len(rep['unmapped_tracks'])}): add them to the themes file", ""])
        md_tally(lines, rep["unmapped_tracks"])
    section("No track in the manuscript", rep["no_track"], str)
    section("Storyboard panel count differs from the art", rep["panel_count_mismatches"],
            lambda m: f"{m['episode_id']}: storyboard {m['storyboard_panels']}, art {m['panel_count']}")
    section("Not reviewed", rep["unreviewed"], lambda u: f"{u['episode_id']}: {u['reason']}")
    w = rep["warnings"]
    section("Warning: Try line over 400 characters", w["try_over_400"], lambda x: f"{x['episode_id']}: {x['chars']}")
    section("Warning: field note outside 40-80 words", w["note_words"], lambda x: f"{x['episode_id']}: {x['words']} words")
    section("Warning: no Try this week line", w["no_try_line"], str)
    section("Warning: no field note", w["no_field_note"], str)
    section("Warning: lesson over 800 characters", w["lesson_over_800"], lambda x: f"{x['episode_id']}: {x['chars']}")
    section("Warning: title over 120 characters", w["title_over_120"], lambda x: f"{x['episode_id']}: {x['chars']}")
    section("Warning: panel rows without an edition", w["orphan_panel_rows"], str)
    section("Other warnings", w["other"], str)
    lines.append("")
    return "\n".join(lines)


# ---------------------------------------------------------------- command line


class Parser(argparse.ArgumentParser):
    def error(self, message):
        sys.exit(f"{message}.\n{__doc__}")


def parse_args(argv):
    p = Parser(add_help=False, allow_abbrev=False)
    p.add_argument("--source", action="extend", nargs="+", default=[])
    p.add_argument("--manuscript", action="extend", nargs="+", default=[])
    p.add_argument("--out")
    p.add_argument("--check", action="store_true")
    p.add_argument("--from", dest="lo", type=int, default=1)
    p.add_argument("--to", dest="hi", type=int, default=None)
    p.add_argument("--part-size", type=int, default=MAX_PART_SIZE)
    p.add_argument("--hold", action="extend", nargs="+", default=[])
    p.add_argument("--themes", default=str(DEFAULT_THEMES))
    p.add_argument("-h", "--help", action="store_true")
    opts, rest = p.parse_known_args(argv)
    if opts.help:
        print(__doc__)
        sys.exit(0)
    for arg in rest:
        if arg.startswith("-"):
            sys.exit(f"Unknown option {arg}.\n{__doc__}")
        sys.exit(f"Unexpected argument {arg}: give sources with --source.\n{__doc__}")
    if opts.check and opts.out:
        sys.exit("--check writes nothing, so it takes no --out.")
    if not opts.check and not opts.out:
        sys.exit(f"Give --out <folder>, or --check.\n{__doc__}")
    if not opts.source:
        sys.exit(f"Give at least one --source <zip|folder>.\n{__doc__}")
    for path in opts.source:
        if not os.path.isdir(path) and not (os.path.isfile(path) and zipfile.is_zipfile(path)):
            sys.exit(f"{path} isn't a folder or a zip.")
    for path in opts.manuscript:
        if not os.path.isfile(path):
            sys.exit(f"{path} isn't a file.")
    if not 1 <= opts.part_size <= MAX_PART_SIZE:
        sys.exit(f"--part-size takes 1 to {MAX_PART_SIZE}: the importer reads at most {MAX_PART_SIZE} at once.")
    opts.hi = opts.hi if opts.hi is not None else 10**7
    if opts.lo < 1 or opts.hi < opts.lo:
        sys.exit("--from and --to need 1 <= from <= to.")
    hold = set()
    for value in opts.hold:
        for item in filter(None, (v.strip() for v in value.split(","))):
            n = parse_id(item) if item.upper().startswith("AAW") else (int(item) if item.isdigit() else None)
            if not n:
                sys.exit(f"--hold {item}: give edition ids like AAW-335.")
            hold.add(n)
    opts.hold = hold
    opts.manuscripts = opts.manuscript
    return opts


def git_work_tree(path):
    """The nearest folder at or above path with a .git folder or file (a worktree's), or None."""
    cur = os.path.realpath(path)
    while True:
        if os.path.lexists(os.path.join(cur, ".git")):
            return cur
        parent = os.path.dirname(cur)
        if parent == cur:
            return None
        cur = parent


def guard_out(out):
    real = os.path.normcase(os.path.realpath(out))
    repo = os.path.normcase(REPO)
    if real == repo or real.startswith(repo + os.sep):
        sys.exit(f"{out} is inside the repository. Choose a folder outside it.")
    # The main checkout, another worktree or any other repository: a git add there commits the art.
    tree = git_work_tree(out)
    if tree:
        sys.exit(f"{out} is inside a git working tree ({tree}). Choose a folder outside it.")
    if os.path.exists(out) and (not os.path.isdir(out) or os.listdir(out)):
        sys.exit(f"{out} isn't empty. Choose a new folder.")


def main(argv):
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(errors="replace")
        except (ValueError, OSError):
            pass
    opts = parse_args(argv)
    themes = Themes(opts.themes)
    rep = new_report()
    rep["mode"] = "check" if opts.check else "write"
    rep["range"] = {"from": opts.lo, "to": opts.hi}
    rep["part_size"] = opts.part_size
    rep["manuscripts"] = [os.path.basename(m) for m in opts.manuscripts]

    out, work = opts.out, None
    if out:
        guard_out(out)
        os.makedirs(out, exist_ok=True)
        rep["out"] = os.path.abspath(out)
        work = os.path.join(out, ".work")
        stage, temp_root = os.path.join(work, "stage"), os.path.join(work, "nested")
        os.makedirs(stage)
        os.makedirs(temp_root)
    else:
        stage, temp_root = None, tempfile.mkdtemp(prefix="aaw-editions-")
    try:
        keep = lambda n: opts.lo <= n <= opts.hi and n not in opts.hold  # noqa: E731
        scan = Scan(keep, stage, temp_root, [out] if out else [])
        for path in opts.source:
            scan.source(path)
        rep["sources"] = scan.sources
        episodes = assemble(scan, opts, themes, rep)
        if out:
            write_parts(out, episodes, opts.part_size, rep)
    finally:
        shutil.rmtree(work or temp_root, ignore_errors=True)

    text = render_report(rep)
    failed = bool(rep["skipped"] or rep["source_problems"] or rep["held_not_found"] or rep["ambiguous_duplicates"])
    if out:
        with open(os.path.join(out, "report.md"), "w", encoding="utf-8") as f:
            f.write(text)
        with open(os.path.join(out, "report.json"), "w", encoding="utf-8") as f:
            json.dump(rep, f, ensure_ascii=False, indent=2)
        c = rep["counts"]
        print(
            f"Wrote {c['written']} editions in {len(rep['parts'])} part(s) to {out} "
            f"(reviewed {c['reviewed']}, not reviewed {c['unreviewed']}); held {c['held']}, "
            f"skipped {c['skipped']}, duplicates {len(rep['duplicates'])}. "
            f"Report: {os.path.join(out, 'report.md')}"
        )
        if rep["held_not_found"]:
            print(f"--hold matched no edition in the sources: {', '.join(rep['held_not_found'])}. "
                  "A typo there lets through the edition it meant to hold.")
        if failed:
            print("There were errors: see the report.")
    else:
        print(text)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
