"""Heights in 1 m cells for whole villages, for the game KUST 891: ground, roofs, sheds, hedges, trees.

Same reading as heights.py. For every cell four numbers leave this step: the middle height of the ground, the middle height of the
lowest echoes (roofs stay, leaves fall away), the top, and how much of it is leaves. No laser point is stored or uploaded, and the login is never printed.
Source: Laserdata Nedladdning, skog, © Lantmäteriet, processed, CC BY 4.0.
"""
import os, json, numpy as np, heights as H
S = 100; BOX = json.load(open(H.HERE + '/village.json'))   # name: [east, north, east, north] in SWEREF 99 TM
def load(_):
    GEO = []; C = []
    if 'sq' in BOX:   # a list of squares: [east / 100, north / 100]
        for i, j in BOX['sq']: x, y = i * S, j * S; GEO.append(np.array([(x, y), (x + S, y), (x + S, y + S), (x, y + S)], float)); C.append((x, y, x + S, y + S))
        return GEO, np.array(C, float)
    for n, (e0, n0, e1, n1) in BOX.items():
        for x in range(int(e0 // S) * S, int(e1), S):
            for y in range(int(n0 // S) * S, int(n1), S): GEO.append(np.array([(x, y), (x + S, y), (x + S, y + S), (x, y + S)], float)); C.append((x, y, x + S, y + S))
    return GEO, np.array(C, float)
def measure(k, G, P, src, out, moved=None):
    x, y, z, c, last, multi = P; x0, y0 = G[0]; good = (c != 7) & (c != 18) & (x >= x0) & (y >= y0) & (x < x0 + S) & (y < y0 + S)
    if good.sum() < 500: return False
    i = np.flatnonzero(good); z = z[i].astype(float); ix = (np.floor(y[i] - y0) * S + np.floor(x[i] - x0)).astype(int); q = lambda v: np.uint16(np.clip(round((v + 20) * 20), 1, 65535)); R = np.zeros((4, S * S), np.uint16)
    for a, keep, f in ((0, (c[i] == 2) | (c[i] == 9), np.median), (1, last[i], np.median), (2, np.ones(len(i), bool), np.max)):
        o = np.flatnonzero(keep); o = o[np.argsort(ix[o], kind='stable')]; j = ix[o]
        if not len(j): continue
        e = np.flatnonzero(np.r_[True, j[1:] != j[:-1], True])
        for s, t in zip(e[:-1], e[1:]): R[a, j[s]] = q(f(z[o[s:t]]))
    n = np.bincount(ix, minlength=S * S); m = np.bincount(ix, weights=multi[i].astype(float), minlength=S * S); R[3] = np.where(n > 0, np.round(m / np.maximum(n, 1) * 100) + 1, 0).astype(np.uint16)
    out.r[:] = [(0, 0)]; out.b.append((k, x0, y0, src)); out.g.append((k, x0, y0, S, S)); out.gv.append(R.ravel()); return True
if __name__ == '__main__': H.load = load; H.measure = measure; H.main()
