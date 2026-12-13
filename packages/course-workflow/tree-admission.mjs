import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { configPath, loadGroundConfig } from '../../tools/tree-pipeline/config.mjs';
import { gateReport, loadReference, samplePlayerPopulation, scoreWindows } from '../../tools/tree-pipeline/benchmark.mjs';
import { readReceipt } from '../../tools/tree-pipeline/receipts.mjs';
import { HELD_OUT_GATE } from '../../tools/tree-pipeline/gate.mjs';
import { previouslyAccepted, treePromotion } from '../../tools/tree-pipeline/promotion.mjs';
import { digest, readJson, safePath } from './io.mjs';
import { publishedGround, publishedPopulation } from '../../tools/tree-pipeline/published-population.mjs';
import { parseCandidateCsv, REVIEWED_PLACED_DECISIONS } from '../course-v2/vegetation/compile-vegetation.mjs';
import { qualificationCanopy, qualificationSource, verifyWoodlandFindings } from '../../tools/tree-pipeline/woodland-qualification.mjs';
import { woodlandProof } from '../../tools/tree-pipeline/woodland-proof.mjs';
import { readUncertainGround, spentWoodlandPatches } from '../../tools/tree-pipeline/woods.mjs';
import { WOODS_AS_CANOPY } from '../../tools/tree-pipeline/woodland.mjs';

export function retainedPlacements(config) {
  return (config?.ownerDecisions ?? []).filter(item => item.status === 'retain-placement-gate')
    .map(item => ({ decidedOn: item.decidedOn, benchmarks: item.benchmarks ?? [] }));
}

export function preservesPlacements(previous, current) {
  return previous.every(old => current.some(now => now.decidedOn === old.decidedOn &&
    old.benchmarks.every(pin => now.benchmarks.some(p => p.round === pin.round && p.path === pin.path && p.sha256 === pin.sha256))));
}

function verifyReleasedTrees(ctx, candidateRoot, reviewed, reference, report, scored = null) {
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
  if (scored) {
    const worst = { tp: Math.min(...scored.map(s => s.tp)), missed: Math.max(...scored.map(s => s.missed)), extra: Math.max(...scored.map(s => s.extra)) };
    if (noWorse(score, worst)) return;
    throw Error(`the released reviewed placements draw worse on the scored plots than the pinned benchmark (${score.tp} matched, ${score.extra} extra, ${score.missed} missed; scored ${worst.tp}, ${worst.extra}, ${worst.missed})`);
  }
  const minimum = report.verdict.ownerException ? report.gate.measured : HELD_OUT_GATE;
  if (!(score.precision >= minimum.precision && score.recall >= minimum.recall)) {
    throw Error(`the released reviewed placements score precision ${score.precision}, recall ${score.recall} on the frozen sample (${score.tp} matched, ${score.extra} extra, ${score.missed} missed); publication requires ${minimum.precision} precision and ${minimum.recall} recall`);
  }
}

// The registry and the two player planters are separate consumers. Residual
// stands and play-surface exclusions can change the drawn population.
export function verifyPlayerPlacements(ctx, reference, sampled, benchmark, minimum) {
  const role = ctx.round.evaluationRole;
  const ids = reference.windows.windows.filter(w => w.role === role).map(w => w.id);
  const names = ctx.config.courseSlugs.flatMap(slug => ['player-detailed:' + slug, 'player-map:' + slug]).sort();
  if (!names.length || !isDeepStrictEqual(sampled.names, names) ||
      !isDeepStrictEqual(benchmark.playerPopulation?.methods, names) ||
      sampled.sha256 !== benchmark.playerPopulation?.sha256 ||
      (benchmark.playerPopulation.typedSha256 && sampled.typedSha256 !== benchmark.playerPopulation.typedSha256)) {
    throw Error('freeze and score both staged player populations before releasing the trees');
  }
  for (const name of names) {
    const score = scoreWindows(reference, sampled.methods[name], ids, {individualsOnly: Boolean(benchmark.playerPopulation.typedSha256)});
    if (benchmark.playerPopulation.typedSha256) {
      const legacy = scoreWindows(reference, sampled.methods[name], ids);
      if (!legacy.tp || legacy.tp/(legacy.tp+legacy.extra)<minimum.precision || legacy.tp/(legacy.tp+legacy.missed)<minimum.recall)
        throw Error(name + ': original whole-population replay misses the retained release threshold');
    }
    const recorded = benchmark.results?.[name]?.[role];
    if (!recorded || ['tp', 'missed', 'extra'].some(k => recorded[k] !== score[k])) {
      throw Error(name + ': drawn tree counts differ from the frozen benchmark');
    }
    if (!score.tp || score.tp / (score.tp + score.extra) < minimum.precision ||
        score.tp / (score.tp + score.missed) < minimum.recall) {
      throw Error(name + ': drawn trees miss the release threshold (' + score.tp + ' matched, ' + score.extra + ' extra, ' + score.missed + ' missed)');
    }
  }
}

const noWorse = (score, scored) => score.tp >= scored.tp && score.missed <= scored.missed && score.extra <= scored.extra;
const counts = row => row && [row.tp, row.missed, row.extra].every(n => Number.isInteger(n) && n >= 0) ? row : null;

/** What the pinned benchmark recorded for each player on the round's plots: the floor for a ground reviewed after it was scored. */
export function scoredPlayerCounts(ctx, benchmark) {
  const role = ctx.round.evaluationRole;
  const names = ctx.config.courseSlugs.flatMap(slug => ['player-detailed:' + slug, 'player-map:' + slug]).sort();
  if (!names.length || !isDeepStrictEqual(benchmark.playerPopulation?.methods, names)) throw Error('the pinned benchmark did not score both players');
  const typed = Boolean(benchmark.playerPopulation.typedSha256);
  return names.map(name => {
    const drawn = counts(benchmark.results?.[name]?.[role]), whole = typed ? counts(benchmark.legacyPlayerResults?.[name]?.[role]) : null;
    if (!drawn || (typed && !whole)) throw Error(name + ': the pinned benchmark holds no player score for the round');
    return { name, typed, tp: drawn.tp, missed: drawn.missed, extra: drawn.extra, whole };
  });
}

/**
 * An owner exception may name the ground it releases (ownerExceptions[].releasedGround) when that ground was
 * reviewed further after the round was scored. Its drawn trees are then not the frozen ones, so the replay cannot
 * be byte for byte: instead both players must draw no worse on the round's own plots than the pinned benchmark
 * recorded for them -- at least as many matched, no more missed, no more extra.
 */
export function verifyLaterGroundPlacements(ctx, reference, sampled, benchmark) {
  const role = ctx.round.evaluationRole;
  const ids = reference.windows.windows.filter(w => w.role === role).map(w => w.id);
  const scored = scoredPlayerCounts(ctx, benchmark);
  if (!isDeepStrictEqual(sampled.names, scored.map(row => row.name))) throw Error('sample both staged player populations before releasing the trees');
  for (const row of scored) {
    const score = scoreWindows(reference, sampled.methods[row.name], ids, { individualsOnly: row.typed });
    if (!noWorse(score, row)) {
      throw Error(`${row.name}: the released ground draws worse on the scored plots than the pinned benchmark (${score.tp} matched, ${score.extra} extra, ${score.missed} missed; scored ${row.tp}, ${row.extra}, ${row.missed})`);
    }
    if (row.whole && !noWorse(scoreWindows(reference, sampled.methods[row.name], ids), row.whole)) {
      throw Error(row.name + ': the released ground draws worse on the scored plots than the pinned whole-population replay');
    }
  }
}

function verifyReleaseSample(ctx, report, retained) {
  const benchmark = readJson(ctx.root, report.benchmark.path);
  const reference = loadReference(ctx);
  const detector = fs.readFileSync(ctx.reviewFile(ctx.sampleFile('detector-lock')));
  const lock = JSON.parse(detector);
  if (!lock.playerPopulation || !isDeepStrictEqual(benchmark.playerPopulation, lock.playerPopulation) ||
      lock.populationGroundManifest !== benchmark.publishedGroundManifest) throw Error('the player benchmark differs from the frozen population');
  const { tp, missed, extra, precision, recall } = report.gate.measured;
  const rounded = value => Math.round(value * 1000) / 1000;
  if (![tp, missed, extra].every(n => Number.isInteger(n) && n >= 0) || rounded(tp / (tp + extra)) !== precision || rounded(tp / (tp + missed)) !== recall) {
    throw Error('the held-out precision and recall differ from the matched, extra and missed tree counts');
  }
  if (benchmark.round !== ctx.round.id || digest(detector) !== benchmark.detectorLockSha256 ||
      lock.referenceLockSha256 !== reference.lockSha256 ||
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
  const receipt = readReceipt(ctx, 'candidates');
  const rule = reference.windows.matchingRule;
  if (rule?.woods === WOODS_AS_CANOPY && ctx.config.woods?.regrowthReview) {
    const pin = reference.windows.uncertainGround;
    const { record } = readUncertainGround(ctx.root, ctx.groundId, pin);
    const sourcePath = ctx.config.woods.regrowthReview;
    const source = fs.readFileSync(safePath(ctx.root, sourcePath));
    const woods = readReceipt(ctx, 'woods', { perRound: true });
    if (record.regrowth?.path !== sourcePath || record.regrowth.sha256 !== digest(source) || record.round !== ctx.round.id ||
        !woods?.outputs.some(output => output.path === pin.path && output.sha256 === pin.sha256)) {
      throw Error('the round must pin the woods stage output for its dated regrowth review');
    }
    const radius = rule.radiusMetres;
    for (const {bbox: [w,s,e,n]} of JSON.parse(source).patches) spent.push({ bbox: [w-radius,s-radius,e+radius,n+radius] });
  }
  const groupPath = receipt?.result?.groupReview;
  if (groupPath && receipt.result.round === ctx.round.id) {
    const groupFile = safePath(ctx.root, groupPath);
    const pin = receipt.inputs.find(input => input.path === groupPath);
    const bytes = fs.readFileSync(groupFile);
    if (!pin || digest(bytes) !== pin.sha256) throw Error('reviewed crown group evidence changed');
    const radius = reference.windows.matchingRule?.radiusMetres ?? 4;
    for (const { bbox: [west, south, east, north] } of JSON.parse(bytes).groups) {
      spent.push({ bbox: [west - radius, south - radius, east + radius, north + radius] });
    }
  }
  if (receipt?.result?.woodlandReview && receipt.result.round === ctx.round.id) {
    const file = receipt.result.woodlandReview;
    const bytes = fs.readFileSync(safePath(ctx.root, file));
    if (receipt.inputs.find(i => i.path === file)?.sha256 !== digest(bytes)) throw Error('woodland calibration evidence changed');
    const placement = JSON.parse(bytes);
    if (placement.purpose !== 'placement') throw Error('development woodland interpretation needs independent qualification before release');
    if (!lock.playerPopulation.typedSha256) throw Error('woodland treatment requires typed player draws on a fresh round');
    const annotations = JSON.parse(fs.readFileSync(ctx.reviewFile(ctx.sampleFile('reference-annotations'))));
    reference.woodlandFile = qualificationSource(ctx.root, ctx.groundId, annotations.woodlandQualification, unseen);
    const radius = reference.windows.matchingRule?.radiusMetres ?? 4;
    // Ground a person read is spent. A wood the declared rule drew was read by nobody (woods.mjs).
    const pin = reference.windows.uncertainGround;
    const read = spentWoodlandPatches({ placement, file, sha256: digest(bytes), round: ctx.round.id, statedRule: ctx.config.woods?.rule,
      receipt: readReceipt(ctx, 'woods', { perRound: true }), uncertainRecord: pin ? readUncertainGround(ctx.root, ctx.groundId, pin).record : null });
    for (const {bbox: [w,s,e,n]} of read) spent.push({bbox: [w-radius,s-radius,e+radius,n+radius]});
  }
  /* A round that judges groups and edges as canopy is judged there by cover, height and edge, however its trees were drawn. */
  if (reference.windows.matchingRule?.woods === WOODS_AS_CANOPY && !reference.woodlandFile) {
    const annotations = JSON.parse(fs.readFileSync(ctx.reviewFile(ctx.sampleFile('reference-annotations'))));
    reference.woodlandFile = qualificationSource(ctx.root, ctx.groundId, annotations.woodlandQualification, unseen);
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
    /* A ground whose placement gate the owner decided to retain is released on that benchmark: the tree check
       (gate.mjs TREE_CHECK_GATE) does not replace a recorded decision of theirs. */
    if (report.verdict.treeCheck) return [`${groundId} tree release blocked: the owner's recorded decision keeps this ground's placement gate, and the tree check (${report.verdict.treeCheck.record}) does not replace it. The owner records which measure releases this ground.`];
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
    const candidate = { ...ctx, paths: { ...ctx.paths, publicDir: safePath(ctx.root, candidateRoot) } };
    const benchmark = readJson(ctx.root, report.benchmark.path);
    const staged = publishedGround(candidate).groundManifestUrl;
    /* A ground other than the scored one is released only where the owner's exception names it and its record. */
    const released = report.verdict.ownerException?.releasedGround;
    const later = staged !== benchmark.publishedGroundManifest;
    const named = later && released?.groundManifest === staged && fs.existsSync(safePath(ctx.root, released.record));
    if (vegetation.reviewed) verifyReleasedTrees(ctx, candidateRoot, vegetation.reviewed, reference, report, named ? scoredPlayerCounts(ctx, benchmark) : null);
    if (reference.woodlandFile) {
      const proof = woodlandProof(ctx.root, groundId, reference.woodlandFile, candidate.paths.publicDir);
      for (const [slug, modes] of Object.entries(proof.landmarks))
        for (const [mode, controls] of Object.entries(modes))
          if (controls.failed.length) throw Error(slug + ' ' + mode + ': missing landmark or obstructed control ' + controls.failed.join(', '));
      const rule = reference.windows.matchingRule;
      const canopy = rule?.woods === WOODS_AS_CANOPY ? qualificationCanopy(reference.woodlandFile, groundId) : null;
      verifyWoodlandFindings(proof, canopy, rule?.canopyPassFraction, report.verdict.ownerException?.canopyOutlines ?? null);
    }
    if (later && !named) throw Error('the staged ground differs from the one scored in both players');
    const sampled = samplePlayerPopulation(candidate, reference);
    if (later) verifyLaterGroundPlacements(ctx, reference, sampled, benchmark);
    else verifyPlayerPlacements(ctx, reference, sampled, benchmark, report.verdict.ownerException ? {
      precision: report.gate.measured.tp / (report.gate.measured.tp + report.gate.measured.extra),
      recall: report.gate.measured.tp / (report.gate.measured.tp + report.gate.measured.missed),
    } : HELD_OUT_GATE);
    return [];
  } catch (error) {
    return [`${groundId} tree release evidence: ${error.message}`];
  }
}
