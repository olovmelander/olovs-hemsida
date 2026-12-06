/* Decode a review image before it reaches the blind reviewer. The private byte review runs during
   recording; CI checks the digest-bound per-panel receipt without redistributing photographs. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { caseProblems } from './render-cases.mjs';
import { identity, sha } from './visual-candidate.mjs';
const require = createRequire(import.meta.url);
const digest = /^[a-f0-9]{64}$/;
export function inspectImage(bytes) {
  const { PNG, jpegjs } = require('playwright-core/lib/utilsBundle');
  const { data, width, height } =
    bytes[0] === 137 ? PNG.sync.read(bytes) : jpegjs.decode(bytes, { useTArray: true, maxMemoryUsageInMB: 120 });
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
    for (const p of s.panels) {
      const expectedFile =
        view.kind === 'hole' ? view.id + '-' + p.role + (p.role === 'photo' ? '.png' : '.jpg') : view.id + '.jpg';
      if (p.file !== expectedFile || (view.kind !== 'hole' && p.sha256 !== s.sha256))
        problems.push(view.id + '/' + p.role + ': panel is not the named captured view');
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
    if (view.kind === 'map') {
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
      view.kind === 'approach' &&
      (!s.camera ||
        !Number.isFinite(s.camera.distance) ||
        s.camera.distance <= 0 ||
        s.camera.distance > 80.1 ||
        !s.camera.fromShotPlan ||
        !(s.camera.tee === 'player-default' || (Number.isInteger(s.camera.tee) && s.camera.tee >= 0)) ||
        ![s.camera.pin, s.camera.surveyedPin].every((p) => p?.length === 2 && p.every(Number.isFinite)) ||
        Math.hypot(s.camera.pin[0] - s.camera.surveyedPin[0], s.camera.pin[1] - s.camera.surveyedPin[1]) > 1)
    )
      problems.push(view.id + ': approach missing its measured shot-plan position');
    if (view.kind === 'phone-low' && (s.device !== 'browser-emulation' || s.quality !== 'low'))
      problems.push(view.id + ': undocumented device or quality');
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
