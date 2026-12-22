"""Phase 0: can one photo measure a real room? Run: python -m eval.phase0   Writes eval/phase0.json

The rule below was written and committed before any real photo was seen.
  * Photos are taken in the order of photos/HOW-TO-MEASURE.md: 1 facing 1x, 2 facing 0.5x, 3 corner 1x, 4 corner 0.5x.
  * The phone's own lens data is never used for a size, because listing photos don't have it. It only checks our lens guess.
  * The lens comes from the room's corners when trust is at least 0.05, otherwise it is a fixed guess of 75 degrees.
  * A room's width is the geometric mean of photos 1 and 2, using only photos where both side walls are seen.
  * The gate looks at those widths only. In corner photos we can't be sure which wall is which, so the nearer tape
    measurement is used. That flatters them, so they are reported separately and don't count towards the gate.
"""
import csv
import json
import sys
from pathlib import Path

import numpy as np

from engine.depth import Depth, Photo, load_photo, predict
from engine.rooms import find_lens, measure

ROOT = Path(__file__).resolve().parent.parent
KINDS = ("facing 1x", "facing 0.5x", "corner 1x", "corner 0.5x")
PICTURES = {".jpg", ".jpeg", ".png", ".heic", ".heif"}
TRUST, FIXED_FOV = 0.05, 75.0


def degrees(focal: float, width: int) -> float:
    return float(np.degrees(2 * np.arctan(width / 2 / focal)))


def pct(found: float, true: float) -> float:
    return round((found / true - 1) * 100, 1)


def study(photo: Photo, depth: Depth, kind: str, tape: dict[str, float]) -> dict:
    """Everything we can say about one photo, compared with the tape. Sizes in metres."""
    h, w = depth.raw.shape
    cx, cy = photo.centre
    corner_focal, trust = find_lens(depth.raw, cx, cy)
    fixed_focal = w / 2 / np.tan(np.radians(FIXED_FOV) / 2)
    trusted = trust >= TRUST
    lenses = {"ours": corner_focal if trusted else fixed_focal, "corners": corner_focal, "fixed": fixed_focal}
    if photo.exif_focal:
        lenses["phone"] = photo.exif_focal
    row = {"kind": kind, "trust": round(trust, 3), "trusted": trusted, "lens_degrees": round(degrees(lenses["ours"], w), 1),
           "lens_from_corners_degrees": round(degrees(corner_focal, w), 1),
           "phone_lens_degrees": round(degrees(photo.exif_focal, w), 1) if photo.exif_focal else None,
           "sky_pct": round(float(depth.sky.mean() * 100), 1)}
    for name, focal in lenses.items():
        r = measure(depth.raw, focal, cx, cy)
        width, both = r["x"]
        true = tape["facing_wall"] if kind.startswith("facing") else min(
            (tape["facing_wall"], tape["other_direction"]), key=lambda t: abs(np.log(width / t)))
        row[name] = {"width": round(width, 2), "both_walls": both, "width_error_pct": pct(width, true) if both else None,
                     "ceiling": round(r["height"][0], 2), "both_floor_and_ceiling": r["height"][1],
                     "ceiling_error_pct": pct(r["height"][0], tape["ceiling"]) if r["height"][1] else None,
                     "square": round(r["square"], 2)}
    if kind == "facing 1x" and photo.exif_focal and tape.get("phone_to_wall"):
        patch = depth.raw[int(h * 0.45):int(h * 0.55), int(w * 0.45):int(w * 0.55)]
        metres = float(np.median(patch)) * photo.exif_focal / 300
        row["units_check"] = {"middle_of_photo_m": round(metres, 2), "tape_m": tape["phone_to_wall"],
                              "ratio": round(metres / tape["phone_to_wall"], 2)}
    return row


def verdict(room_errors: dict[str, float | None]) -> dict:
    """The gate from the brief: median under 20% and no room over 35% to pass, over 30% to stop."""
    e = [abs(x) for x in room_errors.values() if x is not None]
    if len(e) < 3:
        return {"result": "not enough rooms", "rooms_measured": len(e)}
    median, worst = float(np.median(e)), max(e)
    result = "stop" if median > 30 else "pass" if median < 20 and worst <= 35 else "continue, lead with contradictions"
    return {"result": result, "rooms_measured": len(e), "median_error_pct": round(median, 1), "worst_error_pct": round(worst, 1)}


def read_tape(path: Path) -> dict[str, dict[str, float]]:
    with path.open() as f:
        rows = list(csv.DictReader(f))
    return {r["room"]: {k.removesuffix("_cm"): float(v) / 100 for k, v in r.items() if k.endswith("_cm") and v} for r in rows}


def main() -> None:
    result, errors = {}, {}
    for room, tape in read_tape(ROOT / "eval/rooms.csv").items():
        photos = sorted(p for p in (ROOT / "photos" / room).glob("*") if p.suffix.lower() in PICTURES)
        if not photos or not {"facing_wall", "other_direction", "ceiling"} <= tape.keys():
            print(f"{room}: skipped, {len(photos)} photos and {len(tape)} measurements")
            continue
        if len(photos) != 4:
            sys.exit(f"{room} has {len(photos)} photos. Phase 0 needs exactly 4, in order.")
        rows = []
        for path, kind in zip(photos, KINDS):
            photo = load_photo(path)
            rows.append({"photo": path.name, **study(photo, predict(photo.image), kind, tape)})
        seen = [r["ours"]["width"] for r in rows[:2] if r["ours"]["both_walls"]]
        width = float(np.exp(np.mean(np.log(seen)))) if seen else None
        errors[room] = pct(width, tape["facing_wall"]) if width else None
        result[room] = {"tape_m": tape, "width_m": round(width, 2) if width else None, "width_error_pct": errors[room], "photos": rows}
        print(f"\n{room}: tape {tape['facing_wall']:.2f} m, ours {width and round(width, 2)} m, error {errors[room]}%")
        for r in rows:
            o = r["ours"]
            print(f"  {r['kind']:12s} width {o['width']:5.2f} both walls {o['both_walls']!s:5s} err {o['width_error_pct']}%  ceiling {o['ceiling']:.2f} err "
                  f"{o['ceiling_error_pct']}%  lens {r['lens_degrees']} (phone says {r['phone_lens_degrees']}) trust {r['trust']}  {r.get('units_check', '')}")
    gate = verdict(errors)
    (ROOT / "eval/phase0.json").write_text(json.dumps({"gate": gate, "rooms": result}, indent=2) + "\n")
    print("\nGATE:", gate)


if __name__ == "__main__":
    main()
