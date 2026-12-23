"""Makes the listing photos of the prepared samples from real rooms, in samples/<id>/. Then python -m engine.build_sample measures and compares them.
Run: python -m tools.real_samples   Needs the photo collections in data/ (python tools/get_data.py)

Every edit we make is written down in about.json, and the site says so on screen.
"""
import json

import cv2
import numpy as np
from PIL import Image

from eval.pano import cut
from eval.phase0 import ROOT
from eval.real_data import RealPhoto, between, mushroom
from eval.real_pairs import corners_in_3d, paint_over, spot_in

Image.MAX_IMAGE_PIXELS = None                              # the 360 degree photos are big, and they are ours to open
SIZE = (1600, 1200)

EMPTY_ROOMS = {
    "empty-bedroom": {"from": "small_empty_room_4", "facing": 200, "lens": 100, "name": "“Bright, spacious bedroom”", "by": "Sergej Majboroda"},
}


# Two or three real photos of one room. In the second one we paint over the thing that is marked in eval/real_marks.json.
CHECKS = {
    "green-sofa": {"room": "vr_room", "photos": ["frame_00119", "frame_00347", "frame_00313"], "thing": "door", "name": "Room with a green sofa", "wider": 0.11},
}


def save(name: str, photos: list[np.ndarray], about: dict) -> None:
    folder = ROOT / "samples" / name
    folder.mkdir(parents=True, exist_ok=True)
    for i, photo in enumerate(photos, 1):
        Image.fromarray(photo).save(folder / f"{i}.jpg", quality=92)
    (folder / "about.json").write_text(json.dumps({"id": name, **about}, indent=2, ensure_ascii=False) + "\n")
    print(name, len(photos), "photos")


def brighter(photo: np.ndarray) -> np.ndarray:
    """What estate agents do to a dull photo: the lightest parts become nearly white, and the shadows are lifted a little."""
    light = np.clip(photo / np.quantile(photo, 0.995), 0, 1)
    return (250 * light ** 0.85).round().astype(np.uint8)


def empty_room(name: str) -> None:
    """An ordinary wide listing photo, cut out of a 360 degree photo of a real empty room."""
    room = EMPTY_ROOMS[name]
    whole = np.asarray(Image.open(ROOT / f"data/polyhaven/{room['from']}.jpg").convert("RGB"))
    photo = cut(whole, room["facing"], room["lens"], SIZE)
    save(name, [brighter(photo)], {
        "name": room["name"], "rooms": "Bedroom", "drawn": False, "truth": None, "lens_degrees": room["lens"], "edited": [False],
        "note": "A real empty room. We cut this view out of a 360° photo, brightened it, and made up the title.",
        "credit": {"text": f"{room['by']}, Poly Haven", "link": f"https://polyhaven.com/a/{room['from']}"},
    })


def standing_in_front(photo: RealPhoto, quad: np.ndarray, gap: float = 0.32) -> np.ndarray:
    """Which pixels show floor, chairs or plants in front of the wall that these four 3D corners are on. A retoucher would leave them alone.
    The true depth says roughly where they are, and their colours sharpen the outline."""
    h, w = photo.image.shape[:2]
    depth = cv2.imread(str(photo.depth_path), cv2.IMREAD_UNCHANGED).astype(float) * photo.depth_unit
    depth = cv2.resize(depth, (w, h), interpolation=cv2.INTER_NEAREST)
    fx, fy, cx, cy = photo.lens
    v, u = np.mgrid[0:h, 0:w]
    n = np.cross(quad[1] - quad[0], quad[3] - quad[0])
    wall = (quad[0] @ n) / ((u - cx) / fx * n[0] + (v - cy) / fy * n[1] + n[2])
    near = ((depth > 0) & (depth < wall - gap)).astype(np.uint8)
    grid, mask = np.ones((3, 3), np.uint8), np.full((h, w), cv2.GC_PR_BGD, np.uint8)
    mask[near > 0] = cv2.GC_PR_FGD
    mask[cv2.erode(near, grid, iterations=7) > 0] = cv2.GC_FGD
    mask[cv2.dilate(near, grid, iterations=12) == 0] = cv2.GC_BGD
    cv2.setRNGSeed(1)
    cv2.grabCut(cv2.cvtColor(photo.image, cv2.COLOR_RGB2BGR), mask, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
    return cv2.medianBlur(((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD)).astype(np.uint8), 21) > 0


def check(name: str) -> None:
    """Real photos of one room, with a window or door painted over by us in the second one."""
    about = CHECKS[name]
    photos = {p.name: p for p in mushroom("iphone") if p.room == about["room"]}
    mark = next(m for m in json.loads((ROOT / "eval/real_marks.json").read_text())[about["room"]] if m["thing"] == about["thing"])
    marked_in, corners, edited = photos[mark["photo"]], np.array(mark["corners"], float), photos[about["photos"][1]]
    spot, clear, wall = spot_in(edited, marked_in, corners)
    if not clear:
        raise ValueError(f"{name}: the {about['thing']} isn't in plain view in the photo we want to edit")
    images = [photos[p].image for p in about["photos"]]
    quad = between(marked_in, edited).carry(corners_in_3d(marked_in.truth, corners * marked_in.truth.depth.shape[1] / marked_in.image.shape[1]))
    keep = cv2.GaussianBlur(standing_in_front(edited, quad).astype(np.float32), (0, 0), 1.0)[..., None]
    images[1] = (paint_over(edited.image, spot, wall, about["wider"]) * (1 - keep) + edited.image * keep).round().astype(np.uint8)
    save(name, images, {
        "name": about["name"], "rooms": about["name"], "drawn": False, "truth": None, "lens_degrees": None, "edited": [i == 1 for i in range(len(images))], "edited_thing": about["thing"],
        "note": "Real photos of one room, from a public research collection.",
        "credit": {"text": "MuSHRoom, Tampere University, CC BY 4.0", "link": "https://github.com/TUTvision/MuSHRoom"},
    })


def photo_to_try() -> None:
    """A real hotel room for visitors who have no photo at hand. It is only a photo: the browser measures it live."""
    whole = np.asarray(Image.open(ROOT / "data/polyhaven/lythwood_room.jpg").convert("RGB"))
    Image.fromarray(cut(whole, 218, 95, (1400, 1050))).save(ROOT / "public/samples/hotel-room.jpg", quality=86, optimize=True, progressive=True)
    print("hotel-room.jpg, by Greg Zaal, Poly Haven")


if __name__ == "__main__":
    photo_to_try()
    for name in EMPTY_ROOMS:
        empty_room(name)
    for name in CHECKS:
        check(name)
