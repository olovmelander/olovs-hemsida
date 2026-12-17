import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blocks, catalogueTable, groundFacts, merge, pictureList, picturePlan, practiceView, scaffold } from './course-walkthrough.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('a refresh replaces the generated parts and keeps every hand-written line', () => {
  const page = 'intro\n<!-- generated:summary -->\nold\n<!-- /generated:summary -->\nby hand $1 $&\n<!-- generated:holes -->\n<!-- /generated:holes -->\nend\n';
  const next = merge(page, new Map([['summary', 'new $& numbers'], ['holes', 'rows']]));
  assert.equal(next, 'intro\n<!-- generated:summary -->\nnew $& numbers\n<!-- /generated:summary -->\nby hand $1 $&\n<!-- generated:holes -->\nrows\n<!-- /generated:holes -->\nend\n');
  assert.equal(merge(next, new Map([['summary', 'new $& numbers'], ['holes', 'rows']])), next);
  assert.throws(() => merge('no markers', new Map([['summary', 'x']])), /no generated:summary part/);
});

test('a new walkthrough has every generated part and a prompt for each part only a person can write', () => {
  const facts = groundFacts('ribbingsfors'), page = scaffold(facts);
  assert.equal(merge(page, blocks(facts)), page);
  assert.equal(page.match(/_To write:/g).length, 6);
  for (const heading of ['## What is there', '## What is known not to be right', '## Hole by hole', '## How each fault was found', '## Checking it yourself']) assert.ok(page.includes(heading), heading);
  assert.equal(page.match(/^\| \d+ \|/gm).length, 9); // one row a hole
});

test('every walkthrough is current with the records it is written from, and has no prompt left', () => {
  const pages = fs.readdirSync(path.join(ROOT, 'docs/courses')).filter(name => name.endsWith('-walkthrough.md'));
  assert.ok(pages.includes('bro-hof-walkthrough.md'));
  for (const name of pages) {
    const groundId = name.replace(/-walkthrough\.md$/, ''), page = read(`docs/courses/${name}`);
    assert.equal(merge(page, blocks(groundFacts(groundId))), page, `${name} is stale: run node tools/course-walkthrough.mjs --ground ${groundId}`);
    assert.ok(!page.includes('_To write:'), `${name} still has a part to write`);
  }
});

test('a tree sitting describes the trees the published ground holds, never a candidates table', () => {
  const tjusta = groundFacts('tjusta'), bro = groundFacts('bro-hof');
  /* Tjusta's reviewed trees are published since 13 December 2026, on the owner's exception: the gate stays missed.
     The tree check of 13 December drew 19 more and removed 3. */
  assert.equal(tjusta.trees.placed, 14035);
  assert.equal(tjusta.trees.placed, tjusta.trees.population.reviewed);
  assert.equal(tjusta.trees.gate, false);
  assert.equal(tjusta.trees.exception.decidedOn, '2026-12-12');
  assert.match(blocks(tjusta).get('summary'), /14,035 placed one by one/);
  assert.doesNotMatch(blocks(tjusta).get('summary'), /published trees are automatic/);
  assert.equal(bro.trees.placed, 15199);
  assert.equal(bro.trees.population.individualRecords, 17697);
  // 41,730 until 17 December, when the re-traced car parks, yards, water and greens took 225 cells of stand
  assert.equal(bro.trees.population.potentialStandTrees, 41729);
  assert.equal(tjusta.trees.population.scoredBaseline, 'grounds/tjusta/ground-v2-203d3faaff2fa0bca4d1e26393775e1f8042b1ddc1f6fce3a8c87438ebfb8629.json');
  assert.notEqual(tjusta.trees.population.manifest, tjusta.trees.population.scoredBaseline, 'the released ground was reviewed after its round was scored');
  assert.match(tjusta.trees.population.manifest, new RegExp(tjusta.trees.population.sha256));
  assert.ok(tjusta.trees.population.individualRecords > tjusta.trees.population.reviewed);
  assert.ok(tjusta.trees.population.potentialStandTrees > 0);
  assert.match(blocks(bro).get('summary'), /15,199 placed one by one/);
});

test('the status of every ground in pipeline v2 is current', () => {
  const page = read('docs/pipeline-v2.md');
  assert.equal(merge(page, new Map([['catalogue', catalogueTable()]])), page, 'run node tools/course-walkthrough.mjs --catalogue');
});

test('the first pictures show each routing its first tee, last green, water, short holes and what is flagged', () => {
  const facts = groundFacts('bro-hof'), views = pictureList(facts);
  for (const routing of facts.routings) {
    const own = views.filter(view => view.slug === routing.slug);
    assert.ok(own.some(view => view.hole === 1 && view.vy === 'tee') && own.some(view => view.hole === routing.holes.length && view.vy === 'green'));
    assert.ok(own.some(view => /water/.test(view.why)) && own.some(view => /short hole/.test(view.why)));
    for (const hole of routing.holes.filter(h => h.flags.length).slice(0, 4)) assert.ok(own.some(view => view.hole === hole.n && /flagged/.test(view.why)), `hole ${hole.n}`);
  }
  assert.ok(views.some(view => /waste sand/.test(view.why)));
  assert.equal(new Set(views.map(view => `${view.slug}:${view.hole}:${view.vy}`)).size, views.length);
});

test('the first pictures include the practice ground, which no hole\'s view shows', () => {
  const square = (x, z, size) => [[x, z], [x + size, z], [x + size, z + size], [x, z + size]];
  assert.deepEqual(practiceView({ scenery: { range: [square(-300, -500, 200)], practiceGreens: [square(-20, -370, 20), square(40, -340, 15)] } }),
    { ranges: 1, greens: 2, setView: 'V3D.setView(-122, 284, -187, -122, 0, -400)' }, 'above its middle, from the south: north is -z');
  assert.equal(practiceView({ scenery: { range: [], practiceGreens: [] } }), null);
  assert.equal(practiceView({}), null);
  const plan = picturePlan(groundFacts('tjusta'));
  assert.match(plan, /# 5\. The practice ground\./);
  assert.match(plan, /\?bana=tjusta&hal=1 {3}V3D\.setView\(-?\d+, \d+, -?\d+, -?\d+, 0, -?\d+\) {3}\/\/ 1 range, 5 practice greens/);
});

test('Doctor shows the retained decision and remedy only for the exact failed placement benchmark', async () => {
  const { treeFacts } = await import('./course-walkthrough.mjs');
  const { treeFinding } = await import('./course-doctor.mjs');
  /* Round r2 is the one the retained decision of 6 December scored; the active round r3 is released on an exception. */
  const facts = treeFacts('tjusta', undefined, { round: 'r2' });
  const current = treeFinding('tjusta', facts);
  assert.equal(current.level, 'broken');
  assert.match(current.text, /90% precision and 90% recall.*no exception/);
  assert.equal(current.decision.benchmark.sha256, 'e568e64bdf3c2cf8d3904f7f2dc21d02bf427263b609ef3ac9f7b129a014be71');
  assert.match(current.next, /6 of 15 crowns at 3–8 m.*new, geographically disjoint unseen plots/);
  assert.match(current.run, /--stage benchmark --gate$/);
  const uncovered = treeFinding('tjusta', { ...facts, retainedGate: null });
  assert.equal(uncovered.decision, undefined);
  assert.equal(uncovered.next, undefined);
  const released = treeFinding('tjusta', treeFacts('tjusta'));
  assert.equal(released.level, 'known');
  assert.match(released.text, /r3: precision 0\.400, recall 1\.000 on 2 unseen crowns; gate missed; owner exception of 2026-12-12/);
  assert.equal(released.decision, undefined);
});
