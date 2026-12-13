import path from 'node:path';
import { isSurveyedFairwayTree, isSurveyedIsolatedCrown } from '../../packages/course-v2/object-registry.mjs';
import { measureSurveyCrowns } from '../../packages/course-v2/vegetation/isolated-crowns.mjs';
import { readJson } from '../../packages/course-workflow/io.mjs';
import { measureLandmarks, readLandmarkSurvey } from './landmarks.mjs';

// A confirmed tree that is still a positive control keeps its measured extent
// when a ground changes from automatic vegetation to a reviewed detector.
export function retainedSurvey(ctx, records) {
  const prior = records.filter((r) => isSurveyedFairwayTree(r) || isSurveyedIsolatedCrown(r));
  if (!prior.length) return { entries: [], inputs: [] };
  const survey = readLandmarkSurvey(ctx.root, ctx.groundId);
  if (!survey) return { entries: [], inputs: [] };
  const controls = measureLandmarks(survey.controls, prior, survey.radiusMetres);
  const retained = new Set(controls.filter((c) => c.ok && c.expect === 'tree').map((c) => c.treeId));
  const sources = survey.sources.filter((ref) => ref.path.endsWith('.json')).map((ref) => readJson(ctx.root, ref.path));
  const crowns = sources
    .filter((s) => s.groundId === ctx.groundId && s.laser?.raster && Array.isArray(s.windows))
    .flatMap((s) => s.windows.flatMap(measureSurveyCrowns));
  const entries = prior
    .filter((r) => retained.has(r.id))
    .map((record) => {
      const matches = crowns.filter((c) => c.contains(record.easting, record.northing));
      if (matches.length !== 1)
        throw Error(record.id + ': confirmed baseline tree needs its unique measured crown footprint');
      return { record, crown: matches[0] };
    });
  return { entries, inputs: [survey.file, ...survey.sources.map((r) => r.path)].map((f) => path.resolve(ctx.root, f)) };
}
