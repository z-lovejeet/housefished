"""Phase 0 on real rooms: can one ordinary photo measure a real room?
Run: python -m eval.real_sizes           All three models, one after the other. Or name the ones you want:
     python -m eval.real_sizes browser   The accurate model as visitors get it, squeezed to 201 MB. Writes eval/real_sizes_browser.json
     python -m eval.real_sizes full      The same model before squeezing. It prepared the samples on the site. Writes eval/real_sizes_full.json
     python -m eval.real_sizes small     The small model behind the quick first look. Writes eval/real_sizes_small.json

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
  * What we do with each: exactly what the site does. The true lens is never used, because listing photos don't have it.
  * ++ Second version, 23 December, evening. A photo taken from a doorway showed that we lost the side walls there, and read the lens badly. So the
    wall rule (engine/walls.py) was extended and the lens is now read from all surfaces (engine/lens.py). Both were developed on simulated rooms, on
    Poly Haven and on five of the ten MuSHRoom rooms. Those five no longer count here. The first version's results are in eval/real_sizes_first_version.json.
  * ++ The small model was scored twice with the second version. The new lens reader made it worse (side walls 13.7% off instead of 9.9%), because it draws every
    room as if through the same lens. Practice rooms showed which one, so now that lens is always used for it. This is its second and last score.
  * ++ Third version of the wall rule, 24 December. A photo with a deep arched window showed that a window niche could hide its whole wall. Now an opening with wall
    around it belongs to that wall. Developed on simulated rooms and on the same practice photos, and scored once.
  * ++ Two more things are tested: the distance to the far wall, in photos whose true depth shows one 1 to 8 m away. And a tape measure: 20 random
    pairs of points in each photo, 0.5 to 4 m apart, not on the rim of something. For the tape every iBims-1 photo is used too.
  * ++ And we test what happens if somebody tells us one true length in the photo, such as the height of a door. For that we take the first random upright line
    of 1 to 2.5 m whose true length is known, and correct every size by 80% of the mistake we made on that line. The 80% was chosen on the practice rooms.
  * A photo where we don't find both side walls counts as "can't tell", not as an error. We report how often that happens.
  * A room's error is the median of its photos' errors, all cameras together. The gate is the one from the brief: typical (median) error under 20%
    and no room over 35% to pass, a typical error over 30% to stop.
  * The range is tested on rooms it hasn't seen: each room's range is made from the errors of all the other rooms. + Like on the site, it uses the
    rooms whose lens was found the same way, from the corners or by guessing, if there are at least 9 of them.
"""
import hashlib
import json
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

from engine.browser_depth import ABOUT, predict_browser
from engine.depth import predict, to_model_size
from engine.lens import Lens, read_lens
from engine.rooms import honest_range, points
from engine.small_depth import SEES_THROUGH, predict_small
from engine.walls import seen_walls
from eval.phase0 import ROOT, pct, verdict
from eval.real_data import RealPhoto, ceiling_confirmed, confirmed, ibims, mushroom, spread_out
from eval.real_pairs import PRACTICE

EVERY, PER_ROOM = 5, 4
MODELS = {"browser": lambda image: predict_browser(image).raw, "full": lambda image: predict(image).raw, "small": predict_small}
TESTS = {"width": "both side walls", "height": "floor and ceiling", "side": "a side wall", "far": "a far wall"}
TAPES, SHORTEST, LONGEST, REACH = 20, 0.5, 4.0, 8.0          # pairs of points per photo, metres between them, metres from the camera
UPRIGHT, KNOWN, TRUSTED = 0.95, (1.0, 2.5), 0.8              # the known length: how upright (cosine), how long in metres, and how much we believe it
KEPT = ROOT / "data/kept_sizes"                              # the models' answers, so that a repeated test takes seconds


def side_wall(photo: RealPhoto) -> str | None:
    """'left' or 'right': the side wall that this photo truly shows, the further one if both."""
    w = photo.walls
    sides = {side: at for side in ("left", "right") if w and (at := getattr(w, side)) and at >= 1}
    side = max(sides, key=sides.get, default=None)
    return side if side and (photo.device != "dslr" or photo.marked_as_wall(side) >= 0.5) else None


def usable(photo: RealPhoto) -> tuple[bool, ...]:
    """Which of the tests this photo can be used for."""
    return confirmed(photo), ceiling_confirmed(photo), side_wall(photo) is not None, bool(photo.walls and photo.walls.far and 1 <= photo.walls.far <= REACH)


def choose_photos() -> dict[str, list[RealPhoto]]:
    groups: dict[tuple[str, str], list[RealPhoto]] = {}
    for device in ("iphone", "kinect"):
        for photo in mushroom(device):
            if photo.room not in PRACTICE:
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


def ask(model: str, image: np.ndarray) -> np.ndarray:
    version = json.loads(ABOUT.read_text())["version"] if model == "browser" else "1"
    file = KEPT / f"{model}-{version}-{hashlib.sha1(image.tobytes()).hexdigest()}.npy"
    if not file.exists():
        KEPT.mkdir(parents=True, exist_ok=True)
        np.save(file, MODELS[model](image).astype(np.float32))
    return np.load(file).astype(float)


class Seen:
    """What one model makes of one photo."""

    def __init__(self, photo: RealPhoto, model: str):
        self.raw = ask(model, to_model_size(photo.image))
        h, w = self.raw.shape
        self.lens = Lens.of(SEES_THROUGH, self.raw) if model == "small" else read_lens(self.raw)
        self.true_focal, self.middle = photo.truth.focal, (w / 2, h / 2)
        self.walls, self.with_true_lens = (seen_walls(self.raw, focal, *self.middle) for focal in (self.lens.focal, self.true_focal))
        self.correction = self._correction(photo)
        self.about = {"room": photo.room, "camera": photo.device, "photo": photo.name, "trusted": self.lens.sure, "trust": round(self.lens.trust, 3),
                      "lens_mm": round(self.lens.millimetres, 1), "true_lens_mm": round(self.true_focal / self.lens.focal * self.lens.millimetres, 1)}

    def _correction(self, photo: RealPhoto) -> float | None:
        """If somebody told us the true length of one upright line, such as a door, what would we multiply every size by?"""
        line = known_line(photo)
        if line is None:
            return None
        t, (a, b, c, d) = photo.truth, line
        length = lambda P: float(np.linalg.norm(P[a, b] - P[c, d]))
        return (length(points(t.depth * 300 / t.focal, t.focal, t.cx, t.cy)) / length(points(self.raw, self.lens.focal, *self.middle))) ** TRUSTED


def study(photo: RealPhoto, what: str, seen: Seen) -> dict:
    """what: 'width', 'height', 'far' or 'side'"""
    what = side_wall(photo) if what == "side" else what
    true, ours, with_true_lens = (getattr(walls, what) for walls in (photo.walls, seen.walls, seen.with_true_lens))
    known = ours * photo.ceiling / seen.walls.height if ours and what in ("left", "right") and photo.ceiling and seen.walls.height else None      # everything scaled to the true ceiling height
    return seen.about | {"what": what, "true": round(true, 3), "ours": round(ours, 3) if ours else None, "error_pct": pct(ours, true) if ours else None,
                         "error_with_true_lens_pct": pct(with_true_lens, true) if with_true_lens else None, "error_with_ceiling_pct": pct(known, true) if known else None,
                         "error_with_known_length_pct": pct(ours * seen.correction, true) if ours and seen.correction else None}


def known_line(photo: RealPhoto) -> np.ndarray | None:
    if photo.walls is None:
        return None
    t, pairs = photo.truth, tapes(photo, 400)
    P = points(t.depth * 300 / t.focal, t.focal, t.cx, t.cy)
    line = P[pairs[:, 0], pairs[:, 1]] - P[pairs[:, 2], pairs[:, 3]]
    length = np.linalg.norm(line, axis=1)
    good = np.flatnonzero((np.abs(line @ photo.walls.turn[1]) / np.maximum(length, 1e-9) > UPRIGHT) & (length >= KNOWN[0]) & (length <= KNOWN[1]))
    return pairs[good[0]] if len(good) else None


def tapes(photo: RealPhoto, count: int = TAPES) -> np.ndarray:
    """Pairs of points (row, column, row, column) whose true distance is known. Chosen from the true depth only."""
    t, rng = photo.truth, np.random.default_rng(sum(photo.name.encode()))
    around = np.stack([np.roll(t.depth, (dy, dx), (0, 1)) for dy in (-2, 0, 2) for dx in (-2, 0, 2)])
    good = (around.min(0) > 0) & (around.max(0) < 1.05 * around.min(0)) & (t.depth < REACH)
    good[:3] = good[-3:] = good[:, :3] = good[:, -3:] = False
    spots = np.argwhere(good)
    if len(spots) < 100:
        return np.empty((0, 4), int)
    a, b = (spots[rng.integers(0, len(spots), 4000)] for _ in range(2))
    P = points(t.depth * 300 / t.focal, t.focal, t.cx, t.cy)
    apart = np.linalg.norm(P[a[:, 0], a[:, 1]] - P[b[:, 0], b[:, 1]], axis=1)
    fits = (apart >= SHORTEST) & (apart <= LONGEST)
    return np.hstack([a, b])[fits][:count]


def tape_errors(photo: RealPhoto, seen: Seen) -> dict:
    t, pairs = photo.truth, tapes(photo)
    length = lambda P: np.linalg.norm(P[pairs[:, 0], pairs[:, 1]] - P[pairs[:, 2], pairs[:, 3]], axis=1)
    true = length(points(t.depth * 300 / t.focal, t.focal, t.cx, t.cy))
    ours, with_true_lens = (length(points(seen.raw, focal, *seen.middle)) for focal in (seen.lens.focal, seen.true_focal))
    return seen.about | {"errors_pct": [pct(a, b) for a, b in zip(ours, true)], "errors_with_true_lens_pct": [pct(a, b) for a, b in zip(with_true_lens, true)],
                         "errors_with_known_length_pct": [pct(a * seen.correction, b) for a, b in zip(ours, true)] if seen.correction else []}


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


def tape_reach(rows: list[dict], key: str, cover: float = 0.9) -> float | None:
    """Nine out of ten tapes were off by at most this much (as a log). Every room counts the same, however many photos it has."""
    rooms: dict[str, list[float]] = {}
    for r in rows:
        rooms.setdefault(r["room"], []).extend(np.abs(np.log1p(np.array(r[key]) / 100)))
    rooms = {room: e for room, e in rooms.items() if e}
    if len(rooms) < 9:
        return None
    errors, weights = np.concatenate(list(rooms.values())), np.concatenate([np.full(len(e), 1 / len(e)) for e in rooms.values()])
    order = np.argsort(errors)
    return float(errors[order][np.searchsorted(np.cumsum(weights[order]), cover * (len(rooms) + 1)).clip(0, len(errors) - 1)])


def tape_report(rows: list[dict]) -> dict:
    rows = [r for r in rows if r["errors_pct"]]
    kinds = {"file": (rows, "errors_with_true_lens_pct"), "corners": ([r for r in rows if r["trusted"]], "errors_pct"), "guess": ([r for r in rows if not r["trusted"]], "errors_pct"),
             "length": ([r for r in rows if r["errors_with_known_length_pct"]], "errors_with_known_length_pct")}
    out = {}
    for kind, (mine, key) in kinds.items():
        errors, inside = np.concatenate([r[key] for r in mine]) if mine else np.array([]), 0
        for room in dict.fromkeys(r["room"] for r in mine):
            reach = tape_reach([r for r in mine if r["room"] != room], key)
            inside += sum(abs(np.log1p(e / 100)) <= reach for r in mine if r["room"] == room for e in r[key]) if reach else 0
        reach = tape_reach(mine, key)
        out[kind] = {"rooms": len({r["room"] for r in mine}), "photos": len(mine), "tapes": len(errors), "median_error_pct": round(float(np.median(np.abs(errors))), 1) if len(errors) else None,
                     "average_lean_pct": round(float(np.mean(errors)), 1) if len(errors) else None, "reach": round(reach, 4) if reach else None, "truth_inside_range": int(inside)}
    return out


def report(photos: list[RealPhoto], what: str, seen: dict[int, Seen]) -> dict:
    rows = [study(p, what, seen[id(p)]) for p in photos]
    rooms = {room: found for room in dict.fromkeys(r["room"] for r in rows) if (found := [r for r in rows if r["room"] == room and r["error_pct"] is not None])}
    errors = {room: round(float(np.median([r["error_pct"] for r in found])), 1) for room, found in rooms.items()}
    lens = [100 * (r["lens_mm"] / r["true_lens_mm"] - 1) for r in rows if r["trusted"]]
    known = [r | {"error_pct": r["error_with_ceiling_pct"]} for r in rows if r["error_with_ceiling_pct"] is not None]
    # As if every lens had been found the same way, so that all these photos make one range.
    hinted = [r | {"error_pct": r["error_with_known_length_pct"], "ours": round(r["true"] * (1 + r["error_with_known_length_pct"] / 100), 3), "trusted": True} for r in rows if r["error_with_known_length_pct"] is not None]
    return {"all": summary(rows), "by_camera": {c: summary([r for r in rows if r["camera"] == c]) for c in dict.fromkeys(r["camera"] for r in rows)},
            "lens": {"photos_where_trusted": len(lens), "median_error_pct": round(float(np.median(np.abs(lens))), 1) if lens else None, "average_lean_pct": round(float(np.mean(lens)), 1) if lens else None},
            "with_ceiling_known": summary(known) if what == "side" else None, "same_photos_without": summary([r for r in rows if r["error_with_ceiling_pct"] is not None]) if what == "side" else None,
            "with_known_length": {"rooms": len({r["room"] for r in hinted}), "all": summary(hinted), "same_photos_without": summary([r for r in rows if r["error_with_known_length_pct"] is not None]), "range": range_test(hinted)},
            "room_errors_pct": errors, "gate": verdict(errors), "range": range_test(rows), "photos": rows}


def main(models: list[str]) -> None:
    chosen = choose_photos()
    if not any(chosen.values()):
        sys.exit("No real photos in data/. Run: python tools/get_data.py")
    everything = list({id(p): p for photos in chosen.values() for p in photos}.values())
    for_tapes = list({(p.device, p.name): p for p in everything + ibims()}.values())
    for model in models:
        seen = {id(p): Seen(p, model) for p in {id(p): p for p in everything + for_tapes}.values()}
        result = {"what": "real rooms, true sizes from laser and depth sensors", "model": model, **{what: report(photos, what, seen) for what, photos in chosen.items() if photos}, "tape": tape_report([tape_errors(p, seen[id(p)]) for p in for_tapes])}
        (ROOT / f"eval/real_sizes_{model}.json").write_text(json.dumps(result, indent=1) + "\n")
        print(f"\n===== {model}")
        for what in TESTS:
            for key in ("all", "lens", "range", "gate", "with_known_length") if what in result else ():
                print(what.upper(), key, json.dumps(result[what][key]))
        print("TAPE", json.dumps(result["tape"], indent=1), flush=True)


if __name__ == "__main__":
    main(sys.argv[1:] or list(MODELS))
