#!/usr/bin/env node
/* Which buildings differ between two published facility GLBs, and by how many triangles: each building's
   triangles are compared corner by corner to the millimetre, under its material. Run it before publishing a
   rebuilt model (README, "Rebuild and verify the architecture"):

     node johannesbergbuild/facilities/compare-facility-glb.mjs <before.glb> <after.glb>

   An unchanged rebuild reports every building identical. */
import fs from 'node:fs';

const load = file => {
  const glb = fs.readFileSync(file), size = glb.readUInt32LE(12), json = JSON.parse(glb.subarray(20, 20 + size)), bin = glb.subarray(20 + size + 8);
  const read = i => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], off = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const n = a.count * { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type], T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType];
    return new T(bin.buffer.slice(bin.byteOffset + off, bin.byteOffset + off + n * T.BYTES_PER_ELEMENT));
  };
  const roots = json.scenes[json.scene ?? 0].nodes, buildings = new Map();
  for (const index of roots) {
    const triangles = [];
    const visit = node => {
      if (node.mesh !== undefined) for (const p of json.meshes[node.mesh].primitives) {
        const pos = read(p.attributes.POSITION), idx = read(p.indices), mat = json.materials[p.material].name;
        for (let i = 0; i < idx.length; i += 3)
          triangles.push(mat + '|' + [0, 1, 2].map(k => [0, 1, 2].map(d => pos[idx[i + k] * 3 + d].toFixed(3)).join(',')).sort().join(';'));
      }
      for (const child of node.children ?? []) visit(json.nodes[child]);
    };
    visit(json.nodes[index]);
    buildings.set(json.nodes[index].name, triangles);
  }
  return buildings;
};

const [before, after] = process.argv.slice(2).map(load);
if (!after) throw Error('usage: compare-facility-glb.mjs <before.glb> <after.glb>');
let identical = 0;
for (const name of new Set([...before.keys(), ...after.keys()])) {
  const a = before.get(name), b = after.get(name);
  if (!a || !b) { console.log(`${name}: only in the ${a ? 'first' : 'second'}`); continue; }
  const inA = new Set(a), inB = new Set(b);
  const gone = a.filter(t => !inB.has(t)).length, added = b.filter(t => !inA.has(t)).length;
  if (!gone && !added && a.length === b.length) identical++;
  else console.log(`${name.padEnd(36)} ${a.length} -> ${b.length} triangles: ${gone} gone, ${added} new`);
}
console.log(`${identical} of ${before.size} buildings identical`);
