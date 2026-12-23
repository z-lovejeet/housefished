"""Which focal length does the small depth model have in mind? Run: python -m eval.small_scale   Writes engine/small_scale.json

For each practice photo we know the true distance to every point and the true lens. The focal length that makes the model's middle answer right is
the one it had in mind. It turns out to differ between wide and upright photos, so each shape gets its own number: the middle one of its rooms.
Practice photos: the five practice rooms (eval/real_pairs.py), and the iBims-1 photos that no size test uses.
"""
import json

import numpy as np

from engine.depth import to_model_size
from engine.small_depth import SCALE, small_metres
from eval.phase0 import ROOT
from eval.real_data import RealPhoto, ibims, mushroom, spread_out
from eval.real_pairs import PRACTICE

PER_ROOM = 12


def in_mind(photo: RealPhoto) -> tuple[str, float] | None:
    """(shape of the photo, focal length as a share of its longest side)"""
    truth = photo.truth
    known, (h, w) = truth.depth > 0, truth.depth.shape
    if known.mean() < 0.5:
        return None
    answer = small_metres(to_model_size(photo.image))
    return "upright" if h > w else "wide", float(truth.focal * np.median(answer[known] / truth.depth[known]) / max(h, w))


def main() -> None:
    tested = {p["photo"] for test in ("width", "height", "side") for p in json.loads((ROOT / "eval/real_sizes.json").read_text())[test]["photos"] if p["camera"] == "dslr"}
    rooms: dict[tuple[str, str], list[RealPhoto]] = {}
    for photo in [*mushroom("iphone"), *mushroom("kinect"), *ibims()]:
        if photo.room in PRACTICE or photo.device == "dslr" and photo.name not in tested:
            rooms.setdefault((photo.room, photo.device), []).append(photo)
    shapes: dict[str, list[float]] = {}
    for photos in rooms.values():
        found = [f for p in spread_out(photos, PER_ROOM) if (f := in_mind(p))]
        for shape in {s for s, _ in found}:
            shapes.setdefault(shape, []).append(float(np.median([x for s, x in found if s == shape])))
    result = {shape: round(float(np.median(shares)), 3) for shape, shares in sorted(shapes.items())}
    SCALE.write_text(json.dumps(result) + "\n")
    for shape, shares in shapes.items():
        off = np.abs(np.array(shares) / result[shape] - 1)
        print(f"{shape}: {result[shape]} of the longest side, from {len(shares)} rooms. They differ from it by {np.median(off):.0%} typically, {off.max():.0%} at most")


if __name__ == "__main__":
    main()
