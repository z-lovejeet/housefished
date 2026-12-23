"""Makes the listing photos of the prepared samples from real rooms, in samples/<id>/. Then python -m engine.build_sample measures and compares them.
Run: python -m tools.real_samples   Needs the photo collections in data/ (python tools/get_data.py)

Every edit we make is written down in about.json, and the site says so on screen.
"""
import json

import numpy as np
from PIL import Image

from eval.pano import cut
from eval.phase0 import ROOT
from eval.real_data import RealPhoto, mushroom
from eval.real_pairs import paint_over, spot_in

Image.MAX_IMAGE_PIXELS = None                              # the 360 degree photos are big, and they are ours to open
SIZE = (1600, 1200)

EMPTY_ROOMS = {
    "empty-bedroom": {"from": "small_empty_room_1", "facing": 238, "lens": 100, "name": "“Bright, spacious bedroom”", "by": "Sergej Majboroda"},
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


if __name__ == "__main__":
    for name in EMPTY_ROOMS:
        empty_room(name)
