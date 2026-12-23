"""Loads a photo and runs DA3METRIC-LARGE on it. The model returns raw output: metres = focal length in pixels * raw / 300."""
import json
import sys
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
import torch
from PIL import Image, ImageOps
from pillow_heif import register_heif_opener
from safetensors.torch import load_file

from engine.rooms import FILM_DIAGONAL_MM

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "third_party"))
register_heif_opener()

LONG_SIDE, PATCH = 504, 14
MEAN, STD = np.array([0.485, 0.456, 0.406]), np.array([0.229, 0.224, 0.225])
EXIF_IFD, FOCAL_35MM = 0x8769, 0xA405


@dataclass(frozen=True)
class Photo:
    image: np.ndarray            # H x W x 3, 8-bit RGB, already the size the model sees
    exif_focal: float | None     # focal length in pixels of this image, from the phone's own data. Only for checking.

    @property
    def centre(self) -> tuple[float, float]:
        return self.image.shape[1] / 2, self.image.shape[0] / 2


@dataclass(frozen=True)
class Depth:
    raw: np.ndarray              # H x W raw model output
    sky: np.ndarray              # H x W, true where the model sees sky (usually through a window)


def to_model_size(image: np.ndarray, long_side: int = LONG_SIDE) -> np.ndarray:
    """Longest side to 504, then both sides to a multiple of 14, the same way the model's authors do it."""
    for target in (lambda n, m: round(n * long_side / m), lambda n, m: max(PATCH, int(n / PATCH + 0.5) * PATCH)):
        h, w = image.shape[:2]
        size = (target(w, max(h, w)), target(h, max(h, w)))
        if size != (w, h):
            grows = size[0] > w or size[1] > h
            image = cv2.resize(image, size, interpolation=cv2.INTER_CUBIC if grows else cv2.INTER_AREA)
    return image


def load_photo(path: Path) -> Photo:
    with Image.open(path) as im:
        focal_35mm = im.getexif().get_ifd(EXIF_IFD).get(FOCAL_35MM)
        full = np.asarray(ImageOps.exif_transpose(im).convert("RGB"))
    image = to_model_size(full)
    focal = float(focal_35mm) * float(np.hypot(*image.shape[:2])) / FILM_DIAGONAL_MM if focal_35mm else None
    return Photo(image, focal)


def best_device() -> str:
    return "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"


@lru_cache(maxsize=2)
def load_model(name: str, device: str) -> torch.nn.Module:
    from depth_anything_3.cfg import create_object
    from omegaconf import OmegaConf

    folder = ROOT / "models" / name
    model = create_object(OmegaConf.create(json.loads((folder / "config.json").read_text())["config"]))
    weights = {k.removeprefix("model."): v for k, v in load_file(folder / "model.safetensors").items()}
    missing, unexpected = model.load_state_dict(weights, strict=False)
    # The file stores a layer that is used in several places only once. Anything else missing would be left random, so refuse it.
    state = model.state_dict()
    loaded = {state[k].data_ptr() for k in weights if k in state}
    if unexpected or any(state[k].data_ptr() not in loaded for k in missing):
        raise RuntimeError(f"{name}: the weights file doesn't match the model")
    return model.eval().to(device)


def predict(image: np.ndarray, device: str | None = None) -> Depth:
    device = device or best_device()
    x = torch.from_numpy(((image / 255 - MEAN) / STD).transpose(2, 0, 1)).float()[None, None].to(device)
    with torch.inference_mode():
        out = load_model("da3metric-large", device)(x)
    return Depth(out["depth"][0, 0].float().cpu().numpy().astype(float), out["sky"][0, 0].float().cpu().numpy() >= 0.3)
