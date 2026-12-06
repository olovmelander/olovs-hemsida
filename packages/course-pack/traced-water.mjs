/* A ground's traced water, as its packs take it (5 December 2026).

   tools/water-trace.mjs traces every water body a ground publishes from the ground's photos and its laser, and
   records the result, with the looks taken at it, in geo_data/course-v2/<ground>/water/traced-water.json. Each
   body there remembers, for each layout, the key of the ring its builder made (`seedKey`: the ring's point count
   and first point, as the pack writes them) and the ring it is now drawn with, in that layout's own frame.

   Every pack is compiled through compile-pack.mjs, whichever builder made its model, so this is where every ground
   takes its traced water: a body whose builder ring is the seed of a traced body is drawn with the trace. A body
   the record does not name keeps its builder's ring, and the record's test (water-trace.node-test.mjs) says so;
   a builder that changes a ring changes its key, so a new seed is never silently given an old trace. A body the
   record has merged into another (a piece of one lake its builder cut up, which the other is traced whole as) is
   not drawn. A body traced in pieces (its water cut by a bridge's mapped deck, or a creek that leaves its ring and
   comes back) is drawn as each piece, at the body's own level. */
import fs from 'node:fs';
import path from 'node:path';

export const TRACED_WATER_DIR = 'geo_data/course-v2';
export const tracedWaterPath = groundId => `${TRACED_WATER_DIR}/${groundId}/water/traced-water.json`;

/** A ring's key as a pack writes it: its point count and its first point. */
export const ringKey = ring => `${ring.length}|${ring[0][0]}|${ring[0][1]}`;

/** What a layout takes from a ground's record: by the key of its builder's ring, the ring to draw instead, or
 * `merged` for a piece drawn as part of another body. */
export function tracedWaterFor(record, slug) {
  const bySeed = new Map();
  for (const body of record?.bodies ?? []) {
    const layout = body.layouts?.[slug];
    if (!layout || body.status !== 'traced') continue;
    bySeed.set(layout.seedKey, { ring: layout.ring, innerRings: layout.innerRings ?? [], area: layout.area,
      parts: (layout.parts ?? []).map(part => ({ ring: part.ring, innerRings: part.innerRings ?? [], area: part.area })) });
  }
  for (const body of record?.untraced ?? []) {
    const layout = body.layouts?.[slug];
    if (layout && body.status === 'merged') bySeed.set(layout.seedKey, { merged: body.into });
  }
  return bySeed;
}

/** The model's water with its traced bodies drawn as traced; every other body as it was, byte for byte. */
export function applyTracedWater(water, traced) {
  if (!traced?.size) return water;
  const merged = body => !body.stream && body.ring?.length >= 3 && traced.get(ringKey(body.ring))?.merged;
  return water.filter(body => !merged(body)).flatMap(body => {
    if (body.stream || !(body.ring?.length >= 3)) return [body];
    const trace = traced.get(ringKey(body.ring));
    if (!trace) return [body];
    const { innerRings, ...rest } = body;
    // a body traced in pieces (cut by a bridge's deck) is drawn as each piece, at the body's own level
    return [trace, ...(trace.parts ?? [])].map((piece, index) => ({ ...rest, ring: piece.ring, area: piece.area ?? body.area,
      ...(index && body.sourceFeatureId ? { id: `${body.id ?? body.sourceFeatureId}-piece-${index + 1}` } : {}),
      ...(piece.innerRings.length ? { innerRings: piece.innerRings } : {}) }));
  });
}

/** The record that names a layout, or null: one ground's file names its layouts. */
export function loadTracedWater(root, slug) {
  const dir = path.join(root, TRACED_WATER_DIR);
  if (!fs.existsSync(dir)) return null;
  for (const ground of fs.readdirSync(dir)) {
    const file = path.join(root, tracedWaterPath(ground));
    if (!fs.existsSync(file)) continue;
    const record = JSON.parse(fs.readFileSync(file, 'utf8'));
    if ((record.layouts ?? []).includes(slug)) return tracedWaterFor(record, slug);
  }
  return null;
}
