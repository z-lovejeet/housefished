"""The submission text and the video script quote results. If a test is run again and a number changes, this says which sentence is out of date."""
import json
from pathlib import Path

import numpy as np

from eval.report import by_room

ROOT = Path(__file__).resolve().parent.parent
load = lambda name: json.loads((ROOT / f"eval/{name}.json").read_text())
text = lambda name: " ".join((ROOT / f"docs/{name}.md").read_text().split())


def middle_and_worst(photos: list[dict]) -> tuple[str, str]:
    rooms = np.abs(list(by_room(photos).values()))
    return f"{np.median(rooms):.1f}", f"{rooms.max():.1f}"


def counts(pairs: list[dict]) -> dict[str, int]:
    edited, untouched = [p for p in pairs if p["kind"] == "edited"], [p for p in pairs if p["kind"] != "edited"]
    return {"edited": len(edited), "caught": sum(p["caught"] for p in edited), "untouched": len(untouched), "false": sum(p["false_alarms"] > 0 for p in untouched)}


def test_the_submission_text_quotes_the_saved_results():
    side, small, words = load("real_sizes")["side"]["photos"], load("real_sizes_small")["side"]["photos"], text("devpost")
    found, guessed = (middle_and_worst([p for p in side if p["trusted"] is t])[0] for t in (True, False))
    assert f"the typical error was {found}% when the corners gave the lens away, and {guessed}% when it had to be guessed" in words
    typical, worst = middle_and_worst(small)
    assert f"typically {typical}% off, and {worst}% in the worst room" in words
    real, drawn, before = load("real_pairs"), load("agree"), load("real_pairs_third_version")
    honest = [p for p in real["pairs"] if p["kind"] == "honest"]
    assert sum(not p["compared"] for p in honest) * 2 == len(honest) and "couldn't compare half of the honest pairs from real rooms" in words
    rooms = {p["photos"][0].split("/")[0] for p in real["pairs"] if p["kind"] == "edited"}
    assert f"{counts(real['pairs'])['edited']} painted-over doors in {len(rooms)} rooms" in words
    mixed = [p for p in drawn["pairs"] if p["kind"] == "different_rooms"]
    assert f"In {sum(p['compared'] for p in mixed)} of {len(mixed)} cases it compared photos of two different drawn rooms by mistake" in words
    assert f"it could compare only {before['summary']['honest']['compared']} of {before['summary']['honest']['pairs']} pairs" in words
    assert counts(real["pairs"])["false"] == counts(drawn["pairs"])["false"] == 0 and 'No false alarm came of it' in words
    model = (ROOT / "public/models/small-depth.onnx").stat().st_size / 1e6
    assert f"to {model:.0f} MB" in words


def test_the_video_script_says_the_same_numbers_as_the_site():
    words, real, drawn = text("video"), counts(load("real_pairs")["pairs"]), counts(load("agree")["pairs"])
    bedroom = json.loads((ROOT / "public/samples/empty-bedroom/listing.json").read_text())["rooms"][0]["width"]
    assert (np.floor(bedroom["low"] * 10), np.ceil(bedroom["high"] * 10)) == (23, 35) and "two point three and three and a half metres" in words
    sofa = json.loads((ROOT / "public/samples/green-sofa/listing.json").read_text())["pairs"][0]
    assert sofa["linedUp"] == 192 and "one hundred and ninety-two small details" in words
    assert middle_and_worst(load("real_sizes")["side"]["photos"])[0] == "8.5" and "within eight and a half percent" in words
    assert real["untouched"] + drawn["untouched"] == 107 and real["false"] + drawn["false"] == 0 and "one hundred and seven untouched pairs of photos it raised no false alarms" in words
    assert (real["caught"], real["edited"]) == (6, 10) and "six of ten doors" in words
