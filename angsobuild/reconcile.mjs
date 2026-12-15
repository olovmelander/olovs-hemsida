/* Fuse Ängsö GK's records into one course model.

   OpenStreetMap has mapped four of this course's eighteen holes — with real hole
   numbers on their centre-lines, which is what makes them worth keeping — plus a
   handful of greens, tees and bunkers. GolfTraxx holds only hole 1 of the GPS
   survey. Everything else is read off orthorectified satellite imagery, with the
   club's own banguide supplying the routing, and the four mapped holes standing
   as the check that the traced ones are the right size and in the right places.

   - card.json           the club's card: every displayed number, verbatim
   - sat-shapes.json     per hole: the OSM green it belongs to, plus traced
                         fairways, tees, centrelines and water
   - osm-features.json   greens, bunkers, water, forest, farmland, roads, the
                         driving range, buildings
   - heightfields.json   the ground, and every water level measured                */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyReviewedOrthophoto, applySurfaceRedraws, applyTeeDecisions } from './mapping/reviewed-orthophoto.mjs';
import { APPROACH_REACH, FAIRWAY_STEP, GREEN_STEP, TEE_REACH, goodShotsCalledOut } from '../tools/out-of-bounds-shots.mjs';
import { applyHardGround, hardGroundLooked, hardGroundProblems, recordStamp } from '../tools/hard-ground-trace.mjs';
import {
  ORIGIN, M_PER_LAT, M_PER_LON,
  polyLen, polyArea, centroid, pointInPoly, distToLine, ptSeg,
  readJSON, writeJSON, r1, ring1, decodeHF, bearing, hyp,
} from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const card = readJSON(path.join(HERE, 'card.json'));
const notes = (() => { try { return readJSON(path.join(HERE, 'guide-notes.json')); } catch { return { holes: {} }; } })();
const osm = readJSON(path.join(HERE, 'osm-features.json'));
const traces = readJSON(path.join(HERE, 'sat-shapes.json'));
const hf = readJSON(path.join(HERE, 'heightfields.json'));

/* --- terrain sampler ---------------------------------------------------------- */
const H0 = hf.hf0, grid0 = decodeHF(H0);
function terr(x, z) {
  const gx = (x - H0.x0) / H0.dx, gz = (z - H0.z0) / H0.dx;
  const i = Math.max(0, Math.min(H0.nx - 2, Math.floor(gx)));
  const j = Math.max(0, Math.min(H0.nz - 2, Math.floor(gz)));
  const fx = Math.min(1, Math.max(0, gx - i)), fz = Math.min(1, Math.max(0, gz - j));
  const a = grid0[j * H0.nx + i], b = grid0[j * H0.nx + i + 1];
  const c = grid0[(j + 1) * H0.nx + i], d = grid0[(j + 1) * H0.nx + i + 1];
  return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
}

const T = {};
for (const t of traces.holes) T[t.hole] = t;
const missing = [];
for (const ch of card.holes) if (!T[ch.n]) missing.push(ch.n);
if (missing.length) throw new Error(`traces missing for holes ${missing.join(',')}`);

/* --- OSM pools ---------------------------------------------------------------- */
const greens = osm.greens.map(g => ({ ...g, c: centroid(g.ring) }));
const bunkers = osm.bunkers.map(b => ({ ...b, c: centroid(b.ring) }));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/* One green per hole: a trace names it by index. Two holes may not claim the same
   green, and a claim is refused if the traced green sits nowhere near the OSM one —
   that is the check that catches a mis-numbered routing rather than trusting it. */
const claimed = new Map();
for (const ch of card.holes) {
  const tr = T[ch.n];
  const gi = tr.greenOsmIndex;
  if (gi == null || gi < 0 || gi >= greens.length) continue;
  const g = greens[gi];
  const tc = centroid(tr.green.ring);
  const d = dist(g.c, tc);
  if (d > 45) { console.log(`  hole ${ch.n}: refuses OSM green G${gi} (traced centre ${d.toFixed(0)} m away)`); continue; }
  if (claimed.has(gi)) { console.log(`  hole ${ch.n}: OSM green G${gi} already taken by hole ${claimed.get(gi)} — tracing instead`); continue; }
  claimed.set(gi, ch.n);
  tr._osmGreen = g;
  tr._osmGreenDist = d;
}

/* --- assemble holes ----------------------------------------------------------- */
const holes = [];
const report = [];
for (const ch of card.holes) {
  const n = ch.n;
  const tr = T[n];
  const useOsm = !!tr._osmGreen;
  const ring = ring1(useOsm ? tr._osmGreen.ring : tr.green.ring);
  const gc = centroid(ring).map(r1);
  const area = Math.round(Math.abs(polyArea(ring)));

  let line = tr.centerline.map(p => [r1(p[0]), r1(p[1])]);
  if (line.length < 2) throw new Error(`hole ${n}: centerline too short`);
  line[line.length - 1] = gc.slice();

  /* slide the tee end along its own axis to the card's back-tee length */
  const target = ch.t[0];
  const rest = polyLen(line.slice(1));
  const d0 = Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]);
  const need = target - rest;
  if (need <= 2) throw new Error(`hole ${n}: dogleg (${rest.toFixed(0)}) >= card ${target}`);
  const ux = (line[0][0] - line[1][0]) / d0, uz = (line[0][1] - line[1][1]) / d0;
  const slide = need - d0;
  line[0] = [r1(line[1][0] + ux * need), r1(line[1][1] + uz * need)];
  const lineLen = polyLen(line);
  const lenDev = Math.abs(lineLen - target) / target * 100;

  const padRing = t => {
    const a = t.angDeg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const hw = Math.max(3, t.w) / 2, hd = Math.max(4, t.d) / 2;
    return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]
      .map(([u, v]) => [r1(t.cx + u * ca - v * sa), r1(t.cz + u * sa + v * ca)]);
  };
  const pads = (tr.tees || []).map(t => ({ ring: padRing(t), cx: r1(t.cx), cz: r1(t.cz), ang: Math.round(t.angDeg) }));
  const teePadDist = pads.length ? Math.min(...pads.map(t => dist([t.cx, t.cz], line[0]))) : null;

  const marks = ch.t.map(m => {
    const f = Math.max(0, (lineLen - m) / lineLen);
    const seg = []; let tot = 0;
    for (let i = 0; i < line.length - 1; i++) { const d = hyp(line[i], line[i + 1]); seg.push(d); tot += d; }
    let d = f * tot;
    for (let i = 0; i < seg.length; i++) {
      if (d <= seg[i] || i === seg.length - 1) {
        const t = seg[i] ? d / seg[i] : 0;
        const b = bearing(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]) * 180 / Math.PI;
        return { c: [r1(line[i][0] + (line[i + 1][0] - line[i][0]) * t), r1(line[i][1] + (line[i + 1][1] - line[i][1]) * t)],
                 b: Math.round(b * 10) / 10, m };
      }
      d -= seg[i];
    }
  });

  const elev = { tee: r1(terr(line[0][0], line[0][1])), green: r1(terr(gc[0], gc[1])) };
  elev.rise = r1(elev.green - elev.tee);
  const nn = notes.holes[String(n)] || {};

  holes.push({
    n, par: ch.par, idx: ch.hcp, t: ch.t,
    line, lineLen: r1(lineLen), lenDev: Math.round(lenDev * 100) / 100,
    lineSrc: 'sat-trace', teeSlide: r1(slide), teePadDist: teePadDist == null ? null : r1(teePadDist),
    green: { ring, c: gc, prov: useOsm ? 'osm' : 'sat', area },
    fairway: { rings: (tr.fairway.rings || []).map(ring1), prov: 'sat' },
    tees: { pads, marks },
    bunkers: (tr.bunkers || []).map(b => ({ ring: ring1(b.ring), prov: 'sat' })),
    pin: gc.slice(), elev,
    name: nn.name || null, note: nn.note || null, tiers: nn.tiers || 1,
    conf: tr.confidence, notes: tr.notes || null,
  });
  report.push({ n, par: ch.par, card: target, lineLen: r1(lineLen), lenDev: r1(lenDev), slide: r1(slide),
                area, prov: useOsm ? `osm G${tr.greenOsmIndex}` : 'traced',
                gd: useOsm ? r1(tr._osmGreenDist) : null, conf: tr.confidence });
}

/* --- OSM bunkers to their nearest hole line, unless a trace already found one --- */
for (const b of bunkers) {
  let best = -1, bd = Infinity;
  for (const h of holes) { const d = distToLine(b.c[0], b.c[1], h.line); if (d < bd) { bd = d; best = h.n; } }
  if (best < 0 || bd >= 70) continue;
  const H = holes.find(h => h.n === best);
  /* a traced bunker within 12 m of this one is the same bunker; OSM's outline wins */
  const dup = H.bunkers.findIndex(x => Math.hypot(centroid(x.ring)[0] - b.c[0], centroid(x.ring)[1] - b.c[1]) < 12);
  if (dup >= 0) H.bunkers[dup] = { ring: ring1(b.ring), prov: 'osm' };
  else H.bunkers.push({ ring: ring1(b.ring), prov: 'osm' });
}

/* --- water -------------------------------------------------------------------- */
/* Mälaren comes from the laser, not from OSM. The extract's one lake ring
   (w307899187) is the north-eastern bay clipped at the extract edge, drawn
   through reeds the DTM reads at 0.75-2.4 m; laser-water.json carries the
   shore traced off the laser plate on every side the course actually meets
   (build-laser-water.mjs), so the OSM ring is superseded.

   Every laser ring is a LAKE, and emphatically NOT `isSea`. That flag used to
   be set here on the reasoning that it "draws the page's sheet at the measured
   level" -- which it does not: a ring's own sheet is drawn for every water body
   regardless. What `isSea` means to the engine is that there is an OCEAN AT ONE
   LEVEL TO THE HORIZON, and it answers by laying a single world-spanning plane
   at seaLevel - 0.05 across the whole heightfield (main.js), on the assumption
   -- true only of a sea -- that everything below that level is water.

   Mälaren is a regulated lake at 0.76 m RH 2000 behind Stockholm's locks, and
   beside it a BARE-EARTH DTM reads reed bed, wet meadow and low field BELOW the
   water surface. So that plane flooded the mainland: measured on the built app,
   65.8 ha of dry land was painted as water, reaching 480 m inland and further,
   with trees standing in it -- and worst when zoomed out, because that is when
   the coarse ring levels average the shore down under the plane as well. The
   lake's extent is its shoreline, which the rings already carry.

   isLake stays true: that is what gives the wide shore bench, and it is what
   every other consumer here (build-marking, the engine's wet test) reads. */
const laser = (() => { try { return readJSON(path.join(HERE, 'laser-water.json')); } catch { return null; } })();
/* Every pond re-traced off its own laser plate (laser-ponds.mjs) and the
   features read off the laser and the orthoimagery together
   (derive-dtm-features.mjs): the ditches that cross a playing line and the
   flat decks under card tee marks no pad covers. Both are optional -- the
   build stands without them and says which it used. */
const laserPonds = (() => { try { return readJSON(path.join(HERE, 'laser-ponds.json')); } catch { return null; } })();
const dtm = (() => { try { return readJSON(path.join(HERE, 'dtm-features.json')); } catch { return null; } })();
const laserStreams = (() => { try { return readJSON(path.join(HERE, 'laser-streams.json')); } catch { return null; } })();
const marking = (() => { try { return readJSON(path.join(HERE, 'marking.json')); } catch { return null; } })();
/* A channel traced off the laser steps across its trough every few metres: the
   9th's brook zigzags in 3-7 m teeth where the photo shows one gentle curve. The
   water the detailed course reads along such a line turns with every tooth, and
   the blind look of 15 December saw the brook short of the 9th green as broad,
   angular slabs. A running mean over 5 m either side, on a 1 m resample, keeps
   every bend longer than about 10 m; the water's own reading still finds the
   floor within the line's half-width and 1.5 m of it. Measured on the published
   ground: the 9th brook's strip turns more than 45 degrees between neighbours 16
   times before and once after, and the channel's median cut is the same (0.57 and
   0.54 m). OSM's mapped ditches are straight and keep their lines. */
const smoothTrace = (line, reach = 5) => {
  const dense = [line[0]];
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1], L = Math.hypot(bx - ax, bz - az);
    for (let s = 1; s <= L; s++) dense.push([ax + (bx - ax) * s / L, az + (bz - az) * s / L]);
    if (L - Math.floor(L) > 1e-6) dense.push(line[i + 1]);
  }
  const mean = dense.map((p, i) => {
    const k = Math.min(reach, i, dense.length - 1 - i);
    let x = 0, z = 0;
    for (let j = i - k; j <= i + k; j++) { x += dense[j][0]; z += dense[j][1]; }
    return [x / (2 * k + 1), z / (2 * k + 1)];
  });
  return mean.filter((p, i) => i % 2 === 0 || i === mean.length - 1).map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
};
const SUPERSEDED_BY_LASER = new Set(laser ? ['w307899187'] : []);
const water = [];
for (const w of osm.water) {
  if (SUPERSEDED_BY_LASER.has(w.id)) continue;
  const lv = hf.water.find(x => x.id === w.id);
  water.push({ id: w.id, ring: w.ring, name: w.name || null, area: w.area,
               level: lv ? lv.level : null, isLake: w.area > 120000 });
}
for (const r of (laser?.rings || [])) {
  water.push({ id: r.id, ring: r.ring, name: 'Mälaren', area: r.area, level: laser.level,
               isLake: true, prov: 'laser' });
}
/* A traced pond's level comes from build-heightfields, which measured the laser
   plate INSIDE the ring at 1 m and keyed it by centroid; the shoreline
   percentile off the 4 m field is only the fallback for a trace it never saw. */
const levelOfRing = ring => {
  const s = ring.map(p => terr(p[0], p[1])).sort((a, b) => a - b);
  return r1(s[Math.floor(s.length * 0.25)]);
};
const measuredPond = ring => {
  const c = centroid(ring);
  const hit = (hf.ponds || []).find(p => dist(p.centroid, c) < 1.5 && p.level != null);
  return hit ? hit.level : null;
};
/* A pond the course traced is not a mapped lake's duplicate where that lake is refused as no water below (15 December).
   The 4th is "Vattnet vid green": "Två dammar vaktar vänster om green" (the club's guide, guide-notes.json). OSM maps
   them as w1415933883 and w1415933884, rings drawn round each pond and its banks, and the 4th's traced ponds are the
   same rings. The laser found only 8-14% of each ring level, and the rings were refused as not water and drawn as wet
   hollows; the 4th's ponds, skipped as their duplicates, went with them. Ängsö's water survey (tools/water-trace.mjs,
   near-play-water.json) reads standing water inside both on the photos of 2021, 2023 and 2025, 287 and 237 m². Such a
   pond is kept under its own name, `<osm id>-pond`, so every other pond keeps its number, and the water trace finds
   its shore from the photos and the laser. */
const refusedAsNoWater = new Set((laserPonds?.ponds || []).filter(p => p.verdict !== 'traced' && p.kind === 'not-water').map(p => p.id));
let pondId = 0;
for (const t of traces.holes) for (const w of t.water || []) {
  const ring = ring1(w.ring);
  const c = centroid(ring);
  const over = water.filter(x => pointInPoly(c[0], c[1], x.ring) || dist(centroid(x.ring), c) < 20);
  const ownName = over.length && over.every(x => refusedAsNoWater.has(x.id)) ? `${over[0].id}-pond` : null;
  if (over.length && (!ownName || water.some(x => x.id === ownName))) continue;
  if (w.id && water.some(x => x.id === w.id)) continue;
  /* a pond added since September states its own id, so the ponds after it keep theirs */
  water.push({ id: w.id ?? ownName ?? `t${++pondId}`, ring, name: null, kind: w.kind,
               area: Math.round(Math.abs(polyArea(ring))), level: measuredPond(ring) ?? levelOfRing(ring), isLake: false });
}
/* A pond's SHORELINE is the edge of its own laser plate, not the line an eye
   drew round it. laser-ponds.mjs grows the connected flat at the ring's own
   measured level and traces its boundary; a ring it refuses -- water partly
   outside the published window, or an interior that climbs through more than
   half a metre and so is not a water surface at all -- keeps the ring it had,
   and the reason travels with it. */
let pondsTraced = 0;
/* A refusal is not one thing, and treating it as one drew water that is not
   there. NOT-TRACEABLE means the laser cannot see enough of this ring to trace
   it (the two far lakes run outside the published window) -- that ring IS
   water and keeps the outline it had. NOT-WATER means the ring holds no plate
   at all, and then the model must stop calling it water: OSM w1415933884 and
   w1415933883 are two 0.1 ha "lakes" mapped in the woods beside the 3rd where
   the laser reads 8-14% plate over ground that climbs through 1.1-1.4 m, and
   the 2018 and 2025 orthophotos both show scrub and bare ground. They become
   the wet hollows they are. A measurement that is taken and then ignored is
   worse than one never made -- this pipeline refused them and drew them anyway. */
const notWater = [];
for (const p of (laserPonds?.ponds || [])) {
  const w = water.find(x => x.id === p.id);
  if (!w) continue;
  if (p.verdict !== 'traced') {
    w.laser = { verdict: p.verdict, kind: p.kind || null, reason: p.reason };
    if (p.kind === 'not-water') notWater.push({ ...w });
    continue;
  }
  w.ring = p.ring; w.area = p.area; w.level = p.level; w.prov = 'laser';
  w.laser = { plateArea: p.plateArea, spread: p.spread, seedArea: p.seedArea, islands: p.islands, seedVerticesInsidePlate: p.seedVerticesInsidePlate };
  pondsTraced++;
}
const notWaterIds = new Set(notWater.map(w => w.id));
for (let i = water.length - 1; i >= 0; i--) if (notWaterIds.has(water[i].id)) water.splice(i, 1);

/* --- the model ---------------------------------------------------------------- */
/* THE BUNKERS ARE MEASURED, and the instrument was calibrated before it was
   believed. derive-dtm-features.mjs reads sand in one dated capture over a
   dish in the laser terrain; the nine bunkers OpenStreetMap surveyed are the
   check, and they decided both the capture and the correction. On the live
   2025-04-13 imagery only 4 of the 9 have a sand-over-dish reading beside
   them, median 4.5 m -- spring turf here is pale, the sand is wet, and the two
   populations overlap. On the 2018-10-25 capture 8 of 9 do, median 1.3 m and
   worst 2.4 m, once that capture's own measured registration error of (3, 2) m
   is applied; uncorrected the same capture gives 6 of 9 at 4.3 m, so the
   correction is real and not a fudge. A surveyed bunker is never moved -- it
   is the ruler. A satellite-traced one is replaced by the measured hull, kept
   where only the laser confirms it, or DROPPED where neither sand nor a dish
   is there at all. */
let bunkersMeasured = 0, bunkersDropped = 0, bunkersAdded = 0;
if (dtm?.bunkers?.length) {
  for (const h of holes) {
    const mine = dtm.bunkers.filter(b => b.hole === h.n);
    const before = h.bunkers.length;
    h.bunkers = mine.map(b => ({ ring: ring1(b.ring), prov: b.src === 'osm' ? 'osm' : 'laser',
      ...(b.src === 'osm' ? {} : { area: b.area, dish: b.dish, src: b.src, ...(b.note ? { note: b.note } : {}) }) }));
    const added = mine.filter(b => b.note && b.note.startsWith('not in the trace')).length;
    bunkersMeasured += mine.filter(b => b.src !== 'osm').length;
    bunkersAdded += added;
    bunkersDropped += Math.max(0, before - (mine.length - added));
  }
}
/* A card tee no pad covers stands on a laser DECK where there is one: a 5 x 5 m
   plateau flat to 0.10 m under the mark is prepared ground, and prepared ground
   under a tee mark is a tee. The app synthesises a deck under every uncovered
   mark anyway (all 522 markers on the six courses stand on tee grass), so what
   this adds is not the existence of a pad but its MEASURED outline. */
let decksAdded = 0;
for (const d of (dtm?.decks || [])) {
  const h = holes.find(x => x.n === d.hole);
  if (!h) continue;
  const c = centroid(d.ring);
  if (h.tees.pads.some(p => dist([p.cx, p.cz], c) < 8)) continue;
  h.tees.pads.push({ ring: ring1(d.ring), cx: r1(c[0]), cz: r1(c[1]), ang: Math.round((h.tees.marks[d.markIdx]?.b ?? 0)), prov: 'dtm', area: d.area });
  decksAdded++;
}

let model = {
  version: 1,
  origin: { lat: ORIGIN.lat, lon: ORIGIN.lon },
  mPerLat: M_PER_LAT, mPerLon: Math.round(M_PER_LON * 100) / 100,
  frame: 'local metres about ORIGIN; north -z, east +x',
  /* The floor below which nothing may sit. With a real sea it is 0; inland it is
     just under the lowest water the MODEL knows -- which includes traced ponds
     that build-heightfields never saw, and so can be lower than its estimate. */
  seaLevel: (() => {
    const lv = water.map(w => w.level).filter(v => v != null);
    const sea = water.some(w => w.isSea);
    return sea ? (hf.seaLevel ?? 0) : (lv.length ? Math.round((Math.min(...lv) - 0.5) * 100) / 100 : (hf.seaLevel ?? null));
  })(),
  card: { teeNames: card.teeNames, provisional: !!card.provisional },
  holes,
  water,
  /* OSM's three farm ditches, plus the brooks and dikes the club documents
     and OSM never had -- read as incised channels off the 1 m laser ground
     (laser-streams.json): the 9th's brook and its feeder, the 8th's dike, the
     12th's and 13th's brooks, and the dry dike beside the 10th */
  streams: [
    ...osm.waterway.map(w => ({ id: w.id, line: w.line, kind: w.kind, w: w.kind === 'stream' ? 1.6 : 1.0 })),
    ...(laserStreams?.streams || []).map(s => ({ id: s.id, line: smoothTrace(s.line), kind: s.kind, w: s.kind === 'stream' ? 1.6 : 1.0, hole: s.hole, prov: 'laser' })),
    /* and the ditches the valley filter found crossing a playing line that no
       traced watercourse already carried (derive-dtm-features.mjs) */
    ...(dtm?.ditches || []).map((d, i) => ({ id: `dike-${d.hole}-${i + 1}`, line: smoothTrace(d.line), kind: d.kind, w: 1.0, hole: d.hole, prov: 'dtm', meanDepth: d.meanDepth, crossesAt: d.crossesAt })),
  ],
  coast: { chains: [], beaches: (osm.sand || []).map(s => ({ id: s.id, ring: s.ring })) },
  /* penalty and out-of-bounds stakes from Lokala regler 2026, placed by the
     rules build-marking.mjs states (marking.json); colour r/y/w as the pages read it */
  marking: (marking?.runs || []).map(r => ({ color: r.color, hole: r.hole, rule: r.rule, side: r.side ?? null, pts: r.pts })),
  vegetation: {
    forest: (osm.forest || []).map(f => f.ring),
    wood: (osm.wood || []).map(w => w.ring),
    scrub: (osm.scrub || []).map(s => s.ring),
    /* OSM's reed marshes on the east shore, plus the laser-traced reed belt
       (vass) along every shore the course meets -- ground the DTM reads within
       0.9 m of the lake and that the imagery shows as reeds */
    wetland: [...(osm.wetland || []).map(w => w.ring || w), ...((laser?.reeds?.rings) || []).map(r => r.ring),
      ...notWater.map(w => w.ring)],
    sand: [], rock: (osm.rock || []).map(r => r.ring),
  },
  infra: {
    /* OSM's paths, plus the paths it never mapped, read off the orthophotos
       (sat-shapes.json scenery.paths): hole 9's runs under crowns the hard-ground
       trace cannot see through, so only a mapped line draws it whole */
    paths: [
      ...(osm.paths || []),
      ...((traces.scenery && traces.scenery.paths) || []).map(p => ({
        id: p.id, kind: 'path', line: p.line.map(([x, z]) => [r1(x), r1(z)]), surface: p.surface || 'gravel',
        ...(p.widthMetres ? { widthMetres: p.widthMetres } : {}), prov: 'trace',
      })),
    ],
    tracks: osm.tracks, roads: osm.roads,
    buildings: osm.buildings, farB: osm.farBuildings,
    /* OSM's two campsite lots, plus the club's own car park and caravan ground
       by the clubhouse traced off z18 tiles (sat-shapes.json scenery.parking) */
    parking: [
      ...(osm.parking || []),
      ...((traces.scenery && traces.scenery.parking) || []).map(p => ({
        id: p.id, ring: ring1(p.ring), surface: p.surface || 'gravel', prov: 'trace',
        ...(p.cars === false ? { cars: false } : {}), ...(p.vehicles ? { vehicles: p.vehicles } : {}),
      })),
    ],
    piers: osm.piers || [], basins: [],
    pitches: [],
    /* a landuse ring OSM drew over the lake or the reed belt comes back
       re-traced without them (laser-water.json), one entry per piece */
    landuse: (osm.landuse || []).flatMap(l => {
      const clipped = laser?.landuse?.rings?.find(c => c.id === l.id);
      return clipped ? clipped.rings.map((ring, i) => ({ ...l, id: `${l.id}-${i + 1}`, ring, prov: 'laser-clipped' })) : [l];
    }),
    reserves: osm.reserves || [],
    power: osm.power || { lines: [], towers: [], poles: [] }, railway: osm.railway || [],
  },
  pois: osm.pois || [],
  /* The range is TRACED. OSM maps no golf=driving_range anywhere near Ängsö, so
     osm.drivingRange is empty and sat-shapes.json carries the only record of the
     practice ground -- same bare-ring shape the other builds emit, so the page's
     scenery.range[0] means the same thing here as it does there. */
  scenery: { greens: [], fairways: [], tees: [], bunkers: [], grass: [],
             range: [...(osm.drivingRange || []).map(r => r.ring),
                     ...(((traces.scenery || {}).range) || []).map(r => ring1(r.ring || r))] },
};
/* Image-reviewed surfaces supersede every historical OSM, satellite and DTM
   choice above. Keep this last: a later legacy pass must not restore an old
   outline or slide a physical tee back to the scorecard distance. */
const reviewFile = path.join(HERE, 'mapping/orthophoto-review.json');
if (fs.existsSync(reviewFile)) {
  model = applyReviewedOrthophoto(model, readJSON(reviewFile));
  /* Rings put right since (14 December 2026): decks onto the laser's level platforms, a fairway end, a bunker's tip and
     the practice area, each on the evidence in the file. Before the tee decisions, which stand colours on the decks. */
  const redrawFile = path.join(HERE, 'mapping/surface-redraws.json');
  if (fs.existsSync(redrawFile)) model = applySurfaceRedraws(model, readJSON(redrawFile));
  /* Pipeline v2's tee decisions (27 November 2026): the card, four photo years and the laser, after the review. */
  const teeDecisionFile = path.join(HERE, 'mapping/tee-decisions.json');
  if (fs.existsSync(teeDecisionFile)) model = applyTeeDecisions(model, readJSON(teeDecisionFile));
  /* White stakes mark the course's edges, never a hole's own ground or a line across its play (27 November
     2026). Spela calls a ball out when the straight line to it crosses the white stakes an odd number of
     times; the boar fence of holes 6 and 16, traced at the woodland edge (build-marking.mjs), zigzags, and
     209 of 2,386 good shots onto the 6th's own fairway or green and 248 of 1,114 on the 16th were out
     (tools/out-of-bounds-shots.mjs, in the quality gate). As geobuild/reconcile.mjs does for Veckefjärden,
     after the review: a stake on a fairway, green or tee deck goes out across that ground's nearest edge,
     and a run is split wherever a segment would cross one or a hole's line of play (the hole's line and each
     tee's way onto it). Red stakes trace their water and stay as they are. */
  {
    const segX = (a, b, c, d) => {
      const s = (p, q, r) => (r[0] - q[0]) * (p[1] - q[1]) - (r[1] - q[1]) * (p[0] - q[0]);
      return (s(a, c, d) > 0) !== (s(b, c, d) > 0) && (s(c, a, b) > 0) !== (s(d, a, b) > 0);
    };
    const plays = model.holes.map(h => {
      const lines = [h.line];
      for (const m of h.tees?.marks || []) {
        let best = null, bd = Infinity;
        for (let i = 0; i < h.line.length - 1; i++) {
          const [a, b] = [h.line[i], h.line[i + 1]];
          const { d, t } = ptSeg(m.c[0], m.c[1], a[0], a[1], b[0], b[1]);
          if (d < bd) { bd = d; best = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
        }
        if (best && bd > 0.5) lines.push([m.c, best]);
      }
      const areas = [h.green.ring, ...(h.fairway?.rings || []), ...(h.tees?.pads || []).map(p => p.ring)].filter(r => r && r.length >= 3);
      return { lines, areas };
    });
    const allAreas = plays.flatMap(p => p.areas);
    const onPlay = ([x, z]) => allAreas.some(r => pointInPoly(x, z, r));
    const STAKE_OUT = 3;
    const pushOut = p => {
      for (let tries = 0; tries < 3 && onPlay(p); tries++) {
        const ring = allAreas.find(r => pointInPoly(p[0], p[1], r));
        let best = null, bd = Infinity;
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length];
          const { d, t } = ptSeg(p[0], p[1], a[0], a[1], b[0], b[1]);
          if (d < bd) { bd = d; best = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
        }
        const L = Math.hypot(best[0] - p[0], best[1] - p[1]) || 1;
        p = [r1(best[0] + (best[0] - p[0]) / L * STAKE_OUT), r1(best[1] + (best[1] - p[1]) / L * STAKE_OUT)];
      }
      return onPlay(p) ? null : p;
    };
    const crossesPlay = (a, b) => plays.some(p =>
      p.lines.some(L => L.some((q, i) => i > 0 && segX(a, b, L[i - 1], q))) ||
      p.areas.some(r => r.some((q, i) => segX(a, b, r[(i + r.length - 1) % r.length], q))));
    let dropped = 0, moved = 0, splits = 0;
    const out = [];
    for (const m of model.marking) {
      if (m.color !== 'w') { out.push(m); continue; }
      let cur = null;
      const pieces = [];
      for (const stake of m.pts) {
        const p = onPlay(stake) ? pushOut(stake) : stake;
        if (p !== stake) { if (p) moved++; else { dropped++; cur = null; continue; } }
        if (cur && crossesPlay(cur.pts[cur.pts.length - 1], p)) { splits++; cur = null; }
        if (!cur) { cur = { ...m, pts: [] }; pieces.push(cur); }
        cur.pts.push(p);
      }
      for (const piece of pieces) if (piece.pts.length >= 3) out.push(piece); else dropped += piece.pts.length;
    }
    const before = model.marking.filter(m => m.color === 'w').length;
    model.marking = out;
    console.log(`white: ${before} runs kept clear of play as ${out.filter(m => m.color === 'w').length}; ${moved} stakes moved off a hole's ground, ${dropped} dropped, ${splits} runs split where they crossed it`);
    /* Ängsö's fence crosses no hole's line, yet it stands across its play: on the 6th it runs diagonally
       between the tees and the far side of the fairway, so shots from the tee onto the fairway's west half
       cross it once. Spela rules a ball out on an odd number of crossings, so the fewest segments are taken
       out until no good shot is out: each shot the quality gate replays (out-of-bounds-shots.mjs: every tee
       onto its fairway within reach and onto its green, every approach from the fairway) is crossed with every
       white segment once, and while any good shot is out, the segment that the most of them cross goes, and
       its run is split there. A segment crossed an even number of times stays (the white-and-black stakes
       that make the 6th out of bounds from the 5th are crossed twice by some of the 6th's shots, and stand). */
    const grid = (ring, step) => {
      const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]), pts = [];
      for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step) {
        for (let z = Math.min(...zs) + step / 2; z < Math.max(...zs); z += step) if (pointInPoly(x, z, ring)) pts.push([x, z]);
      }
      return pts;
    };
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const shots = model.holes.flatMap(h => {
      const fairway = (h.fairway?.rings || []).filter(r => r.length >= 3).flatMap(r => grid(r, FAIRWAY_STEP));
      const green = h.green?.ring?.length >= 3 ? grid(h.green.ring, GREEN_STEP) : [];
      const pin = h.pin || h.green?.c || h.line?.at(-1), list = [];
      for (const { c } of h.tees?.marks || []) {
        if (h.par > 3) for (const p of fairway) if (far(c, p) < TEE_REACH) list.push([c, p]);
        for (const p of green) if (h.par === 3 || far(c, p) < TEE_REACH) list.push([c, p]);
      }
      if (pin) for (const a of fairway) if (far(a, pin) > 30 && far(a, pin) < APPROACH_REACH) for (const p of green) list.push([a, p]);
      return list;
    });
    const segs = [];
    model.marking.forEach((m, r) => { if (m.color === 'w') for (let i = 1; i < m.pts.length; i++) segs.push({ r, i, a: m.pts[i - 1], b: m.pts[i] }); });
    const crossing = shots.map(([p, q]) => segs.flatMap((g, k) => (Math.max(p[0], q[0]) >= Math.min(g.a[0], g.b[0]) && Math.min(p[0], q[0]) <= Math.max(g.a[0], g.b[0])
      && Math.max(p[1], q[1]) >= Math.min(g.a[1], g.b[1]) && Math.min(p[1], q[1]) <= Math.max(g.a[1], g.b[1]) && segX(p, q, g.a, g.b) ? [k] : [])));
    const gone = new Set();
    for (;;) {
      const tally = new Map();
      for (const list of crossing) {
        const live = list.filter(k => !gone.has(k));
        if (live.length % 2) for (const k of live) tally.set(k, (tally.get(k) ?? 0) + 1);
      }
      if (!tally.size) break;
      gone.add([...tally].sort((x, y) => y[1] - x[1] || x[0] - y[0])[0][0]);
    }
    const kept = [];
    model.marking.forEach((m, r) => {
      if (m.color !== 'w') { kept.push(m); return; }
      let cur = { ...m, pts: [m.pts[0]] };
      const pieces = [cur];
      for (let i = 1; i < m.pts.length; i++) {
        if (gone.has(segs.findIndex(g => g.r === r && g.i === i))) { cur = { ...m, pts: [] }; pieces.push(cur); }
        cur.pts.push(m.pts[i]);
      }
      for (const piece of pieces) if (piece.pts.length >= 2) kept.push(piece);
    });
    model.marking = kept;
    const stillOut = goodShotsCalledOut({ holes: model.holes, marking: model.marking.map(m => ({ c: m.color, pts: m.pts })) }).filter(h => h.out);
    if (stillOut.length) throw new Error(`white stakes still rule good shots out: ${stillOut.map(h => `h${h.hole} ${h.out}/${h.shots}`).join(', ')}`);
    console.log(`white: ${gone.size} of ${segs.length} segments taken out where good shots crossed them an odd number of times; no good shot is out`);
  }
  for (const h of model.holes) {
    h.elev = { tee: r1(terr(...h.line[0])), green: r1(terr(...h.green.c)) };
    h.elev.rise = r1(h.elev.green - h.elev.tee);
  }
  console.log('Adopted orthophoto review:', JSON.stringify(model.orthophotoReview.summary));
}
/* The yards, car parks and ways round the club, traced from the photos and the laser (tools/hard-ground-trace.mjs),
   go into the model here, last, as the tool's --apply puts them: this file writes the model afresh, so an apply run
   after it was lost at the next reconcile (15 December 2026). Only a record with both its looks and every doubt
   answered is taken; otherwise the model keeps the mapped ground, and the tool's --check says why. */
{
  const recordFile = path.join(HERE, '../geo_data/course-v2/angso/hard-ground/traced-hard-ground.json');
  const record = fs.existsSync(recordFile) ? readJSON(recordFile) : null;
  if (record && hardGroundLooked(record) && !hardGroundProblems('angso', { models: false }).length) {
    model = applyHardGround(model, record.byLayout.angso, recordStamp(record));
    const t = model.hardGroundTrace;
    console.log(`hard ground: ${t.areas} areas, ${t.carParks} car parks, ${t.ways} ways moved, ${t.original.parking.length} mapped car parks replaced`);
  } else if (record) console.log('hard ground: the traced record is not looked at as it is; the model keeps the mapped ground (hard-ground-trace.mjs --ground angso --check)');
}
/* The campus model's own paving -- the car parks' gravel, the service yard and the restaurant's terrace, each a
   site's ground rings in the model receipt -- is draped by Detaljerad 3D alone, and Lätt 3D drew about 3,500 m² of it
   as grass: the south car park's yard round the outbuilding B09 among it (the first blind look, 15 December 2026). Each
   ring goes into the model as hardstanding, so both modes paint it. Since the same day Detaljerad 3D draws no drape
   (hideAngsoDrapedGround: the owner asked why there was a dark sheet over the car parks at all), so the ground is all
   there is: the range's paved mat strip (S04) is among these rings too, painted as gravel (the ground has no paver
   class; its pavers are as pale on the 2025 photo), or the mats would stand on grass, as they did on the phone map.
   The kiosk's wooden deck (S05) and the restaurant's terrace (S06) stand on it from their own faces. The hard-ground
   trace already leaves these rings to the campus (facilityFootprints). */
{
  const receipt = readJSON(path.join(HERE, '../apps/golf/public/models/angso/facilities-v1.json'));
  const o = receipt.coordinateFrame?.originWgs84;
  if (o?.lat !== model.origin?.lat || o?.lon !== model.origin?.lon) throw new Error('campus paving: the model receipt is in another frame than the course model');
  const PAVED_SITES = ['S01', 'S02', 'S04', 'S06', 'S07'];
  const paving = receipt.facilities.filter(f => PAVED_SITES.includes(f.id)).flatMap(f =>
    (f.groundSurfaceRingsLocal ?? []).filter(r => r.length >= 3).map((ring, i) =>
      ({ id: `campus-${f.id}-${i + 1}`, kind: 'hardstanding', material: 'gravel', rings: [ring], prov: 'campus-model' })));
  /* The open structures stand on a slab: the courtyard's two canopies, the cart shelter and the range's covered
     shelter. With rough under them, the grass the detailed course grows round the eye came up through the cart
     shelter's floor (the fifth blind look of 15 December, b07). Their footprints are hard ground, under the slab. */
  const OPEN_FLOORS = ['B05', 'B06', 'B07', 'B12'];
  const floors = receipt.facilities.filter(f => OPEN_FLOORS.includes(f.id) && f.footprintLocal?.length >= 3).map(f =>
    ({ id: `campus-${f.id}-floor`, kind: 'hardstanding', material: 'asphalt', rings: [f.footprintLocal], prov: 'campus-model' }));
  if (floors.length !== OPEN_FLOORS.length) throw new Error(`campus floors: ${floors.length} of ${OPEN_FLOORS.length} open structures have a footprint`);
  model.scenery.mappedFeatures = [...(model.scenery.mappedFeatures ?? []), ...paving, ...floors];
  console.log(`campus paving: ${paving.length} rings of ${PAVED_SITES.join(', ')} as hardstanding, and the floors of ${OPEN_FLOORS.join(', ')}`);
}
writeJSON(path.join(HERE, 'course-model.json'), model);

/* --- report ------------------------------------------------------------------- */
if (model.orthophotoReview) {
  report.splice(0, report.length, ...model.holes.map(h => ({ n: h.n, par: h.par,
    card: h.t[0], lineLen: h.lineLen, lenDev: h.lenDev, slide: h.teeSlide ?? 'none',
    area: h.green.area, prov: h.green.prov, conf: 'image-reviewed' })));
}
console.log('\nhole par  card  drawn   dev%  slide  green m²  source     conf');
for (const r of report) {
  const bad = !model.orthophotoReview && r.lenDev > 0.5;
  console.log(`${String(r.n).padStart(4)}  ${r.par}  ${String(r.card).padStart(4)}  ${String(r.lineLen).padStart(6)}  ${String(r.lenDev).padStart(5)}  ${String(r.slide).padStart(5)}  ${String(r.area).padStart(8)}  ${r.prov.padEnd(9)}  ${r.conf}${bad ? '  <-- CHECK' : ''}`);
}
const devs = report.map(r => r.lenDev);
const osmN = report.filter(r => r.prov.startsWith('osm')).length;
console.log(`\nlength dev max ${Math.max(...devs).toFixed(2)}%  ·  greens: ${osmN} from OSM, ${18 - osmN} traced`);
console.log(`green areas ${Math.min(...report.map(r => r.area))}–${Math.max(...report.map(r => r.area))} m²`);
const bkN = model.holes.reduce((a, h) => a + h.bunkers.length, 0);
const fwN = model.holes.reduce((a, h) => a + h.fairway.rings.length, 0);
const tpN = model.holes.reduce((a, h) => a + h.tees.pads.length, 0);
if (!model.orthophotoReview) console.log(`bunkers: ${bunkersMeasured} measured off the calibrated capture (${bunkersAdded} the trace never had), ${bunkersDropped} traced ones with neither sand nor a dish dropped`);
console.log(`assigned: bunkers ${bkN}, fairways ${fwN}, tee pads ${tpN}; water ${model.water.length}, streams ${model.streams.length}`);
{
  const club = (model.infra.buildings || []).filter(b => b.amenity === 'clubhouse')
    .sort((a, b) => Math.abs(polyArea(b.ring)) - Math.abs(polyArea(a.ring)));
  const cc = club.length ? centroid(club[0].ring).map(r1) : null;
  console.log(`anchors: clubhouse ${club.length ? `${club.length} footprint(s), largest at ${cc.join(',')} ("${club[0].name}")` : 'MISSING'}` +
              `; range ${model.scenery.range.length ? `${Math.round(Math.abs(polyArea(model.scenery.range[0])))} m² at ${centroid(model.scenery.range[0]).map(r1).join(',')}` : 'MISSING'}`);
}
console.log(`\nhole  tee m  green m  rise`);
for (const h of model.holes) console.log(`${String(h.n).padStart(4)}  ${h.elev.tee.toFixed(1).padStart(5)}  ${h.elev.green.toFixed(1).padStart(6)}  ${(h.elev.rise >= 0 ? '+' : '') + h.elev.rise.toFixed(1)}`);
if (card.provisional) console.log('\nNOTE: card.json is PROVISIONAL.');
console.log(`\nwrote ${path.basename(HERE)}/course-model.json (${(fs.statSync(path.join(HERE, 'course-model.json')).size / 1024).toFixed(0)} KB)`);
