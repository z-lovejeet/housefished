"""Phase 0 on real rooms: can one ordinary photo measure a real room?
Run: python -m eval.real_sizes         Writes eval/real_sizes.json
     python -m eval.real_sizes small   The same photos with the small model that runs in the browser. Writes eval/real_sizes_small.json

The rule. It was first committed before any of these photos was downloaded. Points marked + were changed on 23 December after looking at the photos
and their TRUE depth, but before looking at any result of ours on that point, because these photos turned out to show two side walls almost never:
  * Which photos: every 5th frame of the walk through each MuSHRoom room, and every iBims-1 photo. A photo counts if the camera was within
    15 degrees of level and the true depth shows both side walls. For MuSHRoom the true width must also be within 5% of the room's published
    laser-scanned size. + For iBims-1 the authors must have marked both sides as wall. At most 4 photos per room and camera, evenly spaced along
    the walk. Our own result plays no part in choosing.
  * + What counts as seeing a wall is now stricter, for the truth and for us: see engine/walls.py. It was developed on other rooms (Poly Haven).
  * + Ceiling heights are tested too, in photos that truly show floor and ceiling, because upright photos often do. Same choosing, same limits.
    The true height must be within 10% of the published one (iBims-1: the authors must have marked the floor). The gate is still about widths.
  * + The distance to one side wall is tested too, because only 1 photo in 1,332 truly shows both. A room's width is two such distances added up,
    found by the same code in the same photo. A photo counts if its true depth shows a side wall at least 1 m from the camera. If it shows both, the
    further one is used. For iBims-1 the authors must have marked that side as wall. Same choosing, same limits.
  * + If the same photo also truly shows floor and ceiling, we note what the error would be if somebody told us the true ceiling height. (It
    didn't help enough, so the site doesn't ask for it.)
  * What we do with each: exactly what the site does. The true lens is never used, because listing photos don't have it. The lens comes from the
    corners if trust is at least 0.05, otherwise it is a fixed guess of 75 degrees.
  * A photo where we don't find both side walls counts as "can't tell", not as an error. We report how often that happens.
  * A room's error is the median of its photos' errors, all cameras together. The gate is the one from the brief: typical (median) error under 20%
    and no room over 35% to pass, a typical error over 30% to stop.
  * + The small model's scale was set on five of these rooms (eval/small_scale.py), so those are left out of its test.
  * The range is tested on rooms it hasn't seen: each room's range is made from the errors of all the other rooms. + Like on the site, it uses the
    rooms whose lens was found the same way, from the corners or by guessing, if there are at least 9 of them.
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

from engine.depth import predict, to_model_size
from engine.rooms import find_lens, honest_range
from engine.small_depth import predict_small
from engine.walls import seen_walls
from eval.phase0 import FIXED_FOV, ROOT, TRUST, degrees, pct, verdict
from eval.real_data import RealPhoto, ceiling_confirmed, confirmed, ibims, mushroom, spread_out
from eval.real_pairs import PRACTICE

EVERY, PER_ROOM = 5, 4


TESTS = {"width": "both side walls", "height": "floor and ceiling", "side": "a side wall"}


def side_wall(photo: RealPhoto) -> str | None:
    """'left' or 'right': the side wall that this photo truly shows, the further one if both."""
    w = photo.walls
    sides = {side: at for side in ("left", "right") if w and (at := getattr(w, side)) and at >= 1}
    side = max(sides, key=sides.get, default=None)
    return side if side and (photo.device != "dslr" or photo.marked_as_wall(side) >= 0.5) else None


def usable(photo: RealPhoto) -> tuple[bool, bool, bool]:
    """Which of the three tests this photo can be used for."""
    return confirmed(photo), ceiling_confirmed(photo), side_wall(photo) is not None


def choose_photos() -> dict[str, list[RealPhoto]]:
    groups: dict[tuple[str, str], list[RealPhoto]] = {}
    for device in ("iphone", "kinect"):
        for photo in mushroom(device):
            groups.setdefault((device, photo.room), []).append(photo)
    candidates = [p for g in groups.values() for p in g[::EVERY]] + ibims()
    with ProcessPoolExecutor(6) as pool:
        flags = list(pool.map(usable, candidates, chunksize=8))
    chosen = {}
    for k, (what, shows) in enumerate(TESTS.items()):
        good = [p for p, f in zip(candidates, flags) if f[k]]
        chosen[what] = [p for key in dict.fromkeys((p.device, p.room) for p in good) for p in spread_out([p for p in good if (p.device, p.room) == key], PER_ROOM)]
        print(f"looked at {len(candidates)} photos, {len(good)} truly show {shows}, using {len(chosen[what])}")
    return chosen


def study(photo: RealPhoto, what: str, small: bool) -> dict:
    """what: 'width', 'height' or 'side'"""
    what = side_wall(photo) if what == "side" else what
    image = to_model_size(photo.image)
    raw = predict_small(image) if small else predict(image).raw
    h, w = raw.shape
    corner_focal, trust = find_lens(raw, w / 2, h / 2)
    trusted = trust >= TRUST
    focal = float(corner_focal) if trusted else w / 2 / np.tan(np.radians(FIXED_FOV) / 2)
    walls = seen_walls(raw, focal, w / 2, h / 2)
    true, ours, with_true_lens = getattr(photo.walls, what), getattr(walls, what), getattr(seen_walls(raw, photo.truth.focal, w / 2, h / 2), what)
    known = ours * photo.ceiling / walls.height if ours and what in ("left", "right") and photo.ceiling and walls.height else None      # everything scaled to the true ceiling height
    return {"room": photo.room, "camera": photo.device, "photo": photo.name, "what": what, "true": round(true, 3), "ours": round(ours, 3) if ours else None,
            "error_pct": pct(ours, true) if ours else None, "error_with_true_lens_pct": pct(with_true_lens, true) if with_true_lens else None,
            "error_with_ceiling_pct": pct(known, true) if known else None,
            "true_lens_degrees": round(photo.lens_degrees, 1), "lens_degrees": round(degrees(focal, w), 1), "lens_from_corners": round(degrees(corner_focal, w), 1),
            "trust": round(trust, 3), "trusted": trusted}


def summary(rows: list[dict]) -> dict:
    e = [r["error_pct"] for r in rows if r["error_pct"] is not None]
    s = {"photos": len(rows), "measured": len(e)}
    if e:
        s |= {"median_error_pct": round(float(np.median(np.abs(e))), 1), "worst_tenth_pct": round(float(np.quantile(np.abs(e), 0.9)), 1),
              "worst_error_pct": round(float(np.abs(e).max()), 1), "average_lean_pct": round(float(np.mean(e)), 1)}
    return s


def past_errors(rows: list[dict], trusted: bool, enough: int = 9) -> list[float]:
    """One log error per room, from photos whose lens was found the same way: from the corners, or guessed. If there are too few such rooms, from all."""
    for wanted in ({trusted}, {True, False}):
        rooms: dict[str, list[float]] = {}
        for r in rows:
            if r["error_pct"] is not None and r["trusted"] in wanted:
                rooms.setdefault(r["room"], []).append(float(np.log1p(r["error_pct"] / 100)))
        if len(rooms) >= enough:
            return [float(np.median(errors)) for errors in rooms.values()]
    return []


def range_test(rows: list[dict]) -> dict:
    """Does the true size fall inside the range that the site would show, when the range is made only from other rooms?"""
    inside, spans = 0, []
    measured = [r for r in rows if r["error_pct"] is not None]
    for r in measured:
        others = past_errors([q for q in rows if q["room"] != r["room"]], r["trusted"])
        if not others:
            return {"note": "fewer than 10 rooms, so no range can be tested"}
        low, high = honest_range(r["ours"], others)
        inside += low <= r["true"] <= high
        spans.append(high / low)
    if not spans:
        return {"note": "nothing was measured"}
    return {"photos": len(spans), "truth_inside_range": int(inside), "share_pct": round(100 * inside / len(spans), 1), "typical_high_over_low": round(float(np.median(spans)), 2)}


def report(photos: list[RealPhoto], what: str, small: bool) -> dict:
    rows = [study(p, what, small) for p in photos if not (small and p.room in PRACTICE)]
    rooms = {room: found for room in dict.fromkeys(r["room"] for r in rows) if (found := [r for r in rows if r["room"] == room and r["error_pct"] is not None])}
    errors = {room: round(float(np.median([r["error_pct"] for r in found])), 1) for room, found in rooms.items()}
    trusted = [r["lens_from_corners"] - r["true_lens_degrees"] for r in rows if r["trusted"]]
    print(f"\n{what.upper()}")
    for r in rows:
        print(f"{r['camera']:7s}{r['room']:17s}{r['photo']:15s} true {r['true']:5.2f} m  ours {r['ours'] or '   ?'}  error {r['error_pct']}%  lens true {r['true_lens_degrees']} ours {r['lens_degrees']} trust {r['trust']}")
    return {"all": summary(rows), "by_camera": {c: summary([r for r in rows if r["camera"] == c]) for c in dict.fromkeys(r["camera"] for r in rows)},
            "lens": {"photos_where_trusted": len(trusted), "median_error_degrees": round(float(np.median(np.abs(trusted))), 1) if trusted else None, "average_lean_degrees": round(float(np.mean(trusted)), 1) if trusted else None},
            "with_ceiling_known": summary([r | {"error_pct": r["error_with_ceiling_pct"]} for r in rows if r["error_with_ceiling_pct"] is not None]) if what == "side" else None,
            "same_photos_without": summary([r for r in rows if r["error_with_ceiling_pct"] is not None]) if what == "side" else None,
            "room_errors_pct": errors, "gate": verdict(errors), "range": range_test(rows), "photos": rows}


def main(small: bool) -> None:
    chosen = choose_photos()
    if not any(chosen.values()):
        sys.exit("No real photos in data/. Run: python tools/get_data.py")
    result = {"what": "real rooms, true sizes from laser and depth sensors", **{what: report(photos, what, small) for what, photos in chosen.items() if photos}}
    (ROOT / f"eval/real_sizes{'_small' if small else ''}.json").write_text(json.dumps(result, indent=1) + "\n")
    for what in TESTS:
        for key in ("room_errors_pct", "by_camera", "lens", "with_ceiling_known", "same_photos_without", "range", "all", "gate") if what in result else ():
            print(what.upper(), key, json.dumps(result[what][key]))


if __name__ == "__main__":
    main("small" in sys.argv[1:])
