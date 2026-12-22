# STATUS

Updated: 22 December 2026, evening (IST). Submit on the evening of 24 December. Hard deadline: 26 December, 3:30 am IST (seen in the Devpost header on 22 December).

Full brief: `../../slay-hacks-2026/05-decision/build-files/HOUSEFISHED.md` (outside this repo). Read it first, especially sections 1, 12 and 13.

## Where we are
**Phase 0, waiting for the builder.** No model downloaded, no real photo tested, no numbers yet.

Needed from the builder:
1. Approval for the downloads.
2. Three rooms measured and photographed: see `photos/HOW-TO-MEASURE.md`. Numbers go in `eval/rooms.csv`.

## Phase 0 gate
Median width error under 20% and no room over 35%: go on.
20 to 30%: go on, but lead with contradictions.
Over 30%: stop, show the numbers, recommend FullTape (already built and live).

## Done
- `engine/rooms.py`: the brief's appendix code, copied unchanged. It compiles. Not run on anything yet.

## Found by reading the depth library's source, not yet tested
- The library returns raw output for `DA3METRIC-LARGE`, so our code must do metres = focal × output ÷ 300.
  Only its "nested" models scale it themselves. Confirm on a real photo using the measured phone-to-wall distance.
- The full package needs open3d, pycolmap and xformers. The metric model itself should run without them.

## Decisions
- Skip MapAnything (4.9 GB, untested on 16 GB) and SigLIP2 (1.5 GB) for now. DA3-BASE with matched points covers the first,
  and matching every pair of photos covers the second. Ask again only if a test shows we need them.
- Original photos are never committed. Remove GPS data from any photo before it becomes a sample.

## Next
1. Set up Python and get the approved downloads.
2. Write the simulated-room tests and check them against the brief's table.
3. Run phase 0 on the real photos and report every number.
