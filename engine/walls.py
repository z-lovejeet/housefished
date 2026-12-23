"""Which walls does a photo really show? A size is only as good as the walls it was measured between.

Cupboards, shelves and sofas have flat fronts too, and engine.rooms.wall can take one for a wall. So a size is only claimed between surfaces that
pass three more tests:
  1. It runs off the edge of the photo. You stand inside the room, so a side wall always carries on past the picture, towards and behind you.
     The same goes for the floor at the bottom edge and the ceiling at the top.
  2. Almost nothing lies beyond it, except what shows through windows and doors.
  3. A side wall is tall: what we see of it covers a good part of the way from floor to ceiling.
Anything less, and the honest answer is that the photo doesn't show that wall.
"""
from dataclasses import dataclass

import numpy as np

from engine.rooms import frame, normals, points, up_vector

SQUARE_ON = 0.85             # how directly a surface must face along the room's axis (cosine)
CLOSE = 0.03                 # how close to the plane a point must be, as a share of its distance, and at least 3 cm
FEWEST = 0.01                # smallest part of the photo a wall may fill
EDGE = 0.04                  # width of the strip along the photo's edge
ON_EDGE, BEYOND_EDGE = 0.15, 0.12        # of that strip: at least this much is the wall, at most this much lies beyond it
BEYOND = 0.35                # points beyond the wall, compared with points on it
TALL = 1.2                   # metres of height that must be seen of a side wall


@dataclass(frozen=True)
class Walls:
    """Metres from the camera along the room's own axes. None where the photo doesn't show that wall."""
    turn: np.ndarray         # camera axes to room axes, row by row: across, down, into the room
    left: float | None
    right: float | None
    ceiling: float | None
    floor: float | None
    far: float | None
    reach: tuple[float, float] | None = None     # how far left and right the far wall can be seen

    @property
    def width(self) -> float | None:
        return None if self.left is None or self.right is None else self.left + self.right

    @property
    def width_at_least(self) -> float | None:
        """For photos that don't show both side walls: the room is at least as wide as the part of the far wall we can see."""
        if self.reach is None:
            return None
        return sum(max(0.0, seen) if wall is None else wall for wall, seen in zip((self.left, self.right), self.reach))

    @property
    def height(self) -> float | None:
        return None if self.ceiling is None or self.floor is None else self.ceiling + self.floor


def seen_walls(raw: np.ndarray, focal: float, cx: float, cy: float) -> Walls:
    P = points(raw, focal, cx, cy)
    n = normals(P)
    turn, _ = frame(n, up_vector(n))
    if abs(turn[0, 0]) < abs(turn[2, 0]):
        x = turn[2] * np.sign(turn[2, 0])
        turn = np.stack([x, turn[1], np.cross(x, turn[1])])
    Q, N = P[1:-1, 1:-1] @ turn.T, np.abs(n @ turn.T)
    h, w = Q.shape[:2]
    strip_x, strip_y = max(2, round(EDGE * w)), max(2, round(EDGE * h))
    edges = {"left": np.s_[:, :strip_x], "right": np.s_[:, -strip_x:], "ceiling": np.s_[:strip_y], "floor": np.s_[-strip_y:], "far": None}
    found = {name: _outermost(sign * Q[..., axis], N[..., axis] > SQUARE_ON, edges[name], Q[..., 1] if axis == 0 else None)
             for name, axis, sign in (("left", 0, -1), ("right", 0, 1), ("ceiling", 1, -1), ("floor", 1, 1), ("far", 2, 1))}
    reach = None
    if found["far"] is not None:
        on = (N[..., 2] > SQUARE_ON) & (np.abs(Q[..., 2] - found["far"]) < max(0.03, CLOSE * found["far"]))
        reach = tuple(float(x) for x in np.quantile(Q[..., 0][on], [0.01, 0.99]) * [-1, 1])
    return Walls(turn, **found, reach=reach)


def _outermost(out: np.ndarray, facing: np.ndarray, edge, height: np.ndarray | None) -> float | None:
    """The furthest flat surface on one side that passes the tests. `out` is the distance outwards from the camera."""
    flat = out[facing & (out > 0.05)]
    if len(flat) < FEWEST * out.size:
        return None
    # Look for surfaces from the outside in. Steps grow with distance, because far points are less exact.
    steps = np.exp(np.arange(np.log(flat.min()) - 0.05, np.log(flat.max()) + 0.05, 0.01))
    count = np.histogram(flat, steps)[0]
    count = np.convolve(count, np.ones(5), "same")
    peaks = [i for i in range(len(count)) if count[i] >= FEWEST * out.size and count[i] == count[max(0, i - 5):i + 6].max()]
    for i in reversed(peaks):
        at = float(np.median(flat[np.abs(flat / steps[i] - 1) < 0.03]))
        near = max(0.03, CLOSE * at)
        on, beyond = facing & (np.abs(out - at) < near), out > at + 3 * near
        if beyond.sum() > BEYOND * on.sum():
            continue
        if edge is not None and (on[edge].mean() < ON_EDGE or beyond[edge].mean() > BEYOND_EDGE):
            continue
        if height is not None and np.ptp(np.quantile(height[on], [0.03, 0.97])) < TALL:
            continue
        return at
    return None
