"""The photo check on real rooms: false alarms on untouched photos, and how many painted-over windows we catch.
Run: python -m eval.real_pairs   Writes eval/real_pairs.json

The rule, written and committed before any of these photos was downloaded:
  * Photos: every 15th frame of the iPhone walk through each MuSHRoom room, camera within 15 degrees of level. Where each camera stood and what
    it could see come from the collection's own true depth and positions, never from our own result.
  * Honest pairs, 3 per room: at least 1 m apart, and the second photo shows 35 to 90% of what the first shows.
  * Honest pairs that look the other way, 2 per room: turned at least 120 degrees apart, with less than 10% in common.
  * Two different rooms, 1 per room.
  * Edited pairs, up to 3 per room: a window or door is painted over in the second photo. Windows and doors were marked by hand, once per room, with
    their curtains and frames, in eval/real_marks.json. The true 3D position says where they are in every other photo. Only spots in full, plain view in both photos count.
  * Pairs are spread evenly over all that qualify. The checking code is the same as on drawn rooms, with the same limits.
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict
from itertools import combinations

import cv2
import numpy as np

from engine.agree import Box, View, depths_agree, overlap, surface_around
from engine.compare import compare
from engine.rooms import expect_visible
from engine.see import Shot
from eval.phase0 import ROOT
from eval.real_data import RealPhoto, between, mushroom, spread_out

EVERY = 15
HONEST, OTHER_WAY, EDITED = 3, 2, 3


def corners_in_3d(view: View, marked: np.ndarray) -> np.ndarray | None:
    """Four marked corners on the flat wall around them, in the camera's axes. The wall comes from the true depth."""
    box = Box("", 1, *marked.min(0), *marked.max(0))
    flat = surface_around(view, box, np.random.default_rng(0))
    if flat is None:
        return None
    n = np.cross(flat[1] - flat[0], flat[3] - flat[0])
    rays = view.rays(marked)
    return rays * ((flat[0] @ n) / (rays @ n))[:, None]


def spot_in(photo: RealPhoto, marked_in: RealPhoto, marked: np.ndarray) -> tuple[np.ndarray, bool, np.ndarray] | None:
    """(where the marked thing is in this photo, in its own pixels; whether all of it is in plain view; which pixels are on the same wall)"""
    k = marked_in.image.shape[1] / marked_in.truth.depth.shape[1]
    quad = corners_in_3d(marked_in.truth, marked / k)
    if quad is None:
        return None
    pair, v = between(marked_in, photo), photo.truth
    seen = expect_visible(quad, pair.R, pair.t, v.focal, v.cx, v.cy, v.depth.shape, np.where(v.depth > 0, v.depth, 99), min_px=30)
    quad = pair.carry(quad)
    spot = v.project(quad)
    return (spot * photo.image.shape[1] / v.depth.shape[1], seen == "yes", same_wall(v, quad)) if np.isfinite(spot).all() else None


def same_wall(view: View, quad: np.ndarray, near: float = 0.06) -> np.ndarray:
    """Which pixels of the true depth lie on the flat wall that these four 3D corners are on."""
    h, w = view.depth.shape
    v, u = np.mgrid[0:h, 0:w]
    X = view.lift(np.stack([u.ravel(), v.ravel()], 1).astype(float))
    n = np.cross(quad[1] - quad[0], quad[3] - quad[0])
    return ((np.abs((X - quad[0]) @ (n / np.linalg.norm(n))) < near) & (X[:, 2] > 0)).reshape(h, w)


def paint_over(photo: np.ndarray, corners: np.ndarray, wall_pixels: np.ndarray | None = None, extra: float = 0.08) -> np.ndarray:
    """Removes what's inside the four corners, the way a retoucher would: the patch is filled in from the plain parts of the same wall, following
    its light and shade, and gets the photo's own grain. Curtains, furniture and pictures lend it no colour. Outside the patch nothing changes.
    Our checking code has no part in this. wall_pixels says which pixels are on that wall, at any size. Without it, every pixel may be."""
    h, w = photo.shape[:2]
    middle = corners.mean(0)
    mask = np.zeros((h, w), np.uint8)
    cv2.fillConvexPoly(mask, cv2.convexHull((middle + (corners - middle) * (1 + 2 * extra)).astype(np.float32)).round().astype(np.int32), 255)
    k = 320 / max(h, w)
    small = cv2.resize(cv2.GaussianBlur(photo, (0, 0), 1.5), None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    hole = cv2.dilate(cv2.resize(mask, small.shape[1::-1], interpolation=cv2.INTER_NEAREST), np.ones((3, 3), np.uint8)) > 0
    here = np.ones(hole.shape, bool) if wall_pixels is None else cv2.resize(wall_pixels.astype(np.uint8), small.shape[1::-1], interpolation=cv2.INTER_NEAREST) > 0
    around = here & ~hole
    if around.sum() < 50:
        raise ValueError("no plain wall to paint with")
    # Paint is the biggest group of similar colours on that wall. Nearby pixels decide, so a far corner in shadow doesn't.
    ys, xs = np.nonzero(hole)
    reach = int(0.6 * max(np.ptp(ys), np.ptp(xs))) + 4
    close = around & (cv2.dilate(hole.astype(np.uint8), np.ones((2 * reach + 1,) * 2, np.uint8)) > 0)
    close = close if close.sum() >= 50 else around
    lab = cv2.cvtColor(small, cv2.COLOR_RGB2LAB).astype(np.float32)
    cv2.setRNGSeed(1)
    _, group, centres = cv2.kmeans(lab[close], 3, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5), 3, cv2.KMEANS_PP_CENTERS)
    main = centres[np.bincount(group.ravel()).argmax()]
    wall = around & (np.linalg.norm((lab - main) * [0.4, 1, 1], axis=-1) < 12)       # light and shade may differ more than colour
    wall = cv2.erode(wall.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) if wall.sum() > 400 else wall
    # Each spot in the patch gets the average colour of the wall around it, from as near as there is any.
    fill = np.broadcast_to(small[wall].mean(0), small.shape).astype(np.float32).copy()
    for spread in (reach, reach / 2, reach / 4):
        weight = cv2.GaussianBlur(wall.astype(np.float32), (0, 0), spread)[..., None]
        near = cv2.GaussianBlur(small * wall[..., None].astype(np.float32), (0, 0), spread) / np.maximum(weight, 1e-6)
        trust = np.clip(weight / 0.08, 0, 1)
        fill = fill * (1 - trust) + near * trust
    fill = cv2.resize(fill, (w, h), interpolation=cv2.INTER_CUBIC).astype(float)
    grain = photo.astype(float) - cv2.GaussianBlur(photo, (0, 0), 2)
    on_wall = (cv2.resize(wall.astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST) > 0) & (mask == 0)
    level = np.median(np.abs(grain[on_wall]), 0) / 0.6745 if on_wall.any() else np.zeros(3)
    fill += np.random.default_rng(0).normal(0, 1, (h, w, 1)) * level
    soft = cv2.GaussianBlur(mask, (0, 0), 2).astype(float)[..., None] / 255 * (cv2.dilate(mask, np.ones((7, 7), np.uint8)) > 0)[..., None]
    return np.clip(photo * (1 - soft) + fill * soft, 0, 255).round().astype(np.uint8)


def _look(photo: RealPhoto) -> bool:
    return photo.walls is not None


def _relation(ends: tuple[RealPhoto, RealPhoto]) -> str | None:
    pair = between(*ends)
    turned = np.degrees(np.arccos(np.clip(pair.R[2, 2], -1, 1)))
    a, b = pair.a, pair.b
    whole = type(pair)(View(np.where(a.depth > 0, a.depth, 50), a.focal, a.cx, a.cy), View(np.where(b.depth > 0, b.depth, 50), b.focal, b.cx, b.cy), pair.R, pair.t)
    in_frame, clear = depths_agree(whole, step=12)
    shared = in_frame * clear
    if np.linalg.norm(pair.t) >= 1 and 0.35 <= shared <= 0.9 and turned < 90:
        return "honest"
    return "other_way" if turned >= 120 and shared < 0.1 else None


def choose_pairs(photos: list[RealPhoto], pool: ProcessPoolExecutor) -> dict[str, list[tuple[RealPhoto, RealPhoto]]]:
    level = [p for p, ok in zip(photos, pool.map(_look, photos, chunksize=8)) if ok]
    pairs = list(combinations(level, 2))
    kinds = list(pool.map(_relation, pairs, chunksize=64))
    return {kind: [p for p, k in zip(pairs, kinds) if k == kind] for kind in ("honest", "other_way")}


def judge(kind: str, a: RealPhoto, b: RealPhoto, first: Shot, second: Shot, painted: tuple[str, np.ndarray, np.ndarray] | None = None) -> dict:
    c = compare(first, second)
    right = []
    if painted:
        thing, spot, _ = painted
        where = Box(thing, 1, *spot.min(0), *spot.max(0))
        right = [f for f in c.disagreements if f.seen_in_first and f.thing == thing and overlap(where, Box(thing, 1, *f.spot.min(0), *f.spot.max(0))) >= 0.3]
    return {"kind": kind, "photos": [f"{a.room}/{a.name}", f"{b.room}/{b.name}"], "painted_over": painted[0] if painted else None, "compared": c.placed, "caught": bool(right),
            "false_alarms": len(c.disagreements) - len(right), "agreed": sum(f.state == "agree" for f in c.findings),
            "evidence": {k: round(float(v), 2) for k, v in asdict(c.evidence).items()},
            "findings": [{"state": f.state, "thing": f.thing, "seen_in_first": f.seen_in_first, "score": round(f.box.score, 2), "why": f.why} for f in c.findings]}


def main() -> None:
    rooms: dict[str, list[RealPhoto]] = {}
    for photo in mushroom("iphone"):
        rooms.setdefault(photo.room, []).append(photo)
    if not rooms:
        sys.exit("No real photos in data/. See STATUS.md for what to download.")
    marks, rows, firsts, shots = json.loads((ROOT / "eval/real_marks.json").read_text()), [], [], {}
    shot = lambda p: shots.setdefault((p.room, p.name), Shot(p.image))
    with ProcessPoolExecutor(6) as pool:
        for room, everything in rooms.items():
            found = choose_pairs(everything[::EVERY], pool)
            jobs = [("honest", a, b, None) for a, b in spread_out(found["honest"], HONEST)] + [("other_way", a, b, None) for a, b in spread_out(found["other_way"], OTHER_WAY)]
            by_name, edits = {p.name: p for p in everything}, []
            for mark in marks.get(room, []):
                source, corners = by_name[mark["photo"]], np.array(mark["corners"], float)
                for a, b in found["honest"]:
                    here, there = spot_in(a, source, corners), spot_in(b, source, corners)
                    if here and there and here[1] and there[1]:
                        edits.append(("edited", a, b, (mark["thing"], there[0], there[2])))
            jobs += spread_out(edits, EDITED)
            firsts += [j[1] for j in jobs[:1]]
            for kind, a, b, painted in jobs:
                rows.append(judge(kind, a, b, shot(a), Shot(paint_over(b.image, *painted[1:])) if painted else shot(b), painted))
                print(f"{kind:10s}{rows[-1]['photos']} compared {rows[-1]['compared']!s:5s} caught {rows[-1]['caught']!s:5s} false alarms {rows[-1]['false_alarms']} {rows[-1]['evidence']}", flush=True)
    for a, b in zip(firsts, [*firsts[1:], firsts[0]]):
        rows.append(judge("different_rooms", a, b, shot(a), shot(b)))
    summary = {kind: {"pairs": len(r), "compared": sum(x["compared"] for x in r), "caught": sum(x["caught"] for x in r), "pairs_with_a_false_alarm": sum(x["false_alarms"] > 0 for x in r)}
               for kind in ("honest", "other_way", "edited", "different_rooms") if (r := [x for x in rows if x["kind"] == kind])}
    (ROOT / "eval/real_pairs.json").write_text(json.dumps({"what": "real rooms, photographed with an iPhone", "rooms": list(rooms), "summary": summary, "pairs": rows}, indent=1) + "\n")
    for kind, s in summary.items():
        print(kind, s)


if __name__ == "__main__":
    main()
