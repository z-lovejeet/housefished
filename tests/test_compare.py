"""The decision step: agree, disagree, can't tell, or nothing to say. Made-up photos of one wall, so no models are needed."""
from types import SimpleNamespace

import numpy as np
import pytest

from engine.agree import Box
from engine.compare import check
from tests.test_agree import H, W, WINDOW, pair, true_corners


def shot(corners: np.ndarray | None, things: list[Box], fill: int = 250) -> SimpleNamespace:
    """A wall, with a framed window at the given corners if there are any. `fill` is the brightness of its panes."""
    photo = np.full((H, W, 3), 170, np.uint8) + np.random.default_rng(0).integers(0, 8, (H, W, 3), dtype=np.uint8)
    if corners is not None:
        x0, y0, x1, y1 = *np.maximum(corners.min(0), 0).astype(int), *corners.max(0).astype(int)
        bar = max(2, (x1 - x0) // 14)
        photo[y0:y1, x0:x1] = 60
        for left, right in ((x0 + bar, (x0 + x1) // 2 - bar // 2), ((x0 + x1) // 2 + bar // 2 + 1, x1 - bar)):
            photo[y0 + bar:y1 - bar, left:right] = fill
    return SimpleNamespace(image=photo, small=photo, things=things)


@pytest.fixture(autouse=True)
def no_model(monkeypatch):
    """The close-up needs the real detector. Here it finds nothing unless a test says otherwise."""
    monkeypatch.setattr("engine.compare.find_things", lambda *_: [])


@pytest.fixture
def scene():
    p = pair()
    there = true_corners(p)
    return p, there, shot(WINDOW.corners(), [WINDOW]), Box("window", 0.6, *there.min(0), *there.max(0))


def test_the_same_window_in_both_photos_agrees(scene):
    p, there, first, twin = scene
    assert check(p, first, shot(there, [twin]), WINDOW, True).state == "agree"


def test_a_missing_window_disagrees_only_when_the_spot_is_plain_wall(scene):
    p, there, first, _ = scene
    finding = check(p, first, shot(None, []), WINDOW, True)
    assert finding.state == "disagree" and finding.seen_in_first
    assert np.abs(finding.spot - there).max() < 1


def test_a_window_the_detector_missed_is_not_a_disagreement(scene):
    p, there, first, _ = scene
    assert check(p, first, shot(there, []), WINDOW, True).state == "cant_tell"


def test_a_weak_guess_on_plain_wall_does_not_hide_a_missing_window(scene):
    p, there, first, twin = scene
    weak = Box("window", 0.28, twin.x0, twin.y0, twin.x1, twin.y1)
    assert check(p, first, shot(None, [weak]), WINDOW, True).state == "disagree"
    assert check(p, first, shot(there, [weak]), WINDOW, True).state == "agree"


def test_a_close_up_can_stop_an_alarm(scene, monkeypatch):
    p, _, first, _ = scene
    monkeypatch.setattr("engine.compare.find_things", lambda image, *_: [Box("window", 0.6, 100, 100, image.shape[1] - 100, image.shape[0] - 100)])
    assert check(p, first, shot(None, []), WINDOW, True).state == "cant_tell"


def test_a_radiator_never_raises_an_alarm(scene):
    p, _, _, _ = scene
    radiator = Box("radiator", 0.9, WINDOW.x0, WINDOW.y0, WINDOW.x1, WINDOW.y1)
    assert check(p, shot(WINDOW.corners(), [radiator]), shot(None, []), radiator, True).state == "cant_tell"


def test_a_door_in_the_window_s_place_is_not_called_plain_wall(scene):
    p, there, first, twin = scene
    assert check(p, first, shot(there, [Box("door", 0.9, twin.x0, twin.y0, twin.x1, twin.y1)], fill=90), WINDOW, True).state == "cant_tell"


def test_a_blank_shape_without_edges_accuses_nobody(scene):
    p, _, _, _ = scene
    blank = shot(None, [WINDOW])
    blank.image[int(WINDOW.y0):int(WINDOW.y1), int(WINDOW.x0):int(WINDOW.x1)] += 9
    assert check(p, blank, shot(None, []), WINDOW, True).state == "cant_tell"


def test_a_window_we_can_hardly_see_accuses_nobody(scene):
    p, _, _, _ = scene
    assert check(p, shot(None, [WINDOW]), shot(None, []), WINDOW, True).state == "cant_tell"


def test_nothing_is_said_about_a_part_of_the_room_the_other_photo_does_not_show(scene):
    _, _, first, _ = scene
    assert check(pair(degrees=75), first, shot(None, []), WINDOW, True) is None
    assert check(pair(block=(-1.0, 1.0, 2.0)), first, shot(None, []), WINDOW, True) is None
