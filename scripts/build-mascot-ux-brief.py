"""
Write the ChatGPT brief for Amr's screen stills U01-U13, and its props reference.

    python -I scripts/build-mascot-ux-brief.py
    python -I scripts/build-mascot-ux-brief.py --package <folder> --faces <his-face.png>
    python -I scripts/build-mascot-ux-brief.py --check

The spec is docs/mascot/ux-sheets.json: 13 sheets of eight single pictures, one for each
thing a screen has to say (nothing here yet, no match, waiting for the host, all done) and
for each tool that has no picture of its own. Always writes, from it and from the packs as
they ship:

  docs/mascot/AMR-UX-CHATGPT.md             the one file ChatGPT reads: how to answer, the
                                            master block, the checklist, the sheets
  docs/mascot/reference/amr-4-props.png     eight shipped frames with props, in the layout,
                                            size and finish a sheet must come back in

amr-1-look.png and amr-3-heads.png are the reaction brief's
(scripts/build-mascot-reaction-brief.py), used as they are.

--package writes AMR_UX_U01-U13.zip into the folder: the brief, the three images and
his-face.png, the numbered faces the spec's `face` points at. That image is made from the
owner's own photos (build-mascot-reaction-brief.py --package) and this repository is public,
so the script refuses to write it, or the zip, in here.

--check confirms the brief is the one the spec makes. Needs Pillow and numpy.
"""

import importlib.util
import json
import sys
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))


def _load(name: str, file: str):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


base = _load("build_mascot_reaction_brief", "build-mascot-reaction-brief.py")
packs = base.packs

ROOT, DOCS, REFERENCE = base.ROOT, base.DOCS, base.REFERENCE
SPEC = DOCS / "ux-sheets.json"
BRIEF = DOCS / "AMR-UX-CHATGPT.md"
ZIP = "AMR_UX_U01-U13.zip"
LOOK, PROPS, HEADS, FACES = base.LOOK, "amr-4-props.png", base.HEADS, base.FACES
SLOT_W, SLOT_H, FLOOR_Y = base.SLOT_W, base.SLOT_H, base.FLOOR_Y

# Shipped frames whose props read at the size the stills are shown: big, flat, bright.
PROP_FRAMES = ["goal.target", "debt.broom", "xmas.give", "rank.tower",
               "skills.box", "school.pack", "buy.bag", "debt.sweep"]


def spec() -> dict:
    return json.loads(SPEC.read_text(encoding="utf-8"))


# ── The brief ───────────────────────────────────────────────────────────────


def master(doc: dict) -> str:
    stance, head = doc["stance"], doc["head"]
    top = FLOOR_Y - stance
    return f"""Draw one sheet of eight separate pictures of Amr, the friendly guide of a website for agile teams. Each picture stands beside a short message on the site and shows at a glance what that message is about. The eight pictures are not an animation: each one stands alone.

INPUT IMAGES
- Image 1, {LOOK}: the character. Copy the whole figure on its left exactly: face, haircut, body, clothes, outline, colours. The large head on its right only shows his face closer: never draw it that size. The grey behind images 1 and 3 is not part of the drawing.
- Image 2, {PROPS}: eight approved pictures of him with props, in the exact layout to return. Match its scale, spacing, outline, shading and the way its props are drawn. Don't copy its poses or its props.
- Image 3, {HEADS}: his head from other angles, and his hands.
- Image 4, {FACES}, "the photo sheet": numbered faces of the real man. Acting reference only: where a slot names a face number, take the feeling and the eyebrows, eyes and mouth from it. The slot's own words come first. Never copy its photo skin, grey clothes, crop, number, hands or head size.
- Image 5, only if there is one: an approved sheet. Match his face, size and finish. Don't copy its poses or props.

CHARACTER (identical in all eight pictures)
- An Egyptian man with golden-tan skin exactly as in image 1 (about #FBBC91 in the light, #F4AB77 in the middle, #D58F62 in shade), never red or pink. Clean-shaven, thick dark eyebrows, brown eyes, visible ears. Short, close-cropped, near-black hair that follows his skull, with short tapered sides.
- Proportions exactly as in image 1; don't exaggerate them. Standing, he is {stance} pixels tall and his head, from the top of his hair to his chin, is {head} pixels at most: about one third. If unsure, draw the head a little smaller.
- A light lime-green long-sleeve button-up shirt (about #BDC867), tucked in, sleeves always down to the cuffs, collar open over a white T-shirt. Black belt with a silver buckle, light khaki trousers (about #EDCF9E), black loafers.
- A thin black lanyard in a V, with a small black badge that has a white window. It hangs straight down. A prop or an arm may cover part of it, but it is always there.
- A plain black fitness band on his RIGHT wrist, which is on the viewer's LEFT when he faces us. On his LEFT wrist, on the viewer's RIGHT, a watch with a SILVER metal strap and a dark face: never a black strap, never a white face. They never swap sides. Never mirror or flip a figure.

STYLE
- The finish of image 2, for him and for the props: a clean, thin, dark outline around every main shape, a softly shaded, semi-realistic face, smooth clothes with few folds, props with flat, bright colours and light shading. Not flat vector art, not a photo, not a glossy 3D render, no painterly strokes.

LAYOUT
- One image, 1536 x 1024 pixels, landscape. Isolated pictures on a fully transparent background, PNG with an alpha channel. No background colour, no checkerboard, no floor, no shadow, no glow.
- An invisible grid of 4 columns x 2 rows: eight slots, each 384 wide and 512 tall. Slots 1 to 4 are the top row, left to right; 5 to 8 the bottom row.
- One whole Amr in each slot, with his prop, the two TOGETHER centred, so he may stand left or right of the middle. Keep at least 16 pixels clear on all four sides: he, his prop and his outstretched arms fit inside 352 x 480. If they don't, let him stand partly in front of the prop, or draw the prop smaller, never him.
- The same scale in all eight slots. Standing upright he is {stance} pixels tall: the top of his hair {top} pixels below the top of the slot, his soles {SLOT_H - FLOOR_Y} pixels above the bottom. The bottom row is exactly as big as the top row. When he bends, crouches or sits he gets shorter, but his head stays the same size.
- His soles, and everything that stands on the floor, rest on that same floor line.

SIDES
- The website puts its message to the VIEWER'S RIGHT of the picture; never draw it. So his props stand on the viewer's left or in front of him unless the slot says otherwise, and his body opens toward the viewer's right.
- Every left and right in the slots is the viewer's, unless it says "his".

PROPS
- Shown only about 100 pixels tall, a small prop disappears. So each prop is big, simple and a little toy-like: one clear shape in one or two flat, bright colours, well clear of his green shirt or large enough to stand out in front of it. Draw it at the size the slot gives, compared with his body.
- Colours: tomato red #D9432F, orange #F28C28, sunny yellow #F5C21B, sky blue #3F8FD2, purple #7B5BB5, pink #F08FA6, wood brown #A9713F, gold #D9A62E. No green prop, because it would melt into his shirt. No prop that is mostly black, dark grey, white or silver: the site has a dark theme and a light one.
- Only the props the slot names, all solid, none see-through. What he holds is held in a real grip, with his fingers around it; nothing floats.

ACTING
- Each picture must read from its outline alone: big, clear shapes, one idea, hands easy to see. The eight pictures must look clearly different from one another.
- He is warm, good-humoured and kind, and on the visitor's side. He never laughs at them. Where a slot asks for a serious or gentle face, he isn't smiling for fun.
- Raised hands stay below the top of the slot and close to his head: bend the elbows.

HANDS
- Five fingers on every open hand, thumb included. Hands and arms join his own sleeves naturally: two arms, two hands.
- He never points at the viewer, and never holds a palm out like a stop sign. A friendly wave beside his head is fine.

NEVER
- No text, letters, numbers, labels, titles, logos, question marks, slot numbers, grid lines or borders, on props too: signs, cards, screens, dials and keys are blank. The sheet's name and the words after "Meaning" only tell you what a picture is about: never write them.
- No other people or hands, no live animals. No effects: no motion lines, hearts in the air, stars in the air, sweat drops, tears, sparkles, light beams, dust or thought bubbles.
- The soles of his shoes never face the viewer."""


CHECKLIST = [
    "The file is 1536 × 1024 with a real alpha channel: the corners are fully transparent, and no grey checkerboard is painted in. (Unless step 6 made it flat magenta: then every bit outside the pictures is the same #FF00FF.)",
    "Eight whole pictures, one per slot, and nothing touches a slot's edge, props included.",
    "The same head size in all eight slots, about one third of his standing height, never bigger. The bottom row is as big as the top row.",
    "It is him in every slot: the face, golden-tan skin that is not red or pink, the short dark hair, the light lime shirt, the lanyard and badge.",
    "Black band on his right wrist (viewer's left), silver watch with a silver strap on his left (viewer's right).",
    "Two arms, two hands, five fingers on every open hand, two feet.",
    "Each prop is the one the slot names, as big as it says, on the side it says, really held or standing on the floor.",
    "Shrunk to 100 pixels tall, each picture still tells what it is about.",
    "No text, numbers, shadow or effects, and nothing written on a prop.",
]


def sheet_block(s: dict) -> str:
    out = [f"THIS SHEET: {s['title']}. Eight separate pictures."]
    if "shared" in s:
        out += ["", s["shared"]]
    for r in range(2):
        out += ["", f"{'Top' if r == 0 else 'Bottom'} row, slots {r * 4 + 1} to {r * 4 + 4}:"]
        for i in range(r * 4, r * 4 + 4):
            slot = s["slots"][i]
            face = f" Face: number {slot['face']} on the photo sheet." if "face" in slot else ""
            out.append(f"{i + 1}. Meaning: {slot['says'].rstrip('.?!')}. {slot['beat']}{face}")
    return "\n".join(out)


def goes_to(s: dict) -> list[str]:
    return [f"{i + 1}. `{slot['name']}`: {slot['where'].rstrip('.')}." for i, slot in enumerate(s["slots"])]


def kickoff(b: dict) -> str:
    n = len(b["sheets"])
    return (f"Read the attached {BRIEF.name} (it may be inside the zip) and draw batch {b['id']}: sheets {b['sheets'][0]} to "
            f"{b['sheets'][-1]}, one image per sheet, using the four reference images. Start with {b['sheets'][0]} and "
            f"show it to me before the rest. When all {n} are done, give me the {n} PNGs in one zip.")


def brief(doc: dict) -> str:
    by_id = {s["id"]: s for s in doc["sheets"]}
    n, pictures = len(doc["sheets"]), sum(len(s["slots"]) for s in doc["sheets"])
    first, last = doc["sheets"][0]["id"], doc["sheets"][-1]["id"]
    out = [
        f"# Amr: {pictures} new pictures for the site's screens ({first} to {last})", "",
        f"<!-- Generated by scripts/{Path(__file__).name} from {SPEC.name}. Edit the JSON, then run the script. -->", "",
        "## For the person", "",
        f"{n} sheets of eight pictures, in {len(doc['batches'])} batches, the most seen first. Every batch works on its own, so stop after any of them.", "",
        "1. Start a new ChatGPT chat for each batch, so he doesn't drift. Pick the best image model your plan has.",
        f"2. Attach the zip `{ZIP}`, in every new chat. If he comes out as somebody else, ChatGPT didn't use the pictures in it: unzip it and attach this file, `{LOOK}`, `{PROPS}`, `{HEADS}` and `{FACES}` one by one.",
        "3. Paste that batch's message:", "",
    ]
    for b in doc["batches"]:
        out += [f"   **{b['id']}. {b['title']}** ({', '.join(b['sheets'])})", "", "   ```text", f"   {kickoff(b)}", "   ```", ""]
    out += [
        "4. Look at the first sheet: his head not too big, his skin not red, a silver watch strap, nothing cut off. If it's good, write: `Good. Draw the rest.` If ChatGPT stops later on, write: `Next sheet.`",
        "5. To mend one picture, write: `Edit this image. Redraw ONLY slot 6: <what's wrong>. Keep the other seven slots exactly as they are.` Slots 1 to 4 are the top row, left to right, and 5 to 8 the bottom row. If more than two are wrong, ask for the whole sheet again.",
        f"6. Send the zip or the PNGs back in the project thread. A few sheets at a time is fine, in any order. If you download them one by one, put the sheet's code in each name, such as `{doc['sheets'][6]['id']}.png`.", "",
        "## For ChatGPT: how to answer", "",
        "This file is a brief for sheets of pictures. The person names a batch or a sheet. For each sheet, in order:", "",
        "1. Make exactly one image with your image tool: 1536 × 1024, landscape, PNG, highest quality. If the tool has its own setting for a transparent background, switch it on; don't rely on the prompt's words alone.",
        f"2. Give the image tool the four reference images as inputs, in this order: `{LOOK}`, `{PROPS}`, `{HEADS}`, `{FACES}`.",
        "3. Give it the whole **Master block** and then the sheet's own block, word for word. Don't shorten or reword them. Leave out the “Where they go” list: it is for the person.",
        "4. Every picture is drawn by the image tool. Never build one with code by mirroring, stretching, cutting or pasting another.",
        "5. Check the result against the **Checklist**. Fix a wrong slot by editing the image: redraw only that slot and keep the rest exactly as it is. When more than two slots are wrong, draw the sheet again.",
        "6. If the transparent background fails twice, replace the background words in the Master block's LAYOUT with: “One flat magenta (#FF00FF) everywhere outside the pictures, no gradient, no shadow.” Then say that you did.",
        "7. Save it under the file name its section gives. If you can't fix something, name the slot and say what is wrong with it.", "",
        "After the first sheet of a batch, stop and show it. When the person says it's good, draw the rest without stopping, then give all of them in one zip. Attach that approved first sheet as a fifth input for the others, as a match for his face, size and finish only.", "",
        "## Checklist", "",
        *[f"- {c}" for c in CHECKLIST], "",
        "## Master block", "", "```text", master(doc), "```", "",
    ]
    for b in doc["batches"]:
        out += [f"## Batch {b['id']}: {b['title']}", ""]
        for sid in b["sheets"]:
            s = by_id[sid]
            out += [f"### {sid}: {s['title']}", "", f"Save as `{s['file']}`.", "", "```text", sheet_block(s), "```", "",
                    "Where they go:", "", *goes_to(s), ""]
    out += ["## The numbered faces", "", f"What each number in `{FACES}` shows, in words:", ""]
    out += [f"{f['n']}. {f['shows']}" for f in doc["faces"]]
    return "\n".join(out) + "\n"


# ── The props reference, from the shipped packs ─────────────────────────────


def props_sheet(cell, stance: int) -> Image.Image:
    """Eight shipped frames, each centred with its prop as the brief asks."""
    img = Image.new("RGBA", (1536, 1024), (0, 0, 0, 0))
    s = stance / base.DRAWN
    for i, fid in enumerate(PROP_FRAMES):
        c = base.scaled(cell(fid), s)
        xs = np.nonzero((np.array(c)[..., 3] > 32).any(0))[0]
        slot = Image.new("RGBA", (SLOT_W, SLOT_H), (0, 0, 0, 0))
        slot.paste(c, (SLOT_W // 2 - int(xs.min() + xs.max()) // 2, FLOOR_Y - round(packs.PACK_FLOOR * 2 * s)))
        a = np.array(slot)[..., 3] > 32
        if a[:16].any() or a[-16:].any() or a[:, :16].any() or a[:, -16:].any():
            raise SystemExit(f"{fid} comes within 16 px of its slot's edge: pick another frame for {PROPS}")
        img.paste(slot, ((i % 4) * SLOT_W, (i // 4) * SLOT_H))
    return img


# ── Running it ──────────────────────────────────────────────────────────────


def main() -> None:
    args = sys.argv[1:]
    if "-h" in args or "--help" in args:
        raise SystemExit(__doc__)
    doc = spec()
    text = brief(doc)
    if "--check" in args:
        if not BRIEF.exists() or BRIEF.read_text(encoding="utf-8") != text:
            raise SystemExit(f"{BRIEF.name} isn't the one {SPEC.name} makes: run {Path(__file__).name}")
        print(f"{BRIEF.name} agrees with the spec")
        return
    BRIEF.write_text(text, encoding="utf-8", newline="\n")
    props_sheet(base.cells(), doc["stance"]).save(REFERENCE / PROPS, optimize=True)
    print(f"{BRIEF.name}: {len(text) // 1024} KB, and {PROPS}")
    if "--package" in args:
        out = Path(args[args.index("--package") + 1])
        base.outside_repo(out)
        if "--faces" not in args:
            raise SystemExit(f"--package needs --faces <{FACES}>")
        out.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(out / ZIP, "w", zipfile.ZIP_DEFLATED) as z:
            z.write(BRIEF, BRIEF.name)
            for name in (LOOK, PROPS, HEADS):
                z.write(REFERENCE / name, name)
            z.write(Path(args[args.index("--faces") + 1]), FACES)
        print(f"{out / ZIP}: {(out / ZIP).stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
