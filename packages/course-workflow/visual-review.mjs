/* Record and admit a blind review of the served visual candidate. Preserve prior owner
   acceptances and historical reviews. A new review must cover the current native views,
   identify every panel, and resolve or accurately bound each observation.
   See docs/course-visual-review.md for ordinary commands and the evidence format. */
import fs from 'node:fs';
import { treeReleaseErrors } from './tree-admission.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reviewCandidate, reviewPhotoInput, identity } from './visual-candidate.mjs';
import { reviewReportProblems, verifyBlindLook } from './visual-proof.mjs';
import { loadGround } from './audit.mjs';
import { openItems } from './acceptance.mjs';
import { verifyCandidateBytes } from './release.mjs';
import { assertWorkflow, exactKeys, nonempty, SHA } from './standard.mjs';
import { fileDigest, readJson, safePath } from './io.mjs';

export const visualReviewPath = groundId => `course-workflows/${groundId}/visual-review.json`;
const KEYS = ['schemaVersion', 'groundId', 'courses', 'groundManifestSha256', 'drawn', 'reviewer', 'reviewedOn', 'looked', 'doubts', 'cannotTell', 'open'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/* An answer says something: a resolution why the picture is right after all, or a fault and what would fix it. */
const ANSWER = 20;
const sheetIds = graph => graph.courses.flatMap(course => course.holes.map((_, i) => `${course.slug}-h${String(i + 1).padStart(2, '0')}`));

/** Everything that keeps the record from admitting the ground as it is published now. */
export function verdictProblems(root, w, record, { publicRoot = 'apps/golf/public', historical = false } = {}) {
  const errors = [];
  if (!exactKeys(record, [...KEYS,'capture','blind','carried'], 'visual review', errors)) return errors;
  if (record.groundId!==w.groundId || ![1,2].includes(record.schemaVersion)) errors.push('visual review identity mismatch');
  if(record.schemaVersion===1 && !historical) errors.push('historical visual review lacks candidate-bound native panels: capture and look again');
  if(record.schemaVersion===2){
    try{
      const expected=reviewCandidate(root,w.groundId,publicRoot);
      errors.push(...reviewReportProblems(record.capture,expected));
      verifyBlindLook(record.capture,record.blind);
      if(record.blind.reviewer!==record.reviewer || record.blind.reviewedOn!==record.reviewedOn || identity(record.looked)!==identity(Object.keys(record.blind.looked).sort()) ||
        identity(record.drawn?.sheets)!==identity(Object.fromEntries(record.capture.sheets.map(s=>[s.id,s.sha256]))))errors.push('review identities or sheet digests changed');
      for(const field of ['doubts','cannotTell'])if(identity(Object.fromEntries(Object.entries(record[field]??{}).map(([id,v])=>[id,v.reason])))!==identity(record.blind[field]??{}))errors.push('review observations changed: '+field);
    }catch(e){errors.push(e.message);}
  }
  const graph = loadGround(root, w.groundId, publicRoot);
  const slugs = graph.courses.map(c => c.slug).sort();
  if (JSON.stringify(record.courses) !== JSON.stringify(slugs)) errors.push('the review names other routings than are published');
  const generation = new Set(graph.courses.map(c => c.groundManifest.sha256));
  if (!SHA.test(record.groundManifestSha256 || '') || generation.size !== 1 || !generation.has(record.groundManifestSha256)) errors.push('the review looked at another generation of this ground: draw and look again');
  if (!nonempty(record.reviewer) || record.reviewer.length < 12 || !DATE.test(record.reviewedOn || '')) errors.push('the review needs its reviewer and the day it looked');
  const sheets = record.drawn?.sheets ?? {}, looked = new Set(record.looked ?? []);
  for (const id of sheetIds(graph)) {
    if (!SHA.test(sheets[id] || '')) errors.push(`${id} was not drawn`);
    else if (!looked.has(id)) errors.push(`${id} was not looked at`);
  }
  let dispositions=[];
  const file='course-workflows/'+w.groundId+'/visual-dispositions.json';
  if(fs.existsSync(safePath(root,file))) {
    const policy=readJson(root,file);
    if(policy.schemaVersion!==1 || policy.groundId!==w.groundId || !Array.isArray(policy.items)) errors.push('invalid release disposition sources');
    else dispositions=policy.items;
  }
  for (const [kind, list] of [['doubt', record.doubts], ['cannot tell', record.cannotTell], ['carried observation',record.carried]]) {
    for (const [key, item] of Object.entries(list ?? {})) {
      const id=kind==='carried observation'?item.sheet:key;
      if(kind==='carried observation' && (!SHA.test(item.previousSheetSha256??'') || !key.endsWith('@'+id)))errors.push(key+': missing origin of carried observation');
      if (!(id in sheets)) errors.push(`${kind} on ${id}, which was not drawn`);
      const resolved = nonempty(item?.resolution) && item.resolution.length >= ANSWER, faulted = nonempty(item?.fault) && item.fault.length >= ANSWER;
      if(!historical && faulted) {
        const d=item.disposition;
        const approved=d && dispositions.some(entry=>entry.sheet===id && entry.observation===item.reason && entry.kind===d.kind && entry.source===d.source && entry.next===d.next);
        let sourceExists=false;
        try{sourceExists=Boolean(d?.source && fs.statSync(safePath(root,d.source)).isFile());}catch{}
        if(!approved || !sourceExists || !['needs-data','superseded'].includes(d.kind) || !nonempty(d.next) || d.next.length<20)
          errors.push(id+': actionable visual fault still blocks release: '+item.fault);
      }
      if(resolved && record.schemaVersion===2 && !historical){
        try {
          if(!item.evidence || fileDigest(root,item.evidence.path)!==item.evidence.sha256)throw Error('missing or stale');
        }catch{errors.push(id+': resolution requires current, named evidence');}
      }
      if (resolved === faulted) errors.push(`${id}: ${kind} "${item?.reason ?? ''}" needs a resolution or a fault (${ANSWER}+ characters, not both)`);
    }
  }
  const { items } = openItems(root, w, { publicRoot });
  for (const id of items) if (!nonempty(record.open?.[id])) errors.push(`open release item ${id} needs its reason`);
  for (const id of Object.keys(record.open ?? {})) if (!items.includes(id)) errors.push(`the review lists ${id}, which is not open`);
  return errors;
}

/** A new ground admitted on the reviewer's verdict: its record holds and every published byte is the candidate's. */
function inspectReview(root,w,publicRoot,historical,errors = []){
  let record = null, byteVerification = 'not-run';
  try {
    const file = visualReviewPath(w.groundId);
    if (!fs.existsSync(safePath(root, file))) {
      const photo = reviewPhotoInput(root, w.groundId);
      const next = photo.problem ? photo.problem + ' ' + photo.run
        : `Draw the native views with tools/course-review-pictures.mjs, then use node tools/course-review-run.mjs --ground ${w.groundId} --record.`;
      throw new Error("no reviewer's verdict. " + next);
    }
    record = readJson(root, file);
    errors.push(...verdictProblems(root, w, record, { publicRoot, historical }));
    if (!errors.length) byteVerification = verifyCandidateBytes(root, w, loadGround(root, w.groundId, publicRoot), publicRoot);
  } catch (e) { errors.push(e.message); }
  return { groundId: w.groundId, admittedBy: 'reviewer', review: record, byteVerification, ready: errors.length === 0, errors };
}

export function admitReviewed(root,w,{publicRoot='apps/golf/public'}={}){
  return inspectReview(root,w,publicRoot,false);
}
export function admitAdvisory(root, w, { publicRoot = 'apps/golf/public' } = {}) {
  return inspectReview(root, w, publicRoot, false, treeReleaseErrors(root, w.groundId, publicRoot));
}

/** Historical integrity can be inspected without admitting a release on an old verdict. */
export function verifyHistoricalReview(root,w,{publicRoot='apps/golf/public'}={}){
  const {ready,errors,byteVerification}=inspectReview(root,w,publicRoot,true);
  return {validHistory:ready,errors,byteVerification};
}

/** The reviewer's look recorded over the sheets it saw. An answered doubt on a sheet whose bytes did not change is
 * kept, so a look taken again does not undo the work on what stayed; a sheet that changed is a new picture. */
export function recordVerdicts({ groundId, graph, report, verdicts, previous = null, historical = false }) {
  if(!historical){
    if(report.schemaVersion!==2)throw Error('a current visual review needs a served candidate and native panels');
    verifyBlindLook(report,verdicts);
  }
  if (report.groundId !== groundId) throw new Error(`the sheets are ${report.groundId}'s`);
  const sheets = Object.fromEntries(report.sheets.map(sheet => [sheet.id, sheet.sha256]));
  const unknown = [...(verdicts.sheets ?? []), ...Object.keys(verdicts.doubts ?? {}), ...Object.keys(verdicts.cannotTell ?? {})].filter(id => !(id in sheets));
  if (unknown.length) throw new Error(`the verdicts name sheets that were not drawn: ${unknown.slice(0, 4).join(', ')}`);
  const looked = Object.keys(verdicts.looked ?? {}).filter(id => id in sheets);
  const carry = (list, before) => Object.fromEntries(Object.entries(list ?? {}).map(([id, reason]) => {
    if (typeof reason !== 'string' || reason.length < 10) throw new Error(`${id}: a doubt needs its reason in a sentence`);
    const old=before?.[id], oldView=previous?.capture?.sheets?.find(s=>s.id===id), view=report.sheets.find(s=>s.id===id);
    const same=old && reason===old.reason && previous?.drawn?.sheets?.[id]===sheets[id] &&
      (historical || (oldView && identity(oldView.plan)===identity(view.plan) && identity(oldView.panels)===identity(view.panels)));
    return [id,{reason,resolution:same?old.resolution??null:null,fault:same?old.fault??null:null,...(same&&old.disposition?{disposition:old.disposition}:{}),...(same&&old.evidence?{evidence:old.evidence}:{})}];
  }));
  const carried={};
  if(!historical){
    for(const [key,item] of Object.entries(previous?.carried??{})){
      if(!item.resolution || previous?.drawn?.sheets?.[item.sheet]===sheets[item.sheet])carried[key]=item;
    }
    for(const kind of ['doubts','cannotTell'])for(const [sheet,item] of Object.entries(previous?.[kind]??{})){
      if(!item.resolution && item.reason!==verdicts[kind]?.[sheet]){
        const original=kind+'@'+sheet;
        const key=carried[original] && carried[original].reason!==item.reason ? kind+'-'+identity(item.reason).slice(0,12)+'@'+sheet : original;
        carried[key]={...item,sheet,previousSheetSha256:previous.drawn.sheets[sheet]};
      }
    }
  }
  return {
    schemaVersion: historical?1:2, ...(historical?{}:{capture:report,blind:verdicts,carried}), groundId, courses: graph.courses.map(c => c.slug).sort(), groundManifestSha256: graph.courses[0].groundManifest.sha256,
    drawn: { drawnOn: report.drawnOn, gpu: report.gpu, sheets },
    reviewer: verdicts.reviewer, reviewedOn: verdicts.reviewedOn,
    looked: looked.sort(),
    doubts: carry(verdicts.doubts, previous?.doubts), cannotTell: carry(verdicts.cannotTell, previous?.cannotTell),
    open: previous?.groundManifestSha256 === graph.courses[0].groundManifest.sha256 ? previous.open ?? {} : {},
  };
}

/** A resolution or a fault on one doubt; each clears the other. */
export function answer(record, id, field, text, kind) {
  if (!kind && record.doubts[id] && record.cannotTell[id]) throw Error(id+': specify --kind doubts or --kind cannotTell');
  const item = kind ? record[kind]?.[id] : record.doubts[id] ?? record.cannotTell[id] ?? record.carried?.[id];
  if (!item) throw new Error(`${id} has no doubt to answer`);
  if (!nonempty(text) || text.length < ANSWER) throw new Error(`${id}: say it in a sentence (${ANSWER}+ characters)`);
  delete item.disposition;
  delete item.evidence;
  item.resolution = field === 'resolution' ? text : null;
  item.fault = field === 'fault' ? text : null;
  return record;
}

export function readCapturePointer(archive){
  const pointer=JSON.parse(fs.readFileSync(path.join(archive,'current.json'),'utf8')).directory;
  if(!/^[a-f0-9]{12}-[a-zA-Z0-9]+$/.test(pointer))throw Error('invalid private capture directory');
  return pointer;
}
const writeRecord = (root, groundId, record) => fs.writeFileSync(safePath(root, visualReviewPath(groundId)), `${JSON.stringify(record, null, 1)}\n`);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const args = process.argv.slice(2);
  const flag = name => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
  const pairs = name => args.flatMap((arg, i) => (arg === name ? [args[i + 1]] : [])).map(pair => { const at = pair.indexOf('='); return [pair.slice(0, at), pair.slice(at + 1)]; });
  const groundId = flag('--ground');
  if (!groundId) throw new Error('usage: visual-review.mjs --ground <id> [--record <verdicts.json> [--sheets <dir>] | --resolve id=why | --fault id=what | --open item=why | --check]');
  const w = assertWorkflow(readJson(root, `course-workflows/${groundId}/workflow.json`));
  const file = safePath(root, visualReviewPath(groundId));
  let record = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (flag('--record')) {
    const production = readJson(root, `course-workflows/${groundId}/production.json`);
    const archive=path.join(root,path.posix.dirname(production.courses[0].model.path),'cache','visual-review');
    const sheetsDir=flag('--sheets')??path.join(archive,readCapturePointer(archive));
    const report = JSON.parse(fs.readFileSync(path.join(sheetsDir, 'report.json'), 'utf8'));
    if (report.problems?.length) throw new Error(`the sheets were drawn with ${report.problems.length} problems: fix them and draw again`);
    const expected=reviewCandidate(root,groundId);
    const errors=reviewReportProblems(report,expected,sheetsDir);
    if(errors.length)throw Error(errors.join('\n'));
    const verdicts = JSON.parse(fs.readFileSync(path.resolve(flag('--record')), 'utf8'));
    record = recordVerdicts({ groundId, graph: loadGround(root, groundId, 'apps/golf/public'), report, verdicts, previous: record });
    writeRecord(root, groundId, record);
  }
  if (!record) throw new Error(`${groundId}: no visual review yet; draw the sheets and record the course-reviewer's look`);
  const changed = pairs('--resolve').length + pairs('--fault').length + pairs('--open').length;
  for (const [id,text] of pairs('--resolve')){
    answer(record,id,'resolution',text,flag('--kind'));
    if(record.schemaVersion===2){
      const evidence=flag('--evidence');
      if(!evidence)throw Error('give the supporting repository evidence with --evidence <path>');
      const item=flag('--kind')?record[flag('--kind')][id]:record.doubts[id]??record.cannotTell[id]??record.carried?.[id];
      item.evidence={path:evidence,sha256:fileDigest(root,evidence)};
    }
  }
  for (const [id,text] of pairs('--fault')) {
    answer(record,id,'fault',text,flag('--kind'));
    const item=flag('--kind')?record[flag('--kind')][id]:record.doubts[id]??record.cannotTell[id]??record.carried?.[id];
    if(flag('--needs-data')) {
      if(!flag('--next') || flag('--next').trim().length<20)throw Error('give the specific missing source in --needs-data and the evidence to obtain in --next');
      item.disposition={kind:'needs-data',source:flag('--needs-data'),next:flag('--next')};
    }
  }
  for (const [id, text] of pairs('--open')) { if (!nonempty(text) || text.length < ANSWER) throw new Error(`${id}: say why it is open in a sentence`); record.open[id] = text; }
  if (changed) writeRecord(root, groundId, record);
  const admitted = admitAdvisory(root, w);
  const doubts = [...Object.entries(record.doubts??{}),...Object.entries(record.cannotTell??{}),...Object.entries(record.carried??{})];
  console.log(JSON.stringify({ groundId, reviewedOn: record.reviewedOn, looked: record.looked.length, sheets: Object.keys(record.drawn.sheets).length,
    doubts: doubts.length, answered: doubts.filter(([, d]) => d.resolution || d.fault).length, faults: doubts.filter(([, d]) => d.fault).map(([id, d]) => `${id}: ${d.fault}`),
    admitted: admitted.ready, errors: admitted.errors }, null, 1));
  if (args.includes('--check') && !admitted.ready) process.exitCode = 1;
}
