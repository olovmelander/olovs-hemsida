/* Decode a review image before it reaches the blind reviewer. The private byte review runs during
   recording; CI checks the digest-bound per-panel receipt without redistributing photographs. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { detailedSiteFits } from './site-camera.mjs';
import { caseProblems } from './render-cases.mjs';
import { identity, sha } from './visual-candidate.mjs';
const require = createRequire(import.meta.url);
const digest = /^[a-f0-9]{64}$/;
// x points east, z points south. The map uses viewing direction clockwise from north
// and tilt from vertical. The same calculation also checks the camera it actually used.
export function siteCameraAngles({pos,look} = {}) {
  if (![pos,look].every(point => point?.length===3 && point.every(Number.isFinite))) return null;
  const dx=look[0]-pos[0], dz=look[2]-pos[2], horizontal=Math.hypot(dx,dz);
  if (!horizontal || pos[1]<=look[1]) return null;
  return {bearing:Math.atan2(dx,-dz), tilt:Math.atan2(horizontal,pos[1]-look[1])};
}

export function decodeReviewImage(bytes) {
  const { PNG, jpegjs } = require('playwright-core/lib/utilsBundle');
  return bytes[0] === 137 ? PNG.sync.read(bytes) : jpegjs.decode(bytes, { useTArray: true, maxMemoryUsageInMB: 120 });
}

// Measure the displayed image, accounting for object-fit:contain and left/top positioning.
// Executed inside the composite sheet document at device scale factor 1.
export function displayedPanels() {
  const images = [...document.querySelectorAll('figure img')];
  return images.map((img) => {
    if (!img.complete || !img.naturalWidth || !img.naturalHeight || getComputedStyle(img).visibility !== 'visible')
      throw Error('undrawn image on release sheet');
    const r = img.getBoundingClientRect(),
      scale = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight);
    return [r.x, r.y, img.naturalWidth * scale, img.naturalHeight * scale].map((n) => Math.round(n * 100) / 100);
  });
}
function averagePatch(image, box, u, v) {
  const [x, y, w, h] = box,
    sum = [0, 0, 0];
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const col = Math.max(0, Math.min(image.width - 1, Math.floor(x + (u + dx * 0.004) * w)));
      const row = Math.max(0, Math.min(image.height - 1, Math.floor(y + (v + dy * 0.004) * h))),
        i = 4 * (row * image.width + col);
      for (let c = 0; c < 3; c++) sum[c] += image.data[i + c];
    }
  return sum.map((n) => n / 25);
}
export function displayedPanelProof(sheet, native, bounds) {
  if (bounds?.length !== 4 || !bounds.every(Number.isFinite)) throw Error('missing displayed panel rectangle');
  const [x, y, w, h] = bounds,
    visibleWidth = Math.max(0, Math.min(sheet.width, x + w) - Math.max(0, x));
  const visibleHeight = Math.max(0, Math.min(sheet.height, y + h) - Math.max(0, y)),
    visible = (visibleWidth * visibleHeight) / (w * h);
  const nativeBounds = [0, 0, native.width, native.height];
  if (w < 150 || h < 140 || !(visible >= 0.88)) throw Error('clipped or too small on the composite sheet');
  let error = 0,
    matches = 0,
    samples = 0,
    sx = 0,
    sy = 0,
    sxx = 0,
    syy = 0,
    sxy = 0;
  for (let j = 1; j <= 9; j++)
    for (let i = 1; i <= 9; i++) {
      const u = i / 10,
        v = j / 10;
      if (x + u * w < 0 || x + u * w >= sheet.width || y + v * h < 0 || y + v * h >= sheet.height) continue;
      const a = averagePatch(sheet, bounds, u, v),
        b = averagePatch(native, nativeBounds, u, v);
      const difference = a.reduce((n, val, c) => n + Math.abs(val - b[c]), 0) / 3;
      const ax = (a[0] + 2 * a[1] + a[2]) / 4,
        by = (b[0] + 2 * b[1] + b[2]) / 4;
      sx += ax;
      sy += by;
      sxx += ax * ax;
      syy += by * by;
      sxy += ax * by;
      error += difference;
      if (difference <= 26) matches++;
      samples++;
    }
  const variance = Math.sqrt(Math.max(0, sxx - (sx * sx) / samples) * Math.max(0, syy - (sy * sy) / samples));
  const correlation = variance ? (sxy - (sx * sy) / samples) / variance : 0;
  const proof = {
    bounds,
    samples,
    matched: matches,
    correlation: +correlation.toFixed(3),
    meanChannelError: +(error / samples).toFixed(2),
    visibleFraction: +visible.toFixed(3)
  };
  if (!validDisplayedProof(proof)) throw Error('native pixels differ from the displayed composite panel');
  return proof;
}
function validDisplayedProof(p) {
  return (
    p?.bounds?.length === 4 &&
    p.bounds.every(Number.isFinite) &&
    p.samples >= 72 &&
    p.samples <= 81 &&
    p.correlation >= 0.7 &&
    p.correlation <= 1 &&
    p.matched <= p.samples &&
    p.matched / p.samples >= 0.85 &&
    p.meanChannelError >= 0 &&
    p.meanChannelError <= 16 &&
    p.visibleFraction >= 0.88 &&
    p.visibleFraction <= 1
  );
}

export function inspectImage(bytes) {
  const { data, width, height } = decodeReviewImage(bytes);
  const bins = new Set();
  let sum = 0,
    squares = 0,
    count = 0;
  for (let y = Math.floor(height * 0.06); y < height * 0.94; y += 7)
    for (let x = Math.floor(width * 0.05); x < width * 0.95; x += 7) {
      const p = (y * width + x) * 4,
        l = (data[p] + 2 * data[p + 1] + data[p + 2]) / 4;
      bins.add((data[p] >> 4) * 256 + (data[p + 1] >> 4) * 16 + (data[p + 2] >> 4));
      sum += l;
      squares += l * l;
      count++;
    }
  const spread = Math.sqrt(Math.max(0, squares / count - (sum / count) ** 2));
  if (!count || bins.size < 12 || spread < 5) throw Error('blank or indistinguishable scene');
  return { width, height, colours: bins.size, lumaDeviation: +spread.toFixed(2) };
}
export function imageReceipt(dir, file, bytes, role) {
  if (!/^[a-z0-9-]+\.(?:jpg|png)$/.test(file)) throw Error('unsafe release picture name');
  const stats = inspectImage(bytes);
  fs.writeFileSync(path.join(dir, file), bytes);
  return { role, file, sha256: sha(bytes), ...stats };
}
export function imageProblems(img, dir, minimum = [1, 1]) {
  const problems = [];
  if (
    !img ||
    !/^[a-z0-9-]+\.(?:jpg|png)$/.test(img.file) ||
    !digest.test(img.sha256) ||
    img.width < minimum[0] ||
    img.height < minimum[1] ||
    !Number.isInteger(img.width) ||
    !Number.isInteger(img.height) ||
    !(img.colours >= 12) ||
    !(img.lumaDeviation >= 5)
  )
    return ['missing, unreadable or undersized image'];
  if (dir)
    try {
      const bytes = fs.readFileSync(path.join(dir, img.file));
      if (sha(bytes) !== img.sha256) throw Error('changed picture bytes');
      const data = inspectImage(bytes);
      if (Object.keys(data).some((key) => data[key] !== img[key]))
        throw Error('image dimensions or measured visibility differ');
    } catch (e) {
      problems.push(e.message);
    }
  return problems;
}
export function reviewReportProblems(report, { candidate, views }, dir) {
  const problems = [];
  if (
    report?.schemaVersion !== 2 ||
    !report.gpu ||
    report.groundId !== candidate.ground ||
    report.problems?.length ||
    !report.served?.base ||
    !digest.test(report.served?.rendererBuild) ||
    report.served?.candidateDigest !== identity(candidate) ||
    identity(report.candidate) !== identity(candidate)
  )
    problems.push('capture belongs to another served candidate, renderer or view specification');
  problems.push(...caseProblems(candidate.ground, report.cases, candidate, dir));
  const list = report.sheets ?? [],
    wanted = new Set(views.map((v) => v.id));
  for (const s of list) if (!wanted.has(s.id)) problems.push('unexpected sheet ' + s.id);
  for (const view of views) {
    const matches = list.filter((s) => s.id === view.id);
    if (matches.length !== 1) {
      problems.push(view.id + ': missing or duplicate required release view');
      continue;
    }
    const s = matches[0];
    if (s.file !== view.id + '.jpg') problems.push(view.id + ': wrong sheet filename');
    if (identity(s.plan) !== identity(view)) problems.push(view.id + ': different camera plan');
    const minimum =
      view.kind === 'hole'
        ? [1560, 1560]
        : [view.width ?? (view.kind === 'map' ? 824 : 1280), view.height ?? (view.kind === 'map' ? 1830 : 720)];
    for (const problem of imageProblems(s, dir, minimum)) problems.push(view.id + ': ' + problem);
    if (identity(s.panels?.map((p) => p.role)) !== identity(view.panels)) {
      problems.push(view.id + ': missing required panel');
      continue;
    }
    let composite;
    if (dir && view.kind === 'hole')
      try {
        composite = decodeReviewImage(fs.readFileSync(path.join(dir, view.id + '.jpg')));
      } catch {
        problems.push(view.id + ': cannot decode composite');
      }
    for (const p of s.panels) {
      const expectedFile =
        view.kind === 'hole' ? view.id + '-' + p.role + (p.role === 'photo' ? '.png' : '.jpg') : view.id + '.jpg';
      if (p.file !== expectedFile || (view.kind !== 'hole' && p.sha256 !== s.sha256))
        problems.push(view.id + '/' + p.role + ': panel is not the named captured view');
      if (view.kind === 'hole') {
        if (!validDisplayedProof(p.onSheet)) problems.push(view.id + '/' + p.role + ': missing displayed panel proof');
        else if (composite)
          try {
            const bytes = fs.readFileSync(path.join(dir, expectedFile));
            if (
              identity(displayedPanelProof(composite, decodeReviewImage(bytes), p.onSheet.bounds)) !==
              identity(p.onSheet)
            )
              throw Error('changed placement or pixels');
          } catch (e) {
            problems.push(view.id + '/' + p.role + ': ' + e.message);
          }
      }
      const size =
        p.role === 'map'
          ? [824, 1830]
          : p.role === 'photo'
            ? [256, 256]
            : p.role === 'detailed-mobile-emulation'
              ? [412, 915]
              : [1280, 720];
      for (const problem of imageProblems(p, dir, size)) problems.push(view.id + '/' + p.role + ': ' + problem);
      if (
        p.role === 'photo' &&
        (!digest.test(p.source?.acquisitionSha256) ||
          p.source.acquisitionSha256 !== candidate.photo.acquisition.sha256 ||
          !digest.test(p.source?.rendererSha256) ||
          p.source.rendererSha256 !== candidate.photo.rendererSha256 ||
          !digest.test(p.source?.reviewSha256) ||
          !(p.source?.coverage >= 0.95) ||
          p.source?.sha256 !== p.sha256 ||
          !p.source?.windows?.length ||
          !p.source.windows.every(
            (w) =>
              w.id &&
              candidate.photo.windows.some((real) => identity(real) === identity(w)) &&
              digest.test(w.sha256) &&
              w.captured?.length &&
              w.captured.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
          ))
      )
        problems.push(view.id + ': source photograph missing or incomplete');
    }
    if ((view.kind === 'detailed' || view.kind === 'winter-campus') && !detailedSiteFits(view,s.camera))
      problems.push(view.id + ': measured site top and base do not fit the detailed camera');
    if (view.kind === 'map') {
      const paired=list.find(other=>other.id===view.id.replace(/-map$/, '-detailed'));
      const detailedAngles=siteCameraAngles(paired?.camera ?? {}), mapAngles=siteCameraAngles(s.camera ?? {});
      if (!detailedAngles || !mapAngles || Math.cos(detailedAngles.bearing-mapAngles.bearing)<Math.cos(Math.PI/180) ||
          Math.abs(detailedAngles.tilt-mapAngles.tilt)>Math.PI/180)
        problems.push(view.id + ': map and detailed site cameras show different sides or elevations');
      const [width, height] = s.camera?.viewport ?? [],
        box = s.camera?.projected;
      if (
        !(width > 0 && height > 0) ||
        box?.length !== 4 ||
        !box.every(Number.isFinite) ||
        box[0] < 0 ||
        box[1] < 0 ||
        box[2] > width ||
        box[3] > height ||
        box[0] >= box[2] ||
        box[1] >= box[3]
      )
        problems.push(view.id + ': measured site does not fit the map camera');
    }
    if (
      (view.kind === 'approach' || view.kind === 'phone-low-approach') &&
      (!s.camera ||
        !Number.isFinite(s.camera.distance) ||
        s.camera.distance <= 0 ||
        s.camera.distance > 80.1 ||
        !s.camera.fromShotPlan || s.camera.shotGuide !== false ||
        !(s.camera.tee === 'player-default' || (Number.isInteger(s.camera.tee) && s.camera.tee >= 0)) ||
        ![s.camera.pin, s.camera.surveyedPin].every((p) => p?.length === 2 && p.every(Number.isFinite)) ||
        Math.hypot(s.camera.pin[0] - s.camera.surveyedPin[0], s.camera.pin[1] - s.camera.surveyedPin[1]) > 1)
    )
      problems.push(view.id + ': approach missing its measured shot-plan position');
    if (view.kind.startsWith('phone-low') && (s.device !== 'browser-emulation' || s.quality !== 'low'))
      problems.push(view.id + ': undocumented device or quality');
    if (view.kind === 'phone-low' && s.shotGuide !== true) problems.push(view.id + ': mobile player view lost its shot guide');
    if (view.kind === 'phone-low-approach') {
      const {flag,viewport,greenInFrame}=s.camera??{};
      if (viewport?.[0]!==view.width || viewport?.[1]!==view.height || !Number.isFinite(greenInFrame) || greenInFrame<=0 || greenInFrame>1 ||
          flag?.length!==4 || !flag.every(Number.isFinite) || flag[0]<0 || flag[1]<0 || flag[2]>view.width || flag[3]>view.height ||
          flag[2]-flag[0]<1 || flag[3]-flag[1]<1)
        problems.push(view.id + ': green or rendered flag missing from the low-phone approach');
    }
    if (view.kind.startsWith('winter-') && !s.winter) problems.push(view.id + ': winter setting unverified');
  }
  return problems;
}
export const reviewManifestDigest = (report) =>
  identity({ candidate: report.candidate, served: report.served, cases: report.cases, sheets: report.sheets });
export function verifyBlindLook(report, verdicts) {
  if (
    typeof verdicts.reviewer !== 'string' ||
    verdicts.reviewer.trim().length < 12 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(verdicts.reviewedOn ?? '')
  )
    throw Error('blind reviewer identity and review date are required');
  const ids = report.sheets.map((s) => s.id).sort(),
    seen = Object.keys(verdicts.looked ?? {}).sort();
  if (
    verdicts.manifestSha256 !== reviewManifestDigest(report) ||
    identity(ids) !== identity(seen) ||
    identity(ids) !== identity([...(verdicts.sheets ?? [])].sort())
  )
    throw Error('blind reviewer did not identify this manifest and every required picture');
  for (const s of report.sheets)
    if (verdicts.looked[s.id] !== s.panels.length) throw Error(s.id + ': reviewer did not inspect every panel');
  for (const obj of [verdicts.doubts, verdicts.cannotTell])
    for (const [id, reason] of Object.entries(obj ?? {}))
      if (!ids.includes(id) || typeof reason !== 'string' || reason.trim().length < 10)
        throw Error('invalid review observation for ' + id);
}
