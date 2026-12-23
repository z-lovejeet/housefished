"""Compares two photos of a home and says where they don't agree.

A disagreement needs all of this: both photos can be placed in one room, one photo clearly shows a window, door or fireplace, the spot is in plain
view in the other photo, and hardly any edges are left there. Then either another built-in thing must match, or plenty of small details right around
the spot. The limits were chosen on practice rooms, real and drawn (eval/practice_things.py). Don't tune them on test rooms.
"""
from dataclasses import dataclass, field, replace

import cv2
import numpy as np

from engine.agree import Box, landing, overlap
from engine.look import compare_spot
from engine.place import Evidence, matching_near
from engine.see import Shot, find_things, kept, place

SURE, MAYBE, CLOSER = 0.5, 0.35, 0.35                          # how sure the detector must be that a thing is there. "Maybe" needs a close-up that says so too
SAME = 0.3                                                     # overlap that makes it the same thing in both photos
CLEAR = 1.0                                                    # how strong a thing's own edges must be to tell it from a wall
GONE, STILL = 0.3, 0.5                                         # share of those edges left in the other photo: at most this if it's gone, at least this if it's there
ALIKE, TOO_ALIKE = 0.6, 0.8                                    # how well its picture is found there: needed to call it the same thing, and too much to call it gone
NEARBY = 5                                                     # details right around the spot that must match, if no other built-in thing does
WORTH_AN_ALARM = ("window", "door", "fireplace")               # a pale radiator can blend into a pale wall, so it never raises one


@dataclass(frozen=True)
class Finding:
    state: str                   # 'agree', 'disagree' or 'cant_tell'
    thing: str
    seen_in_first: bool          # which photo shows it
    box: Box                     # where it is, in pixels of that photo
    spot: np.ndarray | None      # where it should be in the other photo: four corners in its pixels
    why: str
    metres: tuple[float, float] | None = None      # its width and height on the wall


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
            if box.score >= SURE or box.score >= MAYBE and close_up(here.image, box) >= CLOSER:
                findings.append(check(way, here, there, box, here is first))
    findings = [f for f in findings if f]
    if not any(f.state == "agree" for f in findings):
        findings = [f if f.state != "disagree" or same_place(pair, first, second, f) else replace(f, state="cant_tell", why="too little around it matches to be sure it's the same place") for f in findings]
    return Comparison(True, evidence, findings)


def same_place(pair, first: Shot, second: Shot, finding: Finding) -> bool:
    """A room looks much the same in both directions. So when no other built-in thing matches, other details right around the spot must."""
    way, here, there = (pair, first, second) if finding.seen_in_first else (pair.flipped(), second, first)
    size = np.array(here.small.shape[1::-1]) / np.array(here.image.shape[1::-1])
    return matching_near(way, here.details, there.details, finding.box.scaled(*size)) >= NEARBY


def check(pair, here: Shot, there: Shot, box: Box, seen_in_first: bool) -> Finding | None:
    """Is the thing that one photo shows also in the other? None if the other photo doesn't show that part of the room."""
    size = np.array(here.small.shape[1::-1]) / np.array(here.image.shape[1::-1])
    land = landing(pair, box.scaled(*size), np.random.default_rng(0))
    if land.visible == "no":
        return None
    spot = land.corners / size if land.corners is not None and np.isfinite(land.corners).all() else None
    found = lambda state, why: Finding(state, box.thing, seen_in_first, box, spot, why, land.metres)
    if land.visible == "unsure" or spot is None:
        return found("cant_tell", "partly hidden, at the edge of the photo, or too small")
    expected = Box(box.thing, 1, *spot.min(0), *spot.max(0))
    in_place = [o for o in there.things if overlap(expected, o) >= SAME]
    twin = max((o.score for o in in_place if o.thing == box.thing), default=0.0)
    alike, edges_here, edges_there = compare_spot(here.image, box.corners(), there.image, spot)
    left = edges_there / max(edges_here, 1e-6)
    if twin >= SURE or twin and left >= STILL and alike >= ALIKE:
        return found("agree", "both photos show it")
    if left > GONE or alike > TOO_ALIKE or any(o.score >= SURE for o in in_place):
        return found("cant_tell", "something is there, but not clearly the same thing")
    if box.thing not in WORTH_AN_ALARM or edges_here < CLEAR:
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
    return max((o.score for o in kept(f"closeup-{spot.thing}", [crop], lambda: find_things(crop, 0.2, (spot.thing,))) if overlap(moved, o) >= SAME), default=0.0)
