"""The phase 0 script on simulated photos: same code path as the real ones, without the model."""
import numpy as np
import pytest

from engine.depth import Depth, Photo, to_model_size
from engine.simroom import IMAGE, make_photo
from eval.phase0 import study, verdict


@pytest.mark.parametrize("kind, corner", [("facing 1x", False), ("corner 1x", True)])
def test_study_recovers_a_simulated_room(kind, corner):
    for i in range(20):
        p = make_photo(np.random.default_rng([5, i]), corner, size_error=0)
        photo = Photo(np.zeros((*IMAGE, 3), np.uint8), p.focal)
        tape = {"facing_wall": p.width, "other_direction": p.length, "ceiling": p.height, "phone_to_wall": float(p.depth[189, 252])}
        row = study(photo, Depth(p.raw, np.zeros(IMAGE, bool)), kind, tape)
        if row["ours"]["both_walls"]:
            assert abs(row["ours"]["width_error_pct"]) < 6
            if not corner:
                assert row["units_check"]["ratio"] == pytest.approx(1, abs=0.1)
            return
    pytest.fail("no simulated photo showed both walls")


@pytest.mark.parametrize("errors, result", [
    ([5, -10, 15], "pass"), ([5, -10, 36], "continue, lead with contradictions"), ([22, -25, 10], "continue, lead with contradictions"),
    ([31, -40, 35], "stop"), ([5, None, 10], "not enough rooms")])
def test_gate_rule(errors, result):
    assert verdict(dict(enumerate(errors)))["result"] == result


@pytest.mark.parametrize("size, expected", [((3024, 4032), (378, 504)), ((4032, 3024), (504, 378)), ((1080, 1920), (280, 504))])
def test_resize_matches_the_models_rule(size, expected):
    assert to_model_size(np.zeros((*size, 3), np.uint8)).shape[:2] == expected
