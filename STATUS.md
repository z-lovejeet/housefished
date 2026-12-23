# STATUS

Updated: 23 December 2026, evening (IST). Submit on the evening of 24 December. Hard deadline: 26 December, 3:30 am IST.

Full brief: `HOUSEFISHED.md` in this folder (kept out of git). Read sections 1, 5 and 16 first.

**The project lives on the builder's Seagate SSD since 23 December**, in `Projects/Hackathon Projects/housefished`. The drive has to be plugged in to work on it.
The SSD holds the only copy until the repo is on GitHub.

## Where we are
**The website is finished and tested on this Mac. It isn't online yet.** It has:
- A real empty bedroom (Poly Haven) and a computer-drawn one, each in 3D with a true-size bed.
- "Your own photo": a small AI model (27 MB) runs in the visitor's browser. The photo is never sent anywhere. There is a hotel room photo to try it on.
- The photo check on real photos (MuSHRoom): a door in photo 1, plain wall in photo 2. We painted it over ourselves, and the page says so.
- Accuracy, with every number read from the files in `eval/`.

All results are in `eval/RESULTS.md`. In short, on real rooms: side walls typically 8.5% off (29 rooms), ceilings 3.7% (17 rooms), no false alarms on 71 untouched pairs,
6 of 10 painted-over doors caught. **The gate from the brief passed.**

## Needed from the builder
1. A yes to publishing: a public GitHub repo and Vercel. Nothing has been pushed or deployed.
2. A licence for the repo. MIT is the usual choice.
3. Record the video (`docs/video.md` is the script), fill in Devpost (`docs/devpost.md` is the text, put the live link in), and press Submit.
4. Delete the Groq and Gemini keys that were pasted into the chat. They were never used or saved. The site needs no keys.

## Rules to keep
- **Never tune on test rooms.** Lock a version in a commit, then score it once. Real test rooms: koivu, kokko, olohuone, sauna, vr_room. Practice: the other five.
  Drawn rooms 601 to 612 are used up. The next fresh ones are 701 to 712.
- If a result changes, run `-m eval.report`. It rewrites `eval/RESULTS.md` and the tables in README and `docs/devpost.md`. `tests/test_docs.py` says which sentence is out of date.
- Wording: "these photos don't agree". Never "fake" or "fraud". A test checks the page for that.
- After 26 December don't change the live site unless it's broken.

## Commands
Use `.venv/bin/python`. `uv sync` rebuilds the environment.
- `-m pytest -q`: 66 tests, 15 seconds
- `npm test`: 52 tests of the web code, a second. `npm run typecheck`
- `npm run dev`, `npm run build`
- `npm run test:site`: 34 checks in real Chrome, desktop and phone, about 40 seconds. Needs the site on port 3210, or give it an address.
  If the numbers don't match on `npm run dev`, restart the server first: it can hold on to an old file.
- `tools/get_data.py`: downloads the photo collections to `data/` (about 7 GB, checks fingerprints, safe to run again)
- `-m eval.real_sizes`, `-m eval.real_sizes small`: sizes in real rooms, a minute each
- `-m eval.real_pairs`: the photo check on the five real test rooms, 6 minutes the first time. Add `practice` for the other five
- `node tools/draw/draw_pairs.mjs 601 612 && .venv/bin/python -m eval.agree`: the drawn test, 4 minutes to draw, 3 to score
- `-m eval.practice_real`, `-m eval.practice_things`: the evidence that the limits in `engine/place.py` and `engine/compare.py` were chosen from
- `-m tools.real_samples && .venv/bin/python -m engine.build_sample`: makes the samples again
- `tools/export_small.py`: makes the browser model again. `-m eval.small_scale` sets its scale
- `-m tools.pictures.steps`, then `node tools/pictures/make.mjs`: the pictures in `public/how/` and `docs/`

The models' answers are kept in `data/kept/`, so a repeated test takes seconds. Run one model job at a time: two don't fit in 16 GB and everything crawls.

## How the code is laid out
- `engine/`: `depth.py` and `small_depth.py` (the models), `rooms.py` (lens, room axes), `walls.py` (which walls a photo really shows), `place.py` (where both cameras stood),
  `look.py` (one spot straight on in two photos), `compare.py` (agree, disagree, can't tell), `see.py` (everything the models are asked)
- `lib/measure/`: the same lens and wall code for the browser, and the worker that runs the small model. `tests/web/walls.test.ts` compares it with the Python code
- `lib/room/`, `lib/scene/`, `components/`: from a measured room to the page
- `lib/vision/`: a Groq to Gemini chain for a second opinion. Tested with fake servers only, **not used by the site**. Take it out before publishing, or connect it

## What we learned
- The third version of the photo check never raised a false alarm, but on real photos it could compare only 6 of 30 pairs. The fourth asks for two independent methods to agree
  and compares the spot straight on. That was the big step.
- A painted-over patch fools the depth model: it looks like a board right in front of the camera. So the check trusts what's around the spot.
- Its weak spot is rooms that look alike: 3 of 12 pairs of different drawn rooms were compared by mistake, and one long meeting room was placed the wrong way round. No alarm came of it.
- The small model always "sees" a lens of about 60 degrees, so the page never claims to know the lens of a visitor's photo.
- Typing in a known ceiling height didn't help on real photos, so the site doesn't ask for it.
- iPhone photos are upright and never show both side walls. That's why sizes are tested one side at a time.

## If there's time
1. The photo check in the browser. It needs matching and a detector there.
2. Better sizes for visitors' photos: a bigger model (about 340 MB) as an option. It can't be hosted on Vercel's free plan.
3. More test rooms with removed windows. The real edits come from only two rooms.
