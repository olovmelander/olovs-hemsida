import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { RIBBINGSFORS_V2_CONFIG } from './v2-ribbingsfors-config.mjs';
import { loadPublishedGraphTerrainFrontier } from './v2-graph-frontier.mjs';

const PUBLIC = path.resolve(import.meta.dirname, '../../public');
const readJson = relative => JSON.parse(readFileSync(path.join(PUBLIC, relative), 'utf8'));

function publishedGraph() {
  const root = readJson('courses/v2-index.json');
  const entry = root.courses.find(course => course.slug === 'ribbingsfors');
  if (!entry) throw new Error('the committed v2 root has no Ribbingsfors course');
  const course = readJson(entry.manifest.url);
  const ground = readJson(course.groundManifest.url);
  return {
    slug: entry.slug,
    groundId: entry.groundId,
    entry,
    course,
    ground,
    summary: {
      surfaceTiles: ground.tiles.filter(tile => tile.layers.surface).length,
    },
  };
}

function localFetch() {
  return vi.fn(async (url, options) => {
    const parsed = new URL(url);
    if (parsed.origin !== 'https://proof.test') return new Response(null, { status: 403 });
    const relative = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    let bytes;
    try { bytes = readFileSync(path.join(PUBLIC, relative)); }
    catch { return new Response(null, { status: 404 }); }
    return new Response(bytes, {
      status: 200,
      headers: { 'content-length': String(bytes.byteLength) },
    });
  });
}

const GEO = Object.freeze({
  origin: Object.freeze({
    lat: RIBBINGSFORS_V2_CONFIG.packOriginWgs84.latitude,
    lon: RIBBINGSFORS_V2_CONFIG.packOriginWgs84.longitude,
  }),
  mPerLon: RIBBINGSFORS_V2_CONFIG.packMetresPerLongitude,
  frame: RIBBINGSFORS_V2_CONFIG.packFrame,
});

describe('published graph fixed frontier', () => {
  it('verifies and bridges the committed 8 by 8 Ribbingsfors 1 m frontier', async () => {
    const fetchImpl = localFetch();
    const source = await loadPublishedGraphTerrainFrontier({
      graph: publishedGraph(),
      geo: GEO,
      config: RIBBINGSFORS_V2_CONFIG,
      baseUrl: 'https://proof.test/',
      locationHref: 'https://proof.test/app',
      fetchImpl,
    });
    expect(source.ready).toBe(true);
    expect(source.resources).toHaveLength(64);
    expect(source.surfaceDescriptor).toBeNull();
    expect(source.surfaceAtlas).toBeNull();
    expect(source.surfacePolicy).toBe('legacy-ground-atlas');
    expect(source.bounds).toEqual({ x0: -1024, x1: 1024, z0: -1024, z1: 1024 });
    expect(source.legacyBounds).toBe(source.bounds);
    expect(source.bridge).toMatchObject({
      translateX: 0, translateY: 69.14, translateZ: 0,
      rotationRadians: 0, scaleX: 1, scaleZ: 1,
      verticalDatumOffsetMetres: 0,
    });
    expect(source.heightAt(0, 0)).toBeGreaterThan(69);
    expect(source.heightAt(0, 0)).toBeLessThan(104);
    expect(source.renderResources(2)).toHaveLength(64);
    expect(source.renderResources(2)[0]).toMatchObject({
      width: 129, height: 129, sampleSpacingMetres: 2,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(64);
    for (const [url, options] of fetchImpl.mock.calls) {
      expect(new URL(url).origin).toBe('https://proof.test');
      expect(options).toMatchObject({
        cache: 'no-store', credentials: 'same-origin', redirect: 'error',
      });
    }
  }, 30_000);

  /* the model's water, as main.js hands it over: none where the world carves */
  const ribbingsforsWater = () => {
    const model = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../../../../ribbingsforsbuild/course-model.json'), 'utf8'));
    return { model, waterBeds: vi.fn(async ({ worldCarvesWater }) => (worldCarvesWater ? null : {
      bodies: model.water.filter(w => !w.stream && w.ring?.length >= 3).map(w => ({ ring: w.ring, level: w.level })),
      shallows: model.surround?.shallows ?? [],
    })) };
  };
  /* the same ground published as one rectangle: no rings, so the frontier is the whole terrain */
  const withoutRings = graph => ({ ...graph, ground: { ...graph.ground,
    tiles: graph.ground.tiles.map(({ parentId, ...tile }) => tile) } });

  it('leaves the lake beds to the world on a ring graph, so every level is read off the ground as published', async () => {
    const { model, waterBeds } = ribbingsforsWater();
    const plain = await loadPublishedGraphTerrainFrontier({
      graph: publishedGraph(), geo: GEO, config: RIBBINGSFORS_V2_CONFIG,
      baseUrl: 'https://proof.test/', locationHref: 'https://proof.test/app', fetchImpl: localFetch(),
    });
    const source = await loadPublishedGraphTerrainFrontier({
      graph: publishedGraph(), geo: GEO, config: RIBBINGSFORS_V2_CONFIG,
      baseUrl: 'https://proof.test/', locationHref: 'https://proof.test/app', fetchImpl: localFetch(), waterBeds,
    });
    /* Ängsö's ponds stood under the laser's own water when the window was carved first */
    expect(source.worldCarvesWater).toBe(true);
    expect(waterBeds).toHaveBeenCalledWith({ worldCarvesWater: true });
    expect(source.waterBed).toBeNull();
    expect(source.waterBedSummary).toBeNull();
    const skagern = model.water.find(w => w.name === 'Skagern');
    expect(source.heightAt(-100, -300)).toBe(plain.heightAt(-100, -300));
    expect(source.heightAt(-100, -300)).toBeCloseTo(skagern.level, 0);
  }, 60_000);

  it('carves the lake beds into the tiles as they decode where it is the whole terrain', async () => {
    const { model, waterBeds } = ribbingsforsWater();
    const skagern = model.water.find(w => w.name === 'Skagern');
    expect(skagern).toBeTruthy();
    const plain = await loadPublishedGraphTerrainFrontier({
      graph: withoutRings(publishedGraph()), geo: GEO, config: RIBBINGSFORS_V2_CONFIG,
      baseUrl: 'https://proof.test/', locationHref: 'https://proof.test/app', fetchImpl: localFetch(),
    });
    const carved = await loadPublishedGraphTerrainFrontier({
      graph: withoutRings(publishedGraph()), geo: GEO, config: RIBBINGSFORS_V2_CONFIG,
      baseUrl: 'https://proof.test/', locationHref: 'https://proof.test/app', fetchImpl: localFetch(), waterBeds,
    });
    expect(carved.worldCarvesWater).toBe(false);
    expect(waterBeds).toHaveBeenCalledWith({ worldCarvesWater: false });
    expect(plain.waterBed).toBeNull();
    expect(carved.waterBedSummary).toMatchObject({ maximumDepthMetres: 5.5 });
    expect(carved.waterBedSummary.carvedTiles).toBeGreaterThan(10);
    expect(carved.waterBedSummary.rebasedTiles).toBeGreaterThan(0);
    /* open water 200 m off the shore: the laser's flat surface before, metres of bed after */
    const lakeX = -100, lakeZ = -300;
    expect(carved.waterBed.inWater(lakeX, lakeZ)).toBe(true);
    expect(plain.heightAt(lakeX, lakeZ)).toBeCloseTo(skagern.level, 0);
    expect(carved.heightAt(lakeX, lakeZ)).toBeLessThan(skagern.level - 4);
    /* the played ground is byte-for-byte what it was: the first green */
    const [gx, gz] = model.holes[0].green.c;
    expect(carved.heightAt(gx, gz)).toBe(plain.heightAt(gx, gz));
  }, 60_000);

  it('rejects a changed compatibility-pack frame before requesting a tile', async () => {
    const fetchImpl = localFetch();
    await expect(loadPublishedGraphTerrainFrontier({
      graph: publishedGraph(),
      geo: { ...GEO, frame: 'local metres about a different origin' },
      config: RIBBINGSFORS_V2_CONFIG,
      baseUrl: 'https://proof.test/',
      locationHref: 'https://proof.test/app',
      fetchImpl,
    })).rejects.toThrow(/bridge is no longer valid/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
