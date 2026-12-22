"""Tests the geometry on simulated rooms. Run: python -m eval.simulate   Writes eval/simulation.json"""
import json
import os
from concurrent.futures import ProcessPoolExecutor
from itertools import product
from pathlib import Path

import numpy as np

from engine.rooms import find_lens, measure
from engine.simroom import IMAGE, make_photo

ROOMS, SEED = 120, 2026
VIEWS = {"facing a wall": False, "from a corner": True}
NOISE = {"clean depth": {}, "wavy depth 1%": {"wave": 0.01}, "wavy depth 3%": {"wave": 0.03}, "pixel noise 0.2%": {"pixel_noise": 0.002}}
LENSES = ("true lens", "lens 20% wrong", "lens from corners")


def one(job: tuple[str, str, int]) -> dict:
    """Measures one simulated photo with three lens values. The seed depends only on the job, so order doesn't matter."""
    view, noise, i = job
    p = make_photo(np.random.default_rng([SEED, VIEWS[view], i]), VIEWS[view], **NOISE[noise])
    cx, cy = IMAGE[1] / 2, IMAGE[0] / 2
    found, trust = find_lens(p.raw, cx, cy)
    row = {"view": view, "noise": noise, "lens": found / p.focal - 1, "trust": trust}
    for name, f in zip(LENSES, (p.focal, p.focal * 1.2, found)):
        r = measure(p.raw, f, cx, cy)
        row[name] = {"width": r["x"][0] / p.width - 1 if r["x"][1] else None,
                     "ceiling": r["height"][0] / p.height - 1 if r["height"][1] else None}
    return row


def summary(errors: list) -> dict:
    e = np.abs([x for x in errors if x is not None]) * 100
    return {"rooms": len(e), "median_pct": round(float(np.median(e)), 1), "worst_tenth_pct": round(float(np.quantile(e, 0.9)), 1)}


def report(rows: list[dict]) -> dict:
    return {"photos": len(rows),
            "width_error": {n: summary([r[n]["width"] for r in rows]) for n in LENSES},
            "ceiling_error": {n: summary([r[n]["ceiling"] for r in rows]) for n in LENSES},
            "lens_error": summary([r["lens"] for r in rows]),
            "lens_trust": [round(float(q), 3) for q in np.quantile([r["trust"] for r in rows], (0.1, 0.5, 0.9))]}


if __name__ == "__main__":
    jobs = list(product(VIEWS, NOISE, range(ROOMS)))
    with ProcessPoolExecutor(max(1, (os.cpu_count() or 4) - 3)) as pool:
        rows = list(pool.map(one, jobs, chunksize=8))
    out = {"what": "simulated rooms, not real photos", "depth_size_error_given": 0.08, "seed": SEED}
    out["results"] = {v: {n: report([r for r in rows if (r["view"], r["noise"]) == (v, n)]) for n in NOISE} for v in VIEWS}
    Path(__file__).with_name("simulation.json").write_text(json.dumps(out, indent=2) + "\n")
    for v, n in product(VIEWS, NOISE):
        r = out["results"][v][n]
        w = " | ".join(f"{r['width_error'][k]['rooms']:3d} {r['width_error'][k]['median_pct']:4.1f} ({r['width_error'][k]['worst_tenth_pct']:4.1f})" for k in LENSES)
        print(f"{v:14s} {n:17s} width n/median/worst10: {w}   lens err {r['lens_error']['median_pct']:4.1f} ({r['lens_error']['worst_tenth_pct']:.0f})  trust 10/50/90 {r['lens_trust']}")
