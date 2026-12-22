# STATUS

Updated: 22 December 2026, evening (IST). Submit on the evening of 24 December. Hard deadline: 26 December, 3:30 am IST (seen in the Devpost header on 22 December).

Full brief: `../../slay-hacks-2026/05-decision/build-files/HOUSEFISHED.md` (outside this repo). Read it first, especially sections 1, 12 and 13.

## Where we are
**Phase 0 is ready to run. Waiting for the builder's photos and tape measurements.** No real photo tested yet, so no real accuracy number exists.

Needed from the builder: three rooms measured and photographed, see `photos/HOW-TO-MEASURE.md`.
Then put the numbers in `eval/rooms.csv`, the photos in `photos/room1` to `room3`, and run `python -m eval.phase0`.

## Phase 0 gate
Median width error under 20% and no room over 35%: go on.
20 to 30%: go on, but lead with contradictions.
Over 30%: stop, show the numbers, recommend FullTape (already built and live).

## Commands
Use `.venv/bin/python`. `uv sync` rebuilds the environment.
- `-m pytest -q`: 21 tests, about 9 seconds
- `-m eval.simulate`: 960 simulated photos, about 50 seconds, writes `eval/simulation.json`
- `npm run typecheck` and `npm test`: the web code, 17 tests, under a second
- `-m eval.phase0`: the real-room test, writes `eval/phase0.json`

## Done (tested)
- `engine/rooms.py`: the brief's geometry. `find_lens` is 4 times faster (directions worked out once, every 2nd pixel). Same lens accuracy on 80 simulated photos.
- `engine/simroom.py`, `eval/simulate.py`: our own simulated rooms. Typical width error 5 to 7%, like the brief. **Quote our numbers, not the brief's**, because no script for those exists.
- `engine/depth.py`: DA3 Metric on this Mac. 0.3 s a photo, 2.2 GB, GPU and CPU agree.
- `eval/phase0.py`: the gate. **Its rule was committed before any real photo was seen. Don't change it after seeing results.**
- All approved downloads are in `models/` (not in git): DA3 Metric, DA3-BASE, Grounding DINO, ALIKED and LightGlue weights. Of the web packages, only TypeScript and Node types are installed.

## Found so far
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
- Original photos are never committed. Remove GPS data from any photo before it becomes a sample.

## Next
1. Run phase 0 on the real photos and report every number, good or bad.
2. If it passes: phase 1, one sample end to end. 9 or more extra rooms are needed for honest ranges.
