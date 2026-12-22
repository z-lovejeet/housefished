"""The photo-comparison rules on a made-up wall where every answer is known. No models needed."""
import numpy as np
import pytest

from engine.agree import Box, Pair, View, depths_agree, landing, matches_that_fit, overlap, stands_out

H, W, F = 378, 504, 250.0
WALL = 3.0                                                 # a flat wall 3 m in front of camera a


def turned(degrees: float) -> np.ndarray:
    a = np.radians(degrees)
    return np.array([[np.cos(a), 0, -np.sin(a)], [0, 1, 0], [np.sin(a), 0, np.cos(a)]])


def look_at_wall(R: np.ndarray, t: np.ndarray, block: tuple | None = None) -> View:
    """Depth map of the wall z = 3 (camera a's axes) from a camera with X_b = R X_a + t. Block: a box in front of the wall, (x0, x1, z)."""
    view = View(np.zeros((H, W)), F, W / 2, H / 2)
    v, u = np.mgrid[0:H, 0:W]
    rays = view.rays(np.stack([u.ravel(), v.ravel()], 1).astype(float))
    start, ways = -R.T @ t, rays @ R
    far = (WALL - start[2]) / ways[:, 2]
    if block:
        near = (block[2] - start[2]) / ways[:, 2]
        x = start[0] + near * ways[:, 0]
        far = np.where((x > block[0]) & (x < block[1]), near, far)
    return View(far.reshape(H, W), F, W / 2, H / 2)


def pair(degrees: float = 20, move: tuple = (-0.8, 0.0, 0.3), block: tuple | None = None) -> Pair:
    R, t = turned(degrees), np.array(move)
    return Pair(look_at_wall(np.eye(3), np.zeros(3)), look_at_wall(R, t, block), R, t)


WINDOW = Box("window", 0.9, 220, 120, 300, 200)


def true_corners(p: Pair) -> np.ndarray:
    return p.b.project(p.carry(p.a.rays(WINDOW.corners()) * WALL))


def test_a_window_lands_where_it_really_is():
    p = pair()
    spot = landing(p, WINDOW, np.random.default_rng(0))
    assert spot.visible == "yes"
    assert np.abs(spot.corners - true_corners(p)).max() < 1.0


def test_glass_that_fools_the_depth_map_does_not_move_the_window():
    p = pair()
    p.a.depth[125:195, 225:295] = 9.0                       # the depth model looks through the glass
    spot = landing(p, WINDOW, np.random.default_rng(0))
    assert np.abs(spot.corners - true_corners(p)).max() < 1.0


def test_a_window_behind_a_wardrobe_is_not_expected():
    assert landing(pair(block=(-1.0, 1.0, 2.0)), WINDOW, np.random.default_rng(0)).visible == "no"


def test_a_window_out_of_frame_is_not_expected():
    assert landing(pair(degrees=75), WINDOW, np.random.default_rng(0)).visible == "no"


def test_going_there_and_back_changes_nothing():
    p, X = pair(), np.random.default_rng(1).normal(size=(20, 3))
    assert np.allclose(p.flipped().carry(p.carry(X)), X)


def test_matched_points_confirm_a_right_placement_and_reject_a_wrong_one():
    p, rng = pair(), np.random.default_rng(2)
    a = np.stack([rng.uniform(150, 400, 200), rng.uniform(80, 300, 200)], 1)
    b = p.b.project(p.carry(p.a.lift(a)))
    assert matches_that_fit(p, np.concatenate([a, b], 1)).mean() > 0.95
    wrong = Pair(p.a, p.b, turned(50), p.t)
    assert matches_that_fit(wrong, np.concatenate([a, b], 1)).mean() < 0.05
    assert not len(matches_that_fit(p, np.zeros((0, 4))))


def test_depths_notice_a_wall_that_is_not_there():
    share, ok = depths_agree(pair())
    assert share > 0.4 and ok > 0.99
    open_room = pair()
    open_room.b.depth[:] *= 2                               # b sees straight through the wall a is sure about
    assert depths_agree(open_room)[1] < 0.05


def test_overlap_forgives_half_hidden_things():
    assert overlap(WINDOW, Box("window", 1, 220, 120, 260, 200)) == pytest.approx(1)
    assert overlap(WINDOW, Box("window", 1, 400, 120, 460, 200)) == 0


def test_plain_wall_does_not_stand_out_but_a_window_does():
    rng = np.random.default_rng(3)
    shade = np.linspace(150, 200, W)[None, :, None] * np.array([1.0, 0.95, 0.9])      # light falling off across the wall
    photo = np.clip(np.broadcast_to(shade, (H, W, 3)) + rng.normal(0, 6, (H, W, 3)), 0, 255).astype(np.uint8)
    corners = WINDOW.corners()
    assert stands_out(photo, corners) < 0.1
    photo[120:200, 220:300] = 245
    assert stands_out(photo, corners) > 0.8
