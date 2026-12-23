# Results

Written by `python -m eval.report` from the saved test results. Nothing here is typed by hand.

## Real rooms

**No real room has been measured yet.** `eval/phase0.py` holds the rule, written before any real photo was seen. Until this part is filled in, treat everything below as a lab test.

## Room sizes, computer-drawn rooms

12 furnished rooms drawn with real light, so the true size is known exactly. **These are drawings, not real homes**, which are messier.
A width counts only when the photo shows both side walls.

| Photo | Measured | Photos where it could be measured | Typical error (median) | Worst error | Average lean |
| --- | --- | --- | --- | --- | --- |
| Facing a wall | Width | 12 of 12 | 9.4% | 16.5% | -8.6% |
| Facing a wall | Ceiling | 12 of 12 | 10.1% | 16.2% | -9.4% |
| From a corner | Width | 9 of 12 | 5.3% | 12.7% | -6.0% |
| From a corner | Ceiling | 12 of 12 | 6.5% | 11.4% | -7.3% |

Make it again: `node tools/draw/draw_rooms.mjs 101 112 && python -m eval.drawn`

## Photos that don't agree, computer-drawn rooms

In the edited photos only the window is painted over, the way a photo editor would do it. Everything else stays the same, pixel for pixel.

### Final test: rooms 501 to 512

The rules were committed before these photos were scored or looked at.

| Pairs | Number | Edit caught | Pairs with a false alarm | Nothing found, or can't tell | Not compared |
| --- | --- | --- | --- | --- | --- |
| Honest photos of one room | 12 |  | 0 | 11 | 1 |
| Honest, but the second photo looks the other way | 12 |  | 0 | 0 | 12 |
| Window painted over in one photo | 12 | 2 | 0 | 6 | 4 |
| Photos of two different rooms | 12 |  | 0 | 0 | 12 |

Make it again: `node tools/draw/draw_pairs.mjs 501 512 && python -m eval.agree`

### How we got here

Each version was locked, then tested on rooms it had never seen. When a version did badly, those rooms became practice rooms and the next version got fresh ones. We never went back to pick the best score.

The first form of version 3 was locked too, but never scored. Our own sample listing showed a false alarm that the tests had missed: an honest photo that looks the other way in the same room. We fixed that, and since then every test includes such photos.

| Version | Unseen rooms | Honest pairs with a false alarm | Edits caught | Different rooms compared by mistake |
| --- | --- | --- | --- | --- |
| 1. One 3D model places the photos | 301 to 312 | 0 of 12 | 2 of 12 | 0 of 12 |
| 2. Several methods, a fixed number of matching points | 401 to 412 | 0 of 12 | 1 of 12 | 1 of 12 |
| 3. The slide test (now) | 501 to 512 | 0 of 12 | 2 of 12 | 0 of 12 |

### Practice rooms: 201 to 212, 301 to 312 and 401 to 412

These rooms were used to choose the rules, so this score flatters us.

| Pairs | Number | Edit caught | Pairs with a false alarm | Nothing found, or can't tell | Not compared |
| --- | --- | --- | --- | --- | --- |
| Honest photos of one room | 36 |  | 0 | 34 | 2 |
| Honest, but the second photo looks the other way | 36 |  | 0 | 2 | 34 |
| Window painted over in one photo | 36 | 22 | 0 | 8 | 6 |
| Photos of two different rooms | 36 |  | 0 | 0 | 36 |

## What these tests can't tell you

- How it does on real photos: mirrors, clutter, open doors, heavy filters.
- How it does on other edits. Only removed windows were tested. A moved wall, a bigger room or new furniture were not.
- "Nothing found" doesn't mean the photos are unedited.
