"""Compares two photos of a home and says where they don't agree.

The limits below were chosen on drawn rooms 201 to 212, 301 to 312 and 401 to 412, and committed before rooms 501 to 512 were scored.
Don't tune them on test rooms.
"""
from dataclasses import dataclass, field, replace

import cv2
import numpy as np

from engine.agree import Box, landing, overlap, stands_out, surface_around
from engine.place import Evidence, matching_on_wall
from engine.see import Shot, find_things, place

SURE, MAYBE = 0.5, 0.35                                        # how sure the detector must be that a thing is there. "Maybe" needs a close-up that is sure
SAME = 0.3                                                     # overlap that makes it the same thing in both photos
PLAIN_WALL, NOT_PLAIN = 0.2, 0.6                               # share of a spot that looks different from the wall around it
ON_THE_WALL = 10                                               # details on the same wall that must match, if no other built-in thing does
WORTH_AN_ALARM = ("window", "door", "fireplace")               # a pale radiator can blend into a pale wall, so it never raises one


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
    evidence: Evidence
    findings: list[Finding] = field(default_factory=list)

    @property
    def disagreements(self) -> list[Finding]:
        return [f for f in self.findings if f.state == "disagree"]


def compare(first: Shot, second: Shot) -> Comparison:
    pair, evidence = place(first, second)
    if pair is None:
        return Comparison(False, evidence)
    findings = []
    for way, here, there in ((pair, first, second), (pair.flipped(), second, first)):
        for box in here.things:
            if box.score >= SURE or box.score >= MAYBE and close_up(here.image, box) >= SURE:
                findings.append(check(way, here, there, box, here is first))
    findings = [f for f in findings if f]
    if not any(f.state == "agree" for f in findings):
        findings = [f if f.state != "disagree" or same_wall(pair, first, second, f) else replace(f, state="cant_tell", why="nothing else on that wall shows it's the same wall") for f in findings]
    return Comparison(True, evidence, findings)


def same_wall(pair, first: Shot, second: Shot, finding: Finding) -> bool:
    """A room looks much the same in both directions. So when no other built-in thing matches, other details on that very wall must."""
    way, here, there = (pair, first, second) if finding.seen_in_first else (pair.flipped(), second, first)
    size = np.array(here.small.shape[1::-1]) / np.array(here.image.shape[1::-1])
    corners = surface_around(way.a, finding.box.scaled(*size), np.random.default_rng(0))
    return corners is not None and matching_on_wall(way, here.details, there.details, corners) >= ON_THE_WALL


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
    twins = [o.score for o in there.things if o.thing == box.thing and overlap(expected, o) >= SAME]
    plain = stands_out(there.image, spot) <= PLAIN_WALL
    if twins and (max(twins) >= SURE or not plain):
        return found("agree", "both photos show it")
    if not plain:
        return found("cant_tell", "something else is there, not plain wall")
    if box.thing not in WORTH_AN_ALARM or stands_out(here.image, box.corners()) < NOT_PLAIN:
        return found("cant_tell", "hard to tell apart from the wall")
    if close_up(there.image, expected) >= SURE:
        return found("cant_tell", "a closer look suggests it is there")
    return found("disagree", "the other photo shows plain wall there")


def close_up(photo: np.ndarray, spot: Box) -> float:
    """Looks again at just that part of the photo, enlarged. Returns how sure the detector is that the thing is there."""
    h, w = photo.shape[:2]
    pad_x, pad_y = (spot.x1 - spot.x0) / 2, (spot.y1 - spot.y0) / 2
    x0, y0 = int(max(0, spot.x0 - pad_x)), int(max(0, spot.y0 - pad_y))
    crop = photo[y0:int(min(h, spot.y1 + pad_y)), x0:int(min(w, spot.x1 + pad_x))]
    if min(crop.shape[:2]) < 24:
        return 1.0                                             # too small to look at, so don't rule it out
    k = 640 / max(crop.shape[:2])
    crop = cv2.resize(crop, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
    moved = Box(spot.thing, 1, (spot.x0 - x0) * k, (spot.y0 - y0) * k, (spot.x1 - x0) * k, (spot.y1 - y0) * k)
    return max((o.score for o in find_things(crop, 0.2, (spot.thing,)) if overlap(moved, o) >= SAME), default=0.0)
