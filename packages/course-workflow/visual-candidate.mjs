/* The release photographer and the admission gate use the same served inputs and camera plan.
   Private photos and their full-size screenshots stay with the build; the public receipt carries hashes. */
import fs from 'node:fs';
import path from 'node:path';
import { readPack, inflateStream } from '../course-pack/lib.mjs';
import { safePath, importClosure, digest as sha, hashObject as identity } from './io.mjs';
export { sha, identity };
import { loadGround } from './audit.mjs';
import { courseSourceRevisions } from '../../tools/course-source-revision.mjs';
import { hiddenPieces, materialName } from '../../tools/ground-plates.mjs';

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
export function mapRendererRevision(root) {
  const sources = importClosure(root, ['apps/golf/src/map/map-session.js']).filter(
    (f) => !/^apps\/golf\/public\/models\/map-(?:buildings|land|trees)\.json$/.test(f)
  );
  const css = fs
    .readdirSync(path.join(root, 'apps/golf/src/styles'))
    .filter((f) => f.endsWith('.css'))
    .map((f) => 'apps/golf/src/styles/' + f);
  return identity(
    [...new Set([...sources, ...css])]
      .sort()
      .map((file) => [file, sha(fs.readFileSync(safePath(root, file), 'utf8').replaceAll('\r\n', '\n'))])
  );
}
// Prepared identities include the renderer revision used to bake the sidecar. A fresh
// registration of identical bytes can reuse the same pictures when the renderer also matches.
export function visualPlayerEntry(meta) {
  if (!meta) return null;
  const entry = structuredClone(meta);
  function stripIdentity(value) {
    if (!value || typeof value !== 'object') return;
    if (value.sha256 && (value.url || value.file)) delete value.identity;
    else for (const child of Object.values(value)) stripIdentity(child);
  }
  for (const key of ['preparedScatter', 'preparedWater', 'preparedVista', 'preparedTint']) stripIdentity(entry[key]);
  return entry;
}
export const groundTreeSet = (table, ground) =>
  Object.values(table?.catalogues ?? {}).find((e) => e.grounds?.includes(ground)) ??
  table?.catalogues?.realistic ??
  null;
function bounds(rings) {
  const points = rings.flat();
  if (!points.length) return null;
  const min = [0, 1].map((i) => Math.min(...points.map((p) => p[i]))),
    max = [0, 1].map((i) => Math.max(...points.map((p) => p[i])));
  return {
    corners: [
      [min[0], min[1]],
      [min[0], max[1]],
      [max[0], min[1]],
      [max[0], max[1]]
    ],
    at: min.map((n, i) => +(0.5 * (n + max[i])).toFixed(2)),
    span: +Math.max(12, max[0] - min[0], max[1] - min[1]).toFixed(1)
  };
}
export function readVectors(bytes) {
  return JSON.parse(inflateStream(readPack(bytes).sv));
}
/* A facility record that predates measured extents (Johannesberg's and Ängsö's exporters wrote none) takes them
   from its own node in the model: those exporters wrote the course's frame and absolute RH2000 heights into the
   vertices, with no node transforms (the map's building bake holds the same), so the POSITION accessors' min and max
   under the node are its extent. A node that carries a transform is refused rather than measured wrongly. */
/* A node's extent from its positions' declared min and max. `hidden` ("<node>|<material>", tools/ground-plates.mjs
   hiddenPieces) leaves out the flat ground pieces its loader takes out, so the extent is the one the detailed course
   draws: Bro Hof's halfway house stood in its courtyard's stone sheet, which reached 0.3 m lower than its walls. */
export function measuredFacilityBounds(glb, nodeName, hidden = new Set()) {
  if (!glb || glb.readUInt32LE(0) !== 0x46546c67) throw Error('facility model is not a GLB');
  const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
  const start = (gltf.nodes ?? []).findIndex((n) => n.name === nodeName);
  if (start < 0) return null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const visit = (index) => {
    const node = gltf.nodes[index];
    if (node.matrix || node.translation || node.rotation || node.scale)
      throw Error('facility node ' + node.name + ' carries a transform; its extent must be declared');
    for (const primitive of node.mesh === undefined ? [] : gltf.meshes[node.mesh].primitives) {
      if (hidden.has(node.name + '|' + materialName(gltf.materials?.[primitive.material]?.name))) continue;
      const accessor = gltf.accessors[primitive.attributes.POSITION];
      if (!accessor?.min || !accessor?.max) throw Error('facility node ' + node.name + ' has positions without min and max');
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], accessor.min[k]);
        max[k] = Math.max(max[k], accessor.max[k]);
      }
    }
    for (const child of node.children ?? []) visit(child);
  };
  visit(start);
  return Number.isFinite(min[0]) ? { min, max } : null;
}

export const siteViewName = name => String(name).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
/* A small prop a ground stands on its map (Bro Hof's flagpoles, parasols, practice flags, range targets) is seen in
   the pictures of the building or green it stands by, and takes no site picture of its own. */
export const SITE_PROP = /(^|-)(flagpoles?|parasols?|flags|targets)(-|$)/;

export function cameraPlan(ground, routings, facilities, mapBuildings, scenery) {
  const views = [];
  for (const { slug, holes } of routings) {
    for (let n = 1; n <= holes; n++) {
      const id = slug + '-h' + String(n).padStart(2, '0');
      views.push(
        { id, slug, hole: n, kind: 'hole', panels: ['tee', 'top', 'map', 'approach', 'photo'] },
        { id: id + '-approach', slug, hole: n, kind: 'approach', panels: ['approach'], width: 1280, height: 720 }
      );
    }
    for (const kind of ['phone-low', 'phone-low-approach']) views.push({
      id: slug + '-' + kind,
      slug,
      hole: 1,
      kind,
      panels: ['detailed-mobile-emulation'],
      width: 412,
      height: 915
    });
  }
  const slug = routings[0].slug;
  const subjects = [];
  for (const f of facilities) {
    if (SITE_PROP.test(f.id) || !(
      mapBuildings.some((b) => b.id === f.id) ||
      f.sourceBuildingIds?.length ||
      f.id === 'clubhouse-terrace' ||
      f.id === 'castle-terrace'
    ))
      continue;
    const b = f.boundsLocalRh2000;
    if (!b) throw Error('missing measured camera extent for ' + f.id);
    const footprint = [
      [b.min[0], b.min[2]],
      [b.max[0], b.max[2]]
    ];
    subjects.push({ name: f.id, facilityId: f.id, ...bounds([footprint]), modelHeight: b.max[1] - b.min[1],
      targetHeight: b.max[1] - f.groundAnchorRh2000M });
  }
  if (scenery.range?.length) subjects.push({ name: 'range', ...bounds(scenery.range) });
  for (const feature of scenery.mappedFeatures ?? [])
    if (feature.kind === 'practice_green' || feature.kind === 'putting_course') {
      subjects.push({ name: feature.id, ...bounds(feature.rings) });
    }
  if (!subjects.some((s) => s.name === 'range') && scenery.rangeFacilities?.bays?.length)
    subjects.push({ name: 'range', ...bounds([scenery.rangeFacilities.bays]) });
  if (!subjects.some((s) => s.name === 'range') && scenery.practiceGreens?.length)
    subjects.push({ name: 'practice', ...bounds(scenery.practiceGreens) });
  /* A picture's name is lowercase letters, digits and dashes (visual-proof.mjs imageReceipt); a campus may name its
     parts otherwise (Ängsö's B01, S06, B04a), and a name already in that form is kept as it is. */
  for (const { name, ...target } of subjects)
    for (const mode of ['detailed', 'map'])
      views.push({ id: ground + '-site-' + siteViewName(name) + '-' + mode, slug, hole: 1, kind: mode, panels: [mode], ...target });
  const campus = subjects[0];
  if (campus)
    views.push({
      id: ground + '-winter-campus',
      slug,
      hole: 1,
      kind: 'winter-campus',
      panels: ['winter-campus'],
      ...campus
    });
  const controlHole = ground === 'tjusta' ? 13 : ground === 'bro-hof' ? 17 : 1;
  for (const kind of ['winter-crowns', 'winter-play'])
    views.push({ id: ground + '-' + kind, slug, hole: controlHole, kind, panels: [kind] });
  return views;
}
/** Inputs needed before a builder can start the release camera. */
export function reviewPhotoInput(root, ground) {
  const profile = `course-workflows/${ground}/production.json`;
  if (!fs.existsSync(safePath(root, profile))) {
    return { stage: 5, evidence: profile, problem: `Missing ${profile}. Add the ground's production profile with its dated review imagery before drawing release pictures.`,
      run: `node tools/course-rebuild.mjs --ground ${ground} --dry-run` };
  }
  const pinned = read(safePath(root, profile)).review?.acquisition;
  const acquire = 'pixi run --manifest-path packages/course-geo/toolchain/pixi.toml -e mapping python packages/course-geo/intake/acquire-ortho-windows.py --help';
  if (!pinned?.path) {
    return { stage: 1, evidence: profile, problem: `Missing review.acquisition in ${profile}. Select the dated orthophoto windows and record their acquisition path and checksum.`, run: acquire };
  }
  const file = safePath(root, pinned.path);
  if (!fs.existsSync(file)) {
    return { stage: 1, evidence: pinned.path, problem: `Missing pinned orthophoto acquisition ${pinned.path}. Restore the recorded source windows and metadata.`, run: acquire };
  }
  const bytes = fs.readFileSync(file);
  if (sha(bytes) !== pinned.sha256) {
    return { stage: 1, evidence: pinned.path, problem: `Changed orthophoto acquisition ${pinned.path}. Verify the source change before updating its pin in ${profile}.`,
      run: `node packages/course-workflow/pin-production.mjs --ground ${ground} --check` };
  }
  return { pinned, bytes };
}

export function reviewCandidate(root, ground, publicRoot = 'apps/golf/public') {
  const photo = reviewPhotoInput(root, ground);
  if (photo.problem) throw Error(photo.problem + ' ' + photo.run);
  const graph = loadGround(root, ground, publicRoot),
    pub = path.resolve(root, publicRoot);
  const routes = graph.courses
    .map((c) => ({ slug: c.slug, holes: c.holes.length }))
    .sort((a, b) => a.slug.localeCompare(b.slug));
  const cardFile = path.join(root, 'course-workflows', ground, 'ground.json');
  const first = fs.existsSync(cardFile) && read(cardFile).routings[0].slug;
  routes.sort((a, b) => Number(b.slug === first) - Number(a.slug === first));
  const assets = {};
  function bytes(file, wanted) {
    const rel = file.replace(/^\/+/, '');
    if (!rel || rel.split(/[\\/]/).some((s) => s === '..') || path.isAbsolute(rel)) throw Error('unsafe release asset');
    const data = fs.readFileSync(path.join(pub, rel)),
      digest = sha(data);
    if (wanted && wanted !== digest) throw Error('changed release asset ' + rel);
    assets[rel] = digest;
    return data;
  }
  const revisions = courseSourceRevisions(
    root,
    routes.map((r) => r.slug)
  );
  const { pinned, bytes: acquisition } = photo;
  const photoWindows = JSON.parse(acquisition).windows.map((w) => ({
    id: w.id,
    sha256: w.sha256,
    captured: [...new Set(w.sources.map((s) => s.capturedAt?.slice(0, 10)))].sort()
  }));
  const hashes = {},
    packs = {};
  for (const meta of graph.playerEntries) {
    hashes[meta.slug] = identity(visualPlayerEntry(meta));
    packs[meta.slug] = bytes(meta.packUrl, meta.sha256);
  }
  for (const e of graph.entries) bytes(e.manifest.url, e.manifest.sha256);
  for (const c of graph.courses) bytes(c.groundManifest.url, c.groundManifest.sha256);
  // Authored buildings, ordinary ground imagery and all prepared player sidecars can
  // change independently of the routing's pack. Hash the bytes at their catalogue URLs.
  const collect = (record) => {
    if (!record || typeof record !== 'object') return;
    if (record.sha256 && (record.url || record.file)) bytes(record.url || record.file, record.sha256);
    else for (const value of Object.values(record)) collect(value);
  };
  for (const record of graph.playerEntries) collect(record);
  collect(graph.ground);
  for (const course of graph.courses) collect(course.routing);
  const landPath = 'models/map-land.json',
    land = fs.existsSync(path.join(pub, landPath)) ? read(path.join(pub, landPath)).grounds[ground] : null;
  if (land) collect(land);
  const treesPath = 'models/map-trees.json',
    trees = fs.existsSync(path.join(pub, treesPath)) ? groundTreeSet(read(path.join(pub, treesPath)), ground) : null;
  if (trees) collect(trees);
  const mapPath = 'models/map-buildings.json',
    map = fs.existsSync(path.join(pub, mapPath)) ? read(path.join(pub, mapPath)).grounds[ground] : null;
  const mapPayload = map ? JSON.parse(bytes(map.file, map.sha256)) : null;
  const facilityPath = 'models/' + ground + '/facilities-v1.json';
  const facility = fs.existsSync(path.join(pub, facilityPath)) ? JSON.parse(bytes(facilityPath)) : null;
  const facilityModel = facility ? bytes(facility.asset.url, facility.asset.sha256) : null;
  for (const ref of map?.sources ?? [])
    if (ref.path.startsWith('apps/golf/public/')) bytes(ref.path.slice(17), ref.sha256);
  /* A facility with a piece its loader hides is framed and measured as drawn, without that piece. */
  const hidden = facility ? hiddenPieces(ground, path.join(pub, facility.asset.url)) : [];
  const hiddenKeys = new Set(hidden.map((piece) => piece.node + '|' + piece.material));
  const hiddenIn = new Set(hidden.map((piece) => piece.facilityId));
  const views = cameraPlan(
    ground,
    routes,
    (facility?.facilities ?? []).map((f) =>
      !f.nodeName ? f
        : hiddenIn.has(f.id) ? { ...f, boundsLocalRh2000: measuredFacilityBounds(facilityModel, f.nodeName, hiddenKeys) ?? undefined }
          : f.boundsLocalRh2000 ? f : { ...f, boundsLocalRh2000: measuredFacilityBounds(facilityModel, f.nodeName) ?? undefined }),
    mapPayload?.buildings ?? [],
    readVectors(packs[routes[0].slug]).scenery ?? {}
  );
  if (new Set(views.map((v) => v.id)).size !== views.length) throw Error('duplicate release view');
  const indexEntries = Object.fromEntries(graph.entries.map((e) => [e.slug, identity(e)]));
  const cameraTools = [
    'packages/course-workflow/production-mapping.mjs',
    'packages/course-workflow/render-source-overlays.py',
    'tools/course-review-pictures.mjs',
    'packages/course-workflow/site-camera.mjs',
    'tools/course-render-repro.mjs',
    'tools/course-render-coverage.mjs'
  ];
  const cameraSources = Object.fromEntries(
    cameraTools.map((f) => [f, sha(fs.readFileSync(path.join(root, f), 'utf8').replaceAll('\r\n', '\n'))])
  );
  const candidate = {
    ground,
    indexEntries,
    packs: Object.fromEntries(graph.playerEntries.map((e) => [e.slug, e.sha256])),
    groundSha256: graph.courses[0].groundManifest.sha256,
    routes,
    player: hashes,
    revisions,
    mapRevision: mapRendererRevision(root),
    photo: { acquisition: pinned, windows: photoWindows, rendererSha256: cameraSources['packages/course-workflow/render-source-overlays.py'] },
    mapTrees: trees ? identity(trees) : null,
    mapLand: land ? identity(land) : null,
    mapBuilding: map ? identity(map) : null,
    assets,
    viewSpecification: identity({ version: 2, views, cameraSources })
  };
  return { candidate, views };
}
export async function verifyServed(base, expected, buildDir) {
  const fetchBytes = async (file) => {
    const r = await fetch(new URL(file, base));
    if (!r.ok) throw Error('unserved review asset ' + file);
    return Buffer.from(await r.arrayBuffer());
  };
  const player = JSON.parse(await fetchBytes('courses/index.json')).courses;
  const localPlayer = read(path.join(buildDir, 'courses/index.json')).courses;
  for (const { slug } of expected.routes) {
    const live = player.find((c) => c.slug === slug),
      local = localPlayer.find((c) => c.slug === slug);
    if (
      !live ||
      !local ||
      identity(live) !== identity(local) ||
      identity(visualPlayerEntry(live)) !== expected.player[slug]
    )
      throw Error('served routing differs: ' + slug);
  }
  const index = JSON.parse(await fetchBytes('courses/v2-index.json')).courses;
  for (const { slug } of expected.routes)
    if (identity(index.find((e) => e.slug === slug)) !== expected.indexEntries[slug])
      throw Error('served v2 routing differs: ' + slug);
  const proof = await fetchBytes('course-review-build.json'),
    code = JSON.parse(proof);
  if (
    !buildDir ||
    sha(fs.readFileSync(path.join(buildDir, 'course-review-build.json'))) !== sha(proof) ||
    sha(await fetchBytes('index.html')) !== sha(fs.readFileSync(path.join(buildDir, 'index.html')))
  )
    throw Error('served app entry point or bundle manifest differs from the locally built candidate');
  if (
    code.mapRevision !== expected.mapRevision ||
    expected.routes.some(({ slug }) => code.revisions?.[slug] !== expected.revisions[slug])
  )
    throw Error('served renderer revision differs');
  if (!code.modules || Object.keys(code.modules).length < 1) throw Error('no served renderer modules');
  const trees = groundTreeSet(JSON.parse(await fetchBytes('models/map-trees.json')), expected.ground);
  if ((trees ? identity(trees) : null) !== expected.mapTrees) throw Error('served tree atlas differs');
  const land = JSON.parse(await fetchBytes('models/map-land.json')).grounds;
  if ((land[expected.ground] ? identity(land[expected.ground]) : null) !== expected.mapLand)
    throw Error('served map terrain imagery differs');
  const catalog = JSON.parse(await fetchBytes('models/map-buildings.json')).grounds;
  if ((catalog[expected.ground] ? identity(catalog[expected.ground]) : null) !== expected.mapBuilding)
    throw Error('served map campus differs');
  const resources = Object.entries({ ...expected.assets, ...code.modules });
  for (let i = 0; i < resources.length; i += 8) {
    await Promise.all(
      resources.slice(i, i + 8).map(async ([file, digest]) => {
        if (sha(await fetchBytes(file)) !== digest) throw Error('served bytes differ: ' + file);
      })
    );
  }
  return { candidateDigest: identity(expected), rendererBuild: sha(proof), base: new URL(base).href };
}
