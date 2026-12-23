"""Turns the small depth model into one file that a browser can run (ONNX), and checks that it gives the same answers.
Run: python tools/export_small.py   Writes public/models/small-depth.onnx

The numbers are stored in 8 bits, a quarter of the usual download, and turned back into full precision when the browser loads them. So it
runs on any phone or laptop, and the answers hardly change: this script prints by how much, on real photos.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
import onnx
import onnxruntime
import torch
from onnx import TensorProto, helper, numpy_helper
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from engine.depth import MEAN, PATCH, ROOT, STD
from engine.small_depth import load_small
from eval.pano import cut

OUT = ROOT / "public/models/small-depth.onnx"


def mix(places: int, grid: int = 37, extra: float = 0.0) -> np.ndarray:
    """The model learned where things are on a grid of 37 x 37 places. For another number of places, each one is a mix of its four nearest on that
    grid (bicubic, as in PyTorch). The browser makes the same table: lib/measure/depth.ts. The large model was trained with `extra` = 0.1."""
    table, a = np.zeros((places, grid), np.float32), -0.75
    for i in range(places):
        at = (i + 0.5) * grid / (places + extra) - 0.5
        for k in range(int(np.floor(at)) - 1, int(np.floor(at)) + 3):
            d = abs(at - k)
            table[i, min(max(k, 0), grid - 1)] += ((a + 2) * d - (a + 3)) * d * d + 1 if d <= 1 else ((d - 5) * d + 8) * d * a - 4 * a if d < 2 else 0
    return table


class Browser(torch.nn.Module):
    """Takes a photo as plain red, green and blue from 0 to 1, so the site doesn't need to know how the model likes its colours. Two steps are
    written out here, because the library's own versions only work for one photo shape or aren't available in every browser."""

    def __init__(self, model: torch.nn.Module):
        super().__init__()
        self.model, self.mixes = model, None
        self.register_buffer("mean", torch.tensor(MEAN, dtype=torch.float32).view(1, 3, 1, 1))
        self.register_buffer("std", torch.tensor(STD, dtype=torch.float32).view(1, 3, 1, 1))
        model.backbone.embeddings.interpolate_pos_encoding = self.places

    def places(self, *_: object) -> torch.Tensor:
        known, (rows, columns) = self.model.backbone.embeddings.position_embeddings, self.mixes
        grid = known[0, 1:].reshape(37, 37 * 384)
        mixed = columns @ (rows @ grid).reshape(-1, 37, 384)
        return torch.cat([known[:, :1], mixed.reshape(1, -1, 384)], 1)

    def forward(self, photo: torch.Tensor, rows: torch.Tensor, columns: torch.Tensor) -> torch.Tensor:
        self.mixes, high, wide, head = (rows, columns), photo.shape[-2] // PATCH, photo.shape[-1] // PATCH, self.model.head
        found = self.model.backbone((photo - self.mean) / self.std).feature_maps
        x = head.conv1(self.model.neck(found, high, wide)[head.head_in_index])
        x = torch.nn.functional.interpolate(x, (high * PATCH, wide * PATCH), mode="bilinear", align_corners=True)
        return (head.activation2(head.conv3(head.activation1(head.conv2(x)))) * head.max_depth).squeeze(1)


def shrink(model: onnx.ModelProto) -> int:
    """Stores every big block of numbers in 8 bits, each row or column with its own scale, followed by a step that turns it back."""
    steps, count = [], 0
    uses = {name: (node, k) for node in model.graph.node for k, name in enumerate(node.input)}
    for block in list(model.graph.initializer):
        if block.data_type != TensorProto.FLOAT or len(block.dims) < 2 or np.prod(block.dims) < 4096:
            continue
        name, numbers = block.name, numpy_helper.to_array(block)
        node, place = uses[name]
        axis = numbers.ndim - 1 if node.op_type in ("MatMul", "Gemm") and place == 1 else 0
        largest = np.abs(numbers).max(axis=tuple(k for k in range(numbers.ndim) if k != axis))
        scale = np.where(largest > 0, largest / 127, 1).astype(np.float32)
        shaped = scale.reshape([-1 if k == axis else 1 for k in range(numbers.ndim)])
        block.CopyFrom(numpy_helper.from_array(np.clip(np.round(numbers / shaped), -127, 127).astype(np.int8), name + "_8bit"))
        model.graph.initializer.append(numpy_helper.from_array(scale, name + "_scale"))
        steps.append(helper.make_node("DequantizeLinear", [name + "_8bit", name + "_scale"], [name], axis=axis, name=name + "_back"))
        count += 1
    nodes = list(model.graph.node)
    del model.graph.node[:]
    model.graph.node.extend(steps + nodes)
    return count


def photo_from(file: Path, width: int, height: int) -> torch.Tensor:
    """An ordinary photo: cut out of the middle of a 360 degree photo, or a sample as it is."""
    image = np.asarray(Image.open(file).convert("RGB"))
    image = cut(image, 40, 90, (width, height)) if image.shape[1] == 2 * image.shape[0] else cv2.resize(image, (width, height), interpolation=cv2.INTER_AREA)
    return torch.from_numpy(image / 255).permute(2, 0, 1).float()[None]


def main() -> None:
    rooms = sorted((ROOT / "data/polyhaven").glob("*.jpg")) or sorted((ROOT / "public/samples").glob("*/1.jpg"))
    photos = [photo_from(file, *size) for file, size in zip(rooms, ((504, 378), (378, 504), (686, 518), (504, 280)) * 9)]
    original = load_small("cpu")
    mean, std = (torch.tensor(x, dtype=torch.float32).view(1, 3, 1, 1) for x in (MEAN, STD))
    with torch.inference_mode():
        wanted = [original(pixel_values=(x - mean) / std).predicted_depth.numpy() for x in photos]      # before anything is rewritten

    OUT.parent.mkdir(parents=True, exist_ok=True)
    high, wide = torch.export.Dim("high", min=16, max=60), torch.export.Dim("wide", min=16, max=60)
    inputs = lambda x: (x, torch.from_numpy(mix(x.shape[2] // PATCH)), torch.from_numpy(mix(x.shape[3] // PATCH)))
    program = torch.onnx.export(Browser(original).eval(), inputs(photos[0]), dynamo=True, opset_version=18, input_names=["photo", "rows", "columns"], output_names=["metres"],
                                dynamic_shapes={"photo": {2: 14 * high, 3: 14 * wide}, "rows": {0: high}, "columns": {0: wide}})
    program.optimize()
    proto = program.model_proto
    print("blocks of numbers stored in 8 bits:", shrink(proto))
    onnx.checker.check_model(proto)
    onnx.save(proto, OUT)

    session = onnxruntime.InferenceSession(OUT, providers=["CPUExecutionProvider"])
    for file, x, want in zip(rooms, photos, wanted):
        off = session.run(None, dict(zip(("photo", "rows", "columns"), (part.numpy() for part in inputs(x)))))[0] / want
        print(f"{file.stem:28s}{x.shape[3]} x {x.shape[2]}  size {np.median(off) - 1:+.2%}, shape {np.mean(np.abs(off / np.median(off) - 1)):.2%}")
    print(OUT.relative_to(ROOT), f"{OUT.stat().st_size / 1e6:.0f} MB")


if __name__ == "__main__":
    main()
