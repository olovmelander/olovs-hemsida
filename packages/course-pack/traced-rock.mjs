/* A ground's traced rock, as its packs take it (14 December 2026).

   tools/rock-trace.mjs traces the rock beside play from the ground's photos and its laser, and records the result,
   with the looks taken at it, in geo_data/course-v2/<ground>/rock/traced-rock.json. For each layout it holds the
   rock areas (in the layout's own frame: the traced areas, and the builder's own rock that no traced area holds) and
   the stones, each [x, z, length, width, height, heading].

   Every pack is compiled through compile-pack.mjs, whichever builder made its model, so this is where every ground
   takes its rock: a layout the record names draws its areas as its rock (vegetation `rock`) and carries its stones
   as `rock.stones`, which both modes stand (engine/rock-stones.mjs). A layout the record does not name is compiled
   as it was, byte for byte. A record is used only once both its looks have seen every sheet as it is
   (rock-trace.mjs --check); until then the packs keep the builder's rock. */
import fs from 'node:fs';
import path from 'node:path';

export const TRACED_ROCK_DIR = 'geo_data/course-v2';
export const tracedRockPath = groundId => `${TRACED_ROCK_DIR}/${groundId}/rock/traced-rock.json`;

/** What a layout takes from a ground's record: its rock areas and its stones. */
export function tracedRockFor(record, slug) {
  const layout = record?.byLayout?.[slug];
  if (!layout) return null;
  return { areas: layout.areas.map(a => (a.innerRings?.length ? { ring: a.ring, innerRings: a.innerRings } : a.ring)), stones: layout.stones };
}

/** A record both of whose looks have seen every sheet as it is: only such a record is drawn. */
export function rockRecordLooked(record) {
  return Boolean(record?.look && record.second && (record.sheets ?? []).every(sheet =>
    record.look.sheets?.[sheet.id] === sheet.signature && record.second.seen?.[sheet.id] === sheet.signature));
}

/** The model's vegetation with the traced areas as its rock; every other kind as it was. */
export function applyTracedRock(vegetation, traced) {
  if (!traced) return vegetation;
  return { ...vegetation, rock: traced.areas };
}

/** The pack's own rock list, or null where it has none. */
export const packRockOf = vectors => vectors?.rock ?? null;

/** The record that names a layout, or null: one ground's file names its layouts. */
export function loadTracedRock(root, slug) {
  const dir = path.join(root, TRACED_ROCK_DIR);
  if (!fs.existsSync(dir)) return null;
  for (const ground of fs.readdirSync(dir)) {
    const file = path.join(root, tracedRockPath(ground));
    if (!fs.existsSync(file)) continue;
    const record = JSON.parse(fs.readFileSync(file, 'utf8'));
    if ((record.layouts ?? []).includes(slug)) return rockRecordLooked(record) ? tracedRockFor(record, slug) : null;
  }
  return null;
}
