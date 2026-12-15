/* WATER IN THE DITCHES AND STREAMS (8 November, owner request: "fix the water in all
   ponds, ditches, trenches, waterholes, lakes").

   Every course's pack carries its ditches and streams as lines with a width (12 of 13
   layouts, up to 35 km at Veckefjarden), and the detailed course drew no water in any
   of them: the laser's 1 m ground shows each as a dry trench. The map strokes them.

   This reads each channel off the same ground the sheet stands on. Every `step` metres
   along the line it looks across it for the channel's floor (the lowest ground within
   the line's half-width plus `searchMetres`: a traced line is often a metre off the
   cut) and its banks. Water stands `depth` above the floor -- a share of how deep the
   cut is, between `minimumDepthMetres` and `maximumDepthMetres` -- and spreads across
   to where the ground rises above it, then runs `tuckMetres` under the banks so the
   terrain draws its edges. No water is drawn:
   - where the laser shows no cut channel (banks under `minimumCutMetres` above the
     floor: a ditch piped, filled or too narrow for the ground to hold);
   - where the floor jumps up out of its neighbours by more than `crossingMetres` (a
     culvert under a road or a path: the road stays dry);
   - on runs shorter than `minimumRunSamples`;
   - where `inLake(x, z)` says a lake's own water and carved bed are there: a ditch
     that runs into a pond becomes the pond, and the ground under it is the lake's bed.

   The ribbons are one geometry for the whole course, drawn by the lakes' own water
   (water-shading.mjs). Their shore distance is scaled by `fadeScale`, so a metre-wide
   ditch fades in across its own edges as a lake does across its 2.5 m. ?ditches=0 is the
   before.

   The water spreads no further from the floor than the line's own half-width and
   `widthReachMetres` (6 December): the laser's 1 m ground smooths a narrow farm drain into a
   broad, flat-bottomed trough, and at Tjusta a drain mapped a metre wide was drawn as a blue
   band six metres wide along the 12th green, which the blind review doubted against the map
   and the photo, both a narrow ditch. The map strokes the mapped width; so does this, within
   half a metre a side. ?ditchwidth=before is the before. */
export const STREAM_WATER = Object.freeze({
  stepMetres: 2,
  searchMetres: 1.5,
  bankMetres: 3,
  acrossStepMetres: 0.5,
  minimumCutMetres: 0.25,
  depthShare: 0.3,
  minimumDepthMetres: 0.06,
  maximumDepthMetres: 0.18,
  crossingMetres: 0.3,
  tuckMetres: 0.4,
  widthReachMetres: 0.5,
  bridgeMetres: 12,
  minimumRunSamples: 3,
  fadeScale: 10,
});

const median5 = (a, i) => {
  const w = [];
  for (let k = Math.max(0, i - 2); k <= Math.min(a.length - 1, i + 2); k++) if (Number.isFinite(a[k])) w.push(a[k]);
  w.sort((m, n) => m - n);
  return w.length ? w[w.length >> 1] : NaN;
};

/** The channel along one line: [{ x, z, nx, nz, floor, surface, left, right, wet }]. */
export function readChannel(line, width, heightAt, options = {}, inLake = null) {
  const o = { ...STREAM_WATER, ...options };
  const half = Math.max(0.3, (Number.isFinite(width) ? width : 1.5) / 2);
  const samples = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!(L > 0)) continue;
    const tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L, nx = -tz, nz = tx;
    const last = i + 2 === line.length;
    for (let s = 0; s < L || (last && s <= L + 1e-9); s += o.stepMetres) {
      const t = Math.min(s, L);
      const x = a[0] + tx * t, z = a[1] + tz * t;
      let floor = Infinity, bank = -Infinity;
      const across = [];
      for (let d = -(half + o.bankMetres); d <= half + o.bankMetres + 1e-9; d += o.acrossStepMetres) {
        const h = heightAt(x + nx * d, z + nz * d);
        if (!Number.isFinite(h)) continue;
        if (Math.abs(d) <= half + o.searchMetres) { across.push([d, h]); if (h < floor) floor = h; }
        if (Math.abs(d) >= half + o.searchMetres) bank = Math.max(bank, h);
      }
      /* the middle of the floor, not its first low sample: a flat-bottomed cut */
      let lo = Infinity, hi = -Infinity;
      for (const [d, h] of across) if (h <= floor + 0.03) { lo = Math.min(lo, d); hi = Math.max(hi, d); }
      const at = Number.isFinite(lo) ? (lo + hi) / 2 : 0;
      samples.push({ x: x + nx * at, z: z + nz * at, nx, nz, floor: Number.isFinite(floor) ? floor : NaN, cut: bank - floor });
      if (s >= L) break;
    }
  }
  const floors = samples.map(s => s.floor);
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const base = median5(floors, i);
    const crossing = s.floor - base > o.crossingMetres;
    const depth = Math.min(o.maximumDepthMetres, Math.max(o.minimumDepthMetres, o.depthShare * s.cut));
    s.surface = base + depth;
    s.held = Number.isFinite(s.floor) && Number.isFinite(s.cut) && !crossing && !(inLake && inLake(s.x, s.z));
    s.wet = s.held && s.cut >= o.minimumCutMetres;
  }
  /* A short dry stretch between two wet ones, dry only because its cut reads under the line, is the same ditch: the
     ground read at the rule's edge (behind Tjusta's 12th green a cut of 0.249 m broke the water in two, where every
     photo shows it whole; the blind review, 6 December). So is a creek whose channel is cut 0.19-0.22 m for 8 m and 4 m
     in front of Ängsö's 9th green: drawn as pools in a row, and from above as dashes (its second blind look, 15
     December). Up to `bridgeMetres` (6 samples): every sample a channel cut half the rule's depth or more, none a
     crossing or a lake's water. A longer stretch, a crossing, a lake and a shallower cut (a pipe at grade under a path
     or a fairway) stay dry. Measured on every course on 15 December, most such gaps are 4-12 m; ?ditchgaps=1 is the
     before, the lone sample alone. */
  const bridge = Math.max(1, Math.floor(o.bridgeMetres / o.stepMetres + 1e-9));
  const joined = new Array(samples.length).fill(false);
  for (let i = 0; i < samples.length;) {
    if (samples[i].wet) { i++; continue; }
    let j = i;
    while (j < samples.length && !samples[j].wet) j++;
    if (i > 0 && j < samples.length && j - i <= bridge
      && samples.slice(i, j).every(s => s.held && s.cut >= o.minimumCutMetres / 2)) joined.fill(true, i, j);
    i = j;
  }
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (joined[i]) s.wet = true;
    delete s.held;
    if (!s.wet) continue;
    /* across: to where the ground rises over the water, each side */
    const most = Number.isFinite(o.widthReachMetres) ? half + o.widthReachMetres : half + o.searchMetres + o.bankMetres;
    const reach = side => {
      let d = 0, previous = s.floor;
      for (let k = o.acrossStepMetres; k <= most + 1e-9; k += o.acrossStepMetres) {
        const h = heightAt(s.x + s.nx * side * k, s.z + s.nz * side * k);
        if (!Number.isFinite(h)) break;
        if (h > s.surface) {
          /* where the bank crosses the water, between this step and the last */
          d += o.acrossStepMetres * Math.max(0, Math.min(1, (s.surface - previous) / Math.max(1e-6, h - previous)));
          break;
        }
        d = k; previous = h;
      }
      return Math.max(o.acrossStepMetres / 2, d);
    };
    s.left = reach(-1); s.right = reach(1);
  }
  /* runs too short to read as water are dropped */
  let start = 0;
  for (let i = 0; i <= samples.length; i++) {
    if (i < samples.length && samples[i].wet) continue;
    if (i - start < o.minimumRunSamples) for (let k = start; k < i; k++) samples[k].wet = false;
    start = i + 1;
  }
  return samples;
}

/* A dated bank trace already fixes the wet extents in plan. Use the existing ground
   and depth limits for the sheet elevation. A missing ground sample or another lake
   still interrupts the sheet. No bed, surveyed water elevation or hydroperiod is inferred. */
export function readSurveyedChannel(banks, heightAt, options = {}, inLake = null) {
  const o = { ...STREAM_WATER, ...options };
  const samples = banks.map(([a, b]) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], width = Math.hypot(dx, dz);
    const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
    const nx = dx / width, nz = dz / width;
    const heights = [];
    const steps = Math.max(2, Math.ceil(width / o.acrossStepMetres));
    for (let k = 0; k <= steps; k++) heights.push(heightAt(a[0] + k / steps * dx, a[1] + k / steps * dz));
    const wet = width > 0 && heights.every(Number.isFinite) && !(inLake && inLake(x, z));
    const floor = Math.min(...heights);
    return { x, z, nx, nz, floor, left: width / 2, right: width / 2, wet };
  });
  const floors = samples.map(s => s.wet ? s.floor : NaN);
  for (let k = 0; k < samples.length; k++) samples[k].surface = median5(floors, k) + o.minimumDepthMetres;
  return samples;
}

/**
 * One geometry for every stream: positions, aShore, aDepth and indices, strips of three
 * vertices across (bank, centre, bank) joined between wet neighbours. `heightAt` is the
 * ground the terrain draws. Returns { positions, shore, depth, indices, metres, runs }.
 */
export function buildStreamWater(streams, heightAt, options = {}, inLake = null) {
  const o = { ...STREAM_WATER, ...options };
  const positions = [], shore = [], depth = [], indices = [];
  let metres = 0, runs = 0;
  for (const stream of streams ?? []) {
    if (!(stream?.line?.length >= 2) || stream.contextOnly) continue;
    const surveyed = Boolean(stream.reviewedBanks?.length);
    const samples = surveyed ? readSurveyedChannel(stream.reviewedBanks, heightAt, o, inLake)
      : readChannel(stream.line, stream.w ?? stream.widthMetres, heightAt, o, inLake);
    let previous = -1;
    for (let k = 0; k < samples.length; k++) {
      const s = samples[k];
      if (!s.wet) { previous = -1; continue; }
      const base = positions.length / 3;
      /* a run's two ends taper to nothing, so a ditch's water begins and ends, not cuts off */
      const end = previous < 0 || !samples[k + 1]?.wet;
      const taper = end && !surveyed ? 0.35 : 1;
      const tuck = surveyed ? 0 : o.tuckMetres;
      const left = s.left * taper + tuck, right = s.right * taper + tuck;
      positions.push(s.x - s.nx * left, s.surface, s.z - s.nz * left, s.x, s.surface, s.z, s.x + s.nx * right, s.surface, s.z + s.nz * right);
      shore.push(0, end ? 0 : Math.min(s.left, s.right) * o.fadeScale, 0);
      for (const [px, pz] of [[s.x - s.nx * left, s.z - s.nz * left], [s.x, s.z], [s.x + s.nx * right, s.z + s.nz * right]]) {
        const h = heightAt(px, pz);
        depth.push(Number.isFinite(h) ? Math.min(3, Math.max(0, s.surface - h)) : 0);
      }
      if (previous >= 0) {
        indices.push(previous, base, previous + 1, previous + 1, base, base + 1);
        indices.push(previous + 1, base + 1, previous + 2, previous + 2, base + 1, base + 2);
        metres += surveyed ? Math.hypot(s.x - samples[k - 1].x, s.z - samples[k - 1].z) : o.stepMetres;
      } else runs++;
      previous = base;
    }
  }
  return { positions: Float32Array.from(positions), shore: Float32Array.from(shore), depth: Float32Array.from(depth),
    indices: indices.length > 65535 ? Uint32Array.from(indices) : Uint16Array.from(indices), metres, runs };
}
