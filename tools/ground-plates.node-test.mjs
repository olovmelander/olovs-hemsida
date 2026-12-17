/* No ground plates (the owner, 15 December 2026): every flat piece lying on the ground in a published club model is
   declared in tools/ground-plates.json, a hidden one is really taken out by its ground's loader and painted by the
   course's own ground in every layout, and a kept one is left standing. A new club model, or a re-export that adds or
   renames a ground sheet, fails here until it is declared. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { PLATES, afterHide, declarations, groundPieces, hardGround, materialName, packVectors, paintedShare, survey } from './ground-plates.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rules = declarations(), surveyed = survey({ rules });
const key = piece => `${piece.facilityId}|${piece.material}`;

test('the detector finds the draped sheets and thin slabs it was written for, and nothing standing', () => {
  assert.equal(materialName('VECK MODEL | parking_gravel.001'), 'parking_gravel');
  assert.equal(materialName('ANG MODEL 11 | campus_gravel'), 'campus_gravel');
  assert.equal(materialName('Visby / service-north-small-2026 Visby / stone'), 'stone');
  const veckefjarden = surveyed.find(s => s.groundId === 'veckefjarden');
  const kinds = Object.fromEntries(veckefjarden.pieces.map(piece => [key(piece), piece.kind]));
  assert.equal(kinds['S05|parking_gravel'], 'draped', 'a car park draped over a slope, 1 m from end to end');
  assert.equal(kinds['S03|blue'], 'slab', 'the padel court');
  assert.ok(!Object.keys(kinds).some(k => /^R0[1-9]\|(wall|red|white)/.test(k)), 'walls are not flat');
  for (const { pieces } of surveyed) for (const piece of pieces) assert.ok(piece.area >= PLATES.minimumArea);
});

test('every flat ground piece in every published club model is declared, and every declaration still names one', () => {
  const undeclared = surveyed.flatMap(({ groundId, pieces }) => pieces.filter(piece => !piece.rule)
    .map(piece => `${groundId}: ${piece.facilityId} ${piece.material} (${piece.kind}, ${piece.area} m²)`));
  assert.deepEqual(undeclared, [], 'a club model lays a flat piece on the ground: hide it and let the course\'s ground paint it, or keep it with a reason (tools/ground-plates.json)');
  for (const [groundId, ground] of Object.entries(rules.grounds)) {
    const entry = surveyed.find(s => s.groundId === groundId);
    assert.ok(entry, `${groundId} is declared but has no published club model`);
    for (const rule of ground.pieces) {
      assert.ok(['hidden', 'kept', 'owed'].includes(rule.verdict), `${groundId} ${rule.group}: verdict ${rule.verdict}`);
      assert.ok(rule.reason?.length > 10, `${groundId} ${rule.group} ${rule.material}: give the reason`);
      if (rule.verdict === 'owed') assert.ok(rule.until, `${groundId} ${rule.group}: an owed plate names the step that takes it out`);
      assert.ok(entry.pieces.some(piece => piece.rule === rule), `${groundId} ${rule.group} ${rule.material}: declared, but the model no longer has it`);
    }
    if (ground.pieces.some(rule => rule.verdict === 'hidden')) assert.ok(ground.hide, `${groundId}: hidden pieces need the loader's hide`);
  }
});

test('a hidden piece is taken out by its ground\'s own loader, and a kept one is left standing', async () => {
  for (const { groundId, glb, ground, pieces } of surveyed) {
    if (!ground.hide) continue;
    const left = await afterHide(glb, ground.hide);
    for (const piece of pieces) {
      const drawn = left.has(`${piece.group}|${piece.node}|${piece.material}`);
      if (piece.rule.verdict === 'hidden') assert.ok(!drawn, `${groundId} ${key(piece)}: declared hidden, but ${ground.hide.export} leaves it`);
      else assert.ok(drawn, `${groundId} ${key(piece)}: ${piece.rule.verdict}, but ${ground.hide.export} takes it out`);
    }
  }
});

/* The pack's frame is its ground's: east +x and south +z from the ground's origin. A model in the national grid
   (epsg3006-local-rh2000, east-up-south from its own origin) is carried there by the two origins' difference. */
const publicJson = file => JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/golf/public', file), 'utf8'));
function inPackFrame(groundId, receipt) {
  const frame = typeof receipt.coordinateFrame === 'string' ? { kind: receipt.coordinateFrame } : receipt.coordinateFrame;
  if (frame.kind === 'legacy-local-rh2000') return points => points;
  assert.ok(frame.kind === 'epsg3006-local-rh2000' && frame.axes === 'east-up-south',
    `${groundId}: the paint check reads the model in the pack's own frame; teach it ${frame.kind}`);
  const entry = publicJson('courses/v2-index.json').courses.find(course => course.groundId === groundId);
  const { easting, northing } = publicJson(publicJson(entry.manifest.url).groundManifest.url).frame.origin;
  const dx = frame.originEasting - easting, dz = northing - frame.originNorthing;
  return points => points.map(([x, y, z]) => [x + dx, y, z + dz]);
}

test('the course\'s own ground paints every hidden piece as hard ground, in every layout', async () => {
  for (const { groundId, receipt, pieces } of surveyed) {
    const hidden = pieces.filter(piece => piece.rule?.verdict === 'hidden');
    if (!hidden.length) continue;
    const place = inPackFrame(groundId, receipt);
    for (const slug of receipt.courseSlugs) {
      const isHard = await hardGround(packVectors(slug));
      for (const found of hidden) {
        const piece = { ...found, triangles: found.triangles.map(place) };
        const share = paintedShare(piece, isHard);
        assert.ok(share >= PLATES.paintedShare, `${slug} ${key(piece)}: the ground paints ${(100 * share).toFixed(0)}% of it as hard ground (at least ${100 * PLATES.paintedShare}%)`);
      }
    }
  }
});

test('the detector reads one model the same way twice', () => {
  const { glb } = surveyed.find(s => s.groundId === 'veckefjarden');
  assert.deepEqual(groundPieces(glb).map(key), groundPieces(glb).map(key));
});
