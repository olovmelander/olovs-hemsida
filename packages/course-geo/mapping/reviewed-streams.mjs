import { createHash } from 'node:crypto';
import { onSegment, segmentsIntersect } from './segments.mjs';

function assertBankTopology(id, banks) {
  const edges = [];
  function add(a, b, label) {
    if (a[0] === b[0] && a[1] === b[1]) throw new Error(`Collapsed ${label} in ${id}`);
    edges.push({ a, b, label, minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]),
      minY: Math.min(a[1], b[1]), maxY: Math.max(a[1], b[1]) });
  }
  for (const [i, [a, b]] of banks.entries()) {
    add(a, b, `transect ${i}`);
    if (i) {
      add(banks[i - 1][0], a, `first bank ${i - 1} to ${i}`);
      add(banks[i - 1][1], b, `second bank ${i - 1} to ${i}`);
    }
  }
  edges.sort((a, b) => a.minX - b.minX);
  for (let i = 0; i < edges.length; i++) {
    const before = edges[i];
    for (let j = i + 1; j < edges.length && edges[j].minX <= before.maxX; j++) {
      const after = edges[j];
      if (after.minY > before.maxY || before.minY > after.maxY) continue;
      const joint = [before.a, before.b].find(p => p === after.a || p === after.b);
      if (joint) {
        const otherBefore = before.a === joint ? before.b : before.a;
        const otherAfter = after.a === joint ? after.b : after.a;
        if (!onSegment(joint, otherBefore, otherAfter) && !onSegment(joint, otherAfter, otherBefore)) continue;
      }
      if (segmentsIntersect(before.a, before.b, after.a, after.b)) {
        throw new Error(`Crossed reviewed banks in ${id}: ${before.label} intersects ${after.label}`);
      }
    }
  }
}

function portion(line, start, end) {
  let distance = 0;
  const result = [];
  for (let k = 1; k < line.length; k++) {
    const [x, z] = line[k - 1], dx = line[k][0] - x, dz = line[k][1] - z;
    const length = Math.hypot(dx, dz), next = distance + length;
    if (length && next > start && distance < end) {
      for (const at of [Math.max(start, distance), Math.min(end, next)]) {
        const t = (at - distance) / length;
        const p = [+(x + t * dx).toFixed(2), +(z + t * dz).toFixed(2)];
        const last = result.at(-1);
        if (!last || p[0] !== last[0] || p[1] !== last[1]) result.push(p);
      }
    }
    distance = next;
  }
  return result;
}

/* Transverse, ordered bank pairs replace only the observed interval on its source way.
   A source geometry change invalidates chainages and must be reviewed again. */
export function applyReviewedStreams(streams, features, local) {
  const groups = new Map();
  for (const feature of features) {
    const source = feature.properties?.sourceWayId;
    if (!streams.some(stream => stream.id === source)) throw new Error(`Unknown reviewed stream source ${source}`);
    if (!groups.has(source)) groups.set(source, []);
    groups.get(source).push(feature);
  }
  return streams.flatMap(stream => {
    const reviews = groups.get(stream.id);
    if (!reviews) return [stream];
    const digest = createHash('sha256').update(JSON.stringify(stream.line)).digest('hex');
    const length = stream.line.slice(1).reduce((sum, point, k) => sum + Math.hypot(point[0] - stream.line[k][0], point[1] - stream.line[k][1]), 0);
    const result = [];
    let cursor = 0;
    function appendOriginal(end) {
      const line = portion(stream.line, cursor, end);
      if (line.length >= 2) result.push({ ...stream, id: cursor === 0 ? stream.id : `${stream.id}-from-${cursor}`, sourceWayId: stream.id, line });
    }
    for (const feature of reviews.toSorted((a, b) => a.properties.fromMetres - b.properties.fromMetres)) {
      const { fromMetres, toMetres, sourceLineSha256, observation } = feature.properties;
      if (digest !== sourceLineSha256 || !Number.isFinite(fromMetres) || !Number.isFinite(toMetres) ||
          fromMetres < cursor || toMetres <= fromMetres || toMetres > length + .001 || !observation) throw new Error(`Invalid or stale stream reach ${feature.id}`);
      appendOriginal(fromMetres);
      if (observation.type === 'no-distinct-open-water') {
        const line = portion(stream.line, fromMetres, toMetres);
        const source = feature.geometry?.type === 'LineString' && feature.geometry.coordinates.map(local);
        if (!source || line.length !== source.length || line.some(([x, z], k) => Math.hypot(source[k][0] - x, source[k][1] - z) > .02)) {
          throw new Error(`Dry interval differs from its source way in ${feature.id}`);
        }
        result.push({ ...stream, id: feature.id, sourceWayId: stream.id, line, observation, contextOnly: true, waterSurfaceStatus: observation.type });
        cursor = toMetres;
        continue;
      }
      const vegetated = observation.type === 'vegetated-channel';
      if ((!vegetated && observation.type !== 'observed-open-water') || feature.geometry?.type !== 'MultiLineString' || feature.geometry.coordinates.length < 2) {
        throw new Error(`Missing observed bank pairs in ${feature.id}`);
      }
      const banks = feature.geometry.coordinates.map(pair => {
        if (pair.length !== 2 || pair.some(point => point.length !== 2 || !point.every(Number.isFinite))) throw new Error(`Invalid bank pair in ${feature.id}`);
        return pair.map(local);
      });
      const widths = banks.map(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]));
      if (widths.some(width => !(width > 0))) throw new Error(`Coincident banks in ${feature.id}`);
      assertBankTopology(feature.id, banks);
      const line = banks.map(([a, b]) => [+(0.5 * (a[0] + b[0])).toFixed(2), +(0.5 * (a[1] + b[1])).toFixed(2)]);
      result.push({ id: feature.id, kind: stream.kind, sourceWayId: stream.id, line,
        w: +widths.toSorted((a, b) => a - b)[Math.floor(widths.length / 2)].toFixed(2), reviewedBanks: banks, observation,
        ...(vegetated ? { contextOnly: true, waterSurfaceStatus: observation.type } : {}) });
      cursor = toMetres;
    }
    appendOriginal(length);
    return result;
  });
}
