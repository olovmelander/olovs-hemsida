import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { campusParts, checkGeometry } from './campus-geometry.mjs';
import { checkInventory, facilityReadiness, reviewErrors } from './facility-stage.mjs';
import { rebuildPlan } from '../course-rebuild.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const read=f=>JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
const dig=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function campus(ground) {
  const card=read('course-workflows/'+ground+'/ground.json');
  const inv=read(card.facilities.inventory), modelPath='apps/golf/public/models/'+ground+'/facilities-v1.json';
  const manifest=read(modelPath), parts=campusParts(path.join(root,'apps/golf/public',manifest.asset.url),manifest);
  const layer=read(inv.layers), models=card.routings.map(r=>({slug:r.slug,model:read(r.build+'/course-model.json')}));
  return {inv,manifest,parts,layer,models};
}

test('Tjusta mast keeps the separate narrow ladder below the wider guard',()=>{
  const {inv,manifest,parts}=campus('tjusta');
  const check=inv.geometry.find(c=>c.id==='mast-guard-and-lower-access');
  const source=parts.get(check.part);
  const verify=()=>checkGeometry(parts,[check],manifest.coordinateFrame);
  assert.deepEqual(verify(),[]);
  parts.set(check.part,source.filter(([,height])=>height>=30));
  assert.match(verify().join(' '),/missing measured part or level/);
  parts.set(check.part,[...source,[669160.07-manifest.coordinateFrame.originEasting+0.85,27,
    manifest.coordinateFrame.originNorthing-6611310.93]]);
  assert.match(verify().join(' '),/excluded source volume/);
});

test('Both real campuses pass the inventory; every routing has the same documented practice surfaces and mat centres',()=>{
  for (const [ground,count] of [['tjusta',15],['bro-hof',30]]) {
    const {inv,manifest,parts,layer,models}=campus(ground);
    assert.deepEqual(checkInventory(inv,manifest,parts,layer,models),[]);
    assert.equal(inv.equipment.matCentres.length,count);
    assert.ok(inv.unresolvedFootprints.length>0);
    const plan=rebuildPlan(ground).map(s=>s.id);
    assert.ok(plan.indexOf('facilities')>plan.indexOf('compile'));
    assert.ok(plan.indexOf('facilities')<plan.indexOf('stages'));
  }
});

test('A source-identified yard building remains on the map independently of legal title',()=>{
  const {inv,manifest,parts,layer,models}=campus('tjusta');
  const row=inv.identifiedFootprints.find(b=>b.id==='w48232870');
  assert.match(row.use,/residential/);
  assert.equal(row.legalTitle,'unverified');
  assert.ok(read(row.source).identifiedFootprints.some(b=>b.id===row.id && b.use===row.use));
  inv.unresolvedFootprints.push({...row,ownership:'unresolved'});
  assert.match(checkInventory(inv,manifest,parts,layer,models).join(' '),/duplicate source footprint/);
  inv.unresolvedFootprints.pop();
  row.source='undocumented';
  assert.match(checkInventory(inv,manifest,parts,layer,models).join(' '),/source survey/);
});

test('Lost traced target, missing facade association and the old oversize putting green fail',()=>{
  const {inv,manifest,parts,layer,models}=campus('tjusta');
  const check=()=>checkInventory(inv,manifest,parts,layer,models);
  const green=layer.features.find(x=>x.id==='practice-green-range').geometry.coordinates[0];
  const [e,n]=green[0], k=Math.sqrt(511/293.61);
  for (const p of green) {p[0]=e+(p[0]-e)*k; p[1]=n+(p[1]-n)*k;}
  assert.match(check().join('\n'),/practice-green-range area 51\d/);
  inv.buildings[0].facades.north.view='range-shelter-fake';
  assert.match(check().join('\n'),/clubhouse north: missing associated photo/);
  layer.features=layer.features.filter(x=>x.id!=='chipping-target-1');
  assert.match(check().join('\n'),/missing traced practice_green chipping-target-1/);
  models[0].model.scenery.mappedFeatures.find(f=>f.id==='field-marker-3').material='turf';
  assert.match(check().join('\n'),/wrong material for field-marker-3/);
  models[0].model.scenery.rangeFacilities.poles[0].height++;
  assert.match(check().join('\n'),/compiled range pole differs from survey range-pole-south/);
  layer.features.find(f=>f.id==='range-pole-north').geometry.coordinates[0]++;
  assert.match(check().join('\n'),/range pole differs from measured inventory: range-pole-north/);
  models[0].model.scenery.rangeFacilities.bays.pop();
  assert.match(check().join('\n'),/both modes need the individually placed mats/);
});

test('A measured crest and valid wing valleys pass; the original buried eaves and high rear shelter partition fail',()=>{
  const {inv,manifest,parts}=campus('tjusta');
  const frame=manifest.coordinateFrame;
  const check=()=>checkGeometry(parts,inv.geometry,frame);
  function point([e,n,deg],u,v,h) {
    const a=deg*Math.PI/180;
    return [e-frame.originEasting + u*Math.sin(a)-v*Math.cos(a), h, frame.originNorthing-n-u*Math.cos(a)-v*Math.sin(a)];
  }
  assert.deepEqual(check(),[]);
  // The tall return belongs to a separate mast. Moving the cap onto the yard's gravel rise fails.
  const silo = inv.geometry.find(x => x.id === 'silo-cap-laser-top');
  const moved = new Map(parts);
  moved.set(silo.part, parts.get(silo.part).map(([x,y,z]) => [x - 16.49,y,z - 2.04]));
  assert.match(checkGeometry(moved, [silo], frame).join('\n'), /silo-cap-laser-top: missing measured part or level/);
  moved.delete('farm-silo-mast/facade_silo_cap');
  assert.match(checkGeometry(moved, inv.geometry, frame).join('\n'), /mast-separate-laser-top: missing mesh/);
  const c=inv.geometry.find(x=>x.id==='wing-eaves-and-two-valleys');
  const roof=parts.get(c.part);
  roof.push(...Array(3).fill(point(c.frame,28.65,5.4,25.55)));
  assert.match(check().join('\n'),/geometry enters the excluded source volume/);
  roof.splice(-3);
  parts.delete('machine-hall/hall_opening');
  assert.match(check().join('\n'),/hall-east-opening: missing mesh/);
  parts.delete('machine-hall/falu');
  assert.match(check().join('\n'),/hall-red-cladding: missing mesh/);
  parts.delete('grey-hall/facade_sectional');
  assert.match(check().join('\n'),/cross-hall-north-sectional: missing mesh/);
  // The earlier sign sat at 20.96 m at both upper corners. A visible triangle
  // crossed the black roof near the rear corner. Probe both actual lower verges.
  for (const [end,v] of [['rear',0.15],['field',2.67]]) {
    const control=inv.geometry.find(x=>x.id==='range-board-'+end+'-clearance');
    const source=parts.get(control.part);
    const wrong=new Map([...parts,[control.part,[...source,point(control.frame,2.04,v,20.96)]]]);
    assert.match(checkGeometry(wrong,[control],frame).join('\n'),/measured face lacks the required roof clearance/);
  }
  parts.delete('range-shelter/facade_board');
  assert.match(check().join('\n'),/range-mat-side-distance-board: missing mesh/);
  const floors=inv.geometry.find(x=>x.id==='two-range-bay-thresholds');
  const previous=parts.get(floors.part).map(([x,y,z])=>[x, y>17.7 ? 17.74617 : y,z]);
  assert.match(checkGeometry(new Map([...parts,[floors.part,previous]]),[floors],frame).join('\n'),/two-range-bay-thresholds/);
  const s=inv.geometry.find(x=>x.id==='shelter-divider-under-roof');
  const partition=parts.get(s.part);
  partition.push(...Array(3).fill(point(s.frame,-3.3,-1.34,21.6)));
  assert.match(check().join('\n'),/partition stands through/);
});

test('Removals from the Bro Hof authored GLB and from its second routing cannot be hidden by map counts',()=>{
  const {inv,manifest,parts,layer,models}=campus('bro-hof');
  assert.deepEqual(checkGeometry(parts,inv.geometry,manifest.coordinateFrame),[]);
  parts.delete('range-targets/sign_green');
  assert.match(checkGeometry(parts,inv.geometry,manifest.coordinateFrame).join('\n'),/five-range-boards: missing mesh/);
  const c=inv.geometry.find(x=>x.id==='counted-mat-line');
  const mat=parts.get(c.part);
  const n=Math.min(...mat.map(p=>p[0]));
  parts.set(c.part,mat.filter(p=>p[0]>n+2));
  assert.match(checkGeometry(parts,[c],manifest.coordinateFrame).join('\n'),/expected 30/);
  models[1].model.scenery.mappedFeatures=models[1].model.scenery.mappedFeatures.filter(x=>x.id!=='range-target-3');
  assert.match(checkInventory(inv,manifest,parts,layer,models).join('\n'),/bro-hof-castle: compiled surface differs from trace range-target-3/);
});

test('Private comparisons and real reviewer outcomes are bound independently to the source, renderer, model and side',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'facility-proof-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=(name,text)=>{const f=path.join(dir,name);fs.writeFileSync(f,text);return f;};
  const source=file('source','synthetic reference bytes'), comparison=file('front-comparison.png','synthetic paired image');
  const ctx={inventory:file('inventory','fixture inventory'),renderer:file('renderer','fixture renderer')};
  const inv={photos:[{id:'ref',file:'source',sha256:dig(source)}],views:[{id:'front',facility:'house',photo:'ref',bearing:12}]};
  const manifest={asset:{sha256:'a'.repeat(64)}};
  const sheet={id:'front',file:'front-comparison.png',sha256:dig(comparison),photo:'ref',photoSha256:dig(source),modelSha256:manifest.asset.sha256,bearing:12,facility:'house'};
  const evidence={schemaVersion:1,inventorySha256:dig(ctx.inventory),rendererSha256:dig(ctx.renderer),comparisons:[sheet]};
  const record=()=>file('comparisons.json',JSON.stringify(evidence));
  const view={id:'front',modelSha256:sheet.modelSha256,photoSha256:sheet.photoSha256,sheetSha256:sheet.sha256,outcome:'qualified',observation:'Visible entrance matches.',limitation:'Back wall is unseen.'};
  const review={schemaVersion:1,reviewer:'test reviewer',reviewedOn:'2026-12-06',views:[view]};
  const check=()=>reviewErrors(inv,ctx,manifest,dir,dir,review).join('\n');
  record(); assert.equal(check(),'');
  sheet.bearing=99;record();assert.match(check(),/wrong-side/);
  sheet.bearing=12;record();view.limitation='';assert.match(check(),/stale or open/);
  view.limitation='Unknown yard side';file('front-comparison.png','modified image');assert.match(check(),/changed or wrong-side/);
  file('front-comparison.png','synthetic paired image');file('source','different bytes');assert.match(check(),/changed private source/);
  file('source','synthetic reference bytes');file('renderer','new renderer');assert.match(check(),/another inventory/);
});

test('Doctor reports a missing private reference as a grounded actionable finding and writes no receipt',t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'facility-no-photos-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const r=facilityReadiness('tjusta',{root,privateRoot:tmp,preview:tmp});
  assert.equal(r.ok,false);
  assert.ok(r.findings.some(f=>f.about==='facilities' && f.level==='broken' && f.text.includes('photo-course-view-2') && f.run.includes('--ground tjusta')));
  assert.deepEqual(fs.readdirSync(tmp),[]);
});
