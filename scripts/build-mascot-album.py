"""
Turn Amr's album (sheets A001-A250: 2,000 frames of him and the book's cast) into what
the site plays.

    python -I scripts/build-mascot-album.py <sheets folder> [--record] [--align] [--only A003,A017]
                                            [--preview <folder>]
    python -I scripts/build-mascot-album.py --thumbs
    python -I scripts/build-mascot-album.py --check

The spec is docs/mascot/album-sheets.json. Two things come out of it:

  solo      sheets with Amr alone become ordinary packs (amr-a001.<hash>.webp, 1x and 2x) in
            mascot-packs.ts, cells and all, so engine/clips.ts plays them like the others.
  the rest  a friend alone, a friend with Amr, two friends or a group become stage sheets:
            one WebP each (amr-a004.<hash>.webp), cut to the widest and tallest thing on it
            and drawn at PX_PER_UNIT, listed in engine/company/stage-sheets.ts with where
            everybody's feet are. mascot-company.tsx plays them on a layer beside him.

One unit is one px of the live sheet's cell, so he stands 177 units tall on every sheet,
and `stance` (his height, or what it would be, in the sheet's own px) sets the scale.

What is put right, and where the spec says so:
  haze     alpha of 8 or less (or the sheet's own `haze`) is cleared, 248 or more made
           solid; crumbs go.
  erase    boxes in a slot that hold a stray mark.
  size     a slot drawn bigger or smaller than its sheet, about its own floor.
  hair     slots where he's seen from the side and his hair is a round ball
           (mascot_profile_hair.py).
  retouch  a strap where his watch goes, as in build-mascot-reactions.py; `tint`, one colour
           inside an outline moved to another; `patch`, an outline painted with the colour
           `at` a point; `line`, a contour the drawing lacks; `up`, a thread drawn on upward.
  shift    how far each slot moves so that what should stand still does. --align measures
           it: `pin: feet` holds the lower part of the figures on slot 1's, `walk` his head
           and chest, `neck` the collar he hangs from, `drawn` leaves the sheet alone. A
           slot that matches nothing stays as drawn. Numbers in the spec are used as they are
           unless --align is given; `hold` gives a slot's move by eye instead, and
           `nudge` adds to the one measured.
  head     on solo sheets, the size of his head, his colours and his clothes, as the
           reaction sheets have them.

--record takes new sheets in (their sha256). --thumbs writes the Scenes tab's small pictures of
them, and their titles, from the sheets as they ship (engine/album-thumbs.ts). --check confirms
the recorded sheets have shipped and those pictures are theirs.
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
from PIL import Image, ImageDraw, ImageFilter

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import mascot_profile_hair as profile_hair  # noqa: E402

_spec = importlib.util.spec_from_file_location("build_mascot_reactions", HERE / "build-mascot-reactions.py")
rx = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(rx)
packs, scenes, heads = rx.packs, rx.scenes, rx.heads

SPEC = packs.ROOT / "docs" / "mascot" / "album-sheets.json"
STAGE = packs.ROOT / "src" / "components" / "agent" / "mascot" / "engine" / "company" / "stage-sheets.ts"
W, H = packs.SLOT_W, packs.SLOT_H
FLOOR = 480  # the floor line of a slot
PX_PER_UNIT = 1.375  # he is 132 css px wide on a desktop: sharp at twice that
LIFTED = 8  # units his collar rises when he's picked up
PAD = 2  # px of clear edge round a stage cell
CRUMB = 30  # a loose mark smaller than this many px goes
SOLO_Q2 = 80  # the 2x solo cells: 80 looks like the other packs' 86 at the size they show
STAGE_Q = 82
FAINT_GAIN = 0.86  # a shift is worth taking when it brings the difference down to this
SURE = 70  # ...and, when it's a long one, leaves less than this


def spec() -> dict:
    return json.loads(SPEC.read_text(encoding="utf-8"))


def slots_of(path: Path) -> list[np.ndarray]:
    rgba = np.array(Image.open(path).convert("RGBA"))
    if rgba.shape[:2] != (2 * H, 4 * W):
        raise SystemExit(f"{path.name}: {rgba.shape[1]} x {rgba.shape[0]}, not 1536 x 1024")
    a = rgba[..., 3]
    a[a <= rx.HAZE] = 0
    a[a >= rx.SOLID] = 255
    rgba[a == 0] = 0
    return [rgba[(i // 4) * H:(i // 4 + 1) * H, (i % 4) * W:(i % 4 + 1) * W].copy() for i in range(8)]


def moved(slot: np.ndarray, dx: float, dy: float, size: float = 1.0) -> np.ndarray:
    """The slot moved by dx, dy px, and made `size` as big about the middle of its floor."""
    if size == 1.0 and float(dx).is_integer() and float(dy).is_integer():
        out = np.zeros_like(slot)
        dx, dy = int(dx), int(dy)
        ys, xs = slice(max(0, dy), min(H, H + dy)), slice(max(0, dx), min(W, W + dx))
        out[ys, xs] = slot[max(0, -dy):min(H, H - dy), max(0, -dx):min(W, W - dx)]
        return out
    cx = float(np.nonzero(slot[..., 3] > 128)[1].mean())
    im = Image.fromarray(slot).convert("RGBa").transform(
        (W, H), Image.AFFINE,
        (1 / size, 0, cx - (cx + dx) / size, 0, 1 / size, FLOOR - (FLOOR + dy) / size), Image.BICUBIC)
    return np.array(im.convert("RGBA"))


def tinted(slot: np.ndarray, touch: dict) -> np.ndarray:
    """Inside the outline, the colours near `from` moved to `to`, light and shade kept."""
    big = Image.new("L", (W, H), 0)
    ImageDraw.Draw(big).polygon([tuple(p) for p in touch["outline"]], fill=255)
    inside = np.asarray(big) > 0
    rgb = slot[..., :3].astype(float)
    was, to = np.array(touch["from"], float), np.array(touch["to"], float)
    near = np.clip(1.6 - np.abs(rgb / rgb.max(-1, keepdims=True).clip(1) - was / was.max()).sum(-1) / touch.get("reach", 0.45), 0, 1)
    lift = (rgb.max(-1, keepdims=True) / was.max()).clip(0, 1.5)
    w = (inside & (slot[..., 3] > 0))[..., None] * near[..., None]
    out = slot.copy()
    out[..., :3] = np.clip(rgb * (1 - w) + to * lift * w + 0.5, 0, 255).astype(np.uint8)
    return out


def painted(slot: np.ndarray, touch: dict) -> np.ndarray:
    """`patch`, `line` and `up`: what the drawing lacks, or has too much of."""
    out = slot.copy()
    if touch["as"] == "up":  # the row of a thread at y carried to the top, thinning out there
        (x0, x1), y = touch["x"], touch["y"]
        for row in range(y):
            out[row, x0:x1] = slot[y + 4, x0:x1]
            out[row, x0:x1, 3] = (out[row, x0:x1, 3] * min(1.0, row / 60)).astype(np.uint8)
        return out
    big = Image.new("L", (W * 4, H * 4), 0)
    points = [((x + 0.5) * 4, (y + 0.5) * 4) for x, y in touch["outline"]]
    if touch["as"] == "line":
        ImageDraw.Draw(big).line(points, fill=255, width=round(4 * touch.get("width", 3)), joint="curve")
        ink = np.array([28.0, 26.0, 26.0])
    else:
        ImageDraw.Draw(big).polygon(points, fill=255)
        x, y = touch["at"]
        ink = np.median(slot[y - 2:y + 3, x - 2:x + 3, :3].reshape(-1, 3), 0)
    mask = np.asarray(big.resize((W, H), Image.BOX).filter(ImageFilter.GaussianBlur(0.8))).astype(float) / 255
    out[..., :3] = np.clip(slot[..., :3] * (1 - mask[..., None]) + ink * mask[..., None] + 0.5, 0, 255).astype(np.uint8)
    if touch["as"] == "line":
        out[..., 3] = np.maximum(slot[..., 3], (mask * 255).astype(np.uint8))
        out[slot[..., 3] == 0, :3] = ink
    out[out[..., 3] == 0] = 0
    return out


def cleaned(sheet: dict, slots: list[np.ndarray]) -> list[np.ndarray]:
    """Everything the spec puts right, short of the shifts."""
    out = []
    for i, slot in enumerate(slots):
        key = str(i + 1)
        if "haze" in sheet:
            a = slot[..., 3].astype(float)
            slot[..., 3] = np.clip((a - sheet["haze"]) * 255 / (255 - sheet["haze"]) + 0.5, 0, 255).astype(np.uint8)
            slot[slot[..., 3] == 0] = 0
        for x0, y0, x1, y1 in sheet.get("erase", {}).get(key, []):
            slot[y0:y1, x0:x1] = 0
        for ys, xs in heads.components(slot[..., 3] > 0)[1:]:
            if len(ys) < CRUMB:
                slot[ys, xs] = 0
        for touch in sheet.get("retouch", {}).get(key, []):
            how = {"tint": tinted, "patch": painted, "line": painted, "up": painted}.get(touch["as"])
            slot = how(slot, touch) if how else rx.retouched(slot, [touch])
        if i + 1 in sheet.get("hair", []):
            shorter = profile_hair.shortened(slot)
            slot = slot if shorter is None else shorter
        size = sheet.get("size", {}).get(key, 1.0)
        out.append(moved(slot, 0, 0, size) if size != 1.0 else slot)
    return out


# ── What should stand still ─────────────────────────────────────────────────


def rows_of(slot: np.ndarray) -> tuple[int, int]:
    ys = np.nonzero((slot[..., 3] > 128).any(1))[0]
    return int(ys[0]), int(ys[-1]) + 1


def weighed(slot: np.ndarray) -> np.ndarray:
    f = slot.astype(np.float32)
    return np.concatenate([f[..., :3] * (f[..., 3:] / 255) * 0.6, f[..., 3:]], -1)


def differ(a: np.ndarray, b: np.ndarray, dx: int, dy: int, rows: tuple[int, int]) -> float:
    """How unlike `a` those rows are when `b` is moved by dx, dy."""
    h, w = a.shape[:2]
    ys = np.arange(*rows)
    ys = ys[(ys - dy >= 0) & (ys - dy < h)]
    part = np.zeros((len(ys), w, 4), np.float32)
    if dx >= 0:
        part[:, dx:] = b[ys - dy][:, :w - dx]
    else:
        part[:, :dx] = b[ys - dy][:, -dx:]
    d = np.minimum(np.abs(a[ys] - part).sum(-1), 160)
    some = (a[ys][..., 3] > 40) | (part[..., 3] > 40)
    return float(d[some].mean()) if some.any() else 160.0


def match(a: np.ndarray, b: np.ndarray, rows: tuple[int, int], reach: tuple[int, int]) -> tuple[int, int, float, float]:
    """The move of `b` that puts these rows most nearly on `a`'s: dx, dy, before, after."""
    a2, b2, r2 = a[::2, ::2], b[::2, ::2], (rows[0] // 2, rows[1] // 2)
    rx_, ry = reach[0] // 2, reach[1] // 2
    _, dx, dy = min((differ(a2, b2, x, y, r2), x, y) for x in range(-rx_, rx_ + 1) for y in range(-ry, ry + 1, 2 if ry else 1))
    after, dx, dy = min((differ(a, b, 2 * dx + i, 2 * dy + j, rows), 2 * dx + i, 2 * dy + j)
                        for i in range(-3, 4) for j in (range(-3, 4) if ry else (0,)))
    return dx, dy, differ(a, b, 0, 0, rows), after


def neck_of(slot: np.ndarray) -> tuple[float, float] | None:
    m = heads.segment(Image.fromarray(slot))
    if not m.get("ok"):
        return None
    jaw = np.nonzero(m["masks"]["face"][max(0, m["neck"] - 12):m["neck"]].any(0))[0]
    return (float(np.median(jaw)) if len(jaw) else float(m["hc"])), float(m["neck"])


def aligned(sheet: dict, slots: list[np.ndarray]) -> list[list[int]]:
    """[dx, dy] for each slot. Slot n is held against slot 1, or against the slot `refs` names."""
    pin, refs, hold = sheet.get("pin", "feet"), sheet.get("refs", {}), sheet.get("hold", {})
    ref_of = [refs.get(str(i + 1), 1) - 1 for i in range(8)]
    seen = [weighed(s) for s in slots]
    out: list[list[int]] = [[0, 0] for _ in range(8)]
    for i in sorted(range(8), key=lambda n: (ref_of[n] != 0 and ref_of[n] != n, n)):
        key = str(i + 1)
        if key in hold:
            out[i] = hold[key]
            continue
        how = sheet.get("pins", {}).get(key, pin)
        ref = ref_of[i]
        if how == "drawn" or ref == i or i == 0:
            continue
        if how == "neck":
            here, there = neck_of(slots[i]), neck_of(slots[ref])
            if here and there:
                out[i] = [round(there[0] - here[0]) + out[ref][0], round(there[1] - here[1]) + out[ref][1]]
            continue
        top, floor = rows_of(slots[ref])
        tall = floor - top
        rows, reach = {"walk": ((top, int(top + 0.5 * tall)), (56, 24)),
                       "top": ((top, int(top + 0.4 * tall)), (60, 60)),
                       "feet": ((int(floor - 0.30 * tall), floor), (56, 0)),
                       "shoes": ((int(floor - 0.09 * tall), floor), (40, 0))}[how]
        dx, dy, before, after = match(seen[ref], seen[i], rows, reach)
        if after <= FAINT_GAIN * before and (after < SURE or abs(dx) <= 14 or how in ("walk", "top")):
            out[i] = [dx + out[ref][0], (dy if how == "top" else 0) + out[ref][1]]
        else:
            out[i] = list(out[ref])
    for key, (dx, dy) in sheet.get("nudge", {}).items():
        out[int(key) - 1] = [out[int(key) - 1][0] + dx, out[int(key) - 1][1] + dy]
    return out


# ── The two kinds of sheet ──────────────────────────────────────────────────


def standing_neck() -> tuple[float, float]:
    """The live idle's collar, in units: how far left of his feet's middle, how far up."""
    cell = np.array(packs.live_idle2x())
    x, y = neck_of(cell)
    return packs.LIVE_FEET_X - x / 2, packs.PACK_FLOOR - y / 2 - packs.HEADROOM * (cell.shape[0] == 2 * packs.CELL_H)


def anchor(sheet: dict, slots: list[np.ndarray], scale: float) -> tuple[float, float]:
    """What goes to the live feet and the floor: his own feet in slot 1, and the floor line.
    `feet: neck` hangs him from the collar instead, LIFTED units above where it is when he
    stands, with the collar over his feet's place; `feet: mid` puts the middle of all eight
    drawings there, for a sheet too wide to stand anywhere else."""
    how, (x, y) = sheet.get("feet", "own"), (0.0, float(FLOOR))
    if how == "neck":
        (x, neck), (left, up) = neck_of(slots[0]), standing_neck()
        return x + left / scale, neck + (up + LIFTED) / scale
    if how == "own":
        return rx.feet_x(slots[0], sheet["stance"]), y
    if how == "mid":
        seen = [np.nonzero((s[..., 3] > 128).any(0))[0] + sheet["shift"][i][0] for i, s in enumerate(slots)]
        return (min(v[0] for v in seen) + max(v[-1] for v in seen)) / 2, y
    return tuple(how)


def solo(sheet: dict, slots: list[np.ndarray]) -> tuple[dict, list[str]]:
    """Pack cells of a sheet with Amr alone: {frame id: {k: cell}}, and notes."""
    stance = sheet["stance"]
    try:
        scales, shrink, notes = rx.row_scales(sheet, slots, packs.STANCE_H / stance)
    except rx.Refused as why:  # a pose the measure can't read, or a sheet at its own scale
        scales, shrink, notes = [packs.STANCE_H / stance] * 8, [1.0] * 8, [f"CHECK {why}: give it a `scale`"]
    wide = [rx.hair_width(slots[r:r + 4]) if shrink[r] < 1 else 0 for r in (0, 4)]
    for i in range(8):
        if shrink[i] < 1:
            fitted = rx.fit_head(slots[i], shrink[i], wide[i // 4])
            if fitted is not None:
                slots[i] = fitted
            else:
                notes.append(f"slot {i + 1}: his head wasn't found, so it keeps its size")
    x, y = anchor(sheet, slots, scales[0])
    frames = {}
    for i, (dx, dy) in enumerate(sheet["shift"]):
        cell = {k: packs.register(Image.fromarray(slots[i]), scales[i], x - dx, y - dy, k) for k in packs.SCALES}
        edges = packs.overflow(cell[1])
        if edges:
            notes.append(f"slot {i + 1} passes the cell's {', '.join(edges)} edge and is cut there")
        frames[f"{sheet['pack']}.{i + 1}"] = cell
    return frames, notes + rx.coloured(sheet["id"], frames)


def feet_of(slot: np.ndarray, sheet: dict) -> dict[str, float]:
    """Whose feet are where (slot px): the lowest solid px of each figure."""
    who, stance = sheet["who"], sheet["stance"]
    solid = slot[..., 3] > 128
    band = solid[FLOOR - int(0.07 * stance):FLOOR]
    xs = np.nonzero(band)[1]
    if len(who) == 1:
        return {who[0]: float(np.median([xs.min(), xs.max()])) if len(xs) else W / 2}
    if "amr" not in who or len(who) > 2:
        return {}
    own = rx.expansion.own_feet_x(slot)
    amr = own if own is not None else (float(xs.max()) - 0.12 * stance if sheet["amr"] == "right" else float(xs.min()) + 0.12 * stance)
    off = 0.17 * stance
    rest = xs[xs < amr - off] if sheet["amr"] == "right" else xs[xs > amr + off]
    friend = float(np.median([rest.min(), rest.max()])) if len(rest) else (amr - 0.5 * stance if sheet["amr"] == "right" else amr + 0.5 * stance)
    return {"amr": amr, next(w for w in who if w != "amr"): friend}


def stage(sheet: dict, slots: list[np.ndarray]) -> tuple[bytes, dict]:
    """The sheet's WebP, and its line in stage-sheets.ts."""
    k = packs.STANCE_H / sheet["stance"] * PX_PER_UNIT  # stage px for a source px
    slots = [moved(s, *sheet["shift"][i]) for i, s in enumerate(slots)]
    solid = np.any([s[..., 3] > 0 for s in slots], 0)
    ys, xs = np.nonzero(solid)
    x0, x1, y0 = xs.min(), xs.max() + 1, ys.min()
    y1 = max(ys.max() + 1, FLOOR)
    w, h = int(np.ceil((x1 - x0) * k)) + 2 * PAD, int(np.ceil((y1 - y0) * k)) + 2 * PAD
    out = Image.new("RGBA", (4 * w, 2 * h), (0, 0, 0, 0))
    for i, s in enumerate(slots):
        room = Image.new("RGBA", (W + 40, H + 40), (0, 0, 0, 0))
        room.paste(Image.fromarray(s), (20, 20))
        box = (20 + x0 - PAD / k, 20 + y0 - PAD / k, 20 + x0 + (w - PAD) / k, 20 + y0 + (h - PAD) / k)
        cell = np.array(room.convert("RGBa").resize((w, h), Image.LANCZOS, box=box).convert("RGBA"))
        cell[cell[..., 3] < 3] = 0
        out.paste(Image.fromarray(cell), ((i % 4) * w, (i // 4) * h))
    buf = io.BytesIO()
    out.save(buf, "WEBP", quality=STAGE_Q, method=6, alpha_quality=85, exact=False)
    unit = lambda v, o: round(float(((v - o) * k + PAD) / PX_PER_UNIT), 1)  # noqa: E731
    # A step forward or a tail on the floor puts the middle of its feet off: `x` in the spec
    # (units) says where it stands, so its sheets lie on one another.
    first = feet_of(slots[0], sheet)
    last = feet_of(slots[7], sheet) if sheet["kind"] == "duo" else {}
    top, _ = rows_of(slots[0])
    line = {"w": w, "h": h, "floor": unit(FLOOR, y0),
            "x": {**{n: unit(v, x0) for n, v in first.items()}, **sheet.get("x", {})},
            "tall": round((FLOOR - top) * k / PX_PER_UNIT)}
    if last and abs(last["amr"] - first["amr"]) * k / PX_PER_UNIT > 1.5:
        line["end"] = unit(last["amr"], x0)
    if sheet["kind"] == "you":
        a5 = slots[4][..., 3] > 128
        ty = int(np.nonzero(a5.any(1))[0][0])
        tx = np.nonzero(a5[ty:ty + int(0.05 * sheet["stance"])])[1]
        line["grab"] = [unit(float(tx.mean()), x0), unit(ty, y0)]
    return buf.getvalue(), line


# ── Reading and writing ─────────────────────────────────────────────────────


def one(job: tuple[dict, Path, bool]):
    sheet, path, realign = job
    slots = cleaned(sheet, slots_of(path))
    if realign or "shift" not in sheet:
        sheet["shift"] = aligned(sheet, slots)
    if sheet["kind"] == "solo":
        frames, notes = solo(sheet, slots)
        return sheet, {f: {k: np.array(c) for k, c in cell.items()} for f, cell in frames.items()}, None, notes
    data, line = stage(sheet, slots)
    return sheet, None, (data, line), []


def solo_packs() -> list[str]:
    return [s["pack"] for s in spec()["sheets"] if s["kind"] == "solo"]


def write_solo(built: dict[str, dict], doc: dict) -> None:
    shipped = packs.shipped_packs()
    ours = [s["pack"] for s in doc["sheets"] if s["kind"] == "solo"]
    manifest = {p: e for p, (e, _f) in shipped.items() if p not in ours}
    order = {p: f for p, (_e, f) in shipped.items() if p not in ours}
    for pack in ours:
        if pack not in built:
            if pack in shipped:
                manifest[pack], order[pack] = shipped[pack]
            continue
        entry = {"frames": 8}
        for k in packs.SCALES:
            img = packs.pack_sheet([Image.fromarray(c[k]) for c in built[pack].values()], k)
            buf = io.BytesIO()
            img.save(buf, "WEBP", quality=86 if k == 1 else SOLO_Q2, method=6, alpha_quality=90, exact=False)
            put(f"{pack}{'' if k == 1 else '@2x'}", buf.getvalue(), entry, "src" if k == 1 else "src2x", "bytes" if k == 1 else "bytes2x")
        manifest[pack], order[pack] = entry, list(built[pack])
    packs.PACKS.clear()
    packs.PACKS.update(order)
    packs.write_manifest(manifest)


def put(stem: str, data: bytes, entry: dict, src: str, size: str) -> None:
    name = f"amr-{stem}.{hashlib.sha256(data).hexdigest()[:8]}.webp"
    (packs.PUBLIC / name).write_bytes(data)
    for old in packs.PUBLIC.glob(f"amr-{stem}.*.webp"):
        if old.name != name:
            old.unlink()
    entry[src], entry[size] = f"/mascot/{name}", len(data)


def stage_lines() -> dict[str, str]:
    """The lines stage-sheets.ts holds now, by pack."""
    if not STAGE.exists():
        return {}
    return dict(re.findall(r"^  (a\d{3}): (\{.*\}),$", STAGE.read_text(encoding="utf-8"), re.M))


def write_stage(built: dict[str, tuple[bytes, dict]], doc: dict) -> None:
    lines = stage_lines()
    for pack, (data, line) in built.items():
        entry: dict = {}
        put(pack, data, entry, "src", "bytes")
        lines[pack] = ts({**entry, **line})
    body = [f"  {s['pack']}: {lines[s['pack']]}," for s in doc["sheets"] if s["pack"] in lines]
    STAGE.write_text("\n".join([
        "/**",
        " * The album's stage sheets: a friend alone, a friend with Amr, two friends, a group.",
        " * GENERATED by scripts/build-mascot-album.py from docs/mascot/album-sheets.json; don't",
        " * edit by hand, run the script.",
        " *",
        " * Each is one WebP of eight cells, four to a row, w x h px at STAGE_SCALE px to a unit",
        " * (a unit is one px of the live sheet's cell: Amr stands 177 tall). In units, from the",
        " * cell's top left: `floor` the row they stand on, `x` the middle of each one's feet in",
        " * slot 1, `end` where Amr's are in slot 8 when he has moved, `tall` how high the tallest",
        " * reaches in slot 1, `grab` where a friend hangs from when it's carried. File names carry",
        " * a hash of their bytes, so /mascot/* can be cached for a year.",
        " */",
        "",
        "export interface StageSheet {",
        "  src: string;",
        "  bytes: number;",
        "  w: number;",
        "  h: number;",
        "  floor: number;",
        "  x: Readonly<Record<string, number>>;",
        "  tall: number;",
        "  end?: number;",
        "  grab?: readonly [number, number];",
        "}",
        "",
        f"export const STAGE_SCALE = {PX_PER_UNIT};",
        "export const STAGE_COLUMNS = 4;",
        "",
        "// prettier-ignore",
        "export const STAGE_SHEETS = {",
        *body,
        "} as const satisfies Record<string, StageSheet>;",
        "",
        "export type StageId = keyof typeof STAGE_SHEETS;",
        "",
    ]), encoding="utf-8", newline="\n")


def ts(v) -> str:
    if isinstance(v, dict):
        return "{ " + ", ".join(f"{k}: {ts(x)}" for k, x in v.items()) + " }"
    if isinstance(v, (list, tuple)):
        return "[" + ", ".join(ts(x) for x in v) + "]"
    return json.dumps(v)


# What the Scenes tab lists of Amr alone, and the picture that stands for it: {scene: (sheet, slot)}.
# The scenes with his friends are all listed, each by the picture it holds longest.
LISTED = {
    "a181": ("a181", 2), "a182": ("a182", 4), "a183": ("a183", 8), "a184": ("a184", 5), "a185": ("a185", 7),
    "a154": ("a154", 1), "a155": ("a155", 1), "a091": ("a091", 5), "a087": ("a087", 5), "a055": ("a054", 1),
    "a003": ("a003", 3), "a149": ("a149", 8), "a150": ("a150", 3), "a156": ("a156", 5),
    "a186.wait": ("a186", 7), "a188": ("a188", 5), "a189": ("a189", 3), "a190": ("a190", 1),
    "a213": ("a213", 8), "a214": ("a214", 7), "a215": ("a215", 4), "a216": ("a216", 8), "a217": ("a217", 7),
    "a218": ("a218", 7),
}
# Listed under a name of its own where the sheet's says which way it was drawn: he walks out
# into the page from whichever side he's parked on, and back.
RETITLED = {"a003": "A walk and back"}
THUMB_W, THUMB_H, THUMB_COLUMNS = 72, 84, 16
SCRIPTS = STAGE.with_name("scripts.ts")
THUMBS_TS = STAGE.parent.with_name("album-thumbs.ts")


def longest(line: str) -> int:
    """The picture a line of beats holds longest (visit.ts stillSlot)."""
    held: dict[int, int] = {}
    for a, b, ms in re.findall(r"([1-8])(?:-([1-8]))?:(\d+)", line):
        lo, hi = sorted((int(a), int(b or a)))
        for slot in range(lo, hi + 1):
            held[slot] = max(held.get(slot, 0), int(ms))
    return max(held, key=lambda s: (held[s], -s))


def thumb_items() -> list[tuple[str, str, int]]:
    acts = re.findall(r'code: "(a\d{3})",[\s\S]*?line: "([^"]+)"', SCRIPTS.read_text(encoding="utf-8"))
    return [(k, c, s) for k, (c, s) in LISTED.items()] + [(c, c, longest(line)) for c, line in acts]


def thumb_atlas() -> tuple[bytes, list[tuple[str, str, int]], int]:
    shipped, lines, items = packs.shipped_packs(), stage_lines(), thumb_items()
    rows = -(-len(items) // THUMB_COLUMNS)
    atlas = Image.new("RGBA", (THUMB_COLUMNS * THUMB_W, rows * THUMB_H), (0, 0, 0, 0))
    for i, (_, code, slot) in enumerate(items):
        solo = code in shipped
        src = shipped[code][0]["src2x"] if solo else re.search(r'"(/mascot/[^"]+)"', lines[code])[1]
        im = Image.open(packs.PUBLIC / Path(src).name).convert("RGBA")
        cols = packs.COLUMNS if solo else 4
        w, h = im.width // cols, im.height // -(-8 // cols)
        r, c = divmod(slot - 1, cols)
        cell = im.crop((c * w, r * h, (c + 1) * w, (r + 1) * h))
        # As big as it goes, standing on the cell's floor.
        box = cell.getbbox()
        cell = cell.crop(box)
        k = min(THUMB_W / cell.width, THUMB_H / cell.height)
        small = cell.convert("RGBa").resize((max(1, round(cell.width * k)), max(1, round(cell.height * k))), Image.LANCZOS)
        x, y = (i % THUMB_COLUMNS) * THUMB_W, (i // THUMB_COLUMNS) * THUMB_H
        atlas.alpha_composite(small.convert("RGBA"), (x + (THUMB_W - small.width) // 2, y + THUMB_H - small.height))
    return packs.webp_bytes(atlas), items, rows


def thumbs_ts(name: str, data: bytes, items, rows: int) -> str:
    key = lambda s: s if s.isidentifier() else json.dumps(s)
    titles = {s["pack"]: s["title"] for s in spec()["sheets"]} | RETITLED
    return "\n".join([
        "/**",
        " * The album in the Scenes tab: a small picture of each listed scene, all in one atlas",
        f" * ({THUMB_COLUMNS} to a row), and the titles of the ones he does alone. Those of his friends' scenes",
        " * are with their timing (company/scripts.ts). GENERATED by scripts/build-mascot-album.py",
        " * --thumbs; don't edit by hand.",
        " */",
        "",
        "export const ALBUM_THUMBS = {",
        f'  src: "/mascot/{name}",',
        f"  bytes: {len(data)},",
        f"  cell: {{ w: {THUMB_W}, h: {THUMB_H} }},",
        f"  columns: {THUMB_COLUMNS},",
        f"  rows: {rows},",
        "} as const;",
        "",
        "/** Each listed scene's cell in the atlas. */",
        "export const ALBUM_THUMB_INDEX: Readonly<Record<string, number>> = {",
        *(f"  {key(scene)}: {i}," for i, (scene, _, _) in enumerate(items)),
        "};",
        "",
        "/** What he does alone, by scene. */",
        "export const ALBUM_TITLES: Readonly<Record<string, string>> = {",
        *(f"  {key(scene)}: {json.dumps(titles[scene.split('.')[0]], ensure_ascii=False)}," for scene in LISTED),
        "};",
        "",
    ])


def write_thumbs() -> None:
    data, items, rows = thumb_atlas()
    for old in packs.PUBLIC.glob("amr-album-thumbs.*.webp"):
        old.unlink()
    name = f"amr-album-thumbs.{hashlib.sha256(data).hexdigest()[:8]}.webp"
    (packs.PUBLIC / name).write_bytes(data)
    THUMBS_TS.write_text(thumbs_ts(name, data, items, rows), encoding="utf-8", newline="\n")
    print(f"thumbnails: {len(items)} scenes, {name} {len(data) // 1024} KB")


def problems() -> list[str]:
    shipped, lines, bad = packs.shipped_packs(), stage_lines(), []
    for s in spec()["sheets"]:
        if not s.get("sha256"):
            continue
        if s["kind"] == "solo":
            if s["pack"] not in shipped:
                bad.append(f"{s['id']}: recorded, but its pack isn't in the manifest")
        elif s["pack"] not in lines:
            bad.append(f"{s['id']}: recorded, but it isn't in stage-sheets.ts")
        elif not (packs.PUBLIC / re.search(r'/mascot/([^"]+)', lines[s["pack"]])[1]).exists():
            bad.append(f"{s['id']}: its file is missing")
    data, items, rows = thumb_atlas()
    name = f"amr-album-thumbs.{hashlib.sha256(data).hexdigest()[:8]}.webp"
    if not THUMBS_TS.exists() or THUMBS_TS.read_text(encoding="utf-8") != thumbs_ts(name, data, items, rows):
        bad.append(f"{THUMBS_TS.name} is stale (--thumbs)")
    elif not (packs.PUBLIC / name).exists():
        bad.append("the thumbnail atlas is missing (--thumbs)")
    return bad


def dumped(doc: dict) -> str:
    """The spec, one sheet to a line: 250 of them read better so."""
    head = {k: v for k, v in doc.items() if k != "sheets"}
    text = json.dumps(head, indent=2, ensure_ascii=False)[:-2]
    return text + ',\n  "sheets": [\n' + ",\n".join("    " + json.dumps(s, ensure_ascii=False) for s in doc["sheets"]) + "\n  ]\n}\n"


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
        print(f"album: {sum(1 for s in spec()['sheets'] if s.get('sha256'))} sheets taken in, all shipped")
        return
    folder = rx.expansion.folder_arg(args, ("--preview", "--only"))
    only = set(args[args.index("--only") + 1].split(",")) if "--only" in args else None
    doc, files = spec(), rx.images(folder)
    jobs = []
    for sheet in doc["sheets"]:
        if only and sheet["id"] not in only:
            continue
        path = rx.find(files, sheet, "--record" in args)
        if path is None:
            continue
        got = scenes.sha256(path)
        if "--record" in args:
            sheet["sha256"] = got
        elif got != sheet.get("sha256"):
            raise SystemExit(f"{sheet['id']}: {path.name} isn't the sheet on record; take a new one in with --record")
        jobs.append((sheet, path, "--align" in args))
    packs_built, stage_built = {}, {}
    with ProcessPoolExecutor() as pool:
        for (sheet, _, _), (back, frames, staged, notes) in zip(jobs, pool.map(one, jobs)):
            sheet["shift"] = back["shift"]
            if frames is not None:
                packs_built[sheet["pack"]] = frames
            else:
                stage_built[sheet["pack"]] = staged
            print(f"{sheet['id']} {sheet['title']}: " + ("; ".join(notes) or "as drawn"), flush=True)
    if not jobs:
        raise SystemExit("no sheet was built")
    if packs_built:
        write_solo(packs_built, doc)
    if stage_built:
        STAGE.parent.mkdir(parents=True, exist_ok=True)
        write_stage(stage_built, doc)
    SPEC.write_text(dumped(doc), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
