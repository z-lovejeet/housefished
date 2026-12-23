"""Do two photos of one room agree? Only NumPy here, so the rules can be tested without any model.
A disagreement needs every step to say so. Anything less is "can't tell": a false alarm is the worst mistake we can make."""
from dataclasses import dataclass, replace

import numpy as np

from engine.rooms import expect_visible

UPRIGHT = 0.6                # windows and doors are on walls. A surface tilted more than this towards the camera's up and down isn't one


@dataclass(frozen=True)
class Box:
    thing: str
    score: float
    x0: float
    y0: float
    x1: float
    y1: float

    def corners(self) -> np.ndarray:
        """Top left, top right, bottom right, bottom left."""
        return np.array([[self.x0, self.y0], [self.x1, self.y0], [self.x1, self.y1], [self.x0, self.y1]])

    def scaled(self, kx: float, ky: float) -> "Box":
        return replace(self, x0=self.x0 * kx, y0=self.y0 * ky, x1=self.x1 * kx, y1=self.y1 * ky)


@dataclass(frozen=True)
class View:
    depth: np.ndarray            # metres, at the size the 3D model saw the photo
    focal: float
    cx: float
    cy: float

    def rays(self, uv: np.ndarray) -> np.ndarray:
        return np.stack([(uv[:, 0] - self.cx) / self.focal, (uv[:, 1] - self.cy) / self.focal, np.ones(len(uv))], 1)

    def lift(self, uv: np.ndarray) -> np.ndarray:
        h, w = self.depth.shape
        u, v = np.clip(uv.round().astype(int), 0, [w - 1, h - 1]).T
        return self.rays(uv) * self.depth[v, u][:, None]

    def project(self, X: np.ndarray) -> np.ndarray:
        z = np.where(X[:, 2] > 0.05, X[:, 2], np.nan)
        return np.stack([X[:, 0] / z * self.focal + self.cx, X[:, 1] / z * self.focal + self.cy], 1)


@dataclass(frozen=True)
class Pair:
    a: View
    b: View
    R: np.ndarray                # with t, takes points from camera a to camera b
    t: np.ndarray

    def flipped(self) -> "Pair":
        return Pair(self.b, self.a, self.R.T, -self.R.T @ self.t)

    def carry(self, X: np.ndarray) -> np.ndarray:
        return X @ self.R.T + self.t


def depths_agree(pair: Pair, step: int = 6, slack: float = 0.08) -> tuple[float, float]:
    """(share of a's points that b should see, share of those where b sees a surface at that distance or something in front of it).
    If b looks straight through a surface that a says is there, the placement is wrong."""
    h, w = pair.a.depth.shape
    v, u = np.mgrid[step // 2:h:step, step // 2:w:step]
    X = pair.carry(pair.a.lift(np.stack([u.ravel(), v.ravel()], 1).astype(float)))
    uv = pair.b.project(X)
    ok = np.isfinite(uv).all(1) & (uv >= 0).all(1) & (uv[:, 0] < w - 1) & (uv[:, 1] < h - 1)
    if not ok.any():
        return 0.0, 0.0
    seen = pair.b.depth[uv[ok, 1].round().astype(int), uv[ok, 0].round().astype(int)]
    return float(ok.mean()), float((seen < X[ok, 2] * (1 + slack)).mean())


def colours_agree(pair: Pair, a: np.ndarray, b: np.ndarray, step: int = 6, near: float = 0.2) -> float:
    """Share of the surfaces both photos show that have the same colour in both. Two rooms can have the same window and radiator, but
    rarely the same walls and floor in the same places too. Photos differ in brightness and warmth, so one overall shift per colour is
    allowed. a and b are the photos at the size of the depth maps."""
    h, w = pair.a.depth.shape
    v, u = np.mgrid[step // 2:h:step, step // 2:w:step]
    from_a = np.stack([u.ravel(), v.ravel()], 1).astype(float)
    X = pair.carry(pair.a.lift(from_a))
    uv = pair.b.project(X)
    ok = np.isfinite(uv).all(1) & (uv >= 0).all(1) & (uv[:, 0] < w - 1) & (uv[:, 1] < h - 1)
    x, y = uv[ok].round().astype(int).T
    same = np.abs(pair.b.depth[y, x] / X[ok, 2] - 1) < 0.08
    if same.sum() < 100:
        return 0.0
    tone = lambda image, c, r: np.log(image[r, c].astype(float) + 12)
    p, q = tone(a, *from_a[ok][same].astype(int).T), tone(b, x[same], y[same])
    p, q = p - np.median(p, 0), q - np.median(q, 0)
    return float((np.abs(p - q).max(1) < near).mean())


def surface_around(view: View, box: Box, rng: np.random.Generator, tries: int = 300) -> np.ndarray | None:
    """The box's four corners in 3D, on the wall that the thing is on. Glass and curtains fool the depth map, so the wall just outside the box counts
    as much as the thing itself. A door often has a corner on one side and the floor below it. Then its own flat front is enough, as long as some
    of the wall lies in the same plane. None if there is no clear flat surface, or if it lies like a ceiling or a floor: lamps can look like windows."""
    h, w = view.depth.shape
    pad = 0.3 * max(box.x1 - box.x0, box.y1 - box.y0)
    v, u = np.mgrid[max(0, int(box.y0 - pad)):min(h, int(box.y1 + pad) + 1), max(0, int(box.x0 - pad)):min(w, int(box.x1 + pad) + 1)]
    u, v = u.ravel(), v.ravel()
    ring = (u < box.x0 - 1) | (u > box.x1 + 1) | (v < box.y0 - 1) | (v > box.y1 + 1)
    if ring.sum() < 100 or (~ring).sum() < 60:
        return None
    pick = np.concatenate([rng.choice(np.flatnonzero(part), 1500) for part in (ring, ~ring)])      # as many points from around the thing as from the thing
    outside = np.arange(len(pick)) < 1500
    P = view.lift(np.stack([u[pick], v[pick]], 1).astype(float))
    near, best = 0.02 * np.median(P[outside, 2]), np.zeros(len(P), bool)
    for trio in rng.integers(0, len(P), (tries, 3)):
        n = np.cross(P[trio[1]] - P[trio[0]], P[trio[2]] - P[trio[0]])
        if np.linalg.norm(n) < 1e-6 or abs(n[1]) > UPRIGHT * np.linalg.norm(n):
            continue
        inside = np.abs((P - P[trio[0]]) @ (n / np.linalg.norm(n))) < near
        if inside.sum() > best.sum():
            best = inside
    around, itself = best[outside].mean(), best[~outside].mean()
    if around < 0.4 and not (itself > 0.8 and around > 0.12):
        return None
    middle = P[best].mean(0)
    n = np.linalg.svd(P[best] - middle, full_matrices=False)[2][2]
    rays = view.rays(box.corners())
    along = rays @ n
    if (np.abs(along) < 1e-3).any() or ((middle @ n) / along <= 0.1).any():
        return None
    return rays * ((middle @ n) / along)[:, None]


def overlap(p: Box, q: Box) -> float:
    """Shared area as a part of the smaller box. Forgiving on purpose: a half-hidden window is still the same window."""
    w, h = min(p.x1, q.x1) - max(p.x0, q.x0), min(p.y1, q.y1) - max(p.y0, q.y0)
    return max(0.0, w) * max(0.0, h) / max(1e-9, min((p.x1 - p.x0) * (p.y1 - p.y0), (q.x1 - q.x0) * (q.y1 - q.y0)))


@dataclass(frozen=True)
class Landing:
    """Where a thing from photo a should appear in photo b."""
    visible: str                 # 'yes', 'no' or 'unsure', from expect_visible
    corners: np.ndarray | None   # four corners in b
    metres: tuple[float, float] | None = None      # its width and height on the wall


def surroundings_fit(pair: Pair, box: Box, slack: float = 0.12, step: int = 3) -> float:
    """Take the walls, floor and ceiling right around a thing in photo a. What share of what photo b shows of them is at the distance it should be?
    High means b really looks at that part of the room and nothing big stands in front."""
    h, w = pair.a.depth.shape
    pad = 0.3 * max(box.x1 - box.x0, box.y1 - box.y0)
    v, u = np.mgrid[max(0, int(box.y0 - pad)):min(h, int(box.y1 + pad) + 1):step, max(0, int(box.x0 - pad)):min(w, int(box.x1 + pad) + 1):step]
    u, v = u.ravel(), v.ravel()
    ring = (u < box.x0 - 1) | (u > box.x1 + 1) | (v < box.y0 - 1) | (v > box.y1 + 1)
    X = pair.carry(pair.a.lift(np.stack([u[ring], v[ring]], 1).astype(float)))
    uv = pair.b.project(X)
    inside = np.isfinite(uv).all(1) & (uv >= 0).all(1) & (uv[:, 0] < w - 1) & (uv[:, 1] < h - 1)
    if inside.sum() < 30 or inside.mean() < 0.5:
        return 0.0
    x, y = uv[inside].round().astype(int).T
    return float((np.abs(pair.b.depth[y, x] / X[inside, 2] - 1) < slack).mean())


def landing(pair: Pair, box: Box, rng: np.random.Generator, enough: float = 0.65) -> Landing:
    """The depth map can be fooled by the spot itself: a window painted over with one flat colour can look like a board right in front of the camera.
    So if everything around the spot is at the right distance, the spot counts as in view, whatever its own depth says."""
    quad = surface_around(pair.a, box, rng)
    if quad is None:
        return Landing("unsure", None)
    b = pair.b
    see = lambda depth: expect_visible(quad, pair.R, pair.t, b.focal, b.cx, b.cy, b.depth.shape, depth)
    visible = see(b.depth)
    if visible != "yes" and see(np.full_like(b.depth, np.inf)) == "yes" and surroundings_fit(pair, box) >= enough:
        visible = "yes"
    return Landing(visible, b.project(pair.carry(quad)), (float(np.linalg.norm(quad[1] - quad[0])), float(np.linalg.norm(quad[3] - quad[0]))))
