import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ROOT, loadGroundConfig } from '../../../tools/tree-pipeline/config.mjs';
import { loadReference } from '../../../tools/tree-pipeline/benchmark.mjs';

export const ctx = loadGroundConfig(ROOT, 'tjusta', { round: 'r2' });
export const reference = loadReference(ctx);
const priorFile = ctx.reviewFile('detector-lock-r2.json');
const digest = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
if (
  reference.lockSha256 !== '24502490014df45bfba71eacdb385a175bc1fc9532860a78e3fc6dbfcf53c349' ||
  digest(priorFile) !== '2653bb80dc4f60fdda78931280c7f80e6580a8e4b802aef7d82f2ad9844adde8'
) {
  throw new Error('This retrospective study is restricted to the already-scored December R2 locks.');
}
export const prior = JSON.parse(fs.readFileSync(priorFile));
const privateDir = path.join(ctx.paths.cacheDir, 'low-tree-study');
fs.mkdirSync(privateDir, { recursive: true });
export const privateFile = (name) => path.join(privateDir, name);
