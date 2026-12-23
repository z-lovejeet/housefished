"""Where did both cameras stand? Three independent methods each propose an answer: a big 3D model that sees both photos at once, the walls of the
room, and small details that match. A placement counts only if two different methods agree on it, and if the photos themselves back it up: surfaces
at the same distance, the same colours in the same places, and the slide test. Otherwise the photos aren't compared.

The slide test: count the small details that line up, then slide one photo a little and count again. At the right placement more details line up
than anywhere near it. That works in a bare room as well as in a cluttered one, because it isn't a fixed number.
Why the big model also has to agree on which way the second camera was facing: a room looks much the same in both directions. Walls and floorboards
alone once lined up a photo of the window wall with a photo of the wall opposite, and then the window seemed to be missing.
"""
from dataclasses import dataclass, replace

import cv2
import numpy as np
from scipy.optimize import least_squares

from engine.agree import Box, Pair, View, colours_agree, depths_agree
from engine.rooms import find_lens, layout, normals

SECOND = 0.06                # how closely a second method must agree: the same surfaces land this close together, as a share of the photo's width
DEPTH, COLOUR, SLIDE, OVERLAP = 0.8, 0.3, 3.0, 0.05
FACING = 10.0                # degrees
NOBODY = 9.0                 # stands for "no other method proposed anything like it"
ALIKE, REACH = 0.5, 0.02     # how alike two details must look, and how close they must land, as a share of the photo's width
LENS_TRUST = 0.05


@dataclass(frozen=True)
class Details:
    """Small recognisable details in one photo."""
    points: np.ndarray           # N x 2, pixels
    looks: np.ndarray            # N x D, what each one looks like, length 1
    common: np.ndarray           # N, true on windows, doors and radiators: different rooms often share those, so they prove nothing


@dataclass(frozen=True)
class Evidence:
    lined_up: int                # details that line up at this placement
    slid: float                  # how many line up on average when one photo is slid a little
    depth: float                 # share of surfaces both photos put at the same distance
    colour: float                # share of surfaces with the same colour in both photos
    overlap: float               # share of the photo that the other one also shows
    facing: float                # degrees between this placement and the big 3D model's view of how the second camera was turned
    second: float                # how far the nearest placement by another method is: where both put the same surfaces, as a share of the photo's width

    @property
    def slide(self) -> float:
        """How far the count stands out from the counts nearby."""
        return (self.lined_up - self.slid) / float(np.sqrt(self.slid + 1))

    @property
    def good(self) -> bool:
        return (self.second <= SECOND and self.depth >= DEPTH and self.colour >= COLOUR and self.slide >= SLIDE and self.overlap >= OVERLAP
                and self.facing <= FACING)

    @property
    def score(self) -> float:
        return self.depth ** 4 * self.colour * min(30.0, max(0.0, self.slide) + 1)


def lookalikes(a: Details, b: Details) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Every pair of details, one from each photo, that look alike: (which in a, which in b, how alike)."""
    alike = a.looks @ b.looks.T
    i, j = np.nonzero(alike > ALIKE)
    keep = ~a.common[i] & ~b.common[j]
    return i[keep], j[keep], alike[i[keep], j[keep]]


def line_up(pair: Pair, a: Details, b: Details, alike: tuple[np.ndarray, np.ndarray, np.ndarray], slides: list[tuple[float, float]]) -> list[np.ndarray]:
    """Which details of photo a line up with their lookalike in photo b, for each way of sliding the photo (in pixels)."""
    i, j, how = alike
    h, w = pair.b.depth.shape
    X = pair.carry(pair.a.lift(a.points.astype(float)))
    uv = pair.b.project(X)
    ok = np.isfinite(uv).all(1) & (uv > 0).all(1) & (uv[:, 0] < w - 1) & (uv[:, 1] < h - 1)
    uv = np.where(ok[:, None], uv, -1e4)
    x, y = np.clip(uv.round(), 0, [w - 1, h - 1]).astype(int).T
    ok &= np.abs(pair.b.depth[y, x] / np.maximum(X[:, 2], 0.05) - 1) < 0.12        # b sees that same surface, not something in front of it
    i, j, how = i[ok[i]], j[ok[i]], how[ok[i]]
    miss, found = b.points[j] - uv[i], []
    for dx, dy in slides:
        near = np.hypot(miss[:, 0] - dx, miss[:, 1] - dy) < REACH * w
        p, q, s = i[near], j[near], how[near]
        best_a, best_b = np.full(len(a.points), -1.0), np.full(len(b.points), -1.0)
        np.maximum.at(best_a, p, s)
        np.maximum.at(best_b, q, s)
        found.append(p[(s == best_a[p]) & (s == best_b[q])])                       # each detail counts once, with its best partner
    return found


def slide_test(pair: Pair, a: Details, b: Details, alike: tuple[np.ndarray, np.ndarray, np.ndarray]) -> tuple[int, float]:
    """(details that line up here, average when slid in twelve directions)"""
    reach = REACH * pair.b.depth.shape[1]
    ring = [(np.cos(t) * far * reach, np.sin(t) * far * reach) for t, far in zip(np.arange(12) * np.pi / 6, [2.5, 3.5] * 6)]
    here, *slid = (len(found) for found in line_up(pair, a, b, alike, [(0.0, 0.0), *ring]))
    return here, float(np.mean(slid))


def matching_near(pair: Pair, a: Details, b: Details, box: Box, reach: float = 1.0) -> int:
    """How many details line up right around a thing in photo a, up to its own size away. Floor and ceiling don't count: floorboards look the same all
    over a room."""
    found = line_up(pair, a, b, lookalikes(a, b), [(0.0, 0.0)])[0]
    far = reach * max(box.x1 - box.x0, box.y1 - box.y0)
    x, y = a.points[found].T
    near = (x > box.x0 - far) & (x < box.x1 + far) & (y > box.y0 - far) & (y < box.y1 + far)
    h, w = pair.a.depth.shape
    level = np.abs(normals(pair.a.lift(np.stack(np.meshgrid(np.arange(w), np.arange(h)), -1).reshape(-1, 2).astype(float)).reshape(h, w, 3))[..., 1]) > 0.8
    level = cv2.dilate(np.pad(level, 1, mode="edge").astype(np.uint8), np.ones((7, 7), np.uint8)) > 0      # the very edge of a floor is floor too
    return int((near & ~level[np.clip(y.round().astype(int), 0, h - 1), np.clip(x.round().astype(int), 0, w - 1)]).sum())


def turned_apart(R: np.ndarray, S: np.ndarray) -> float:
    return float(np.degrees(np.arccos(np.clip((np.trace(R @ S.T) - 1) / 2, -1, 1))))


def apart(p: Pair, q: Pair, step: int = 14) -> float:
    """How differently two placements put the photos together: the median distance between where they put the same surfaces, as a share of the
    photo's width. Judged from both photos, so it doesn't matter which one is called the first."""
    def one(p: Pair, q: Pair) -> float:
        h, w = p.a.depth.shape
        v, u = np.mgrid[step // 2:h:step, step // 2:w:step]
        grid = np.stack([u.ravel(), v.ravel()], 1).astype(float)
        mine, theirs = (x.b.project(x.carry(x.a.lift(grid))) for x in (p, q))
        inside = np.isfinite(mine).all(1) & (mine >= 0).all(1) & (mine[:, 0] < w - 1) & (mine[:, 1] < h - 1)
        if inside.mean() < 0.03:
            return NOBODY
        miss = np.linalg.norm(theirs[inside] - mine[inside], axis=1) / w
        return float(min(NOBODY, np.median(np.where(np.isfinite(miss), miss, NOBODY))))
    return max(one(p, q), one(p.flipped(), q.flipped()))


def weigh(pair: Pair, second: float, model_turn: np.ndarray, photos: tuple[np.ndarray, np.ndarray], details: tuple[Details, Details], alike: tuple) -> Evidence:
    (seen, depth), (seen_back, depth_back) = depths_agree(pair), depths_agree(pair.flipped())
    lined_up, slid = slide_test(pair, *details, alike)
    return Evidence(lined_up, slid, min(depth, depth_back), colours_agree(pair, *photos), min(seen, seen_back), turned_apart(pair.R, model_turn), second)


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


def weigh_all(proposals: list[tuple[str, Pair]], model_turn: np.ndarray, matches: np.ndarray, photos: tuple[np.ndarray, np.ndarray],
              details: tuple[Details, Details]) -> list[tuple[str, Pair, Evidence]]:
    """Every proposal with its evidence, as it is and after small corrections. Each comes with the name of the method that made it."""
    if len(matches) >= 6:
        proposals = [(by, version) for by, p in proposals for version in (p, nudge(p, matches))]
    alike = lookalikes(*details)
    second = lambda by, p: min((apart(p, q) for other, q in proposals if other != by), default=NOBODY)
    return [(by, p, weigh(p, second(by, p), model_turn, photos, details, alike)) for by, p in proposals]


def choose(proposals: list[tuple[str, Pair]], model_turn: np.ndarray, matches: np.ndarray, photos: tuple[np.ndarray, np.ndarray],
           details: tuple[Details, Details]) -> tuple[Pair | None, Evidence]:
    """The best proposal that passes every check, or None. Also the evidence, for the best one or for the nearest miss."""
    weighed = weigh_all(proposals, model_turn, matches, photos, details)
    if not weighed:
        return None, Evidence(0, 0.0, 0.0, 0.0, 0.0, 180.0, NOBODY)
    _, pair, evidence = max(weighed, key=lambda x: (x[2].good, x[2].score))
    return (pair if evidence.good else None), evidence
