/* The trees the live player plants today on the inner frontier, recovered on
   the CPU from the published ground: individual records from the finest
   tiles' object chunks, and the stand trees planV2Vegetation draws from the
   stand fields, using the player planter in survey coordinates. The runtime's
   played-surface predicate (excludeAt) needs the GPK1 classifier and is not
   reproduced: stand trees it would refuse on fairways/greens are still listed
   here, which only matters where a stand cell touches a played surface. */
import fs from 'node:fs';
import path from 'node:path';
import { sha256Bytes, verifyChunkAsset } from '../../packages/course-v2/chunk-node.mjs';
import { decodeStandField } from '../../packages/course-v2/stand-field.mjs';
import { planV2Vegetation } from '../../apps/golf/src/engine/v2-vegetation.mjs';

/** The ground the root serves now, or a named earlier generation (kept on disk for rollback). */
export function publishedGround(ctx, groundManifestUrl = null) {
  const publicDir = ctx.paths.publicDir;
  const rootIndex = JSON.parse(fs.readFileSync(path.join(publicDir, 'courses/v2-index.json'), 'utf8'));
  const entry = rootIndex.courses.find(course => course.groundId === ctx.groundId);
  const courseBytes = fs.readFileSync(path.join(publicDir, entry.manifest.url));
  if (sha256Bytes(courseBytes) !== entry.manifest.sha256) throw Error(`Course manifest digest mismatch: ${entry.manifest.url}`);
  const course = JSON.parse(courseBytes);
  const url = groundManifestUrl || course.groundManifest.url;
  const bytes = fs.readFileSync(path.join(publicDir, url));
  const groundSha256 = sha256Bytes(bytes);
  const expected = url === course.groundManifest.url ? course.groundManifest.sha256 : /-([0-9a-f]{64})\.json$/.exec(url)?.[1];
  if (expected && groundSha256 !== expected) throw Error(`Ground manifest digest mismatch: ${url}`);
  return { publicDir, groundManifestUrl: url, groundSha256, ground: JSON.parse(bytes) };
}

export function publishedPopulation(ctx, { bbox = null, groundManifestUrl: requested = null } = {}) {
  const { publicDir, groundManifestUrl, groundSha256, ground } = publishedGround(ctx, requested);
  const inside = (e, n) => !bbox || (e >= bbox[0] && e < bbox[2] && n >= bbox[1] && n < bbox[3]);
  const records = [];
  const standTrees = [];
  for (const tile of ground.tiles.filter(t => t.lod === 0)) {
    const b = tile.bounds;
    if (bbox && (b.maxEasting <= bbox[0] || b.minEasting >= bbox[2] || b.maxNorthing <= bbox[1] || b.minNorthing >= bbox[3])) continue;
    if (tile.layers.objects) {
      const chunk = verifyChunkAsset(tile.layers.objects, fs.readFileSync(path.join(publicDir, tile.layers.objects.url)));
      for (const record of chunk.content.records) if (record.class === 'tree' && inside(record.easting, record.northing)) records.push({ ...record, tile: tile.id });
    }
    if (tile.layers.stands) {
      const chunk = verifyChunkAsset(tile.layers.stands, fs.readFileSync(path.join(publicDir, tile.layers.stands.url)));
      const field = decodeStandField(chunk.payload, chunk.header.standField);
      const { instances } = planV2Vegetation({ tiles: [{ bounds: b, stands: field }] }, {
        mapper: { toWorld: (easting, northing) => [easting, northing] },
        groundHeightAt: () => 0,
      });
      for (const { x: easting, z: northing, height, radius } of instances) {
        if (inside(easting, northing)) standTrees.push({ easting, northing, objectHeightMetres: height, radiusMetres: radius, tile: tile.id, kind: 'stand' });
      }
    }
  }
  return { groundManifestUrl, groundSha256, records, standTrees };
}
