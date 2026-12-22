"""Where did both cameras stand? Several independent methods each propose an answer, and one is accepted only if separate evidence agrees:
points matched between the photos, surfaces at the same distance, and the same colours in the same places. Otherwise the photos aren't compared.

The limits were chosen on drawn rooms 201 to 212 and 301 to 312, and committed before rooms 401 to 412 were drawn.
"""
from dataclasses import dataclass, replace

import cv2
import numpy as np
from scipy.optimize import least_squares

from engine.agree import Pair, View, colours_agree, depths_agree, matches_that_fit
from engine.rooms import find_lens, layout

FEWEST_MATCHES, MATCHES, DEPTH, COLOUR, SPREAD, OVERLAP = 30, 0.6, 0.93, 0.5, 5, 0.15
LENS_TRUST = 0.05


@dataclass(frozen=True)
class Evidence:
    points: int                  # matched points that land where the placement says
    share: float                 # the same, as a share of all matched points
    depth: float                 # share of surfaces both photos put at the same distance
    colour: float                # share of surfaces with the same colour in both photos
    spread: int                  # how many parts of the photo (out of 30) those points come from
    overlap: float               # share of the photo that the other one also shows

    @property
    def good(self) -> bool:
        return (self.points >= FEWEST_MATCHES and self.share >= MATCHES and self.depth >= DEPTH and self.colour >= COLOUR
                and self.spread >= SPREAD and self.overlap >= OVERLAP)

    @property
    def score(self) -> float:
        return self.share * self.depth ** 2 * min(1.0, self.colour / 0.7)


def weigh(pair: Pair, matches: np.ndarray, a: np.ndarray, b: np.ndarray) -> Evidence:
    fit = matches_that_fit(pair, matches)
    (seen, depth), (seen_back, depth_back) = depths_agree(pair), depths_agree(pair.flipped())
    h, w = pair.a.depth.shape
    parts = lambda xy: len({(int(x // (w / 6)), int(y // (h / 5))) for x, y in xy})
    return Evidence(int(fit.sum()), float(fit.mean()) if len(fit) else 0.0, min(depth, depth_back), colours_agree(pair, a, b),
                    min(parts(matches[fit][:, :2]), parts(matches[fit][:, 2:])), min(seen, seen_back))


@dataclass(frozen=True)
class Room:
    """One photo on its own: its depth in metres, how the camera is turned in the room, and the walls it shows."""
    view: View
    turn: np.ndarray
    walls: dict


def room_of(raw: np.ndarray, usual_focal: float) -> Room:
    h, w = raw.shape
    focal, trust = find_lens(raw, w / 2, h / 2)
    focal = float(focal) if trust >= LENS_TRUST else usual_focal
    turn, _, walls, _ = layout(raw, focal, w / 2, h / 2)
    return Room(View(focal * raw / 300, focal, w / 2, h / 2), turn, walls)


def from_walls(a: Room, b: Room) -> list[Pair]:
    """The room itself is the ruler. Both photos show the same box, so its walls line them up, even in an empty room with nothing else to
    match. There are four ways to turn a box, and each is proposed."""
    sizes = {"x": 0, "z": 2}
    known = lambda walls: {(axis, side): abs(at) for name, axis in sizes.items() for side, at in zip((-1, 1), walls[name]) if at is not None}
    (up_a, down_a), (up_b, down_b), out = a.walls["height"], b.walls["height"], []
    for quarter in range(4):
        c, s = ((1, 0), (0, 1), (-1, 0), (0, -1))[quarter]
        Q = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], float)                    # room axes of a to room axes of b
        mine, theirs = {}, known(b.walls)
        for (axis, side), at in known(a.walls).items():
            to = Q @ (np.eye(3)[axis] * side)
            k = int(np.abs(to).argmax())
            mine[k, int(np.sign(to[k]))] = at
        ratios = [(down_b - up_b) / (down_a - up_a)] if None not in (up_a, down_a, up_b, down_b) else []
        ratios += [(theirs[k, -1] + theirs[k, 1]) / (mine[k, -1] + mine[k, 1]) for k in (0, 2) if all((k, side) in d for side in (-1, 1) for d in (mine, theirs))]
        heights = [(p, q) for p, q in ((up_a, up_b), (down_a, down_b)) if p is not None and q is not None]
        shared = {k: [side for side in (-1, 1) if (k, side) in mine and (k, side) in theirs] for k in (0, 2)}
        if not ratios or not heights or not all(shared.values()):
            continue
        size = float(np.exp(np.mean(np.log(ratios))))                              # b's metres for one of a's metres
        shift = np.array([np.mean([side * (theirs[0, side] - size * mine[0, side]) for side in shared[0]]), np.mean([q - size * p for p, q in heights]),
                          np.mean([side * (theirs[2, side] - size * mine[2, side]) for side in shared[2]])])
        out.append(Pair(a.view, replace(b.view, depth=b.view.depth / size), b.turn.T @ Q @ a.turn, b.turn.T @ (shift / size)))
    return out


def from_points(a: View, b: View, matches: np.ndarray) -> list[Pair]:
    """The classic way: points with a known place in 3D from photo a, seen at known pixels in photo b."""
    if len(matches) < 8:
        return []
    X, lens = a.lift(matches[:, :2]), np.array([[b.focal, 0, b.cx], [0, b.focal, b.cy], [0, 0, 1.0]])
    cv2.setRNGSeed(1)
    ok, r, t, chosen = cv2.solvePnPRansac(X, matches[:, 2:], lens, None, iterationsCount=3000, reprojectionError=8.0, confidence=0.9999, flags=cv2.SOLVEPNP_SQPNP)
    if not ok or chosen is None or len(chosen) < 8:
        return []
    X, seen = X[chosen[:, 0]], matches[chosen[:, 0], 2:]
    r, t = cv2.solvePnPRefineLM(X, seen, lens, None, r, t)
    R, t, (h, w) = cv2.Rodrigues(r)[0], t[:, 0], b.depth.shape
    u, v = np.clip(seen.round().astype(int), 0, [w - 1, h - 1]).T
    size = float(np.median((X @ R.T + t)[:, 2] / b.depth[v, u]))                   # b's depth has its own size error, so bring it to a's size
    return [Pair(a, replace(b, depth=b.depth * size), R, t)] if 0.5 < size < 2 else []


def _read(depth: np.ndarray, uv: np.ndarray) -> np.ndarray:
    h, w = depth.shape
    x, y = np.clip(uv[:, 0], 0, w - 1.001), np.clip(uv[:, 1], 0, h - 1.001)
    i, j = x.astype(int), y.astype(int)
    p, q = x - i, y - j
    return depth[j, i] * (1 - p) * (1 - q) + depth[j, i + 1] * p * (1 - q) + depth[j + 1, i] * (1 - p) * q + depth[j + 1, i + 1] * p * q


def nudge(pair: Pair, matches: np.ndarray, step: int = 24, rounds: int = 2) -> Pair:
    """Small corrections to turn, position, size and both lenses, until matched points and surfaces line up as well as they can."""
    h, w = pair.a.depth.shape
    v, u = np.mgrid[step // 2:h:step, step // 2:w:step]
    grid = np.stack([u.ravel(), v.ravel()], 1).astype(float)
    usual = np.array([.1, .1, .1, .3, .2, .3, .1, .08, .08]) / 1.5                 # how big each correction normally is
    for _ in range(rounds):
        a, b = pair.a, pair.b
        points_a, points_b, surface_a, surface_b = a.lift(matches[:, :2]), b.lift(matches[:, 2:]), a.lift(grid), b.lift(grid)

        def apply(q):
            return cv2.Rodrigues(q[:3])[0] @ pair.R, pair.t + q[3:6], *np.exp(q[6:])

        def misfit(q):
            R, t, size, lens_a, lens_b = apply(q)
            scale_a, scale_b = np.array([1, 1, lens_a]), np.array([size, size, size * lens_b])
            there = lambda X: (X * scale_a) @ R.T + t
            back = lambda X: (X * scale_b - t) @ R
            def pixels(X, view, lens):
                z = np.maximum(X[:, 2], 0.05)
                return np.stack([X[:, 0] / z * view.focal * lens + view.cx, X[:, 1] / z * view.focal * lens + view.cy], 1)
            parts = [(pixels(there(points_a), b, lens_b) - matches[:, 2:]).ravel() / (0.015 * w), (pixels(back(points_b), a, lens_a) - matches[:, :2]).ravel() / (0.015 * w)]
            for X, view, lens, size_there in ((there(surface_a), b, lens_b, size * lens_b), (back(surface_b), a, lens_a, lens_a)):
                uv = pixels(X, view, lens)
                inside = (X[:, 2] > 0.2) & (uv > 0).all(1) & (uv[:, 0] < w - 1) & (uv[:, 1] < h - 1)
                gap = np.where(inside, np.log(np.maximum(X[:, 2], 0.05) / (_read(view.depth, uv) * size_there)), 0)
                parts.append(np.clip(gap, -0.25, 0.25) / 0.1)                      # a bigger gap is something in the way, not a misfit
            return np.concatenate([*parts, q / usual])

        R, t, size, lens_a, lens_b = apply(least_squares(misfit, np.zeros(9), loss="soft_l1", max_nfev=25).x)
        pair = Pair(replace(a, depth=a.depth * lens_a, focal=a.focal * lens_a), replace(b, depth=b.depth * size * lens_b, focal=b.focal * lens_b), R, t)
    return pair


def choose(proposals: list[Pair], matches: np.ndarray, a: np.ndarray, b: np.ndarray) -> tuple[Pair | None, Evidence]:
    """The best proposal that passes every check, or None. Also the evidence, for the best one or for the nearest miss."""
    if len(matches) >= 6:
        proposals = [version for p in proposals for version in (p, nudge(p, matches))]
    weighed = [(weigh(p, matches, a, b), p) for p in proposals]
    if not weighed:
        return None, Evidence(0, 0, 0, 0, 0, 0)
    evidence, pair = max(weighed, key=lambda x: (x[0].good, x[0].score))
    return (pair if evidence.good else None), evidence
