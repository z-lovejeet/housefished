"""Turns a folder of listing photos into the files the site shows. Photo 1 becomes the 3D room, and every photo is compared with every other.
Run: python -m engine.build_sample small-double   Reads samples/<id>/, writes public/samples/<id>/"""
import json
import sys
from itertools import combinations

import cv2
import numpy as np
from PIL import Image

from engine.compare import compare
from engine.depth import Photo, predict
from engine.rooms import find_lens, honest_range, layout
from engine.see import Shot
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


def compare_all(shots: list[Shot]) -> list[dict]:
    pairs = []
    for i, j in combinations(range(len(shots)), 2):
        c, findings = compare(shots[i], shots[j]), []
        for f in c.findings:
            shown, other = (i, j) if f.seen_in_first else (j, i)
            share = lambda corners, shot: (np.asarray(corners) / shot.image.shape[1::-1]).round(4).tolist()
            findings.append({"state": f.state, "thing": f.thing, "shownIn": shown, "other": other, "why": f.why,
                             "here": share(f.box.corners(), shots[shown]), "there": None if f.spot is None else share(f.spot, shots[other])})
        pairs.append({"photos": [i, j], "compared": c.placed, "linedUp": c.evidence.lined_up, "slid": round(c.evidence.slid), "findings": findings})
        print(f"photos {i + 1} and {j + 1}: compared {c.placed} {c.evidence}", *(f"\n   {f['state']}: {f['thing']} shown in photo {f['shownIn'] + 1}, {f['why']}" for f in findings))
    return pairs


def build(name: str) -> dict:
    source, target = ROOT / "samples" / name, ROOT / "public/samples" / name
    target.mkdir(parents=True, exist_ok=True)
    about = json.loads((source / "about.json").read_text())
    shots = [Shot(clean(p)) for p in sorted(source.glob("*.jpg"), key=lambda p: int(p.stem))]
    photo = Photo(shots[0].small, None)
    depth = predict(photo.image)
    h, w = depth.raw.shape
    corner_focal, trust = find_lens(depth.raw, *photo.centre)
    trusted = trust >= TRUST
    focal = corner_focal if trusted else w / 2 / np.tan(np.radians(FIXED_FOV) / 2)
    rotation, _, walls, _ = layout(depth.raw, focal, *photo.centre)
    metres = np.where(depth.sky, np.inf, focal * depth.raw / 300)[::EVERY, ::EVERY]
    np.clip(np.round(metres * 1000), 0, 65535).astype("<u2").tofile(target / "1.depth")
    for i, shot in enumerate(shots, 1):
        site = cv2.resize(shot.image, (SITE_PHOTO_WIDTH, round(shot.image.shape[0] * SITE_PHOTO_WIDTH / shot.image.shape[1])), interpolation=cv2.INTER_AREA)
        Image.fromarray(site).save(target / f"{i}.jpg", quality=86, optimize=True, progressive=True)
    (left, right), (ceiling, floor), far = walls["x"], walls["height"], walls["z"][1]
    number = lambda v: None if v is None else round(float(v), 4)
    size = lambda a, b: None if a is None or b is None else b - a
    result = {
        "id": name, "name": about["name"],
        "source": {"kind": "drawn" if about["drawn"] else "real", "note": "A computer-drawn room, not a real listing." if about["drawn"] else "Our own room."},
        "editedByUs": [i for i, edited in enumerate(about["edited"]) if edited],
        "truth": about["truth"],
        "photos": [f"{i}.jpg" for i in range(1, len(shots) + 1)],
        "pairs": compare_all(shots),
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
