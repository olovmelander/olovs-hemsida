import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compileGridCourse } from './compile-grid-course.mjs';
import { fittedTransportLine } from '../../../apps/golf/src/engine/transport-line.mjs';
import { mappedLineHalfWidth } from '../../../apps/golf/src/engine/surface-features.mjs';
import { buildMapCourse } from '../../../apps/golf/src/map/map-course.mjs';
import { rebuildPlan } from '../../../tools/course-rebuild.mjs';

const read = file => JSON.parse(readFileSync(new URL('../../../' + file, import.meta.url), 'utf8'));

test('a normal compile regenerates photo-surveyed road reaches before either player consumes them', () => {
  const commands = rebuildPlan('tjusta', { from: 'compile', to: 'compile' })[0].commands.map(args => args.join(' '));
  const prepare = commands.findIndex(cmd => /prepare-osm-context\.py --config tjustabuild\/mapping\/context-config\.json$/.test(cmd));
  const compile = commands.findIndex(cmd => /compile-grid-course\.mjs --config tjustabuild\/mapping\/course-input\.json$/.test(cmd));
  assert.ok(prepare >= 0 && compile > prepare, 'compile must consume the freshly surveyed road context');
  const control = rebuildPlan('bro-hof', { from: 'compile', to: 'compile' })[0].commands;
  assert.ok(control.every(args => args.some(arg => arg.endsWith('/compile-grid-course.mjs'))));

  const config = read('tjustabuild/mapping/course-input.json');
  const context = read('tjustabuild/mapping/context.geojson');
  const { model } = compileGridCourse({
    slug: 'tjusta', groundId: 'tjusta', frame: config.frame, card: read('tjustabuild/reference/club-scorecard.json'), guideNotes: read('tjustabuild/guide-notes.json'),
    routesGeoJson: read('tjustabuild/mapping/routes.geojson'), surfacesGeoJson: read('tjustabuild/mapping/playing-surfaces.geojson'),
    contextGeoJson: context, hf0SpanMetres: 32, fineTerrain: { side: 1025, spacing: 4, x0: -2048, z0: -2048, float32: new Float32Array(1025 ** 2) },
  });
  const pub = file => read('apps/golf/public/' + file);
  const entry = pub('courses/v2-index.json').courses.find(c => c.slug === 'tjusta');
  const course = pub(entry.manifest.url);
  const map = buildMapCourse({ meta: { slug: 'tjusta' }, geo: {}, ground: pub(course.groundManifest.url), course, vectors: model });
  const id = 'w189731690-survey-bunker';
  const survey = context.features.find(feature => feature.id === id);
  const detailed = model.infra.roads.find(road => road.id === id);
  assert.equal(mappedLineHalfWidth(detailed, 3), 1.95);
  const light = map.features.roads.find(road => road.id === id);
  assert.equal(light.width, 3.9);
  const fitted = fittedTransportLine(detailed.line);
  assert.ok(fitted.length > detailed.line.length, 'the real surveyed bend needs intermediate drawing points');
  assert.deepEqual(light.line, fitted.map(([x, z]) => map.frame.toWorld(x, z)));
  for (const [i, [e, n]] of survey.geometry.coordinates.entries()) {
    const [x, z] = detailed.line[i];
    assert.ok(Math.hypot(e - config.frame.easting - x, config.frame.northing - n - z) < 0.02);
    const [wx, wz] = map.frame.toWorld(x, z);
    assert.ok(light.line.some(([mx, mz]) => Math.hypot(mx - wx, mz - wz) < 0.02),
      'both fitted players pass through surveyed control ' + i);
  }
  assert.equal(model.infra.roads.filter(road => road.id === id).length, 1);
});
