"""Looks for the four-point star that Google's Gemini app puts in the bottom right corner of pictures its AI made or changed.
https://blog.google/innovation-and-ai/products/nano-banana-pro calls it "a visible watermark (the Gemini sparkle)". It can be switched off, cropped or
painted over, so finding none proves nothing. The browser does the same: lib/measure/star.ts.

The star is white and see-through. Its middle always sits 7/6 of its own size from the right edge and from the bottom edge, whatever the size. So
there is only one place to look for each size. There we check if the inside is brighter than the outside all along the star's outline, and if the picture
is otherwise even on both sides of it. A shiny chair leg is brighter inside too, but it keeps getting brighter towards its middle.
"""
import cv2
import numpy as np

LONG_SIDE = 1200                                 # pixels: photos are shrunk to this first
SIZES = np.geomspace(0.02, 0.11, 90)             # tip to tip, as a share of the photo's shorter side
FROM_EDGE = 7 / 6                                # from its middle to the edges, in star sizes
CURVE = 0.68                                     # |x|^0.68 + |y|^0.68 = 1 draws its outline
WHITE = 0.55                                     # how white it makes the picture: 0 is not at all, 1 is pure white
INSIDE, OUTSIDE = 0.78, 1.28                     # where we compare, as shares of the way from the middle to the outline
STEP, LEAST = 0.4, 3.0                           # brighter means: by this share of what the white should do, and at least this much, of 255
ALL_ROUND = 0.9                                  # share of the outline that must pass
DEEP, WIDE = 0.4, 1.65                           # further in and further out, where nothing more should change
EVEN = 0.35                                      # on average, what changes there may be this share of the step at the outline


def _outline() -> np.ndarray:
    """Points on the outline, 13 on each of its four curves, without the thin tips. 1 is the distance from the middle to a tip."""
    angle = np.radians(np.linspace(12, 78, 13))
    x, y = np.cos(angle) ** (2 / CURVE), np.sin(angle) ** (2 / CURVE)
    return np.concatenate([np.stack([sx * x, sy * y], 1) for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1))])


OUTLINE = _outline()


def find_star(image: np.ndarray) -> tuple[float, float, float, float] | None:
    """Middle (x, y) and size as shares of the photo's width, height and shorter side, and the share of the outline that fits. None if there is none."""
    x, y, size, fits = best_star(image)
    return (x, y, size, fits) if fits >= ALL_ROUND else None


def best_star(image: np.ndarray) -> tuple[float, float, float, float]:
    h, w = image.shape[:2]
    k = min(1.0, LONG_SIDE / max(h, w))
    grey = (cv2.resize(image, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA) if k < 1 else image).astype(np.float32).mean(2)
    h, w = grey.shape
    best = (0.0, 0.0, 0.0, 0.0)
    for share in SIZES:
        size = share * min(h, w)
        for dx in (-0.05, 0.0, 0.05):
            for dy in (-0.05, 0.0, 0.05):
                x, y = w - size * (FROM_EDGE + dx), h - size * (FROM_EDGE + dy)
                deep, inside, outside, wide = (_read(grey, x + OUTLINE[:, 0] * size / 2 * r, y + OUTLINE[:, 1] * size / 2 * r) for r in (DEEP, INSIDE, OUTSIDE, WIDE))
                fits = float((inside - outside >= np.maximum(LEAST, STEP * WHITE * (255 - outside))).mean())
                if fits > best[3] and max(abs((deep - inside).mean()), abs((outside - wide).mean())) <= EVEN * (inside - outside).mean():
                    best = (x / w, y / h, share, fits)
    return best


def _read(grey: np.ndarray, x: np.ndarray, y: np.ndarray) -> np.ndarray:
    """Brightness between pixels, a mix of the four around each point."""
    h, w = grey.shape
    x, y = np.clip(x - 0.5, 0, w - 1.001), np.clip(y - 0.5, 0, h - 1.001)
    c, r = x.astype(int), y.astype(int)
    u, v = x - c, y - r
    return (grey[r, c] * (1 - u) + grey[r, c + 1] * u) * (1 - v) + (grey[r + 1, c] * (1 - u) + grey[r + 1, c + 1] * u) * v
