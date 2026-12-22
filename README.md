# HouseFished

**The flat looked huge online. See if its photos agree with each other.**

Give HouseFished the photos from a rental listing. It estimates how big the room really is, puts a real bed in it, and shows you where two photos of the same room don't agree.

It's for anyone renting in a city they can't visit first.

## What it does

- **Real size, as a range.** Wall to wall in metres and feet. Never one exact number, because a photo can't give one.
- **The bed test.** A UK double or US queen at true size, inside a 3D model made from the photo. Slide it around and see how much floor is left.
- **What your eyes would see.** The same photo from the same spot, through a normal lens instead of a wide one.
- **Photos that don't agree.** "Photo 1 shows a window here. Photo 2 shows the same spot as plain wall." With the evidence, and a question to send the agent.
- **"Can't tell" is a real answer.** It never says who is right, or why the photos differ.

## How it works

1. **Depth.** [Depth Anything 3](https://github.com/ByteDance-Seed/Depth-Anything-3) estimates how far away every point is. Its output has to be multiplied by the lens, which a listing never tells you.
2. **The lens cancels out.** Width is pixels × distance ÷ focal length, and distance is focal length × output ÷ 300. So when a photo faces a wall, its width comes out nearly the same whatever lens you assume. In corner photos the room gives its own lens away: only the right one makes the walls meet at 90 degrees. (`engine/rooms.py`)
3. **An honest range.** The range is as wide as the mistakes made on rooms with known sizes.
4. **Two photos, one room.** Three methods propose where both cameras stood: a 3D model, matched points, and the room's own walls used as a ruler. A placement counts only if four separate checks agree. One is the slide test: count the small details that line up, slide a photo a little, and count again. (`engine/place.py`)
5. **Should the window be there?** If the window must be visible in the other photo, nothing blocks it, the detector finds none, the spot looks like plain wall, *and* something else on that wall matches, then the photos don't agree. If any step fails, the answer is "can't tell". (`engine/compare.py`)

Heavy models run on our own computer, and the prepared samples are plain files. The site needs no server to show them.

## How well it works

All numbers, including the bad ones, are in [`eval/RESULTS.md`](eval/RESULTS.md). A script writes that file from saved test results.

So far everything has been tested on **computer-drawn rooms**, where the true answer is known exactly. We haven't measured real rooms yet.

## Run it

```bash
npm install
npm run dev
```

To rebuild the samples or run the tests you also need Python 3.12, [uv](https://docs.astral.sh/uv/), Google Chrome, and the model files in `models/`:

```bash
uv sync
.venv/bin/python -m pytest -q
npm test
npm run sample
```

## Limits

- Sizes are estimates, not a survey. Ask for the measurements in writing.
- One photo never shows the wall behind the camera, so we don't guess the length of a room.
- "Nothing found" doesn't mean the photos are unedited.
- Rooms that look alike, with the same paint and floor, are the hardest to tell apart.

## Built with

Depth Anything 3 (Metric Large and Base), Grounding DINO, ALIKED with LightGlue, three.js, Next.js. Licences for the code we include are in [`third_party/`](third_party/README.md). Test rooms are drawn with three-gpu-pathtracer. The typeface is National Park.
