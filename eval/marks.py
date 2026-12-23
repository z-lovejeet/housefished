"""Does the star finder raise false alarms, and does it find Gemini's star? Run: python -m eval.marks   Writes eval/marks.json

The limits in engine/star.py were set on every 6th MuSHRoom photo, on iBims-1 and on our samples. This uses other MuSHRoom photos, from the same rooms.
The first version was tested on half of that every 6th, and raised 3 false alarms on 777 photos: a shiny chair, a lamp and a table edge. So the finder got one more
rule (the picture must be even on both sides of the outline), and this second version was tested once, on photos that neither version had seen.
We have only one real picture with such a star that we may show (public/samples/made-by-gemini.jpg). So we paste the star into real photos ourselves, the
way it looks there: white, a little over half see-through, its middle 7/6 of its size from both edges. Then we shrink and squeeze the photo like a website.
"""
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from engine.star import CURVE, FROM_EDGE, WHITE, find_star
from eval.phase0 import ROOT

EVERY, START = 12, 3
LONGEST = 2000


def star_shape(size: float) -> np.ndarray:
    """White on black, drawn 4 times finer first so its edges are smooth."""
    n = int(round(size * 1.2)) | 1
    at = np.abs((np.arange(4 * n) + 0.5) / 4 - n / 2) / (size / 2)
    return ((at[None] ** CURVE + at[:, None] ** CURVE) <= 1).astype(float).reshape(n, 4, n, 4).mean((1, 3))


def with_star(image: np.ndarray, size: float) -> np.ndarray:
    h, w = image.shape[:2]
    shape = star_shape(size)[..., None] * WHITE
    n = len(shape)
    x, y = round(w - FROM_EDGE * size - n / 2), round(h - FROM_EDGE * size - n / 2)
    out = image.astype(float)
    out[y:y + n, x:x + n] = out[y:y + n, x:x + n] * (1 - shape) + 255 * shape
    return out.round().astype(np.uint8)


def like_a_website(image: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    k = rng.uniform(0.5, 1)
    small = cv2.resize(image, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    _, file = cv2.imencode(".jpg", small[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(70, 93))])
    return cv2.imdecode(file, cv2.IMREAD_COLOR)[..., ::-1]


def study(job: tuple[Path, int]) -> tuple[bool, bool]:
    file, seed = job
    rng = np.random.default_rng(seed)
    with Image.open(file) as im:
        image = np.asarray(im.convert("RGB"))
    if max(image.shape) > LONGEST:
        k = LONGEST / max(image.shape)
        image = cv2.resize(image, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    size = rng.uniform(0.028, 0.08) * min(image.shape[:2])
    found = find_star(like_a_website(with_star(image, size), rng))
    h, w = image.shape[:2]
    right_place = found is not None and abs(found[0] * w - (w - FROM_EDGE * size)) < size / 4 and abs(found[1] * h - (h - FROM_EDGE * size)) < size / 4
    return find_star(image) is not None, right_place


def main() -> None:
    files = sorted(f for f in (ROOT / "data/mushroom").glob("**/images/*") if not f.name.startswith("."))[START::EVERY]
    with ProcessPoolExecutor(6) as pool:
        rows = list(pool.map(study, [(f, k) for k, f in enumerate(files)], chunksize=8))
    result = {"photos": len(rows), "false_alarms": sum(map(bool, (r[0] for r in rows))), "stars_pasted": len(rows), "stars_found": sum(map(bool, (r[1] for r in rows)))}
    (ROOT / "eval/marks.json").write_text(json.dumps(result, indent=1) + "\n")
    print(result)


if __name__ == "__main__":
    main()
