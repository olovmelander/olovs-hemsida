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
        ? ['ditch-draped.png', 'ditch-undraped.png']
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
    const wet = (rows) =>
      rows?.length === 3 &&
      rows.slice(0, 2).every((w) => w.wet / w.columns >= 0.98 && w.longestDry <= 3) &&
      rows[2].wet === 0 &&
      rows[2].longestDry >= 25;
    if (
      name === 'pine-ditch' &&
      (!wet(r['ditch-draped']) ||
        !r['ditch-undraped']?.slice(0, 2).every((w) => w.longestDry >= 12) ||
        r['ditch-undraped']?.[2].wet !== 0)
    )
      errors.push('tjusta-h12: dashed water ribbon, filled dry interval or lost undraped control');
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
