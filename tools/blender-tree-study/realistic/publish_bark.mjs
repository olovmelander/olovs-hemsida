/* Publish one species' modelled bark (pack_bark.mjs --keys <key>[,<foot>]) into every realistic catalogue that
   carries it, leaving every other record as it is (owner request, 30 November: the birches' trunks). With --foot, the
   species' bark also takes a foot: a second bark the trunk turns to near the ground (the silver birch's black plates,
   bark_pbr.py), ending --top of the template's height up (ghibli-foliage-material.mjs barkSurface). The old files
   go when nothing names them any more.

     blender -b --factory-startup -P tools/blender-tree-study/realistic/bark_pbr.py -- <renders> <wood_0027> <Bark004>
     node tools/blender-tree-study/realistic/pack_bark.mjs <renders> <packed> --keys björk,björk-foot
     node tools/blender-tree-study/realistic/publish_bark.mjs <packed> björk --foot björk-foot --top 0.1        */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2);
const [packed, key] = args;
const flag = name => { const i = args.indexOf(`--${name}`); return i < 0 ? null : args[i + 1]; };
if (!packed || !key) throw new Error('Pass the directory pack_bark.mjs wrote and the species key');
const footKey = flag('foot'), top = footKey ? Number(flag('top')) : null;
if (footKey && !(top > 0 && top < 0.5)) throw new Error('--foot needs --top, a share of the height (0-0.5)');
const root = path.resolve('apps/golf/public/models/trees');
const records = JSON.parse(fs.readFileSync(path.join(packed, 'bark.json'))).species;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const publishOne = name => {
  const record = records[name];
  if (!record) throw new Error(`no packed bark for ${name}`);
  const put = (file, expected) => {
    const bytes = fs.readFileSync(path.join(packed, file));
    if (sha(bytes) !== expected) throw new Error(`${file} does not match its record`);
    const out = `realistic-v2/${expected}.png`;
    fs.writeFileSync(path.join(root, out), bytes);
    return { file: out, bytes: bytes.length, sha256: expected };
  };
  return { atlas: put(`bark-${name}.png`, record.colour.sha256), normals: put(`bark-${name}-normal.png`, record.normal.sha256), mean: record.mean };
};
const bark = publishOne(key), foot = footKey ? { ...publishOne(footKey), top } : null;
const old = new Set();
for (const catalogue of ['realistic-v2.json', 'realistic-visby.json']) {
  const file = path.join(root, catalogue), text = fs.readFileSync(file, 'utf8'), manifest = JSON.parse(text);
  const entry = manifest.species.find(s => s.key === key);
  if (!entry?.bark) continue;
  for (const rec of [entry.bark, entry.bark.foot].filter(Boolean)) { old.add(rec.atlas.file); old.add(rec.normals.file); }
  const { foot: _, ...rest } = entry.bark;
  entry.bark = { ...rest, ...bark, ...(foot ? { foot } : {}) };
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + (text.endsWith('\n') ? '\n' : ''));
}
const named = fs.readdirSync(root).filter(f => f.endsWith('.json')).map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
for (const file of old) if (!named.includes(path.basename(file))) fs.rmSync(path.join(root, file), { force: true });
console.log(key, 'bark', bark.atlas.file, bark.mean, foot ? `foot ${foot.atlas.file} ${foot.mean} top ${top}` : '');
