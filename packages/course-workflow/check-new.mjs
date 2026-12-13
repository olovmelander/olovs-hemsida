import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { assertWorkflow } from './standard.mjs';
import { readJson, safePath } from './io.mjs';
import { visualChanges } from './visual-impact.mjs';
import { retainedPlacements, preservesPlacements } from './tree-admission.mjs';
import { releaseCheck } from './release.mjs';
import { admitAdvisory } from './visual-review.mjs';

/* The grounds on which a change to the shared game is reviewed (owner's decision, 13 December 2026: a course
   changed itself needs its own review, a change to what every course shares is checked on reference courses, not
   all twelve). The list starts with Tjusta alone, the one ground whose dated photos are on hand and whose review
   is recorded. A ground joins the day it passes its first blind review: Johannesberg and Puttom next (each begins
   with downloading its dated photos again), then Visby, the only coast, once it has a production profile. */
export const VISUAL_REFERENCE_GROUNDS = Object.freeze(['tjusta']);

export function checkNewCourses(root, baseRef, { checkRelease = releaseCheck, checkAcceptance = admitAdvisory, referenceGrounds = VISUAL_REFERENCE_GROUNDS } = {}) {
  if (!/^[a-f0-9]{40}$/.test(baseRef || '')) throw new Error('--base-ref must be a resolved full commit SHA');
  const baseRead = p => JSON.parse(execFileSync('git', ['show', `${baseRef}:${p}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 8 * 1024 * 1024 }));
  const previous = baseRead('apps/golf/public/courses/v2-index.json');
  const current = readJson(root, 'apps/golf/public/courses/v2-index.json');
  const previousPlayer = baseRead('apps/golf/public/courses/index.json');
  const currentPlayer = readJson(root, 'apps/golf/public/courses/index.json');
  const old = new Map(previous.courses.map(c => [c.slug, c.groundId]));
  const required = new Set(current.courses.filter(c => !old.has(c.slug) || old.get(c.slug) !== c.groundId).map(c => c.groundId));
  const results = [], mandatory = new Set();
  // Removing a retained decision alone must not unblock the next candidate on a later commit.
  const changedTreeFiles = execFileSync('git', ['diff', '--name-only', '--no-renames', '--diff-filter=MD', baseRef, '--', 'course-workflows/*/trees.json'], { cwd: root, encoding: 'utf8' }).trim();
  for (const file of changedTreeFiles.split('\n').filter(Boolean)) {
    const prior = retainedPlacements(baseRead(file));
    if (!prior.length) continue;
    const decisions = fs.existsSync(safePath(root, file)) ? retainedPlacements(readJson(root, file)) : [];
    if (!preservesPlacements(prior, decisions)) {
      results.push({ groundId: file.split('/')[1], ready: false, errors: [`${file}: keep the recorded placement decision when adding a later benchmark or its publication authority`] });
    }
  }
  const bySlug=new Map(previousPlayer.courses.map(c=>[c.slug,c]));
  const oldPlayerSlugs = new Set(bySlug.keys());
  const oldEntries=new Map(previous.courses.map(e=>[e.slug,e]));
  for(const entry of current.courses){
    const before=oldEntries.get(entry.slug), meta=currentPlayer.courses.find(c=>c.slug===entry.slug);
    if(!before||before.manifest?.sha256!==entry.manifest?.sha256 || bySlug.get(entry.slug)?.sha256!==meta?.sha256)required.add(entry.groundId);
  }
  for(const entry of previous.courses)if(!current.courses.some(c=>c.slug===entry.slug) && current.courses.some(c=>c.groundId===entry.groundId))required.add(entry.groundId);
  const visual = visualChanges(root, baseRef, current, currentPlayer, previousPlayer);
  for (const ground of visual.own) required.add(ground);
  if (visual.shared.size) {
    const references = referenceGrounds.filter(id => current.courses.some(c => c.groundId === id));
    for (const ground of references) required.add(ground);
    if (!references.length) results.push({ groundId: null, ready: false, errors: ['what every course shares changed, and no reference ground is published to review it on'] });
  }
  for (const c of currentPlayer.courses.filter(c => !oldPlayerSlugs.has(c.slug))) {
    const entry = current.courses.find(e => e.slug === c.slug);
    if (entry) required.add(entry.groundId);
    else results.push({ slug: c.slug, ready: false, errors: ['new player courses require a v2 ground and mandatory workflow'] });
  }
  // Once a course adopts mandatory release checks, removing its workflow or
  // flipping it back to advisory cannot silently downgrade the policy.
  for (const id of new Set(previous.courses.map(c => c.groundId))) {
    const p = `course-workflows/${id}/workflow.json`;
    const exists = execFileSync('git', ['ls-tree', '--name-only', baseRef, '--', p], { cwd: root, encoding: 'utf8' }).trim();
    if (exists && baseRead(p).releasePolicy === 'required') { required.add(id); mandatory.add(id); }
  }
  for (const id of new Set(current.courses.map(c => c.groundId))) {
    const p = `course-workflows/${id}/workflow.json`;
    if (fs.existsSync(safePath(root, p)) && readJson(root, p).releasePolicy === 'required') required.add(id);
  }
  for (const groundId of [...required].sort()) {
    try {
      const w = assertWorkflow(readJson(root, `course-workflows/${groundId}/workflow.json`));
      if (w.groundId !== groundId) throw new Error('new or previously qualified courses require a matching mandatory workflow');
      // A ground that is new here, never one that was mandatory, comes in on the reviewer's verdict (owner's
      // decision, 27 November 2026) or on an owner's recorded acceptance: visual-review.mjs admitAdvisory.
      if (w.releasePolicy === 'advisory' && !mandatory.has(groundId)) { results.push(checkAcceptance(root, w, { publicRoot: 'apps/golf/public' })); continue; }
      if (w.releasePolicy !== 'required') throw new Error('new or previously qualified courses require a matching mandatory workflow');
      results.push(checkRelease(root, w, { publicRoot: 'apps/golf/public' }));
    } catch (e) { results.push({ groundId, ready: false, errors: [e.message] }); }
  }
  return { ready: results.every(r => r.ready), grounds: results };
}
