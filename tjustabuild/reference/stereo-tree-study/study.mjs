import fs from 'node:fs';
import path from 'node:path';
import { reference } from '../low-tree-study/inputs.mjs';
import { scoreWindows } from '../../../tools/tree-pipeline/benchmark.mjs';

const [command, dir] = process.argv.slice(2);
if (!dir || !['prepare', 'score'].includes(command))
  throw new Error('Use study.mjs prepare|score PRIVATE_DIRECTORY.');
if (command === 'prepare') {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'windows-bounds.json'), JSON.stringify(reference.windows.windows));
  fs.writeFileSync(path.join(dir, 'tree-centres.json'), JSON.stringify(reference.crowns));
} else {
  const rows = JSON.parse(fs.readFileSync(path.join(dir, 'stereo-points.json')));
  const ids = reference.windows.windows.map((w) => w.id),
    settings = [];
  const distance = (p, q) => Math.hypot(p.easting - q.easting, p.northing - q.northing);
  function score(rule, pred) {
    const q = scoreWindows(reference, pred, ids);
    return {
      rule,
      tp: q.tp,
      extra: q.extra,
      missed: q.missed,
      by: q.windows.map((r) => [r.window, r.tp, r.extra, r.missed]),
    };
  }
  const incumbent = new Map(ids.map((id) => [id, rows[id].points.typed.filter((p) => p.photo >= 0.1)]));
  const base = score('reference', incumbent);
  if (base.tp !== 289 || base.extra !== 52 || base.missed !== 50) throw Error('Expected the original combined 22-window laser baseline of 289 matches, 52 extra and 50 missed.');
  for (const method of Object.keys(rows[ids[0]].points))
    for (const area of [0, 1, 2])
      for (const fraction of [0, 0.15, 0.3])
        for (const cap of [8, 100])
          for (const minNew of [0, 3, 7, 12])
            for (const minPhoto of [0.1, 0.2]) {
              const pred = new Map(
                ids.map((id) => {
                  const r = rows[id];
                  const keep = r.points[method].filter(
                    (p) =>
                      p.photo >= minPhoto &&
                      (p.height > cap ||
                        p.features.ncc[area] < 0.7 ||
                        p.features.h[area] >= p.height * fraction),
                  );
                  const extra =
                    minNew === 0
                      ? []
                      : r.proposals[area].filter(
                          (p) =>
                            p.features.ncc[area] >= 0.75 &&
                            p.height >= minNew &&
                            p.height <= cap &&
                            !keep.some((q) => distance(p, q) < 4),
                        );
                  return [id, [...keep, ...extra]];
                }),
              );
              settings.push(score({ method, area, fraction, cap, minNew, minPhoto }, pred));
            }
  const rates = (p) => [p.tp / (p.tp + p.extra), p.tp / (p.tp + p.missed)],
    rank = (a, b) => Math.min(...rates(b)) - Math.min(...rates(a)) || b.tp - a.tp;
  const holeOf = new Map(reference.windows.windows.map((w) => [w.id, w.holes[0]]));
  const folds = {};
  for (const hole of new Set(holeOf.values())) {
    const train = settings
      .map((s) => {
        const t = s.by.filter(([w]) => holeOf.get(w) !== hole);
        return {
          s,
          tp: t.reduce((i, x) => i + x[1], 0),
          extra: t.reduce((i, x) => i + x[2], 0),
          missed: t.reduce((i, x) => i + x[3], 0),
        };
      })
      .sort(rank)[0].s;
    folds[hole] = { rule: train.rule, test: train.by.filter(([w]) => holeOf.get(w) === hole) };
  }
  const keep = (x) => (x ? Object.fromEntries(Object.entries(x).filter(([k]) => k !== 'by')) : null);
  const sorted = settings.sort(rank);
  const out = {
    settings: settings.length,
    passes: settings.filter((s) => rates(s).every((x) => x >= 0.9)).length,
    baseline: keep(base),
    best: keep(sorted[0]),
    at90Precision: keep(sorted.find((s) => rates(s)[0] >= 0.9)),
    at90Recall: keep(sorted.find((s) => rates(s)[1] >= 0.9)),
    folds: folds,
  };
  const withheld = Object.values(folds).flatMap((f) => f.test);
  out.leaveHoleOut = [1, 2, 3].map((i) => withheld.reduce((n, r) => n + r[i], 0));
  fs.writeFileSync(path.join(dir, 'stereo-scored.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify({ ...out, folds: undefined }));
}
