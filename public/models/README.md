# The models that run in a visitor's browser

Both are Apache 2.0 (see `LICENSE`). They were turned into ONNX, with the colour step built in and the position step rewritten so it works for any photo shape.

| File | What it is | What we changed |
| --- | --- | --- |
| `small-depth.onnx`, 27 MB | [Depth Anything V2 Metric Hypersim Small](https://huggingface.co/depth-anything/Depth-Anything-V2-Metric-Hypersim-Small), for the quick first look | Numbers stored in 8 bits instead of 32. Made by `tools/export_small.py` |
| `large-depth/1.bin` to `9.bin`, 201 MB | [Depth Anything 3 Metric Large](https://huggingface.co/depth-anything/DA3METRIC-LARGE), the accurate one | Most numbers stored in 4 bits, the rest in 8. Cut into parts, because some hosts don't take big files. Made by `tools/export_large.py` |

Both scripts print how much the answers change. `eval/RESULTS.md` says how far off each model is in real rooms.
