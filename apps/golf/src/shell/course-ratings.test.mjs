import { describe, expect, it } from 'vitest';
import {
  COURSE_RATINGS,
  courseHandicap,
  formatExactHcp,
  formatRating,
  minGolfSummary,
  netDoubleBogeyCap,
  normalizeExactHandicap,
  normalizeHcpProfile,
  resolvePlayingHandicap,
  scoreDifferential18,
  teeRating,
  whsIndexFromDifferentials,
  whsIndexTrend,
} from './course-ratings.mjs';

describe('course-ratings & WHS helpers', () => {
  it('normalizes decimal exact HCP and profile safely', () => {
    expect(normalizeExactHandicap('14,26')).toBe(14.3);
    expect(normalizeExactHandicap(-15)).toBe(-10);
    expect(normalizeExactHandicap(70)).toBe(54);
    expect(normalizeExactHandicap('')).toBeNull();
    expect(normalizeHcpProfile({ exact: '12,4', gender: 'women', targetHcp: 8 })).toEqual({
      exact: 12.4,
      gender: 'women',
      targetHcp: 8,
    });
    expect(formatExactHcp(14.2)).toBe('14,2');
    expect(formatExactHcp(-1.4)).toBe('−1,4');
  });

  it('resolves verified SGF CR & Slope ratings and returns null for unrated tees', () => {
    const angsoGul = teeRating('angso', 'Gul', 'men');
    expect(angsoGul).toMatchObject({ cr: 70.9, slope: 128, par: 72, holes: 18, gender: 'men' });
    expect(formatRating(angsoGul)).toBe('CR 70,9 · Slope 128');

    const angsoOraWomen = teeRating('angso', 'Ora', 'women');
    expect(angsoOraWomen).toMatchObject({ cr: 63.3, slope: 101 });
    expect(teeRating('angso', 'Ora', 'men')).toBeNull();
    expect(teeRating('veckefjarden-korthalsbanan', 'Gul', 'men')).toBeNull();
    expect(Object.keys(COURSE_RATINGS).length).toBeGreaterThanOrEqual(12);
  });

  it('computes WHS 2024+ Course Handicap for 18 and 9 holes', () => {
    const angsoGul = teeRating('angso', 'Gul', 'men'); // CR 70.9, Slope 128, Par 72
    // 14.2 * (128/113) + (70.9 - 72) = 16.085 - 1.1 = 14.985 -> 15
    expect(courseHandicap(14.2, angsoGul, 18)).toBe(15);
    // 9 holes: (14.2/2) * (128/113) + (-1.1/2) = 8.042 - 0.55 = 7.492 -> 7
    expect(courseHandicap(14.2, angsoGul, 9)).toBe(7);

    const broHofVit = teeRating('bro-hof-stadium', 'Vit', 'men'); // CR 77.3, Slope 140, Par 72
    // 10.0 * (140/113) + 5.3 = 12.389 + 5.3 = 17.689 -> 18
    expect(courseHandicap(10.0, broHofVit, 18)).toBe(18);
  });

  it('falls back gracefully when a course or tee is unrated', () => {
    const auto = resolvePlayingHandicap({
      slug: 'angso',
      teeName: 'Gul',
      hcpProfile: { exact: 14.2, gender: 'men' },
      fallbackHandicap: 18,
    });
    expect(auto.auto).toBe(true);
    expect(auto.handicap).toBe(15);

    const manual = resolvePlayingHandicap({
      slug: 'veckefjarden-korthalsbanan',
      teeName: 'Gul',
      hcpProfile: { exact: 14.2, gender: 'men' },
      fallbackHandicap: 7,
    });
    expect(manual.auto).toBe(false);
    expect(manual.handicap).toBe(7);
  });

  it('caps scores at WHS Net Double Bogey and builds Klar för Min Golf summary', () => {
    expect(netDoubleBogeyCap(4, 1)).toBe(7);
    const pars = Array(18).fill(4);
    const holeIndices = Array.from({ length: 18 }, (_, i) => i + 1);
    const holes = pars.map((par, i) => ({
      n: i + 1,
      par,
      strokes: i === 0 ? 10 : i === 1 ? null : 5, // hole 1 (index 1) gets 1 stroke -> cap 7; hole 2 picked -> cap 7
      putts: 2,
      fairway: 'hit',
      picked: i === 1,
    }));
    const record = {
      id: 1,
      course: 'angso',
      courseName: 'Ängsö GK',
      date: '2026-08-12',
      tee: 'Gul',
      handicap: 18,
      holeCount: 18,
      pars,
      holeIndices,
      holes,
      totals: { played: 18, strokes: 90, par: 68, toPar: 22, points: 32 },
    };
    const summary = minGolfSummary(record, { gender: 'men' });
    expect(summary.cappedCount).toBe(1);
    expect(summary.pickedCount).toBe(1);
    // 16 holes * 5 = 80 + hole1 capped 7 + hole2 picked 7 = 94
    expect(summary.adjustedGross).toBe(94);
    expect(summary.differential).toBe(scoreDifferential18(94, teeRating('angso', 'Gul', 'men')));
    expect(summary.copyText).toContain('Justerad (WHS): 94');
    expect(summary.copyText).toContain('H1: 10→7*');
    expect(summary.copyText).toContain('H2: X (7*)');
  });

  it('calculates WHS rolling Handicap Index using best-N-of-20 table', () => {
    expect(whsIndexFromDifferentials([16.0, 14.0, 15.0])).toBe(12.0); // 3 diffs -> lowest (14) - 2.0
    expect(whsIndexFromDifferentials([16.0, 14.0, 15.0, 13.0, 12.0])).toBe(12.0); // 5 diffs -> lowest (12) + 0
    const twenty = Array.from({ length: 20 }, (_, i) => 10 + i); // 10..29, best 8 = 10..17 -> avg 13.5
    expect(whsIndexFromDifferentials(twenty)).toBe(13.5);
  });

  it('builds chronological WHS index trend across rated rounds', () => {
    const makeRound = (id, date, strokesPerHole) => ({
      id,
      endedAt: id,
      course: 'angso',
      courseName: 'Ängsö GK',
      date,
      tee: 'Gul',
      handicap: 15,
      holeCount: 18,
      pars: Array(18).fill(4),
      holes: Array.from({ length: 18 }, (_, i) => ({ n: i + 1, par: 4, strokes: strokesPerHole, putts: 2, picked: false })),
    });
    const trend = whsIndexTrend([
      makeRound(1, '2026-06-01', 5), // 90 -> diff (113/128)*(90-70.9) = 16.9
      makeRound(2, '2026-06-15', 5),
      makeRound(3, '2026-07-01', 4), // 72 -> diff (113/128)*(72-70.9) = 1.0
    ]);
    expect(trend.count).toBe(3);
    expect(trend.provisional).toBe(false);
    expect(trend.points[0].differential).toBe(16.9);
    expect(trend.points[2].differential).toBe(1.0);
    expect(trend.currentIndex).toBe(-1.0); // best 1 (1.0) - 2.0 = -1.0
  });
});
