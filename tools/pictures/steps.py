"""Pictures of what the engine found, for "how it works" on the site and in the README. Run: python -m tools.pictures.steps   Writes public/how/

  depth.jpg     how far away every point is: near is yellow, far is dark
  walls.jpg     the surfaces that count as side walls (blue), far wall (green) and floor (yellow)
  cameras.jpg   the two photos of the green sofa room in one map, seen from above, and where both cameras stood
"""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from engine.agree import View
from engine.see import Shot, place
from eval.drawn import clean
from eval.phase0 import ROOT

OUT, SIZE = ROOT / "public/how", (800, 600)
PAPER, INK, TRACE, BLUE, GREEN, YELLOW, GREY = (253, 253, 250), (29, 43, 51), (248, 232, 164), (79, 143, 176), (90, 160, 110), (240, 205, 90), (200, 200, 190)


def save(name: str, picture: np.ndarray) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(picture.clip(0, 255).astype(np.uint8)).resize(SIZE, Image.LANCZOS).save(OUT / name, quality=86, optimize=True, progressive=True)
    print(name)


def one_photo(folder: Path) -> None:
    view = json.loads((folder / "listing.json").read_text())["rooms"][0]["view"]
    photo = np.asarray(Image.open(folder / view["photo"]).convert("RGB")).astype(float)
    metres = np.fromfile(folder / view["depth"], "<u2").reshape(view["depthSize"][::-1]) / 1000
    low, high = np.quantile(metres, [0.01, 0.99])
    dark = np.clip((metres - low) / (high - low), 0, 1)[..., None] ** 0.8
    save("depth.jpg", np.array(TRACE) * (1 - dark) + np.array(INK) * dark)

    h, w = metres.shape
    u, v = np.meshgrid(np.arange(w) + 0.5, np.arange(h) + 0.5)
    room = np.stack([(u - w / 2) / view["focal"] * metres, (v - h / 2) / view["focal"] * metres, metres], -1) @ np.array(view["rotation"]).reshape(3, 3).T
    tint, share, walls = np.zeros((h, w, 3), np.float32), np.zeros((h, w), np.float32), view["walls"]
    for axis, at, colour in ((0, walls["left"], BLUE), (0, walls["right"], BLUE), (2, walls["far"], GREEN), (1, walls["floor"], YELLOW), (1, walls["ceiling"], GREY)):
        if at is not None:
            on = (np.abs(room[..., axis] - at) < 0.05 * abs(at) + 0.02) & (share == 0)
            tint[on], share[on] = colour, 1
    large = lambda x: cv2.resize(x, photo.shape[1::-1], interpolation=cv2.INTER_LINEAR)
    cover = large(share)[..., None] * 0.58
    save("walls.jpg", photo * (1 - cover) + large(tint) * cover)


def two_photos(folder: Path) -> None:
    a, b = (Shot(clean(folder / f"{i}.jpg")) for i in (1, 2))
    pair, _ = place(a, b)

    def points(view: View, photo: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        h, w = view.depth.shape
        u, v = np.meshgrid(np.arange(4, w, 3), np.arange(4, h, 3))
        at = np.stack([u.ravel(), v.ravel()], 1).astype(float)
        return view.lift(at), photo[v.ravel(), u.ravel()]

    (first, colours_a), (second, colours_b) = points(pair.a, a.small), points(pair.b, b.small)
    X, colours = np.concatenate([first, (second - pair.t) @ pair.R]), np.concatenate([colours_a, colours_b])
    level = (X[:, 1] > np.quantile(X[:, 1], 0.3)) & (X[:, 1] < np.quantile(X[:, 1], 0.97))          # without the ceiling, so you can look in
    X, colours = X[level], colours[level]
    cameras = [(np.zeros(3), np.array([0, 0, 1.0])), (-pair.R.T @ pair.t, pair.R.T @ np.array([0, 0, 1.0]))]
    from_above = np.concatenate([X[:, [0, 2]], [at[[0, 2]] for at, _ in cameras]])
    low, high = np.quantile(from_above, 0.003, axis=0), np.quantile(from_above, 0.997, axis=0)
    spots = np.array([at[[0, 2]] for at, _ in cameras])
    low, high = np.minimum(low, spots.min(0)) - 0.6, np.maximum(high, spots.max(0)) + 0.3
    (width, height), k = SIZE, min(SIZE[0] / (high[0] - low[0]), SIZE[1] / (high[1] - low[1]))
    side = (width - k * (high[0] - low[0])) / 2
    pixel = lambda x, z: np.array([(x - low[0]) * k + side, height - (z - low[1]) * k])
    sheet = np.full((height, width, 3), PAPER, np.uint8)
    for i in np.argsort(-X[:, 1]):
        cv2.circle(sheet, tuple(pixel(X[i, 0], X[i, 2]).astype(int).tolist()), 3, colours[i].tolist(), -1)
    for number, (at, facing) in enumerate(cameras, 1):
        spot, turn = pixel(at[0], at[2]), np.arctan2(-facing[2], facing[0])
        cone = np.array([spot, *(spot + 140 * np.array([np.cos(turn + s), np.sin(turn + s)]) for s in np.radians([-25, 25]))]).astype(np.int32)
        glass = sheet.copy()
        cv2.fillConvexPoly(glass, cone, TRACE)
        sheet = cv2.addWeighted(glass, 0.55, sheet, 0.45, 0)
        cv2.polylines(sheet, [cone], True, INK, 3, cv2.LINE_AA)
        cv2.circle(sheet, tuple(cone[0].tolist()), 24, INK, -1, cv2.LINE_AA)
        cv2.putText(sheet, str(number), tuple((cone[0] + [-10, 11]).tolist()), cv2.FONT_HERSHEY_SIMPLEX, 1, PAPER, 3, cv2.LINE_AA)
    save("cameras.jpg", sheet)


if __name__ == "__main__":
    one_photo(ROOT / "public/samples/empty-bedroom")
    two_photos(ROOT / "samples/green-sofa")
