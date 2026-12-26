"""Roof heights in 1 m cells for every building, for the game KUST 891: chimneys, dormers, lower wings, porches.

Same reading as heights.py; for each building two numbers a cell leave this step: the middle height and the top height above
the ground, in steps of 1 dm. No laser point is stored or uploaded, and the login is never printed.
Source: Laserdata Nedladdning, skog, © Lantmäteriet, processed, CC BY 4.0.
"""
import numpy as np, heights as H

def measure(k, G, P, src, out, moved=None):
    x, y, z, c, last, multi = P; good = (c != 7) & (c != 18)
    if isinstance(G, np.ndarray): cor = G; ins = H.inpoly(G, x, y)
    else:
        cor = []; ins = np.zeros(len(x), bool)
        for (rx, ry, ux, uy, a, e) in G:
            u = (x - rx) * ux + (y - ry) * uy; v = -(x - rx) * uy + (y - ry) * ux; ins |= (np.abs(u) < a) & (np.abs(v) < e); cor += [(rx + i * a * ux - j * e * uy, ry + i * a * uy + j * e * ux) for i in (-1, 1) for j in (-1, 1)]
        cor = np.array(cor)
    area = np.prod(cor.max(0) - cor.min(0))
    if (ins & good).sum() < max(4, .1 * area): return False
    x0, y0 = np.floor(cor.min(0)) - 2; nx, ny = np.ceil(cor.max(0) + 2 - (x0, y0)).astype(int)
    if nx * ny > 60000: return True
    d = (x > x0 - 7) & (x < x0 + nx + 7) & (y > y0 - 7) & (y < y0 + ny + 7) & ~ins & good & ((c == 2) | (c == 9))
    if d.sum() < 4: return False
    cx, cy = cor.mean(0); gx, gy, gz = x[d] - cx, y[d] - cy, z[d].astype(float); A = np.stack([np.ones(len(gx)), gx, gy], 1); w = np.ones(len(gx)); I = np.diag([1e-6, 4, 4]) * 5; m = np.median(gz)
    for _ in range(4): s = np.linalg.solve((A * w[:, None]).T @ A + I, (A * w[:, None]).T @ (gz - m)); r = gz - m - A @ s; w = 1 / (1 + (r / .4) ** 2)
    g0 = m + s[0]; i = np.flatnonzero(good & (x >= x0) & (y >= y0) & (x < x0 + nx) & (y < y0 + ny)); h = z[i].astype(float) - g0; ix = (np.floor(y[i] - y0) * nx + np.floor(x[i] - x0)).astype(int)
    M = np.full(nx * ny, 255, np.uint8); T = M.copy(); q = lambda v: int(np.clip(round(v * 10) + 10, 0, 254))   # 0 = 1 m below the ground, 254 = 24.4 m or more
    for arr, keep, f in ((M, last[i], np.median), (T, np.ones(len(i), bool), np.max)):
        o = np.flatnonzero(keep); o = o[np.argsort(ix[o], kind='stable')]; j = ix[o]
        if not len(j): continue
        e = np.flatnonzero(np.r_[True, j[1:] != j[:-1], True])
        for a, b in zip(e[:-1], e[1:]): arr[j[a]] = q(f(h[o[a:b]]))
    out.r[:] = [(0, 0)]; out.b.append((k, g0, s[1], s[2], src)); out.g.append((k, x0, y0, nx, ny)); out.gv.append(np.concatenate([M, T])); return True

if __name__ == '__main__': H.measure = measure; H.main()
