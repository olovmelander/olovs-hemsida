import assert from 'node:assert/strict';
import fs from 'node:fs';
import { digest, readJson, safePath } from './io.mjs';
import { verifyChunkAsset } from '../course-v2/chunk-node.mjs';

const PUBLIC = 'apps/golf/public/';
const SHA = /^[a-f0-9]{64}$/;

/** Address a particular generation even after a later candidate has been promoted. */
export function treeBaseline(root, groundId, sha256) {
  assert(SHA.test(sha256), 'tree baseline requires a full immutable ground SHA-256');
  const path = PUBLIC + 'grounds/' + groundId + '/ground-v2-' + sha256 + '.json';
  const bytes = fs.readFileSync(safePath(root, path));
  assert.equal(digest(bytes), sha256, 'tree baseline manifest checksum mismatch');
  assert.equal(JSON.parse(bytes).groundId, groundId, 'tree baseline belongs to another ground');
  return { path, sha256 };
}

export function publishedTreeBaseline(root, groundId) {
  const index = PUBLIC + 'courses/v2-index.json';
  if (!fs.existsSync(safePath(root, index))) return null;
  const routes = readJson(root, index).courses.filter(course => course.groundId === groundId);
  if (!routes.length) return null;
  const hashes = new Set(routes.map(route => {
    const bytes = fs.readFileSync(safePath(root, PUBLIC + route.manifest.url));
    assert.equal(digest(bytes), route.manifest.sha256, 'published course manifest checksum mismatch');
    return JSON.parse(bytes).groundManifest.sha256;
  }));
  assert.equal(hashes.size, 1, 'published routings disagree on the tree baseline');
  return treeBaseline(root, groundId, [...hashes][0]);
}

export function baselineTrees(root, reference) {
  const bytes = fs.readFileSync(safePath(root, reference.path));
  assert.equal(digest(bytes), reference.sha256, 'tree baseline manifest checksum mismatch');
  return JSON.parse(bytes).tiles.flatMap(tile => {
    const ref = tile.layers.objects;
    if (!ref) return [];
    return verifyChunkAsset(ref, fs.readFileSync(safePath(root, PUBLIC + ref.url))).content.records.filter(r => r.class === 'tree');
  });
}

/** Position is independent of the generated ID. Duplicate positions do not identify an individual tree. */
export function treeIdentityComparison(previous, current) {
  function byPosition(rows) {
    const points = new Map();
    for (const tree of rows) {
      const key = tree.easting + ',' + tree.northing;
      points.set(key, points.has(key) ? null : tree.id);
    }
    return points;
  }
  const old = byPosition(previous), next = byPosition(current);
  let unchangedLocations = 0, renumbered = 0;
  const examples = [];
  for (const [location, id] of next) {
    const before = old.get(location);
    if (!id || !before) continue;
    unchangedLocations++;
    if (before === id) continue;
    renumbered++;
    if (examples.length < 5) examples.push({ location, before, current: id });
  }
  return { previous: previous.length, current: current.length, unchangedLocations, renumbered, examples };
}
