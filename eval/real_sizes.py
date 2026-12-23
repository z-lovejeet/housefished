"""Phase 0 on real rooms: can one ordinary photo measure a real room?
Run: python -m eval.real_sizes   Writes eval/real_sizes.json

The rule, written and committed before any of these photos was downloaded:
  * Which photos: every 5th frame of the walk through each MuSHRoom room, and every iBims-1 photo. A photo counts if the camera was within
    15 degrees of level and the true depth shows both side walls. For MuSHRoom the true width must also be within 5% of the room's published
    laser-scanned size. At most 4 photos per room and camera, evenly spaced along the walk. Our own result plays no part in choosing.
  * What we do with each: exactly what the site does. The true lens is never used, because listing photos don't have it. The lens comes from the
    corners if trust is at least 0.05, otherwise it is a fixed guess of 75 degrees.
  * A photo where we don't find both side walls counts as "can't tell", not as an error. We report how often that happens.
  * A room's error is the median of its photos' errors, all cameras together. The gate is the one from the brief: typical (median) error under 20%
    and no room over 35% to pass, a typical error over 30% to stop.
  * The range is tested on rooms it hasn't seen: each room's range is made from the errors of all the other rooms.
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

from engine.depth import predict, to_model_size
from engine.rooms import find_lens, honest_range, measure
from eval.phase0 import FIXED_FOV, ROOT, TRUST, degrees, pct, verdict
from eval.real_data import RealPhoto, confirmed, ibims, mushroom, spread_out

EVERY, PER_ROOM = 5, 4


def shows_both_walls(photo: RealPhoto) -> bool:
    return confirmed(photo) if photo.device != "dslr" else photo.width is not None


def choose_photos() -> list[RealPhoto]:
    groups: dict[tuple[str, str], list[RealPhoto]] = {}
    for device in ("iphone", "kinect"):
        for photo in mushroom(device):
            groups.setdefault((device, photo.room), []).append(photo)
    candidates = [p for g in groups.values() for p in g[::EVERY]] + ibims()
    with ProcessPoolExecutor(6) as pool:
        good = [p for p, ok in zip(candidates, pool.map(shows_both_walls, candidates, chunksize=8)) if ok]
    chosen = []
    for key in dict.fromkeys((p.device, p.room) for p in good):
        chosen += spread_out([p for p in good if (p.device, p.room) == key], PER_ROOM)
    print(f"looked at {len(candidates)} photos, {len(good)} show both side walls, using {len(chosen)}")
    return chosen


def study(photo: RealPhoto) -> dict:
    image = to_model_size(photo.image)
    raw = predict(image).raw
    h, w = raw.shape
    corner_focal, trust = find_lens(raw, w / 2, h / 2)
    trusted = trust >= TRUST
    focal = corner_focal if trusted else w / 2 / np.tan(np.radians(FIXED_FOV) / 2)
    found, with_true_lens = (measure(raw, f, w / 2, h / 2) for f in (focal, photo.truth.focal))
    width, both = found["x"]
    return {"room": photo.room, "camera": photo.device, "photo": photo.name, "true_width": round(photo.width, 3), "true_lens_degrees": round(photo.lens_degrees, 1),
            "width": round(width, 3) if both else None, "width_error_pct": pct(width, photo.width) if both else None,
            "ceiling_error_pct": pct(found["height"][0], photo.ceiling) if found["height"][1] and photo.ceiling else None,
            "lens_degrees": round(degrees(focal, w), 1), "lens_from_corners": round(degrees(corner_focal, w), 1), "trust": round(trust, 3), "trusted": trusted,
            "error_with_true_lens_pct": pct(with_true_lens["x"][0], photo.width) if with_true_lens["x"][1] else None}


def summary(rows: list[dict]) -> dict:
    e = [r["width_error_pct"] for r in rows if r["width_error_pct"] is not None]
    s = {"photos": len(rows), "measured": len(e)}
    if e:
        s |= {"median_error_pct": round(float(np.median(np.abs(e))), 1), "worst_tenth_pct": round(float(np.quantile(np.abs(e), 0.9)), 1),
              "worst_error_pct": round(float(np.abs(e).max()), 1), "average_lean_pct": round(float(np.mean(e)), 1)}
    return s


def range_test(rooms: dict[str, list[dict]]) -> dict:
    """Does the true width fall inside the range, when the range is made only from other rooms?"""
    logs = {room: [float(np.log1p(r["width_error_pct"] / 100)) for r in rows] for room, rows in rooms.items()}
    inside, total, spans = 0, 0, []
    for room, rows in rooms.items():
        others = [float(np.median(v)) for other, v in logs.items() if other != room]
        if len(others) < 9:
            return {"note": "fewer than 10 rooms, so no range can be tested"}
        for r in rows:
            low, high = honest_range(r["width"], others)
            inside, total = inside + (low <= r["true_width"] <= high), total + 1
            spans.append(high / low)
    return {"photos": total, "true_width_inside_range": inside, "share_pct": round(100 * inside / total, 1), "typical_high_over_low": round(float(np.median(spans)), 2)}


def main() -> None:
    photos = choose_photos()
    if not photos:
        sys.exit("No real photos in data/. See STATUS.md for what to download.")
    rows = [study(p) for p in photos]
    rooms = {room: [r for r in rows if r["room"] == room and r["width_error_pct"] is not None] for room in dict.fromkeys(r["room"] for r in rows)}
    rooms = {room: found for room, found in rooms.items() if found}
    errors = {room: round(float(np.median([r["width_error_pct"] for r in found])), 1) for room, found in rooms.items()}
    trusted = [abs(r["lens_from_corners"] - r["true_lens_degrees"]) for r in rows if r["trusted"]]
    result = {"what": "real rooms, true width from laser and depth sensors", "gate": verdict(errors), "all": summary(rows),
              "by_camera": {c: summary([r for r in rows if r["camera"] == c]) for c in dict.fromkeys(r["camera"] for r in rows)},
              "lens": {"photos_where_trusted": len(trusted), "median_error_degrees": round(float(np.median(trusted)), 1) if trusted else None},
              "range": range_test(rooms), "rooms": errors, "photos": rows}
    (ROOT / "eval/real_sizes.json").write_text(json.dumps(result, indent=1) + "\n")
    for r in rows:
        print(f"{r['camera']:7s}{r['room']:22s} true {r['true_width']:5.2f} m  ours {r['width'] or '   ?'}  error {r['width_error_pct']}%  lens true {r['true_lens_degrees']} ours {r['lens_degrees']} trust {r['trust']}")
    for key in ("rooms", "by_camera", "lens", "range", "all", "gate"):
        print(key.upper(), json.dumps(result[key]))


if __name__ == "__main__":
    main()
