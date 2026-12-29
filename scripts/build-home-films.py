"""
Turn the thirty films drawn for home's opening (sheets I001-I060: Amr with each of the
book's friends, four wide frames to a sheet, two sheets to a film) into what the panel plays.

    python -I scripts/build-home-films.py <sheets folder> [--record] [--only i03,i17]
                                          [--preview <folder>]
    python -I scripts/build-home-films.py --check

The spec is docs/mascot/opening-films.json. One frame is the whole stage of the panel
(components/home/opening/play.ts: 420 units across), 768 x 512 px with the floor on row 480,
so a film knows where on the stage everything in it stands. Each film becomes one WebP of
eight cells, public/mascot/amr-<id>.<hash>.webp, cut to the widest and tallest thing in it
and otherwise left at the size it was drawn; opening/film-sheets.ts lists them.

One unit is one px of the live sheet's cell: he stands 177 units tall, and `stance` (his
height in the film's own px) sets the scale.

What the spec says of a film:
  shift    how far each frame moves (px, across and down), so that what should stand still
           from one picture to the next does. The two sheets of a film were drawn one after
           the other and seldom agree to the pixel.
  size     how big it is shown, against the scale `stance` gives it.
  floor    the row the stage's floor is on, where that isn't 480: a picture cut off at the
           hips goes down until the panel's foot hides the cut.
  retouch  `left`: a hose that ends in the air is carried on to the stage's edge from the
           column at `x`, between two rows. `up`: a thread to the top, from the row at `y`,
           between two columns. `shape`: something that's missing, a flat shape with an ink
           line round it, `under` the rest of the picture or on it. `clear`: a scrap left
           between the lines, all of it or only what is white or faint there. The rest as in
           build-mascot-album.py (tint, patch, line) and build-mascot-reactions.py (silver
           for the strap of his watch, dark for its face). By frame, in the frame's own px,
           before it's shifted.
  hair     frames where his hair is a round ball seen from the side; named twice, cut twice.
  erase    boxes in a frame that hold a stray mark.

--record takes new sheets in (their sha256). --check confirms that what the spec records has
shipped. --preview writes each film as it will be cut, on paper, to look through.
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
from PIL import Image, ImageDraw

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
_spec = importlib.util.spec_from_file_location("build_mascot_album", HERE / "build-mascot-album.py")
album = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(album)
packs, heads, rx = album.packs, album.heads, album.rx

SPEC = packs.ROOT / "docs" / "mascot" / "opening-films.json"
LIST = packs.ROOT / "src" / "components" / "home" / "opening" / "film-sheets.ts"
W, H, FLOOR = 768, 512, 480
album.W, album.H = W, H  # its pencil draws on frames of this size here
STAGE_W = 420  # units: play.ts, STAGE.w
PAD = 2  # px of clear edge round a cell
QUALITY = 80


def spec() -> dict:
    return json.loads(SPEC.read_text(encoding="utf-8"))


def frames_of(paths: list[Path]) -> list[np.ndarray]:
    out = []
    for path in paths:
        rgba = np.array(Image.open(path).convert("RGBA"))
        if rgba.shape[:2] != (2 * H, 2 * W):
            raise SystemExit(f"{path.name}: {rgba.shape[1]} x {rgba.shape[0]}, not {2 * W} x {2 * H}")
        a = rgba[..., 3]
        a[a <= rx.HAZE] = 0
        a[a >= rx.SOLID] = 255
        rgba[a == 0] = 0
        out += [rgba[y:y + H, x:x + W].copy() for y in (0, H) for x in (0, W)]
    return out


def inside(outline: list[list[float]]) -> np.ndarray:
    big = Image.new("L", (W * 4, H * 4), 0)
    ImageDraw.Draw(big).polygon([((x + 0.5) * 4, (y + 0.5) * 4) for x, y in outline], fill=255)
    return np.asarray(big.resize((W, H), Image.BOX)).astype(float) / 255


def shaped(frame: np.ndarray, touch: dict) -> np.ndarray:
    """Something it lacks: a flat shape with an ink line round it, behind everything if it's `under`."""
    mask, width = inside(touch["outline"]), touch.get("width", 2.5)
    line = Image.new("L", (W * 4, H * 4), 0)
    points = [((x + 0.5) * 4, (y + 0.5) * 4) for x, y in touch["outline"]]
    if width:
        ImageDraw.Draw(line).line([*points, *points[:2]], fill=255, width=round(width * 4), joint="curve")
    ink = np.asarray(line.resize((W, H), Image.BOX)).astype(float) / 255
    alpha = np.maximum(mask, ink)[..., None]
    rgb = np.array(touch["fill"], float) * (1 - ink[..., None]) + np.array([24.0, 22.0, 22.0]) * ink[..., None]
    was, had = frame[..., :3].astype(float), frame[..., 3:].astype(float) / 255
    top, over = ((was, had), (rgb, alpha)) if touch.get("under") else ((rgb, alpha), (was, had))
    whole = top[1] + over[1] * (1 - top[1])
    mixed = (top[0] * top[1] + over[0] * over[1] * (1 - top[1])) / np.maximum(whole, 1e-6)
    out = np.dstack([mixed, whole * 255])
    out[whole[..., 0] == 0] = 0
    return np.clip(out + 0.5, 0, 255).astype(np.uint8)


def touched(frame: np.ndarray, touch: dict, dx: int) -> np.ndarray:
    if touch["as"] == "left":
        out, (y0, y1), x = frame.copy(), touch["rows"], touch["x"]
        out[y0:y1, :x] = frame[y0:y1, x:x + 1]
        return out
    if touch["as"] == "up":
        out, (x0, x1), y = frame.copy(), touch["columns"], touch["y"]
        out[:y, x0:x1] = frame[y:y + 1, x0:x1]
        return out
    if touch["as"] == "shape":
        return shaped(frame, touch)
    if touch["as"] == "clear":
        # What was left over between the lines: all of it, or only the white or the faint.
        rgb, a = frame[..., :3].astype(int), frame[..., 3]
        what = {"all": a > 0, "faint": a < 250,
                "white": (rgb.min(-1) > 120) & (rgb.max(-1) - rgb.min(-1) < 60)}[touch.get("what", "all")]
        out = frame.copy()
        out[(inside(touch["outline"]) > 0.5) & what] = 0
        return out
    if touch["as"] in ("tint", "patch", "line"):
        return (album.tinted if touch["as"] == "tint" else album.painted)(frame, touch)
    return rx.retouched(frame, [touch])


def cleaned(film: dict, frames: list[np.ndarray]) -> list[np.ndarray]:
    """Every frame with its crumbs gone, put right, and moved to its place on the stage."""
    out = []
    for i, frame in enumerate(frames):
        key, (dx, dy) = str(i + 1), film["shift"][i]
        for x0, y0, x1, y1 in film.get("erase", {}).get(key, []):
            frame[y0:y1, x0:x1] = 0
        for ys, xs in heads.components(frame[..., 3] > 0)[1:]:
            if len(ys) < album.CRUMB:
                frame[ys, xs] = 0
        for touch in film.get("retouch", {}).get(key, []):
            frame = touched(frame, touch, dx)
        for _ in range(film.get("hair", []).count(i + 1)):
            shorter = album.profile_hair.shortened(frame)
            if shorter is None:
                raise SystemExit(f"{film['id']} frame {key}: his head wasn't found")
            frame = shorter
        # Room on every side, so that nothing is lost by moving it.
        room = np.zeros((H + 2 * 64, W + 2 * 200, 4), np.uint8)
        room[64 + dy:64 + dy + H, 200 + dx:200 + dx + W] = frame
        out.append(room)
    return out


def scale_of(film: dict) -> float:
    """Px of the drawing to a unit of the stage."""
    return film["stance"] / packs.STANCE_H / film.get("size", 1)


def cut(film: dict, frames: list[np.ndarray]) -> tuple[Image.Image, dict]:
    px = scale_of(film)
    floor = film.get("floor", FLOOR) + 64
    middle = 200 + W / 2
    # What would stand past the stage's own edges isn't kept.
    edge = int(np.ceil(STAGE_W / 2 * px))
    lo, hi = max(0, round(middle - edge)), min(frames[0].shape[1], round(middle + edge))
    solid = np.any([f[..., 3] > 0 for f in frames], 0)
    solid[:, :lo] = solid[:, hi:] = False
    ys, xs = np.nonzero(solid)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    w, h = int(x1 - x0) + 2 * PAD, int(y1 - y0) + 2 * PAD
    out = Image.new("RGBA", (4 * w, 2 * h), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        out.paste(Image.fromarray(f[y0:y1, x0:x1]), ((i % 4) * w + PAD, (i // 4) * h + PAD))
    unit = lambda v: round(float(v / px), 1)  # noqa: E731
    return out, {"w": w, "h": h, "px": round(px, 4),
                 "left": round(STAGE_W / 2 + (x0 - PAD - middle) / px, 1), "floor": unit(floor - y0 + PAD)}


def one(job: tuple[dict, list[Path]]) -> tuple[dict, bytes, dict]:
    film, paths = job
    img, line = cut(film, cleaned(film, frames_of(paths)))
    buf = io.BytesIO()
    img.save(buf, "WEBP", quality=QUALITY, method=6, alpha_quality=85, exact=False)
    return film, buf.getvalue(), line


def listed() -> dict[str, str]:
    if not LIST.exists():
        return {}
    return dict(re.findall(r"^  (i\d{2}): (\{.*\}),$", LIST.read_text(encoding="utf-8"), re.M))


def write(built: dict[str, tuple[bytes, dict]], order: list[str]) -> None:
    lines = listed()
    for film, (data, line) in built.items():
        name = f"amr-{film}.{hashlib.sha256(data).hexdigest()[:8]}.webp"
        for old in packs.PUBLIC.glob(f"amr-{film}.*.webp"):
            if old.name != name:
                old.unlink()
        (packs.PUBLIC / name).write_bytes(data)
        lines[film] = album.ts({"src": f"/mascot/{name}", "bytes": len(data), **line})
    LIST.write_text("\n".join([
        "/**",
        " * The thirty films drawn for home's opening. GENERATED by scripts/build-home-films.py",
        " * from docs/mascot/opening-films.json; don't edit by hand, run the script.",
        " *",
        " * Each is one WebP of eight frames, four to a row, w x h px at `px` to a unit of the",
        " * stage (play.ts). In units: `left`, how far in from the stage's left edge a frame",
        " * begins, and `floor`, how far down it the stage's floor is.",
        " */",
        "",
        "export interface FilmSheet {",
        "  src: string;",
        "  bytes: number;",
        "  w: number;",
        "  h: number;",
        "  px: number;",
        "  left: number;",
        "  floor: number;",
        "}",
        "",
        "// prettier-ignore",
        "export const FILM_SHEETS = {",
        *(f"  {film}: {lines[film]}," for film in order if film in lines),
        "} as const satisfies Readonly<Record<string, FilmSheet>>;",
        "",
        "export type FilmId = keyof typeof FILM_SHEETS;",
        "",
    ]), encoding="utf-8", newline="\n")


def problems() -> list[str]:
    lines, bad = listed(), []
    for film in spec()["films"]:
        if film["id"] not in lines:
            bad.append(f"{film['id']}: recorded, but it isn't in {LIST.name}")
            continue
        src = re.search(r'mascot/([^"]+)"', lines[film["id"]])[1]
        path = packs.PUBLIC / src
        if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest()[:8] != src.split(".")[1]:
            bad.append(f"{film['id']}: {src} is missing, or isn't what its name says")
    return bad


def dumped(doc: dict) -> str:
    head = json.dumps({k: v for k, v in doc.items() if k != "films"}, indent=2, ensure_ascii=False)[:-2]
    return head + ',\n  "films": [\n' + ",\n".join("    " + json.dumps(f, ensure_ascii=False) for f in doc["films"]) + "\n  ]\n}\n"


def preview(film: dict, data: bytes, line: dict, out: Path) -> None:
    """The eight frames on paper, as the stage shows them, its floor and edges marked."""
    sheet, k = Image.open(io.BytesIO(data)).convert("RGBA"), 1.2
    w, h, px = line["w"], line["h"], line["px"]
    cw, ch = round(STAGE_W * k), round(287 * k)
    page = Image.new("RGB", (4 * cw, 2 * ch), (240, 236, 226))
    pen = ImageDraw.Draw(page)
    for i in range(8):
        ox, oy = (i % 4) * cw, (i // 4) * ch
        fy = oy + 262.5 * k
        pen.line((ox, fy, ox + cw, fy), fill=(214, 150, 140))
        cell = sheet.crop(((i % 4) * w, (i // 4) * h, (i % 4 + 1) * w, (i // 4 + 1) * h))
        cell = cell.resize((round(w / px * k), round(h / px * k)), Image.LANCZOS)
        stage = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        stage.paste(cell, (round(line["left"] * k), round((262.5 - line["floor"]) * k)))
        page.paste(stage, (ox, oy), stage)
        pen.rectangle((ox, oy, ox + cw - 1, oy + ch - 1), outline=(120, 120, 150))
        for x in range(50, STAGE_W, 50):
            pen.line((ox + x * k, fy, ox + x * k, fy + (10 if x % 100 == 0 else 5)), fill=(90, 90, 120))
    page.save(out / f"{film['id']}.png")


def main() -> None:
    args = sys.argv[1:]
    if not args or "-h" in args or "--help" in args:
        raise SystemExit(__doc__)
    if "--check" in args:
        bad = problems()
        if bad:
            raise SystemExit("\n".join(bad))
        print(f"films: {len(listed())}, all there")
        return
    folder = rx.expansion.folder_arg(args, ("--only", "--preview"))
    only = set(args[args.index("--only") + 1].split(",")) if "--only" in args else None
    out = Path(args[args.index("--preview") + 1]) if "--preview" in args else None
    doc, jobs = spec(), []
    for film in doc["films"]:
        if only and film["id"] not in only:
            continue
        paths = []
        for i, sheet in enumerate(film["sheets"]):
            found = sorted(folder.rglob(f"{sheet}[-_. ]*.png"))
            if len(found) != 1:
                raise SystemExit(f"{sheet}: {len(found)} files of that name in {folder}")
            seen = hashlib.sha256(found[0].read_bytes()).hexdigest()
            if "--record" in args:
                film["sha256"] = [*film.get("sha256", ["", ""])]
                film["sha256"][i] = seen
            elif film["sha256"][i] != seen:
                raise SystemExit(f"{sheet}: {found[0].name} isn't the sheet on record; take a new one in with --record")
            paths.append(found[0])
        jobs.append((film, paths))
    if not jobs:
        raise SystemExit("no film was built: --only takes films (i03), not sheets")
    built = {}
    with ProcessPoolExecutor() as pool:
        for film, data, line in pool.map(one, jobs):
            built[film["id"]] = (data, line)
            if out:
                out.mkdir(parents=True, exist_ok=True)
                preview(film, data, line, out)
    write(built, [f["id"] for f in doc["films"]])
    if "--record" in args:
        SPEC.write_text(dumped(doc), encoding="utf-8", newline="\n")
    print(f"films: {len(built)} built, {sum(len(d) for d, _ in built.values()) / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
