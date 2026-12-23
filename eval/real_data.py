"""Real rooms that other people measured, so nobody has to use a tape.

MuSHRoom (Tampere University, CC BY 4.0): ten rooms filmed with an iPhone 12 Pro Max and with a wide Kinect camera. Every photo comes with
its true depth, lens and position, and every room was also measured with a Faro laser scanner. https://github.com/TUTvision/MuSHRoom
iBims-1 (Technical University of Munich, CC BY 4.0): 100 photos of indoor places with laser-scanner depth. https://mediatum.ub.tum.de/1455541

Neither is on the list of collections that Depth Anything 3 says it was trained on.

The true width of the room in a photo is measured from its true depth, by the same definition HouseFished uses: from one side wall to the other.
"""
import json
from dataclasses import dataclass
from functools import cached_property
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from engine.agree import Pair, View
from engine.depth import ROOT, to_model_size
from engine.rooms import layout

DATA = ROOT / "data"
# Length, width and height of each MuSHRoom room in metres, from the laser scans, as published in table 1 of the paper.
PUBLISHED = {"coffee_room": (6.3, 5.0, 3.1), "computer": (9.6, 6.1, 2.5), "classroom": (8.9, 7.2, 2.8), "honka": (6.1, 3.9, 2.3), "koivu": (10.0, 8.0, 2.5),
             "vr_room": (5.1, 4.4, 2.8), "kokko": (6.7, 6.0, 2.5), "sauna": (9.9, 6.5, 2.4), "activity": (12.0, 9.0, 2.5), "olohuone": (19.0, 6.4, 3.0)}
FURTHEST = {"iphone": 6.0, "kinect": 8.0, "dslr": 50.0}      # metres. Beyond this the sensor's own depth can't be trusted
LEVEL = np.cos(np.radians(15))


@dataclass(frozen=True)
class RealPhoto:
    """A photo of a real room with everything we need to check ourselves."""
    room: str
    device: str                  # iphone, kinect or dslr
    name: str
    image_path: Path
    depth_path: Path
    depth_unit: float            # metres for one step in the depth file
    lens: tuple[float, float, float, float]      # focal length x and y, and the centre, in pixels of the photo
    pose: np.ndarray | None = None               # camera to world, camera axes x right, y down, z forward

    @cached_property
    def image(self) -> np.ndarray:
        with Image.open(self.image_path) as im:
            return np.asarray(im.convert("RGB"))

    @cached_property
    def truth(self) -> View:
        """True depth in metres at the size the depth model works at. Places the sensor can't measure are 0."""
        full = cv2.imread(str(self.depth_path), cv2.IMREAD_UNCHANGED).astype(float) * self.depth_unit
        h, w = full.shape[:2]
        shape = to_model_size(np.zeros((h, w, 3), np.uint8)).shape
        v, u = ((np.arange(n) + 0.5) * m / n for n, m in zip(shape[:2], (h, w)))
        small = full[np.ix_(v.astype(int), u.astype(int))]
        small = np.where(small <= FURTHEST[self.device], small, 0)
        k, (fx, fy, cx, cy) = shape[1] / w, self.lens
        return View(small, float(np.sqrt(fx * fy)) * k, cx * k, cy * k)

    @cached_property
    def walls(self) -> dict | None:
        """The walls in the true depth, in room axes. None if the camera was tilted more than 15 degrees or too little of the depth is known."""
        t = self.truth
        if (t.depth > 0).mean() < 0.7:
            return None
        filled = np.where(t.depth > 0, t.depth, np.nan)
        turn, _, walls, _ = _layout_with_holes(filled * 300 / t.focal, t.focal, t.cx, t.cy)
        return walls if turn is not None and turn[1, 1] >= LEVEL else None

    @property
    def width(self) -> float | None:
        """True distance between the two side walls, if the photo shows both."""
        return _span(self.walls, "x")

    @property
    def ceiling(self) -> float | None:
        return _span(self.walls, "height")

    @property
    def lens_degrees(self) -> float:
        return float(np.degrees(2 * np.arctan(self.truth.depth.shape[1] / 2 / self.truth.focal)))


def _span(walls: dict | None, name: str) -> float | None:
    return None if not walls or None in walls[name] else walls[name][1] - walls[name][0]


def _layout_with_holes(raw: np.ndarray, focal: float, cx: float, cy: float):
    """engine.rooms.layout, for depth maps with holes. Holes are filled with the nearest reading so the arithmetic works, then the walls found
    are the ones with real readings, because a filled hole makes no flat surface of its own."""
    holes = ~np.isfinite(raw)
    if holes.all():
        return None, 0, {}, None
    if holes.any():
        _, labels = cv2.distanceTransformWithLabels(holes.astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
        values = np.zeros(labels.max() + 1)
        values[labels[~holes]] = raw[~holes]
        raw = np.where(holes, values[labels], raw)
    return layout(raw, focal, cx, cy)


def between(a: RealPhoto, b: RealPhoto) -> Pair:
    """The true placement of two photos of the same capture."""
    move = np.linalg.inv(b.pose) @ a.pose
    return Pair(a.truth, b.truth, move[:3, :3], move[:3, 3])


def mushroom(device: str) -> list[RealPhoto]:
    """Every photo of one device, room by room, in the order it was filmed. Only the long walk through each room."""
    photos = []
    for file in sorted((DATA / "mushroom").glob(f"**/{device}/long_capture/transformations.json")):
        folder, room = file.parent, file.parents[2].name
        info = json.loads(file.read_text())
        for frame in sorted(info["frames"], key=lambda f: f["file_path"]):
            get = lambda key: float(frame.get(key, info.get(key)))
            stem = Path(frame["file_path"]).stem
            image = next(iter(sorted((folder / "images").glob(f"{stem}.*"))), None)
            depth = folder / "depth" / Path(frame.get("depth_file_path", f"{stem}.png")).name
            if image is None or not depth.exists():
                continue
            pose = np.array(frame["transform_matrix"], float) @ np.diag([1, -1, -1, 1])       # stored with y up and z backwards
            photos.append(RealPhoto(room, device, stem, image, depth, 0.001, (get("fl_x"), get("fl_y"), get("cx"), get("cy")), pose))
    return photos


def ibims() -> list[RealPhoto]:
    photos = []
    for image in sorted((DATA / "ibims").glob("**/rgb/*.png")):
        numbers = [float(x) for x in (image.parents[1] / "calib" / f"{image.stem}.txt").read_text().replace(",", " ").split()]
        lens = tuple(numbers) if len(numbers) == 4 else (numbers[0], numbers[4], max(numbers[2], numbers[6]), max(numbers[5], numbers[7]))
        photos.append(RealPhoto(image.stem, "dslr", image.stem, image, image.parents[1] / "depth" / image.name, 50 / 65535, lens))
    return photos


def confirmed(photo: RealPhoto, within: float = 0.05) -> bool:
    """Is the width we call true within 5% of a size the laser scanner gave for that room? Rooms with alcoves can fail this."""
    return photo.width is not None and any(abs(photo.width / size - 1) <= within for size in PUBLISHED.get(photo.room, ())[:2])


def spread_out(photos: list[RealPhoto], count: int) -> list[RealPhoto]:
    """Evenly spaced along the walk through the room, so they aren't nearly the same photo."""
    return [photos[int((k + 0.5) * len(photos) / count)] for k in range(count)] if len(photos) > count else photos
