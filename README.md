# HouseFished

**The flat looked huge online. See if its photos agree with each other.**

Give HouseFished the photos from a rental listing. It estimates how big the room really is, puts a real bed in it, and shows you where two photos of the same room don't agree.

It's for anyone renting in a city they can't visit first.

![A real empty bedroom in 3D with a true-size double bed](docs/bed.jpg)

## What it does

- **Real size, as a range.** Wall to wall in metres and feet. Never one exact number, because a photo can't give one.
- **The bed test.** A UK double or US queen at true size, inside a 3D model made from the photo. Slide it around and see how much floor is left.
- **What your eyes would see.** The same photo from the same spot, through a normal lens instead of a wide one.
- **Photos that don't agree.** "Photo 1 shows a door here. Photo 2 shows the same spot as plain wall." With the evidence, and a question to send the agent.
- **Your own photo.** A small AI model runs inside your browser and measures it in a few seconds. The photo never leaves your device.
- **"Can't tell" is a real answer.** It never says who is right, or why the photos differ.

![A door in photo 1, and plain wall in the same spot in photo 2](docs/photos.jpg)

## How well it works

<!-- results: written by eval/report.py -->
| What was tested | Result |
| --- | --- |
| Distance to a side wall, 23 real rooms | typically 8.1% off, worst 23.7%. The range held the truth in 37 of 40 photos |
| Ceiling height, 13 real rooms | typically 3.2% off, worst 11.4%. The range held the truth in 22 of 25 photos |
| Tape measure between two spots, 79 real rooms | typically 6.7% off. The range held the truth for 2306 of 2560 random distances |
| False alarms on untouched pairs of photos | 0 of 71 in real rooms, 0 of 36 in drawn rooms |
| Painted-over doors and windows caught | 6 of 10 in real rooms, 7 of 12 in drawn rooms |
| Gemini's star in the corner | 0 false alarms on 777 real photos. Found 726 of 777 stars that we pasted in |
<!-- /results -->

All numbers, including the bad ones, are in [`eval/RESULTS.md`](eval/RESULTS.md), with the command that makes each of them again. The real rooms were measured by laser scanners and depth cameras, and come from two public collections.

## How it works

![How a photo becomes a room, and how two photos are compared](docs/how.jpg)

1. **Depth.** [Depth Anything 3](https://github.com/ByteDance-Seed/Depth-Anything-3) estimates how far away every point is. Its output has to be multiplied by the lens, which a listing never tells you.
2. **The lens.** Width is pixels × distance ÷ focal length, and distance is focal length × output ÷ 300, so for sideways sizes the lens cancels out. For everything else, the room gives its own lens away: only the right one makes the walls meet at 90 degrees. (`engine/rooms.py`)
3. **Real walls only.** Cupboards have flat fronts too. A size is only claimed between surfaces that run off the edge of the photo and have almost nothing behind them. (`engine/walls.py`)
4. **An honest range.** The range is as wide as the mistakes we made on real rooms with known sizes.
5. **Two photos, one room.** Three independent methods propose where both cameras stood: a 3D model that sees both photos, small matching details, and the room's own walls used as a ruler. A placement counts only if two different methods agree on it and the photos back it up. (`engine/place.py`)
6. **Is the door still there?** The same spot is cut out of both photos and turned so you look at it straight on. If one shows a door and hardly any edges are left in the other, and enough around it matches, then the photos don't agree. If any step is unsure, the answer is "can't tell". (`engine/look.py`, `engine/compare.py`)

The big models run on our own computer, and the prepared samples are plain files. Your own photo is measured by a smaller model with onnxruntime-web, on your device. So the site needs no server.

## Run it

```bash
npm install
npm run dev
```

That is all you need for the site. To rebuild the samples or run the tests you also need Python 3.12, [uv](https://docs.astral.sh/uv/), Google Chrome, and the model files in `models/`:

```bash
uv sync
.venv/bin/python -m pytest -q      # the geometry and the rules
npm test                           # the web code
npm run test:site                  # the site in real Chrome, desktop and phone
.venv/bin/python tools/get_data.py # the public photo collections, for the tests in eval/
```

## Limits

- Sizes are estimates, not a survey. Ask for the measurements in writing.
- The check for photos that don't agree needs models that are too big for a browser. So the site shows it on prepared photos. Your own photo gets the size and the bed test.
- One photo never shows the wall behind the camera, so we don't guess the length of a room.
- It misses many edits, and "nothing found" doesn't mean the photos are unedited. We only tested removed doors and windows.
- Rooms that look alike, with the same paint and floor, are the hardest to tell apart.
- Wide lenses and staging are normal and legal. HouseFished never says anybody did something wrong.

## Built with

**Models:** Depth Anything 3 (Metric Large and Base, Apache 2.0), Depth Anything V2 Metric Small (Apache 2.0), Grounding DINO (Apache 2.0), ALIKED (BSD 3-Clause) with LightGlue (Apache 2.0).
**Code:** Next.js, React, three.js, onnxruntime-web, PyTorch, OpenCV. Licences for the code we include are in [`third_party/`](third_party/README.md). Test rooms are drawn with three-gpu-pathtracer. The typeface is National Park.
**Photos:** [MuSHRoom](https://github.com/TUTvision/MuSHRoom) (Tampere University, CC BY 4.0), [iBims-1](https://mediatum.ub.tum.de/1455541) (Technical University of Munich, CC BY 4.0) and [Poly Haven](https://polyhaven.com) (CC0, by Sergej Majboroda and Greg Zaal). We painted over the door in one MuSHRoom photo, and the site says so.

A coding agent (Claude Code) helped write the code.
