/* The draped ground is taken out by MATERIAL NAME, and the asset it reads is re-exported from Blender by hand. So the
   failure that matters is silent: rename `campus_gravel`, or add another paved surface, and the pass simply stops
   matching -- no error, no warning, and the car park is a flat sheet over the course's own gravel again. These tests
   read the published GLB and fail when that happens. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { ANGSO_DRAPED_GROUND, hideAngsoDrapedGround } from './angso-ground-materials.mjs';

const root = new URL('../../../../../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('apps/golf/public/models/angso/facilities-v1.json', root), 'utf8'));
const glb = readFileSync(fileURLToPath(new URL(`apps/golf/public/models/angso/${manifest.asset.url.split('/').pop()}`, root)));

function readGlbJson(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  for (let offset = 12; offset < buffer.byteLength;) {
    const length = view.getUint32(offset, true), type = view.getUint32(offset + 4, true);
    offset += 8;
    if (type === 0x4e4f534a) return JSON.parse(buffer.slice(offset, offset + length).toString('utf8'));
    offset += length;
  }
  throw new Error('no JSON chunk');
}

const document = readGlbJson(glb);
const profileName = name => (name || '').replace(/^ANG MODEL\s*\d*\s*\|\s*/, '');

/* Triangles per material under every top-level node of the given kind. */
function materialTriangles(kinds) {
  const totals = new Map();
  const accessor = document.accessors;
  const walk = index => {
    const node = document.nodes[index];
    if (node.mesh != null) for (const primitive of document.meshes[node.mesh].primitives) {
      const name = profileName(document.materials[primitive.material]?.name);
      const count = (primitive.indices != null ? accessor[primitive.indices].count : accessor[primitive.attributes.POSITION].count) / 3;
      totals.set(name, (totals.get(name) || 0) + count);
    }
    for (const child of node.children || []) walk(child);
  };
  for (const index of document.scenes[document.scene ?? 0].nodes) {
    if (kinds(document.nodes[index].extras?.kind)) walk(index);
  }
  return totals;
}

/* What stands on the ground, or is a structure over it, and keeps its own colours: the pads, insets, posts, mats and
   boards, and the raised decks' paving and timber. Anything on a site group that is neither here nor draped ground
   is a new paved surface this file does not know. */
const KEPT = new Set(['metal', 'white', 'wood', 'wood_light', 'foundation', 'grass', 'range_turf', 'mat_rubber',
  'notice_cream', 'charging_green', 'charging_orange', 'terrace_paving']);
const PAVED_TRIANGLE_FLOOR = 300;

describe('Ängsö campus draped ground', () => {
  it('knows every surface the published asset carries on a site group', () => {
    const unknown = [...materialTriangles(kind => kind === 'site')]
      .filter(([name, triangles]) => triangles >= PAVED_TRIANGLE_FLOOR && !KEPT.has(name) && !ANGSO_DRAPED_GROUND.includes(name))
      .map(([name, triangles]) => `${name} (${Math.round(triangles)} triangles)`);
    expect(unknown, 'a re-export added or renamed a site surface: draped ground, or something kept?').toEqual([]);
  });

  it('every draped name is present on a site group, and on nothing else, so the list cannot rot or take a wall', () => {
    const sites = materialTriangles(kind => kind === 'site'), others = materialTriangles(kind => kind !== 'site');
    for (const name of ANGSO_DRAPED_GROUND) {
      expect(sites.has(name), `${name} is taken out but no longer exists on a site`).toBe(true);
      expect(others.has(name), `${name} is also used by a building or canopy`).toBe(false);
    }
  });

  /* Taking a drape out leaves only what the course's ground paints there. The range's mat strip (S04) was the one
     site reconcile.mjs did not hand to the ground, and the first build without drapes stood its mats on grass. */
  it('every site whose draped ground is taken out has each of its ground rings in the published pack', () => {
    const index = JSON.parse(readFileSync(new URL('apps/golf/public/courses/index.json', root), 'utf8'));
    const entry = (index.courses ?? index).find(course => course.slug === 'angso');
    const pack = readFileSync(fileURLToPath(new URL(`apps/golf/public/${entry.packUrl}`, root)));
    const headerBytes = pack.readUInt32LE(4), header = JSON.parse(pack.subarray(8, 8 + headerBytes).toString('utf8'));
    const start = 8 + headerBytes + header.HF0.bytes + header.HF1.bytes;
    const vectors = JSON.parse(inflateRawSync(pack.subarray(start, start + header.VEC.bytes)).toString('utf8'));
    const painted = new Set((vectors.scenery?.mappedFeatures ?? []).filter(f => f.kind === 'hardstanding').map(f => f.id));
    const draped = document.scenes[document.scene ?? 0].nodes.map(i => document.nodes[i])
      .filter(node => node.extras?.kind === 'site')
      .filter(node => {
        const names = new Set();
        const walk = n => { if (n.mesh != null) for (const p of document.meshes[n.mesh].primitives) names.add(profileName(document.materials[p.material]?.name)); for (const c of n.children || []) walk(document.nodes[c]); };
        walk(node);
        return ANGSO_DRAPED_GROUND.some(name => names.has(name));
      })
      .map(node => node.extras.facilityId ?? node.name);
    expect(draped.length).toBeGreaterThan(0);
    const missing = draped.flatMap(id => {
      const rings = (manifest.facilities.find(f => f.id === id)?.groundSurfaceRingsLocal ?? []).filter(ring => ring.length >= 3);
      return rings.length ? rings.map((_, i) => `campus-${id}-${i + 1}`).filter(name => !painted.has(name)) : [`${id} (no ground rings)`];
    });
    expect(missing, 'a site whose drape is hidden must be painted by the ground (PAVED_SITES in angsobuild/reconcile.mjs)').toEqual([]);
  });

  it('takes out the draped meshes of site groups and leaves the rest standing', () => {
    const material = name => ({ name: `ANG MODEL 9 | ${name}`, disposed: false, dispose() { this.disposed = true; } });
    const geometry = () => ({ index: { count: 6 }, disposed: false, dispose() { this.disposed = true; }, getAttribute: () => ({ count: 4 }) });
    const mesh = (name, mat) => ({ isMesh: true, name, material: mat, geometry: geometry(), parent: null,
      removeFromParent() { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; } });
    const node = (kind, facilityId, ...children) => {
      const group = { userData: { kind, facilityId }, children };
      for (const child of children) child.parent = group;
      group.traverse = fn => { fn(group); for (const child of [...group.children]) fn(child); };
      return group;
    };
    const gravel = material('campus_gravel'), red = material('red'), grass = material('grass');
    const site = node('site', 'S01', mesh('gravel', gravel), mesh('inset', grass));
    const building = node('building', 'B01', mesh('wall', red), mesh('odd reuse', gravel));
    const scene = { children: [site, building], traverse(fn) { for (const child of this.children) child.traverse(fn); } };
    const removed = hideAngsoDrapedGround(scene);
    expect(removed).toEqual([{ facilityId: 'S01', material: 'campus_gravel', triangles: 2 }]);
    expect(site.children.map(child => child.name)).toEqual(['inset']);
    expect(building.children.map(child => child.name)).toEqual(['wall', 'odd reuse']);
    expect(gravel.disposed, 'a material a building still uses is never disposed').toBe(false);
  });
});
