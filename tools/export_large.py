"""Turns the accurate depth model (Depth Anything 3 Metric Large, Apache 2.0) into files that a browser can run, and checks that it still gives the
same answers. Run: python tools/export_large.py   Writes public/models/large-depth/ and lib/measure/large.json

Most of its 334 million numbers are stored in 4 bits, in groups of 32 with their own scale, and the rest in 8 bits. That makes it 201 MB instead of
1.3 GB. It's cut into parts of 24 MB, because some free hosts don't take bigger files.
"""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import onnx
import torch
from onnx import TensorProto, helper, numpy_helper
from onnxruntime import InferenceSession
from onnxruntime.quantization.matmul_nbits_quantizer import MatMulNBitsQuantizer

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from engine.browser_depth import ABOUT, FOLDER, places, predict_browser
from engine.depth import MEAN, PATCH, ROOT, STD, load_model, predict
from tools.export_small import photo_from

WORK = ROOT / "models/large-depth"               # not in git
PART = 24_000_000


def plain_resize(x, size=None, scale_factor=None, mode="bilinear", align_corners=True):
    """The library's own version turns the size into fixed numbers, so the file would only work for one photo shape."""
    size = size or (x.shape[-2] * 2, x.shape[-1] * 2)
    return torch.nn.functional.interpolate(x, size=size, mode=mode, align_corners=align_corners)


class Browser(torch.nn.Module):
    """Takes a photo as plain red, green and blue from 0 to 1. `rows` and `columns` say how to mix the position grid for this photo's shape."""

    def __init__(self, net: torch.nn.Module):
        super().__init__()
        self.vit, self.head, self.take = net.backbone.pretrained, net.head, set(net.backbone.out_layers)
        self.register_buffer("mean", torch.tensor(MEAN, dtype=torch.float32).view(1, 3, 1, 1))
        self.register_buffer("std", torch.tensor(STD, dtype=torch.float32).view(1, 3, 1, 1))

    def forward(self, photo: torch.Tensor, rows: torch.Tensor, columns: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        vit, head, high, wide = self.vit, self.head, photo.shape[-2] // PATCH, photo.shape[-1] // PATCH
        x = torch.cat([vit.cls_token, vit.patch_embed((photo - self.mean) / self.std)], 1)
        known, size = vit.pos_embed, vit.pos_embed.shape[-1]
        mixed = columns @ (rows @ known[0, 1:].reshape(37, 37 * size)).reshape(-1, 37, size)
        x = x + torch.cat([known[:, :1], mixed.reshape(1, -1, size)], 1)
        found = []
        for i, block in enumerate(vit.blocks):
            x = block(x)
            if i in self.take:
                found.append(vit.norm(x)[:, 1:])
        maps = [head.resize_layers[k](head.projects[k](f.permute(0, 2, 1).reshape(1, size, high, wide))) for k, f in enumerate(found)]
        y = plain_resize(head.scratch.output_conv1(head._fuse(maps)), (high * PATCH, wide * PATCH))
        return torch.exp(head.scratch.output_conv2(y)).squeeze(1), torch.relu(head.scratch.sky_output_conv2(y)).squeeze(1)


def in_8_bits(model: onnx.ModelProto) -> None:
    """What the 4-bit step leaves over: each slice of a big block of numbers gets its own scale, followed by a step that turns it back."""
    steps = []
    for block in list(model.graph.initializer):
        if block.data_type != TensorProto.FLOAT or len(block.dims) < 2 or np.prod(block.dims) < 4096:
            continue
        name, numbers = block.name, numpy_helper.to_array(block)
        largest = np.abs(numbers).max(axis=tuple(range(1, numbers.ndim)))
        scale = np.where(largest > 0, largest / 127, 1).astype(np.float32)
        small = np.clip(np.round(numbers / scale.reshape([-1] + [1] * (numbers.ndim - 1))), -127, 127).astype(np.int8)
        block.CopyFrom(numpy_helper.from_array(small, name + "_8bit"))
        model.graph.initializer.append(numpy_helper.from_array(scale, name + "_scale"))
        steps.append(helper.make_node("DequantizeLinear", [name + "_8bit", name + "_scale"], [name], axis=0, name=name + "_back"))
    nodes = list(model.graph.node)
    del model.graph.node[:]
    model.graph.node.extend(steps + nodes)


def export() -> bytes:
    import depth_anything_3.model.dpt as dpt
    net = load_model("da3metric-large", "cpu")
    dpt.custom_interpolate = plain_resize
    high, wide = torch.export.Dim("high", min=16, max=60), torch.export.Dim("wide", min=16, max=60)
    example = (torch.rand(1, 3, 504, 378), torch.from_numpy(places(36)), torch.from_numpy(places(27)))
    program = torch.onnx.export(Browser(net).eval(), example, dynamo=True, opset_version=18, input_names=["photo", "rows", "columns"], output_names=["raw", "sky"],
                                dynamic_shapes={"photo": {2: 14 * high, 3: 14 * wide}, "rows": {0: high}, "columns": {0: wide}})
    program.optimize()
    WORK.mkdir(parents=True, exist_ok=True)
    program.save(str(WORK / "full.onnx"), external_data=True)
    squeeze = MatMulNBitsQuantizer(onnx.load(str(WORK / "full.onnx")), bits=4, block_size=32, is_symmetric=False)
    squeeze.process()
    in_8_bits(squeeze.model.model)
    return squeeze.model.model.SerializeToString()


def main() -> None:
    whole = export()
    FOLDER.mkdir(parents=True, exist_ok=True)
    for old in FOLDER.glob("*.bin"):
        old.unlink()
    pieces = [whole[k:k + PART] for k in range(0, len(whole), PART)]
    for k, piece in enumerate(pieces):
        (FOLDER / f"{k + 1}.bin").write_bytes(piece)
    ABOUT.write_text(json.dumps({"bytes": len(whole), "parts": len(pieces), "version": hashlib.sha256(whole).hexdigest()[:10]}) + "\n")
    print(FOLDER.relative_to(ROOT), f"{len(whole) / 1e6:.0f} MB in {len(pieces)} parts")

    run = InferenceSession(whole, providers=["CPUExecutionProvider"])
    rooms = sorted((ROOT / "data/polyhaven").glob("*.jpg")) or sorted((ROOT / "public/samples").glob("*/1.jpg"))
    for file, size in zip(rooms[::2], ((504, 378), (378, 504), (504, 280), (504, 336)) * 9):
        image = (photo_from(file, *size)[0].permute(1, 2, 0).numpy() * 255).round().astype(np.uint8)
        off = predict_browser(image, run).raw / predict(image).raw
        print(f"{file.stem:28s}{size[0]} x {size[1]}  size {np.median(off) - 1:+.2%}, shape {np.mean(np.abs(off / np.median(off) - 1)):.2%}")


if __name__ == "__main__":
    main()
