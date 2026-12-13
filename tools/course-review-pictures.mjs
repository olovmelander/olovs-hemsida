#!/usr/bin/env node
/* Draw the release camera plan on the served build. Each private archive contains native
   panels, dated source photographs, measured case comparisons and its own report. An
   incomplete selection leaves the current full review pointer intact.

   BANVY_GPU=1 node tools/course-review-pictures.mjs --ground <id> [--base <url>] [--holes 1,2]
   See docs/course-visual-review.md for inputs, blind admission and controlled cases. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { browserArgs, browserExecutable, GPU } from './browser-args.mjs';
import { fileDigest } from '../packages/course-workflow/io.mjs';
import { identity, reviewCandidate, verifyServed } from '../packages/course-workflow/visual-candidate.mjs';
import { collectCases } from '../packages/course-workflow/render-cases.mjs';
import { decodeReviewImage, displayedPanels, displayedPanelProof, imageReceipt, reviewReportProblems, siteCameraAngles } from '../packages/course-workflow/visual-proof.mjs';
import { detailedSitePoints, fitDetailedSite, measureDetailedSite } from '../packages/course-workflow/site-camera.mjs';
import { groundRoutings } from './course-rebuild.mjs';
import { PIXI } from '../packages/course-geo/toolchain/mapping-environment.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* Frames drawn after a view settles before it is taken: the temporal AA's history fills in about a dozen. */
const TAA_FRAMES = 16;
const args = process.argv.slice(2);
const flag = name => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const sheetId = (slug, hole) => `${slug}-h${String(hole).padStart(2, '0')}`;

/* Where the approach is drawn from: on the course's own shot plan (V3D.strategyCheck's line, the landings the
   caddie plays round the trees, ending at the pin), as far from the pin as the app's approach camera stands (24 m
   behind the point 80% along the hole), measured back along the plan. The app's camera stands on the hole's line,
   which on a dogleg runs through the wood the hole is played round: the blind review of Tjusta (6 December) doubted
   the 8th's approach, where only trees showed, and could not tell whether the 11th's pond was there. Never further
   than APPROACH_MOST_METRES: the sheet shows this view at two thirds of its size, and from 115 m a flag was three
   pixels there and a green a pale ring (the 5th, 7th and 11th, the second blind review of 6 December). */
export const APPROACH_MOST_METRES = 80;

export function setCaptureGuide(enabled) {
  if (V3D.caddie().strategyOn === enabled) return null;
  document.getElementById('strategyBtn').click();
  if (V3D.caddie().strategyOn !== enabled) throw Error('Could not set the shot guide for this capture');
  return document.getElementById('toast')?.textContent || null;
}

export function captureGuideNoticeGone(message) {
  const toast = document.getElementById('toast');
  return !toast || toast.textContent !== message ||
    (!toast.classList.contains('show') && getComputedStyle(toast).opacity === '0');
}

async function waitForGuideNotice(page, message) {
  // The photographer clicked the real button. Let only that acknowledgement
  // fade before the native picture. Any later app notice remains visible.
  if (message) await page.waitForFunction(captureGuideNoticeGone, message, { polling: 50, timeout: 10000 });
}

function setApproachCamera({camera: [x,z], pin: [px,pz]}) {
  V3D.setView(x, V3D.probeH(x,z) + 15, z, px, V3D.probeH(px,pz) + 1.5, pz);
}
// This function also runs inside the player page. All alternatives are real, rated tee marks.
// A blocked default tee can still have a playable approach from a different tee on this hole.
export function approachPlanForHole(n) {
  const h=V3D.HOLES[n-1], pin=h.pin??h.green.c, attempts=[];
  for(const tee of [undefined,...(h.tees?.marks??[]).map((_,i)=>i)]){
    const plan=V3D.strategyCheck(n,tee), tip=plan?.line?.at(-1);
    const reachesPin=tip && Math.hypot(tip[0]-pin[0],tip[1]-pin[1])<=1;
    if(plan?.status==='playable' && plan.line.length>=2 && reachesPin)return {line:plan.line,tee:tee??'player-default',pin};
    attempts.push({tee:tee??'player-default',status:plan?.status??'unavailable',points:plan?.line?.length??0});
  }
  throw Error('hole '+n+' has no playable approach to its surveyed pin: '+JSON.stringify(attempts));
}
export function approachOnPlay(line) {
  if (!(line?.length >= 2)) return null;
  const length = line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0);
  const pin = line[line.length - 1];
  let left = Math.min(0.2 * length + 24, APPROACH_MOST_METRES);
  for (let i = line.length - 1; i > 0; i--) {
    const a = line[i], b = line[i - 1], run = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= run) return { camera: [a[0] + (b[0] - a[0]) * left / run, a[1] + (b[1] - a[1]) * left / run], pin };
    left -= run;
  }
  return { camera: [...line[0]], pin };
}

/* The photo panels of the ground's current outlines, drawn if they are not (6 December: a ground's first review
   sheets went to the reviewer without a photo because nobody had run the mapping stage's overlay plan, and a
   re-trace left the old outlines on the photo). The plan (production-mapping.mjs) names the review it draws, the
   pinned acquisition and the private cache, which stays in the checkout that fetched it; the review is read from this
   checkout, as the outlines being judged are. Overlays of the same review are kept; a new review gets a folder of its
   own beside the old ones, as the renderer never writes over evidence, and each hole reads the pinned report. */
export function ensureOverlays(groundId, root = ROOT, run = runMapping, preparedPlan) {
  const checkouts = [...new Set([root, mainCheckout(root)])];
  const planPath = preparedPlan || checkouts.map(c => path.join(c, 'output/course-workflow', groundId, 'stages/mapping/review/source-overlay-plan.json')).find(p => fs.existsSync(p));
  if (!planPath) return { status: 'no-plan' };
  const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
  const planRoot = preparedPlan ? root : path.resolve(path.dirname(planPath), '../../../../../..');
  const option = name => plan.command[plan.command.indexOf(name) + 1];
  const source = checkouts.find(c => fs.existsSync(path.join(c, plan.sourceDirectory)));
  if (!source) return { status: 'no-photo', sourceDirectory: plan.sourceDirectory };
  const review = path.join(planRoot, option('--review'));
  const reviewSha = sha256(fs.readFileSync(review));
  const base = path.join(source, option('--out'));
  const parent = path.dirname(base);
  const acquisitionSha=option('--acquisition-sha256');
  const renderer = path.join(root, 'packages/course-workflow/render-source-overlays.py');
  const rendererSha = sha256(fs.readFileSync(renderer, 'utf8').replaceAll('\r\n', '\n'));
  if(sha256(fs.readFileSync(path.join(planRoot,option('--acquisition'))))!==acquisitionSha)throw Error('changed source acquisition');
  const drawn = (fs.existsSync(parent) ? fs.readdirSync(parent) : []).filter(name => name.startsWith(path.basename(base)))
    .map(name => path.join(parent, name, 'report.json')).filter(file => fs.existsSync(file))
    .find(file => {
      const report=JSON.parse(fs.readFileSync(file, 'utf8'));
      return report.reviewSha256===reviewSha && report.acquisitionSha256===acquisitionSha && report.rendererSha256===rendererSha;
    });
  if (drawn) return { status: 'current', out: path.dirname(drawn), review };
  const named = fs.existsSync(base) ? `${base}-${reviewSha.slice(0, 12)}-${acquisitionSha.slice(0, 12)}-${rendererSha.slice(0, 12)}` : base;
  // A draw that was stopped leaves its folder without a report: no evidence, but the renderer will not write into
  // it, so the next run took the same name and stopped (Johannesberg, 13 December). Draw beside it instead.
  let out = named;
  for (let n = 2; fs.existsSync(out); n++) out = `${named}-${n}`;
  const command = [renderer, '--review', review,
    '--acquisition', path.join(planRoot, option('--acquisition')), '--acquisition-sha256', option('--acquisition-sha256'),
    '--source-dir', path.join(source, plan.sourceDirectory), '--out', out];
  run(command, source);
  return { status: 'drawn', out, review };
}

function runMapping(command, cwd) {
  execFileSync(PIXI, ['run', '--manifest-path', path.join(cwd, 'packages/course-geo/toolchain/pixi.toml'), '-e', 'mapping', '--frozen', 'python', ...command], { cwd, stdio: 'inherit' });
}

function mainCheckout(root) {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return path.dirname(common);
  } catch { return root; }
}

const freePort = () => new Promise(resolve => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

async function main() {
  const groundId = flag('--ground');
  if (!groundId) throw new Error('usage: course-review-pictures.mjs --ground <id> [--base <url>] [--holes 1,2]');
  if (!GPU) throw Error('BANVY_GPU=1 is required for release photographs');
  const { routings } = groundRoutings(groundId);
  if (!routings.length) throw new Error(`${groundId}: no published routing`);
  const only = flag('--holes')?.split(',').map(Number);
  const expected = reviewCandidate(ROOT,groundId);
  const views = expected.views, {candidate} = expected;
  const relative='output/course-production/'+groundId;
  fs.mkdirSync(path.join(ROOT,relative),{recursive:true});
  // --prepare-review requires a new path. Archive the resulting report even for a rejected pack.
  const ticket=fs.mkdtempSync(path.join(ROOT,relative,'release-photos-'));
  const overlayBuild=path.relative(ROOT,path.join(ticket,'mapping')).split(path.sep).join('/');
  execFileSync(process.execPath,[path.join(ROOT,'packages/course-workflow/production.mjs'),'--ground',groundId,'--prepare-review','--out',overlayBuild],{cwd:ROOT,stdio:'inherit'});
  const product=JSON.parse(fs.readFileSync(path.join(ROOT,overlayBuild,'mapping-report.json'),'utf8'));
  for(const route of candidate.routes)if(product.products.find(p=>p.slug===route.slug)?.packSha256!==candidate.packs[route.slug])
    throw Error('photo outlines were compiled for a different player pack: '+route.slug);
  const overlays=ensureOverlays(groundId,ROOT,runMapping,path.join(ROOT,overlayBuild,'review/source-overlay-plan.json'));
  if (!overlays.out) throw Error('missing current source overlays for '+groundId+' ('+overlays.status+')');
  const source = JSON.parse(fs.readFileSync(path.join(overlays.out,'report.json'),'utf8'));
  if (!overlays.review) throw Error('missing source mapping inputs');
  const currentReview=JSON.parse(fs.readFileSync(overlays.review,'utf8'));
  for(const entry of [...(currentReview.mappingInputs??[]).flatMap(r=>[r.model,r.card]),...(currentReview.sourceEvidence??[])]){
    if(fileDigest(ROOT,entry.path)!==entry.sha256)throw Error('source overlay was drawn for an earlier revision of '+entry.path);
  }
  if (source.groundId!==groundId || source.errors?.length) throw Error('invalid source overlay report');
  const photos = new Map();
  for(const plan of views.filter(v=>v.kind==='hole' && (!only || only.includes(v.hole)))){
    const panel=source.panels.find(p=>p.id===plan.id);
    if(panel?.status!=='rendered-awaiting-review'||!(panel.displayCoverageFraction>=.95)||panel.image!==plan.id+'.png')throw Error('missing or incomplete photograph for '+plan.id);
    const file=path.join(overlays.out,panel.image), bytes=fs.readFileSync(file);
    if(sha256(bytes)!==panel.sha256)throw Error('changed source overlay '+plan.id);
    const windows=panel.sourceWindows.map(w=>({id:w.id,sha256:w.sha256,captured:[...new Set(w.sources.map(s=>s.capturedAt?.slice(0,10)))].sort()}));
    photos.set(plan.id,{file,sha256:panel.sha256,acquisitionSha256:source.acquisitionSha256,rendererSha256:source.rendererSha256,reviewSha256:source.reviewSha256,coverage:panel.displayCoverageFraction,windows});
  }
  console.log(`photo overlays: ${overlays.status}${overlays.out ? ` (${overlays.out})` : ''}`);
  const archive = path.join(ROOT, routings[0].build, 'cache', 'visual-review');
  fs.mkdirSync(archive,{recursive:true});
  const out = fs.mkdtempSync(path.join(archive,identity(candidate).slice(0,12)+'-'));

  let base = flag('--base'), server = null;
  if (!base) {
    const dist = path.join(ROOT, 'apps/golf/dist');
    const published = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/golf/public/courses/index.json'), 'utf8'));
    const built = JSON.parse(fs.readFileSync(path.join(dist, 'courses/index.json'), 'utf8'));
    for (const { slug } of routings) {
      const want = published.courses.find(c => c.slug === slug)?.sha256, have = built.courses.find(c => c.slug === slug)?.sha256;
      if (!want || want !== have) throw new Error(`${slug}: apps/golf/dist is not a build of what is published; run pnpm --filter @banvy/golf build`);
    }
    const port = await freePort();
    server = spawn(process.execPath, [path.join(ROOT, 'tools/serve.mjs'), dist, String(port)], { stdio: 'ignore' });
    base = `http://127.0.0.1:${port}/`;
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
  base = base.replace(/\/?$/, '/');
  const problems = [], sheets = [];
  let served, cases;
  const single=(plan,receipt,extra={})=>sheets.push({id:plan.id,plan,...receipt,panels:[receipt],...extra});
  const watch = (page, where) => {
    page.on('pageerror', error => problems.push(`${where}: ${String(error).split('\n')[0].slice(0, 240)}`));
    /* a static server has no /api/health; the app's probe of it is not the course's fault */
    page.on('console', message => { if (message.type() === 'error' && !(message.location()?.url ?? '').endsWith('/api/health')) problems.push(`${where}: ${message.text().split('\n')[0].slice(0, 240)}`); });
  };
  const browser = await chromium.launch({ ...browserExecutable(), args: browserArgs() });
  const started = Date.now();
  try {
    served=await verifyServed(base,candidate,path.join(ROOT,'apps/golf/dist'));
    for (const routing of routings) {
      const catalogue = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/golf/public/courses/index.json'), 'utf8')).courses.find(c => c.slug === routing.slug);
      const count = Array.isArray(catalogue?.holes) ? catalogue.holes.length : Number(catalogue?.holes ?? 18);
      const holes = Array.from({ length: count }, (_, i) => i + 1).filter(n => !only || only.includes(n));
      const shots = new Map(holes.map(n => [n, {}]));

      /* Detaljerad 3D: one boot, then every hole from its tee and from above. det=1 pins the clock, the weather
         and the seeds; aa=traa keeps the temporal AA a high-quality desktop draws with, and with it the water's
         mirror of its shores, which det=1 alone leaves out (MSAA): the first look at Bro Hof took a pond drawn
         without it for ice (27 November). The settle waits out the AA's history after every jump. */
      const detailed = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
      detailed.setDefaultTimeout(240000);
      watch(detailed, `${routing.slug} Detaljerad 3D`);
      await detailed.goto(`${base}?bana=${routing.slug}&karta=0&hal=${holes[0]}&vy=tee&ljus=dag&q=hi&qualitylock=1&det=1&aa=traa&ren=1`, { waitUntil: 'load' });
      await detailed.waitForSelector('#boot.done');
      const settle = async () => {
        const f = await detailed.evaluate(() => window.V3D.frame());
        await detailed.waitForFunction(f0 => { const V = window.V3D; return V.frame() >= f0 + 2 && V.settled() && (V.v2Terrain().adapter?.stream?.loadingTiles ?? 0) === 0; }, f, { polling: 50 });
        const f1 = await detailed.evaluate(() => window.V3D.frame());
        await detailed.waitForFunction(([f0, n]) => window.V3D.frame() >= f0 + n && window.V3D.settled(), [f1, TAA_FRAMES], { polling: 20 });
        await detailed.evaluate(() => window.V3D.prepareCapture());
      };
      if(await detailed.evaluate(()=>V3D.course().slug)!==routing.slug) throw Error('detailed view opened the wrong routing');
      const plans=new Map();
      for(const n of holes) plans.set(n,await detailed.evaluate(approachPlanForHole,n));
      for (const n of holes) {
        for (const [view, cam] of [['tee', 'tee'], ['top', 'top'], ['green', 'green']]) {
          await detailed.evaluate(([hole, mode]) => { window.V3D.goHole(hole, true, true); window.V3D.setCam(mode, true); }, [n, cam]);
          const approach = view === 'green' && approachOnPlay(plans.get(n).line);
          const guideNotice = await detailed.evaluate(setCaptureGuide, !approach);
          if (approach) await detailed.evaluate(setApproachCamera, approach);
          await Promise.all([settle(), waitForGuideNotice(detailed, guideNotice)]);
          if(approach)shots.get(n).camera={...approach,tee:plans.get(n).tee,surveyedPin:plans.get(n).pin,distance:Math.hypot(approach.camera[0]-approach.pin[0],approach.camera[1]-approach.pin[1]),fromShotPlan:true,shotGuide:await detailed.evaluate(()=>V3D.caddie().strategyOn)};
          shots.get(n)[view] = await detailed.locator('body > canvas').screenshot({ type: 'jpeg', quality: 88 });
        }
      }
      if(!only) {
        const extras=views.filter(v=>v.slug===routing.slug && (v.kind==='detailed'||v.kind.startsWith('winter-')));
        for(const v of extras) {
          const winter=v.kind.startsWith('winter-');
          await detailed.evaluate(([v,winter])=>{
            V3D.goHole(v.hole,true,true);
            if(winter)V3D.setPreset('winter');
            if(!v.at)V3D.setCam(v.kind==='winter-crowns'?'green':'tee',true);
          },[v,winter]);
          let sitePoints;
          if(v.at) {
            sitePoints=await detailed.evaluate(detailedSitePoints,v);
            const setup=await detailed.evaluate(v=>{
              const [x,z]=v.at, span=Math.max(v.span,14), y=V3D.probeH(x,z), height=v.targetHeight??0;
              return {pos:[x-span*.52,y+span*.56+height*.4,z-span*.95],look:[x,y+height*.42,z],
                fov:V3D.flightState().fov,viewport:[innerWidth,innerHeight]};
            },v);
            const pose=fitDetailedSite({...setup,points:sitePoints});
            await detailed.evaluate(({pos,look})=>V3D.setView(...pos,...look),pose);
          }
          await settle();
          const info=await detailed.evaluate(isWinter=>{
            const state = V3D.winter();
            return {camera:V3D.camInfo(),winter:state.snow>0,shotGuide:V3D.caddie().strategyOn,
              ...(isWinter ? {branchCoverage:state.bareDrawn ? state.branchCoverage : null} : {})};
          },winter);
          if(sitePoints) Object.assign(info.camera,await detailed.evaluate(measureDetailedSite,sitePoints));
          if (winter && (!info.branchCoverage || info.branchCoverage.opaque.length)) {
            problems.push(v.id+': bare branches lack single-sample coverage: '+(info.branchCoverage?.opaque.join(', ') || 'winter materials unavailable'));
          }
          single(v,imageReceipt(out,v.id+'.jpg',await detailed.locator('body > canvas').screenshot({type:'jpeg',quality:90}),v.panels[0]),info);
        }
      }
      await detailed.close();
      if(!only){
        const v=views.find(v=>v.slug===routing.slug && v.kind==='phone-low');
        const phone=await browser.newPage({viewport:{width:412,height:915},deviceScaleFactor:1,isMobile:true,hasTouch:true,serviceWorkers:'block'});
        watch(phone,routing.slug+' detailed phone');
        await phone.goto(base+'?bana='+routing.slug+'&karta=0&hal=1&ljus=dag&q=lo&qualitylock=1&det=1&ren=1');
        await phone.waitForSelector('#boot.done',{timeout:240000});
        await phone.waitForFunction(()=>V3D.quality().lowq && V3D.settled() && !V3D.v2Terrain().adapter?.stream?.loadingTiles);
        await phone.evaluate(()=>V3D.prepareCapture());
        const mobile={device:'browser-emulation',quality:'low'};
        single(v,imageReceipt(out,v.id+'.jpg',await phone.locator('body > canvas').screenshot({type:'jpeg',quality:90}),v.panels[0]),{...mobile,shotGuide:await phone.evaluate(()=>V3D.caddie().strategyOn)});
        const near=views.find(view=>view.slug===routing.slug && view.kind==='phone-low-approach');
        const camera=shots.get(near.hole).camera;
        const guideNotice = await phone.evaluate(setCaptureGuide,false);
        await phone.evaluate(setApproachCamera,camera);
        const first=await phone.evaluate(()=>V3D.frame());
        await phone.waitForFunction(f=>V3D.frame()>=f+4 && V3D.settled() && !V3D.v2Terrain().adapter?.stream?.loadingTiles,first);
        await Promise.all([phone.evaluate(()=>V3D.prepareCapture()),waitForGuideNotice(phone,guideNotice)]);
        const framing=await phone.evaluate(n=>{
          const h=V3D.HOLES[n-1],project=([x,z])=>V3D.project(x,V3D.terrainH(x,z),z);
          return {shotGuide:V3D.caddie().strategyOn,viewport:[innerWidth,innerHeight],flag:V3D.flagScreen(n),
            greenInFrame:h.green.ring.filter(p=>project(p).visible).length/h.green.ring.length};
        },near.hole);
        single(near,imageReceipt(out,near.id+'.jpg',await phone.locator('body > canvas').screenshot({type:'jpeg',quality:90}),near.panels[0]),{...mobile,camera:{...camera,...framing}});
        await phone.close();
      }

      /* Lätt 3D: one start, then every hole as the golfer's phone shows it */
      const map = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      map.setDefaultTimeout(120000);
      watch(map, `${routing.slug} Lätt 3D`);
      await map.goto(`${base}?bana=${routing.slug}&karta=1&hal=${holes[0]}`, { waitUntil: 'load' });
      await map.waitForFunction(() => globalThis.V3DMap?.stats().frames > 0);
      for (const n of holes) {
        await map.evaluate(hole => window.V3DMap.goHole(hole), n);
        for (let i = 0; i < 2; i++) {
          await map.waitForFunction(() => { const s = V3DMap.stats(); return s.busy === 0 && !V3DMap.state.flight; }, null, { polling: 100 });
          await map.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        }
        await map.waitForTimeout(900);
        shots.get(n).map = await map.screenshot({ type: 'jpeg', quality: 88 });
      }
      if(await map.evaluate(()=>V3DMap.course.slug)!==routing.slug) throw Error('map opened the wrong routing');
      const siteViews=only?[]:views.filter(v=>v.slug===routing.slug && v.kind==='map');
      if(siteViews.length){
        await map.evaluate(hole=>V3DMap.goHole(hole),siteViews[0].hole);
        await map.waitForFunction(()=>V3DMap.stats().busy===0 && !V3DMap.state.flight);
      }
      for(const v of siteViews){
        const paired=sheets.find(sheet=>sheet.id===v.id.replace(/-map$/, '-detailed'));
        const worldCamera=await map.evaluate(({pos,look})=>{
          const world=([x,y,z])=>{const [e,s]=V3DMap.course.frame.toWorld(x,z);return [e,y,s];};
          return {pos:world(pos),look:world(look)};
        },paired.camera);
        const angles=siteCameraAngles(worldCamera);
        if (!angles) throw Error(v.id+': matching detailed site camera has no direction');
        const mapCamera=await map.evaluate(([v,angles])=>{
          const {state,camera,course,store,invalidate}=V3DMap;
          state.flight=null;state.follow=false;
          const points=v.corners.flatMap(c=>{
            const [x,z]=course.frame.toWorld(...c), y=store.heightAt(x,z)*state.exaggeration;
            return [[x,y,z],[x,y+(v.targetHeight??0),z]];
          });
          camera.fit(points,{...angles,insets:{left:24,right:24,top:238,bottom:200},minDistance:45});
          camera.update(); invalidate();
          const box=points.map(p=>camera.project(...p));
          const xs=box.map(p=>p.x), ys=box.map(p=>p.y);
          const pack=([x,y,z])=>{const [px,pz]=course.frame.toPack(x,z);return [px,y,pz];};
          return {viewport:[camera.state.width,camera.state.height],projected:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)],distance:camera.state.distance,
            pos:pack(camera.derived.eye),look:pack([camera.state.x,camera.state.y,camera.state.z])};
        },[v,angles]);
        await map.waitForFunction(()=>V3DMap.stats().busy===0 && !V3DMap.state.flight);
        await map.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        single(v,imageReceipt(out,v.id+'.jpg',await map.screenshot({type:'jpeg',quality:90}),v.panels[0]),{camera:mapCamera});
      }
      await map.close();

      /* One sheet a hole, at most 1,560 px a side: a reader shrinks a larger picture before it looks, and the first
         sheets, four panels in a row 3,300 px wide, left the phone's panel 100 px wide. The two desktop views across
         the top; below, the phone's tall panel beside the approach to the green and the photo (6 December: from a
         whole hole from above the blind review could not see a green under its hole's badge, nor two small bunkers
         in front of another, so each green complex has its own panel now). */
      const sheet = await browser.newPage({ viewport: { width: 1560, height: 1560 }, deviceScaleFactor: 1 });
      for (const n of holes) {
        const id=sheetId(routing.slug,n), photo=photos.get(id).file;
        const img = (bytes, type) => `data:${type};base64,${bytes.toString('base64')}`;
        const panel = (title, src) => `<figure><figcaption>${title}</figcaption>${src ? `<img src="${src}">` : '<div class="none">inget foto med konturer för hålet</div>'}</figure>`;
        await sheet.setContent(`<!doctype html><meta charset="utf-8"><style>
          body { margin: 0; width: 1560px; height: 1560px; background: #14181a; color: #e8ece8; font: 600 22px system-ui, sans-serif; overflow: hidden; }
          header { height: 40px; padding: 8px 14px 0; box-sizing: border-box; }
          main { display: flex; flex-direction: column; gap: 10px; padding: 0 10px 10px; height: 1510px; box-sizing: border-box; }
          .row { display: flex; gap: 10px; min-height: 0; }
          .top { height: 456px; } .top figure { flex: 1; }
          .below { flex: 1; } .phone { width: 480px; flex: none; }
          .stack { flex: 1; display: flex; flex-direction: column; gap: 10px; min-width: 0; } .stack figure { flex: 1; }
          figure { margin: 0; display: flex; flex-direction: column; min-height: 0; min-width: 0; }
          figcaption { font: 500 16px system-ui, sans-serif; color: #b8c2bc; margin: 0 0 4px; }
          img { flex: 1; min-height: 0; width: 100%; object-fit: contain; object-position: left top; display: block; }
          .none { flex: 1; display: grid; place-items: center; background: #22282b; border-radius: 6px; color: #8a948e; }
        </style><header>${catalogue?.name ?? routing.slug} · hål ${n}</header><main>
          <div class="row top">
            ${panel('Detaljerad 3D, från tee', img(shots.get(n).tee, 'image/jpeg'))}
            ${panel('Detaljerad 3D, ovanifrån', img(shots.get(n).top, 'image/jpeg'))}
          </div>
          <div class="row below">
            <div class="phone">${panel('Lätt 3D, hålet', img(shots.get(n).map, 'image/jpeg'))}</div>
            <div class="stack">
              ${panel('Detaljerad 3D, inspel mot greenen', img(shots.get(n).green, 'image/jpeg'))}
              ${panel('Foto med de spårade konturerna', photo ? img(fs.readFileSync(photo), 'image/png') : null)}
            </div>
          </div>
        </main>`, { waitUntil: 'load' });
        const rectangles=await sheet.evaluate(displayedPanels);
        const bytes = await sheet.screenshot({ type: 'jpeg', quality: 86 }), composite=decodeReviewImage(bytes);
        const plan=views.find(v=>v.id===id), approach=views.find(v=>v.id===id+'-approach'), shot=shots.get(n);
        if(rectangles.length!==plan.panels.length)throw Error(id+': an expected image is absent from the composite');
        const panels=plan.panels.map((role,i)=>{
          const {file,...source}=photos.get(id);
          const native=role==='photo'?fs.readFileSync(file):shot[role==='approach'?'green':role];
          const receipt=imageReceipt(out,id+'-'+role+(role==='photo'?'.png':'.jpg'),native,role);
          const onSheet=displayedPanelProof(composite,decodeReviewImage(native),rectangles[i]);
          return {...receipt,onSheet,...(role==='photo'?{source}:{})};
        });
        sheets.push({id,plan,...imageReceipt(out,id+'.jpg',bytes,'summary'),panels});
        const {onSheet,...nativeApproach}=panels.find(p=>p.role==='approach');
        single(approach,nativeApproach,{camera:shot.camera});
      }
      await sheet.close();
      console.log(`${routing.slug}: ${holes.length} holes drawn in both modes with their source photographs`);
    }
    if(!only && !problems.length)cases=await collectCases(ROOT,base,out,candidate);
  } finally {
    await browser.close();
    server?.kill();
  }
  const published = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/golf/public/courses/v2-index.json'), 'utf8')).courses.filter(c => c.groundId === groundId);
  const report = { schemaVersion: 2, candidate, served, cases, groundId, drawnOn: new Date().toISOString().slice(0, 10), gpu: GPU, seconds: Math.round((Date.now() - started) / 1000),
    courses: published.map(c => c.slug).sort(), sheets, problems };
  if(!only) problems.push(...reviewReportProblems(report,expected,out));
  fs.writeFileSync(path.join(out, 'report.json'), `${JSON.stringify(report, null, 1)}\n`);
  console.log(`${sheets.length} sheets in ${report.seconds} s: ${path.relative(ROOT, out)}${problems.length ? `\n${problems.length} problems:\n  ${problems.slice(0, 12).join('\n  ')}` : ''}`);
  if(problems.length) throw Error(problems.join('\n'));
  if(!only)fs.writeFileSync(path.join(archive,'current.json'),JSON.stringify({directory:path.basename(out)})+'\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
