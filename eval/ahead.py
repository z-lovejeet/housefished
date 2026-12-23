"""Asks the models everything a test needs before it starts, one model in memory at a time, and keeps the answers in data/kept/.
Three models at once don't fit in 16 GB and then everything crawls. With this, repeating a test takes seconds.
"""
import hashlib
import inspect
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import torch

from engine import agree, depth, place, rooms, see
from engine import compare as comparing
from engine.compare import Comparison, compare
from engine.see import NotKept, Shot, match_points, together
from eval.phase0 import ROOT

FOLDER = ROOT / "data/kept"
# Placing two photos takes seconds of our own arithmetic. It is kept as well, under a name that changes as soon as any code it depends on does.
_PLACING = [place, rooms, agree.View, agree.Pair, agree.depths_agree, agree.colours_agree, see.Shot, see.proposals_for, see.place]
_VERSION = hashlib.sha1("".join(inspect.getsource(part) for part in _PLACING).encode()).hexdigest()[:10]


def _place(a: Shot, b: Shot):
    return see.kept(f"placed-{_VERSION}", [a.image, b.image], lambda: see.place(a, b), needs_model=False)


def keep_answers() -> None:
    """Also passed to helper processes, so that they use the same folder."""
    see.KEEP, comparing.place = FOLDER, _place
    torch.set_num_threads(2)


def _points(image: np.ndarray) -> None:
    Shot(image).points


def _matches(images: tuple[np.ndarray, np.ndarray]) -> None:
    match_points(Shot(images[0]), Shot(images[1]))


def _forget() -> None:
    depth.load_model.cache_clear()
    see._finder.cache_clear()
    if torch.backends.mps.is_available():
        torch.mps.empty_cache()


def work_ahead(pairs: list[tuple[np.ndarray, np.ndarray]]) -> None:
    keep_answers()
    images = list({id(i): i for pair in pairs for i in pair}.values())
    pairs = [p for p in pairs if Shot(p[0]).small.shape == Shot(p[1]).small.shape]

    def stage(name: str, work) -> None:
        start = time.time()
        work()
        _forget()
        print(f"  {name}: {time.time() - start:.0f} s", flush=True)

    print(f"asking the models about {len(images)} photos and {len(pairs)} pairs", flush=True)
    stage("distances", lambda: [Shot(i).raw for i in images])
    stage("windows and doors", lambda: [Shot(i).things for i in images])
    stage("both photos together", lambda: [together(Shot(a), Shot(b)) for a, b in pairs])
    with ProcessPoolExecutor(4, initializer=keep_answers) as pool:
        stage("small details", lambda: list(pool.map(_points, images, chunksize=4)))
        stage("matching details", lambda: list(pool.map(_matches, pairs, chunksize=4)))


def _only_kept() -> None:
    keep_answers()
    see.ONLY_KEPT = True


def _compare(images: tuple[np.ndarray, np.ndarray]) -> Comparison | None:
    try:
        return compare(Shot(images[0]), Shot(images[1]))
    except NotKept:                                        # it wants a closer look at a spot nobody has looked at yet
        return None


def compare_pairs(pairs: list[tuple[np.ndarray, np.ndarray]]) -> list[Comparison]:
    """The same answers as compare() for every pair, but with the slow work done ahead and our own rules spread over the processor."""
    work_ahead(pairs)
    with ProcessPoolExecutor(8, initializer=_only_kept) as pool:
        found = list(pool.map(_compare, pairs, chunksize=2))
    return [c or compare(Shot(a), Shot(b)) for c, (a, b) in zip(found, pairs)]
