# STATUS

Updated: 25 December 2026, 4 pm (IST). Hard deadline: 26 December, 3:30 am IST.

Full brief: `HOUSEFISHED.md` in this folder (kept out of git). Read sections 1, 5 and 16 first.

**The project lives on the builder's Seagate SSD**, in `Projects/Hackathon Projects/housefished`. The drive has to be plugged in to work on it.
The code is also on GitHub: https://github.com/z-lovejeet/housefished. Test photos, big models and notes are only on the SSD.

## Where we are
**The website is online: https://housefished.vercel.app** (Vercel, free Hobby plan, since 25 December). Every push to `main` on GitHub updates it by itself. On 23 December the builder tried it on a picture of a small room seen from the doorway (made with Gemini). It lost the
left wall, drew torn shards and missed the AI star. That led to version 2:
- **The accurate model runs in the browser** (Depth Anything 3 Metric Large, squeezed from 1.3 GB to 201 MB in 9 parts). A small one (27 MB) gives a quick look first. It starts by itself on
  computers with a graphics chip, and by a click on phones and others.
- **Walls from the doorway**, and **the lens from every surface** instead of only the corners.
- **Tape measure**, and **one known length** (a door) corrects everything else.
- **Checks on every photo:** what the lens does, Gemini's star, AI labels inside the file, the size in the listing, and a message to the agent.
- The furniture is taken out of the bed view, four bed sizes, best estimate first and then the range.
- The photo check (two photos that don't agree) is still on prepared photos only.
- On 24 December a photo with an arched window lost its right wall in the 3D view. Now window niches belong to their wall, only low furniture and hanging things are taken out, walls that
  aren't sure enough to measure are still drawn (`drawn` in `lib/measure/walls.ts`), and plain walls fill what the photo doesn't show. Checked by eye on 17 different room photos.
- On 25 December the download of the accurate model broke off twice on the live site, over a shaky connection. The old code started from zero, then gave up and blamed the device. Now
  every part carries on where it stopped (`lib/measure/download.ts`), and if the line stays dead, a button carries on later. `tests/web/download.test.ts` and "bad line" in the site test check it.

All results are in `eval/RESULTS.md`. **The gate from the brief passed.**

## Needed from the builder
1. Record the video. `docs/video.md` is the script.
2. Fill in Devpost with the text from `docs/devpost.md`, and press Submit.

## Rules to keep
- Commit messages carry no co-author lines. The builder is the only contributor.
- **Never tune on test rooms.** Lock a version in a commit, then score it once. Real test rooms: koivu, kokko, olohuone, sauna, vr_room, and iBims-1. Practice: the other five MuSHRoom rooms and Poly Haven.
  Drawn rooms 601 to 612 are used up. The next fresh ones are 701 to 712.
- If a result changes, run `-m eval.report`. It rewrites `eval/RESULTS.md` and the tables in README and `docs/devpost.md`. `tests/test_docs.py` says which sentence is out of date.
- `engine/lens.py`, `engine/walls.py` and `engine/star.py` have twins in `lib/measure/`. After a change run `python -m tests.test_walls`, then `npm test`.
- Wording: "these photos don't agree". Never "fake" or "fraud". A test checks the page for that.
- After 26 December don't change the live site unless it's broken. A push to `main` changes it, so don't push either.

## Commands
Use `.venv/bin/python`. `uv sync` rebuilds the environment.
- `-m pytest -q`, `npm test`, `npm run typecheck`
- `npm run dev`, `npm run build`. `npm run build:files` writes the whole site to `out/` as plain files
- `npm run test:site`: the site in real Chrome, desktop and phone, a minute and a half. Needs the site on port 3210, or give it an address. The bad line is only tried on this Mac
- `tools/get_data.py`: downloads the photo collections to `data/` (about 7 GB, checks fingerprints, safe to run again)
- `-m eval.real_sizes [browser|full|small]`: sizes in real rooms. The accurate model takes 10 minutes the first time, then seconds (answers are kept in `data/kept_sizes/`)
- `-m eval.marks`: the star finder, half a minute
- `-m eval.real_pairs`: the photo check on the five real test rooms, 6 minutes the first time. Add `practice` for the other five
- `node tools/draw/draw_pairs.mjs 601 612 && .venv/bin/python -m eval.agree`: the drawn test, 4 minutes to draw, 3 to score
- `-m engine.build_sample`: makes the samples again, a minute
- `tools/export_large.py`, `tools/export_small.py`: make the browser models again
- `-m tools.pictures.steps`, then `node tools/pictures/make.mjs`: all pictures in `public/how/` and `docs/`

Run one model job at a time: two don't fit in 16 GB and everything crawls.

## How the code is laid out
- `engine/`: `depth.py`, `small_depth.py`, `browser_depth.py` (the models), `lens.py`, `walls.py` (which walls a photo really shows), `star.py`, `rooms.py`, `place.py` (where both cameras stood),
  `look.py` (one spot straight on in two photos), `compare.py` (agree, disagree, can't tell), `see.py` (everything the models are asked)
- `lib/measure/`: the same lens, wall and star code for the browser, the worker that runs the models, and `notes.ts` (what a photo file says about itself)
- `lib/room/`: from a measured room to what the page says. `own.ts`, `known.ts` (one known length), `tape.ts`, `claim.ts` (sizes in listings), `message.ts`, `shell.ts` (the 3D surface)
- `components/`, `lib/scene/`: the page and the 3D view

## What we learned
- The lens from corners alone was typically 31% off on real phone photos in the practice rooms. From all surfaces it's 10%.
- Squeezing the big model to 4 bits costs no accuracy. A finer method (HQQ) made it bigger and worse.
- The small model draws every room as if through a 26 mm lens, so nothing can be said about the real lens with it.
- One known upright length helps side walls and ceilings, but not the far wall: that one depends on the lens.
- The third version of the photo check could compare only 6 of 30 real pairs. The fourth asks for two independent methods to agree and compares the spot straight on. That was the big step.
- A painted-over patch fools the depth model: it looks like a board right in front of the camera. So the check trusts what's around the spot.
- Its weak spot is rooms that look alike: 3 of 12 pairs of different drawn rooms were compared by mistake. No alarm came of it.

- In the 3D view, "not a known wall" must never mean "furniture". Very crowded rooms still leave some untidy pieces behind.

## If there's time
1. Two photos that a visitor brings. A vision API could compare them (`GROQ_API_KEY` in `.env.local`), but only if it raises no false alarms on our 81 real pairs. Untested.
2. A real phone. Tested so far: Chrome, and Safari in the iPhone simulator (iOS 27.2), where both models, the tape measure and the 3D room work.
3. More test rooms with removed windows. The real edits come from only two rooms.
