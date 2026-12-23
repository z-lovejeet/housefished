"""Placing two photos in one room: a made-up box room where both camera positions are known exactly. No models needed."""
import numpy as np
import pytest

from engine.agree import Box, Pair
from engine.place import NOBODY, Details, Evidence, choose, from_points, from_walls, lookalikes, matching_near, nudge, room_of, slide_test

H, W, F = 189, 252, 120.0
ROOM = np.array([3.0, 2.5, 4.0])                            # width, height (y points down), length


def camera(x: float, z: float, yaw: float, pitch: float = 4) -> tuple[np.ndarray, np.ndarray]:
    """World to camera turn, and position. Yaw 0 looks along +z, the far wall."""
    y, p = np.radians([yaw, pitch])
    turn = np.array([[1, 0, 0], [0, np.cos(p), -np.sin(p)], [0, np.sin(p), np.cos(p)]]) @ np.array([[np.cos(y), 0, -np.sin(y)], [0, 1, 0], [np.sin(y), 0, np.cos(y)]])
    return turn, np.array([x, 1.1, z])


def see(turn: np.ndarray, at: np.ndarray, size_error: float = 1.0) -> tuple[np.ndarray, np.ndarray]:
    """(raw model output, colour photo) of the empty room. Every wall has its own colour and a pattern."""
    v, u = np.mgrid[0:H, 0:W]
    rays = np.stack([(u - W / 2) / F, (v - H / 2) / F, np.ones((H, W))], -1).reshape(-1, 3) @ turn
    with np.errstate(divide="ignore"):
        reach = np.where(rays > 0, (ROOM - at) / rays, -at / rays)
    wall = reach.argmin(1)
    depth = reach.min(1)                                    # rays have length 1 along the camera's z, so this is depth
    spot = at + rays * depth[:, None]
    side = wall * 2 + (rays[np.arange(len(rays)), wall] > 0)
    paint = np.array([[200, 90, 80], [80, 160, 90], [235, 235, 230], [120, 80, 50], [90, 100, 200], [210, 190, 90]])[side]
    pattern = 1 + 0.12 * np.sin(spot.sum(1) * 9)
    return (depth * 300 / F * size_error).reshape(H, W), np.clip(paint * pattern[:, None], 0, 255).astype(np.uint8).reshape(H, W, 3)


def truth(p, q) -> tuple[np.ndarray, np.ndarray]:
    return q[0] @ p[0].T, q[0] @ (p[1] - q[1])


def turn_error(R, S) -> float:
    return float(np.degrees(np.arccos(np.clip((np.trace(R @ S.T) - 1) / 2, -1, 1))))


def shared_points(p, q, count: int = 300) -> np.ndarray:
    """The same spots on the walls, seen by both cameras."""
    rng = np.random.default_rng(0)
    spots = rng.uniform(0, 1, (4000, 3)) * ROOM
    spots[np.arange(4000), rng.integers(0, 3, 4000)] = 0
    far = rng.random(4000) > 0.5
    spots = np.where(far[:, None], ROOM - spots, spots)
    ends, ok = [], np.ones(4000, bool)
    for turn, at in (p, q):
        X = (spots - at) @ turn.T
        uv = X[:, :2] / X[:, 2:] * F + [W / 2, H / 2]
        ok &= (X[:, 2] > 0.3) & (uv > 2).all(1) & (uv < [W - 3, H - 3]).all(1)
        ends.append(uv)
    return np.concatenate(ends, 1)[ok][:count]


SAME_WAY = camera(0.5, 0.4, 22), camera(2.5, 0.5, -20)
ACROSS = camera(0.4, 0.4, 38), camera(2.6, 0.5, -52)       # the second one mostly looks at the side wall


@pytest.mark.parametrize("cameras", [SAME_WAY, ACROSS])
def test_the_walls_alone_place_an_empty_room(cameras):
    rooms = [room_of(see(*c)[0], F) for c in cameras]
    R, t = truth(*cameras)
    best = min(from_walls(*rooms), key=lambda p: turn_error(p.R, R))
    assert turn_error(best.R, R) < 3
    assert np.linalg.norm(best.t - t) < 0.25


def test_a_wrong_size_in_one_photo_does_not_matter():
    first, second = SAME_WAY
    rooms = [room_of(see(*first)[0], F), room_of(see(*second, size_error=1.15)[0], F)]
    best = min(from_walls(*rooms), key=lambda p: turn_error(p.R, truth(first, second)[0]))
    assert np.linalg.norm(best.t - truth(first, second)[1]) < 0.3
    assert np.median(best.b.depth) == pytest.approx(np.median(see(*second)[0]) * F / 300, rel=0.05)


def test_matched_points_place_two_photos_and_nudging_improves_a_rough_guess():
    p, q = SAME_WAY
    a, b = (room_of(see(*c)[0], F).view for c in (p, q))
    points, (R, t) = shared_points(p, q), truth(p, q)
    assert turn_error(from_points(a, b, points)[0].R, R) < 2
    c = np.radians(5)
    rough = Pair(a, b, np.array([[np.cos(c), 0, -np.sin(c)], [0, 1, 0], [np.sin(c), 0, np.cos(c)]]) @ R, t + [0.15, 0, 0.1])
    better = nudge(rough, points)
    assert turn_error(better.R, R) < 1.5
    assert np.linalg.norm(better.t - t) < 0.1


def details(points: np.ndarray, shuffled: bool = False, common: bool = False) -> tuple[Details, Details]:
    """Every shared spot gets its own look, slightly different in the second photo. Each photo also has details the other one doesn't."""
    rng = np.random.default_rng(3)
    unit = lambda x: x / np.linalg.norm(x, axis=1, keepdims=True)
    looks = unit(rng.normal(size=(len(points), 128)))
    other = unit(looks + 0.05 * rng.normal(size=looks.shape))
    both = []
    for xy, look in ((points[:, :2], looks), (points[:, 2:], rng.permutation(other) if shuffled else other)):
        extra = rng.uniform(5, [W - 5, H - 5], (200, 2))
        both.append(Details(np.concatenate([xy, extra]), np.concatenate([look, unit(rng.normal(size=(200, 128)))]), np.full(len(xy) + 200, common)))
    return both[0], both[1]


def test_details_line_up_at_the_right_place_and_not_when_slid():
    p, q = SAME_WAY
    pair = Pair(room_of(see(*p)[0], F).view, room_of(see(*q)[0], F).view, *truth(p, q))
    points = shared_points(p, q)
    mine = details(points)
    lined_up, slid = slide_test(pair, *mine, lookalikes(*mine))
    assert lined_up > 0.8 * len(points) and slid < 3
    turned = Pair(pair.a, pair.b, pair.R @ see_turn(12), pair.t)
    assert slide_test(turned, *mine, lookalikes(*mine))[0] < 0.1 * len(points)


def test_details_around_a_thing_count_but_floorboards_do_not():
    p, q = SAME_WAY
    pair = Pair(room_of(see(*p)[0], F).view, room_of(see(*q)[0], F).view, *truth(p, q))
    points = shared_points(p, q)
    X = pair.a.lift(points[:, :2]) @ p[0] + p[1]                                   # where each spot is in the room
    floor = np.abs(X[:, 1] - ROOM[1]) < 0.1
    corners = pair.a.project((np.array([[1, 0.5, 4], [2, 0.5, 4], [2, 1.5, 4], [1, 1.5, 4]]) - p[1]) @ p[0].T)
    box = Box("window", 1, *corners.min(0), *corners.max(0))
    size = max(box.x1 - box.x0, box.y1 - box.y0)
    around = (points[:, 0] > box.x0 - size) & (points[:, 0] < box.x1 + size) & (points[:, 1] > box.y0 - size) & (points[:, 1] < box.y1 + size)
    assert matching_near(pair, *details(points[~floor]), box) >= 0.7 * (around & ~floor & (np.abs(X[:, 1]) > 0.1)).sum()
    assert matching_near(pair, *details(points[floor]), box) <= 0.1 * (around & floor).sum() + 1


def see_turn(degrees: float) -> np.ndarray:
    c = np.radians(degrees)
    return np.array([[np.cos(c), 0, -np.sin(c)], [0, 1, 0], [np.sin(c), 0, np.cos(c)]])


def test_a_right_placement_is_accepted_and_different_rooms_are_not():
    p, q = SAME_WAY
    (raw_a, photo_a), (raw_b, photo_b) = see(*p), see(*q)
    a, b = room_of(raw_a, F), room_of(raw_b, F)
    points, R = shared_points(p, q), truth(p, q)[0]
    by_walls = [("walls", x) for x in from_walls(a, b)]
    proposals = [*by_walls, *(("details", x) for x in from_points(a.view, b.view, points))]
    pair, evidence = choose(proposals, R, points, (photo_a, photo_b), details(points))
    assert pair is not None and evidence.good and turn_error(pair.R, R) < 2
    # one method on its own isn't enough, however good it looks
    assert choose(by_walls, R, points, (photo_a, photo_b), details(points))[0] is None
    # nothing looks the same
    assert choose(proposals, R, points, (photo_a, photo_b), details(points, shuffled=True))[0] is None
    # the big 3D model says the second photo looks the other way
    assert choose(proposals, see_turn(180) @ R, points, (photo_a, photo_b), details(points))[0] is None
    # only windows, doors and radiators look the same
    assert choose(proposals, R, points, (photo_a, photo_b), details(points, common=True))[0] is None
    # the walls have other colours
    repainted = photo_b[..., ::-1] // 2 + np.random.default_rng(2).integers(0, 120, photo_b.shape, dtype=np.uint8)
    assert choose(proposals, R, points, (photo_a, repainted), details(points))[0] is None


def test_nothing_to_go_on_means_not_placed():
    photo, none = np.zeros((H, W, 3), np.uint8), Details(np.zeros((0, 2)), np.zeros((0, 128)), np.zeros(0, bool))
    assert choose([], np.eye(3), np.zeros((0, 4)), (photo, photo), (none, none)) == (None, Evidence(0, 0.0, 0.0, 0.0, 0.0, 180.0, NOBODY))
