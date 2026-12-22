"""Compares two photos of a home and says where they don't agree.

The limits below were chosen on drawn rooms 201 to 212 and committed before rooms 301 to 312 were drawn. Don't tune them on the test rooms.
"""
from dataclasses import dataclass, field

import numpy as np

from engine.agree import Box, colours_agree, depths_agree, landing, matches_that_fit, overlap, stands_out
from engine.see import Shot, match_points, place

FAIR_MATCHES, STRONG_MATCHES, FEWEST_MATCHES = 0.5, 0.8, 40    # matched points that land where the 3D placement says
FAIR_DEPTH, STRONG_DEPTH = 0.9, 0.96                           # surfaces that both photos put at the same distance
FAIR_COLOUR = 0.5                                              # surfaces with the same colour in both photos
SURE = 0.5                                                     # how sure the detector must be that the thing is there at all
SAME = 0.3                                                     # overlap that makes it the same thing in both photos
PLAIN_WALL, NOT_PLAIN = 0.2, 0.6                               # share of a spot that looks different from the wall around it


@dataclass(frozen=True)
class Finding:
    state: str                   # 'agree', 'disagree' or 'cant_tell'
    thing: str
    seen_in_first: bool          # which photo shows it
    box: Box                     # where it is, in pixels of that photo
    spot: np.ndarray | None      # where it should be in the other photo: four corners in its pixels
    why: str


@dataclass(frozen=True)
class Comparison:
    placed: bool                 # False: not enough overlap, so nothing was compared
    numbers: dict
    findings: list[Finding] = field(default_factory=list)

    @property
    def disagreements(self) -> list[Finding]:
        return [f for f in self.findings if f.state == "disagree"]


def compare(first: Shot, second: Shot) -> Comparison:
    pair, matches = place(first, second), match_points(first, second)
    fit = matches_that_fit(pair, matches)
    share = float(fit.mean()) if len(fit) else 0.0
    shared, depth = depths_agree(pair)
    colour = colours_agree(pair, first.small, second.small)
    numbers = {"matches_that_fit": int(fit.sum()), "share_that_fit": round(share, 2), "overlap": round(shared, 2), "depth": round(depth, 2), "colour": round(colour, 2)}
    fair = fit.sum() >= FEWEST_MATCHES and share >= FAIR_MATCHES and depth >= FAIR_DEPTH and colour >= FAIR_COLOUR
    if not fair or (share < STRONG_MATCHES and depth < STRONG_DEPTH):
        return Comparison(False, numbers)
    findings = [check(way, here, there, box, here is first)
                for way, here, there in ((pair, first, second), (pair.flipped(), second, first)) for box in here.things if box.score >= SURE]
    return Comparison(True, numbers, [f for f in findings if f])


def check(pair, here: Shot, there: Shot, box: Box, seen_in_first: bool) -> Finding | None:
    """Is the thing that one photo shows also in the other? None if the other photo doesn't show that part of the room."""
    size = np.array(here.small.shape[1::-1]) / np.array(here.image.shape[1::-1])
    land = landing(pair, box.scaled(*size), np.random.default_rng(0))
    if land.visible == "no":
        return None
    spot = land.corners / size if land.corners is not None and np.isfinite(land.corners).all() else None
    found = lambda state, why: Finding(state, box.thing, seen_in_first, box, spot, why)
    if land.visible == "unsure" or spot is None:
        return found("cant_tell", "partly hidden, at the edge of the photo, or too small")
    expected = Box(box.thing, 1, *spot.min(0), *spot.max(0))
    if any(o.thing == box.thing and overlap(expected, o) >= SAME for o in there.things):
        return found("agree", "both photos show it")
    if stands_out(here.image, box.corners()) < NOT_PLAIN:
        return found("cant_tell", "hard to see even in the photo that shows it")
    if stands_out(there.image, spot) > PLAIN_WALL:
        return found("cant_tell", "something else is there, not plain wall")
    return found("disagree", "the other photo shows plain wall there")
