import { describe, expect, it } from 'vitest';
import {
  benchmarkForHcp,
  benchmarkPresets,
  compareToBenchmark,
  estimateStrokesGained,
  expectedStrokes,
  resolveCurrentHcp,
} from './hcp-benchmark.mjs';

describe('hcp-benchmark & estimated Strokes Gained', () => {
  it('interpolates handicap benchmarks smoothly between tiers', () => {
    const b10 = benchmarkForHcp(10);
    const b15 = benchmarkForHcp(15);
    const b125 = benchmarkForHcp(12.5);
    expect(b10.toPar18).toBe(13.0);
    expect(b15.toPar18).toBe(18.5);
    expect(b125.toPar18).toBe(15.8);
    expect(b125.girPct).toBe(29);
  });

  it('builds sensible current + target HCP presets', () => {
    expect(resolveCurrentHcp({ exactHcp: 15.2, playingHcp: 16 })).toBe(15.2);
    expect(resolveCurrentHcp({ avgToPar18: 16.5 })).toBe(14);
    const presets = benchmarkPresets(15.2);
    expect(presets[0].key).toBe('current');
    expect(presets.map(p => p.hcp)).toEqual([15.2, 10, 5, 0]);
  });

  it('compares player metrics against a chosen handicap benchmark', () => {
    const stats = {
      rounds: 8,
      holes: 144,
      average: 15.0,
      fairways: { hit: 62, tried: 112 },       // 55% vs 45% (strong)
      greens: { hit: 28, tried: 144, scrambling: 24, scramblingTried: 116 }, // 19% GIR vs 24% (focus)
      putts: { holes: 144, perHole: 1.85, onGir: 1.98, offGir: 1.82 },
      strokeCosts: { threePutts: 2.0, penalties: 1.8, doubles: 3.0 },
    };
    const cmp = compareToBenchmark(stats, 15);
    expect(cmp.rows.find(r => r.key === 'fairway').status).toBe('strong');
    expect(cmp.rows.find(r => r.key === 'gir').status).toBe('focus');
    expect(cmp.rows.find(r => r.key === 'putts').status).toBe('strong');
  });

  it('produces self-consistent scorecard Strokes Gained summing exactly to total', () => {
    const stats = {
      rounds: 10,
      holes: 180,
      average: 17.2,
      fairways: { hit: 70, tried: 140 },
      greens: { hit: 36, tried: 180, scrambling: 30, scramblingTried: 144 },
      putts: { holes: 180, perHole: 1.88, onGir: 1.95, offGir: 1.86 },
      strokeCosts: { threePutts: 2.2, penalties: 1.5, doubles: 3.5 },
    };
    const sg15 = estimateStrokesGained(stats, 15);
    expect(sg15.mode).toBe('scorecard');
    expect(sg15.total).toBe(1.3); // 18.5 - 17.2
    const sum = Math.round(sg15.categories.reduce((s, c) => s + c.value, 0) * 10) / 10;
    expect(sum).toBe(sg15.total);

    const sg10 = estimateStrokesGained(stats, 10);
    expect(sg10.total).toBe(-4.2); // 13.0 - 17.2
    const sum10 = Math.round(sg10.categories.reduce((s, c) => s + c.value, 0) * 10) / 10;
    expect(sum10).toBe(sg10.total);
    expect(sg10.focus).not.toBeNull();
  });

  it('switches to GPS mode when >= 9 holes carry fromToGreen/toToGreen distances', () => {
    expect(expectedStrokes(150, 'fairway', 10)).toBeGreaterThan(expectedStrokes(100, 'fairway', 10));
    expect(expectedStrokes(120, 'bunker', 10)).toBeGreaterThan(expectedStrokes(120, 'fairway', 10));

    const shots = [];
    for (let hole = 1; hole <= 10; hole++) {
      shots.push(
        { course: 'angso', round: 1, hole, club: 'driver', fromLie: 'tee', toLie: 'fairway', fromToGreen: 350, toToGreen: 120, outcome: 'played', penalty: 0 },
        { course: 'angso', round: 1, hole, club: 'iron-8', fromLie: 'fairway', toLie: 'green', fromToGreen: 120, toToGreen: 7, outcome: 'played', penalty: 0 },
      );
    }
    const stats = {
      rounds: 1, holes: 18, average: 10.0,
      fairways: { hit: 8, tried: 14 },
      greens: { hit: 8, tried: 18, scrambling: 4, scramblingTried: 10 },
      putts: { holes: 18, perHole: 1.85, onGir: 1.95, offGir: 1.77 },
      strokeCosts: { threePutts: 1.0, penalties: 1.0, doubles: 1.0 },
    };
    const sg = estimateStrokesGained(stats, 10, { shots });
    expect(sg.mode).toBe('gps');
    expect(sg.gpsHoles).toBe(10);
    const sum = Math.round(sg.categories.reduce((s, c) => s + c.value, 0) * 10) / 10;
    expect(sum).toBe(sg.total);
  });

  it('integrates directly with playerStats(exampleData(...))', async () => {
    const { exampleData, playerStats } = await import('./stats-model.mjs');
    const { DEFAULT_BAG } = await import('../engine/caddie.js');
    const courses = [
      { slug: 'angso', name: 'Ängsö GK', par: 72, holes: 18, status: 'playable', tees: { names: ['Vit', 'Gul'], def: 1 } },
      { slug: 'norrfallsviken', name: 'Norrfällsvikens GK', par: 73, holes: 18, status: 'playable', tees: { names: ['Gul'], def: 0 } },
      { slug: 'puttom', name: 'Puttom', par: 72, holes: 18, status: 'playable', tees: { names: ['Vit', 'Gul'], def: 1 } },
    ];
    const ex = exampleData({ courses, bag: DEFAULT_BAG });
    const stat = playerStats({ ...ex, bag: DEFAULT_BAG, courses });
    const cmp = compareToBenchmark(stat, 15);
    const sg = estimateStrokesGained(stat, 15, { shots: ex.shots, rounds: ex.rounds });
    expect(cmp.rows.map(r => r.key)).toEqual(expect.arrayContaining(['toPar', 'fairway', 'gir', 'scrambling', 'putts', 'threePutts']));
    expect(sg.categories).toHaveLength(4);
    const sum = Math.round(sg.categories.reduce((s, c) => s + c.value, 0) * 10) / 10;
    expect(sum).toBe(sg.total);
  });
});
