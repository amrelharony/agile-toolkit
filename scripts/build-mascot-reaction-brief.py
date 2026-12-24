"""
Write the ChatGPT brief for Amr's reaction sheets R01-R20, and its reference images.

    python -I scripts/build-mascot-reaction-brief.py
    python -I scripts/build-mascot-reaction-brief.py --package <folder> --stickers <folder>
    python -I scripts/build-mascot-reaction-brief.py --check

The spec is docs/mascot/reaction-sheets.json: 20 sheets of eight frames, each row of
four one action. Always writes, from it and from the packs as they ship:

  docs/mascot/AMR-REACTIONS-CHATGPT.md      the one file ChatGPT reads: how to answer,
                                            the master block, the checklist, the sheets
  docs/mascot/reference/amr-1-look.png      him today: the figure, and his face
  docs/mascot/reference/amr-2-sheet.png     eight shipped frames in the very layout,
                                            size and finish a sheet must come back in
  docs/mascot/reference/amr-3-heads.png     his head from other angles, and his hands

The older briefs' master block and references (AMR-ART-BRIEF.md, ref-1-stance.png,
ref-current.png) show him before the refined release of November 2026: no outline,
softer shading. They'd bring that look back, so these replace them here.

--package writes AMR_Reactions_R01-R20.zip into the folder: the brief, the three
images, and his-face.png, the 20 numbered faces the spec's `face` points at. Those are
cropped from the owner's own photo stickers (Amr_200_Photoreal_Face_Reactions and
Amr_100_Photoreal_Stickers, their folders side by side in --stickers): heads and hands
only, on flat grey. That image is a likeness of a real person and this repository is
public, so it goes in the package only and the script refuses to write it in here.

--check confirms the brief is the one the spec makes. Needs Pillow and numpy.
"""

import importlib.util
import json
import sys
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))


def _load(name: str, file: str):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


packs = _load("build_mascot_packs", "build-mascot-packs.py")
heads = packs.heads

ROOT = packs.ROOT
DOCS = ROOT / "docs" / "mascot"
SPEC = DOCS / "reaction-sheets.json"
BRIEF = DOCS / "AMR-REACTIONS-CHATGPT.md"
REFERENCE = DOCS / "reference"
ZIP = "AMR_Reactions_R01-R20.zip"
LOOK, SHEET, HEADS, FACES = "amr-1-look.png", "amr-2-sheet.png", "amr-3-heads.png", "his-face.png"

GROUND = (232, 232, 230, 255)  # flat and neutral, so no ground colour leaks into the art
SLOT_W, SLOT_H, FLOOR_Y = packs.SLOT_W, packs.SLOT_H, 480
DRAWN = packs.STANCE_H * 2  # px: his standing height in a 2x pack cell

# Shipped frames that show what a sheet must look like: a stand, hands at the face, arms
# out, an open palm; then sitting, bending, both palms up, a raised elbow.
RANGE = ["face.default", "touch.giggle", "lifted.recover", "social.hi5-offer",
         "rest.sitting", "page.watching", "explain.shrug", "touch.bashful"]
ANGLES = [("face.default", "facing us"), ("face.happy", "eyes closed"), ("face.talk-closed", "mouth closed"),
          ("stroll.l-1", "turned to the viewer's left"), ("stroll.r-1", "turned to the viewer's right"),
          ("page.downcast", "looking down"), ("stars.gaze", "looking up"), ("touch.pat-r", "tilted")]
# (frame, centre x, centre y in the 2x cell, side): his hands, as shipped.
HANDS = [("social.hi5-offer", 108, 150, 92, "open palm, five fingers"), ("page.yes", 128, 205, 92, "fist"),
         ("explain.shrug", 116, 228, 92, "palm up"), ("balance.steady", 176, 236, 92, "hand on his chest"),
         ("point.l", 70, 184, 92, "pointing"), ("explain.shrug", 266, 230, 92, "the silver watch")]


def spec() -> dict:
    return json.loads(SPEC.read_text(encoding="utf-8"))


# ── The brief ───────────────────────────────────────────────────────────────


def master(stance: int) -> str:
    top = FLOOR_Y - stance
    return f"""Draw one sprite sheet: eight animation frames of Amr, a small, friendly companion who lives in the corner of a website. The frames are played in order, so each row of four is one continuous movement by the same drawn character.

INPUT IMAGES
- Image 1, {LOOK}: the character. Copy him exactly: face, haircut, body, clothes, outline, colours. Do not redesign the character.
- Image 2, {SHEET}: eight approved frames in the exact layout to return. Match its scale, spacing, outline and shading. Don't copy its poses.
- Image 3, {HEADS}: his head from other angles, and his hands.
- Image 4, {FACES}: numbered faces of the real man. Acting reference only: where a slot names a face number, take the feeling and the eyebrows, eyes and mouth from it. The slot's own words come first: where they give a head tilt, a gaze, a mouth or a hand, follow them, not the photo. Never copy its photo skin, grey clothes, crop, number or head size.

CHARACTER (identical in all eight frames)
- An Egyptian man with warm tan skin, clean-shaven, thick dark eyebrows, brown eyes, visible ears. Short, close-cropped, near-black hair that follows his skull, with short tapered sides.
- Caricature proportions: a big head on a small, slim body. Hair to chin is a little over one third of his standing height.
- A lime-green long-sleeve button-up shirt, tucked in, sleeves always down to the cuffs, collar open over a white T-shirt. Black belt with a silver buckle, light khaki trousers, black loafers.
- A thin black lanyard in a V, with a small black badge that has a white window. It hangs straight down, swings a little late when he moves, and never disappears.
- A black fitness band on his RIGHT wrist, which is on the viewer's LEFT when he faces us. A silver watch on his LEFT wrist, on the viewer's RIGHT. They never swap sides. Never mirror or flip a figure.

STYLE
- The finish of image 2: a clean, thin, dark outline around the figure and its main shapes, a softly shaded, semi-realistic face, smooth shirt and trousers with few folds. Not flat vector art, not a photo, not a glossy 3D render, no painterly strokes.

LAYOUT
- One image, 1536 x 1024 pixels, landscape. Isolated figures on a fully transparent background, PNG with an alpha channel. No background colour, no checkerboard, no floor, no shadow, no glow.
- An invisible grid of 4 columns x 2 rows: eight slots, each 384 wide and 512 tall. Slots 1 to 4 are the top row, left to right; 5 to 8 the bottom row.
- One whole Amr in each slot, his feet centred at the bottom of the slot. Nothing touches or crosses a slot's edge: keep at least 16 pixels clear on all four sides, raised hands included.
- The same scale in all eight slots. Standing upright he is {stance} pixels tall: the top of his hair {top} pixels below the top of the slot, his soles {SLOT_H - FLOOR_Y} pixels above the bottom. The bottom row is exactly as big as the top row. When he bends, crouches or sits he gets shorter, but his head stays the same size.
- His soles stay on that same floor line in every slot, unless the slot says he is off the floor. The camera never moves.

ACTING
- He is shown only about 120 pixels tall, so every pose must read from its outline alone: big, clear shapes, hands well clear of his body unless they touch it, one idea per frame.
- Neighbouring frames in a row must be clearly different drawings, and still feel like the next moment of the same movement.
- Raised hands stay below the top of the slot and close to his head: bend the elbows.
- He is warm, good-humoured and kind, even when something goes wrong. Never angry, mocking or tearful.

HANDS
- Five fingers on every hand, thumb included, whenever the hand is open. Never four fingers held up. Hands and arms join his own sleeves naturally: two arms, two hands.
- He never points at the viewer. A palm facing the viewer is only ever a wave beside his own head or shoulder, never pushed at the viewer.

NEVER
- No text, letters, numbers, labels, slot numbers, grid lines or borders. No props, furniture or other people. No effects: no motion lines, hearts, stars, sweat drops, tears, sparkles or thought bubbles.
- The soles of his shoes never face the viewer: a foot up on its heel is turned outward, so we see the shoe from its side."""


CHECKLIST = [
    "The file is 1536 × 1024 with a real alpha channel: the corners are fully transparent, and no grey checkerboard is painted in. (Unless step 6 made it flat magenta: then every bit outside the figures is the same #FF00FF.)",
    "Eight whole figures, one per slot, and nothing touches a slot's edge.",
    "The same head size in all eight slots, and the bottom row as big as the top row.",
    "It is him in every slot: the face, the short dark hair, the lime shirt, the lanyard and badge.",
    "Black band on his right wrist (viewer's left), silver watch on his left (viewer's right). Where his arms cross, each stays on its own wrist.",
    "Five fingers on every open hand, two arms, two feet.",
    "All eight poses are different, and each matches its line: which hand, which side, eyes open or shut.",
    "No text, numbers, shadow, props or effects.",
]


def sheet_block(s: dict) -> str:
    out = [f"THIS SHEET: {s['title']}."]
    for r in range(2):
        out.append("")
        out.append(f"{'Top' if r == 0 else 'Bottom'} row, slots {r * 4 + 1} to {r * 4 + 4}: {s['rows'][r]}.")
        for i in range(r * 4, r * 4 + 4):
            slot = s["slots"][i]
            face = f" Face: number {slot['face']} in image 4." if "face" in slot else ""
            out.append(f"{i + 1}. {slot['beat']}{face}")
    return "\n".join(out)


def kickoff(b: dict) -> str:
    n = len(b["sheets"])
    return (f"Read the attached AMR-REACTIONS-CHATGPT.md (it may be inside the zip) and draw batch {b['id']}: sheets {b['sheets'][0]} to "
            f"{b['sheets'][-1]}, one image per sheet, using the four reference images. Start with {b['sheets'][0]} and "
            f"show it to me before the rest. When all {n} are done, give me the {n} PNGs in one zip.")


def brief(doc: dict) -> str:
    by_id = {s["id"]: s for s in doc["sheets"]}
    n, frames = len(doc["sheets"]), sum(len(s["slots"]) for s in doc["sheets"])
    first, last = doc["sheets"][0]["id"], doc["sheets"][-1]["id"]
    out = [
        f"# Amr: {frames} new reaction sprites ({first} to {last})", "",
        "<!-- Generated by scripts/build-mascot-reaction-brief.py from reaction-sheets.json. Edit the JSON, then run the script. -->", "",
        "## For the person", "",
        f"{n} sheets of eight frames, in {len(doc['batches'])} batches. Every batch works on its own, so stop after any of them.", "",
        "1. Start a new ChatGPT chat for each batch, so he doesn't drift. Pick the best image model your plan has.",
        f"2. Attach the zip `{ZIP}`. If ChatGPT can't see the pictures inside it, attach this file and the four images one by one.",
        "3. Paste that batch's message:", "",
    ]
    for b in doc["batches"]:
        out += [f"   **{b['id']}. {b['title']}** ({', '.join(b['sheets'])})", "", "   ```text", f"   {kickoff(b)}", "   ```", ""]
    out += [
        "4. Look at the first sheet before the others. To mend one frame, say: `Edit this image. Redraw ONLY slot 6: <what's wrong>. Keep the other seven slots exactly as they are.` If more than two are wrong, ask for the whole sheet again.",
        "5. Send the zip or the PNGs back in the project thread. A few sheets at a time is fine, in any order. If you download them one by one, put the sheet's code in each name, such as `R07.png`.", "",
        "## For ChatGPT: how to answer", "",
        "This file is a brief for sprite sheets. The person names a batch or a sheet. For each sheet, in order:", "",
        "1. Make exactly one image with your image tool: 1536 × 1024, landscape, transparent background, PNG, highest quality.",
        f"2. Give the image tool the four reference images as inputs, in this order: `{LOOK}`, `{SHEET}`, `{HEADS}`, `{FACES}`.",
        "3. Give it the whole **Master block** and then the sheet's own block, word for word. Don't shorten or reword the slot lines: they were written so the frames join up as animation.",
        "4. Every frame is drawn by the image tool. Never build a pose with code by mirroring, stretching, cutting or pasting another frame.",
        "5. Check the result against the **Checklist**. Fix a wrong slot by editing the image: redraw only that slot and keep the rest exactly as it is. When more than two slots are wrong, draw the sheet again.",
        "6. If the transparent background fails twice, use one flat magenta (#FF00FF) everywhere outside the figures instead, with no gradient and no shadow, and say so.",
        "7. Save it under the file name its section gives. If you can't fix something, name the slot and say what is wrong with it.", "",
        "After the first sheet of a batch, stop and show it. When the person says it's good, draw the rest without stopping, then give all of them in one zip. Attach that approved first sheet as a fifth input for the others, as a match for face, size and finish only.", "",
        "## Checklist", "",
        *[f"- {c}" for c in CHECKLIST], "",
        "## Master block", "", "```text", master(doc["stance"]), "```", "",
    ]
    for b in doc["batches"]:
        out += [f"## Batch {b['id']}: {b['title']}", ""]
        for sid in b["sheets"]:
            s = by_id[sid]
            out += [f"### {sid}: {s['title']}", "", f"Save as `{s['file']}`.", "", "```text", sheet_block(s), "```", ""]
    out += ["## The numbered faces", "", f"What each number in `{FACES}` shows, in words:", ""]
    out += [f"{f['n']}. {f['shows']}" for f in doc["faces"]]
    return "\n".join(out) + "\n"


# ── Reference images from the shipped packs ─────────────────────────────────


def cells():
    shipped = packs.shipped_packs()
    where = {f: (p, i) for p, (_e, fids) in shipped.items() for i, f in enumerate(fids)}
    opened: dict[str, Image.Image] = {}

    def cell(fid: str) -> Image.Image:
        pack, i = where[fid]
        if pack not in opened:
            opened[pack] = Image.open(packs.PUBLIC / Path(shipped[pack][0]["src2x"]).name).convert("RGBA")
        w, h = packs.CELL_W * 2, packs.PACK_H * 2
        r, c = divmod(i, packs.COLUMNS)
        return opened[pack].crop((c * w, r * h, (c + 1) * w, (r + 1) * h))

    return cell


def scaled(im: Image.Image, s: float) -> Image.Image:
    """Resampled premultiplied, so the edge brings no dark fringe with it."""
    size = (round(im.width * s), round(im.height * s))
    return im.convert("RGBa").resize(size, Image.LANCZOS).convert("RGBA")


def crisp(im: Image.Image) -> Image.Image:
    """An enlarged figure's outline, firmed up: a soft reference is drawn softly."""
    rgb = im.convert("RGB").filter(ImageFilter.UnsharpMask(2.2, 55, 2))
    rgb.putalpha(im.getchannel("A"))
    return rgb


def font(size: int):
    for name in ("DejaVuSans-Bold.ttf", "arialbd.ttf", "LiberationSans-Bold.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default(size)


def head_crop(cell: Image.Image, side: int) -> Image.Image:
    """A square around his head, centred on it."""
    m = heads.segment(cell)
    if not m.get("ok"):
        raise SystemExit("no head found in a frame the head sheet uses")
    xs = np.nonzero((m["masks"]["face"] | m["masks"]["hair"]).any(0))[0]
    x, y = int(xs.min() + xs.max()) // 2 - side // 2, m["y0"] - 14
    return cell.crop((x, y, x + side, y + side))


def look(cell) -> Image.Image:
    img = Image.new("RGBA", (1536, 1024), GROUND)
    fig = cell("face.default")
    s = 900 / DRAWN
    big = crisp(scaled(fig, s))
    img.alpha_composite(big, (400 - round(packs.LIVE_FEET_X * 2 * s), 960 - round(packs.PACK_FLOOR * 2 * s))
                        if packs.LIVE_FEET_X * 2 * s <= 400 else (0, 960 - round(packs.PACK_FLOOR * 2 * s)))
    face = crisp(scaled(head_crop(fig, 150), 640 / 150))
    img.alpha_composite(face, (1536 - 640 - 30, 192))
    return img


def range_sheet(cell, stance: int) -> Image.Image:
    img = Image.new("RGBA", (1536, 1024), (0, 0, 0, 0))
    s = stance / DRAWN
    for i, fid in enumerate(RANGE):
        c = scaled(cell(fid), s)
        slot = Image.new("RGBA", (SLOT_W, SLOT_H), (0, 0, 0, 0))
        slot.paste(c, (SLOT_W // 2 - round(packs.LIVE_FEET_X * 2 * s), FLOOR_Y - round(packs.PACK_FLOOR * 2 * s)))
        a = np.array(slot)[..., 3] > 32
        if a[:16].any() or a[-16:].any() or a[:, :16].any() or a[:, -16:].any():
            raise SystemExit(f"{fid} comes within 16 px of its slot's edge: pick another frame for {SHEET}")
        img.paste(slot, ((i % 4) * SLOT_W, (i // 4) * SLOT_H))
    return img


def head_sheet(cell) -> Image.Image:
    img = Image.new("RGBA", (1536, 1024), GROUND)
    tile = 370
    for i, (fid, _what) in enumerate(ANGLES):
        t = crisp(scaled(head_crop(cell(fid), 150), tile / 150))
        img.alpha_composite(t, (i % 4 * 384 + 7, i // 4 * 384 + 7))
    for i, (fid, cx, cy, side, _what) in enumerate(HANDS):
        c = cell(fid).crop((cx - side // 2, cy - side // 2, cx + side // 2, cy + side // 2))
        img.alpha_composite(crisp(scaled(c, 236 / side)), (i * 256 + 10, 778))
    return img


# ── The owner's own faces (package only) ────────────────────────────────────

FACE_CELL, FACE_COLUMNS = 320, 5


def sticker_path(root: Path, code: str) -> Path:
    hits = sorted(root.glob(f"*/*/png/{code.lower()}-*.png"))
    if len(hits) != 1:
        raise SystemExit(f"sticker {code}: expected one PNG under {root}, found {len(hits)}")
    return hits[0]


def face_only(path: Path, bust: bool) -> Image.Image:
    """A sticker cut to his head and hands: no white die-cut edge, no drawn effects
    beside him, and the blazer in plain grey so its olive isn't taken for his shirt. A half-length
    sticker (`bust` False) is cut at the chest, so its face isn't smaller than the rest."""
    im = Image.open(path).convert("RGBA")
    a = np.array(im)
    edge = max(3, round(im.width * 0.013))
    solid = heads.erode(a[..., 3] > 200, edge)
    comps = heads.components(solid)
    keep = np.zeros_like(solid)
    ys, xs = comps[0]
    keep[ys, xs] = True
    if not bust:
        keep[int(ys.min() + 0.66 * (ys.max() - ys.min())):] = False
    lab = heads.srgb_to_lab(a[..., :3].astype(np.float64))
    cloth = keep & (lab[..., 1] < 6) & (lab[..., 2] > 4) & (lab[..., 0] < 75)
    cloth[: int(ys.min() + (0.35 if bust else 0.2) * (ys.max() - ys.min()))] = False  # never his hair or eyes
    grey = (a[..., :3] @ np.array([0.299, 0.587, 0.114])).astype(np.uint8)
    for ch in range(3):
        a[..., ch] = np.where(cloth, grey, a[..., ch])
    alpha = Image.fromarray((keep * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))
    out = Image.fromarray(a)
    out.putalpha(alpha)
    return out.crop(alpha.getbbox())


def faces(doc: dict, root: Path) -> Image.Image:
    rows = -(-len(doc["faces"]) // FACE_COLUMNS)
    img = Image.new("RGBA", (FACE_COLUMNS * FACE_CELL, rows * FACE_CELL), GROUND)
    d = ImageDraw.Draw(img)
    for f in doc["faces"]:
        t = face_only(sticker_path(root, f["sticker"]), f["sticker"].startswith("R"))
        s = min((FACE_CELL - 24) / t.width, (FACE_CELL - 24) / t.height)
        t = scaled(t, s)
        i = f["n"] - 1
        x, y = i % FACE_COLUMNS * FACE_CELL, i // FACE_COLUMNS * FACE_CELL
        img.alpha_composite(t, (x + (FACE_CELL - t.width) // 2, y + FACE_CELL - t.height - 8))
        d.text((x + 10, y + 6), str(f["n"]), font=font(30), fill=(60, 60, 60, 255))
    return img.convert("RGB")


def outside_repo(folder: Path) -> None:
    if folder.resolve().is_relative_to(ROOT.resolve()):
        raise SystemExit(f"{folder} is inside this public repository: {FACES} mustn't be written there")


# ── Running it ──────────────────────────────────────────────────────────────


def main() -> None:
    args = sys.argv[1:]
    if "-h" in args or "--help" in args:
        raise SystemExit(__doc__)
    doc = spec()
    text = brief(doc)
    if "--check" in args:
        if not BRIEF.exists() or BRIEF.read_text(encoding="utf-8") != text:
            raise SystemExit(f"{BRIEF.name} isn't the one reaction-sheets.json makes: run {Path(__file__).name}")
        print(f"{BRIEF.name} agrees with the spec")
        return
    BRIEF.write_text(text, encoding="utf-8", newline="\n")
    cell = cells()
    made = {LOOK: look(cell).convert("RGB"), SHEET: range_sheet(cell, doc["stance"]), HEADS: head_sheet(cell).convert("RGB")}
    for name, im in made.items():
        im.save(REFERENCE / name, optimize=True)
    print(f"{BRIEF.name}: {len(text) // 1024} KB, and {', '.join(made)}")
    if "--package" in args:
        out = Path(args[args.index("--package") + 1])
        outside_repo(out)
        if "--stickers" not in args:
            raise SystemExit("--package needs --stickers <folder>")
        out.mkdir(parents=True, exist_ok=True)
        faces(doc, Path(args[args.index("--stickers") + 1])).save(out / FACES, optimize=True)
        with zipfile.ZipFile(out / ZIP, "w", zipfile.ZIP_DEFLATED) as z:
            z.write(BRIEF, BRIEF.name)
            for name in made:
                z.write(REFERENCE / name, name)
            z.write(out / FACES, FACES)
        print(f"{out / ZIP}: {(out / ZIP).stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
