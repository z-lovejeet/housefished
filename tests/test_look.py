"""Comparing one spot straight on in two photos."""
import cv2
import numpy as np

from engine.look import compare_spot, straighten

SQUARE = np.array([[150, 100], [350, 100], [350, 300], [150, 300]], float)
SLANTED = np.array([[180, 90], [330, 130], [325, 290], [175, 320]], float)


def wall(brightness: float = 1.0, seed: int = 0) -> np.ndarray:
    shade = np.linspace(170, 215, 500)[None, :, None] * brightness
    return np.clip(shade + np.random.default_rng(seed).normal(0, 3, (400, 500, 3)), 0, 255).astype(np.uint8)


def with_window(photo: np.ndarray, corners: np.ndarray) -> np.ndarray:
    window = np.full((200, 200, 3), 70, np.uint8)
    for x in (12, 106):
        window[12:188, x:x + 82] = [205, 225, 240]
    turn = cv2.getPerspectiveTransform(np.array([[0, 0], [200, 0], [200, 200], [0, 200]], np.float32), corners.astype(np.float32))
    size = photo.shape[1::-1]
    there = cv2.warpPerspective(np.ones((200, 200), np.uint8), turn, size) > 0
    return np.where(there[..., None], cv2.warpPerspective(window, turn, size), photo)


def test_a_window_is_found_again_from_another_angle_in_other_light_and_a_little_off():
    first, second = with_window(wall(), SQUARE), with_window(wall(0.7, 1), SLANTED)
    alike, here, there = compare_spot(first, SQUARE, second, SLANTED + [6, -5])
    assert alike > 0.8 and 0.7 < there / here < 1.4


def test_plain_wall_keeps_hardly_any_edges():
    alike, here, there = compare_spot(with_window(wall(), SQUARE), SQUARE, wall(0.7, 1), SLANTED)
    assert here > 1 and there / here < 0.15 and alike < 0.5


def test_straightening_says_how_much_of_the_spot_is_in_the_photo():
    assert straighten(wall(), SQUARE, (96, 96))[1] == 1
    assert 0.4 < straighten(wall(), SQUARE - [250, 0], (96, 96))[1] < 0.6
