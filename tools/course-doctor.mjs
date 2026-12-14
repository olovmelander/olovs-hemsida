#!/usr/bin/env node
/* WHERE DOES A GROUND STAND, AND WHAT IS THE NEXT THING TO DO?

   node tools/course-doctor.mjs --ground <id>        every record of one ground, read once, with what is open
   node tools/course-doctor.mjs                      every ground, one line each
   node tools/course-doctor.mjs --machine            whether this machine can run the pipeline today
   node tools/course-doctor.mjs --private            the private data every ground depends on, which only this machine holds
   node tools/course-doctor.mjs --ground <id> --check   as the first, and fails when something is broken
   node tools/course-doctor.mjs [--ground <id>] --ready sources|outlines|crossings|facilities|trees|map|release|reference [--json]
   node tools/course-doctor.mjs --ground <id> --woodland-review <source polygons> [--public-root <candidate>] [--json]
   node tools/course-doctor.mjs --ground <id> --canopy-development <set> [--public-root <candidate>] [--laser-rasters <directory>] [--json]
   node tools/course-doctor.mjs --ground <id> --tree-corridors [--public-root <candidate>] [--json]
   node tools/course-doctor.mjs --ground <id> --near-tree-review [--public-root <candidate>] [--base <served build>] [--json]

   The pipeline keeps a record for every step (the card, the decisions, the ring review and its second look, the
   deck and sand measurements, the quality gate, the walkthrough, the pins, the release). Each has its own tool and
   its own test, and after a week nobody remembers which to run. This reads them all and sorts what it finds:

     broken   a gate fails: fix it before anything else
     todo     work that needs no owner: a step to run, a record that is missing
     owner    only the owner can move it: a decision, the GPU, a look with their own eyes
     known    a fault that is written down and kept on purpose
     ok       holds

   It starts no browser and no heavy job, and changes nothing. It is the place to begin a sitting. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PIXI, MAPPING_ENVIRONMENT } from '../packages/course-geo/toolchain/mapping-environment.mjs';
import { groundFacts, treeFacts, treePopulationText, blocks, catalogueTable, documentFinding, currentVisualAdmission } from './course-walkthrough.mjs';
import { gpuReferenceFindings, rehearsalReferenceFinding } from './course-reference-execution.mjs';
import { rehearsalPlan } from './course-rehearsal.mjs';
import { readPack, inflateStream } from '../packages/course-pack/lib.mjs';
import { registeredManifestErrors } from '../packages/course-geo/manifest.mjs';
import { groundCardErrors, groundCardPath, registration } from '../packages/course-workflow/ground-card.mjs';
import { decisionErrors, loadDecisionFiles } from '../packages/course-geo/mapping/check-decisions.mjs';
import { reviewErrors as ringReviewErrors } from '../packages/course-geo/mapping/ring-review.mjs';
import { greenEdgeAssessment } from '../packages/course-geo/mapping/green-edge.mjs';
import { landuseIslandErrors } from '../packages/course-geo/mapping/compile-grid-course.mjs';
import { fairwayEdgeAssessment } from '../packages/course-geo/mapping/fairway-edge.mjs';
import { deckGroundErrors } from '../packages/course-geo/mapping/deck-ground.mjs';
import { sandAuditOf } from '../packages/course-geo/mapping/sand-audit.mjs';
import { exportErrors, isExported } from '../packages/course-geo/mapping/export-model-surfaces.mjs';
import { baselineTrees, publishedTreeBaseline, treeIdentityComparison } from '../packages/course-workflow/tree-identity-baseline.mjs';
import { loadGround } from '../packages/course-workflow/audit.mjs';
import { loadGroundConfig } from './tree-pipeline/config.mjs';
import { surveyedPopulationGate } from './tree-pipeline/benchmark.mjs';
import { landmarkFile, treeLandmarks } from './tree-pipeline/landmarks.mjs';
import { heldLandmark, withheldTrees } from './tree-pipeline/withheld.mjs';
import { pinProduction, pinnedFiles } from '../packages/course-workflow/pin-production.mjs';
import { prunePlan } from '../packages/course-workflow/promote.mjs';
import { waterOffTheLine } from './water-line.mjs';
import { nearPlayWaterProblems, readRecord as readTracedWater, readWaterSurvey, waterRecordProblems } from './water-trace.mjs';
import { readRecord as readTracedRock, rockRecordProblems } from './rock-trace.mjs';
import { readRecord as readTracedHardGround, hardGroundProblems } from './hard-ground-trace.mjs';
import { hasModelledBuildings } from './bake-map-buildings.mjs';
import { facilityReadiness } from './facility-pipeline/facility-stage.mjs';
import { reachableInSimulator, shoreRuleHash } from './map-shores-bake.mjs';
import { checkPreparedStartup } from './check-prepared-startup.mjs';
import { courseSourceRevisions } from './course-source-revision.mjs';
import { FIELD_EVIDENCE_DIR, publicCheckFinding } from './course-field-evidence.mjs';
import { MAP_GROUND_FRAMES } from '../apps/golf/src/map/map-frames.mjs';
import { groundCrossings } from '../packages/course-geo/mapping/crossing-review.mjs';
import { checkGroundQuality, preparationForPictures } from './check-course-quality.mjs';
import { MISSING_WATER_PREPARATION } from './course-draw-proof.mjs';
import { groundRoutings } from './course-rebuild.mjs';
import { reviewPhotoInput } from '../packages/course-workflow/visual-candidate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exists = file => fs.existsSync(path.join(ROOT, file));
const json = file => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const LEVELS = ['broken', 'todo', 'owner', 'known', 'ok'];
const megabytes = bytes => `${(bytes / 1048576).toFixed(1)} MB`;

/** Every published ground id, in the catalogue's order. */
export function grounds() {
  return [...new Set(json('apps/golf/public/courses/v2-index.json').courses.map(course => course.groundId))];
}

/** A ground being built (a workflow, not yet in the catalogue): where it stands in the stages, from its own records. */
export function buildingFindings(groundId, { reference = false } = {}) {
  const out = [], say = (level, about, text, run) => out.push({ level, about, text, ...(run ? { run } : {}) });
  const workflow = `course-workflows/${groundId}/workflow.json`;
  if (!exists(workflow)) return [{ level: 'broken', about: 'workflow', text: `no ${workflow}: start with packages/course-workflow/cli.mjs init` }];
  const card = exists(groundCardPath(groundId)) ? json(groundCardPath(groundId)) : null;
  const cardErrors = card ? groundCardErrors(card) : ['no card'];
  say(cardErrors.length ? 'todo' : 'ok', 'card', cardErrors.length ? cardErrors.join('; ') : `whole, ${card.routings.length} routing(s); the tables are filled at stage 5`,
    `node packages/course-workflow/ground-card.mjs --ground ${groundId} --rows`);
  const manifest = `geo_data/course-v2/${groundId}/source-manifest.json`;
  if (!exists(manifest)) say('todo', 'sources', `no ${manifest}`);
  else {
    out.push(...sourceIntegrityFindings(groundId));
    const sources = json(manifest).sources;
    const planned = sources.filter(s => s.lifecycle === 'planned').map(s => s.id);
    say(planned.length ? 'todo' : 'ok', 'sources', planned.length ? `planned, not acquired: ${planned.join(', ')}` : `${sources.length} registered sources with no planned acquisition`,
      'node packages/course-geo/check-manifests.mjs');
  }
  const builds = card ? card.routings.map(r => r.build) : [];
  const config = builds.map(b => `${b}/mapping/trace-config.json`).find(exists);
  if (!config) { say('todo', 'outlines', 'no trace-config.json yet (stage 3)'); return out; }
  if (!builds.some(isExported)) try {
    const { config: cfg, files } = loadDecisionFiles(config);
    const errors = decisionErrors(cfg, files);
    say(errors.length ? 'broken' : 'ok', 'decisions', errors.length ? errors.join('; ') : 'can be traced', `node packages/course-geo/mapping/check-decisions.mjs --config ${config}`);
  } catch (error) { say('broken', 'decisions', error.message); }
  for (const build of [...new Set(builds)]) {
    const routings = card.routings.filter(routing => routing.build === build);
    for (const routing of routings) out.push(...landuseFindings(routing));
    if (!exists(`${build}/mapping/playing-surfaces.geojson`)) { say('todo', 'trace', `${build}: not traced`); continue; }
    for (const routing of routings) {
      out.push(...greenEdgeFindings(routing, greenEdgeAssessment(path.join(ROOT, build)), { packed: false }));
      out.push(...tracedFairwayFindings(routing, { reference }));
    }
    for (const [about, errors, run] of [
      ['ring review', ringReviewErrors(build), `node packages/course-geo/mapping/ring-review.mjs --build ${build}`],
      ['decks', deckGroundErrors(build), `node packages/course-geo/mapping/deck-ground.mjs --config ${config} --record`],
      ['sand', sandAuditOf(build).errors, `node packages/course-geo/mapping/sand-audit.mjs --build ${build}`],
    ]) say(errors.length ? 'todo' : 'ok', about, errors.length ? errors.join('; ') : `${build}: holds`, run);
    say(exists(`${build}/course-model.json`) ? 'ok' : 'todo', 'model', exists(`${build}/course-model.json`) ? `${build}: compiled` : `${build}: not compiled (stage 4)`,
      `node packages/course-geo/mapping/compile-grid-course.mjs --config ${build}/mapping/course-input.json`);
  }
  if (!exists(`course-workflows/${groundId}/production.json`)) say('todo', 'production', 'no production.json yet: stage 5 starts here (pin, the six stages, promote, register)');
  say('owner', 'release', 'not in the catalogue: stages 5 to 9 are still to come (docs/pipeline-v2.md)');
  return out;
}

/** The ground's water bodies near play that stand unlike every accepted pond (two seconds a routing, on the CPU). */
export function waterFindings(facts) {
  const slugs = facts.routings.map(x => x.slug);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-doctor-water-'));
  const file = path.join(folder, 'report.json');
  let report;
  try {
    const run = spawnSync(process.execPath, ['tools/audit-water-levels.mjs', '--course', slugs.join(','), '--json', file], { cwd: ROOT, encoding: 'utf8' });
    if (run.status !== 0 || !fs.existsSync(file)) throw new Error(run.error?.message || run.stderr?.trim().split('\n')[0] || 'no measurement report');
    report = JSON.parse(fs.readFileSync(file, 'utf8'));
    const missing = slugs.filter(slug => !report.some(row => row.slug === slug && Array.isArray(row.bodies)));
    if (missing.length) throw new Error(`no measurements returned for ${missing.join(', ')}`);
  } catch (error) {
    return [{ level: 'todo', about: 'water', text: `unmeasured: ${error.message}`, run: `node tools/audit-water-levels.mjs --course ${slugs.join(',')}` }];
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
  const off = waterOffTheLine(report), counts = report.map(course => `${course.slug}: ${course.bodies.filter(body => !body.sea).length}`);
  return off.length
    ? off.map(body => ({ level: 'todo', about: 'water', text: `water ${body.index} (${body.areaM2} m2, ${body.metresFromHole} m from ${body.slug} hole ${body.hole}) ${body.why}`,
      run: `node tools/audit-water-levels.mjs --course ${body.slug}   (then look at it on the photo and in the app)` }))
    : [{ level: 'ok', about: 'water', text: `lakes and ponds measured by routing (${counts.join(', ')}); those near play stand as the accepted ponds do` }];
}

/** One ground's findings: [{ level, about, text, run? }]. Reading only; `facts` is groundFacts(groundId). `water` also
 * measures the water levels, which the one-line-a-ground list leaves out to stay quick. */
export async function examine(groundId, facts = groundFacts(groundId), { water = false, verifyLand = false, reference = false } = {}) {
  const out = [], say = (level, about, text, run) => out.push({ level, about, text, ...(run ? { run } : {}) });
  const builds = facts.routings.map(x => x.build), home = builds.find(build => exists(`${build}/mapping/trace-config.json`)) ?? null;
  out.push(...sourceIntegrityFindings(groundId), ...sourceFindings(groundId, facts.release.blockers, reference));

  // the card and the tables
  if (!exists(groundCardPath(groundId))) say('todo', 'card', 'no ground card: its facts live only in the tables', `write ${groundCardPath(groundId)} (copy bro-hof's), then node packages/course-workflow/ground-card.mjs --ground ${groundId}`);
  else {
    const card = json(groundCardPath(groundId)), errors = groundCardErrors(card);
    if (errors.length) say('broken', 'card', errors.join('; '));
    else {
      const off = (await registration(card)).filter(row => row.state !== 'agrees');
      if (off.length) say('broken', 'card', `${off.length} tables do not agree with the card: ${off.slice(0, 4).map(row => `${row.slug} ${row.file} (${row.state})`).join('; ')}`, `node packages/course-workflow/ground-card.mjs --ground ${groundId} --rows`);
      else say('ok', 'card', 'every table that names the ground agrees with its card');
    }
  }

  // outlines: decisions, the looks, the measurements
  if (!home) say('known', 'outlines', 'built with its own older builder: no decision files, no ring sheets, no deck or sand measurement');
  else {
    // An older ground's outlines exported for the looks (export-model-surfaces.mjs) are its own builder's, not decisions.
    const exported = isExported(home);
    if (exported) {
      const stale = exportErrors(home);
      say(stale.length ? 'broken' : 'known', 'outlines', stale.length ? stale.join('; ')
        : 'built with its own older builder; its published outlines are exported for the looks (ring sheets, decks, sand)',
      stale.length ? `node packages/course-geo/mapping/export-model-surfaces.mjs --build ${home} --migration <its migration record> --slug <slug>` : undefined);
    } else {
      const { config, files } = loadDecisionFiles(`${home}/mapping/trace-config.json`), errors = decisionErrors(config, files);
      say(errors.length ? 'broken' : 'ok', 'decisions', errors.length ? errors.slice(0, 3).join('; ') : 'the decision files can be traced');
    }
    for (const x of facts.routings) {
      out.push(...landuseFindings(x));
      const greenPack = path.join(ROOT, 'apps/golf/public/courses', x.slug, 'pack.bin');
      out.push(...greenEdgeFindings(x, greenEdgeAssessment(path.join(ROOT, x.build), { pack: greenPack })));
      out.push(...tracedFairwayFindings(x, { reference }));
      const ring = ringReviewErrors(x.build);
      if (ring.length) out.push({ level: 'broken', about: 'ring review', text: ring.join('\n'), routing: x.slug,
        evidence: `${x.build}/mapping/ring-review.json`, run: `node packages/course-geo/mapping/ring-review.mjs --build ${x.build}` });
      else say('ok', 'ring review', `${x.slug}: every ring looked at on ${x.review.reviewedOn}`);
      if (!x.second) say('todo', 'second look', `${x.slug}: nobody but the tracer has looked at its rings`, 'render-ring-sheets.py --blind, the ring-reviewer agent, ring-review.mjs --second');
      else {
        if (x.second.unseen.length) say('todo', 'second look', `${x.slug}: ${x.second.unseen.length} rings moved since the second reviewer looked (${x.second.unseen.slice(0, 6).join(', ')}${x.second.unseen.length > 6 ? ', ...' : ''})`, `node packages/course-geo/mapping/ring-review.mjs --build ${x.build} prints the command that draws them blind`);
        for (const fault of x.second.faults) say('known', 'second look', `${fault.id}: ${fault.fault}`);
      }
      const decks = deckGroundErrors(x.build);
      if (decks.length) say('broken', 'tee decks', decks.join('; '), `node packages/course-geo/mapping/deck-ground.mjs --config ${home}/mapping/trace-config.json --record`);
      else if (x.deckGround.off.length) say('known', 'tee decks', `${x.slug}: ${x.deckGround.off.length} of ${x.deckGround.measured} decks are not on level ground in the terrain (${x.deckGround.off.slice(0, 6).map(d => d.id).join(', ')}${x.deckGround.off.length > 6 ? ', ...' : ''})`);
      else say('ok', 'tee decks', `${x.slug}: all ${x.deckGround.measured} measured decks are on level ground`);
      out.push(...sandAgeFindings(x, facts.sand?.before, home));
    }
    const sand = sandAuditOf(home);
    if (sand.errors.length) say('broken', 'sand', sand.errors.slice(0, 3).join('; '), `audit-sand.py --config ${home}/mapping/trace-config.json, then node packages/course-geo/mapping/sand-audit.mjs --build ${home}`);
    else {
      say('ok', 'sand', `${facts.sand.modelled} bunkers and waste areas measured against the photo; ${facts.sand.areas} bright areas outside the model, each explained`);
      for (const fault of facts.sand.faults) say('known', 'sand', `${fault.id}: ${fault.fault}`);
    }
  }

  if (water) out.push(...waterFindings(facts));

  // the water traced from the photos and the laser (tools/water-trace.mjs, 5 December 2026), on a published ground
  const catalogue = json('apps/golf/public/courses/index.json').courses;
  if (facts.routings.some(x => catalogue.some(course => course.slug === x.slug))) {
    const record = readTracedWater(groundId);
    if (reference) {
      const survey = readWaterSurvey(groundId);
      const run = `node tools/water-trace.mjs --ground ${groundId} --discover --attach (reuse a full trace or run the full water trace first)`;
      if (!record || !survey) say('todo', 'near-play water', 'Not checked: a full water trace and its dated near-play survey are required.', run);
      else {
        const issues = nearPlayWaterProblems(groundId, record, survey);
        if (issues.length) say('broken', 'near-play water', issues.slice(0, 3).join('; '), run);
        else say('ok', 'near-play water', `${survey.measuredM2} m² of play corridors checked across ${survey.years.length} flight years, ${survey.components.length} signals outside mapped water accounted for`);
      }
    }
    if (!record) say('todo', 'traced water', "its water is its builders' outlines: trace every body from the photos and the laser",
      `node tools/water-trace.mjs --ground ${groundId} (no photos on this machine: node --env-file=<checkout>/.env tools/water-photos.mjs --ground ${groundId} first)`);
    else {
      const problems = waterRecordProblems(groundId, { checkSurvey: !reference });
      if (problems.length) say('broken', 'traced water', problems.slice(0, 3).join('; '), `node tools/water-trace.mjs --ground ${groundId} --check (see docs/water-tracing-2026-12-05.md)`);
      else say('ok', 'traced water', `${record.bodies.length} bodies traced and looked at twice, drawn by every layout; ${record.untraced.length} kept as their builder drew them`);
      for (const [id, doubt] of Object.entries(record.second?.doubts ?? {})) if (doubt.fault) say('known', 'traced water', `${id}: ${doubt.fault}`);
    }
    // the rock beside play and its stones (tools/rock-trace.mjs, 14 December 2026)
    const rock = readTracedRock(groundId);
    if (!rock) say('todo', 'traced rock', "its rock is its builders' rings, and no stone stands: trace the rock beside play from the photos and the laser",
      `node tools/rock-trace.mjs --ground ${groundId} (see docs/rock-tracing-2026-12-14.md)`);
    else {
      const problems = rockRecordProblems(groundId);
      if (problems.length) say('broken', 'traced rock', problems.slice(0, 3).join('; '), `node tools/rock-trace.mjs --ground ${groundId} --check (see docs/rock-tracing-2026-12-14.md)`);
      else say('ok', 'traced rock', `${rock.sheets.length} rock sheets looked at twice; ${Object.values(rock.byLayout ?? {})[0]?.stones?.length ?? 0} stones stood by every layout`);
      for (const [id, doubt] of Object.entries(rock.second?.doubts ?? {})) if (doubt.fault) say('known', 'traced rock', `${id}: ${doubt.fault}`);
    }
    // the hard ground round the club (tools/hard-ground-trace.mjs, 14 December 2026)
    const hard = readTracedHardGround(groundId);
    if (!hard) say('todo', 'traced hard ground', "its yards, car parks and the ways round the club are its builder's: trace them from the photos and the laser",
      `node tools/hard-ground-trace.mjs --ground ${groundId} (see docs/hard-ground-tracing-2026-12-14.md)`);
    else {
      const problems = hardGroundProblems(groundId);
      if (problems.length) say('broken', 'traced hard ground', problems.slice(0, 3).join('; '), `node tools/hard-ground-trace.mjs --ground ${groundId} --check (see docs/hard-ground-tracing-2026-12-14.md)`);
      else say('ok', 'traced hard ground', `${hard.sheets.length} sheets looked at twice; ${hard.areas.length} hard areas and ${hard.lots.filter(l => l.found).length} car parks carried by every model and drawn by every pack`);
      for (const [id, doubt] of Object.entries(hard.second?.doubts ?? {})) if (doubt.fault) say('known', 'traced hard ground', `${id}: ${doubt.fault}`);
    }
  }

  // the model against its own checks
  const slugs = (facts.quality.summary?.courses ?? []).map(row => row.slug);
  const preparation = await preparationForPictures({ groundId }, slugs);
  out.push(...preparationFindings(groundId, preparation));
  const owned = preparationDrawErrors(preparation);
  for (const message of facts.quality.errorMessages) {
    if (owned.has(message)) continue;
    const command = `node tools/check-course-quality.mjs --ground ${groundId}`;
    const rerun = message.includes('of its surveyed exposed bed (source ')
      ? `node tools/course-rebuild.mjs --ground ${groundId} --from layers --to compile` : command;
    say('broken', 'quality gate', message, rerun);
  }
  if (!facts.quality.errors) say('ok', 'quality gate', `no errors, ${facts.quality.warnings} warnings`);
  for (const x of facts.routings) {
    if (x.card && x.card.marks - x.card.within) say('known', 'card', `${x.slug}: ${x.card.marks - x.card.within} of ${x.card.marks} tee marks are more than 5 m from their card length (worst ${Math.abs(x.card.worst.metres)} m, hole ${x.card.worst.hole})`);
    if (x.prepared < x.preparedOf && ![...preparation.pending, ...preparation.stale, ...preparation.unvalidated].some(row => row.slug === x.slug)) say('owner', 'prepared data', `${x.slug}: ${x.prepared} of ${x.preparedOf} baked records; the bake is a GPU sitting`, 'BANVY_GPU=1 node tools/gpu-pass.mjs --only ' + x.slug);
    if (!x.posters) say('owner', 'posters', `${x.slug}: no posters; they are taken on the GPU`, 'node tools/make-posters.mjs');
    const tests = `${x.build}/course.node-test.mjs`;
    if (exists(tests) && !json('package.json').scripts.test.includes(tests)) say('broken', 'tests', `${tests} is not in the suite`, 'add it to package.json scripts.test');
  }
  out.push(treeFinding(groundId, facts.trees), ...treeIdentityFindings(groundId), ...treeLandmarkFindings(groundId), ...woodlandPilotFindings(groundId));

  // the walkthrough
  const page = `docs/courses/${groundId}-walkthrough.md`;
  out.push(documentFinding(ROOT, page, () => blocks(facts), 'walkthrough', `node tools/course-walkthrough.mjs --ground ${groundId}`));

  // production: pins, old files, release
  const production = `course-workflows/${groundId}/production.json`;
  if (exists(production)) {
    const { moved, missing } = pinProduction(json(production), { root: ROOT });
    if (moved.length) say('todo', 'production', `${moved.length} pinned inputs changed since they were pinned (${moved.slice(0, 3).map(m => m.path).join(', ')})`, `node packages/course-workflow/pin-production.mjs --ground ${groundId}, then the six stages`);
    else if (!missing.length) say('ok', 'production', 'every pinned input is as pinned');
    if (missing.length) out.push({ level: 'known', about: 'production', blocking: true, status: 'missing-or-stale',
      text: `${missing.length} pinned inputs unavailable here (${missing.slice(0, 3).map(item => item.path).join(', ')}); their bytes were not verified`,
      evidence: production, run: `restore the pinned files listed by node packages/course-workflow/pin-production.mjs --ground ${groundId} --check` });
  }
  try {
    const plan = prunePlan(ROOT, groundId, { publicRoot: 'apps/golf/public' });
    if (plan.orphans.length) say('owner', 'old files', `${plan.orphans.length} built files (${megabytes(plan.bytes ?? 0)}) are named by no published generation`, `node packages/course-workflow/promote.mjs --ground ${groundId} --prune   (lists; --apply removes)`);
  } catch (error) { say('known', 'old files', `not checked: ${error.message}`); }
  /* A course is released on the reviewer's verdict alone (the owner's decision, 27 November 2026): every hole drawn
     in both modes, looked at blind, every doubt answered (packages/course-workflow/visual-review.mjs). */
  out.push(...releaseFindings(groundId, ROOT, facts.release.visual));
  const a = facts.release.acceptance;
  if (a) say('known', 'release', `an earlier owner's acceptance of ${a.acceptedOn}, with ${Object.keys(a.open).length} items open (${Object.keys(a.open).join(', ')})`);
  const review = `course-workflows/${groundId}/review.json`;
  if (facts.release.policy === 'required' && !exists(review)) say('todo', 'full release review', `missing required review at ${review}`);
  else if (facts.release.policy === 'required') {
    const rows = json(review).holes.flatMap(hole => Object.values(hole.categories)), looked = rows.filter(row => row.status !== 'unknown').length;
    if (looked < rows.length) say('todo', 'full release review', `${looked} of ${rows.length} hole-by-hole verdicts of the mandatory review given`, home ? `node tools/course-review-page.mjs --ground ${groundId} --overlays <dir>` : undefined);
  }
  out.push(...mapFindings(groundId, ROOT, { verifyLand }));
  return out.sort((p, q) => LEVELS.indexOf(p.level) - LEVELS.indexOf(q.level));
}

export function sandAgeFindings(routing, before, build) {
  const { slug } = routing, flat = routing.deckGround?.bunkers?.flat ?? [];
  const evidence = `${build}/mapping/sand-audit.json`;
  const findings = [];
  if (!before) findings.push({ level: 'todo', about: 'ground age', routing: slug, evidence,
    text: `${slug}: older-photo sand comparison not run`, run: `python packages/course-geo/mapping/audit-sand.py --config ${build}/mapping/trace-config.json --compare <older-orthophoto> --compare-captured <acquisition-date>` });
  const changed = before?.changed.filter(b => b.slug === slug) ?? [];
  if (flat.length || changed.length) findings.push({ level: 'known', about: 'ground age', routing: slug,
    status: 'needs-data', evidence: `${routing.build}/mapping/deck-ground.json`, observed: { flat, changed },
    text: `${slug}: ${flat.length} without a measured bowl in the terrain${before ? ', ' + changed.length + ' changed since the ' + before.captured + ' photo' : ''}`,
    run: 'compare the marked bunker footprints against a newer dated terrain survey' });
  return findings;
}

function landuseFindings({ build, slug }) {
  const mapping = path.join(build, 'mapping'), config = path.join(mapping, 'course-input.json');
  if (!exists(config)) return [];
  const input = json(config);
  if (!input.context) return [];
  const source = path.normalize(path.join(mapping, input.context)), model = path.join(build, 'course-model.json');
  const finding = { about: 'land-use islands', routing: slug, evidence: source, run: `node packages/course-geo/mapping/compile-grid-course.mjs --config ${config}` };
  if (!exists(source)) return [{ ...finding, level: 'broken', text: `Missing declared land-use source ${source}` }];
  const context = json(source);
  if (!exists(model)) {
    if (!landuseIslandErrors(context, input.frame, [], {}).length) return [];
    return [{ ...finding, level: 'todo', text: `Run the source compiler to check ${model}` }];
  }
  const compiled = json(model);
  const errors = landuseIslandErrors(context, input.frame, compiled.infra?.landuse, compiled.vegetation);
  return errors.map(error => ({ ...finding, level: 'broken', text: `${slug}: ${error}` }));
}

export function greenEdgeFindings(routing, report, { packed = true } = {}) {
  const { build, slug } = routing;
  const common = { about: 'green edges', routing: slug, evidence: build + '/mapping/green-edges.json' };
  const pack = packed ? ` --pack apps/golf/public/courses/${slug}/pack.bin` : '';
  const run = `node packages/course-geo/mapping/green-edge.mjs --build ${build}${pack} --check --json`;
  if (report.status === 'unmeasured') return [{ ...common, level: 'known', blocking: false, text: slug + ' has no independently bracketed green/collar cuts.' }];
  const failures = report.errors.map(text => ({ ...common, run, level: 'broken', status: 'failed', text,
    next: 'Check the acquisition receipt and compare the affected green against the dated putting/collar pair before retracing or re-exporting.' }));
  const traced = report.samples.filter(s => s.mode === 'trace');
  const summary = report.status === 'sampled' ? [{ ...common, run, level: 'ok',
    text: `${slug}: ${traced.length} photographed green/collar stations on ${[...new Set(traced.map(s => s.featureId))].join(', ')} passed. ${report.unmeasured.length} other greens have no measured stations.`,
    observed: report.samples, unmeasuredFeatures: report.unmeasured }] : [];
  return [...failures, ...summary, ...report.limits.map(l => ({ ...common, level: 'known', status: 'needs-data',
    feature: l.featureId, text: `${l.featureId} ${l.arc}: ${l.reason}`, next: l.next, run: l.next }))];
}

function tracedFairwayFindings(routing, options) {
  const report = fairwayEdgeAssessment(path.join(ROOT, routing.build), { requireMeasured: !isExported(routing.build) });
  return fairwayFindings(routing, report, options);
}

export function fairwayFindings(routing, report, { reference = false } = {}) {
  const common = { about: 'fairway edges', routing: routing.slug, evidence: `${routing.build}/mapping/fairway-edges.json`,
    run: `node packages/course-geo/mapping/fairway-edge.mjs --build ${routing.build} --check --require-measured --json` };
  if (report.status === 'unmeasured') return [{ ...common, level: 'todo', text: `${routing.slug}: no independent fairway boundary measurements` }];
  if (report.status === 'no-fairways') return [{ ...common, level: 'ok', text: `${routing.slug}: the traced playing surfaces contain no fairways` }];
  const failed = report.arcs.filter(arc => arc.status === 'failed').map(arc => {
    const feature = report.features.find(f => f.id === arc.featureId);
    const residuals = arc.samples.map(s => s.normalErrorMetres).filter(Number.isFinite);
    const worst = residuals.length ? Math.max(...residuals.map(Math.abs)).toFixed(2) + ' m' : 'no intersection';
    return { ...common, level: 'broken', hole: feature?.hole, feature: arc.featureId,
      expected: `within ${arc.limitMetres} m of the independent reference`, observed: arc.samples,
      text: `${routing.slug} hole ${feature?.hole ?? '?'} ${arc.side} edge of ${arc.featureId}: ${worst} against the photographed cut (limit ${arc.limitMetres} m)` };
  });
  const wrongTurf = (report.turfControls ?? []).filter(c => c.status === 'failed');
  for (const control of wrongTurf) {
    const hole = report.features.find(f => f.id === control.featureId)?.hole;
    const offsets = [];
    if (control.inside && control.insideClearanceMetres <= 0) offsets.push(`the observed approach is ${-control.insideClearanceMetres} m outside`);
    if (control.outside && control.outsideClearanceMetres <= 0) offsets.push(`the observed non-fairway turf is ${-control.outsideClearanceMetres} m inside`);
    failed.push({ ...common, level: 'broken', hole, feature: control.featureId, observed: control,
      expected: 'Keep the photographed approach and exclude the surveyed non-fairway turf.',
      text: `${routing.slug} hole ${hole}: ${offsets.join(' and ')} the fairway. ${control.observation}` });
  }
  const diagnosed = [...report.arcs.filter(a => a.status === 'failed'), ...wrongTurf];
  const structural = report.errors.filter(message => message !== report.coverageProblem && !diagnosed.some(check => message.includes(check.id)));
  if (structural.length) failed.push({ ...common, level: 'broken', text: structural.join('; ') });
  const sampled = new Set(report.arcs.map(arc => arc.featureId));
  const missing = report.features.filter(f => !sampled.has(f.id) && f.coverage !== 'source-limited');
  if (missing.length) failed.push({ ...common, level: 'todo', text: `${missing.length} fairway pieces still need an independent edge measurement or a dated explanation of what obscures the cut`, features: missing.map(f => f.id) });
  for (const piece of report.features.filter(f => f.uncertain?.length)) {
    failed.push({ ...common, level: 'known', status: 'needs-data', feature: piece.id, hole: piece.hole,
      ...(piece.coverage === 'source-limited' ? { blocking: reference, sources: [...new Set(piece.uncertain.flatMap(note => note.sources ?? []))] } : {}),
      text: `${piece.id}: ${piece.uncertain.map(note => note.reason).join('; ')}`, next: piece.uncertain.map(note => note.next).join('; ') });
  }
  if (report.arcs.length && !diagnosed.length && !structural.length) failed.push({ ...common, level: 'ok',
    text: `${report.arcs.length} measured fairway arcs passed at ${report.arcs.reduce((n, arc) => n + arc.samples.length, 0)} stations across ${sampled.size} of ${report.features.length} fairway pieces` });
  return failed;
}

/** Lätt 3D, the phone map, draws what the detailed course draws, from the same records, for a phone (the owner,
 * 27 November 2026: one source, each mode drawn for its device). Its frame of the ground, its pictures of water and
 * forest and campus geometry are each baked from records the pipeline republishes, so each can
 * fall behind them: the rebuild's map-land and map-buildings steps bake them again. */
export function mapFindings(groundId, root = ROOT, { verifyLand = false } = {}) {
  const pub = path.join(root, 'apps/golf/public');
  const records = { 'phone map': 'apps/golf/src/map/map-frames.mjs', 'map pictures': 'apps/golf/public/models/map-land.json', 'map buildings': 'apps/golf/public/models/map-buildings.json' };
  const out = [], say = (level, about, text, run) => out.push({ level, about, text, evidence: records[about], ...(run ? { run } : {}) });
  const read = file => JSON.parse(fs.readFileSync(path.join(pub, file), 'utf8'));
  const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const matches = ref => ref && fs.existsSync(path.join(pub, ref.file)) && sha(path.join(pub, ref.file)) === ref.sha256;
  const entry = read('courses/v2-index.json').courses.find(course => course.groundId === groundId);
  if (!entry) { say('todo', 'phone map', 'the ground is not published yet: the map reads the published ground'); return out; }
  const groundManifest = read(entry.manifest.url).groundManifest, fingerprint = read(groundManifest.url).frame.fingerprint;
  const frame = MAP_GROUND_FRAMES[groundId];
  if (!frame) say('broken', 'phone map', 'no map frame for this ground: Lätt 3D cannot open it', `node tools/course-rebuild.mjs --ground ${groundId} --from register --to register`);
  else if (frame.frameFingerprint !== fingerprint) say('broken', 'phone map', 'its map frame was reviewed against another frame of the ground', 'review the ground in MAP_GROUND_FRAMES (apps/golf/src/map/map-frames.mjs)');
  const land = read('models/map-land.json').grounds?.[groundId];
  if (!land) say('todo', 'map pictures', 'none: the map\'s water and forest stop at the outlines', 'node tools/bake-map-land.mjs');
  else if (land.ground !== fingerprint || land.terrain !== groundManifest.sha256) say('broken', 'map pictures', 'baked from terrain that is no longer the published one', 'node tools/bake-map-land.mjs');
  else {
    const pictures = [land.water, land.forest];
    if (land.shores) pictures.push(land.shores.picture, land.shores.lakes);
    const bad = verifyLand && pictures.find(ref => !matches(ref));
    const layouts = verifyLand ? read('courses/v2-index.json').courses.filter(c => c.groundId === groundId) : [];
    const packs = layouts.length ? read('courses/index.json').courses : [];
    const stale = land.shores && layouts.some(({ slug }) => land.shores.packs?.[slug] !== packs.find(c => c.slug === slug)?.sha256);
    const missingShore = !land.shores && layouts.some(({ slug }) => {
      const pack = packs.find(c => c.slug === slug);
      const vectors = JSON.parse(inflateStream(readPack(fs.readFileSync(path.join(pub, pack.packUrl))).sv));
      return vectors.water?.some(w => reachableInSimulator(w, vectors.infra));
    });
    if (bad || (verifyLand && pictures.some(ref => !ref))) say('broken', 'map pictures', `missing or changed map asset: ${bad?.file ?? 'missing reference'}`, 'node tools/bake-map-land.mjs');
    else if (missingShore) say('broken', 'map pictures', 'the routing pack has inland water with no shore assets', 'node tools/bake-map-land.mjs');
    else if (verifyLand && land.shores && (stale || land.shores.rules !== shoreRuleHash(root))) say('broken', 'map pictures', 'shore records refer to earlier rules or packs', 'node tools/bake-map-land.mjs');
    else say('ok', 'map pictures', verifyLand ? 'map assets match the published hashes and terrain' : 'map frame and source terrain agree');
  }
  const club = read('models/map-buildings.json').grounds?.[groundId];
  if (!club) {
    if (hasModelledBuildings(groundId, root)) say('todo', 'map buildings', 'the club\'s own buildings have no Lätt 3D copy: the map draws their plain footprints', 'node tools/bake-map-buildings.mjs');
    return out;
  }
  const moved = club.sources.filter(source => !fs.existsSync(path.join(root, source.path)) || sha(path.join(root, source.path)) !== source.sha256).map(source => source.path);
  if (moved.length) say('broken', 'map buildings', `the copy is behind ${moved.length} republished source${moved.length === 1 ? '' : 's'} (${moved.slice(0, 2).join(', ')})`, 'node tools/bake-map-buildings.mjs');
  else if (!matches(club)) say('broken', 'map buildings', `${club.file}: missing or changed building payload`, 'node tools/bake-map-buildings.mjs');
  else {
    const actual = read(club.file);
    if (actual.frame !== fingerprint || !Array.isArray(actual.buildings) || actual.buildings.length !== club.buildings) say('broken', 'map buildings', `${club.file}: frame or building count differs from the index`, 'node tools/bake-map-buildings.mjs');
    else say('ok', 'map buildings', `${actual.buildings.length} mapped campus parts match their current models`);
  }
  return out;
}

/** Source-identified individual trees and verified non-tree landmarks in the published registry. */
function treeLandmarkFindings(groundId) {
  const common = { about: 'trees', stage: 7, evidence: landmarkFile(groundId),
    run: exists(`course-workflows/${groundId}/trees.json`) ? `node tools/tree-pipeline.mjs --ground ${groundId} --stage candidates`
      : `node tools/tree-pipeline.mjs --init --ground ${groundId}` };
  try {
    const result = treeLandmarks(ROOT, groundId);
    if (!result) return [];
    const stage = `output/course-workflow/${groundId}`;
    const validation = stage + '/stages/validate/validation.json', receipt = `course-workflows/${groundId}/build-records/validate.json`;
    const index = stage + '/public/courses/v2-index.json';
    const hash = file => createHash('sha256').update(fs.readFileSync(path.join(ROOT, file))).digest('hex');
    let staged;
    if (exists(validation) && exists(receipt) && exists(index) &&
        json(receipt).outputs?.[validation] === hash(validation) && json(validation).candidateFiles?.[index] === hash(index)) {
      staged = new Map(treeLandmarks(ROOT, groundId, stage + '/public').checks.map(row => [row.id, row]));
    }
    const describe = row => row.treeId ? row.treeId + ' at ' + row.distanceMetres.toFixed(2) + ' m' : 'no individual tree within ' + result.radiusMetres + ' m';
    // A roof return the club's model withholds from both players by name is known, not broken (withheld.mjs).
    const withheld = withheldTrees(ROOT, groundId);
    const findings = result.checks.map(row => {
      const candidate = staged?.get(row.id);
      const held = heldLandmark(row, withheld);
      return { ...common, level: row.ok && (!candidate || candidate.ok) ? 'ok' : held && (!candidate || candidate.ok) ? 'known' : 'broken', feature: row.id,
        observed: candidate ? { ...row, staged: candidate } : row,
        expected: row.expect === 'tree' ? 'An individual at the measured crown.' : 'Clear ground at the measured location.',
        text: `${row.id} (E${row.easting}, N${row.northing}). Registered: ${describe(row)}. ` +
          (held ? `Withheld from both players by ${held.facility} (${held.evidence}). ` : '') +
          (candidate ? `Validated candidate: ${describe(candidate)}. ` : '') + `Expected ${row.expect}.` };
    });
    const profile = 'course-workflows/' + groundId + '/production.json';
    const evidence = staged && exists(profile) && json(profile).vegetation?.isolatedCrowns;
    if (evidence) {
      const { courses } = loadGround(ROOT, groundId, stage + '/public');
      const manifest = courses[0].groundManifest.url;
      const finding = { ...common, feature: 'staged-player-population', evidence: evidence.path, observed: { manifest },
        expected: 'At least 90% precision and recall in each player on fresh independent plots.',
        run: `node packages/course-workflow/promote.mjs --ground ${groundId} --dry-run` };
      try {
        if (hash(evidence.path) !== evidence.sha256) throw Error('Surveyed crown evidence changed.');
        const gate = surveyedPopulationGate(loadGroundConfig(ROOT, groundId), manifest, json(evidence.path), courses.map(c => c.slug));
        findings.push({ ...finding, level: 'ok', text: 'Validated candidate passed the independent placement gate in both players.', measured: gate });
      } catch (error) {
        findings.push({ ...finding, level: 'broken', text: error.message, next: 'Resolve errors on calibration plots before freezing a fresh evaluation.' });
      }
    }
    return findings;
  } catch (error) {
    return [{ ...common, level: 'broken', text: error.message }];
  }
}

function woodlandPilotFindings(groundId) {
  if (!exists('course-workflows/' + groundId + '/trees.json')) return [];
  const ctx = loadGroundConfig(ROOT, groundId);
  const file = ctx.reviewFile(ctx.sampleFile('woodland-pilot'));
  if (!fs.existsSync(file)) return [];
  const evidence = ctx.rel(file);
  return [{ about: 'trees', stage: 7, level: 'known', blocking: false, feature: 'woodland-development',
    evidence, text: 'Dated woodland pilot available. Replay both players on the selected ground to inspect canopy, overhangs and open corridors.',
    run: 'node tools/course-doctor.mjs --ground ' + groundId + ' --woodland-review ' + evidence + ' --json' }];
}

function treeIdentityFindings(groundId) {
  const file = 'course-workflows/' + groundId + '/production.json';
  if (!exists(file)) return [];
  const profile = json(file);
  const reference = profile.vegetation?.identityBaseline ?? profile.baselineGround;
  if (profile.vegetation?.reviewMode !== 'machine-v1' || !reference) return [];
  const finding = { about: 'trees', stage: 5, evidence: reference.path,
    run: `node packages/course-workflow/pin-production.mjs --ground ${groundId} --tree-baseline ${reference.sha256}` };
  try {
    const current = publishedTreeBaseline(ROOT, groundId);
    if (!current) return [];
    const old = baselineTrees(ROOT, reference);
    const comparison = treeIdentityComparison(old, current.sha256 === reference.sha256 ? old : baselineTrees(ROOT, current));
    return [{ ...finding, level: comparison.renumbered ? 'broken' : 'ok', observed: comparison,
      expected: 'No existing tree at the same unique coordinates changes ID.',
      text: `${comparison.renumbered} of ${comparison.unchangedLocations} unchanged tree locations received a different ID since ${reference.sha256.slice(0, 12)}.`,
      next: comparison.renumbered ? 'Configure and rebuild from vegetation on the preceding published registry.' : undefined }];
  } catch (error) {
    return [{ ...finding, level: 'broken', text: error.message }];
  }
}

export function treeFinding(groundId, tree) {
  const run = `node tools/tree-pipeline.mjs --ground ${groundId} --stage benchmark --gate`;
  if (!tree) return { level: 'todo', about: 'trees', text: 'automatic trees; no held-out placement benchmark', run: 'see docs/tree-placement-workflow.md (its own sitting)' };
  if (!tree.score) return { level: 'todo', about: 'trees', text: `${tree.round}: missing held-out score in ${tree.benchmark}`, evidence: tree.benchmark, run };
  const { precision, recall, scored } = tree.score;
  const result = `${tree.round}: precision ${precision.toFixed(3)}, recall ${recall.toFixed(3)} on ${scored} unseen crowns`;
  if (tree.gate) return { level: 'ok', about: 'trees', text: `${result}; gate met`, observed: tree.score, evidence: tree.benchmark };
  const inventory = tree.population ? ' ' + treePopulationText(tree.population) : '';
  if (tree.acceptedTrees) return { level: 'known', status: 'historical-acceptance', about: 'trees',
    text: `${result}. Placement gate missed. This exact tree generation has the archived owner publication decision.${inventory}`,
    population: tree.population,
    observed: tree.score, evidence: tree.benchmark, history: { ...tree.history, acceptance: tree.acceptedTrees }, run };
  if (tree.retainedGate) return { level: 'broken', about: 'trees',
    text: `${result}. Placement gate missed. ${tree.retainedGate.decision} Decision of ${tree.retainedGate.decidedOn}.${inventory}`,
    population: tree.population,
    decision: tree.retainedGate, observed: tree.score, expected: 'at least 0.90 precision and recall on the held-out sample',
    history: tree.history, evidence: tree.benchmark, run, after: [`node tools/course-doctor.mjs --ground ${groundId} --near-tree-review`],
    next: tree.retainedGate.next ?? 'Develop a new method on calibration data and score it on a fresh unseen sample.' };
  if (tree.treeCheck) return { level: 'ok', about: 'trees', text: `${result}; the squares missed the gate; released on the tree check of ${tree.treeCheck.checkedOn}: ` +
    `${(100 * tree.treeCheck.measured.drawnThatStand).toFixed(1)}% of the drawn trees stand and ${(100 * tree.treeCheck.measured.standingThatAreDrawn).toFixed(1)}% of the standing trees are drawn`,
    observed: tree.treeCheck.measured, evidence: tree.treeCheck.record, history: tree.history };
  const disposition = tree.exception ? `owner exception of ${tree.exception.decidedOn} (${tree.exception.record})`
    : tree.pending ? 'owner decision pending' : 'no exception pinned to this benchmark';
  return { level: tree.exception ? 'known' : tree.pending ? 'owner' : 'broken', about: 'trees', text: `${result}; gate missed; ${disposition}${!tree.exception && tree.history ? '. Published generation: ' + tree.history.note.split(':')[0] : ''}`,
    observed: tree.score, expected: 'at least 0.90 precision and recall on the held-out sample', history: tree.history, evidence: tree.benchmark, run };
}

export function releaseFindings(groundId, root = ROOT, admission = undefined) {
  const out = [], say = (level, about, text, run) => out.push({ level, about, text, ...(run ? { run } : {}) });
  const pictures = `BANVY_GPU=1 node tools/course-review-pictures.mjs --ground ${groundId}, then node tools/course-review-run.mjs --ground ${groundId} --record`;
  const admitted = admission === undefined ? currentVisualAdmission(root, JSON.parse(fs.readFileSync(path.join(root, `course-workflows/${groundId}/workflow.json`), 'utf8'))) : admission;
  if (!admitted?.ready) {
    const photo = reviewPhotoInput(root, groundId);
    if (photo.problem) out.push({ level: 'todo', about: 'release', stage: photo.stage, text: photo.problem, evidence: photo.evidence, run: photo.run });
  }
  if (!admitted?.review) {
    if (!out.length) say('todo', 'release', "No reviewer's verdict. Draw every native view in both modes and record the independent review.", pictures);
    return out;
  }
  const record=admitted.review;
  const observations=['doubts','cannotTell','carried'].flatMap(group=>Object.entries(record?.[group]??{}));
  if (admitted.ready) {
    const holes=record.capture.candidate.routes.reduce((sum,route)=>sum+route.holes,0);
    say('ok','release',`The blind review of ${record.reviewedOn} covered ${record.looked.length} required views across ${holes} holes. ${observations.length} observations have answers.`);
  } else {
    const stale=admitted.errors.some(error=>/another generation|not drawn|historical visual review|missing required|different camera|stale render comparisons|another served candidate/.test(error));
    say('broken','release',`the reviewer's verdict does not admit it: ${admitted.errors.slice(0,3).join('; ')}${admitted.errors.length>3?` (+${admitted.errors.length-3})`:''}`,
      stale ? `node tools/course-rebuild.mjs --ground ${groundId} --from pictures --to verdict --dry-run` : `node packages/course-workflow/visual-review.mjs --ground ${groundId}   (then --resolve or --fault each doubt, --open each open item)`);
  }
  for(const [key,item] of observations){
    if(!item.fault) continue;
    const id=item.sheet??key, disposition=item.disposition;
    const rejected=admitted.errors?.some(e=>e.startsWith(id+': actionable visual fault'));
    const bounded=!rejected && disposition?.source && disposition?.next;
    if(bounded && disposition.kind==='superseded')continue;
    const needsData=bounded && disposition.kind==='needs-data';
    out.push({level:needsData?'known':'broken',about:'review',feature:id,text:`${id}: ${item.fault}`,
      status:needsData?'needs-data':'unresolved',blocking:!needsData,evidence:`course-workflows/${groundId}/visual-review.json`,
      run:needsData?disposition.next:`reproduce ${id} with tools/course-review-pictures.mjs --ground ${groundId}`});
  }
  return out;
}

/** The private data a ground was built from: raw photos, laser and club material in the caches git ignores. They are
 * on the machine that fetched them and nowhere else, so this is the list to back up. `pinned` counts the inputs
 * whose checksum the production profile records: those can be proven whole after a restore; the rest cannot. */
export function privateData(groundId, root = ROOT) {
  const index = JSON.parse(fs.readFileSync(path.join(root, 'apps/golf/public/courses/index.json'), 'utf8')).courses;
  const slugs = JSON.parse(fs.readFileSync(path.join(root, 'apps/golf/public/courses/v2-index.json'), 'utf8')).courses.filter(course => course.groundId === groundId).map(course => course.slug);
  const builds = [...new Set(index.filter(course => slugs.includes(course.slug)).map(course => course.build))];
  const acquisition = 'packages/course-geo/toolchain/.cache/acquisition';
  const directories = [...builds.map(build => `${build}/cache`),
    ...(fs.existsSync(path.join(root, acquisition)) ? fs.readdirSync(path.join(root, acquisition)).filter(name => name === groundId || name.startsWith(`${groundId}-`)).map(name => `${acquisition}/${name}`) : [])]
    .filter(directory => fs.existsSync(path.join(root, directory)));
  const measure = directory => {
    let files = 0, bytes = 0;
    const walk = at => { for (const entry of fs.readdirSync(at, { withFileTypes: true })) { const next = path.join(at, entry.name); if (entry.isDirectory()) walk(next); else { files += 1; bytes += fs.statSync(next).size; } } };
    walk(path.join(root, directory));
    return { directory, files, bytes };
  };
  const found = directories.map(measure);
  const production = path.join(root, `course-workflows/${groundId}/production.json`);
  const pins = fs.existsSync(production) ? pinnedFiles(JSON.parse(fs.readFileSync(production, 'utf8'))).map(pin => pin.ref).filter(pin => directories.some(directory => pin.path.startsWith(`${directory}/`))) : [];
  return { groundId, directories: found, files: found.reduce((sum, d) => sum + d.files, 0), bytes: found.reduce((sum, d) => sum + d.bytes, 0),
    pinned: pins.length, pinnedHere: pins.filter(pin => fs.existsSync(path.join(root, pin.path))).length };
}

/** Whether this machine can run each part of the pipeline: [{ level, about, text }]. Starts nothing heavy. */
export function machine() {
  const out = [], say = (level, about, text) => out.push({ level, about, text });
  const major = Number(process.versions.node.split('.')[0]);
  say(major >= 22 ? 'ok' : 'broken', 'node', `${process.version}${major >= 22 ? '' : ': 22 or later is needed'}`);
  if (!MAPPING_ENVIRONMENT) say('todo', 'python', 'the Pixi mapping environment is not installed: no tracing, no photo tools');
  else {
    const probe = 'import importlib, json\nout = {}\nfor name in ["numpy", "rasterio", "shapely", "PIL", "scipy.ndimage", "pyproj"]:\n    try:\n        importlib.import_module(name); out[name] = "ok"\n    except Exception as error:\n        out[name] = str(error).splitlines()[0][:120]\nprint(json.dumps(out))';
    const run = spawnSync(PIXI, ['run', '--manifest-path', 'packages/course-geo/toolchain/pixi.toml', '-e', 'mapping', '--frozen', 'python', '-c', probe], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
    let loaded = null;
    try { loaded = JSON.parse(run.stdout.trim().split('\n').at(-1)); } catch { /* the environment did not start */ }
    if (!loaded) say('broken', 'python', `the mapping environment does not start: ${(run.stderr || run.error?.message || '').split('\n')[0].slice(0, 160)}`);
    else {
      const looking = ['numpy', 'rasterio', 'shapely', 'PIL'].filter(name => loaded[name] !== 'ok'), tracing = ['scipy.ndimage', 'pyproj'].filter(name => loaded[name] !== 'ok');
      say(looking.length ? 'broken' : 'ok', 'python: looking', looking.length ? `cannot load ${looking.join(', ')}: no ring sheets, photo windows or sand audit` : 'ring sheets, photo windows and the sand audit can run');
      say(tracing.length ? 'owner' : 'ok', 'python: tracing', tracing.length
        ? `cannot load ${tracing.join(', ')} (${loaded[tracing[0]]}): no tracing, no layers, no photo acquisition on this machine. If the reason is the machine's security policy, it is the owner's to settle; do not work round it.`
        : 'the tracer, the layers and the acquisition can run');
    }
  }
  const blender = [process.env.BLENDER, ...(process.platform === 'win32' && fs.existsSync('C:/Program Files/Blender Foundation')
    ? fs.readdirSync('C:/Program Files/Blender Foundation').sort().reverse().map(dir => `C:/Program Files/Blender Foundation/${dir}/blender.exe`) : []), 'blender'].filter(Boolean)
    .find(candidate => candidate === 'blender' ? spawnSync('blender', ['--version'], { encoding: 'utf8', timeout: 20000 }).status === 0 : fs.existsSync(candidate));
  say(blender ? 'ok' : 'todo', 'blender', blender ? `found (${blender}): campus models and props can be built` : 'not found (set BLENDER): no campus models, no previews');
  const git = (...args) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
  const dirty = git('status', '--porcelain').split('\n').filter(Boolean).length;
  say('ok', 'git', `on ${git('rev-parse', '--abbrev-ref', 'HEAD')}, ${dirty} files changed or new${git('config', 'core.autocrlf') === 'false' ? '' : '; core.autocrlf is not false, so checksums of text files will not hold'}`);
  return out;
}

function print(title, findings) {
  console.log(`\n${title}`);
  for (const finding of findings) {
    console.log(`  ${finding.level.padEnd(7)} ${finding.about.padEnd(18)} ${finding.text}`);
    for (const command of [finding.run, ...(finding.after ?? [])].filter(Boolean)) console.log(' '.repeat(29) + '> ' + command);
  }
}

// Named scopes use the same findings the overview prints. Stage numbers follow docs/pipeline-v2.md.
const stages = {
  workflow: 0, card: 0, sources: 1, outlines: 3, decisions: 3, trace: 3, 'fairway edges': 3, 'green edges': 3, 'land-use islands': 4,
  'ring review': 3, 'second look': 3, 'tee decks': 3, sand: 3, 'ground age': 3,
  water: 4, 'traced water': 4, 'near-play water': 4, crossings: 4, facilities: 4, model: 4, production: 5, 'quality gate': 5, 'draw inputs': 5, tests: 5,
  'phone map': 5, 'map pictures': 5, 'map buildings': 5, 'old files': 5,
  walkthrough: 6, trees: 7, 'prepared data': 8, posters: 8, release: 8, review: 8,
  'full release review': 8, 'GPU boots': 8, 'clean rehearsal': 8, catalogue: 6, field: 9, live: 9,
};
const readyScopes = {
  sources: new Set(['sources']),
  outlines: new Set(['outlines', 'decisions', 'trace', 'fairway edges', 'green edges', 'land-use islands', 'ring review', 'second look', 'tee decks', 'sand', 'ground age']),
  crossings: new Set(['crossings']), map: new Set(['phone map', 'map pictures', 'map buildings', 'draw inputs', 'prepared data']),
  facilities: new Set(['facilities']), trees: new Set(['trees']), release: null, reference: null,
};

function sourceIntegrityFindings(groundId) {
  const evidence = 'geo_data/course-v2/' + groundId + '/source-manifest.json';
  const run = 'node packages/course-geo/check-manifests.mjs --ground ' + groundId;
  try {
    const errors = registeredManifestErrors(json(evidence), {
      groundId, repoRoot: ROOT, catalog: json('geo_data/course-v2/source-catalog.json'),
    });
    if (!errors.length) return [{ about: 'sources', level: 'ok', evidence, text: 'Registered source and artifact checksums agree with the files.' }];
    return errors.map(text => ({ about: 'sources', level: 'broken', evidence, text, run }));
  } catch (error) {
    return [{ about: 'sources', level: 'broken', evidence, text: error.message, run }];
  }
}

function sourceFindings(groundId, blockers, reference) {
  return blockers.map(blocker => ({
    about: 'sources', feature: blocker.id, level: 'known', status: 'needs-data', blocking: reference,
    text: blocker.description, evidence: `geo_data/course-v2/${groundId}/source-manifest.json`, run: blocker.exitGate,
  }));
}

function crossingFindings(groundId, report) {
  const about = 'crossings';
  if (!report) return [{ about, level: 'todo', text: 'No photographed crossing inventory is linked to this builder.',
    evidence: `course-workflows/${groundId}/ground.json`, run: 'Inspect the mapped channels and access paths on the dated photos and record the crossing inventory.' }];
  const evidence = report.evidence, run = `node packages/course-geo/mapping/crossing-review.mjs --config ${path.posix.dirname(evidence)}/trace-config.json`;
  return report.ok
    ? [{ about, level: 'ok', evidence, text: `${report.candidates} intersections reviewed, ${report.inventory} photographed deck${report.inventory === 1 ? '' : 's'} accounted for` }]
    : report.errors.map(text => ({ about, level: 'broken', evidence, text, run }));
}

function preparationDrawErrors({ pending, unvalidated, stale }) {
  const absent = [...pending, ...unvalidated].map(({ slug }) => slug + ': ' + MISSING_WATER_PREPARATION);
  return new Set([...absent, ...stale.filter(row => row.drawError).map(row => row.slug + ': ' + row.drawError)]);
}

export function preparationFindings(groundId, { pending, stale, unvalidated }, root = ROOT) {
  const findings = unvalidated.filter(row => !row.releasedInputs).map(({ slug, message }) => ({
    about: 'draw inputs', stage: 5, level: 'broken', text: message, evidence: `apps/golf/public/courses/${slug}/pack.bin`,
    run: `node tools/course-rebuild.mjs --ground ${groundId} --from configure --to promote`,
  }));
  const restore = [...stale, ...unvalidated.filter(row => row.releasedInputs)];
  if (!pending.length && !restore.length) return findings;
  const names = [...pending, ...restore].map(row => row.slug);
  const bake = 'node tools/gpu-pass.mjs --only ' + names.join(',');
  const verify = `node tools/check-course-quality.mjs --ground ${groundId} --phase after-bake`;
  const messages = [...pending.map(row => row.slug + ': ' + MISSING_WATER_PREPARATION + ' for validated pack ' + row.packSha256.slice(0, 12)),
    ...restore.map(row => row.message)];
  const action = { about: 'prepared data', stage: 8, level: 'broken', evidence: 'apps/golf/public/courses/index.json' };
  let steps = [bake, verify];
  let instruction = 'Run the GPU pass with BANVY_GPU=1 for the affected courses, then verify the exact baked products.';
  if (pending.length) {
    const photo = reviewPhotoInput(root, groundId);
    if (photo.problem) findings.push({ about: 'draw inputs', stage: photo.stage, level: 'todo', text: photo.problem, evidence: photo.evidence, run: photo.run });
    else {
      steps = [`node tools/course-review-pictures.mjs --ground ${groundId}`, ...steps];
      instruction = 'Take the first pictures. ' + instruction;
    }
  }
  findings.push({ ...action, text: messages.join('. ') + '. ' + instruction, run: steps[0], after: steps.slice(1) });
  return findings;
}

function drawFindings(groundId, summary) {
  const about = 'draw inputs', run = `node tools/check-course-quality.mjs --ground ${groundId}`;
  return (summary?.courses ?? []).flatMap(({ slug, drawProof: proof }) => {
    const evidence = `apps/golf/public/courses/${slug}/pack.bin`;
    if (!proof) return [{ about, level: 'todo', text: `${slug}: the source-to-draw comparison is missing for this builder`, evidence, run }];
    const errors = proof.errors.filter(text => text !== MISSING_WATER_PREPARATION && text !== proof.water?.preparationIssue);
    if (!errors.length && proof.errors.length) return [];
    return errors.length ? errors.map(text => ({ about, level: 'broken', text: `${slug}: ${text}`, evidence, run }))
      : [{ about, level: 'ok', text: `${slug}: ${proof.records} geometry records, ${proof.islands} island cutouts and ${proof.trees.mapCount} near-play trees agree${proof.channels ? ` · ${proof.channels.checked.length} surveyed channel reaches checked in both players` : ''}`, evidence, run }];
  });
}

function readinessFinding(groundId, finding) {
  const { level, about } = finding;
  const status = finding.status ?? { ok: 'passed', broken: 'failed', todo: 'missing-or-stale', known: 'recorded', owner: 'owner-decision' }[level];
  const blocking = finding.blocking ?? (level === 'broken' || level === 'todo' || level === 'owner' && about !== 'old files');
  return { groundId, stage: stages[about] ?? 0, ...finding, status, blocking };
}

/** Structured diagnostics leave all plotting, GPU work, publication and owner decisions to their producing steps. */
export async function inspectReadiness(groundId, scope, { published = grounds().includes(groundId), evidenceDir = FIELD_EVIDENCE_DIR, privateRoot, catalogue = catalogueTable } = {}) {
  if (!Object.hasOwn(readyScopes, scope)) throw new Error(`unknown readiness scope ${scope}; use ${Object.keys(readyScopes).join(', ')}`);
  const reference = scope === 'reference';
  const reviewingRelease = scope === 'release' || reference;
  let findings = [], candidate = null;
  try {
    if (scope === 'sources') {
      findings = sourceIntegrityFindings(groundId);
    } else if (scope === 'crossings') {
      const { routings } = groundRoutings(groundId);
      if (published) {
        const route = json('apps/golf/public/courses/v2-index.json').courses.find(c => c.groundId === groundId);
        candidate = json('apps/golf/public/' + route.manifest.url).groundManifest.sha256;
      }
      findings = crossingFindings(groundId, groundCrossings(routings.map(r => r.build))?.report);
    } else if (!published) {
      findings = buildingFindings(groundId, { reference });
      if (reviewingRelease) {
        const manifest = `geo_data/course-v2/${groundId}/source-manifest.json`;
        if (exists(manifest)) findings.push(...sourceFindings(groundId, (json(manifest).blockers ?? []).filter(b => b.severity === 'release-blocking'), reference));
        findings.push({ about: 'release', level: 'todo', text: 'No published candidate to verify against the served assets, blind review and public journeys.',
          run: `node tools/course-rebuild.mjs --ground ${groundId} --dry-run` });
      }
    } else if (['map', 'trees', 'facilities'].includes(scope)) {
      const route = json('apps/golf/public/courses/v2-index.json').courses.find(c => c.groundId === groundId);
      candidate = json('apps/golf/public/' + route.manifest.url).groundManifest.sha256;
      if (scope === 'map') findings = mapFindings(groundId, ROOT, { verifyLand: true });
      if (scope === 'trees') findings = [treeFinding(groundId, treeFacts(groundId)), ...treeIdentityFindings(groundId), ...treeLandmarkFindings(groundId), ...woodlandPilotFindings(groundId)];
      if (scope === 'map') {
        const { summary } = checkGroundQuality({ groundId });
        const preparation = await preparationForPictures({ groundId }, (summary?.courses ?? []).map(row => row.slug));
        findings.push(...drawFindings(groundId, summary), ...preparationFindings(groundId, preparation));
      }
    } else {
      const facts = groundFacts(groundId);
      candidate = facts.generation;
      findings = await examine(groundId, facts, { water: reviewingRelease, verifyLand: reviewingRelease, reference });
      if (scope === 'outlines' && !facts.routings.some(r => r.review))
        findings.push({ about: 'ring review', level: 'todo', text: 'no current review of the published outlines', run: `node tools/course-rebuild.mjs --ground ${groundId} --dry-run` });
      if (reviewingRelease) {
        findings.push(...crossingFindings(groundId, facts.quality.summary?.crossings), ...drawFindings(groundId, facts.quality.summary));
        const slugs = facts.routings.map(r => r.slug);
        const revisions = courseSourceRevisions(ROOT, slugs);
        if (reference) {
          findings.push(...await gpuReferenceFindings(ROOT, slugs, revisions));
          findings.push(await rehearsalReferenceFinding(ROOT, groundId, rehearsalPlan().map(step => step.id), slugs));
          findings.push(documentFinding(ROOT, 'docs/pipeline-v2.md', () => new Map([['catalogue', catalogue()]]), 'catalogue',
            'node tools/course-walkthrough.mjs --catalogue'));
        }
        try {
          await checkPreparedStartup(path.join(ROOT, 'apps/golf/public'), revisions, slugs);
          findings.push({ about: 'prepared data', level: 'ok', text: `verified prepared assets for ${slugs.join(', ')}` });
        } catch (error) {
          findings.push({ about: 'prepared data', level: 'broken', text: error.message, run: `node tools/gpu-pass.mjs --only ${slugs.join(',')}`, after: [`node tools/check-course-quality.mjs --ground ${groundId} --phase after-bake`] });
        }
        for (const slug of slugs) findings.push(await publicCheckFinding({ dir: evidenceDir, kind: 'field', slugs: [slug], groundId, revisions }));
        findings.push(await publicCheckFinding({ dir: evidenceDir, kind: 'live', slugs, groundId, revisions }));
      }
    }
    if (scope === 'facilities' || reviewingRelease) {
      const report = facilityReadiness(groundId, { privateRoot });
      for (const f of report.findings) findings.push({ ...f, evidence: f.source ?? `course-workflows/${groundId}/ground.json`,
        ...(f.level === 'known' ? { status: 'needs-data', blocking: reference } : {}) });
    }
    if (readyScopes[scope]) findings = findings.filter(f => readyScopes[scope].has(f.about) || f.about === 'workflow');
    if (!findings.length) findings.push({ about: 'workflow', level: 'todo', text: `no ${scope} evidence for ${groundId}`, run: `node tools/course-rebuild.mjs --ground ${groundId} --dry-run` });
  } catch (error) {
    const about = scope === 'trees' || scope === 'crossings' ? scope : scope === 'map' ? 'phone map' : 'workflow';
    findings.push({ about, level: 'broken', text: `cannot inspect ${groundId}: ${error.message}`, run: `node tools/course-doctor.mjs --ground ${groundId} --ready ${scope}` });
  }
  const external = row => row.status === 'needs-data' || row.status === 'owner-decision';
  const rows = findings.map(f => readinessFinding(groundId, f)).sort((a, b) => Number(b.blocking) - Number(a.blocking)
    || Number(external(a)) - Number(external(b)) || a.stage - b.stage || LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
  return { groundId, scope, candidate, ready: rows.every(f => !f.blocking), next: rows.find(f => f.blocking) ?? null, findings: rows };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2), flag = name => { const i = argv.indexOf(`--${name}`); return i < 0 ? null : argv[i + 1]; };
  const groundId = flag('ground');
  if (argv.includes('--near-tree-review')) {
    if (!groundId) throw Error('Near-tree review needs --ground');
    const ctx = loadGroundConfig(ROOT, groundId, { cache: flag('cache'), raw: flag('raw'), reviewDir: flag('review-dir'), round: flag('round') });
    const { prepareNearTreeReview } = await import('./tree-pipeline/near-tree-review.mjs');
    const report = await prepareNearTreeReview(ctx, path.resolve(flag('public-root') ?? ctx.paths.publicDir), { base: flag('base') });
    if (argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
    else {
      console.log(`${report.inPlayers} near-play placements matched this game build. ${report.unavailable.length} lacked complete source evidence.`);
      console.log(`${report.selected.length} of ${report.totalSites} locations prepared. Open ${path.join(report.directory, 'index.html')}`);
      console.log(`Reused ${report.reused.length} earlier reviews, including ${report.reused.filter(r => r.verdict === 'unresolved').length} unresolved.`);
      for (const site of report.selected) console.log(`  ${site.course} hole ${site.hole}: ${site.flags.map(f => f.reason).filter((v,i,a) => a.indexOf(v) === i).join(', ')}`);
    }
  } else if (argv.includes('--tree-corridors')) {
    if (!groundId) throw Error('Tree corridor diagnostics need --ground');
    const { treeCorridors } = await import('./tree-pipeline/playing-lines.mjs');
    const report = treeCorridors(ROOT, groundId, path.resolve(flag('public-root') ?? path.join(ROOT, 'apps/golf/public')));
    if (argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
    else {
      console.log(`Review crowns within ${report.bandMetres} m of the route. An overlap alone cannot establish a blocked shot.`);
      for (const [slug, route] of Object.entries(report.routings)) for (const hole of route.holes) {
        const { number, nearest, crossings, differences } = hole;
        const closest = nearest ? `nearest edge ${nearest.clearanceMetres} m (${nearest.id})` : 'no nearby crowns';
        console.log(`  ${slug} hole ${number} · ${closest} · ${crossings.length} overlaps · ${differences.length} view differences`);
      }
      for (const issue of [...report.errors, ...report.warnings]) console.warn(issue);
    }
    if (argv.includes('--check') && report.errors.length) process.exitCode = 1;
  } else if (argv.includes('--canopy-development')) {
    if (!groundId || !flag('canopy-development')) throw Error('Canopy diagnostics need --ground and --canopy-development');
    const { canopyDevelopment } = await import('./tree-pipeline/canopy-development.mjs');
    const laserRasters = flag('laser-rasters');
    if (argv.includes('--laser-rasters') && !laserRasters) throw Error('Supply the staged raster directory after --laser-rasters');
    const report = canopyDevelopment(ROOT, groundId, path.resolve(flag('canopy-development')),
      path.resolve(flag('public-root') ?? path.join(ROOT, 'apps/golf/public')), { laserRasters });
    if (argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
    else for (const [slug, result] of Object.entries(report.routings)) {
      console.log(`${slug} development · ${result.jointPass}/${result.checked} complete outlines pass in all views`);
      const { stable, sensitive, incomplete } = result.alignmentSummary;
      console.log(`  ${stable.length} also pass at every tested alignment · ${sensitive.length} sensitive · ${incomplete.length} without a complete comparison`);
      for (const group of result.groups) for (const row of Object.values(group.views)) {
        const { outline, projectedCoverPercent } = row.measured;
        const { sourceToPlayer, playerToSource } = row.inspection;
        const worst = [sourceToPlayer[0], playerToSource[0]].filter(Boolean).sort((a, b) => b.metres - a.metres)[0];
        console.log(`  ${row.feature} ${row.mode} · ${projectedCoverPercent}% covered · edge p95 ${outline.sourceToPlayerP95Metres ?? 'missing'} / ${outline.playerToSourceP95Metres ?? 'missing'} m · ${row.failures.join(', ') || 'pass'}`);
        if (worst) console.log(`    Largest ${worst.kind} ${worst.metres} m at ${worst.en.join(', ')} · ${worst.crownIds.join(', ') || 'no crown on edge cell'}`);
        for (const alt of row.inspection.alignments) {
          if (alt.unavailable || alt.failures.length)
            console.log(`    Alternative ${alt.heightMetres} m plane · ${alt.unavailable ?? alt.failures.join(', ')}`);
        }
        const laser = row.inspection.uncoveredLaser;
        if (laser) console.log(`    Uncovered laser returns near gaps · ${laser.returnsAtLeast3mENH.length} at least 3 m · ${laser.highest ? 'highest ' + laser.highest.heightMetres + ' m at ' + laser.highest.en.join(', ') : 'no positive returns'}`);
      }
    }
    if (argv.includes('--check') && Object.values(report.routings).some(r => r.jointPass !== r.checked)) process.exitCode = 1;
  } else if (argv.includes('--woodland-review')) {
    if (!groundId || !flag('woodland-review')) throw Error('woodland diagnostics need --ground and --woodland-review');
    const { woodlandProof } = await import('./tree-pipeline/woodland-proof.mjs');
    const report = woodlandProof(ROOT, groundId, path.resolve(flag('woodland-review')), path.resolve(flag('public-root') ?? path.join(ROOT, 'apps/golf/public')));
    if (argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
    else for (const f of report.findings) {
      const { individuals, representatives, projectedCoverPercent, outline } = f.measured;
      const edge = outline?.playerEdgeBeyondLimit;
      const line = [`Hole ${f.hole} ${f.feature} ${f.course} ${f.mode} (${f.date}) · ${individuals} individuals, ${representatives} representatives, ${projectedCoverPercent}% crown cover.`];
      if (edge && (edge.insideCells || edge.outsideCells)) {
        line.push(`Of the drawn edge cells beyond ${edge.limitMetres} m, ${edge.insideCells} are inside the reference canopy and ${edge.outsideCells} are outside. Crowns extend up to ${outline.maximumOutwardMetres} m outside in this plot.`);
      }
      console.log([...line, ...f.failures].join(' '));
    }
    if (argv.includes('--check') && (report.findings.some(f=>f.failures.length) ||
        Object.values(report.landmarks).some(modes=>Object.values(modes).some(m=>m.failed.length)))) process.exitCode = 1;
  } else if (argv.includes('--ready')) {
    const value = flag('ready'), scope = !value || value.startsWith('--') ? 'release' : value;
    const all = [];
    let catalogueBody;
    const catalogue = () => catalogueBody ??= catalogueTable();
    for (const id of groundId ? [groundId] : grounds()) all.push(await inspectReadiness(id, scope, { evidenceDir: flag('evidence-dir') ?? FIELD_EVIDENCE_DIR, privateRoot: flag('private-root') ?? undefined, catalogue }));
    if (argv.includes('--json')) console.log(JSON.stringify(groundId ? all[0] : all, null, 2));
    else for (const result of all) {
      const limited = result.findings.filter(f => f.status === 'needs-data').length;
      console.log(`\n${result.groundId}: ${result.scope} ${result.ready ? 'ready' : 'blocked'}${limited ? ', ' + limited + ' source limitations' : ''}`);
      for (const f of result.findings) console.log(`  ${f.status}  stage ${f.stage}  ${f.about}  ${f.text}${f.evidence ? '\n    ' + f.evidence : ''}`);
      if (result.next) console.log(`Next: ${result.next.about} — ${result.next.next ?? result.next.run ?? result.next.text}`);
      for (const command of result.next?.after ?? []) console.log('  > ' + command);
    }
    if (all.some(result => !result.ready)) process.exitCode = 1;
  } else if (argv.includes('--private')) {
    const all = (groundId ? [groundId] : grounds()).map(id => privateData(id));
    console.log('Private data each ground was built from. It is in the caches git ignores, on this machine only: back these directories up.\n');
    for (const ground of all) {
      console.log(`${ground.groundId.padEnd(16)} ${megabytes(ground.bytes).padStart(10)}  ${String(ground.files).padStart(6)} files${ground.pinned ? `  ${ground.pinnedHere} of ${ground.pinned} checksummed inputs here` : ''}`);
      for (const d of ground.directories) console.log(`${' '.repeat(17)}${megabytes(d.bytes).padStart(10)}  ${d.directory}`);
    }
    const bytes = all.reduce((sum, ground) => sum + ground.bytes, 0);
    console.log(`\n${megabytes(bytes)} in all. A ground with nothing listed keeps no private data here: it cannot be rebuilt from its sources on this machine.`);
  } else if (argv.includes('--machine')) print('This machine', machine());
  else if (groundId) {
    const findings = grounds().includes(groundId) ? await examine(groundId, undefined, { water: true }) : buildingFindings(groundId);
    print(`${groundId}`, findings);
    const count = level => findings.filter(finding => finding.level === level).length;
    console.log(`\n${count('broken')} broken, ${count('todo')} to do, ${count('owner')} for the owner, ${count('known')} known faults, ${count('ok')} hold.`);
    const next = findings.find(finding => finding.level === 'broken' || finding.level === 'todo');
    if (next) console.log(`Next: ${next.about}: ${next.text}${next.run ? `\n      > ${next.run}` : ''}`);
    if (argv.includes('--check') && count('broken')) process.exitCode = 1;
  } else {
    console.log('ground           broken  todo  owner  known  first thing open');
    for (const id of grounds()) {
      let findings;
      try { findings = await examine(id); }
      catch (error) { findings = [{ level: 'broken', about: 'workflow', text: `${id}: ${error.message}` }]; }
      if (argv.includes('--check') && findings.some(f => f.level === 'broken')) process.exitCode = 1;
      const count = level => String(findings.filter(finding => finding.level === level).length);
      const first = findings.find(finding => finding.level === 'broken' || finding.level === 'todo');
      console.log(`${id.padEnd(16)} ${count('broken').padStart(6)} ${count('todo').padStart(5)} ${count('owner').padStart(6)} ${count('known').padStart(6)}  ${first ? `${first.about}: ${first.text}`.slice(0, 110) : 'nothing that needs no owner'}`);
    }
  }
}
