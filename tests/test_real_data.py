"""Reading real-room collections and choosing photos from them. Uses a made-up room saved in the same file format, so nothing has to be downloaded."""
import json

import cv2
import numpy as np
import pytest
from PIL import Image

import eval.real_data as real
from eval import real_pairs
from engine.agree import depths_agree
from tests.test_place import F, H, ROOM, W, camera, see, truth, turn_error

VIEWS = [camera(1.5, 0.3, 0.5), camera(0.6, 0.4, 14), camera(2.4, 0.4, -14), camera(1.5, 0.3, 0.5, pitch=30), camera(0.5, 0.6, 40)]


@pytest.fixture
def capture(tmp_path, monkeypatch):
    """One room, five photos: two of them no use, because the camera points at the floor or shows only one side wall."""
    folder = tmp_path / "mushroom/room_datasets/test_room/iphone/long_capture"
    (folder / "images").mkdir(parents=True)
    (folder / "depth").mkdir()
    frames = []
    for i, (turn, at) in enumerate(VIEWS):
        raw, photo = see(turn, at)
        Image.fromarray(photo).save(folder / f"images/frame_{i:05d}.jpg", quality=95)
        cv2.imwrite(str(folder / f"depth/frame_{i:05d}.png"), (raw * F / 300 * 1000).round().astype(np.uint16))
        pose = np.eye(4)
        pose[:3, :3], pose[:3, 3] = turn.T, at
        frames.append({"fl_x": F, "fl_y": F, "cx": W / 2, "cy": H / 2, "w": W, "h": H, "file_path": f"images/frame_{i:05d}.jpg",
                       "depth_file_path": f"depth/frame_{i:05d}.png", "transform_matrix": (pose @ np.diag([1, -1, -1, 1])).tolist()})
    (folder / "transformations.json").write_text(json.dumps({"camera_model": "OPENCV", "frames": frames}))
    monkeypatch.setattr(real, "DATA", tmp_path)
    monkeypatch.setitem(real.PUBLISHED, "test_room", (ROOM[2], ROOM[0], ROOM[1]))
    return real.mushroom("iphone")


def test_it_reads_every_photo_in_order(capture):
    assert [p.name for p in capture] == [f"frame_{i:05d}" for i in range(5)]
    assert capture[0].room == "test_room" and capture[0].image.shape == (H, W, 3)
    assert capture[0].lens_degrees == pytest.approx(np.degrees(2 * np.arctan(W / 2 / F)), abs=0.5)


def test_the_true_width_is_the_distance_between_the_side_walls(capture):
    for photo in capture[:3]:
        assert photo.width == pytest.approx(ROOM[0], rel=0.02)
        assert real.confirmed(photo)
    assert capture[0].ceiling == pytest.approx(ROOM[1], rel=0.03)


def test_photos_that_cannot_give_a_true_width_are_left_out(capture):
    assert capture[3].width is None          # points at the floor
    assert not real.confirmed(capture[4])    # one side wall only


def test_a_width_that_does_not_match_the_laser_scan_is_not_trusted(capture, monkeypatch):
    monkeypatch.setitem(real.PUBLISHED, "test_room", (4.0, 3.4, 2.5))
    assert not real.confirmed(capture[0])


def test_holes_in_the_depth_do_not_move_the_walls(capture):
    path = capture[0].depth_path
    depth = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    depth[60:110, 80:150] = 0                # a window: the sensor sees nothing
    depth[:, :12] = 65000                    # far beyond what the sensor can measure
    cv2.imwrite(str(path), depth)
    again = real.mushroom("iphone")[0]
    assert (again.truth.depth == 0).mean() > 0.1
    assert again.width == pytest.approx(ROOM[0], rel=0.03)


def test_the_true_placement_of_two_photos(capture):
    pair, (R, t) = real.between(capture[1], capture[2]), truth(VIEWS[1], VIEWS[2])
    assert turn_error(pair.R, R) < 0.1 and np.allclose(pair.t, t, atol=1e-6)
    assert depths_agree(pair)[1] > 0.95


def test_chosen_photos_are_spread_along_the_walk():
    assert real.spread_out(list(range(100)), 4) == [12, 37, 62, 87]
    assert real.spread_out([1, 2], 4) == [1, 2]


# The photo check on real rooms: where a marked window is in every other photo, which pairs qualify, and the painting itself.

FAR_WINDOW = np.array([[1.0, 0.6, 4.0], [2.0, 0.6, 4.0], [2.0, 1.5, 4.0], [1.0, 1.5, 4.0]])      # a spot on the far wall, in room coordinates


def pixels(view: int, spots: np.ndarray) -> np.ndarray:
    turn, at = VIEWS[view]
    X = (spots - at) @ turn.T
    return X[:, :2] / X[:, 2:] * F + [W / 2, H / 2]


def test_a_window_marked_once_is_found_in_the_other_photos(capture):
    spot, clear, wall = real_pairs.spot_in(capture[2], capture[1], pixels(1, FAR_WINDOW))
    x, y = (spot.mean(0) * wall.shape[1] / W).astype(int)
    assert wall[y, x] and 0.05 < wall.mean() < 0.5                                             # that wall, and not the whole photo
    assert clear and np.abs(spot - pixels(2, FAR_WINDOW)).max() < 2
    near_the_corner = FAR_WINDOW * [0.8, 1, 1] - [0.7, 0, 0]
    assert real_pairs.spot_in(capture[2], capture[1], pixels(1, near_the_corner))[1]
    assert not real_pairs.spot_in(capture[4], capture[1], pixels(1, near_the_corner))[1]      # cut off by the edge of that photo


def test_pairs_are_sorted_by_what_the_cameras_could_really_see(capture):
    assert real_pairs._relation((capture[1], capture[2])) == "honest"
    assert real_pairs._relation((capture[0], capture[0])) is None                             # the same spot is not a second photo


def test_painting_over_a_window_leaves_plain_wall_and_touches_nothing_else():
    rng = np.random.default_rng(0)
    wall = np.clip(np.linspace(150, 190, 400)[None, :, None] * np.array([1, 0.96, 0.9]) + rng.normal(0, 3, (300, 400, 3)), 0, 255).astype(np.uint8)
    photo, corners = wall.copy(), np.array([[150.0, 80], [250, 80], [250, 200], [150, 200]])
    photo[80:200, 150:250] = [250, 250, 255]
    photo[60:230, 262:290] = [40, 90, 60]                                                     # a curtain next to it, which must not smear into the wall
    painted = real_pairs.paint_over(photo, corners)
    inside = painted[90:190, 160:240].astype(float)
    assert np.abs(inside.mean((0, 1)) - wall[90:190, 160:240].mean((0, 1))).max() < 6         # the wall's colour
    assert 1 < (inside - cv2.GaussianBlur(inside, (0, 0), 2)).std() < 6                       # and its grain
    far = np.ones((300, 400), bool)
    far[60:220, 130:270] = False
    assert (painted[60:230, 272:290] == [40, 90, 60]).all()
    assert (painted[far] == photo[far]).all()
