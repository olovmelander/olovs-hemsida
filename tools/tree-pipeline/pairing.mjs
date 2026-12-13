/* How drawn trees are paired with marked trees for a score. A round declares its rule before scoring, as
   `matchingRule.pairing` in its reference windows:

   - 'nearest-first' (every round to December 2026, and the default): the closest pair first, each tree once
     (`matchOneToOne`). A mark can be taken by a tree that had another mark to go to, which leaves a correctly
     placed tree counted as extra.
   - 'most-pairs' (the owner's decision of 7 December 2026 for rounds marked after it): the largest number of
     one-to-one pairs within the radius. A fallback is paired only where no counted tree can take its place:
     a drawn tree that would not count as extra if left over (outside the plot, or in an ambiguity mask), or a
     mark that is not scored. Of the pairings left, the one with the shortest total distance.

   The counts then depend on the two sets of trees and never on the order they are listed in. */

export const PAIRINGS = Object.freeze(['nearest-first', 'most-pairs']);

/** The cheapest assignment of every row to its own column (rows <= columns), by the Hungarian method. */
function assign(rows, columns, cost) {
  const u = new Float64Array(rows + 1), v = new Float64Array(columns + 1);
  const rowOf = new Int32Array(columns + 1), way = new Int32Array(columns + 1);
  for (let row = 1; row <= rows; row++) {
    rowOf[0] = row;
    let column = 0;
    const least = new Float64Array(columns + 1).fill(Infinity), used = new Uint8Array(columns + 1);
    do {
      used[column] = 1;
      const current = rowOf[column];
      let delta = Infinity, next = 0;
      for (let j = 1; j <= columns; j++) {
        if (used[j]) continue;
        const slack = cost(current - 1, j - 1) - u[current] - v[j];
        if (slack < least[j]) { least[j] = slack; way[j] = column; }
        if (least[j] < delta) { delta = least[j]; next = j; }
      }
      for (let j = 0; j <= columns; j++) {
        if (used[j]) { u[rowOf[j]] += delta; v[j] -= delta; } else least[j] -= delta;
      }
      column = next;
    } while (rowOf[column] !== 0);
    do { const previous = way[column]; rowOf[column] = rowOf[previous]; column = previous; } while (column);
  }
  const columnOf = new Int32Array(rows).fill(-1);
  for (let j = 1; j <= columns; j++) if (rowOf[j]) columnOf[rowOf[j] - 1] = j - 1;
  return columnOf;
}

/**
 * The most one-to-one pairs within `radius`, in the shape `matchOneToOne` returns.
 * `countedReference(mark)` and `countedPredicted(tree)` say which are counted when left over; the others are fallbacks.
 */
export function pairMostTrees(reference, predicted, radius = 4, { countedReference = () => true, countedPredicted = () => true } = {}) {
  const near = reference.map(r => predicted.map((p, pi) => ({ pi, d: Math.hypot(p.easting - r.easting, p.northing - r.northing) })).filter(x => x.d <= radius));
  const rows = reference.map((_, ri) => ri).filter(ri => near[ri].length);
  const columns = [...new Set(rows.flatMap(ri => near[ri].map(x => x.pi)))].sort((a, b) => a - b);
  const matches = [];
  if (rows.length) {
    /* A pair outweighs every preference, a counted tree every counted mark, a counted mark every distance. */
    const most = Math.min(rows.length, columns.length);
    const markWeight = radius * most + 1, treeWeight = (most + 1) * markWeight, pairWeight = (most + 1) * treeWeight;
    const columnAt = new Map(columns.map((pi, j) => [pi, j]));
    const table = rows.map(ri => {
      const line = new Float64Array(columns.length).fill(Infinity);
      const mark = countedReference(reference[ri]) ? markWeight : 0;
      for (const { pi, d } of near[ri]) line[columnAt.get(pi)] = d - pairWeight - mark - (countedPredicted(predicted[pi]) ? treeWeight : 0);
      return line;
    });
    /* One spare column a mark, at no cost, is a mark left unpaired. */
    const unreachable = pairWeight * (most + 1);
    const columnOf = assign(rows.length, columns.length + rows.length, (i, j) => (j >= columns.length ? 0 : Number.isFinite(table[i][j]) ? table[i][j] : unreachable));
    rows.forEach((ri, i) => {
      const j = columnOf[i];
      if (j < 0 || j >= columns.length || !Number.isFinite(table[i][j])) return;
      const pi = columns[j];
      matches.push({ ri, pi, d: near[ri].find(x => x.pi === pi).d });
    });
  }
  matches.sort((a, b) => a.d - b.d || a.ri - b.ri || a.pi - b.pi);
  const takenR = new Set(matches.map(m => m.ri)), takenP = new Set(matches.map(m => m.pi));
  return { matches, unmatchedReference: reference.map((_, i) => i).filter(i => !takenR.has(i)), unmatchedPredicted: predicted.map((_, i) => i).filter(i => !takenP.has(i)) };
}
