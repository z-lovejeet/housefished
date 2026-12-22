"""The three things we ask models about photos: where is each fixed thing, which points match, and where did both cameras stand?"""
from functools import cached_property, lru_cache

import numpy as np
import torch

from engine.agree import Box, Pair, View
from engine.depth import MEAN, ROOT, STD, best_device, load_model, predict, to_model_size
from engine.place import Evidence, choose, from_points, from_walls, room_of

MODELS = ROOT / "models"
THINGS = ("window", "door", "radiator", "fireplace")      # built in, so they can't move between two photos


@lru_cache(maxsize=1)
def _finder():
    from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor
    folder = MODELS / "grounding-dino-base"
    return AutoProcessor.from_pretrained(folder), AutoModelForZeroShotObjectDetection.from_pretrained(folder).eval().to(best_device())


def find_things(image: np.ndarray, threshold: float = 0.35, things: tuple[str, ...] = THINGS) -> list[Box]:
    """Boxes in pixels of the image given."""
    processor, model = _finder()
    asked = processor(images=image, text=" ".join(f"{t}." for t in things), return_tensors="pt").to(model.device)
    with torch.inference_mode():
        out = model(**asked)
    found = processor.post_process_grounded_object_detection(out, asked["input_ids"], threshold=threshold, text_threshold=0.25, target_sizes=[image.shape[:2]])[0]
    names = found.get("text_labels", found["labels"])
    return [Box(str(n), float(s), *map(float, b)) for n, s, b in zip(names, found["scores"], found["boxes"]) if str(n) in things]


@lru_cache(maxsize=1)
def _matcher():
    # The library looks for its weights in PyTorch's download folder. Point that at the files we already have, so it never downloads.
    folder = MODELS / "hub/checkpoints"
    folder.mkdir(parents=True, exist_ok=True)
    for name, file in (("aliked-n16.pth", "aliked-n16.pth"), ("aliked_lightglue_v0-1_arxiv.pth", "aliked_lightglue.pth")):
        if not (folder / name).exists():
            (folder / name).symlink_to(MODELS / file)
    torch.hub.set_dir(str(folder.parent))
    from lightglue.aliked import ALIKED
    from lightglue.lightglue import LightGlue
    return ALIKED(max_num_keypoints=2048, detection_threshold=0.05).eval(), LightGlue(features="aliked").eval()


class Shot:
    """One photo and what we found in it. Slow results are kept, so comparing six photos with each other doesn't repeat work."""

    def __init__(self, image: np.ndarray):
        self.image = image

    @cached_property
    def small(self) -> np.ndarray:
        return to_model_size(self.image)

    @cached_property
    def things(self) -> list[Box]:
        return find_things(self.image, 0.25)

    @cached_property
    def raw(self) -> np.ndarray:
        return predict(self.small).raw

    @cached_property
    def points(self) -> dict:
        with torch.inference_mode():
            return _matcher()[0].extract(torch.from_numpy(self.image.copy()).permute(2, 0, 1).float() / 255)


def match_points(a: Shot, b: Shot) -> np.ndarray:
    """N x 4: the same spot in photo a (x, y) and photo b (x, y), in pixels of the small copies the 3D model sees."""
    with torch.inference_mode():
        pairs = _matcher()[1]({"image0": a.points, "image1": b.points})["matches"][0].numpy()
    ends = []
    for shot, column in ((a, 0), (b, 1)):
        size = np.array(shot.small.shape[1::-1]) / np.array(shot.image.shape[1::-1])
        ends.append(shot.points["keypoints"][0].numpy()[pairs[:, column]] * size)
    return np.concatenate(ends, 1)


def together(a: Shot, b: Shot) -> Pair:
    """Both photos through DA3-BASE at once. It gives shape but not size, so the size comes from DA3 Metric on photo a."""
    x = torch.from_numpy(np.stack([((s.small / 255 - MEAN) / STD).transpose(2, 0, 1) for s in (a, b)])).float()[None].to(best_device())
    with torch.inference_mode():
        out = load_model("da3-base", best_device())(x)
    depth, lens, pose = (out[k][0].float().cpu().numpy().astype(float) for k in ("depth", "intrinsics", "extrinsics"))
    turn, move = pose[:, :3, :3], pose[:, :3, 3]
    R = turn[1] @ turn[0].T
    metres = float(np.median(lens[0, 0, 0] * a.raw / 300 / depth[0]))
    views = [View(d * metres, float(np.sqrt(k[0, 0] * k[1, 1])), float(k[0, 2]), float(k[1, 2])) for d, k in zip(depth, lens)]
    return Pair(*views, R, (move[1] - R @ move[0]) * metres)


def place(a: Shot, b: Shot) -> tuple[Pair | None, Evidence]:
    """Where both cameras stood, or None if the photos can't be placed together with confidence."""
    if a.small.shape != b.small.shape:
        return None, choose([], np.zeros((0, 4)), a.small, b.small)[1]
    matches, joint = match_points(a, b), together(a, b)
    rooms = [room_of(s.raw, v.focal) for s, v in ((a, joint.a), (b, joint.b))]
    plain = [View(v.focal * s.raw / 300, v.focal, v.cx, v.cy) for s, v in ((a, joint.a), (b, joint.b))]
    proposals = [joint, *from_walls(*rooms), *from_points(*plain, matches), *(p.flipped() for p in from_points(plain[1], plain[0], matches[:, [2, 3, 0, 1]]))]
    return choose(proposals, matches, a.small, b.small)
