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
  scale    his head, measured in every slot against the live sprite's. Each row is
           brought to it, as image models draw a second row smaller; a slot still more
           than 13% off its row is reported for a redraw. Poses fool the measure by a few
           per cent, so look at the previews: a sheet's `scale` in the spec, one number
           for each row ([1, 1.08]), is used instead of it.
  place    each slot stands on his own feet: his feet x on the live feet line, his
           lowest point on the floor row. A slot's `place` in the spec changes that:
           `slot` keeps the x the sheet drew it at (one foot is off the floor), and
           `sheet` keeps slot 1's x and floor both (a hop leaves the ground).
  colour   none, and no sharpening: as drawn, like the refined release.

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
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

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


def row_scales(sheet: dict, slots, scale: float) -> tuple[list[float], list[str]]:
    """Each slot's scale: the sheet's own, corrected a row at a time by his head."""
    if "scale" in sheet:
        return [scale * v for v in sheet["scale"] for _ in range(4)], [f"rows scaled as the spec says, {sheet['scale']}"]
    sizes = head_sizes(slots, scale)
    out, notes = [], []
    for r, name in enumerate(("top", "bottom")):
        row = sizes[r * 4:r * 4 + 4]
        own = [v for v in row if v]
        if len(own) < 2:  # the other row can't speak for this one
            notes.append(f"{name} row: too few heads could be measured, check its scale by eye")
            out += [scale] * 4
            continue
        size = float(np.median(own))
        if abs(size - 1) > SCALE_FAR:
            raise Refused(f"the {name} row is drawn at {size:.2f} of his size")
        fix = 1 / size if abs(size - 1) > SCALE_NEAR else 1.0
        if fix != 1:
            notes.append(f"{name} row scaled by {fix:.3f}")
        for i, v in enumerate(row):
            if v and abs(v / size - 1) > SLOT_OFF:
                notes.append(f"REDRAW? slot {r * 4 + i + 1}: his head is {v / size:.2f} of the row's")
        out += [scale * fix] * 4
    return out, notes


def feet_x(slot: np.ndarray, stance: float) -> float:
    ax, _, _ = scenes.amr_place(slot[..., 3], round(stance))
    own = expansion.own_feet_x(slot)
    return own if own is not None and abs(own - ax) > expansion.ANCHOR_SLACK else ax


def build_sheet(sheet: dict, rgba: np.ndarray, stance: int) -> tuple[dict, list[str]]:
    """{frame id: {k: cell}} for one sheet, and its notes."""
    slots = slots_of(rgba)
    scales, notes = row_scales(sheet, slots, packs.STANCE_H / stance)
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
    return frames, notes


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
    built, refused, files, used = {}, [], images(folder), set()
    for sheet in doc["sheets"]:
        path = find(files, sheet, record)
        if path is None:
            continue
        used.add(path)
        got = scenes.sha256(path)
        if not record and got != sheet["sha256"]:
            raise SystemExit(f"{sheet['id']}: {path.name} isn't the sheet on record; take a new one in with --record")
        try:
            rgba, notes = prepared(path)
            frames, more = build_sheet(sheet, rgba, doc["stance"])
        except Refused as why:
            refused.append(f"{sheet['id']}: {path.name}: {why}")
            continue
        if "scale" in sheet and sheet["sha256"] not in (None, got):
            more.append("CHECK that scale: it was set for the drawing this one replaces")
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
