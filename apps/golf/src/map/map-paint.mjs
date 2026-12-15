/* The ground's picture, painted on the phone from the course's own outlines.

   Colours are the simulator's, read off its summer light, so the map and the 3D
   course are the same place. The mowing follows each hole's line as it does there.
   Forest is stamped from the same trees the map stands in 3D. Nothing here is
   shaded: the shader lays the sun and the relief over it. A second, smaller
   picture says what each surface is (water, mown turf, sand), so the shader can
   give each its own finish. */
import { SURFACE } from '../engine/surface.js';
import { softened } from './softened-ring.mjs';
import { LANDCOVER, landcoverSampler } from '../engine/landcover.mjs';
import { drawShores, shoreSprites } from './map-shores.mjs';
import { RANGE_PASS_METRES, RANGE_TONE } from '../engine/range-mowing.mjs';
import { PLAYED_OVER_FIELD_WIDTH } from '../engine/field-ground.mjs';
import { canopyAlpha } from './map-trees.mjs';

/* A third of a metre to the pixel on the 1 m tiles, where a green's edge and a
   bunker's shape are read at arm's length; half a metre's worth of a coarser
   tile is plenty further out. */
export const paintSize = node => (node.lod === 0 ? 768 : 512);
const MASK_SIZE = 256;
/* the least width of a ditch in the water mask, in its texels: a 1.5 texel line holds three quarters of one wherever
   it falls, which the ground's water term (water x 1.4) draws as whole water */
export const STREAM_MASK_TEXELS = 1.5;
/* The detailed course's before for its islands, read the same way. */
const WHOLE_LAKES = typeof location !== 'undefined' && new URLSearchParams(location.search).get('waterislands') === '0';
const MAP_GFX_BEFORE = typeof location !== 'undefined' && new URLSearchParams(location.search).get('mapgfx') === 'before';
/* The lakes' shore field: metres a pixel at the finest, at most this many pixels a side,
   and how far past the outermost water it reaches. */
export const SHORE_FIELD = Object.freeze({ metres: 8, most: 1024, pad: 64 });
const STRIPE_METRES = 6;
/* Enough to reach the far edge of the widest fairway from its line. */
const STRIPE_BANDS = Math.ceil(100 / STRIPE_METRES);

const BEFORE_COLOURS = Object.freeze({
  rough: '#5a7f3c',
  semiRough: '#6d9449',
  field: '#94a163',
  meadow: '#7a9756',
  town: '#8f927d',
  forestFloor: '#2f5428',
  forest: '#3a6a2e',
  scrub: '#587f3b',
  wetland: '#638550',
  water: '#1f6383',
  shallows: '#3d8f97',
  sand: '#efe6c6',
  waste: '#d8c9a6',
  sandEdge: '#9c8f62',
  rock: '#8f8c7f',
  hay: '#a3a868',
  yard: '#8d8a78',
  clearfell: '#7c8a50',
  pitch: '#6fa050',
  court: '#9c6a4f',
  piste: '#a5b884',
  rail: '#7d7a70',
  sleeper: '#3f3d39',
  pier: '#9a8363',
  bridge: '#a39c8a',
  roof: '#6c655c',
  solar: '#2c3a4a',
  mat: '#4f7d52',
  rangeMarker: '#45473c',
  hedge: '#35592b',
  fence: 'rgba(40,40,36,.55)',
  wire: 'rgba(30,32,34,.5)',
  road: '#5f615e',
  roadEdge: '#454744',
  gravel: '#a29e90',
  dirt: '#827358',
  mud: '#706452',
  path: '#8d9383',
  pathEdge: '#6a7361',
  building: '#4d4a45',
  fairway: '#8fb963',
  fairwayStripe: '#749f4d',
  tee: '#8bb860',
  green: '#b1dc95',
  collar: '#84b25c',
});

export const MAP_COLOURS = Object.freeze(MAP_GFX_BEFORE ? BEFORE_COLOURS : {
  rough: '#426a30',
  semiRough: '#55813d',
  field: '#889454',
  meadow: '#628345',
  town: '#8b8d7a',
  forestFloor: '#234420',
  forest: '#2e5927',
  scrub: '#476e33',
  wetland: '#4e7242',
  water: '#1b5d7e',
  shallows: '#388a92',
  sand: '#e8dbb5',
  waste: '#ccb991',
  sandEdge: '#80704b',
  rock: '#888579',
  hay: '#9b9e5e',
  yard: '#878473',
  clearfell: '#6f7e46',
  pitch: '#5d9243',
  court: '#98664b',
  piste: '#9bb078',
  rail: '#77746b',
  sleeper: '#3c3a36',
  pier: '#957e5e',
  bridge: '#9f9886',
  roof: '#686158',
  solar: '#283647',
  mat: '#447247',
  rangeMarker: '#414338',
  hedge: '#2c4f24',
  fence: 'rgba(36,36,32,.58)',
  wire: 'rgba(28,30,32,.5)',
  road: '#525558',
  roadEdge: '#393c3f',
  gravel: '#9d9788',
  dirt: '#7c6b50',
  mud: '#6a5e4d',
  path: '#878b7d',
  pathEdge: '#636c5a',
  building: '#494641',
  fairway: '#72a34c',
  fairwayStripe: '#5e8e3d',
  tee: '#70a14a',
  green: '#8cc667',
  collar: '#699c47',
});

const TRANSPORT_COLOURS = Object.freeze({
  [SURFACE.ASPHALT]: MAP_COLOURS.road, [SURFACE.GRAVEL]: MAP_COLOURS.gravel,
  [SURFACE.DIRT]: MAP_COLOURS.dirt, [SURFACE.MUD]: MAP_COLOURS.mud,
});
const transportColour = surface => TRANSPORT_COLOURS[surface] ?? MAP_COLOURS.gravel;

const LANDUSE_COLOURS = Object.freeze({
  farmland: MAP_COLOURS.field,
  farmyard: MAP_COLOURS.field,
  meadow: MAP_COLOURS.meadow,
  grass: MAP_COLOURS.meadow,
  residential: MAP_COLOURS.town,
  commercial: MAP_COLOURS.town,
  industrial: MAP_COLOURS.town,
  retail: MAP_COLOURS.town,
  garages: MAP_COLOURS.town,
  railway: MAP_COLOURS.rail,
  heath: '#77885a',
  allotments: '#86995c',
  cemetery: MAP_COLOURS.meadow,
  recreation: MAP_COLOURS.meadow,
  park: MAP_COLOURS.meadow,
});
const STAKE_COLOURS = Object.freeze({ r: '#d8443c', y: '#e8c33a', w: '#f2f0e8' });
const coverAlpha = kind => (kind === LANDCOVER.TREES ? 255 : kind === LANDCOVER.LIGHT_TREES ? 150 : 0);

function ringPath(ring) {
  const path = new Path2D();
  ring.forEach(([x, z], i) => (i ? path.lineTo(x, z) : path.moveTo(x, z)));
  path.closePath();
  return path;
}

/* An outline and the islands in it, filled even-odd. */
function islandedPath(rings) {
  const path = new Path2D();
  for (const ring of rings) {
    ring.forEach(([x, z], i) => (i ? path.lineTo(x, z) : path.moveTo(x, z)));
    path.closePath();
  }
  return path;
}

function linePath(line) {
  const path = new Path2D();
  line.forEach(([x, z], i) => (i ? path.lineTo(x, z) : path.moveTo(x, z)));
  return path;
}

function box(points, pad = 0) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of points) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return { x0: x0 - pad, z0: z0 - pad, x1: x1 + pad, z1: z1 + pad };
}

export { softened };

const shape = (points, path, pad = 0) => ({ path, ...box(points, pad) });
const polygon = (area, pad = 0) => {
  const ring = area.ring ?? area;
  return shape(ring, area.innerRings?.length ? islandedPath([ring, ...area.innerRings]) : ringPath(ring), pad);
};
const polygons = (areas, pad = 0) => areas.map(area => polygon(area, pad));
const transportPaths = (rows, width) => rows.map(item => ({
  ...shape(item.line, linePath(item.line), (item.width ?? width) / 2),
  width: item.width ?? width, colour: transportColour(item.surface),
}));
const islanded = groups => groups.map(rings => shape(rings[0], islandedPath(rings)));

function rangePasses({ ring, axis }) {
  const item = shape(ring, ringPath(ring)), passes = new Path2D();
  const length = Math.hypot(...axis), dx = axis[0] / length, dz = axis[1] / length;
  const along = ring.map(([x, z]) => dx * x + dz * z);
  const across = ring.map(([x, z]) => -dz * x + dx * z);
  const start = Math.min(...along), end = Math.max(...along), step = RANGE_PASS_METRES * 2;
  for (let band = Math.floor(Math.min(...across) / step) * step; band <= Math.max(...across) + RANGE_PASS_METRES; band += step) {
    passes.moveTo(dx * start - dz * band, dz * start + dx * band);
    passes.lineTo(dx * end - dz * band, dz * end + dx * band);
  }
  return { ...item, passes };
}

/* A wood seen from above, from the trees themselves: each stamp is a real crown's
   view from overhead, over its own shadow, on a dark floor. It repeats, so a whole
   forest costs one pattern; where the camera comes close the 3D trees take over. */
const CANOPY_SIZE = 512, CANOPY_PIXELS_PER_METRE = 4, CANOPY_FINEST_LOD = 3;

function canopyPattern(ctx, atlases) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = CANOPY_SIZE;
  const c = tile.getContext('2d');
  c.fillStyle = MAP_COLOURS.forestFloor;
  c.fillRect(0, 0, CANOPY_SIZE, CANOPY_SIZE);
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wraps = [[0, 0], [CANOPY_SIZE, 0], [-CANOPY_SIZE, 0], [0, CANOPY_SIZE], [0, -CANOPY_SIZE],
    [CANOPY_SIZE, CANOPY_SIZE], [-CANOPY_SIZE, -CANOPY_SIZE], [CANOPY_SIZE, -CANOPY_SIZE], [-CANOPY_SIZE, CANOPY_SIZE]];
  const stamps = 92;
  for (let i = 0; i < stamps; i++) {
    const x = random() * CANOPY_SIZE, y = random() * CANOPY_SIZE;
    const pick = random(), species = pick < 0.5 ? 1 : pick < 0.86 ? 0 : 2;
    /* Half a frame spans the template's enclosing radius, about 13 m. */
    const half = (11 + random() * 7) * CANOPY_PIXELS_PER_METRE;
    const turn = random() * Math.PI * 2;
    const fx = 3 + Math.round(random()), fy = 3 + Math.round(random());
    for (const [ox, oy] of wraps) {
      if (x + ox < -half * 2 || x + ox > CANOPY_SIZE + half * 2 || y + oy < -half * 2 || y + oy > CANOPY_SIZE + half * 2) continue;
      c.save();
      c.translate(x + ox + half * 0.2, y + oy + half * 0.17);
      c.fillStyle = MAP_GFX_BEFORE ? 'rgba(14,30,16,.3)' : 'rgba(10,24,14,.38)';
      c.beginPath();
      c.ellipse(0, 0, half * 0.5, half * 0.46, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
      if (atlases) {
        const size = atlases.frameSize;
        c.save();
        c.translate(x + ox, y + oy);
        c.rotate(turn);
        c.drawImage(atlases.colours[species], fx * size, fy * size, size, size, -half, -half, half * 2, half * 2);
        c.restore();
      } else {
        c.fillStyle = 'rgba(82,132,70,.9)';
        c.beginPath();
        c.arc(x + ox, y + oy, half * 0.42, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
  return ctx.createPattern(tile, 'repeat');
}

/* The land cover as one alpha mask, in its own frame. A pack frame can sit a
   few degrees off the map's, so the mask is carried by the frame's own affine. */
function landcoverMask(course) {
  const record = course.landcover;
  if (!record) return null;
  const { nx, nz, cell, x0, z0, cells } = record;
  const mask = document.createElement('canvas');
  mask.width = nx;
  mask.height = nz;
  const c = mask.getContext('2d');
  const image = c.createImageData(nx, nz);
  for (let k = 0; k < nx * nz; k++) {
    image.data[k * 4 + 3] = coverAlpha(cells[k]);
  }
  c.putImageData(image, 0, 0);
  const [ox, oz] = course.frame.toWorld(x0, z0);
  const [ax, az] = course.frame.toWorld(x0 + cell, z0);
  const [bx, bz] = course.frame.toWorld(x0, z0 + cell);
  return { canvas: mask, matrix: [ax - ox, az - oz, bx - ox, bz - oz, ox, oz] };
}

/* `land` is the ground's pictures of its water and forest, and `shores` its lakes'
   shores (map-land.mjs), or null. */
export function createMapPainter(course, atlases = null, land = null, shores = null) {
  const surfaces = new Map();
  const surface = size => {
    if (!surfaces.has(size)) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const trees = document.createElement('canvas');
      trees.width = trees.height = size;
      const wet = document.createElement('canvas');
      wet.width = wet.height = size;
      surfaces.set(size, { canvas, ctx: canvas.getContext('2d', { alpha: false }), trees, treeCtx: trees.getContext('2d'), wet, wetCtx: wet.getContext('2d') });
    }
    return surfaces.get(size);
  };
  const canopy = canopyPattern(surface(512).ctx, atlases);
  const coverMask = land?.forest ? null : landcoverMask(course);
  const small = document.createElement('canvas');
  const smallCtx = small.getContext('2d');
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = maskCanvas.height = MASK_SIZE;
  const maskCtx = maskCanvas.getContext('2d', { alpha: false });
  const canopyMask = document.createElement('canvas');
  canopyMask.width = canopyMask.height = MASK_SIZE;
  const canopyMaskCtx = canopyMask.getContext('2d');
  const f = course.features;
  const landAt = course.landcover ? landcoverSampler(course.landcover) : null;

  /* A tile's share of a ground picture. Two cells over on every side, so the
     smoothing runs on across tile edges and neighbours meet. */
  function drawShare(target, image, node, size) {
    const { x0, z0, spacing } = land;
    const k = size / node.size, margin = spacing * 2, span = node.size + margin * 2;
    target.drawImage(image, (node.x0 - margin - x0) / spacing, (node.z0 - margin - z0) / spacing, span / spacing, span / spacing,
      -margin * k, -margin * k, span * k, span * k);
  }

  /* The water read off the ground: the ground's picture, and each lake out to its
     own shore over it (map-shores.mjs). Null where there is none. */
  function waterPicture(node, size, colour) {
    const touching = item => item.x1 >= node.x0 && item.x0 <= node.x0 + node.size && item.z1 >= node.z0 && item.z0 <= node.z0 + node.size;
    const reaching = lakeShores.filter(touching);
    if (!land?.water && !reaching.length) return null;
    const { wet, wetCtx } = surface(size);
    wetCtx.setTransform(1, 0, 0, 1, 0, 0);
    wetCtx.globalCompositeOperation = 'source-over';
    wetCtx.clearRect(0, 0, size, size);
    wetCtx.imageSmoothingEnabled = true;
    wetCtx.imageSmoothingQuality = 'low';
    if (land?.water) drawShare(wetCtx, land.water, node, size);
    if (reaching.length) {
      const scale = size / node.size;
      wetCtx.setTransform(scale, 0, 0, scale, -node.x0 * scale, -node.z0 * scale);
      drawShores(wetCtx, shores.picture, reaching);
      wetCtx.setTransform(1, 0, 0, 1, 0, 0);
    }
    wetCtx.globalCompositeOperation = 'source-in';
    wetCtx.fillStyle = colour;
    wetCtx.fillRect(0, 0, size, size);
    return wet;
  }

  /* Forest from what was measured there: the laser's canopy on a 1 m tile, where
     it measured, and the ground's forest picture everywhere else. Past the tiles a
     stamp can read on, plain forest colour. */
  function paintCanopy(node, scale, size) {
    const stand = node.stand;
    if (!stand && !land?.forest && !coverMask) return false;
    const { ctx, trees, treeCtx } = surface(size);
    treeCtx.setTransform(1, 0, 0, 1, 0, 0);
    treeCtx.globalCompositeOperation = 'source-over';
    treeCtx.clearRect(0, 0, size, size);
    treeCtx.imageSmoothingEnabled = true;
    treeCtx.imageSmoothingQuality = 'low';
    if (stand) {
      small.width = stand.section.width;
      small.height = stand.section.height;
      const { width, height, cellMetres } = stand.section;
      const unmeasured = landAt && ((column, row) => {
        const [x, z] = course.frame.toPack(node.x0 + (column + 0.5) * cellMetres, node.z0 + (row + 0.5) * cellMetres);
        return coverAlpha(landAt(x, z));
      });
      smallCtx.putImageData(new ImageData(canopyAlpha({ payload: stand.payload, width, height, unmeasured }), width, height), 0, 0);
      treeCtx.drawImage(small, 0, 0, size, size);
    } else if (land?.forest) drawShare(treeCtx, land.forest, node, size);
    else {
      treeCtx.setTransform(scale, 0, 0, scale, -node.x0 * scale, -node.z0 * scale);
      treeCtx.transform(...coverMask.matrix);
      treeCtx.drawImage(coverMask.canvas, 0, 0);
      treeCtx.setTransform(1, 0, 0, 1, 0, 0);
    }
    treeCtx.globalCompositeOperation = 'source-in';
    /* Anchored to the world, so neighbouring tiles' patterns meet. */
    const k = scale / CANOPY_PIXELS_PER_METRE;
    canopy.setTransform(new DOMMatrix([k, 0, 0, k, -node.x0 * scale, -node.z0 * scale]));
    treeCtx.fillStyle = node.lod <= CANOPY_FINEST_LOD ? canopy : MAP_COLOURS.forest;
    treeCtx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(trees, 0, 0);
    ctx.restore();
    return true;
  }

  /* The lakes drawn out to their ground's shore, and the outlines they were read from. */
  const reached = shores ? shoreSprites(course, shores.lakes) : [];
  const lakeShores = reached.map(entry => entry.sprite);
  const reachedWater = new Set(reached.map(entry => entry.item));

  const landuse = f.landuse.filter(item => LANDUSE_COLOURS[item.kind])
    .map(item => ({ ...polygon(item), colour: LANDUSE_COLOURS[item.kind] }));
  const plainLines = (items, pad = 4) => items.map(line => shape(line, linePath(line), pad));
  /* Thousands of far houses: bare corners and one path per tile, no Path2D each. */
  const farBuildings = f.farBuildings.map(corners => ({ corners, ...box(corners) }));
  const holes = course.holes.map(hole => ({ ...shape(hole.line, linePath(hole.line), 120), rings: polygons(hole.fairways.map(ring => softened(ring)), 12), line: linePath(hole.line) }));
  const layers = {
    forest: polygons(f.forest),
    scrub: polygons(f.scrub),
    wetland: polygons(f.wetland),
    range: f.range.map(rangePasses),
    practiceGreens: islanded(f.practiceGreens ?? []),
    grass: polygons(f.grass),
    openSand: polygons(f.openSand),
    wasteAreas: islanded(f.wasteAreas ?? []),
    hardstandings: islanded(f.hardstandings ?? []).map((item, i) => ({ ...item, colour: transportColour(f.hardstandingSurfaces?.[i]) })),
    rock: polygons(f.rock),
    /* Only the ground's own picture can tell the sea from the land inside such a ring. */
    /* An island in a lake is land: its ring is a hole in the lake's (?waterislands=0 is the lake whole). */
    water: f.water.filter(item => !(land?.water && item.overLand)).map(item => ({
      ...shape(item.ring, item.islands?.length && !WHOLE_LAKES ? islandedPath([item.ring, ...item.islands]) : ringPath(item.ring), 10),
      lakeMargin: !item.surveyedChannel && !reachedWater.has(item),
    })),
    hayfields: polygons(f.hayfields),
    yards: polygons(f.yards),
    clearfells: polygons(f.clearfells),
    shallows: polygons(f.shallows),
    basins: polygons(f.basins, 4),
    streams: f.streams.map(item => ({ ...shape(item.line, linePath(item.line), 4), width: item.width ?? 2 })),
    drains: f.drains.map(item => ({ ...shape(item.line, linePath(item.line), 3), width: item.width ?? 1.2 })),
    railways: f.railways.map(item => shape(item.line, linePath(item.line), 8)),
    piers: f.piers.map(item => shape(item.line, linePath(item.line), 4)),
    bridges: polygons(f.bridges, 2),
    bridgeLines: (f.bridgeLines ?? []).map(item => ({ ...shape(item.line, linePath(item.line), 3), width: item.width ?? 2.6 })),
    bulkheads: (f.bulkheads ?? []).map(item => ({ ...shape(item.line, linePath(item.line), 2), kind: item.kind })),
    barriers: f.barriers.map(item => ({ ...shape(item.line, linePath(item.line), 3), kind: item.kind })),
    powerLines: f.powerLines.map(item => shape(item.line, linePath(item.line), 3)),
    lifts: f.lifts.map(item => shape(item.line, linePath(item.line), 3)),
    nets: plainLines(f.nets),
    cartParks: plainLines(f.cartParks),
    outOfBounds: plainLines(f.outOfBounds),
    pitches: f.pitches.map(item => ({ ...shape(item.ring, ringPath(item.ring)), court: item.court })),
    pistes: polygons(f.pistes),
    mats: polygons(f.mats),
    rangeMarkers: polygons(f.rangeMarkers ?? []),
    paved: polygons(f.paved),
    bareGround: polygons(f.bareGround),
    courts: polygons(f.courts),
    roofs: polygons(f.roofs),
    solar: polygons(f.solar),
    roads: transportPaths(f.roads, 5),
    tracks: transportPaths(f.tracks, 2.6),
    paths: transportPaths(f.paths, 2),
    parking: f.parking.map((ring, i) => ({ ...shape(ring, ringPath(ring)), colour: transportColour(f.parkingSurfaces?.[i]) })),
    buildings: polygons(f.buildings),
    otherFairways: polygons(f.otherFairways.map(ring => softened(ring)), 12),
    otherTees: polygons(f.otherTees, 4),
    otherGreens: polygons(f.otherGreens, 8),
    otherBunkers: polygons(f.otherBunkers, 3),
    tees: polygons(course.holes.flatMap(hole => hole.teePads), 4),
    greens: polygons(course.holes.map(hole => hole.green.ring), 8),
    bunkers: course.holes.flatMap(hole => hole.bunkers.map((ring, i) => {
      const islands = hole.bunkerIslands?.[i];
      return shape(ring, islands?.length ? islandedPath([ring, ...islands]) : ringPath(ring), 3);
    })),
  };
  const lakeMargins = layers.water.filter(item => item.lakeMargin);
  let allWater = null;
  const waterPath = () => {
    if (!allWater) {
      allWater = new Path2D();
      for (const item of layers.water) allWater.addPath(item.path);
    }
    return allWater;
  };
  const mown = [...layers.range, ...layers.practiceGreens, ...holes.flatMap(hole => hole.rings), ...layers.otherFairways, ...layers.otherTees, ...layers.otherGreens, ...layers.tees, ...layers.greens];

  function paintMask(node, canopySource) {
    const scale = MASK_SIZE / node.size;
    const touches = item => item.x1 >= node.x0 && item.x0 <= node.x0 + node.size && item.z1 >= node.z0 && item.z0 <= node.z0 + node.size;
    maskCtx.setTransform(1, 0, 0, 1, 0, 0);
    maskCtx.fillStyle = '#000';
    maskCtx.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
    if (canopySource) {
      /* The canopy just painted, as white: all three channels at once. */
      canopyMaskCtx.setTransform(1, 0, 0, 1, 0, 0);
      canopyMaskCtx.globalCompositeOperation = 'source-over';
      canopyMaskCtx.clearRect(0, 0, MASK_SIZE, MASK_SIZE);
      canopyMaskCtx.drawImage(canopySource, 0, 0, MASK_SIZE, MASK_SIZE);
      canopyMaskCtx.globalCompositeOperation = 'source-in';
      canopyMaskCtx.fillStyle = '#fff';
      canopyMaskCtx.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
      maskCtx.drawImage(canopyMask, 0, 0);
    }
    /* Under the surfaces, as it is in the picture: a played one is never water. */
    const wetGround = waterPicture(node, MASK_SIZE, '#f00');
    if (wetGround) maskCtx.drawImage(wetGround, 0, 0);
    maskCtx.setTransform(scale, 0, 0, scale, -node.x0 * scale, -node.z0 * scale);
    maskCtx.fillStyle = '#0f0';
    for (const item of mown) if (touches(item)) maskCtx.fill(item.path, 'evenodd');
    maskCtx.fillStyle = '#00f';
    for (const set of [layers.bunkers, layers.otherBunkers, layers.openSand, layers.wasteAreas]) for (const item of set) if (touches(item)) maskCtx.fill(item.path, 'evenodd');
    maskCtx.fillStyle = '#f00';
    for (const set of [layers.water, layers.basins]) for (const item of set) if (touches(item)) maskCtx.fill(item.path, 'evenodd');
    maskCtx.strokeStyle = '#f00';
    maskCtx.lineCap = 'round';
    /* A ditch is water at every zoom, as the colour layer's lines keep a least width: a 1 m one on a tile whose mask
       texel is 2 m was half water, which the ground draws as a dark streak over the shaded bank (Tjusta's 7th, the
       blind review of 6 December). At least STREAM_MASK_TEXELS keeps a texel of whole water in it. */
    for (const item of layers.streams) {
      if (!touches(item)) continue;
      maskCtx.lineWidth = Math.max(item.width, STREAM_MASK_TEXELS / scale);
      maskCtx.stroke(item.path);
    }
    /* A bridge's deck is never water, whatever ran under it: the 7th's drain at Tjusta was drawn over its deck
       (6 December). Multiplied by cyan, only the water channel is cleared; the others keep what lies there. */
    maskCtx.globalCompositeOperation = 'multiply';
    maskCtx.fillStyle = maskCtx.strokeStyle = '#0ff';
    for (const item of layers.bridges) if (touches(item)) maskCtx.fill(item.path, 'evenodd');
    maskCtx.lineCap = 'butt';
    for (const item of layers.bridgeLines) {
      if (!touches(item)) continue;
      maskCtx.lineWidth = item.width;
      maskCtx.stroke(item.path);
    }
    maskCtx.globalCompositeOperation = 'source-over';
    return maskCanvas;
  }

  return {
    paint(node) {
      const size = paintSize(node);
      const { canvas, ctx } = surface(size);
      const scale = size / node.size;
      const x0 = node.x0, z0 = node.z0, x1 = x0 + node.size, z1 = z0 + node.size;
      const touches = item => item.x1 >= x0 && item.x0 <= x1 && item.z1 >= z0 && item.z0 <= z1;
      const pixels = n => n / scale;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = MAP_COLOURS.rough;
      ctx.fillRect(0, 0, size, size);
      ctx.setTransform(scale, 0, 0, scale, -x0 * scale, -z0 * scale);
      ctx.lineCap = ctx.lineJoin = 'round';

      const fill = (items, colour) => {
        ctx.fillStyle = colour;
        for (const item of items) if (touches(item)) ctx.fill(item.path, 'evenodd');
      };
      const stroke = (items, colour, width) => {
        ctx.strokeStyle = colour;
        for (const item of items) {
          if (!touches(item)) continue;
          ctx.lineWidth = Math.max(width(item), pixels(0.8));
          ctx.stroke(item.path);
        }
      };

      for (const item of landuse) if (touches(item)) { ctx.fillStyle = item.colour; ctx.fill(item.path, 'evenodd'); }
      fill(layers.hayfields, MAP_COLOURS.hay);
      fill(layers.clearfells, MAP_COLOURS.clearfell);
      fill(layers.yards, MAP_COLOURS.yard);
      /* A mapped field or meadow can run under a hole; where the course is played
         it is rough, whatever the land was. The detailed ground fades a field's
         crop out over the same line (engine/field-ground.mjs). */
      stroke(holes, MAP_COLOURS.rough, () => PLAYED_OVER_FIELD_WIDTH);
      fill(layers.wetland, MAP_COLOURS.wetland);
      fill(layers.scrub, MAP_COLOURS.scrub);
      const canopied = paintCanopy(node, scale, size);
      if (!canopied || node.lod > CANOPY_FINEST_LOD) fill(layers.forest, MAP_COLOURS.forest);
      fill(layers.rock, MAP_COLOURS.rock);
      fill(layers.openSand, MAP_COLOURS.sand);
      fill(layers.wasteAreas, MAP_COLOURS.waste);

      /* A lake without a measured shore gets a pale rim. A surveyed channel is
         already bounded by the two photographed banks. */
      stroke(lakeMargins, MAP_COLOURS.shallows, () => 7);
      fill(layers.water, MAP_COLOURS.water);
      fill(layers.basins, MAP_COLOURS.water);
      /* Lakes past the outlines, the open sea and each lake out to its shore, read
         off the laser's ground. */
      const wetGround = waterPicture(node, size, MAP_COLOURS.water);
      if (wetGround) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(wetGround, 0, 0);
        ctx.restore();
      }
      /* A lake's silt margin lies under its water: traced coarsely, it only counts
         inside the lake, as it does in the simulator. */
      if (layers.shallows.some(touches)) {
        ctx.save();
        ctx.clip(waterPath());
        ctx.globalAlpha = 0.55;
        fill(layers.shallows, MAP_COLOURS.shallows);
        ctx.restore();
      }
      stroke(layers.streams, MAP_COLOURS.water, item => item.width);
      stroke(layers.drains, MAP_COLOURS.water, item => item.width);

      stroke(layers.railways, MAP_COLOURS.rail, () => 5);
      ctx.setLineDash([1.2, 2.4]);
      stroke(layers.railways, MAP_COLOURS.sleeper, () => 2.6);
      ctx.setLineDash([]);

      const strokeTransport = items => {
        for (const item of items) if (touches(item)) {
          ctx.strokeStyle = item.colour;
          ctx.lineWidth = Math.max(item.width, pixels(0.8));
          ctx.stroke(item.path);
        }
      };
      strokeTransport(layers.roads);
      strokeTransport(layers.tracks);
      const fillTransport = items => {
        for (const item of items) if (touches(item)) {
          ctx.fillStyle = item.colour;
          ctx.fill(item.path, 'evenodd');
        }
      };
      fillTransport(layers.parking);
      stroke(layers.piers, MAP_COLOURS.pier, () => 3);
      stroke(layers.cartParks, MAP_COLOURS.road, () => 3);
      stroke(layers.bridges, MAP_COLOURS.roadEdge, () => 0.7);
      fill(layers.bridges, MAP_COLOURS.bridge);
      stroke(layers.bridgeLines, MAP_COLOURS.roadEdge, item => item.width + 0.8);
      stroke(layers.bridgeLines, MAP_COLOURS.bridge, item => item.width);
      stroke(layers.bulkheads, MAP_COLOURS.pier, () => 1.1);

      fill(layers.pistes, MAP_COLOURS.piste);
      for (const item of layers.pitches) if (touches(item)) { ctx.fillStyle = item.court ? MAP_COLOURS.court : MAP_COLOURS.pitch; ctx.fill(item.path, 'evenodd'); }
      fill(layers.grass, MAP_COLOURS.semiRough);
      fill(layers.range, MAP_COLOURS.fairway);
      if (node.lod <= 2) {
        for (const range of layers.range) {
          if (!touches(range)) continue;
          ctx.save();
          ctx.clip(range.path, 'evenodd');
          ctx.strokeStyle = MAP_COLOURS.fairwayStripe;
          ctx.globalAlpha = RANGE_TONE;
          ctx.lineWidth = RANGE_PASS_METRES;
          ctx.stroke(range.passes);
          ctx.restore();
        }
      }
      stroke(layers.otherFairways, MAP_COLOURS.semiRough, () => 18);
      fill(layers.otherFairways, MAP_COLOURS.fairway);

      for (const hole of holes) {
        if (!touches(hole)) continue;
        stroke(hole.rings, MAP_COLOURS.semiRough, () => 18);
        fill(hole.rings, MAP_COLOURS.fairway);
        if (node.lod <= 2) {
          /* Stripes run along the hole, and bend with it: concentric strokes about
             its line, from the widest in, clipped to the fairway. */
          for (const ring of hole.rings) {
            if (!touches(ring)) continue;
            ctx.save();
            ctx.clip(ring.path, 'evenodd');
            for (let band = STRIPE_BANDS; band > 0; band--) {
              ctx.strokeStyle = band % 2 ? MAP_COLOURS.fairwayStripe : MAP_COLOURS.fairway;
              ctx.lineWidth = band * 2 * STRIPE_METRES - STRIPE_METRES;
              ctx.stroke(hole.line);
            }
            ctx.restore();
          }
        }
      }

      strokeTransport(layers.paths);
      fillTransport(layers.hardstandings);
      fill(layers.paved, MAP_COLOURS.path);
      fill(layers.bareGround, MAP_COLOURS.rock);
      fill(layers.courts, MAP_COLOURS.court);
      fill(layers.mats, MAP_COLOURS.mat);
      fill(layers.rangeMarkers, MAP_COLOURS.rangeMarker);

      for (const set of [layers.otherTees, layers.tees]) {
        stroke(set, MAP_COLOURS.semiRough, () => 3);
        if (!MAP_GFX_BEFORE && node.lod <= 1) stroke(set, MAP_COLOURS.collar, () => 1.1);
        fill(set, MAP_COLOURS.tee);
      }

      for (const set of [layers.otherGreens, layers.greens]) {
        stroke(set, MAP_COLOURS.semiRough, () => 12);
        stroke(set, MAP_COLOURS.collar, () => 5);
        fill(set, MAP_COLOURS.green);
      }
      fill(layers.practiceGreens, MAP_COLOURS.green);
      /* A green is cut both ways: a fine check only the 1 m tiles can show. */
      if (node.lod === 0) {
        for (const set of [layers.otherGreens, layers.greens, layers.practiceGreens]) {
          for (const item of set) {
            if (!touches(item)) continue;
            ctx.save();
            ctx.clip(item.path, 'evenodd');
            ctx.fillStyle = MAP_GFX_BEFORE ? 'rgba(255,255,255,.055)' : 'rgba(255,255,255,.065)';
            for (let band = Math.floor(x0 / 6) * 6; band < x1; band += 6) ctx.fillRect(band, z0, 3, z1 - z0);
            for (let band = Math.floor(z0 / 6) * 6; band < z1; band += 6) ctx.fillRect(x0, band, x1 - x0, 3);
            if (!MAP_GFX_BEFORE) {
              ctx.fillStyle = 'rgba(20,54,18,.042)';
              for (let band = Math.floor(x0 / 6) * 6 + 3; band < x1; band += 6) ctx.fillRect(band, z0, 3, z1 - z0);
            }
            ctx.restore();
          }
        }
      }

      for (const set of [layers.otherBunkers, layers.bunkers]) {
        stroke(set, MAP_COLOURS.sandEdge, () => (MAP_GFX_BEFORE ? 1.4 : 1.05));
        fill(set, MAP_COLOURS.sand);
        if (!MAP_GFX_BEFORE && node.lod <= 1) {
          /* Crisp sculpted inner lip shadow + delicate concentric rake furrows at zero GPU cost. */
          for (const item of set) {
            if (!touches(item)) continue;
            ctx.save();
            ctx.clip(item.path, 'evenodd');
            if (node.lod === 0) {
              ctx.strokeStyle = 'rgba(116,98,64,.12)';
              ctx.lineWidth = 5.0;
              ctx.stroke(item.path);
              ctx.strokeStyle = 'rgba(255,250,236,.15)';
              ctx.lineWidth = 3.6;
              ctx.stroke(item.path);
              ctx.strokeStyle = 'rgba(116,98,64,.12)';
              ctx.lineWidth = 2.3;
              ctx.stroke(item.path);
            }
            ctx.strokeStyle = 'rgba(148,130,90,.20)';
            ctx.lineWidth = 1.15;
            ctx.stroke(item.path);
            ctx.save();
            ctx.translate(-0.22, -0.22);
            ctx.strokeStyle = 'rgba(255,252,240,.24)';
            ctx.lineWidth = 0.72;
            ctx.stroke(item.path);
            ctx.restore();
            ctx.translate(0.24, 0.24);
            ctx.strokeStyle = 'rgba(48,38,22,.32)';
            ctx.lineWidth = 0.68;
            ctx.stroke(item.path);
            ctx.restore();
          }
        }
      }

      if (!MAP_GFX_BEFORE && node.lod <= 1) {
        /* Soft ground-contact ambient occlusion around buildings to anchor them into gravel/turf. */
        stroke(layers.buildings, 'rgba(14,18,16,.20)', () => 2.4);
        stroke(layers.buildings, 'rgba(12,16,14,.28)', () => 0.95);
      }
      fill(layers.buildings, MAP_COLOURS.building);
      ctx.fillStyle = MAP_COLOURS.building;
      ctx.beginPath();
      for (const item of farBuildings) {
        if (!touches(item)) continue;
        item.corners.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
        ctx.closePath();
      }
      ctx.fill();
      fill(layers.roofs, MAP_COLOURS.roof);
      fill(layers.solar, MAP_COLOURS.solar);

      /* What stands on the ground and has no width to speak of. */
      for (const item of layers.barriers) {
        if (!touches(item)) continue;
        ctx.strokeStyle = item.kind === 'hedge' ? MAP_COLOURS.hedge : MAP_COLOURS.fence;
        ctx.lineWidth = Math.max(item.kind === 'hedge' ? 1.6 : 0.5, pixels(0.7));
        ctx.stroke(item.path);
      }
      stroke(layers.nets, MAP_COLOURS.fence, () => 0.5);
      stroke(layers.lifts, MAP_COLOURS.wire, () => 0.6);
      stroke(layers.powerLines, MAP_COLOURS.wire, () => 0.6);
      ctx.fillStyle = MAP_COLOURS.sleeper;
      const dots = (points, half) => {
        for (const [x, z] of points) if (x >= x0 - half && x <= x1 + half && z >= z0 - half && z <= z1 + half) ctx.fillRect(x - half, z - half, half * 2, half * 2);
      };
      dots(f.masts, 2.6);
      if (node.lod <= 2) dots(f.poles, 0.8);

      /* Boundaries a golfer plays by. A stake is too small to see past the finest
         tiles, and the penalty line is told by the stakes it is marked with. */
      if (node.lod <= 1) {
        for (const { point: [x, z], colour } of f.stakes) {
          if (x < x0 - 2 || x > x1 + 2 || z < z0 - 2 || z > z1 + 2) continue;
          ctx.fillStyle = 'rgba(16,24,18,.7)';
          ctx.beginPath();
          ctx.arc(x, z, 1.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = STAKE_COLOURS[colour] ?? STAKE_COLOURS.w;
          ctx.beginPath();
          ctx.arc(x, z, 0.75, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.setLineDash([6, 4]);
      stroke(layers.outOfBounds, STAKE_COLOURS.w, () => 0.9);
      ctx.setLineDash([]);
      return { colour: canvas, mask: paintMask(node, canopied ? surface(size).trees : null) };
    },

    /* How much of the ground round each point is water, one picture for the whole
       ground, in world metres. The shallows' tone is read off it: read off a tile's
       own mask, a shore near the tile's edge turned the tone on one side of the edge
       and not on the other, and the lake changed colour along a straight seam (the
       blind review, Bro Hof Stadium 13, 15 and 17, 27 November). */
    shoreField: paintShoreField,
  };

  function paintShoreField() {
    const wet = [...layers.water, ...layers.basins, ...layers.streams];
    let x0, z0, x1, z1;
    if (land?.water) {
      x0 = land.x0;
      z0 = land.z0;
      x1 = x0 + land.water.width * land.spacing;
      z1 = z0 + land.water.height * land.spacing;
    } else if (wet.length || lakeShores.length) {
      const boxes = [...wet, ...lakeShores.map(sprite => sprite)];
      x0 = Math.min(...boxes.map(item => item.x0)) - SHORE_FIELD.pad;
      z0 = Math.min(...boxes.map(item => item.z0)) - SHORE_FIELD.pad;
      x1 = Math.max(...boxes.map(item => item.x1)) + SHORE_FIELD.pad;
      z1 = Math.max(...boxes.map(item => item.z1)) + SHORE_FIELD.pad;
    } else return null;
    if (![x0, z0, x1, z1].every(Number.isFinite)) return null;
    const metres = Math.max(SHORE_FIELD.metres, Math.max(x1 - x0, z1 - z0) / SHORE_FIELD.most);
    const width = Math.max(1, Math.ceil((x1 - x0) / metres)), height = Math.max(1, Math.ceil((z1 - z0) / metres));
    const field = document.createElement('canvas');
    field.width = width;
    field.height = height;
    const ctx = field.getContext('2d', { alpha: false });
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    const world = target => target.setTransform(1 / metres, 0, 0, 1 / metres, -x0 / metres, -z0 / metres);
    /* The ground's own water and each lake out to its shore, as the tiles' masks take them. */
    if (land?.water || lakeShores.length) {
      const picture = document.createElement('canvas');
      picture.width = width;
      picture.height = height;
      const pictureCtx = picture.getContext('2d');
      pictureCtx.imageSmoothingEnabled = true;
      if (land?.water) {
        pictureCtx.drawImage(land.water, (land.x0 - x0) / metres, (land.z0 - z0) / metres,
          land.water.width * land.spacing / metres, land.water.height * land.spacing / metres);
      }
      if (lakeShores.length) {
        world(pictureCtx);
        drawShores(pictureCtx, shores.picture, lakeShores);
        pictureCtx.setTransform(1, 0, 0, 1, 0, 0);
      }
      pictureCtx.globalCompositeOperation = 'source-in';
      pictureCtx.fillStyle = '#fff';
      pictureCtx.fillRect(0, 0, width, height);
      ctx.drawImage(picture, 0, 0);
    }
    world(ctx);
    /* A played surface is never water, and an outline always is. */
    ctx.fillStyle = '#000';
    for (const item of mown) ctx.fill(item.path, 'evenodd');
    for (const set of [layers.bunkers, layers.otherBunkers, layers.openSand, layers.wasteAreas]) for (const item of set) ctx.fill(item.path, 'evenodd');
    ctx.fillStyle = '#fff';
    for (const set of [layers.water, layers.basins]) for (const item of set) ctx.fill(item.path, 'evenodd');
    ctx.strokeStyle = '#fff';
    ctx.lineCap = 'round';
    for (const item of layers.streams) {
      ctx.lineWidth = item.width;
      ctx.stroke(item.path);
    }
    return { canvas: field, x0, z0, metres };
  }
}
