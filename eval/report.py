"""Writes eval/RESULTS.md from the saved test results. Run: python -m eval.report
Nothing is typed in by hand: change a result by running its test again, never by editing the report."""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent


def load(name: str) -> dict | None:
    path = HERE / f"{name}.json"
    return json.loads(path.read_text()) if path.exists() else None


def table(head: list[str], rows: list[list]) -> str:
    line = lambda cells: "| " + " | ".join(str(c) for c in cells) + " |"
    return "\n".join([line(head), line(["---"] * len(head)), *map(line, rows)])


def real_rooms() -> str:
    result = load("phase0")
    if not result:
        return "**No real room has been measured yet.** `eval/phase0.py` holds the rule, written before any real photo was seen. Until this part is filled in, treat everything below as a lab test."
    rows = [[room, f"{r['tape_m']['facing_wall']:.2f} m", f"{r['width_m']} m" if r["width_m"] else "can't tell", f"{r['width_error_pct']}%" if r["width_m"] else ""] for room, r in result["rooms"].items()]
    return table(["Room", "Tape measure", "HouseFished", "Error"], rows) + f"\n\nResult of the go or stop rule: **{result['gate']['result']}**. {json.dumps(result['gate'])}"


def drawn_sizes() -> str:
    d = load("drawn")
    rows = []
    for kind, name in (("facing", "Facing a wall"), ("corner", "From a corner")):
        for part in ("width", "ceiling"):
            s = d[kind][part]
            rows.append([name, part.capitalize(), f"{s['photos']} of {d[kind]['photos_taken']}", f"{s['median_error_pct']}%", f"{s['worst_error_pct']}%", f"{s['average_lean_pct']:+}%"])
    return table(["Photo", "Measured", "Photos where it could be measured", "Typical error (median)", "Worst error", "Average lean"], rows)


def outcome(d: dict) -> list[list]:
    names = {"honest": "Honest photos of one room", "other_way": "Honest, but the second photo looks the other way", "edited": "Window painted over in one photo", "different_rooms": "Photos of two different rooms"}
    rows = []
    for kind, name in names.items():
        pairs = [p for p in d["pairs"] if p["kind"] == kind]
        if not pairs:
            continue
        caught, wrong, skipped = sum(p["caught"] for p in pairs), sum(p["false_alarms"] > 0 for p in pairs), sum(not p["compared"] for p in pairs)
        rows.append([name, len(pairs), caught if kind == "edited" else "", wrong, len(pairs) - skipped - sum(p["caught"] or p["false_alarms"] > 0 for p in pairs), skipped])
    return rows


def history(name: str, d: dict) -> list:
    s = d["summary"]
    return [name, f"{d['rooms'][0]} to {d['rooms'][1]}", f"{s['honest']['pairs_with_a_false_alarm']} of {s['honest']['pairs']}", f"{s['edited']['caught']} of {s['edited']['pairs']}",
            f"{s['different_rooms']['compared']} of {s['different_rooms']['pairs']}"]


HEAD = ["Pairs", "Number", "Edit caught", "Pairs with a false alarm", "Nothing found, or can't tell", "Not compared"]


def main() -> None:
    final = load("agree")
    practice = [load(f"agree_{rooms}") for rooms in ("201_212", "301_312", "401_412")]
    joined = {"pairs": [p for d in practice for p in d["pairs"]]}
    versions = [("1. One 3D model places the photos", load("agree_301_312_first_version")), ("2. Several methods, a fixed number of matching points", load("agree_401_412_second_version")), ("3. The slide test (now)", final)]
    text = f"""# Results

Written by `python -m eval.report` from the saved test results. Nothing here is typed by hand.

## Real rooms

{real_rooms()}

## Room sizes, computer-drawn rooms

{load("drawn")["rooms"]} furnished rooms drawn with real light, so the true size is known exactly. **These are drawings, not real homes**, which are messier.
A width counts only when the photo shows both side walls.

{drawn_sizes()}

Make it again: `node tools/draw/draw_rooms.mjs 101 112 && python -m eval.drawn`

## Photos that don't agree, computer-drawn rooms

In the edited photos only the window is painted over, the way a photo editor would do it. Everything else stays the same, pixel for pixel.

### Final test: rooms {final["rooms"][0]} to {final["rooms"][1]}

The rules were committed before these photos were scored or looked at.

{table(HEAD, outcome(final))}

Make it again: `node tools/draw/draw_pairs.mjs 501 512 && python -m eval.agree`

### How we got here

Each version was locked, then tested on rooms it had never seen. When a version did badly, those rooms became practice rooms and the next version got fresh ones. We never went back to pick the best score.

The first form of version 3 was locked too, but never scored. Our own sample listing showed a false alarm that the tests had missed: an honest photo that looks the other way in the same room. We fixed that, and since then every test includes such photos.

{table(["Version", "Unseen rooms", "Honest pairs with a false alarm", "Edits caught", "Different rooms compared by mistake"], [history(name, d) for name, d in versions])}

### Practice rooms: 201 to 212, 301 to 312 and 401 to 412

These rooms were used to choose the rules, so this score flatters us.

{table(HEAD, outcome(joined))}

## What these tests can't tell you

- How it does on real photos: mirrors, clutter, open doors, heavy filters.
- How it does on other edits. Only removed windows were tested. A moved wall, a bigger room or new furniture were not.
- "Nothing found" doesn't mean the photos are unedited.
"""
    (HERE / "RESULTS.md").write_text(text)
    print(text)


if __name__ == "__main__":
    main()
