/* The map and Settings save the same package. Settings only needs the tile
   index and the root's heights to frame every offline view. */
import { verifyChunkAssetWeb } from '../../../../packages/course-v2/runtime/decode-web.mjs';
import { resolveV2AssetUrl } from '../../../../packages/course-v2/runtime/http.mjs';
import { loadMapCourse } from './map-course.mjs';
import { clubRecord } from './map-club-buildings.mjs';
import { courseDownload, downloadCourse, offlineStatus } from './map-field.mjs';
import { decodeTileHeights } from './map-height.mjs';
import { landRecord } from './map-land.mjs';
import { buildTileTree } from './map-lod.mjs';
import { fetchTileBytes } from './map-tiles.mjs';
import { catalogueFor, speciesCount } from './map-trees.mjs';

export function mapDownloadPackage(store, course, { shores = true, clubhouses = true } = {}) {
  const ground = course.ground.groundId;
  const trees = catalogueFor(ground).species.slice(0, speciesCount(course.slug)).flatMap(tree => [tree.colour, tree.normal]);
  const land = landRecord(ground), club = clubhouses && clubRecord(ground);
  const files = [...trees, land?.water, land?.forest, shores && land?.shores?.picture, shores && land?.shores?.lakes, club];
  const base = new URL(import.meta.env.BASE_URL, location.href);
  const extras = files.filter(Boolean).map(({ file, bytes, sha256 }) => ({ bytes, sha256, href: new URL(file, base).href }));
  return courseDownload(store, course, { extras, moduleUrl: import.meta.url });
}

export async function saveOfflineLayout(slug, onProgress) {
  const course = await loadMapCourse(slug, { deferAppearance: true });
  const base = new URL(import.meta.env.BASE_URL, location.href).href;
  const fileUrl = file => resolveV2AssetUrl(file.url, base);
  const { root, nodes } = buildTileTree(course.ground);
  const terrain = root.layers.terrain;
  const { header, payload } = await verifyChunkAssetWeb(terrain, await fetchTileBytes(fileUrl(terrain)));
  root.decoded = decodeTileHeights(payload, header.grid, course.ground.frame.origin.heightRH2000);
  const pack = await mapDownloadPackage({ root, nodes, fileUrl }, course);
  if (await offlineStatus(pack) !== 'ready') await downloadCourse(pack, { onProgress });
}
