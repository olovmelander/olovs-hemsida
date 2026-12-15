/* Which tiles a view draws. Pure, so its rules are tested without a GPU.

   The published ground is a strict quadtree: 16,384 m at the root down to
   256 m tiles of 1 m samples, every tile the same 257 x 257 grid. Choosing a
   tile by how large one of its samples lands on screen is what lets a whole
   course stand on the phone with the 1 m data in view: the hole in front of
   the camera reads 1 m tiles, and the far side of the course a handful of
   coarse ones.

   A view is drawn in PATCHES, not tiles. A tile whose child has not arrived
   (or does not exist) draws just that quadrant itself, from its own textures,
   so the ground never opens while fine tiles stream in and there is no rule
   that all four children must be present. */
export const TILE_SEGMENTS = 256;
export const TILE_SAMPLES = TILE_SEGMENTS + 1;
/* Two metres between vertices is the finest mesh there is, even on a 1 m tile:
   the relief is lit per pixel from every sample, so more triangles would add
   cost and no shape a golfer could see. */
export const PATCH_GRIDS = Object.freeze([16, 32, 64, 128]);

export function buildTileTree(ground) {
  const { easting, northing, heightRH2000 } = ground.frame.origin;
  const nodes = new Map();
  for (const tile of ground.tiles) {
    const b = tile.bounds;
    nodes.set(tile.id, {
      id: tile.id,
      lod: tile.lod,
      x0: b.minEasting - easting,
      z0: northing - b.maxNorthing,
      size: b.maxEasting - b.minEasting,
      minY: b.minHeightRH2000 - heightRH2000,
      maxY: b.maxHeightRH2000 - heightRH2000,
      spacing: (b.maxEasting - b.minEasting) / TILE_SEGMENTS,
      layers: tile.layers,
      parent: null,
      children: [null, null, null, null],
    });
  }
  let root = null;
  for (const tile of ground.tiles) {
    const node = nodes.get(tile.id);
    if (tile.parentId === null || tile.parentId === undefined) { root = node; continue; }
    const parent = nodes.get(tile.parentId);
    if (!parent) throw new Error(`tile ${tile.id} names a missing parent ${tile.parentId}`);
    const half = parent.size / 2;
    const east = node.x0 >= parent.x0 + half - 1e-6 ? 1 : 0;
    const south = node.z0 >= parent.z0 + half - 1e-6 ? 1 : 0;
    node.parent = parent;
    parent.children[south * 2 + east] = node;
  }
  if (!root) throw new Error('the ground has no root tile');
  return { nodes, root };
}

/* Six planes (a, b, c, d) of a clip-from-world matrix, normals pointing in. */
export function frustumPlanes(m) {
  const row = i => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const [r0, r1, r2, r3] = [row(0), row(1), row(2), row(3)];
  const add = (a, b, s) => a.map((v, i) => v + s * b[i]);
  return [add(r3, r0, 1), add(r3, r0, -1), add(r3, r1, 1), add(r3, r1, -1), add(r3, r2, 1), add(r3, r2, -1)];
}

/* False only when the box is wholly outside one plane. That leaves a few
   coarse tiles a true test would reject; the price is a tile, not a hole. */
export function boxInFrustum(planes, x0, y0, z0, x1, y1, z1) {
  for (const [a, b, c, d] of planes) {
    if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? y1 : y0) + c * (c > 0 ? z1 : z0) + d < 0) return false;
  }
  return true;
}

function boxDistance(eye, x0, y0, z0, x1, y1, z1) {
  const dx = Math.max(x0 - eye[0], 0, eye[0] - x1);
  const dy = Math.max(y0 - eye[1], 0, eye[1] - y1);
  const dz = Math.max(z0 - eye[2], 0, eye[2] - z1);
  return Math.hypot(dx, dy, dz);
}

function gridFor(patchPixels, vertexPixels, maxSegments) {
  const want = patchPixels / vertexPixels;
  for (const n of PATCH_GRIDS) if (n >= want || n >= maxSegments) return Math.min(n, maxSegments);
  return Math.min(PATCH_GRIDS.at(-1), maxSegments);
}

function selectOnce(view, texelPixels) {
  const { root, isReady, eye, planes, pixelsPerRadian, exaggeration, vertexPixels } = view;
  /* Every ready tile the walk went through, whether or not it drew anything. A parent
     tests a quadrant with its own wide height range and a child with its tight one, so
     a child can be wanted, arrive, and turn out to show nothing: it still has to stay,
     or the parent wants it straight back, for ever. */
  const patches = [], wanted = [], visited = [];
  const yLow = node => node.minY * exaggeration, yHigh = node => node.maxY * exaggeration;

  const emit = (node, u0, v0, span, distance) => {
    const size = node.size * span;
    const patchPixels = size * pixelsPerRadian / Math.max(distance, 1);
    patches.push({ node, u0, v0, span, grid: gridFor(patchPixels, vertexPixels, Math.round(TILE_SEGMENTS * span)) });
  };

  const visit = node => {
    visited.push(node);
    const x1 = node.x0 + node.size, z1 = node.z0 + node.size;
    const distance = boxDistance(eye, node.x0, yLow(node), node.z0, x1, yHigh(node), z1);
    const samplePixels = node.spacing * pixelsPerRadian / Math.max(distance, 1);
    if (node.lod === 0 || samplePixels <= texelPixels) { emit(node, 0, 0, 1, distance); return; }
    const half = node.size / 2;
    for (let quadrant = 0; quadrant < 4; quadrant++) {
      const east = quadrant & 1, south = quadrant >> 1;
      const qx = node.x0 + east * half, qz = node.z0 + south * half;
      if (!boxInFrustum(planes, qx, yLow(node), qz, qx + half, yHigh(node), qz + half)) continue;
      const child = node.children[quadrant];
      if (child && isReady(child)) { visit(child); continue; }
      const reach = boxDistance(eye, qx, yLow(node), qz, qx + half, yHigh(node), qz + half);
      if (child) wanted.push({ node: child, distance: reach });
      emit(node, east / 2, south / 2, 0.5, reach);
    }
  };
  if (isReady(root)) visit(root); else wanted.push({ node: root, distance: 0 });
  return { patches, wanted, visited };
}

/* A foreground tile is part of the active hole's published metre footprint.
   Its entire wood stands at the same positions at every zoom.
   Without options (legacy/test path): a single budget limits blended crowns and
   shadows identically. With options ({ crownBudget, shadowBudget }): fast
   single-frame crowns use the generous crownBudget so zoomed-out woods stay
   dense across the map, expensive 3-tap blending concentrates on near/midground
   trees smoothly (no 400 m cliff), and shadows use a dedicated shadowBudget so
   panning and zooming never pop shadows out. */
const ALL_TREES_WITHIN_METRES = 400;
const smooth01 = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / Math.max(b - a, 1e-6)));
  return t * t * (3 - 2 * t);
};

export function shareTrees(sources, budget, reach, options = null) {
  if (!options) {
    const wants = sources.map(source => source.foreground ? source.count :
      source.count * (1 - Math.min(1, Math.max(0, source.reach / reach)) * 0.55));
    let left = budget, wanting = wants.reduce((sum, want) => sum + want, 0);
    return sources.map((source, k) => {
      const ratio = source.reach < ALL_TREES_WITHIN_METRES ? 1 : Math.min(1, left / Math.max(wanting, 1));
      const detailed = Math.min(Math.round(wants[k] * ratio), left);
      wanting -= wants[k];
      left -= detailed;
      return { ...source, total: source.count, detailed, shadows: detailed, count: source.foreground ? source.count : detailed };
    }).filter(source => source.count > 0);
  }

  const crownBudget = Math.max(budget, options.crownBudget ?? budget);
  const shadowBudget = Math.max(budget, options.shadowBudget ?? budget);
  const blendRadius = options.blendRadius ?? 950;
  const minKeep = options.minKeep ?? 0.76;

  /* 1. Total visible crowns: smooth distance retention (100% up to 400 m, smoothly
     tapering to minKeep at reach), keeping all active-hole foreground trees whole. */
  const crownWants = sources.map(source => {
    if (source.foreground) return source.count;
    const far = smooth01(ALL_TREES_WITHIN_METRES, Math.max(reach, ALL_TREES_WITHIN_METRES + 1), source.reach);
    return Math.round(source.count * (1 - far * (1 - minKeep)));
  });
  const foregroundCrowns = sources.reduce((sum, s) => sum + (s.foreground ? s.count : 0), 0);
  const sceneryCrownsWant = crownWants.reduce((sum, w, k) => sum + (sources[k].foreground ? 0 : w), 0);
  const sceneryCrownBudget = Math.max(0, crownBudget - foregroundCrowns);
  const crownScale = sceneryCrownsWant > sceneryCrownBudget ? sceneryCrownBudget / Math.max(sceneryCrownsWant, 1) : 1;

  const counts = sources.map((source, k) => {
    if (source.foreground) return source.count;
    const nearBoost = 1 - smooth01(ALL_TREES_WITHIN_METRES * 0.65, ALL_TREES_WITHIN_METRES * 1.65, source.reach);
    const ratio = crownScale + (1 - crownScale) * nearBoost;
    return Math.min(source.count, Math.max(source.count > 0 ? 1 : 0, Math.round(crownWants[k] * ratio)));
  });

  /* 2. Expensive 3-tap blended impostor views: smoothly fade with distance into the
     1-tap single-frame path (indistinguishable past ~950 m, 3x cheaper per pixel). */
  const detailWants = sources.map((source, k) => {
    const blendShare = 1 - smooth01(blendRadius * 0.45, blendRadius * 1.55, source.reach);
    return Math.round(counts[k] * blendShare);
  });
  const detailTotalWant = detailWants.reduce((sum, w) => sum + w, 0);
  const detailScale = detailTotalWant > budget ? budget / Math.max(detailTotalWant, 1) : 1;

  /* 3. Shadow + contact casters: always keep 100% of foreground hole shadows and
     smoothly cover all visible woods within shadowBudget (no 400 m step cliff). */
  const foregroundShadows = sources.reduce((sum, s) => sum + (s.foreground ? s.count : 0), 0);
  const sceneryShadowsWant = counts.reduce((sum, c, k) => sum + (sources[k].foreground ? 0 : c), 0);
  const sceneryShadowBudget = Math.max(0, shadowBudget - foregroundShadows);
  const shadowScale = sceneryShadowsWant > sceneryShadowBudget ? sceneryShadowBudget / Math.max(sceneryShadowsWant, 1) : 1;

  return sources.map((source, k) => {
    const count = counts[k];
    const detailed = Math.min(count, Math.round(detailWants[k] * detailScale));
    let shadows;
    if (source.foreground) {
      shadows = count;
    } else {
      const nearBoost = 1 - smooth01(ALL_TREES_WITHIN_METRES * 0.65, ALL_TREES_WITHIN_METRES * 1.85, source.reach);
      const ratio = shadowScale + (1 - shadowScale) * nearBoost;
      shadows = Math.min(count, Math.round(count * ratio));
    }
    return { ...source, total: source.count, detailed, shadows, count };
  }).filter(source => source.count > 0);
}

/* Before a tree buffer arrives, allow for crowns above and just outside a
   tile's terrain. Afterwards the bounds are the actual planted dimensions.
   Terrain exaggeration moves the root, while the crown keeps its true size.
   When `shadowSun` is provided, expand the box along the shadow throw so a
   tree standing just outside the frame still casts its visible shadow into it. */
export function forestInView(node, planes, exaggeration, shadowSun = null) {
  const radius = node.crownRadius ?? 24;
  const top = node.crownHeight ?? 64;
  let padMinX = 0, padMaxX = 0, padMinZ = 0, padMaxZ = 0;
  if (shadowSun && shadowSun[1] > 0.05) {
    const reach = top / Math.max(shadowSun[1], 0.35);
    const tx = -shadowSun[0] * reach, tz = -shadowSun[2] * reach;
    if (tx < 0) padMinX = tx; else padMaxX = tx;
    if (tz < 0) padMinZ = tz; else padMaxZ = tz;
  }
  return boxInFrustum(planes,
    node.x0 - radius + padMinX, node.minY * exaggeration, node.z0 - radius + padMinZ,
    node.x0 + node.size + radius + padMaxX, node.maxY * exaggeration + top, node.z0 + node.size + radius + padMaxZ);
}

/* Coarse before fine: a missing parent costs more of the picture than a
   missing child, and the children are only reachable through it. */
const loadOrder = (a, b) => b.node.lod - a.node.lod || a.distance - b.distance;

export function selectPatches({
  root, isReady, eye, planes, pixelsPerRadian, exaggeration = 1,
  texelPixels = 2.6, vertexPixels = 22, maxPatches = 96,
}) {
  const view = { root, isReady, eye, planes, pixelsPerRadian, exaggeration, vertexPixels };
  let limit = texelPixels, result = selectOnce(view, limit);
  /* A steep view of a large screen can ask for more than the budget. Coarsen
     the whole view evenly rather than truncate the far side of it. */
  for (let i = 0; i < 12 && result.patches.length + result.wanted.length > maxPatches; i++) {
    limit *= 1.35;
    result = selectOnce(view, limit);
  }
  result.wanted.sort(loadOrder);
  return result;
}
