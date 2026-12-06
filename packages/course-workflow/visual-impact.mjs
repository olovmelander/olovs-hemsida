/* Select visual re-reviews from what changed. A narrowly scoped renderer edit must
   name the exact before/after blobs and a testable property of the drawn vectors.
   Every unclassified shared renderer edit remains eligible across its import graph. */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { courseRevisionParts } from '../../tools/course-source-revision.mjs';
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
  return file!==rangeFile || !measuredMatChanges.has(change) || getScenery().some(measuredRange);
}
export function changedVisualGrounds(root, base, current, player, oldPlayer) {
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
    results = new Set();
  const bySlug = new Map(oldPlayer.courses.map((c) => [c.slug, c]));
  for (const p of player.courses)
    if (grounds.has(p.slug) && identity(visualPlayerEntry(p)) !== identity(visualPlayerEntry(bySlug.get(p.slug))))
      results.add(grounds.get(p.slug));
  for (const ground of new Set(grounds.values())) {
    const config = 'course-workflows/' + ground + '/production.json';
    const photo = read(config)?.review?.acquisition;
    if (
      photo &&
      (changes.includes(photo.path) ||
        (changes.includes(config) && identity(photo) !== identity(baseFile(config)?.review?.acquisition ?? null)))
    )
      results.add(ground);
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
      let graphChanged = false;
      if (inRouting) {
        const entry = current.courses.find((c) => c.slug === slug),
          publicCourse = entry?.manifest?.url && read(published + entry.manifest.url);
        const groundFile = publicCourse?.groundManifest?.url;
        if (groundFile && !groundManifests.has(groundFile))
          groundManifests.set(groundFile, read(published + groundFile));
        graphChanged = [
          entry,
          publicCourse,
          groundManifests.get(groundFile),
          player.courses.find((c) => c.slug === slug)
        ].some(referencesChanged);
      }
      const facility = files.some((p) => p.startsWith('models/' + ground + '/'))
        ? read(models + ground + '/facilities-v1.json')
        : null;
      if (
        graphChanged ||
        referencesChanged(facility) ||
        referencesChanged(lands?.grounds?.[ground]) ||
        referencesChanged(buildings?.grounds?.[ground]) ||
        referencesChanged(groundTreeSet(trees, ground))
      )
        results.add(ground);
    }
  }
  for (const file of ['map-buildings.json', 'map-land.json', 'map-trees.json'])
    if (changes.includes(models + file)) {
      const before = baseFile(models + file),
        after = read(models + file);
      const select = (c, g) => (file === 'map-trees.json' ? groundTreeSet(c, g) : (c?.grounds?.[g] ?? null));
      for (const g of new Set(grounds.values()))
        if (identity(select(before, g)) !== identity(select(after, g))) results.add(g);
    }
  for (const g of new Set(grounds.values())) if (changes.includes(models + g + '/facilities-v1.json')) results.add(g);
  const runtime = changes.filter(
    (file) =>
      /\.(?:mjs|js|css)$/.test(file) &&
      !/\.(?:node-)?test\.mjs$/.test(file) &&
      /^(?:apps\/golf\/src\/|packages\/)/.test(file)
  );
  if (!runtime.length) return results;
  const slugList = [...grounds.keys()],
    parts = courseRevisionParts(root, slugList);
  const map = new Set(importClosure(root, ['apps/golf/src/map/map-session.js']));
  for (const file of runtime) {
    const shared = parts.shared.includes(file) || map.has(file) || file.startsWith('apps/golf/src/styles/');
    // A formerly imported source can be removed from the current graph; the
    // importing file also changes, handling that removal with its own scope.
    if (!shared && !Object.values(parts.own).some((files) => files.includes(file))) continue;
    const change = file === rangeFile || file === sessionFile
      ? visualEditDigest(git(['diff','--no-ext-diff','--unified=3',base,'--',file]))
      : null;
    for (const [slug, ground] of grounds) {
      if (!shared && !parts.own[slug]?.includes(file)) continue;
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
      results.add(ground);
    }
  }
  return results;
}
