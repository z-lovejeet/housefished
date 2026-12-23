"""Turns a folder of listing photos into the files the site shows. Photo 1 becomes the 3D room, measured by the same accurate model that visitors get for
their own photos, and every photo is compared with every other.
Run: python -m engine.build_sample small-double   Reads samples/<id>/, writes public/samples/<id>/"""
import json
import sys
from itertools import combinations
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from engine.browser_depth import predict_browser
from engine.compare import compare
from engine.lens import read_lens
from engine.look import straighten
from engine.rooms import honest_range
from engine.see import Shot
from engine.star import find_star
from engine.walls import seen_walls
from eval.drawn import clean
from eval.phase0 import ROOT, degrees
from eval.real_sizes import past_errors

EVERY = 2                # the site gets every 2nd depth reading: enough detail, a quarter of the size
SITE_PHOTO_LONGEST = 1400
EXHIBIT, WALL_AROUND = 520, 1.3        # longest side of the straightened spots in pixels, and how much wall to show around them


def star_in(image: np.ndarray) -> dict | None:
    """The star of Google's Gemini, if the photo carries one."""
    found = find_star(image)
    return None if found is None else dict(zip(("x", "y", "size"), (round(float(v), 4) for v in found)))


def tests() -> dict:
    return json.loads((ROOT / "eval/real_sizes_browser.json").read_text())


def as_range(size: float | None, what: str, trusted: bool) -> dict | None:
    if size is None:
        return None
    # Made from our mistakes on real rooms. The samples are not among them. For widths these are the errors of one side wall. That is harder than a whole
    # width, where the errors of two sides partly cancel, so the range is on the safe side.
    low, high = honest_range(size, past_errors(tests()[{"width": "side", "ceiling": "height", "far": "far"}[what]]["photos"], trusted))
    return {"low": round(low, 3), "high": round(high, 3)}


def exhibit(finding, here: Shot, there: Shot, target: Path, name: str) -> list[str]:
    """The same spot cut out of both photos and turned so that you look at it straight on, with some wall around it."""
    w, h = finding.metres
    size = (round(EXHIBIT * w / max(w, h)), round(EXHIBIT * h / max(w, h)))
    files = []
    for side, shot, corners in (("a", here, finding.box.corners()), ("b", there, finding.spot)):
        files.append(f"{name}-{side}.jpg")
        Image.fromarray(straighten(shot.image, corners, size, WALL_AROUND)[0]).save(target / files[-1], quality=88)
    return files


def compare_all(shots: list[Shot], target: Path) -> list[dict]:
    pairs = []
    for i, j in combinations(range(len(shots)), 2):
        c, findings = compare(shots[i], shots[j]), []
        for f in c.findings:
            shown, other = (i, j) if f.seen_in_first else (j, i)
            share = lambda corners, shot: (np.asarray(corners) / shot.image.shape[1::-1]).round(4).tolist()
            findings.append({"state": f.state, "thing": f.thing, "shownIn": shown, "other": other, "why": f.why,
                             "here": share(f.box.corners(), shots[shown]), "there": None if f.spot is None else share(f.spot, shots[other]),
                             "straight": exhibit(f, shots[shown], shots[other], target, f"spot-{i + 1}-{j + 1}-{len(findings) + 1}") if f.state == "disagree" else None})
        pairs.append({"photos": [i, j], "compared": c.placed, "linedUp": c.evidence.lined_up, "slid": round(c.evidence.slid), "findings": findings})
        print(f"photos {i + 1} and {j + 1}: compared {c.placed} {c.evidence}", *(f"\n   {f['state']}: {f['thing']} shown in photo {f['shownIn'] + 1}, {f['why']}" for f in findings))
    return pairs


def build(name: str) -> dict:
    source, target = ROOT / "samples" / name, ROOT / "public/samples" / name
    target.mkdir(parents=True, exist_ok=True)
    about = json.loads((source / "about.json").read_text())
    shots = [Shot(clean(p)) for p in sorted(source.glob("*.jpg"), key=lambda p: int(p.stem))]
    depth = predict_browser(shots[0].small)
    h, w = depth.raw.shape
    lens = read_lens(depth.raw)
    focal, trusted = lens.focal, lens.sure
    walls = seen_walls(depth.raw, focal, w / 2, h / 2)
    metres = np.where(depth.sky, np.inf, focal * depth.raw / 300)[::EVERY, ::EVERY]
    np.clip(np.round(metres * 1000), 0, 65535).astype("<u2").tofile(target / "1.depth")
    for i, shot in enumerate(shots, 1):
        k = min(1, SITE_PHOTO_LONGEST / max(shot.image.shape))
        site = cv2.resize(shot.image, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) if k < 1 else shot.image
        Image.fromarray(site).save(target / f"{i}.jpg", quality=86, optimize=True, progressive=True)
    number = lambda v, sign=1: None if v is None else round(sign * float(v), 4)
    result = {
        "id": name, "name": about["name"],
        "source": {"kind": "drawn" if about["drawn"] else "real", "note": about["note"], **({"credit": about["credit"]} if "credit" in about else {})},
        "editedByUs": [i for i, edited in enumerate(about["edited"]) if edited], "editedThing": about.get("edited_thing", "window"),
        "truth": about["truth"], "trueLens": about["lens_degrees"],
        "photos": [f"{i}.jpg" for i in range(1, len(shots) + 1)], "shape": list(site.shape[1::-1]), "marks": {"star": star_in(shots[0].image), "ai": None, "software": None},
        "pairs": compare_all(shots, target),
        "rooms": [{
            "id": "1", "name": about["rooms"], "width": as_range(walls.width, "width", trusted),
            "widthAtLeast": as_range(walls.width_at_least, "width", trusted)["low"] if walls.width is None and walls.width_at_least else None, "ceiling": as_range(walls.height, "ceiling", trusted),
            "toFarWall": as_range(walls.far, "far", True) if trusted else None, "tapeReach": tests()["tape"]["corners" if trusted else "guess"]["reach"],
            "view": {
                "photo": "1.jpg", "depth": "1.depth", "depthSize": [metres.shape[1], metres.shape[0]], "focal": round(focal / EVERY, 3),
                "lens": {"degrees": round(degrees(focal, w), 1), "trusted": trusted}, "rotation": [round(float(x), 6) for x in walls.turn.ravel()],
                "walls": {"left": number(walls.left, -1), "right": number(walls.right), "ceiling": number(walls.ceiling, -1), "floor": number(walls.floor), "far": number(walls.far)},
            },
        }],
    }
    (target / "listing.json").write_text(json.dumps(result, indent=1) + "\n")
    print(f"{name}: lens {degrees(focal, w):.0f} (true {about['lens_degrees']}), trust {lens.trust:.3f}, width {walls.width}, ceiling {walls.height}, far wall {walls.far}, "
          f"truth {about['truth']}, sky {depth.sky.mean():.1%}\n{json.dumps(result['rooms'][0]['width'])} {json.dumps(result['rooms'][0]['ceiling'])}")
    return result


if __name__ == "__main__":
    for name in sys.argv[1:] or sorted(p.name for p in (ROOT / "samples").iterdir() if p.is_dir()):
        build(name)
