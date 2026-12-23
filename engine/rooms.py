"""HouseFished geometry core: room size from one depth map, and 'should this be visible there?'. NumPy only.
Camera axes: x right, y down, z forward. Units: metres."""
import numpy as np

FILM_DIAGONAL_MM = 43.27     # lenses are given in millimetres on 35 mm film

def points(out, f, cx, cy):
    """DA3METRIC rule: depth = f * out / 300, with f in pixels of THIS image size. Returns H x W x 3 points."""
    h, w = out.shape; v, u = np.mgrid[0:h, 0:w].astype(float); z = f * out / 300
    return np.stack([(u - cx) / f * z, (v - cy) / f * z, z], -1)

def normals(P):
    a = P[1:-1, 2:] - P[1:-1, :-2]; b = P[2:, 1:-1] - P[:-2, 1:-1]; n = np.cross(a, b)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12; return n

def up_vector(n, tries=3):
    """Direction of 'down', from floor and ceiling pixels. Assumes the camera is held within about 30 degrees of level."""
    d = np.array([0, 1.0, 0]); N = n.reshape(-1, 3)
    for lim in (0.85, 0.93, 0.97)[:tries]:
        c = N @ d; m = np.abs(c) > lim
        if m.sum() < 50: return d
        d = (N[m] * np.sign(c[m])[:, None]).mean(0); d /= np.linalg.norm(d)
    return d

def frame(n, d):
    """Rotation into room axes (walls along x and z) and how square the walls look, 0 to 1."""
    x = np.array([1.0, 0, 0]) - d[0] * d; x /= np.linalg.norm(x); z = np.cross(x, d)
    N = n.reshape(-1, 3); wall = np.abs(N @ d) < 0.25; a = np.arctan2(N[wall] @ x, N[wall] @ z)
    r = np.exp(4j * a).mean() if wall.any() else 0; t = np.angle(r) / 4
    return np.stack([np.cos(t) * x - np.sin(t) * z, d, np.sin(t) * x + np.cos(t) * z]), abs(r)

def find_lens(out, cx, cy, fovs=np.arange(50, 111, 2.5), step=2):
    """The right lens is the one that makes the room's corners square. Returns focal length and a trust value.
    Low trust = the photo looks straight at a wall, so the lens can't be found this way.
    Sideways and vertical positions in metres don't depend on the lens (it cancels out). Only depth does, in proportion.
    So the surface directions are worked out once and rescaled for each lens. Every 2nd pixel is enough."""
    w = out.shape[1]; fs = w / 2 / np.tan(np.radians(fovs) / 2); P = points(out, 1.0, cx, cy); s = []
    base = np.cross(P[1:-1, 2:] - P[1:-1, :-2], P[2:, 1:-1] - P[:-2, 1:-1])[::step, ::step]
    for f in fs:
        n = base * [f, f, 1.0]; n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-300; s.append(frame(n, up_vector(n))[1])
    s = np.array(s); i = int(s.argmax()); return fs[i], float(s.max() - np.median(s))

def wall(coord, facing, outer):
    """Position of a wall on one side: the outermost dense sheet of points that faces the room. None if not seen."""
    c = coord[facing]
    if len(c) < 60: return None
    e = np.quantile(coord, 0.995 if outer > 0 else 0.005); near = c[np.abs(c - e) < max(0.25, 0.08 * abs(e))]
    return float(np.median(near)) if len(near) > 60 else None

def layout(out, f, cx, cy):
    """Turns the camera's view into room axes and finds the walls. Returns the rotation (rows: across, down, into the room),
    how square the walls look, and {'x': (left, right), 'height': (ceiling, floor), 'z': (behind, far)}: metres from the camera
    along each axis, None where that wall isn't seen. Also the points in room axes."""
    P = points(out, f, cx, cy); n = normals(P); R, square = frame(n, up_vector(n))
    if abs(R[0, 0]) < abs(R[2, 0]): x = R[2] * np.sign(R[2, 0]); R = np.stack([x, R[1], np.cross(x, R[1])])
    Q = P[1:-1, 1:-1].reshape(-1, 3) @ R.T; N = n.reshape(-1, 3) @ R.T; walls = {}
    for k, name in ((0, 'x'), (1, 'height'), (2, 'z')):
        face = np.abs(N[:, k]) > 0.9; walls[name] = tuple(wall(Q[:, k], face & (Q[:, k] * s > 0), s) for s in (-1, 1))
    return R, square, walls, Q

def measure(out, f, cx, cy):
    """{'x': (size, both walls seen), 'z': ..., 'height': ...} in room axes. x is the axis most across the picture."""
    _, square, walls, Q = layout(out, f, cx, cy); res = {'square': square}
    for k, name in ((0, 'x'), (1, 'height'), (2, 'z')):
        lo, hi = walls[name]
        res[name] = (hi - lo, True) if lo is not None and hi is not None else (float(np.quantile(Q[:, k], 0.995) - np.quantile(Q[:, k], 0.005)), False)
    return res

def expect_visible(quad, R, t, f, cx, cy, shape, depth, slack=0.12, min_px=14, margin=0.04):
    """Should a flat thing seen in photo A (4 corners, shared 3D frame) be visible in photo B? 'yes', 'no' or 'unsure'."""
    g = np.linspace(0.1, 0.9, 5); a, b = np.meshgrid(g, g); a, b = a.ravel()[:, None], b.ravel()[:, None]
    X = ((1 - a) * (1 - b) * quad[0] + a * (1 - b) * quad[1] + a * b * quad[2] + (1 - a) * b * quad[3]) @ R.T + t
    if (X[:, 2] < 0.3).any(): return 'no'
    u, v = f * X[:, 0] / X[:, 2] + cx, f * X[:, 1] / X[:, 2] + cy; h, w = shape
    inside = (u > margin * w) & (u < (1 - margin) * w) & (v > margin * h) & (v < (1 - margin) * h)
    if inside.mean() < 0.2: return 'no'
    if inside.mean() < 0.95 or np.ptp(u) < min_px or np.ptp(v) < min_px: return 'unsure'
    seen = depth[v.round().astype(int), u.round().astype(int)] > X[:, 2] * (1 - slack) - 0.05
    return 'yes' if seen.mean() > 0.9 else 'no' if seen.mean() < 0.1 else 'unsure'

def honest_range(size, past_log_errors, cover=0.9):
    """Turns one size into a range, using the errors measured on real rooms. Needs at least 9 rooms for 90%."""
    e = np.sort(np.abs(past_log_errors)); k = int(np.ceil((len(e) + 1) * cover))
    if k > len(e): raise ValueError('measure more rooms first')
    return size * np.exp(-e[k - 1]), size * np.exp(e[k - 1])
