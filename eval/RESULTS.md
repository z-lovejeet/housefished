# Results

Written by `python -m eval.report` from the saved test results. Nothing here is typed by hand.

The real rooms come from two public collections, measured by laser scanners and depth cameras: MuSHRoom (Tampere University) and iBims-1 (Technical University of Munich),
both CC BY 4.0. Neither is on the list of collections that our depth model says it was trained on. The rules for choosing photos and scoring them were
committed before we looked at our own results, and the few later changes are marked in the scripts.

## Room sizes in real rooms

| What | Real rooms | Photos it could measure | Typical error (median room) | Worst room | Photos where the range held the truth |
| --- | --- | --- | --- | --- | --- |
| Distance to one side wall | 29 | 61 of 73 | 8.5% | 30.0% | 54 of 61 |
| Ceiling height | 17 | 45 of 48 | 3.7% | 10.9% | 38 of 45 |
| Wall to wall | 1 | 1 of 1 | 3.4% | 3.4% | too few rooms |

A room's error is the middle one of its photos. A photo counts as "can't tell" when we don't find the wall, and that is not counted as an error.

**Only one public photo truly shows both side walls**, so we test one side at a time. A room's width is two such distances added up, found by the same code in the same photo.
The go or stop rule from the start of the project asked for a typical error under 20% and no room over 35%. For side walls: **pass**.

The range is always tested on rooms it hasn't seen: each room's range is made only from the mistakes in the other rooms. Like on the site, it is made from rooms whose
lens was found the same way.

### Finding the lens helps

Listing photos don't say what lens was used. The right lens is the one that makes the room's corners square.

| Distance to one side wall | Real rooms | Typical error | Worst room |
| --- | --- | --- | --- |
| The corners gave the lens away | 22 | 7.7% | 22.4% |
| The lens had to be guessed | 12 | 16.2% | 30.8% |

### Every real room

| Room | Side wall | Ceiling | Wall to wall |
| --- | --- | --- | --- |
| activity | +6.7% | +4.3% |  |
| classroom | +5.9% | +2.7% |  |
| coffee_room | +13.6% | +9.2% |  |
| computer | +6.6% | +8.5% |  |
| honka | +5.0% | +3.2% |  |
| koivu | +5.7% | +7.2% |  |
| kokko | -5.1% | +2.9% |  |
| olohuone | -7.7% | +2.8% |  |
| sauna | -3.4% | +2.8% |  |
| vr_room | +11.5% | +10.9% |  |
| corridor_01 | +2.0% |  | -3.4% |
| corridor_08 | -22.4% |  |  |
| corridor_09 | -14.9% |  |  |
| kitchen_06 | +9.0% |  |  |
| lab_08 | +8.3% |  |  |
| lab_09 | -1.5% |  |  |
| lab_10 | +8.5% |  |  |
| lectureroom_01 | -17.2% |  |  |
| lectureroom_02 | -27.9% |  |  |
| lectureroom_08 | -30.0% |  |  |
| livingroom_02 | -16.1% |  |  |
| livingroom_03 | +13.4% |  |  |
| livingroom_06 | -18.0% |  |  |
| livingroom_07 | -0.4% |  |  |
| meetingroom_04 | can't tell |  |  |
| office_03 | can't tell |  |  |
| office_06 | +0.3% |  |  |
| restaurant_05 | -4.6% |  |  |
| restaurant_06 | +21.2% |  |  |
| restaurant_09 | +20.2% |  |  |
| storageroom_06 | -15.3% |  |  |
| corridor_02 |  | -3.7% |  |
| corridor_03 |  | +0.1% |  |
| factory_02 |  | -0.1% |  |
| factory_03 |  | -4.2% |  |
| lab_05 |  | +4.6% |  |
| livingroom_08 |  | +4.5% |  |
| restaurant_02 |  | +0.5% |  |

Make it again: `python tools/get_data.py && python -m eval.real_sizes`

## The small model that runs in a visitor's browser

A visitor's own photo is measured on their own device by a much smaller model. Its scale was set on other photos, and those rooms are left out here.

| What | Real rooms | Photos it could measure | Typical error (median room) | Worst room | Photos where the range held the truth |
| --- | --- | --- | --- | --- | --- |
| Distance to one side wall | 13 | 22 of 49 | 9.9% | 35.8% | 20 of 22 |
| Ceiling height | 9 | 18 of 24 | 6.3% | 27.4% | too few rooms |
| Wall to wall | 0 | 0 of 1 |  |  |  |

An idea that didn't work: we hoped that typing in a known ceiling height would make the other sizes much surer. In the 8 photos where we could try it, the typical error of the side wall went from 17.9% to 16.2% and the worst from 31.4% to 39.2%. So the site doesn't offer it.

Make it again: `python -m eval.small_scale && python -m eval.real_sizes small`

## Photos that don't agree, real rooms

81 pairs from 5 rooms that were kept aside while this version was developed: koivu, kokko, olohuone, sauna, vr_room. In the edited photos a window or door is painted over in the
colours of its wall. The 10 edited pairs come from only 2 rooms, because in the others no marked window or door was in full view in two photos that fit the rules.
The third version had been run on untouched photos of these rooms before (see below), but nothing in this version was chosen on them.

| Pairs | Number | Edit caught | Pairs with a false alarm | Nothing found, or can't tell | Not compared |
| --- | --- | --- | --- | --- | --- |
| Honest photos of one room | 46 |  | 0 | 23 | 23 |
| Honest, but the second photo looks the other way | 20 |  | 0 | 1 | 19 |
| Window or door painted over in one photo | 10 | 6 | 0 | 3 | 1 |
| Photos of two different rooms | 5 |  | 0 | 0 | 5 |

Make it again: `python -m eval.real_pairs`

## Photos that don't agree, computer-drawn rooms

Rooms 601 to 612. The rules were committed before these photos were scored or looked at. Only the window is painted over, and everything else stays the same, pixel for pixel.

| Pairs | Number | Edit caught | Pairs with a false alarm | Nothing found, or can't tell | Not compared |
| --- | --- | --- | --- | --- | --- |
| Honest photos of one room | 12 |  | 0 | 12 | 0 |
| Honest, but the second photo looks the other way | 12 |  | 0 | 0 | 12 |
| Window or door painted over in one photo | 12 | 7 | 0 | 2 | 3 |
| Photos of two different rooms | 12 |  | 0 | 3 | 9 |

Make it again: `node tools/draw/draw_pairs.mjs 601 612 && python -m eval.agree`

## How we got here

Each version was locked, then tested on rooms it had never seen. When a version did badly, those rooms became practice rooms and the next version got fresh ones.
We never went back to pick the best score.

| Version | Unseen rooms | Untouched pairs with a false alarm | Honest pairs it could compare | Edits caught |
| --- | --- | --- | --- | --- |
| 1. One 3D model places the photos | drawn 301 to 312 | 0 of 24 | 8 of 12 | 2 of 12 |
| 2. Several methods, a fixed number of matching points | drawn 401 to 412 | 0 of 24 | 12 of 12 | 1 of 12 |
| 3. The slide test | drawn 501 to 512 | 0 of 36 | 11 of 12 | 2 of 12 |
| 3. The same, first time on real photos | all ten real rooms | 0 of 60 | 6 of 30 | not scored |
| 4. Two methods must agree, and the spot is compared straight on (now) | drawn 601 to 612 | 0 of 36 | 12 of 12 | 7 of 12 |
| 4. The same | real: koivu, kokko, olohuone, sauna, vr_room | 0 of 71 | 23 of 46 | 6 of 10 |

The third version never raised a false alarm, but on real photos it could compare very few pairs. So five of the ten real rooms became practice rooms for the fourth one:
activity, classroom, coffee_room, computer, honka. This is its score there. Those rooms were used to choose the rules, so it flatters us:

| Pairs | Number | Edit caught | Pairs with a false alarm | Nothing found, or can't tell | Not compared |
| --- | --- | --- | --- | --- | --- |
| Honest photos of one room | 67 |  | 0 | 41 | 26 |
| Honest, but the second photo looks the other way | 20 |  | 0 | 0 | 20 |
| Window or door painted over in one photo | 24 | 9 | 0 | 5 | 10 |
| Photos of two different rooms | 5 |  | 0 | 0 | 5 |

## Room sizes, computer-drawn rooms

12 furnished rooms drawn with real light, so the true size is known exactly.

| Photo | Measured | Photos where it could be measured | Typical error (median) | Worst error | Average lean |
| --- | --- | --- | --- | --- | --- |
| Facing a wall | Width | 12 of 12 | 9.4% | 16.5% | -8.6% |
| Facing a wall | Ceiling | 12 of 12 | 10.1% | 16.2% | -9.4% |
| From a corner | Width | 9 of 12 | 5.3% | 12.7% | -6.0% |
| From a corner | Ceiling | 12 of 12 | 6.5% | 11.4% | -7.3% |

Make it again: `node tools/draw/draw_rooms.mjs 101 112 && python -m eval.drawn`

## What these tests can't tell you

- How it does on real listings. The real rooms are mostly offices, meeting rooms and a holiday flat, photographed by researchers.
- Whole widths. We could check almost none of them directly, only one side at a time.
- How it does on other edits. Only removed windows and doors were tested, not moved walls, bigger rooms or new furniture.
- "Nothing found" doesn't mean the photos are unedited.
