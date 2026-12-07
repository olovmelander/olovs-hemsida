import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  readJson,
  validateGroundCoverage,
  validateSourceCatalog,
  registeredManifestErrors,
} from './manifest.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DATA = path.join(ROOT, 'geo_data/course-v2');
const catalogFile = path.join(DATA, 'source-catalog.json');
const catalog = readJson(catalogFile);
const catalogErrors = validateSourceCatalog(catalog);
const expectedCatalogSchema = path.join(ROOT, 'packages/course-geo/source-catalog.schema.json');
const actualCatalogSchema = path.resolve(path.dirname(catalogFile), catalog.$schema || '');
if (actualCatalogSchema !== expectedCatalogSchema || !fs.existsSync(actualCatalogSchema)) {
  catalogErrors.push('catalog.$schema: must resolve to ' + path.relative(ROOT, expectedCatalogSchema));
}
if (catalogErrors.length) {
  console.error('source catalog FAILED\n' + catalogErrors.map(error => '  ' + error).join('\n'));
  process.exit(1);
}
console.log('  ok   source catalog (' + catalog.products.length + ' products)');

const files = fs.readdirSync(DATA, { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => path.join(DATA, entry.name, 'source-manifest.json'))
  .filter(file => fs.existsSync(file))
  .sort();
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--ground' || !args[1])) throw new Error('usage: check-manifests.mjs [--ground <id>]');
const groundId = args[1];
const selected = groundId ? files.filter(file => path.basename(path.dirname(file)) === groundId) : files;
if (!selected.length) throw new Error('no source manifest for ' + (groundId || 'any ground'));
const manifests = [];
let failed = 0;

for (const file of selected) {
  const manifest = readJson(file);
  manifests.push(manifest);
  const errors = registeredManifestErrors(manifest, { groundId: path.basename(path.dirname(file)), catalog, repoRoot: ROOT });
  if (errors.length) {
    failed++;
    console.log('  FAIL ' + manifest.groundId + ' (' + errors.length + ' errors)');
    errors.forEach(error => console.log('       ' + error));
  } else {
    console.log(
      '  ok   ' + manifest.groundId.padEnd(18) +
      String(manifest.sources.length).padStart(2) + ' sources, ' +
      String(manifest.artifacts.length).padStart(2) + ' checksummed artifacts, ' +
      manifest.blockers.length + ' open gates',
    );
  }
}

const coverageErrors = groundId ? [] : validateGroundCoverage(manifests);
if (coverageErrors.length) {
  failed++;
  console.log('  FAIL ground coverage');
  coverageErrors.forEach(error => console.log('       ' + error));
} else if (!groundId) {
  const slugs = manifests.reduce((sum, manifest) => sum + manifest.courseSlugs.length, 0);
  console.log('  ok   all ' + manifests.length + ' physical grounds and ' + slugs + ' course slugs inventoried');
}

console.log(failed ? '\nsource-manifest gate FAILED' : '\nsource-manifest gate passed');
process.exit(failed ? 1 : 0);
