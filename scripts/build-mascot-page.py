"""
Turn the sheets on which Amr and his friends use the page itself (B001-B250: 2,000 frames
of them climbing, sitting on and flying to buttons, cards and sliders) into what the site
plays.

    python -I scripts/build-mascot-page.py <sheets folder> [--record] [--only B003,B017]
                                           [--preview <folder>]
    python -I scripts/build-mascot-page.py --thumbs
    python -I scripts/build-mascot-page.py --check

The spec is docs/mascot/page-sheets.json. On these sheets the page is never drawn: a flat
bar of pure cyan stands in for the button's edge, the card or the slider's handle, at the
same place in all four slots of a row. Here it's cut out by its colour, and where it was
goes into the table, so the layer (mascot-outing.tsx) can put the real thing there.

Each sheet becomes one WebP of eight cells, cut to the widest and tallest thing on it, at
PX_PER_UNIT, as the album's stage sheets are (build-mascot-album.py, whose tools these are).
One unit is one px of the live sheet's cell: Amr stands 177 units tall on every sheet, and
`stance` (his height, or what it would be beside this friend, in the sheet's own px) sets
the scale.

What the spec says of a sheet:
  bar      [left, top, right, bottom] of the bar in the sheet's px, for row 1 and row 2;
           null in a row that has none.
  at       how the figures use the part (engine/outing/place.ts, Use): it decides which way
           the stretch they need of it runs.
  still    the slot that tells the scene best: its small picture in the Scenes tab.
  floor    the row somebody's feet stand on where that isn't the bar.
  erase    boxes in a slot that hold a stray mark, as in the album.
  haze     alpha up to this is cleared, and the rest stretched to match (24 if it isn't said).
  fringe   how many px from the bar a tint of it is looked for: 8, or 2 where somebody wears
           teal.
  rod      the bar stays, as a wooden one, since somebody is drawn behind it.
  down     [slot, left, right, from, to]: a row carried on down to where the bar began.

--record takes new sheets in (their sha256). --thumbs writes the Scenes tab's small pictures
(engine/outing/thumbs.ts). --check confirms the recorded sheets have shipped.
Needs Pillow, numpy and scipy. The source PNGs never ship.
"""

import hashlib
import importlib.util
import io
import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
_spec = importlib.util.spec_from_file_location("build_mascot_album", HERE / "build-mascot-album.py")
album = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(album)
packs, scenes, rx = album.packs, album.scenes, album.rx

SPEC = packs.ROOT / "docs" / "mascot" / "page-sheets.json"
OUT = packs.ROOT / "src" / "components" / "agent" / "mascot" / "engine" / "outing"
SHEETS_TS = OUT / "sheets.ts"
THUMBS_TS = OUT / "thumbs.ts"
THUMB_COLUMNS = 16
W, H = album.W, album.H
PX_PER_UNIT, PAD = album.PX_PER_UNIT, album.PAD
Q = (82, 74, 66)  # a sheet full of people gets the next one
HEAVY = 200 * 1024
HAZE = 24  # what's fainter than this is dust


def spec() -> dict:
    return json.loads(SPEC.read_text(encoding="utf-8"))


def without_bar(rgba: np.ndarray, sheet: dict, rect: list[int] | None) -> np.ndarray:
    """The slot without its bar. The bar is one flat colour to the last pixel; what's left of
    it at a figure's outline is a tint, and that goes to the outline's own dark."""
    out = rgba.copy()
    r, g, b, a = (out[..., i].astype(int) for i in range(4))
    bar = (r <= 2) & (g >= 253) & (b >= 253) & (a >= 250)
    if not bar.any() or not rect:
        return out
    # Within a few px of the bar anything as evenly green as blue is the bar's; on a sheet with
    # teal of its own (`fringe`) only what touches the bar, and only where it's bright.
    reach = sheet.get("fringe", 8)
    near = np.zeros_like(bar)
    x0, y0, x1, y1 = rect
    near[max(0, y0 - reach):y1 + reach, max(0, x0 - reach):x1 + reach] = True
    low = np.minimum(g, b)
    glow = low - r
    bright = 45 if reach > 2 else 90
    tint = near & ~bar & (a > 0) & (glow > bright) & (np.abs(g - b) < 34) & (low > (60 if reach > 2 else 175))
    share = np.clip(glow / 255, 0, 1)
    for i, full in enumerate((0, 255, 255)):
        v = out[..., i].astype(float)
        inner = np.clip((v - share * full) / np.clip(1 - share, 0.2, 1), 0, 255)
        out[..., i] = np.where(tint, inner, v).astype(np.uint8)
    out[..., 3] = np.where(tint, (a * (1 - share)).astype(int), out[..., 3]).astype(np.uint8)
    if sheet.get("rod"):
        # He's behind the bar in some pictures: there it stays, as a bar to do pull-ups on.
        ys = (np.nonzero(bar)[0] - y0) / max(1, y1 - y0 - 1)
        lit = np.interp(ys, [0, 0.12, 0.13, 0.35, 0.87, 0.88, 1], [0, 0, 0.82, 1, 0.6, 0, 0])
        out[bar] = np.concatenate([np.array([[196, 124, 62]]) * lit[:, None] + 26 * (lit[:, None] == 0), np.full((len(ys), 1), 255)], 1).astype(np.uint8)
    else:
        out[bar] = 0
    return out


def slots_of(path: Path, sheet: dict) -> list[np.ndarray]:
    return [without_bar(s, sheet, sheet["bar"][i // 4]) for i, s in enumerate(album.slots_of(path))]


def patched(sheet: dict, slots: list[np.ndarray]) -> list[np.ndarray]:
    """`down`: a row of the drawing carried on downward, where the bar cut it short."""
    for slot, x0, x1, y0, y1 in sheet.get("down", []):
        slots[slot - 1][y0 + 1:y1, x0:x1] = slots[slot - 1][y0, x0:x1]
    return slots


def touched(slot: np.ndarray, bar: list[int] | None, side: str) -> list[int] | None:
    """The columns (rows, for a wall) of the figure on the bar's edge: what the real part has
    to reach under."""
    if not bar:
        return None
    x0, y0, x1, y1 = bar
    solid = slot[..., 3] > 128
    if side == "wall":
        cols = solid[:, max(0, x0 - 6):min(W, x1 + 6)]
        ys = np.nonzero(cols.any(1))[0]
        return [int(ys[0]), int(ys[-1]) + 1] if len(ys) else None
    rows = solid[max(0, y0 - 8):min(H, y1 + 2)]
    xs = np.nonzero(rows.any(0))[0]
    return [int(xs[0]), int(xs[-1]) + 1] if len(xs) else None


def built(sheet: dict, slots: list[np.ndarray]) -> tuple[bytes, dict]:
    """The sheet's WebP, and its line in sheets.ts."""
    k = packs.STANCE_H / sheet["stance"] * PX_PER_UNIT  # stage px for a source px
    slots = [album.moved(s, dx, 0) if dx else s for s, dx in zip(slots, sheet.get("shift", [0] * 8))]
    solid = np.any([s[..., 3] > 0 for s in slots], 0)
    ys, xs = np.nonzero(solid)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    w, h = int(np.ceil((x1 - x0) * k)) + 2 * PAD, int(np.ceil((y1 - y0) * k)) + 2 * PAD
    out = Image.new("RGBA", (4 * w, 2 * h), (0, 0, 0, 0))
    for i, s in enumerate(slots):
        room = Image.new("RGBA", (W + 80, H + 80), (0, 0, 0, 0))
        room.paste(Image.fromarray(s), (40, 40))
        box = (40 + x0 - PAD / k, 40 + y0 - PAD / k, 40 + x0 + (w - PAD) / k, 40 + y0 + (h - PAD) / k)
        cell = np.array(room.convert("RGBa").resize((w, h), Image.LANCZOS, box=box).convert("RGBA"))
        cell[cell[..., 3] < 3] = 0
        out.paste(Image.fromarray(cell), ((i % 4) * w, (i // 4) * h))
    for q in Q:
        buf = io.BytesIO()
        out.save(buf, "WEBP", quality=q, method=6, alpha_quality=85, exact=False)
        if buf.tell() <= HEAVY:
            break
    unit = lambda v, o: round(float(((v - o) * k + PAD) / PX_PER_UNIT), 1)  # noqa: E731
    rect = lambda b: [unit(b[0], x0), unit(b[1], y0), unit(b[2], x0), unit(b[3], y0)]  # noqa: E731
    line = {"w": w, "h": h, "u": round(k / PX_PER_UNIT, 4), "o": [unit(0, x0), unit(0, y0)]}
    bars = [rect(b) if b else None for b in sheet["bar"]]
    if any(bars):
        line["bar"] = bars
    # What each slot shows, so the layer knows what it would cover.
    boxes, holds, feet, floor = [], [], [], sheet.get("floor")
    wall = sheet.get("at") == "side"
    for i, s in enumerate(slots):
        yy, xx = np.nonzero(s[..., 3] > 60)
        boxes.append([unit(xx.min(), x0), unit(yy.min(), y0), unit(xx.max() + 1, x0), unit(yy.max() + 1, y0)] if len(yy) else [0, 0, 0, 0])
        t = touched(s, sheet["bar"][i // 4], "wall" if wall else "edge")
        o = y0 if wall else x0
        holds.append([unit(t[0], o), unit(t[1], o)] if t else None)
        if floor:
            under = np.nonzero((s[max(0, floor - 16):floor + 8, :, 3] > 128).any(0))[0]
            feet.append([unit(under[0], x0), unit(under[-1] + 1, x0)] if len(under) else None)
    line["box"] = [[round(v) for v in b] for b in boxes]
    if any(bars):
        line["on"] = [[round(v) for v in t] if t else None for t in holds]
    if floor:
        line["floor"] = unit(floor, y0)
        line["feet"] = [[round(v) for v in t] if t else None for t in feet]
    return buf.getvalue(), line


def one(job: tuple[dict, Path]):
    sheet, path = job
    put_right = {"haze": HAZE, **{k: v for k, v in sheet.items() if k in ("erase", "haze")}}
    slots = patched(sheet, album.cleaned(put_right, slots_of(path, sheet)))
    return sheet["id"], *built(sheet, slots), slots


def lines_now() -> dict[str, str]:
    if not SHEETS_TS.exists():
        return {}
    return dict(re.findall(r"^  (b\d{3}): (\{.*\}),$", SHEETS_TS.read_text(encoding="utf-8"), re.M))


def ts(v) -> str:
    return "null" if v is None else album.ts(v) if not isinstance(v, (list, tuple, dict)) else (
        "{ " + ", ".join(f"{k}: {ts(x)}" for k, x in v.items()) + " }" if isinstance(v, dict)
        else "[" + ", ".join(ts(x) for x in v) + "]")


def write_sheets(done: dict[str, tuple[bytes, dict]], doc: dict) -> None:
    lines = lines_now()
    for code, (data, line) in done.items():
        entry: dict = {}
        album.put(code.lower(), data, entry, "src", "bytes")
        lines[code.lower()] = ts({**entry, **line})
    body = [f"  {s['id'].lower()}: {lines[s['id'].lower()]}," for s in doc["sheets"] if s["id"].lower() in lines]
    OUT.mkdir(parents=True, exist_ok=True)
    SHEETS_TS.write_text("\n".join([
        "/**",
        " * The sheets on which Amr and his friends use the page: its buttons, cards and sliders.",
        " * GENERATED by scripts/build-mascot-page.py from docs/mascot/page-sheets.json; don't edit",
        " * by hand, run the script.",
        " *",
        " * Each is one WebP of eight cells, four to a row, w x h px at PAGE_SCALE px to a unit (a",
        " * unit is one px of the live sheet's cell: Amr stands 177 tall). All the rest is in units",
        " * from the cell's top left: `bar` is where the page's own part goes, for row 1 and row 2",
        " * [left, top, right, bottom]; `box` what each slot shows; `on` the stretch of the part's",
        " * edge each slot stands on, holds or hangs from (rows, not columns, on a wall); `floor` the",
        " * row somebody stands on that isn't the part, and `feet` where on it. `u` is units",
        " * for a px of the drawing and `o` where the drawing's own corner would be, so that places",
        " * read off a drawing (acts.ts) can be found again.",
        " */",
        "",
        "export type Box = readonly [left: number, top: number, right: number, bottom: number];",
        "",
        "export interface PageSheet {",
        "  src: string;",
        "  bytes: number;",
        "  w: number;",
        "  h: number;",
        "  u: number;",
        "  bar?: readonly [Box | null, Box | null];",
        "  o: readonly [number, number];",
        "  box: readonly Box[];",
        "  on?: ReadonlyArray<readonly [number, number] | null>;",
        "  floor?: number;",
        "  feet?: ReadonlyArray<readonly [number, number] | null>;",
        "}",
        "",
        f"export const PAGE_SCALE = {PX_PER_UNIT};",
        "export const PAGE_COLUMNS = 4;",
        "",
        "// prettier-ignore",
        "export const PAGE_SHEETS = {",
        *body,
        "} as const satisfies Record<string, PageSheet>;",
        "",
        "export type PageSheetId = keyof typeof PAGE_SHEETS;",
        "",
        "/** The same table, by any code. */",
        "export const pageSheet = (code: PageSheetId): PageSheet => PAGE_SHEETS[code];",
        "",
    ]), encoding="utf-8", newline="\n")


def shown(folder: Path, sheet: dict, slots: list[np.ndarray]) -> None:
    """A sheet as it's cut, on the page's paper, with a real edge where its bar was."""
    folder.mkdir(parents=True, exist_ok=True)
    out = Image.new("RGBA", (4 * 384, 2 * 512), (236, 232, 222, 255))
    for i, slot in enumerate(slots):
        x, y = (i % 4) * 384, (i // 4) * 512
        bar = sheet["bar"][i // 4] if sheet.get("bar") else None
        if bar:
            out.paste((255, 255, 255, 255), (x + bar[0], y + bar[1], x + bar[2], y + bar[3]))
        out.alpha_composite(Image.fromarray(slot.astype("uint8"), "RGBA"), (x, y))
    out.convert("RGB").save(folder / f"{sheet['id']}.png")


def thumb_atlas(doc: dict, lines: dict[str, str]) -> tuple[bytes, list[dict]]:
    """The one picture that tells each scene best, as big as it goes, on its cell's floor."""
    items = [s for s in doc["sheets"] if s["id"].lower() in lines]
    tw, th = album.THUMB_W, album.THUMB_H
    atlas = Image.new("RGBA", (THUMB_COLUMNS * tw, -(-len(items) // THUMB_COLUMNS) * th), (0, 0, 0, 0))
    for i, s in enumerate(items):
        im = Image.open(packs.PUBLIC / re.search(r"/mascot/([^\"]+)", lines[s["id"].lower()])[1]).convert("RGBA")
        w, h = im.width // 4, im.height // 2
        r, c = divmod(s["still"] - 1, 4)
        cell = im.crop((c * w, r * h, (c + 1) * w, (r + 1) * h))
        cell = cell.crop(cell.getbbox())
        k = min(tw / cell.width, th / cell.height)
        size = (max(1, round(cell.width * k)), max(1, round(cell.height * k)))
        small = cell.convert("RGBa").resize(size, Image.LANCZOS).convert("RGBA")
        x, y = (i % THUMB_COLUMNS) * tw, (i // THUMB_COLUMNS) * th
        atlas.alpha_composite(small, (x + (tw - small.width) // 2, y + th - small.height))
    out = io.BytesIO()
    atlas.save(out, "WEBP", quality=68, alpha_quality=80, method=6)
    return out.getvalue(), items


def thumbs_ts(name: str, data: bytes, items: list[dict]) -> str:
    rows = -(-len(items) // THUMB_COLUMNS)
    return "\n".join([
        "/**",
        " * The scenes on the page's own parts, as the Scenes tab lists them: code, title, who's in",
        f" * it, in the order of their small pictures in the atlas ({THUMB_COLUMNS} to a row). GENERATED by",
        " * scripts/build-mascot-page.py --thumbs; don't edit by hand.",
        " */",
        "",
        "export const PAGE_THUMBS = {",
        f'  src: "/mascot/{name}",',
        f"  bytes: {len(data)},",
        f"  cell: {{ w: {album.THUMB_W}, h: {album.THUMB_H} }},",
        f"  columns: {THUMB_COLUMNS},",
        f"  rows: {rows},",
        "} as const;",
        "",
        "export type Listed = readonly [code: string, title: string, who: string];",
        "",
        "// prettier-ignore",
        "export const PAGE_LIST: readonly Listed[] = [",
        *(f"  {json.dumps([s['id'].lower(), s['title'], ' '.join(s['who'])], ensure_ascii=False)}," for s in items),
        "];",
        "",
    ])


def thumbs_now() -> tuple[str, bytes, str]:
    data, items = thumb_atlas(spec(), lines_now())
    name = f"amr-page-thumbs.{hashlib.sha256(data).hexdigest()[:8]}.webp"
    return name, data, thumbs_ts(name, data, items)


def write_thumbs() -> None:
    name, data, text = thumbs_now()
    for old in packs.PUBLIC.glob("amr-page-thumbs.*.webp"):
        old.unlink()
    (packs.PUBLIC / name).write_bytes(data)
    THUMBS_TS.write_text(text, encoding="utf-8", newline="\n")
    print(f"thumbnails: {name} {len(data) // 1024} KB")


def problems() -> list[str]:
    """What the shipped files lack of what's on record."""
    lines, bad = lines_now(), []
    for s in spec()["sheets"]:
        line = lines.get(s["id"].lower())
        if not s.get("sha256"):
            continue
        if not line:
            bad.append(f"{s['id']}: recorded, but it isn't in {SHEETS_TS.name}")
        elif not (packs.PUBLIC / re.search(r"/mascot/([^\"]+)", line)[1]).exists():
            bad.append(f"{s['id']}: its file is missing")
    named = {re.search(r"/mascot/([^\"]+)", line)[1] for line in lines.values()}
    bad += [f"{p.name}: no sheet uses it" for p in packs.PUBLIC.glob("amr-b[0-9][0-9][0-9].*.webp") if p.name not in named]
    name, _, text = thumbs_now()
    if not THUMBS_TS.exists() or THUMBS_TS.read_text(encoding="utf-8") != text:
        bad.append(f"{THUMBS_TS.name} is stale (--thumbs)")
    elif not (packs.PUBLIC / name).exists():
        bad.append("the thumbnail atlas is missing (--thumbs)")
    return bad


def main() -> None:
    args = sys.argv[1:]
    if "-h" in args or "--help" in args:
        raise SystemExit(__doc__)
    if "--thumbs" in args:
        write_thumbs()
        return
    if "--check" in args:
        bad = problems()
        if bad:
            raise SystemExit("\n".join(bad))
        print(f"page: {sum(1 for s in spec()['sheets'] if s.get('sha256'))} sheets taken in, all shipped")
        return
    folder = rx.expansion.folder_arg(args, ("--preview", "--only"))
    only = set(args[args.index("--only") + 1].split(",")) if "--only" in args else None
    preview = Path(args[args.index("--preview") + 1]) if "--preview" in args else None
    doc, files = spec(), {p.name[:4]: p for p in sorted(folder.glob("B*.png"))}
    jobs = []
    for sheet in doc["sheets"]:
        if (only and sheet["id"] not in only) or sheet["id"] not in files:
            continue
        got = scenes.sha256(files[sheet["id"]])
        if "--record" in args:
            sheet["sha256"] = got
        elif got != sheet.get("sha256"):
            raise SystemExit(f"{sheet['id']}: not the sheet on record; take a new one in with --record")
        jobs.append((sheet, files[sheet["id"]]))
    if not jobs:
        raise SystemExit("no sheet was built")
    done = {}
    with ProcessPoolExecutor() as pool:
        for code, data, line, slots in pool.map(one, jobs):
            done[code] = (data, line)
            if preview:
                shown(preview, next(s for s in doc["sheets"] if s["id"] == code), slots)
    write_sheets(done, doc)
    SPEC.write_text(album.dumped(doc), encoding="utf-8", newline="\n")
    print(f"{len(done)} sheets, {sum(len(d) for d, _ in done.values()) // 1024} KB")


if __name__ == "__main__":
    main()
