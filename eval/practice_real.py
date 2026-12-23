"""Practice on real rooms: which evidence tells a right placement from a wrong one?
Run: python -m eval.practice_real   Writes data/practice_real.json (not shown anywhere, only used to choose the limits in engine/place.py)

Five of the ten MuSHRoom rooms are for practice. The other five are never opened here: they are the test (see eval/real_pairs.py).
For every pair of photos it saves the evidence of every proposal, and how far off that proposal really is. "Off" is how far the surfaces of the
first photo land from where they truly are in the second one, as a share of that photo's width. The truth comes from the collection's own
depth and camera positions.
"""
import json
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict

import numpy as np

from engine.agree import Pair, View
from engine.place import from_points, from_walls, lookalikes, nudge, room_of, weigh
from engine.see import Shot, match_points, together
from eval.phase0 import ROOT
from eval.real_data import RealPhoto, between, mushroom, spread_out
from eval.real_pairs import EVERY, choose_pairs

PRACTICE = ("activity", "classroom", "coffee_room", "computer", "honka")
HONEST, OTHER_WAY, DIFFERENT = 24, 8, 8                      # pairs per room


def off_by(truth: Pair, guess: Pair) -> float | None:
    """Median distance between where surfaces of photo a truly are in photo b and where the guess puts them. A share of the photo's width."""
    h, w = truth.a.depth.shape
    v, u = np.mgrid[7:h:14, 7:w:14]
    grid = np.stack([u.ravel(), v.ravel()], 1).astype(float)
    grid = grid[truth.a.depth[grid[:, 1].astype(int), grid[:, 0].astype(int)] > 0]
    X = truth.carry(truth.a.lift(grid))
    right = truth.b.project(X)
    ok = np.isfinite(right).all(1) & (right >= 0).all(1) & (right[:, 0] < w - 1) & (right[:, 1] < h - 1)
    x, y = np.where(ok[:, None], right, 0).round().astype(int).T
    there = truth.b.depth[y, x]
    ok &= (there > 0) & (np.abs(there / np.maximum(X[:, 2], 0.05) - 1) < 0.1)
    if ok.sum() < 20:
        return None
    found = guess.b.project(guess.carry(guess.a.lift(grid[ok])))
    miss = np.linalg.norm(found - right[ok], axis=1) / w
    return float(np.median(np.where(np.isfinite(miss), miss, 9)))


def score(job: tuple) -> list[dict]:
    truth, joint, raws, matches, photos, details = job
    rooms = [room_of(raw, v.focal) for raw, v in zip(raws, (joint.a, joint.b))]
    plain = [View(v.focal * raw / 300, v.focal, v.cx, v.cy) for raw, v in zip(raws, (joint.a, joint.b))]
    named = [("joint", joint), *(("walls", p) for p in from_walls(*rooms)), *(("points", p) for p in from_points(*plain, matches)),
             *(("points back", p.flipped()) for p in from_points(plain[1], plain[0], matches[:, [2, 3, 0, 1]]))]
    if len(matches) >= 6:
        named = [version for name, p in named for version in ((name, p), (name + ", nudged", nudge(p, matches)))]
    alike = lookalikes(*details)
    out = []
    for name, p in named:
        e = weigh(p, joint.R, photos, details, alike)
        out.append({"how": name, **{k: round(float(v), 3) for k, v in asdict(e).items()}, "slide": round(e.slide, 2), "off": off_by(truth, p) if truth else None})
    return out


def prepare(a: Shot, b: Shot, truth: Pair | None) -> tuple:
    return truth, together(a, b), (a.raw, b.raw), match_points(a, b), (a.small, b.small), (a.details, b.details)


def main() -> None:
    rooms: dict[str, list[RealPhoto]] = {}
    for p in mushroom("iphone"):
        if p.room in PRACTICE:
            rooms.setdefault(p.room, []).append(p)
    shots, jobs = {}, []
    shot = lambda p: shots.setdefault((p.room, p.name), Shot(p.image))
    with ProcessPoolExecutor(6) as pool:
        pairs = []
        for room, photos in rooms.items():
            found = choose_pairs(photos[::EVERY], pool)
            print(room, {k: len(v) for k, v in found.items()}, flush=True)
            pairs += [(kind, a, b) for kind, most in (("honest", HONEST), ("other_way", OTHER_WAY)) for a, b in spread_out(found[kind], most)]
        names = list(rooms)
        for k, room in enumerate(names):
            pairs += [("different_rooms", a, b) for a, b in zip(spread_out(rooms[room], DIFFERENT), spread_out(rooms[names[(k + 1) % len(names)]], DIFFERENT))]
        waiting = [(kind, a, b, pool.submit(score, prepare(shot(a), shot(b), between(a, b) if kind != "different_rooms" else None))) for kind, a, b in pairs]
        rows = [{"kind": kind, "photos": [f"{a.room}/{a.name}", f"{b.room}/{b.name}"], "proposals": f.result()} for kind, a, b, f in waiting]
    (ROOT / "data/practice_real.json").write_text(json.dumps(rows) + "\n")
    print(len(rows), "pairs saved")


if __name__ == "__main__":
    main()
