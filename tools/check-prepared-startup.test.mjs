import { describe, it, expect } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { checkGroundQuality } from './check-course-quality.mjs';
import { checkPreparedStartup } from './check-prepared-startup.mjs';

async function alteredCatalog(mutate, run) {
  const source = path.resolve('apps/golf/public'), root = await fs.mkdtemp(path.join(os.tmpdir(), 'banvy-prepared-gate-'));
  const linkReadOnlyInput = async (from, to) => {
    if (process.platform !== 'win32') return fs.symlink(from, to);
    // Junctions need no symlink privilege; copy the few root metadata files.
    // Only the separate index.json below is mutated by these fixtures.
    if ((await fs.stat(from)).isDirectory()) return fs.symlink(from, to, 'junction');
    return fs.copyFile(from, to);
  };
  try {
    for (const name of await fs.readdir(source)) if (name !== 'courses') await linkReadOnlyInput(path.join(source, name), path.join(root, name));
    await fs.mkdir(path.join(root, 'courses'));
    for (const name of await fs.readdir(path.join(source, 'courses'))) if (name !== 'index.json') await linkReadOnlyInput(path.join(source, 'courses', name), path.join(root, 'courses', name));
    const catalog = JSON.parse(await fs.readFile(path.join(source, 'courses/index.json'))); mutate(catalog);
    await fs.writeFile(path.join(root, 'courses/index.json'), JSON.stringify(catalog));
    return await run(root);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
}

// Check each corrupted product against the revision that produced its fixture.
// The release command independently computes the current source revision.
async function checkRecordedBake(mutate, expectedRevision) {
  let slug, revision;
  return alteredCatalog(catalog => {
    const meta = catalog.courses.find(course => course.preparedWaterUnsupported?.revision);
    expect(meta, 'expected a baked unsupported-water fixture').toBeDefined();
    slug = meta.slug;
    revision = meta.preparedWaterUnsupported.revision;
    mutate?.(meta);
  }, root => checkPreparedStartup(root, { [slug]: expectedRevision ?? revision }, [slug]));
}

describe('prepared startup release gate', () => {
  it('accepts an intact fixture at its recorded engine revision', async () => {
    await expect(checkRecordedBake()).resolves.toBeDefined();
  });
  it('rejects a stale source identity rather than silently falling back', async () => {
    await expect(checkRecordedBake(undefined, '0'.repeat(64)))
      .rejects.toThrow(/stale\/missing hi tint/);
  });
  it('strict quality keeps a missing water product red on a legacy ground without reviewed crossings', async () => {
    await alteredCatalog(c => {
      const row = c.courses.find(meta => meta.slug === 'angso');
      delete row.preparedWater;
      delete row.preparedWaterUnsupported;
    }, async root => {
      const quality = checkGroundQuality({ groundId: 'angso', publicRoot: root });
      expect(quality.ok).toBe(false);
      expect(quality.errors).toContain('angso: published detailed water preparation missing');
    });
  });
  it('requires the actual promoted pack bytes to match the prepared water input', async () => {
    await expect(checkRecordedBake(meta => { meta.sha256 = '0'.repeat(64); })).rejects.toThrow(/pack\.bin: hash/);
  });
  it('rejects an altered compressed asset receipt', async () => {
    await expect(checkRecordedBake(meta => { meta.startup.sha256 = '0'.repeat(64); })).rejects.toThrow(/hash/);
  });
  it('rejects a changed decoded tint receipt despite intact compressed bytes', async () => {
    await expect(checkRecordedBake(meta => { meta.preparedTint['painted-hi'].decodedSha256 = '0'.repeat(64); }))
      .rejects.toThrow(/0{64}/);
  });
  it('rejects a stale far-vista record rather than silently planting from it', async () => {
    await expect(checkRecordedBake(meta => { meta.preparedVista['vista-hi'].identity = '0'.repeat(64); }))
      .rejects.toThrow(/stale\/missing vista-hi/);
  });
  it('rejects a stale scatter record rather than silently planting from it', async () => {
    await expect(checkRecordedBake(meta => { meta.preparedScatter['scatter-lo'].identity = '0'.repeat(64); }))
      .rejects.toThrow(/stale\/missing scatter-lo/);
  });
  it('requires a current unsupported-water receipt rather than accepting any missing water', async () => {
    await expect(checkRecordedBake(meta => { delete meta.preparedWaterUnsupported; }))
      .rejects.toThrow(/unsupported-water bake receipt/);
  });
});
