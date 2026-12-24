"""Simulated furnished rooms with known sizes, used to test the geometry. Units: metres, camera axes x right, y down, z forward."""
from dataclasses import dataclass

import numpy as np
from scipy.ndimage import gaussian_filter

IMAGE = (378, 504)  # height, width: the size the depth model sees for a 4:3 photo


@dataclass(frozen=True)
class SimPhoto:
    raw: np.ndarray        # what a perfect DA3METRIC would output, times any size error given
    depth: np.ndarray      # true depth in metres
    focal: float           # true focal length in pixels
    fov: float             # true width of the view in degrees
    width: float           # true size of the room across the picture
    length: float          # true size of the room into the picture
    height: float          # true ceiling height


def _cast(origin: np.ndarray, rays: np.ndarray, room: np.ndarray, boxes: list[np.ndarray]) -> np.ndarray:
    """Distance along each ray to the first surface: the room from inside, or a furniture box from outside."""
    with np.errstate(divide="ignore", invalid="ignore"):
        t0, t1 = (room[0] - origin) / rays, (room[1] - origin) / rays
        hit = np.nanmin(np.maximum(t0, t1), axis=-1)
        for box in boxes:
            a, b = (box[0] - origin) / rays, (box[1] - origin) / rays
            near, far = np.nanmax(np.minimum(a, b), axis=-1), np.nanmin(np.maximum(a, b), axis=-1)
            hit = np.where((near < far) & (near > 0.05) & (near < hit), near, hit)
    return hit


def smooth_noise(rng: np.random.Generator, amount: float, blur: float = 40) -> np.ndarray:
    """Slow, wavy error across the picture: real depth models bend walls rather than sprinkling pixel noise."""
    n = gaussian_filter(rng.normal(size=IMAGE), blur)
    return amount * n / n.std()


def make_photo(rng: np.random.Generator, corner: bool, size_error: float = 0.08, fov: float | None = None,
               pixel_noise: float = 0.0, wave: float = 0.0, doorway: bool = False, window: bool = False) -> SimPhoto:
    """One photo of a random room. World axes: x across, y down with the floor at 0, z along the room.
    With `doorway` it is taken from the door, the way small rooms usually are, so the door frame covers a part of the picture.
    With `window` the right wall has a big window in a niche 30 cm deep."""
    width, length, height = rng.uniform(2.4, 5.5), rng.uniform(2.4, 5.5), rng.uniform(2.3, 2.9)
    room = np.array([[0, -height, 0], [width, 0, length]])
    boxes = []
    for _ in range(rng.integers(2, 6)):
        size = np.array([rng.uniform(0.4, 1.6), rng.uniform(0.4, 1.9), rng.uniform(0.35, 1.0)])
        x = rng.choice([0.0, width - size[0], rng.uniform(0, max(width - size[0], 0.01))])
        z = rng.uniform(0.35 * length, max(length - size[2], 0.36 * length))
        boxes.append(np.array([[x, -size[1], z], [x + size[0], 0, z + size[2]]]))
    eye = -rng.uniform(1.2, 1.6)
    if corner:
        origin = np.array([rng.uniform(0.2, 0.5), eye, rng.uniform(0.2, 0.5)])
        yaw = np.arctan2(width, length) + np.radians(rng.uniform(-8, 8))
    else:
        origin = np.array([width * rng.uniform(0.35, 0.65), eye, rng.uniform(0.15, 0.5)])
        yaw = np.radians(rng.uniform(-6, 6))
    boxes = [b for b in boxes if not np.all((origin > b[0] - 0.3) & (origin < b[1] + 0.3))]
    pitch, roll = np.radians(rng.uniform(-6, 6)), np.radians(rng.uniform(-2, 2))
    if doorway:
        door = rng.choice([rng.uniform(0.05, 0.3), rng.uniform(0.05, 0.3) - 1.1, 0.5]) * np.array([1.0, 1.0])      # near the left corner, near the right one, or in the middle
        left = door[0] if 0 < door[0] < 0.5 else width + door[0] if door[0] < 0 else width / 2 - 0.4
        right, thick = left + 0.8, rng.uniform(0.1, 0.25)
        boxes = [b for b in boxes if b[0][2] > 1]
        boxes += [np.array([[-9, -height, -thick], [left, 0, 0]]), np.array([[right, -height, -thick], [width + 9, 0, 0]]), np.array([[left, -height, -thick], [right, -2.0, 0]])]
        origin = np.array([rng.uniform(left + 0.25, right - 0.25), eye, -rng.uniform(0.02, 0.35)])
        yaw = np.arctan2(width / 2 - origin[0], 0.7 * length) * rng.uniform(0.5, 1.1)
    fov = rng.uniform(62, 102) if fov is None else fov
    h, w = IMAGE
    focal = w / 2 / np.tan(np.radians(fov) / 2)
    v, u = np.mgrid[0:h, 0:w].astype(float)
    rays = np.stack([(u - w / 2) / focal, (v - h / 2) / focal, np.ones(IMAGE)], -1)
    cy, sy, cp, sp, cr, sr = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch), np.cos(roll), np.sin(roll)
    turn = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
    turn = turn @ np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
    rays = rays @ turn.T
    depth = _cast(origin, rays, room, boxes)  # rays have z = 1 before they are turned, so distance along the ray is depth
    if window:
        niche = np.array([[width - 1e-6, -2.1, 0.3 * length], [width + 0.3, -0.1, 0.75 * length]])
        hit = origin + rays * depth[..., None]
        through = np.all((hit >= niche[0]) & (hit <= niche[1]), -1)
        with np.errstate(divide="ignore", invalid="ignore"):
            back = np.nanmin(np.maximum((niche[0] - origin) / rays, (niche[1] - origin) / rays), -1)
        depth = np.where(through, back, depth)
    raw = depth * 300 / focal * np.exp(rng.normal(0, size_error))
    raw = raw * (1 + rng.normal(0, pixel_noise, IMAGE) if pixel_noise else 1) * (1 + smooth_noise(rng, wave) if wave else 1)
    across, into = (width, length) if abs(cy) >= abs(sy) else (length, width)
    return SimPhoto(raw, depth, focal, fov, across, into, height)
