"""Writes eval/RESULTS.md from the saved test results. Run: python -m eval.report
Nothing is typed in by hand: change a result by running its test again, never by editing the report."""
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
PRACTICE = ("activity", "classroom", "coffee_room", "computer", "honka")      # the same as in eval/real_pairs.py


def load(name: str) -> dict:
    return json.loads((HERE / f"{name}.json").read_text())


def table(head: list[str], rows: list[list]) -> str:
    line = lambda cells: "| " + " | ".join(str(c) for c in cells) + " |"
    return "\n".join([line(head), line(["---"] * len(head)), *map(line, rows)])


# Room sizes

SIZES = {"side": "Distance to one side wall", "height": "Ceiling height", "far": "Camera to far wall", "width": "Wall to wall"}
CAMERAS = {"iphone": "iPhone photos", "kinect": "wide Kinect photos", "dslr": "SLR photos"}


def by_room(photos: list[dict]) -> dict[str, float]:
    rooms: dict[str, list[float]] = {}
    for p in photos:
        if p["error_pct"] is not None:
            rooms.setdefault(p["room"], []).append(p["error_pct"])
    return {room: float(np.median(errors)) for room, errors in rooms.items()}


def size_row(name: str, test: dict) -> list:
    rooms = np.abs(list(by_room(test["photos"]).values()))
    if not len(rooms):
        return [name, 0, f"0 of {len(test['photos'])}", "", "", ""]
    held = test["range"]
    return [name, len(rooms), f"{test['all']['measured']} of {test['all']['photos']}", f"{np.median(rooms):.1f}%", f"{rooms.max():.1f}%",
            f"{held['truth_inside_range']} of {held['photos']}" if "photos" in held else "too few rooms"]


SIZE_HEAD = ["What", "Real rooms", "Photos it could measure", "Typical error (median room)", "Worst room", "Photos where the range held the truth"]


def lens_rows(test: dict) -> list[list]:
    rows = []
    for name, trusted in (("The room gave the lens away", True), ("The lens had to be guessed", False)):
        rooms = np.abs(list(by_room([p for p in test["photos"] if p["trusted"] == trusted]).values()))
        rows.append([name, len(rooms), f"{np.median(rooms):.1f}%", f"{rooms.max():.1f}%"])
    return rows


def lens_errors(sizes: dict) -> tuple[int, np.ndarray]:
    """How many different photos were tested, and how far off the lens was (in percent) where the room gave it away."""
    photos = {(p["camera"], p["room"], p["photo"]): p for what in SIZES if what in sizes for p in sizes[what]["photos"]}.values()
    return len(photos), np.array([abs(100 * (p["lens_mm"] / p["true_lens_mm"] - 1)) for p in photos if p["trusted"]])


def tape_rows(tape: dict) -> list[list]:
    names = {"file": "The photo file says which lens it was", "corners": "The room gave the lens away", "guess": "The lens had to be guessed", "length": "Somebody told us one true length"}
    return [[names[k], t["rooms"], t["tapes"], f"{t['median_error_pct']}%", f"{100 * (np.exp(t['reach']) - 1):.0f}%" if t["reach"] else "too few rooms", f"{t['truth_inside_range']} of {t['tapes']}" if t["reach"] else ""] for k, t in tape.items()]


def model_rows() -> list[list]:
    """The same test for every model, and for the first version of our own rules. Only rooms that never helped to set the rules."""
    first = {what: {"photos": [p for p in test["photos"] if p["room"] not in PRACTICE]} for what, test in load("real_sizes_first_version").items() if what in ("side", "height")}
    rows = []
    for name, sizes in (("Accurate model in the browser, 201 MB (now)", load("real_sizes_browser")), ("The same model before we squeezed it, 1.3 GB", load("real_sizes_full")), ("The same, with the first version of our rules", first),
                        ("Small model for the quick look, 27 MB (now)", load("real_sizes_small")), ("The same, with the first version of our rules", {k: v for k, v in load("real_sizes_small_first_version").items() if k in ("side", "height")})):
        cells = []
        for what in ("side", "height", "far"):
            if what in sizes:
                photos, rooms = sizes[what]["photos"], np.abs(list(by_room(sizes[what]["photos"]).values()))
                cells.append(f"{np.median(rooms):.1f}%, worst {rooms.max():.1f}% ({len(rooms)} rooms, {sum(p['error_pct'] is not None for p in photos)} of {len(photos)} photos)")
            else:
                cells.append("not tested")
        rows.append([name, *cells])
    return rows


def known_rows(sizes: dict) -> list[list]:
    rows = []
    for what in ("side", "height", "far"):
        k = sizes[what]["with_known_length"]
        before, after, held = k["same_photos_without"], k["all"], k["range"]
        rows.append([SIZES[what], k["rooms"], after["measured"], f"{before['median_error_pct']}%, worst {before['worst_error_pct']}%", f"{after['median_error_pct']}%, worst {after['worst_error_pct']}%", f"{held['truth_inside_range']} of {held['photos']}"])
    return rows


# Photos that don't agree

HEAD = ["Pairs", "Number", "Edit caught", "Pairs with a false alarm", "Nothing found, or can't tell", "Not compared"]
KINDS = {"honest": "Honest photos of one room", "other_way": "Honest, but the second photo looks the other way", "edited": "Window or door painted over in one photo", "different_rooms": "Photos of two different rooms"}


def outcome(pairs: list[dict]) -> list[list]:
    rows = []
    for kind, name in KINDS.items():
        mine = [p for p in pairs if p["kind"] == kind]
        if mine:
            caught, wrong, skipped = sum(p["caught"] for p in mine), sum(p["false_alarms"] > 0 for p in mine), sum(not p["compared"] for p in mine)
            rows.append([name, len(mine), caught if kind == "edited" else "", wrong, len(mine) - skipped - sum(p["caught"] or p["false_alarms"] > 0 for p in mine), skipped])
    return rows


def history(version: str, rooms: str, d: dict) -> list:
    s = d["summary"]
    untouched = [s[k] for k in ("honest", "other_way", "different_rooms") if k in s]
    edited = s.get("edited")
    return [version, rooms, f"{sum(k['pairs_with_a_false_alarm'] for k in untouched)} of {sum(k['pairs'] for k in untouched)}", f"{s['honest']['compared']} of {s['honest']['pairs']}",
            f"{edited['caught']} of {edited['pairs']}" if edited else "not scored"]


def headline() -> str:
    """The short table that README.md and docs/devpost.md show."""
    sizes, real, drawn, star = load("real_sizes_browser"), load("real_pairs"), load("agree"), load("marks")
    rows = []
    for what, name in (("side", "Distance to a side wall"), ("height", "Ceiling height")):
        rooms, held = np.abs(list(by_room(sizes[what]["photos"]).values())), sizes[what]["range"]
        rows.append([f"{name}, {len(rooms)} real rooms", f"typically {np.median(rooms):.1f}% off, worst {rooms.max():.1f}%. The range held the truth in {held['truth_inside_range']} of {held['photos']} photos"])
    tape = sizes["tape"]["corners"]
    rows.append([f"Tape measure between two spots, {tape['rooms']} real rooms", f"typically {tape['median_error_pct']}% off. The range held the truth for {tape['truth_inside_range']} of {tape['tapes']} random distances"])
    known = [sizes[what]["with_known_length"] for what in ("side", "height")]
    rows.append(["The same, once you type in one true length, such as a door", "typical error of a photo: " + ", ".join(f"{name} {k['same_photos_without']['median_error_pct']}% down to {k['all']['median_error_pct']}%" for name, k in zip(("side wall", "ceiling"), known))])
    count = lambda d, test: sum(test(p) for p in d["pairs"])
    untouched, edited = (lambda p: p["kind"] != "edited"), (lambda p: p["kind"] == "edited")
    alarm = lambda p: untouched(p) and p["false_alarms"] > 0
    rows.append(["False alarms on untouched pairs of photos", f"{count(real, alarm)} of {count(real, untouched)} in real rooms, {count(drawn, alarm)} of {count(drawn, untouched)} in drawn rooms"])
    rows.append(["Painted-over doors and windows caught", f"{count(real, lambda p: p['caught'])} of {count(real, edited)} in real rooms, {count(drawn, lambda p: p['caught'])} of {count(drawn, edited)} in drawn rooms"])
    rows.append(["Gemini's star in the corner", f"{star['false_alarms']} false alarms on {star['photos']} real photos. Found {star['stars_found']} of {star['stars_pasted']} stars that we pasted in"])
    return table(["What was tested", "Result"], rows)


def fill_in(path: Path) -> None:
    start, end, text = "<!-- results: written by eval/report.py -->", "<!-- /results -->", path.read_text()
    path.write_text(f"{text[:text.index(start)]}{start}\n{headline()}\n{text[text.index(end):]}")


def main() -> None:
    sizes, drawn, star = load("real_sizes_browser"), load("drawn"), load("marks")
    photos, lens = lens_errors(sizes)
    real, final, practice = load("real_pairs"), load("agree"), load("real_pairs_practice")
    drawn_rows = []
    for kind, name in (("facing", "Facing a wall"), ("corner", "From a corner")):
        for part in ("width", "ceiling"):
            s = drawn[kind][part]
            drawn_rows.append([name, part.capitalize(), f"{s['photos']} of {drawn[kind]['photos_taken']}", f"{s['median_error_pct']}%", f"{s['worst_error_pct']}%", f"{s['average_lean_pct']:+}%"])
    rooms = [[room, *(f"{e:+.1f}%" if (e := by_room(sizes[what]["photos"]).get(room)) is not None else "can't tell" if any(p["room"] == room for p in sizes[what]["photos"]) else "" for what in SIZES)] for room in dict.fromkeys(p["room"] for what in SIZES for p in sizes[what]["photos"])]
    old = [("1. One 3D model places the photos", "drawn 301 to 312", load("agree_301_312_first_version")), ("2. Several methods, a fixed number of matching points", "drawn 401 to 412", load("agree_401_412_second_version")),
           ("3. The slide test", "drawn 501 to 512", load("agree_501_512_third_version")), ("3. The same, first time on real photos", "all ten real rooms", load("real_pairs_third_version")),
           ("4. Two methods must agree, and the spot is compared straight on (now)", f"drawn {final['rooms'][0]} to {final['rooms'][1]}", final), ("4. The same", f"real: {', '.join(real['rooms'])}", real)]
    text = f"""# Results

Written by `python -m eval.report` from the saved test results. Nothing here is typed by hand.

The real rooms come from two public collections, measured by laser scanners and depth cameras: MuSHRoom (Tampere University) and iBims-1 (Technical University of Munich),
both CC BY 4.0. Neither is on the list of collections that our depth model says it was trained on. The rules for choosing photos and scoring them were
committed before we looked at our own results, and the few later changes are marked in the scripts.

## Room sizes in real rooms

This is the accurate model exactly as it runs in a visitor's browser, on real photos whose true sizes are known. None of these rooms helped to set our rules.

{table(SIZE_HEAD, [size_row(name, sizes[what]) for what, name in SIZES.items()])}

A room's error is the middle one of its photos. A photo counts as "can't tell" when we don't find the wall, and that is not counted as an error.

**Only one public photo truly shows both side walls**, so we test one side at a time. A room's width is two such distances added up, found by the same code in the same photo.
The go or stop rule from the start of the project asked for a typical error under 20% and no room over 35%. For side walls: **{sizes['side']['gate']['result']}**.

The range is always tested on rooms it hasn't seen: each room's range is made only from the mistakes in the other rooms. Like on the site, it is made from rooms whose
lens was found the same way.

### The tape measure

{sizes["tape"]["file"]["photos"]} photos, 20 random pairs of points in each, 0.5 to 4 m apart, not on the rim of something. The range is made from the other rooms only.

{table(["How we know the lens", "Real rooms", "Distances", "Typical error", "The range adds and takes away", "Distances inside the range"], tape_rows(sizes["tape"]))}

### One known length

What if somebody tells us one true length, such as the height of a door? In every photo we took the first random upright line of 1 to 2.5 m, and corrected all sizes by 80% of the mistake we
made on that line. The 80% was chosen on the practice rooms. Errors here are counted per photo.

{table(["What", "Real rooms", "Photos", "Typical error without it", "Typical error with it", "Photos where the range held the truth"], known_rows(sizes))}

The far wall doesn't gain from it, because its mistakes come from the lens.

### Finding the lens

Listing photos don't say what lens was used. The right lens is the one that makes floor, walls and ceiling square to each other. In {len(lens)} of {photos} photos the room gave its
lens away, and there it was typically {np.median(lens):.1f}% off, in the worst tenth {np.quantile(lens, 0.9):.0f}% or more. In the others we say that we can't tell.

{table(["Distance to one side wall", "Real rooms", "Typical error", "Worst room"], lens_rows(sizes["side"]))}

### Models and versions

A photo taken from a doorway showed us on 23 December that the first version of our rules lost the side walls there and often read the lens badly. The second version was developed on five
of MuSHRoom's ten rooms, on simulated rooms and on Poly Haven's 360 degree photos. Those five rooms are left out here, for every row. The rules were locked before the other rooms were scored.
A photo with a deep arched window led to a small third change on 24 December: an opening with wall around it belongs to that wall. It was developed on the same practice photos and scored once.
The rules decide which photos truly show a wall, so the versions were scored on slightly different photos.

{table(["", "Side wall", "Ceiling", "Far wall"], model_rows())}

### Every real room

{table(["Room", *SIZES.values()], rooms)}

Make it again: `python tools/get_data.py && python -m eval.real_sizes`

## Marks of AI

Google's Gemini app puts a four-point star in the corner of pictures its AI made or changed, unless it is switched off. On {star["photos"]} untouched real photos our finder raised {star["false_alarms"]} false
alarms. We pasted such a star into the same photos, shrank them and saved them again like a website does, and it found {star["stars_found"]} of {star["stars_pasted"]}. We could check it on only one real picture from Gemini.

Make it again: `python -m eval.marks`

## Photos that don't agree, real rooms

{len(real["pairs"])} pairs from {len(real["rooms"])} rooms that were kept aside while this version was developed: {", ".join(real["rooms"])}. In the edited photos a window or door is painted over in the
colours of its wall. The {sum(p["kind"] == "edited" for p in real["pairs"])} edited pairs come from only {len({p["photos"][0].split("/")[0] for p in real["pairs"] if p["kind"] == "edited"})} rooms, because in the others no marked window or door was in full view in two photos that fit the rules.
The third version had been run on untouched photos of these rooms before (see below), but nothing in this version was chosen on them.

{table(HEAD, outcome(real["pairs"]))}

Make it again: `python -m eval.real_pairs`

## Photos that don't agree, computer-drawn rooms

Rooms {final["rooms"][0]} to {final["rooms"][1]}. The rules were committed before these photos were scored or looked at. Only the window is painted over, and everything else stays the same, pixel for pixel.

{table(HEAD, outcome(final["pairs"]))}

Make it again: `node tools/draw/draw_pairs.mjs {final["rooms"][0]} {final["rooms"][1]} && python -m eval.agree`

## How we got here

Each version was locked, then tested on rooms it had never seen. When a version did badly, those rooms became practice rooms and the next version got fresh ones.
We never went back to pick the best score.

{table(["Version", "Unseen rooms", "Untouched pairs with a false alarm", "Honest pairs it could compare", "Edits caught"], [history(*row) for row in old])}

The third version never raised a false alarm, but on real photos it could compare very few pairs. So five of the ten real rooms became practice rooms for the fourth one:
{", ".join(practice["rooms"])}. This is its score there. Those rooms were used to choose the rules, so it flatters us:

{table(HEAD, outcome(practice["pairs"]))}

## Room sizes, computer-drawn rooms

{drawn["rooms"]} furnished rooms drawn with real light, so the true size is known exactly.

{table(["Photo", "Measured", "Photos where it could be measured", "Typical error (median)", "Worst error", "Average lean"], drawn_rows)}

Make it again: `node tools/draw/draw_rooms.mjs 101 112 && python -m eval.drawn`

## What these tests can't tell you

- How it does on real listings. The real rooms are mostly offices, meeting rooms and a holiday flat, photographed by researchers.
- Photos from a doorway. We know the true size of none, so that rule was only tested in simulated rooms (tests/test_walls.py).
- Whole widths. We could check almost none of them directly, only one side at a time.
- How it does on other edits. Only removed windows and doors were tested, not moved walls, bigger rooms or new furniture.
- "Nothing found" doesn't mean the photos are unedited.
"""
    (HERE / "RESULTS.md").write_text(text)
    for path in (HERE.parent / "README.md", HERE.parent / "docs/devpost.md"):
        if path.exists():
            fill_in(path)
    print(text)


if __name__ == "__main__":
    main()
