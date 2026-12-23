"""Writes eval/RESULTS.md from the saved test results. Run: python -m eval.report
Nothing is typed in by hand: change a result by running its test again, never by editing the report."""
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent


def load(name: str) -> dict:
    return json.loads((HERE / f"{name}.json").read_text())


def table(head: list[str], rows: list[list]) -> str:
    line = lambda cells: "| " + " | ".join(str(c) for c in cells) + " |"
    return "\n".join([line(head), line(["---"] * len(head)), *map(line, rows)])


# Room sizes

SIZES = {"side": "Distance to one side wall", "height": "Ceiling height", "width": "Wall to wall"}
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
    for name, trusted in (("The corners gave the lens away", True), ("The lens had to be guessed", False)):
        rooms = np.abs(list(by_room([p for p in test["photos"] if p["trusted"] == trusted]).values()))
        rows.append([name, len(rooms), f"{np.median(rooms):.1f}%", f"{rooms.max():.1f}%"])
    return rows


def ceiling_known(test: dict) -> str:
    known, without = test["with_ceiling_known"], test["same_photos_without"]
    return (f"\nAn idea that didn't work: we hoped that typing in a known ceiling height would make the other sizes much surer. In the {known['measured']} photos where we could try it, the typical "
            f"error of the side wall went from {without['median_error_pct']}% to {known['median_error_pct']}% and the worst from {without['worst_error_pct']}% to {known['worst_error_pct']}%. So the site doesn't offer it.\n")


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
    sizes, real, drawn = load("real_sizes"), load("real_pairs"), load("agree")
    rows = []
    for what, name in (("side", "Distance to a side wall"), ("height", "Ceiling height")):
        rooms, held = np.abs(list(by_room(sizes[what]["photos"]).values())), sizes[what]["range"]
        rows.append([f"{name}, {len(rooms)} real rooms", f"typically {np.median(rooms):.1f}% off, worst {rooms.max():.1f}%. The range held the truth in {held['truth_inside_range']} of {held['photos']} photos"])
    count = lambda d, test: sum(test(p) for p in d["pairs"])
    untouched, edited = (lambda p: p["kind"] != "edited"), (lambda p: p["kind"] == "edited")
    alarm = lambda p: untouched(p) and p["false_alarms"] > 0
    rows.append(["False alarms on untouched pairs of photos", f"{count(real, alarm)} of {count(real, untouched)} in real rooms, {count(drawn, alarm)} of {count(drawn, untouched)} in drawn rooms"])
    rows.append(["Painted-over doors and windows caught", f"{count(real, lambda p: p['caught'])} of {count(real, edited)} in real rooms, {count(drawn, lambda p: p['caught'])} of {count(drawn, edited)} in drawn rooms"])
    return table(["Tested on rooms it wasn't developed on", "Result"], rows)


def fill_in(path: Path) -> None:
    start, end, text = "<!-- results: written by eval/report.py -->", "<!-- /results -->", path.read_text()
    path.write_text(f"{text[:text.index(start)]}{start}\n{headline()}\n{text[text.index(end):]}")


def main() -> None:
    sizes, small, drawn = load("real_sizes"), load("real_sizes_small"), load("drawn")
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

{table(SIZE_HEAD, [size_row(name, sizes[what]) for what, name in SIZES.items()])}

A room's error is the middle one of its photos. A photo counts as "can't tell" when we don't find the wall, and that is not counted as an error.

**Only one public photo truly shows both side walls**, so we test one side at a time. A room's width is two such distances added up, found by the same code in the same photo.
The go or stop rule from the start of the project asked for a typical error under 20% and no room over 35%. For side walls: **{sizes['side']['gate']['result']}**.

The range is always tested on rooms it hasn't seen: each room's range is made only from the mistakes in the other rooms. Like on the site, it is made from rooms whose
lens was found the same way.

### Finding the lens helps

Listing photos don't say what lens was used. The right lens is the one that makes the room's corners square.

{table(["Distance to one side wall", "Real rooms", "Typical error", "Worst room"], lens_rows(sizes["side"]))}

### Every real room

{table(["Room", "Side wall", "Ceiling", "Wall to wall"], rooms)}

Make it again: `python tools/get_data.py && python -m eval.real_sizes`

## The small model that runs in a visitor's browser

A visitor's own photo is measured on their own device by a much smaller model. Its scale was set on other photos, and those rooms are left out here.

{table(SIZE_HEAD, [size_row(name, small[what]) for what, name in SIZES.items()])}
{ceiling_known(small["side"])}
Make it again: `python -m eval.small_scale && python -m eval.real_sizes small`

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
