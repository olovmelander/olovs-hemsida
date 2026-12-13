// Probe the indexed vertices the detailed and map renderers use. The campuses export in
// EPSG:3006 local metres, east/up/south, with transforms already applied.
import { readGlb } from '../bake-map-buildings.mjs';

export function campusParts(file, manifest) {
  const { gltf, accessor } = readGlb(file);
  const parts = new Map();
  function visit(index, owner) {
    const node = gltf.nodes[index];
    if (node.matrix || node.translation || node.rotation || node.scale) throw Error(`unapplied transform on ${node.name}`);
    if (node.mesh !== undefined) for (const primitive of gltf.meshes[node.mesh].primitives) {
      if ((primitive.mode ?? 4) !== 4) continue;
      const pos = accessor(primitive.attributes.POSITION);
      const indices = primitive.indices === undefined ? Array.from({ length: pos.length / 3 }, (_, i) => i) : accessor(primitive.indices);
      const material = gltf.materials[primitive.material].name;
      const key = owner + '/' + material, points = parts.get(key) ?? [];
      // Keep triangle vertices together so a mat's front and back faces can be joined.
      for (const i of indices) points.push([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
      parts.set(key, points);
    }
    for (const child of node.children ?? []) visit(child, owner);
  }
  const roots = new Set(gltf.scenes[gltf.scene ?? 0].nodes);
  for (const f of manifest.facilities) {
    const index = gltf.nodes.findIndex(n => n.name === f.nodeName);
    if (!roots.has(index)) throw Error(`missing scene root ${f.nodeName}`);
    visit(index, f.id);
  }
  return parts;
}

function localCoordinates(points, frame, origin) {
  const [e, n, bearing] = frame;
  const angle = bearing * Math.PI / 180, se = Math.sin(angle), cn = Math.cos(angle);
  return points.map(([x, h, z]) => {
    const de = x + origin.originEasting - e, dn = origin.originNorthing - z - n;
    return [de * se + dn * cn, -de * cn + dn * se, h];
  });
}
const inside = (p, bounds) => p.every((v, i) => v >= bounds[i][0] && v <= bounds[i][1]);

export function checkGeometry(parts, checks, origin) {
  const errors = [];
  for (const c of checks) {
    const pts = localCoordinates(parts.get(c.part) ?? [], c.frame, origin);
    if (!pts.length) { errors.push(c.id + ': missing mesh ' + c.part); continue; }
    if (c.required && !c.required.every(box => pts.some(p => inside(p, box)))) errors.push(c.id + ': missing measured part or level');
    if (c.forbidden && pts.some(p => inside(p, c.forbidden))) errors.push(c.id + ': geometry enters the excluded source volume');
    if (c.clearance) {
      const wall = pts.filter(p => inside(p, c.clearance.bounds ?? c.clearance.partition));
      const roof = localCoordinates(parts.get(c.clearance.roof) ?? [], c.frame, origin);
      // At each end of a single-pitch roof, the upper and lower verge vertices
      // provide independent profiles for its top and underside.
      const vs = roof.map(p => p[1]), lowV = Math.min(...vs), highV = Math.max(...vs);
      const edge = c.clearance.surface === 'underside' ? Math.min : Math.max;
      const heightAt = v => edge(...roof.filter(p => Math.abs(p[1] - v) < 0.02).map(p => p[2]));
      const low = heightAt(lowV), high = heightAt(highV);
      if (!roof.length || !wall.length || highV - lowV < 1 ||
          wall.some(([,v,z]) => z > low + (high - low) * (v-lowV) / (highV-lowV) - c.clearance.below))
        errors.push(c.id + (c.clearance.bounds ? ': measured face lacks the required roof clearance'
          : ': missing partition/roof or partition stands through the roof'));
    }
    // Project the whole triangle, not just its end vertices. A mat is a single
    // continuous interval along the tee line even when its faces share no vertices.
    if (c.groups) {
      const intervals = [];
      for (let i=0; i<pts.length; i+=3) {
        const u = pts.slice(i,i+3).map(p => p[0]);
        intervals.push([Math.min(...u), Math.max(...u)]);
      }
      intervals.sort((a,b) => a[0]-b[0]);
      let count = 0, end = -Infinity;
      for (const [a,b] of intervals) {
        if (a-end > c.groups.gap) count++;
        end = Math.max(end,b);
      }
      if (count !== c.groups.count) errors.push(`${c.id}: ${count} separated items, expected ${c.groups.count}`);
    }
  }
  return errors;
}
