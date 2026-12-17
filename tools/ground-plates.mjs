#!/usr/bin/env node
/* NO GROUND PLATES (the owner, 15 December 2026: "I dont want the flat dark grey plate overlay on any of my courses").

   A club's Blender model may not lay its own flat sheet over the ground: a car park, a yard, an apron or a terrace's
   paving. The course's own ground draws those (its hard standing, car parks and ways, from the hard-ground trace or the
   builder's records), with its grain, relief and winter, in both modes; a model's sheet lies over it as one flat plate,
   and the phone map never draws it. Raised things stay: plinths under walls, decks, mats, courts, kerbs.

   This finds every flat piece lying on the ground in a published club model (its GLB, as the receipt names it), and
   holds each to its ground's declaration in ground-plates.json:
   - `hidden`: the ground's loader takes it out (the `hide` function the declaration names, run on the model's own node
     tree), and the course's ground paints at least `PLATES.paintedShare` of its plan as hard ground in every layout;
   - `kept`: it is a raised thing, with the reason.
   A new club model, or a re-export, with an undeclared piece fails ground-plates.node-test.mjs.

     node tools/ground-plates.mjs [--ground <id>]     list every flat ground piece, and how it is declared */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'apps/golf/public');

export const PLATES = Object.freeze({
  minimumArea: 30,      // m² of level faces: a mat or a step is smaller
  level: 0.9,           // a face is level when its normal's height share is over this
  drapedShare: 0.6,     // a draped sheet: its level faces on one side are most of it...
  otherSide: 0.1,       // ...and it has almost none facing the other way
  slabThickness: 0.35,  // a slab: top and bottom within this
  onGround: 0.4,        // and its foot within this of its group's lowest point
  paintedShare: 0.9,    // a hidden piece's plan the course's ground paints as hard ground
  sample: 1,            // m, the grid its plan is sampled on
});

/* "VECK MODEL | parking_gravel.001", "ANG MODEL 4 | campus_gravel", "Visby / stone" -> the name an author gave it. */
export const materialName = name => String(name ?? '').replace(/^.*[|/]\s*/, '').replace(/\.\d{3}$/, '').trim();

export function readGlb(file) {
  const bytes = fs.readFileSync(file);
  if (bytes.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file}: not a GLB`);
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8'));
  const binAt = 20 + jsonLength, bin = bytes.subarray(binAt + 8, binAt + 8 + bytes.readUInt32LE(binAt));
  const accessor = index => {
    const a = gltf.accessors[index], view = gltf.bufferViews[a.bufferView];
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const get = { 5126: 'getFloat32', 5125: 'getUint32', 5123: 'getUint16', 5121: 'getUint8' }[a.componentType];
    const size = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 }[a.componentType];
    const stride = view.byteStride || width * size, data = new DataView(bin.buffer, bin.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0));
    const out = new Float64Array(a.count * width);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < width; k++) out[i * width + k] = data[get](i * stride + k * size, true);
    return out;
  };
  return { gltf, accessor };
}

const multiply = (a, b) => {
  const o = new Array(16).fill(0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k];
  return o;
};
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const nodeMatrix = node => {
  if (node.matrix) return node.matrix;
  const [tx, ty, tz] = node.translation ?? [0, 0, 0], [x, y, z, w] = node.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = node.scale ?? [1, 1, 1];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
};
const apply = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

/* The scene's facility groups: its top-level nodes, or the children of a single root that wraps them all. */
export function facilityGroups(gltf) {
  const scene = gltf.scenes[gltf.scene ?? 0];
  const only = scene.nodes.length === 1 ? gltf.nodes[scene.nodes[0]] : null;
  if (only && only.mesh === undefined && (only.children?.length ?? 0) > 1) {
    return only.children.map(index => ({ index, parent: nodeMatrix(only) }));
  }
  return scene.nodes.map(index => ({ index, parent: IDENTITY }));
}

/** Every flat piece lying on the ground in a GLB: { group, facilityId, node, material, kind, area, thickness, triangles }. */
export function groundPieces(file) {
  const { gltf, accessor } = readGlb(file);
  const pieces = [];
  for (const { index: top, parent } of facilityGroups(gltf)) {
    const group = gltf.nodes[top], primitives = [];
    const walk = (index, matrix) => {
      const node = gltf.nodes[index], world = multiply(matrix, nodeMatrix(node));
      if (node.mesh !== undefined) for (const primitive of gltf.meshes[node.mesh].primitives) {
        if ((primitive.mode ?? 4) !== 4) continue;
        const p = accessor(primitive.attributes.POSITION), points = [];
        for (let i = 0; i < p.length; i += 3) points.push(apply(world, p[i], p[i + 1], p[i + 2]));
        const order = primitive.indices !== undefined ? accessor(primitive.indices) : Float64Array.from(points, (_, i) => i);
        let up = 0, down = 0, all = 0, lo = Infinity, hi = -Infinity;
        const level = [];
        for (const q of points) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); }
        for (let t = 0; t + 2 < order.length; t += 3) {
          const A = points[order[t]], B = points[order[t + 1]], C = points[order[t + 2]];
          const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
          const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
          const area = Math.hypot(nx, ny, nz) / 2, share = area ? ny / (2 * area) : 0;
          all += area;
          if (share > PLATES.level) up += Math.abs(ny) / 2; else if (share < -PLATES.level) down += Math.abs(ny) / 2;
          if (Math.abs(share) > PLATES.level) level.push([A, B, C]);
        }
        primitives.push({ node: node.name ?? `#${index}`, material: materialName(gltf.materials?.[primitive.material]?.name), up, down, all, lo, hi, level });
      }
      for (const child of node.children ?? []) walk(child, world);
    };
    walk(top, parent);
    const floor = Math.min(...primitives.map(p => p.lo));
    for (const p of primitives) {
      const layer = Math.max(p.up, p.down), other = Math.min(p.up, p.down), thickness = p.hi - p.lo;
      if (layer < PLATES.minimumArea || p.lo - floor >= PLATES.onGround) continue;
      const draped = layer > PLATES.drapedShare * p.all && other < PLATES.otherSide * layer;
      const slab = thickness < PLATES.slabThickness;
      if (!draped && !slab) continue;
      pieces.push({ group: group.name, facilityId: group.extras?.facilityId ?? group.name, node: p.node, material: p.material,
        kind: draped ? 'draped' : 'slab', area: Math.round(layer), thickness: +thickness.toFixed(2), triangles: p.level });
    }
  }
  return pieces;
}

/* ------------------------------------------------------------ the declarations */
export const declarations = (file = path.join(ROOT, 'tools/ground-plates.json')) => JSON.parse(fs.readFileSync(file, 'utf8'));

const matches = (rule, piece) => (rule.group === piece.group || rule.group === piece.facilityId) && rule.material === piece.material;

/** The pieces of a ground's club model its declarations hide, as { facilityId, node, material }: what neither mode
 * draws. The map's buildings leave them out (bake-map-buildings.mjs), and the release camera measures a building
 * without them (visual-candidate.mjs), as the detailed course draws it. */
export function hiddenPieces(groundId, glbFile, rules = declarations()) {
  const hidden = (rules.grounds[groundId]?.pieces ?? []).filter(rule => rule.verdict === 'hidden');
  if (!hidden.length) return [];
  return groundPieces(glbFile).filter(piece => hidden.some(rule => matches(rule, piece)))
    .map(({ facilityId, node, material }) => ({ facilityId, node, material }));
}

/** Each published club model's pieces, with the rule each falls under (null: undeclared). */
export function survey({ publicRoot = PUBLIC, rules = declarations() } = {}) {
  const out = [];
  for (const groundId of fs.readdirSync(path.join(publicRoot, 'models')).sort()) {
    const receiptFile = path.join(publicRoot, 'models', groundId, 'facilities-v1.json');
    if (!fs.existsSync(receiptFile)) continue;
    const receipt = JSON.parse(fs.readFileSync(receiptFile, 'utf8'));
    const glb = path.join(publicRoot, receipt.asset.url);
    const ground = rules.grounds[groundId] ?? { pieces: [] };
    const pieces = groundPieces(glb).map(piece => ({ ...piece, rule: ground.pieces.find(rule => matches(rule, piece)) ?? null }));
    out.push({ groundId, receipt, glb, ground, pieces });
  }
  return out;
}

/* ------------------------------------------------------------- the loader's hide */
/* The model's node tree as three's GLTFLoader builds it, enough for a loader's hide: names, userData (the extras),
   children, meshes with their material's own name, removeFromParent, traverse, dispose. */
export function mockScene(file) {
  const { gltf } = readGlb(file);
  const object = (name, userData = {}) => ({ name, userData, children: [], parent: null,
    traverse(fn) { fn(this); for (const child of [...this.children]) child.traverse(fn); },
    removeFromParent() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; } });
  const adopt = (parent, child) => { child.parent = parent; parent.children.push(child); };
  const build = index => {
    const node = gltf.nodes[index], item = object(node.name ?? '', { ...(node.extras ?? {}) });
    if (node.mesh !== undefined) for (const primitive of gltf.meshes[node.mesh].primitives) {
      const count = gltf.accessors[primitive.indices ?? primitive.attributes.POSITION].count;
      const mesh = Object.assign(object(node.name ?? '', { ...(node.extras ?? {}) }), {
        isMesh: true,
        material: { name: gltf.materials?.[primitive.material]?.name ?? '', dispose() {} },
        geometry: { index: primitive.indices !== undefined ? { count } : null, getAttribute: () => ({ count }), dispose() {} },
      });
      adopt(item, mesh);
    }
    for (const child of node.children ?? []) adopt(item, build(child));
    return item;
  };
  const root = object('scene');
  for (const { index } of facilityGroups(gltf)) adopt(root, build(index));
  return root;
}

/** The meshes left after the ground's own hide ran on the model's node tree, as "<group>|<node>|<material>". */
export async function afterHide(file, hide) {
  const root = mockScene(file);
  if (hide) {
    const module = await import(pathToFileURL(path.join(ROOT, hide.module)).href);
    if (typeof module[hide.export] !== 'function') throw new Error(`${hide.module} has no ${hide.export}`);
    module[hide.export](root);
  }
  const left = new Set();
  for (const group of root.children) group.traverse(mesh => {
    if (mesh.isMesh) left.add(`${group.name}|${mesh.name}|${materialName(mesh.material.name)}`);
  });
  return left;
}

/* ------------------------------------------------------------ the ground's paint */
const HARD = new Set([7, 13, 14, 15]); // SURFACE.PATH, ASPHALT, GRAVEL, DIRT (engine/surface.js)

export function packVectors(slug, publicRoot = PUBLIC) {
  const index = JSON.parse(fs.readFileSync(path.join(publicRoot, 'courses/index.json'), 'utf8'));
  const entry = (index.courses ?? index).find(course => course.slug === slug);
  if (!entry) throw new Error(`${slug}: not in courses/index.json`);
  const pack = fs.readFileSync(path.join(publicRoot, entry.packUrl));
  const headerBytes = pack.readUInt32LE(4), header = JSON.parse(pack.subarray(8, 8 + headerBytes).toString('utf8'));
  const start = 8 + headerBytes + header.HF0.bytes + header.HF1.bytes;
  return JSON.parse(zlib.inflateRawSync(pack.subarray(start, start + header.VEC.bytes)).toString('utf8'));
}

const inside = (x, z, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};
const nearLine = (x, z, line, width) => {
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az, length = dx * dx + dz * dz;
    const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length)) : 0;
    if (Math.hypot(x - ax - t * dx, z - az - t * dz) <= width) return true;
  }
  return false;
};

/** The course's hard ground as the app paints it (surface-features.mjs), as a point test in the pack's frame. */
export async function hardGround(vectors) {
  const { buildGroundSurfaceFeatures } = await import(pathToFileURL(path.join(ROOT, 'apps/golf/src/engine/surface-features.mjs')).href);
  const features = buildGroundSurfaceFeatures({ holes: [], model: vectors }).filter(feature => HARD.has(feature.surface));
  return (x, z) => features.some(feature =>
    feature.line ? nearLine(x, z, feature.line, feature.width)
      : (feature.polygons ?? [{ rings: feature.rings }]).some(polygon => feature.polygons
        ? inside(x, z, polygon.rings[0]) && !polygon.rings.slice(1).some(hole => inside(x, z, hole))
        : polygon.rings.some(ring => inside(x, z, ring))));
}

/** The share of a piece's level faces, sampled on a grid in plan, where the test says hard ground. */
export function paintedShare(piece, isHard, step = PLATES.sample) {
  let samples = 0, hard = 0;
  const seen = new Set();
  for (const [A, B, C] of piece.triangles) {
    const x0 = Math.floor(Math.min(A[0], B[0], C[0]) / step), x1 = Math.ceil(Math.max(A[0], B[0], C[0]) / step);
    const z0 = Math.floor(Math.min(A[2], B[2], C[2]) / step), z1 = Math.ceil(Math.max(A[2], B[2], C[2]) / step);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const key = `${i},${j}`, x = (i + 0.5) * step, z = (j + 0.5) * step;
      if (seen.has(key) || !inside(x, z, [[A[0], A[2]], [B[0], B[2]], [C[0], C[2]]])) continue;
      seen.add(key); samples++;
      if (isHard(x, z)) hard++;
    }
  }
  return samples ? hard / samples : 1;
}

/* -------------------------------------------------------------------------- CLI */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--ground'), only = at > 0 ? process.argv[at + 1] : null;
  for (const { groundId, receipt, pieces } of survey()) {
    if (only && only !== groundId) continue;
    const frame = typeof receipt.coordinateFrame === 'string' ? receipt.coordinateFrame : receipt.coordinateFrame.kind;
    console.log(`${groundId} (${path.basename(receipt.asset.url)}, ${frame}): ${pieces.length} flat ground pieces`);
    for (const piece of pieces) {
      console.log(`  ${piece.facilityId.slice(0, 30).padEnd(30)} ${piece.material.slice(0, 24).padEnd(24)} ${piece.kind.padEnd(6)} ${String(piece.area).padStart(5)} m² ${piece.thickness.toFixed(2)} m  ${piece.rule ? piece.rule.verdict + (piece.rule.reason ? ': ' + piece.rule.reason.slice(0, 60) : '') : 'UNDECLARED'}`);
    }
  }
}
