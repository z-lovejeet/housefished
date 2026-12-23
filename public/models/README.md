# The model that runs in a visitor's browser

`small-depth.onnx` is [Depth Anything V2 Metric Hypersim Small](https://huggingface.co/depth-anything/Depth-Anything-V2-Metric-Hypersim-Small), Apache 2.0 (see `LICENSE`).

What we changed: turned it into ONNX, stored its numbers in 8 bits instead of 32, built the colour step in, and rewrote the position step so it works for any photo shape.
`tools/export_small.py` does all of that and prints how much the answers change.
