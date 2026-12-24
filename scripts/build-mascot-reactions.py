"""
Turn Amr's returned reaction sheets (R01-R20) into sprite packs.

    python -I scripts/build-mascot-reactions.py <sheets folder> --record [--preview <folder>]
    python -I scripts/build-mascot-reactions.py <sheets folder> [--preview <folder>]
    python -I scripts/build-mascot-reactions.py --check

The sheets are docs/mascot/reaction-sheets.json, drawn from AMR-REACTIONS-CHATGPT.md.
They can come back a few at a time and in any order: the folder's sheets are built,
every other pack stays as it ships. A file is found by the code in its name (R07.png,
"R07 heel taps (2).png"). Two files with one code stop the run, as nothing here can tell
which draft is the good one, and images with no code are listed at the end.

--record takes new sheets in: it writes each one's sha256 into the spec. Without it a
file has to be the one recorded, so a rebuild can't pick up another draft.

What is put right, and what is sent back:
  size     1536 x 1024. Another size with the same 3:2 shape is resampled to it.
  alpha    a real alpha channel, its faint haze (8 or less) cleared and its almost
           solid pixels (248 or more) made solid. With none, a flat magenta (#FF00FF)
           ground is keyed out. A faint even film is taken off. A painted checkerboard,
           any other ground, a stronger haze or a wide shadow is refused.
  slots    eight figures, none touching a slot's edge, or the sheet is refused.
  scale    his height, as the brief gives it: a row with a figure of about 400 px in it was
           drawn to scale. A row where he never stands up goes by the other row's heads,
           and with nobody standing on the sheet each row is brought to size by his head,
           as image models draw a second row smaller. A sheet's `scale` in the spec, one
           number for each row ([1, 1.08]), is used instead.
  head     measured in every slot against the live sprite's. Image models draw it bigger
           than asked at the right height (4-29% on the first sheets), which would make it
           jump whenever he starts a reaction. A row's heads are brought down to the
           live size about his chin, with whatever is raised beside them, easing back to
           no change over his shoulders; then the figure is enlarged a little to stand as
           tall as before. A slot still more than 13% off its row is reported for a
           redraw. Poses fool the measure by a few per cent, so look at the previews. A
           sheet's `head` in the spec, one size for each row ([1, 1.1]; 1 leaves it as
           drawn), is used instead of the measure.
  place    each slot stands on his own feet: his feet x on the live feet line, his
           lowest point on the floor row. A slot's `place` in the spec changes that:
           `slot` keeps the x the sheet drew it at (one foot is off the floor), and
           `sheet` keeps slot 1's x and floor both (a hop leaves the ground).
  colour   his skin, shirt, trousers and shoes, one shift each for the sheet, to the live
           idle's (match_skin and match_clothes in build-mascot-packs.py). The first
           sheets came back redder and darker, by about dE 5 on his skin, and he would
           have changed colour with every reaction. Nothing is sharpened.
  watch    a slot's `retouch` in the spec, for a black strap drawn where his silver watch
           goes: it paints the dark pixels in an outline (slot pixels) `silver`, or `skin`
           where a second strap sits on one wrist. `dark` paints the light pixels of a
           watch face drawn white.

The packs (amr-r01.<hash>.webp ..., eight frames, 1x and 2x) land in public/mascot and
in mascot-packs.ts. engine/reaction-clips.ts already says how each one plays, so a
reaction switches to its drawn version as soon as every frame it uses is in. Then look
at every frame, and run the mascot tests.

--check builds nothing: it confirms that exactly the recorded sheets have shipped.

Needs Pillow and numpy. The source PNGs never ship.
"""

import hashlib
import importlib.util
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


def _load(name: str, file: str):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


packs = _load("build_mascot_packs", "build-mascot-packs.py")
scenes = _load("build_mascot_scenes", "build-mascot-scenes.py")
expansion = _load("build_mascot_expansion", "build-mascot-expansion.py")
heads = packs.heads

SPEC = packs.REACTION_SPEC
SLOTS = 8
SIZE = (1536, 1024)
# What his head measures against the live idle's in the packs as they ship: a turned head
# reads narrower, and drawings of one size spread about 4% either way.
USUAL = {False: 0.96, True: 0.94}
SCALE_NEAR = 0.06  # a row this close to that keeps the sheet's own scale
SCALE_FAR = 0.25  # further off than this isn't a scale slip: the sheet is redrawn
SLOT_OFF = 0.13  # a slot this far from its row's head size is reported
STANDS = 0.03  # a figure within this of the asked height was drawn to scale
HEAD_SIZE = 1.04  # a big head is brought to this, where the shipped packs' heads sit
HEAD_LEAST = 0.82  # but never by more than this
HEAD_MOST = 1.35  # bigger than this isn't put right: the sheet is redrawn
CHIN = 1.25  # his chin below the top of his hair, in widths of his hair, in any tilt
NECK = 0.45  # the rows below his chin, in the same widths, that ease back to no change
HAZE, SOLID = 8, 248
FILM = 0.015  # of the empty ground: more than this left see-through is a film, not a crumb
SLOT_FILM = 0.005  # the same for one slot, its crumbs already gone: a shadow under a hop is 1%
FAINT = 48  # a film no stronger than this is taken off; a stronger one is part of the drawing
SHADOW = 4  # source px that something faint may reach below his shoes
IMAGES = {".png", ".webp", ".jpg", ".jpeg"}


def spec() -> dict:
    return json.loads(SPEC.read_text(encoding="utf-8"))


class Refused(Exception):
    """A sheet that has to be drawn again, and why."""


def images(folder: Path) -> list[Path]:
    """Every image in the folder, but not what a Mac adds to a zip."""
    return sorted(p for p in folder.rglob("*") if p.suffix.lower() in IMAGES and p.is_file()
                  and not p.name.startswith(".") and "__MACOSX" not in p.relative_to(folder).parts)


def find(files: list[Path], sheet: dict, record: bool) -> Path | None:
    code = re.compile(rf"(?<![A-Za-z0-9]){sheet['id']}(?![0-9])", re.I)
    hits = [p for p in files if p.suffix.lower() == ".png" and code.search(p.name)]
    if len(hits) > 1 and not record:  # a rebuild knows which one it is
        hits = [p for p in hits if scenes.sha256(p) == sheet["sha256"]][:1] or hits
    if len(hits) > 1:
        raise SystemExit(f"{sheet['id']}: {len(hits)} files could be it ({', '.join('/'.join(p.parts[-2:]) for p in hits)}); keep one")
    return hits[0] if hits else None


# ── One sheet, made fit to cut up ───────────────────────────────────────────


def key_magenta(rgb: np.ndarray) -> np.ndarray | None:
    """RGBA with a flat magenta ground taken out, its tint off the soft edges; None
    when the ground isn't magenta."""
    border = np.concatenate([rgb[:6].reshape(-1, 3), rgb[-6:].reshape(-1, 3),
                             rgb[:, :6].reshape(-1, 3), rgb[:, -6:].reshape(-1, 3)]).astype(float)
    ground = np.median(border, 0)
    r, g, b = ground
    if not (r > 200 and b > 200 and g < 90) or np.abs(border - ground).max(1).mean() > 24:
        return None
    px = rgb.astype(float)
    # Nothing he wears is magenta: how far red and blue both rise over green is the
    # ground's share of a pixel.
    share = np.clip((np.minimum(px[..., 0], px[..., 2]) - px[..., 1]) / (min(r, b) - g), 0, 1)
    # Neither end is exact: his own colours lean a little, and no ground is quite flat.
    alpha = 1 - np.clip((share - 0.06) / 0.76, 0, 1)
    share = np.minimum(share, 1 - alpha)
    own = np.where(alpha[..., None] > 0.02, (px - share[..., None] * ground) / np.maximum(alpha[..., None], 0.02), 0)
    return np.dstack([np.clip(own, 0, 255), alpha * 255]).round().astype(np.uint8)


def film(alpha: np.ndarray) -> tuple[float, int]:
    """How much of the ground, clear of the figures, isn't empty (0 on a clean sheet),
    and how strong what's there is."""
    solid = Image.fromarray(((alpha >= 128) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(17))
    left = alpha[np.array(solid) == 0]
    return (float((left > 0).mean()), int(np.percentile(left, 99.5))) if left.size else (0.0, 0)


def prepared(path: Path) -> tuple[np.ndarray, list[str]]:
    """The sheet as 1536 x 1024 RGBA with a clean alpha, and what had to be put right."""
    im = Image.open(path)
    notes = []
    has_alpha = "A" in im.getbands() or "transparency" in im.info
    rgba = np.array(im.convert("RGBA"))
    if not has_alpha or (rgba[..., 3] < 128).mean() < 0.2:
        keyed = key_magenta(rgba[..., :3])
        if keyed is None:
            raise Refused("its background isn't transparent (nor plain magenta)")
        rgba = keyed
        notes.append("magenta ground keyed out")
    if (rgba.shape[1], rgba.shape[0]) != SIZE:
        h, w = rgba.shape[:2]
        if abs(w / h - 1.5) > 0.01 or w < 1200:
            raise Refused(f"it is {w} x {h}, not {SIZE[0]} x {SIZE[1]}")
        rgba = np.array(Image.fromarray(rgba).convert("RGBa").resize(SIZE, Image.LANCZOS).convert("RGBA"))
        notes.append(f"resampled from {w} x {h}")
    a = rgba[..., 3]
    a[a >= SOLID] = 255
    a[a <= HAZE] = 0
    left, strength = film(a)
    if left > FILM and strength <= FAINT:
        a[...] = np.clip((a.astype(float) - strength) * 255 / (255 - strength), 0, 255).round()
        notes.append(f"a faint film taken off its background ({left:.0%} of it)")
        left = film(a)[0]
    if left > FILM:
        raise Refused(f"its background isn't clear: something see-through, a shadow or a haze, covers {left:.0%} of it")
    rgba[a == 0] = 0
    return rgba, notes


def slots_of(rgba: np.ndarray) -> list[np.ndarray]:
    out = []
    for i in range(SLOTS):
        r, c = divmod(i, 4)
        slot = rgba[r * packs.SLOT_H:(r + 1) * packs.SLOT_H, c * packs.SLOT_W:(c + 1) * packs.SLOT_W].copy()
        solid = slot[..., 3] > 128
        if solid.sum() < 12_000:
            raise Refused(f"slot {i + 1} is empty")
        edge = [n for n, m in (("top", solid[0]), ("bottom", solid[-1]), ("left", solid[:, 0]), ("right", solid[:, -1])) if m.any()]
        if edge:
            raise Refused(f"slot {i + 1} runs over its {', '.join(edge)} edge")
        # A crumb of the figure next door, or a stray mark: not joined to him, and small.
        comps = heads.components(slot[..., 3] > HAZE)
        for ys, xs in comps[1:]:
            if len(ys) < 0.01 * len(comps[0][0]):
                slot[ys, xs] = 0
        out.append(slot)
    return out


def head_sizes(slots, scale: float) -> list[float | None]:
    """His head in each slot against its usual size (1 = the same), where it can be told."""
    ref = packs.live_ref()
    out = []
    for slot in slots:
        ax, fy, _ = scenes.amr_place(slot[..., 3], packs.STANCE_H / scale)
        m = heads.measure(packs.register(Image.fromarray(slot), scale, ax, fy, 2))
        # Across his hair and his ears. (heads.size_against also wants the chin found, which
        # it isn't in half the poses; with four slots to a row, width alone settles it.)
        if not m.get("ok") or "hands-at-head" in m["flags"]:
            out.append(None)
            continue
        size = float(np.sqrt((m["head_w"] / ref["head_w"]) * (m["hair_w"] / ref["hair_w"])))
        out.append(size / USUAL["turned" in m["flags"]] if 0.6 < size < 1.5 else None)
    return out


def row_scales(sheet: dict, slots, scale: float) -> tuple[list[float], list[float], list[str]]:
    """Each slot's scale, how much its head is then shrunk by (1 = not at all), and notes."""
    sizes = head_sizes(slots, scale)
    heights = [int(np.ptp(np.nonzero((s[..., 3] > 128).any(1))[0])) + 1 for s in slots]
    stands = [any(abs(h * scale / packs.STANCE_H - 1) <= STANDS for h in heights[r:r + 4]) for r in (0, 4)]
    medians = [float(np.median(own)) if len(own) > 1 else None  # the other row can't speak for it
               for own in ([v for v in sizes[r:r + 4] if v] for r in (0, 4))]
    measured, medians = medians, sheet.get("head", medians)
    out, shrink, notes = [], [], []
    if "scale" not in sheet and not any(stands):
        notes.append(f"CHECK his height: nobody stands about 400 px tall (the tallest is {max(heights)}), so his head alone set the scale")
    for r, name in enumerate(("top", "bottom")):
        here = range(r * 4, r * 4 + 4)
        size, other = medians[r], medians[1 - r]
        fix = 1.0
        if "scale" in sheet:
            fix = sheet["scale"][r]
            size = size and size * fix
        elif size is None:
            notes.append(f"{name} row: too few heads could be measured, check its scale by eye")
        elif stands[r] or (stands[1 - r] and other):
            if not stands[r] and abs(size / other - 1) > SCALE_NEAR:
                fix, size = other / size, other
                notes.append(f"{name} row scaled by {fix:.3f}, to the other row's heads")
            if not 1 - SCALE_FAR <= size <= HEAD_MOST:
                raise Refused(f"the {name} row's heads are drawn at {size:.2f} of his size")
            if size < 1 - SCALE_NEAR:
                notes.append(f"CHECK the {name} row's heads: {size:.2f} of his, which nothing here puts right")
        else:
            if abs(size - 1) > SCALE_FAR:
                raise Refused(f"the {name} row is drawn at {size:.2f} of his size")
            if abs(size - 1) > SCALE_NEAR:
                fix, size = 1 / size, 1.0
                notes.append(f"{name} row scaled by {fix:.3f}")
        s = 1.0
        if size and size > 1 + SCALE_NEAR:
            # Two things at once: the head comes to size, and he still stands as tall.
            tall = (CHIN + NECK / 2) * hair_width([slots[i] for i in here]) * scale * fix / packs.STANCE_H
            grow = (1 - HEAD_SIZE / size * tall) / (1 - tall)
            s = max(HEAD_SIZE / size / grow, HEAD_LEAST)
            grow = 1 / (1 - (1 - s) * tall)
            fix *= grow
            notes.append(f"{name} row's heads {size:.2f} of his, brought to {size * s * grow:.2f}")
        for i in here:
            if sizes[i] and measured[r] and abs(sizes[i] / measured[r] - 1) > SLOT_OFF:
                notes.append(f"REDRAW? slot {i + 1}: his head is {sizes[i] / measured[r]:.2f} of the row's")
        out += [scale * fix] * 4
        shrink += [s] * 4
    if "scale" in sheet:
        notes.insert(0, f"rows scaled as the spec says, {sheet['scale']}")
    return out, shrink, notes


def hair_width(slots) -> float:
    """The width of his hair on these slots. (The median: a hand can hide some of it.)"""
    return float(np.median([m["hair_w"] for m in (heads.measure(Image.fromarray(s)) for s in slots) if m.get("ok")]))


def fit_head(slot: np.ndarray, s: float, hair_w: float) -> np.ndarray | None:
    """`slot` with everything above his chin s times its size, his body where it was.
    None when his head can't be found."""
    m = heads.segment(Image.fromarray(slot))
    if not m.get("ok"):
        return None
    jaw = np.nonzero(m["masks"]["face"][max(0, m["neck"] - 12):m["neck"]].any(0))[0]
    up = 2  # worked at twice the size, so the second resampling doesn't soften him
    h, w = slot.shape[0] * up, slot.shape[1] * up
    cx = (float(np.median(jaw)) if len(jaw) else m["hc"]) * up
    chin, band = (m["y0"] + CHIN * hair_w) * up, NECK * hair_w * up
    big = Image.fromarray(slot).convert("RGBa").resize((w, h), Image.LANCZOS)
    a = np.zeros((h + 2, w + 2, 4), np.float32)  # clear all round, for what falls outside
    a[1:-1, 1:-1] = np.asarray(big)
    rows = np.arange(h, dtype=np.float64)
    t = np.clip((rows - chin) / band, 0, 1)
    size = s + (1 - s) * t * t * (3 - 2 * t)  # at each row of the drawing
    lands = np.cumsum(size)
    still = min(h - 1, int(chin + band))
    lands += rows[still] - lands[still]
    src_y = np.interp(rows, lands, rows)
    src_x = cx + (np.arange(w)[None, :] - cx) / np.interp(src_y, rows, size)[:, None]
    src_y = np.repeat(src_y[:, None], w, 1)
    x0, y0 = np.floor(src_x).astype(int), np.floor(src_y).astype(int)
    fx, fy = (src_x - x0)[..., None], (src_y - y0)[..., None]

    def at(y, x):
        return a[np.clip(y + 1, 0, h + 1), np.clip(x + 1, 0, w + 1)]

    out = (at(y0, x0) * (1 - fx) + at(y0, x0 + 1) * fx) * (1 - fy) + (at(y0 + 1, x0) * (1 - fx) + at(y0 + 1, x0 + 1) * fx) * fy
    out = np.ascontiguousarray(np.clip(out + 0.5, 0, 255).astype(np.uint8))
    small = Image.frombytes("RGBa", (w, h), out.tobytes()).resize(slot.shape[1::-1], Image.BOX)
    return np.array(small.convert("RGBA"))


def retouched(slot: np.ndarray, touches: list[dict]) -> np.ndarray:
    """The dark pixels inside each outline painted silver, or his skin's colour; for `dark`
    (the face of his watch, drawn white) the light ones painted near-black."""
    out = slot.copy()
    for touch in touches:
        poly = np.array(touch["outline"], float)
        big = Image.new("L", (slot.shape[1] * 8, slot.shape[0] * 8), 0)
        ImageDraw.Draw(big).polygon([tuple((p + 0.5) * 8) for p in poly], fill=255)
        mask = np.asarray(big.resize(slot.shape[1::-1], Image.BOX)).astype(float) / 255
        rgb = out[..., :3].astype(float)
        light = rgb @ [0.299, 0.587, 0.114]
        # Skin runs on into the hand, so the strap's soft edge goes too; silver keeps it.
        hit = np.clip((light - 50) / 40 if touch["as"] == "dark" else ((125 if touch["as"] == "silver" else 175) - light) / 40, 0, 1)
        yy, xx = np.mgrid[0:slot.shape[0], 0:slot.shape[1]]
        if touch["as"] == "silver":
            # Two soft glints along the strap, as on the watch he wears elsewhere.
            axis = np.linalg.svd(poly - poly.mean(0))[2][0]
            along = (np.dstack([xx, yy]) - poly.mean(0)) @ axis
            reach = np.abs((poly - poly.mean(0)) @ axis).max()
            tone = 172 + 34 * np.cos(along / reach * 1.5 * np.pi)
            paint = np.dstack([tone, tone + 1, tone + 5])
        elif touch["as"] == "dark":
            paint = np.array([44.0, 45.0, 49.0])
        else:
            near = (np.abs(xx - poly[:, 0].mean()) < 18) & (np.abs(yy - poly[:, 1].mean()) < 18)
            skin = heads.skin_rule(rgb, out[..., 3].astype(float)) & near
            if not skin.any():
                raise Refused("a `skin` retouch has no skin beside it: it was drawn for another drawing")
            low, high = poly[:, 1].min(), poly[:, 1].max()
            shade = 1.03 - 0.14 * np.clip((yy - low) / (high - low), 0, 1)
            paint = np.median(rgb[skin], 0) * shade[..., None]
        w = (mask * hit)[..., None]
        out[..., :3] = np.clip(rgb * (1 - w) + paint * w + 0.5, 0, 255).astype(np.uint8)
    return out


def feet_x(slot: np.ndarray, stance: float) -> float:
    ax, _, _ = scenes.amr_place(slot[..., 3], round(stance))
    own = expansion.own_feet_x(slot)
    return own if own is not None and abs(own - ax) > expansion.ANCHOR_SLACK else ax


def build_sheet(sheet: dict, rgba: np.ndarray, stance: int) -> tuple[dict, list[str]]:
    """{frame id: {k: cell}} for one sheet, and its notes."""
    slots = slots_of(rgba)
    scales, shrink, notes = row_scales(sheet, slots, packs.STANCE_H / stance)
    wide = [hair_width(slots[r:r + 4]) if shrink[r] < 1 else 0 for r in (0, 4)]
    for i, slot in enumerate(sheet["slots"]):
        if "retouch" in slot:
            slots[i] = retouched(slots[i], slot["retouch"])
        if shrink[i] < 1:
            fitted = fit_head(slots[i], shrink[i], wide[i // 4])
            if fitted is None:
                notes.append(f"REDRAW? slot {i + 1}: his head wasn't found, so it keeps the size it was drawn at")
            else:
                slots[i] = fitted
    frames = {}
    first_x = feet_x(slots[0], stance)
    _, first_floor, _ = scenes.amr_place(slots[0][..., 3], stance)
    for i, slot in enumerate(sheet["slots"]):
        place = slot.get("place", "feet")
        ax = feet_x(slots[i], stance) if place == "feet" else first_x
        fy = first_floor if place == "sheet" else scenes.amr_place(slots[i][..., 3], stance)[1]
        cell = {k: packs.register(Image.fromarray(slots[i]), scales[i], ax, fy, k) for k in packs.SCALES}
        edges = packs.overflow(cell[1])
        him = scenes.amr_mask(slots[i][..., 3])
        shoes = np.nonzero((him & (slots[i][..., 3] > 200)).any(1))[0]
        if not len(shoes):
            raise Refused(f"slot {i + 1}: he is see-through")
        if film(slots[i][..., 3])[0] > SLOT_FILM:
            notes.append(f"REDRAW? slot {i + 1} has something see-through beside him or under him")
        if np.nonzero(him.any(1))[0][-1] - shoes[-1] > SHADOW:
            notes.append(f"REDRAW? slot {i + 1} has something faint under his feet, a shadow perhaps: he'd stand above the floor")
        if edges:
            notes.append(f"REDRAW? slot {i + 1} passes the sprite cell's {', '.join(edges)} edge and is cut there")
        frames[slot["id"]] = cell
    return frames, notes + coloured(sheet["id"], frames)


def coloured(sid: str, frames: dict) -> list[str]:
    """His skin and clothes brought to the live idle's colours, one shift for the sheet."""
    ref, all_of_it = packs.live_ref(), {sid: list(frames)}
    skin, _ = packs.match_skin(frames, ref, all_of_it, alone=True)
    clothes, _ = packs.match_clothes(frames, ref, all_of_it)
    return skin + clothes


# ── Packs and manifest ──────────────────────────────────────────────────────


def write_packs(built: dict[str, dict]) -> None:
    """Write these packs ({pack: its frames}); every other one keeps its files and lines.
    The reaction packs come last in the manifest, in the spec's order."""
    shipped = packs.shipped_packs()
    ours = [s["pack"] for s in spec()["sheets"]]
    manifest = {p: e for p, (e, _f) in shipped.items() if p not in ours}
    order = {p: f for p, (_e, f) in shipped.items() if p not in ours}
    for pack in ours:
        if pack not in built:
            if pack in shipped:
                manifest[pack], order[pack] = shipped[pack]
            continue
        frames = built[pack]
        entry = {"frames": len(frames)}
        keep = set()
        for k in packs.SCALES:
            data = packs.webp_bytes(packs.pack_sheet([c[k] for c in frames.values()], k))
            name = f"amr-{pack}{'' if k == 1 else '@2x'}.{hashlib.sha256(data).hexdigest()[:8]}.webp"
            (packs.PUBLIC / name).write_bytes(data)
            keep.add(name)
            entry["src" if k == 1 else "src2x"] = f"/mascot/{name}"
            entry["bytes" if k == 1 else "bytes2x"] = len(data)
        for old in [*packs.PUBLIC.glob(f"amr-{pack}.*.webp"), *packs.PUBLIC.glob(f"amr-{pack}@2x.*.webp")]:
            if old.name not in keep:
                old.unlink()
        manifest[pack], order[pack] = entry, list(frames)
    packs.PACKS.clear()
    packs.PACKS.update(order)
    packs.write_manifest(manifest)


def problems() -> list[str]:
    shipped = packs.shipped_packs()
    bad = []
    for sheet in spec()["sheets"]:
        sid, pack = sheet["id"], sheet["pack"]
        if not sheet["sha256"]:
            if pack in shipped:
                bad.append(f"{sid}: its pack ships, but the spec records no sheet for it")
            continue
        if pack not in shipped:
            bad.append(f"{sid}: recorded, but pack {pack} isn't in the manifest")
            continue
        entry, fids = shipped[pack]
        if fids != [s["id"] for s in sheet["slots"]]:
            bad.append(f"{sid}: the manifest's frames for {pack} aren't the spec's")
        bad += [f"{sid}: {entry[key]} is missing" for key in ("src", "src2x")
                if not (packs.PUBLIC / Path(entry[key]).name).exists()]
    return bad


def write_previews(built: dict[str, dict], out: Path) -> None:
    """contact-r-{light,dark}@{1,2}x.png: each sheet's eight frames after the live idle."""
    out.mkdir(parents=True, exist_ok=True)
    live = Image.open(next(p for p in packs.PUBLIC.glob("amr.*.webp"))).convert("RGBA")
    flat = {fid: cell for frames in built.values() for fid, cell in frames.items()}
    stances = {pack: next(iter(frames.values())) for pack, frames in built.items()}
    rest = {pack: list(frames)[1:] for pack, frames in built.items()}
    packs.write_contacts(flat, stances, rest, live, out, "r-")


def taken_in(sheet: dict, path: Path, stance: int) -> tuple[dict | None, list[str]]:
    """One sheet's frames and notes, or None and why it was refused."""
    try:
        rgba, notes = prepared(path)
        frames, more = build_sheet(sheet, rgba, stance)
    except Refused as why:
        return None, [str(why)]
    return frames, notes + more


def main() -> None:
    args = sys.argv[1:]
    if "-h" in args or "--help" in args:
        raise SystemExit(__doc__)
    if "--check" in args:
        bad = problems()
        if bad:
            raise SystemExit("\n".join(bad))
        n = sum(1 for s in spec()["sheets"] if s["sha256"])
        print(f"reaction sheets: {n} of {len(spec()['sheets'])} taken in, and their packs agree with the spec")
        return
    folder = expansion.folder_arg(args, ("--preview",))
    record = "--record" in args
    doc = spec()
    built, refused, files, jobs = {}, [], images(folder), []
    for sheet in doc["sheets"]:
        path = find(files, sheet, record)
        if path is None:
            continue
        got = scenes.sha256(path)
        if not record and got != sheet["sha256"]:
            raise SystemExit(f"{sheet['id']}: {path.name} isn't the sheet on record; take a new one in with --record")
        jobs.append((sheet, path, got))
    used = {path for _, path, _ in jobs}
    with ProcessPoolExecutor() as pool:  # a sheet takes about five seconds, and none needs another
        done = list(pool.map(taken_in, *zip(*((sheet, path, doc["stance"]) for sheet, path, _ in jobs)))) if jobs else []
    for (sheet, path, got), (frames, notes) in zip(jobs, done):
        if frames is None:
            refused.append(f"{sheet['id']}: {path.name}: {notes[0]}")
            continue
        more = []
        for what in ("scale", "head", "retouch"):
            if sheet["sha256"] not in (None, got) and any(what in d for d in (sheet, *sheet["slots"])):
                more.append(f"CHECK that {what}: it was set for the drawing this one replaces")
        sheet["sha256"] = got
        built[sheet["pack"]] = frames
        print(f"{sheet['id']} {sheet['title']} ({path.name}): " + ("; ".join(notes + more) or "as drawn"))
    for line in refused:
        print("REFUSED", line)
    codes = re.compile(rf"(?<![A-Za-z0-9])({'|'.join(s['id'] for s in doc['sheets'])})(?![0-9])", re.I)
    for p in files:
        if p in used:
            continue
        named = codes.search(p.name) if p.suffix.lower() == ".png" else None
        why = f"another draft of {named[0].upper()}, not the one on record" if named else \
            "no sheet's code in its name, or not a PNG (name it like R07.png)"
        print(f"NOT USED {p.relative_to(folder)}: {why}")
    if not built:
        raise SystemExit("no sheet was built")
    write_packs(built)
    if record:
        SPEC.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    shipped = packs.shipped_packs()
    for pack in built:
        e = shipped[pack][0]
        print(f"{pack}: {e['bytes'] // 1024} KB, 2x {e['bytes2x'] // 1024} KB")
    if "--preview" in args:
        out = Path(args[args.index("--preview") + 1])
        write_previews(built, out)
        print("previews in", out)
    if refused:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
