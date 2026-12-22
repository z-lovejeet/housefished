# Code from other projects

Only the files we need, copied with their licences. Every change we made is listed here.

| Folder | From | Commit | Licence | Our changes |
|---|---|---|---|---|
| `depth_anything_3/` | [ByteDance-Seed/Depth-Anything-3](https://github.com/ByteDance-Seed/Depth-Anything-3) | `3d835ec` | Apache 2.0 | Left out the app, benchmark, export and Gaussian splatting code. Removed the `@torch.jit.script` markers, which PyTorch 2.16 no longer has, and renamed one deprecated OmegaConf call. |
| `lightglue/` | [cvg/LightGlue](https://github.com/cvg/LightGlue) | `5a650c4` | Apache 2.0 | Left out SuperPoint, whose licence is non-commercial, and the other extractors. |

`lightglue/aliked.py` contains code from [Shiaoming/ALIKED](https://github.com/Shiaoming/ALIKED), BSD 3-Clause.
