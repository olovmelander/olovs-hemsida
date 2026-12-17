import { describe, expect, it } from 'vitest';
import { waterReach, waterDryGround, traceMaskOutline, refineNearShore, refineReachedWaterBeds, growFlatWaterMask, shoreWetness, SHORE_DAMP, WATER_REACH } from './water-reach.mjs';
import { carveTerrainTile } from './v2-water-bed.mjs';

const area = ring => {
  let a = 0;
  for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
};
const inRing = (x, z, ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};
/* a lake whose laser surface is flat at 10.00 out to radius 60, in a bowl rising 0.1 m/m */
const bowl = (x, z) => { const r = Math.hypot(x, z); return r <= 60 ? 10 : 10 + (r - 60) * 0.1; };
/* the traced ring: an octagon well inside the real shore, as an extract's sketch is */
const octagon = Array.from({ length: 8 }, (_, i) => [Math.cos(i / 8 * Math.PI * 2) * 52, Math.sin(i / 8 * Math.PI * 2) * 52]);

/* metres from (x, z) to a ring's nearest segment */
const toRing = (ring, x, z) => {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
};
const eachNode = (reach, visit) => {
  for (let r = 0; r < reach.rows; r++) for (let c = 0; c < reach.cols; c++) visit(reach.x0 + c * reach.cell, reach.z0 + r * reach.cell, r * reach.cols + c);
};
/* a pond traced off the photos: a circle of radius 20, every 2 m */
const traced = Array.from({ length: 63 }, (_, i) => [Math.cos(i / 63 * Math.PI * 2) * 20, Math.sin(i / 63 * Math.PI * 2) * 20]);
/* The water one SEES: every point of the drawn sheet (inside its outline) over ground
   below the sheet, on a 0.25 m grid. The rest of the sheet is under a bank, hidden. */
const visibleWater = (reach, ground) => {
  const xs = reach.outline.map(p => p[0]), zs = reach.outline.map(p => p[1]), points = [];
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.25) {
    for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.25) if (ground(x, z) < reach.level && inRing(x, z, reach.outline)) points.push([x, z]);
  }
  return points;
};
/* how far the visible water lies past the band round a ring */
const pastBand = (reach, ground, ring, band) => Math.max(0, ...visibleWater(reach, ground).filter(([x, z]) => !inRing(x, z, ring)).map(([x, z]) => toRing(ring, x, z) - band));

describe('the water the ground holds', () => {
  it('runs past a sketched ring to the shore the ground draws, as far as the sketch is uncertain', () => {
    const reach = waterReach({ ring: octagon, level: 10.06, heightAt: bowl });
    expect(reach.stats.outsideWetSquareMetres).toBeGreaterThan(1500);
    /* every wet node lies inside the true shore (radius 60 plus the 0.14 m the level and
       tolerance reach up the bank: 61.4 m), and within the sketch's band: a quarter of its
       39.8 m chords */
    const band = 39.8 * WATER_REACH.bandChordShare;
    let worstOutside = 0, worstBand = 0, wetAtVertex = 0;
    eachNode(reach, (x, z, i) => {
      if (!reach.wet[i]) return;
      worstOutside = Math.max(worstOutside, Math.hypot(x, z) - 61.4);
      if (!inRing(x, z, octagon)) worstBand = Math.max(worstBand, toRing(octagon, x, z) - band);
    });
    expect(worstOutside).toBeLessThanOrEqual(1e-9);
    expect(worstBand).toBeLessThanOrEqual(0.01);
    /* where the sketch's corners lie 8 m inside the shore, the water reaches the shore */
    for (const [x, z] of octagon) {
      const d = Math.hypot(x, z);
      if (reach.wetAt(x / d * 58, z / d * 58) === 1) wetAtVertex++;
    }
    expect(wetAtVertex).toBeGreaterThanOrEqual(6);
    /* the sheet's outline holds the ring and runs under the bank, never far up it; the water
       one sees ends on the band's edge where that cuts the flat lake surface */
    for (const p of octagon) expect(inRing(p[0], p[1], reach.outline)).toBe(true);
    for (const [x, z] of reach.outline) expect(Math.hypot(x, z)).toBeLessThan(61.4 + (WATER_REACH.tuckNodes + 1) * reach.cell);
    expect(pastBand(reach, bowl, octagon, band)).toBeLessThan(0.3);
    /* the bank distance: none at the shore, metres inside it */
    expect(reach.bankAt(64, 0)).toBe(0);
    expect(reach.bankAt(50, 0)).toBeGreaterThan(9);
    expect(reach.bankAt(50, 0)).toBeLessThan(13);
  });

  it('keeps a traced pond to its outline: a ditch running off it is cut 2 m out, on a smooth line (Angso 15)', () => {
    /* the pond's laser surface at 10, and a ditch running east at the same level, its floor
       3 m wide and its walls rising 0.4 m a metre */
    const pond = (x, z) => (Math.hypot(x, z) <= 20 ? 10 : 10 + (Math.hypot(x, z) - 20) * 0.1);
    const ground = (x, z) => (x > 0 && x < 70 ? Math.min(pond(x, z), 10 + Math.max(0, Math.abs(z) - 1.5) * 0.4) : pond(x, z));
    const reach = waterReach({ ring: traced, level: 10.06, heightAt: ground });
    const fit = waterReach({ ring: traced, heightAt: ground, surface: 10, fit: true });
    let farthest = 0;
    eachNode(reach, (x, z, i) => { if (reach.wet[i] && !inRing(x, z, traced)) farthest = Math.max(farthest, toRing(traced, x, z)); });
    expect(farthest).toBeLessThanOrEqual(WATER_REACH.bandMinimumMetres + 1e-6);
    expect(reach.stats.keptOffSquareMetres).toBeGreaterThan(30);
    expect(reach.stats.cutShare).toBeGreaterThan(0);
    /* the water one sees in the ditch ends on the band's edge, 22 m out, not on the lattice's steps */
    const inDitch = visibleWater(reach, ground).filter(([x, z]) => x > 20 && Math.abs(z) < 1.5);
    expect(inDitch.length).toBeGreaterThan(0);
    expect(Math.max(...inDitch.map(([x]) => x))).toBeGreaterThan(21.5);
    expect(pastBand(reach, ground, traced, WATER_REACH.bandMinimumMetres)).toBeLessThan(0.3);
    /* the level's fit still sees the ditch: water that would run off is evidence against a level */
    expect(fit.stats.outsideWetSquareMetres).toBeGreaterThan(reach.stats.outsideWetSquareMetres);
  });

  it('never draws water on ground mapped dry: a fairway below the level stays dry, and the sheet ends on its edge (Upsala 3)', () => {
    /* the lake's flat surface runs on east under a fairway mapped from x = 56 */
    const ground = (x, z) => (x > 40 ? 10 : bowl(x, z));
    const fairway = [[56, -20], [90, -20], [90, 20], [56, 20]];
    const dry = waterDryGround({ holes: [{ green: { ring: [] }, fairway: { rings: [fairway] }, tees: { pads: [] }, bunkers: [] }] });
    const open = waterReach({ ring: octagon, level: 10.06, heightAt: ground });
    const reach = waterReach({ ring: octagon, level: 10.06, heightAt: ground, dry });
    let onFairway = 0, openOnFairway = 0;
    eachNode(reach, (x, z, i) => { if (inRing(x, z, fairway)) { onFairway += reach.wet[i]; openOnFairway += open.wet[i]; } });
    expect(openOnFairway).toBeGreaterThan(20);
    expect(onFairway).toBe(0);
    /* the water one sees comes up to the fairway's own edge and stops there, not on the lattice */
    const seen = visibleWater(reach, ground).filter(([, z]) => Math.abs(z) < 10).map(([x]) => x);
    expect(Math.max(...seen)).toBeGreaterThan(55.6);
    expect(Math.max(...seen)).toBeLessThan(56.2);
    /* and fades out toward it */
    expect(reach.bankAt(55.5, 0)).toBeLessThan(1);
  });

  it('never spills over a saddle into the next hollow (Veckefjarden 6)', () => {
    /* a saddle running west from the pond, below its level, into a wide hollow lower still */
    const pond = (x, z) => (Math.hypot(x, z) <= 20 ? 10 : 10 + (Math.hypot(x, z) - 20) * 0.1);
    const hollow = (x, z) => 9.9 + Math.max(0, Math.abs(z) - 20, -24 - x > 0 ? 0 : x + 24, -50 - x) * 0.3;
    const saddle = (x, z) => (x < 0 ? 10 + Math.max(0, Math.abs(z) - 2) * 0.3 : Infinity);
    const ground = (x, z) => Math.min(pond(x, z), hollow(x, z), saddle(x, z));
    const reach = waterReach({ ring: traced, level: 10.06, heightAt: ground });
    eachNode(reach, (x, z, i) => { if (x < -24) expect(reach.wet[i]).toBe(0); });
    /* and none of it is seen there */
    expect(visibleWater(reach, ground).filter(([x]) => x < -23)).toEqual([]);
    expect(pastBand(reach, ground, traced, WATER_REACH.bandMinimumMetres)).toBeLessThan(0.3);
  });

  it('draws the same level from the fit, whatever is mapped dry beside it', () => {
    const ground = (x, z) => (x > 40 ? 10 : bowl(x, z));
    const dry = waterDryGround({ holes: [{ fairway: { rings: [[[56, -20], [90, -20], [90, 20], [56, 20]]] } }] });
    const plain = waterReach({ ring: octagon, heightAt: ground, surface: 10, fit: true });
    const mapped = waterReach({ ring: octagon, heightAt: ground, surface: 10, fit: true, dry });
    expect(mapped.fitted).toEqual(plain.fitted);
  });

  it('leaves an island the outline holds dry, however low its ground, and counts its shore as a bank', () => {
    /* the laser reads the island at the lake's own level, as a ground flown full does */
    const island = [[-10, -10], [10, -10], [10, 10], [-10, 10]];
    const reach = waterReach({ ring: octagon, level: 10.06, heightAt: bowl, islands: [island] });
    const plain = waterReach({ ring: octagon, level: 10.06, heightAt: bowl });
    let islandWet = 0, islandNodes = 0;
    for (let r = 0; r < reach.rows; r++) for (let c = 0; c < reach.cols; c++) {
      const x = reach.x0 + c * reach.cell, z = reach.z0 + r * reach.cell;
      if (!inRing(x, z, island)) continue;
      islandNodes++; islandWet += reach.wet[r * reach.cols + c];
    }
    expect(islandNodes).toBeGreaterThan(100);
    expect(islandWet).toBe(0);
    expect(reach.bankAt(0, 0)).toBe(0);
    expect(reach.bankAt(15, 0)).toBeLessThan(6.5);
    expect(plain.bankAt(15, 0)).toBeGreaterThan(30);
    /* the water round it and its outer shore are as they were */
    expect(reach.stats.outsideWetSquareMetres).toBe(plain.stats.outsideWetSquareMetres);
    for (const p of octagon) expect(inRing(p[0], p[1], reach.outline)).toBe(true);
  });

  it('never crosses a ridge into a basin of its own, nor runs past its reach', () => {
    /* a ridge at radius 70, and beyond it a hollow lower than the lake */
    const ground = (x, z) => { const r = Math.hypot(x, z); return r <= 60 ? 10 : r < 70 ? 10 + (r - 60) * 0.2 : r < 74 ? 12 : 9; };
    const reach = waterReach({ ring: octagon, level: 10.06, heightAt: ground });
    for (let r = 0; r < reach.rows; r++) for (let c = 0; c < reach.cols; c++) {
      const x = reach.x0 + c * reach.cell, z = reach.z0 + r * reach.cell;
      if (Math.hypot(x, z) > 72) expect(reach.wet[r * reach.cols + c]).toBe(0);
    }
    /* flat low ground all round: the water stops at its reach, and fades there */
    const flat = waterReach({ ring: octagon, level: 10.06, heightAt: () => 10 });
    expect(flat.stats.farthestOutsideMetres).toBeLessThanOrEqual(WATER_REACH.reachMetres + flat.cell);
  });

  it('holds to the laser\'s own surface when the level stands above it', () => {
    /* a level lifted 0.25 m clear of the surface would flood the gentle bank to 2.5 m more */
    const lifted = waterReach({ ring: octagon, level: 10.25, heightAt: bowl });
    const capped = waterReach({ ring: octagon, level: 10.25, surface: 10, heightAt: bowl });
    expect(capped.ceiling).toBeCloseTo(10 + WATER_REACH.wetToleranceMetres, 9);
    /* given no surface (a pond too small for the plate), it reads its own inside's lower quartile */
    expect(lifted.ceiling).toBeCloseTo(10 + WATER_REACH.wetToleranceMetres, 9);
    expect(lifted.stats.outsideWetSquareMetres).toBe(capped.stats.outsideWetSquareMetres);
  });

  it('stops at a cut where the lake runs on as another sheet, without fading there', () => {
    /* the lake's surface runs on east past the ring, and the flat sheet draws it beyond x = 55 */
    const ground = (x, z) => (x > 40 ? 10 : bowl(x, z));
    const reach = waterReach({ ring: octagon, level: 10.06, heightAt: ground, otherWater: x => x > 55 });
    for (let r = 0; r < reach.rows; r++) for (let c = 0; c < reach.cols; c++) {
      if (reach.x0 + c * reach.cell > 55.5) expect(reach.wet[r * reach.cols + c]).toBe(0);
    }
    /* the water just inside the cut is far from any bank: no fade toward the other sheet */
    expect(reach.bankAt(52, 0)).toBeGreaterThan(8);
    expect(reach.ownsAt(70, 0)).toBe(false);
    for (const [x] of reach.outline) expect(x).toBeLessThan(57);
  });

  it('draws no reach for a finely traced lake its caps would sample coarser than the far cell, but still fits its level', () => {
    /* a lake 2.4 km across: the sample cap takes its lattice past 5 m, where the sheet's
       outline would end in steps of a cell (Malaren at Bro Hof, 7.6 m) */
    const circle = n => Array.from({ length: n }, (_, i) => [Math.cos(i / n * Math.PI * 2) * 1200, Math.sin(i / n * Math.PI * 2) * 1200]);
    const flat = (x, z) => (Math.hypot(x, z) <= 1210 ? 10 : 10 + (Math.hypot(x, z) - 1210) * 0.1);
    /* traced every 3.7 m, finer than the lattice: the ring is the better shore */
    expect(waterReach({ ring: circle(2048), level: 10.06, heightAt: flat, near: () => false })).toBeNull();
    /* sketched every 118 m (Puttom's far lake has 61 m chords): the coarse lattice is still better */
    const sketched = waterReach({ ring: circle(64), level: 10.06, heightAt: flat, near: () => false });
    expect(sketched.cell).toBeGreaterThan(WATER_REACH.farCellMetres);
    const fitted = waterReach({ ring: circle(2048), heightAt: flat, near: () => false, surface: 10, fit: true });
    expect(fitted.cell).toBeGreaterThan(WATER_REACH.farCellMetres);
    expect(fitted.fitted.level).toBeGreaterThanOrEqual(10);
    /* a near lake the cap nudges just past the far cell (1.5 m grown three times: 5.06 m, as
       Veckefjarden's big lake on its long course) is still reached, finely traced or not */
    const near700 = Array.from({ length: 1024 }, (_, i) => [Math.cos(i / 1024 * Math.PI * 2) * 700, Math.sin(i / 1024 * Math.PI * 2) * 700]);
    const flat700 = (x, z) => (Math.hypot(x, z) <= 710 ? 10 : 10 + (Math.hypot(x, z) - 710) * 0.1);
    const nudged = waterReach({ ring: near700, level: 10.06, heightAt: flat700, near: () => true });
    expect(nudged.cell).toBeCloseTo(5.0625, 4);
    /* a far lake the caps leave at the far cell is still reached */
    const pond = waterReach({ ring: octagon, level: 10.06, heightAt: bowl, near: () => false });
    expect(pond.cell).toBe(WATER_REACH.farCellMetres);
  });

  it('leaves an island dry and the bed off it', () => {
    const ground = (x, z) => (Math.hypot(x - 20, z) < 8 ? 11 : bowl(x, z));
    const reach = waterReach({ ring: octagon, level: 10.06, heightAt: ground });
    expect(reach.wetAt(20, 0)).toBe(0);
    expect(reach.bankAt(20, 0)).toBe(0);
    expect(reach.wetAt(-20, 0)).toBe(1);
  });
});

describe('the ground mapped dry', () => {
  it('is every played surface, the scenery\'s, car parks, buildings and the ways at their drawn width', () => {
    const square = (x, z) => [[x, z], [x + 4, z], [x + 4, z + 4], [x, z + 4]];
    const dry = waterDryGround({
      holes: [{ green: { ring: square(0, 0) }, fairway: { rings: [square(10, 0)] }, tees: { pads: [{ ring: square(20, 0) }] }, bunkers: [{ ring: square(30, 0) }] }],
      scenery: { greens: [square(40, 0)], fairways: [], tees: [], bunkers: [], grass: [square(50, 0)], range: [], mappedFeatures: [{ kind: 'waste_sand', rings: [square(60, 0)] }] },
      infra: { parking: [{ ring: square(70, 0) }], buildings: [{ ring: square(80, 0) }],
        paths: [{ line: [[0, 10], [9, 10]] }, { line: [[0, 20], [9, 20]], widthMetres: 4 }], tracks: [{ line: [[0, 30], [9, 30]] }],
        roads: [{ line: [[0, 40], [9, 40]], surface: 'gravel' }, { line: [[0, 50], [9, 50]], kind: 'trunk' }] },
    });
    expect(dry.areas).toHaveLength(9);
    expect(dry.lines.map(line => line.half)).toEqual([1.5, 2, 1.7, 2.4, 8]);
    /* an empty model is no ground */
    expect(waterDryGround({})).toEqual({ areas: [], lines: [] });
  });
});

describe('the traced outline', () => {
  it('is the outer boundary of the largest piece, with its holes left out', () => {
    const cols = 30, rows = 30, mask = new Uint8Array(cols * rows);
    for (let r = 5; r < 25; r++) for (let c = 5; c < 25; c++) mask[r * cols + c] = 1;
    mask[15 * cols + 15] = 0;   /* a hole */
    mask[2 * cols + 2] = 1;     /* a speck elsewhere */
    const outline = traceMaskOutline(mask, cols, rows, 0, 0, 1);
    /* nodes 5..24 inclusive, cut midway to the next: 4.5..24.5, with its corners chamfered */
    expect(Math.abs(area(outline))).toBeCloseTo(20 * 20 - 4 * 0.125, 6);
    for (const [x, z] of outline) {
      expect(x).toBeGreaterThanOrEqual(4.5); expect(x).toBeLessThanOrEqual(24.5);
      expect(z).toBeGreaterThanOrEqual(4.5); expect(z).toBeLessThanOrEqual(24.5);
    }
  });
});

describe('the sheet near the bank', () => {
  it('is split fine where it meets the bank, conforming and the same way round', () => {
    const verts = [[0, 0], [40, 0], [40, 40], [0, 40]], faces = [[0, 1, 2], [0, 2, 3]];
    const bankAt = x => Math.max(0, x - 0);   /* the bank along x = 0 */
    const { V, F } = refineNearShore(verts, faces, bankAt, { maxEdge: 2, within: 6 });
    const signed = ([a, b, c]) => (V[b][0] - V[a][0]) * (V[c][1] - V[a][1]) - (V[b][1] - V[a][1]) * (V[c][0] - V[a][0]);
    const sign = Math.sign(signed(faces[0].map(i => i)));
    let total = 0;
    for (const f of F) { expect(Math.sign(signed(f))).toBe(sign); total += Math.abs(signed(f)) / 2; }
    expect(total).toBeCloseTo(1600, 6);
    /* conforming: every edge is shared by at most two faces, and no vertex lies inside another face's edge */
    const uses = new Map();
    for (const [a, b, c] of F) for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const k = p < q ? `${p}_${q}` : `${q}_${p}`;
      uses.set(k, (uses.get(k) ?? 0) + 1);
    }
    for (const n of uses.values()) expect(n).toBeLessThanOrEqual(2);
    const onEdge = (p, a, b) => {
      const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      const dot = (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]);
      const len2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
      return Math.abs(cross) < 1e-9 && dot > 1e-9 && dot < len2 - 1e-9;
    };
    for (const [key] of uses) {
      const [p, q] = key.split('_').map(Number);
      for (let v = 0; v < V.length; v++) if (v !== p && v !== q) expect(onEdge(V[v], V[p], V[q])).toBe(false);
    }
    /* fine at the bank, coarse across the open water */
    const near = F.filter(f => f.some(i => V[i][0] < 0.5));
    expect(near.length).toBeGreaterThan(10);
    for (const f of near) for (let k = 0; k < 3; k++) {
      const a = V[f[k]], b = V[f[(k + 1) % 3]];
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThanOrEqual(2 + 1e-9);
    }
    expect(F.length).toBeLessThan(2000);
  });
});

describe('the bed under the water the ground holds', () => {
  const reach = waterReach({ ring: octagon, level: 10.06, heightAt: bowl });
  const broad = { shoreDepthMetres: 0.15, depthPerMetre: 0.12, maximumDepthMetres: 3.5,
    x0: -200, z0: -200, width: 50, height: 50, spacing: 8,
    /* the broad field's water here is the same lake's, at its level (its depth tells the two apart) */
    inWater: () => true, nearWater: () => true, depthAt: () => 2, levelAt: () => 10.06 };
  const field = refineReachedWaterBeds(broad, [reach], (x, z) => [x, z]);

  it('deepens from the bank by the broad profile, and owns the bank', () => {
    expect(field.reachedBodies).toBe(1);
    expect(field.levelAt(55, 0)).toBe(10.06);
    expect(field.depthAt(55, 0)).toBeCloseTo(Math.min(3.5, 0.15 + 0.12 * reach.bankAt(55, 0)), 6);
    /* open water far from any bank is the broad field's */
    expect(field.levelAt(0, 0)).toBe(10.06);
    expect(field.depthAt(0, 0)).toBe(2);
    /* on the bank, inside the lattice: no depth, not near water, whatever the broad field said */
    expect(field.nearWater(66, 0)).toBe(false);
    expect(field.depthAt(66, 0)).toBe(0);
    /* outside every lattice: the broad field answers */
    expect(field.depthAt(500, 500)).toBe(2);
    expect(field.toleranceAt(55, 0)).toBeCloseTo(reach.ceiling - reach.level, 9);
  });

  it('is carved where it says, and never above its ceiling', () => {
    /* one 1 m tile, legacy origin at 0, across the shore: the plate at 10.00 and the bank above */
    const width = 40, height = 1, scale = 0.01, offset = 9;
    const payload = new Uint8Array(width * height * 2);
    const heights = Array.from({ length: width }, (_, i) => bowl(40 + i, 0));
    heights.forEach((h, i) => { const q = Math.round((h - offset) / scale); payload[i * 2] = q & 0xff; payload[i * 2 + 1] = q >> 8; });
    const tile = { bounds: { minEasting: 40, maxEasting: 80, minNorthing: 0, maxNorthing: 0 },
      grid: { width, height, sampleSpacingMetres: 1, heightOffsetMetres: offset, heightScaleMetres: scale }, payload };
    carveTerrainTile(tile, field, { legacyOrigin: { easting: 0, northing: 0 }, verticalDatumOffsetMetres: 0 });
    const after = Array.from({ length: width }, (_, i) => offset + (payload[i * 2] | payload[i * 2 + 1] << 8) * scale);
    for (let i = 0; i < width; i++) {
      if (heights[i] > reach.ceiling + 1e-6) expect(after[i]).toBeCloseTo(heights[i], 6);
      else if (40 + i >= 54 && 40 + i < 58) expect(after[i]).toBeLessThan(heights[i]);
    }
  });
});

describe('the bank beside the water', () => {
  it('is damp by height above the water, and the shallows show their bed', () => {
    const reach = waterReach({ ring: octagon, level: 10.06, heightAt: bowl });
    const at = x => shoreWetness([reach], x, 0, bowl(x, 0));
    expect(at(55)).toEqual({ under: 1, damp: 0 });
    /* 0.1 m above the ceiling, then 0.36 m, then clear of the band */
    expect(at(62.4).damp).toBeGreaterThan(at(65).damp);
    expect(at(65).damp).toBeGreaterThan(0);
    expect(at(68)).toBeNull();
    expect(shoreWetness([reach], 500, 500, 0)).toBeNull();
    expect(SHORE_DAMP.darken).toBeLessThan(0.5);
  });
});

describe('the far lakes grown under their banks', () => {
  it('grows a lake the model does not know by one cell, and no other', () => {
    const width = 8, height = 6, mask = new Uint8Array(width * height), label = new Int32Array(width * height);
    /* lake 1 (unknown) at columns 1-2, lake 2 (continues a mapped one) at column 6 */
    for (let r = 2; r < 4; r++) { mask[r * width + 1] = mask[r * width + 2] = 1; label[r * width + 1] = label[r * width + 2] = 1; mask[r * width + 6] = 1; label[r * width + 6] = 2; }
    const components = [{ id: 1, knownCells: 0 }, { id: 2, knownCells: 30 }];
    const { bytes, grown } = growFlatWaterMask({ mask, label, width, height, components, blocked: (c, r) => c === 0 && r === 2 });
    expect(bytes[2 * width + 3]).toBe(255);
    expect(bytes[1 * width + 1]).toBe(255);
    expect(bytes[2 * width + 0]).toBe(0);   /* blocked */
    expect(bytes[2 * width + 5]).toBe(0);   /* beside the mapped lake's continuation */
    expect(bytes[2 * width + 7]).toBe(0);
    expect(grown).toBe(4 * 4 - 4 - 1);
  });
});

describe('a lake\'s bank is not another lake\'s water', () => {
  /* two lattices over the same 10 x 10 m, 1 m cells: lake A holds it as its dry bank, lake B as
     its water, or as its open water (kind 4) */
  const lattice = (kind, wet, level) => ({ x0: 0, z0: 0, cell: 1, cols: 11, rows: 11, level, ceiling: level + 0.08,
    kind: new Uint8Array(121).fill(kind), wet: new Uint8Array(121).fill(wet), bank: new Float32Array(121).fill(5) });
  const broad = (inWater = false, level = NaN) => ({ shoreDepthMetres: 0.15, depthPerMetre: 0.12, maximumDepthMetres: 3.5,
    x0: -50, z0: -50, width: 20, height: 20, spacing: 8,
    inWater: () => inWater, nearWater: () => inWater, depthAt: () => (inWater ? 2 : 0), levelAt: () => level });
  const A = lattice(1, 0, 1.0);
  it('lets a lake that wets the ground decide over a dry one', () => {
    const field = refineReachedWaterBeds(broad(), [A, lattice(2, 1, 1.22)], (x, z) => [x, z]);
    expect(field.inWater(4.5, 4.5)).toBe(true);
    expect(field.levelAt(4.5, 4.5)).toBe(1.22);
    expect(field.depthAt(4.5, 4.5)).toBeCloseTo(0.15 + 0.12 * 5, 6);
    /* the before: the first lattice decides */
    const before = refineReachedWaterBeds(broad(), [A, lattice(2, 1, 1.22)], (x, z) => [x, z], { overlap: false });
    expect(before.depthAt(4.5, 4.5)).toBe(0);
  });
  it('leaves another lake\'s open water, and a mapped body at another level, to the broad field', () => {
    expect(refineReachedWaterBeds(broad(true, 1.22), [A, lattice(4, 1, 1.22)], (x, z) => [x, z]).depthAt(4.5, 4.5)).toBe(2);
    expect(refineReachedWaterBeds(broad(true, 1.06), [A], (x, z) => [x, z]).depthAt(4.5, 4.5)).toBe(2);
    /* its own ring's broad cells are still its bank */
    const own = refineReachedWaterBeds(broad(true, 1.0), [A], (x, z) => [x, z]);
    expect(own.depthAt(4.5, 4.5)).toBe(0);
    expect(own.toleranceAt(4.5, 4.5)).toBeCloseTo(0.08, 9);
  });
});
