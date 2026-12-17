/* Select visual re-reviews from what changed. A narrowly scoped renderer edit must
   name the exact before/after blobs and a testable property of the drawn vectors.
   Every unclassified shared renderer edit remains eligible across its import graph. */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { courseRevisionParts } from '../../tools/course-source-revision.mjs';
import { sharedLandFiles } from '../../tools/map-land-inputs.mjs';
import { importClosure, safePath, digest } from './io.mjs';
import { identity, readVectors, groundTreeSet, visualPlayerEntry } from './visual-candidate.mjs';

const rangeFile='apps/golf/src/main.js';
const sessionFile='apps/golf/src/shell/cloud.mjs';
// The measured-mat edit and its rollback, including three lines of unchanged context.
// A different edit in the same file adds a hunk and sends the shared renderer for review.
const measuredMatChanges=new Set([
  '39a80b16f172f65b0ebde0927db14d57cbed28223ab921dd35b689d89e6a5fa0',
  '6426f809091f7aa95a935d8bd0cb15db9663e797c8acf1ed3b5dc181622f0e64'
]);
// The reviewed session-body repair and its reverse only interpret Better Auth's response.
// The reference receipt still binds the complete served map player. Any extra hunk is an unknown edit.
const sessionResponseChanges = new Set([
  'efaf72bc7dc043bf96fa708fc3d369f7c10e3d58a24c0979c151f0d49fdf8ae2',
  '1cf173fc2605e8a07aaa6aab7b36ef756782bf035f2d6d99b83dfad1252b4533',
]);
// 782b2bb3 moved Norrfällsviken's range tessellation, unchanged, into the shared subdivide-surface.mjs.
// norrfallsviken-range.test.mjs holds the range to the triangles the function gave before the move, on every
// ring it draws, so this one edit asks for no review of the ground (owner, 13 December 2026). An extra hunk
// in the file is an unknown edit and is the ground's own again.
const sameDrawingChanges = new Map([
  ['apps/golf/src/engine/scenery/norrfallsviken-range.mjs',
    new Set(['d525469748aa5703d7544376665c8378cf830b8ee3d062b0a0c1ea482925df41'])],
]);
export function visualEditDigest(patch){
  const text=patch.replaceAll('\r\n','\n'), start=text.indexOf('@@ ');
  if(start<0)return null;
  return digest(text.slice(start).split('\n').map(line=>line.startsWith('@@ ')?'@@':line).join('\n').trimEnd());
}
export function measuredRange(scenery) {
  const r = scenery?.rangeFacilities;
  return (
    r?.placement === 'mat-centres' ||
    r?.dividers === false ||
    Boolean(r?.authoredPart) ||
    scenery?.mappedFeatures?.some((f) => f.kind === 'range_target_surface' && f.material === 'dark-marker') ||
    false
  );
}
export function rendererAffectsRoute(file, change, getScenery) {
  if (file === sessionFile && sessionResponseChanges.has(change)) return false;
  if (sameDrawingChanges.get(file)?.has(change)) return false;
  return file!==rangeFile || !measuredMatChanges.has(change) || getScenery().some(measuredRange);
}
const PREPARED = ['preparedScatter', 'preparedWater', 'preparedVista', 'preparedTint'];
/* A ground's own content in its player entry: everything but the pictures prepared from it by the shared code. */
const ownPlayerEntry = (meta) => {
  if (!meta) return null;
  const entry = structuredClone(meta);
  /* `preparedWaterUnsupported` holds no picture: the revision of the code that found nothing to prepare */
  for (const key of [...PREPARED, 'preparedWaterUnsupported']) delete entry[key];
  return entry;
};
/* A map-land record without the stamp of the rule text its bake followed, which no player reads. */
const landPictures = (land) => {
  if (!land?.shores) return land ?? null;
  const { rules, ...shores } = land.shores;
  return { ...land, shores };
};
/* A map-buildings record without the list of sources its bake checked, which no player reads: a bake that
   comes to check one more record (tools/ground-plates.json, 17 December) stamps every ground's record anew and
   leaves its file, bytes and buildings as they were. */
const buildingPictures = (record) => {
  if (!record) return record ?? null;
  const { sources, ...pictures } = record;
  return pictures;
};
/* What a map-land record was baked from on its own ground: the ground's tiles, its packs, its frame and dry
   ground. Everything but the pictures and the rule stamp. */
const landSources = (land) => {
  if (!land) return null;
  const { water, forest, shores, ...rest } = land;
  if (!shores) return rest;
  const { picture, lakes, rules, ...from } = shores;
  return { ...rest, shores: from };
};
/**
 * Every ground a change may have altered the look of: its own, or through the code every course runs.
 * `visualChanges` says which of the two.
 */
export function changedVisualGrounds(root, base, current, player, oldPlayer) {
  const { own, shared } = visualChanges(root, base, current, player, oldPlayer);
  return new Set([...own, ...shared]);
}

/**
 * What changed the look of each ground since `base`.
 * - `own`: the ground itself changed. Its course model or review photo, its buildings, its map pictures, or a
 *   module only it runs.
 * - `shared`: only what every course shares changed. Code every course runs, the tree catalogue, and what is
 *   derived from them: a ground's prepared pictures baked again, the stamp on its map record.
 * Owner's decision of 13 December 2026: a ground changed itself is reviewed itself, and a shared change is
 * reviewed on the reference grounds (check-new.mjs), not on all twelve.
 */
export function visualChanges(root, base, current, player, oldPlayer) {
  const git = (args, binary = false) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: binary ? undefined : 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024
    });
  const baseFile = (file) =>
    git(['ls-tree', '--name-only', base, '--', file]).trim() ? JSON.parse(git(['show', base + ':' + file])) : null;
  const read = (file) =>
    fs.existsSync(safePath(root, file)) ? JSON.parse(fs.readFileSync(safePath(root, file))) : null;
  const changes = git(['diff', '--name-only', base, '--']).trim().split(/\r?\n/).filter(Boolean);
  const grounds = new Map(current.courses.map((c) => [c.slug, c.groundId])),
    own = new Set(),
    shared = new Set();
  const bySlug = new Map(oldPlayer.courses.map((c) => [c.slug, c]));
  for (const p of player.courses)
    if (grounds.has(p.slug) && identity(visualPlayerEntry(p)) !== identity(visualPlayerEntry(bySlug.get(p.slug))))
      (identity(ownPlayerEntry(p)) !== identity(ownPlayerEntry(bySlug.get(p.slug))) ? own : shared).add(grounds.get(p.slug));
  for (const ground of new Set(grounds.values())) {
    const config = 'course-workflows/' + ground + '/production.json';
    const photo = read(config)?.review?.acquisition;
    if (
      photo &&
      (changes.includes(photo.path) ||
        (changes.includes(config) && identity(photo) !== identity(baseFile(config)?.review?.acquisition ?? null)))
    )
      own.add(ground);
  }
  const models = 'apps/golf/public/models/';
  const published = 'apps/golf/public/';
  const activeChanges = new Set(changes.filter((p) => p.startsWith(published)).map((p) => p.slice(published.length)));
  function referencesChanged(source) {
    if (!source || typeof source !== 'object') return false;
    if (
      [source.url, source.file, source.packUrl, source.path?.replace(/^apps\/golf\/public\//, '')].some((p) =>
        activeChanges.has(p)
      )
    )
      return true;
    return Object.values(source).some(referencesChanged);
  }
  /* A ground's map pictures baked again from its unchanged sources, because the bake's code every ground runs
     changed, follow from what every course shares, as its prepared pictures do (owner, 13 December 2026). */
  const landBefore = changes.includes(models + 'map-land.json') ? baseFile(models + 'map-land.json') : null,
    landAfter = landBefore && read(models + 'map-land.json');
  const sharedLandRule = landBefore && fs.existsSync(safePath(root, 'tools/bake-map-land.mjs'))
    && sharedLandFiles(root).some((file) => changes.includes(file));
  const landByRule = (g) => Boolean(sharedLandRule && landBefore?.grounds?.[g] && landAfter?.grounds?.[g])
    && identity(landSources(landBefore.grounds[g])) === identity(landSources(landAfter.grounds[g]));
  if (activeChanges.size) {
    const lands = read(models + 'map-land.json'),
      buildings = read(models + 'map-buildings.json'),
      trees = read(models + 'map-trees.json');
    const files = [...activeChanges],
      groundManifests = new Map();
    for (const [slug, ground] of grounds) {
      const inRouting = files.some(
        (p) => p.startsWith('grounds/' + ground + '/') || p.startsWith('courses/' + slug + '/')
      );
      let graphChanged = false,
        preparedChanged = false;
      if (inRouting) {
        const entry = current.courses.find((c) => c.slug === slug),
          publicCourse = entry?.manifest?.url && read(published + entry.manifest.url);
        const groundFile = publicCourse?.groundManifest?.url;
        if (groundFile && !groundManifests.has(groundFile))
          groundManifests.set(groundFile, read(published + groundFile));
        const meta = player.courses.find((c) => c.slug === slug);
        graphChanged = [entry, publicCourse, groundManifests.get(groundFile), ownPlayerEntry(meta)].some(referencesChanged);
        preparedChanged = PREPARED.some((key) => referencesChanged(meta?.[key]));
      }
      const facility = files.some((p) => p.startsWith('models/' + ground + '/'))
        ? read(models + ground + '/facilities-v1.json')
        : null;
      if (
        graphChanged ||
        referencesChanged(facility) ||
        (referencesChanged(lands?.grounds?.[ground]) && !landByRule(ground)) ||
        referencesChanged(buildings?.grounds?.[ground])
      )
        own.add(ground);
      if (preparedChanged || referencesChanged(groundTreeSet(trees, ground))) shared.add(ground);
    }
  }
  for (const file of ['map-buildings.json', 'map-land.json', 'map-trees.json'])
    if (changes.includes(models + file)) {
      const before = baseFile(models + file),
        after = read(models + file);
      const select = (c, g) => (file === 'map-trees.json' ? groundTreeSet(c, g) : (c?.grounds?.[g] ?? null));
      for (const g of new Set(grounds.values())) {
        if (identity(select(before, g)) === identity(select(after, g))) continue;
        /* the tree catalogue is every ground's; a land or buildings record restamped by a bake's edit holds the
           same pictures */
        const derived = file === 'map-trees.json'
          || (file === 'map-land.json' && (landByRule(g)
            || identity(landPictures(select(before, g))) === identity(landPictures(select(after, g)))))
          || (file === 'map-buildings.json'
            && identity(buildingPictures(select(before, g))) === identity(buildingPictures(select(after, g))));
        (derived ? shared : own).add(g);
      }
    }
  for (const g of new Set(grounds.values())) if (changes.includes(models + g + '/facilities-v1.json')) own.add(g);
  const runtime = changes.filter(
    (file) =>
      /\.(?:mjs|js|css)$/.test(file) &&
      !/\.(?:node-)?test\.mjs$/.test(file) &&
      /^(?:apps\/golf\/src\/|packages\/)/.test(file)
  );
  if (!runtime.length) return { own, shared };
  const slugList = [...grounds.keys()],
    parts = courseRevisionParts(root, slugList);
  const map = new Set(importClosure(root, ['apps/golf/src/map/map-session.js']));
  for (const file of runtime) {
    const everyCourse = parts.shared.includes(file) || map.has(file) || file.startsWith('apps/golf/src/styles/');
    // A formerly imported source can be removed from the current graph; the
    // importing file also changes, handling that removal with its own scope.
    if (!everyCourse && !Object.values(parts.own).some((files) => files.includes(file))) continue;
    const change = file === rangeFile || file === sessionFile || sameDrawingChanges.has(file)
      ? visualEditDigest(git(['diff','--no-ext-diff','--unified=3',base,'--',file]))
      : null;
    for (const [slug, ground] of grounds) {
      if (!everyCourse && !parts.own[slug]?.includes(file)) continue;
      if (
        !rendererAffectsRoute(file, change, () => {
          const prev = bySlug.get(slug),
            next = player.courses.find((c) => c.slug === slug);
          const oldPack = prev && git(['show', base + ':apps/golf/public/' + prev.packUrl], true);
          const newPack = next && fs.readFileSync(safePath(root, 'apps/golf/public/' + next.packUrl));
          return [oldPack, newPack].filter(Boolean).map((pack) => readVectors(pack).scenery);
        })
      )
        continue;
      // The measured-mat edit names the grounds it draws on: those are reviewed themselves.
      const named = file === rangeFile && measuredMatChanges.has(change);
      (everyCourse && !named ? shared : own).add(ground);
    }
  }
  return { own, shared };
}
