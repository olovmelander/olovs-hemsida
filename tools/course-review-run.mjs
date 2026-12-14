#!/usr/bin/env node
/* THE REVIEWER'S BLIND LOOK, RUN WHERE NOTHING ABOUT THE COURSE CAN REACH IT.

   A course is released on the course-reviewer's verdict alone (the owner's decision, 27 November 2026), so the look
   must be blind. An agent started inside this repository is not: Claude Code gives every session the project's
   CLAUDE.md and its auto-memory, and both name what is known to be wrong on the grounds (the first reviewer asked to
   look at Bro Hof saw that and stopped, as its brief says). So the reviewer runs as its own headless Claude, in a
   fresh folder outside the repository that holds the sheets' copies and nothing else: no project, no memory, no
   CLAUDE.md, and only Read, Glob and Write. Its brief is .claude/agents/course-reviewer.md's. Its verdicts are copied
   back beside the sheets, and recorded with visual-review.mjs --record.

     node tools/course-review-run.mjs --ground <id> [--record]       after tools/course-review-pictures.mjs
     node tools/course-review-run.mjs --rings <blind manifest.json>   after the first surface look

   The Claude Code binary is BANVY_CLAUDE, else `claude` on the PATH, else the VS Code extension's own. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { reviewCandidate } from '../packages/course-workflow/visual-candidate.mjs';
import { readCapturePointer } from '../packages/course-workflow/visual-review.mjs';
import { reviewReportProblems, reviewManifestDigest, verifyBlindLook } from '../packages/course-workflow/visual-proof.mjs';
import { groundRoutings } from './course-rebuild.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = name => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };

export function claudeBinary() {
  if (process.env.BANVY_CLAUDE) return process.env.BANVY_CLAUDE;
  const onPath = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['claude'], { encoding: 'utf8' });
  if (onPath.status === 0 && onPath.stdout.trim()) return onPath.stdout.trim().split(/\r?\n/)[0];
  const extensions = path.join(os.homedir(), '.vscode', 'extensions');
  const found = (fs.existsSync(extensions) ? fs.readdirSync(extensions) : []).filter(name => name.startsWith('anthropic.claude-code-')).sort().reverse()
    .map(name => path.join(extensions, name, 'resources', 'native-binary', process.platform === 'win32' ? 'claude.exe' : 'claude')).find(fs.existsSync);
  if (!found) throw new Error('no Claude Code binary: set BANVY_CLAUDE');
  return found;
}

/* Nothing a reviewer reads may come from above its folder: a CLAUDE.md there would reach it. */
export function blindFolderProblems(folder) {
  const problems = [];
  for (let dir = path.dirname(folder); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'CLAUDE.md'))) problems.push(`${dir} has a CLAUDE.md, which would reach the reviewer`);
    if (path.dirname(dir) === dir) break;
  }
  if (fs.existsSync(path.join(os.homedir(), '.claude', 'CLAUDE.md'))) problems.push('the user\'s own CLAUDE.md would reach the reviewer');
  return problems;
}

/** Copy the verified native panels that the reviewer would otherwise see only in a composite. */
export function copyBlindReleasePictures(sheets, folder, report) {
  const fullSheets = new Set(report.sheets.map(sheet => sheet.sha256));
  const native = path.join(folder, 'native');
  fs.mkdirSync(native, { recursive: true });
  for (const sheet of report.sheets) {
    fs.copyFileSync(path.join(sheets, sheet.file), path.join(folder, sheet.file));
    if (sheet.panels.length < 2) continue;
    for (const panel of sheet.panels) {
      if (fullSheets.has(panel.sha256)) continue;
      const name = sheet.id + '-' + panel.role + path.extname(panel.file);
      fs.copyFileSync(path.join(sheets, panel.file), path.join(native, name));
    }
  }
}

export const briefOf = text => text.replace(/^---[\s\S]*?\n---\n/, '').trim();

/** A reviewer who keeps several observations on one sheet as a list of sentences has said them all: they are kept as
 * one string, in its own words and order, as the record holds an observation (14 December: a list failed the run). */
export const observationsAsText = verdicts => ({ ...verdicts, ...Object.fromEntries(['doubts', 'cannotTell'].filter(key => verdicts[key])
  .map(key => [key, Object.fromEntries(Object.entries(verdicts[key]).map(([id, said]) =>
    [id, Array.isArray(said) && said.length && said.every(line => typeof line === 'string') ? said.map(line => line.trim()).join(' ') : said]))])) });

/** Give the independent reviewer only the identified JPEGs. Source paths and panel metadata stay with the builder. */
export function blindRingSheets(manifestPath) {
  const bytes = fs.readFileSync(manifestPath);
  const manifest = JSON.parse(bytes);
  if (manifest.schemaVersion !== 1 || manifest.blind !== true || !manifest.sheets?.length) throw new Error('expected a nonempty blind ring-sheet manifest');
  const sheets = path.dirname(manifestPath);
  const seen = new Set();
  for (const sheet of manifest.sheets) {
    if (!/^[\w.-]+\.jpg$/.test(sheet.file) || seen.has(sheet.file) || !sheet.panels?.length) throw new Error('invalid or duplicate blind sheet');
    seen.add(sheet.file);
    if (createHash('sha256').update(fs.readFileSync(path.join(sheets, sheet.file))).digest('hex') !== sheet.sha256) throw new Error(`changed blind sheet: ${sheet.file}`);
  }
  return { sheets, report: manifest, digest: createHash('sha256').update(bytes).digest('hex') };
}

async function main() {
  const groundId = flag('--ground');
  const ringPath = flag('--rings');
  if (!!groundId === !!ringPath || (ringPath && args.includes('--record'))) throw new Error('use --ground <id> [--record] or --rings <blind manifest.json>');
  const rings = ringPath ? blindRingSheets(path.resolve(ringPath)) : null;
  const archive=groundId && path.join(ROOT,groundRoutings(groundId).routings[0].build,'cache','visual-review');
  const sheets=rings?.sheets??(flag('--sheets')||path.join(archive,readCapturePointer(archive)));
  const report = rings?.report ?? JSON.parse(fs.readFileSync(path.join(sheets, 'report.json'), 'utf8'));
  if (report.problems?.length) throw new Error(`the sheets were drawn with ${report.problems.length} problems: fix them and draw again`);

  if(!rings){
    const errors=reviewReportProblems(report,reviewCandidate(ROOT,groundId),sheets);
    if(errors.length)throw Error('Release review preflight: '+errors.join('\n'));
  }
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-blind-review-'));
  const problems = blindFolderProblems(folder);
  if (problems.length) throw new Error(`the review would not be blind: ${problems.join('; ')}`);
  if (rings) {
    for (const sheet of report.sheets) fs.copyFileSync(path.join(sheets, sheet.file), path.join(folder, sheet.file));
  } else {
    copyBlindReleasePictures(sheets, folder, report);
  }
  const brief = briefOf(fs.readFileSync(path.join(ROOT, rings ? '.claude/agents/ring-reviewer.md' : '.claude/agents/course-reviewer.md'), 'utf8'));
  const keys = report.sheets.map(s => rings ? s.file : s.id);
  const prompt = `${brief}\n\n## This review\n\nThe sheets are the ${report.sheets.length} .jpg files in your working folder (${keys.join(', ')}). `
    + (rings ? `The playing-surface manifest digest is ${rings.digest}. ` :
      `The release manifest digest is ${reviewManifestDigest(report)}. Use only these neutral image names and the images themselves. `)
    + `Write your verdicts to verdicts.json in your working folder, with reviewedOn ${new Date().toISOString().slice(0, 10)}.`;
  const started = Date.now();
  /* --restricted: no tool that runs code, no settings files, the file tools confined to the folder; --strict-mcp-config:
     no MCP server either (the first run reached for Blender to crop a sheet). */
  const run = spawnSync(claudeBinary(), ['-p', prompt, '--restricted', '--strict-mcp-config', '--allowedTools', 'Read', 'Glob', 'Write',
    '--disallowedTools', 'Bash', 'Edit', 'WebFetch', 'WebSearch', 'Agent', '--permission-mode', 'acceptEdits', '--no-session-persistence', ...(flag('--model') ? ['--model', flag('--model')] : [])],
  { cwd: folder, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60 * 60 * 1000 });
  const said = `${run.stdout ?? ''}${run.stderr ?? ''}`.trim();
  const verdictsFile = path.join(folder, 'verdicts.json');
  if (run.status !== 0 || !fs.existsSync(verdictsFile)) throw new Error(`the reviewer wrote no verdicts (exit ${run.status}): ${said.slice(-600)}`);
  const asWritten = JSON.parse(fs.readFileSync(verdictsFile, 'utf8')), verdicts = observationsAsText(asWritten);
  const missing = keys.filter(id => !(id in (verdicts.looked ?? {})));
  if (missing.length) throw new Error(`the reviewer did not look at ${missing.length} sheets: ${missing.slice(0, 6).join(', ')}`);
  if(!rings)verifyBlindLook(report,verdicts);
  if (rings && (verdicts.manifestSha256 !== rings.digest || report.sheets.some(s => verdicts.looked[s.file] !== s.panels.length))) {
    throw new Error(`the observed counts or manifest identity differ; inspect the review in ${folder}`);
  }
  fs.writeFileSync(path.join(sheets, 'verdicts.json'), `${JSON.stringify(verdicts, null, 1)}\n`);
  if (JSON.stringify(verdicts) !== JSON.stringify(asWritten)) fs.writeFileSync(path.join(sheets, 'verdicts-as-written.json'), `${JSON.stringify(asWritten, null, 1)}\n`);
  fs.writeFileSync(path.join(sheets, 'reviewer-report.txt'), `${said}\n`);
  fs.rmSync(folder, { recursive: true, force: true });
  const doubts = Object.keys(verdicts.doubts ?? {}).length, cannot = Object.keys(verdicts.cannotTell ?? {}).length;
  console.log(`${groundId ?? 'surfaces'}: ${Object.keys(verdicts.looked).length} sheets looked at blind in ${Math.round((Date.now() - started) / 1000)} s, ${doubts} doubted, ${cannot} it could not tell\n${said.slice(-1500)}`);
  if (args.includes('--record')) {
    const record = spawnSync(process.execPath, [path.join(ROOT, 'packages/course-workflow/visual-review.mjs'), '--ground', groundId, '--record', path.join(sheets, 'verdicts.json'),'--sheets',sheets], { cwd: ROOT, encoding: 'utf8' });
    process.stdout.write(record.stdout);
    if (record.status !== 0) throw new Error(record.stderr.trim().split('\n').slice(-3).join(' '));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
