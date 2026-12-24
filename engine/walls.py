"""Which walls does a photo really show? A size is only as good as the walls it was measured between.

Cupboards, shelves and sofas have flat fronts too, and engine.rooms.wall can take one for a wall. So a size is only claimed between surfaces that
pass three more tests:
  1. It runs off the edge of the photo. You stand inside the room, so a side wall always carries on past the picture, towards and behind you.
     The same goes for the floor at the bottom edge and the ceiling at the top. Something may stand in front of that end of the wall: the frame
     of the door you are photographing from, or a chair.
  2. Almost nothing lies beyond it, except what shows through windows and doors. Those have wall on both sides.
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
ON_EDGE, BEYOND_EDGE = 0.15, 0.12        # of that strip: at least this much is the wall, at most this much (or a fifth of the wall) lies beyond it
BEYOND = 0.35                # points beyond the wall, compared with points on it
TALL = 1.2                   # metres of height that must be seen of a side wall
SPAN = (0.03, 0.97)          # heights and lengths are measured between these shares, so stray points don't count
BOTH_SIDES = 3               # this many points of wall on either side make a gap in it a window or a door
NICHE = 0.6                  # metres: windows sit up to this deep in the wall. So a surface that is framed by one a little nearer isn't the wall itself
# Small rooms are photographed from the doorway. Then the door frame and a bit of hallway cover the edges of the picture. Metres:
DOORWAY = 1.0                # only what is nearer than this can be the doorway you stand in
BESIDE = 0.3                 # what is much further out than a wall can't be the doorway beside it
DOOR, LONG = 0.8, 0.4        # a flat thing closer than a door is wide, and shorter than this, is the side or top of the door frame
# Other things in front of the end of a wall:
BEGINS = 0.05                # they are nearer than all but this share of the wall
OTHER_WALL = 0.3             # but if more of the photo's edge than this faces the same way as the wall, they are a wall themselves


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
    found = {}
    # Each side is turned so that its edge of the photo is the first column. Then all four can be treated alike.
    for name, axis, sign, turned, strip in (("left", 0, -1, lambda a: a, strip_x), ("right", 0, 1, lambda a: a[:, ::-1], strip_x),
                                            ("ceiling", 1, -1, lambda a: a.T, strip_y), ("floor", 1, 1, lambda a: a[::-1].T, strip_y), ("far", 2, 1, lambda a: a, 0)):
        found[name] = _outermost(turned(sign * Q[..., axis]), turned(N[..., axis] > SQUARE_ON), turned(Q[..., 2]), strip, turned(Q[..., 1]) if axis == 0 else None)
    reach = None
    if found["far"] is not None:
        on = (N[..., 2] > SQUARE_ON) & (np.abs(Q[..., 2] - found["far"]) < max(0.03, CLOSE * found["far"]))
        reach = tuple(float(x) for x in np.quantile(Q[..., 0][on], [0.01, 0.99]) * [-1, 1])
    return Walls(turn, **found, reach=reach)


def _openings(on: np.ndarray) -> np.ndarray:
    """Windows, doors and niches: places that have the wall on both sides, or above and below."""
    out = np.zeros_like(on)
    for axis in (0, 1):
        seen = np.cumsum(on, axis=axis)
        out |= (seen >= BOTH_SIDES) & (seen.take([-1], axis=axis) - seen >= BOTH_SIDES)
    return out


def _reaches_edge(on: np.ndarray, beyond: np.ndarray, out: np.ndarray, facing: np.ndarray, into: np.ndarray, at: float, strip: int) -> bool:
    """Does the wall run off the photo's edge, with almost nothing beyond it? If not, look again without the doorway you may be standing in, and then
    without whatever stands in front of the end of the wall."""
    column = np.arange(out.shape[1])
    covered = 0.0 if (facing & ~on)[:, :strip].mean() > OTHER_WALL else float(np.quantile(into[on], BEGINS))
    for nearer, beside in ((0.0, 0.0), (DOORWAY, BESIDE), (covered, 0.0)):
        skipped = np.logical_and.accumulate(into < nearer, axis=1)
        first = skipped.sum(1)[:, None]
        edge = (column >= first) & (column < first + strip)
        wall, more = on & ~skipped, beyond & ~(skipped & (out < at + beside))
        if not wall.any() or wall[edge].mean() < ON_EDGE or more.sum() > BEYOND * wall.sum():
            continue
        if max(more[edge].mean(), more[:, :strip].mean()) > max(BEYOND_EDGE, wall[edge].mean() / 5):
            continue
        if at >= DOOR or np.ptp(np.quantile(into[wall], SPAN)) >= LONG:
            return True
    return False


def _outermost(out: np.ndarray, facing: np.ndarray, into: np.ndarray, strip: int, height: np.ndarray | None) -> float | None:
    """The furthest flat surface on one side that passes the tests. `out` is the distance outwards from the camera, `into` the distance into the room."""
    flat = out[facing & (out > 0.05)]
    if len(flat) < FEWEST * out.size:
        return None
    # Look for surfaces from the outside in. Steps grow with distance, because far points are less exact.
    steps = np.exp(np.arange(np.log(flat.min()) - 0.05, np.log(flat.max()) + 0.05, 0.01))
    count = np.histogram(flat, steps)[0]
    count = np.convolve(count, np.ones(5), "same")
    peaks = [i for i in range(len(count)) if count[i] >= FEWEST * out.size and count[i] == count[max(0, i - 5):i + 6].max()]
    surfaces = []
    for i in reversed(peaks):
        at = float(np.median(flat[np.abs(flat / steps[i] - 1) < 0.03]))
        near = max(0.03, CLOSE * at)
        on = facing & (np.abs(out - at) < near)
        if on.any():                     # if not, it fell between two surfaces
            surfaces.append((at, near, on))
    for k, (at, near, on) in enumerate(surfaces):
        # The glass of a window, deep in a side wall, isn't that wall.
        frames = (_openings(other) for nearer, _, other in surfaces[k + 1:] if at - NICHE < nearer < at - 3 * near and other.sum() >= on.sum() / 2)
        if height is not None and any((frame & on).sum() >= on.sum() / 2 for frame in frames):
            continue
        beyond = (out > at + 3 * near) & ~_openings(on)
        if not (_reaches_edge(on, beyond, out, facing, into, at, strip) if strip else beyond.sum() <= BEYOND * on.sum()):
            continue
        if height is not None and np.ptp(np.quantile(height[on], SPAN)) < TALL:
            continue
        return at
    return None
