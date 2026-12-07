import fs from 'node:fs';
import { loadGround } from '../../packages/course-workflow/audit.mjs';
import { fileDigest, readJson, safePath } from '../../packages/course-workflow/io.mjs';
import { verifyChunkAsset } from '../../packages/course-v2/chunk-node.mjs';
import { matchOneToOne } from '../../packages/course-v2/vegetation/tree-detect-v2.mjs';

export const landmarkFile = groundId => `geo_data/course-v2/${groundId}/vegetation/landmarks.json`;

/** Registered individual trees with known real-world identities. A procedural stand cannot preserve that identity. */
export function measureLandmarks(controls, records, radius) {
  const trees = records.filter(record => record.class === 'tree');
  const positive = controls.filter(row => row.expect === 'tree');
  const { matches } = matchOneToOne(positive, trees, radius);
  const matched = new Map(matches.map(({ ri, pi }) => [positive[ri].id, trees[pi]]));
  return controls.map(control => {
    const present = control.expect === 'tree';
    const tree = present ? matched.get(control.id) : trees.find(record =>
      Math.hypot(record.easting - control.easting, record.northing - control.northing) <= radius);
    return { ...control, ok: present === Boolean(tree), treeId: tree?.id ?? null,
      distanceMetres: tree ? Math.hypot(tree.easting - control.easting, tree.northing - control.northing) : null };
  });
}

export function treeLandmarks(root, groundId, publicRoot = 'apps/golf/public') {
  const file = landmarkFile(groundId);
  if (!fs.existsSync(safePath(root, file))) return null;
  const survey = readJson(root, file);
  const { controls, radiusMetres, source } = survey;
  if (survey.schemaVersion !== 1 || survey.groundId !== groundId || !Array.isArray(controls) || !controls.length ||
      !Number.isFinite(radiusMetres) || radiusMetres <= 0 || !source?.path || fileDigest(root, source.path) !== source.sha256)
    throw Error(`${file}: invalid landmark inventory or changed source evidence`);
  if (new Set(controls.map(row => row.id)).size !== controls.length || controls.some(row =>
    typeof row.id !== 'string' || !row.id || !['tree', 'no-tree'].includes(row.expect) ||
    ![row.easting, row.northing].every(Number.isFinite)))
    throw Error(`${file}: each landmark needs a unique ID, measured coordinates and a tree or no-tree decision`);
  const { ground } = loadGround(root, groundId, publicRoot);
  const records = [];
  for (const tile of ground.tiles) {
    const { bounds: b, layers } = tile;
    if (tile.lod !== 0 || !layers.objects || !controls.some(({ easting: e, northing: n }) =>
      e + radiusMetres >= b.minEasting && e - radiusMetres <= b.maxEasting &&
      n + radiusMetres >= b.minNorthing && n - radiusMetres <= b.maxNorthing)) continue;
    const bytes = fs.readFileSync(safePath(root, `${publicRoot}/${layers.objects.url}`));
    records.push(...verifyChunkAsset(layers.objects, bytes).content.records);
  }
  return { file, source, radiusMetres, checks: measureLandmarks(controls, records, radiusMetres) };
}
