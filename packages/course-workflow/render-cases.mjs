/* Only fixed, measured comparisons belong in this gate. A different shot, ground or
   winter broadleaf is a different observation and must not inherit these thresholds. */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { identity, sha } from './visual-candidate.mjs';
import { readCoverage, shotPineSupport } from '../../tools/course-render-coverage.mjs';

export const renderCasesFor = (ground) =>
  ground === 'tjusta' ? ['pine-ditch', 'shot-plan'] : ground === 'bro-hof' ? ['stadium-island'] : [];
const viewNames = {
  'pine-ditch': ['ground', 'approach', 'overhead', 'side'],
  'shot-plan': ['recorded-west-pine', 'recorded-east-pine', 'current-west-pine', 'current-east-pine'],
  'stadium-island': ['ground', 'approach', 'overhead']
};
export function caseProblems(ground, proof, candidate, dir) {
  const cases = renderCasesFor(ground);
  if (!cases.length) return [];
  if (!proof || proof.candidateDigest !== identity(candidate))
    return ['missing or stale render comparisons for ' + ground];
  const errors = [];
  for (const name of cases) {
    const c = proof.groups?.[name];
    if (!c?.coverage || !c.files || !c.metadataSha256) {
      errors.push('missing measured capture ' + name);
      continue;
    }
    const r = c.coverage;
    const waterFiles =
      name === 'pine-ditch'
        ? ['ditch-draped.png', 'ditch-undraped.png', 'dry-crossing-15.png']
        : name === 'stadium-island'
          ? ['bro-h17-island.png']
          : [];
    for (const file of waterFiles)
      if (!/^[a-f0-9]{64}$/.test(c.files[file] ?? '')) errors.push(name + ': missing water exposure ' + file);
    for (const view of viewNames[name]) {
      const row = r[view];
      for (const suffix of ['', '-repeat', '-without-crown', '-mask'])
        if (!/^[a-f0-9]{64}$/.test(c.files[view + suffix + '.png'] ?? ''))
          errors.push(name + '/' + view + ': missing crown exposure');
      if (
        !row?.instances?.length ||
        row.tree?.key !== 'tall' ||
        !(row.interior >= 128 && row.fraction >= 0.005) ||
        row.mutatedInterior !== 0
      )
        errors.push(
          name + '/' + view + ': identified Scots pine has insufficient visible crown or failed dropout control'
        );
      if (name === 'shot-plan' && !shotPineSupport(view, row))
        errors.push(name + '/' + view + ': the measured pine must retain distributed needles across its visible crown');
    }
    const continuous = w => w?.columns > 0 && w.wet / w.columns >= 0.98 && w.longestDry <= 3;
    const dry = w => w?.columns >= 25 && w.wet === 0 && w.longestDry === w.columns;
    const wet = (rows) =>
      rows?.length === 3 &&
      rows.slice(0, 2).every(continuous) && dry(rows[2]);
    if (name === 'pine-ditch') {
      const drawn = r['ditch-draped'], before = r['ditch-undraped'];
      if (drawn?.length !== 5 || !drawn.slice(0, 3).every(continuous))
        errors.push('tjusta-h12: open water is missing along the photographed reach or bend');
      if (![drawn, before].every(rows => rows?.length === 5 && rows.slice(3).every(dry)))
        errors.push('tjusta-h12: water covers a photographed dry bank');
      if (before?.length !== 5 || !before.slice(0, 2).every(w => w.longestDry >= 12))
        errors.push('tjusta-h12: undraped control no longer reproduces the interrupted water');
      if (r.dryCrossing15?.length !== 19 || !r.dryCrossing15.every(w => w.columns === 3 && w.longestDry === 3 && w.wet === 0))
        errors.push('tjusta-h15: water covers the dry interval before the headwall, or its capture is missing');
    }
    if (
      name === 'stadium-island' &&
      (!wet(r.island) || !(r.islandGap?.[0].longestDry >= 25) || r.islandGap?.[2].wet !== 0)
    )
      errors.push('bro-hof-stadium-h17: open water, dry island or injected gap differs');
    if (dir) {
      const directory = path.join(dir, name);
      for (const [file, digest] of Object.entries(c.files)) {
        if (!/^[a-z0-9-]+\.png$/.test(file)) {
          errors.push(name + ': unsafe capture name');
          continue;
        }
        try {
          if (sha(fs.readFileSync(path.join(directory, file))) !== digest) throw Error('changed');
        } catch {
          errors.push(name + ': missing or changed ' + file);
        }
      }
      try {
        if (
          sha(fs.readFileSync(path.join(directory, 'reproduction.json'))) !== c.metadataSha256 ||
          identity(JSON.parse(fs.readFileSync(path.join(directory, 'coverage.json')))) !== identity(r) ||
          identity(readCoverage(directory, { writeFiles: false })) !== identity(r)
        )
          throw Error('changed');
      } catch {
        errors.push(name + ': changed camera or coverage receipt');
      }
    }
  }
  return errors;
}
export async function collectCases(root, base, out, candidate) {
  const groups = {};
  for (const name of renderCasesFor(candidate.ground)) {
    const dir = path.join(out, name);
    const args = name === 'shot-plan' ? ['--original-approach', '1'] : ['--ground', candidate.ground];
    execFileSync(
      process.execPath,
      [path.join(root, 'tools/course-render-repro.mjs'), '--base', base, '--out', dir, ...args],
      { stdio: 'inherit' }
    );
    const coverage = readCoverage(dir);
    const files = Object.fromEntries(
      fs
        .readdirSync(dir)
        .filter((p) => p.endsWith('.png'))
        .map((p) => [p, sha(fs.readFileSync(path.join(dir, p)))])
    );
    groups[name] = { files, coverage, metadataSha256: sha(fs.readFileSync(path.join(dir, 'reproduction.json'))) };
  }
  return { candidateDigest: identity(candidate), groups };
}
