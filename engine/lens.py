"""Which lens was the photo taken with? Rooms are square: the floor is square to the walls, and the walls are square to each other. Through the wrong
lens the 3D room looks skewed, so the right lens is the one that makes everything square again.

Lenses are given in millimetres on 35 mm film, the way phones print them: about 26 is a phone's normal camera, 13 its "0.5x" camera.
The limits were set on practice pictures (Poly Haven, and MuSHRoom's practice rooms). The browser does the same: lib/measure/lens.ts.
"""
from dataclasses import dataclass

import numpy as np

from engine.rooms import FILM_DIAGONAL_MM, frame, points, up_vector

MILLIMETRES = np.exp(np.arange(np.log(10), np.log(46), 0.03))
SQUARE = 9.0                 # degrees: a surface this far off square counts for 0.6, twice as far for 0.14
SMALLEST = 0.02              # a direction counts if at least this share of the photo faces it
USUAL, SPREAD = 20.0, 0.45   # room photos are mostly taken with 13 to 31 mm. This only decides when the room itself says little
STRICT = 0.01                # how much worse the room may fit before a lens becomes unlikely
SURE = 0.04                  # the best lens must fit this much better than the most extreme ones. Below that the photo doesn't tell,
GUESS = 22.0                 # and we take a lens between a phone's two cameras


@dataclass(frozen=True)
class Lens:
    millimetres: float
    focal: float             # in pixels of the depth map
    trust: float

    @property
    def sure(self) -> bool:
        return self.trust >= SURE

    @staticmethod
    def of(millimetres: float, raw: np.ndarray) -> "Lens":
        """A lens we simply assume."""
        return Lens(millimetres, millimetres * float(np.hypot(*raw.shape)) / FILM_DIAGONAL_MM, 0.0)


def read_lens(raw: np.ndarray, step: int = 3) -> Lens:
    h, w = raw.shape
    pixels = np.hypot(h, w) / FILM_DIAGONAL_MM
    P = points(raw, 1.0, w / 2, h / 2)
    base = np.cross(P[1:-1, 2:] - P[1:-1, :-2], P[2:, 1:-1] - P[:-2, 1:-1])[::step, ::step]
    fits = []
    for mm in MILLIMETRES:
        n = base * [mm * pixels, mm * pixels, 1.0]
        n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-300
        turn, _ = frame(n, up_vector(n))
        fits.append(_squareness(np.abs(n.reshape(-1, 3) @ turn.T)))
    fits, logs = np.array(fits), np.log(MILLIMETRES)
    likely = fits / STRICT - (logs - np.log(USUAL)) ** 2 / (2 * SPREAD ** 2)
    share, trust = np.exp(likely - likely.max()), float(fits.max() - max(fits[0], fits[-1]))
    mm = float(np.exp((share * logs).sum() / share.sum())) if trust >= SURE else GUESS
    return Lens(mm, mm * float(pixels), trust)


def _squareness(facing: np.ndarray) -> float:
    """How squarely the surfaces face along the room's three axes, 0 to 1. Floor and ceiling, side walls, and far wall count by the root of their size, so a
    side wall that fills a thin strip of the photo still has a say."""
    axis = facing.argmax(1)
    off = np.degrees(np.arccos(np.minimum(facing.max(1), 1)))
    close = np.exp(-(off / SQUARE) ** 2 / 2)
    share = np.bincount(axis, minlength=3) / len(axis)
    fit = np.bincount(axis, weights=close, minlength=3) / np.maximum(1, share * len(axis))
    weight = np.sqrt(share) * (share > SMALLEST)
    return float((fit * weight).sum() / weight.sum())
