# STATUS

Updated: 23 December 2026 (IST). Submit on the evening of 24 December. Hard deadline: 26 December, 3:30 am IST (seen in the Devpost header on 22 December).

Full brief: `../../slay-hacks-2026/05-decision/build-files/HOUSEFISHED.md` (outside this repo). Read it first, especially sections 1, 12 and 13.

## Where we are
**The website works on this Mac** (not online yet): room size, 3D room with a true-size bed, and the check for photos that don't agree.
It runs on one computer-drawn listing with three photos, labelled as drawn on the page. We painted over the window in photo 2 ourselves, and the page says so.
All scores are in `eval/RESULTS.md`, written by `python -m eval.report`.
**The builder can't photograph or measure rooms (said on 23 December).** So phase 0 now uses real rooms that others measured with lasers:
- MuSHRoom (Tampere University, CC BY 4.0): ten real rooms, iPhone photos with true depth and camera positions, checked against a Faro laser scanner.
- iBims-1 (Technical University of Munich, CC BY 4.0): 100 real photos with laser-scanner depth.
- Poly Haven (CC0): real bedrooms and empty rooms, for samples we may show and edit.
None of them is in the list of collections Depth Anything 3 was trained on (table 1 and the metric section of its paper).

**The rules for these tests were committed before anything was downloaded.** They are in the first lines of `eval/real_sizes.py` and `eval/real_pairs.py`. Don't change them after seeing results.
Waiting for the builder's yes to the downloads. They go in `data/` (not in git): `data/mushroom/`, `data/ibims/`, `data/polyhaven/`.
After downloading MuSHRoom: mark each room's windows and doors by hand in `eval/real_marks.json`, as {"room": [{"photo", "thing", "corners"}]}, before running `eval.real_pairs`.

Needed from the builder:
- A yes to the download list.
- Delete the Groq and Gemini keys pasted into the chat. They were never used or saved. New ones aren't needed yet.

## Phase 0 gate
Median width error under 20% and no room over 35%: go on.
20 to 30%: go on, but lead with contradictions.
Over 30%: stop, show the numbers, recommend FullTape (already built and live).

## Commands
Use `.venv/bin/python`. `uv sync` rebuilds the environment.
- `-m pytest -q`: 56 tests, about 10 seconds
- `-m eval.real_sizes` and `-m eval.real_pairs`: the real-room tests. They need the files in `data/`
- `-m eval.simulate`: 960 simulated photos, about 50 seconds, writes `eval/simulation.json`
- `npm run dev`, `npm run build`: the site
- `npm run typecheck` and `npm test`: the web code, 32 tests, under a second
- `npm run test:site`: 22 checks in real Chrome, desktop and phone, about 15 seconds. Needs the site running on port 3210, or give it an address.
  One check compares the numbers on the page with the saved results. If it fails on `npm run dev`, restart the server first: it can hold on to an old file.
- `npm run sample`: draws the sample room, measures it, writes `public/samples/`, about 2 minutes. `-m engine.build_sample` alone, without drawing, is 30 seconds
- `node tools/draw/draw_pairs.mjs 501 512 && .venv/bin/python -m eval.agree`: the photo-check test. Drawing takes about 7 minutes the first time, scoring 4 to 5
- `-m eval.report`: writes `eval/RESULTS.md`
- `node tools/draw/draw_rooms.mjs 101 112 && .venv/bin/python -m eval.drawn`: the drawn-room test, about 4 minutes the first time, then 20 seconds. Writes `eval/drawn.json`
- `-m eval.phase0`: the real-room test, writes `eval/phase0.json`

## Done (tested)
- `engine/rooms.py`: the brief's geometry. `find_lens` is 4 times faster (directions worked out once, every 2nd pixel). Same lens accuracy on 80 simulated photos.
- `engine/simroom.py`, `eval/simulate.py`: our own simulated rooms. Typical width error 5 to 7%, like the brief. **Quote our numbers, not the brief's**, because no script for those exists.
- `engine/depth.py`: DA3 Metric on this Mac. 0.3 s a photo, 2.2 GB, GPU and CPU agree.
- `eval/phase0.py`: the gate. **Its rule was committed before any real photo was seen. Don't change it after seeing results.**
- All approved downloads are in `models/` (not in git): DA3 Metric, DA3-BASE, Grounding DINO, ALIKED and LightGlue weights. Web packages are installed with npm.

- `tools/draw/`: draws furnished rooms with real light (path tracing in the installed Chrome, about 9 seconds a photo). Every size is known exactly.
- `eval/drawn.py`: 12 random drawn rooms, one photo facing a wall and one from a corner. **Not real rooms**, and the page says so.
- `engine/build_sample.py`: photo to `listing.json` plus a depth file. Ranges come from the errors on the drawn rooms, until there are 9 real ones.
- `lib/room/`: photo and depth to a 3D surface, bed test, rounding. `lib/scene/`: the three.js stage. `components/RoomTest.tsx`: the page's main part.

- `engine/place.py`: where both cameras stood. Three methods propose, and four checks must agree (depth, colour, slide test, facing).
- `engine/compare.py`: agree, disagree or can't tell, for each window, door and fireplace. `engine/agree.py` holds the geometry, `engine/see.py` the models.
- `components/PhotoCheck.tsx`: two photos side by side, the spot circled in red pencil, how we know, and a question to copy.

## The photo check: how it got here
Each version was locked in a commit, then scored on drawn rooms it had never seen. **Keep doing this: change a rule, then draw fresh rooms (601 to 612 next).**
1. One 3D model places the photos: 0 false alarms, 2 of 12 edits caught.
2. A fixed number of matching points: 0 false alarms, 1 of 12 caught. Bare rooms can't have that many points.
3. The slide test: never scored on unseen rooms. The sample itself showed a false alarm: a photo looking the other way in the same room.
   The tests had no such photos. Now every room has one (`c.jpg`).
4. Now: the big model must agree which way the cameras faced, and something else on the same wall must match before any alarm.
   **On unseen rooms 501 to 512: 0 false alarms in 24 honest pairs, 0 of 12 different-room pairs compared, and 2 of 12 edits caught.**
   8 of the 12 edited pairs were placed. The misses: 4 not placed, 3 where the detector wasn't sure the drawn window was a window, 3 partly hidden.
   So it is safe but misses most edits. Drawn windows have flat grey glass, so test on real photos before tuning again.

Two mistakes in my own test photos were fixed on the way: "edited" rooms had changed colours and light everywhere, not only at the window.

## Found so far
- **Drawn rooms, photo facing a wall: typical width error 9.4%, worst 16.5%, both walls found in 12 of 12.** All 12 came out too small.
- **Width and ceiling errors move together** (for example -14.0 and -14.7%, -16.5 and -16.2%). So one thing of known height, such as a door, should fix most of the error. Try this next for size.
- Corner photos: the lens came out 1 to 11.3 degrees too narrow in 12 of 12, never too wide. In photos facing a wall it can't be found, as expected.
- three-gpu-pathtracer 0.0.31 needs WebGPU and `three/webgpu`, not the old WebGL class.
- The model gives raw output, so metres = focal x output / 300 is ours to do. Read in the library's source. Still to confirm on a real photo with the phone-to-wall distance.
- The trust value works when depth errors are smooth and fails when there is pixel noise (0.2% is enough). Check which kind real photos have.
- Dry run on three **drawn** rooms (bare boxes): sizes came out 32 to 45% too small. Not evidence about real rooms, but watch for the same bias.
  The corner method found the wide lens well there: 97.5, 105 and 97.5 degrees, truth 98.2. For the normal lens it was 8 to 13 degrees too wide.
- `HF_HOME` in the builder's `.zshrc` points to an external drive that may be unplugged. Set `HF_HOME="$PWD/models/.hf"` for any `hf` command here.
  pnpm's store is on the same drive, so this project uses npm.

## Hosting plan (22 December)
- No depth model runs on Vercel. Samples are made on the Mac and served as plain files. They never call an outside service.
- Window and door check on uploads: `lib/vision/`, a small server function. Groq (`qwen/qwen3.8-27b`) first, then Gemini 3.5 Flash-Lite, then "can't check right now".
  It moves on only when a provider fails, never because the answer was "can't tell".
- **Free Gemini keys never get visitors' photos.** Google's free terms allow product use and human review, and require a paid key for users in the EU, UK or Switzerland.
  Set `GEMINI_KEY_IS_PAID=true` only if billing is on. Paid price: $0.30 in, $2.50 out per million tokens.
- Groq free limits on 22 December: 10 requests and 8,000 tokens a minute, 100 requests and 200,000 tokens a day, 3 photos a request, 2,048 tokens a photo. The model is a "preview".
- `lib/vision/` is tested with fake servers only (17 tests). **Not yet tried with a real key.** The request formats come from the providers' docs.
- Proposed, waiting for the builder's yes: a small depth model in the visitor's browser for uploads
  (`Depth-Anything-V2-Metric-Hypersim-Small`, 99 MB, Apache 2.0). Compare it with the big model on the measured rooms first. Not downloaded.

## Decisions
- Skip MapAnything (4.9 GB, untested on 16 GB) and SigLIP2 (1.5 GB) for now. DA3-BASE with matched points covers the first,
  and matching every pair of photos covers the second. Ask again only if a test shows we need them.
- `samples/` may hold drawn photos only. Original photos are never committed. Remove GPS data from any photo before it becomes a sample.

## Next
1. Run `eval.real_sizes` on the real rooms. The gate still stands: if it fails, stop and show the numbers.
2. Run `eval.real_pairs`. Every untouched pair is honest, so any alarm there is a false one.
3. Use doors to correct the size. Decide the rule on drawn rooms, then test it on real ones.
4. When the new keys are in `.env.local`: use `lib/vision` as a second opinion before an alarm. Try it on drawn photos first.
5. Ask before putting it online on Vercel, and before pushing to GitHub. The builder picks a licence for the repo.
