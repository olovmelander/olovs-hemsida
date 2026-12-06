import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { configPath, loadGroundConfig } from '../../tools/tree-pipeline/config.mjs';
import { gateReport, loadReference, scoreWindows } from '../../tools/tree-pipeline/benchmark.mjs';
import { HELD_OUT_GATE } from '../../tools/tree-pipeline/gate.mjs';
import { previouslyAccepted, treePromotion } from '../../tools/tree-pipeline/promotion.mjs';
import { digest, readJson, safePath } from './io.mjs';
import { publishedPopulation } from '../../tools/tree-pipeline/published-population.mjs';
import { parseCandidateCsv, REVIEWED_PLACED_DECISIONS } from '../course-v2/vegetation/compile-vegetation.mjs';

export function retainedPlacements(config) {
  return (config?.ownerDecisions ?? []).filter(item => item.status === 'retain-placement-gate')
    .map(item => ({ decidedOn: item.decidedOn, benchmarks: item.benchmarks ?? [] }));
}

export function preservesPlacements(previous, current) {
  return previous.every(old => current.some(now => now.decidedOn === old.decidedOn &&
    old.benchmarks.every(pin => now.benchmarks.some(p => p.round === pin.round && p.path === pin.path && p.sha256 === pin.sha256))));
}

function verifyReleasedTrees(ctx, candidateRoot, reviewed, reference, report) {
  if (!isDeepStrictEqual(reviewed.scope, ctx.config.publication.scope)) throw Error('the released placement area differs from the scored publication scope');
  const rows = parseCandidateCsv(fs.readFileSync(safePath(ctx.root, reviewed.candidates.path), 'utf8'))
    .filter(row => REVIEWED_PLACED_DECISIONS.includes(row.decision));
  const population = publishedPopulation({ groundId: ctx.groundId, paths: { publicDir: safePath(ctx.root, candidateRoot) } }, { bbox: reviewed.scope });
  const actual = new Map(population.records.map(record => [record.id, record]));
  if (!rows.length || rows.length !== actual.size || actual.size !== population.records.length) {
    throw Error(`the released review area has ${population.records.length} tree records for ${rows.length} reviewed placements`);
  }
  for (const row of rows) {
    const record = actual.get(row.id);
    const subtype = row.species || (row.type === 'unknown' ? null : row.type);
    const fields = ['easting', 'northing', 'objectHeightMetres', 'radiusMetres'];
    if (!record || record.play !== row.play || record.subtype !== subtype ||
        fields.some(key => !Number.isFinite(row[key]) || !Number.isFinite(record[key]) || Math.abs(row[key] - record[key]) > 0.001)) {
      throw Error(`released tree ${row.id} differs from its reviewed coordinates, size or classification`);
    }
    actual.delete(row.id);
  }
  const windows = reference.windows.windows.filter(window => window.role === ctx.round.evaluationRole);
  const [west, south, east, north] = reviewed.scope;
  if (windows.some(({ bbox }) => bbox[0] < west || bbox[1] < south || bbox[2] > east || bbox[3] > north)) {
    throw Error('the evaluation windows extend outside the reviewed placement area');
  }
  const placements = population.records.map(r => ({ easting: r.easting, northing: r.northing, radius: r.radiusMetres, height: r.objectHeightMetres }));
  const score = scoreWindows(reference, new Map(windows.map(w => [w.id, placements])), windows.map(w => w.id));
  const minimum = report.verdict.ownerException ? report.gate.measured : HELD_OUT_GATE;
  if (!(score.precision >= minimum.precision && score.recall >= minimum.recall)) {
    throw Error(`the released reviewed placements score precision ${score.precision}, recall ${score.recall} on the frozen sample (${score.tp} matched, ${score.extra} extra, ${score.missed} missed); publication requires ${minimum.precision} precision and ${minimum.recall} recall`);
  }
}

function verifyReleaseSample(ctx, report, retained) {
  const benchmark = readJson(ctx.root, report.benchmark.path);
  const reference = loadReference(ctx);
  const detector = fs.readFileSync(ctx.reviewFile(ctx.sampleFile('detector-lock')));
  const { tp, missed, extra, precision, recall } = report.gate.measured;
  const rounded = value => Math.round(value * 1000) / 1000;
  if (![tp, missed, extra].every(n => Number.isInteger(n) && n >= 0) || rounded(tp / (tp + extra)) !== precision || rounded(tp / (tp + missed)) !== recall) {
    throw Error('the held-out precision and recall differ from the matched, extra and missed tree counts');
  }
  if (benchmark.round !== ctx.round.id || digest(detector) !== benchmark.detectorLockSha256 ||
      JSON.parse(detector).referenceLockSha256 !== reference.lockSha256 ||
      !isDeepStrictEqual(benchmark.referenceLock, reference.lock.hashes) ||
      reference.lock.counts[ctx.round.evaluationRole]?.scored !== report.gate.measured.scored) {
    throw Error('the passing score or exception must match the frozen detector and independently marked source sample');
  }
  const unseen = reference.windows.windows.filter(w => w.role === ctx.round.evaluationRole);
  const surveyed = new Set(unseen.map(window => window.id));
  const marked = reference.crowns.filter(crown => crown.scored && surveyed.has(crown.window));
  if (marked.length !== report.gate.measured.scored || (reference.windows.groundId && reference.windows.groundId !== ctx.groundId)) {
    throw Error('the measured sample does not match the independent scored trees or ground');
  }
  const spent = reference.windows.windows.filter(w => w.role !== ctx.round.evaluationRole);
  const earlier = new Set(ctx.config.rounds.slice(0, ctx.config.rounds.findIndex(r => r.id === ctx.round.id)).map(r => r.id));
  for (const pin of retained.flatMap(decision => decision.benchmarks ?? [])) {
    if (!earlier.has(pin.round)) continue;
    const prior = fs.readFileSync(safePath(ctx.root, pin.path));
    const windows = fs.readFileSync(ctx.reviewFile(ctx.sampleFile('reference-windows', 'json', pin.round)));
    if (digest(prior) !== pin.sha256 || digest(windows) !== JSON.parse(prior).referenceLock.windows) {
      throw Error(`the source windows of the previously scored ${pin.round} benchmark changed`);
    }
    spent.push(...JSON.parse(windows).windows);
  }
  const overlaps = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  if (!unseen.length || unseen.some(window => spent.some(previous => overlaps(window.bbox, previous.bbox)))) {
    throw Error('the evaluation windows must be geographically disjoint from calibration and previously scored windows');
  }
  return reference;
}

/** A recorded decision to retain the placement gate applies at release, including to automatic candidates. */
export function treeReleaseErrors(root, groundId, candidateRoot) {
  const file = configPath(groundId);
  try {
    if (!fs.existsSync(safePath(root, file))) return [];
    const config = readJson(root, file);
    const retained = retainedPlacements(config);
    if (!retained.length) return [];
    const ctx = loadGroundConfig(root, groundId);
    const publicRoot = ctx.config.published.publicDir;
    const history = config.historicalTreeAcceptance;
    if (history && previouslyAccepted(root, groundId, publicRoot, candidateRoot, history)) return [];

    const report = gateReport(ctx);
    const pins = retained.flatMap(item => item.benchmarks ?? []).filter(pin => pin.round === ctx.round.id);
    if (pins.length && !pins.some(pin => pin.path === report.benchmark.path && pin.sha256 === report.benchmark.sha256)) {
      return [`${groundId} tree release blocked: the scored ${ctx.round.id} benchmark differs from the retained decision. Restore its original bytes or score a new round on fresh unseen plots.`];
    }
    if (!report.verdict.allowed) {
      const score = report.gate.measured;
      const measured = score ? `precision ${score.precision}, recall ${score.recall} on ${score.scored} unseen crowns` : 'held-out score unavailable';
      const remedy = report.verdict.retainedGate?.next ?? 'Freeze a new method and score new geographically disjoint unseen plots.';
      return [`${groundId} tree release blocked (${ctx.round.id}, ${measured}). ${report.verdict.note} ${remedy}`];
    }
    const reference = verifyReleaseSample(ctx, report, retained);
    const { vegetation } = readJson(root, `course-workflows/${groundId}/production.json`);
    const promoted = treePromotion(root, groundId, { publicRoot, candidateRoot, vegetation });
    if (promoted.status === 'automatic') {
      return [`${groundId} tree release blocked: ${ctx.round.id} evaluates a detector, but this candidate still uses automatic planting. Stage the reviewed candidates covered by that benchmark.`];
    }
    verifyReleasedTrees(ctx, candidateRoot, vegetation.reviewed, reference, report);
    return [];
  } catch (error) {
    return [`${groundId} tree release evidence: ${error.message}`];
  }
}
