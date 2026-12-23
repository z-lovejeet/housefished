"""The small depth model that runs in a visitor's browser: Depth Anything V2 Metric Hypersim Small (Apache 2.0).

It was trained on pictures from one lens, 60 degrees wide, and gives metres for that lens. For any other lens the same rule holds as for the
big model: metres = answer * focal length / focal length of that lens. So we turn its answer into the big model's scale, and the rest of our code
doesn't need to know which model it was.
"""
import re
from functools import lru_cache

import numpy as np
import torch

from engine.depth import MEAN, ROOT, STD, best_device

TRAINED_FOCAL = 886.81 / 1024                              # of the pictures it was trained on, as a share of their width
FILE = ROOT / "models/depth-anything-v2-small/depth_anything_v2_metric_hypersim_vits.pth"
NAMES = [(r"^pretrained\.blocks\.(\d+)\.ls(\d)\.gamma", r"backbone.encoder.layer.\1.layer_scale\2.lambda1"), (r"^pretrained\.blocks\.(\d+)\.attn\.proj", r"backbone.encoder.layer.\1.attention.o_proj"),
         (r"^pretrained\.blocks\.", "backbone.encoder.layer."), (r"^pretrained\.norm\.", "backbone.layernorm."), (r"^pretrained\.pos_embed", "backbone.embeddings.position_embeddings"),
         (r"^pretrained\.patch_embed\.proj", "backbone.embeddings.patch_embeddings.projection"), (r"^pretrained\.", "backbone.embeddings."),
         (r"^depth_head\.projects\.(\d)", r"neck.reassemble_stage.layers.\1.projection"), (r"^depth_head\.resize_layers\.(\d)", r"neck.reassemble_stage.layers.\1.resize"),
         (r"^depth_head\.scratch\.output_conv1", "head.conv1"), (r"^depth_head\.scratch\.output_conv2\.0", "head.conv2"), (r"^depth_head\.scratch\.output_conv2\.2", "head.conv3")]


def _rename(key: str) -> str:
    if m := re.match(r"depth_head\.scratch\.layer(\d)_rn", key):
        return key.replace(m[0], f"neck.convs.{int(m[1]) - 1}")
    if m := re.match(r"depth_head\.scratch\.refinenet(\d)", key):
        key = key.replace(m[0], f"neck.fusion_stage.layers.{4 - int(m[1])}")
        return key.replace("out_conv", "projection").replace("resConfUnit", "residual_layer").replace(".conv", ".convolution")
    for old, new in NAMES:
        if re.match(old, key):
            return re.sub(old, new, key)
    raise KeyError(key)


@lru_cache(maxsize=1)
def load_small(device: str) -> torch.nn.Module:
    from transformers import DepthAnythingConfig, DepthAnythingForDepthEstimation, Dinov2Config
    model = DepthAnythingForDepthEstimation(DepthAnythingConfig(
        backbone_config=Dinov2Config(hidden_size=384, num_attention_heads=6, num_hidden_layers=12, out_indices=[3, 6, 9, 12], apply_layernorm=True, reshape_hidden_states=False, image_size=518, patch_size=14),
        reassemble_hidden_size=384, neck_hidden_sizes=[48, 96, 192, 384], fusion_hidden_size=64, depth_estimation_type="metric", max_depth=20))
    weights = {}
    for key, value in torch.load(FILE, map_location="cpu", weights_only=True).items():
        if ".attn.qkv." in key:                            # one block of numbers for three layers
            layer, kind = key.split(".")[2], key.rsplit(".", 1)[1]
            weights |= {f"backbone.encoder.layer.{layer}.attention.{name}_proj.{kind}": part for name, part in zip("qkv", value.chunk(3))}
        else:
            weights[_rename(key)] = value
    model.load_state_dict(weights, strict=True)
    return model.eval().to(device)


def predict_small(image: np.ndarray, device: str | None = None) -> np.ndarray:
    """Same units as engine.depth.predict(...).raw: metres = focal length in pixels * raw / 300."""
    device = device or best_device()
    x = torch.from_numpy(((image / 255 - MEAN) / STD).transpose(2, 0, 1)).float()[None].to(device)
    with torch.inference_mode():
        metres = load_small(device)(pixel_values=x).predicted_depth[0].float().cpu().numpy().astype(float)
    return metres * 300 / (TRAINED_FOCAL * image.shape[1])
