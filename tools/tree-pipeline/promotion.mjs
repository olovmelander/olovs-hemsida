import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { loadGround } from '../../packages/course-workflow/audit.mjs';
import { digest, safePath } from '../../packages/course-workflow/io.mjs';
import { readChunk } from '../../packages/course-v2/chunk-node.mjs';
import { loadGroundConfig } from './config.mjs';
import { gateReport, surveyedPopulationGate } from './benchmark.mjs';
import { readReceipt } from './receipts.mjs';
import { treeLandmarks } from './landmarks.mjs';
import { heldLandmark, withheldTrees } from './withheld.mjs';

/** Reuse the owner's historical decision only over the same placed trees and stands. */
export function sameVegetation(previous, candidate, readPrevious, readCandidate) {
  if (previous.frame.fingerprint !== candidate.frame.fingerprint) return false;
  const treeTiles = ground => new Map(ground.tiles.filter(t => t.layers.objects || t.layers.stands).map(t => [t.id, t.layers]));
  const before = treeTiles(previous), after = treeTiles(candidate);
  const trees = (ref, read) => ref ? read(ref).filter(r => r.class === 'tree') : [];
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(id) ?? {}, next = after.get(id) ?? {};
    if (old.stands?.sha256 !== next.stands?.sha256) return false;
    if (old.objects?.sha256 !== next.objects?.sha256 && !isDeepStrictEqual(trees(old.objects, readPrevious), trees(next.objects, readCandidate))) return false;
  }
  return true;
}

export function previouslyAccepted(root, groundId, publicRoot, candidateRoot, receipt) {
  const file = safePath(root, receipt.path);
  if (!fs.existsSync(file)) return false;
  const bytes = fs.readFileSync(file);
  if (digest(bytes) !== receipt.sha256) return false;
  const decision = JSON.parse(bytes);
  if (decision.acceptedBy !== 'owner' || decision.groundId !== groundId || !/^[0-9a-f]{64}$/.test(decision.groundManifestSha256)) return false;
  const original = safePath(root, `${publicRoot}/grounds/${groundId}/ground-v2-${decision.groundManifestSha256}.json`);
  if (!fs.existsSync(original)) return false;
  const accepted = fs.readFileSync(original);
  if (digest(accepted) !== decision.groundManifestSha256) return false;
  const readObjects = dir => ref => {
    const data = fs.readFileSync(safePath(root, `${dir}/${ref.url}`));
    if (digest(data) !== ref.sha256) throw Error(`object chunk differs from the accepted manifest: ${ref.url}`);
    return readChunk(data).content.records;
  };
  return sameVegetation(JSON.parse(accepted), loadGround(root, groundId, candidateRoot).ground, readObjects(publicRoot), readObjects(candidateRoot));
}

export function treePromotion(root, groundId, { publicRoot, candidateRoot, vegetation }) {
  if (!vegetation?.isolatedCrowns && !vegetation?.reviewed && vegetation?.reviewMode !== 'reviewed-candidates-v1') return { status: 'automatic' };
  const landmarks = treeLandmarks(root, groundId, candidateRoot);
  const withheld = withheldTrees(root, groundId);
  const missed = landmarks?.checks.filter(row => !row.ok && !heldLandmark(row, withheld)) ?? [];
  if (missed.length) throw Error(`${groundId}: reviewed tree landmarks differ at ${missed.map(row => row.id).join(', ')}; see ${landmarks.file}`);
  const ctx = loadGroundConfig(root, groundId);
  if (vegetation.isolatedCrowns) {
    const source = fs.readFileSync(safePath(root, vegetation.isolatedCrowns.path));
    if (digest(source) !== vegetation.isolatedCrowns.sha256) throw Error(groundId + ': surveyed crown evidence changed');
    const { courses } = loadGround(root, groundId, candidateRoot);
    return surveyedPopulationGate(ctx, courses[0].groundManifest.url, JSON.parse(source), courses.map(c => c.slug));
  }
  const gate = gateReport(ctx);
  const history = ctx.config.historicalTreeAcceptance;
  if (history && previouslyAccepted(root, groundId, publicRoot, candidateRoot, history))
    return { status: 'historical-acceptance', gate: gate.gate.status, evidence: history.path };
  if (!gate.verdict.allowed) throw Error(`${groundId} tree promotion: ${gate.verdict.note}`);
  const candidatesReceipt = readReceipt(ctx, 'candidates');
  const placed = vegetation.reviewed?.candidates;
  if (!placed || candidatesReceipt?.result?.round !== ctx.round.id ||
      !candidatesReceipt.outputs?.some(row => row.path === placed.path && row.sha256 === placed.sha256) ||
      digest(fs.readFileSync(safePath(root, placed.path))) !== placed.sha256)
    throw Error(`${groundId}: the trees in production differ from the reviewed candidates receipt`);
  if (gate.verdict.treeCheck) return { status: 'tree-check', gate: gate.gate.status, evidence: gate.verdict.treeCheck.record };
  return { status: gate.verdict.ownerException ? 'owner-exception' : 'passed', gate: gate.gate.status, evidence: gate.benchmark.path };
}
