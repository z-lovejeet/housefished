# HouseFished

**The flat looked huge online. Check its photos before you visit or pay.**

**Try it: [housefished.vercel.app](https://housefished.vercel.app)**

Give HouseFished a photo from a rental listing. It works out how big the room really is, puts your bed in it, and shows what the photo does to look better than the room. Then it writes the message to the agent for you.

It's for anyone renting in a city they can't visit first.

![A real empty bedroom in 3D with a true-size double bed](docs/bed.jpg)

## What it does

- **Real size.** Wall to wall, ceiling, and camera to far wall. The best estimate first, then the range the truth lies in nine times out of ten.
- **Will your bed fit?** Four bed sizes, drawn at true size in a 3D model made from the photo. The furniture in the photo is taken out first.
- **A tape measure.** Drag its two ends anywhere on the photo: the wall for your desk, the window for your curtains.
- **More exact with one door.** Tell it one length you know, such as the height of a door, and every other size gets corrected.
- **What the lens does.** "Everything looks about 1.6 times further away than in a normal phone photo."
- **Marks of AI.** It points out the star that Google's Gemini puts on its pictures, and labels inside the photo file.
- **Does the listing's own size fit?** Paste "3.5m x 4.2m" and it checks if this photo can be that room.
- **Photos that don't agree.** "Photo 1 shows a door here. Photo 2 shows the same spot as plain wall." With the evidence. (On prepared photos, see Limits.)
- **Your photo stays with you.** The AI models run inside your browser. Nothing is uploaded.
- **"Can't tell" is a real answer.** It never says that somebody did something wrong.

![A visitor's photo with every check next to it](docs/own.jpg)

## How well it works

<!-- results: written by eval/report.py -->
| What was tested | Result |
| --- | --- |
| Distance to a side wall, 23 real rooms | typically 8.1% off, worst 23.7%. The range held the truth in 39 of 41 photos |
| Ceiling height, 13 real rooms | typically 3.2% off, worst 11.4%. The range held the truth in 22 of 25 photos |
| Tape measure between two spots, 79 real rooms | typically 6.6% off. The range held the truth for 2270 of 2520 random distances |
| The same, once you type in one true length, such as a door | typical error of a photo: side wall 10.1% down to 6.8%, ceiling 3.3% down to 1.9% |
| False alarms on untouched pairs of photos | 0 of 71 in real rooms, 0 of 36 in drawn rooms |
| Painted-over doors and windows caught | 6 of 10 in real rooms, 7 of 12 in drawn rooms |
| Gemini's star in the corner | 0 false alarms on 777 real photos. Found 726 of 777 stars that we pasted in |
<!-- /results -->

All numbers, including the bad ones, are in [`eval/RESULTS.md`](eval/RESULTS.md), with the command that makes each of them again. The real rooms were measured by laser scanners and depth cameras, and come from two public collections. None of them helped to set our rules.

## How it works

![How a photo becomes a room, and how two photos are compared](docs/how.jpg)

1. **Depth.** [Depth Anything 3](https://github.com/ByteDance-Seed/Depth-Anything-3) estimates how far away every point is. We squeezed it from 1.3 GB to 201 MB so that it runs in a browser, and tested that it's still as accurate. A 27 MB model gives a quick first look while it downloads. (`tools/export_large.py`)
2. **The lens.** Listings don't say which lens was used, and without it nobody knows how deep a room is. But rooms are square, so the right lens is the one that makes floor, walls and ceiling square to each other. (`engine/lens.py`)
3. **Real walls only.** Cupboards have flat fronts too. A size is only claimed between surfaces that run off the edge of the photo and have almost nothing behind them. The door frame you're photographing from doesn't count. (`engine/walls.py`)
4. **An honest range.** The range is as wide as the mistakes we made on real rooms with known sizes.
5. **The star.** Gemini's star always sits the same distance from the corner, counted in its own size. So there's one place to look for each size, and there we check its outline. (`engine/star.py`)
6. **Two photos, one room.** Three independent methods propose where both cameras stood: a 3D model that sees both photos, small matching details, and the room's own walls used as a ruler. A placement counts only if two of them agree and the photos back it up. Then the same spot is cut out of both photos, turned so you look at it straight on, and compared. (`engine/place.py`, `engine/look.py`, `engine/compare.py`)

The measuring code exists twice, in Python for the tests and in TypeScript for the browser. A test checks that both give the same answers.

## Run it

```bash
npm install
npm run dev
```

That is all you need for the site. There is no server, no database and no key. [`docs/deploy.md`](docs/deploy.md) says how to put it online for free.

To rebuild the samples or run the tests you also need Python 3.12, [uv](https://docs.astral.sh/uv/), Google Chrome, and the model files in `models/`:

```bash
uv sync
.venv/bin/python -m pytest -q      # the geometry and the rules
npm test                           # the web code
npm run test:site                  # the site in real Chrome, desktop and phone
.venv/bin/python tools/get_data.py # the public photo collections, for the tests in eval/
```

## Limits

- Sizes are estimates, not a survey. Ask for the measurements in writing.
- One photo never shows the wall behind the camera. So you get the distance to the far wall, not the length of the room. It's also our weakest number.
- Comparing two photos needs models that are too big for a browser. So the site shows that on prepared photos.
- It finds one visible AI mark, Gemini's star, and the standard labels in the file. Many websites remove those labels, and the star can be switched off. "Nothing found" proves nothing.
- The photo comparison misses many edits. We only tested removed doors and windows. Rooms that look alike are the hardest to tell apart.
- We tested the site in Chrome and in Safari on a simulated iPhone, not on a real phone. Phones get the quick look first, and the accurate model when you ask for it.
- Wide lenses and staging are normal and legal. HouseFished never says anybody did something wrong.

## Built with

**Models:** Depth Anything 3 (Metric Large and Base, Apache 2.0), Depth Anything V2 Metric Small (Apache 2.0), Grounding DINO (Apache 2.0), ALIKED (BSD 3-Clause) with LightGlue (Apache 2.0).
**Code:** Next.js, React, three.js, onnxruntime-web, PyTorch, OpenCV. Licences for the code we include are in [`third_party/`](third_party/README.md). Test rooms are drawn with three-gpu-pathtracer. The typeface is National Park.
**Photos:** [MuSHRoom](https://github.com/TUTvision/MuSHRoom) (Tampere University, CC BY 4.0), [iBims-1](https://mediatum.ub.tum.de/1455541) (Technical University of Munich, CC BY 4.0) and [Poly Haven](https://polyhaven.com) (CC0, by Sergej Majboroda and Greg Zaal). We painted over the door in one MuSHRoom photo, and the site says so. One example picture was made with Google's Gemini, and the site says that too.

A coding agent (Claude Code) helped write the code.

## Licence

Our code is under the [MIT licence](LICENSE). The models, photos and included code keep their own licences, named above.
