"""Is the same thing in both photos? Looks at one spot straight on in each photo, and compares the two pictures. No model needed.

Once both photos are placed in one room, the four corners of a window in photo 1 have a known place in photo 2. Straightening both spots gives two
flat pictures of the same piece of wall. If the window is still there, the first picture can be found in the second one. If it isn't, it can't be
found, and hardly any edges are left.
"""
import cv2
import numpy as np

LONGEST = 96                 # pixels of the straightened picture
AROUND = 1.5                 # how much more of photo 2 is searched, because the placement can be a little off
SCALES = (0.8, 0.88, 0.94, 1.0, 1.06, 1.14, 1.25)


def picture_size(corners: np.ndarray) -> tuple[int, int]:
    """Width and height for a spot, from its corners in the photo that shows it (top left, top right, bottom right, bottom left)."""
    side = lambda i, j: np.linalg.norm(corners[i] - corners[j])
    w, h = side(0, 1) + side(3, 2), side(0, 3) + side(1, 2)
    k = LONGEST / max(w, h)
    return max(24, round(w * k)), max(24, round(h * k))


def straighten(photo: np.ndarray, corners: np.ndarray, size: tuple[int, int], grow: float = 1.0) -> tuple[np.ndarray, float]:
    """(the spot seen straight on, how much of it is inside the photo)"""
    corners = (corners.mean(0) + (corners - corners.mean(0)) * grow).astype(np.float32)
    w, h = size
    target = np.array([[0, 0], [w, 0], [w, h], [0, h]], np.float32)
    turn = cv2.getPerspectiveTransform(corners, target)
    shrink = np.sqrt(cv2.contourArea(corners) / (w * h))
    smooth = cv2.GaussianBlur(photo, (0, 0), 0.45 * shrink) if shrink > 1.2 else photo       # otherwise fine patterns turn into noise
    flat = cv2.warpPerspective(smooth, turn, size, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    inside = cv2.warpPerspective(np.ones(photo.shape[:2], np.uint8), turn, size, flags=cv2.INTER_NEAREST)
    return flat, float(inside.mean())


def _light(picture: np.ndarray) -> np.ndarray:
    return cv2.GaussianBlur(np.log(cv2.cvtColor(picture, cv2.COLOR_RGB2GRAY).astype(np.float32) + 12), (0, 0), 1.0)


def busy(picture: np.ndarray) -> float:
    """How strong its edges are. Painted wall is close to 0. It doesn't depend on how bright the photo is."""
    light = _light(picture)
    return float(np.hypot(cv2.Sobel(light, cv2.CV_32F, 1, 0, scale=0.125), cv2.Sobel(light, cv2.CV_32F, 0, 1, scale=0.125)).mean() * 100)


def _edges(picture: np.ndarray) -> np.ndarray:
    light = _light(picture)
    light = light - cv2.GaussianBlur(light, (0, 0), 10)                             # shade across a wall isn't a pattern
    return light


def find_in(thing: np.ndarray, region: np.ndarray) -> float:
    """How well the first picture can be found anywhere in the second one, 0 to 1. A little bigger or smaller is allowed."""
    best, look = 0.0, _edges(region)
    for scale in SCALES:
        w, h = round(thing.shape[1] * scale), round(thing.shape[0] * scale)
        if w > region.shape[1] or h > region.shape[0]:
            continue
        found = cv2.matchTemplate(look, _edges(cv2.resize(thing, (w, h), interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR)), cv2.TM_CCOEFF_NORMED)
        best = max(best, float(np.nan_to_num(found, posinf=0, neginf=0).max()))
    return best


def compare_spot(here: np.ndarray, corners_here: np.ndarray, there: np.ndarray, corners_there: np.ndarray) -> tuple[float, float, float]:
    """(how well the thing is found in the other photo, how busy the spot is in the photo that shows it, how busy it is in the other one)"""
    w, h = size = picture_size(corners_here)
    mine, _ = straighten(here, corners_here, size)
    wide = (round(w * AROUND), round(h * AROUND))
    return find_in(mine, straighten(there, corners_there, wide, AROUND)[0]), busy(mine), busy(straighten(there, corners_there, size)[0])
