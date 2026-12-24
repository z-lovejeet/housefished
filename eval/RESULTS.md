# Results

Written by `python -m eval.report` from the saved test results. Nothing here is typed by hand.

The real rooms come from two public collections, measured by laser scanners and depth cameras: MuSHRoom (Tampere University) and iBims-1 (Technical University of Munich),
both CC BY 4.0. Neither is on the list of collections that our depth model says it was trained on. The rules for choosing photos and scoring them were
committed before we looked at our own results, and the few later changes are marked in the scripts.

## Room sizes in real rooms

This is the accurate model exactly as it runs in a visitor's browser, on real photos whose true sizes are known. None of these rooms helped to set our rules.

| What | Real rooms | Photos it could measure | Typical error (median room) | Worst room | Photos where the range held the truth |
| --- | --- | --- | --- | --- | --- |
| Distance to one side wall | 23 | 41 of 48 | 8.1% | 23.7% | 39 of 41 |
| Ceiling height | 13 | 25 of 26 | 3.2% | 11.4% | 22 of 25 |
| Camera to far wall | 72 | 94 of 96 | 13.7% | 64.1% | 83 of 94 |
| Wall to wall | 1 | 1 of 1 | 2.4% | 2.4% | too few rooms |

A room's error is the middle one of its photos. A photo counts as "can't tell" when we don't find the wall, and that is not counted as an error.

**Only one public photo truly shows both side walls**, so we test one side at a time. A room's width is two such distances added up, found by the same code in the same photo.
The go or stop rule from the start of the project asked for a typical error under 20% and no room over 35%. For side walls: **pass**.

The range is always tested on rooms it hasn't seen: each room's range is made only from the mistakes in the other rooms. Like on the site, it is made from rooms whose
lens was found the same way.

### The tape measure

167 photos, 20 random pairs of points in each, 0.5 to 4 m apart, not on the rim of something. The range is made from the other rooms only.

| How we know the lens | Real rooms | Distances | Typical error | The range adds and takes away | Distances inside the range |
| --- | --- | --- | --- | --- | --- |
| The photo file says which lens it was | 105 | 3340 | 5.9% | 20% | 3023 of 3340 |
| The room gave the lens away | 79 | 2520 | 6.6% | 22% | 2270 of 2520 |
| The lens had to be guessed | 31 | 820 | 8.9% | 36% | 767 of 820 |
| Somebody told us one true length | 89 | 2940 | 4.0% | 22% | 2667 of 2940 |

### One known length

What if somebody tells us one true length, such as the height of a door? In every photo we took the first random upright line of 1 to 2.5 m, and corrected all sizes by 80% of the mistake we
made on that line. The 80% was chosen on the practice rooms. Errors here are counted per photo.

| What | Real rooms | Photos | Typical error without it | Typical error with it | Photos where the range held the truth |
| --- | --- | --- | --- | --- | --- |
| Distance to one side wall | 23 | 41 | 10.1%, worst 25.2% | 6.8%, worst 21.2% | 39 of 41 |
| Ceiling height | 13 | 25 | 3.3%, worst 16.2% | 1.9%, worst 10.7% | 21 of 25 |
| Camera to far wall | 72 | 90 | 14.1%, worst 69.0% | 15.2%, worst 80.2% | 81 of 90 |

The far wall doesn't gain from it, because its mistakes come from the lens.

### Finding the lens

Listing photos don't say what lens was used. The right lens is the one that makes floor, walls and ceiling square to each other. In 110 of 144 photos the room gave its
lens away, and there it was typically 8.8% off, in the worst tenth 24% or more. In the others we say that we can't tell.

| Distance to one side wall | Real rooms | Typical error | Worst room |
| --- | --- | --- | --- |
| The room gave the lens away | 22 | 8.4% | 23.7% |
| The lens had to be guessed | 2 | 1.2% | 2.2% |

### Models and versions

A photo taken from a doorway showed us on 23 December that the first version of our rules lost the side walls there and often read the lens badly. The second version was developed on five
of MuSHRoom's ten rooms, on simulated rooms and on Poly Haven's 360 degree photos. Those five rooms are left out here, for every row. The rules were locked before the other rooms were scored.
A photo with a deep arched window led to a small third change on 24 December: an opening with wall around it belongs to that wall. It was developed on the same practice photos and scored once.
The rules decide which photos truly show a wall, so the versions were scored on slightly different photos.

|  | Side wall | Ceiling | Far wall |
| --- | --- | --- | --- |
| Accurate model in the browser, 201 MB (now) | 8.1%, worst 23.7% (23 rooms, 41 of 48 photos) | 3.2%, worst 11.4% (13 rooms, 25 of 26 photos) | 13.7%, worst 64.1% (72 rooms, 94 of 96 photos) |
| The same model before we squeezed it, 1.3 GB | 8.3%, worst 23.5% (23 rooms, 41 of 48 photos) | 3.5%, worst 11.0% (14 rooms, 25 of 26 photos) | 12.5%, worst 64.9% (73 rooms, 95 of 96 photos) |
| The same, with the first version of our rules | 10.2%, worst 30.0% (24 rooms, 42 of 49 photos) | 3.3%, worst 10.9% (12 rooms, 23 of 24 photos) | not tested |
| Small model for the quick look, 27 MB (now) | 8.4%, worst 22.0% (14 rooms, 24 of 48 photos) | 5.5%, worst 28.0% (12 rooms, 22 of 26 photos) | 19.4%, worst 62.5% (63 rooms, 83 of 96 photos) |
| The same, with the first version of our rules | 9.9%, worst 35.8% (13 rooms, 22 of 49 photos) | 6.3%, worst 27.4% (9 rooms, 18 of 24 photos) | not tested |

### Every real room

| Room | Distance to one side wall | Ceiling height | Camera to far wall | Wall to wall |
| --- | --- | --- | --- | --- |
| koivu | +13.1% | +11.4% | +11.2% |  |
| kokko | -5.6% | +2.4% | +3.5% |  |
| olohuone | -7.4% | +0.8% | -48.4% |  |
| sauna | +6.0% | +3.1% | +1.1% |  |
| vr_room | +7.7% | +11.0% | +8.1% |  |
| corridor_01 | +0.2% |  |  | -2.4% |
| corridor_08 | -23.7% |  |  |  |
| corridor_09 | -14.1% |  | -7.4% |  |
| kitchen_06 | +8.7% |  | +5.8% |  |
| lab_08 | +5.8% |  | -29.0% |  |
| lab_09 | -3.8% |  | +12.9% |  |
| lab_10 | +8.1% |  | -2.7% |  |
| lectureroom_01 | -10.1% |  |  |  |
| lectureroom_02 | -21.3% |  | -10.0% |  |
| livingroom_02 | -19.2% |  | -10.4% |  |
| livingroom_03 | +7.0% |  | -8.9% |  |
| livingroom_06 | -19.6% |  | -20.8% |  |
| livingroom_07 | -3.9% |  | +4.0% |  |
| meetingroom_04 | can't tell |  | +9.5% |  |
| office_03 | can't tell |  | +64.1% |  |
| office_06 | +0.0% |  | +0.6% |  |
| restaurant_05 | -4.2% |  | +31.1% |  |
| restaurant_06 | +18.5% |  | +14.8% |  |
| restaurant_09 | +16.2% |  | -2.7% |  |
| storageroom_06 | -12.7% |  | -13.8% |  |
| corridor_02 |  | -3.2% |  |  |
| corridor_03 |  | +0.6% | -15.7% |  |
| factory_02 |  | +2.1% |  |  |
| factory_03 |  | -5.5% |  |  |
| kitchen_07 |  | -3.3% | -37.3% |  |
| lab_05 |  | can't tell | -13.6% |  |
| livingroom_08 |  | +3.4% | -23.2% |  |
| restaurant_02 |  | +0.7% | -1.0% |  |
| restaurant_04 |  | +3.5% |  |  |
| corridor_05 |  |  | -18.5% |  |
| corridor_06 |  |  | -32.8% |  |
| corridor_07 |  |  | -12.2% |  |
| corridor_10 |  |  | -49.2% |  |
| factory_01 |  |  | -15.5% |  |
| factory_06 |  |  | -23.7% |  |
| factory_07 |  |  | -11.8% |  |
| kitchen_01 |  |  | -17.4% |  |
| kitchen_02 |  |  | -38.4% |  |
| kitchen_03 |  |  | -43.5% |  |
| kitchen_04 |  |  | -6.7% |  |
| kitchen_05 |  |  | -25.2% |  |
| kitchen_08 |  |  | +6.8% |  |
| lab_04 |  |  | -6.2% |  |
| lab_06 |  |  | -12.1% |  |
| lab_07 |  |  | -23.0% |  |
| lectureroom_03 |  |  | can't tell |  |
| lectureroom_04 |  |  | -29.3% |  |
| lectureroom_05 |  |  | -2.4% |  |
| livingroom_01 |  |  | -30.6% |  |
| livingroom_04 |  |  | -0.8% |  |
| livingroom_05 |  |  | +5.7% |  |
| livingroom_13 |  |  | -62.3% |  |
| livingroom_15 |  |  | -25.8% |  |
| meetingroom_01 |  |  | -0.1% |  |
| meetingroom_03 |  |  | -14.4% |  |
| meetingroom_05 |  |  | +5.4% |  |
| meetingroom_06 |  |  | -4.6% |  |
| meetingroom_07 |  |  | -20.6% |  |
| meetingroom_08 |  |  | -22.2% |  |
| office_01 |  |  | -27.6% |  |
| office_02 |  |  | +22.2% |  |
| office_05 |  |  | -4.4% |  |
| restaurant_03 |  |  | -3.8% |  |
| restaurant_07 |  |  | -12.9% |  |
| restaurant_08 |  |  | -9.7% |  |
| restaurant_10 |  |  | -25.8% |  |
| restaurant_11 |  |  | +20.4% |  |
| restaurant_12 |  |  | -30.2% |  |
| storageroom_01 |  |  | -9.9% |  |
| storageroom_02 |  |  | -40.2% |  |
| storageroom_03 |  |  | +2.4% |  |
| storageroom_04 |  |  | -28.1% |  |
| storageroom_05 |  |  | -0.9% |  |
| storageroom_07 |  |  | -32.1% |  |
| storageroom_08 |  |  | -23.7% |  |

Make it again: `python tools/get_data.py && python -m eval.real_sizes`

## Marks of AI

Google's Gemini app puts a four-point star in the corner of pictures its AI made or changed, unless it is switched off. On 777 untouched real photos our finder raised 0 false
alarms. We pasted such a star into the same photos, shrank them and saved them again like a website does, and it found 726 of 777. We could check it on only one real picture from Gemini.

Make it again: `python -m eval.marks`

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
- Photos from a doorway. We know the true size of none, so that rule was only tested in simulated rooms (tests/test_walls.py).
- Whole widths. We could check almost none of them directly, only one side at a time.
- How it does on other edits. Only removed windows and doors were tested, not moved walls, bigger rooms or new furniture.
- "Nothing found" doesn't mean the photos are unedited.
