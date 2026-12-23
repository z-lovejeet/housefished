"""Ordinary photos cut out of a 360 degree photo, through any lens. Poly Haven photographs real rooms this way (CC0)."""
import numpy as np
import cv2


def cut(pano: np.ndarray, yaw: float, degrees_wide: float, size: tuple[int, int] = (1512, 1134), pitch: float = -4) -> np.ndarray:
    """What a camera at the same spot would photograph. Yaw 0 is the middle of the panorama, positive turns right. Positive pitch looks up."""
    w, h = size
    f = w / 2 / np.tan(np.radians(degrees_wide) / 2)
    u, v = np.meshgrid(np.arange(w) + 0.5 - w / 2, np.arange(h) + 0.5 - h / 2)
    x, y, z = u / f, v / f, np.ones_like(u)
    p, a = np.radians(pitch), np.radians(yaw)
    y, z = y * np.cos(p) - z * np.sin(p), y * np.sin(p) + z * np.cos(p)
    lon, lat = np.arctan2(x, z) + a, np.arctan2(-y, np.hypot(x, z))
    H, W = pano.shape[:2]
    px, py = ((lon / (2 * np.pi) + 0.5) * W - 0.5) % W, (0.5 - lat / np.pi) * H - 0.5
    wrapped = np.concatenate([pano, pano[:, :2]], 1)                      # so the seam at the back joins up
    return cv2.remap(wrapped, px.astype(np.float32), py.astype(np.float32), cv2.INTER_AREA if W > 3 * w else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
