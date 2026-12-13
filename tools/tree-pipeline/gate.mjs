/* The held-out gate and the owner's exceptions to it.

   The workflow's target (docs/tree-placement-workflow.md, "Benchmark gate")
   is at least 90% precision AND 90% recall on clearly distinguishable
   reference crowns that the detector's tuning never saw, on a sample of at
   least 30 scored crowns. The thresholds are constants: no config, flag or
   benchmark file can lower them. A failed gate stays FAIL; publication may
   still go ahead only when the OWNER has recorded an exception in the
   ground's config that pins the very benchmark file it accepted (its SHA-256)
   and restates the measured numbers, so a re-scored or re-tuned benchmark
   never inherits an old exception.

   A held-out sample is spent once it has been scored: tuning again and
   rescoring the same sample would turn it into a calibration sample. The
   guards below refuse that; the remedy is a new round with a new sample. */

export const HELD_OUT_GATE = Object.freeze({
  id: 'held-out-precision-recall',
  precision: 0.9,
  recall: 0.9,
  minimumScoredCrowns: 30,
});

const round3 = value => Math.round(value * 1000) / 1000;

/**
 * Evaluate the gate on a benchmark document (benchmark<suffix>.json) for a
 * round: the round's own detector (round.methodName) on its evaluation role.
 */
export function evaluateGate(benchmark, round) {
  const reasons = [];
  const result = benchmark?.results?.[round.methodName]?.[round.evaluationRole];
  if (!result) {
    return Object.freeze({ gate: HELD_OUT_GATE.id, status: 'FAIL', round: round.id, method: round.methodName, role: round.evaluationRole, measured: null,
      reasons: Object.freeze([`no ${round.evaluationRole} score for ${round.methodName} in the benchmark`]) });
  }
  const recorded = benchmark.gate || {};
  if (Number.isFinite(recorded.precision) && recorded.precision < HELD_OUT_GATE.precision) reasons.push(`the benchmark file declares a lowered precision gate (${recorded.precision}); the gate is ${HELD_OUT_GATE.precision}`);
  if (Number.isFinite(recorded.recall) && recorded.recall < HELD_OUT_GATE.recall) reasons.push(`the benchmark file declares a lowered recall gate (${recorded.recall}); the gate is ${HELD_OUT_GATE.recall}`);
  const scored = result.tp + result.missed;
  const measured = Object.freeze({ precision: result.precision, recall: result.recall, f1: result.f1, tp: result.tp, missed: result.missed, extra: result.extra, scored });
  if (!(scored >= HELD_OUT_GATE.minimumScoredCrowns)) reasons.push(`only ${scored} scored held-out crowns; at least ${HELD_OUT_GATE.minimumScoredCrowns} are needed`);
  if (!(result.precision >= HELD_OUT_GATE.precision)) reasons.push(`precision ${result.precision} is below ${HELD_OUT_GATE.precision}`);
  if (!(result.recall >= HELD_OUT_GATE.recall)) reasons.push(`recall ${result.recall} is below ${HELD_OUT_GATE.recall}`);
  return Object.freeze({
    gate: HELD_OUT_GATE.id, status: reasons.length ? 'FAIL' : 'PASS', round: round.id, method: round.methodName, role: round.evaluationRole,
    thresholds: { precision: HELD_OUT_GATE.precision, recall: HELD_OUT_GATE.recall, minimumScoredCrowns: HELD_OUT_GATE.minimumScoredCrowns },
    measured, reasons: Object.freeze(reasons),
  });
}

/**
 * The owner exception that covers this failed gate, or null. It must name the
 * gate and round, pin the benchmark file by SHA-256 and restate the measured
 * precision and recall (to three decimals).
 */
export function ownerExceptionFor(config, gateResult, benchmarkSha256) {
  const matches = (config.ownerExceptions || []).filter(x => x.gate === gateResult.gate && x.round === gateResult.round);
  for (const exception of matches) {
    if (exception.decidedBy !== 'owner') continue;
    if (exception.benchmark?.sha256 !== benchmarkSha256) continue;
    if (!gateResult.measured) continue;
    if (round3(exception.measured.precision) !== round3(gateResult.measured.precision) || round3(exception.measured.recall) !== round3(gateResult.measured.recall)) continue;
    return exception;
  }
  return null;
}

/**
 * A pending-owner-approval record for this failed gate, or null: it pins the
 * same benchmark and restates the same numbers, but it is NOT an exception
 * (publicationVerdict never accepts it). The publish stage may stage a
 * pending round only when asked to (--pending-owner), and labels it so.
 */
export function pendingApprovalFor(config, gateResult, benchmarkSha256) {
  for (const x of (config.pendingOwnerApprovals || []).filter(y => y.gate === gateResult.gate && y.round === gateResult.round)) {
    if (x.status !== 'pending-owner-approval' || x.benchmark?.sha256 !== benchmarkSha256 || !gateResult.measured) continue;
    if (round3(x.measured.precision) !== round3(gateResult.measured.precision) || round3(x.measured.recall) !== round3(gateResult.measured.recall)) continue;
    return x;
  }
  return null;
}

/** Why each recorded exception for this gate does not apply (for the report). */
export function staleExceptions(config, gateResult, benchmarkSha256) {
  return (config.ownerExceptions || []).filter(x => x.gate === gateResult.gate && x.round === gateResult.round).map(x => ({
    decidedOn: x.decidedOn,
    why: x.benchmark?.sha256 !== benchmarkSha256 ? 'it accepted another benchmark file (re-scored or re-tuned since)'
      : !gateResult.measured ? 'the benchmark has no score for the round'
      : 'its restated precision/recall do not match the benchmark',
  }));
}

/**
 * Whether publication may proceed: PASS, or FAIL with a matching owner
 * exception. The gate status itself is never rewritten.
 */
export function publicationVerdict(gateResult, exception, retain = null) {
  if (gateResult.status === 'PASS') return Object.freeze({ allowed: true, gate: 'PASS', note: 'held-out gate passed' });
  if (exception) {
    const outlines = exception.measured?.canopyOutlines, released = exception.releasedGround;
    return Object.freeze({ allowed: true, gate: 'FAIL', ownerException: { decidedOn: exception.decidedOn, record: exception.record, ...(outlines ? { canopyOutlines: { passed: outlines.passed, of: outlines.of } } : {}),
      ...(released ? { releasedGround: { groundManifest: released.groundManifest, record: released.record } } : {}) },
      note: `held-out gate FAILED (${gateResult.reasons.join('; ')}); published only under the owner's exception of ${exception.decidedOn} (${exception.record})` });
  }
  if (retain) return Object.freeze({ allowed: false, gate: 'FAIL', retainedGate: { decidedOn: retain.decidedOn, decision: retain.decision, record: retain.record, next: retain.next },
    note: `Held-out gate failed. The decision of ${retain.decidedOn} keeps both 90% thresholds for this benchmark. A changed method needs a new, unseen sample. See ${retain.record}.` });
  return Object.freeze({ allowed: false, gate: 'FAIL',
    note: `held-out gate FAILED (${gateResult.reasons.join('; ')}). Stop and ask the owner: improve the method with a new round and a new unseen sample, or record an owner exception in trees.json pinning this benchmark.` });
}

/**
 * Refuse to tune a round whose held-out sample has already been scored, and
 * refuse to rescore a sample against a detector lock other than the one it was
 * first scored with. `existing` is the round's benchmark document or null.
 */
export function assertHeldOutUnseen({ action, existing, lockSha256 = null, roundId }) {
  if (!existing) return;
  if (action === 'tune') {
    throw new Error(`round ${roundId}'s held-out sample was scored at ${existing.scoredAt}: tuning again would tune on it. Declare a new round with a new, unseen sample (and mark this one used-holdout).`);
  }
  if (action === 'score' && lockSha256 && existing.detectorLockSha256 && existing.detectorLockSha256 !== lockSha256) {
    throw new Error(`round ${roundId}'s held-out sample was scored against detector lock ${existing.detectorLockSha256.slice(0, 12)}; the lock is now ${lockSha256.slice(0, 12)}. A changed detector needs a new round with a new, unseen sample.`);
  }
}

/* The tree check: the standard release measure since 13 December 2026 (owner: "Continue with your
   recommendations!", to the rule as worded in docs/tree-placement-workflow.md, "The tree check").

   Two blind readers look at a seeded sample of the drawn trees beside play and at every laser crown beside play
   that is not drawn, each on the ground's dated photos. Only verdicts both readers give count. It passes when at
   least 90% of the drawn trees stand and at least 90% of the standing trees are drawn. One reading, and one
   repeat when it fails; after that the numbers go to the owner. Like the held-out gate's, these numbers are
   constants: no config, flag or record can lower them. */
export const TREE_CHECK_GATE = Object.freeze({
  id: 'tree-check',
  drawnThatStand: 0.9,
  standingThatAreDrawn: 0.9,
  sampleDrawn: 80,          // drawn trees beside play read each time, by seed
  minimumSettledDrawn: 30,  // as the held-out gate's minimum: fewer settled sheets cannot carry a share
  readersPerSheet: 2,
  attempts: 2,              // one reading and one repeat
});

/**
 * Evaluate the tree check on its counts (the `result` of a joined reading): `drawn` and `held` each as
 * { sheets, settled, stand }, and `drawnPopulation`, the number of drawn trees the sample was drawn from.
 * Nothing but the counts is read: a stored status or share is never trusted.
 */
export function evaluateTreeCheck(result) {
  const { drawn, held, drawnPopulation } = result ?? {};
  const whole = value => Number.isInteger(value) && value >= 0;
  if (![drawn?.sheets, drawn?.settled, drawn?.stand, held?.sheets, held?.settled, held?.stand, drawnPopulation].every(whole) ||
      drawn.stand > drawn.settled || drawn.settled > drawn.sheets || held.stand > held.settled || held.settled > held.sheets || drawn.sheets > drawnPopulation) {
    return Object.freeze({ gate: TREE_CHECK_GATE.id, status: 'FAIL', measured: null, reasons: Object.freeze(['the tree check holds no usable counts']) });
  }
  const reasons = [];
  const needSheets = Math.min(TREE_CHECK_GATE.sampleDrawn, drawnPopulation);
  const needSettled = Math.min(TREE_CHECK_GATE.minimumSettledDrawn, Math.ceil(0.75 * needSheets));
  if (drawn.sheets < needSheets) reasons.push(`only ${drawn.sheets} drawn trees were read; ${needSheets} are needed`);
  if (drawn.settled < needSettled) reasons.push(`the readers settled only ${drawn.settled} drawn trees; at least ${needSettled} are needed`);
  const stand = drawn.settled ? drawn.stand / drawn.settled : null;
  const standing = stand === null ? null : drawnPopulation * stand;
  const drawnShare = standing === null ? null : standing + held.stand === 0 ? null : standing / (standing + held.stand);
  const unsettledHeld = held.sheets - held.settled + (held.earlierUnsettled ?? 0);
  const measured = Object.freeze({
    drawnThatStand: stand === null ? null : round3(stand),
    standingThatAreDrawn: drawnShare === null ? null : round3(drawnShare),
    /* the same two shares with every sheet the readers could not settle counted against the drawing */
    drawnThatStandAtWorst: drawn.sheets ? round3(drawn.stand / drawn.sheets) : null,
    standingThatAreDrawnAtWorst: standing === null || standing + held.stand + unsettledHeld === 0 ? null : round3(standing / (standing + held.stand + unsettledHeld)),
    drawnSettled: drawn.settled, drawnSheets: drawn.sheets, heldStanding: held.stand, heldSheets: held.sheets, drawnPopulation,
  });
  if (!(stand >= TREE_CHECK_GATE.drawnThatStand)) reasons.push(`drawn trees that stand: ${measured.drawnThatStand} is below ${TREE_CHECK_GATE.drawnThatStand}`);
  if (!(drawnShare >= TREE_CHECK_GATE.standingThatAreDrawn)) reasons.push(`standing trees that are drawn: ${measured.standingThatAreDrawn} is below ${TREE_CHECK_GATE.standingThatAreDrawn}`);
  return Object.freeze({ gate: TREE_CHECK_GATE.id, status: reasons.length ? 'FAIL' : 'PASS',
    thresholds: { drawnThatStand: TREE_CHECK_GATE.drawnThatStand, standingThatAreDrawn: TREE_CHECK_GATE.standingThatAreDrawn }, measured, reasons: Object.freeze(reasons) });
}
