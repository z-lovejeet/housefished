"""Turns a folder of listing photos into the files the site shows.
Run: python -m engine.build_sample small-double   Reads samples/<id>/, writes public/samples/<id>/"""
import json
import sys

import cv2
import numpy as np
from PIL import Image

from engine.depth import Photo, predict, to_model_size
from engine.rooms import find_lens, honest_range, layout
from eval.drawn import clean
from eval.phase0 import FIXED_FOV, ROOT, TRUST, degrees

EVERY = 2                # the site gets every 2nd depth reading: enough detail, a quarter of the size
SITE_PHOTO_WIDTH = 1280


def past_errors(key: str) -> list[float]:
    """Log errors on the drawn test rooms. The samples are not among those rooms."""
    seen = {"width": "both_walls", "ceiling": "both_floor_and_ceiling"}[key]
    photos = json.loads((ROOT / "eval/drawn.json").read_text())["photos"]
    return [float(np.log1p(p[f"{key}_error_pct"] / 100)) for p in photos if p[seen] and p["kind"] == "facing"]


def as_range(size: float | None, key: str) -> dict | None:
    if size is None:
        return None
    low, high = honest_range(size, past_errors(key))
    return {"low": round(low, 3), "high": round(high, 3)}


def build(name: str) -> dict:
    source, target = ROOT / "samples" / name, ROOT / "public/samples" / name
    target.mkdir(parents=True, exist_ok=True)
    about = json.loads((source / "about.json").read_text())
    full = clean(source / "1.jpg")
    photo = Photo(to_model_size(full), None)
    depth = predict(photo.image)
    h, w = depth.raw.shape
    corner_focal, trust = find_lens(depth.raw, *photo.centre)
    trusted = trust >= TRUST
    focal = corner_focal if trusted else w / 2 / np.tan(np.radians(FIXED_FOV) / 2)
    rotation, _, walls, _ = layout(depth.raw, focal, *photo.centre)
    metres = np.where(depth.sky, np.inf, focal * depth.raw / 300)[::EVERY, ::EVERY]
    np.clip(np.round(metres * 1000), 0, 65535).astype("<u2").tofile(target / "1.depth")
    site = cv2.resize(full, (SITE_PHOTO_WIDTH, round(full.shape[0] * SITE_PHOTO_WIDTH / full.shape[1])), interpolation=cv2.INTER_AREA)
    Image.fromarray(site).save(target / "1.jpg", quality=86, optimize=True, progressive=True)
    (left, right), (ceiling, floor), far = walls["x"], walls["height"], walls["z"][1]
    number = lambda v: None if v is None else round(float(v), 4)
    size = lambda a, b: None if a is None or b is None else b - a
    result = {
        "id": name, "name": about["name"],
        "source": {"kind": "drawn" if about["drawn"] else "real", "note": "A computer-drawn room, not a real listing." if about["drawn"] else "Our own room."},
        "truth": about["truth"],
        "rooms": [{
            "id": "1", "name": about["rooms"], "width": as_range(size(left, right), "width"), "ceiling": as_range(size(ceiling, floor), "ceiling"),
            "view": {
                "photo": "1.jpg", "depth": "1.depth", "depthSize": [metres.shape[1], metres.shape[0]], "focal": round(focal / EVERY, 3),
                "lens": {"degrees": round(degrees(focal, w), 1), "trusted": trusted}, "rotation": [round(float(x), 6) for x in rotation.ravel()],
                "walls": {"left": number(left), "right": number(right), "ceiling": number(ceiling), "floor": number(floor), "far": number(far)},
            },
        }],
    }
    (target / "listing.json").write_text(json.dumps(result, indent=1) + "\n")
    print(f"{name}: lens {degrees(focal, w):.0f} (true {about['lens_degrees']}), trust {trust:.3f}, width {size(left, right)}, ceiling {size(ceiling, floor)}, "
          f"truth {about['truth']}, sky {depth.sky.mean():.1%}\n{json.dumps(result['rooms'][0]['width'])} {json.dumps(result['rooms'][0]['ceiling'])}")
    return result


if __name__ == "__main__":
    for name in sys.argv[1:] or sorted(p.name for p in (ROOT / "samples").iterdir() if p.is_dir()):
        build(name)
