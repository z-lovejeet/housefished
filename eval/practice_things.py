"""Practice, part two: once two photos are placed, what tells a thing that is still there from one that was painted over?
Run: python -m eval.practice_things   Writes data/practice_things.json (not shown anywhere, only used to choose the limits in engine/compare.py)

Uses the five real practice rooms and the drawn rooms 201 to 212, 301 to 312, 401 to 412 and 501 to 512.
"""
import json
from concurrent.futures import ProcessPoolExecutor
from functools import cache

import numpy as np

from engine.agree import Box, overlap, surface_around, surroundings_fit
from engine.compare import MAYBE, SAME, SURE, close_up
from engine.look import compare_spot
from engine.place import matching_near
from engine.rooms import expect_visible
from engine.see import Shot
from eval.ahead import _place as place
from eval.ahead import keep_answers, work_ahead
from eval.drawn import clean
from eval.phase0 import ROOT
from eval.real_data import mushroom, spread_out
from eval.real_pairs import EDITED, EVERY, PRACTICE, choose_pairs, edited_pairs, paint_over, spot_in

DRAWN = [r for start in (201, 301, 401, 501) for r in range(start, start + 12)]


def things(job: tuple) -> list[dict]:
    """Everything one photo shows, and all we can find out about its spot in the other one. `gone` is what was painted over in the second photo."""
    kind, name, first, second, gone = job
    a, b = Shot(first), Shot(second)
    pair, _ = place(a, b)
    out = []
    for way, here, there in ((pair, a, b), (pair.flipped(), b, a)) if pair else ():
        size = np.array(here.small.shape[1::-1]) / np.array(here.image.shape[1::-1])
        for box in here.things:
            small, row = box.scaled(*size), {"kind": kind, "pair": name, "thing": box.thing, "score": box.score, "in_first": here is a}
            row["gone"] = bool(gone is not None and here is a and overlap(box, Box("", 1, *gone.min(0), *gone.max(0))) > 0.5)
            quad = surface_around(way.a, small, np.random.default_rng(0))
            if quad is None:
                out.append(row | {"framed": False})
                continue
            v = way.b
            see = lambda depth: expect_visible(quad, way.R, way.t, v.focal, v.cx, v.cy, v.depth.shape, depth)
            row |= {"framed": see(np.full_like(v.depth, np.inf)) == "yes", "clear": see(v.depth) == "yes", "around": surroundings_fit(way, small)}
            spot = v.project(way.carry(quad)) / size
            if row["framed"] and np.isfinite(spot).all():
                expected = Box(box.thing, 1, *spot.min(0), *spot.max(0))
                alike, edges_here, edges_there = compare_spot(here.image, box.corners(), there.image, spot)
                row |= {"alike": alike, "edges_here": edges_here, "left": edges_there / max(edges_here, 1e-6), "near": matching_near(way, here.details, there.details, small),
                        "twin": max((o.score for o in there.things if o.thing == box.thing and overlap(expected, o) >= SAME), default=0), "box": box, "expected": expected}
            out.append(row)
    return out


def look_closer(job: tuple, rows: list[dict]) -> None:
    """The close-ups need the detector, so they are done one after the other, and only where the answer could matter."""
    first, second = job[2:4]
    for r in rows:
        box, expected = r.pop("box", None), r.pop("expected", None)
        if box and MAYBE <= r["score"]:
            here, there = (first, second) if r["in_first"] else (second, first)
            r["closer_here"] = close_up(here, box) if r["score"] < SURE else 1.0
            r["closer_there"] = close_up(there, expected) if r["left"] < 0.35 else 1.0


def real_jobs() -> list[tuple]:
    rooms, marks, jobs = {}, json.loads((ROOT / "eval/real_marks.json").read_text()), []
    for p in mushroom("iphone"):
        if p.room in PRACTICE:
            rooms.setdefault(p.room, []).append(p)
    with ProcessPoolExecutor(6) as pool:
        for room, photos in rooms.items():
            jobs += [("honest", f"{room} {a.name[-3:]} {b.name[-3:]}", a.image, b.image, None) for a, b in spread_out(choose_pairs(photos[::EVERY], pool)["honest"], 24)]
            for mark in marks.get(room, []):
                for _, a, b, (thing, source, corners) in spread_out(edited_pairs(mark, photos, pool), EDITED):
                    here, there = spot_in(a, source, corners), spot_in(b, source, corners)
                    name = f"{room} {a.name[-3:]} {b.name[-3:]} {thing}"
                    jobs += [("edited", name, a.image, paint_over(b.image, there[0], there[2]), here[0]), ("honest", name, a.image, b.image, None)]
    return jobs


def drawn_jobs() -> list[tuple]:
    image, jobs = cache(lambda name: clean(ROOT / f"eval/pairs/{name}.jpg")), []
    for r in DRAWN:
        jobs += [("honest", f"drawn {r} b", image(f"{r}-a"), image(f"{r}-b"), None), ("honest", f"drawn {r} c", image(f"{r}-a"), image(f"{r}-c"), None), ("edited", f"drawn {r}", image(f"{r}-a"), image(f"{r}-b-edited"), None)]
    return jobs


def main() -> None:
    jobs = real_jobs() + drawn_jobs()
    work_ahead([(a, b) for _, _, a, b, _ in jobs])
    with ProcessPoolExecutor(8, initializer=keep_answers) as pool:
        found = list(pool.map(things, jobs, chunksize=2))
    for job, rows in zip(jobs, found):
        look_closer(job, rows)
    rows = [{k: round(v, 3) if isinstance(v, float) else v for k, v in row.items()} for part in found for row in part]
    (ROOT / "data/practice_things.json").write_text(json.dumps(rows) + "\n")
    print(len(jobs), "pairs,", len(rows), "things,", sum(r["framed"] for r in rows), "of them inside the other photo's frame")


if __name__ == "__main__":
    main()
