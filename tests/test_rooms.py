"""The geometry on simulated rooms with known answers."""
import numpy as np
import pytest

from engine.rooms import expect_visible, find_lens, honest_range, measure
from engine.simroom import IMAGE, make_photo

CX, CY = IMAGE[1] / 2, IMAGE[0] / 2


def photos(corner: bool, n: int = 12, **kw):
    return [make_photo(np.random.default_rng([1, corner, i]), corner, size_error=0, **kw) for i in range(n)]


@pytest.mark.parametrize("corner", [False, True])
def test_width_is_right_when_depth_is_perfect(corner):
    errors = [r["x"][0] / p.width - 1 for p in photos(corner, 24) if (r := measure(p.raw, p.focal, CX, CY))["x"][1]]
    assert len(errors) >= 4
    assert np.median(np.abs(errors)) < 0.02


def test_width_does_not_depend_on_the_lens_when_facing_a_wall():
    for p in photos(False):
        right, wrong = (measure(p.raw, f, CX, CY)["x"] for f in (p.focal, p.focal * 1.2))
        if right[1] and wrong[1]:
            assert wrong[0] == pytest.approx(right[0], rel=0.03)


def test_corners_reveal_the_lens():
    errors = [find_lens(p.raw, CX, CY)[0] / p.focal - 1 for p in photos(True)]
    assert np.median(np.abs(errors)) < 0.04


def test_trust_is_low_when_the_photo_is_straight_on():
    straight, corner = (np.median([find_lens(p.raw, CX, CY)[1] for p in photos(c)]) for c in (False, True))
    assert straight < 0.05 < corner


def test_range_covers_nine_in_ten_and_refuses_too_few_rooms():
    rng = np.random.default_rng(3)
    hits = []
    for _ in range(2000):
        low, high = honest_range(3.0 * np.exp(rng.normal(0, 0.1)), rng.normal(0, 0.1, 12))
        hits.append(low <= 3.0 <= high)
    assert np.mean(hits) >= 0.89
    with pytest.raises(ValueError):
        honest_range(3.0, rng.normal(0, 0.1, 8))


WINDOW = np.array([[-0.5, -0.5, 3], [0.5, -0.5, 3], [0.5, 0.5, 3], [-0.5, 0.5, 3]], float)


@pytest.mark.parametrize("move, depth, answer", [
    ([0, 0, 0], 3.0, "yes"),        # in plain view
    ([0, 0, 0], 1.0, "no"),         # something stands in front of it
    ([9, 0, 0], 3.0, "no"),         # out of the picture
    ([0, 0, -4], 3.0, "no"),        # behind the camera
    ([1.6, 0, 0], 3.0, "unsure"),   # cut off by the edge of the picture
])
def test_expect_visible(move, depth, answer):
    seen = expect_visible(WINDOW, np.eye(3), np.array(move, float), 350, CX, CY, IMAGE, np.full(IMAGE, depth))
    assert seen == answer
