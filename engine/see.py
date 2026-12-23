"""The three things we ask models about photos: where is each fixed thing, which points match, and where did both cameras stand?"""
import hashlib
import pickle
from collections.abc import Callable
from functools import cached_property, lru_cache
from pathlib import Path

import numpy as np
import torch

from engine.agree import Box, Pair, View
from engine.depth import MEAN, ROOT, STD, best_device, load_model, predict, to_model_size
from engine.place import Details, Evidence, choose, from_points, from_walls, room_of

MODELS = ROOT / "models"
MOST_DETAILS, MATCHED = 4096, 2048                        # details found per photo, and how many of the clearest go to the matcher
THINGS = ("window", "door", "radiator", "fireplace")      # built in, so they can't move between two photos
KEEP: Path | None = None     # tests set a folder here. Then the models' answers are kept, and a repeated test only reruns our own rules
ONLY_KEPT = False            # helper processes of a test set this, so that they never load a model themselves


class NotKept(Exception):
    """A helper process needs an answer that a model hasn't given yet."""


def kept(what: str, photos: list[np.ndarray], ask: Callable, needs_model: bool = True):
    """The answer to ask(), or the one it gave last time for exactly these photos."""
    if KEEP is None:
        return ask()
    file = KEEP / f"{what}-{hashlib.sha1(b'|'.join(p.tobytes() + str(p.shape).encode() for p in photos)).hexdigest()}"
    if not file.exists():
        if ONLY_KEPT and needs_model:
            raise NotKept(what)
        KEEP.mkdir(parents=True, exist_ok=True)
        part = file.with_name(f"{file.name}.{id(photos)}.part")
        part.write_bytes(pickle.dumps(ask()))
        part.replace(file)
    return pickle.loads(file.read_bytes())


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
    # The links don't name the whole path, so the project can be moved to another place.
    folder = MODELS / "hub/checkpoints"
    folder.mkdir(parents=True, exist_ok=True)
    for name, file in (("aliked-n16.pth", "aliked-n16.pth"), ("aliked_lightglue_v0-1_arxiv.pth", "aliked_lightglue.pth")):
        if not (folder / name).exists():
            (folder / name).unlink(missing_ok=True)
            (folder / name).symlink_to(Path("../..") / file)
    torch.hub.set_dir(str(folder.parent))
    from lightglue.aliked import ALIKED
    from lightglue.lightglue import LightGlue
    return ALIKED(max_num_keypoints=MOST_DETAILS, detection_threshold=0.01).eval(), LightGlue(features="aliked").eval()


class Shot:
    """One photo and what we found in it. Slow results are kept, so comparing six photos with each other doesn't repeat work."""

    def __init__(self, image: np.ndarray):
        self.image = image

    @cached_property
    def small(self) -> np.ndarray:
        return to_model_size(self.image)

    @cached_property
    def things(self) -> list[Box]:
        return kept("things", [self.image], lambda: find_things(self.image, 0.25))

    @cached_property
    def raw(self) -> np.ndarray:
        return kept("raw", [self.image], lambda: predict(self.small).raw)

    @cached_property
    def points(self) -> dict:
        def ask():
            with torch.inference_mode():
                return _matcher()[0].extract(torch.from_numpy(self.image.copy()).permute(2, 0, 1).float() / 255)
        return kept("points", [self.image], ask)

    @cached_property
    def details(self) -> Details:
        size = np.array(self.small.shape[1::-1]) / np.array(self.image.shape[1::-1])
        xy, common = self.points["keypoints"][0].numpy() * size, np.zeros(len(self.points["keypoints"][0]), bool)
        for thing in self.things:
            box, edge = thing.scaled(*size), 6
            common |= (xy[:, 0] > box.x0 - edge) & (xy[:, 0] < box.x1 + edge) & (xy[:, 1] > box.y0 - edge) & (xy[:, 1] < box.y1 + edge)
        return Details(xy, self.points["descriptors"][0].numpy(), common)

    @cached_property
    def clearest(self) -> np.ndarray:
        return np.sort(np.argsort(-self.points["keypoint_scores"][0].numpy(), kind="stable")[:MATCHED])


def match_points(a: Shot, b: Shot) -> np.ndarray:
    """N x 4: the same spot in photo a (x, y) and photo b (x, y), in pixels of the small copies the 3D model sees."""
    def ask():
        chosen = {name: {**s.points, **{k: s.points[k][:, torch.from_numpy(s.clearest)] for k in ("keypoints", "descriptors", "keypoint_scores")}} for name, s in (("image0", a), ("image1", b))}
        with torch.inference_mode():
            return _matcher()[1](chosen)["matches"][0].numpy()
    pairs = kept("matches", [a.image, b.image], ask)
    return np.concatenate([s.details.points[s.clearest[pairs[:, k]]] for k, s in enumerate((a, b))], 1)


def together(a: Shot, b: Shot) -> Pair:
    """Both photos through DA3-BASE at once. It gives shape but not size, so the size comes from DA3 Metric on photo a."""
    def ask():
        x = torch.from_numpy(np.stack([((s.small / 255 - MEAN) / STD).transpose(2, 0, 1) for s in (a, b)])).float()[None].to(best_device())
        with torch.inference_mode():
            out = load_model("da3-base", best_device())(x)
        return [out[k][0].float().cpu().numpy() for k in ("depth", "intrinsics", "extrinsics")]
    depth, lens, pose = (part.astype(float) for part in kept("together", [a.image, b.image], ask))
    turn, move = pose[:, :3, :3], pose[:, :3, 3]
    R = turn[1] @ turn[0].T
    metres = float(np.median(lens[0, 0, 0] * a.raw / 300 / depth[0]))
    views = [View(d * metres, float(np.sqrt(k[0, 0] * k[1, 1])), float(k[0, 2]), float(k[1, 2])) for d, k in zip(depth, lens)]
    return Pair(*views, R, (move[1] - R @ move[0]) * metres)


def proposals_for(a: Shot, b: Shot) -> tuple[list[tuple[str, Pair]], np.ndarray, np.ndarray]:
    """(what each method proposes, the big model's turn, the matched points)"""
    matches, joint = match_points(a, b), together(a, b)
    rooms = [room_of(s.raw, v.focal) for s, v in ((a, joint.a), (b, joint.b))]
    plain = [View(v.focal * s.raw / 300, v.focal, v.cx, v.cy) for s, v in ((a, joint.a), (b, joint.b))]
    details = [*from_points(*plain, matches), *(p.flipped() for p in from_points(plain[1], plain[0], matches[:, [2, 3, 0, 1]]))]
    return [("model", joint), *(("walls", p) for p in from_walls(*rooms)), *(("details", p) for p in details)], joint.R, matches


def place(a: Shot, b: Shot) -> tuple[Pair | None, Evidence]:
    """Where both cameras stood, or None if the photos can't be placed together with confidence."""
    if a.small.shape != b.small.shape:
        return choose([], np.eye(3), np.zeros((0, 4)), (a.small, b.small), (a.details, b.details))
    proposals, turn, matches = proposals_for(a, b)
    return choose(proposals, turn, matches, (a.small, b.small), (a.details, b.details))
