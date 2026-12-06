/* Select visual re-reviews from what changed. A narrowly scoped renderer edit must
   name the exact before/after blobs and a testable property of the drawn vectors.
   Every unclassified shared renderer edit remains eligible across its import graph. */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { courseRevisionParts } from '../../tools/course-source-revision.mjs';
import { importClosure, safePath } from './io.mjs';
import { identity, readVectors, groundTreeSet, visualPlayerEntry } from './visual-candidate.mjs';

const rangeEdit = {
  file: 'apps/golf/src/main.js',
  before: '10dfb395a123532487146d0f3658b4d3abc7acbc',
  after: 'ac3067826348863dc86080e8bde632f902c02f9f'
};
export function scopedRangeEdit(file, before, after) {
  return (
    file === rangeEdit.file &&
    ((before === rangeEdit.before && after === rangeEdit.after) ||
      (before === rangeEdit.after && after === rangeEdit.before))
  );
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
export function rendererAffectsRoute(file, before, after, getScenery) {
  return !scopedRangeEdit(file, before, after) || getScenery().some(measuredRange);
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
    const before = git(['ls-tree', base, '--', file]).trim().split(/\s+/)[2],
      after = fs.existsSync(safePath(root, file)) ? git(['hash-object', file]).trim() : null;
    for (const [slug, ground] of grounds) {
      if (!shared && !parts.own[slug]?.includes(file)) continue;
      if (
        !rendererAffectsRoute(file, before, after, () => {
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
