"""The accurate model exactly as a visitor's browser runs it: DA3METRIC-LARGE, squeezed to a seventh of its size by tools/export_large.py and
cut into parts. This reads the same parts that the site serves, so what we test is what visitors get."""
import json
from functools import lru_cache

import numpy as np
import onnxruntime

from engine.depth import PATCH, ROOT, Depth

FOLDER, ABOUT = ROOT / "public/models/large-depth", ROOT / "lib/measure/large.json"
EXTRA, SKY = 0.1, 0.3


def places(count: int) -> np.ndarray:
    from tools.export_small import mix
    return mix(count, extra=EXTRA)


@lru_cache(maxsize=1)
def session() -> onnxruntime.InferenceSession:
    parts = json.loads(ABOUT.read_text())["parts"]
    return onnxruntime.InferenceSession(b"".join((FOLDER / f"{k + 1}.bin").read_bytes() for k in range(parts)), providers=["CPUExecutionProvider"])


def predict_browser(image: np.ndarray, run: onnxruntime.InferenceSession | None = None) -> Depth:
    """Same answer as engine.depth.predict. Sky gets the depth of the furthest other things, like the original does."""
    photo = np.asarray(image / 255, np.float32).transpose(2, 0, 1)[None]
    raw, sky = (run or session()).run(["raw", "sky"], {"photo": photo, "rows": places(photo.shape[2] // PATCH), "columns": places(photo.shape[3] // PATCH)})
    raw, sky = raw[0].astype(float), sky[0] >= SKY
    if sky.sum() > 10 and (~sky).sum() > 10:
        raw = np.where(sky, np.quantile(raw[~sky], 0.99), raw)
    return Depth(raw, sky)
