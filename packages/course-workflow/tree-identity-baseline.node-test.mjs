import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { digest } from './io.mjs';
import { pinProduction } from './pin-production.mjs';
import { publishedTreeBaseline, treeIdentityComparison } from './tree-identity-baseline.mjs';
import { assignStableIds } from '../course-v2/vegetation/registry-identity.mjs';

test('inserting an earlier crown preserves existing tree IDs only when the update uses its previous registry', () => {
  const candidates = [0, 10, 20].map(easting => ({ easting, northing: 0 }));
  const first = assignStableIds({ groundId: 'tjusta', candidates });
  const changed = [{ easting: -10, northing: 0 }, ...candidates];
  const initial = assignStableIds({ groundId: 'tjusta', candidates: changed });
  const update = assignStableIds({ groundId: 'tjusta', previous: first.records, candidates: changed });
  assert.equal(treeIdentityComparison(first.records, initial.records).renumbered, 3);
  assert.equal(treeIdentityComparison(first.records, update.records).renumbered, 0);
});

test('pinning a changed model captures the registered ground once and verifies its immutable manifests', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-tree-update-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  function put(file, value) {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const data = JSON.stringify(value);
    fs.writeFileSync(target, data);
    return digest(data);
  }
  const pub = 'apps/golf/public/';
  const ground = { groundId: 'tjusta', tiles: [] }, sha = digest(JSON.stringify(ground));
  const address = 'grounds/tjusta/ground-v2-' + sha + '.json';
  put(pub + address, ground);
  const course = { groundManifest: { url: address, sha256: sha } };
  const courseHash = put(pub + 'courses/control.json', course);
  const index = { courses: [{ groundId: 'tjusta', manifest: { url: 'courses/control.json', sha256: courseHash } }] };
  put(pub + 'courses/v2-index.json', index);
  put('source.json', { changed: true });
  const profile = { groundId: 'tjusta', vegetation: { reviewMode: 'machine-v1' }, courses: [{ model: { path: 'source.json', sha256: '0'.repeat(64) } }] };
  const first = pinProduction(profile, { root });
  assert.equal(first.profile.vegetation.identityBaseline.sha256, sha);
  assert.deepEqual(pinProduction(first.profile, { root }).moved, []);
  // A changed file at the previous generation's immutable URL cannot become a new input.
  put(pub + address, { ...ground, version: 2 });
  assert.throws(() => pinProduction(first.profile, { root }), /immutable tree identity baseline/);
  put(pub + address, ground);
  put(pub + 'courses/control.json', { different: true });
  assert.throws(() => publishedTreeBaseline(root, 'tjusta'), /checksum mismatch/);
});
