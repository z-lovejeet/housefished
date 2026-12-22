"""How often do we wrongly say two honest photos disagree, and how often do we catch an edited one?
Run: node tools/draw/draw_pairs.mjs 501 512 && python -m eval.agree   Writes eval/agree.json

Four kinds of pairs, all computer-drawn, so the answer is known: honest pairs, honest pairs where the second photo looks the other way,
pairs where the window was removed from the second photo, and pairs from two different rooms, which must not be compared at all.
These are drawings, not real photos.
"""
import json
import sys
from dataclasses import asdict
from functools import cache

from engine.compare import compare
from engine.see import Shot
from eval.drawn import clean
from eval.phase0 import ROOT


def main(first: int, last: int, name: str) -> None:
    folder, rooms = ROOT / "eval/pairs", range(first, last + 1)
    shot = cache(lambda photo: Shot(clean(folder / f"{photo}.jpg")))
    kinds = {"honest": [(f"{r}-a", f"{r}-b") for r in rooms], "other_way": [(f"{r}-a", f"{r}-c") for r in rooms], "edited": [(f"{r}-a", f"{r}-b-edited") for r in rooms],
             "different_rooms": [(f"{r}-a", f"{q}-b") for r, q in zip(rooms, [*rooms[1:], rooms[0]])]}
    result: dict = {"what": "computer-drawn rooms, not real photos", "rooms": [first, last], "summary": {}, "pairs": []}
    for kind, pairs in kinds.items():
        rows = []
        for a, b in pairs:
            c = compare(shot(a), shot(b))
            right = [f for f in c.disagreements if kind == "edited" and f.thing == "window" and f.seen_in_first]
            rows.append({"kind": kind, "photos": [a, b], "compared": c.placed, "caught": bool(right), "false_alarms": len(c.disagreements) - len(right),
                         "agreed": sum(f.state == "agree" for f in c.findings), "evidence": {k: round(v, 2) for k, v in asdict(c.evidence).items()},
                         "findings": [{"state": f.state, "thing": f.thing, "seen_in": [b, a][f.seen_in_first], "why": f.why} for f in c.findings]})
            print(f"{kind:15s} {a} {b}: compared {c.placed!s:5s} caught {rows[-1]['caught']!s:5s} false alarms {rows[-1]['false_alarms']} agreed {rows[-1]['agreed']} {rows[-1]['evidence']}")
        result["summary"][kind] = {"pairs": len(rows), "compared": sum(r["compared"] for r in rows), "caught": sum(r["caught"] for r in rows),
                                   "pairs_with_a_false_alarm": sum(r["false_alarms"] > 0 for r in rows)}
        result["pairs"] += rows
    (ROOT / f"eval/{name}.json").write_text(json.dumps(result, indent=1) + "\n")
    for kind, s in result["summary"].items():
        print(kind, s)


if __name__ == "__main__":
    span = [int(x) for x in sys.argv[1:3]] or [501, 512]
    main(*span, "agree" if span == [501, 512] else f"agree_{span[0]}_{span[1]}")
