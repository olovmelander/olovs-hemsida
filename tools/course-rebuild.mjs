#!/usr/bin/env node
/* A ground's build, in its one right order, from any step to any step.

   node tools/course-rebuild.mjs --ground <id> --dry-run                    the steps and their commands
   node tools/course-rebuild.mjs --ground <id> --from compile --to quality  run a part of it
   node tools/course-rebuild.mjs --ground <id> [--compare <older-photo.tif> --compare-captured <YYYY-MM-DD>]

   card  decisions  trace  decks  sand  sheets  review  layers  compile  facilities  tests  inventory  pin  configure  stages  promote
   register  prune  roofs  map-land  map-buildings  quality  woodland-change  walkthrough  pictures  look  verdict

   Changing one tee deck means re-running most of this, and each step reads what the one before it wrote. At Bro
   Hof the order lived in a shell script outside the repository, and was run six times. Here it is derived from
   the ground's own files (its card, its trace configuration and, once it has one, its production profile), runs
   one process at a time at low priority, writes a log a step, and stops at the first step that fails. A ground
   has the steps it has files for: a new one traces from its card alone, long before it has a profile
   (--to review), and an older one with its own builder has the looks and what follows a republished pack.

   `review` is a gate, not a job: it fails when a ring is new or has moved since it was looked at, or when a
   required first or blind sheet was never reviewed, or when a reviewer's finding is unanswered. `sheets` draws
   the missing evidence for each reviewer. A look holds for a ring until
   the ring moves (ring-review.mjs). Look at the sheets the step before it drew and at the decks
   `decks` named, record the look (packages/course-geo/mapping/ring-review.mjs --record), give the blind sheets
   to a second reviewer, and resume with --from review. `prune` only lists what could go. Nothing here uses the GPU or a browser,
   bakes prepared data or pushes: the first pictures and tools/gpu-pass.mjs come after. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PIXI } from '../packages/course-geo/toolchain/mapping-environment.mjs';
import { facilityCommands } from './facility-pipeline/facility-stage.mjs';
import { looksOwed } from '../packages/course-geo/mapping/ring-review.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOLCHAIN = ['run', '--manifest-path', 'packages/course-geo/toolchain/pixi.toml', '--frozen'];

/** A ground's routings and their build folders: from its production profile, and before it has one from its card. */
export function groundRoutings(groundId, root = ROOT) {
  const read = file => (fs.existsSync(path.join(root, file)) ? JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) : null);
  const profile = read(`course-workflows/${groundId}/production.json`), card = read(`course-workflows/${groundId}/ground.json`);
  if (!profile && !card) throw new Error(`${groundId} has neither a card (course-workflows/${groundId}/ground.json) nor a production profile: write the card first`);
  const routings = profile ? profile.courses.map(c => ({ slug: c.slug, build: path.posix.dirname(c.model.path) })) : card.routings.map(r => ({ slug: r.slug, build: r.build }));
  return { routings, hasProfile: Boolean(profile), hasCard: Boolean(card),
    published: (read('apps/golf/public/courses/v2-index.json')?.courses ?? []).some(c => c.groundId === groundId) };
}

/** The ordered steps for one ground. Steps a ground has no files for are left out: a ground that is new has its
 * card and its decisions before it has a production profile, and its outlines are where most of the work is, so
 * the steps up to the model run from the card alone (at Tjusta they could not, and the tracer was run by hand 35
 * times); an older ground with its own builder has the looks and the steps that follow a republished pack. */
export function rebuildPlan(groundId, { from = null, to = null, compare = [], compareCaptured = null, root = ROOT } = {}) {
  const has = file => fs.existsSync(path.join(root, file));
  const { routings, hasProfile, hasCard, published } = groundRoutings(groundId, root);
  const builds = [...new Set(routings.map(r => r.build))];
  const config = builds.map(b => `${b}/mapping/trace-config.json`).find(has) ?? null;
  // an older ground's configuration points the looks at its exported outlines; it has no decisions to trace
  const traceConfig = config && JSON.parse(fs.readFileSync(path.join(root, config), 'utf8'));
  const traced = traceConfig?.courses.some(course => course.decisions);
  const fairwayOptions = build => {
    const course = traceConfig?.courses.find(c => c.outDir && path.posix.dirname(c.outDir) === build);
    return [...(course?.decisions ? ['--require-measured'] : []), ...(course?.fairwayEdgeEvidence ? ['--evidence', course.fairwayEdgeEvidence] : [])];
  };
  const comparisonArgs = stage => {
    const saved = traceConfig?.reviewComparisons?.[stage];
    if (!compare.length && !saved) return [];
    if (!compare.length && (!saved.rasters?.length || !/^\d{4}-\d{2}-\d{2}$/.test(saved.captured)))
      throw new Error(`${config}: the ${stage} comparison needs dated source rasters`);
    const rasters = compare.length ? compare : saved.rasters;
    const captured = compare.length ? compareCaptured : saved.captured;
    return ['--compare', ...rasters, ...(captured ? ['--compare-captured', captured] : [])];
  };
  // one layer builder for every ground: what a ground brings is its layer decisions, beside its trace configuration
  const layers = config !== null && (has(`${path.posix.dirname(config)}/layer-decisions.json`) || has(`${path.posix.dirname(config)}/crossing-review.json`));
  const node = (...args) => [process.execPath, ...args], python = (...args) => [PIXI, ...TOOLCHAIN.slice(0, 3), '-e', 'mapping', '--frozen', 'python', ...args];
  const toolchainNode = (...args) => [PIXI, ...TOOLCHAIN, 'node', ...args];
  const step = (id, what, commands, extra = {}) => ({ id, what, commands, ...extra });
  const when = (condition, commands) => (condition ? commands : []);
  const plan = [
    // a ground that is not published yet is in few tables, and is not failed for it: its card has to be whole,
    // and the tables it is missing from are listed (ground-card.mjs --apply adds its rows at stage 5)
    step('card', published ? 'every table that names the ground agrees with its card' : 'the card is whole; the tables it is not in yet are listed',
      when(hasCard, [node('packages/course-workflow/ground-card.mjs', '--ground', groundId, ...(published ? ['--check'] : []))])),
    ...(config ? [
      step('decisions', 'the decision files can be traced', when(traced, [node('packages/course-geo/mapping/check-decisions.mjs', '--config', config)])),
      step('trace', 'greens, tees, fairways, bunkers and waste areas from the photo', when(traced, [python('packages/course-geo/mapping/trace-course-surfaces.py', '--config', config, '--cache', `${path.posix.dirname(path.posix.dirname(config))}/cache/mapping`)])),
      step('decks', 'every tee deck against the terrain under it', [node('packages/course-geo/mapping/deck-ground.mjs', '--config', config, '--record')]),
      step('sand', 'the sand on the photo against the model, both ways', [python('packages/course-geo/mapping/audit-sand.py', '--config', config, ...comparisonArgs('sand'))]),
      // which rings are drawn is known only once the trace before it has run, so this step's commands are asked for late
      step('sheets', 'the rings that are new or moved since they were looked at, on the photo, and again blind for a second reviewer',
        () => sheetCommands(builds.filter(b => has(`${b}/mapping/playing-surfaces.geojson`)).map(looksOwed),
          (blind, only) => python('packages/course-geo/mapping/render-ring-sheets.py', '--config', config, ...comparisonArgs('sheets'),
            ...(blind ? ['--blind'] : []), ...(only ? ['--only', only.join(',')] : [])))),
      // the deck record is held to the outlines too: a ring redrawn after `decks` ran is measured again (--from decks)
      step('review', 'the look at every ring is recorded for these outlines, and the decks are measured for them', [...builds.filter(b => has(`${b}/mapping/trace-report.json`) || config).map(b => node('packages/course-geo/mapping/ring-review.mjs', '--build', b)),
        ...builds.map(b => node('packages/course-geo/mapping/green-edge.mjs', '--build', b, '--check')),
        ...builds.map(b => node('packages/course-geo/mapping/fairway-edge.mjs', '--build', b, '--check', ...fairwayOptions(b))),
        node('packages/course-geo/mapping/sand-audit.mjs', '--build', config.split('/')[0]),
        node('packages/course-geo/mapping/deck-ground.mjs', '--config', config, '--check')],
        { gate: 'Inspect the rendered sheets and the flagged decks. Record the first receipt with ring-review.mjs --build <build> '
          + '--record --reviewer "<who, on what>" --looked <receipt.json>. Give the blind sheets and their manifest digest to an independent reviewer '
          + '(.claude/agents/ring-reviewer.md), then import the verdict with --second <verdicts.json>. Answer doubts and cannot-tells with evidence. '
          + 'Record the sand findings with sand-audit.mjs --verdict or --fault, then rerun --from review.' }),
    ] : []),
    ...(layers ? [step('layers', 'photographed crossings, then water, facilities and infrastructure', [
      node('packages/course-geo/mapping/crossing-review.mjs', '--config', config),
      python('packages/course-geo/mapping/build-layers.py', '--config', config)])] : []),
    step('compile', 'each routing\'s course model', builds.filter(b => has(`${b}/mapping/course-input.json`)).flatMap(b => {
      const file = `${b}/mapping/context-config.json`;
      const survey = has(file) && JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')).reviewedRoads;
      const input = `${b}/mapping/course-input.json`;
      const banks = JSON.parse(fs.readFileSync(path.join(root, input), 'utf8')).channelBedSurvey;
      return [...(survey ? [python('packages/course-geo/mapping/prepare-osm-context.py', '--config', file)] : []),
        ...(banks ? [python('packages/course-geo/mapping/verify_channel_beds.py', '--config', input)] : []),
        node('packages/course-geo/mapping/compile-grid-course.mjs', '--config', input)];
    })),
    step('facilities', 'the club campus and measured practice equipment, photographed sides reviewed before publishing',
      facilityCommands(groundId,root), { gate: 'Inspect the private photo/model comparisons and record each photographed side before copying the campus.' }),
    /* every published ground's water, traced again from its photos and its laser, and looked at (5 December 2026). After
       the compile: a body's record is keyed on the ring its builder made, read from the compiled model, and the layers
       cut the water round the outlines, so a trace again of the fairways moved a pond's seed after the water step had
       read the old one, and the pack drew the builder's ring in place of the traced one (Tjusta, 6 December 2026) */
    step('water', 'every water body traced from the photos and the laser, and looked at', when(published, [node('tools/water-trace.mjs', '--ground', groundId),
      node('tools/water-trace.mjs', '--ground', groundId, '--check', '--looked')]),
      { gate: `Look at output/water-trace/${groundId}/sheets and record it (water-trace.mjs --ground ${groundId} --record --reviewer "<who, on what>"), `
        + `give output/water-trace/${groundId}/blind to a second reviewer (.claude/agents/ring-reviewer.md; water-trace.mjs --second), answer each doubt `
        + `(a decision in geo_data/course-v2/${groundId}/water/water-decisions.json and trace again, or --resolve / --fault), emit the packs `
        + "(the builder's emit-pack, or the stages below), then continue with --from water." }),
    /* the rock beside play and its boulders, traced from the same photos and the laser, and looked at (14 December 2026,
       owner: "Rock with boulders"). After the water: the dry ground it reads holds the traced water's margins */
    step('rock', 'the rock beside play and its stones, traced from the photos and the laser, and looked at', when(published, [node('tools/rock-trace.mjs', '--ground', groundId),
      node('tools/rock-trace.mjs', '--ground', groundId, '--check', '--looked')]),
      { gate: `Look at output/rock-trace/${groundId}/sheets and record it (rock-trace.mjs --ground ${groundId} --record --reviewer "<who, on what>"), `
        + `give output/rock-trace/${groundId}/blind to a second reviewer (.claude/agents/ring-reviewer.md; rock-trace.mjs --second), answer each doubt `
        + "(--resolve or --fault), emit the packs (the builder's emit-pack, or the stages below), then continue with --from rock." }),
    /* the hard ground round the club (its yards, car parks, terraces and the ways through them), traced from the same
       photos and the laser and looked at (14 December 2026, owner: "the ground around the clubhouse and parkinglots look
       quite off"). After the rock, which it reads as rock; before the stages, since it is written into the builder models */
    step('hard-ground', 'the yards, car parks and ways round the club, traced from the photos and the laser, looked at and written into the models',
      when(published, [node('tools/hard-ground-trace.mjs', '--ground', groundId),
        node('tools/hard-ground-trace.mjs', '--ground', groundId, '--check', '--looked'),
        node('tools/hard-ground-trace.mjs', '--ground', groundId, '--apply', '--write')]),
      { gate: `Look at output/hard-ground-trace/${groundId}/sheets and record it (hard-ground-trace.mjs --ground ${groundId} --record --reviewer "<who, on what>"), `
        + `give output/hard-ground-trace/${groundId}/blind to a second reviewer (.claude/agents/ring-reviewer.md; hard-ground-trace.mjs --second), answer each doubt `
        + `(a decision in geo_data/course-v2/${groundId}/hard-ground/hard-ground-decisions.json and trace again, or --resolve / --fault), then continue with --from hard-ground.` }),
    step('tests', 'the builds\' own tests', builds.filter(b => has(`${b}/course.node-test.mjs`)).map(b => node('--test', '--test-concurrency=1', `${b}/course.node-test.mjs`))),
    // only a ground compiled here from EPSG:3006 layers has models to inventory this way
    step('inventory', 'the models and checksums in the ground source records', when(builds.some(b => has(b + '/mapping/course-input.json')), [
      toolchainNode('packages/course-geo/inventory-models.mjs', '--ground', groundId),
      node('packages/course-geo/check-manifests.mjs', '--ground', groundId),
    ])),
    step('pin', 'the production profile\'s checksums', when(hasProfile, [node('packages/course-workflow/pin-production.mjs', '--ground', groundId)])),
    step('configure', 'the workflow\'s stage inputs', when(hasProfile, [node('packages/course-workflow/production.mjs', '--ground', groundId, '--configure')])),
    step('stages', 'the six production stages', when(hasProfile, [toolchainNode('packages/course-workflow/cli.mjs', 'run', '--ground', groundId, '--through', 'validate')])),
    step('promote', 'the validated candidate into the published tree', when(hasProfile, [node('packages/course-workflow/promote.mjs', '--ground', groundId)])),
    /* Every table that names a ground, the phone map's frame among them, written from the card and the frontier
       registry: it adds what is missing and changes no row (owner, 27 November: no hand step between a ground
       and its release). */
    step('register', 'every table that names the ground, the phone map\'s frame among them', when(hasCard && hasProfile, [
      node('packages/course-workflow/ground-card.mjs', '--ground', groundId, '--apply'),
      node('tools/sync-course-registries.mjs', '--write'),
      node('packages/course-workflow/ground-card.mjs', '--ground', groundId, '--check'),
      node('tools/sync-course-registries.mjs', '--check'),
    ])),
    step('prune', 'files no published generation names (listed, not removed)', when(hasProfile, [node('packages/course-workflow/promote.mjs', '--ground', groundId, '--prune')])),
    // What follows needs a published ground. A republished pack moves the pin of the measured roof colours; the
    // step refuses when a footprint changed, and the roofs are then measured again (roof-colours.py).
    step('roofs', 'the measured roof colours, pinned to the republished pack', when((hasProfile || published) && has(`apps/golf/src/engine/scenery/${groundId}-roof-colours.json`),
      [node('tools/rebind-roof-colours.mjs', '--ground', groundId, '--slug', routings[0].slug, '--write')])),
    step('map-land', 'the phone map\'s water and forest', when(hasProfile || published, [node('tools/bake-map-land.mjs', '--ground', groundId)])),
    step('map-buildings', 'the phone map\'s copy of the club\'s own buildings', when(hasProfile || published, [node('tools/bake-map-buildings.mjs')])),
    // The correction record reads the current map-buildings campus identity.
    // Rebuilding the campus map after this point would invalidate every measured exclusion.
    // A republished pack moves the record's pinned inputs, and the map then plants without any omission or seat:
    // so it is baked again on every ground that has one, whichever builder made it (Johannesberg's own builder
    // was missed on 14 December, and the map stood a pine through the range shelter's roof).
    step('quality', 'the quality gate, and every pack drawing the traced water, rock and hard ground', when(hasProfile || published, [
      ...when(layers || routings.some(r => has(`apps/golf/public/models/map-tree-placement/${r.slug}.json`)),
        [node('tools/bake-map-tree-placement.mjs', '--ground', groundId)]),
      node('tools/check-course-quality.mjs', '--ground', groundId, '--phase', 'before-bake'),
      node('tools/water-trace.mjs', '--ground', groundId, '--check'),
      node('tools/rock-trace.mjs', '--ground', groundId, '--check'),
      node('tools/hard-ground-trace.mjs', '--ground', groundId, '--check'),
      ...when(config, routings.map(r => node('packages/course-geo/mapping/green-edge.mjs', '--build', r.build,
        '--pack', `apps/golf/public/courses/${r.slug}/pack.bin`, '--check'))),
      ...routings.filter(r => has(`${r.build}/mapping/fairway-edges.json`) || fairwayOptions(r.build).length).map(r => node('packages/course-geo/mapping/fairway-edge-export.mjs',
        '--build', r.build, '--pack', `apps/golf/public/courses/${r.slug}/pack.bin`, '--check', ...fairwayOptions(r.build)))])),
    step('woodland-change', 'possible woodland changes since the latest course photo, for review', when(hasProfile || published,
      [node('tools/tree-pipeline.mjs', '--ground', groundId, '--stage', 'review', '--only', 'woodland-change')]), { advisory: true }),
    step('walkthrough', 'the walkthrough\'s generated parts', when(hasProfile || published, [node('tools/course-walkthrough.mjs', '--ground', groundId), node('tools/course-walkthrough.mjs', '--catalogue')])),
    /* The release: every hole drawn in both modes on the GPU (a build of what is published must be in apps/golf/dist),
       the course-reviewer's blind look, run as its own Claude in a folder outside the repository so no CLAUDE.md or
       memory reaches it, recorded; then each doubt is fixed and drawn again, or answered (visual-review.mjs --resolve
       / --fault), and the verdict step checks that it admits the ground (the owner's decision, 27 November 2026). */
    step('pictures', 'every hole in both modes, for the reviewer (on the GPU; needs a build of what is published)', when(hasProfile, [node('tools/course-review-pictures.mjs', '--ground', groundId)])),
    step('look', 'the course-reviewer\'s blind look at every sheet, recorded', when(hasProfile, [node('tools/course-review-run.mjs', '--ground', groundId, '--record')])),
    step('verdict', 'the baked course and the reviewer\'s verdict admit the ground', when(hasProfile, [
      node('tools/check-course-quality.mjs', '--ground', groundId, '--phase', 'after-bake'),
      node('packages/course-workflow/visual-review.mjs', '--ground', groundId, '--check')])),
  ].filter(s => typeof s.commands === 'function' || s.commands.length);
  const index = (id, fallback) => { if (!id) return fallback; const i = plan.findIndex(s => s.id === id); if (i < 0) throw new Error(`${groundId} has no step ${id} (it has: ${plan.map(s => s.id).join(', ')})`); return i; };
  const first = index(from, 0), last = index(to, plan.length - 1);
  if (last < first) throw new Error(`--to ${to} comes before --from ${from}`);
  return plan.slice(first, last + 1);
}

/** The sheets a ground's looks still owe, as commands: for the first look the rings that are new or moved, and
 * blind for the second reviewer the rings they have not seen (after this trace, that is those too). A ground
 * looked at for the first time gets every sheet; one whose rings all stand as they were looked at gets none.
 * `owed` is ring-review.mjs looksOwed, a build each; `render(blind, ids or null for every ring)` gives a command. */
export function sheetCommands(owed, render) {
  const every = owed.reduce((sum, o) => sum + o.ids.length, 0);
  const first = owed.flatMap(o => o.first);
  const blind = owed.flatMap(o => o.second === null ? o.ids : [...new Set([...o.second, ...o.first])]);
  return [[false, first], [true, blind]].filter(([, ids]) => ids.length).map(([isBlind, ids]) => render(isBlind, ids.length < every ? ids : null));
}

/** A step's commands: most are known when the plan is made, a few only when the step is reached. */
export const commandsOf = step => (typeof step.commands === 'function' ? step.commands() : step.commands);

const shown = command => command.map((part, i) => (i === 0 ? path.basename(part).replace(/\.exe$/, '') : part)).join(' ');

function run(command, log) {
  return new Promise(resolve => {
    const out = fs.createWriteStream(log, { flags: 'a' });
    out.write(`$ ${shown(command)}\n`);
    const child = spawn(command[0], command.slice(1), { cwd: ROOT, env: process.env });
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* the priority is a courtesy */ }
    child.stdout.pipe(out, { end: false });
    child.stderr.pipe(out, { end: false });
    child.on('error', error => out.write(`${error.message}\n`));
    child.on('close', code => out.end(() => resolve(code ?? 1)));
  });
}

async function main() {
  const argv = process.argv.slice(2), flag = name => { const i = argv.indexOf(`--${name}`); return i < 0 ? null : argv[i + 1]; };
  const groundId = flag('ground');
  if (!groundId) throw new Error('usage: course-rebuild.mjs --ground <id> [--from <step>] [--to <step>] [--compare <older-photo.tif> --compare-captured <YYYY-MM-DD>] [--dry-run]');
  const plan = rebuildPlan(groundId, { from: flag('from'), to: flag('to'), compare: flag('compare') ? [flag('compare')] : [], compareCaptured: flag('compare-captured') });
  const { hasProfile, published } = groundRoutings(groundId);
  const without = hasProfile ? null : published
    ? `${groundId} is built by its own older builder: its steps (see its walkthrough) come between \`review\` and \`roofs\`, and are not run here.`
    : `${groundId} has no production profile yet (course-workflows/${groundId}/production.json, stage 5): with it come pin, the six stages, promote and what follows.`;
  if (argv.includes('--dry-run')) {
    if (without) console.log(`${without}\n`);
    for (const step of plan) console.log(`${step.id.padEnd(14)}${step.what}\n${commandsOf(step).map(c => `              ${shown(c)}`).join('\n') || '              (nothing to draw as the ground stands; after a trace, the rings it moved)'}`);
    return;
  }
  const dir = path.join(ROOT, 'output/course-rebuild', `${groundId}-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.mkdirSync(dir, { recursive: true });
  for (const [i, step] of plan.entries()) {
    const log = path.join(dir, `${String(i + 1).padStart(2, '0')}-${step.id}.log`), started = Date.now();
    process.stdout.write(`${step.id.padEnd(14)}`);
    let code = 0;
    for (const command of commandsOf(step)) { code = await run(command, log); if (code) break; }
    const seconds = Math.round((Date.now() - started) / 1000);
    if (step.advisory) {
      const lastLine = fs.readFileSync(log, 'utf8').trim().split(/\r?\n/).at(-1);
      console.log(' ' + (code ? `review unavailable (see ${log})` : lastLine));
      continue;
    }
    console.log(code ? `FAILED (${seconds} s)` : `ok (${seconds} s)`);
    if (code) {
      console.log(fs.readFileSync(log, 'utf8').trim().split('\n').slice(-14).join('\n'));
      if (step.gate) console.log(`\n${step.gate}`);
      console.log(`\nlog: ${path.relative(ROOT, log)}`);
      process.exitCode = 1;
      return;
    }
  }
  console.log(`done: ${plan.map(s => s.id).join(', ')}`);
  if (without) console.log(without);
  if (plan.at(-1).id === 'walkthrough') console.log(`Nothing here used the GPU. Next: the first pictures (node tools/course-walkthrough.mjs --ground ${groundId} --pictures), then the bake (BANVY_GPU=1 node tools/gpu-pass.mjs --only <slugs>; every course if engine code changed).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
