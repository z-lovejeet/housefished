"""How well do we measure computer-drawn rooms, where the true size is known exactly?
Run: node tools/draw/draw_rooms.mjs 101 112 && python -m eval.drawn   Writes eval/drawn.json

These are NOT real rooms. They are cleaner and simpler than a real flat, so expect real errors to be larger.
Same rule as phase 0: the lens comes from the corners if trust is at least 0.05, otherwise a fixed 75 degrees, and a width
counts only if both side walls are seen. The drawing leaves grain that phone photos don't have, so it is smoothed first.
"""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from engine.depth import Photo, predict, to_model_size
from eval.phase0 import ROOT, study


def clean(path: Path) -> np.ndarray:
    return cv2.fastNlMeansDenoisingColored(np.asarray(Image.open(path).convert("RGB")), None, 5, 7, 5, 15)


def summary(errors: list[float]) -> dict:
    e = np.abs(errors)
    return {"photos": len(e), "median_error_pct": round(float(np.median(e)), 1), "worst_error_pct": round(float(e.max()), 1),
            "average_lean_pct": round(float(np.mean(errors)), 1)} if len(e) else {"photos": 0}


def main() -> None:
    folder, rows = ROOT / "eval/drawn", []
    for room in json.loads((folder / "rooms.json").read_text()):
        photo = Photo(to_model_size(clean(folder / room["photo"])), None)
        tape = {"facing_wall": room["across"], "other_direction": room["across"], "ceiling": room["ceiling"]}
        r = study(photo, predict(photo.image), room["kind"], tape)
        rows.append({**room, "trust": r["trust"], "our_lens_degrees": r["lens_degrees"], "corner_lens_degrees": r["lens_from_corners_degrees"], **r["ours"]})
        o = r["ours"]
        print(f"{room['photo']:16s} true {room['across']:.2f} ours {o['width']:.2f} both walls {o['both_walls']!s:5s} err {o['width_error_pct']}%  "
              f"ceiling err {o['ceiling_error_pct']}%  lens true {room['lens_degrees']:.0f} corners {r['lens_from_corners_degrees']} trust {r['trust']}")
    result = {"what": "computer-drawn rooms with exactly known sizes, not real rooms", "rooms": len({r["room"] for r in rows})}
    for kind in ("facing", "corner"):
        mine = [r for r in rows if r["kind"] == kind]
        result[kind] = {"photos_taken": len(mine), "width": summary([r["width_error_pct"] for r in mine if r["both_walls"]]),
                        "ceiling": summary([r["ceiling_error_pct"] for r in mine if r["both_floor_and_ceiling"]])}
        print(kind, result[kind])
    (ROOT / "eval/drawn.json").write_text(json.dumps({**result, "photos": rows}, indent=1) + "\n")


if __name__ == "__main__":
    main()
