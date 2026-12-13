#!/usr/bin/env node
// The same read-only evidence check runs before copying a campus, in rebuild and in doctor.
// The reference photographs and CPU comparison sheets live under a private root only.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateFacilityManifest } from './validate-facility-glb.mjs';
import { campusParts, checkGeometry } from './campus-geometry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const eq = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const area = ring => Math.abs(ring.reduce((s,[x,y],i) => {
  const [u,v] = ring.at(i-1); return s+u*y-x*v;
},0))/2;
const offset = (ring, frame) => ring.map(([e,n]) => [+(e-frame.originEasting).toFixed(2), +(frame.originNorthing-n).toFixed(2)]);
const cornersMatch = (a,b) => a.length===b.length && a.every(([x,y],i)=>Math.hypot(x-b[i][0],y-b[i][1]) < 0.035);
const sides = ['north','east','south','west'];

function groundFiles(ground, root) {
  const cardPath = path.join(root,'course-workflows',ground,'ground.json');
  const card = fs.existsSync(cardPath) && json(cardPath);
  const conf = card?.facilities;
  if (!conf) return null;
  if (!conf.builder || !conf.inventory) throw Error('ground card must name the facility builder and inventory');
  const inventory = path.join(root,conf.inventory);
  const build = path.dirname(path.dirname(conf.inventory));
  return { card, inventory, builder: path.join(root,conf.builder), build,
    home: path.dirname(inventory), renderer:path.join(root,'tools/facility-pipeline/preview-facility-glb.py'), preview: path.join(root,build,'cache/facility-review'),
    candidate: path.join(root,build,'cache/facilities'), publicRoot:path.join(root,'apps/golf/public') };
}

export function checkInventory(inv, manifest, parts, layer, models) {
  const errors = [];
  if (inv.schemaVersion!==1 || inv.groundId!==manifest.groundId) errors.push('facility inventory belongs to another ground or schema');
  const unique = (rows, label) => {
    const ids = rows.map(x=>typeof x==='string'?x:x.id);
    if (new Set(ids).size!==ids.length || ids.some(x=>!x)) errors.push('missing or duplicate '+label+' identity');
    return new Set(ids);
  };
  const expected = unique(inv.parts,'required part'), built = unique(manifest.facilities,'model part');
  for (const id of expected) if (!built.has(id)) errors.push('missing required facility '+id);
  for (const id of built) if (!expected.has(id)) errors.push('facility missing from inventory: '+id);
  const photos = unique(inv.photos,'photo'), views = unique(inv.views,'view');
  unique(inv.buildings,'building');
  const identifiedFootprints=inv.identifiedFootprints ?? [];
  unique([...inv.unresolvedFootprints,...identifiedFootprints],'source footprint');
  for (const b of identifiedFootprints) if (!b.use || !b.legalTitle || !b.source || !inv.surveys.some(s=>s.file===b.source))
    errors.push(b.id+': identified footprint needs a documented use, legal title disposition and source survey');
  unique(inv.practiceSurfaces,'practice surface'); unique(inv.geometry,'geometry probe');
  for (const p of inv.photos) if (!p.source || !p.file || !/^[0-9a-f]{64}$/.test(p.sha256) ||
    !p.dateBasis || (p.captured!==null && !/^\d{4}-\d{2}-\d{2}$/.test(p.captured))) errors.push('incomplete source/date evidence '+p.id);
  for (const v of inv.views) if (!built.has(v.facility) || !photos.has(v.photo) || !Number.isFinite(v.bearing) ||
    v.bearing<0 || v.bearing>=360 || !v.detail) errors.push('invalid photo association '+v.id);
  for (const b of inv.buildings) {
    const f = manifest.facilities.find(x=>x.id===b.id);
    if (!f || !eq(f.sourceBuildingIds,b.replaces) || !b.use || !b.levels || !['club-use','unresolved','other-use'].includes(b.ownership))
      errors.push(b.id+': missing building, measured levels, source footprint or use decision');
    for (const side of sides) {
      const s=b.facades?.[side];
      if (s?.status==='from-photo') {
        if (![s.view,...(s.additionalViews??[])].every(id=>views.has(id) && inv.views.some(v=>v.id===id && v.facility===b.id)))
          errors.push(b.id+' '+side+': missing associated photo and CPU view');
      } else if (s?.status!=='estimated' || !s.detail) errors.push(b.id+' '+side+': give the photographed side or describe the estimate');
    }
  }
  for (const v of inv.views) if (!inv.buildings.some(b=>Object.values(b.facades).some(s=>s.view===v.id || s.additionalViews?.includes(v.id)))) errors.push('unassociated photo view '+v.id);
  const features = new Map(layer.features.map(f=>[f.id,f]));
  const frame = manifest.coordinateFrame;
  const station = layer.features.filter(f=>f.properties.kind==='range_bay_line');
  const equipment = inv.equipment;
  const flags = equipment.practiceFlags ?? [];
  const flagIds = unique(flags, 'practice flag');
  for (const f of layer.features.filter(f => f.properties.kind === 'practice_flag')) {
    if (!flagIds.has(f.id)) errors.push('unlisted practice flag in mapped layer: ' + f.id);
  }
  for (const flag of flags) {
    const f = features.get(flag.id);
    if (!equipment.practiceFlagSurvey || f?.properties.kind !== 'practice_flag' || f?.geometry.type !== 'Point' ||
        !eq(f.geometry.coordinates, flag.centre) || f.properties.parentFacilityId !== flag.targetId ||
        f.properties.sourceId !== equipment.practiceFlagSurvey) errors.push('practice flag differs from its surveyed target: ' + flag.id);
  }
  const poles = equipment.poles ?? [];
  const poleIds = unique(poles,'range pole');
  for (const f of layer.features.filter(f=>f.properties.kind==='range_pole')) {
    if (!poleIds.has(f.id)) errors.push('unlisted range pole in mapped layer: '+f.id);
  }
  for (const pole of poles) {
    const f=features.get(pole.id);
    if (!equipment.poleSurvey || f?.properties.kind!=='range_pole' || f?.geometry.type!=='Point' ||
      !eq(f.geometry.coordinates,pole.centre) || f.properties.heightMetres!==pole.heightMetres ||
      f.properties.sourceId!==equipment.poleSurvey) errors.push('range pole differs from measured inventory: '+pole.id);
  }
  if (!equipment.baysBasis || !equipment.nets || !equipment.boards || !equipment.targets ||
    !Array.isArray(equipment.matCentres) || equipment.matCentres.length!==equipment.bays || station.length!==1 ||
    station[0]?.properties?.placement!=='mat-centres' || !eq(station[0]?.geometry.coordinates,equipment.matCentres))
    errors.push('range stations, board/net/target disposition or traced station positions differ from the inventory');
  for (const {slug,model} of models) {
    const scenery = model.scenery;
    for (const b of identifiedFootprints) if (!model.infra.buildings.some(x=>x.id===b.id))
      errors.push(slug+': identified building missing its source footprint '+b.id);
    for (const b of inv.unresolvedFootprints) if (!b.use || b.ownership!=='unresolved' || !model.infra.buildings.some(x=>x.id===b.id))
      errors.push(slug+': unresolved building missing its source footprint or use disposition '+b.id);
    for (const {id,kind,material} of inv.practiceSurfaces) {
      const f=features.get(id);
      if (!f || f.properties.kind!==kind || f.geometry.type!=='Polygon') { errors.push(slug+': missing traced '+kind+' '+id); continue; }
      if (material && (f.properties.material!==material || !scenery.mappedFeatures.some(x=>x.id===id && x.material===material)))
        errors.push(slug+': wrong material for '+id+' (expected '+material+')');
      const ring=offset(f.geometry.coordinates[0],frame);
      // The compiler removes a closing duplicate. Preserve all remaining corners and the location.
      if (eq(ring[0],ring.at(-1))) ring.pop();
      const rings=kind==='range_field' ? scenery.range : kind==='range_fairway' ? scenery.fairways :
        (scenery.mappedFeatures.find(x=>x.id===id && x.kind===kind)?.rings ?? []);
      if (!rings.some(r=>cornersMatch(ring,r))) errors.push(slug+': compiled surface differs from trace '+id);
      const bounds=equipment.practiceAreaBoundsM2[id], squareMetres=area(ring);
      if (bounds && (squareMetres<bounds[0] || squareMetres>bounds[1])) errors.push(slug+': '+id+' area '+squareMetres.toFixed(1)+' m² exceeds the photo-measured range '+bounds.join('–'));
    }
    const bays=scenery.rangeFacilities;
    const flagged = (scenery.mappedFeatures ?? []).filter(f => f.practiceFlag);
    if (flagged.length !== flags.length) errors.push(slug + ': wrong number of practice flags');
    for (const flag of flags) {
      const point = flagged.find(f => f.id === flag.targetId && f.kind === 'practice_green')?.practiceFlag;
      if (point?.id !== flag.id || point.sourceId !== equipment.practiceFlagSurvey || !eq(point.c, offset([flag.centre],frame)[0]))
        errors.push(slug + ': compiled practice flag differs from survey ' + flag.id);
    }
    const compiledPoles=bays?.poles??[];
    if (compiledPoles.length!==poles.length) errors.push(slug+': wrong number of range poles');
    for (const pole of poles) {
      const row=compiledPoles.find(x=>x.id===pole.id);
      if (!row || !eq(row.c,offset([pole.centre],frame)[0]) || row.height!==pole.heightMetres ||
          row.sourceId!==equipment.poleSurvey) errors.push(slug+': compiled range pole differs from survey '+pole.id);
    }
    if (bays?.placement!=='mat-centres' || !cornersMatch(offset(equipment.matCentres,frame),bays?.bays??[]) ||
      bays.dividers!==station[0]?.properties.dividers || bays.authoredPart!==station[0]?.properties.authoredPart)
      errors.push(slug+': both modes need the individually placed mats from the inventory');
  }
  return [...errors,...checkGeometry(parts,inv.geometry,frame)];
}

export function reviewErrors(inv, ctx, manifest, privateRoot, preview, review, requireReview=true) {
  const errors = [], comparisons = path.join(preview,'comparisons.json');
  for (const p of inv.photos) {
    const file=path.resolve(privateRoot,p.file);
    if (!fs.existsSync(file) || sha(file)!==p.sha256) errors.push(p.id+': missing or changed private source '+p.file);
  }
  if (!fs.existsSync(comparisons)) return [...errors,'missing private CPU photo comparisons in '+preview];
  const evidence=json(comparisons);
  if (evidence.schemaVersion!==1 || evidence.inventorySha256!==sha(ctx.inventory) || evidence.rendererSha256!==sha(ctx.renderer)) errors.push('CPU comparisons describe another inventory');
  if (requireReview && (review?.schemaVersion!==1 || !review.reviewer?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(review.reviewedOn)))
    errors.push('missing named and dated photo/model review');
  for (const v of inv.views) {
    const sheets=evidence.comparisons.filter(x=>x.id===v.id), entries=(review?.views??[]).filter(x=>x.id===v.id);
    const s=sheets[0], r=entries[0], p=inv.photos.find(x=>x.id===v.photo);
    if (sheets.length!==1 || !s || s.file!==v.id+'-comparison.png' || !fs.existsSync(path.join(preview,s.file)) ||
      sha(path.join(preview,s.file))!==s.sha256 || s.bearing!==v.bearing || s.photo!==v.photo ||
      s.photoSha256!==p?.sha256 || s.modelSha256!==manifest.asset.sha256 || s.facility!==v.facility) {
      errors.push(v.id+': missing, changed or wrong-side photo/model comparison'); continue;
    }
    if (!requireReview) continue;
    if (entries.length!==1 || !r || r.modelSha256!==s.modelSha256 || r.photoSha256!==s.photoSha256 ||
      r.sheetSha256!==s.sha256 || !['accepted','qualified'].includes(r.outcome) || !r.observation?.trim() ||
      (r.outcome==='qualified' && !r.limitation?.trim())) errors.push(v.id+': missing, stale or open photo/model verdict');
  }
  return errors;
}

export function facilityReadiness(ground, { root=ROOT, privateRoot=process.env.COURSE_PRIVATE_ROOT||root,
  from=null, preview=null, review=null }={}) {
  const errors=[], findings=[], run='node tools/facility-pipeline/facility-stage.mjs --ground '+ground;
  try {
    const ctx=groundFiles(ground,root);
    if (!ctx) return {configured:false,ok:false,errors:['no facilities inventory on the ground card'],findings:[{level:'todo',about:'facilities',text:'Inventory and ground builder need a source-backed disposition.',run}]};
    if (!fs.existsSync(ctx.builder)) throw Error('missing ground builder '+ctx.builder);
    const inv=json(ctx.inventory);
    if (inv.equipment.poleSurvey) {
      const survey=json(path.join(root,inv.equipment.poleSurvey)).rangePoleSurvey;
      const measured=survey?.poles.map(({id,centre,heightMetres})=>({id,centre,heightMetres}));
      if (!eq(measured,inv.equipment.poles)) errors.push('range pole inventory differs from its surveyed footing and height receipt');
    }
    for (const photo of inv.photos.filter(p => p.nativeCrop)) {
      if (photo.originalSurvey && !inv.surveys.some(s => s.file === photo.originalSurvey)) {
        errors.push(photo.id + ': photo refers to an unpinned acquisition survey');
        continue;
      }
      const source = photo.originalSurvey ?? inv.equipment.officialPhotoSurvey;
      const survey = source && json(path.join(root, source));
      const original = survey?.sources?.find(s => s.url === photo.source);
      if (!original || original.originalSha256 !== photo.sourceSha256 || !eq(photo.nativeCrop, survey.crops?.[photo.id])) {
        errors.push(photo.id + ': native photo crop differs from the original in the acquisition survey');
      }
    }
    for (const survey of inv.surveys) {
      const file=path.join(root,survey.file);
      if (!fs.existsSync(file) || sha(file)!==survey.sha256 || !survey.captured) {
        errors.push('missing or stale facility survey: '+survey.file);
        continue;
      }
      const observations=json(file).identifiedFootprints;
      if (observations) {
        const actual=(inv.identifiedFootprints ?? []).filter(b=>b.source===survey.file);
        const use=rows=>rows.map(b=>[b.id,b.use,b.legalTitle]).sort((a,b)=>a[0].localeCompare(b[0]));
        if (!eq(use(actual),use(observations))) errors.push('identified yard footprints differ from their source survey: '+survey.file);
      }
    }
    const manifestPath=from ? path.join(from,'facilities-v1.json') : path.join(ctx.publicRoot,'models',ground,'facilities-v1.json');
    const manifest=json(manifestPath), candidateGlb=from && path.join(from,'facilities.glb');
    if (manifest.groundId!==ground || !eq([...manifest.courseSlugs].sort(),ctx.card.routings.map(x=>x.slug).sort())) throw Error('facility manifest does not describe this ground and its routings');
    const valid=validateFacilityManifest({manifestPath,publicRoot:ctx.publicRoot,candidateGlb});
    errors.push(...valid.errors);
    if (valid.valid) {
      const parts=campusParts(candidateGlb||path.join(ctx.publicRoot,manifest.asset.url),manifest);
      const models=ctx.card.routings.map(({slug,build})=>({slug,model:json(path.join(root,build,'course-model.json'))}));
      errors.push(...checkInventory(inv,manifest,parts,json(path.join(root,inv.layers)),models));
    }
    const receipt=path.join(ctx.home,'photo-review.json');
    const comparisonDir = preview || (fs.existsSync(ctx.preview) ? ctx.preview : path.join(privateRoot,ctx.build,'cache/facility-review'));
    errors.push(...reviewErrors(inv,ctx,manifest,privateRoot,comparisonDir,review||(fs.existsSync(receipt)?json(receipt):null)));
    for (const item of inv.limitations) {
      if (!item.id || !item.finding || !item.source || !item.needs) errors.push('incomplete external evidence disposition');
      else findings.push({level:'known',about:'facilities',text:item.id+': '+item.finding+' Needed: '+item.needs,source:item.source});
    }
    if (!errors.length) findings.push({level:'ok',about:'facilities',text:`${ground}: ${inv.parts.length} model parts, ${inv.views.length} photographed sides, ${inv.equipment.bays} outdoor mat stations; ${inv.unresolvedFootprints.length} unresolved source footprints.`});
  } catch (e) { errors.push(e.message); }
  findings.unshift(...errors.map(text=>{
    const command = /photo\/model (review|verdict)/.test(text) ? run+' --from <candidate> --review <completed-review.json>' :
      /comparison|source|inventory/.test(text) ? run+' --prepare' : run;
    return { level:'broken', about:'facilities', text, run:command };
  }));
  return {configured:true,ok:!errors.length,errors,findings};
}

export function facilityCommands(ground,root=ROOT) {
  const ctx=groundFiles(ground,root);
  if (!ctx) return [];
  const node=(...args)=>[process.execPath,'tools/facility-pipeline/facility-stage.mjs','--ground',ground,...args];
  return [node('--prepare'), node('--publish')];
}

function main() {
  const argv=process.argv.slice(2), val=k=>{const i=argv.indexOf(k);return i<0?null:argv[i+1];};
  const ground=val('--ground');
  if (!ground || !/^[a-z0-9-]+$/.test(ground)) throw Error('use --ground <ground-id>');
  const ctx=groundFiles(ground,ROOT);
  if (!ctx) throw Error('course-workflows/'+ground+'/ground.json needs facilities.inventory and facilities.builder');
  const privateRoot=path.resolve(val('--private-root')||process.env.COURSE_PRIVATE_ROOT||ROOT);
  const candidate=val('--from')||ctx.candidate;
  const preview=val('--preview')||ctx.preview;
  if (argv.includes('--prepare')) {
    const render=(args,env=process.env)=>{
      const r=spawnSync(process.env.BLENDER||'blender',['--background','--factory-startup','--threads','2','--python-exit-code','1',...args],{cwd:ROOT,stdio:'inherit',env});
      if (r.status!==0) throw Error(r.error?.message||'Blender failed');
    };
    const terrain=path.join(privateRoot,'packages/course-geo/toolchain/.cache/acquisition',ground+'-ground-rings');
    render(['--python',ctx.builder,'--','--out',candidate],{...process.env,[ground.toUpperCase().replaceAll('-','')+'_TERRAIN']:terrain});
    const candidateManifest = json(path.join(candidate,'facilities-v1.json'));
    const existing = reviewErrors(json(ctx.inventory),ctx,candidateManifest,privateRoot,preview,null,false);
    if (!existing.length) { console.log('Private comparisons match the source, renderer, side and model bytes.'); return; }
    render(['--python','tools/facility-pipeline/preview-facility-glb.py','--','--manifest',path.join(candidate,'facilities-v1.json'),'--inventory',ctx.inventory,
      '--private-root',privateRoot,'--out',preview,'--size','800x540','--samples','32','--threads','2']);
    return;
  }
  const copying=argv.includes('--publish'), proposed=val('--review');
  const result=facilityReadiness(ground,{privateRoot,preview,from:copying||val('--from')?candidate:null,review:proposed?json(proposed):null});
  if (result.ok && proposed) fs.copyFileSync(proposed,path.join(ctx.home,'photo-review.json'));
  if (result.ok && copying) {
    const p=spawnSync(process.execPath,['tools/facility-pipeline/publish-facility-glb.mjs','--from',candidate],{cwd:ROOT,stdio:'inherit',env:{...process.env,COURSE_PRIVATE_ROOT:privateRoot,COURSE_FACILITY_PREVIEW:preview}});
    if(p.status!==0) throw Error('facility publish failed');
    const installed=facilityReadiness(ground,{privateRoot,preview});
    if (!installed.ok) throw Error('installed campus failed verification: '+installed.errors.join('\n'));
  }
  console.log(JSON.stringify(result,null,2));
  if (!result.ok) process.exitCode=1;
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) main();
