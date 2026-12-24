"""The wall finder on simulated rooms with known sizes. The same photos check the browser's version (tests/web/walls.test.ts).
After changing engine/walls.py or engine/rooms.py run: python -m tests.test_walls   It rewrites the answers the browser has to match."""
import base64
import json
from pathlib import Path

import numpy as np

from engine.lens import read_lens
from engine.simroom import make_photo
from engine.walls import seen_walls

FILE = Path(__file__).parent / "web/fixtures/walls.json"
SMALLER = 3                  # every 3rd pixel, so the file stays small


def answers(raw: np.ndarray) -> dict:
    h, w = raw.shape
    lens = read_lens(raw)
    walls = seen_walls(raw, lens.focal, w / 2, h / 2)
    return {"focal": lens.focal, "trust": lens.trust, "turn": walls.turn.ravel().tolist(), **{side: getattr(walls, side) for side in ("left", "right", "ceiling", "floor", "far", "reach")}, "at_least": walls.width_at_least}


def cases() -> list[dict]:
    out = []
    for seed in range(18):
        rng = np.random.default_rng(seed)
        photo = make_photo(rng, corner=seed % 2 == 1 and seed < 8, wave=0.01, fov=(95, 80, 100, 90)[seed % 4], doorway=8 <= seed < 14, window=seed >= 14)
        raw = photo.raw[::SMALLER, ::SMALLER].astype("<f4")
        out.append({"rows": raw.shape[0], "columns": raw.shape[1], "raw": base64.b64encode(raw.tobytes()).decode(), "answers": answers(raw.astype(float))})
    return out


def test_claimed_sizes_are_right():
    claimed = 0
    for seed in range(40):
        photo = make_photo(np.random.default_rng(100 + seed), corner=False, size_error=0, fov=100)
        h, w = photo.raw.shape
        walls = seen_walls(photo.raw, photo.focal, w / 2, h / 2)
        if walls.width:
            claimed += 1
            assert abs(walls.width / photo.width - 1) < 0.03
        if walls.height:
            assert abs(walls.height / photo.height - 1) < 0.03
    assert claimed >= 20     # furniture hides walls in some rooms, and then nothing may be claimed


def test_the_door_frame_you_stand_in_is_not_a_room():
    """From the doorway, the frame and the hallway beside you cover the edges of the photo. The walls behind them still count."""
    claimed = 0
    for seed in range(40):
        photo = make_photo(np.random.default_rng(500 + seed), corner=False, size_error=0, fov=100, doorway=True)
        h, w = photo.raw.shape
        walls = seen_walls(photo.raw, photo.focal, w / 2, h / 2)
        if walls.width:
            claimed += 1
            assert abs(walls.width / photo.width - 1) < 0.03, seed
    assert claimed >= 30     # 25 before the doorway was skipped


def test_a_window_in_a_deep_niche_does_not_hide_its_wall():
    """If almost only the window can be seen, its glass may still be taken for the wall. Then the room comes out as much too wide as the niche is deep."""
    right = 0
    for seed in range(40):
        photo = make_photo(np.random.default_rng(700 + seed), corner=False, size_error=0, fov=100, window=True)
        h, w = photo.raw.shape
        walls = seen_walls(photo.raw, photo.focal, w / 2, h / 2)
        if walls.width:
            assert -0.1 < walls.width - photo.width < 0.35, seed
            right += abs(walls.width / photo.width - 1) < 0.03
    assert right >= 10       # 3 before openings in a wall counted as part of it


def test_at_least_is_never_more_than_the_room():
    told = 0
    for seed in range(40):
        photo = make_photo(np.random.default_rng(300 + seed), corner=True, size_error=0, fov=95)
        h, w = photo.raw.shape
        walls = seen_walls(photo.raw, photo.focal, w / 2, h / 2)
        if walls.width_at_least and walls.width is None:
            told += 1
            assert walls.width_at_least < 1.03 * photo.width
    assert told >= 12        # often enough that this test means something


def test_browser_answers_are_up_to_date():
    for saved, now in zip(json.loads(FILE.read_text()), cases(), strict=True):
        for key, value in now["answers"].items():
            assert (saved["answers"][key] is None) == (value is None)
            assert value is None or np.allclose(saved["answers"][key], value, rtol=1e-6, atol=1e-6)


if __name__ == "__main__":
    FILE.write_text(json.dumps(cases()) + "\n")
    print(FILE, f"{FILE.stat().st_size / 1e3:.0f} KB")
