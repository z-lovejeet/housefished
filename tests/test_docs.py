"""The README, the submission text and the video script quote results. If a test is run again and a number changes, this says which sentence is out of date."""
import json
import re
from pathlib import Path

import numpy as np

from engine.browser_depth import ABOUT
from eval.report import PRACTICE, by_room

ROOT = Path(__file__).resolve().parent.parent
load = lambda name: json.loads((ROOT / f"eval/{name}.json").read_text())
text = lambda name: " ".join((ROOT / name).read_text().split())


def middle_and_worst(photos: list[dict]) -> tuple[float, float]:
    rooms = np.abs(list(by_room(photos).values()))
    return float(np.median(rooms)), float(rooms.max())


def counts(pairs: list[dict]) -> dict[str, int]:
    edited, untouched = [p for p in pairs if p["kind"] == "edited"], [p for p in pairs if p["kind"] != "edited"]
    return {"edited": len(edited), "caught": sum(p["caught"] for p in edited), "untouched": len(untouched), "false": sum(p["false_alarms"] > 0 for p in untouched)}


def size_across(name: str) -> str:
    width = json.loads((ROOT / f"public/samples/{name}/listing.json").read_text())["rooms"][0]["width"]
    return f"{np.sqrt(width['low'] * width['high']):.1f}"


def test_the_submission_text_quotes_the_saved_results():
    words, real, drawn, before = text("docs/devpost.md"), load("real_pairs"), load("agree"), load("real_pairs_third_version")
    honest = [p for p in real["pairs"] if p["kind"] == "honest"]
    assert sum(not p["compared"] for p in honest) * 2 == len(honest) and "couldn't compare half of the honest pairs from real rooms" in words
    rooms = {p["photos"][0].split("/")[0] for p in real["pairs"] if p["kind"] == "edited"}
    assert f"{counts(real['pairs'])['edited']} painted-over doors in {len(rooms)} rooms" in words
    mixed = [p for p in drawn["pairs"] if p["kind"] == "different_rooms"]
    assert f"In {sum(p['compared'] for p in mixed)} of {len(mixed)} cases it compared photos of two different drawn rooms by mistake" in words
    assert f"it could compare only {before['summary']['honest']['compared']} of {before['summary']['honest']['pairs']} pairs" in words
    assert counts(real["pairs"])["false"] == counts(drawn["pairs"])["false"] == 0 and "No false alarm came of it" in words
    assert f"it was tested again on {load('marks')['photos']} others" in words


def test_the_browser_models_are_as_small_and_as_accurate_as_we_say():
    big, small = json.loads(ABOUT.read_text())["bytes"] / 1e6, (ROOT / "public/models/small-depth.onnx").stat().st_size / 1e6
    for name in ("docs/devpost.md", "README.md"):
        assert f"{big:.0f} MB" in text(name) and f"{small:.0f} MB" in text(name)
    (ours, _), (full, _) = (middle_and_worst(load(f"real_sizes_{model}")["side"]["photos"]) for model in ("browser", "full"))
    assert ours < full + 1 and "the squeezed model was as accurate as the full one" in text("docs/devpost.md")


def test_no_practice_room_counts_as_a_test():
    for model in ("browser", "full", "small"):
        results = load(f"real_sizes_{model}")
        assert not {p["room"] for what in ("side", "height", "far", "width") for p in results[what]["photos"]} & set(PRACTICE)


def test_the_video_script_says_the_same_numbers_as_the_site():
    words, sofa = text("docs/video.md"), json.loads((ROOT / "public/samples/green-sofa/listing.json").read_text())["pairs"][0]
    assert size_across("empty-bedroom") == "2.9" and "About two point nine metres, wall to wall" in words
    assert sofa["linedUp"] == 192 and "One hundred and ninety-two small details" in words
    typical, _ = middle_and_worst(load("real_sizes_browser")["side"]["photos"])
    assert "in half of the rooms, the distance to a side wall came out within eight percent" in words.lower() and round(typical) == 8
    star = load("marks")
    assert star["false_alarms"] == 0 and star["photos"] == 777 and "no false alarm on seven hundred and seventy-seven real photos" in words
    assert not re.search(r"\[[A-Z ]+\]", words), "a number is still missing"


def test_the_results_tables_are_up_to_date():
    from eval.report import headline
    for name in ("README.md", "docs/devpost.md"):
        assert headline() in (ROOT / name).read_text(), f"run python -m eval.report: the table in {name} is old"
