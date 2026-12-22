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

### Final test: rooms 401 to 412

The rules were committed before these rooms were drawn.

| Pairs | Number | Edit caught | Pairs with a false alarm | Nothing found, or can't tell | Not compared |
| --- | --- | --- | --- | --- | --- |
| Honest photos of one room | 12 |  | 0 | 12 | 0 |
| Window painted over in one photo | 12 | 1 | 0 | 3 | 8 |
| Photos of two different rooms | 12 |  | 0 | 1 | 11 |

Make it again: `node tools/draw/draw_pairs.mjs 401 412 && python -m eval.agree`

### Practice rooms: 201 to 212 and 301 to 312

These rooms were used to choose the rules, so the score flatters us.

| Pairs | Number | Edit caught | Pairs with a false alarm | Nothing found, or can't tell | Not compared |
| --- | --- | --- | --- | --- | --- |
| Honest photos of one room | 24 |  | 1 | 23 | 0 |
| Window painted over in one photo | 24 | 13 | 0 | 6 | 5 |
| Photos of two different rooms | 24 |  | 0 | 0 | 24 |

### The first version did much worse

It was locked and tested on rooms 301 to 312 when they were still unseen. It caught too little, so placing the photos was rebuilt, and those rooms became practice rooms.

| Pairs | Number | Edit caught | Pairs with a false alarm | Nothing found, or can't tell | Not compared |
| --- | --- | --- | --- | --- | --- |
| Honest photos of one room | 12 |  | 0 | 8 | 4 |
| Window painted over in one photo | 12 | 2 | 0 | 2 | 8 |
| Photos of two different rooms | 12 |  | 0 | 0 | 12 |

## What these tests can't tell you

- How it does on real photos: mirrors, clutter, open doors, heavy filters.
- How it does on other edits. Only removed windows were tested. A moved wall, a bigger room or new furniture were not.
- "Nothing found" doesn't mean the photos are unedited.
