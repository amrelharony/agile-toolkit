"""
Amr's hair in a side view, brought back to his short cut.

Image models draw the back of his head as a big round ball as soon as he turns to the
side, while the front stays short, so his head would swell with every step of a walk.
Here the hair behind his ear is pulled in toward the ear: in polar coordinates about
the ear, by NODES' share of its reach in each direction (0 = straight back, 90 = up),
and not at all toward his forehead and his nape. Hair with something right behind it
(his shoulder, an arm) stays as drawn. Used by build-mascot-album.py.

Needs numpy, Pillow and scipy.
"""

import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.interpolate import PchipInterpolator

import mascot_heads as heads

NODES = [(-95, 1), (-72, 1), (-45, 0.85), (-20, 0.735), (10, 0.69), (45, 0.73), (80, 0.85), (112, 0.95), (140, 1), (180, 1)]
EAR = 13.0  # px about the ear that never move
SOFT = 9  # px past the hair that move with its edge


def _parts(slot: np.ndarray) -> dict | None:
    """His hair and the skin of his head, or None when they can't be told."""
    rgb, al = slot[..., :3].astype(np.float64), slot[..., 3].astype(np.float64)
    light = rgb @ np.array([0.299, 0.587, 0.114])
    fig = al > 128
    top = np.nonzero(fig.any(1))[0][0]
    dark = fig & (light < 78) & (rgb.max(-1) - rgb.min(-1) < 42)
    lab, n = ndi.label(ndi.binary_opening(dark, iterations=2))
    best = max(((int((lab == k).sum()), k) for k in range(1, n + 1)
                if (lab == k).sum() >= 900 and np.nonzero(lab == k)[0].min() <= top + 90), default=None)
    if best is None:
        return None
    hair = ndi.binary_dilation(lab == best[1], iterations=3) & dark
    ys, xs = np.nonzero(hair)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    skin = heads.skin_rule(rgb, al).copy()
    skin[:y0] = skin[int(y1 + 12):] = False
    skin[:, :max(0, x0 - 6)] = skin[:, x1 + 90:] = False
    lab, n = ndi.label(ndi.binary_opening(skin, iterations=2))
    if not n:
        return None
    sizes = ndi.sum(skin, lab, range(1, n + 1))
    skin = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 60])
    return {"hair": hair, "skin": skin, "y0": y0, "y1": y1,
            "back": -1 if xs.mean() < np.nonzero(skin)[1].mean() else 1}


def shortened(slot: np.ndarray) -> np.ndarray | None:
    """The slot (RGBA) with the hair behind his ear cut short; None when his head isn't found."""
    p = _parts(slot)
    if p is None:
        return None
    d = p["back"]
    yy, xx = np.nonzero(p["skin"])
    low = yy > p["y0"] + 0.42 * (p["y1"] - p["y0"])
    if not low.any():
        return None
    edge = (xx[low] * d).max()  # the back edge of his ear
    ex, ey = edge * d - d * 9, float(np.median(yy[low][xx[low] * d > edge - 5]))
    h, w = slot.shape[:2]
    yg, xg = np.mgrid[0:h, 0:w].astype(np.float64)
    dx, dy = (xg - ex) * d, ey - yg
    r, phi = np.hypot(dx, dy), np.degrees(np.arctan2(dy, dx))
    phi = np.where(phi < -95, phi + 360, phi)
    hy, hx = np.nonzero(p["hair"])
    hr, hp = np.hypot(hx - ex, hy - ey), np.degrees(np.arctan2(ey - hy, (hx - ex) * d))
    hp = np.where(hp < -95, hp + 360, hp)
    deg = np.arange(361) - 95.0
    alpha = slot[..., 3]

    def along(i: int, q: np.ndarray) -> np.ndarray:
        """The alpha at distances q from the ear in direction i."""
        a = np.radians(deg[i])
        x = np.clip((ex + q * np.cos(a) * d).round().astype(int), 0, w - 1)
        return alpha[np.clip((ey - q * np.sin(a)).round().astype(int), 0, h - 1), x]

    reach = np.zeros(361)
    np.maximum.at(reach, (np.round(hp) + 95).astype(int), hr)
    # His lighter top hair isn't in the mask: up to the crown it ends where the figure does.
    for i in range(80, 221):
        near = reach[max(0, i - 3):i + 4].max()
        if near < EAR + 6:
            continue
        q = np.arange(max(EAR + 6, near - 10), near + 34)
        gone = np.nonzero(along(i, q) < 40)[0]
        if len(gone):
            reach[i] = max(reach[i], q[gone[0]])
    raw = ndi.maximum_filter1d(reach, 5)
    reach = ndi.gaussian_filter1d(ndi.maximum_filter1d(reach, 11), 2)
    share = PchipInterpolator([*(n[0] for n in NODES), 266], [*(n[1] for n in NODES), 1])(deg)
    against = np.array([share[i] <= 0.995 and raw[i] >= EAR + 4
                        and (along(i, raw[i] + np.array([5, 8, 11, 14])) > 128).mean() > 0.4 for i in range(361)])
    if against[:110].any():
        t = np.clip((np.arange(361) - np.nonzero(against[:110])[0].max() - 3) / 34, 0, 1)
        share = 1 - (1 - share) * np.where(np.arange(361) < 160, t * t * (3 - 2 * t), 1)
    s, far = np.interp(phi, deg, share), np.interp(phi, deg, reach)
    src = np.where((r > EAR) & (r <= far + SOFT), EAR + (r - EAR) / s, r)
    k = np.where(r > 1e-6, src / np.maximum(r, 1e-6), 1)
    flat = np.asarray(Image.fromarray(slot).convert("RGBa")).astype(np.float32)
    at = [ey + (yg - ey) * k, ex + (xg - ex) * k]
    out = np.dstack([ndi.map_coordinates(flat[..., c], at, order=1, mode="constant") for c in range(4)])
    still = np.abs(k - 1) < 1e-9
    out[still] = flat[still]
    return np.array(Image.frombytes("RGBa", (w, h), np.clip(out + 0.5, 0, 255).astype(np.uint8).tobytes()).convert("RGBA"))
