import { inflateSync } from 'node:zlib';
import { LANDCOVER, isTreeClass } from '../apps/golf/src/engine/landcover.mjs';

/** Transfer only positively identified source cells at the target cell centres.
 * Keep measured optical distinctions between pale/green open land and tree types. */
export function applyVistaCover(cells, grid, sheets) {
  for (const sheet of sheets) {
    if (sheet.enc !== 'zlib+b64' || !(sheet.cell > 0) || !Number.isInteger(sheet.nx) || !Number.isInteger(sheet.nz))
      throw new Error('Invalid surveyed cover sheet');
    const data = inflateSync(Buffer.from(sheet.b64, 'base64'));
    if (data.length !== sheet.nx * sheet.nz) throw new Error('Truncated surveyed cover sheet');
    const start = (min, origin) => Math.max(0, Math.ceil((min - origin) / grid.spacing - .5));
    const r0 = start(sheet.z0, grid.z0), c0 = start(sheet.x0, grid.x0);
    const r1 = Math.min(grid.height, start(sheet.z0 + sheet.nz * sheet.cell, grid.z0));
    const c1 = Math.min(grid.width, start(sheet.x0 + sheet.nx * sheet.cell, grid.x0));
    for (let r = r0; r < r1; r++) {
      const row = Math.floor((grid.z0 + (r + .5) * grid.spacing - sheet.z0) / sheet.cell);
      for (let c = c0; c < c1; c++) {
        const col = Math.floor((grid.x0 + (c + .5) * grid.spacing - sheet.x0) / sheet.cell);
        const kind = data[row * sheet.nx + col];
        if (!kind) continue;
        const i = r * grid.width + c, original = cells[i];
        if (kind === LANDCOVER.TREES && isTreeClass(original)) continue;
        if (kind === LANDCOVER.OPEN_GREEN && original === LANDCOVER.OPEN_PALE) continue;
        cells[i] = kind;
      }
    }
  }
}
