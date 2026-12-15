#!/usr/bin/env node
/* Unified per-ground quality assurance gate for Banvy v2 golf courses.
 *
 * Audits a ground across every published course routing on that ground:
 *  1. V2 ground manifest & LOD0 tile seam continuity (checks chunk presence &
 *     edge elevation agreement across adjacent 1 m LOD0 tiles).
 *  2. Scorecard & hole metadata integrity (9 or 18 holes, sequential 1..N,
 *     valid par 3..5, valid stroke-index permutation, non-boilerplate notes).
 *  3. Green & Tee 1 m RH 2000 terrain checks (green relief, Greengrid slope
 *     sanity, tee slope, and tee dryness above water hazards).
 *  4. 100/150/200 m distance-plate corridor sanity on Par 4/5 holes.
 *  5. Water, bulkhead, and bridge geometry seating checks.
 *  6. Tree-on-green / tree-on-tee clearance check when published tree tiles exist.
 *  7. Facility GLB & bloom-safe linear albedo check (< GLOW.threshold = 0.86).
 *  8. White stakes: no shot from a tee onto its own fairway or green, and no approach
 *     onto the green, is called out of bounds by Spela's rule (out-of-bounds-shots.mjs),
 *     and no white run crosses a hole's line of play, which that rule takes as in bounds.
 *
 * Usage:
 *   node tools/check-course-quality.mjs --ground visby [--public-root apps/golf/public] [--phase before-bake|after-bake]
 */
import fs from 'node:fs';
import { readLandmarkSurvey } from './tree-pipeline/landmarks.mjs';
import { buildMapCourse } from '../apps/golf/src/map/map-course.mjs';
import { landuseIslandErrors } from '../packages/course-geo/mapping/compile-grid-course.mjs';
import { execFileSync } from 'node:child_process';
import { digest, fileDigest } from '../packages/course-workflow/io.mjs';
import { preparedWaterIdentity } from '../apps/golf/src/engine/prepared-water.mjs';
import { courseSourceRevisions } from './course-source-revision.mjs';
import { checkPreparedStartup } from './check-prepared-startup.mjs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parseChunkEnvelope } from '../packages/course-v2/chunk.mjs';
import { buildTileTree } from '../apps/golf/src/map/map-lod.mjs';
import { decodeTileHeights, sampleTile } from '../apps/golf/src/map/map-height.mjs';
import { createMapFrame } from '../apps/golf/src/map/map-frames.mjs';
import { pointInPoly, polyLen } from '../geobuild/lib.mjs';
import { validateFacilityManifest } from './facility-pipeline/validate-facility-glb.mjs';
import { goodShotsCalledOut } from './out-of-bounds-shots.mjs';
import { groundCrossings } from '../packages/course-geo/mapping/crossing-review.mjs';
import { tracedWaterFor, tracedWaterPath } from '../packages/course-pack/traced-water.mjs';
import { MISSING_WATER_PREPARATION, registeredWaterBytes, routingDrawProof, routingTreeDrawProof } from './course-draw-proof.mjs';
import { clearsTrees } from './course-tree-draw-proof.mjs';
import { groundRangeMowingSurveys, surveyedRangeBedErrors } from '../packages/course-geo/mapping/range-bed.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function readPackVectors(packFile) {
  const bytes = fs.readFileSync(packFile);
  const headerBytes = bytes.readUInt32LE(4);
  const header = JSON.parse(bytes.subarray(8, 8 + headerBytes).toString('utf8'));
  const start = 8 + headerBytes + header.HF0.bytes + header.HF1.bytes;
  return {
    header,
    vectors: JSON.parse(zlib.inflateRawSync(bytes.subarray(start, start + header.VEC.bytes)).toString('utf8')),
  };
}

function loadTileHeights(publicRoot, node) {
  const { encodedPayload, codec, header } = parseChunkEnvelope(fs.readFileSync(path.join(publicRoot, node.layers.terrain.url)));
  const payload = codec === 'deflate-raw' ? zlib.inflateRawSync(encodedPayload) : encodedPayload;
  return decodeTileHeights(new Uint8Array(payload), header.grid);
}

/** Check shared border height continuity across adjacent LOD0 1 m tiles. */
export function checkLod0SeamContinuity(publicRoot, l0Nodes, maxSamplePairs = 32) {
  const byOrigin = new Map(l0Nodes.map(n => [`${n.x0}:${n.z0}`, n]));
  const decodedCache = new Map();
  const getDecoded = node => {
    if (!decodedCache.has(node.id)) decodedCache.set(node.id, loadTileHeights(publicRoot, node));
    return decodedCache.get(node.id);
  };

  let pairsChecked = 0;
  let maxEdgeDeltaM = 0;
  let worstPair = null;

  // Check interior east-west and north-south seams among central tiles
  const sorted = [...l0Nodes].sort((a, b) => Math.hypot(a.x0, a.z0) - Math.hypot(b.x0, b.z0));
  for (const node of sorted) {
    if (pairsChecked >= maxSamplePairs) break;
    const east = byOrigin.get(`${node.x0 + node.size}:${node.z0}`);
    if (east) {
      const a = getDecoded(node), b = getDecoded(east);
      const side = Math.round(Math.sqrt(a.heights.length));
      for (let r = 0; r < side; r++) {
        const diff = Math.abs(a.heights[r * side + (side - 1)] - b.heights[r * side]);
        if (diff > maxEdgeDeltaM) { maxEdgeDeltaM = diff; worstPair = `${node.id}|${east.id}`; }
      }
      pairsChecked++;
    }
    const south = byOrigin.get(`${node.x0}:${node.z0 + node.size}`);
    if (south) {
      const a = getDecoded(node), b = getDecoded(south);
      const side = Math.round(Math.sqrt(a.heights.length));
      for (let c = 0; c < side; c++) {
        const diff = Math.abs(a.heights[(side - 1) * side + c] - b.heights[c]);
        if (diff > maxEdgeDeltaM) { maxEdgeDeltaM = diff; worstPair = `${node.id}|${south.id}`; }
      }
      pairsChecked++;
    }
  }
  return { pairsChecked, maxEdgeDeltaM: Math.round(maxEdgeDeltaM * 10000) / 10000, worstPair };
}

/** Metres from a point to the nearest edge of a ring. */
const ringGap = (x, z, ring) => ring.reduce((best, [ax, az], i) => {
  const [bx, bz] = ring[(i + 1) % ring.length], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
  return Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
}, Infinity);

export function checkGroundQuality({
  groundId,
  publicRoot = path.join(ROOT, 'apps/golf/public'),
  repoRoot = ROOT,
  deriveTreePlacement = false,
  treePlots = [],
  maxSeamDeltaM = 0.02,
  maxGreenMedianReliefM = 1.6,
  maxTeeSlopePercent = 12,
  checkFacilityMaxLum = 0.82,
}) {
  const errors = [];
  const warnings = [];
  const v2Index = readJson(path.join(publicRoot, 'courses/v2-index.json'));
  const packIndex = readJson(path.join(publicRoot, 'courses/index.json'));
  const entries = (v2Index.courses || []).filter(c => c.groundId === groundId);
  if (!entries.length) {
    return { ok: false, groundId, errors: [`no courses found for groundId=${groundId} in courses/v2-index.json`], warnings, summary: null };
  }

  const firstCourse = readJson(path.join(publicRoot, entries[0].manifest.url));
  const reviewed = groundCrossings(entries.map(e => packIndex.courses.find(c => c.slug === e.slug)?.build), repoRoot);
  const crossing = reviewed?.inputs, crossings = reviewed?.report;
  const survey = readLandmarkSurvey(repoRoot, groundId);
  const mowingSurveys = groundRangeMowingSurveys(repoRoot, groundId,
    entries.map(e => packIndex.courses.find(c => c.slug === e.slug)?.build));
  if (crossings) errors.push(...crossings.errors);
  const traceFile = path.join(repoRoot, tracedWaterPath(groundId));
  const traced = crossing && fs.existsSync(traceFile) ? readJson(traceFile) : null;
  const mapBuildings = crossing && readJson(path.join(publicRoot, 'models/map-buildings.json')).grounds[groundId];
  const buildings = mapBuildings && readJson(path.join(publicRoot, mapBuildings.file));
  const facilityFile = path.join(publicRoot, `models/${groundId}/facilities-v1.json`);
  const facility = (crossing || survey || treePlots.length || deriveTreePlacement) && fs.existsSync(facilityFile) ? readJson(facilityFile) : null;
  const groundManifest = readJson(path.join(publicRoot, firstCourse.groundManifest.url));
  const { nodes } = buildTileTree(groundManifest);
  const frame = createMapFrame(groundId, groundManifest.frame);
  const l0Nodes = [...nodes.values()].filter(n => n.lod === 0);

  // 1. LOD0 seam continuity
  const seam = checkLod0SeamContinuity(publicRoot, l0Nodes, 24);
  if (seam.maxEdgeDeltaM > maxSeamDeltaM) {
    errors.push(`LOD0 seam jump ${seam.maxEdgeDeltaM} m at ${seam.worstPair} exceeds ${maxSeamDeltaM} m`);
  }

  // Lazy 1 m terrain sampler in ground world coordinates
  const tileCache = new Map();
  const heightAtWorld = (wx, wz) => {
    const node = l0Nodes.find(n => wx >= n.x0 && wx < n.x0 + n.size && wz >= n.z0 && wz < n.z0 + n.size);
    if (!node) return NaN;
    if (!tileCache.has(node.id)) tileCache.set(node.id, loadTileHeights(publicRoot, node).heights);
    return sampleTile(tileCache.get(node.id), (wx - node.x0) / node.size, (wz - node.z0) / node.size);
  };

  const courseReports = [];
  for (const entry of entries) {
    const packEntry = (packIndex.courses || []).find(p => p.slug === entry.slug);
    if (!packEntry) {
      errors.push(`${entry.slug}: missing from courses/index.json`);
      continue;
    }
    const { vectors, header } = readPackVectors(path.join(publicRoot, packEntry.packUrl));
    errors.push(...surveyedRangeBedErrors(vectors, mowingSurveys).map(message => entry.slug + ': ' + message));
    const inputPath = packEntry.build && path.join(repoRoot, packEntry.build, 'mapping/course-input.json');
    if (inputPath && fs.existsSync(inputPath)) {
      const input = readJson(inputPath);
      if (input.context) {
        const context = readJson(path.resolve(path.dirname(inputPath), input.context));
        errors.push(...landuseIslandErrors(context, input.frame, vectors.infra?.landuse, vectors.veg).map(error => `${entry.slug}: ${error}`));
      }
    }
    let draw = null;
    if (crossing) {
      const buildDir = path.join(repoRoot, packEntry.build);
      const mapping = path.join(buildDir, 'mapping');
      const input = readJson(path.join(mapping, 'course-input.json'));
      const channelSurvey = input.reviewedStreams ? readJson(path.resolve(mapping, input.reviewedStreams)) : null;
      draw = routingDrawProof({ meta: packEntry, geo: header.GEO, vectors, model: readJson(path.join(buildDir, 'course-model.json')),
        ground: groundManifest, course: readJson(path.join(publicRoot, entry.manifest.url)), traced: tracedWaterFor(traced, entry.slug),
        heightAtWorld, publicRoot, buildings, facility, survey, treePlots, deriveTreePlacement, inventory: crossing.review?.inventory ?? [],
        sourceFrame: input.frame, channelSurvey });
      errors.push(...draw.errors.map(e => /^h\d+:/.test(e) ? `${entry.slug} ${e}` : `${entry.slug}: ${e}`));
    }
    if (!crossing && (survey || treePlots.length || (deriveTreePlacement && facility?.facilities?.some(clearsTrees)))) {
      const map = buildMapCourse({ meta: packEntry, geo: header.GEO, vectors, ground: groundManifest,
        course: readJson(path.join(publicRoot, entry.manifest.url)) });
      const trees = routingTreeDrawProof({ map, meta: packEntry, vectors, publicRoot, facility, heightAtWorld, deriveTreePlacement, survey, treePlots });
      draw = { trees };
      errors.push(...trees.errors.map(message => entry.slug + ': ' + message));
    }
    // Legacy grounds have no reviewed-crossing draw proof, but they still need current GPU water.
    if (!draw?.water && !packEntry.preparedWater && !packEntry.preparedWaterUnsupported) {
      errors.push(entry.slug + ': ' + MISSING_WATER_PREPARATION);
    }
    const holes = vectors.holes || [];
    if (![9, 18].includes(holes.length)) {
      errors.push(`${entry.slug}: unexpected hole count ${holes.length}`);
    }

    // Check unique non-boilerplate notes
    const noteSet = new Set(holes.map(h => (h.note || '').trim()).filter(Boolean));
    if (holes.length >= 9 && noteSet.size <= 1) {
      warnings.push(`${entry.slug}: all holes share identical or empty note text`);
    }

    const greenReliefs = [];
    let teesDryChecked = 0;
    let bulkheadsCount = (vectors.infra?.bulkheads || []).length;
    let bridgesCount = (vectors.infra?.bridges || []).length;
    const waterBodies = vectors.water || [];

    for (const h of holes) {
      if (!Number.isInteger(h.par) || h.par < 3 || h.par > 5) {
        errors.push(`${entry.slug} h${h.n}: invalid par ${h.par}`);
      }
      if (!Array.isArray(h.line) || h.line.length < 2) {
        errors.push(`${entry.slug} h${h.n}: invalid centerline`);
      } else if (h.par >= 4 && polyLen(h.line) < 180) {
        warnings.push(`${entry.slug} h${h.n}: par ${h.par} centerline only ${Math.round(polyLen(h.line))} m`);
      }

      // Sample 1 m RH 2000 heights around the green ring
      const greenHeights = (h.green?.ring || []).map(([x, z]) => heightAtWorld(...frame.toWorld(x, z)));
      if (!greenHeights.length || !greenHeights.every(Number.isFinite)) {
        errors.push(`${entry.slug} h${h.n}: green ring extends outside 1 m LOD0 tiles`);
      } else {
        greenReliefs.push(Math.max(...greenHeights) - Math.min(...greenHeights));
      }

      // Check tee pads slope & dryness
      for (const [padIndex, pad] of (h.tees?.pads || []).entries()) {
        const ring = pad.ring || [];
        if (ring.length < 3) continue;
        const pts = ring.map(([x, z]) => {
          const [wx, wz] = frame.toWorld(x, z);
          return { x, z, wx, wz, h: heightAtWorld(wx, wz) };
        });
        if (!pts.every(p => Number.isFinite(p.h))) {
          errors.push(`${entry.slug} h${h.n}: tee pad leaves 1 m LOD0 coverage`);
          continue;
        }
        const relief = Math.max(...pts.map(p => p.h)) - Math.min(...pts.map(p => p.h));
        const xs = pts.map(p => p.wx), zs = pts.map(p => p.wz);
        const span = Math.max(4, Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)));
        const slopePct = (relief / span) * 100;
        if (slopePct > maxTeeSlopePercent) {
          warnings.push(`${entry.slug} h${h.n}: tee pad slope ${slopePct.toFixed(1)}% exceeds ${maxTeeSlopePercent}%`);
        }
        const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
        const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
        for (const wb of waterBodies) {
          if (wb.ring && pointInPoly(cx, cz, wb.ring)) {
            errors.push(`${entry.slug} h${h.n}: tee pad centroid sits inside water body ${wb.id ?? `water ${waterBodies.indexOf(wb)}`}`);
          }
        }
        // The app stands a lake up to 0.3 m over its plate: ground at the water's own level beside it floods (a fill newer
        // than the laser, Castle 18 at Bro Hof). Heights and levels share a datum only on a grid-authored ground.
        const medianH = pts.map(p => p.h).sort((m, n) => m - n)[pts.length >> 1];
        const wet = waterBodies.find(wb => wb.ring && Number.isFinite(wb.level) && Math.abs(medianH - wb.level) < 0.3
          && pts.some(p => ringGap(p.x, p.z, wb.ring) < 6));
        if (wet) warnings.push(`${entry.slug} h${h.n}: tee ${pad.id ?? `deck ${padIndex + 1}`} stands at the water's own level beside ${wet.id ?? `water ${waterBodies.indexOf(wet)}`}; the laser may be older than the ground`);
        teesDryChecked++;
      }
    }

    // Validate bulkheads & bridges have finite coordinates within ground bounds
    for (const bh of vectors.infra?.bulkheads || []) {
      if (!Array.isArray(bh.line) || bh.line.length < 2) {
        errors.push(`${entry.slug}: bulkhead ${bh.id} requires >= 2 vertices`);
      } else {
        for (const [x, z] of bh.line) {
          if (!Number.isFinite(heightAtWorld(...frame.toWorld(x, z)))) {
            errors.push(`${entry.slug}: bulkhead ${bh.id} vertex leaves LOD0 coverage`);
            break;
          }
        }
      }
    }
    for (const br of vectors.infra?.bridges || []) {
      if (!Array.isArray(br.line) || br.line.length < 2) {
        errors.push(`${entry.slug}: bridge ${br.id} requires >= 2 vertices`);
      }
    }

    // 8. A hole's own fairway and green are never out of bounds: a stake line that rules
    // a shot onto them out is drawn across the play (Veckefjärden, 27 November 2026).
    const stakeShots = goodShotsCalledOut(vectors);
    for (const r of stakeShots.filter(s => s.out)) {
      errors.push(`${entry.slug} h${r.hole}: ${r.out} of ${r.shots} shots onto its own fairway or green are called out of bounds by the white stakes (first: ${r.first.kind} ${r.first.from.join(',')} to ${r.first.to.join(',')})`);
    }
    for (const r of stakeShots.filter(s => s.crossings)) {
      errors.push(`${entry.slug} h${r.hole}: the white stakes cross its line of play ${r.crossings} times (first on ${r.crossing.from.join(',')} to ${r.crossing.to.join(',')})`);
    }

    const sortedRelief = [...greenReliefs].sort((a, b) => a - b);
    const medianGreenRelief = sortedRelief.length ? sortedRelief[Math.floor(sortedRelief.length / 2)] : null;
    if (medianGreenRelief !== null && medianGreenRelief > maxGreenMedianReliefM) {
      errors.push(`${entry.slug}: median green relief ${medianGreenRelief.toFixed(2)} m exceeds ${maxGreenMedianReliefM} m`);
    }

    courseReports.push({
      slug: entry.slug,
      holes: holes.length,
      medianGreenReliefM: medianGreenRelief !== null ? Math.round(medianGreenRelief * 1000) / 1000 : null,
      teesChecked: teesDryChecked,
      waterBodies: waterBodies.length,
      bulkheads: bulkheadsCount,
      bridges: bridgesCount,
      ...(draw ? { drawProof: draw } : {}),
      stakeShots: { shots: stakeShots.reduce((n, s) => n + s.shots, 0), out: stakeShots.reduce((n, s) => n + s.out, 0) },
    });
  }

  // Optional facility GLB validation if published
  let facilityReport = null;
  const facManifestPath = path.join(publicRoot, `models/${groundId}/facilities-v1.json`);
  if (fs.existsSync(facManifestPath)) {
    const res = validateFacilityManifest({
      manifestPath: facManifestPath,
      publicRoot,
      maxLinearLuminance: checkFacilityMaxLum,
    });
    facilityReport = res.summary;
    for (const e of res.errors) errors.push(`facilities-v1: ${e}`);
    for (const w of res.warnings) warnings.push(`facilities-v1: ${w}`);
  }

  return {
    ok: errors.length === 0,
    groundId,
    errors,
    warnings,
    summary: {
      tiles: groundManifest.tiles.length,
      seam,
      ...(crossings ? { crossings } : {}),
      courses: courseReports,
      facilities: facilityReport,
    },
  };
}

// A missing reference alone says nothing about when it disappeared. Match the promoted bytes
// to the passed validation, and compare them to the last released course on this branch's base.
export function validatedNewPreparation({ repoRoot, publicRoot, groundId, meta, entry, released }) {
  if (!released || meta.preparedWater || meta.preparedWaterUnsupported) return false;
  const previous = released.courses.find(course => course.slug === meta.slug);
  if (previous && !released.grounds.get(meta.slug)) return false;
  if (matchesReleasedPreparationInputs(released, publicRoot, meta, entry)) return false;
  const course = readJson(path.join(publicRoot, entry.manifest.url));
  const workflowFile = path.join(repoRoot, 'course-workflows', groundId, 'workflow.json');
  const recordFile = path.join(repoRoot, 'course-workflows', groundId, 'build-records', 'validate.json');
  if (!fs.existsSync(workflowFile) || !fs.existsSync(recordFile)) return false;
  const workflow = readJson(workflowFile), record = readJson(recordFile);
  const validationFile = Object.keys(record.outputs ?? {}).find(file =>
    workflow.stages?.validate?.outputs?.some(output => file === output + '/validation.json'));
  if (!validationFile || !fs.existsSync(path.join(repoRoot, validationFile)) || record.stage !== 'validate' || record.status !== 'passed' ||
      fileDigest(repoRoot, validationFile) !== record.outputs?.[validationFile]) return false;
  const validation = readJson(path.join(repoRoot, validationFile));
  if (validation.groundId !== groundId || validation.structuralMappingErrors?.length !== 0) return false;
  return [{ url: meta.packUrl, sha256: meta.sha256 }, entry.manifest, course.groundManifest].every(ref => {
    const file = path.join(publicRoot, ref.url);
    return validation.candidateFiles?.[workflow.publicRoot + '/' + ref.url] === ref.sha256 &&
      fs.existsSync(file) && digest(fs.readFileSync(file)) === ref.sha256;
  });
}

function matchesReleasedPreparationInputs(released, publicRoot, meta, entry) {
  const prior = released?.courses.find(course => course.slug === meta.slug);
  if (!prior || prior.sha256 !== meta.sha256) return false;
  const course = readJson(path.join(publicRoot, entry.manifest.url));
  return released.grounds.get(meta.slug) === course.groundManifest.sha256;
}

function releasedCourses(repoRoot, slugs) {
  const git = (...args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    let base;
    try { base = git('merge-base', 'HEAD', 'origin/main'); } catch { base = git('rev-parse', 'HEAD'); }
    const published = file => JSON.parse(git('show', base + ':apps/golf/public/' + file));
    const courses = published('courses/index.json').courses, groundEntries = published('courses/v2-index.json').courses;
    const grounds = new Map(groundEntries.filter(row => slugs.includes(row.slug)).map(row =>
      [row.slug, published(row.manifest.url).groundManifest.sha256]));
    return { courses, grounds };
  } catch {
    // When the previous registration is unknown a missing bake remains a blocking error.
    return null;
  }
}

/** Before the first pictures only the absent GPU result of a verified new candidate is pending.
 * The strict report keeps its original errors. The final gate opens every published prepared product. */
export async function phasedGroundQuality({ groundId, publicRoot = path.join(ROOT, 'apps/golf/public'), repoRoot = ROOT, phase }) {
  if (!['before-bake', 'after-bake'].includes(phase)) throw new Error('unknown quality phase: ' + phase);
  const report = checkGroundQuality({ groundId, publicRoot, repoRoot });
  const slugs = (report.summary?.courses ?? []).map(row => row.slug);
  const revisions = courseSourceRevisions(repoRoot, slugs);
  if (phase === 'after-bake') {
    try {
      await checkPreparedStartup(publicRoot, revisions, slugs);
    } catch (error) {
      report.errors.push('prepared release verification: ' + error.message);
    }
    return { ...report, phase, ok: report.errors.length === 0 };
  }
  const { pending, stale, unvalidated } = await preparationForPictures({ groundId, publicRoot, repoRoot }, slugs, revisions);
  const deferred = new Set(pending.map(({ slug }) => slug + ': ' + MISSING_WATER_PREPARATION));
  return preliminaryResult(report, pending, deferred, [...stale, ...unvalidated].map(issue => issue.message));
}

export async function preparationForPictures({ groundId, publicRoot = path.join(ROOT, 'apps/golf/public'), repoRoot = ROOT }, slugs,
  revisions = null) {
  const pending = [], stale = [], unvalidated = [];
  if (!slugs.length) return { pending, stale, unvalidated };
  revisions ??= courseSourceRevisions(repoRoot, slugs);
  const graph = readJson(path.join(publicRoot, 'courses/v2-index.json')).courses;
  const player = readJson(path.join(publicRoot, 'courses/index.json')).courses;
  let released;
  for (const slug of slugs) {
    const meta = player.find(entry => entry.slug === slug), entry = graph.find(e => e.slug === slug);
    if (!meta || !entry?.manifest?.url || !fs.existsSync(path.join(publicRoot, entry.manifest.url))) continue; // Registration failures belong to source quality.
    const ref = meta.preparedWater ?? meta.preparedWaterUnsupported;
    if (ref) {
      const course = readJson(path.join(publicRoot, entry.manifest.url));
      const revision = revisions[slug];
      const identity = await preparedWaterIdentity({ meta, groundSha256: course.groundManifest.sha256, revision });
      const reasons = [];
      if (ref.identity !== identity || (!meta.preparedWater && ref.revision !== revision))
        reasons.push('registered detailed water preparation belongs to different inputs');
      const drawError = meta.preparedWater && registeredWaterBytes(publicRoot, ref).error;
      if (drawError) reasons.push(drawError);
      if (reasons.length) stale.push({ slug, message: slug + ': ' + reasons.join('. '), ...(drawError ? { drawError } : {}) });
      continue;
    }
    released ??= releasedCourses(repoRoot, slugs);
    if (!validatedNewPreparation({ repoRoot, publicRoot, groundId, meta, entry, released })) {
      unvalidated.push({ slug, releasedInputs: matchesReleasedPreparationInputs(released, publicRoot, meta, entry),
        message: slug + ': missing detailed water preparation without a matching newly validated pack and ground' });
      continue;
    }
    pending.push({ slug, packSha256: meta.sha256, product: 'detailed water' });
  }
  return { pending, stale, unvalidated };
}

export function preliminaryResult(report, pending, deferred, extra) {
  const blockingErrors = [...new Set([...report.errors.filter(error => !deferred.has(error)), ...extra])];
  return { ...report, phase: 'before-bake', ok: report.ok && !pending.length && !extra.length,
    readyForFirstPictures: !blockingErrors.length, pending, blockingErrors };
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (!k.startsWith('--')) throw new Error(`Unexpected argument: ${k}`);
    const v = argv[i + 1];
    if (!v || v.startsWith('--')) throw new Error(`${k} requires a value`);
    opts[k.slice(2)] = v;
    i++;
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.ground) {
    throw new Error('Usage: check-course-quality.mjs --ground ID [--public-root DIR] [--phase before-bake|after-bake]');
  }
  const parameters = {
    groundId: opts.ground,
    publicRoot: opts['public-root'] ? path.resolve(opts['public-root']) : path.join(ROOT, 'apps/golf/public'),
    ...(opts['max-facility-luminance'] ? { checkFacilityMaxLum: Number(opts['max-facility-luminance']) } : {}),
  };
  const phase = opts.phase;
  const report = phase ? await phasedGroundQuality({ ...parameters, phase }) : checkGroundQuality(parameters);
  console.log(JSON.stringify(report, null, 2));
  if (!(phase === 'before-bake' ? report.readyForFirstPictures : report.ok)) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
