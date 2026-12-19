import { isMeasuredTree, isSurveyedFairwayTree } from '../../../packages/course-v2/object-registry.mjs';
import { createBagEditor } from './ui/bag-editor.mjs';
import { polygonSignedDistance, pointInPolygon } from './engine/polygon-geometry.mjs';
import { createGreenBeads, greenBead, greenBeadsLook } from './ui/green-beads.mjs';
import { bunkerRings, bunkerSignedDistance, pointInBunker } from './engine/bunker-geometry.mjs';
import { buildBulkheadGeometry, bridgeOutlineFromLine, isNearBulkhead } from './engine/water-bulkheads.mjs';
import { rangeMowing } from './engine/range-mowing.mjs';
import { RANGE_POLE_COLOUR, rangePoleFaces, practiceFlagFaces } from './engine/range-poles.mjs';
import { CAR_ROOFS, surveyedParkingSpots } from './engine/surveyed-parking.mjs';
import { matLineFaces, measuredMatLine } from './engine/range-mat-line.mjs';

/* ===========================================================================
   Ängsö Golfklubb — a course on a Mälaren peninsula at Stora Bodarna.

   The geometry in the GEODATA block below is not drawn by hand or generated
   from a description. It is the fusion of the club's card, the four holes
   OpenStreetMap has surveyed here (with their real hole numbers), outlines
   traced from orthorectified satellite imagery for the other fourteen, and an
   elevation model -- reconciled by angsobuild/, which prints how far they
   disagree.

   Two things about this place are easy to get wrong, and the scene must not.
   The course is NOT on Ängsön: it sits on the mainland peninsula immediately
   north of the island, across Spånsundet -- the island's edge is some 700 m
   south of the clubhouse and the bridge to it a little beyond that. And the
   reserve next door is Ängsö NATURRESERVAT in Västmanland, not the Ängsö
   national park of the same name, which is an island 100 km east in the
   Roslagen archipelago.

   Conventions worth knowing before editing:
     - Local metres about ORIGIN. North is -z, east is +x. A compass bearing is
       atan2(dx, -dz). Forward for a bearing b is (sin b, cos b), so the player's
       right hand is (-cos b, sin b). The reflected version of that looks entirely
       plausible and has mirrored every sided feature on a course once before.
     - Heights are metres above sea level, unshifted. Mälaren wraps the
       peninsula on three sides; every pond on the course carries its own
       measured level, which is why they are pools here rather than craters with
       a sheet of water laid across them.
   =========================================================================== */

import * as THREE from 'three/webgpu';
import {
  Fn, float, vec2, vec3, vec4, color, uniform, attribute, varying, texture, uv,
  positionWorld, positionLocal, positionGeometry, normalWorld, normalLocal, cameraPosition, materialOpacity, time as __liveTime,
  mix, smoothstep, clamp, pow, max, min, abs, sin, cos, dot, normalize, fract,
  floor, step, exp, sqrt, length, cross, saturate, oneMinus, select, luminance, fwidth,
  mx_noise_float, mx_fractal_noise_float, pass, screenUV, positionView, reflect,
  normalMap, bumpMap, hash as tslHash, mrt, output, velocity,
  cameraViewMatrix, transformNormalByViewMatrix, materialColor,
} from 'three/tsl';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphericSky, setAtmospherePreset, setSkyGroundHaze, atmosphereState } from './engine/atmospheric-sky.mjs';
import { createDaylightClouds, loadCloudMap } from './engine/daylight-clouds.mjs';
import { ATMOSPHERE_PRESETS as PRESETS } from './engine/atmosphere-presets.mjs';
import { paintedGroundPalette, PAINTED_SCENERY, paintedAtmosphere } from './engine/painted-world-palette.mjs';
import { setPaintedWorldLighting, paintedWaterShallow, paintedWaterDeep, paintedWaterLight, paintedWaterSparkle } from './engine/painted-world-lighting.mjs';
import { setSnowDrawn, isBroadleaf, iceColour, lakeFrozen, winterFinish } from './engine/snow.mjs';
import { createAerialPerspective, SPECTRAL_HAZE, valleyMistBase, VALLEY_MIST } from './engine/aerial-perspective.mjs';
import { createAirMotes } from './engine/air-motes.mjs';
import { createGodRays } from './engine/god-rays.mjs';
import { installOutputDither } from './engine/output-dither.mjs';

import { loadCourse } from './loader/pack.js';
import { buildScenery, loadSceneryModule } from './engine/scenery/index.js';
import { buildRail } from './shell/rail.js';
import { buildNavDrawer } from './shell/menu.js';
import { legacyTarget, goToCourse } from './shell/router.js';
import { inflate, decodeHF } from './engine/codec.js';
import { TAU, clampf, hyp, lerp, smooth, rightOf, polyLen, alongLine, lineBearingAt, ptSegD, ringBBox, inRing, centroidOf, hash2, vnoise, fbm } from './engine/geom.js';
/* geom's ringSD and distToLine, through an edge index: the same values, and
   a cost that stops growing with the ring (ring-index.mjs). The optional
   fourth argument is a cutoff: past it a query returns a value on the right
   side with at least that magnitude, so a loop that only compares against a
   threshold, or feeds a smoothstep that has saturated, passes the threshold
   and stops paying for an answer it would not use. */
import { ringSDIndexed as ringSD, distToLineIndexed as distToLine, inRingIndexed } from './engine/ring-index.mjs';
import { bakeImpostorAtlas, createImpostorMaterial, setBareBranchBlending, inspectBareBranchBlending, createImpostorGeometry, impostorDebugMode, impostorBend } from './engine/tree-impostor.mjs';
import { makeGhibliFoliageMaterial, makeGhibliBirchBarkMaterial, setFoliageLighting, foliageBack, barkSurface, shadeShrubSprigs } from './engine/ghibli-foliage-material.mjs';
import { treeTemplateBounds, includeTreeBounds } from './engine/tree-bounds.mjs';
import { drawOutOfBoundsOverlay } from './engine/ob-map-overlay.mjs';
import { persistDevOverlay, readDevOverlay, terrainBadgeVisible } from './engine/dev-overlay.mjs';
import { teePadSurfaceOwners } from './engine/tee-surface-ownership.mjs';
import { treeFadeClock, treeFadeDuration, attachTreeFade, createFadeAttribute, PAIR, drainAt, reversedFade, FADE_EPOCH_S } from './engine/tree-fade.mjs';
import { initialTreeTierCapacity, reserveTreeTier, treeTierAllocation } from './engine/tree-tier-capacity.mjs';
import { distantHeroReviewPixels, nearTreeShares, standFillBands, treeBandZone } from './engine/distant-hero-review.mjs';
import { createGroundClamp, GROUND_CLAMP } from './engine/camera-clamp.mjs';
import { createCameraBreathing } from './engine/camera-breathing.mjs';
import { coastalCameraNear } from './engine/coastal-camera-depth.mjs';
import { createRenderResolution, requestedRenderResolution } from './engine/render-resolution.mjs';
import { playerTerrainDetail } from './engine/terrain-detail.mjs';
import { teeView } from './engine/tee-view.mjs';
import { createSelectedTee } from './engine/selected-tee.mjs';
import { createSelectedGreen } from './engine/selected-green.mjs';
import { topView } from './engine/top-view.mjs';
import { createClassifier, SURFACE } from './engine/surface.js';
import { createGroundAtlas } from './engine/atlas.js';
import { canopySampler } from './engine/canopy-cover.mjs';
import { LANDCOVER, decodeLandcover, landcoverSampler, isTreeClass, treeFraction } from './engine/landcover.mjs';
import { cropToneKey, fieldCropWeight, fieldsBefore, isFieldKind } from './engine/field-ground.mjs';
import { buildCoastalWater, buildSeaShoreField, SEA_SHORE } from './engine/coastal-water.mjs';
import { coastalWorldBounds, seaLevelInWorld, excludeOceanFromFlatWater } from './engine/coastal-runtime.mjs';
import { createCoastalTerrainMask } from './engine/coastal-terrain-mask.mjs';
import { buildGroundSurfaceFeatures, mappedPathSurface, isTurfRangeTarget, mappedLineHalfWidth } from './engine/surface-features.mjs';
import { fittedTransportLine } from './engine/transport-line.mjs';
import { roadSurface, parkingSurface, splitRoadCoverage } from './engine/road-surface.mjs';
import { createRoadAsphalt, createRoadGravel, createBridgeFinish, loadBridgeRelief, createRetainingWallFinish, loadBankGranite } from './engine/road-material.mjs';
import { measuredRoofGeometry } from './engine/measured-roof.mjs';
import { createWoodlandContextSampler, woodlandSpeciesPrior } from './engine/woodland-context.mjs';
import {
  requestedSurfaceDebugMode,
  requestedSurfaceEdges,
  requestedCutTone,
  requestedMowing,
} from './engine/surface-render-policy.mjs';
import { createV2GroundMaterialDecorator, makeGround, paintedGround, setWindSheen, setTourTurf } from './engine/material.js';
import { turfLightOptions } from './engine/turf-light.mjs';
import { wornGroundOptions } from './engine/worn-ground.mjs';
import { woodlandFloorOptions, trunkFoot, trunkFootRadius, rootPatchInstances, rootPatchMesh, shrubFormAt } from './engine/woodland-floor.mjs';
import { createLieContact } from './engine/lie-contact.mjs';
import { createTurfDetailTexture } from './engine/turf-detail.mjs';
import { tussockBlades, tourTussockBlades, reedBlades, clumpBlades, seenBladeNormal, bladeNormalsFront, COVER_TUNED_SHARE, grassCover,
  seatHeight, SEAT_RIM, reedWaterAt, inStillWater, mownBankWaters, onMownBank } from './engine/ground-cover.mjs';
import { teeCorridors } from './engine/tee-corridors.mjs';
import { createNearGrass } from './engine/near-grass.mjs';
import { CUP, createGolfCupMask, createGolfCupGeometry, cupSurfaceHeightAt } from './engine/golf-cups.mjs';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createLightingEnvironment } from './engine/lighting-environment.mjs';
import { createSunShadowFilter, GRID_SHADOW_TAPS } from './engine/sun-shadow.mjs';
import { createShadowTint, shadowTintFor, sunUnderClouds } from './engine/shadow-tint.mjs';
import { treeTint, vistaTint } from './engine/stand-tint.mjs';
import { groundReliefBytes } from './engine/ground-relief.mjs';
import { createAir, stepAir, applyAir, swayOnWind, treeSwing, reedSwing, skyDrift, lightWind, windSway as airSway, pinSwayClock } from './engine/one-wind.mjs';
import { createCloudShadow } from './engine/cloud-shadow.mjs';
import { airOverLowGround, createSkyReturn, lowlandLightOptions, skyReturnFor } from './engine/lowland-light.mjs';
import { setNordicWaterPreset, waterSun, waterSkyGlow, waterTreeLine, createWaterMotion, stepWaterMotion, applyWaterMotion } from './engine/nordic-water.mjs';
import { GLOW, glowThresholdOf } from './engine/glow.mjs';
import { BUILDING_PAINT, wallFootColour, groundCache, stampGround, groundModel, roofSlope, roofSnowColour, applyBuildingSurface } from './engine/building-paint.mjs';
import { houseKitAllowed, loadHouseKit, buildHouseKitMeshes, classifyBuilding, housePalette, planHouse, seedOf, ringArea as houseArea, inside as insideRing, nearestRoadDirection, measuredRoofs, measuredRoofFor, measuredRoofsAllowed, PARTS_REACH, partAt, allPartsEverywhere, orientedBox, genericHouseTag, blockCompany } from './engine/house-kit.mjs';
import { waterShading } from './engine/water-shading.mjs';
import { createWaterReflection } from './engine/water-reflection.mjs';
import { createGpuGrass } from './engine/gpu-grass.mjs';
import { createTreeGpuCull, storageInstanceAttribute } from './engine/tree-gpu-cull.mjs';
import { setWaterRoadPreset, waterReliefSun } from './engine/water-road.mjs';
import { setWaterAbovePreset, waterCloudShade } from './engine/water-above.mjs';
import { waitForGpuFrame } from './engine/first-frame-ready.mjs';
import { prepareOpeningGpu } from './engine/prepare-opening-gpu.mjs';
import { loadGolfCart, placeGolfCarts, loadPaintedProp, loadPropGeometries, COURSE_HARDWARE_ASSET, placePaintedProp, PARKED_CAR_ASSET, MOTORHOME_ASSET, SWAN_ASSET, HERON_ASSET, PYLON_ASSET } from './engine/golf-cart-prop.mjs';
import { planSwans, createSwans } from './engine/swans.mjs';
import { planHerons } from './engine/herons.mjs';
import { planWaterLilies, createWaterLilies } from './engine/water-lilies.mjs';
import { createMeadowFlowers } from './engine/meadow-flowers.mjs';
import { createGrassCards, loadGrassCards } from './engine/grass-cards.mjs';
import { createGrassShells, loadGrassMat } from './engine/grass-shells.mjs';
import { createContactAO } from './engine/contact-ao.mjs';
import { createWorldVelocity } from './engine/temporal-aa.mjs';
import { createWireMesh } from './engine/wires.mjs';
import { followTerrain } from './engine/power-route.mjs';
import { DRAPE_DEPTH, drapeOverDrawnTerrain } from './engine/drape-depth.mjs';
import { mergeLakeSheets, createLakeMist } from './engine/lake-mist.mjs';
import { createBirds } from './engine/birds.mjs';
import { createButterflies } from './engine/butterflies.mjs';
import { createFallingLeaves } from './engine/falling-leaves.mjs';
import { createRain } from './engine/rain.mjs';
import { puffyBushGeometry, roundedStoneGeometry, woodlandShrubGeometry, woodlandShrubFormGeometries } from './engine/cover-shapes.mjs';
import { createNordicGraniteMaterial, rockStoneMeshes } from './engine/rock-stones-mesh.mjs';
import { cirrusFor } from './engine/painted-sky.mjs';
import { guardParallelCompile } from './engine/webgl-compile-guard.mjs';
import { warmFramePipelines } from './engine/warm-pipelines.mjs';
import { createFramePacer, shouldRenderFrame, resolveFrameCap, nextFrameCap, frameCapLabel, FRAME_CAP_KEY } from './engine/frame-pacer.mjs';
import { createWaterReflectionLighting } from './engine/water-lighting.mjs';
import { configureWaterRenderPasses, configureWaterDepth, waterSheetIsOpaque, measuredSheetLift, MEASURED_WATER_CLEARANCE_METRES } from './engine/water-render-policy.mjs';
import { waterShoreDistance, clippedShoreline } from './engine/water-shore.mjs';
import { waterReach, reachTooCoarse, waterDryGround, refineNearShore, growFlatWaterMask, shoreWetness, SHORE_DAMP, WATER_REACH } from './engine/water-reach.mjs';
import { mappedFields, mappedWetlands } from './engine/mapped-fields.mjs';
import { laserPlateLevel, LASER_PLATE_COURSES } from './engine/water-plate-level.mjs';
import { shoreLevel } from './engine/water-level.mjs';
import { buildStreamWater } from './engine/stream-water.mjs';
import { waterFetch, waterMeshStep } from './engine/water-fetch.mjs';
import { fillWaterNormalPixels } from './engine/water-normal-texture.mjs';
import { fillGroundDetailPixels } from './engine/ground-detail-texture.mjs';
import { createGroundTintOverview } from './engine/ground-tint-overview.mjs';
import { groundTintIdentity, preparedTintAllowed, loadPreparedGroundTint, applyPreparedGroundTint } from './engine/prepared-ground-tint.mjs';
import { vistaVariant, preparedVistaIdentity, preparedVistaInputs, preparedVistaAllowed, packVistaBits,
  vistaDigest, loadPreparedVista, usablePreparedVista } from './engine/prepared-vista.mjs';
import { scatterVariant, preparedScatterIdentity, preparedScatterAllowed, scatterRecorder, packScatter,
  forEachSetBit, scatterDigest, loadPreparedScatter, usableScatterSection } from './engine/prepared-scatter.mjs';
import { createPackedGroundDetailTexture } from './engine/ground-detail-upload.mjs';
import { bindCameraGestureInterrupt } from './engine/camera-gesture-interrupt.mjs';
import { renderActivePipeline as renderPipeline } from './engine/active-render-pipeline.mjs';
import { smoothShore, curveShore } from './engine/ring-smoothing.mjs';
import { smoothMownEdges } from './engine/ring-smoothing.mjs';
import { deriveTeeBearings, inferSynthTeePads } from './engine/tee-pads.mjs';
import { deriveTeePlayingPositions } from './engine/tee-playing-position.mjs';
import { reviewedTeeMarkerPositions } from './engine/reviewed-tee-marker-placement.mjs';
import { canRenderTeeMarker } from './engine/tee-marker-visibility.mjs';
import { boundaryMarkerSubmerged } from './engine/boundary-marker-placement.mjs';
import { createGroundHeightSampler } from './engine/ground-height-sampler.mjs';
import { compassBearing, windAlong, playsLike, greenDistances, lineHazards, layupTargets } from './engine/rangefinder.js';
import {
  DEFAULT_BAG, MAX_BAG_CLUBS, gpsToLocal, nearestHole, normalizeBag, parseBag,
  pointAlongLine, recommendClub, strategyForHole,
} from './engine/caddie.js';
import { createShotEnvironment } from './engine/shot-planner.mjs';
import { fetchWeather, cachedWeather, compassName, weatherWord, WEATHER_TTL_MS } from './engine/weather.js';
import { lightNow, sameLight, NU } from './engine/light-now.mjs';
import { decodeFlagCloth, sampleFlagCloth, flagClothHang } from './engine/flag-cloth.mjs';
import { FLAG_CLOTH_ASSET } from './engine/flag-cloth-asset.mjs';
import { FLAG_DEFAULT_MS, createFlagMotion, stepFlagMotion, flagBandBlend, flagWindYaw, poseDrawnFlag, turnFlagCloth } from './engine/flag-motion.mjs';
import { FLAG_GRID, FLAG_POLE_PROFILE, createFlagAtlas, createFlagMaterial, createFlagGeometry, anchorFlagHoist, clearFlagPole } from './engine/flag-appearance.mjs';
import { flagstickFinish, distancePlateFinish, addFootContacts } from './engine/course-hardware-finish.mjs';
import { createFlagDynamics, stepFlagDynamics } from './engine/flag-dynamics.mjs';
import { createStandingFlags } from './engine/standing-flags.mjs';
import { PUTTOM_PREVIEW_CONFIG } from './engine/v2-puttom-preview.mjs';
import {
  selectV2TerrainSource,
  v2StreamProbeRequested,
  V2_GRAPH_RENDERER_GATE,
  V2_OBJECT_LAYER_GATE,
} from './engine/v2-terrain-select.mjs';
import { V2TerrainLiveAdapter } from './engine/v2-terrain-live-adapter.mjs';
import { clipLegacyTerrainGeometry } from './engine/v2-legacy-clip.mjs';
import { createLegacyTerrainTransition } from './engine/v2-terrain-transition.mjs';
import { calibrateFarRing, farRingSpacing, farRingTree } from './engine/far-ring-calibration.mjs';
import { contiguousRgba8Readback } from './engine/rgba8-readback.mjs';
import { steadyShadowAlpha } from './engine/steady-shadow-alpha.mjs';
import { shadowSnapCell, sameShadowCell } from './engine/shadow-cell.mjs';
import { SHADOW_FITS, SHADOW_FIT_TUNED, chooseShadowFit, shadowBoxFor } from './engine/shadow-fit.mjs';
import { CAMERA_CYCLE, createShortcutKeys, nextInCycle } from './engine/keyboard-shortcuts.mjs';

/* ?det=1 pins the clocks -- the TSL time uniform driving water and clouds, and
   the flag-cloth wave -- so two boots render the same pixels. Phase 0 proved the
   pin is all the determinism this engine needs; from phase 2 the app is
   hand-maintained source, so the parity contract lives here as a runtime switch
   instead of a special build. */
const DET = new URLSearchParams(location.search).get('det') === '1';
const cloudMapReady = new URLSearchParams(location.search).get('cloudlight') === '0' ? Promise.resolve(null) : loadCloudMap().catch(error => {
  console.warn('Cloud photograph unavailable, using procedural atmosphere.', error);
  return null;
});
const surfaceDebugMode = requestedSurfaceDebugMode(location.search);
const time = DET ? float(3.25) : __liveTime;
/* and the plants' sway on the one wind (engine/one-wind.mjs), so a frame and its repeat agree */
if (DET) pinSwayClock(time);

/* The pin flag's cloth, baked in Blender (engine/flag-cloth.mjs): asked for
   here so the download overlaps the boot, awaited where the flags are built.
   Fetched BY CONTENT and verified like a pack; anything wrong and the drawn
   flag stands in. ?flagcloth=0 keeps the drawn flag -- the A/B control. */
const FLAG_CLOTH_READY = new URLSearchParams(location.search).get('flagcloth') === '0' ? Promise.resolve(null) : (async () => {
  try {
    const url = new URL(`${FLAG_CLOTH_ASSET.path}?v=${FLAG_CLOTH_ASSET.sha256.slice(0, 16)}`,
      new URL(import.meta.env.BASE_URL, location.href));
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length !== FLAG_CLOTH_ASSET.bytes) throw new Error(`${bytes.length} bytes, the asset says ${FLAG_CLOTH_ASSET.bytes}`);
    if (crypto.subtle) {
      const got = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
      if (got !== FLAG_CLOTH_ASSET.sha256) throw new Error('sha256 does not match the asset');
    }
    return await decodeFlagCloth(bytes, inflate);
  } catch (error) {
    console.warn('The baked flag cloth is unavailable; the drawn flag stands in:', error);
    return null;
  }
})();

const hardwareReady = loadPropGeometries({
  asset: COURSE_HARDWARE_ASSET, baseUrl: import.meta.env.BASE_URL,
  signal: globalThis.AbortSignal?.timeout?.(10000),
}).catch(error => { console.warn('Course hardware:', error.message); return null; });

let MODEL_PREP_STARTED = 0;
/* ------------------------------------------------------------------ boot ui */
const bootEl = document.getElementById('boot');
const barEl = document.querySelector('#bar i');
const msgEl = document.getElementById('bmsg');
const bootStarted = performance.now();
const BOOT_PERF = { marks: [], spans: [], atlasMs: 0, totalMs: 0, doneAtMs: 0, firstFrames: [],
  engineStartedAtNavigationMs: +bootStarted.toFixed(1), courseReadyAtNavigationMs: 0 };
/* Spans name the heavy blocks the stage marks hide: one entry per block with
   its wall time. `lap` records the time since the previous lap, for runs of
   blocks that follow one another. Read them with V3D.perf(). */
const span = (name, startedMs, extra) => {
  BOOT_PERF.spans.push({ name, ms: +(performance.now() - startedMs).toFixed(1), ...(extra || {}) });
};
const LAP = { t: 0 };
const lapStart = () => { LAP.t = performance.now(); };
const lap = (name, extra) => { span(name, LAP.t, extra); LAP.t = performance.now(); };
const tick = (msg, frac) => {
  BOOT_PERF.marks.push({ name: msg, atMs: +(performance.now() - bootStarted).toFixed(1) });
  msgEl.textContent = msg;
  barEl.style.width = (frac * 100).toFixed(0) + '%';
  return new Promise(r => setTimeout(r, 20));
};
let workSliceStarted = performance.now();
const shouldYieldWork = () => performance.now() - workSliceStarted >= 42;
const yieldWork = () => new Promise(resolve => setTimeout(() => {
  workSliceStarted = performance.now();
  resolve();
}, 0));

/* the course, fetched: everything below this line is data-driven. Which course
   is the ?bana= deep link; the manifest's first entry stands in until the
   phase-5 rail replaces defaults with a choice. */
/* A link to one of the six standalone pages resolves here, view intact. This
   runs before the pack is fetched: redirecting after a 400 KB download would
   work and would still be wrong. */
{
  const to = legacyTarget(location.pathname, location.search);
  if (to) { location.replace(to + location.hash); throw new Error('redirecting to ' + to); }
}
const rawBana = new URLSearchParams(location.search).get('bana');
const isBareVisit = !rawBana;
/* WebGPU can exist and still fail to start (an OS beta, a driver, a flag): an
   init that threw left the splash on "startar" forever, blamed on the network.
   Fall back to the WebGL2 backend instead; ?gl=1 forces it for testing. */
const FORCE_GL = new URLSearchParams(location.search).get('gl') === '1';
/* ?gputime=1 asks the WebGPU backend for timestamp queries, so a harness can
   read GPU milliseconds per frame (V3D.gpuTime); off by default, since the
   query pool is a cost of its own and a vsync-locked frame time is not one */
const GPU_TIME = new URLSearchParams(location.search).get('gputime') === '1';
/* A reversed, float depth buffer, the default on WebGPU (?rdepth=0 switches it
   off). The camera runs from 1 m to 14 km
   and a 24-bit fixed-point depth buffer keeps about half a metre at 3 km, so
   everything lying on the terrain -- roads, marking, water sheets, the surface
   bands -- flickers against it as the camera moves. three's WebGPU backend
   takes depth32float under reversedDepthBuffer and flips the compare, but it
   passes polygonOffset through unchanged, and in reversed depth "toward the
   camera" is the other sign: DEPTH_SIGN carries that to every nudge below. */
const RDEPTH = new URLSearchParams(location.search).get('rdepth') !== '0';
const mkRenderer = forceWebGL => new THREE.WebGPURenderer({ antialias: true, samples: 4,
  outputBufferType: THREE.HalfFloatType, powerPreference: 'high-performance', forceWebGL, trackTimestamp: GPU_TIME,
  /* the WebGL2 fallback keeps the classic buffer: its reversed path needs EXT_clip_control and has not been measured here */
  reversedDepthBuffer: RDEPTH && !forceWebGL });
async function beginRenderer() {
  let candidate;
  try {
    try { candidate = mkRenderer(FORCE_GL); await candidate.init(); }
    catch { try { candidate?.dispose(); } catch {} candidate = mkRenderer(true); await candidate.init(); }
    return { renderer: candidate };
  } catch (error) { try { candidate?.dispose(); } catch {} return { error }; }
}
// Device initialization overlaps course IO and deterministic CPU preparation.
const RENDERER_LOADING = new URLSearchParams(location.search).get('startup') === '0' ? null : beginRenderer();

const COURSE = await loadCourse(rawBana);
const CMETA = COURSE.meta;
/* What this course's prepared data was baked against: the engine's shared code, this ground's own modules and
   its rows in the tables that list the grounds (tools/course-source-revision.mjs). A course the build does not
   know has none, and then nothing prepared is taken for it. */
const COURSE_SOURCE_REVISION = __COURSE_SOURCE_REVISIONS__[CMETA.slug] ?? null;
// The two grounds reviewed from playing height. The comparison uses the same
// course, camera and normal rendering pipeline with ?playerArt=0.
const PLAYER_ART_PILOT = ['norrfallsviken', 'bro-hof-stadium'].includes(CMETA.slug)
  && new URLSearchParams(location.search).get('playerArt') !== '0';
const surfaceMaterialsReady = new URLSearchParams(location.search).get('playerArt') !== '0'
  && new URLSearchParams(location.search).get('turf') !== 'painted'
  ? import('./engine/course-surface-materials.mjs').then(module => module.loadCourseSurfaceMaterials()).catch(error => {
    console.warn('Playing-height surface materials:', error.message);
    return null;
  }) : null;
const bankReflectionReady = PLAYER_ART_PILOT
  ? import('./engine/measured-bank-reflection.mjs').then(module => module.loadMeasuredBankReflection(CMETA.slug)).catch(error => {
    console.warn('Measured bank reflection:', error.message);
    return null;
  }) : null;
const PACK = COURSE.pack;
/* The land-cover record: what the ground IS out to +-6.4 km, read off
   Lantmäteriet's orthophoto per 12 m cell (tools/build-landcover.mjs). It is
   the authority for everything the survey and the 3 m canopy raster do not
   reach -- the far tint, the far cones, the planted ring beyond the raster's
   box -- and a course without one keeps the rule-coloured horizon it had. */
const LANDCOVER_REC = COURSE.landcover
  ? await decodeLandcover(COURSE.landcover, inflate).catch(e => { console.warn('landcover:', e.message); return null; })
  : null;
const landAt = landcoverSampler(LANDCOVER_REC);
/* WHERE THE MOWING ACTUALLY IS (<build>/trace-mown.mjs, served beside the pack).
   Norrfällsviken's model carries 5.73 ha of traced fairway over eighteen holes
   and the orthophoto measures 17.44 ha of mown ground, so the played surfaces
   the vegetation exclusions were compiled from cover a third of the mowing --
   which is how a LiDAR crown comes to stand in what a player calls the fairway.
   The record is the same shape and codec as the land-cover one: one class per
   metre, 0 unknown / 1 mown / 2 not mown. A course without one gets nothing. */
const MOWN_REC = COURSE.mownSurface
  ? await decodeLandcover(COURSE.mownSurface, inflate).catch(e => { console.warn('mown surface:', e.message); return null; })
  : null;
const mownAt = MOWN_REC ? landcoverSampler(MOWN_REC) : null;
const isMownGround = mownAt ? (x, z) => mownAt(x, z) === 1 : null;

if (isBareVisit) {
  document.title = 'Banvy 3D — Svenska golfbanor i realtid';
  const bt = document.getElementById('bootTitle');
  const bs = document.getElementById('bootSub');
  if (bt) bt.textContent = 'Banvy 3D';
  if (bs) bs.textContent = 'Svenska golfbanor i 3D · Förbereder grafik';
} else {
  document.title = CMETA.title;
  const bt = document.getElementById('bootTitle');
  const bs = document.getElementById('bootSub');
  if (bt) bt.textContent = CMETA.club;
  if (bs) bs.textContent = `${CMETA.tag} · ${CMETA.holes} hål · Par ${CMETA.par}`;
  /* the course's poster behind the loading (index.html .boot-poster): laid in only
     once it has loaded, so a visit without it (offline, uncached) stays as it was */
  const entry = COURSE.all?.find(c => c.slug === CMETA.slug);
  const boot = document.getElementById('boot');
  if (entry?.photos && boot && !boot.classList.contains('done')) {
    const url = `${import.meta.env.BASE_URL}courses/${CMETA.slug}/hero-1.webp`;
    const img = new Image();
    img.decoding = 'async';
    /* the course's own data comes first */
    img.fetchPriority = 'low';
    img.onload = () => {
      if (boot.classList.contains('done')) return;
      const poster = document.createElement('div');
      poster.className = 'boot-poster';
      poster.style.backgroundImage = `url('${url}')`;
      boot.prepend(poster);
      requestAnimationFrame(() => poster.classList.add('shown'));
    };
    img.src = url;
  }
}

const hdNameEl = document.getElementById('hdName');
if (hdNameEl) hdNameEl.textContent = CMETA.name;
const hdsubEl = document.getElementById('hdsub');
if (hdsubEl) hdsubEl.textContent = `${CMETA.tag} · ${CMETA.holes} hål`;
{
  /* the tee-hiding breakpoint is per course (a 6-tee card needs the room a
     3-tee card never uses), so the rule is written here, not in the stylesheet */
  const st = document.createElement('style');
  st.textContent =
    `@media(max-width:980px){#tees .tee:nth-child(n+${CMETA.tees.hideFrom}){display:none}}` +
    `@media(max-width:700px){#tees .tee:nth-child(n+${CMETA.tees.hideFrom}){display:block}}`;
  document.head.append(st);
}
/* resolved here because the PLANTER needs it, and the planter runs long before
   the landmarks do: a course whose forest is not the engine's default says so. */
const SCENERY = await loadSceneryModule(CMETA.slug);
const GEO = PACK.H.GEO;
const HF0 = PACK.H.HF0;
const HF1 = PACK.H.HF1;

await tick('läser terrängdata', 0.04);
/* AN ISLAND IS LAND (27 November 2026, Bro Hof's blind review: "a line of tree clumps
   floats in open water"). A water record may carry the islands its outline holds
   (`innerRings`, packages/course-pack/runtime-water.mjs): no bed is carved under them
   (v2-water-bed.mjs, water-reach.mjs), the sheet has a hole there and its shore distance
   counts their shores (water-shore.mjs), and a reed stands on them as on any bank.
   ?waterislands=0 is the before: every island under its lake, as the pack drew it. */
const WATER_ISLANDS_ON = new URLSearchParams(location.search).get('waterislands') !== '0';
/* Every course uses verified v2 terrain. GPK1 still supplies routing and
   compatibility metadata; it is no longer an alternative visual setup. */
const previewStarted = performance.now();
/* The model is inflated beside the terrain selection, and a FIXED FRONTIER
   needs its water while its tiles decode (the lake beds are carved into the
   tiles, and a tile cannot be re-floored once its texels exist), so the
   selection is handed the model's water as a promise-returning function and
   M below is the same parse, awaited once. */
const modelPromise = inflate(PACK.sv).then(bytes => JSON.parse(new TextDecoder().decode(bytes)));
const terrainPreviewPromise = selectV2TerrainSource({
  slug: CMETA.slug,
  geo: GEO,
  packMeta: CMETA,
  search: location.search,
  createChunkSource: new URLSearchParams(location.search).get('startup') === '0' ? null : async graph => {
    const { createCourseChunkSource } = await import('./engine/course-startup.mjs');
    return createCourseChunkSource({ graph,
      startup: new URLSearchParams(location.search).get('startup') === 'raw' ? null : CMETA.startup,
      baseUrl: new URL(import.meta.env.BASE_URL, location.href).href });
  },
  /* none where the world carves (v2-graph-frontier.mjs): every level and every lake's reach is
     then read off the ground as published, as the map reads it, and the world carves each bed
     at that level. ?waterbed=frontier is the before: the window carved first, at the pack's levels */
  waterBeds: async ({ worldCarvesWater = false } = {}) => {
    const model = await modelPromise;
    if (worldCarvesWater && new URLSearchParams(location.search).get('waterbed') !== 'frontier') return null;
    if (model.infra?.terrainPlacement === 'measured-only') return null;
    return {
      bodies: (model.water || []).filter(w => !w.stream && !(CMETA.slug === 'norrfallsviken' && w.isSea) && w.ring?.length >= 3)
        .map(w => ({ ring: w.ring, level: w.level, ...(WATER_ISLANDS_ON && w.innerRings?.length ? { holes: w.innerRings } : {}) })),
      shallows: (model.surround && model.surround.shallows) || [],
    };
  },
}).then(selection => { span('v2 preview: select + decode pilot/surface tiles', previewStarted); return selection; });
const [b0, b1, MODEL, V2_SELECTION] = await Promise.all([
  inflate(PACK.s0), inflate(PACK.s1), modelPromise, terrainPreviewPromise,
]);
const TERRAIN_PREVIEW = V2_SELECTION.source;
// Only Lidingö's ready world requests this measured context. Loading overlaps
// terrain/vegetation preparation; the optional layer has a bounded wait.
const LIDINGO_WATER_LOADING = CMETA.slug === 'lidingo' && TERRAIN_PREVIEW.ready
  ? import('./engine/lidingo-environment-water.mjs').then(async mod => ({ mod,
    data: await mod.loadLidingoEnvironmentWater({ baseUrl: new URL(import.meta.env.BASE_URL, location.href).href }),
  })).catch(error => ({ error }))
  : null;
/* Improved graphics are the default on ready v2 terrain. Keep graphics=0 as
   the explicit comparison override; course data and quality policy are shared. */
const GRAPHICS_POLISH = TERRAIN_PREVIEW.ready === true && new URLSearchParams(location.search).get('graphics') !== '0';
const TERRAIN_PREVIEW_CONFIG = V2_SELECTION.frontierConfig || PUTTOM_PREVIEW_CONFIG;
MODEL_PREP_STARTED = performance.now();
/* Phase 4 of the vegetation plan (docs/puttom-v2-lidar-tree-placement-plan.md):
   a published graph that carries object registries or stand fields has them
   fetched now, in parallel with everything below, through a dynamic import
   so the chooser stays light. The load is awaited before the ground is
   installed: a bad chunk is a boot error. There is no per-tile fallback. */
const V2_VEGETATION_LOADING = V2_SELECTION.graph &&
  ((V2_SELECTION.graph.summary?.objectTiles || 0) + (V2_SELECTION.graph.summary?.standTiles || 0)) > 0
  ? import('./engine/v2-vegetation.mjs').then(async mod => ({
    mod,
    loaded: await mod.loadV2Vegetation({
      graph: V2_SELECTION.graph,
      chunkSource: V2_SELECTION.chunkSource,
      baseUrl: new URL(import.meta.env.BASE_URL, location.href).href,
    }),
  }))
  : null;
let V2_VEGETATION = null;
let V2_VEGETATION_ERROR = null;
const H0 = decodeHF(HF0, b0), H1 = decodeHF(HF1, b1);
const M = MODEL;
/* ?waterislands=0: the pack's islands are dropped here, before any reader sees them */
if (!WATER_ISLANDS_ON) for (const w of M.water || []) delete w.innerRings;
const bridgeReliefReady = M.infra.bridges?.length ? loadBridgeRelief().catch(() => null) : null;
const bankGraniteReady = new URLSearchParams(location.search).get('playerArt') !== '0'
  && M.infra.bulkheads?.some(wall => wall.kind === 'stone')
  ? loadBankGranite().catch(() => null) : null;
// Source corrections precede every consumer of the inherited pack, including
// the atlas, tint, natural-ground classifier and measured-tree exclusions.
SCENERY?.applyGroundSurfaceReview?.(M, GEO);
SCENERY?.applyWaterSourceReview?.(M, GEO);
/* The SURROUNDINGS RECORD (geobuild/parse-osm-wide.mjs): the town, the harbour,
   the roads and railway beyond the core extract, the ski jumps, the trotting
   track, the towers on the skyline -- read off OpenStreetMap out to 6.4 km and
   served beside the pack like the land-cover record, so that the scenery three
   kilometres away can change without re-binding a v2 ground. The record
   carries the pack's own kinds only OUTSIDE the pack's extract (its `inner`
   box) and the kinds the pack never had wherever they stand, so merging is a
   concatenation and never a de-duplication. A course without one keeps the
   horizon its pack alone gives it. */
const SURR = (() => {
  const r = COURSE.surroundings;
  return r && r.version === 1 && Array.isArray(r.buildings) && r.box && r.inner ? r : null;
})();
const SURR_STATS = { declared: !!CMETA.surroundings, error: COURSE.surroundingsError ?? null, loaded: !!SURR,
  water: 0, buildings: 0, landmarks: 0, roads: 0, roadKm: 0, railway: 0, railKm: 0, landuse: 0, piers: 0,
  powerLines: 0, pistes: 0, sports: 0, tracks: 0, lifts: 0, towers: 0, skiJumps: 0 };
if (SURR) {
  /* water the extract never reached: the harbour bay as the coastline's
     right-hand side closed along the record's box, and the lakes beyond the
     extract, each at the level the vista heightfield measured inside it (and
     re-measured against the laser ground under ?v2, like every other ring).
     Not a lake and not a sea to the engine: a lake takes the fjärd's shore
     bench and shallows, a sea lays a plane across the whole world. */
  for (const w of SURR.water) {
    if (!Number.isFinite(w.level) || !Array.isArray(w.ring) || w.ring.length < 3) continue;
    M.water.push({ id: w.id, name: w.name || null, ring: w.ring, level: w.level, isLake: false, isSea: false, kind: w.kind, surr: true,
      ...(w.surveyedBreak ? { surveyedBreak: true } : {}),
      ...(WATER_ISLANDS_ON && w.innerRings?.length ? { innerRings: w.innerRings } : {}) });
    SURR_STATS.water++;
  }
  M.infra.landuse = (M.infra.landuse || []).concat(SURR.landuse.map(l => ({ ...l, surr: true })));
  SURR_STATS.landuse = SURR.landuse.length;
  M.infra.piers = (M.infra.piers || []).concat(SURR.piers.map(p => ({ ...p, surr: true })));
  SURR_STATS.piers = SURR.piers.length;
  if (M.infra.objectPlacement !== 'mapped-only') {
    M.infra.power = M.infra.power || { lines: [], towers: [], poles: [] };
    M.infra.power.lines = (M.infra.power.lines || []).concat(SURR.power.lines.map(l => ({ ...l, surr: true })));
    M.infra.power.towers = (M.infra.power.towers || []).concat(SURR.power.towers);
    SURR_STATS.powerLines = SURR.power.lines.length;
  }
}
/* Display-only surface appearance, and the same source-inspection switch the
   authored buildings answer to: ?buildingGeometry=source shows the pack as it
   was measured, with no display override and no traced additions. */
if (SCENERY?.applySurfaceAppearance) M.scenery = SCENERY.applySurfaceAppearance(M.scenery,
  { sourceView: new URLSearchParams(location.search).get('buildingGeometry') === 'source' });
const HOLES = M.holes;
const WATER_PREPARATION = TERRAIN_PREVIEW.ready && V2_SELECTION.graph ? await import('./engine/prepared-water.mjs') : null;
const WATER_IDENTITY = WATER_PREPARATION ? WATER_PREPARATION.preparedWaterIdentity({ meta: CMETA,
  groundSha256: V2_SELECTION.graph.course.groundManifest.sha256, revision: COURSE_SOURCE_REVISION }) : Promise.resolve(null);
// Fetch/inflate while the uncarved terrain rings load. Development and unknown
// construction switches retain live preparation; a stale publication is a miss.
const PREPARED_WATER_LOADING = WATER_PREPARATION && (!CMETA.surroundings?.url || !!SURR) && !import.meta.env.DEV
  && WATER_PREPARATION.preparedWaterAllowed(location.search) && CMETA.preparedWater
  ? WATER_IDENTITY.then(identity => WATER_PREPARATION.loadPreparedWater({ reference: CMETA.preparedWater, identity,
    cache: V2_SELECTION.chunkSource?.cache, baseUrl: new URL(import.meta.env.BASE_URL, location.href).href }))
  : Promise.resolve(null);
/* A verified descriptor alone may not alter either construction or visible
   ground. The adapter opens those gates separately after backend preflight and
   after successful scene installation/legacy cut respectively. */
let terrainV2 = new V2TerrainLiveAdapter({
  source: TERRAIN_PREVIEW,
  courseSlug: CMETA.slug,
  expectedCourseSlug: TERRAIN_PREVIEW_CONFIG.slug,
  expectedTileCount: TERRAIN_PREVIEW_CONFIG.expectedTileCount,
  expectedSurfaceTileCount: TERRAIN_PREVIEW_CONFIG.expectedSurfaceTileCount,
  surfacePolicy: TERRAIN_PREVIEW_CONFIG.surfacePolicy || 'v2-atlas',
  cutoutContract: TERRAIN_PREVIEW_CONFIG.legacyCoreCutout,
});
/* A published graph that reaches past the course window -- nested rings of
   Lantmäteriet data to a 16 km root -- becomes the ONLY terrain: the streaming
   runtime draws it in the pilot's bridge and the legacy CORE, MID and FAR
   rings are never built, so there is no seam between two sources anywhere.
   The pilot source still supplies its 1 m sampler and the surface atlas.
   The rings are read NOW, on the main thread and before any GPU exists,
   because the water levels are measured against the ground a few hundred
   lines below and every lake must be measured against the world it will be
   drawn on -- the pilot sampler alone left the lakes outside its window at
   their Terrarium levels, metres off the DTM's own water surface, so their
   planes hid under the ground and the far scatter planted cones on them.
   Loaded dynamically so a flagless visit never downloads it. */
let V2_WORLD = null;
if (TERRAIN_PREVIEW.ready && V2_SELECTION.graph) {
  const mod = await import('./engine/v2-graph-terrain.mjs');
  if (mod.graphCoversHorizon(V2_SELECTION.graph.ground, TERRAIN_PREVIEW.descriptor?.bounds)) {
    const world = new mod.V2GraphTerrainAdapter({
      graph: V2_SELECTION.graph,
      chunkSource: V2_SELECTION.chunkSource,
      source: TERRAIN_PREVIEW,
      courseSlug: CMETA.slug,
      baseUrl: new URL(import.meta.env.BASE_URL, location.href).href,
      legacyOriginEpsg3006: TERRAIN_PREVIEW_CONFIG.legacyOriginEpsg3006,
    });
    try {
      const ringStarted = performance.now();
      const ringTiles = await world.loadRings();
      console.info(`v2 world: ${ringTiles} ring tiles read for the model in ${Math.round(performance.now() - ringStarted)} ms`);
      span('v2 rings: fetch + verify + decode', ringStarted, { tiles: ringTiles });
      terrainV2 = world;
      V2_WORLD = mod;
    } catch (error) {
      const detail = String(error?.message || error).slice(0, 300);
      throw new Error(`banans v2-terräng kunde inte läsas. Ladda om för att försöka igen. ${detail}`);
    }
  }
}

// Finish all course transport/verification while scene construction proceeds.
// The cover cannot disappear until this resolves; hole changes need no network.
const COURSE_DATA_READY = V2_SELECTION.chunkSource
  ? Promise.resolve(V2_VEGETATION_LOADING).then(() => V2_SELECTION.chunkSource.ensureComplete())
    .then(value => ({ value, atMs: +performance.now().toFixed(1) }), error => ({ error })) : null;

/* Build the connected ocean from uncarved world elevations. A source polygon's
   offshore closing edges cannot define where the sea ends. All heights remain
   in the same datum as the rendered laser terrain. */
const CONTINUOUS_OCEAN_ENABLED = CMETA.slug === 'norrfallsviken' && terrainV2.ringsLoaded;
const OCEAN_SOURCE = CONTINUOUS_OCEAN_ENABLED ? await (async () => {
  const [mod,{NORRFALLSVIKEN_OCEAN_SOURCE:asset},coastalSurfaces]=await Promise.all([
    import('./engine/source-ocean.mjs'),import('./engine/norrfallsviken-ocean-source.mjs'),
    import('./engine/norrfallsviken-coastal-surfaces.mjs'),
  ]);
  const data=await mod.loadSourceOcean({...asset,baseUrl:new URL(import.meta.env.BASE_URL,location.href).href});
  return {mod,data,asset,surfaces:coastalSurfaces.createNorrfallsvikenCoastalSurfaces({
    origin:TERRAIN_PREVIEW_CONFIG.legacyOriginEpsg3006,bridge:TERRAIN_PREVIEW.bridge,
  })};
})() : null;
const SEA_WORLD_LEVEL = CONTINUOUS_OCEAN_ENABLED
  ? seaLevelInWorld(OCEAN_SOURCE.data.seaLevelRH2000 ?? GEO.seaLevel,TERRAIN_PREVIEW.bridge) : GEO.seaLevel;
const OCEAN_DISPLAY_LIFT = 0.2;
const CONTINUOUS_OCEAN = CONTINUOUS_OCEAN_ENABLED ? await (async () => {
  const bounds=coastalWorldBounds(V2_SELECTION.graph.ground.bounds,TERRAIN_PREVIEW_CONFIG.legacyOriginEpsg3006,TERRAIN_PREVIEW.bridge);
  const started=performance.now();
  const ocean=OCEAN_SOURCE.mod.buildSourceOcean({data:OCEAN_SOURCE.data,bounds,
    origin:TERRAIN_PREVIEW_CONFIG.legacyOriginEpsg3006,bridge:TERRAIN_PREVIEW.bridge,seaLevel:SEA_WORLD_LEVEL,
    maximumCoveredTerrainHeight:V2_SELECTION.graph.ground.bounds.maxHeightRH2000+TERRAIN_PREVIEW.bridge.verticalDatumOffsetMetres,
  });
  span('continuous ocean: uncarved terrain coverage',started,{cells:ocean.cells});
  console.info(`continuous ocean: ${ocean.cells} cells, ${ocean.indices.length/3} triangles, world level ${SEA_WORLD_LEVEL}`);
  return ocean;
})() : null;

const terrainPreviewBadge = document.getElementById('v2TerrainBadge');
/* The terrain badge is developer information and is off by default; the
   developer switch lives in the nav drawer and in `?dev=1`. See
   engine/dev-overlay.mjs for why the FALLBACK state is never hidden and why the
   badge's content is written either way. */
let devOverlay = readDevOverlay({
  search: location.search,
  storage: (() => { try { return localStorage; } catch { return null; } })(),
}).on;
let lastBadgeArgs = [null, null, null];
function setTerrainPreviewBadge(backend = null, renderState = null, meshMetres = null) {
  lastBadgeArgs = [backend, renderState, meshMetres];
  if (!terrainPreviewBadge || !TERRAIN_PREVIEW.requested) return;
  const title = terrainPreviewBadge.querySelector('b');
  const detail = terrainPreviewBadge.querySelector('span');
  if (TERRAIN_PREVIEW.ready && renderState !== 'failed') {
    terrainPreviewBadge.dataset.state = renderState === 'ready' ? 'ready' : 'loading';
    const world = terrainV2.kind === 'graph' && terrainV2.rendererState;
    title.textContent = world?.status === 'ready' ? '1 M TERRÄNG · HELA VÄRLDEN' : '1 M TERRÄNG · PREVIEW';
    detail.textContent = [
      CMETA.name,
      world?.status === 'ready'
        ? `${world.tiles} tiles i ${world.levels.length} nivåer till 16 km`
        : `${TERRAIN_PREVIEW.resources.length} verifierade tiles`,
      backend,
      meshMetres ? `1 m höjd · ${meshMetres} m mesh` : null,
    ].filter(Boolean).join(' · ');
  } else {
    terrainPreviewBadge.dataset.state = 'fallback';
    title.textContent = 'FÖRENKLAD TERRÄNG · RESERVLÄGE';
    /* the cause is printed, not only hovered: a phone has no tooltip, and a
       screenshot of the badge is the only report of a fallback most visits
       will ever send back */
    const cause = String(V2_SELECTION.graphError || TERRAIN_PREVIEW.error || terrainPreviewBadge.dataset.error || '')
      .replace(/\s+/g, ' ').trim().slice(0, 90);
    detail.textContent = V2_SELECTION.graphError || TERRAIN_PREVIEW.error || renderState === 'failed'
      ? `LM-terrängen kunde inte läsas. Ladda om sidan för att försöka igen.${cause ? ` (${cause})` : ''}`
      : TERRAIN_PREVIEW.reason === V2_GRAPH_RENDERER_GATE
        ? 'LM-terrängen kan inte visas i den här versionen.'
        : 'Ingen verifierad LM-terräng är tillgänglig för den här banan.';
    terrainPreviewBadge.title = V2_SELECTION.graphError || TERRAIN_PREVIEW.error || terrainPreviewBadge.dataset.error || '';
  }
  terrainPreviewBadge.hidden = !terrainBadgeVisible({
    requested: TERRAIN_PREVIEW.requested,
    state: terrainPreviewBadge.dataset.state,
    devOverlay,
  });
}
setTerrainPreviewBadge();

/* Turning the switch re-applies the badge with the arguments it last had, so a
   toggle mid-visit shows the live backend and mesh figures rather than a blank
   panel waiting for the next terrain event. */
function setDevOverlay(on) {
  devOverlay = on === true;
  persistDevOverlay(devOverlay, (() => { try { return localStorage; } catch { return null; } })());
  setTerrainPreviewBadge(...lastBadgeArgs);
  document.body.classList.toggle('dev-overlay', devOverlay);
  window.__navDrawer?.setDevOverlay?.(devOverlay);
  return devOverlay;
}
document.body.classList.toggle('dev-overlay', devOverlay);
/* How many holes this course HAS, rather than the eighteen every course here has
   happened to have. Upsala's Mellanbanan and Johannesberg's nine are nines, and
   they share their parent's environment as separate courses rather than becoming
   holes 19-27 of it -- so the hole strip, the wraparound to the next tee, the
   goHole clamp and the tour all have to read the card instead of assuming. */
const NHOLES = HOLES.length;

/* --------------------------------------------------------------------- AO
   How much of the sky a point can actually see. Without it every slope facing the
   sun renders at full irradiance and a hillside of dry fescue comes out the colour
   of a sand dune, because nothing in the lighting model knows that a hillside sits
   in the bottom of its own landscape. Six directions at two radii, sampled against
   the elevation model rather than the sculpted surface -- this is the shape of the
   land occluding itself, and the metre-scale detail neither adds nor removes sky. */
const AO_DIRS = [];
for (let i = 0; i < 6; i++) AO_DIRS.push([Math.cos(i / 6 * TAU), Math.sin(i / 6 * TAU)]);
function horizonAO(x, z, h) {
  let occ = 0;
  for (const [dx, dz] of AO_DIRS) {
    let m = 0;
    for (const r of [14, 46]) {
      const s = (demH(x + dx * r, z + dz * r) - h) / r;
      if (s > m) m = s;
    }
    occ += Math.min(1, m * 2.4);
  }
  return 1 - (occ / 6) * 0.42;
}

/* ------------------------------------------------------------ elevation */
function sampleGrid(G, S, x, z) {
  const fx = (x - S.x0) / S.dx, fz = (z - S.z0) / S.dx;
  if (fx < 0 || fz < 0 || fx > S.nx - 1.001 || fz > S.nz - 1.001) return null;
  const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * S.nx + i;
  return lerp(lerp(G[k], G[k + 1], tx), lerp(G[k + S.nx], G[k + S.nx + 1], tx), tz);
}
/* the course at 4 m, the vista at 32 m, cross-faded over the last 130 m of the
   fine grid so the join is a slope rather than a step */
function demH(x, z) {
  const previewHeight = terrainV2.constructionHeightAt(x, z);
  if (Number.isFinite(previewHeight)) return previewHeight;
  const a = sampleGrid(H0, HF0, x, z);
  const b = sampleGrid(H1, HF1, x, z) ?? a ?? 0;
  if (a === null) return b;
  const edge = Math.min(x - HF0.x0, HF0.x0 + (HF0.nx - 1) * HF0.dx - x,
                        z - HF0.z0, HF0.z0 + (HF0.nz - 1) * HF0.dx - z);
  const w = smooth(0, 130, edge);
  return lerp(b, a, w);
}

/* --------------------------------------------------- spatial index of the
   course, so terrainH and the classifier are not O(features) per sample */
const CELL = 24;
class Grid {
  constructor() { this.m = new Map(); this.list = []; }
  add(rec, bb, pad = 0) {
    this.list.push(rec);
    const i0 = Math.floor((bb.x0 - pad) / CELL), i1 = Math.floor((bb.x1 + pad) / CELL);
    const j0 = Math.floor((bb.z0 - pad) / CELL), j1 = Math.floor((bb.z1 + pad) / CELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = i + ',' + j;
      let a = this.m.get(k); if (!a) this.m.set(k, a = []);
      a.push(rec);
    }
  }
  at(x, z) { return this.m.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || []; }
}

/* surface ids -- the roughness and detail tables below are indexed by these */
const S_ROUGH = SURFACE.ROUGH, S_SEMI = SURFACE.SEMI, S_FAIR = SURFACE.FAIRWAY,
      S_GREEN = SURFACE.GREEN, S_FRINGE = SURFACE.FRINGE, S_TEE = SURFACE.TEE,
      S_SAND = SURFACE.SAND, S_PATH = SURFACE.PATH, S_HEATH = SURFACE.HEATH,
      S_FOREST = SURFACE.FOREST, S_SHORE = SURFACE.SHORE;

const GI = new Grid();      // greens
const TI = new Grid();      // tee pads
const BI = new Grid();      // bunkers
const FI = new Grid();      // fairways + mown scenery
const WI = new Grid();      // water bodies
const VI = new Grid();      // forest / scrub / sand / rock
const PI = new Grid();      // paths and tracks (as polylines)

/* A TEE MARKER HAS TO STAND ACROSS THE LINE, AND `mk.b` COULD NOT SAY WHERE.

   A pair of tee markers straddles the teeing ground: the axis between them is
   PERPENDICULAR to the direction of play, because the player stands between
   them and hits through. Measured over the shipped packs, only Veckefjarden's
   603 marks did that. On the other eight courses the pair's axis was a mean
   35-47 degrees off perpendicular and up to 89 -- Puttom's 6th had its two
   balls strung out ALONG the fairway, one behind the other.

   The cause is two conventions with one name. `mk.b` is written by the
   pipelines as a COMPASS bearing, `atan2(dx, -dz)` (geobuild/lib.mjs's
   `bearing`), by every build except geobuild -- which writes `alongLine`'s
   `atan2(dx, dz)` instead. The engine reads it as the latter, so `rightOf(b)`
   returned the true right only where the two agree. They differ by a mirror in
   z, so the error is `asin|sin 2b|`: exactly zero on a hole running due north
   or due east, exactly 90 degrees on one running north-east. That is why this
   looked fine on some holes and absurd on others, and why no gate caught it --
   the marker pair and the tee deck under it were squared to the SAME wrong
   bearing, so the "every marker stands on tee grass" check compared the data
   with itself and passed.

   So the bearing is not read any more, it is DERIVED from the hole line the
   engine itself draws -- the same authority `setCam('tee')` already used for
   the camera, which is why the view looked down the hole while the markers did
   not. `mk.b` is overwritten here, once, before anything reads it: on
   Veckefjarden it lands on the value already there.                          */
for (const h of HOLES) deriveTeeBearings(h);

/* A TEE MARKER HAS TO STAND ON A TEE.

   The card carries three to six tees a hole; the surveys mapped one or two pads.
   Measured across the six courses, only 24-63% of tee markers had any prepared
   ground under them at all -- the rest were a pair of coloured balls sitting in
   the rough, and `?vy=tee` opened the hole standing there. Veckefjärden looked
   best (63%) for one reason: its pipeline already synthesises a pad per card tee
   and marks it prov:"synth". The other five never did.

   So the same inference is made here, once, before anything reads the pads: any
   mark no mapped pad covers gets a deck at the mark, squared to the hole's own
   bearing. Everything downstream then just works -- TI benches it level in
   terrainH, the atlas rasterises it as SURFACE.TEE, the marker lands on mown
   grass. It is an inference and it says so (prov:"synth"); what is NOT invented
   is where the tee is, which the card's own length fixed.

   Deck size follows Veckefjärden's own synth pads: 10.4 m across the line by
   8.8 m along it, the shape of a real teeing ground rather than a square. */
for (const h of HOLES) {
  inferSynthTeePads(h);
  // All tee consumers share this playing origin; the original reference is
  // retained on the mark and physical pad geometry stays as published.
  deriveTeePlayingPositions(h);
  const pads = h.tees.pads;
  /* A pad's centre, derived from its own ring rather than carried beside it.
     The builds store `cx`/`cz` and emit-pack drops them -- correctly, they are
     redundant bytes -- but that left every pad in every pack without one, and
     the submersion gate reads `pad.cx` to probe the ground a player stands on.
     It was probing `undefined` and crashing on the first course, so that gate
     and everything after it had stopped running. Derived here, once, for
     mapped and synthesised pads alike: the vertex mean, which reproduces the
     builds' own value exactly on the quads they store. */
  for (const pad of pads) {
    if (Number.isFinite(pad.cx) && Number.isFinite(pad.cz)) continue;
    let sx = 0, sz = 0;
    for (const [x, z] of pad.ring) { sx += x; sz += z; }
    pad.cx = sx / pad.ring.length;
    pad.cz = sz / pad.ring.length;
  }
}

/* THE WATER ENDS WHERE THE GROUND RISES OUT OF IT (engine/water-reach.mjs, 7 November;
   owner: "i dont want these straight and sharp lines on the water"). Each lake is read
   off its own uncarved ground before the beds are carved: its sheet's outline runs under
   the bank so the terrain draws the waterline, its bank distances fade the sheet in, and
   the strip its ring left dry is carved as water. The sea, a cut ring, a reviewed pond's
   exact polygon and the measured-only grounds keep theirs. ?waterreach=0 is the before. */
const WATER_REACH_ON = new URLSearchParams(location.search).get('waterreach') !== '0';
/* where two lakes' lattices overlap, one lake's dry bank never covers the other's water
   (refineReachedWaterBeds, 17 December); ?reachoverlap=0 is the before, the first lattice decides */
const REACH_OVERLAP = new URLSearchParams(location.search).get('reachoverlap') !== '0';
/* a lake too large for a reach keeps its traced ring at its shore for its bed as for its sheet
   (mapped-water-bed.mjs, 17 December); ?coarseshore=0 is the before, the 8 m cells' bed */
const COARSE_SHORES = new URLSearchParams(location.search).get('coarseshore') !== '0';
/* the bank damp above those lakes and their shallows' bed silt, in the near tint; ?shoredamp=0 */
const SHORE_DAMP_ON = WATER_REACH_ON && new URLSearchParams(location.search).get('shoredamp') !== '0';
/* a lake at the laser's own surface where the course asks for it (engine/water-plate-level.mjs);
   ?waterlevel=before is the ring-percentile rule with its quarter metre */
const PLATE_LEVELS = LASER_PLATE_COURSES.has(CMETA.slug) && new URLSearchParams(location.search).get('waterlevel') !== 'before';
/* every lake, pond and waterhole at the shore its traced outline and its laser ground agree
   on (engine/water-level.mjs); ?waterlevel=before is the rules as they were */
const SHORE_LEVELS = new URLSearchParams(location.search).get('waterlevel') !== 'before';
/* A level flat on land mapped as a field is that field, not a lake (v2-flat-water.mjs
   FIELD_KINDS); ?fieldflats=0 is the before, every flat a lake. */
const FIELD_FLATS = new URLSearchParams(location.search).get('fieldflats') !== '0';
/* and one on land mapped as wetland is that wetland (v2-flat-water.mjs, 15 December);
   ?wetflats=0 is the before */
const WETLAND_FLATS = new URLSearchParams(location.search).get('wetflats') !== '0';
/* a strip between two laser flights' readings of one lake is that lake (v2-flat-water.mjs,
   17 December); ?flatseams=0 is the before, the strip no one's water */
const FLAT_SEAMS = new URLSearchParams(location.search).get('flatseams') !== '0';
/* A mapped field is drawn as a field whatever the orthophoto's colour verdict, and
   gives way to the course's rough where a hole is played over it, as in Lätt 3D
   (engine/field-ground.mjs); ?fields=before is the ground as it was. */
const FIELDS_BEFORE = fieldsBefore(location.search);
const reachableWater = w => WATER_REACH_ON && !w.stream && w.ring?.length >= 3 && !w.isSea && !w.shoreline
  && !(w.artificialCutEdgeCount > 0) && !w.surr && !w.exactShore && M.infra.terrainPlacement !== 'measured-only';
function reachWaters(bodies, heightAt, near = null) {
  if (!near) {
    /* the played ground and 180 m round it, as the shore curves use */
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const h of HOLES) for (const p of h.line) {
      x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]);
    }
    near = p => p[0] > x0 - 180 && p[0] < x1 + 180 && p[1] > z0 - 180 && p[1] < z1 + 180;
  }
  const started = performance.now();
  let reached = 0, samples = 0, outside = 0;
  const height = (x, z) => { const p = heightAt(x, z); return Number.isFinite(p) ? p : p?.height; };
  /* the far water the ground found, which the flat sheet draws (and a cut lake runs on as) */
  const otherWater = typeof terrainV2.isFlatWaterAt === 'function' ? (x, z) => terrainV2.isFlatWaterAt(x, z) : null;
  /* the ground mapped dry, which no lake's water takes past its outline (water-reach.mjs), read
     off the same records the map's bake reads: before any ring here is smoothed */
  let dry = null;
  for (const w of bodies) {
    if (w.reach !== undefined || !reachableWater(w)) continue;
    dry ??= waterDryGround(M);
    /* the laser's own surface inside the lake caps how high its water may reach */
    const surface = w.levelEvidence?.shoreMetres ?? w.levelEvidence?.surfaceMetres ?? laserPlateLevel(w.ring, height)?.surfaceMetres ?? NaN;
    w.reach = waterReach({ ring: w.ring, level: w.level, surface, heightAt: height, near: (x, z) => near([x, z]), otherWater,
      islands: w.innerRings ?? [], dry }) ?? null;
    /* a lake too large for a reach keeps its ring at its shore, for its bed too (mapped-water-bed.mjs) */
    if (!w.reach && COARSE_SHORES && reachTooCoarse({ ring: w.ring, near: (x, z) => near([x, z]) })) w.coarseShore = true;
    if (!w.reach) continue;
    reached++; samples += w.reach.stats.samples; outside += w.reach.stats.outsideWetSquareMetres;
  }
  if (!reached) return;
  const total = BOOT_PERF.waterReach ?? { bodies: 0, samples: 0, outsideWetHectares: 0 };
  BOOT_PERF.waterReach = { bodies: total.bodies + reached, samples: total.samples + samples,
    outsideWetHectares: +(total.outsideWetHectares + outside / 1e4).toFixed(2) };
  span('water: reach the ground\'s shores', started, { bodies: reached, samples });
}

/* A SHORELINE IS A CURVE, AND THE TRACE IS A POLYGON -- smoothShore lives in
   engine/ring-smoothing.mjs now, because the v2 surface compiler has to
   rasterise exactly the rings this boot draws, and it once did not. */
{
  /* "near" is the played ground plus a margin, which is where a shoreline is
     ever seen close enough for its facets to show. Derived from the holes
     themselves because playB is not built until much further down. */
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const h of HOLES) for (const p of h.line) {
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]);
    z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]);
  }
  const M0 = 180;
  const near = p => p[0] > x0 - M0 && p[0] < x1 + M0 && p[1] > z0 - M0 && p[1] < z1 + M0;

  /* A BETTER GROUND MODEL INVALIDATES THE WATER LEVELS, and by less than it
     sounds. Each level in the model was measured off its own shoreline against
     the LEGACY dem -- build-heightfields' `levelOfPts`, the 30th percentile of
     the ground sampled at the ring's own points. Under v2 the ground moves, on
     Puttom by 0.1-0.3 m beneath two lakes, and that is enough to lift an entire
     lake bed ABOVE its own water plane: the surface is then hidden underneath
     and the lake renders as brown bed. A player reported exactly that before
     any gate did, because every gate compares the model with itself.

     So re-measure with the SAME RULE against the ground that will be drawn.
     Only the source changes, never the method -- same ring points, same
     percentile, before smoothShore densifies them so the sample set is the one
     the original rule used. A ring the frontier does not substantially cover
     keeps its committed level: a percentile of three points is worse evidence
     than a percentile of ten, and inventing precision is how a pilot starts
     lying about a place.

     Gated on `ready` rather than `active` because the level must be settled
     before WI indexes it, which is long before the batch installs. If the
     install then fails, these levels stay v2-derived over legacy ground: on
     this course at most 0.5 m out, and every body still renders as water. */
  if (M.infra.terrainPlacement !== 'measured-only' && TERRAIN_PREVIEW.ready && typeof TERRAIN_PREVIEW.heightAt === 'function') {
    /* CLEARANCE, and it is not a fudge. Lantmateriet's Markhojdmodell over
       water is the WATER SURFACE -- laser does not penetrate -- so the "ground"
       the frontier reports inside a lake ring IS the surface, and there is no
       bathymetry anywhere in this data. Place the plane exactly on the measured
       value and it lands coplanar with the bed that is drawn beneath it: the
       depth buffer cannot separate them and the lake flickers, which is what
       shipping the bare measurement did. Measured after that change, the three
       re-levelled bodies had a median clearance of 0.00, 0.00 and 0.03 m, while
       the one left alone kept 0.55 m and never flickered.

       The legacy build never hit this because its terrain builder CARVES a bed
       below the water; the v2 mesh is the verified DTM and is not carved. So
       the surface is lifted by a nominal amount instead, which lands inside the
       0.16-0.41 m clearance the legacy terrain happened to have. It makes the
       water up to a quarter-metre too high, and that is the honest trade: a
       stated 0.25 m error against a defect visible on every lake. */
    const COVERAGE = 0.6, PERCENTILE = 0.30, MIN_POINTS = 3, CLEARANCE = 0.25;
    /* the world when it is loaded -- every ring is then covered, and a lake
       two kilometres out is measured against the ground it is drawn on --
       otherwise the pilot's own window */
    const groundProbe = typeof terrainV2.worldHeightAt === 'function' && terrainV2.ringsLoaded
      ? (x, z) => terrainV2.worldHeightAt(x, z)
      : (x, z) => TERRAIN_PREVIEW.heightAt(x, z);
    const remeasured = [];
    for (const w of M.water) {
      if (w.stream || !w.ring?.length) continue;
      if (CONTINUOUS_OCEAN && w.isSea) { w.level=SEA_WORLD_LEVEL; continue; }
      if (w.surveyedBreak) { w.exactShore = true; continue; }
      const reviewed = SCENERY?.reviewedWaterLevel?.(w, groundProbe, TERRAIN_PREVIEW.bridge.verticalDatumOffsetMetres);
      if (reviewed) {
        w.level = reviewed.level;
        w.levelEvidence = reviewed;
        w.exactShore = true;
        continue;
      }
      /* THE ONE LEVEL RULE (engine/water-level.mjs): the shore its outline and its ground agree on */
      const shore = SHORE_LEVELS ? shoreLevel({ ring: w.ring, heightAt: groundProbe, near: (x, z) => near([x, z]) }) : null;
      if (shore) {
        if (shore.level !== w.level) remeasured.push(`${w.name || w.id || 'vatten'} ${w.level}->${shore.level} (${shore.method} ${shore.shoreMetres})`);
        w.level = shore.level;
        w.levelEvidence = shore;
        continue;
      }
      /* the lake's own surface, where the ground reads as one (engine/water-plate-level.mjs) */
      const plate = PLATE_LEVELS ? laserPlateLevel(w.ring, groundProbe) : null;
      if (plate) {
        if (plate.level !== w.level) remeasured.push(`${w.name || w.id || 'vatten'} ${w.level}->${plate.level} (laser plate ${plate.surfaceMetres})`);
        w.level = plate.level;
        w.levelEvidence = plate;
        continue;
      }
      const heights = [];
      for (const p of w.ring) {
        const probe = groundProbe(p[0], p[1]);
        const h = Number.isFinite(probe) ? probe : probe?.height;
        if (Number.isFinite(h)) heights.push(h);
      }
      if (heights.length < MIN_POINTS) continue;
      heights.sort((a, b) => a - b);
      const measured =
        Math.round((heights[Math.floor(heights.length * PERCENTILE)] + CLEARANCE) * 100) / 100;
      /* Enough of the shoreline is on the frontier to replace the measurement
         outright. Below that the committed level is the better estimate of the
         two -- but the few covered points still prove the v2 bed sits higher
         than it, so the plane is RAISED to clear that bed and never lowered on
         thin evidence. A body straddling the frontier has one water surface
         over two ground models, and it has to stay above both.

         Measured, and this is why the rule has two halves: w185976262 has 3 of
         10 shore points on the frontier. Left alone it went from 1% of its bed
         dry under GPK1 to 11% under v2 -- a regression the coverage rule alone
         happily allowed, because refusing to act is not the same as doing no
         harm. */
      const level = heights.length >= w.ring.length * COVERAGE
        ? measured : Math.max(w.level, measured);
      if (level !== w.level) remeasured.push(`${w.name || w.id || 'vatten'} ${w.level}->${level}`);
      w.level = level;
    }
    if (remeasured.length) console.info('v2 water levels re-measured:', remeasured.join(', '));
    /* Now that every body has its level, read the water the model does NOT
       have off the ground: the extract cut lake polygons at its bounding
       box, and lakes past it are not in the pack at all, while the DTM shows
       each as a flat at its own level. The mask keeps trees off them, tints
       the bed under them, and lays a sheet where no ring does. */
    if (typeof terrainV2.detectFlatWater === 'function' && terrainV2.ringsLoaded) {
      const waterStarted = performance.now();
      const knownBodies = M.water.filter(w => !w.stream && !(CONTINUOUS_OCEAN && w.isSea) && w.ring?.length >= 3)
        .map(w => ({ ring: w.ring, level: w.level, ...(w.innerRings?.length ? { holes: w.innerRings } : {}),
          ...(w.exactShore ? { exactShore: true } : {}) }));
      const fields = FIELD_FLATS ? mappedFields(M.infra?.landuse) : [];
      const wetlands = WETLAND_FLATS ? mappedWetlands(M.veg?.wetland) : [];
      const waterInputs = WATER_PREPARATION.preparedWaterInputs({ knownBodies, bridge: TERRAIN_PREVIEW.bridge,
        origin: TERRAIN_PREVIEW_CONFIG.legacyOriginEpsg3006, ocean: CONTINUOUS_OCEAN ? OCEAN_SOURCE.asset : null, fields, wetlands });
      const preparedWater = await PREPARED_WATER_LOADING;
      const restoreWater = !!preparedWater && preparedWater.inputs === waterInputs;
      BOOT_PERF.preparedWater = restoreWater;
      BOOT_PERF.preparedWaterLoad = preparedWater?.diagnostics ?? null;
      const flatStarted = performance.now();
      let flat;
      if (restoreWater) {
        flat = terrainV2.flatWater = preparedWater.flatWater;
        terrainV2.knownBodies = knownBodies;
      } else flat = terrainV2.detectFlatWater(knownBodies, {
        quantizationAware: TERRAIN_PREVIEW_CONFIG.flatWaterQuantizationAware === true, fields, wetlands,
        ...(FLAT_SEAMS ? {} : { seamMetres: 0 }),
      });
      if (CONTINUOUS_OCEAN && !restoreWater) {
        flat=excludeOceanFromFlatWater(flat,CONTINUOUS_OCEAN,(x,z)=>TERRAIN_PREVIEW.bridge.toLegacy(x,z));
        terrainV2.flatWater=flat;
      }
      const uncovered = flat.components.filter(c => c.uncoveredCells > 0);
      console.info(`v2 flat water: ${flat.components.length} flats over 0.48 ha, ${uncovered.length} beyond the model's rings ` +
        `(${uncovered.reduce((s, c) => s + c.uncoveredCells, 0) * flat.spacing * flat.spacing / 10000 | 0} ha), ${Math.round(performance.now() - flatStarted)} ms`);
      span(restoreWater ? 'v2 flat water: restore' : 'v2 flat water: detect', flatStarted);
      /* The laser's ground inside a lake is the lake's surface. Carve a bed
         under all of it now -- before the water sheets measure their depth
         and before the GPU decodes a single tile -- so the water has depth
         where a lake has it, and the sheet has metres of clearance instead
         of a hand's width. */
      /* THE WATER THE GROUND HOLDS (engine/water-reach.mjs): each lake read off its own
         uncarved ground, before the carve below -- the sheet's outline, its bank
         distances and the bed under the strip its ring left dry. */
      if (typeof terrainV2.carveWaterBeds === 'function') reachWaters(M.water, (x, z) => terrainV2.worldHeightAt(x, z), near);
      if (typeof terrainV2.carveWaterBeds === 'function') {
        const bed = terrainV2.carveWaterBeds({}, restoreWater ? preparedWater.waterBed : null,
          { reaches: M.water.map(w => w.reach).filter(Boolean), overlap: REACH_OVERLAP,
            coarseShores: M.water.filter(w => w.coarseShore).map(w => ({ ring: w.ring, level: w.level, holes: w.innerRings ?? [] })) });
        console.info(`v2 water beds: ${bed.hectares} ha carved to ${bed.maximumDepthMetres} m, ` +
          `${bed.carvedSamples} samples in ${bed.carvedTiles} ring tiles, ${bed.milliseconds} ms ` +
          `(field ${bed.fieldMilliseconds} ms: ${Object.entries(bed.fieldTimings || {}).map(([k, v]) => `${k} ${v}`).join(', ')})`);
        BOOT_PERF.spans.push({ name: 'v2 water beds: carve rings', ms: bed.milliseconds, tiles: bed.carvedTiles });
      }
      span('v2 water: prepare', waterStarted, { prepared: restoreWater });
      if (new URLSearchParams(location.search).has('bakeWater') || new URLSearchParams(location.search).has('waterAudit')) {
        if (CMETA.surroundings?.url && !SURR || CONTINUOUS_OCEAN_ENABLED && !OCEAN_SOURCE) throw new Error('Cannot publish water from degraded course inputs');
        // Stop before renderer/forest work. This also gives the all-course gate
        // a deterministic comparison without competing for the design GPU.
        window.__WATER_BAKE__ = { revision: COURSE_SOURCE_REVISION, identity: await WATER_IDENTITY,
          prepared: restoreWater, load: BOOT_PERF.preparedWaterLoad, spans: BOOT_PERF.spans, levels: M.water.map(w => w.level),
          /* each lake read off its ground, keyed as the map keys it (its raw ring), for the check that
             the two modes stand it alike (tools/check-prepared-water.mjs against the map's shores) */
          reaches: M.water.filter(w => w.reach).map(w => ({ points: w.ring.length, first: w.ring[0], level: w.level,
            outsideWetSquareMetres: w.reach.stats.outsideWetSquareMetres, wets: w.reach.wet.includes(1) })),
          fingerprint: () => WATER_PREPARATION.waterFingerprint(terrainV2),
          bytes: () => WATER_PREPARATION.encodePreparedWater({ identity: window.__WATER_BAKE__.identity, inputs: waterInputs,
            flatWater: terrainV2.flatWater, waterBed: terrainV2.waterBed }) };
        await new Promise(() => {});
      }
    } else if (TERRAIN_PREVIEW.waterBedSummary) {
      /* A FIXED FRONTIER has no ring to find flat water in, and until 2026-09
         had no carve at all: Ribbingsfors' Skagern rendered as pale silt across
         the whole frontier, because the tiles inside its ring are the laser's
         water surface a hand's depth under the sheet, and only beyond the
         frontier did the legacy carve give the lake its depth. Its beds were
         carved as the tiles decoded (loadPublishedGraphTerrainFrontier, from
         the model's rings, re-flooring each lake tile); this only reports it.
         The profile matches the legacy carve so the bed is continuous where
         the frontier hands over to the legacy MID. */
      const bed = TERRAIN_PREVIEW.waterBedSummary;
      console.info(`v2 water beds (frontier): ${bed.hectares} ha carved to ${bed.maximumDepthMetres} m, ` +
        `${bed.carvedSamples} samples in ${bed.carvedTiles} tiles (${bed.rebasedTiles} re-floored), ${bed.shallowCells} shallow cells`);
      BOOT_PERF.spans.push({ name: 'v2 water beds: carve frontier (at decode)', ms: bed.fieldMilliseconds, tiles: bed.carvedTiles });
    }
  }

  if (new URLSearchParams(location.search).has('bakeWater') || new URLSearchParams(location.search).has('waterAudit')) {
    window.__WATER_BAKE__ = { revision: COURSE_SOURCE_REVISION, supported: false };
    await new Promise(() => {});
  }
  const preserveMappedBoundaries = M.infra.preserveMappedBoundaries === true;
  /* The DRAWN shoreline becomes a curve through its own surveyed vertices (see
     curveShore). Deliberately HERE, after the v2 water preparation above and not
     before it: every level was measured at the ring's own surveyed points, and
     the flat-water mask, the carved beds and each course's baked water sidecar
     (matched on a hash of these very rings) all read the RAW polygon. Fitting
     first would have moved none of that for the better and unbound thirteen
     sidecars. What changes is the sheet's outline and its shore distance.
     Left alone: the sea and every ring that was CUT -- a clipped part meets its
     neighbour vertex for vertex along the cut, and a curve there opens a seam. */
  const curveShores = requestedSurfaceEdges(location.search) === 'exact';
  const cutRing = w => w.isSea || w.shoreline || w.artificialCutEdgeCount > 0 || w.surr;
  let shoresCurved = 0;
  for (const w of M.water) {
    if (w.stream || !w.ring) continue;
    w.ring = smoothShore(w.ring, near, 3, 3, 8, { preserveMappedBoundaries });
    if (!curveShores || cutRing(w)) continue;
    const points = w.ring.length;
    w.ring = curveShore(w.ring, near);
    if (w.ring.length !== points) shoresCurved++;
  }
  BOOT_PERF.shoresCurved = shoresCurved;
  /* The silt shallows are traced far coarser than the water is -- 12 points with
     a 64 m median segment and one of 427 m -- and they draw the pale margin
     right where the eye is, just off the island 14th. Same treatment. */
  if (M.surround && M.surround.shallows)
    M.surround.shallows = M.surround.shallows.map(r => {
      const smoothed = smoothShore(r, near, 3, 3, 8, { preserveMappedBoundaries });
      return curveShores ? curveShore(smoothed, near) : smoothed;
    });

  /* THE MOWN EDGES, for the same reason and at a finer step.
     Measured across the six courses, fairway rings run a 10-31 m MEDIAN segment
     and reach 136 m, and a green -- about 20 m across -- carries a 4-7 m median,
     which makes it a twelve-sided polygon. Those are the longest boundaries on a
     hole and the most obviously straight.

     The cost lands in different places and that is what makes this affordable:
     fairway rings are rasterised into the atlas ONCE and are not walked
     per-sample in atlas mode, so densifying them is nearly free. Green and tee
     rings ARE walked per terrain sample (their pads, and the scatter apron), so
     they get a coarser step and fewer passes -- enough to round a polygon, not
     enough to multiply the ring. */
  // Boot and the atlas/v2 compiler apply the same boundary policy. Preserve
  // the live hole identities used by the rest of boot while replacing only
  // their copied surface containers, exactly as the previous in-place pass did.
  const mown = smoothMownEdges({ holes: HOLES, scenery: M.scenery, preserveMappedBoundaries });
  for (let i = 0; i < HOLES.length; i++) Object.assign(HOLES[i], mown.holes[i]);
  Object.assign(M.scenery, mown.scenery);

  /* A ROAD IS A CURVE SURVEYED AS A POLYLINE, AND IT HAS TO BE ONE CURVE. The
     ground paints a road's surface from the atlas, the lane paint is a ribbon
     laid along the line, the rails stand on the railway's bed, a footbridge is
     found where a path meets water -- four readers of one line. Curving the
     atlas's copy alone is why asphalt was first left on its chords (its paint
     would have run beside its own surface on the outside of every bend) and why
     the railway's gravel bed, which WAS curved, no longer sat under its rails.
     So the line itself is curved, once, here, before any of them reads it: the
     same interpolating fit as the mown edges, every surveyed vertex still on it,
     so ways that meet at a shared node still meet, and the two ends fixed. Only
     the core extract -- the surroundings' 443 km of distant road are drawn as
     coarse ribbons and nobody reads their chords. */
  if (curveShores) {
    let linesCurved = 0;
    for (const group of ['roads', 'tracks', 'paths', 'railway']) {
      for (const item of M.infra[group] || []) {
        if (!(item?.line?.length > 2)) continue;
        item.line = fittedTransportLine(item.line);
        linesCurved++;
      }
    }
    BOOT_PERF.linesCurved = linesCurved;
  }
}

const teeSurfaceOwners = teePadSurfaceOwners(HOLES);
for (const h of HOLES) {
  const g = { ring: h.green.ring, bb: ringBBox(h.green.ring), hole: h.n, c: h.green.c };
  GI.add(g, g.bb, 26);
  h._g = g;
  for (const t of h.tees.pads) if (teeSurfaceOwners.has(t)) { const r = { ring: t.ring, bb: ringBBox(t.ring), preserveTerrain: t.preserveTerrain }; TI.add(r, r.bb, 12); }
  for (const b of h.bunkers) { const r = { ring: b.ring, innerRings: b.innerRings, bb: ringBBox(b.ring), c: centroidOf(b.ring) }; BI.add(r, r.bb, 9); b._r = r; }
  for (const r of h.fairway.rings) { const q = { ring: r, bb: ringBBox(r) }; FI.add(q, q.bb, 16); }
}
for (const r of M.scenery.fairways.concat(M.scenery.greens, M.scenery.tees, M.scenery.grass, M.scenery.range)) {
  const q = { ring: r, bb: ringBBox(r), scen: true }; FI.add(q, q.bb, 12);
}
for (const r of M.scenery.bunkers) { const q = { ring: r, bb: ringBBox(r) }; BI.add(q, q.bb, 8); }
/* the owner, for Bro Hof (27 November 2026): no reeds on a bank the photo shows mown, the waters named in the
   ground's scenery module (ground-cover.mjs mownBankWaters, onMownBank in the reed scan; ?mownbanks=0, planted live) */
const MOWN_BANK_ON = new URLSearchParams(location.search).get('mownbanks') !== '0';
const MOWN_BANKS = MOWN_BANK_ON && SCENERY?.mownBanks?.length ? mownBankWaters(M.water, SCENERY.mownBanks, inRingIndexed) : null;
for (const w of M.water) { const q = { ring: w.ring, bb: ringBBox(w.ring), level: w.level, isLake: w.isLake, isSea: w.isSea, vegetatedBank: w.vegetatedBank,
  ...(w.surveyedBreak ? { surveyedBreak: true } : {}), ...(w.innerRings?.length ? { innerRings: w.innerRings } : {}), ...(MOWN_BANKS?.marked.has(w) ? { mownBank: MOWN_BANKS.marked.get(w) } : {}) }; WI.add(q, q.bb, 30); }
for (const [kind, areas] of Object.entries(M.veg)) {
  for (const area of areas) {
    const ring = area.ring ?? area;
    const q = { ring, innerRings: area.innerRings, bb: ringBBox(ring), kind };
    VI.add(q, q.bb, 6);
  }
}
for (const p of M.infra.paths.concat(M.infra.tracks)) {
  const q = { line: p.line, bb: ringBBox(p.line), w: mappedLineHalfWidth(p, p.kind === 'track' ? 1.7 : p.kind === 'service' ? 1.9 : 1.5) };
  PI.add(q, q.bb, Math.max(6, q.w + 2));
}
for (const r of M.infra.roads) {
  /* the class band under a road is its ribbon's width, not double it: a
     wider band showed as a dark margin either side of a pale gravel road */
  const w = mappedLineHalfWidth(r, r.kind === 'trunk' ? 8 : /gravel|compacted|ground|unpaved/.test(r.surface || '') ? 2.4 : 3);
  const q = { line: r.line, bb: ringBBox(r.line), w };
  PI.add(q, q.bb, Math.max(r.kind === 'trunk' ? 12 : 8, w + 2));
}
for (const rw of (M.infra.railway || [])) {
  const q = { line: rw.line, bb: ringBBox(rw.line), w: 4 };
  PI.add(q, q.bb, 8);
}
const II = new Grid();      // building footprints, so nothing grows through a wall
const authoredFacilityView = new URLSearchParams(location.search).get('buildingGeometry') !== 'source';
if (authoredFacilityView) for (const f of SCENERY?.facilityFootprints || []) {
  const q = { ring: f.ring, bb: ringBBox(f.ring) }; II.add(q, q.bb, 3);
}
for (const b of M.infra.buildings) { const q = { ring: b.ring, bb: ringBBox(b.ring) }; II.add(q, q.bb, 10); }
for (const p of (M.infra.parking || [])) { const q = { ring: p.ring, bb: ringBBox(p.ring) }; II.add(q, q.bb, 8); }
for (const f of M.scenery.mappedFeatures || []) { const ring = f.rings?.[0]; if (ring) { const q = { ring, bb: ringBBox(ring) }; II.add(q, q.bb, 1); } }
const LI = new Grid();      // landuse: fields, gardens, industry -- ground tint and scatter policy
for (const l of (M.infra.landuse || [])) { const q = { ring: l.ring, innerRings: l.innerRings, bb: ringBBox(l.ring), kind: l.kind, appearanceSeed: l.appearanceSeed }; LI.add(q, q.bb, 6); }
const SI = new Grid();      // traced surroundings: clear-fells, the machinery yard, the hayfields
if (M.surround) {
  for (const ring of (M.surround.clearfells || [])) { const q = { ring, bb: ringBBox(ring), kind: 'cut' }; SI.add(q, q.bb, 6); }
  if (M.surround.yard) { const q = { ring: M.surround.yard, bb: ringBBox(M.surround.yard), kind: 'yard' }; SI.add(q, q.bb, 6); }
  if (M.surround.hayfields) { const q = { ring: M.surround.hayfields, bb: ringBBox(M.surround.hayfields), kind: 'hay' }; SI.add(q, q.bb, 6); }
}
/* the record's open ground: a ski slope and a jump's landing hill are mown or
   grazed, a pitch is mown, a track's ring encloses its mown infield. Each
   keeps the planter, the far cones and the scatter off it and takes its own
   tint in groundAt and vistaGround. */
if (SURR) {
  for (const p of SURR.pistes) { const q = { ring: p.ring, bb: ringBBox(p.ring), kind: 'piste', sub: p.kind }; SI.add(q, q.bb, 6); SURR_STATS.pistes++; }
  for (const sp of SURR.sports) { const q = { ring: sp.ring, bb: ringBBox(sp.ring), kind: sp.kind === 'pitch' ? 'pitch' : 'track', sub: sp.sport }; SI.add(q, q.bb, 6); SURR_STATS.sports++; }
}
const RES = (M.infra.reserves || []).map(r => ({ ring: r.ring, bb: ringBBox(r.ring) }));
const SHAL = ((M.surround && M.surround.shallows) || []).map(r => ({ ring: r, bb: ringBBox(r) }));
/* A course may declare that one of its holes stands behind an ARMOURED shore --
   dumped stone at the waterline rather than a mown bank. Three things follow and
   the engine asks for all three: the carve stands proud of the water, the
   waterline band is granite grey instead of bleached sand, and boulders pack
   along the ring. The hole is NAMED, not the coordinate written down: its green
   centre is already in the pack, so the module states a fact about the course
   rather than a number about the frame. */
const ARM = (() => {
  const a = SCENERY && SCENERY.armour;
  const g = a && M.holes[a.hole - 1] && M.holes[a.hole - 1].green;
  return g ? { c: g.c, rise: a.rise, paint: a.paint, colour: a.colour } : null;
})();
/* holes the far-vista forest ring must leave open, declared by the course */
const CLEARINGS = (SCENERY && SCENERY.clearings) || [];
/* How this club's clubhouse actually looks. The defaults are Veckefjärden's --
   the old school, cream render under a dark red roof, three storeys of windows --
   because that is the building this code was written from. Every other course
   overrides them from its own photographs; aerial imagery gives a roof but never
   a facade, so these came from pictures taken on the ground. */
const CLUB_LOOK = Object.assign(
  { wall: 0xe7e2d4, roof: 0x9d3f2e, height: 5.4, windowRows: [1.4, 3.5], terrace: true,
    /* a two-tone facade, a gabled roof, a glazed gable end with a balcony: what a
       modern clubhouse (Puttom) is made of, each off unless the course says so */
    lowerWall: null, lowerHeight: 0, gable: false, glazedGable: false, balcony: false },
  (SCENERY && SCENERY.clubhouse) || {});
const HV = (M.infra.power ? M.infra.power.lines : []).filter(l => (l.voltage || 0) >= 100000);
for (const s of M.streams) { const q = { line: s.line, bb: ringBBox(s.line), w: s.w, stream: true }; WI.add(q, q.bb, 14); }

/* --------------------------------------------------------------- terrain
   The elevation model is a 2 m lidar product resampled to 4 m: it knows the hill
   the hole climbs but not the metre-scale shaping a green complex is made of. So
   the ground is the model, and everything a greenkeeper built is added on top. */
/* The clubhouse stands on a levelled bench with a mown lawn running right up to
   its terrace -- the ground photographs show fresh green turf on every side, not
   the scrub slope the raw DEM colouring gave it. One building gets a pad; the
   bbox guard keeps the cost out of the other million terrainH calls. */
const CLUB = (() => {
  const b = (M.infra.buildings || []).find(q =>
    q.amenity === 'clubhouse' || (q.name && /golfklubb|klubbhus/i.test(q.name)));
  if (!b) return null;
  let base = Infinity, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const p of b.ring) {
    base = Math.min(base, demH(p[0], p[1]));
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]);
    z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]);
  }
  const c = centroidOf(b.ring);
  return { ring: b.ring, base: base + 0.22, cx: c[0], cz: c[1],
           bb: { x0: x0 - 36, x1: x1 + 36, z0: z0 - 36, z1: z1 + 36 } };
})();

/* Before the terrain meshes exist this is the legacy analytic sculpt used to
   build them. Once the meshes are installed, terrainH is switched to the shared
   visible-ground sampler below so camera, water, surfaces and objects cannot
   disagree with the terrain that the renderer actually presents. */
let visibleGroundHeightAt = null;
let terrainBoundaryTransition = null;
/* Tee decks are sampled repeatedly while a terrain is built. Keep separate
   caches for the pure GPK1 and preflight-approved v2 height sources so an
   aborted optimized build cannot leak a v2 centroid into the fallback mesh. */
const teeBaseHeights = new WeakMap();
function terrainH(x, z) {
  return visibleGroundHeightAt ? visibleGroundHeightAt(x, z) : legacyTerrainH(x, z);
}
function legacyTerrainH(x, z) {
  // A measured ground opts out of synthetic green shaping, bunker dishes,
  // water bathymetry and noise in the compatibility path as well as in v2.
  if (M.infra.terrainPlacement === 'measured-only') {
    const h = demH(x, z);
    return terrainBoundaryTransition ? terrainBoundaryTransition(x, z, h) : h;
  }
  let h = demH(x, z);

  /* greens: a pad flat enough to putt on, tilted gently back to front, tiered
     where the guide says the green is tiered */
  /* how much prepared pad (green or tee) is present here -- the bunker hollow
     below yields to it, so a greenside bunker cannot pull the putting surface
     down with it */
  let padW = 0;
  for (const g of GI.at(x, z)) {
    const sd = ringSD(x, z, g.ring);
    if (sd > 22) continue;
    const w = 1 - smooth(-1.5, 14, sd);
    if (w <= 0.001) continue;
    padW = Math.max(padW, w);
    const base = demH(g.c[0], g.c[1]);
    const hole = HOLES[g.hole - 1];
    const p = alongLine(hole.line, 0.995);
    const F = [Math.sin(p.b), Math.cos(p.b)];
    const along = (x - g.c[0]) * F[0] + (z - g.c[1]) * F[1];   // + is past the pin
    let pad = base + 0.35 - along * 0.021;                      // back-to-front fall
    if (hole.tiers > 1) pad += Math.tanh(along * 0.26) * 0.42;
    pad += Math.sin(x * 0.115) * Math.cos(z * 0.104) * 0.11;    // borrow
    h = lerp(h, pad, w);
  }
  /* Only inferred decks may alter the terrain; measured mowing extent is not
     evidence that the entire polygon is flat. */
  for (const t of TI.at(x, z)) {
    if (t.preserveTerrain) continue;
    const sd = ringSD(x, z, t.ring);
    if (sd > 9) continue;
    const w = 1 - smooth(-0.5, 6.5, sd);
    if (w <= 0.001) continue;
    padW = Math.max(padW, w);
    let bases = teeBaseHeights.get(t);
    if (!bases) { bases = []; teeBaseHeights.set(t, bases); }
    const source = terrainV2.preflightReady ? 1 : 0;
    if (bases[source] === undefined) {
      const c = centroidOf(t.ring);
      bases[source] = demH(c[0], c[1]);
    }
    h = lerp(h, bases[source] + 0.28, w);
  }
  /* the clubhouse bench: level under the footprint, feathered into its slope */
  if (CLUB && x > CLUB.bb.x0 && x < CLUB.bb.x1 && z > CLUB.bb.z0 && z < CLUB.bb.z1) {
    const sd = ringSD(x, z, CLUB.ring);
    if (sd < 22) h = lerp(h, CLUB.base, 1 - smooth(2.5, 22, sd));
  }
  /* Bunkers: a dished floor and a rolled lip. Both terms are continuous through the
     edge, which the first version was not -- it dropped 0.32 m the instant a sample
     crossed inside and raised 0.34 m just outside, so the rim was a two-thirds-metre
     cliff. On a 4 m grid that tears into the jagged flaps that were showing up round
     every bunker. */
  for (const b of BI.at(x, z)) {
    const sd = bunkerSignedDistance(x, z, b, ringSD);
    if (sd > 9) continue;
    const r = Math.max(4, Math.min(14, (b.bb.x1 - b.bb.x0 + b.bb.z1 - b.bb.z0) * 0.25));
    /* the lip's falloff must be wider than the 4 m grid that carries it: at 1.7 m
       the core mesh, the sand overlay and the collar each sampled a different lip
       and the rim came apart into floating flaps */
    h += 0.30 * Math.exp(-Math.abs(sd) / 3.4);               /* the rolled lip */
    /* The hollow reaches OUTSIDE the sand, and that is a sampling fix, not a
       style choice. A dish that is zero exactly at the ring has to do all of its
       falling within the bunker, and a bunker is often narrower than two cells of
       a 4 m grid -- measured, the mesh was drawing 0.56 m of an intended 1.08 m,
       and eleven of Veckefjärden's 55 came out flatter than 0.25 m. Starting the
       fall a couple of metres out gives the grid something it can actually
       sample, and reads as what it is: sand sitting in a hollow.
       It yields to prepared pad, so a greenside bunker still cannot drag the
       putting surface down -- there, this is exactly the old carve. */
    const outward = 2.5 * (1 - padW);
    h -= 1.25 * smooth(-outward, r * 0.85, -sd);             /* the dish */
  }
  /* streams cut, ponds and the fjord hold their own measured level */
  let shoreDamp = 1;
  for (const w of WI.at(x, z)) {
    if (w.stream) {
      const d = distToLine(x, z, w.line);
      if (d < w.w * 3.4) h -= (0.55 + w.w * 0.16) * (1 - smooth(0, w.w * 3.4, d));
      if (d < w.w * 3.6) shoreDamp = Math.min(shoreDamp, smooth(w.w * 1.6, w.w * 3.6, d));
      continue;
    }
    const sd = ringSD(x, z, w.ring);
    if (sd > 26) continue;
    shoreDamp = Math.min(shoreDamp, smooth(2, 9, sd));
    /* the traced silt shallows: the satellite's wide pale margins are a bed a few
       decimetres down, not the metres the default carve digs */
    let shallow = false;
    if (w.isLake && sd < 0) for (const sr of SHAL) {
      if (x < sr.bb.x0 || x > sr.bb.x1 || z < sr.bb.z0 || z > sr.bb.z1) continue;
      if (ringSD(x, z, sr.ring) < 0) { shallow = true; break; }
    }
    if (shallow) { h = Math.min(h, w.level - 0.28); continue; }
    /* One continuous surface through the waterline: the bed falls away from it going
       in, the bank rises from it going out, and both are exactly the water's own
       level at the edge itself. Two separate branches meeting at a step made every
       shoreline a low cliff, which is a thing the 4 m grid then tore. */
    const bed = lerp(0, w.isLake ? 5.5 : 2.2, smooth(0, w.isLake ? 55 : 18, -sd));
    const bank = lerp(0, 0.9, smooth(0, 15, sd));
    const target = w.level - bed + bank;
    const wgt = 1 - smooth(0, 26, sd);
    h = sd < 0 ? Math.min(h, target) : lerp(h, Math.max(h, target), wgt * 0.75);
    /* an armoured shore is a berm of dumped stone, not a mown bank: proud of the
       waterline and lumpy at boulder scale, fading to nothing past the band so the
       carve stays continuous through its own edge */
    if (ARM && w.isLake && Math.hypot(x - ARM.c[0], z - ARM.c[1]) < ARM.rise) {
      const band = 1 - smooth(2, 5.5, Math.abs(sd));
      if (band > 0) h += (0.12 + fbm(x * 0.11, z * 0.11, 2) * 0.18) * band;
    }
  }

  /* The elevation model is a 2 m product resampled to 4 m, so everything finer than
     that has been averaged away and the ground comes out suspiciously smooth. This
     puts back relief at the scale each surface actually has it: rough is lumpy, a
     fairway is gently rolling, a green is nearly flat with just enough movement to
     borrow on, and woodland is the roughest ground on the property. Adding it
     uniformly would be worse than not adding it -- it is the contrast between a
     smooth green and lumpy rough that makes both read correctly. */
  const cls = microClass(x, z);
  /* damped to zero at the waterline: the fbm was added AFTER the shore carve, and
     around the island 14th it lifted patches of bed back above the fjord's level --
     slivers of land coplanar with the water, reading as a torn mesh */
  if (cls.amp > 0.001) h += fbm(x / cls.len, z / cls.len, 3) * cls.amp * seamFade(x, z) * shoreDamp;
  return terrainBoundaryTransition ? terrainBoundaryTransition(x, z, h) : h;
}

/* Fade the added relief out over the last 90 m of the fine grid so that where the
   coarse mesh shows through, it agrees. */
let SEAM = null;
function seamFade(x, z) {
  if (!SEAM) return 1;
  const d = Math.min(x - SEAM.x0, SEAM.x1 - x, z - SEAM.z0, SEAM.z1 - z);
  return smooth(-30, 90, d);
}

/* how much fine relief a point should have, by what is growing on it */
function microClass(x, z) {
  if (groundAtlas?.contains(x, z)) {
    const s = groundAtlas.sampleAt(x, z).surface;
    if (s === SURFACE.SAND) return { amp: 0.0, len: 20 };
    if (s === SURFACE.GREEN) return { amp: 0.05, len: 26 };
    if (s === SURFACE.TEE) return { amp: 0.03, len: 22 };
    if (s === SURFACE.FAIRWAY) return { amp: 0.26, len: 36 };
    if (s === SURFACE.FRINGE) return { amp: 0.12, len: 30 };
    if (s === SURFACE.SEMI) return { amp: 0.48, len: 32 };
    if (s === SURFACE.FOREST) return { amp: 1.35, len: 23 };
    /* The atlas proves no mown polygon owns this point, so the old green/tee/
       bunker/fairway ring walks are unnecessary. */
    return { amp: 1.05, len: 27 };
  }
  let green = 0, tee = 0, fair = 0, sand = 0, forest = 0;
  for (const g of GI.at(x, z)) { const sd = ringSD(x, z, g.ring); if (sd < 3) green = Math.max(green, 1 - smooth(-2, 3, sd)); }
  for (const t of TI.at(x, z)) { const sd = ringSD(x, z, t.ring); if (sd < 2) tee = Math.max(tee, 1 - smooth(-1, 2, sd)); }
  for (const b of BI.at(x, z)) { const sd = bunkerSignedDistance(x, z, b, ringSD); if (sd < 1) sand = Math.max(sand, 1 - smooth(-1, 1, sd)); }
  for (const f of FI.at(x, z)) { const sd = ringSD(x, z, f.ring); if (sd < 4) fair = Math.max(fair, 1 - smooth(-2, 4, sd)); }
  for (const v of VI.at(x, z)) {
    if (v.kind !== 'forest' && v.kind !== 'wood') continue;
    const sd = polygonSignedDistance(x, z, v, ringSD);
    if (sd < 0) forest = Math.max(forest, 1);
  }
  const mown = Math.max(green, tee, fair);
  /* Wavelengths are chosen against the 4 m grid that carries them: anything under
     about 12 m aliases into noise instead of reading as ground. The blade-scale
     relief is the normal map's job, not the mesh's. */
  if (sand > 0.4) return { amp: 0.0, len: 20 };
  if (green > 0.4) return { amp: 0.05, len: 26 };
  if (tee > 0.4) return { amp: 0.03, len: 22 };
  if (fair > 0.4) return { amp: 0.26, len: 36 };
  const base = forest > 0.5 ? 1.35 : 1.05;
  return { amp: base * (1 - mown * 0.8), len: forest > 0.5 ? 23 : 27 };
}

/* The satellite canopy raster, classified and rasterised at 3 m: 0 unknown, 2 open,
   3 trees. Decoded here, before the ground is coloured, because it has the last word
   in BOTH directions: the planter reads it for where trees stand, and groundAt reads
   it so an OSM forest ring the imagery has thinned to scattered singles does not
   keep a closed-canopy floor. */
let coverAt = () => 0;
/* How much the imagery's word counts here: 1 deep inside the raster, 0 at its
   edge. Beyond the raster only the surveyed rings speak, and a floor that
   changes rule at a straight line draws that line on the ground -- so the
   imagery's thinning and planting fade out over the last 240 m of its box. */
let coverEdgeFade = () => 0;
if (M.cover) {
  const cv = M.cover;
  const cx1 = cv.x0 + cv.nx * cv.cell, cz1 = cv.z0 + cv.nz * cv.cell;
  coverAt = canopySampler(cv);
  coverEdgeFade = (x, z) => smooth(0, 240, Math.min(x - cv.x0, cx1 - x, z - cv.z0, cz1 - z));
}
/* ... and beyond that raster's box the orthophoto record continues the same
   verdict at 12 m -- trees or open -- so the planter and the floor no longer
   change rule along the raster's straight edge; the imagery's authority now
   fades only at the RECORD's edge, 6 km out. Inside the fine box the fine
   raster keeps the last word (it answers 0 only where it has no answer). */
if (LANDCOVER_REC) {
  const fine = coverAt, lb = landAt.bounds;
  const coarse = (x, z) => { const c = landAt(x, z); return isTreeClass(c) ? 3 : c === LANDCOVER.UNKNOWN ? 0 : 2; };
  coverAt = (x, z) => fine(x, z) || coarse(x, z);
  coverEdgeFade = (x, z) => smooth(0, 240, Math.min(x - lb.x0, lb.x1 - x, z - lb.z0, lb.z1 - z));
}

/* The analytic classifier remains the oracle. Once the runtime atlas exists,
   high-volume consumers use its O(1) lookup inside CORE and fall back to the
   oracle outside it. */
let groundAtlas = null;
/* the indexed queries return what ringSD and distToLine return, without
   walking every edge of a 378-vertex forest ring for every point (ring-index.mjs) */
const classifyAnalytic = createClassifier({ GI, TI, BI, FI, PI, VI, HOLES, ringSD, distToLine, smooth });
const approaches = (M.scenery.mappedFeatures || []).filter(f => f.kind === 'mown_approach');
const classify = (x, z) => {
  if (!groundAtlas?.contains(x, z)) {
    const c = classifyAnalytic(x, z);
    const mownApproach = approaches.some(f => ringSD(x, z, f.rings[0], 0) <= 0 &&
      !f.rings.slice(1).some(r => ringSD(x, z, r, 0) <= 0));
    if (mownApproach) {
      c.fair = Math.max(c.fair, 0.35); // same semi-rough weight as the atlas
      c.forest = 0;
    }
    if (!mownApproach && SCENERY?.canopyFloor && coverAt(x, z) === 3) {
      c.forest = Math.max(c.forest, 1 - Math.max(c.green, c.fringe, c.tee, c.fair, c.sand, c.path, c.wet));
    }
    return c;
  }
  const c = groundAtlas.classifyAt(x, z);
  /* THE APRON, and it is what keeps things off the mown ground.
     Every scatter loop -- trees, bushes, tufts, stones -- rejects a candidate
     whose `fair` is over about 0.05, and the analytic classifier supplied that
     by fading a fairway apron to 13 m around a green and 7 m around a tee. The
     atlas cannot: its SDF measures the distance to the ADJACENT class, and a
     green is ringed by its collar, so out in the rough it reads FRINGE and knows
     nothing about the green behind it. Losing the apron let trees stand at the
     very edge of a green -- and on the island 14th, where the green IS the
     island, that put one on the putting surface.
     Read from the rings themselves, which is exact. Only greens and tees walk
     rings here; fairways, bunkers, paths and forest all still come from the
     atlas, so this is a small fraction of the work the old classifier did. */
  /* ... and kept apart as `apron` too, because the tint raster wants the apron
     WITHOUT the class it surrounds -- see groundAt's `surfacesOwned`. */
  let apron = 0;
  for (const g of GI.at(x, z)) {
    const sd = ringSD(x, z, g.ring);
    if (sd < 13) apron = Math.max(apron, (1 - smooth(3, 13, sd)) * 0.85);
  }
  for (const t of TI.at(x, z)) {
    const sd = ringSD(x, z, t.ring);
    if (sd < 7) apron = Math.max(apron, (1 - smooth(1, 7, sd)) * 0.7);
  }
  c.apron = apron;
  c.fair = Math.max(c.fair, apron);
  return c;
};

/* --------------------------------------------------------------- palette
   Vertex colours go into a raw Float32Array, which r185 reads as linear working
   space, so they are converted here. Material colours must NOT get the same
   treatment -- Color(hex) is converted by three itself and doing it twice
   darkens by about 2.8x. */
const s2l = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
const L = hex => [s2l(((hex >> 16) & 255) / 255), s2l(((hex >> 8) & 255) / 255), s2l((hex & 255) / 255)];
/* Authored as the colours grass actually is in daylight rather than the colours grass
   looks like in a photograph of a dark screen. A fairway is a yellow-green, not a
   forest green; the rough is the leaf-green of full summer, with only a restrained
   dry fescue variation; and a green is bluer and
   deeper than the fairway around it. Those three relationships are most of what makes
   mown ground read as mown ground from 200 m away. */
/* nudged against the club's July aerial: the mown surfaces run brighter and
   greener than the first authoring -- a fresh-cut vividness, not a repaint */
const C = {
  rough:  L(0x6f9348), fescue: L(0x82924f), semi:  L(0x659b42),
  fair:   L(0x60a03e), green:  L(0x489a4c), fringe:L(0x649540),
  tee:    L(0x5c9d42), sand:   L(0xd6c396), path:  L(0x757168),
  /* the forest floor was 0x334423 -- against fog-lit turf it rendered near-black,
     and whole hillsides read as burnt ground; this is bilberry-and-litter brown,
     with the deepest shade kept for ground the satellite says is closed canopy */
  /* ... and 0x46512e, measured from above with the trees hidden, was still a
     dark burnt olive: the floor reads dark in life because it stands in the
     crowns' shade, not because it is painted dark. Moss and bilberry, so the
     shadows do the darkening and the edge against mown turf stops shouting. */
  /* ... and 0x5c6b3c, at the same luminance, was OLIVE: red at 86% of green,
     which under the golden preset's warm sun and beige fog read as brown
     ground between every crown from any camera above the trees -- and the
     ground between the crowns is most of what a top-down view sees. Moss and
     bilberry are green; this keeps the measured luminance (98 against 100)
     and moves red down to 77% of green, where the rough's own ratio sits. */
  heath:  L(0x6d8142), forest: L(0x526b3b), shore: L(0xb2a37e), waste: L(0xb8a585),
  /* what a stand reads as from a kilometre off, where the cones stand one to a
     30 m cell and the ground between them is most of what the eye sees: the
     crowns' green, not the floor's brown -- spruce/pine dark, birch lighter */
  canopy: L(0x3f6236), canopyLight: L(0x628a44),
  wet:    L(0x6a7046), rock:   L(0x736e63),
  /* the surroundings: crop tones for the west-shore fields, slash for the
     clear-fells, hard gravel for the machinery yard, hay for the Ås meadows */
  cropA:  L(0xb59a4e), cropB: L(0x7a8f4a), cropC: L(0xa08b62),
  slash:  L(0x8a7a55), hard:  L(0x8a857b), gravel: L(0x77746e), hay:   L(0x9aa159), lawn: L(0x5f8a3f),
  aspT:   L(0x55565a), aspL:  L(0x5d5e60), soil:  L(0x6e6046), ballast: L(0x7a7570),
  riprap: L(0xa39e94),
  /* the record's tracks: a trotting oval is rolled stone dust, an athletics track is red tartan */
  trackClay: L(0x9c8a72), trackRed: L(0x9a4f3f),
};
// One linear pigment palette feeds the classifier, tint rasters and every
// ground ring. The painted material uses it once, without squaring the RGB.
Object.assign(C, Object.fromEntries(
  Object.entries(paintedGroundPalette(location.search)).map(([key, hex]) => [key, L(hex)])));
// A reviewed ground's mineral pigments override the shared painted palette. The shared art
// palette must not turn photographed grey stone into pale blue patches.
if (SCENERY?.groundAppearance?.palette) Object.assign(C, Object.fromEntries(
  Object.entries(SCENERY.groundAppearance.palette).map(([key, hex]) => [key, L(hex)])));
const ROCK_FROM_SLOPE = SCENERY?.groundAppearance?.rockFromSlope !== false;

/* how each surface is shaded: detail scale, bump strength, gloss, mow anisotropy */
const SHADE = {
  [S_ROUGH]: [0.62, 1.25, 0.06, 0], [S_SEMI]: [1.15, 0.62, 0.17, 0.5],
  /* the mow hierarchy runs fairway > tee > green: a green's rings are the tightest
     cut on the course and the QUIETEST -- at 1.75 the signature 14th read as a
     bullseye that out-shouted its own fairway */
  [S_FAIR]: [1.55, 0.44, 0.28, 1.15], [S_GREEN]: [2.85, 0.13, 0.54, 0.9],
  [S_FRINGE]: [2.0, 0.30, 0.34, 0.9], [S_TEE]: [2.2, 0.22, 0.40, 1.3],
  [S_SAND]: [2.3, 0.58, 0.14, 0], [S_PATH]: [3.2, 0.34, 0.18, 0],
  [S_HEATH]: [0.85, 1.05, 0.09, 0], [S_FOREST]: [0.55, 1.35, 0.05, 0],
  [S_SHORE]: [1.6, 0.75, 0.22, 0],
  [SURFACE.WETLAND]: [0.72, 0.92, 0.10, 0], [SURFACE.ROCK]: [1.8, 0.48, 0.16, 0],
  [SURFACE.ASPHALT]: [3.4, 0.18, 0.34, 0], [SURFACE.GRAVEL]: [2.6, 0.46, 0.12, 0],
  [SURFACE.DIRT]: [1.9, 0.55, 0.08, 0], [SURFACE.MUD]: [1.2, 0.38, 0.30, 0],
  [SURFACE.WASTE]: [2.0, 0.55, 0.12, 0],
};

/* the colour and the four shading channels at a point */
/* How OPEN the canopy is round a point: the share of the cover raster's cells in a
   15 m box that read open ground. The floor tint used to take ONE 3 m cell's
   verdict, and the tint raster samples this function every 6 m, so a binary mask
   point-sampled at twice its own pitch came out as salt-and-pepper blocks 6-18 m
   across inside every forest ring (neighbouring tint cells 12.5 luma apart at
   the 90th percentile; 6.9 read as a fraction). A forest floor is as closed as
   the stand over it, not as the one cell the sample fell in. */
/* how much darker the primary rough stands than the outfield, as display luminance */
const PRIMARY_ROUGH_SHADE = 0.12;
const CUT_TONE_STRENGTH = requestedCutTone(location.search);
const MOWING = requestedMowing(location.search);

function canopyOpenFraction(x, z) {
  let open = 0, known = 0;
  for (let dz = -6; dz <= 6; dz += 3) for (let dx = -6; dx <= 6; dx += 3) {
    const v = coverAt(x + dx, z + dz);
    if (!v) continue;
    known++; if (v === 2) open++;
  }
  return known ? open / known : 0;
}

/* The crop tone of a field, read off the orthophoto record as a BLEND of the four
   12 m verdicts round the point. Read from the nearest cell alone it drew hard
   12 m squares across any field the record saw as a patchwork -- ochre beside
   green, 12.7 luma apart at the median, up to 84 in one channel -- and at Angso a
   farmland ring lies across the 2nd and 3rd holes, which is the squares the
   owner photographed from above. The record chooses only which crop: no verdict
   refuses a mapped field (engine/field-ground.mjs), so a cell it reads as trees
   is a dense green crop, as vistaGround reads it for the far ground. `share` is
   how much of the point takes a crop at all, which is all of it but under
   ?fields=before, where a cell read as trees refused it and the ground stayed rough. */
function cropToneAt(x, z, k) {
  const toneOf = lc => {
    const key = cropToneKey(lc, k, { before: FIELDS_BEFORE });
    return key ? C[key] : null;
  };
  const cell = landAt.cell, lb = landAt.bounds;
  if (!cell || !lb) return { tone: toneOf(landAt(x, z)) ?? C.cropB, share: 1 };
  const u = (x - lb.x0) / cell - 0.5, v = (z - lb.z0) / cell - 0.5;
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const tone = [0, 0, 0];
  let share = 0;
  for (const [di, dj, w] of [[0, 0, (1 - fu) * (1 - fv)], [1, 0, fu * (1 - fv)], [0, 1, (1 - fu) * fv], [1, 1, fu * fv]]) {
    const lc = landAt(lb.x0 + (i + di + 0.5) * cell, lb.z0 + (j + dj + 0.5) * cell);
    const t = toneOf(lc);
    if (!t) continue;
    tone[0] += t[0] * w; tone[1] += t[1] * w; tone[2] += t[2] * w; share += w;
  }
  return share > 1e-6 ? { tone: tone.map(v2 => v2 / share), share } : { tone: C.cropB, share: 0 };
}

/* `surfacesOwned`: the caller's colour will only ever be SHOWN under the classes
   the ground material does not own -- rough, forest floor, heath, wetland, shore
   -- because greens, collars, fairways, semi and tees are drawn per fragment from
   the atlas's exact fields. The tint raster is that caller, and it samples this
   function every 6 m: a cell whose centre fell on a fairway carried fairway
   green into the rough beside it (15% of rough fragments within 12 m of a mown
   class carried over 5% of its tone, reaching six metres; neighbouring cells 21
   luma apart at the 90th percentile and up to 95 in one channel), as a blocky
   halo at the raster's pitch round every mown shape. So an owned sample leaves
   the class-derived mown tones out and keeps the APRON -- the soft fairway-toned
   ground that runs 13 m out from a green and 7 m from a tee, which is continuous
   through the shape and belongs to the rough it fades into. Outside the atlas
   nothing else paints mown tone, and the whole function stands. */
function groundAt(x, z, h, { surfacesOwned = false } = {}) {
  const c = classify(x, z);
  const owned = surfacesOwned && c.apron !== undefined;
  let col, sid;
  const n1 = fbm(x * 0.021, z * 0.021, 2), n2 = fbm(x * 0.11, z * 0.11, 2);

  /* base: heath on the sandy flats, fescue on the slopes, forest floor in the trees */
  /* Three grasses rather than one. This is heathland: fescue that has gone to straw
     on the sandy rises, coarser green rough in the hollows where it holds water, and
     bracken between them. Sampling that at three different wavelengths is what keeps
     a hundred hectares of rough from reading as one flat colour, which was what made
     the ground look painted rather than grown. */
  const n3 = fbm(x * 0.0052 + 40, z * 0.0052 - 17, 2);
  /* Steep ground is not mown, not grazed and mostly not grass: it is scrub and
     exposed till. Without this the whole ridge behind the 14th comes out as one
     enormous pale dune, which is the most obvious thing wrong with a heightfield
     that has been coloured by rule rather than by what grows on it. */
  const sl = Math.hypot(demH(x + 6, z) - demH(x - 6, z), demH(x, z + 6) - demH(x, z - 6)) / 12;
  /* ...but a carved bank inside the playing corridor is mown grass, however steep:
     the 16th tee's first sightline crossed a bank this recolour painted as raw till,
     and greens sit against faces steeper than the scrub threshold */
  const inPlay = (1 - smooth(16, 30, c.dLine)) * (1 - c.forest);
  const steep = smooth(0.30, 0.78, sl) * (1 - inPlay * 0.8);
  const heath = smooth(0.05, 0.55, n1 * 0.65 + n3 * 0.5) * (1 - c.forest) * (1 - steep * 0.85);
  const damp = smooth(0.30, -0.35, n1 * 0.5 + n3 * 0.75) * (1 - c.forest);
  col = C.rough.map((v, i) => lerp(v, C.fescue[i], smooth(-0.45, 0.55, n2 * 0.5 + n3 * 0.6) * 0.75));
  col = col.map((v, i) => lerp(v, C.heath[i], heath * 0.62));
  col = col.map((v, i) => lerp(v, C.semi[i], damp * 0.38));
  /* Åsberget shows its granite: the club's aerials have bare grey crag faces on the
     steep ground, so rock breaks through harder and paler than the first guess */
  col = col.map((v, i) => lerp(v, lerp(C.forest[i], C.rock[i], ROCK_FROM_SLOPE ? smooth(0.45, 0.85, sl) : 0), steep * 0.75));
  sid = heath > 0.55 ? S_HEATH : S_ROUGH;
  /* THE ROUGH YOU PLAY FROM IS NOT THE ROUGH ON THE HILL. The reference renders
     get their fairway-to-rough step (0.70-0.73) from a DARKER rough, not from a
     brighter fairway -- but rough is the class that runs to the horizon, and
     darkening it darkens the world. On a real course they are two different
     things anyway: the primary rough beside the mown ground is fed, watered and
     dense, and stands darker than the thin pale grass of the outfield. So the
     band is drawn where it is: full within 45 m of a hole's line, gone by 80,
     never under trees, a 35 m ramp that no raster can turn into a step. It is a
     DISPLAY ratio, taken to the linear palette by the look's own exponent (see
     material.js CUT_TONE), and ?cuts= scales it with the rest. */
  const primaryRough = (1 - smooth(45, 80, c.dLine)) * (1 - c.forest) * (1 - steep);
  if (primaryRough > 0.01 && CUT_TONE_STRENGTH > 0) {
    const k = Math.pow(1 - PRIMARY_ROUGH_SHADE * CUT_TONE_STRENGTH * primaryRough, 2.2);
    col = col.map(v => v * k);
  }
  if (c.forest > 0.02) {
    /* the satellite has the last word: where it reads open inside an OSM forest
       ring the ground is litter and heath under scattered singles, not the
       closed-canopy floor -- this is what un-scorches the thinned hillsides */
    const closed = 1 - 0.58 * coverEdgeFade(x, z) * canopyOpenFraction(x, z);
    /* three quarters of the way to the floor colour, so the ground under the
       trees keeps a quarter of the rough it grows out of */
    col = col.map((v, i) => lerp(v, C.forest[i], c.forest * 0.75 * closed));
    if (closed === 1 || c.forest * closed > 0.35) sid = S_FOREST;
  }
  if (c.wet > 0.02) { col = col.map((v, i) => lerp(v, C.wet[i], c.wet * 0.7)); }

  /* the surroundings' own ground: fields hashed to a crop tone each, garden lawns,
     industry hardstanding, the traced clear-fells and yard, the Ås hay meadows */
  /* A RULE'S EDGE MUST BE A RAMP THE RASTER CAN CARRY. These rings were an
     inside-or-outside test, and this function is sampled every 6 m by the tint
     raster: a hard edge sampled at 6 m is a staircase with 6-12 m steps, which
     is what a field boundary drew across the ground from above (Angso, where a
     farmland ring lies over the 2nd and 3rd holes: worst-phase weight error
     0.69 at the edge, against 0.01 for the ramps this function already has).
     Two cells wide -- six metres either side of the line, which is also the
     spatial index's own margin, and about what a field margin is on the ground. */
  const EDGE = 6;
  const coverOf = ring => 1 - smooth(-EDGE, EDGE, ringSD(x, z, ring, EDGE + 2));
  for (const q of LI.at(x, z)) {
    const cover = 1 - smooth(-EDGE, EDGE, polygonSignedDistance(x, z, q, ringSD, EDGE + 2));
    if (cover <= 0) continue;
    if (isFieldKind(q.kind)) {
      const k = (q.appearanceSeed ?? hash2(Math.round(q.bb.x0 * 0.13), Math.round(q.bb.z0 * 0.13)));
      /* the orthophoto says whether this field stood green or pale; the hash
         only decides where the record is silent, so near and far agree. Where a
         hole is played over the field the ground is the course's rough, over the
         line Lätt 3D strokes in rough (engine/field-ground.mjs). */
      const crop = cropToneAt(x, z, k);
      const field = crop.share * fieldCropWeight(cover, c.dLine, { before: FIELDS_BEFORE });
      col = col.map((v, i) => lerp(v, crop.tone[i], 0.72 * field));
      if (field > 0.5) sid = S_SEMI;
    } else if (q.kind === 'meadow' || q.kind === 'grass') {
      col = col.map((v, i) => lerp(v, C.hay[i], 0.6 * cover)); if (cover > 0.5) sid = S_SEMI;
    } else if (q.kind === 'residential' || q.kind === 'allotments') {
      col = col.map((v, i) => lerp(v, C.lawn[i], 0.4 * cover));
    } else if (q.kind === 'industrial' || q.kind === 'commercial') {
      col = col.map((v, i) => lerp(v, C.hard[i], 0.35 * cover));
    }
  }
  for (const q of SI.at(x, z)) {
    const cover = coverOf(q.ring);
    if (cover <= 0) continue;
    const solid = cover > 0.5;
    if (q.kind === 'cut') { col = col.map((v, i) => lerp(v, C.slash[i], 0.7 * cover)); if (solid) sid = S_HEATH; }
    else if (q.kind === 'yard') { col = col.map((v, i) => lerp(v, C.gravel[i], 0.85 * cover)); if (solid) sid = SURFACE.GRAVEL; }
    else if (q.kind === 'hay') { col = col.map((v, i) => lerp(v, C.hay[i], 0.6 * cover)); if (solid) sid = S_SEMI; }
    else if (q.kind === 'piste') { col = col.map((v, i) => lerp(v, C.fescue[i], 0.75 * cover)); if (solid) sid = S_SEMI; }
    else if (q.kind === 'pitch' || q.kind === 'track') { col = col.map((v, i) => lerp(v, C.fair[i], 0.8 * cover)); if (solid) sid = S_SEMI; }
  }
  /* the clubhouse lawn: every ground photograph shows fresh mown green running
     right up to the terrace -- the apron overrides the scrub-and-till colouring
     the slope rules would otherwise paint around the building */
  if (CLUB && x > CLUB.bb.x0 && x < CLUB.bb.x1 && z > CLUB.bb.z0 && z < CLUB.bb.z1) {
    const sd = ringSD(x, z, CLUB.ring);
    if (sd < 34) {
      const w = 1 - smooth(8, 34, sd);
      col = col.map((v, i) => lerp(v, C.lawn[i], w * 0.9));
      if (w > 0.45) sid = S_SEMI;
    }
  }

  /* semi-rough: a band of first cut hugging the mown ground */
  const semi = clampf((1 - smooth(4, 16, c.dLine - 22)) * 0.6, 0, 0.6) * (1 - c.forest);
  if (semi > 0.02) { col = col.map((v, i) => lerp(v, C.semi[i], semi)); if (semi > 0.35) sid = S_SEMI; }

  /* an owned sample: the apron only, and none of the classes the material draws */
  const fair = owned ? c.apron : c.fair;
  if (fair > 0.02) {
    col = col.map((v, i) => lerp(v, C.fair[i], fair));
    if (!owned && fair > 0.5) sid = S_FAIR;
  }
  if (!owned) {
    if (c.fringe > 0.02) { col = col.map((v, i) => lerp(v, C.fringe[i], c.fringe)); if (c.fringe > 0.5) sid = S_FRINGE; }
    if (c.tee > 0.02) { col = col.map((v, i) => lerp(v, C.tee[i], c.tee)); if (c.tee > 0.5) sid = S_TEE; }
    if (c.green > 0.02) {
      col = col.map((v, i) => lerp(v, C.green[i], c.green));
      if (c.green > 0.5) sid = S_GREEN;
    }
  }
  /* NO sand paint on the terrain mesh: a sand-coloured vertex bleeds a 4 m halo
     into the surrounding grass however tight the classify window is, and every
     bunker wore a pale diamond. The overlay mesh draws all the sand -- extended
     past the ring so it tucks over the seam -- and the ground beneath keeps its
     turf, the way a cut bunker actually meets its bank. c.sand still guards the
     scatter and the planter. */

  /* The waterline: wet sand, then bleached shore. Gated on the horizontal distance
     to the ring as well as the height, because the shore carve keeps the ground
     within a metre of the water level for fifteen metres out -- height alone painted
     the whole island 14th as a mud beach. */
  let lvl = null, sdW = 1e9;
  for (const w of WI.at(x, z)) {
    // The reviewed Johannesberg margins are turf/reeds. Low elevation alone
    // is not evidence of an exposed sand beach around every pond.
    if (w.stream || w.vegetatedBank) continue;
    /* exact to 30 m: the level test reads 30 and the band below saturates by 11 */
    const sd = ringSD(x, z, w.ring, 30);
    if (sd < 30 && (lvl === null || w.level > lvl)) lvl = w.level;
    if (sd < sdW) sdW = sd;
  }
  /* an armoured shoreline is granite, not sand: pale stone barely darkened by
     the wet, wearing the path surface's harder, tighter specular */
  const rip = !!ARM && lvl !== null && Math.hypot(x - ARM.c[0], z - ARM.c[1]) < ARM.paint;
  /* THE BANK UNDER THE COLLAR IS STONE, NOT TURF, and it has to be painted that
     way up the whole face the rock covers. Gated at 0.6 m above the level it
     stopped a hand's breadth above the water, so the render showed a band of
     boulders, then a strip of GREEN GRASS, then the water -- rock cannot sit on
     a lawn and reach the lake. The armoured shore therefore paints to 2.2 m up
     the bank and 9 m out; everywhere else keeps the tight sand band it had, and
     a course with no `armour` never enters this at all. */
  const bandTop = rip ? 0.95 : 0.6, bandOut = rip ? 6 : 7;
  if (lvl !== null && c.green < 0.4 && sdW < bandOut) {
    const above = h - lvl;
    if (above < bandTop) {
      /* the band's edge wanders with noise: a waterline drawn at one exact
         distance renders as a hard stair-step on the 4 m grid, and a real
         shore is never a drawn line */
      const wn = fbm(x * 0.16, z * 0.16, 2) * 1.8;
      const wet = (1 - smooth(-0.15, bandTop, above))
                * (1 - smooth((rip ? 3.5 : 1.5) + wn, (rip ? 8.5 : 4.8) + wn, sdW));
      const sc = rip ? C.riprap : C.shore;
      col = col.map((v, i) => lerp(v, sc[i] * (1 - wet * (rip ? 0.15 : 0.38)), wet * (rip ? 0.95 : 0.85)));
      if (wet > 0.45) sid = rip ? S_PATH : S_SHORE;
    }
  }
  const sh = SHADE[sid];
  return { col, sid, det: sh[0], bmp: sh[1], gls: sh[2], str: sh[3] * (1 - c.forest),
           mow: c.dLine, mowK: sid === S_FAIR ? 0.95 : sid === S_SEMI ? 1.05 : 0 };
}

/* ------------------------------------------------------------- scene setup */
span('model prep after terrain data (pads, water levels, shores, grids)', MODEL_PREP_STARTED);
await tick('startar renderaren', 0.10);
/* Choose quality before allocating shadows and instances. The URL always wins;
   otherwise a previous slow visit and genuinely constrained devices start light
   instead of spending ten seconds proving they needed to. */
const qualityParam = new URLSearchParams(location.search).get('q');
/* Explicit harness control: deterministic clocks alone must not imply a
   performance policy, and a slow capture must not silently change resolution. */
const QUALITY_LOCK = new URLSearchParams(location.search).get('qualitylock') === '1';
let rememberedQuality = null;
/* ...but NOT under ?det=1. Instance counts change with quality, so a scene that
   sniffs the device is a scene that differs between machines -- and det=1 exists
   to make two boots produce the same pixels. A four-core CI box would otherwise
   capture goldens no eight-core machine could ever reproduce, and the diff would
   read as a rendering regression. Under det the URL's own ?q= is the only voice. */
if (!DET) { try { rememberedQuality = localStorage.getItem('banvy-quality'); } catch {} }
const constrainedDevice = !DET
  && ((navigator.deviceMemory && navigator.deviceMemory <= 4)
   || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4));
/* A phone is performance mode by default. The memory/core sniff above never
   catches a flagship phone (8 cores, capped or absent deviceMemory), so detect
   the FORM instead, by capability and never by user agent: the primary pointer
   is coarse with no hover (a touch-first device) and the screen's short side is
   phone-sized -- the same 768 px breakpoint the mobile HUD sheets use. An
   explicit ?q= still always wins, and det=1 stays device-blind so goldens do
   not depend on the machine that captured them. */
const phoneDevice = !DET
  && window.matchMedia('(pointer: coarse) and (hover: none)').matches
  && Math.min(window.screen?.width ?? Infinity, window.screen?.height ?? Infinity) <= 768;
const LOWQ = qualityParam === 'lo'
  || (qualityParam !== 'hi' && (rememberedQuality === 'lo' || constrainedDevice || phoneDevice));
const TINT_VARIANT = `painted-${LOWQ ? 'lo' : 'hi'}`;
const TINT_IDENTITY = V2_SELECTION.graph ? groundTintIdentity({ meta: CMETA,
  groundSha256: V2_SELECTION.graph.course.groundManifest.sha256, painted: true, lowQuality: LOWQ,
  revision: COURSE_SOURCE_REVISION }) : Promise.resolve(null);
// A declared sidecar identity does not prove that its runtime decoder succeeded.
// Degraded inputs must retain their normal fallback color calculation too.
const TINT_INPUTS_READY = (!CMETA.landcover?.url || !!LANDCOVER_REC)
  && (!CMETA.mownSurface?.url || !!MOWN_REC) && (!CMETA.surroundings?.url || !!SURR)
  && (!CONTINUOUS_OCEAN_ENABLED || !!OCEAN_SOURCE);
// Vite's define is a build revision. HMR can change runtime code without
// re-evaluating the config, so development keeps the live calculation.
const PREPARED_TINT_LOADING = TINT_INPUTS_READY && !import.meta.env.DEV && preparedTintAllowed(location.search) && CMETA.preparedTint?.[TINT_VARIANT]
  ? TINT_IDENTITY.then(identity => loadPreparedGroundTint({ reference: CMETA.preparedTint[TINT_VARIANT], identity,
    cache: V2_SELECTION.chunkSource?.cache,
    baseUrl: new URL(import.meta.env.BASE_URL, location.href).href })) : Promise.resolve(null);
/* The far vista's prepared planting (engine/prepared-vista.mjs) downloads now;
   its identity and run-time inputs are compared where the vista is planted. */
const BAKE_VISTA = new URLSearchParams(location.search).get('bakeVista') === '1';
/* the far vista's bake record, published with the scatter's after the ground cover */
let VISTA_BAKE_DATA = null;
const PREPARED_SCATTER_LOADING = !import.meta.env.DEV && V2_SELECTION.graph && preparedScatterAllowed(location.search)
  && CMETA.preparedScatter?.[scatterVariant(LOWQ)]
  ? loadPreparedScatter({ reference: CMETA.preparedScatter[scatterVariant(LOWQ)], cache: V2_SELECTION.chunkSource?.cache,
    baseUrl: new URL(import.meta.env.BASE_URL, location.href).href }) : Promise.resolve(null);
const PREPARED_VISTA_LOADING = !import.meta.env.DEV && V2_SELECTION.graph && preparedVistaAllowed(location.search)
  && CMETA.preparedVista?.[vistaVariant(LOWQ)]
  ? loadPreparedVista({ reference: CMETA.preparedVista[vistaVariant(LOWQ)], cache: V2_SELECTION.chunkSource?.cache,
    baseUrl: new URL(import.meta.env.BASE_URL, location.href).href }) : Promise.resolve(null);
/* LOWQ for NO reason but a remembered verdict. That verdict is written after
   ten slow seconds, and a machine is slow for reasons that are not the
   machine: another tab on the GPU, a capture harness, a driver waking up.
   It was also PERMANENT -- the measurement that could overturn it is gated
   on !LOWQ, so it never ran again, nothing in the UI said why the picture
   was soft, and the only cure was clearing localStorage by hand. (Reported
   as the colours being flat until ?q=hi was typed: same verdict, since LOWQ
   drops the pixel ratio and coarsens every instance count.) Such a visit
   re-measures below and clears the flag when the frame rate is fine. A
   phone, a genuinely small device and an explicit ?q=lo are NOT this case:
   they are facts about the visit, not a guess left behind by an old one. */
const REMEMBERED_LOWQ_ONLY = LOWQ && qualityParam !== 'lo' && rememberedQuality === 'lo'
  && !constrainedDevice && !phoneDevice;
/* Opt-in v2 material pilot. Low quality builds only the coarse relief band. */
const SURFACE_RELIEF = GRAPHICS_POLISH && new URLSearchParams(location.search).get('surfaceRelief') === '1'
  ? (LOWQ ? 'low' : 'high') : 'off';
/* runtime quality drop (auto-detected weak GPU) and motion preference */
let lowfx = false;
let autoQualityDone = (LOWQ && !REMEMBERED_LOWQ_ONLY) || QUALITY_LOCK;   /* no pending verdict in a fixed-quality visit */
const RMOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const cameraMotionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
/* skyltar: 0 off, 1 hole numbers, 2 numbers + faciliteter. skyMax is 1 on a course
   whose facilities are not in the data, so the cycle never promises an empty layer. */
let skyState = 2, skyMax = 2, skyHidden = false;
const rendererResult = await (RENDERER_LOADING || beginRenderer());
if (rendererResult.error) throw rendererResult.error;
const renderer = rendererResult.renderer;
/* the WebGL2 fallback's parallel compile: a pipeline destroyed while it compiles
   no longer hangs the opening scene (engine/webgl-compile-guard.mjs) */
guardParallelCompile(renderer.backend);
const renderResolution = createRenderResolution({ renderer, lowQuality: LOWQ,
  adaptive: GRAPHICS_POLISH && !DET && !QUALITY_LOCK,
  requested: requestedRenderResolution(location.search),
  width: innerWidth, height: innerHeight, devicePixelRatio });
/* ACES with half a step of dither before the 8-bit output (engine/output-dither.mjs):
   the painted sky, haze and water banded without it. ?dither=0 is the before. */
if (new URLSearchParams(location.search).get('dither') === '0') renderer.toneMapping = THREE.ACESFilmicToneMapping;
/* ?tonecurve=filmic: the hue-keeping curve instead of ACES, an A/B (engine/output-dither.mjs) */
else installOutputDither(renderer, { curve: new URLSearchParams(location.search).get('tonecurve') === 'filmic' ? 'filmic' : 'aces' });
renderer.toneMappingExposure = 1.20;
renderer.shadowMap.enabled = true;
/* PCFShadowMap, not PCFSoftShadowMap: r186 removed PCFSoftShadowMap from the
   WebGPU renderer and made PCFShadowMap the soft one on both backends, so this
   is the same picture under the name that survives. The WebGL2 fallback takes
   it too -- keeping the two backends on one shadow type is what makes a
   page-vs-app or backend-vs-backend capture comparable at all. */
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const IS_GPU = renderer.backend?.isWebGPUBackend === true;
/* the sign every depth nudge takes: toward the camera is negative in the classic
   buffer and positive in the reversed one, and three passes polygonOffset through unchanged */
const DEPTH_SIGN = renderer.reversedDepthBuffer === true ? 1 : -1;
/* Allocated lazily by the CI/readback hook only. Normal visits, including the
   opt-in preview, must not pay for a second full-size color target. */
let captureReadbackTarget = null;
let captureRenderLocked = false;

const scene = new THREE.Scene();
/* The shadow pass sets its shared material as the override before it renders
   the scene; give it an alphaTest that does not churn the casters' cache keys
   (engine/steady-shadow-alpha.mjs). ?shadowalpha=0 is the before. */
if (new URLSearchParams(location.search).get('shadowalpha') !== '0') {
  scene.onBeforeRender = () => { if (scene.overrideMaterial?.isShadowPassMaterial) steadyShadowAlpha(scene.overrideMaterial); };
}
const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 1.0, 14000);
// Inland measured ponds have the same centimetre clearance as the sea.
// Excluding them left Tortuna's water fighting its DTM at distant WebGL zoom.
const COASTAL_DEPTH_ENABLED = !IS_GPU && (M.infra.terrainPlacement === 'measured-only' || CONTINUOUS_OCEAN_ENABLED) && M.water.some(w => !w.stream && w.ring?.length >= 3);
const COASTAL_TERRAIN_CEILING = V2_SELECTION.graph
  ? V2_SELECTION.graph.ground.bounds.maxHeightRH2000 + (TERRAIN_PREVIEW.bridge?.verticalDatumOffsetMetres ?? 0)
  : NaN;
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
/* Not clamped at the horizon. Hole 1 climbs 26 m and hole 2 falls 41, so a camera
   forbidden from sitting below what it is looking at gets shoved into the air the
   moment you stand on an uphill tee -- which is exactly the shot worth seeing. The
   ground is kept out of the camera by clamping its height against the terrain every
   frame instead, which is what that clamp was standing in for. */
controls.maxPolarAngle = Math.PI - 0.08;
// Inspect the cup from standing height; the existing ground clamp keeps the
// near plane above the turf while orbiting and zooming.
controls.minDistance = 1.8;
controls.maxDistance = 4200;
/* The breathing gaze is OPT-IN (?breath=1). Measured with tools/glitter-meter.mjs
   on Puttom's 12th tee: a gaze drift at the breath's own peak rate (0.16 px a
   frame, no travel) flips 465 isolated pixels a frame, 461 of them in the
   treeline, against 83 with the trees hidden and about 10 with the camera
   truly still -- every sub-pixel gap in a crown against the sky twinkles as
   long as the frame drifts, and 4x MSAA cannot hold it. That was the "glitter"
   the owner saw standing still (2026-09-10). */
const BREATH = new URLSearchParams(location.search).get('breath') === '1';
const cameraBreathing = createCameraBreathing();
let cameraInteracting = false;
controls.addEventListener('start', () => { cameraInteracting = true; cameraBreathing.pause(); });
controls.addEventListener('end', () => { cameraInteracting = false; cameraBreathing.pause(); });

/* ------------------------------------------------------------- textures */
function canvasTex(size, draw, { srgb = true, rep = 1 } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/* One packed map does all the turf detail: R blade-scale speckle, G a medium clump,
   B a macro variation that keeps a fairway from tiling visibly, A a glint mask.
   Its bytes go up as they are. Through a 2D canvas, premultiplied alpha wiped the
   colour of every texel whose glint mask is 0 -- about a third of them -- and the
   painted blotches, rough clumps and the mowing's wander read salt-and-pepper
   noise, 5% darker on average (docs/v2-ground-material-relief.md). The ground,
   roads, facilities, tufts and water foam all read it. ?detailupload=canvas is
   the before. */
const DETAIL_CANVAS = new URLSearchParams(location.search).get('detailupload') === 'canvas';
const TEX_STARTED = performance.now();
const DETAIL = SURFACE_RELIEF !== 'off' || !DETAIL_CANVAS ? createPackedGroundDetailTexture({ seamless: GRAPHICS_POLISH }) : canvasTex(512, (g, S) => {
  const im = g.createImageData(S, S), d = im.data;
  fillGroundDetailPixels(d, S, { seamless: GRAPHICS_POLISH });
  g.putImageData(im, 0, 0);
}, { srgb: false });

/* the ripples' normals, closing across the repeat (engine/water-normal-texture.mjs);
   ?waternormal=legacy is the before, with a seam through every repeat */
const WATERN = canvasTex(512, (g, S) => {
  const im = g.createImageData(S, S);
  fillWaterNormalPixels(im.data, S, { seamless: new URLSearchParams(location.search).get('waternormal') !== 'legacy' });
  g.putImageData(im, 0, 0);
}, { srgb: false });
span('procedural textures (DETAIL, WATERN)', TEX_STARTED);

/* ------------------------------------------------------------- lighting */
const uSun = uniform(new THREE.Vector3(-0.42, 0.46, 0.78).normalize());
/* the sun's colour at its strength, for light that comes THROUGH thin stuff
   (the pin flags): set with the preset, so blue hour and mist do not glow */
const uThroughSun = uniform(new THREE.Color(0xffd0a0));
/* whether there is a sun to glow through the tufts, clumps and reeds seen
   against it: they shone at full strength with it gone -- blue hour, mist,
   storm. Full in every preset with a sun (dawn's is 0.66 of the strongest), none
   below 0.15 of it. ?coverglow=always is the before. */
const COVER_GLOW_ALWAYS = new URLSearchParams(location.search).get('coverglow') === 'always';
const uSunThrough = uniform(1);
/* seasonal foliage: the birch crowns and reed heads take their colour from the
   preset, which is what lets Höst turn the shore gold without a rebuild */
const uLeaf = uniform(new THREE.Color(0x5f8944));
/* 1 in the autumn preset: the authored birches then turn per tree, some
   still green, most gold, a few orange, instead of every crown one gold */
const uAutumn = uniform(0);
const uReedC = uniform(new THREE.Color(0x8d8a52));
/* HOW FAR UP A TREE, REED, CLUMP OR STUMP: its template's own height. three
   applies the instance matrix before a positionNode runs, and a fragment reads
   that final positionLocal, so positionLocal.y in these instanced materials was
   the height above the course's datum. On ground 13 m up every vertex of a tree
   swayed at full weight -- roots too -- and crowns slid against their trunks;
   a stump above 0.37 m was all cut face, a clump all tip, a reed all head.
   ?localheight=0 is the before. */
const LOCAL_HEIGHT = new URLSearchParams(location.search).get('localheight') === '0' ? positionLocal.y : positionGeometry.y;
/* Crowns glow at the edge against a low sun, meshes and impostors alike
   (ghibli-foliage-material.mjs foliageBackLight); ?backlight=0 is the before. */
const CROWN_BACK_LIGHT = new URLSearchParams(location.search).get('backlight') !== '0';
/* THE SUN THROUGH A CROWN (engine/crown-depth.mjs CROWN_SUN, 2 December): a bough under another bough, and a
   crown's far side, take the sky's light alone. ?crownsun=0 is the before. */
const CROWN_SUN_ON = new URLSearchParams(location.search).get('crownsun') !== '0';
/* each impostor atlas's crown: its mean fit (the atlas record itself is frozen) */
const CROWN_SUN_FITS = new WeakMap();
/* THE PAINTED CANOPY (engine/ghibli-foliage-material.mjs, after serenity-blocks'
   Odyssey crowns): the crowns' light in three tones cut by wide band edges that
   the crown's depth, its clumps and each tree move, with a warm cap on every
   up-and-sunward mass. ?canopy=0 is the before, the smooth wrap. */
const CANOPY_ON = new URLSearchParams(location.search).get('canopy') !== '0';
/* Load the approved five-species Blender catalogue for the near meshes
   and the distant impostor bake. Placement and measured sizes
   retain their existing rules; missing catalogue assets report a loading error. */
/* The download starts here, as the terrain stage begins, rather than when the forest stage reaches it: with
   the terrain's packs in, the line is free and the CPU stages run on regardless. At 50 Mbps the forest stage
   otherwise sat 2.4 s waiting for files that could have been on their way for five seconds. The failure is
   reported where the forest stage awaits it. ?treehoist=0 is the before. */
/* THE TREES BY PLACE (load times and frame rate, 4 November). The owner's rule is that detail is set by where a
   tree stands, never by how far the camera is. At high quality every tree within 300 m of a hole line drew the
   Hero model, and those were 15 of a frame's 20 million triangles at Puttom 5: the mesh tier was the frame's largest
   cost by far. So, as the rule first had it, band A (90 m) stays Hero and band B (90-300 m) draws the same
   catalogue's Full model, fitted to the same height and radius, with the Hero's own materials, so it costs no
   pipeline. Fixed for the visit, like every band. ?treebands=0 is the before, and an explicit ?treemesh=
   compares one tier throughout. */
const TREE_BANDS = !LOWQ && new URLSearchParams(location.search).get('treebands') !== '0'
  && !new URLSearchParams(location.search).has('treemesh') && new URLSearchParams(location.search).get('treeset') !== 'v1';
/* A WOOD'S FILL IS NEVER HERO BY ITS PLACE (engine/distant-hero-review.mjs standFillBands, 13 December 2026): a
   reviewed stand's many representatives draw as band B's Full model inside the corridor too, and a tree measured
   one by one keeps the corridor's Hero. ?fillbands=before is the before. */
const STAND_FILL_BANDS = TREE_BANDS && standFillBands(location.search);
const startGhibliLoad = async () => {
  try {
    const { loadGhibliTrees, playerTreeMeshTier, playerTreeSet, woodlandOptions } = await import('./engine/ghibli-trees.mjs');
    /* One mesh tier near the course, and it supplies the distant impostor
       too: Hero at high quality, the same catalogue's Full model at low
       quality -- every phone -- at about 40% of Hero's triangles, fitted to
       the same height and radius. ?treemesh=hero|full overrides for
       comparison; old ?hero=0 links change nothing. No Lite downloads. */
    const loaded = await loadGhibliTrees({ baseUrl: import.meta.env.BASE_URL, courseSlug: CMETA.slug, playingHeight: PLAYER_ART_PILOT,
      treeArt: !['treeArt', 'playerArt'].some(key => new URLSearchParams(location.search).get(key) === '0'),
      woodlandStyle: woodlandOptions(location.search, phoneDevice),
      /* Visby's martall grows each habit as three trees (owner request, 30 November); ?martallforms=3 is the before,
         the three originals alone */
      ...(new URLSearchParams(location.search).get('martallforms') === '3' ? { variants: 3 } : {}),
      shrubSprigs: M.infra.vegetationPlacement !== 'measured-only' && new URLSearchParams(location.search).get('covershapes') !== '0',
      tier: playerTreeMeshTier(location.search, LOWQ),
      /* the realistic catalogue (engine/ghibli-trees.mjs); ?treeset=v1 is the before, the painted one */
      treeset: playerTreeSet(location.search),
      /* low quality -- every phone -- keeps its models and leaf colours and leaves out the relief:
         7.3 MB of maps, fifteen textures and their per-pixel normals. ?treerelief=1 is the before */
      relief: !LOWQ || new URLSearchParams(location.search).get('treerelief') === '1',
      lowQuality: LOWQ,
      bandTier: TREE_BANDS ? 'full' : null,
      /* ?crowndepth=0 is the before: every card of a crown one flat colour */
      crownDepth: new URLSearchParams(location.search).get('crowndepth') !== '0',
      crownSun: CROWN_SUN_ON,
      /* the painted canopy's masses (engine/crown-puffs.mjs); ?canopy=0 or ?puffs=0 is the before */
      puffs: CANOPY_ON && new URLSearchParams(location.search).get('puffs') !== '0' });
    console.info(`ghibli trees: ${loaded.summary.revision || loaded.summary.design}, ${loaded.summary.tier} meshes, ${loaded.summary.files} assets, ${(loaded.summary.bytes / 1024).toFixed(0)} kB`);
    return loaded;
  } catch (err) { throw new Error('banans träd kunde inte läsas. Kontrollera anslutningen och ladda om.', { cause: err }); }
};
const GHIBLI_LOADING = new URLSearchParams(location.search).get('treehoist') !== '0' ? startGhibliLoad() : null;
GHIBLI_LOADING?.catch(() => {});
/* the leaves' flutter near a crown (leafFlutter, below); ?leafflutter=0 is the before */
const LEAF_FLUTTER_ON = new URLSearchParams(location.search).get('leafflutter') !== '0';
/* The mesh crowns' leaf cards are cut through the MSAA samples, as the
   impostors' crowns are, not all-or-nothing per pixel: their gaps and edges no
   longer sparkle against the sky as the camera moves (ghibli-foliage-material.mjs,
   msaa-coverage.mjs; docs/tree-sparkle-2026-09-28.md). ?crowncoverage=0 is the before. */
const CROWN_COVERAGE_ON = new URLSearchParams(location.search).get('crowncoverage') !== '0';
/* Trees take their colour from broad washes across a stand as well as their own
   (stand-tint.mjs), near and far; ?standtint=0 is the before, each tree's own speckle. */
const STAND_TINT_ON = new URLSearchParams(location.search).get('standtint') !== '0';
/* Each surface takes the light by its own gloss, and bunker lips and path edges
   are drawn (material.js, ground-material-core.mjs); ?surfacegloss=0 and
   ?surfaceedges=0 are the befores. */
const SURFACE_GLOSS = new URLSearchParams(location.search).get('surfacegloss') !== '0';
const SURFACE_EDGES = new URLSearchParams(location.search).get('surfaceedges') !== '0';
/* The ground's class edges are drawn by the pixel ACROSS each edge, so a far
   edge neither smears down the view nor lends every class's colour to the
   ground beyond its field's reach; the mowing passes fade before the lateral
   byte saturates; the hard ground lies at ground level, and mud is hard ground
   (ground-material-core.mjs). ?groundedges=0, ?stripereach=0 and ?hardground=0
   are the befores. */
const GROUND_EDGES_ON = new URLSearchParams(location.search).get('groundedges') !== '0';
const STRIPE_REACH_ON = new URLSearchParams(location.search).get('stripereach') !== '0';
const HARD_GROUND_ON = new URLSearchParams(location.search).get('hardground') !== '0';
/* The ground's grain, wear and bare ground (ground-material-core.mjs): the mown
   classes take the near clumps at their SHADE bump and more of the broad blotch,
   from four detail taps shared by the whole ground where it read seven; tees are
   divoted, the ground round greens and tees walked pale, and sheltered hollows
   damp in the storm and the mist; rock, soil and mud mottle, and fray at their
   edges. ?turfgrain=0, ?groundwear=0 and ?bareground=0 are the befores. */
const TURF_GRAIN_ON = new URLSearchParams(location.search).get('turfgrain') !== '0';
const GROUND_WEAR_ON = new URLSearchParams(location.search).get('groundwear') !== '0';
const BARE_GROUND_ON = new URLSearchParams(location.search).get('bareground') !== '0';
/* the bunker's hollow: a bowl lit by the sun and the lip's crescent of shade
   (engine/ground-material-core.mjs SAND_BOWL); ?sandbowl=0 is the before */
const SAND_BOWL_ON = new URLSearchParams(location.search).get('sandbowl') !== '0';
/* Temporal AA (engine/temporal-aa.mjs): three's TRAANode in place of MSAA, with the post
   pipeline at high quality (low quality and phones keep MSAA); ?aa=msaa is the before.
   Decided before the scene is built: what moves by its matrices (the swans) takes three's own
   velocity. det=1 harnesses keep MSAA, whose single frame is the whole picture. */
const AA_PARAM = new URLSearchParams(location.search).get('aa');
const TEMPORAL_AA = !LOWQ && new URLSearchParams(location.search).get('post') !== '0'
  && (AA_PARAM === 'traa' || (AA_PARAM === null && !DET));
/* the wind on the grass: the air's gusts cross the turf as laid, paler patches
   (engine/one-wind.mjs windSheenAt), the ground and the blades round the ball alike; ?windsheen=0 is the before */
setWindSheen(new URLSearchParams(location.search).get('windsheen') !== '0');
/* WINTER (engine/snow.mjs, docs/visual-winter-2026-11-06.md): snow on the ground, the conifers'
   tops and the lakes, and the broadleaves bare, in Vinter and in Nu when the snow lies. ?snow=0
   is the before: no snow and no bare trees in any light. Set before any material is made. */
const SNOW_ON = new URLSearchParams(location.search).get('snow') !== '0';
setSnowDrawn(SNOW_ON);
const WINTER_FINISH = winterFinish(location.search, { enabled: SNOW_ON, phone: phoneDevice });
/* THE TOUR TURF (turf-detail.mjs, turf-look.mjs; owner request 3 November): the turf's own grain,
   its bump, stronger stripes that swap as you turn, and grass lit as grass. ?turf=painted is the before */
const TOUR_TURF_ON = new URLSearchParams(location.search).get('turf') !== 'painted';
const TOUR_TURF = TOUR_TURF_ON ? createTurfDetailTexture() : null;
setTourTurf(TOUR_TURF_ON);
const TURF_LIGHT = turfLightOptions(location.search, { low: LOWQ, phone: phoneDevice, tour: TOUR_TURF_ON });
/* SAND AND WORN EDGES (worn-ground.mjs): the rake's runs in a bunker, the wear bands on paths, gravel and tarmac,
   and a traced stone's foot. ?rakerun=0, ?wearband=0 and ?stonefoot=0 are the befores; a phone keeps them. */
const WORN_GROUND = wornGroundOptions(location.search, { phone: phoneDevice });
/* the wood's floor (engine/woodland-floor.mjs): a trunk's foot and the patch round its roots (?rootlight=0), the shrub's forms (?coverleaf=0) */
const WOODLAND_FLOOR = woodlandFloorOptions(location.search, { phone: phoneDevice });
const ROOT_TREES = [];
const LIE_CONTACT = TURF_LIGHT?.contact ? createLieContact() : null;
/* The ground cover (ground-cover.mjs): the blades of tussocks, clumps and reeds
   lit from the side that is seen; every piece of it in the trees' shadows; its
   colours where they were tuned, in the light's grass strength and autumn's
   ochre, and a reviewed ground's stone; the stones and bushes seated on the
   lowest ground under them; reeds at every lake and pond, each at its own level.
   ?coverlight=0, ?covershadow=0, ?covercolour=0, ?coverseat=0 and ?reedlakes=0
   are the befores; the last moves plantings, so it plants them live. */
const COVER_LIGHT_ON = new URLSearchParams(location.search).get('coverlight') !== '0';
const COVER_SHADOW_ON = new URLSearchParams(location.search).get('covershadow') !== '0';
const COVER_COLOUR_ON = new URLSearchParams(location.search).get('covercolour') !== '0';
const COVER_SEAT_ON = new URLSearchParams(location.search).get('coverseat') !== '0';
const REED_LAKES_ON = new URLSearchParams(location.search).get('reedlakes') !== '0';
/* Bro Hof's blind review (27 November 2026), and both move plantings, so their befores plant
   live: reeds on the bank, never in open water (ground-cover.mjs inStillWater; ?reedbank=0),
   and the cover kept off every tee's line of play, not only the back tee's (tee-corridors.mjs;
   ?teecorridor=0) */
const REED_BANK_ON = new URLSearchParams(location.search).get('reedbank') !== '0';
/* and no reed in sand: a bunker, open sand or a waste area by a pond took stems wherever the bank rule
   let them stand (twelve in a Castle bunker, 27 November); ?reedsand=0 plants as before */
const REED_SAND_ON = new URLSearchParams(location.search).get('reedsand') !== '0';
/* and none on a mapped field: a field lying at its lake's level is ploughed to the water, and its reeds
   stood across the crop beyond Johannesberg 9's channel as a row of spikes (the third blind look,
   14 December 2026; the 2021, 2023 and 2025 photos show tillage and crop to the bank). As the water
   rules refuse a field as a lake (mapped-fields.mjs). ?reedfields=0 plants as before */
const REED_FIELDS_ON = new URLSearchParams(location.search).get('reedfields') !== '0';
const TEE_CORRIDOR_ON = new URLSearchParams(location.search).get('teecorridor') !== '0';
/* The grass round the ball (near-grass.mjs): blades round the eye in every low
   view -- the tee view, and wherever the camera goes down to the ground -- grown
   from the ground's own class fields, one draw. ?neargrass=0 is the before. */
const NEAR_GRASS_ON = new URLSearchParams(location.search).get('neargrass') !== '0';
/* Hollows, crests and wood edges, baked into the ground tint's alpha
   (ground-relief.mjs) and read by the ground material; ?groundrelief=0 is the before. */
const GROUND_RELIEF_ON = new URLSearchParams(location.search).get('groundrelief') !== '0';
/* One wind carries the flags, the trees and reeds, the sky's clouds and their
   shadows (one-wind.mjs); ?onewind=0 is the before: the plants on their own
   clock and axes, the sky's clouds drifting west. */
const ONE_WIND_ON = new URLSearchParams(location.search).get('onewind') !== '0';
/* Cloud shadows drift over the course in every preset with a sun
   (cloud-shadow.mjs); ?cloudshadows=0 is the before. */
const CLOUD_SHADOWS_ON = new URLSearchParams(location.search).get('cloudshadows') !== '0';
/* Mist lies in the low ground at dawn and in the mist preset
   (aerial-perspective.mjs); ?valleymist=0 is the before. */
const VALLEY_MIST_ON = new URLSearchParams(location.search).get('valleymist') !== '0';
const LOWLAND_LIGHT = lowlandLightOptions(location.search, { phone: phoneDevice });
/* The lakes' light: the sun's road, the sky's glow and the far shore in the
   reflection (nordic-water.mjs); ?nordicwater=0 is the before. */
const NORDIC_WATER_ON = new URLSearchParams(location.search).get('nordicwater') !== '0';
/* The water on the one wind: ripples drifting downwind, chop with the wind,
   calm and gusty patches; ?waterwind=0 is the before, the ripples' own clock. */
const WATER_WIND_ON = new URLSearchParams(location.search).get('waterwind') !== '0';
/* THE SUN'S ROAD, SPARKLING TO THE HORIZON (engine/water-road.mjs): the dabs at every
   distance, brighter toward grazing, cut by the clouds only under a high sun
   (?waterroad=0 is the water batch's road); toward a low sun the water mirrors more
   of its glowing sky (?watermirror=0); looked down on, the waves show their relief
   (?waterrelief=0); and the open sea mirrors no far shore (?opensea=0 gives it the
   lakes' wood). */
const WATER_ROAD_ON = new URLSearchParams(location.search).get('waterroad') !== '0';
const WATER_MIRROR_ON = new URLSearchParams(location.search).get('watermirror') !== '0';
const WATER_RELIEF_ON = new URLSearchParams(location.search).get('waterrelief') !== '0';
const OPEN_SEA_ON = new URLSearchParams(location.search).get('opensea') !== '0';
/* from above the sun's glint is a field of sparkles, not a milky sheet on the lake (engine/water-road.mjs
   glintAbove; Bro Hof's blind review, 27 November); ?glintabove=0 is the before */
const GLINT_ABOVE_ON = new URLSearchParams(location.search).get('glintabove') !== '0';
/* THE WATER FROM ABOVE (engine/water-above.mjs): the body in a cloud's shade as level
   ground is, so the clouds' shadows cross the shoreline (?watercloud=0 leaves them at
   the water's edge); and the calm and gusty patches, glassy and ruffled as the eye
   looks down on them (?waterlanes=0 shows them in the ripples alone). */
const WATER_CLOUD_ON = new URLSearchParams(location.search).get('watercloud') !== '0';
const WATER_LANES_ON = new URLSearchParams(location.search).get('waterlanes') !== '0';
/* WATER THAT MIRRORS ITS SHORES (engine/water-reflection.mjs): each water pixel marches its
   reflected ray through a copy of the opaque world's depth and reads the trees, banks and hills
   it finds, falling back to the painted sky's reflection off screen. It copies the scene pass's
   own single-sample target, so it runs with the temporal AA (high quality); MSAA, the runtime
   drop and det=1 harnesses keep the before. ?waterreflect=0 is the before. */
const WATER_REFLECTION = TEMPORAL_AA && new URLSearchParams(location.search).get('waterreflect') !== '0'
  ? createWaterReflection({ reversedDepth: renderer.reversedDepthBuffer === true }) : null;
const sun = new THREE.DirectionalLight(0xfff2de, 3.0);
sun.castShadow = true;
sun.shadow.mapSize.set(LOWQ ? 1024 : 2048, LOWQ ? 1024 : 2048);
/* A soft shadow with no grain (engine/sun-shadow.mjs, from serenity-blocks):
   a fixed grid of hardware-filtered compares instead of three's disc turned by
   per-pixel noise, which without TAA laid a fine crosshatch over every
   penumbra under a low sun. Nine taps at high quality, four at low.
   ?shadowgrid=0 is the before. */
const SHADOW_GRID_ON = new URLSearchParams(location.search).get('shadowgrid') !== '0';
const sunShadowFilter = createSunShadowFilter({ grid: SHADOW_GRID_ON, taps: LOWQ ? GRID_SHADOW_TAPS.low : GRID_SHADOW_TAPS.high });
sun.shadow.filterNode = sunShadowFilter.filterNode;
/* Shadows are lit by the sky: a share of the sun's strength reaches them in the
   preset's sky colour (shadow-tint.mjs), so shade lifts in the sky's cool colour,
   most at noon and on surfaces facing the sun. ?shadowtint=0 is the before. */
const shadowTint = new URLSearchParams(location.search).get('shadowtint') === '0' ? null : createShadowTint(sun);
if (shadowTint) sun.shadow.shadowNode = shadowTint.node;
/* The clouds' shadows take the sun away from every lit surface through its
   colour, keep the sky-lit tint through its shadow node, and reach the painted
   crowns, the water's sparkle and the light through reeds, tufts and flags
   through SUNLIT: the share of the sun each vertex keeps past the clouds. */
/* A low sun draws the clouds' shadows out along its light, 3.5 times as long as
   they are wide at golden hour (engine/cloud-shadow.mjs), and with them the
   water's body takes their shade at every angle (engine/water-above.mjs).
   ?cloudstretch=0 is the before: round shadows at every sun. */
const CLOUD_STRETCH_ON = new URLSearchParams(location.search).get('cloudstretch') !== '0';
const CLOUD = CLOUD_SHADOWS_ON ? createCloudShadow({ stretch: CLOUD_STRETCH_ON }) : null;
if (CLOUD) {
  const clouded = sunUnderClouds(sun, { cloud: CLOUD.vertex, tint: shadowTint ? shadowTint.tint : null });
  sun.colorNode = clouded.colorNode;
  if (clouded.shadowNode) sun.shadow.shadowNode = clouded.shadowNode;
}
/* the one air: eased toward the flags' target wind every frame (the frame loop) */
const AIR = createAir();
/* the water it carries: ripple drift, chop and patches */
const WATER_MOTION = createWaterMotion();
/* The shadow map is re-rendered when something that casts has moved, and not
   otherwise (shadowRest, in the frame loop): three's default is every frame,
   and at rest that pass over ten million triangles was a third of the frame's
   draws for a picture that did not change. ?shadowrest=0 is the before. */
const SHADOW_REST = new URLSearchParams(location.search).get('shadowrest') !== '0';
sun.shadow.autoUpdate = !SHADOW_REST;
const SHADOW_REST_STATE = { sunPos: new THREE.Vector3(NaN, NaN, NaN), target: new THREE.Vector3(NaN, NaN, NaN), tiles: -1, uploads: -1, morphStart: -1, dirtyUntil: 0, terrainLayer: null, terrainRevision: -1, settlePending: false, renders: 0, frames: 0, sinceRender: 0, why: '' };
let treeUploadsThisFrame = 0;
sun.shadow.camera.near = 120; sun.shadow.camera.far = 3400;
/* Terrain is a huge, gently-sloped receiver, which is the worst case for shadow
   acne: at a grazing sun every quad shadows itself unless the sample is pushed well
   along the normal first. A green view came out uniformly dim because of it. */
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.22;
scene.add(sun, sun.target);

const hemi = new THREE.HemisphereLight(0xdff0ff, 0x4c5842, 1.15);
/* ?skyreturn=0 keeps the previous light in cloud shade. */
const SKY_RETURN = CLOUD && LOWLAND_LIGHT.sky ? createSkyReturn(hemi, CLOUD.vertex) : null;
const SUNLIT = SKY_RETURN ? SKY_RETURN.sunlit : CLOUD?.vertex ?? null;
scene.add(hemi);

let preset = PRESETS.golden;
const fog = new THREE.FogExp2(0xa2bcca, 0.00042);
scene.fog = fog;
/* The haze warms toward the sun with the sky's own glow (aerial-perspective.mjs);
   ?hazewarm=0 is the before, one haze colour in every direction. */
const HAZE_WARM = new URLSearchParams(location.search).get('hazewarm') !== '0';
/* Distance turns blue (engine/aerial-perspective.mjs, from serenity-blocks): the
   haze's depth per channel, red 0.7, green 1, blue 1.45, so far wood steps back in
   blue rather than grey; green, and every channel at infinity, are as tuned.
   ?hazespectrum=0 is the before. */
const HAZE_SPECTRUM_ON = new URLSearchParams(location.search).get('hazespectrum') !== '0';
/* the reflected far shore takes the same haze per channel (nordic-water.mjs treeLineColour) */
const HAZE_SPECTRUM = HAZE_SPECTRUM_ON ? SPECTRAL_HAZE.spectrum : null;
const aerialPerspective = createAerialPerspective(fog, { sunward: HAZE_WARM, valleyMist: VALLEY_MIST_ON, spectral: HAZE_SPECTRUM_ON });
scene.fogNode = aerialPerspective.node;
/* The air's motes (engine/air-motes.mjs, from serenity-blocks): pollen and a seed's
   down drifting on the one air round the eye, lit up against a low sun as dust in a
   sunbeam, gone above 45 m and in the storm and the mist; one draw, held still under
   reduced motion. An overlay after the sky. Off since 3 November (owner request: "a lot of
   particles, remove them"): ?airmotes=1 draws them. */
const AIR_MOTES_ON = new URLSearchParams(location.search).get('airmotes') === '1';
const airMotes = AIR_MOTES_ON ? createAirMotes({ quality: LOWQ ? 'lo' : 'hi', deterministic: DET }) : null;
if (airMotes) {
  airMotes.mesh.renderOrder = 3;
  scene.add(airMotes.mesh);
}
/* Birds over the course (engine/birds.mjs, after serenity-blocks' Odyssey flights):
   a few loose flocks of gulls wheeling high round the eye, wings beating in bouts
   and gliding; dark shapes against the sky, opaque, one draw. None in the storm,
   the mist or the blue hour; held still under reduced motion. ?birds=0 is the before. */
const BIRDS_ON = new URLSearchParams(location.search).get('birds') !== '0';
const birds = BIRDS_ON ? createBirds({ deterministic: DET }) : null;
if (birds) scene.add(birds.mesh);
/* Butterflies round the eye in the low views (engine/butterflies.mjs, after
   serenity-blocks' Odyssey meadow life): brimstone, cabbage white, common blue and
   small tortoiseshell weaving over the turf, faded by their size on screen.
   ?butterflies=0 is the before. */
const BUTTERFLIES_ON = new URLSearchParams(location.search).get('butterflies') !== '0';
const butterflies = BUTTERFLIES_ON ? createButterflies({ quality: LOWQ ? 'lo' : 'hi', deterministic: DET }) : null;
if (butterflies) scene.add(butterflies.mesh);
/* Falling leaves in autumn (engine/falling-leaves.mjs): tumbling down round the eye in
   Höst's gold, orange and copper, drifting on the one air. ?leaves=0 is the before. */
const FALLING_LEAVES_ON = new URLSearchParams(location.search).get('leaves') !== '0';
const fallingLeaves = FALLING_LEAVES_ON ? createFallingLeaves({ quality: LOWQ ? 'lo' : 'hi', deterministic: DET }) : null;
if (fallingLeaves) scene.add(fallingLeaves.mesh);
/* Rain in the storm (engine/rain.mjs): faint streaks slanted by the gale round the
   eye, an additive overlay after the sky like the motes. ?rain=0 is the before. */
const RAIN_ON = new URLSearchParams(location.search).get('rain') !== '0';
const rain = RAIN_ON ? createRain({ quality: LOWQ ? 'lo' : 'hi', deterministic: DET }) : null;
if (rain) { rain.mesh.renderOrder = 3; scene.add(rain.mesh); }
/* Swans on the lakes (engine/swans.mjs): placed once the water and the ground are known, below. */
let swans = null;
/* Meadow flowers in the rough (engine/meadow-flowers.mjs): made with the grass round the ball, below. */
let meadowFlowers = null;
/* Grass cards in the rough (engine/grass-cards.mjs): made with the grass round the ball, below. */
let grassCards = null;
/* The grass mat in shells (engine/grass-shells.mjs): made with the grass round the ball, below. */
let grassShells = null;
/* Contact shadows (engine/contact-ao.mjs): made with the post pipeline, below. */
let contactAO = null;
/* Mist on the lakes (engine/lake-mist.mjs): made once the water's sheets exist, below. */
let lakeMist = null;

/* The painted atmosphere and clouds share the WebGPU/WebGL2 sky. */
const cloudMap = await cloudMapReady;
const cloudDome = cloudMap ? createDaylightClouds(cloudMap, ONE_WIND_ON ? skyDrift : null) : null;
const skyMesh = createAtmosphericSky({ reversedDepth: renderer.reversedDepthBuffer, deterministic: DET, painted: true,
  cloudDome,
  /* high cirrus above the clouds (engine/painted-sky.mjs CIRRUS); ?cirrus=0 is the before */
  cirrus: new URLSearchParams(location.search).get('cirrus') !== '0',
  /* after the opaque world, so hidden sky is never shaded; ?skyorder=first is the before */
  drawLast: new URLSearchParams(location.search).get('skyorder') !== 'first',
  /* the clouds drift with the one wind */
  drift: ONE_WIND_ON ? skyDrift : null,
  /* the clouds lit by the sun: lit tops and sunward flanks, shaded bases in the
     light's own base colour, a lining toward the sun (engine/painted-sky.mjs);
     ?cloudlight=0 is the before, their light and shade from their noise alone */
  sunLit: new URLSearchParams(location.search).get('cloudlight') !== '0' });
scene.add(skyMesh);

/* The selected sky and the indirect light share a palette. Reuse the baker,
   shader connection and two reflection maps across preset changes. Resolve
   the URL here so boot does not bake golden before the requested daylight. */
const LJUS2P = {
  kvall: 'golden', dag: 'noon', sommar: 'summer', summer: 'summer', dis: 'mist', gryning: 'dawn', host: 'host',
  midnattssol: 'midnight', midnatt: 'midnight', midnight: 'midnight',
  blatimmen: 'bluehour', bla: 'bluehour', bluehour: 'bluehour',
  ovader: 'storm', storm: 'storm',
  vinter: 'winter', winter: 'winter',
};
/* NU (engine/light-now.mjs): the real sun over the course, the season, and the weather now. It
   boots under the last reading kept for the course, so the first bake is the light it draws. */
const LJUS_ASKED = (new URLSearchParams(location.search).get('ljus') || '').toLowerCase();
/* ?klocka=2026-01-15T11:00 stands Nu at that moment (a link, a harness); under det it reads no kept weather */
const NU_CLOCK_ASKED = (() => { const t = Date.parse(new URLSearchParams(location.search).get('klocka') || ''); return Number.isFinite(t) ? new Date(t) : null; })();
const INITIAL_NU = LJUS_ASKED === 'nu' && GEO.origin
  ? lightNow(NU_CLOCK_ASKED ?? new Date(), GEO.origin.lat, GEO.origin.lon, DET ? null : cachedWeather(GEO.origin.lat, GEO.origin.lon)) : null;
const INITIAL_PRESET = INITIAL_NU?.preset ?? (LJUS2P[LJUS_ASKED] || 'golden');
/* THE NINE LIGHTS AFTER THE AUDIT (docs/visual-lights-2026-09-25.md): the blue
   hour's luminous sky over a dark, cool land, golden hour's lighter shade, a
   storm's heavy deck, wet course and gale, the land in dawn's rose and the
   midnight sun's gold, noon's Swedish sun. ?lights=before is each as it was. */
const LIGHTS_BEFORE_ON = new URLSearchParams(location.search).get('lights') === 'before';
const INITIAL_ATMOSPHERE = { ...paintedAtmosphere(INITIAL_PRESET, PRESETS[INITIAL_PRESET], { before: LIGHTS_BEFORE_ON }), ...INITIAL_NU?.overrides };
/* A glow where the light comes from in every sky with a low sun -- dawn, the
   midnight sun and autumn -- not in golden hour's alone.
   ?sunglow=0 is the before. */
const SUN_GLOW_BEFORE = new URLSearchParams(location.search).get('sunglow') === '0';
/* THE GLOW AT A LOW SUN (engine/glow.mjs): each low-sun preset's own glow
   threshold, just above its broad sky paint, and the clouds' centres shining
   toward the sun past it. ?glowthreshold=0 keeps 0.86 for every light and
   ?cloudglow=0 the clouds' flat paint: the before. The shine is there to be
   glowed: without the bloom -- low quality, or after the runtime drop -- the
   clouds keep their paint, so phones see the sky they did. */
const GLOW_THRESHOLD_ON = new URLSearchParams(location.search).get('glowthreshold') !== '0';
const CLOUD_GLOW_ON = new URLSearchParams(location.search).get('cloudglow') !== '0';
const skyPreset = (p, name) => ({ ...p, skyCirrus: cirrusFor(name),
  ...(SUN_GLOW_BEFORE && name !== 'golden' ? { skySunGlowStrength: 0 } : {}),
  ...(HAZE_WARM ? {} : { hazeGlow: 0 }),
  ...(CLOUD_GLOW_ON && !LOWQ && !lowfx ? {} : { skyCloudGlow: 0 }) });
setAtmospherePreset(skyMesh, skyPreset(INITIAL_ATMOSPHERE, INITIAL_PRESET));
cloudDome?.setPreset(INITIAL_ATMOSPHERE);
const waterLighting = createWaterReflectionLighting({ enabled: GRAPHICS_POLISH, cloudDome });
waterLighting.setPreset(INITIAL_ATMOSPHERE);
const lightingEnvironment = createLightingEnvironment(renderer, scene, {
  enabled: GRAPHICS_POLISH,
  cloudDome,
  onBake: ({ preset: name, started }) => span('PMREM environment', started, { preset: name }),
});
lightingEnvironment.setPreset(INITIAL_NU ? `${INITIAL_PRESET}:${JSON.stringify(INITIAL_NU.overrides)}` : INITIAL_PRESET, INITIAL_ATMOSPHERE);

/* WINTER ON THE SCENE (engine/snow.mjs): what the snow covers is hidden under it -- the grass round
   the ball and the tussocks -- and what lives on a frozen lake goes; the broadleaves' crowns are not
   drawn and their impostors are baked again from the wood alone, at the next frame, so a bake never
   runs inside a compile (applyBareTrees). The ice on a lake takes the light level snow takes. */
const WINTER = { snow: false, bare: false, bareDrawn: false, rebake: false, rebakes: 0, rebakeMs: 0,
  crowns: [], cover: [], water: [], impostors: [], temporalBranches: [] };
const uIceLight = uniform(new THREE.Color(1, 1, 1));
function applyWinter(p) {
  WINTER.snow = SNOW_ON && (p.snow ?? 0) > 0.5;
  WINTER.bare = SNOW_ON && (p.bare ?? 0) > 0.5;
  for (const o of WINTER.cover) o.visible = !WINTER.snow;
  for (const o of WINTER.water) o.visible = !WINTER.snow;
  if (WINTER.bare !== WINTER.bareDrawn) WINTER.rebake = true;
  /* level ground's light, for the ice: the sun on it and the sky over it, as the lit ground takes them */
  const sunUp = Math.max(0, new THREE.Vector3(...p.dir).normalize().y);
  uIceLight.value.copy(sun.color).multiplyScalar(sun.intensity * sunUp)
    .add(hemi.color.clone().multiplyScalar(hemi.intensity)).multiplyScalar(1 / Math.PI);
}
function treeImpostorMaterial(atlas, options) {
  const material = createImpostorMaterial(atlas, options);
  if (TEMPORAL_AA && atlas.foliage && isBroadleaf(atlas.foliage.key)) {
    WINTER.temporalBranches.push(material);
    if (WINTER.bareDrawn) setBareBranchBlending(material, true);
  }
  return material;
}
function applyBareTrees() {
  if (!WINTER.rebake || !TREE_LOD.ready) return;
  WINTER.rebake = false;
  const started = performance.now(), bare = WINTER.bare;
  for (const im of WINTER.crowns) im.visible = !bare;
  for (const { atlas, args } of WINTER.impostors) bakeImpostorAtlas(renderer, { ...args, into: atlas, bare });
  for (const material of WINTER.temporalBranches) setBareBranchBlending(material, bare);
  WINTER.bareDrawn = bare;
  WINTER.rebakes++;
  WINTER.rebakeMs = Math.round(performance.now() - started);
}

let presetName = 'golden';
/* what the player chose: one of the ten lights, or 'nu', which draws one of them (chooseLight) */
let lightChoice = 'golden';
function setPreset(name, overrides = null, choice = null) {
  // Optional overrides let the visual review harness tune the live uniforms,
  // and Nu lay the real sun and the season over the light it chose.
  // Normal UI/URL selection always uses the authored preset unchanged.
  const base = PRESETS[name] || PRESETS.golden;
  const p = { ...paintedAtmosphere(PRESETS[name] ? name : 'golden', base, { before: LIGHTS_BEFORE_ON }), ...overrides };
  preset = p;
  presetName = PRESETS[name] ? name : 'golden';
  lightChoice = choice ?? presetName;
  cloudDome?.setPreset(p);
  lightingEnvironment.setPreset(overrides ? `${presetName}:${JSON.stringify(overrides)}` : presetName, p);
  waterLighting.setPreset(p);
  sun.color.setHex(p.sun); sun.intensity = p.int;
  // Hazy and overcast light has a broader effective source. The existing
  // shadow filter adjusts its footprint without sampling more shadow texels.
  sun.shadow.radius = 1.05 + p.cloud * Math.min(1, p.cloudDensity) * 1.35;
  if (shadowTint) shadowTintFor(p, shadowTint.tint.value);
  const d = new THREE.Vector3(...p.dir).normalize();
  uSun.value.copy(d);
  if (CLOUD) { CLOUD.setPreset(p); CLOUD.setSun(d); }
  if (SKY_RETURN) { p.skyReturn = skyReturnFor(p); SKY_RETURN.setPreset(p); }
  uThroughSun.value.setHex(p.sun).multiplyScalar(Math.min(1, p.int / 2.5));
  { const t = Math.min(1, Math.max(0, (Math.min(1, p.int / 2.5) - 0.15) / 0.35));
    uSunThrough.value = COVER_GLOW_ALWAYS ? 1 : t * t * (3 - 2 * t); }
  hemi.color.setHex(p.hemiS); hemi.groundColor.setHex(p.hemiG); hemi.intensity = p.hemiI;
  fog.color.setHex(p.fog);
  /* the continuous ocean keeps at least noon's haze at its horizon: noon's own is
     raised to it, the cloudless summer day's clearer air too, and every other light's is above it */
  fog.density = CONTINUOUS_OCEAN_ENABLED ? Math.max(p.dens, 0.00022) : p.dens;
  scene.background = new THREE.Color(p.fog);
  renderer.toneMappingExposure = p.exp;
  setAtmospherePreset(skyMesh, skyPreset(p, presetName));
  uLeaf.value.setHex(p.leaf ?? 0x5f8944);
  /* the leaves turn in the autumn light, and under Nu in autumn (engine/light-now.mjs) */
  uAutumn.value = p.autumn ?? (presetName === 'host' ? 1 : 0);
  setFoliageLighting(p);
  setPaintedWorldLighting(p, presetName);
  applyWinter(p);
  /* Cooler distance and soft reflected fill support the painted pigments. */
  fog.color.lerp(new THREE.Color(p.paintedFog), 0.22);
  fog.density *= 0.9;
  scene.background = fog.color.clone();
  /* the sky's band under the horizon meets the ground in the same haze; ?skyhaze=raw is the before */
  if (new URLSearchParams(location.search).get('skyhaze') !== 'raw') setSkyGroundHaze(skyMesh, fog.color);
  if (NORDIC_WATER_ON) setNordicWaterPreset(p, { sky: skyPreset(p, presetName), fogColour: fog.color, fogDensity: fog.density, hazeMax: p.hazeMax, spectrum: HAZE_SPECTRUM });
  /* the waves' relief from above follows how direct the sun is (engine/water-road.mjs) */
  setWaterRoadPreset(p);
  /* and the body's cloud shade the share of its light level ground keeps there (engine/water-above.mjs) */
  setWaterAbovePreset(p, { environment: GRAPHICS_POLISH });
  hemi.intensity = p.hemiI * p.paintedFill;
  /* ?hollowair=0 keeps the dawn and mist layers alone. */
  const sky = skyPreset(p, presetName);
  aerialPerspective.setPreset(LOWLAND_LIGHT.air ? airOverLowGround(sky) : sky);
  airMotes?.setPreset(presetName, { sunDirection: p.dir, sunColour: p.sun });
  birds?.setPreset(presetName, { sunDirection: p.dir, sunColour: p.sun, sky: fog.color.getHex() });
  butterflies?.setPreset(presetName, { sunDirection: p.dir, sunColour: p.sun });
  fallingLeaves?.setPreset(presetName, { sunDirection: p.dir, sunColour: p.sun });
  rain?.setPreset(presetName, { sky: fog.color.getHex() });
  meadowFlowers?.setPreset(presetName);
  contactAO?.setPreset(presetName);
  lakeMist?.setPreset(presetName, { haze: fog.color.getHex(), sun: p.sun, sunDirection: p.dir });
  godRays?.setPreset(presetName, { sunDirection: p.dir, sunColour: p.sun });
  uReedC.value.setHex(p.reed ?? 0x8d8a52);
  /* the glow belongs to the light: dusk lamps and low-sun water need a halo that
     noon must not have, so the bloom strength follows the preset */
  if (renderer.__bloomNode) renderer.__bloomNode.strength.value = lowfx ? 0 : (p.bloom ?? 0.14);
  /* and so does the threshold: a low sun's is lowered to just above its sky's paint (engine/glow.mjs) */
  if (renderer.__bloomNode) renderer.__bloomNode.threshold.value = GLOW_THRESHOLD_ON ? glowThresholdOf(p) : GLOW.threshold;
  placeSun();
  document.querySelectorAll('[data-preset]').forEach(b => b.classList.toggle('on', b.dataset.preset === lightChoice));
  if (window.__navDrawer) window.__navDrawer.updateActivePreset(lightChoice);
  syncURL();
}

/* NU: the light of this moment (engine/light-now.mjs). It looks again every minute and when a new
   weather reading comes, and draws again only when the light, the season or the sun has moved. A
   harness stands it at any moment and under any sky: V3D.setNuClock(date), V3D.setNuWeather(reading). */
const NU_STATE = { light: INITIAL_NU, clock: NU_CLOCK_ASKED, weather: null, applied: 0 };
const nuWeather = () => NU_STATE.weather ?? (DET ? null : kikWx ?? (GEO.origin ? cachedWeather(GEO.origin.lat, GEO.origin.lon) : null));
const nuNow = () => (GEO.origin ? lightNow(NU_STATE.clock ?? new Date(), GEO.origin.lat, GEO.origin.lon, nuWeather()) : null);
function applyNu(force = false) {
  const light = nuNow();
  if (!light) { setPreset('golden'); return null; }
  if (force || lightChoice !== 'nu' || !sameLight(light, NU_STATE.light)) {
    NU_STATE.light = light; NU_STATE.applied++;
    setPreset(light.preset, light.overrides, 'nu');
  }
  const button = document.querySelector('#rail [data-preset="nu"]');
  if (button) button.title = nuSummary(light);
  return light;
}
/* what Nu drew, in words: the light, the sky, and where the sun stands */
function nuSummary(light) {
  const w = nuWeather();
  const sky = w && Number.isFinite(w.code)
    ? `${weatherWord(w.code)}${Number.isFinite(w.tempC) ? `, ${Math.round(w.tempC)} °C` : ''}` : 'inget väder ännu';
  const degrees = Math.round(light.elevation);
  const sun = degrees >= 0 ? `solen ${degrees}° över horisonten i ${compassName(light.azimuth * 180 / Math.PI)}`
    : `solen ${-degrees}° under horisonten`;
  return `Nu · ${PRESETS[light.preset].label} · ${sky} · ${sun}${light.snow ? ' · snö' : ''}`;
}
function chooseLight(name) {
  if (name !== 'nu') { setPreset(name); return; }
  /* never under det or in an automated browser: a golden must not depend on the weather (kikWeather) */
  if (!DET && !navigator.webdriver) kikWeather();
  const light = applyNu(true);
  if (light) toast(nuSummary(light), 4200);
}

/* ------------------------------------------------------------- materials */
/* Small authored surfaces outside the terrain atlas share the painted look. */
function makeTurf() {
  return makeGround({ DETAIL, uSun, C, SHADE, surfaceGloss: SURFACE_GLOSS });
}

function makeSand() {
  const material = new THREE.MeshStandardNodeMaterial({ metalness: 0, vertexColors: false });
  const painted = paintedGround({ base: attribute('color', 'vec3'), wp: positionWorld.xz,
    DETAIL, uSun, turf: float(0) });
  material.colorNode = painted.colorNode;
  material.roughnessNode = painted.roughnessNode;
  return material;
}

/* ------------------------------------------------------------- terrain mesh */
await tick('bygger terrängen', 0.16);

/* Three levels of detail, aligned so their shared edges land on the same points:
   the play area at 4 m, the rest of the lidar tile at 12 m, and the vista at 36 m.
   Where two levels meet the corner vertices coincide exactly because both ask
   terrainH for the same place; only the fine level's in-between vertices can
   diverge, by well under a metre, and the skirt covers that. */
const playB = (() => {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const h of HOLES) for (const p of [...h.line, ...h.green.ring]) {
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]);
    z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]);
  }
  for (const r of M.scenery.greens.concat(M.scenery.range)) for (const p of r) {
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]);
    z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]);
  }
  return { x0, x1, z0, z1 };
})();
const snap = (v, g) => Math.round(v / g) * g;
const CORE = { dx: 4, x0: snap(playB.x0 - 150, 36), x1: snap(playB.x1 + 150, 36),
                       z0: snap(playB.z0 - 150, 36), z1: snap(playB.z1 + 150, 36) };
const MIDR = { dx: 12, x0: snap(HF0.x0 + 8, 36), x1: snap(HF0.x0 + (HF0.nx - 1) * HF0.dx - 8, 36),
                        z0: snap(HF0.z0 + 8, 36), z1: snap(HF0.z0 + (HF0.nz - 1) * HF0.dx - 8, 36) };
/* The far ring: the vista terrain, and the stand-in forest scattered over it. It
   stops well inside the vista heightfield, because past a few kilometres the
   individual cones stop being legible and the DEM is doing all the work.

   Square by default, but a course may say otherwise, and one does: Veckefjärden's
   ring reaches 6 km NORTH to put Åsberget and the hills behind it on the horizon
   the course actually looks at, and stops 2.5 km south, where it would only be
   spending a quarter of the ring on fogged ground. That asymmetry is a fact about
   where the course stands, so it comes from the course. */
/* The planted trees stop at MIDR's edge and the far cones begin there, and
   a stand that changes from lit crowns to dark silhouettes along a straight
   line draws that line across every hillside. This is 1 deep inside the ring
   and 0 at its edge: the planter thins by it and the cones fill in by its
   complement, so the hand-over is a 350 m band rather than a square. */
const midrEdgeFade = (x, z) => smooth(0, 350, Math.min(x - MIDR.x0, MIDR.x1 - x, z - MIDR.z0, MIDR.z1 - z));
const FARR = { dx: 36, x0: -5400, x1: 5400, z0: -5400, z1: 5400,
               ...((SCENERY && SCENERY.farRing) || {}) };
/* The surroundings record reaches 6.4 km; the far mesh does not, and a ribbon
   or a box over no terrain hangs in the sky. Everything from the record is
   drawn only where the far ring stands, and a line is cut into the runs that
   do (a ribbon that crosses the edge simply ends there, on ground). */
const inFarRing = (x, z) => x > FARR.x0 + 18 && x < FARR.x1 - 18 && z > FARR.z0 + 18 && z < FARR.z1 - 18;
const farRingRuns = line => {
  const runs = [];
  let run = [];
  for (const p of line) { if (inFarRing(p[0], p[1])) run.push(p); else if (run.length) { if (run.length >= 2) runs.push(run); run = []; } }
  if (run.length >= 2) runs.push(run);
  return runs;
};

const stats = { verts: 0, tris: 0, trees: 0, draws: 0, surfaceOverlays: 0 };
/* the ground cover as drawn, per population (V3D.cover) */
stats.cover = { light: COVER_LIGHT_ON, shadow: COVER_SHADOW_ON, colour: COVER_COLOUR_ON, seat: COVER_SEAT_ON,
  reedLakes: REED_LAKES_ON, reedBank: REED_BANK_ON, reedSand: REED_SAND_ON, teeCorridor: TEE_CORRIDOR_ON, waterIslands: WATER_ISLANDS_ON,
  mownBanks: { on: MOWN_BANK_ON, named: SCENERY?.mownBanks?.length ?? 0, marked: MOWN_BANKS?.marked.size ?? 0, missed: MOWN_BANKS?.missed ?? [] },
  populations: {} };
const coverDrawn = (name, im, extra = {}) => {
  /* the tussocks and the bushes lie under the snow: green bushes dotted it (6 November); and the stones scattered by
     rule, low lumps whose steep sides hold no snow, which lay on it as small dark ellipses (Ängsö's first look and
     Tjusta's winter, 15 December). The traced stones stand: they are measured, and take a cap (rock-stones-mesh.mjs) */
  if (name === 'tufts' || name === 'edgeTufts' || name === 'bushes' || name === 'stones') { WINTER.cover.push(im); im.visible = !WINTER.snow; }
  stats.cover.populations[name] = { count: im.count, castShadow: im.castShadow, receiveShadow: im.receiveShadow,
    bladeNormal: !!im.material.normalNode, ...extra };
};
/* Per-building authored GLB replacements, the second of the two display-
   architecture mechanisms. `loadFacilities` above installs a whole campus from
   one asset; this one swaps a SINGLE source footprint for its own reviewed
   model, keyed by that footprint's checksum, so a course may carry either or
   both. Every attempt records a diagnostic -- loaded or fallback with its
   reason -- because a silent miss here looks exactly like a course that simply
   has no authored buildings. */
/* PAINTED BUILDINGS (engine/building-paint.mjs): a wall's foot darker where it
   meets the ground, on the batch below and -- lighter and lower -- on the models
   made in Blender, every colour they were made with kept (?wallbase=0 is the
   before); and a gable or hip roof lit along its ridge (?roofridge=0). */
const WALL_BASE_ON = new URLSearchParams(location.search).get('wallbase') !== '0';
const ROOF_RIDGE_ON = new URLSearchParams(location.search).get('roofridge') !== '0';
stats.buildingPaint = { wallBase: WALL_BASE_ON, roofRidge: ROOF_RIDGE_ON, models: 0, modelMeshes: 0, modelMaterials: 0,
  modelVertices: 0, modelCopies: 0, modelCopiedVertices: 0, batchVertices: 0, batchTriangles: 0, roofSlopes: 0, stampMs: 0 };
function paintBuildingModel(root) {
  if (!WALL_BASE_ON || !root) return;
  const started = performance.now(), report = groundModel(root, groundCache(terrainH)), paint = stats.buildingPaint;
  paint.models++; paint.modelMeshes += report.meshes; paint.modelMaterials += report.materials;
  paint.modelVertices += report.vertices; paint.modelCopies += report.copies; paint.modelCopiedVertices += report.copiedVertices;
  paint.stampMs += performance.now() - started;
}
const AUTHORED_BUILDING_DIAGNOSTICS = [];
let facilityArchitecture = null;
let landmarkArchitecture = null;
const landmarkAbortController = SCENERY?.loadLandmarks ? new AbortController() : null;
if (landmarkAbortController) addEventListener('pagehide', event => {
  if (!event.persisted) {
    landmarkAbortController.abort();
    landmarkArchitecture?.dispose();
  }
});
const facilityAbortController = SCENERY?.loadFacilities ? new AbortController() : null;
if (facilityAbortController) addEventListener('pagehide', event => {
  if (!event.persisted) {
    facilityAbortController.abort();
    facilityArchitecture?.dispose();
  }
});
async function installFacilityArchitecture() {
  if (facilityArchitecture || !SCENERY?.loadFacilities || !authoredFacilityView) return;
  try {
    facilityArchitecture = await SCENERY.loadFacilities({
      THREE, scene, courseSlug: CMETA.slug, buildings: M.infra.buildings,
      parking: M.infra.parking || [], terrainH,
      detailTexture: DETAIL,
      v2Active: terrainV2.active,
      verticalDatumOffsetMetres: TERRAIN_PREVIEW?.bridge?.verticalDatumOffsetMetres ?? 0,
      baseUrl: new URL(import.meta.env.BASE_URL, location.href).href,
      signal: facilityAbortController.signal,
      isCurrentCourse: () => !facilityAbortController.signal.aborted
        && (new URLSearchParams(location.search).get('bana') || CMETA.slug) === CMETA.slug,
    });
    stats.facilities = facilityArchitecture.report;
    paintBuildingModel(facilityArchitecture.root);
    if (stats.facilities.status === 'loaded') for (const f of facilityArchitecture.facilityFootprints || []) {
      const q = { ring: f.ring, bb: ringBBox(f.ring) }; II.add(q, q.bb, 3);
    }
  } catch (error) {
    stats.facilities = { status: 'fallback', reason: error.message, replacedBuildingIds: [] };
  }
}
/* the far cones' positions and the water sheets, kept so a harness can ask
   where they stand and hide them to see what is under them */
let VISTA_PTS = null;
const WATER_MESHES = [];
SEAM = MIDR;
const builtTerrain = { core: null, mid: null };

function sampleBuiltHeight(grid, x, z) {
  if (!grid) return null;
  const fx = (x - grid.x0) / grid.dx, fz = (z - grid.z0) / grid.dx;
  if (fx < 0 || fz < 0 || fx >= grid.nx - 1 || fz >= grid.nz - 1) return null;
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
  const k = j * grid.nx + i;
  const a = grid.heights[k], b = grid.heights[k + 1];
  const c = grid.heights[k + grid.nx], d = grid.heights[k + grid.nx + 1];
  if (!Number.isFinite(a + b + c + d)) return null;
  return tx + tz <= 1 ? a + (b - a) * tx + (c - a) * tz
                      : d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
}

const groundHeightSampler = createGroundHeightSampler({
  previewActive: () => terrainV2.active,
  previewHeightAt: (x, z) => terrainV2.heightAt(x, z),
  legacyMeshHeightAt: (x, z) => sampleBuiltHeight(builtTerrain.core, x, z)
    ?? sampleBuiltHeight(builtTerrain.mid, x, z),
  fallbackHeightAt: legacyTerrainH,
});

/* Height-sensitive consumers always use the same frontier as the renderer:
   verified v2 when installed, otherwise the built legacy triangles, then the
   analytic legacy terrain only beyond both mesh extents. */
function renderedGroundH(x, z) {
  return groundHeightSampler.heightAt(x, z);
}

/* WHERE THE GROUND NEEDS TO BE FINER THAN 4 METRES.

   The 4 m grid is what makes everything look faceted, and it is not because the
   data is coarse -- the rings are smooth now -- but because the SURFACE only has
   a vertex every four metres. Measured consequences: a bunker draws 0.56 m of an
   intended 1.08 m because there is often no vertex deep enough inside it to hold
   the dish, and a shoreline steps in 4 m facets however smooth its ring is.

   Refining everything is the wrong trade: a global 2 m CORE is four times the
   vertices for ground that is mostly a flat fairway with nothing to resolve. The
   detail lives on FEATURE EDGES, which are a few per cent of the area, so the
   mask is stamped from the feature perimeters themselves -- cost proportional to
   how much edge a course has, not to how big it is. Testing every cell against
   every ring instead would have walked the thousand-point lake ring 147,000
   times. */
function buildDetailMask(R) {
  const nx = Math.round((R.x1 - R.x0) / R.dx) + 1, nz = Math.round((R.z1 - R.z0) / R.dx) + 1;
  const mask = new Uint8Array(nx * nz);
  const stamp = (x, z, rad) => {
    const i0 = Math.max(0, Math.floor((x - rad - R.x0) / R.dx));
    const i1 = Math.min(nx - 2, Math.ceil((x + rad - R.x0) / R.dx));
    const j0 = Math.max(0, Math.floor((z - rad - R.z0) / R.dx));
    const j1 = Math.min(nz - 2, Math.ceil((z + rad - R.z0) / R.dx));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) mask[j * nx + i] = 1;
  };
  const walk = (ring, rad, step) => {
    if (!ring || ring.length < 2) return;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.ceil(L / step));
      for (let k = 0; k < n; k++)
        stamp(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, rad);
    }
  };
  /* the waterline gets the widest band: it is a silhouette against the sky or
     the water, which is the least forgiving thing a facet can sit on */
  for (const w of M.water) if (!w.stream && w.ring) walk(w.ring, 7, 3);
  for (const h of HOLES) {
    for (const b of h.bunkers) for (const ring of bunkerRings(b)) walk(ring, 5, 3);      /* the dish and its lip */
    walk(h.green.ring, 5, 3);                            /* the pad's shoulder */
  }
  let n = 0;
  for (let k = 0; k < mask.length; k++) n += mask[k];
  return { mask, nx, nz, cells: n, total: (nx - 1) * (nz - 1) };
}

/* GROUND COLOUR TO THE HORIZON, FOR THE WORLD GRAPH.

   The legacy rings coloured every vertex: CORE and MID through groundAt (turf,
   forest floor under canopy, wet shore, landuse), FAR through a cheaper read
   of slope, height and what the map says the ground is used for. The v2
   material has no vertex colour, so the same two classifications are baked
   into two small rasters the rough class samples -- 6 m to 1.5 km, 24 m to
   6 km -- allocated before the material exists and filled once the world's
   heights are resident. sRGB bytes, so the darks keep their steps. */
const GROUND_TINT_NEAR = { half: 1536, dx: 6, fadeMetres: 300 };
/* ... and the far raster reaches the ring world's own edge where there is one.
   It stopped at 6144 m while the outer LOD3 ring runs to 8192 m, and past the
   raster the material paints its flat rough fallback: each outermost 2048 m
   tile rendered as a hard-edged tan square beside its tinted neighbour, on
   every ring ground and plainest at Lidingö, where those tiles are the far
   shore of Askrikefjärden. Measured from the graph's own bounds about the
   legacy origin, never typed; a fixed frontier keeps the 6144 m. */
const GROUND_TINT_WORLD_HALF = (() => {
  const b = V2_SELECTION.graph?.ground?.bounds, o = TERRAIN_PREVIEW_CONFIG?.legacyOriginEpsg3006;
  if (!b || !o || !terrainV2.ringsLoaded) return 0;
  return Math.max(b.maxEasting - o.easting, o.easting - b.minEasting, o.northing - b.minNorthing, b.maxNorthing - o.northing);
})();
const GROUND_TINT_FAR = { half: Math.max(6144, Math.ceil(GROUND_TINT_WORLD_HALF / 24) * 24), dx: 24 };
/* THE FINE RASTER BELONGS OVER THE COURSE, NOT OVER THE ORIGIN. It was centred
   on (0, 0), and a frame's origin is wherever its build froze it: Angso's played
   ground runs z -1516...959, so its northern holes stood up to 280 m past the
   point (1236 m out) where the 6 m raster starts handing over to the 24 m one
   -- rough, forest floor and shore drawn in 24 m blocks INSIDE the course, on
   one side only. Upsala overran by 85 m to the east and Veckefjarden by 98 m to
   the north. The box sits on CORE's centre now, moved in whole cells of the far
   raster so the two grids still share sample centres (the overview's
   box-average depends on that). Every reader takes the box from the layer --
   the shader, the fill, the overview, the probe -- and a baked sidecar states
   its bounds and is refused on a mismatch, so nothing else has to know. */
const GROUND_TINT_NEAR_CENTRE = [snap((CORE.x0 + CORE.x1) / 2, 24), snap((CORE.z0 + CORE.z1) / 2, 24)];
function createGroundTintTextures() {
  const make = ({ half, dx, fadeMetres }, [cx, cz] = [0, 0]) => {
    const n = Math.round((2 * half) / dx) + 1;
    const data = new Uint8Array(n * n * 4).fill(255);
    const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.generateMipmaps = false;
    texture.flipY = false;
    texture.needsUpdate = true;
    return { texture, n, dx, fadeMetres, bounds: { x0: cx - half - dx / 2, z0: cz - half - dx / 2, x1: cx + half + dx / 2, z1: cz + half + dx / 2 } };
  };
  if (GROUND_TINT_FAR.dx !== 24) throw new Error('the near tint is centred in whole far-raster cells: keep the two in step');
  return { near: make(GROUND_TINT_NEAR, GROUND_TINT_NEAR_CENTRE), far: make(GROUND_TINT_FAR) };
}
const toSrgbByte = v => Math.max(0, Math.min(255, Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055))));
const SEA_TINT = L(0x376b80);
/* "Below the water line is water" is true of a SEA and of nothing else. The sea
   surface is 0 by definition and the ground under it is seabed, so on a coastal
   course a height test IS a water test out to the horizon. Inland it is not: a
   bare-earth laser DTM reads reed bed, wet meadow and low field BELOW the
   surface of the lake beside them, so the same test paints dry land as water.
   Ängsö measured 65.8 ha of it, 480 m inland and further, with trees standing
   in the blue. So the vista's water tint is gated on the course actually having
   a sea, and it is drawn at THAT sea's own level rather than at a literal 0.5 m
   -- which was a number that meant nothing on the five inland courses and was
   wrong on the one lake course whose level happens to sit near it. Water the
   ground itself found (the flat-water mask, tested first) is unaffected: that
   is a measurement of the surface, not a contour. */
/* ... and one more thing the Ängsö rewrite could not have known, because
   Ängsö has no sea. The band above the level is not decoration: where the
   bare-earth DTM carries the sea as a FLATTENED surface, that surface can sit
   a few centimetres above the level the model declares. Visby's reads 0.240 m
   against a declared 0.230, so a band of zero finds 8.8 ha of a 6,539 ha sea
   and the rest of the Baltic paints as forest. Half a metre is right for a sea
   at 0 with land rising fast behind it, and wrong on an island whose coast
   lies between 0 and 11 m: measured on Visby's own far ring by connectivity
   rather than by height -- a cell below the cut that reaches the box edge is
   open sea, one that does not is an enclosed pocket and is the error -- 0.5 m
   mislabels 7.5 ha against 1.7 ha at 0.05 m, for 160 ha more sea out of
   6,539. So the band is a course quantity now; a course that does not declare
   one keeps the 0.5 m and does not move. */
const HAS_SEA = M.water.some(w => w.isSea);
const VISTA_SEA_BAND = Number.isFinite(GEO.seaTintBandMetres) ? GEO.seaTintBandMetres : 0.5;
const VISTA_SEA_LEVEL = HAS_SEA ? SEA_WORLD_LEVEL + VISTA_SEA_BAND : -Infinity;
/* Visby's source water covers HF1 exactly. A rectangle under that window
   floods low land when depth precision/LOD changes; it also leaves the actual
   16 km ocean without a surface. Extend the mapped sea only outside its source
   coverage, using the unmodified surrounding terrain and sea connectivity. */
const COASTAL_WATER = (() => {
  if (CONTINUOUS_OCEAN) return CONTINUOUS_OCEAN;
  if (!HAS_SEA || M.infra.terrainPlacement !== 'measured-only') return null;
  const sourceBounds = { x0: HF1.x0, x1: HF1.x0 + (HF1.nx - 1) * HF1.dx,
    z0: HF1.z0, z1: HF1.z0 + (HF1.nz - 1) * HF1.dx };
  const world = terrainV2.ringsLoaded ? V2_SELECTION.graph?.ground.bounds : null;
  const origin = TERRAIN_PREVIEW_CONFIG?.legacyOriginEpsg3006;
  const bounds = world && origin ? {
    x0: world.minEasting - origin.easting, x1: world.maxEasting - origin.easting,
    z0: origin.northing - world.maxNorthing, z1: origin.northing - world.minNorthing,
  } : sourceBounds;
  const start = performance.now();
  const field = buildCoastalWater({ bounds, sourceBounds, bodies: M.water,
    seaLevel: GEO.seaLevel, tolerance: VISTA_SEA_BAND, growCoast: WATER_REACH_ON,
    heightAt: (x, z) => terrainV2.worldHeightAt?.(x, z) ?? null });
  span('coastal water: connected extension', start, { cells: field.cells, grown: field.grownCells, quads: field.quads });
  return field;
})();
/* THE SEA'S OWN SHORE inside the mapped window (engine/coastal-water.mjs SEA_SHORE, 27 November):
   the plate under the sea goes past a thin strip at the shore, so the water's reflection finds
   no 32 m cells of it; the sheet fades in from its shore; the ground above it is damp.
   ?seashore=0 is the before. */
const SEA_SHORE_ON = new URLSearchParams(location.search).get('seashore') !== '0';
const SEA_SHORE_FIELD = (() => {
  if (!SEA_SHORE_ON || !COASTAL_WATER || CONTINUOUS_OCEAN) return null;
  const start = performance.now();
  const field = buildSeaShoreField({ sourceBounds: COASTAL_WATER.sourceBounds, bodies: M.water });
  if (field) span('coastal water: the sea\'s own shore', start, { texels: field.width * field.height, sea: field.seaTexels });
  return field;
})();
/* the bed under a lake the DTM shows: dark, so a sheet above it reads as water
   and a flat the sheet misses never reads as a pale plate */
const FLAT_WATER_TINT = L(0x396f80);
/* the silt a lake's shallows show through their faded edge (engine/water-reach.mjs SHORE_DAMP) */
const SHORE_BED = L(0x6e6650);
/* THE GROUND TO THE HORIZON, by what it is. One rule for the far tint raster
   and the legacy FAR mesh's vertex colours, so the two ground paths cannot
   drift apart again. Where the land-cover record speaks, the class decides
   the base colour and the OSM landuse ring only refines it (a field the
   imagery saw green stands in crop, one it saw pale stands in stubble, and a
   ring the imagery shows as forest IS forest); where it is silent the old
   rule stands: forest floor everywhere, rock on the steep, height toward
   rough. Hf is whichever height field the caller reads. */
/* WATER IS SURVEYED OR MEASURED, NEVER CLASSIFIED FROM APPEARANCE. The record's
   own header calls it "an APPEARANCE mask ... never a statement about a played
   surface", and its WATER class is a colour-and-texture verdict on a 12 m cell:
   dark, smooth and blue-ish. Closed conifer on a shaded slope is all three, and
   so is a ploughed field. Measured over the committed records, the share of
   cells called WATER that stand more than 2 m ABOVE the ground's own water line
   is 22.4% at Norrfällsviken, 43.9% at Lidingö, 41.9% at Ribbingsfors.

   This was the one water decision in the engine with no corroboration behind it.
   The sea is a surveyed polygon or a level (vistaColourAt, below); a lake is a
   ring at its own measured level; the flat-water pass is the laser's own reading
   of the ground -- and every one of those is tested somewhere on this path. The
   bare class was not, so a forested hillside the classifier misread was painted
   water-blue out to 6 km, on the FAR path only: groundAt has no WATER branch at
   all, so the same ground was green inside the near raster and blue beyond it.
   That ring of mismatch around the course is what this looked like, and the
   painted look made it shout -- FLAT_WATER_TINT is a saturated blue there and a
   dark grey in the realistic one, so a fault that read as shade became a hue.

   The rule is the one CLAUDE.md already states for Ängsö: wet is INSIDE a ring
   AND at that ring's own level. A cell the record calls water that no surveyed
   ring and no measured flat-water reading corroborates falls through to the land
   rule below -- which is what the near path paints for the same ground, so the
   two agree instead of meeting at a colour step. Terrain alone cannot rescue the
   class: a sweep of flatness and basin-floor tests over five coastal grounds
   found no setting that keeps the real water while dropping the false. */
const hasSurveyedVistaWater = Boolean(SURR?.water.some(body => body.surveyedBreak));
const farSurveyedWater = (x, z, h, requireBreak) => {
  if (requireBreak && !hasSurveyedVistaWater) return false;
  for (const w of WI.at(x, z)) {
    if (w.stream || (requireBreak && !w.surveyedBreak)) continue;
    if (!inRingIndexed(x, z, w.ring)) continue;
    if (w.innerRings?.some(ring => inRingIndexed(x, z, ring))) {
      if (w.surveyedBreak) return false;
      continue;
    }
    if (h < w.level + 0.5) return true;
  }
  return !requireBreak && typeof terrainV2.isFlatWaterAt === 'function' && terrainV2.isFlatWaterAt(x, z);
};
function vistaGround(x, z, h, dx, Hf) {
  const sl = Math.hypot(Hf(x + dx, z) - h, Hf(x, z + dx) - h) / dx;
  /* THE SAME SLOPE MUST BE THE SAME COLOUR ON BOTH SIDES OF THE HAND-OVER.
     This was smooth(0.22, 0.62, sl), saturating at a 32 degree slope, where
     groundAt lets rock arrive only over 0.45-0.85 and then weights it by its
     own steep term -- so at a 27 degree slope the far ground took 62.7% rock
     and the near ground 1.2%, a hillside that changed colour at the ring and
     nowhere on the ground. Rock is also the ONE palette entry the painted look
     rotates from warm to cold (0x736e63, R>G>B, to 0x8e949c, B>G>R), so the
     far world's extra rock is the far world's extra BLUE, which is why the
     mismatch reads as a hue and only in that look. Both of groundAt's terms,
     so the two now agree to a percent at every slope. */
  const rocky = ROCK_FROM_SLOPE ? smooth(0.30, 0.78, sl) * smooth(0.45, 0.85, sl) : 0;
  const read = landAt(x, z);
  /* the class alone never paints water; something that measured the ground must agree */
  const wet = farSurveyedWater(x, z, h, read !== LANDCOVER.WATER);
  /* nor does it say a mapped field is a stand: there a cell read as trees is a
     dense green crop (engine/field-ground.mjs), and the field's crop below takes it */
  const fieldCrop = !FIELDS_BEFORE && !wet && isTreeClass(read)
    && LI.at(x, z).some(q => isFieldKind(q.kind) && polygonSignedDistance(x, z, q, ringSD) <= 0);
  const lc = fieldCrop ? LANDCOVER.OPEN_GREEN : read;
  const trees = isTreeClass(lc);
  let base;
  if (!wet && (lc === LANDCOVER.UNKNOWN || lc === LANDCOVER.WATER)) {
    const t = clampf((h - 24) / 150, 0, 1);
    base = C.forest.map((v, k) => lerp(lerp(v, C.rough[k], t * 0.5), C.rock[k], rocky * 0.8));
  } else if (wet) {
    base = FLAT_WATER_TINT.slice();
  } else {
    /* stand-to-stand variation, so a class is never one flat paint */
    const n = clampf(fbm(x * 0.0017 + 13, z * 0.0017 - 7, 2), -1, 1);
    if (trees) {
      const light = lc === LANDCOVER.LIGHT_TREES ? 0.75 : clampf(0.28 + 0.22 * n, 0, 1);
      base = C.canopy.map((v, k) => lerp(lerp(v, C.canopyLight[k], light), C.rock[k], rocky * 0.3));
    } else if (lc === LANDCOVER.OPEN_GREEN) {
      base = C.rough.map((v, k) => lerp(lerp(v, C.fescue[k], clampf(0.45 + 0.3 * n, 0, 1)), C.rock[k], rocky * 0.8));
    } else if (lc === LANDCOVER.OPEN_PALE) {
      base = C.hay.map((v, k) => lerp(lerp(v, C.cropA[k], clampf(0.5 + 0.3 * n, 0, 1)), C.rock[k], rocky * 0.5));
    } else {   /* HARD: built ground is grey with gardens in it; bare rock is rock */
      base = C.hard.map((v, k) => lerp(lerp(v, C.lawn[k], 0.35), C.rock[k], rocky * 0.6));
    }
  }
  for (const q of SI.at(x, z)) {
    if (q.kind !== 'piste' && q.kind !== 'pitch' && q.kind !== 'track') continue;
    if (ringSD(x, z, q.ring) > 0) continue;
    return q.kind === 'piste' ? base.map((v, k) => lerp(v, C.fescue[k], 0.8)) : base.map((v, k) => lerp(v, C.fair[k], 0.8));
  }
  for (const q of LI.at(x, z)) {
    if (polygonSignedDistance(x, z, q, ringSD) > 0) continue;
    if (trees || wet) break;   /* landuse never tints water; a refused cell is land */
    if (isFieldKind(q.kind)) {
      const k2 = (q.appearanceSeed ?? hash2(Math.round(q.bb.x0 * 0.13), Math.round(q.bb.z0 * 0.13)));
      const crop = k2 < 0.4 ? C.cropA : k2 < 0.75 ? C.cropB : C.cropC;
      base = lc === LANDCOVER.OPEN_GREEN ? base.map((v, k3) => lerp(v, C.cropB[k3], 0.6))
        : base.map((v, k3) => lerp(v, crop[k3], lc === LANDCOVER.UNKNOWN ? 0.85 : 0.7));
    } else if (q.kind === 'meadow' || q.kind === 'grass') base = base.map((v, k3) => lerp(v, C.hay[k3], 0.6));
    else if (q.kind === 'residential' || q.kind === 'allotments') base = base.map((v, k3) => lerp(v, C.lawn[k3], 0.4));
    else if (q.kind === 'industrial' || q.kind === 'commercial') base = base.map((v, k3) => lerp(v, C.hard[k3], 0.5));
    break;
  }
  return base;
}
function fillGroundTintTextures(tint, heightAt) {
  const H = (x, z) => { const h = heightAt(x, z); return Number.isFinite(h) ? h : demH(x, z); };
  const flatWaterAt = typeof terrainV2.isFlatWaterAt === 'function' ? (x, z) => terrainV2.isFlatWaterAt(x, z) : () => false;
  const FLAT_WATER_SPACING = terrainV2.flatWater?.spacing || 4;
  const started = performance.now();
  /* A cell is not water or land, it is a FRACTION of each. Asking `flatWaterAt`
     at the cell CENTRE alone makes a 24 m cell of open lake out of a corner that
     happens to catch a water sample, and a hard 24 m step out of a shoreline --
     which is the staircase along the water's edge, and a leak up to a cell wide.
     The mask is 4 m, so a far cell holds 36 of its samples and a near cell 4:
     take the coverage and blend by it. Only cells ON an edge pay for it (a cell
     whose four neighbours agree with it is uniform by construction), so this is
     a few thousand cells of the quarter-million, not all of them. */
  const SUB = Math.max(1, Math.min(6, Math.round(FLAT_WATER_SPACING)));
  const fill = (layer, colourAt) => {
    const { n, dx, bounds, texture } = layer;
    const data = texture.image.data;
    const wet = new Uint8Array(n * n);
    /* one height and one canopy verdict per cell: the colour reads the first,
       the ground's relief (ground-relief.mjs) both */
    const heights = new Float64Array(n * n), woods = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      const z = bounds.z0 + (j + 0.5) * dx;
      for (let i = 0; i < n; i++) {
        const x = bounds.x0 + (i + 0.5) * dx, k = j * n + i;
        wet[k] = flatWaterAt(x, z) ? 1 : 0;
        heights[k] = H(x, z);
        woods[k] = coverAt(x, z) === 3 ? 1 : 0;
      }
    }
    const steps = Math.max(1, Math.min(SUB, Math.round(dx / FLAT_WATER_SPACING)));
    for (let j = 0; j < n; j++) {
      const z = bounds.z0 + (j + 0.5) * dx;
      for (let i = 0; i < n; i++) {
        const x = bounds.x0 + (i + 0.5) * dx;
        const k = j * n + i, here = wet[k];
        const edge = steps > 1 && (
          (i > 0 && wet[k - 1] !== here) || (i < n - 1 && wet[k + 1] !== here) ||
          (j > 0 && wet[k - n] !== here) || (j < n - 1 && wet[k + n] !== here));
        let f = here;
        if (edge) {
          let hit = 0;
          for (let b = 0; b < steps; b++) for (let a = 0; a < steps; a++)
            if (flatWaterAt(x + ((a + 0.5) / steps - 0.5) * dx, z + ((b + 0.5) / steps - 0.5) * dx)) hit++;
          f = hit / (steps * steps);
        }
        const c = f >= 1 ? FLAT_WATER_TINT
          : f <= 0 ? colourAt(x, z, heights[k])
          : colourAt(x, z, heights[k]).map((v, ch) => lerp(v, FLAT_WATER_TINT[ch], f));
        const o = k * 4;
        data[o] = toSrgbByte(c[0]); data[o + 1] = toSrgbByte(c[1]); data[o + 2] = toSrgbByte(c[2]);
      }
    }
    /* the alpha, which stood at 255, carries the ground's relief; the colours are untouched */
    const relief = groundReliefBytes({ heights, forest: woods, n, dx, skip: wet });
    for (let k = 0; k < n * n; k++) data[k * 4 + 3] = relief[k];
    texture.needsUpdate = true;
  };
  /* the bank damp and the shallows' bed silt beside every lake read off its ground (engine/water-reach.mjs) */
  const reaches = SHORE_DAMP_ON ? M.water.filter(w => w.reach).map(w => w.reach) : [];
  /* ...and beside the measured sea inside its window (SEA_SHORE): ground within dampReach of the
     sea and under half a metre above its sheet is the lakes' damp bank, and the plate under the
     sheet's faded edge their shallows' silt, so the laser's step at the waterline is drawn
     between two wet colours instead of turquoise against a pale rim */
  const seaSheetLevel = GEO.seaLevel + MEASURED_WATER_CLEARANCE_METRES;
  const seaShoreWetness = (x, z, h) => {
    if (!SEA_SHORE_FIELD || !Number.isFinite(h)) return null;
    const into = SEA_SHORE_FIELD.distanceAt(x, z);
    if (into < -SEA_SHORE.dampReach || into > SEA_SHORE.plateMargin + 2) return null;
    const above = h - seaSheetLevel;
    if (!(above < SHORE_DAMP.heightMetres)) return null;
    const t = Math.min(1, Math.max(0, above / SHORE_DAMP.heightMetres));
    return { under: above <= 0 ? 1 : 0, damp: above > 0 ? 1 - t * t * (3 - 2 * t) : 0 };
  };
  fill(tint.near, (x, z, h = H(x, z)) => {
    if(CONTINUOUS_OCEAN?.isSeaAt(x,z))return SEA_TINT;
    if(CONTINUOUS_OCEAN?.isIslandAt?.(x,z)&&h<SEA_WORLD_LEVEL+3)return C.rock;
    /* this raster colours only the classes the ground material does not own */
    const base=groundAt(x,z,h,{surfacesOwned:true}).col,sand=OCEAN_SOURCE?.surfaces.sandWeight(x,z)??0;
    const col = sand>0?base.map((v,k)=>lerp(v,C.sand[k]*(.93+.05*fbm(x*.08,z*.08,2)),sand)):base;
    const shore = (reaches.length ? shoreWetness(reaches, x, z, h) : null) ?? seaShoreWetness(x, z, h);
    if (!shore) return col;
    return col.map((v, k) => lerp(v, SHORE_BED[k], shore.under * SHORE_DAMP.bedShare) * (1 - SHORE_DAMP.darken * shore.damp));
  });
  const vistaColourAt = (x, z, h = H(x, z)) => {
    if (COASTAL_WATER ? COASTAL_WATER.isSeaAt(x, z) : h < VISTA_SEA_LEVEL) return SEA_TINT;
    if(CONTINUOUS_OCEAN?.isIslandAt?.(x,z)&&h<SEA_WORLD_LEVEL+3)return C.rock;
    return vistaGround(x, z, h, GROUND_TINT_FAR.dx, H);
  };
  // Fading only the shader's near sample leaves a hard line in the far map:
  // its copied near colours used to stop at the last full 24 m footprint.
  // Fade the overview's source too, before that footprint reaches the crop.
  fill(tint.far, createGroundTintOverview(tint.near, {
    spacing: GROUND_TINT_FAR.dx, blendMetres: tint.near.fadeMetres,
  }, vistaColourAt));
  stats.tintMs = Math.round(performance.now() - started);
}

async function buildTerrain(R, hole, withDetail) {
  const nx = Math.round((R.x1 - R.x0) / R.dx) + 1, nz = Math.round((R.z1 - R.z0) / R.dx) + 1;
  const atlasOwnsSurfaceEdges = groundAtlas && R === CORE;
  const pos = [], col = [], det = [], bmp = [], gls = [], str = [], mow = [], aoArr = [], idx = [];
  const map = new Int32Array(nx * nz).fill(-1);
  const heights = new Float32Array(nx * nz);
  heights.fill(NaN);
  let skippedBasePoints = 0;
  const hx0 = hole ? hole.x0 : 0, hx1 = hole ? hole.x1 : 0, hz0 = hole ? hole.z0 : 0, hz1 = hole ? hole.z1 : 0;
  const inHole = (x, z) => hole && x > hx0 + 1e-6 && x < hx1 - 1e-6 && z > hz0 + 1e-6 && z < hz1 - 1e-6;

  for (let j = 0; j < nz; j++) {
    if (shouldYieldWork()) await yieldWork();
    for (let i = 0; i < nx; i++) {
    const x = R.x0 + i * R.dx, z = R.z0 + j * R.dx;
    if (inHole(x, z)) { skippedBasePoints++; continue; }
    const h = withDetail ? terrainH(x, z) : demH(x, z);
    heights[j * nx + i] = h;
    map[j * nx + i] = pos.length / 3;
    pos.push(x, h, z);
    if (withDetail) {
      /* Anti-alias the paint. One colour sample per vertex draws every boundary
         narrower than the grid -- the wet shore, the bank shading, a landuse
         edge -- as a sawtooth of whole triangles. Where a probe tap disagrees
         with the centre, the vertex takes a five-tap average instead, and the
         stair-steps dissolve into one soft cell. */
      const g = groundAt(x, z, h);
      let cr = g.col[0], cg = g.col[1], cb = g.col[2];
      if (!atlasOwnsSurfaceEdges) {
        const q = R.dx * 0.42;
        const g2 = groundAt(x + q, z + q * 0.7, terrainH(x + q, z + q * 0.7));
        if (Math.abs(cr - g2.col[0]) + Math.abs(cg - g2.col[1]) + Math.abs(cb - g2.col[2]) > 0.02) {
          const g3 = groundAt(x - q, z + q * 0.8, terrainH(x - q, z + q * 0.8));
          const g4 = groundAt(x - q * 0.7, z - q, terrainH(x - q * 0.7, z - q));
          const g5 = groundAt(x + q * 0.8, z - q * 0.9, terrainH(x + q * 0.8, z - q * 0.9));
          cr = (cr + g2.col[0] + g3.col[0] + g4.col[0] + g5.col[0]) / 5;
          cg = (cg + g2.col[1] + g3.col[1] + g4.col[1] + g5.col[1]) / 5;
          cb = (cb + g2.col[2] + g3.col[2] + g4.col[2] + g5.col[2]) / 5;
        }
      }
      const ao = horizonAO(x, z, h);
      col.push(cr * ao, cg * ao, cb * ao);
      aoArr.push(ao);
      det.push(g.det); bmp.push(g.bmp); gls.push(g.gls); str.push(g.str);
      mow.push(g.mow || 0, g.mowK || 0);
    } else {
      /* the vista is read at a distance through fog: slope and height, then what
         the map says the ground is used for -- fields, gardens, industry */
      const base = vistaGround(x, z, h, R.dx, demH);
      col.push(base[0], base[1], base[2]);
      aoArr.push(1.0);
      det.push(0.4); bmp.push(0.9); gls.push(0.04); str.push(0);
      mow.push(0, 0);
    }
    }
  }
  /* ---- the fine pass, on feature edges only ---------------------------------
     A refined cell is replaced by a K x K sub-grid. The seam is the whole
     problem: a fine edge against a COARSE neighbour must lie exactly on that
     neighbour's straight edge, or a crack of sky opens along it -- the same
     lesson the LoD skirts taught. So an edge vertex takes the interpolated
     height when the neighbour is coarse and the true height when it is refined,
     and both sides of any pair apply the same rule, so they always agree.
     Vertices are shared through `fineAt`: duplicating them would give the two
     cells different averaged normals and draw a lit seam down every join. */
  const fine = (withDetail && R === CORE && DETAIL_MASK) ? DETAIL_MASK.mask : null;
  const K = 4;
  const fineAt = new Map();
  const isFine = (i, j) => !!(fine && i >= 0 && j >= 0 && i < nx - 1 && j < nz - 1 && fine[j * nx + i]);
  const emitFine = (x, z, h) => {
    const vi = pos.length / 3;
    pos.push(x, h, z);
    const g = groundAt(x, z, h);
    const ao = horizonAO(x, z, h);
    col.push(g.col[0] * ao, g.col[1] * ao, g.col[2] * ao);
    aoArr.push(ao);
    det.push(g.det); bmp.push(g.bmp); gls.push(g.gls); str.push(g.str);
    mow.push(g.mow || 0, g.mowK || 0);
    return vi;
  };
  const vertOf = (i, j, u, v) => {
    const key = (j * K + v) * (nx * K + 1) + (i * K + u);
    const had = fineAt.get(key);
    if (had !== undefined) return had;
    /* a cell corner is a coarse vertex; reuse it so the two meshes are one */
    if ((u === 0 || u === K) && (v === 0 || v === K)) {
      const ci = i + (u === K ? 1 : 0), cj = j + (v === K ? 1 : 0);
      const idx0 = map[cj * nx + ci];
      if (idx0 >= 0) { fineAt.set(key, idx0); return idx0; }
    }
    const x = R.x0 + (i + u / K) * R.dx, z = R.z0 + (j + v / K) * R.dx;
    const H = (ci, cj) => heights[cj * nx + ci];
    let h;
    const onLeft = u === 0, onRight = u === K, onBottom = v === 0, onTop = v === K;
    const stitch = (onLeft && !isFine(i - 1, j)) || (onRight && !isFine(i + 1, j))
                || (onBottom && !isFine(i, j - 1)) || (onTop && !isFine(i, j + 1));
    if (stitch && (onLeft || onRight)) {
      const ci = i + (onRight ? 1 : 0);
      h = H(ci, j) + (H(ci, j + 1) - H(ci, j)) * (v / K);
    } else if (stitch) {
      const cj = j + (onTop ? 1 : 0);
      h = H(i, cj) + (H(i + 1, cj) - H(i, cj)) * (u / K);
    } else {
      h = terrainH(x, z);
    }
    const vi = emitFine(x, z, h);
    fineAt.set(key, vi);
    return vi;
  };

  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = map[j * nx + i], b = map[j * nx + i + 1], c = map[(j + 1) * nx + i], d = map[(j + 1) * nx + i + 1];
    if (a < 0 || b < 0 || c < 0 || d < 0) continue;
    if (isFine(i, j)) {
      for (let v = 0; v < K; v++) for (let u = 0; u < K; u++) {
        const p00 = vertOf(i, j, u, v), p10 = vertOf(i, j, u + 1, v);
        const p01 = vertOf(i, j, u, v + 1), p11 = vertOf(i, j, u + 1, v + 1);
        idx.push(p00, p01, p10, p10, p01, p11);
      }
      continue;
    }
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  groundChannels(g, det, bmp, gls, str, aoArr, mow);
  g.setIndex(idx);
  g.computeVertexNormals();
  g.userData.legacyBaseGrid = Object.freeze({
    nx,
    nz,
    totalBasePoints: nx * nz,
    emittedBasePoints: nx * nz - skippedBasePoints,
    skippedBasePoints,
  });
  stats.verts += pos.length / 3; stats.tris += idx.length / 3;
  if (R === CORE) builtTerrain.core = { ...R, nx, nz, heights };
  else if (R === MIDR) builtTerrain.mid = { ...R, nx, nz, heights };
  return g;
}

/* WebGPU permits only 8 vertex buffers, and position + color + normal already
   take three. The six ground channels therefore share ONE interleaved buffer --
   they count as a single vertex buffer while the shaders keep reading
   aDet/aBmp/aGls/aStr/aAO/aMow by name, on both backends. A ninth separate
   attribute is exactly how the terrain silently stopped drawing under WebGPU. */
function groundChannels(g, det, bmp, gls, str, ao, mow) {
  const n = det.length;
  const lace = new Float32Array(n * 7);
  for (let v = 0; v < n; v++) {
    const o = v * 7;
    lace[o] = det[v]; lace[o + 1] = bmp[v]; lace[o + 2] = gls[v]; lace[o + 3] = str[v];
    lace[o + 4] = ao[v]; lace[o + 5] = mow[v * 2]; lace[o + 6] = mow[v * 2 + 1];
  }
  const buf = new THREE.InterleavedBuffer(lace, 7);
  g.setAttribute('aDet', new THREE.InterleavedBufferAttribute(buf, 1, 0));
  g.setAttribute('aBmp', new THREE.InterleavedBufferAttribute(buf, 1, 1));
  g.setAttribute('aGls', new THREE.InterleavedBufferAttribute(buf, 1, 2));
  g.setAttribute('aStr', new THREE.InterleavedBufferAttribute(buf, 1, 3));
  g.setAttribute('aAO', new THREE.InterleavedBufferAttribute(buf, 1, 4));
  g.setAttribute('aMow', new THREE.InterleavedBufferAttribute(buf, 2, 5));
}

/* A skirt hangs a wall down from a rectangle's edge so a sliver of sky can never
   show through the seam between two levels of detail. */
function skirt(R, depth, sampler) {
  const pos = [], col = [], det = [], bmp = [], gls = [], str = [], mow = [], aoArr = [], idx = [];
  const edge = [];
  const N = 220;
  for (let i = 0; i <= N; i++) edge.push([lerp(R.x0, R.x1, i / N), R.z0]);
  for (let i = 1; i <= N; i++) edge.push([R.x1, lerp(R.z0, R.z1, i / N)]);
  for (let i = 1; i <= N; i++) edge.push([lerp(R.x1, R.x0, i / N), R.z1]);
  for (let i = 1; i <= N; i++) edge.push([R.x0, lerp(R.z1, R.z0, i / N)]);
  for (const [x, z] of edge) {
    const h = sampler(x, z);
    const g = groundAt(x, z, h);
    for (const y of [h + 0.05, h - depth]) {
      pos.push(x, y, z);
      col.push(g.col[0] * 0.8, g.col[1] * 0.8, g.col[2] * 0.8);
      aoArr.push(1.0);
      det.push(g.det); bmp.push(g.bmp); gls.push(0.02); str.push(0); mow.push(0, 0);
    }
  }
  for (let i = 0; i < edge.length - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, c, c, b, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  groundChannels(g, det, bmp, gls, str, aoArr, mow);
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* Each coarse level keeps a ring of itself underneath the finer one instead of
   stopping at its edge. A skirt hung at the seam works, but it is a vertical wall,
   and a vertical wall a kilometre away catches the low sun and draws a bright line
   across the hills that reads as a road cut. Tucking the coarse mesh under the fine
   one costs one ring of triangles and cannot be seen at all: whatever shows through
   a crack is the same hillside, one level coarser. */
const under = (R, by) => ({ x0: R.x0 + by, x1: R.x1 - by, z0: R.z0 + by, z1: R.z1 - by });

{
  const features = buildGroundSurfaceFeatures({ holes: HOLES, model: M });

  const atlasStarted = performance.now();
  /* The v2 ground draws its cut lines from exact per-class distance fields built
     here from the curve-fitted vectors; the class raster beside them is filled
     from those same curves, so a probe and a pixel share one outline. They are
     built only where the v2 material will read them -- the GPK1 material cannot.
     Puttom too: its published surface chunks were compiled from a 25 cm binary
     mask, which removes the staircase and leaves a 6 degree waver under a
     0.3-0.7 m blend, so every other course was crisp and Puttom alone was soft.
     The chunks still load (coverage, the CPU probe, the pilot's own gates); the
     DRAW comes from here. `?edges=pair` is every course as it was: the A/B
     control and the way back. */
  const exactEdges = requestedSurfaceEdges(location.search) === 'exact' && TERRAIN_PREVIEW.ready;
  groundAtlas = createGroundAtlas({ CORE, HOLES, features, res: 1, ranges: rangeMowing(M.scenery, M.infra.buildings),
    canopyFloor: SCENERY?.canopyFloor ? M.cover : null,
    edges: exactEdges ? 'exact' : 'pair',
    /* the shorelines AS DRAWN (curved above), for the damp bank beside them */
    waterRings: M.water.filter(w => !w.stream && w.ring?.length >= 3).map(w => w.ring),
    /* a distance field minifies cleanly, but only past ~1 m a pixel; a phone
       does without the third of the memory the chain costs */
    sdfMipmaps: !LOWQ });
  BOOT_PERF.atlasMs = +(performance.now() - atlasStarted).toFixed(1);
  if (groundAtlas.exactEdges) BOOT_PERF.exactEdges = groundAtlas.exactEdges.stats;
  span('ground atlas (1 m, CORE)', atlasStarted);
}

const CUP_MASK = createGolfCupMask(HOLES.map(h => h.pin));
const cupGreenSurfaces = [];
const turfMat = CUP_MASK.apply(makeGround({ atlas: groundAtlas, DETAIL, uSun, C, SHADE, surfaceGloss: SURFACE_GLOSS }));
let frontierSurroundMaterial = null;
/* Every surface that LIES ON the terrain -- mown overlays, sand, roads, paths,
   parking, ballast, the greengrid -- nudges itself in front of it in DEPTH SPACE,
   in units of whatever precision the device's depth buffer actually has. The
   centimetres of world-space lift alone z-fight on a phone's shallow buffer at
   distance, which is where the speckled fairways in the phone photo came from.
   Only the three terrain levels themselves stay un-nudged. */
/* ... and at a distance, where the drawn ground is coarser than the exact height they are
   draped on, their depth is moved toward the eye by its error allowance (engine/drape-depth.mjs);
   ?drape=before is the before */
const DRAPE_DEPTH_ON = new URLSearchParams(location.search).get('drape') !== 'before';
const nudged = (tier, mk = makeTurf) => {
  const m = CUP_MASK.apply(mk());
  m.polygonOffset = true;
  m.polygonOffsetFactor = DEPTH_SIGN * tier;
  m.polygonOffsetUnits = DEPTH_SIGN * tier * 2;
  return DRAPE_DEPTH_ON ? drapeOverDrawnTerrain(m) : m;
};
const DETAIL_MASK = buildDetailMask(CORE);

/* CPU validation cannot prove that TSL compiled for the selected backend. Draw
   the complete batch once into a tiny offscreen target before allowing the
   legacy builder to omit anything. The mesh is not frustum culled, so all 16
   texture layers and the real material pipeline are submitted. */
async function preflightTerrainPreviewGpu(batch) {
  const target = new THREE.RenderTarget(4, 4, {
    depthBuffer: true,
    stencilBuffer: false,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    samples: 1,
  });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const previousTarget = renderer.getRenderTarget();
  const previousShaderError = renderer.debug.onShaderError;
  const previousConsoleError = console.error;
  const device = renderer.backend?.device;
  const backendErrors = [];
  let errorScopePushed = false;
  let preflightError = null;
  let groupInstalled = false;
  try {
    /* Three r185 deliberately catches an asynchronous WebGPU pipeline error,
       logs it, marks the pipeline unusable and resolves compileAsync. The
       backend also owns a nested validation scope, so our outer scope cannot
       observe that error. Capture this bounded preflight's error channel as a
       second, fail-closed signal; otherwise the following draw is silently
       skipped and legacy CORE could be omitted without a working replacement. */
    console.error = (...details) => {
      if (backendErrors.length === 0) {
        backendErrors.push(details.map(detail => detail instanceof Error
          ? detail.message
          : String(detail)).join(' ').slice(0, 300));
      }
      previousConsoleError.apply(console, details);
    };
    renderer.debug.onShaderError = (...details) => {
      previousShaderError?.(...details);
      throw new Error('v2 terrain WebGL shader failed backend preflight');
    };
    scene.add(batch.group);
    groupInstalled = true;
    if (device?.pushErrorScope) {
      device.pushErrorScope('validation');
      errorScopePushed = true;
    }
    await renderer.compileAsync(batch.group, camera, scene);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    await waitForSubmittedGpuWork();
    const gl = renderer.backend?.gl;
    if (gl?.getError) {
      const glError = gl.getError();
      if (glError !== gl.NO_ERROR) {
        throw new Error(`v2 terrain WebGL preflight failed with GL error ${glError}`);
      }
    }
    if (errorScopePushed) {
      errorScopePushed = false;
      const gpuError = await device.popErrorScope();
      if (gpuError) throw new Error(`v2 terrain WebGPU preflight failed: ${gpuError.message}`);
    }
    if (backendErrors.length > 0) {
      throw new Error(`v2 terrain backend preflight logged an error: ${backendErrors[0]}`);
    }
  } catch (error) {
    preflightError = error;
  } finally {
    /* Restore every synchronous hook/resource before the only asynchronous
       cleanup. A rejected popErrorScope must not leave console interception,
       the offscreen target or the temporary group installed. */
    try { console.error = previousConsoleError; } catch (error) { preflightError ||= error; }
    try { renderer.debug.onShaderError = previousShaderError; } catch (error) { preflightError ||= error; }
    if (groupInstalled) {
      try { batch.group.removeFromParent(); } catch (error) { preflightError ||= error; }
    }
    try { renderer.setRenderTarget(previousTarget); } catch (error) { preflightError ||= error; }
    try { target.dispose(); } catch (error) { preflightError ||= error; }
    /* The offscreen proof is not an application frame. Leaving its draw in
       renderer.info makes the first visible-frame telemetry over-report. */
    try { renderer.info?.reset?.(); } catch (error) { preflightError ||= error; }
    if (errorScopePushed) {
      errorScopePushed = false;
      try { await device.popErrorScope(); } catch (error) { preflightError ||= error; }
    }
  }
  if (preflightError) throw preflightError;
}

/* Do not omit a single legacy vertex until the complete, material-decorated
   v2 frontier has proved that it can be installed as one draw. */
/* A published graph that reaches past the course window -- nested rings of
   Lantmäteriet data to a 16 km root -- becomes the ONLY terrain: the streaming
   runtime draws it in the pilot's bridge and the legacy CORE, MID and FAR
   rings are never built, so there is no seam between two sources anywhere.
   The pilot source still supplies its 1 m sampler and the surface atlas.
   Loaded dynamically so a flagless visit never downloads it. */
const BOOTQ_TILEGRACE = new URLSearchParams(location.search).get('tilegrace');
/* The same terrain on a phone as on the desktop, on either backend: native
   tiles, one pixel of screen error and the desktop tile budget at every quality
   (engine/terrain-detail.mjs). `mobile` below sets only streaming concurrency,
   how many unused tiles stay cached and how the tile texture grows. */
const TERRAIN_DETAIL = playerTerrainDetail(location.search);
if (V2_WORLD) {
  terrainV2.configure({
    backend: IS_GPU ? 'webgpu' : 'webgl2',
    mobile: LOWQ,
    /* the pilot's course window took 64 tiles in one draw; a world of rings
       refines the course to 1 m AND keeps the horizon resident */
    profile: TERRAIN_DETAIL.profile,
    /* ?tilegrace=<ms>: how long an unwanted tile stays resident (0 is the before: released on the next plan, its coarse parent drawn while it loads again) */
    releaseGraceMilliseconds: Number.isFinite(parseInt(BOOTQ_TILEGRACE, 10)) ? parseInt(BOOTQ_TILEGRACE, 10) : undefined,
  });
}
/* Every v2 height frontier has vertex-colour-free BVCH terrain and therefore
   needs the same procedural ground tint. The fixed Ribbingsfors frontier does
   not cover the horizon, but its 1 m CORE still must not become flat C.rough;
   fillGroundTintTextures falls back to the compatibility DEM outside the
   frontier's own sampler. */
const GROUND_TINT = TERRAIN_PREVIEW.ready ? createGroundTintTextures() : null;
/* THE SEA LIDINGÖ MEASURED IS A MASK TOO. Its polygons are drawn as sheets a
   hand's width over the laser's flat sea plate (0.10 m at every ring level,
   measured), and a measured-only course takes no polygon offset and lets the
   terrain win a depth tie -- so at a kilometre, where the phone's 24-bit
   buffer quantises the two to one value, the plate won in bands and the fjärd
   read as horizontal stripes of land and water that flickered with the
   camera. Same fault as the Norrfällsviken ocean, same answer: where a
   measured polygon says water, the terrain fragment under it is not drawn.
   Nothing is carved and no level moves; the coverage is the polygons
   themselves, eroded a cell from every shore, and the material still keeps
   every fragment above the sea band. */
const SOURCE_WATER_COVERAGE = await (async () => {
  if (!V2_WORLD || !LIDINGO_WATER_LOADING || COASTAL_WATER) return null;
  const context = await LIDINGO_WATER_LOADING;
  if (context.error) return null;
  const world = V2_SELECTION.graph?.ground.bounds, origin = TERRAIN_PREVIEW_CONFIG?.legacyOriginEpsg3006;
  if (!world || !origin) return null;
  const started = performance.now();
  const field = context.mod.buildSourceWaterCoverage(context.data, {
    bounds: { x0: world.minEasting - origin.easting, x1: world.maxEasting - origin.easting,
      z0: origin.northing - world.maxNorthing, z1: origin.northing - world.minNorthing },
    bodies: M.water.filter(w => !w.stream && w.ring?.length >= 3).map(w => ({ ring: w.ring, level: w.level })),
    spacing: 16,
  });
  span('source water coverage: terrain mask under the measured sea', started, { cells: field.cells });
  console.info(`source water coverage: ${field.polygons} polygons at or under ${field.seaLevel} m, ${field.hectares} ha of terrain masked at ${field.spacing} m`);
  return field;
})();
const COASTAL_TERRAIN_MASK = V2_WORLD ? createCoastalTerrainMask(COASTAL_WATER ?? SOURCE_WATER_COVERAGE, { shore: SEA_SHORE_FIELD }) : null;
if (TERRAIN_PREVIEW.ready) {
  /* Every quality draws native terrain. ?terrainStride=2 is the reduced grid
     low WebGL2 drew until 24 September: ring grounds keep every native course
     vertex and simplify the refinable levels with rebuilt morphs. */
  const renderStride = TERRAIN_DETAIL.renderStride;
  const prepareStarted = performance.now();
  const decorateGround = CUP_MASK.wrap(createV2GroundMaterialDecorator({
    /* exact fields from the vectors outrank anything compiled from a mask */
    atlas: groundAtlas?.exactEdges ? groundAtlas : (TERRAIN_PREVIEW.surfaceAtlas || groundAtlas), DETAIL, C, SHADE,
    graphicsPolish: GRAPHICS_POLISH, surfaceRelief: SURFACE_RELIEF,
    debugMode: surfaceDebugMode, tint: GROUND_TINT,
    uSun,
    cutTone: CUT_TONE_STRENGTH,
    mowStrength: MOWING.strength,
    /* stripes fade by the pixel across them; ?mowfade=iso is the before, by its whole footprint */
    mowFade: new URLSearchParams(location.search).get('mowfade') === 'iso' ? 'iso' : 'across',
    surfaceGloss: SURFACE_GLOSS, surfaceEdges: SURFACE_EDGES, groundRelief: GROUND_RELIEF_ON,
    acrossEdges: GROUND_EDGES_ON, stripeReach: STRIPE_REACH_ON, hardGround: HARD_GROUND_ON,
    turfGrain: TURF_GRAIN_ON, groundWear: GROUND_WEAR_ON, bareGround: BARE_GROUND_ON, sandBowl: SAND_BOWL_ON,
    /* the tour turf's grain and bump (turf-look.mjs); ?turf=painted is the before */
    turf: TOUR_TURF,
    turfLight: TURF_LIGHT,
    wornGround: WORN_GROUND,
    lieContact: LIE_CONTACT,
    winterFinish: WINTER_FINISH,
    surfaceMaterials: await surfaceMaterialsReady,
    /* the grain's screen-derivative bump: off, since on detail finer than a pixel it sparkled
       (measured 3 November: 6x the aliasing of the grain alone); ?turfbump=1 draws it */
    turfBump: new URLSearchParams(location.search).get('turfbump') === '1',
  }));
  const preparation = await terrainV2.prepare({
    coreGrid: CORE,
    renderStride,
    decorateMaterial: COASTAL_TERRAIN_MASK ? COASTAL_TERRAIN_MASK.wrap(decorateGround) : decorateGround,
    legacySurfaceAtlas: TERRAIN_PREVIEW.surfacePolicy === 'legacy-ground-atlas'
      ? groundAtlas
      : null,
    preflight: preflightTerrainPreviewGpu,
    /* the coarse pyramid covers the world within a few tiles; the fine
       frontier streams in behind the rest of the boot and is awaited before
       'klar', so the first frame is the same and the wait overlaps the work */
    settle: 'coverage',
  });
  span('v2 prepare (worker, first frontier coverage, preflight)', prepareStarted);
  if (preparation.ok && terrainV2.kind !== 'graph') {
    /* A fixed frontier is a square of one material inside a world of another,
       and the seam is two separate things. The HEIGHT step is a property of
       the ground: a config that has measured one declares a blend width and
       the legacy mesh eases onto the frontier's edge over that band. The
       COLOUR step is a property of the engine and applies to every fixed
       frontier: the legacy rings paint groundAt's vertex colour, squared,
       under horizon AO, grass sheen and back-scatter, while the tiles paint
       the same groundAt colour through the tint rasters with a linear share
       and a different detail amplitude -- so the same forest floor reads
       brown-olive outside the window and green inside it. Both were first
       gated on Johannesberg's blend width, so Ribbingsfors, whose pack is cut
       from the same laser DTM and never declared one, kept the square. */
    if (TERRAIN_PREVIEW_CONFIG.legacyBoundaryBlendMetres) {
      terrainBoundaryTransition = createLegacyTerrainTransition({
        bounds: TERRAIN_PREVIEW.bounds,
        bridge: TERRAIN_PREVIEW.bridge,
        heightAtGrid: TERRAIN_PREVIEW.heightAtGrid,
        widthMetres: TERRAIN_PREVIEW_CONFIG.legacyBoundaryBlendMetres,
      });
    }
    // Both sides must use the same palette, texture detail and colour response.
    // The older vertex-colour material made the square visible even when its
    // geometry met the frontier. The shared tint also covers the surroundings.
    frontierSurroundMaterial = decorateGround(new THREE.MeshStandardNodeMaterial({
      metalness: 0, vertexColors: false,
    }));
  }
  if (preparation.ok && GROUND_TINT) {
    /* a ground whose beds were not carved from the rings at boot (a fixed frontier) reads its
       lakes now, off the ground as drawn, so the bank's colour below knows them too */
    reachWaters(M.water, (x, z) => terrainH(x, z));
    const tintStarted = performance.now();
    const restored = applyPreparedGroundTint(GROUND_TINT, await PREPARED_TINT_LOADING);
    if (!restored) fillGroundTintTextures(GROUND_TINT, (x, z) => terrainV2.constructionHeightAt(x, z));
    BOOT_PERF.preparedTint = restored;
    span('ground tint rasters (near 6 m + far 24 m)', tintStarted);
    if (new URLSearchParams(location.search).get('bakeTint') === '1') {
      if (!TINT_INPUTS_READY) throw new Error('Cannot publish ground tint from degraded course inputs');
      // The publisher runs this exact production calculation, after the same
      // terrain preflight. No second implementation of palette/water rules.
      window.__GROUND_TINT_BAKE__ = { identity: await TINT_IDENTITY, variant: TINT_VARIANT,
        revision: COURSE_SOURCE_REVISION, layers: ['near', 'far'].map(name => {
          const layer = GROUND_TINT[name];
          return { n: layer.n, dx: layer.dx, bounds: layer.bounds, bytes: layer.texture.image.data };
        }) };
      await new Promise(() => {}); // Dedicated publishing page closes here.
    }
  }
  if (!preparation.ok) {
    const failure = terrainV2.rendererState;
    throw new Error(`banans v2-terräng kunde inte förberedas. Ladda om för att försöka igen. ${failure.error}`);
  }
}

const makeCoreMesh = geometry => {
  const mesh = new THREE.Mesh(geometry, frontierSurroundMaterial || turfMat);
  mesh.userData.tag = 'core';
  mesh.receiveShadow = true; mesh.castShadow = true;
  return mesh;
};
const coreStatsBefore = Object.freeze({ verts: stats.verts, tris: stats.tris });
let coreGeometry = null;
let coreMesh = null;
if (V2_VEGETATION_LOADING) {
  try {
    const vegWaitStarted = performance.now();
    V2_VEGETATION = await V2_VEGETATION_LOADING;
    span('v2 vegetation: wait for chunk load', vegWaitStarted);
  } catch (error) {
    const detail = String(error?.message || error).slice(0, 300);
    throw new Error(`banans v2-vegetation kunde inte verifieras. Ladda om för att försöka igen. ${detail}`);
  }
}
if (terrainV2.preparation) {
  try {
    if (terrainV2.kind === 'graph') {
      /* the world adapter draws everything; no legacy ground is built at all */
      builtTerrain.core = null;
      scene.add(terrainV2.group);
      const terrainWorldRender = terrainV2.activate();
      setTerrainPreviewBadge(IS_GPU ? 'WebGPU' : 'WebGL2', 'ready', terrainWorldRender.meshResolutionMetres);
    } else {
    const terrainPreviewPrepared = terrainV2.preparation;
    /* The 8 m legacy guard participates in normal generation, then the existing
       full-preview clip hides it before the v2 batch is installed. */
    coreGeometry = await buildTerrain(CORE, terrainPreviewPrepared.plan.innerBounds, true);
    const legacyBuild = coreGeometry.userData.legacyBaseGrid;
    const cut = cutTerrainPreviewRect(
      coreGeometry, TERRAIN_PREVIEW.bounds, TERRAIN_PREVIEW.bridge,
    );
    stats.tris += cut.triangleDelta;
    stats.verts += cut.addedVertices;
    coreMesh = makeCoreMesh(coreGeometry);
    applyV2BridgeTransform(terrainV2.group, TERRAIN_PREVIEW.bridge);
    scene.add(coreMesh, terrainV2.group);
    const terrainPreviewRender = terrainV2.activate({ legacyBuild, cut });
    setTerrainPreviewBadge(
      IS_GPU ? 'WebGPU' : 'WebGL2', 'ready',
      terrainPreviewRender.meshResolutionMetres,
    );
    }
  } catch (error) {
    terrainV2.fail(error);
    terrainBoundaryTransition = null;
    frontierSurroundMaterial?.dispose();
    frontierSurroundMaterial = null;
    coreMesh?.removeFromParent();
    coreGeometry?.dispose();
    coreMesh = null;
    coreGeometry = null;
    stats.verts = coreStatsBefore.verts;
    stats.tris = coreStatsBefore.tris;
    builtTerrain.core = null;
    throw new Error(`banans v2-terräng kunde inte visas. Ladda om för att försöka igen. ${String(error?.message || error).slice(0, 300)}`);
  }
} else {
  throw new Error('banans v2-terräng är inte redo. Ladda om för att försöka igen.');
}

await tick('bygger terrängen', 0.26);
/* MID's hole is normally CORE's footprint, because CORE is what covers the
   middle. The wide v2 frontier reaches PAST CORE, so when it is serving, MID
   must open its hole to the pilot instead or the 12 m mesh surfaces through the
   1 m one. The hole is the pilot's inscribed axis-aligned rectangle, since that
   is all buildTerrain can omit; the rotation overhang beyond it is removed the
   same way it is from CORE, by the rotated triangle cut. */
if (terrainV2.kind === 'graph' && terrainV2.active) {
  /* the world graph carries the middle and the horizon; nothing Terrarium is drawn */
  await tick('bygger horisonten', 0.34);
} else {
const midHole = terrainV2.active && TERRAIN_PREVIEW.legacyBounds
  ? under(TERRAIN_PREVIEW.legacyBounds, 24)
  : under(CORE, 24);
const midGeometry = await buildTerrain(MIDR, midHole, true);
if (terrainV2.active && TERRAIN_PREVIEW.legacyBounds) {
  const cut = cutTerrainPreviewRect(midGeometry, TERRAIN_PREVIEW.bounds, TERRAIN_PREVIEW.bridge);
  stats.tris += cut.triangleDelta;
  stats.verts += cut.addedVertices;
}
const midMesh = new THREE.Mesh(midGeometry, frontierSurroundMaterial || turfMat);
midMesh.userData.tag = 'mid';
midMesh.receiveShadow = true;
scene.add(midMesh);

await tick('bygger horisonten', 0.34);
const farMesh = new THREE.Mesh(await buildTerrain(FARR, under(MIDR, 72), false), frontierSurroundMaterial || turfMat);
farMesh.userData.tag = 'far';
scene.add(farMesh);
}

/* Place the v2 batch in the legacy world. The tiles are cut on the EPSG:3006
   grid, whose north is 3.5 degrees off the legacy frame's true north here, and
   whose metre differs from the legacy frame's by a few parts in ten thousand --
   see engine/geodetic-frame.mjs. Composed as scale-after-rotation, which a
   Group's own T*R*S cannot express when the scale is anisotropic. */
function applyV2BridgeTransform(group, bridge) {
  if (!group) return;
  if (!Number.isFinite(bridge?.rotationRadians) || !Number.isFinite(bridge?.scaleX) ||
      !Number.isFinite(bridge?.scaleZ)) {
    throw new TypeError('the v2 terrain group needs the legacy grid bridge');
  }
  const cos = Math.cos(bridge.rotationRadians), sin = Math.sin(bridge.rotationRadians);
  group.matrix.set(
    bridge.scaleX * cos, 0, -bridge.scaleX * sin, 0,
    0, 1, 0, 0,
    bridge.scaleZ * sin, 0, bridge.scaleZ * cos, 0,
    0, 0, 0, 1,
  );
  group.matrixAutoUpdate = false;
  group.updateMatrixWorld(true);
}

/* Subtract the exact rotated footprint, retaining every outside portion of a
   crossing triangle. Whole-triangle centroid rejection left sawtooth holes.
   Sample new edge vertices at the native spacing to meet the measured mesh. */
function cutTerrainPreviewRect(geometry, bounds, bridge) {
  return clipLegacyTerrainGeometry(geometry, bounds, bridge, {
    boundarySpacing: terrainV2.preparation?.renderResources?.[0]?.sampleSpacingMetres ?? 1,
    heightAt: (x, z) => {
      const [gx, gz] = bridge.toGrid(x, z);
      // Rectangle subtraction can also split a triangle along an edge's
      // extension. That exterior partition keeps its interpolated height.
      if (gx < bounds.x0 - 1e-6 || gx > bounds.x1 + 1e-6 ||
          gz < bounds.z0 - 1e-6 || gz > bounds.z1 + 1e-6) return Number.NaN;
      const sample = TERRAIN_PREVIEW.heightAtGrid(
        Math.max(bounds.x0, Math.min(bounds.x1, gx)),
        Math.max(bounds.z0, Math.min(bounds.z1, gz)),
      );
      return Number.isFinite(sample) ? sample : sample?.height;
    },
  });
}

/* From here onward every surface, water-depth probe, vegetation/object base,
   camera constraint and interaction ray follows the visible ground contract. */
visibleGroundHeightAt = groundHeightSampler.heightAt;
// Install before vegetation, railway and distant-building batches so each
// successfully loaded landmark can replace all of its legacy representations.
if (SCENERY?.loadLandmarks) {
  landmarkArchitecture = await SCENERY.loadLandmarks({
    THREE, scene, courseSlug: CMETA.slug, demH,
    baseUrl: new URL(import.meta.env.BASE_URL, location.href).href,
    signal: landmarkAbortController.signal,
  });
  stats.landmarkModels = landmarkArchitecture.report;
  for (const root of landmarkArchitecture.roots || []) paintBuildingModel(root);
  stats.draws += landmarkArchitecture.report.meshes;
  stats.tris += landmarkArchitecture.report.triangles;
}

/* ------------------------------------------------- conforming course surfaces
   A 4 m grid cannot hold the edge of a green: it would be a staircase. So every
   mown outline is triangulated on its own and laid a few centimetres over the
   ground, which is what makes the difference between a course and a coloured map. */
function triangulate(ring) {
  const pts = ring.map(p => new THREE.Vector2(p[0], p[1]));
  try { return THREE.ShapeUtils.triangulateShape(pts, []); } catch { return []; }
}
/* the same with holes: the vertices are the outline's then each hole's, closing points
   dropped (as triangulateShape drops them), and the faces index that list */
function triangulateWithHoles(ring, holes) {
  const open = r => (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r);
  const outer = open(ring), inner = holes.map(open);
  const v2 = r => r.map(p => new THREE.Vector2(p[0], p[1]));
  let faces;
  try { faces = THREE.ShapeUtils.triangulateShape(v2(outer), inner.map(v2)); } catch { faces = []; }
  return { verts: [...outer, ...inner.flat()], faces };
}
/* split until no edge is longer than `maxEdge`, so the patch follows the ground it
   is laid on instead of tenting over it */
function subdivide(verts, faces, maxEdge) {
  let V = verts.map(v => v.slice()), F = faces.map(f => f.slice());
  for (let pass = 0; pass < 5; pass++) {
    const mid = new Map(), nv = V, nf = [];
    let split = false;
    const key = (a, b) => a < b ? a + '_' + b : b + '_' + a;
    const midOf = (a, b) => {
      const k = key(a, b);
      if (mid.has(k)) return mid.get(k);
      const i = nv.length;
      nv.push([(V[a][0] + V[b][0]) / 2, (V[a][1] + V[b][1]) / 2]);
      mid.set(k, i); return i;
    };
    for (const [a, b, c] of F) {
      const ab = hyp(V[a], V[b]), bc = hyp(V[b], V[c]), ca = hyp(V[c], V[a]);
      if (Math.max(ab, bc, ca) <= maxEdge) { nf.push([a, b, c]); continue; }
      split = true;
      const m1 = midOf(a, b), m2 = midOf(b, c), m3 = midOf(c, a);
      nf.push([a, m1, m3], [m1, b, m2], [m3, m2, c], [m1, m2, m3]);
    }
    V = nv; F = nf;
    if (!split) break;
  }
  return { V, F };
}

/* minimum-area oriented box of a ring: car rows run along it, gable ridges ride it */
function obb2(ring) {
  if (ring.length < 3) return null;
  let best = null;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
    const ang = Math.atan2(bz - az, bx - ax);
    const c = Math.cos(ang), s = Math.sin(ang);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [x, z] of ring) {
      const u = x * c + z * s, v = -x * s + z * c;
      if (u < u0) u0 = u; if (u > u1) u1 = u;
      if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) {
      const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
      best = { area, cx: um * c - vm * s, cz: um * s + vm * c,
               hw: (u1 - u0) / 2, hd: (v1 - v0) / 2, ang };
    }
  }
  if (best && best.hd > best.hw) {                     /* long axis is always hw */
    const t = best.hw; best.hw = best.hd; best.hd = t;
    best.ang += Math.PI / 2;
  }
  return best;
}

/* The rendered ground is NOT terrainH: it is terrainH sampled on the 4 m core grid
   and linearly interpolated across each triangle (split on the b-c diagonal, the
   same way buildTerrain indexes them). A conforming overlay must hug THAT surface:
   in a dished bunker the grid's chords ride well above the analytic curve, and an
   overlay lifted 3 cm off the curve had the terrain's grass triangles surfacing
   through the middle of the sand. Corner heights are memoised -- neighbouring
   overlay vertices share cells, so this costs about what one terrainH call did. */
function meshH(x, z) {
  return renderedGroundH(x, z);
}

/* Rings arrive as surveyed polygons: straight runs between vertices metres apart,
   and a mown edge drawn as straight segments reads as a zigzag -- the sharp lines
   the phone photo of the island 14th circles. Two rounds of corner-cutting turn
   every overlay boundary into the smooth curve a mower actually leaves. Rings that
   are already dense stay as they are. */
function chaikin(ring, rounds = 2) {
  let r = ring;
  for (let k = 0; k < rounds && r.length < 220; k++) {
    const out = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25],
               [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    r = out;
  }
  return r;
}

function surfaceMesh(rings, lift, maxEdge, shade, conservative) {
  const pos = [], col = [], det = [], bmp = [], gls = [], str = [], mow = [], idx = [];
  for (const surface of rings) {
    const providedRings = !Array.isArray(surface) && surface.rings;
    const ring0 = providedRings ? providedRings[0] : Array.isArray(surface) ? surface : surface.ring;
    // Source rings must not receive a second Chaikin pass in legacy overlays.
    // Explicit polygon holes and per-surface shade overrides remain intact.
    const exactRings = providedRings || (M.infra.preserveMappedBoundaries === true ? [ring0] : null);
    const surfaceShade = Array.isArray(surface) ? shade : (surface.shade || shade);
    if (ring0.length < 3) continue;
    const ring = exactRings ? ring0 : chaikin(ring0);
    const polygon = exactRings || [ring];
    const faces = exactRings
      ? THREE.ShapeUtils.triangulateShape(ring.map(p => new THREE.Vector2(...p)), polygon.slice(1).map(r => r.map(p => new THREE.Vector2(...p))))
      : triangulate(ring);
    if (!faces.length) continue;
    const { V, F } = subdivide(polygon.flat(), faces, maxEdge);
    const base = pos.length / 3;
    for (const [x, z] of V) {
      /* conservative: matching heights AT the vertices is not enough where the
         grid surface is convex BETWEEN them -- the bunker lip is a 4 m crease,
         and an overlay chord crossing it cut below the ridge, so the terrain
         surfaced through the sand as green gashes. Sampling a small neighbourhood
         and keeping the max rides the overlay over every crease it can span. */
      const h = conservative
        ? Math.max(meshH(x, z),
                   meshH(x + 1.6, z), meshH(x - 1.6, z), meshH(x, z + 1.6), meshH(x, z - 1.6),
                   meshH(x + 1.15, z + 1.15), meshH(x - 1.15, z + 1.15),
                   meshH(x + 1.15, z - 1.15), meshH(x - 1.15, z - 1.15))
        : meshH(x, z);
      const g = surfaceShade ? surfaceShade(x, z, h) : groundAt(x, z, h);
      const ao = horizonAO(x, z, h);
      /* the rim seals: a boundary vertex tucks below the terrain instead of
         floating a lift above it, so a grazing view never sees the dark gap
         under the overlay's edge -- the same lesson as the LoD skirts */
      const bd = exactRings ? polygon.some(r => Math.abs(ringSD(x, z, r)) < 0.05) : ringSD(x, z, ring) > -0.05;
      // Physical mats keep their entire measured footprint above the pad. Turf
      // overlays still bury the rim to seal their edge against the terrain.
      pos.push(x, bd && !surface.raisedBoundary ? meshH(x, z) - 0.06 : h + lift, z);
      col.push(g.col[0] * ao, g.col[1] * ao, g.col[2] * ao);
      det.push(g.det); bmp.push(g.bmp); gls.push(g.gls); str.push(g.str);
      mow.push(g.mow || 0, g.mowK || 0);
    }
    for (const [a, b, c] of F) idx.push(base + a, base + c, base + b);
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aDet', new THREE.Float32BufferAttribute(det, 1));
  g.setAttribute('aBmp', new THREE.Float32BufferAttribute(bmp, 1));
  g.setAttribute('aGls', new THREE.Float32BufferAttribute(gls, 1));
  g.setAttribute('aStr', new THREE.Float32BufferAttribute(str, 1));
  g.setAttribute('aMow', new THREE.Float32BufferAttribute(mow, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  stats.verts += pos.length / 3; stats.tris += idx.length / 3;
  return g;
}

await tick('lägger fairways och greener', 0.44);

/* The overlays must not reuse the terrain's classifier. That one fades a surface out
   over several metres, which is right for a 4 m grid that cannot hold an edge and
   wrong here: an outline that has been cut on the ground has an edge, and running the
   soft classifier over it would blur back in exactly the crispness these meshes exist
   to provide. */
const shadeGreen = hole => (x, z) => ({
  col: C.green.slice(), det: 2.85, bmp: 0.13, gls: 0.42, str: 0.85,
  mow: hole ? -ringSD(x, z, hole.green.ring) : (x + z) * 0.7071, mowK: 4.19,
});
const shadeTee = () => (x, z) => ({
  col: C.tee.slice(), det: 2.2, bmp: 0.22, gls: 0.4, str: 1.3,
  mow: (x - z) * 0.7071, mowK: 2.86,
});
const shadeSand = (x, z) => {
  const g = fbm(x * 0.3, z * 0.3, 2) * 0.05;
  /* the raked centre is palest; toward the wall under the lip the sand darkens
     and warms -- the occlusion of a cut hazard, which a light grid this coarse
     cannot shade on its own. sd is distance to the bunker's own edge. */
  let sd = -9;
  for (const b of BI.at(x, z)) sd = Math.max(sd, bunkerSignedDistance(x, z, b, ringSD));
  const wall = smooth(-1.5, -0.05, sd);
  const k = 0.95 + g;
  return { col: [C.sand[0] * k * (1 - wall * 0.14), C.sand[1] * k * (1 - wall * 0.20), C.sand[2] * k * (1 - wall * 0.28)],
           det: 2.3, bmp: 0.6, gls: 0.13, str: 0, mow: 0, mowK: 0 };
};

// Sites replacing parking as well as architecture load after terrain, before
// any replacement surfaces are batched. Failure retains the complete fallback.
if (SCENERY?.loadFacilitiesBeforeSurfaces) await installFacilityArchitecture();
// The v2 material owns every played surface, including parking.

/* Dated facility footprints retain corners and interior exclusions. Mats
   are individually mapped objects; the surrounding platform is a separate surface. */
{
  const groups = new Map();
  for (const feature of M.scenery.mappedFeatures || []) {
    if (feature.kind === 'mown_approach') continue; // drawn at the semi-rough tier above
    if (feature.kind === 'waste_sand') continue;    // the ground's own class (SURFACE.WASTE); a gravel sheet over it greyed with distance
    if (SCENERY?.customMappedKinds?.includes(feature.kind)) continue;
    if (!feature.rings?.[0]?.length) continue;
    const pathSurface = mappedPathSurface(feature);
    const inAtlas = pathSurface !== null || feature.kind === 'practice_green' || isTurfRangeTarget(feature) || feature.kind === 'range_bunker' || feature.kind === 'practice_bunker' || (feature.kind === 'range_tee_pad' && feature.material === 'unverified-turf-surface');
    if (inAtlas) continue;
    const key = JSON.stringify([feature.kind, feature.material ?? null]);
    const group = groups.get(key) || { kind: feature.kind, material: feature.material, polygons: [] };
    group.polygons.push({ rings: feature.rings, raisedBoundary: feature.kind === 'range_mat',
      shade: pathSurface !== null
        ? () => ({ col: (pathSurface === SURFACE.ASPHALT ? C.aspL : C.gravel).slice(), det: 1.3, bmp: 0.08, gls: 0.1, str: 0 })
        : feature.material === 'mixed-hardstanding-and-mats'
        ? () => ({ col: C.gravel.slice(), det: 1, bmp: 0.1, gls: 0.12, str: 0 }) : undefined });
    groups.set(key, group);
  }
  for (const { kind, material, polygons } of groups.values()) {
    const isSand = kind === 'range_bunker' || kind === 'practice_bunker';
    const isMat = kind === 'range_mat';
    const turfTarget = isTurfRangeTarget({ kind, material });
    const shade = kind === 'practice_green' || turfTarget ? shadeGreen(null)
      : isSand ? shadeSand
        : isMat ? () => ({ col: L(0x43675a), det: 2.4, bmp: 0.04, gls: 0.1, str: 0 })
          : kind === 'range_tee_pad' ? shadeTee()
            : () => ({ col: kind === 'range_target_surface' ? (material === 'dark-marker' ? L(0x45473c) : [0.62, 0.62, 0.58]) : C.gravel.slice(), det: 1, bmp: 0.1, gls: 0.12, str: 0 });
    // The 3.5 cm separation from the platform is a rendering estimate, not a
    // surveyed mat thickness. Keep the exact quad; never sink its boundary.
    const g = surfaceMesh(polygons, isMat ? 0.12 : 0.085, isMat ? 0.5 : 1.0, shade, false);
    if (!g) continue;
    const order = isMat ? 7 : 6;
    const naturalSurface = kind === 'practice_green' || turfTarget
      || (kind === 'range_tee_pad' && material !== 'mixed-hardstanding-and-mats');
    const mesh = new THREE.Mesh(g, nudged(order, isSand ? makeSand : naturalSurface ? makeTurf : makeGravel));
    mesh.receiveShadow = true; mesh.renderOrder = order;
    const turfOverlay = mappedPathSurface({ kind, material }) !== null || kind === 'practice_green' || turfTarget || isSand || (kind === 'range_tee_pad' && polygons.some(p => !p.shade));
    mesh.userData.tag = turfOverlay ? 'legacy-surface-overlay' : 'mapped-facility-footprint';
    if (turfOverlay) stats.surfaceOverlays++;
    if (isMat) mesh.userData.verticalPlacement = 'estimated rendering offset; mat thickness unmeasured';
    if (kind === 'paved_path') mesh.userData.materialMeaning = 'explicit asphalt where documented; otherwise generic hard-surface display, physical material unverified';
    scene.add(mesh); stats.draws++;
  }
}

/* Parking keeps observed paving and polygon boundaries. Grounds with a
   mapped-only object inventory do not synthesize parked cars or heater posts. */
const carSpots = [];
const PARKING_RENDER_PROOFS = [];
{
  const lots = (M.infra.parking || []).filter((p, index) => p.ring && p.ring.length >= 3
    && !facilityArchitecture?.replacedParkingIndices?.has(index));
  stats.sourceParkingBatchIndices = lots.map(lot => M.infra.parking.indexOf(lot));
  stats.sourceParkingBatchIds = lots.map(lot => lot.id);
  PARKING_RENDER_PROOFS.push(...lots.map(lot => ({ id: lot.id || null, surface: parkingSurface(lot),
    renderer: 'terrain' })));
  const posts = [];
  for (const p of lots) {
    if (p.observedCars) {
      for (const { id, c: [x,z], yaw, roof } of surveyedParkingSpots(p)) {
        carSpots.push({ id, x, z, yaw, roof, h: terrainH(x,z) + 0.05 });
      }
      continue;
    }
    /* an entrance square is gravel without cars, and a motorhome lot gets its
       motorhomes from the scenery batch instead of cars */
    if (M.infra.objectPlacement === 'mapped-only' || p.cars === false || p.vehicles === 'motorhome') continue;
    const B = obb2(p.ring);
    if (!B || B.hw < 5) continue;
    const c = Math.cos(B.ang), s = Math.sin(B.ang);
    const rows = B.hd > 9 ? [-(B.hd - 3.1), B.hd - 3.1] : [0];
    for (const v of rows) {
      for (let u = -B.hw + 3; u <= B.hw - 3; u += 2.75) {
        const x = B.cx + u * c - v * s, z = B.cz + u * s + v * c;
        if (ringSD(x, z, p.ring) > -1.4) continue;
        if (facilityArchitecture?.report.status === 'loaded' && SCENERY?.isFacilityInterior?.(x, z, 2.5)) continue;
        const k = hash2(Math.round(x * 3), Math.round(z * 3));
        const hx = x + s * Math.sign(v || 1) * 2.3, hz = z - c * Math.sign(v || 1) * 2.3;
        posts.push(hx, terrainH(hx, hz) + 0.04, hz);
        if (k > 0.45) continue;
        carSpots.push({ x, z, yaw: -B.ang + (v >= 0 ? 0 : Math.PI) + (k - 0.2) * 0.08, h: terrainH(x, z) + 0.05 });
      }
    }
  }
  if (posts.length) {
    const pg = new THREE.CylinderGeometry(0.035, 0.04, 0.95, 5);
    pg.translate(0, 0.47, 0);
    const im = new THREE.InstancedMesh(pg, new THREE.MeshStandardNodeMaterial({
      color: new THREE.Color(0x3a3f45), roughness: 0.7 }), posts.length / 3);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(1, 1, 1);
    for (let k = 0; k < posts.length / 3; k++) {
      v3.set(posts[k * 3], posts[k * 3 + 1], posts[k * 3 + 2]);
      im.setMatrixAt(k, m4.compose(v3, q, s3));
    }
    im.instanceMatrix.needsUpdate = true;
    scene.add(im);
    stats.draws++;
  }
}


/* a car is two boxes; a car park is fifty of them in three colour buckets --
   or, since 3 November, the painted estate car (engine/golf-cart-prop.mjs,
   built in Blender) in the same places, its body in the same three paints with
   a little of each car's own, two instanced draws; ?props=0 is the boxes */
const PARKED_CARS_MODELLED = new URLSearchParams(location.search).get('props') !== '0';
const PARKED_CAR_LOADING = PARKED_CARS_MODELLED && (M.infra.objectPlacement !== 'mapped-only' || carSpots.length)
  ? loadPaintedProp({ asset: PARKED_CAR_ASSET, baseUrl: import.meta.env.BASE_URL })
    .catch(error => { console.warn('parked car:', error.message); return null; })
  : Promise.resolve(null);
{
  for (const r of M.infra.roads) {
    if (M.infra.objectPlacement === 'mapped-only' || r.kind !== 'trunk' || !r.oneway) continue;
    const { P } = resamp(r.line, 6);
    for (let i = 2; i < P.length - 2; i++) {
      if (hash2(Math.round(P[i][0]), Math.round(P[i][1])) > 0.045) continue;
      const b = Math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
      const off = (hash2(i, 7) - 0.5) * 1.6;
      const x = P[i][0] - Math.cos(b) * off, z = P[i][1] + Math.sin(b) * off;
      carSpots.push({ x, z, yaw: b, h: terrainH(x, z) + 0.2 });
    }
  }
  const carParts = carSpots.length ? await PARKED_CAR_LOADING : null;
  if (carParts) {
    const PAINTS = [[0xd8d9d6, 0xb4b6b8], [0x2b2d30, 0x6f7275], [0x7e2a24, 0x2a3a55]];
    const items = carSpots.map((csp, k) => {
      const pick = hash2(Math.round(csp.x * 5), Math.round(csp.z * 5));
      const bucket = pick < 0.55 ? 0 : pick < 0.85 ? 1 : 2;
      /* each bucket's two paints, and a little of each car's own between them */
      const colour = csp.roof ? new THREE.Color(CAR_ROOFS[csp.roof])
        : new THREE.Color(PAINTS[bucket][0]).lerp(new THREE.Color(PAINTS[bucket][1]), hash2(k, 31) * (bucket === 2 ? 1 : 0.35));
      const sc = csp.roof ? 1 : 0.94 + hash2(k, bucket) * 0.14;
      return { colour, matrix: new THREE.Matrix4().compose(new THREE.Vector3(csp.x, csp.h, csp.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), csp.yaw), new THREE.Vector3(sc, sc, sc)) };
    });
    scene.add(placePaintedProp(carParts, items, { name: 'parked-cars', tag: 'cars', roughness: 0.55, bodyRoughness: 0.32, bodyMetalness: 0.35 }));
    stats.draws += 2;
    stats.cars = carSpots.length;
  } else if (carSpots.length) {
    const body = mergeGeos([(() => { const g = new THREE.BoxGeometry(1.76, 0.6, 4.35); g.translate(0, 0.58, 0); return g; })(),
                            (() => { const g = new THREE.BoxGeometry(1.6, 0.52, 2.05); g.translate(0, 1.12, -0.15); return g; })()]);
    const palette = [0xd8d9d6, 0x2b2d30, 0x7e2a24];
    const buckets = new Map();
    for (const csp of carSpots) {
      const k = hash2(Math.round(csp.x * 5), Math.round(csp.z * 5));
      const colour = CAR_ROOFS[csp.roof] ?? palette[k < 0.55 ? 0 : k < 0.85 ? 1 : 2];
      if (!buckets.has(colour)) buckets.set(colour, []);
      buckets.get(colour).push(csp);
    }
    for (const [colour, list] of buckets) {
      const mat = new THREE.MeshStandardNodeMaterial({
        color: new THREE.Color(colour), roughness: 0.35, metalness: 0.55, flatShading: true });
      const im = new THREE.InstancedMesh(body, mat, list.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
      for (let k = 0; k < list.length; k++) {
        const csp = list[k];
        v3.set(csp.x, csp.h, csp.z);
        const sc = csp.roof ? 1 : 0.94 + hash2(k, palette.indexOf(colour)) * 0.14;
        s3.set(sc, sc, sc);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), csp.yaw);
        im.setMatrixAt(k, m4.compose(v3, q, s3));
      }
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = true;
      scene.add(im);
      stats.draws++;
    }
    stats.cars = carSpots.length;
  }
}
stats.authoredParkingCars = stats.facilities?.parkingCars?.count || 0;
stats.cars = (stats.cars || 0) + stats.authoredParkingCars;
stats.draws += stats.facilities?.parkingCars?.draws || 0;
stats.tris += stats.facilities?.parkingCars?.triangles || 0;

/* The surface atlas owns near-course road surfaces. Outside its coverage,
   narrow roads use terrain-draped ribbons; major roads also use these meshes
   for transparent lane paint. Only legacy special infrastructure opts into
   the old smoothed roadbed. Each cross-section has five vertices:
   verge - edge - centre - edge - verge. aMow carries (metres along, across/halfW)
   and aStr the paint mode for edge lines and 3/9 m lane dashes. */
function resamp(L, step) {
  const P = [], S = [];
  let s = 0;
  for (let i = 0; i < L.length - 1; i++) {
    const d = hyp(L[i], L[i + 1]);
    const n = Math.max(1, Math.ceil(d / step));
    for (let k = 0; k < n; k++) {
      P.push([lerp(L[i][0], L[i + 1][0], k / n), lerp(L[i][1], L[i + 1][1], k / n)]);
      S.push(s + d * k / n);
    }
    s += d;
  }
  P.push(L[L.length - 1]); S.push(s);
  return { P, S };
}
const ROAD_DRAPE_PROOFS = [];
const ROAD_RENDER_PROOFS = [];
function buildRoad(runs, asphalt) {
  const pos = [], col = [], det = [], bmp = [], gls = [], str = [], mow = [], idx = [];
  const measuredOnly = M.infra.terrainPlacement === 'measured-only';
  const measuredLift = 0.03; // Rendering separation only, never roadbed thickness.
  let ri = 0;
  for (const run of runs) {
    if (run.line.length < 2) continue;
    /* a run three kilometres out is sampled coarser than one under the player */
    const { P, S } = resamp(run.line, run.step || 3);
    if (P.length < 2) continue;
    const lift = run.lift + (ri++ % 8) * 0.004;
    const draped = measuredOnly || run.drape === true;
    /* Ordinary roads follow the ground. Legacy special infrastructure can
       retain grading, except on measured-only courses. */
    const hraw = draped ? [] : P.map(p => terrainH(p[0], p[1]));
    const hs = hraw.map((_, i) => {
      let a = 0, n = 0;
      for (let k = -8; k <= 8; k++) { const j = i + k; if (j >= 0 && j < hraw.length) { a += hraw[j]; n++; } }
      return Math.max(a / n, run.minH || -1e9);
    });
    const base = pos.length / 3;
    /* the verge feathers a road into the legacy 4 m terrain; a toned gravel
       run on the 1 m ground needs only a narrow pale shoulder, and the wide
       ground-coloured verge darkened by the terrain's ambient term was the
       "dark road" seen either side of the pale one */
    const vw = run.tone && !asphalt ? 0.7 : 2.2;
    /* A lane-paint run lies on the 1 m ground the atlas paints the road on, and
       is already sampled every metre ALONG it. Across, three vertices 3.2 m
       apart are a straight plank over a surface that changes facet every metre:
       wherever the ground bulges between two of them it rises through a 3 cm
       lift, and the edge line on the low side of a cambered road came out
       chopped into teeth one facet long (seen from above at Angso). The same
       metre, across. */
    const spans = (run.step || 3) <= 1 ? Math.max(2, Math.ceil(2 * run.w)) : 2;
    const OFF = [-run.w - vw,
      ...Array.from({ length: spans + 1 }, (_, k) => -run.w + 2 * run.w * k / spans),
      run.w + vw];
    const cols = OFF.length;
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const nx = -tz, nz = tx;
      for (const u of OFF) {
        const x = P[i][0] + nx * u, z = P[i][1] + nz * u;
        const verge = Math.abs(u) > run.w + 0.01;
        const crown = 0.05 * (1 - (u / run.w) ** 2);
        const h = draped ? terrainH(x, z) + measuredLift
                    : verge ? terrainH(x, z) + 0.03
                            : hs[i] + Math.max(0, crown) + lift;
        /* twelve terrain samples, so only the branches that shade by it pay for them: gravel takes no AO */
        let cc;
        if (verge && run.tone && !asphalt) {
          cc = run.tone.map(v => v * 0.98);
        } else if (verge) {
          const g = groundAt(x, z, h);
          const ao = horizonAO(x, z, h);
          cc = g.col.map((v, k2) => lerp(v, C.hard[k2], 0.3) * ao);
        } else if (asphalt) {
          const n2 = fbm(x * 0.09, z * 0.09, 2), ao = horizonAO(x, z, h);
          cc = run.tone.map(v => v * (1 + n2 * 0.10) * ao);
        } else if (run.tone) {
          /* compacted gravel is the palest ground there is, and it is never
             occluded the way turf under a bank is: measured in evening light
             the road rendered darker than the grass beside it (52 against 78)
             with the terrain's ambient term on it, so a toned gravel run
             takes no AO and sits a shade above the lots it joins */
          const n2 = fbm(x * 0.22, z * 0.22, 2);
          /* the lots are painted with this same colour, flat: the road must
             read as the same gravel, so no lift and only the grain */
          cc = run.tone.map(v => v * (0.97 + n2 * 0.06));
        } else {
          const n2 = fbm(x * 0.22, z * 0.22, 2), ao = horizonAO(x, z, h);
          cc = C.path.map(v => v * (0.94 + n2 * 0.10) * ao);
        }
        pos.push(x, h, z);
        col.push(cc[0], cc[1], cc[2]);
        det.push(verge ? 0.8 : 3.2); bmp.push(verge ? 0.9 : 0.34); gls.push(asphalt && !verge ? 0.3 : 0.16);
        str.push(verge ? 0 : (run.paint || 0));
        mow.push(S[i], verge ? Math.sign(u) * 1.8 : u / run.w);
      }
    }
    for (let i = 0; i < P.length - 1; i++)
      for (let k = 0; k < cols - 1; k++) {
        const a = base + i * cols + k;
        idx.push(a, a + 1, a + cols, a + cols, a + 1, a + cols + 1);
      }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aDet', new THREE.Float32BufferAttribute(det, 1));
  g.setAttribute('aBmp', new THREE.Float32BufferAttribute(bmp, 1));
  g.setAttribute('aGls', new THREE.Float32BufferAttribute(gls, 1));
  g.setAttribute('aStr', new THREE.Float32BufferAttribute(str, 1));
  g.setAttribute('aMow', new THREE.Float32BufferAttribute(mow, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (measuredOnly || runs.every(run => run.drape === true)) {
    // Inspect the Float32 vertices actually submitted to the renderer, including
    // both road edges and shoulders, against their own sampled ground positions.
    const p = g.getAttribute('position');
    let minimumOffset = Infinity, maximumOffset = -Infinity, maximumError = 0;
    for (let i = 0; i < p.count; i++) {
      const offset = p.getY(i) - terrainH(p.getX(i), p.getZ(i));
      minimumOffset = Math.min(minimumOffset, offset);
      maximumOffset = Math.max(maximumOffset, offset);
      maximumError = Math.max(maximumError, Math.abs(offset - measuredLift));
    }
    ROAD_DRAPE_PROOFS.push({ vertices: p.count, asphalt, expectedOffsetMetres: measuredLift,
      minimumOffsetMetres: minimumOffset, maximumOffsetMetres: maximumOffset,
      maximumOffsetErrorMetres: maximumError, syntheticGrading: false });
  }
  stats.verts += pos.length / 3; stats.tris += idx.length / 3;
  return g;
}

/* asphalt with its paint in the shader: aMow.y is across-the-road in half-widths,
   so the edge line sits at 0.90 on every road regardless of its width */
function makeAsphalt() { return createRoadAsphalt(DETAIL, { pebbles: TOUR_TURF }); }
function makeGravel() { return createRoadGravel(DETAIL, { pebbles: TOUR_TURF }); }

{
  const asphaltRuns = [], gravelRuns = [], dirtRuns = [], paintRuns = [];
  // The terrain owns the road's base surface wherever a surface atlas is
  // available. Only lane paint is overlaid there; opaque ribbons fill the
  // uncovered surroundings and the explicit legacy mesh fallback.
  /* ... and "available" means the atlas that is DRAWN. With exact edges that is
     the boot atlas even on a ground with published chunks, whose tiles reach
     further than CORE at their corners: asked of the chunks, a road out there
     would be called covered, get no ribbon, and be painted by nothing. */
  const painted = (x, z) => groundAtlas?.exactEdges ? groundAtlas.contains(x, z)
    : TERRAIN_PREVIEW.surfaceAtlas
      ? TERRAIN_PREVIEW.surfaceAtlas.contains(x, z)
      : !!groundAtlas?.contains(x, z);
  function addRoad(item, group = 'roads', step = 3) {
    if (item.tunnel || item.line.length < 2) return;
    const surface = roadSurface(item), asphalt = surface === SURFACE.ASPHALT;
    const trunk = item.kind === 'trunk', major = trunk || /^(secondary|tertiary)$/.test(item.kind);
    const halfWidth = group === 'paths' ? (item.kind === 'cycleway' ? 1.3 : 0.65)
      : group === 'tracks' ? (item.kind === 'service' ? 1.9 : 1.7)
        : trunk ? (item.oneway ? (item.lanes >= 2 ? 3.9 : 2.6) : 5) : major ? 3.2 : 2.7;
    const paint = asphalt && major ? (trunk && item.oneway && !(item.lanes >= 2) ? 1 : 2) : 0;
    const tone = asphalt ? (trunk ? C.aspT : C.aspL)
      : surface === SURFACE.DIRT || surface === SURFACE.MUD ? C.soil : C.gravel;
    const run = { w: mappedLineHalfWidth(item, halfWidth), paint, tone, lift: 0.03, drape: true, step };
    const parts = splitRoadCoverage(item.line, painted);
    const target = asphalt ? asphaltRuns : surface === SURFACE.DIRT || surface === SURFACE.MUD ? dirtRuns : gravelRuns;
    for (const line of parts.uncovered) target.push({ ...run, line });
    if (paint) for (const line of parts.covered) paintRuns.push({ ...run, line, step: 1 });
    ROAD_RENDER_PROOFS.push({ group, kind: item.kind, sourceSurface: item.surface || null,
      surface, paint, name: item.name || null, coveredSegments: parts.covered.length,
      opaqueSegments: parts.uncovered.length, draped: true });
  }
  for (const road of M.infra.roads) addRoad(road);
  /* the roads beyond the core extract -- the town's streets, the E4 through
     it, the connectors out to the villages -- as the same ribbons at a coarser
     step; a phone skips the streets. And the two tracks the record names: the
     trotting oval as a band of its own width inside its outer edge, the
     athletics track likewise, each ring offset toward its own centroid (both
     are convex ovals, which is all that offset is good for). */
  if (SURR) {
    for (const r of SURR.roads) {
      if (r.tunnel) continue;
      const minor = /^(residential|unclassified|living_street|pedestrian)$/.test(r.kind);
      if (LOWQ && minor) continue;
      for (const line of farRingRuns(r.line)) {
        addRoad({ ...r, line }, 'roads', minor ? 9 : 6);
        SURR_STATS.roads++; SURR_STATS.roadKm += polyLen(line) / 1000;
      }
    }
    for (const sp of SURR.sports) {
      if (sp.kind !== 'track' || !(sp.sport === 'horse_racing' || sp.sport === 'athletics')) continue;
      const horse = sp.sport === 'horse_racing';
      const half = horse ? 9 : 4.5;
      const c = centroidOf(sp.ring);
      const inner = sp.ring.map(([x, z]) => { const d = Math.hypot(c[0] - x, c[1] - z) || 1; return [x + (c[0] - x) / d * half, z + (c[1] - z) / d * half]; });
      const line = [...inner, inner[0]];
      if (!line.every(p => inFarRing(p[0], p[1]))) continue;
      gravelRuns.push({ line, w: half, lift: 0.10, tone: horse ? C.trackClay : C.trackRed, step: 4 });
      SURR_STATS.tracks++;
    }
    SURR_STATS.roadKm = Math.round(SURR_STATS.roadKm * 10) / 10;
  }
  for (const track of M.infra.tracks) addRoad(track, 'tracks');
  for (const path of M.infra.paths) addRoad(path, 'paths');
  const asphaltMat = nudged(2, makeAsphalt);
  const gravelMat = nudged(2, makeGravel);
  const dirtMat = nudged(2, () => createRoadGravel(DETAIL, { pebbles: TOUR_TURF, earth: true }));
  const paintMat = nudged(2, () => createRoadAsphalt(DETAIL, { paintOnly: true }));
  for (const [runs, asphalt, mat, name] of [[asphaltRuns, true, asphaltMat, 'asphalt'],
      [gravelRuns, false, gravelMat, 'gravel'], [dirtRuns, false, dirtMat, 'dirt'],
      [paintRuns, true, paintMat, 'markings']]) {
    const geometry = buildRoad(runs, asphalt);
    if (!geometry) { mat.dispose(); continue; }
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.name = 'roads-' + name;
    mesh.userData.tag = 'roads';
    mesh.receiveShadow = true; mesh.renderOrder = name === 'markings' ? 2 : 1;
    scene.add(mesh);
    stats.draws++;
  }

  /* The 2+1's wire-rope median: the single most recognisable feature of a Swedish
     trunk road. Midpoints between antiparallel one-way roadbeds within 13 m. */
  const ows = M.infra.roads.filter(r => r.kind === 'trunk' && r.oneway)
    .map(r => resamp(r.line, 6));
  const barPts = [];
  for (let a = 0; a < ows.length; a++) {
    const A = ows[a];
    for (let i = 0; i < A.P.length - 1; i++) {
      const p = A.P[i];
      const tb = A.P[i + 1];
      const bx = tb[0] - p[0], bz = tb[1] - p[1];
      let best = null, bd = 13;
      for (let b = 0; b < ows.length; b++) {
        if (b === a) continue;
        const B = ows[b];
        for (let j = 0; j < B.P.length - 1; j++) {
          const q = B.P[j];
          const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (d >= bd) continue;
          const cx = B.P[j + 1][0] - q[0], cz = B.P[j + 1][1] - q[1];
          if (bx * cx + bz * cz < 0) { best = q; bd = d; }   /* antiparallel only */
        }
      }
      if (best) barPts.push([(p[0] + best[0]) / 2, (p[1] + best[1]) / 2]);
    }
  }
  if (barPts.length > 1) {
    const pos = [], idx = [];
    for (let i = 0; i < barPts.length - 1; i++) {
      const [x0, z0] = barPts[i], [x1, z1] = barPts[i + 1];
      if (Math.hypot(x1 - x0, z1 - z0) > 9) continue;
      const h0 = terrainH(x0, z0) + 0.18, h1 = terrainH(x1, z1) + 0.18;
      const b = pos.length / 3;
      pos.push(x0, h0, z0, x1, h1, z1, x0, h0 + 0.62, z0, x1, h1 + 0.62, z1);
      idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
    }
    if (idx.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardNodeMaterial({
        color: new THREE.Color(0x9aa0a3), roughness: 0.6, metalness: 0.35, side: THREE.DoubleSide }));
      m.renderOrder = 2;
      scene.add(m);
      stats.draws++;
    }
  }
}

/* ------------------------------------------------------------------- water */
await tick('fyller vattnet', 0.52);
/* Water, shaded by hand rather than lit.

   Running it through the standard BRDF makes the reflection colours behave as if they
   were paint: they get multiplied by the sun and the sky a second time and the fjord
   comes out as a flat pale sheet you would read as haze. What water actually looks
   like is almost entirely reflection and almost not at all diffuse, so this computes
   the four terms that matter -- what colour the depth is, what the sky looks like in
   the direction you are reflecting toward, where the sun's glare falls, and where the
   surface runs out into foam -- and writes the answer. */
/* probe gains: the sun glint and the fine chop, each 1 unless a harness turns it down (V3D.water) */
const uWaterGlint = uniform(1), uWaterChop = uniform(1);
const measuredBank = await bankReflectionReady;
function makeWater({ mask = null, showBed = true, ocean = false, sea = false, freezes = !ocean && !sea, seaShore = null } = {}) {
  /* no bed to see through to -> nothing to be see-through for (see the policy) */
  const opaque = waterSheetIsOpaque({ ocean, showBed });
  const m = new THREE.MeshBasicNodeMaterial({ transparent: !opaque, side: THREE.DoubleSide });
  configureWaterRenderPasses(m, { mask });
  configureWaterDepth(m, {
    measuredOnly: ocean || M.infra.terrainPlacement === 'measured-only', depthSign: DEPTH_SIGN,
  });
  /* the colour and opacity (water-shading.mjs), with the water batch's light and ripples unless their befores are asked for */
  const { colour, opacity: sheetOpacity, wp, seaFade } = waterShading({ WATERN, DETAIL, sun: uSun, waterLighting, glint: uWaterGlint, chop: uWaterChop,
    cloud: CLOUD, ocean, showBed, nordic: NORDIC_WATER_ON, wind: WATER_WIND_ON,
    road: WATER_ROAD_ON, mirror: WATER_MIRROR_ON, relief: WATER_RELIEF_ON, sea: sea && OPEN_SEA_ON,
    cloudShade: WATER_CLOUD_ON, lanes: WATER_LANES_ON, longShadows: CLOUD_STRETCH_ON, sparklesAbove: GLINT_ABOVE_ON,
    /* the bank's reflection and shade inside the waterline (engine/water-shading.mjs WATER_BANK); ?waterbank=0 is the before */
    bank: new URLSearchParams(location.search).get('waterbank') !== '0',
    /* in from nothing at the shore (engine/water-shading.mjs WATER_SHORE_FADE); ?shorefade=0 is the before */
    shoreFade: new URLSearchParams(location.search).get('shorefade') !== '0',
    reflection: WATER_REFLECTION, measuredBank, lightScale: paintedWaterLight,
    /* the measured sea's own shore inside its window (engine/coastal-water.mjs SEA_SHORE) */
    seaShore });
  // MeshBasicNodeMaterial applies scene fog in setupOutput, just like the
  // terrain. Applying it here too bleaches the water twice at long range.
  m.colorNode = colour.mul(paintedWaterLight);
  let opacity = sheetOpacity;
  /* winter: a lake frozen and snowed over, opaque, in level ground's light; the sea stays open (engine/snow.mjs) */
  if (freezes && SNOW_ON) {
    const frozen = lakeFrozen();
    const shore = WINTER_FINISH?.ice ? attribute('aShore', 'float') : null;
    m.colorNode = mix(m.colorNode, iceColour({ light: uIceLight, blotch: texture(DETAIL, wp.mul(0.021)).g, shore }), frozen);
    opacity = mix(opacity, float(1), frozen);
  }
  if (mask) {
    /* the sheet over water the ground found: its extent is the mask, read in
       the tile lattice's own space through the bridge's linear part */
    const g = mask.toGrid;
    const gx = wp.x.mul(g[0]).add(wp.y.mul(g[1]));
    const gz = wp.x.mul(g[2]).add(wp.y.mul(g[3]));
    const uvMask = vec2(gx.sub(float(mask.x0)).div(mask.width * mask.spacing), gz.sub(float(mask.z0)).div(mask.height * mask.spacing));
    const inMask = step(0, uvMask.x).mul(step(uvMask.x, 1)).mul(step(0, uvMask.y)).mul(step(uvMask.y, 1));
    opacity = opacity.mul(texture(mask.texture, uvMask).r).mul(inMask);
    /* the quad spans the component's whole box and is clear where the mask is
       zero, but a clear fragment still writes depth: over a lake the model
       draws, this sheet stood 15 cm above the ring's and hid it, so the carved
       bed showed through as a brown lake. It writes no depth at all. */
    m.depthWrite = false;
  }
  m.opacityNode = opaque ? float(1) : opacity;
  /* an opaque sea that fades in from its own shore (SEA_SHORE): drawn with the transparent
     water, whole everywhere but its first metres, over the plate the terrain mask keeps there */
  if (opaque && seaFade) { m.transparent = true; m.opacityNode = seaFade; }
  return m;
}
// Measured coastlines use physical clearance and normal depth testing. The
// same material is used by mapped water and the connected ocean extension.
const waterMat = makeWater({ showBed: M.infra.terrainPlacement !== 'measured-only' });
/* The open sea is the lakes' water without their far shore: Visby's Baltic mirrored
   a wood across its whole horizon (engine/water-road.mjs; ?opensea=0 is the before). */
const openSeaMat = OPEN_SEA_ON && HAS_SEA ? makeWater({ showBed: M.infra.terrainPlacement !== 'measured-only', sea: true,
  seaShore: COASTAL_TERRAIN_MASK?.shoreMap ? { shore: SEA_SHORE_FIELD, map: COASTAL_TERRAIN_MASK.shoreMap } : null }) : waterMat;
/* The sea a source-water coverage masks the terrain under is drawn OPAQUE, the
   way the Norrfällsviken ocean is: with the plate gone there is sky behind a
   transparent sheet, and a 14% window on the sky paled the whole fjärd. */
const seaSheetMat = SOURCE_WATER_COVERAGE ? makeWater({ showBed: false, ocean: true }) : null;
const seaSheetFor = (level, isSea = false) => seaSheetMat && Number.isFinite(level) && level <= SOURCE_WATER_COVERAGE.seaLevel + 1e-6 ? seaSheetMat
  : isSea ? openSeaMat : waterMat;
/* THE COURSE WINDOW'S EDGE IS NOT A SHORE. The pack's sea rings are the fjärd
   clipped to the 2048 m course window, and the measured polygons outside are
   clipped to the same lines, so along each edge two sheets meet. A ring's
   straight cut read as a shoreline -- aShore ran to zero there, and the 7 m
   pale shallows band drew a bright line across open water, exactly along the
   window (the "cyan rectangle" NE of the course). The cut edges are left out
   of the shore distance, and every vertex the subdivision puts on them is
   collected so the outside polygons can take them up and the two
   triangulations meet vertex for vertex (no T-junction, no hairline). */
const SEA_WINDOW = (() => {
  const b = TERRAIN_PREVIEW_CONFIG?.expectedFrontierBoundsEpsg5845, o = TERRAIN_PREVIEW_CONFIG?.legacyOriginEpsg3006;
  if (!seaSheetMat || !b || !o) return null;
  return { x: [b.minEasting - o.easting, b.maxEasting - o.easting], z: [o.northing - b.maxNorthing, o.northing - b.minNorthing],
    origin: o, toE: x => x + o.easting, toN: z => o.northing - z };
})();
const onWindowLine = (p, eps = 1e-6) => SEA_WINDOW && (SEA_WINDOW.x.some(v => Math.abs(p[0] - v) < eps) || SEA_WINDOW.z.some(v => Math.abs(p[1] - v) < eps));
const SEA_SEAM_POINTS = new Map();   /* 'E:<value>' | 'N:<value>' -> [[along, height], ...] */
if (SEA_WINDOW) for (const w of M.water) {
  if (w.stream || w.shoreline || !w.ring || seaSheetFor(w.level) !== seaSheetMat) continue;
  if (!w.ring.some(p => onWindowLine(p))) continue;
  /* the ring's shore is its outline minus every edge that lies along the window */
  const lines = [];
  let chain = null;
  const n = w.ring.length;
  for (let i = 0; i < n; i++) {
    const p = w.ring[i], q = w.ring[(i + 1) % n];
    const cut = SEA_WINDOW.x.some(v => Math.abs(p[0] - v) < 1e-6 && Math.abs(q[0] - v) < 1e-6)
      || SEA_WINDOW.z.some(v => Math.abs(p[1] - v) < 1e-6 && Math.abs(q[1] - v) < 1e-6);
    if (cut) { if (chain && chain.length > 1) lines.push({ line: chain }); chain = null; continue; }
    if (!chain) chain = [p];
    chain.push(q);
  }
  if (chain && chain.length > 1) lines.push({ line: chain });
  w.shoreline = { rings: [], lines, windowCutsOmitted: true };
}

/* the height the water is drawn at: a measured ground's sheet stands its lift over the level, and
   what floats or wades on the water (swans, herons, lilies) stands on the sheet as drawn */
const drawnWaterLevel = w => w.level + (w.sheetLift ?? 0);
/* a measured ground's lake stands over the ground the game calls water inside its outline
   (engine/water-render-policy.mjs measuredSheetLift, 5 December); ?measuredsheet=0 is the fixed 6 cm */
const MEASURED_SHEET_ON = new URLSearchParams(location.search).get('measuredsheet') !== '0';
/* ?pondfetch=lake is the before: every body the pack flags a lake gets a lake's chop, wash and mesh */
const POND_FETCH_LEGACY = new URLSearchParams(location.search).get('pondfetch') === 'lake';
/* ?clippedshore=0 is the before: a lake's straight cut at the window read as its shore (17 December) */
const CLIPPED_SHORES = new URLSearchParams(location.search).get('clippedshore') !== '0';
/* a ground whose beds were not carved from the rings at boot (a fixed frontier) reads
   its lakes here, off the ground as drawn: the sheets still reach the bank */
reachWaters(M.water, (x, z) => terrainH(x, z));
for (const w of M.water) {
  if (CONTINUOUS_OCEAN && w.isSea) continue;
  if (w.ring.length < 3) continue;
  /* the outline the ground draws the waterline from (engine/water-reach.mjs) */
  const reach = w.reach ?? null;
  const outline = reach ? reach.outline : w.ring;
  /* an island the outline holds is a hole in the sheet (WATER_ISLANDS_ON): its shore distance
     is zero there, so the sheet has faded out before the hole's edge and the ground draws it */
  const islands = (w.innerRings ?? []).filter(island => island.length >= 3 && island.every(([x, z]) => inRing(x, z, outline)));
  const { verts: sheetVerts, faces } = islands.length ? triangulateWithHoles(outline, islands) : { verts: outline, faces: triangulate(outline) };
  if (!faces.length) continue;
  /* big water needs interior vertices for the wave normal to vary across; ponds
     need them for aShore -- at 26 m nearly every pond vertex sat ON the outline
     where aShore is zero, so the depth ramp never left the shallows */
  /* a lake's chop and wash only where the wind has room (engine/water-fetch.mjs) */
  const lakeFetch = waterFetch(w, { legacy: POND_FETCH_LEGACY });
  let { V, F } = subdivide(sheetVerts, faces, waterMeshStep(w, lakeFetch));
  /* fine near the bank, so the sheet fades in by the shore and not by a 20 m triangle */
  /* (beside the course only: a far lake's fade is a few pixels wide however it is drawn) */
  if (reach && reach.cell <= WATER_REACH.nearCellMetres) ({ V, F } = refineNearShore(V, F, (x, z) => reach.bankAt(x, z),
    { maxEdge: reach.cell * 1.5, within: Math.max(6, reach.cell * 4) }));
  if (SEA_WINDOW && w.shoreline?.windowCutsOmitted) {
    /* every vertex this sheet puts on the window's edge, for the weld outside */
    for (const [x, z] of V) {
      for (const v of SEA_WINDOW.x) if (Math.abs(x - v) < 1e-6) {
        const key = `E:${SEA_WINDOW.toE(v)}`;
        (SEA_SEAM_POINTS.get(key) ?? SEA_SEAM_POINTS.set(key, []).get(key)).push([SEA_WINDOW.toN(z), w.level]);
      }
      for (const v of SEA_WINDOW.z) if (Math.abs(z - v) < 1e-6) {
        const key = `N:${SEA_WINDOW.toN(v)}`;
        (SEA_SEAM_POINTS.get(key) ?? SEA_SEAM_POINTS.set(key, []).get(key)).push([SEA_WINDOW.toE(x), w.level]);
      }
    }
  }
  const pos = [], sh = [], fm = [], dp = [], idx = [];
  const foamy = lakeFetch;
  /* a lake clipped by the window is not shored by the clip (engine/water-shore.mjs clippedShoreline) */
  const clipped = !reach && !w.shoreline && CLIPPED_SHORES ? clippedShoreline(w.ring, w.innerRings ?? []) : null;
  const shoreWater = clipped ? { ...w, shoreline: clipped } : w;
  for (const [x, z] of V) {
    pos.push(x, w.level, z);
    /* metres to the bank the ground draws, where the lake was read; else to its ring. The
       waterline lies between the last wet node and the first dry one, so the distance is
       counted from the last wet node: the sheet has faded out before the bank cuts it */
    sh.push(reach ? Math.max(0, reach.bankAt(x, z) - reach.cell) : waterShoreDistance(x, z, shoreWater));
    fm.push(foamy);
    /* how much water actually stands over the carved bed: the fjärd is a regulated
       lake and its wide pale margins are silt bottom UNDER water, so the shallows
       are drawn by letting the bed read through, not by exposing mud */
    dp.push(clampf(w.level - terrainH(x, z), 0, 3));
  }
  for (const [a, b, c] of F) idx.push(a, c, b);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aShore', new THREE.Float32BufferAttribute(sh, 1));
  g.setAttribute('aFoam', new THREE.Float32BufferAttribute(fm, 1));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dp, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, seaSheetFor(w.level, w.isSea));
  // Display clearance above laser-flattened water. Source levels/DTM stay
  // unchanged; the lift is confined to the exact water polygon. A lake's sheet
  // stands just over the ground the game calls water inside its traced outline
  // (engine/water-render-policy.mjs measuredSheetLift); the sea keeps its 6 cm.
  if (M.infra.terrainPlacement === 'measured-only') {
    w.sheetLift = MEASURED_SHEET_ON && !w.isSea
      ? measuredSheetLift({ ring: w.ring, islands: w.innerRings ?? [], level: w.level, heightAt: terrainH }).lift
      : MEASURED_WATER_CLEARANCE_METRES;
    m.position.y = w.sheetLift;
  }
  m.renderOrder = 6;
  m.userData.tag = 'water';
  m.userData.water = w;
  scene.add(m);
  WATER_MESHES.push(m);
  stats.draws++;
}

/* WATER IN THE DITCHES AND STREAMS (engine/stream-water.mjs, 8 November): a ribbon at the
   floor of every cut channel the laser shows, dry at its culverts, one draw for the course.
   A stream whose review keeps its centreline only (Tortuna's: contextOnly, "no new water
   plane") stays without water. ?ditches=0 is the before. */
let STREAM_RIBBONS = null;
if (new URLSearchParams(location.search).get('ditches') !== '0' && M.streams?.length) {
  const started = performance.now();
  const streams = M.streams.filter(s => !s.contextOnly && !/no new water plane/i.test(s.waterSurfaceStatus ?? ''));
  /* where a lake's water and carved bed are (the bed field), a ditch is the lake's */
  const bed = terrainV2.waterBed ?? null, toGrid = TERRAIN_PREVIEW.bridge?.toGrid;
  const inLake = bed && typeof toGrid === 'function'
    ? (x, z) => { const [gx, gz] = toGrid(x, z); return bed.inWater(gx, gz) || bed.depthAt(gx, gz) > 0; } : null;
  const ditchQuery = new URLSearchParams(location.search);
  const ribbons = buildStreamWater(streams, (x, z) => terrainH(x, z), {
    ...(ditchQuery.get('ditchwidth') === 'before' ? { widthReachMetres: null } : {}),
    /* ?ditchgaps=1: a dry stretch is joined only where it is one sample long, as before 15 December */
    ...(ditchQuery.get('ditchgaps') === '1' ? { bridgeMetres: 2 } : {}) }, inLake);
  if (ribbons.indices.length) {
    const count = ribbons.positions.length / 3;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(ribbons.positions, 3));
    g.setAttribute('aShore', new THREE.Float32BufferAttribute(ribbons.shore, 1));
    g.setAttribute('aFoam', new THREE.Float32BufferAttribute(new Float32Array(count), 1));
    /* a ditch's water is a hand deep, but it reads as water -- dark, mirroring the sky --
       not as the silt the lakes' shallows let through (water-shading.mjs reads its bed
       under 1.1 m): the ribbons carry a depth past that */
    g.setAttribute('aDepth', new THREE.Float32BufferAttribute(new Float32Array(count).fill(1.5), 1));
    g.setIndex(new THREE.BufferAttribute(ribbons.indices, 1));
    g.computeVertexNormals();
    /* the lakes' water, its depth moved toward the eye as the roads' is, from nearer (DRAPE_DEPTH.waterFrom): the
       ground drawn round a ditch is coarser than its 1 m data and stood over its water, which broke a ditch seen
       from 80 m into dashes (Tjusta's 12th, the blind review of 6 December). ?ditchdrape=0 is the before. */
    const ditchWater = new URLSearchParams(location.search).get('ditchdrape') === '0' ? waterMat
      : drapeOverDrawnTerrain(makeWater({ showBed: M.infra.terrainPlacement !== 'measured-only' }), { from: DRAPE_DEPTH.waterFrom });
    const m = new THREE.Mesh(g, ditchWater);
    m.name = 'stream-water';
    m.renderOrder = 6;
    m.userData.tag = 'water-stream';
    scene.add(m);
    WATER_MESHES.push(m);
    stats.draws++;
  }
  stats.streamWater = { streams: streams.length, metres: ribbons.metres, runs: ribbons.runs };
  STREAM_RIBBONS = ribbons;
  span('water: ditches and streams', started, stats.streamWater);
}

if (LIDINGO_WATER_LOADING) {
  const context = await LIDINGO_WATER_LOADING;
  if (context.error) {
    stats.environmentWater = { state: 'unavailable', reason: String(context.error) };
    if (new URLSearchParams(location.search).get('v2') === 'require') throw context.error;
    console.warn('Lidingö surrounding water unavailable', context.error);
  } else {
    const extraSeams = [...SEA_SEAM_POINTS].map(([key, points]) => ({ axis: key[0], value: Number(key.slice(2)), points }));
    const batches = await context.mod.buildLidingoWaterBatches(context.data, async () => {
      if (shouldYieldWork()) await yieldWork();
    }, { extraSeams });
    let vertices = 0, triangles = 0;
    for (const batch of batches) {
      const count = batch.positions.length / 3, g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
      // The DTM does not measure underwater depth. A distant water colour is
      // used without inferred bathymetry or foam along artificial crop edges.
      g.setAttribute('aShore', new THREE.Float32BufferAttribute(new Float32Array(count).fill(40), 1));
      g.setAttribute('aFoam', new THREE.Float32BufferAttribute(new Float32Array(count), 1));
      g.setAttribute('aDepth', new THREE.Float32BufferAttribute(new Float32Array(count), 1));
      g.setIndex(batch.indices);
      g.computeBoundingSphere();
      /* the measured sea is one plane in the world and nine polygons in the
         file; the item seams were welded vertex for vertex in the batches, and
         the sheet is opaque where the terrain under it is masked away */
      const mesh = new THREE.Mesh(g, seaSheetMat ?? openSeaMat);
      mesh.name = `lidingo-source-water-${batch.sourceItemId}`;
      mesh.position.y = 0.06;
      mesh.renderOrder = 6;
      mesh.userData.tag = 'water';
      mesh.userData.sourceFeatureIds = batch.features;
      scene.add(mesh);
      WATER_MESHES.push(mesh);
      vertices += count; triangles += batch.indices.length / 3;
      stats.draws++;
    }
    stats.verts += vertices; stats.tris += triangles;
    stats.environmentWater = { state: 'source-geometry-loaded', features: context.data.features.length,
      interiorRings: batches.reduce((n, b) => n + b.interiorRings, 0), batches: batches.length,
      vertices, triangles, sourceHeightsPreserved: true, displayLiftMetres: 0.06,
      seamsWelded: true, opaqueSea: Boolean(seaSheetMat),
      windowSeamPoints: Object.fromEntries([...SEA_SEAM_POINTS].map(([key, points]) => [key, points.length])),
      terrainMask: SOURCE_WATER_COVERAGE ? { cells: SOURCE_WATER_COVERAGE.cells, hectares: SOURCE_WATER_COVERAGE.hectares,
        spacing: SOURCE_WATER_COVERAGE.spacing, polygons: SOURCE_WATER_COVERAGE.polygons,
        maximumCoveredTerrainHeight: SOURCE_WATER_COVERAGE.maximumCoveredTerrainHeight } : null };
  }
}

/* THE WATER THE GROUND FOUND. The extract's rings stop at its bounding box
   and miss the lakes beyond it; flats detected across the full terrain carry on
   from there. One sheet per flat, a quad over its footprint at its level,
   drawn only where the mask says water and no ring already draws -- so a
   lake cut straight by the box continues at the ring's own level, and a
   lake the pack never had gets its surface back. */
const FLAT_WATER = terrainV2.flatWater ?? null;
if (FLAT_WATER?.components.some(c => c.uncoveredCells > 0)) {
  const bridge = TERRAIN_PREVIEW.bridge;
  const [ax, cx] = bridge.toGrid(1, 0), [bx, dx] = bridge.toGrid(0, 1); /* gx = ax·x + bx·z, gz = cx·x + dx·z */
  /* each far lake the model does not know grown one cell under its bank, so the terrain
     draws its shore and not the mask's 8 m cells (engine/water-reach.mjs); never over a
     ring or a lake's reach, which have their own sheets. ?waterreach=0 is the before */
  const reached = M.water.filter(w => w.reach);
  const flatBytes = WATER_REACH_ON ? growFlatWaterMask({ ...FLAT_WATER, blocked: (column, row) => {
    const [lx, lz] = bridge.toLegacy(FLAT_WATER.x0 + (column + 0.5) * FLAT_WATER.spacing, FLAT_WATER.z0 + (row + 0.5) * FLAT_WATER.spacing);
    if (WI.at(lx, lz).some(w => !w.stream && ringSD(lx, lz, w.ring, FLAT_WATER.spacing + 1) < FLAT_WATER.spacing)) return true;
    return reached.some(w => { const b = w.reach.bounds; return lx >= b.x0 && lx <= b.x1 && lz >= b.z0 && lz <= b.z1 && w.reach.wetAt(lx, lz) > 0; });
  } }) : { bytes: Uint8Array.from(FLAT_WATER.mask, value => value ? 255 : 0), grown: 0 };
  stats.flatWaterGrownCells = flatBytes.grown;
  const maskTexture = new THREE.DataTexture(flatBytes.bytes, FLAT_WATER.width, FLAT_WATER.height, THREE.RedFormat, THREE.UnsignedByteType);
  maskTexture.minFilter = THREE.LinearFilter;
  maskTexture.magFilter = THREE.LinearFilter;
  maskTexture.wrapS = THREE.ClampToEdgeWrapping;
  maskTexture.wrapT = THREE.ClampToEdgeWrapping;
  maskTexture.generateMipmaps = false;
  maskTexture.flipY = false;
  maskTexture.needsUpdate = true;
  const flatMat = makeWater({ mask: {
    texture: maskTexture, toGrid: [ax, bx, cx, dx],
    x0: FLAT_WATER.x0, z0: FLAT_WATER.z0, width: FLAT_WATER.width, height: FLAT_WATER.height, spacing: FLAT_WATER.spacing,
  } });
  const pos = [], sh = [], fm = [], dp = [], idx = [];
  let sheets = 0;
  for (const c of FLAT_WATER.components) {
    if (c.uncoveredCells === 0) continue;
    /* meeting a modelled body at ITS level, so the two sheets are one plane */
    const y = c.knownCells > 0 ? c.level : c.level + 0.15;
    /* a cell wider than the lake's box, for the cell it was grown by */
    const pad = WATER_REACH_ON ? FLAT_WATER.spacing : 0;
    const corners = [[c.bounds.x0 - pad, c.bounds.z0 - pad], [c.bounds.x1 + pad, c.bounds.z0 - pad],
      [c.bounds.x1 + pad, c.bounds.z1 + pad], [c.bounds.x0 - pad, c.bounds.z1 + pad]];
    const base = pos.length / 3;
    for (const [gx, gz] of corners) {
      const [lx, lz] = bridge.toLegacy(gx, gz);
      pos.push(lx, y, lz); sh.push(40); fm.push(1); dp.push(3);
    }
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    sheets++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aShore', new THREE.Float32BufferAttribute(sh, 1));
  g.setAttribute('aFoam', new THREE.Float32BufferAttribute(fm, 1));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dp, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, flatMat);
  m.renderOrder = 6;
  m.userData.tag = 'water-flat';
  scene.add(m);
  WATER_MESHES.push(m);
  stats.draws++;
  stats.flatWaterSheets = sheets;
}

/* One connected ocean across the Norrfällsviken world, including both sides
   of the old source polygon's offshore closures. Other courses retain their
   measured coastal extension or legacy horizon sheet. */
const oceanMat = CONTINUOUS_OCEAN ? makeWater({showBed:false,ocean:true}) : openSeaMat;
if (COASTAL_WATER?.indices.length) {
  const g = new THREE.BufferGeometry();
  const count = COASTAL_WATER.positions.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(COASTAL_WATER.positions, 3));
  /* the extension's own distance to the coast (engine/coastal-water.mjs), so the window's shallows run on across its edge */
  g.setAttribute('aShore', new THREE.Float32BufferAttribute(CONTINUOUS_OCEAN?.shorelineDistances ?? COASTAL_WATER.shoreDistances ?? new Float32Array(count).fill(60), 1));
  g.setAttribute('aFoam', new THREE.Float32BufferAttribute(new Float32Array(count).fill(1), 1));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(new Float32Array(count).fill(3), 1));
  g.setIndex(COASTAL_WATER.indices);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, oceanMat);
  mesh.position.y = CONTINUOUS_OCEAN ? OCEAN_DISPLAY_LIFT : VISTA_SEA_BAND + 0.01;
  mesh.name = CONTINUOUS_OCEAN ? 'norrfallsviken-continuous-ocean' : 'coastal-extension';
  mesh.renderOrder = 5;
  mesh.userData.tag = 'water-coastal-extension';
  scene.add(mesh);
  WATER_MESHES.push(mesh);
  stats.draws++;
} else if (HAS_SEA && !COASTAL_WATER) {
  const SX0 = HF1.x0, SX1 = HF1.x0 + (HF1.nx - 1) * HF1.dx;
  const SZ0 = HF1.z0, SZ1 = HF1.z0 + (HF1.nz - 1) * HF1.dx;
  const NXs = 56, NZs = 64;
  const pos = [], sh = [], fm = [], dp = [], idx = [];
  for (let j = 0; j <= NZs; j++) for (let i = 0; i <= NXs; i++) {
    pos.push(SX0 + (SX1 - SX0) * i / NXs, GEO.seaLevel - 0.05, SZ0 + (SZ1 - SZ0) * j / NZs);
    sh.push(60); fm.push(1); dp.push(3);
  }
  for (let j = 0; j < NZs; j++) for (let i = 0; i < NXs; i++) {
    const a = j * (NXs + 1) + i, b = a + 1, c = a + NXs + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aShore', new THREE.Float32BufferAttribute(sh, 1));
  g.setAttribute('aFoam', new THREE.Float32BufferAttribute(fm, 1));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dp, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, openSeaMat);
  m.renderOrder = 5;
  scene.add(m);
  stats.draws++;
}

const grassExclusions = new Grid();
const photographedMats = measuredMatLine(M.scenery.rangeFacilities);
for (const ring of photographedMats?.paving ?? []) grassExclusions.add(ring, ringBBox(ring), 0);
/* Confirmed bridge decks use their observed footprints and end axes. Only the
   horizontal geometry is mapped: elevation, deck thickness and the neutral
   material below are rendering estimates. Unmeasured rails are left undetailed. */
{
  const V = [], K = [], deckCoords = [], timbers = [], rendered = [];
  const topColour = L(0x8a8b86), sideColour = L(0x666964);
  const tri = (a, b, c, col) => { V.push(...a, ...b, ...c); K.push(...col, ...col, ...col); };
  const quad = (a, b, c, d, col) => { tri(a, b, c, col); tri(a, c, d, col); };
  for (const bridge of M.infra.bridges || []) {
    const axis = bridge.line;
    const ring = bridge.ring || (axis ? bridgeOutlineFromLine(axis, bridge.w || 2.6) : null);
    if (!ring || ring.length < 3 || !axis || axis.length < 2) continue;
    const isTimber = bridge.kind === 'timber_footbridge' || bridge.kind === 'cart_bridge';
    const isStone = bridge.kind === 'stone_bridge';
    const deckTop = isTimber ? L(0x7c6a54) : isStone ? L(0x908d85) : topColour;
    const deckSide = isTimber ? L(0x554738) : isStone ? L(0x6d6a63) : sideColour;
    const a = axis[0], b = axis[axis.length - 1];
    const dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz;
    if (length2 < 0.01) continue;
    const length = Math.sqrt(length2), ux = dx / length, uz = dz / length;
    // Sample the visible deck ends and a short approach beyond each end, so a
    // water-carved centre cell cannot pull the deck down into the channel bed.
    // A deck without a stated kind keeps the dimensions every course shipped with.
    const approachLift = isTimber || isStone ? 0.12 : 0.10;
    const ha = Math.max(meshH(...a), meshH(a[0] - ux * 0.8, a[1] - uz * 0.8)) + approachLift;
    const hb = Math.max(meshH(...b), meshH(b[0] + ux * 0.8, b[1] + uz * 0.8)) + approachLift;
    if (!Number.isFinite(ha) || !Number.isFinite(hb)) continue;
    const point = ([x, z], drop = 0) => {
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / length2));
      return [x, ha + (hb - ha) * t - drop, z];
    };
    const faces = triangulate(ring);
    if (!faces.length) continue;
    const deckStart = V.length;
    for (const [i, j, k] of faces) tri(point(ring[i]), point(ring[k]), point(ring[j]), deckTop);
    const skirtStart = V.length;
    const skirtDrop = isStone ? 0.95 : isTimber ? 0.22 : 0.18;
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      quad(point(p, skirtDrop), point(q, skirtDrop), point(q), point(p), deckSide);
    }
    const curbStart = V.length;
    // Timber / stone low edge curb or side rail along the span edges
    if (isTimber || isStone) {
      const halfW = (bridge.w || 2.6) * 0.5;
      const railH = isStone ? 0.24 : 0.16;
      const railT = isStone ? 0.22 : 0.12;
      /* the curb follows the deck's own line: a causeway may bend */
      const edges = [bridgeOutlineFromLine(axis, (halfW - railT) * 2), bridgeOutlineFromLine(axis, halfW * 2)];
      const count = axis.length;
      for (let side = 0; side < 2; side++) for (let i = 0; i + 1 < count; i++) {
        const k0 = side ? 2 * count - 1 - i : i, k1 = side ? 2 * count - 2 - i : i + 1;
        const [pA0, pB0, pA1, pB1] = [edges[0][k0], edges[0][k1], edges[1][k0], edges[1][k1]].map(p => point(p, 0));
        const lift = p => [p[0], p[1] + railH, p[2]];
        quad(pA0, pB0, lift(pB0), lift(pA0), deckSide);
        quad(pB1, pA1, lift(pA1), lift(pB1), deckSide);
        quad(lift(pA0), lift(pB0), lift(pB1), lift(pA1), deckTop);
      }
    }
    grassExclusions.add(ring, ringBBox(ring), 0);
    // Grain runs across the deck and along its edge boards. These UVs
    // follow the existing local span; they never feed back into a vertex.
    for (let i = deckStart; i < V.length; i += 3) {
      const x = V[i] - a[0], z = V[i + 2] - a[1];
      const along = ux * x + uz * z, across = ux * z - uz * x;
      if (i < skirtStart) deckCoords.push(along, across);
      else if (i < curbStart) deckCoords.push(V[i + 1] - ha, along);
      else deckCoords.push(across, along);
      timbers.push(isTimber ? 1 : 0);
    }
    rendered.push({ id: bridge.id, kind: bridge.kind || 'mapped', railsObserved: bridge.railsObserved === true,
      verticalDimensions: 'estimated', deckThicknessM: skirtDrop, approachLiftM: approachLift,
      elevationSource: 'rendered terrain sampled at visible deck ends and approaches',
      material: isTimber ? 'weathered-timber' : isStone ? 'granite-masonry' : 'neutral rendering material' });
  }
  if (V.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
    g.computeVertexNormals();
    g.setAttribute('deckCoord', new THREE.Float32BufferAttribute(deckCoords, 2));
    g.setAttribute('timber', new THREE.Float32BufferAttribute(timbers, 1));
    const mesh = new THREE.Mesh(g, createBridgeFinish(DETAIL, await bridgeReliefReady));
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.renderOrder = 7;
    mesh.userData = { tag: 'mapped-bridge-footprints', features: rendered };
    scene.add(mesh); stats.draws++;
    stats.verts += V.length / 3; stats.tris += V.length / 9;
  }
  stats.mappedBridges = rendered.length;
  stats.bridges = rendered.length;

  // Water-hazard retaining bulkheads (timber sleeper walls & granite masonry edges)
  if ((M.infra.bulkheads || []).length) {
    const granite = await bankGraniteReady;
    const bh = buildBulkheadGeometry(M.infra.bulkheads, { waterList: M.water || [], heightAt: meshH, linear: L, surfaceCoordinates: !!granite });
    if (bh.positions.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(bh.positions, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(bh.colors, 3));
      g.computeVertexNormals();
      if (granite) g.setAttribute('wallSurface', new THREE.Float32BufferAttribute(bh.wallCoordinates, 3));
      const mesh = new THREE.Mesh(g, createRetainingWallFinish(granite));
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.renderOrder = 0;
      mesh.userData = { tag: 'water-bulkheads', features: bh.rendered };
      scene.add(mesh); stats.draws++;
      stats.verts += bh.positions.length / 3; stats.tris += bh.positions.length / 9;
      stats.bulkheads = bh.rendered.length;
    }
  }
}

/* the five wooden jetties OSM maps on the fjärd's shore: plank decks over water */
{
  const lake = M.water.find(w => w.isLake);
  const lakeDeckY = (lake ? lake.level : 21.6) + 0.42;
  /* the record's piers stand in the harbour, a metre and a half below the
     regulated lake: each takes the level of the water ring nearest its first
     point, the pack's own keep the fjärd's */
  const deckAt = p => {
    if (!p.surr) return lakeDeckY;
    const q = (p.ring || p.line)[0];
    let best = null, bd = Infinity;
    for (const w of M.water) { if (w.stream || !w.ring) continue; const d = Math.abs(ringSD(q[0], q[1], w.ring)); if (d < bd) { bd = d; best = w; } }
    return (best && bd < 120 ? best.level : demH(q[0], q[1])) + 0.42;
  };
  const V = [], K = [];
  const wood = L(0x8a7d6a), side = L(0x6d6154);
  const tri = (a, b, c, col) => { V.push(...a, ...b, ...c); K.push(...col, ...col, ...col); };
  const quad = (a, b, c, d, col) => { tri(a, b, c, col); tri(a, c, d, col); };
  for (const p of (M.infra.piers || [])) {
    const deckY = deckAt(p);
    if (p.ring) {
      const faces = triangulate(p.ring);
      for (const [a, b, c] of faces)
        tri([p.ring[a][0], deckY, p.ring[a][1]], [p.ring[c][0], deckY, p.ring[c][1]],
            [p.ring[b][0], deckY, p.ring[b][1]], wood);
      for (let i = 0; i < p.ring.length; i++) {
        const a = p.ring[i], b = p.ring[(i + 1) % p.ring.length];
        quad([a[0], deckY - 0.3, a[1]], [b[0], deckY - 0.3, b[1]],
             [b[0], deckY, b[1]], [a[0], deckY, a[1]], side);
      }
    } else if (p.line && p.line.length >= 2) {
      for (let i = 0; i < p.line.length - 1; i++) {
        const [x0, z0] = p.line[i], [x1, z1] = p.line[i + 1];
        const dl = Math.hypot(x1 - x0, z1 - z0) || 1;
        const nx = -(z1 - z0) / dl * 0.7, nz = (x1 - x0) / dl * 0.7;
        quad([x0 - nx, deckY, z0 - nz], [x1 - nx, deckY, z1 - nz],
             [x1 + nx, deckY, z1 + nz], [x0 + nx, deckY, z0 + nz], wood);
        quad([x0 - nx, deckY - 0.3, z0 - nz], [x1 - nx, deckY - 0.3, z1 - nz],
             [x1 - nx, deckY, z1 - nz], [x0 - nx, deckY, z0 - nz], side);
        quad([x0 + nx, deckY - 0.3, z0 + nz], [x1 + nx, deckY - 0.3, z1 + nz],
             [x1 + nx, deckY, z1 + nz], [x0 + nx, deckY, z0 + nz], side);
      }
    }
  }
  if (V.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardNodeMaterial({
      vertexColors: true, roughness: 0.9, metalness: 0, flatShading: true, side: THREE.DoubleSide }));
    m.castShadow = true; m.renderOrder = 7;
    scene.add(m);
    stats.draws++;
  }
}

/* An armoured shore wears a collar of pale boulders at the waterline. They pack
   along the lake ring wherever it runs near the declared hole's green -- one
   instanced draw for the whole necklace. */
if (ARM) {
  const lake = M.water.find(w => w.isLake);
  if (lake) {
    const pts = [];
    const ring = lake.ring;
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      if (Math.hypot(ax - ARM.c[0], az - ARM.c[1]) > ARM.rise && Math.hypot(bx - ARM.c[0], bz - ARM.c[1]) > ARM.rise) continue;
      /* A BAND, NOT A LINE. The club's photographs show a dumped-rock apron
         several metres wide, packed shoulder to shoulder all the way round the
         promontory; this was sampling a single jittered line and then throwing
         most of it away on a narrow height window, which left a sparse necklace
         of separate boulders. Walk ACROSS the shore normal as well as along it,
         and let the stones sit wherever the bank happens to be. */
      const segL = Math.hypot(bx - ax, bz - az);
      const ux = (bx - ax) / (segL || 1), uz = (bz - az) / (segL || 1);
      const nx = -uz, nz = ux;                     /* across the shore */
      const n = Math.max(1, Math.ceil(segL / 0.40));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        /* FIND THE BANK, THEN LAY THE COLLAR ON IT.
           Two earlier rules both failed, and for opposite reasons. Offsets from
           the traced ring drift, because the shore carve puts the real waterline
           metres away from the ring — so the band rode up the turf on one side
           and out into the lake on the other. A pure height window fails too,
           and worse: the carve holds the bed within a metre of the water level
           for fifteen metres out, so "near the water level" is a wide flat
           shelf, and the stones marched off the island onto it.
           What the collar actually follows is the BANK — the place the ground
           drops through the water level. So march outward along the shore normal
           until it does, and lay a narrow band across that crossing. */
        const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        let cross = null;
        for (let o = -5; o <= 9; o += 0.4) {
          if (terrainH(px + nx * o, pz + nz * o) <= lake.level) { cross = o; break; }
        }
        if (cross === null) continue;
        for (let s2 = 0; s2 < 5; s2++) {
          const off = cross - 1.7 + s2 * 0.72 + (hash2(i * 31 + k, s2 * 7 + 1) - 0.5) * 0.5;
          const jx = px + nx * off + (hash2(i * 13 + k, s2 * 5 + 3) - 0.5) * 0.5;
          const jz = pz + nz * off + (hash2(i * 17 + k, s2 * 13 + 5) - 0.5) * 0.5;
          const hh = terrainH(jx, jz);
          if (hh < lake.level - 0.6 || hh > lake.level + 1.3) continue;
          const sz = 0.38 + hash2(i + k, s2 + 21) * 0.44;
          pts.push(jx, hh - 0.08, jz, sz, hash2(i + k, s2 + 47) * TAU);
          /* The waterline itself carries the most rock -- it is the face the
             wash works on, and it is the band the eye reads. A second stone
             wherever the bank is within a metre of the level packs that zone
             without thickening the whole apron. */
          if (Math.abs(hh - lake.level) < 1.0) {
            const ex = jx + (hash2(i * 23 + k, s2 * 3 + 11) - 0.5) * 1.1;
            const ez = jz + (hash2(i * 29 + k, s2 * 9 + 17) - 0.5) * 1.1;
            const eh = terrainH(ex, ez);
            if (eh > lake.level - 0.6 && eh < lake.level + 1.3)
              pts.push(ex, eh - 0.08, ez, sz * 0.86, hash2(i + k, s2 + 71) * TAU);
          }
        }
      }
    }
    const nR = pts.length / 5;
    if (nR) {
      /* detail 0 on purpose: subdividing turned the riprap into smooth pebbles,
         and dumped granite is angular. "Less polygonal" is about surfaces that
         are curved in life -- a shoreline, a green -- not about rock. */
      const g = new THREE.DodecahedronGeometry(0.42, 0);
      g.scale(1, 0.72, 0.88);
      const im = new THREE.InstancedMesh(g, new THREE.MeshStandardNodeMaterial({
        color: new THREE.Color(ARM.colour), roughness: 0.82, metalness: 0, flatShading: true }), nR);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
      for (let k = 0; k < nR; k++) {
        v3.set(pts[k * 5], pts[k * 5 + 1], pts[k * 5 + 2]);
        const sc = pts[k * 5 + 3];
        s3.set(sc, sc * 0.8, sc * (0.85 + (k % 3) * 0.12));
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), pts[k * 5 + 4]);
        im.setMatrixAt(k, m4.compose(v3, q, s3));
      }
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = true;
      scene.add(im);
      stats.draws++; stats.riprap = nR;
    }
  }
}

/* --------------------------------------------------------------- vegetation */
await tick('planterar skogen', 0.60);
lapStart();

/* Shared geometry merging for cars, signs and other small scenery. */
function mergeGeos(list) {
  let vt = 0, it = 0;
  for (const g of list) { vt += g.attributes.position.count; it += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(vt * 3), nor = new Float32Array(vt * 3), idx = new Uint32Array(it);
  let vo = 0, io = 0;
  for (const g of list) {
    if (!g.attributes.normal) g.computeVertexNormals();
    pos.set(g.attributes.position.array, vo * 3);
    nor.set(g.attributes.normal.array, vo * 3);
    const n = g.attributes.position.count;
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.array[i] + vo;
    else for (let i = 0; i < n; i++) idx[io++] = i + vo;
    vo += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
const GHIBLI_WAIT_STARTED = performance.now();
const GHIBLI = await (GHIBLI_LOADING ?? startGhibliLoad());
// Preserve the placement scales used before authored templates became mandatory.
span('tree models (waiting for them)', GHIBLI_WAIT_STARTED);
/* The drawn template is also the one placement asks about (its crown's
   underside keeps trees out of the authored buildings), so a Full crown,
   which hangs lower than Hero's, is tested as the crown it is. */
const SPECIES = GHIBLI.species.map((g, s) => ({
  crown: g.mesh.crown, trunk: g.mesh.trunk, placement: g.placement,
  cc: GHIBLI.colours[s].cc, tc: GHIBLI.colours[s].tc,
  sc: [[0.85, 1.5], [0.72, 1.34], [0.60, 1.06]][s] || GHIBLI.colours[s].sc,
}));
/* What a template stands for at scale 1, so a measured tree can be drawn at
   its measured height and crown radius rather than at a hashed size. */
for (const spec of SPECIES) {
  spec.crown.computeBoundingBox();
  const box = spec.crown.boundingBox;
  spec.templateHeight = spec.placement?.height ?? box.max.y;
  spec.templateRadius = spec.placement?.radius ?? Math.max(Math.abs(box.min.x), box.max.x, Math.abs(box.min.z), box.max.z);
  spec.crownBase = spec.placement?.base ?? box.min.y;
}

/* coverAt (the satellite canopy raster) is decoded up by classify(), because the
   ground colour consults it too -- an OSM forest ring the imagery has thinned to
   scattered singles must not keep a closed-canopy floor. */

/* Where a tree may stand: in the woodland OSM drew or the hole plans show, off
   every mown surface, off the buildings' yards, out of the water -- and at FULL
   density right up to the stand's edge, because a treeline seen from the fairway
   is a wall, not a gradient. Interior thins a little (nobody sees deep into a
   stand at play height; the bigger interior crowns close the canopy instead).
   Two extra populations round it out: a birch fringe along the shorelines, and
   the occasional open-grown single the plans show scattered in the rough. */
/* Roughly how far is the shore: a multi-source BFS from every water margin on a
   6 m grid, out to 30 m. The birch belt needs the neighbourhood, not the survey,
   and asking the lake's 443-segment ring per sample would cost more than the
   whole planter. */
const SHORE_STARTED = performance.now();
const SHORE = (() => {
  const cs = 6, x0 = MIDR.x0, z0 = MIDR.z0;
  const nx = Math.ceil((MIDR.x1 - x0) / cs), nz = Math.ceil((MIDR.z1 - z0) / cs);
  const d = new Float32Array(nx * nz).fill(1e9);
  let frontier = [];
  const seed = (x, z) => {
    const i = Math.floor((x - x0) / cs), j = Math.floor((z - z0) / cs);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return;
    const k = j * nx + i;
    if (d[k] > 0) { d[k] = 0; frontier.push(i, j); }
  };
  const walk = (pts, closed) => {
    for (let k = 0; k < (closed ? pts.length : pts.length - 1); k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[(k + 1) % pts.length];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / cs));
      for (let t = 0; t <= n; t++) seed(ax + (bx - ax) * t / n, az + (bz - az) * t / n);
    }
  };
  for (const w of M.water) walk(w.ring, true);
  for (const s of M.streams) walk(s.line, false);
  for (let step = 1; step <= 5; step++) {
    const next = [];
    for (let f = 0; f < frontier.length; f += 2) {
      const i = frontier[f], j = frontier[f + 1];
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
        const k = b * nx + a;
        if (d[k] > step * cs) { d[k] = step * cs; next.push(a, b); }
      }
    }
    frontier = next;
  }
  return (x, z) => {
    const i = Math.floor((x - x0) / cs), j = Math.floor((z - z0) / cs);
    return (i < 0 || j < 0 || i >= nx || j >= nz) ? 1e9 : d[j * nx + i];
  };
})();
span('shore distance field', SHORE_STARTED);

/* The scatter loops (reeds, ground cover, its edge tufts) run through one
   enumeration: rows outer, columns inner, coordinates accumulated exactly as
   the old loops accumulated them. With a usable prepared record a loop visits
   only its set bits and keeps the result if it reproduces the bake's digest
   (engine/prepared-scatter.mjs); a bake records every decision. */
const scatterSteps = (from, to, step) => { const out = []; for (let v = from; v < to; v += step) out.push(v); return out; };
const scatterIndex = n => Array.from({ length: n }, (_, i) => i);
const SCATTER_BAKE = BAKE_VISTA ? {} : null;
BOOT_PERF.preparedScatter = {};
let scatterContextPromise = null;
const scatterContext = () => scatterContextPromise ??= (async () => ({
  identity: V2_SELECTION.graph ? await preparedScatterIdentity({ meta: CMETA,
    groundSha256: V2_SELECTION.graph.course.groundManifest.sha256, lowQuality: LOWQ,
    revision: COURSE_SOURCE_REVISION }) : null,
  inputs: preparedVistaInputs({ landmarks: [], flags: { atlas: !!groundAtlas, exactEdges: !!groundAtlas?.exactEdges,
    flatWater: typeof terrainV2.isFlatWaterAt === 'function', landcover: !!LANDCOVER_REC, surroundings: !!SURR,
    mown: !!MOWN_REC, ocean: !!CONTINUOUS_OCEAN, coastal: !!COASTAL_WATER } }),
}))();
async function scatterGrid(name, xs, zs, cell, outputs) {
  const prepared = await PREPARED_SCATTER_LOADING;
  if (!SCATTER_BAKE && prepared) {
    const context = await scatterContext();
    if (usableScatterSection(prepared, name, { ...context, candidates: xs.length * zs.length })) {
      const section = prepared.sections[name];
      const ok = await forEachSetBit(prepared.payload, section,
        k => cell(xs[k % xs.length], zs[Math.floor(k / xs.length)], true, null),
        async () => { if (shouldYieldWork()) await yieldWork(); });
      if (ok && await scatterDigest(outputs) === section.digest) {
        BOOT_PERF.preparedScatter[name] = true;
        return section.extra ?? {};
      }
      for (const o of outputs) o.length = 0;
      BOOT_PERF.preparedScatter[name] = 'mismatch';
    }
  }
  const rec = SCATTER_BAKE ? scatterRecorder() : null;
  for (let r = 0; r < zs.length; r++) {
    if (shouldYieldWork()) await yieldWork();
    for (let c = 0; c < xs.length; c++) { rec?.candidate(); cell(xs[c], zs[r], false, rec); }
  }
  if (SCATTER_BAKE) SCATTER_BAKE[name] = { decisions: rec.decisions, digest: await scatterDigest(outputs) };
  return null;
}

/* THE PLAY FROM EVERY TEE (tee-corridors.mjs, ?teecorridor=0): the reeds and the cover lattice
   keep off every tee's line of play to its landing area, as the lattice keeps off the hole's
   own line, which starts at the back tee */
const TEE_PLAY = TEE_CORRIDOR_ON ? teeCorridors(HOLES) : null;

/* Reeds: the fjärd is a calm regulated lake and its low shores carry a Phragmites
   fringe -- densest on the reserve side, thinned where the course plays along the
   water so the views stay open. A reed is three crossed blades; ten thousand of
   them are one draw call. */
// A water polygon and a flat DTM do not establish an observed reed bed.
if (M.infra.vegetationPlacement !== 'measured-only') {
  // The legacy Norrfallsviken sea is also marked isLake. Applying the inland
  // reed-fringe rule to it plants rows of spikes across the open sand beach.
  const lake = M.water.find(w => w.isLake && !(CMETA.slug === 'norrfallsviken' && w.isSea));
  /* whether the ground at a candidate lies at the level of the water beside it: the first lake's,
     as before, by any water -- a river at its mouth, a ditch at the lake's height -- or now also
     any lake's or pond's own (ground-cover.mjs); ?reedlakes=0 is the first lake's alone */
  const atFirstLake = (h, below) => h >= lake.level - below && h <= lake.level + 0.2;
  const reedWater = REED_LAKES_ON
    ? (px, pz, h, below) => atFirstLake(h, below) || reedWaterAt(WI.at(px, pz), px, pz, h, below, ringSD)
    : (px, pz, h, below) => atFirstLake(h, below);
  if (lake) {
    const pts = [];
    const G = 1.7;
    const reedStarted = performance.now();
    /* the reed scan is boxed to the water body the course actually stands on --
       and the box matters beyond its cost: the 1.7 m lattice is phased from its
       own start, so moving the start moves every reed */
    const rb = (SCENERY && SCENERY.reedbed) || null;
    const bx0 = rb ? Math.max(MIDR.x0, rb.box[0]) : MIDR.x0, bx1 = rb ? Math.min(MIDR.x1, rb.box[1]) : MIDR.x1;
    const bz0 = rb ? Math.max(MIDR.z0, rb.box[2]) : MIDR.z0, bz1 = rb ? Math.min(MIDR.z1, rb.box[3]) : MIDR.z1;
    const reedCell = (x, z, replay, rec) => {
      const i = Math.floor(x / G), j = Math.floor(z / G);
      const px = x + (hash2(i, j) - 0.5) * G * 1.6, pz = z + (hash2(i + 7, j + 3) - 0.5) * G * 1.6;
      let h;
      if (replay) h = terrainH(px, pz);
      else {
      const shalBB = SHAL.some(sr => px > sr.bb.x0 && px < sr.bb.x1 && pz > sr.bb.z0 && pz < sr.bb.z1);
      if (!shalBB && SHORE(px, pz) > 7) return;
      if (LOWQ && hash2(i + 5, j + 5) < 0.5) return;
      /* a wall or a boulder bank has no reed fringe */
      if (M.infra.bulkheads?.length && isNearBulkhead(px, pz, M.infra.bulkheads, 2.5)) return;
      h = terrainH(px, pz);
      /* on the silt flats reeds gather into offshore islands -- the close aerial of
         the 14th shows whole beds standing in the shallow water -- while on firm
         shores they stay a waterline fringe */
      let inShal = false;
      if (shalBB) for (const sr of SHAL) if (ringSD(px, pz, sr.ring) < 0) { inShal = true; break; }
      let bedClump = 0;
      if (inShal) {
        if (!reedWater(px, pz, h, 0.42)) return;
        const cl = fbm(px * 0.05, pz * 0.05, 2);
        if (cl < 0.22) return;
        bedClump = 1;                       /* inside a bed, reeds stand shoulder to shoulder */
      } else if (!reedWater(px, pz, h, 0.22)) return;
      let dens = 0.2 + (fbm(px * 0.02, pz * 0.02, 2) * 0.5 + 0.5) * 0.35;
      if (bedClump) dens = 0.92;
      if (rb && rb.denser && px < rb.denser[0]) dens *= rb.denser[1];
      const c = classify(px, pz);
      /* on the bank (ground-cover.mjs inStillWater): never in a lake's, pond's or the sea's open
         water, unless a mapped bed puts it there -- the silt flat above, a mapped wetland */
      if (REED_BANK_ON && !bedClump && !(c.wet > 0.3) && inStillWater(WI.at(px, pz), px, pz, inRingIndexed)) return;
      /* nor on a bank the photo shows mown: the nearest still water is one the ground names (onMownBank) */
      if (MOWN_BANKS?.marked.size && !bedClump && !(c.wet > 0.3) && onMownBank(WI.at(px, pz), px, pz, ringSD, inRingIndexed)) return;
      /* nor in a tee's line of play: a lone stem there stood on Stadium 7's aim line */
      if (TEE_PLAY?.within(px, pz)) return;
      /* nor on a mapped field (REED_FIELDS_ON); a mapped bed in one keeps its reeds */
      if (REED_FIELDS_ON && !bedClump && !(c.wet > 0.3)
        && LI.at(px, pz).some(q => isFieldKind(q.kind) && polygonSignedDistance(px, pz, q, ringSD, 1) < 0)) return;
      if (c.dLine < 34) dens *= 0.12;                    /* play stays open -- the moat above all */
      if (c.wet > 0.3) dens *= 2.2;                      /* the mapped reedbed */
      if (c.fair > 0.05 || c.green > 0.02 || c.tee > 0.02 || c.path > 0.1) return;
      if (REED_SAND_ON && c.sand > 0.02) return;
      if (hash2(i + 31, j + 17) > dens) return;
      }
      pts.push(px, h - 0.06, pz, 0.5 + hash2(i + 61, j + 3) * 0.4, hash2(i + 3, j + 41) * TAU);
      rec?.passed();
    };
    await scatterGrid('reeds', scatterSteps(bx0, bx1, G), scatterSteps(bz0, bz1, G), reedCell, [pts]);
    span('reed lattice', reedStarted);
    const n = pts.length / 5;
    if (n) {
      const g = (() => {
        const gg = new THREE.BufferGeometry(), { positions, normals } = reedBlades();
        gg.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        gg.setAttribute('normal', new THREE.Float32BufferAttribute(COVER_LIGHT_ON ? bladeNormalsFront(normals) : normals, 3));
        return gg;
      })();
      const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.9, metalness: 0 });
      {
        const V = normalize(cameraPosition.sub(positionWorld));
        const lit = pow(saturate(V.dot(uSun.negate())), 2.2).mul(0.85).mul(uSunThrough).mul(SUNLIT ?? 1);
        const hFrac = saturate(LOCAL_HEIGHT.div(2.1));
        const midStalk = mix(color(0x2d3a22), color(0x5d6e39), smoothstep(0.0, 0.55, hFrac));
        const plume = mix(midStalk, uReedC, smoothstep(0.50, 0.96, hFrac));
        mat.colorNode = plume.mul(float(1).add(lit));
        if (COVER_LIGHT_ON) mat.normalNode = seenBladeNormal();

        /* GPU vertex sway for water reeds */
        const wp = positionWorld.xz;
        const hNorm = saturate(LOCAL_HEIGHT.div(2.1));
        const weight = pow(hNorm, 1.6).mul(0.22);
        if (ONE_WIND_ON) {
          /* on the one wind, as the trees (one-wind.mjs) */
          mat.positionNode = positionLocal.add(swayOnWind({ p: wp, weight, rate: 2.2, scale: 2, swing: reedSwing, lean: 0.08 }));
        } else {
          const windPhase = time.mul(2.2).add(wp.x.mul(0.08)).add(wp.y.mul(0.06));
          const swayX = sin(windPhase).mul(0.18).mul(weight);
          const swayZ = cos(windPhase.mul(0.9)).mul(0.14).mul(weight);
          mat.positionNode = positionLocal.add(vec3(swayX, float(0.0), swayZ));
        }
      }
      const im = new THREE.InstancedMesh(g, mat, n);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
      for (let k = 0; k < n; k++) {
        v3.set(pts[k * 5], pts[k * 5 + 1], pts[k * 5 + 2]);
        const sc = pts[k * 5 + 3];
        s3.set(sc, sc * (0.85 + (k % 5) * 0.08), sc);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), pts[k * 5 + 4]);
        im.setMatrixAt(k, m4.compose(v3, q, s3));
      }
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = COVER_SHADOW_ON;
      scene.add(im);
      stats.draws++; stats.reeds = n;
      coverDrawn('reeds', im, { waters: M.water.filter(w => !w.stream && !w.isSea).length });
    }
  }
}

lap('reeds (lattice + SHORE field)', { reeds: stats.reeds | 0 });
const trees = SPECIES.map(() => []);
/* Phase 0 of the vegetation plan (docs/puttom-v2-lidar-tree-placement-plan.md):
   every planted tree remembers WHY it stands there -- the OSM forest polygon,
   a scrub ring, the satellite canopy raster or the shore belt -- so the
   baseline export can measure the legacy population source by source, which
   is how the v2 cutover will be measured population by population instead of
   eyeballed. The reason changes nothing about where a tree lands. */
const treeWhy = SPECIES.map(() => []);
/* 1 where a tree is a reviewed stand's representative (v2-vegetation.mjs canopyFill): the wood's fill, not a measured tree */
const treeFill = SPECIES.map(() => []);
/* every species name the tiers, exports and impostors use; 3 and 4 exist only with the authored set */
const SPECIES_NAMES = ['spruce', 'pine', 'birch', 'alder', 'oak'].slice(0, SPECIES.length);
const WHY_FOREST_RING = 1, WHY_SCRUB_RING = 2, WHY_SATELLITE = 3, WHY_SHORE = 4, WHY_V2_INDIVIDUAL = 5, WHY_V2_STAND = 6;
/* The v2 populations are planned BEFORE the lattice runs, so the lattice can
   stay out of every tile they own: inside verified coverage only the registry
   individuals and the measured stand field plant; outside it the legacy
   population is untouched. Both come from docs/puttom-v2-lidar-tree-placement-plan.md. */
/* A 10 m woodland class informs the mesh mix only. It never adds/moves trees
   or identifies a species: the existing verified canopy still owns placement. */
let woodlandAt = () => null;
/* `extended` tells a course rule that alder (3) and oak (4) exist to be asked
   for; without it every rule keeps answering in the three-species table */
const SPECIES_EXTENDED = SPECIES.length > 3;
/* ONE DEFAULT MIX, READ BY ALL THREE POPULATIONS. The engine used to carry
   two: the far ring drew 58% pine / 32% spruce / 10% birch and the planted
   world 56% / 27% / 17%, so a course with no species rule of its own changed
   forest at the coverage box -- the same fault the painted forest removed for
   the courses that HAVE one, still standing for the six that do not.

   The mix is a RENDERING CHOICE and says so: the LiDAR registry carries no
   species, OSM's leaf_type is tagged on 3 of 41 forest ways in a Swedish
   extract (and then on the exceptional ones, so it is biased as well as
   sparse), and no ground here has a measured species record. What it is not
   is a licence to plant a birch forest: birch was a sixth of every stem on a
   High Coast pine cape whose own reserve text reads "på hällmarkerna växer
   knotiga tallar", and against dark conifers a pale broadleaf crown reads as
   far more of the frame than its share of the stems.

   So the background is conifer-led and birch is scattered through it. That
   removes birch only from CLOSED FOREST, where nothing measured put it:
   the places it genuinely leads are separate local rules and all still fire
   -- a scrub ring (all birch), the shore belt (70%), and a course's own
   measured rule, which wins over this outright. */
const defaultTreeSpecies = r => (r < 0.58 ? 1 : r < 0.94 ? 0 : 2);

/* NO TREE STANDS ON A PLAYED SURFACE, whoever planted it.
   The legacy lattice has refused a candidate over a fairway, green, tee,
   bunker or path since the scatter was written; the v2 vegetation runtime
   never learned the rule, so a LiDAR-measured crown could stand on a green
   that every other scatter kept clear -- and on a mapped course the measured
   trees are now the only trees, so nothing else was left to refuse it.
   The orthophoto cannot close that gap on its own: an ortho sees the CANOPY,
   so a tree's own cell reads as canopy by construction and the mown mask is
   blind underneath exactly the trees in question (measured at Norrfällsviken:
   of 5,646 crowns inside the mask's box, not one reads mown, while one stood
   inside hole 4's own fairway ring). The course's own survey is the record
   that has to win there, and it is the same test, at the same thresholds, as
   the lattice's -- shared so the two cannot drift. */
const onPlayedSurface = (x, z) => {
  const c = classify(x, z);
  return c.fair > 0.05 || c.green > 0.02 || c.tee > 0.02 || c.sand > 0.05 || c.path > 0.15;
};
/* The conservative apron protects trees a rule placed. A tree whose own
   position was measured (isMeasuredTree) is judged by the course's exact
   surfaces (owner, 7 December: "if we have a clear tree standing there, we need
   to have that tree!"): on open ground it stands where measured, and elsewhere
   v2-vegetation's measuredTrunkSpot says where its trunk stands. The ground is
   read off the atlas as course-tree-draw-proof.mjs reads it for the map. Facility
   footprints still apply to it. */
const trunkGroundAt = (x, z, trunkGround) => groundAtlas.contains(x, z)
  ? trunkGround(groundAtlas.sampleAt(x, z).surface, isMownGround?.(x, z) ?? false) : null;
const refusedTreeSpot = (x, z, record, trunkGround) => {
  // A surveyed fairway tree can occupy the fairway identified by the course atlas.
  if (isSurveyedFairwayTree(record) && groundAtlas?.contains(x, z) && groundAtlas.sampleAt(x, z).surface === SURFACE.FAIRWAY) return false;
  if (isMeasuredTree(record) && groundAtlas?.contains(x, z)) return trunkGroundAt(x, z, trunkGround) !== 'open';
  return onPlayedSurface(x, z) || isMownGround?.(x, z);
};
const mappedTreeSpecies = ({ r, x, z, h }) => {
  const prior = woodlandSpeciesPrior({ r, context: woodlandAt(x, z) });
  const own = SCENERY?.species?.({ r, x, z, h, ringSD, RES, extended: SPECIES_EXTENDED });
  /* a prior says conifer or broadleaf; the course's own rule says WHICH broadleaf */
  if (prior === 2 && SPECIES_EXTENDED && own >= 2) return own;
  const sp = prior ?? own;
  return Number.isInteger(sp) && sp < SPECIES.length ? sp : (Number.isInteger(sp) ? 2 : sp);
};
let V2_VEG_PLAN = null, V2_VEG_COVER = null;
if (V2_VEGETATION) {
  if (TERRAIN_PREVIEW.ready && TERRAIN_PREVIEW.bridge) {
    const { createFrameMapper, createCoverage, planV2Vegetation, measuredTrunkSpot, trunkGround, trunkSeatReach } = V2_VEGETATION.mod;
    const mapper = createFrameMapper({ bridge: TERRAIN_PREVIEW.bridge, frameOrigin: V2_VEGETATION.loaded.frameOrigin });
    woodlandAt = createWoodlandContextSampler(M.scenery?.woodlandContext, { toEpsg: mapper.toEpsg });
    if (M.scenery?.woodlandContext) stats.woodlandContext = { sourceVersion: M.scenery.woodlandContext.sourceVersion, nativeResolutionMetres: 10, role: 'leaf-type rendering prior; individual species unknown' };
    V2_VEG_COVER = createCoverage(V2_VEGETATION.loaded, mapper);
    V2_VEG_PLAN = planV2Vegetation(V2_VEGETATION.loaded, {
      mapper,
      groundHeightAt: (x, z) => terrainH(x, z),
      shoreDistanceAt: (x, z) => SHORE(x, z),
      lowQuality: LOWQ,
      verticalDatumOffsetMetres: TERRAIN_PREVIEW.bridge.verticalDatumOffsetMetres || 0,
      /* the course's own species rule, where one exists -- the same hook the
         legacy lattice consumes below, closed over ringSD/RES here so the
         vegetation runtime never imports a scenery module */
      species: M.scenery?.woodlandContext || SCENERY?.species ? mappedTreeSpecies : null,
      /* and where neither speaks, the SAME background the far ring and the
         legacy lattice fall back to -- one default in the running app, so a
         course with no rule of its own cannot change forest at the edge of
         the measured coverage */
      defaultSpecies: defaultTreeSpecies,
      excludeAt: (x, z, record) => refusedTreeSpot(x, z, record, trunkGround),
      /* a measured crown off open ground: its trunk beside the ground it leans
         over, or, on kept ground with no open ground in reach, where measured */
      seatAt: (x, z, record) => isMeasuredTree(record) && groundAtlas?.contains(x, z)
        ? measuredTrunkSpot(x, z, trunkSeatReach(record), (sx, sz) => trunkGroundAt(sx, sz, trunkGround))
        : null,
    });
  } else {
    /* the registry is placed through the v2 terrain's own bridge; without
       that terrain there is no frame to place it in, and require would have
       thrown before this point */
    V2_VEGETATION_ERROR = 'v2-terrain-not-ready';
  }
}
lap('v2 vegetation: plan individuals + stand trees');
{
  const GAP = 5.4;
  const rnd = (i, j) => hash2(i * 7919 + 13, j * 104729 + 7);
  const bb = { x0: MIDR.x0, x1: MIDR.x1, z0: MIDR.z0, z1: MIDR.z1 };
  const hvBB = HV.map(l => ({ line: l.line, bb: ringBBox(l.line) }));
  const stakeCell = new Set();
  for (const m of (M.marking || [])) for (const [sx, sz] of m.pts)
    stakeCell.add(Math.floor(sx / 3) + ',' + Math.floor(sz / 3));
  const nearStake = (x, z) => {
    const ci = Math.floor(x / 3), cj = Math.floor(z / 3);
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++)
      if (stakeCell.has((ci + a) + ',' + (cj + b))) return true;
    return false;
  };
  for (let z = bb.z0; z < bb.z1; z += GAP) {
    if (shouldYieldWork()) await yieldWork();
    for (let x = bb.x0; x < bb.x1; x += GAP) {
    const i = Math.floor(x / GAP), j = Math.floor(z / GAP);
    if (LOWQ && rnd(i + 77, j + 55) < 0.45) continue;
    const px = x + (rnd(i, j) - 0.5) * GAP * 1.75;
    const pz = z + (rnd(i + 991, j + 77) - 0.5) * GAP * 1.75;
    if (M.infra.vegetationPlacement === 'measured-only') continue;
    if (V2_VEG_COVER && V2_VEG_COVER.covers(px, pz)) continue;
    let wood = 0, kindScrub = false, why = 0;
    for (const v of VI.at(px, pz)) {
      if (v.kind === 'forest' || v.kind === 'wood') {
        const sd = polygonSignedDistance(px, pz, v, ringSD, 26);   /* exact to where the smoothstep saturates */
        if (sd < 3.5) {
          const w = sd < 0 ? 0.42 + 0.58 * smooth(-26, -12, sd) : 0.3 * (1 - sd / 3.5);
          if (w > wood) { wood = w; why = WHY_FOREST_RING; }
        }
      }
      else if (v.kind === 'scrub') { const sd = polygonSignedDistance(px, pz, v, ringSD, 1); if (sd < 0) { if (0.4 > wood) { wood = 0.4; why = WHY_SCRUB_RING; } kindScrub = true; } }
    }
    /* The imagery is the authority in BOTH directions now. Satellite canopy plants
       where no polygon was surveyed -- and where the satellite sees open ground
       inside an OSM forest polygon (30% of their area), the stand thins to the
       scattered singles the club's own aerials show. OSM drew rooms; the imagery
       knows how much of each room is actually furnished. */
    const cvHere = coverAt(px, pz);
    /* the imagery's authority fades to the rings' at its own edge, so the
       stand does not change character along a straight line */
    const cvWeight = cvHere ? coverEdgeFade(px, pz) : 0;
    if (wood < 0.05 && cvHere === 3) {
      /* density follows the LOCAL canopy fraction, not the single cell: solid
         raster plants a wall, speckle plants the scattered singles it depicts */
      let hits = 1;
      for (const [ox, oz] of [[4.5, 0], [-4.5, 0], [0, 4.5], [0, -4.5]])
        if (coverAt(px + ox, pz + oz) === 3) hits++;
      wood = 0.95 * Math.pow(hits / 5, 1.3) * cvWeight;
      why = WHY_SATELLITE;
    }
    if (cvHere === 2 && wood > 0.05) wood *= lerp(1, 0.07, cvWeight);
    /* Lone singles used to be a random sprinkle; the satellite raster's own
       speckle now says where they really stand, so the invented ones are gone --
       the club's aerial shows the mown expanse carrying literally none. A
       candidate with no woodland can still be a shore birch, so the early-out
       waits for the belt. */
    const dW = SHORE(px, pz);
    /* birches walk down to the waterline the way they do on every Norrland shore --
       thinner where the imagery says the shore is bare */
    const belt = dW < 28;
    if (belt) {
      const w = 0.4 * (1 - smooth(18, 28, dW)) * (cvHere === 2 ? 0.22 : 1);
      if (w > wood) { wood = w; why = WHY_SHORE; }
    }
    /* what the surroundings say cannot stand here: cleared power-line corridors,
       the traced clear-fells (a few seed trees survive a hygge), working ground,
       hay meadows, and the open fields */
    if (wood > 0.05) {
      for (const hv of hvBB) {
        if (px < hv.bb.x0 - 15 || px > hv.bb.x1 + 15 || pz < hv.bb.z0 - 15 || pz > hv.bb.z1 + 15) continue;
        if (distToLine(px, pz, hv.line) < 14) { wood *= 0.12; break; }
      }
      for (const q of SI.at(px, pz)) if (ringSD(px, pz, q.ring, 1) < 0)
        wood *= q.kind === 'cut' ? 0.06 : 0;
      for (const q of LI.at(px, pz))
        if (isFieldKind(q.kind) && polygonSignedDistance(px, pz, q, ringSD, 1) < 0) wood = 0;
    }
    /* thin toward the ring's edge, where the far cones take over */
    wood *= midrEdgeFade(px, pz);
    if (wood < 0.05) continue;
    const c = classify(px, pz);
    if (onPlayedSurface(px, pz)) continue;
    if (c.dLine < 15) continue;
    const h = terrainH(px, pz);
    let wet = false;
    for (const w of WI.at(px, pz)) {
      if (w.stream) { if (distToLine(px, pz, w.line, w.w * 3) < w.w * 3) wet = true; }
      else if (ringSD(px, pz, w.ring, 3) < 3 || h < w.level + 0.5) wet = true;
    }
    if (!wet && typeof terrainV2.isFlatWaterAt === 'function' && terrainV2.isFlatWaterAt(px, pz)) wet = true;
    if (wet) continue;
    let bldNear = false;
    for (const q of II.at(px, pz)) if (ringSD(px, pz, q.ring, 6) < 6) { bldNear = true; break; }
    if (bldNear || nearStake(px, pz)) continue;
    /* the planted band thins toward the mid-ring edge; the impostor vista takes over */
    const edgeF = Math.min(px - bb.x0, bb.x1 - px, pz - bb.z0, bb.z1 - pz) / 50;
    if (edgeF < 1 && rnd(i + 43, j + 11) > edgeF) continue;
    const clump = fbm(px * 0.0165, pz * 0.0165, 2) * 0.5 + 0.5;
    if (rnd(i + 5, j + 5) > wood * (0.42 + clump * 0.86)) continue;
    const r = rnd(i + 31, j + 17);
    /* The default is the High Coast cape's pine country: pine on the rock and
       sand, spruce in the hollows, birch scattered through and fringing the
       shores. A course whose woods are genuinely another kind of woods overrides
       it -- Veckefjärden's reserve is grey-alder swamp forest, and rendering it
       as pine would be a statement about the place that is simply untrue. */
    const sp = kindScrub ? 2
             : (belt && r < 0.7) ? 2
             : (mappedTreeSpecies({ r, x: px, z: pz, h }) ?? defaultTreeSpecies(r));
    let s = SPECIES[sp].sc[0] + rnd(i + 61, j + 3) * (SPECIES[sp].sc[1] - SPECIES[sp].sc[0]);
    if (wood < 0.3) s *= 1.2;                    /* a lone tree grows a full crown */
    const sk = s * (kindScrub ? 0.42 : 1);
    if (authoredFacilityView && SCENERY?.isFacilityLegacyTreeObstruction?.({ x: px, y: h - .25, z: pz,
      height: SPECIES[sp].templateHeight * sk, radius: SPECIES[sp].templateRadius * sk },
    h - .25 + SPECIES[sp].crownBase * sk)) {
      stats.facilityExcludedTrees = (stats.facilityExcludedTrees || 0) + 1;
      continue;
    }
    if (SCENERY?.isLandmarkTreeObstruction?.(px, pz, SPECIES[sp].templateRadius * sk,
      landmarkArchitecture?.replacedLandmarkIds)) continue;
    trees[sp].push(px, h - 0.25, pz, sk, rnd(i + 3, j + 41) * TAU, sk);
    treeWhy[sp].push(why);
    treeFill[sp].push(0);
    }
  }
}
lap('legacy tree lattice');
if (V2_VEG_PLAN) {
  /* measured trees: height and crown radius from the registry or the stand
     field, drawn with the same three templates as the lattice so the woods
     stay one material and one look; only their sizes are no longer hashed */
  for (const t of V2_VEG_PLAN.instances) {
    if (SCENERY?.isLandmarkTreeObstruction?.(t.x, t.z, t.radius,
      landmarkArchitecture?.replacedLandmarkIds)) continue;
    const spec = SPECIES[t.species];
    // Display exclusion only: measured roof returns must not grow through the
    // authored buildings. Keep the underlying vegetation source unchanged.
    const facilityCollision = SCENERY?.isFacilityTreeObstruction
      ? SCENERY.isFacilityTreeObstruction(t, t.y - .25 + spec.crownBase * t.height / spec.templateHeight)
      : SCENERY?.isFacilityInterior?.(t.x, t.z);
    if (authoredFacilityView && facilityCollision) {
      stats.facilityExcludedTrees = (stats.facilityExcludedTrees || 0) + 1;
      continue;
    }
    trees[t.species].push(t.x, t.y - 0.25, t.z, t.height / spec.templateHeight, t.rotation, t.radius / spec.templateRadius);
    treeWhy[t.species].push(t.kind === 'individual' ? WHY_V2_INDIVIDUAL : WHY_V2_STAND);
    treeFill[t.species].push(t.canopyFill ? 1 : 0);
  }
}
/* The baseline export the vegetation plan's Phase 0 asks for: the legacy
   population counted by species, by the source that planted it, by hole and
   by a PROVISIONAL zone -- distance to the nearest hole line, until the
   plan's zone-A geometry is approved -- with the instances themselves on
   request. Computed on demand, never at boot. */
const LEGACY_TREE_REASONS = ['none', 'forestRing', 'scrubRing', 'satellite', 'shore', 'v2Individual', 'v2Stand'];
const LEGACY_ZONE_A_METRES = 90, LEGACY_ZONE_B_METRES = 300;
/* Retained third band for geographic diagnostics; both outer bands use impostors. */
const ZONE_C_METRES = 700;
function legacyTreeExport(withInstances = false) {
  const names = SPECIES_NAMES;
  const out = {
    total: 0, species: {}, reasons: {}, zones: { A: 0, B: 0, C: 0 },
    holes: HOLES.map(h => ({ n: h.n, count: 0 })),
    zoning: `provisional: A within ${LEGACY_ZONE_A_METRES} m of a hole line, B within ${LEGACY_ZONE_B_METRES} m, else C`,
    v2: V2_VEG_PLAN ? { ...V2_VEG_PLAN.stats, coverageTiles: V2_VEG_COVER ? V2_VEG_COVER.tiles : 0 } : null,
    legacyInsideCoverage: 0,
    instances: withInstances ? [] : null,
  };
  for (const reason of LEGACY_TREE_REASONS) out.reasons[reason] = 0;
  for (let sp = 0; sp < SPECIES.length; sp++) {
    const T = trees[sp], W = treeWhy[sp], n = T.length / 6;
    out.species[names[sp]] = n;
    out.total += n;
    for (let k = 0; k < n; k++) {
      const x = T[k * 6], y = T[k * 6 + 1], z = T[k * 6 + 2];
      if (V2_VEG_COVER && W[k] < WHY_V2_INDIVIDUAL && V2_VEG_COVER.covers(x, z)) out.legacyInsideCoverage++;
      let best = Infinity, nearest = -1;
      for (let i = 0; i < HOLES.length; i++) {
        const d = distToLine(x, z, HOLES[i].line);
        if (d < best) { best = d; nearest = i; }
      }
      const zone = best <= LEGACY_ZONE_A_METRES ? 'A' : best <= LEGACY_ZONE_B_METRES ? 'B' : 'C';
      out.zones[zone]++;
      if (nearest >= 0 && zone !== 'C') out.holes[nearest].count++;
      out.reasons[LEGACY_TREE_REASONS[W[k]] || 'none']++;
      if (withInstances) {
        out.instances.push([+x.toFixed(2), +y.toFixed(2), +z.toFixed(2), +T[k * 6 + 3].toFixed(3),
                            +T[k * 6 + 4].toFixed(3), sp, W[k], zone, +T[k * 6 + 5].toFixed(3)]);
      }
    }
  }
  return out;
}
lap('v2 vegetation: push planned trees');
/* ------------------------------------------------------------ tree tiers
   The near mesh within 300 m of a hole line, image impostors beyond, for both
   quality profiles; the near mesh is Hero at high quality and Full at low
   (GHIBLI.summary.tier), and "Hero" below means that tier either way.
   Geographic tiers do not change during camera movement.
   Each species/variant uses two InstancedMeshes (crown/trunk) and an impostor
   batch, with cell frustum culling and dirty-range instance uploads.
   Tree positions and measured dimensions belong to the existing planter.
   Screen-size selection remains an explicit review override, but it too can
   draw only Hero or Impostor. Indices 2/3 are empty diagnostic placeholders. */
/* ?lodpin=a,b overrides the course corridor's tier floors (4,4 switches them off) */
const LODPIN = (() => {
  const q = new URLSearchParams(location.search).get('lodpin'), v = q ? q.split(',').map(Number) : null;
  return v && v.length === 2 && v.every(x => x >= 1 && x <= 4) ? [v[0] | 0, v[1] | 0] : null;
})();
/* ?lodreach=hero,full overrides how far the corridor floors reach, in metres */
const LODMODE = new URLSearchParams(location.search).get('lodmode') === 'screen' ? 'screen' : 'zone';
const LODREACH = (() => {
  const q = new URLSearchParams(location.search).get('lodreach'), v = q ? q.split(',').map(Number) : null;
  return v && v.length === 2 && v.every(x => x > 0) ? v : null;
})();
/* An impostor casts its tree's shadow: in the shadow pass the billboard
   turns to the sun and draws the tree's silhouette as the sun sees it
   (engine/tree-impostor.mjs). Without it a course tree's shadow went out
   with the mesh the moment the camera pulled far enough back for the tree
   to become a picture, and the forests beyond the corridor never cast at
   all. ?impostorshadow=0 is the before. */
const IMPOSTOR_SHADOWS = new URLSearchParams(location.search).get('impostorshadow') !== '0';
/* A tree out of view still shadows the view: behind the camera at golden
   hour, or just past the edge of the frame, its shadow lies across the
   fairway the camera looks at. The tiers draw only the cells in view, so
   such a shadow vanished the moment the camera turned a little. Now a cell
   out of view whose shadow can reach the view keeps its trees as impostors
   (updateTreeTiers), which cost two triangles each and cast the tree's own
   silhouette. ?offscreenshadow=0 is the before. */
const OFFSCREEN_SHADOWS = IMPOSTOR_SHADOWS && new URLSearchParams(location.search).get('offscreenshadow') !== '0';
/* ?lodpx=hero,full,impostor overrides the three tier boundaries for a sweep */
const LODPX = (() => {
  const q = new URLSearchParams(location.search).get('lodpx'), v = q ? q.split(',').map(Number) : null;
  return v && v.length === 3 && v.every(x => x > 0) ? { hero: v[0], full: v[1], impostor: v[2] } : null;
})();
/* THE TREES CULLED ON THE GPU (engine/tree-gpu-cull.mjs; ?treecull=gpu, WebGPU at high quality, opt-in until
   measured): each hero tree tested against the frustum in a compute pass, the colour pass drawing the survivors
   by indirect draws; the tiers' own meshes draw the shadows */
const TREE_GPU_CULL = IS_GPU && !LOWQ && new URLSearchParams(location.search).get('treecull') === 'gpu';
let treeGpuCull = null;
const TREE_LOD = {
  cell: 128, cells: [], tiers: [], mats: [], imp: [], tint: [], atlases: [], ready: false,
  /* Screen-size and distant-Hero review modes may change detail in flight.
     Their crossfade keeps the representations complementary; default
     geographic tiers stay fixed. Deterministic captures switch instantly. */
  fadeS: DET ? 0 : (LOWQ ? 0.25 : 0.3), fadeClock: 0, clockDriven: false, queue: [], qHead: 0, frozen: false, resetPending: false,
  /* the harness's "before": decide per CELL from a nominal tree at the cell box, as phases 1-3 did */
  cellMode: false,
  /* Legacy review parameters remain readable. Selection collapses all mesh
     requests to Hero; impostorPx controls the screen-mode mesh boundary. */
  nominalHeight: 12, heroPx: LODPX?.hero ?? (LOWQ ? 200 : 64), switchPx: LODPX?.full ?? (LOWQ ? 60 : 24), impostorPx: LODPX?.impostor ?? (LOWQ ? 22 : 8), hysteresis: 0.1,
  /* Hero throughout the existing 300 m course corridor; impostors beyond.
     The same geographic policy applies to both quality profiles. Keep the
     four diagnostic indices (1 Hero, 4 Impostor); 2/3 never allocate meshes. */
  lodMode: LODMODE,
  zoneTiers: [1, TREE_BANDS ? 2 : 1, 4, 4],
  /* 48 px by default; ?distanthero=24 is the before, 0 restores geographic detail, 16 compares
     the conservative threshold. Only zone A/B Hero trees may demote. */
  distantHeroPx: distantHeroReviewPixels(location.search),
  /* what stands near the eye is a model whatever its place (engine/distant-hero-review.mjs nearTreeShares):
     the shares of the view's height above which a tree is drawn as Full, and as Hero; ?neartree=0 is the before */
  nearFull: nearTreeShares(location.search).full, nearHero: nearTreeShares(location.search).hero,
  /* frames a tree must want its new tier for before it switches: a fast camera
     wobbles a tree's size across a threshold and back within a fade, and each
     wobble was a crossfade -- 450 a second in a flight, most of them reversals */
  dwell: 6,
  /* Screen-mode corridor floors and reaches are diagnostic overrides only.
     A requested Full/Lite floor resolves to Hero before any slot is written. */
  floors: LODPIN ?? [1, 1],
  floorReach: LODREACH ?? (LOWQ ? [250, 500] : [500, 900]),
  /* ?lod=1 forces Hero, ?lod=4 Impostor; historical 2/3 links now show Hero. */
  force: [1, 2, 3, 4].includes(+new URLSearchParams(location.search).get("lod")) ? +new URLSearchParams(location.search).get("lod") : 0,
  /* tier0 is Hero, tier3 is Impostor; tier1/tier2 remain zero for tool compatibility. */
  stats: { tier0: 0, tier1: 0, tier2: 0, tier3: 0, cells: 0, cellsVisible: 0, moves: 0, switches: 0, reversals: 0, updates: 0, bakeMs: 0, fading: 0, updateMs: 0, zoneA: 0, zoneB: 0 },
  /* ?impdbg=normal|albedo|mask|world draws the impostors unlit, one term at a time */
  debug: new URLSearchParams(location.search).get("impdbg") || null,
};
{
  const crownMaterial = (s, sway) => {
    const foliage = GHIBLI.species[s].foliage;
    const tint = attribute('aTint', 'vec4');
    const mat = makeGhibliFoliageMaterial({ key: foliage.key, map: foliage.map,
      sunDirection: uSun, tint: tint.xyz, seed: tint.w, autumn: uAutumn,
      autumnStands: foliage.autumnStands,
      /* ?foliagenoise=pixel is the before: the noise per pixel instead of per vertex */
      noisePerPixel: new URLSearchParams(location.search).get('foliagenoise') === 'pixel',
      /* ?foliageshadow=mip is the before: the cards' shadow cut on the mip the shadow map picks */
      mipShadow: new URLSearchParams(location.search).get('foliageshadow') === 'mip',
      backLight: CROWN_BACK_LIGHT, sunlit: SUNLIT, coverage: CROWN_COVERAGE_ON, canopy: CANOPY_ON, realistic: foliage.realistic === true,
      crownSun: CROWN_SUN_ON,
      woodland: foliage.woodland,
      /* the modelled sprigs' normals and light through, and the atlas's own leaf mean (engine/ghibli-foliage-material.mjs); ?leafnormals=0 is the before */
      normals: new URLSearchParams(location.search).get('leafnormals') !== '0' ? foliage.normals ?? null : null, mean: foliage.mean ?? null,
      /* ?canopybands=vertex is the before: the canopy's bands per vertex, which blew up near a low sun */
      bandsPerVertex: new URLSearchParams(location.search).get('canopybands') === 'vertex' });
    if (sway) { mat.positionNode = windSway(true); mat.castShadowPositionNode = positionLocal; }
    return attachTreeFade(mat);
  };
  const trunkMaterial = (hex, sway, s) => {
    /* the realistic birch carries its bark, lenticels and dark foot per vertex like every other trunk */
    const birch = GHIBLI.species[s].foliage.key === 'bjork' && !GHIBLI.species[s].foliage.realistic;
    const mat = birch ? makeGhibliBirchBarkMaterial() : new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(hex), roughness: 0.95, metalness: 0, flatShading: false });
    /* an authored trunk carries its bark colour per vertex (a pine is grey below and orange above) */
    if (!birch) mat.colorNode = color(hex).mul(attribute('color', 'vec3'));
    /* the modelled bark (engine/ghibli-foliage-material.mjs barkSurface): its colour round the per-height tone and its
       relief in the light; ?bark=0 is the before */
    const bark = GHIBLI.species[s].foliage.bark;
    if (bark?.map && bark.normals && new URLSearchParams(location.search).get('bark') !== '0') {
      /* the foot's rugged bark (a birch's black plates) wherever the trunk's own colour is dark */
      const surface = barkSurface({ bark, key: GHIBLI.species[s].foliage.key,
        footMask: bark.foot ? dot(attribute('color', 'vec3'), vec3(1 / 3)) : null });
      mat.colorNode = mat.colorNode.mul(surface.pigment);
      mat.normalNode = transformNormalByViewMatrix(surface.normal, cameraViewMatrix);
      mat.roughnessNode = surface.roughness;
    }
    /* the trunk's foot: moss and earth raggedly up its lowest half metre, shaded toward the ground (engine/woodland-floor.mjs) */
    if (WOODLAND_FLOOR?.root && !birch) {
      const grain = texture(DETAIL, positionWorld.xz.mul(0.37).add(positionWorld.y.mul(0.21)));
      const foot = trunkFoot({ metres: LOCAL_HEIGHT, blotch: grain.g, fine: grain.r });
      mat.colorNode = mix(mat.colorNode, foot.colour, foot.share).mul(foot.shade);
    }
    if (sway) { mat.positionNode = windSway(false); mat.castShadowPositionNode = positionLocal; }
    return attachTreeFade(mat);
  };
  /* GPU-only harmonic wind sway with zero CPU matrix updates: trunk roots at
     y=0 stay rigid, while crown upper branches gently bend. The near tier
     only: distant impostors remain still. */
  /* THE LEAVES FLUTTER (2 November, after Odyssey's leafy crowns): near a crown
     every clump of cards shakes a couple of centimetres on its own phase, on top
     of the tree's sway, as strongly as the air blows -- still under reduced motion
     with the air -- and gone by 40 m, inside the sway's own fade. The phase comes
     from the card's 40 cm cell of the template (shifted positive: a hash of a
     negative seed clamps to one value in WGSL). ?leafflutter=0 is the before. */
  function leafFlutter() {
    const cell = floor(positionGeometry.mul(2.5)).add(1000);
    const phase = tslHash(cell.x.add(cell.y.mul(57)).add(cell.z.mul(113))).mul(6.283);
    const near = oneMinus(smoothstep(15, 40, cameraPosition.sub(positionWorld).length()));
    const amplitude = airSway.min(2).mul(near).mul(0.022);
    return vec3(sin(time.mul(7.3).add(phase)), sin(time.mul(9.1).add(phase.mul(2))).mul(0.6), cos(time.mul(6.1).add(phase)))
      .mul(amplitude);
  }
  function windSway(isCrown) {
    const wp = positionWorld.xz;
    const hNorm = saturate(LOCAL_HEIGHT.div(13.0));
    /* Sway fades out between 50 and 140 m from the camera: past that a crown's
       0.3 m of travel is under a pixel and only flips the sub-pixel gaps in its
       silhouette -- at rest on the 12th tee, 86 isolated flips a frame with it and
       45 without (tools/glitter-meter.mjs --live). The shadow pass draws the tree
       unswayed (castShadowPositionNode) so a re-rendered map never moves a shadow. */
    const swayFade = oneMinus(smoothstep(50, 140, cameraPosition.sub(positionWorld).length()));
    const weight = (isCrown ? pow(hNorm, 1.4).mul(0.32) : pow(hNorm, 2.0).mul(0.10)).mul(swayFade);
    /* the one wind: the same swing turned onto the wind's axis, as strong as it
       blows, with the gusts the air carries through the stand (one-wind.mjs) */
    if (ONE_WIND_ON) {
      const swayed = positionLocal.add(swayOnWind({ p: wp, weight, rate: 1.35, swing: treeSwing(LOCAL_HEIGHT), lean: 0.12 }));
      return isCrown && LEAF_FLUTTER_ON ? swayed.add(leafFlutter()) : swayed;
    }
    const windPhase = time.mul(1.35).add(wp.x.mul(0.032)).add(wp.y.mul(0.024));
    const gust = sin(windPhase.mul(0.55)).mul(0.5).add(0.5);
    const swayX = sin(windPhase.add(LOCAL_HEIGHT.mul(0.08))).mul(0.24)
                  .add(sin(windPhase.mul(2.1)).mul(0.06))
                  .mul(weight).mul(gust.mul(0.4).add(0.6));
    const swayZ = cos(windPhase.mul(0.82)).mul(0.18)
                  .add(cos(windPhase.mul(1.8)).mul(0.05))
                  .mul(weight).mul(gust.mul(0.4).add(0.6));
    return positionLocal.add(vec3(swayX, float(0.0), swayZ));
  }

  /* the impostor atlases: pictures of these very templates from the
     hemi-octahedron's vertices, albedo in one and tree-frame normal in the
     other, lit at draw time (engine/tree-impostor.mjs) */
  {
    const bakeStarted = performance.now();
    for (let s = 0; s < SPECIES.length; s++) {
      /* an authored trunk's material colour is white -- its bark is per-vertex,
         and the bake cannot read that -- so the atlas takes the measured mean
         instead (engine/ghibli-trees.mjs). Without it every impostor pine drew
         a white pole. */
      const species = GHIBLI.species[s];
      const forms = GHIBLI.summary.woodland ? species.variants : [species];
      const atlases = forms.map(form => {
        const trunkColor = new THREE.Color(...form.trunkMean).multiply(new THREE.Color(SPECIES[s].tc));
        const args = { ...form.mesh, trunkColor, foliage: form.foliage };
        const atlas = bakeImpostorAtlas(renderer, args);
        /* the crown's mean fit of the sun through it, for the billboard's own share (engine/crown-depth.mjs CROWN_SUN) */
        if (CROWN_SUN_ON && form.mesh.crown.userData.crownSun) CROWN_SUN_FITS.set(atlas, form.mesh.crown.userData.crownSun);
        if (isBroadleaf(form.foliage.key)) WINTER.impostors.push({ atlas, args });
        return atlas;
      });
      TREE_LOD.atlases.push(atlases);
    }
    TREE_LOD.stats.bakeMs = Math.round(performance.now() - bakeStarted);
    span(`tree impostor atlases (${TREE_LOD.atlases.flat().length} forms)`, bakeStarted);
  }
  const impostorBatch = (s, atlas, capacity, label) => {
    const geo = createImpostorGeometry(capacity);
    const mat = treeImpostorMaterial(atlas, {
      /* the authored birches turn to deep amber, so their impostors take the preset's gold darkened to match */
      crownBase: s === 2 ? mix(uLeaf, uLeaf.mul(0.7), uAutumn) : color(SPECIES[s].cc), sunDirection: uSun, autumn: uAutumn, debug: TREE_LOD.debug, fade: true,
      backLight: CROWN_BACK_LIGHT, sunlit: SUNLIT, canopy: CANOPY_ON && !GHIBLI.species[s].foliage.realistic,
      crownSun: CROWN_SUN_FITS.get(atlas) ?? null,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = IMPOSTOR_SHADOWS;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.userData.tag = 'trees';
    mesh.name = `trees-${SPECIES_NAMES[s]}-impostor-${label}`;
    scene.add(mesh);
    stats.draws++;
    return { mesh, geo, pos: geo.getAttribute('aImpostorPos'), par: geo.getAttribute('aImpostorParam'), fade: [geo.getAttribute('aFade')], tint: [geo.getAttribute('aTint')],
             slots: new Int32Array(capacity), count: 0, dirtyM: [], dirtyF: [], idx: 0 };
  };
  /* The drawable TEMPLATES: one per species, or -- with the authored trees --
     one per (species, variant). Each draws the subset of its species' trees
     hashed to its variant, and every variant is rescaled (ky, kxz) so a
     measured tree keeps the laser height the species template gave it. The
     tier machinery below works per template. The same form also supplies the
     distant silhouette, including its own anchors and crown proportions. */
  const TEMPLATES = [];
  for (let s = 0; s < SPECIES.length; s++) {
    const vars = GHIBLI.species[s].variants;
    for (let v = 0; v < vars.length; v++) {
      const g = vars[v];
      TEMPLATES.push({ s, v, nv: vars.length, name: `${SPECIES_NAMES[s]}${v}`,
        spec: { ...SPECIES[s], crown: g.mesh.crown, trunk: g.mesh.trunk },
        hr: { crown: g.mesh.crown, trunk: g.mesh.trunk }, band: g.band,
        ky: SPECIES[s].templateHeight / g.templateHeight, kxz: SPECIES[s].templateRadius / g.templateRadius });
    }
  }
  const cellOf = new Map();
  const cell = (x, z) => {
    const i = Math.floor((x - MIDR.x0) / TREE_LOD.cell), j = Math.floor((z - MIDR.z0) / TREE_LOD.cell);
    const key = i + ',' + j;
    let c = cellOf.get(key);
    if (!c) {
      const x0 = MIDR.x0 + i * TREE_LOD.cell, z0 = MIDR.z0 + j * TREE_LOD.cell;
      c = { x0, z0, x1: x0 + TREE_LOD.cell, z1: z0 + TREE_LOD.cell, y0: Infinity, y1: -Infinity,
            lists: Array.from({ length: TEMPLATES.length }, () => []), visible: false, box: new THREE.Box3() };
      cellOf.set(key, c);
      TREE_LOD.cells.push(c);
    }
    return c;
  };
  /* the course corridor, rasterised once on a 12 m grid over the middle ring:
     1 within zone A of a hole line, 2 within zone B, 0 beyond -- a capsule
     stamped per segment, the same zones legacyTreeExport reports */
  const courseZone = (() => {
    const cell = 12, x0 = MIDR.x0, z0 = MIDR.z0;
    const nx = Math.ceil((MIDR.x1 - x0) / cell) + 1, nz = Math.ceil((MIDR.z1 - z0) / cell) + 1;
    const grid = new Uint8Array(nx * nz);
    const stamp = (ax, az, bx, bz, r, v) => {
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - x0) / cell)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + r - x0) / cell));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - r - z0) / cell)), j1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz) + r - z0) / cell));
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * cell, pz = z0 + (j + 0.5) * cell;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2));
        const ex = ax + dx * t - px, ez = az + dz * t - pz;
        if (ex * ex + ez * ez <= r * r) { const at = j * nx + i; if (!grid[at] || v < grid[at]) grid[at] = v; }
      }
    };
    for (const [r, v] of [[ZONE_C_METRES, 3], [LEGACY_ZONE_B_METRES, 2], [LEGACY_ZONE_A_METRES, 1]]) {
      for (const h of HOLES) for (let i = 0; i + 1 < h.line.length; i++) stamp(h.line[i][0], h.line[i][1], h.line[i + 1][0], h.line[i + 1][1], r, v);
    }
    return (x, z) => { const i = Math.floor((x - x0) / cell), j = Math.floor((z - z0) / cell); return i < 0 || j < 0 || i >= nx || j >= nz ? 0 : grid[j * nx + i]; };
  })();
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const boundsScratch = new THREE.Box3(), boundsCentre = new THREE.Vector3();
  for (let ti = 0; ti < TEMPLATES.length; ti++) {
    const tpl = TEMPLATES[ti], s = tpl.s;
    const exactForm = TREE_LOD.atlases[s][tpl.v];
    const atlas = exactForm ?? TREE_LOD.atlases[s][0];
    const T = trees[s], W = treeWhy[s], F = treeFill[s];
    const nAll = T.length / 6;
    /* the trees this template draws: all of the species, or its variant's share */
    const ks = [];
    for (let k = 0; k < nAll; k++) if (tpl.nv === 1 || variantOf(T[k * 6], T[k * 6 + 2], tpl.nv) === tpl.v) ks.push(k);
    const n = ks.length;
    const mats = new Float32Array(n * 16);
    const imp = new Float32Array(n * 6);   /* x, y, z, yaw, scaleXZ, scaleY */
    /* a per-tree tint (r, g, b multipliers, and a hash in w for the autumn
       stage) from where it stands: no two neighbours the same green, the way
       no two trees in a real stand are; read by the authored crown material
       through aTint */
    const tint = new Float32Array(n * 4);
    TREE_LOD.mats.push(mats);
    TREE_LOD.imp.push(imp);
    TREE_LOD.tint.push(tint);
    /* each tree's drawn height and the height of its crown centre: the tier
       is decided from the pixels THIS tree projects to, not a nominal one */
    const treeH = new Float32Array(n), treeCY = new Float32Array(n);
    /* which course zone each tree stands in (0 beyond, 1 A, 2 B, 3 C): in zone mode it IS the tier, in screen mode the floor */
    const zone = new Uint8Array(n);
    const templateBox = treeTemplateBounds([tpl.hr.crown, tpl.hr.trunk, ...(tpl.band ? [tpl.band.crown, tpl.band.trunk] : [])]);
    for (let j = 0; j < n; j++) {
      const k = ks[j];
      pos.set(T[k * 6], T[k * 6 + 1], T[k * 6 + 2]);
      const sy = T[k * 6 + 3];
      const measured = W[k] >= WHY_V2_INDIVIDUAL;
      const width = T[k * 6 + 5];
      /* Preserve authored proportions by default. Where crown measurements
         are reviewed, a height-based minimum can close a real gap off a tee.
         Use the map's scale for the mesh, impostor and shot obstacles together. */
      const sxz = measured && SCENERY?.useMeasuredCrownWidths
        ? width : Math.min(sy * 1.3, Math.max(sy * 0.75, width));
      const varied = measured ? 1 : (0.86 + (k % 7) * 0.045);
      treeH[j] = SPECIES[s].templateHeight * sy * varied;
      treeCY[j] = pos.y + treeH[j] * 0.5;
      /* a wood's fill stands one band out of the corridor (STAND_FILL_BANDS) */
      zone[j] = treeBandZone(courseZone(pos.x, pos.z), F[k] === 1, STAND_FILL_BANDS);
      if (zone[j] === 1) TREE_LOD.stats.zoneA++; else if (zone[j] === 2) TREE_LOD.stats.zoneB++;
      /* ky/kxz: this variant's own proportions brought to the species template's, so the drawn height stays the measured one */
      scl.set(sxz * tpl.kxz, sy * varied * tpl.ky, sxz * tpl.kxz);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), T[k * 6 + 4]);
      mtx.compose(pos, q, scl).toArray(mats, j * 16);
      imp[j * 6] = pos.x; imp[j * 6 + 1] = pos.y; imp[j * 6 + 2] = pos.z;
      const impXZ = exactForm ? scl.x : sxz, impY = exactForm ? scl.y : sy * varied;
      imp[j * 6 + 3] = T[k * 6 + 4]; imp[j * 6 + 4] = impXZ; imp[j * 6 + 5] = impY;
      treeTint(pos.x, pos.z, tint, j * 4, STAND_TINT_ON);
      const c = cell(pos.x, pos.z);
      c.lists[ti].push(j);
      includeTreeBounds(c.box, templateBox, atlas, mtx, pos, impXZ, impY,
        boundsScratch, boundsCentre);
    }
    if (!n) { TREE_LOD.tiers.push(null); continue; }
    const initialCapacity = initialTreeTierCapacity(n, !!RENDERER_LOADING);
    const spec = tpl.spec;
    /* a mesh tier is one InstancedMesh per part (crown, trunk, and for the
       hero its cards), every part sharing the tier's slot list */
    const tier = (parts, label) => {
      const meshes = parts.map(([name, geo, mat]) => {
        // Each drawable owns its instance attributes and their disposal,
        // even when authored detail levels reuse a template geometry.
        geo = geo.clone();
        /* the crossfade's per-instance (start time, mask code); a fifth
           vertex buffer at most, against WebGPU's eight */
        geo.setAttribute('aFade', TREE_GPU_CULL ? storageInstanceAttribute(initialCapacity, 2) : createFadeAttribute(initialCapacity));
        /* the authored crowns take a per-tree tint: a sixth vertex buffer, not dynamic, dirty ranges like the rest */
        if (name === 'crown') geo.setAttribute('aTint', TREE_GPU_CULL ? storageInstanceAttribute(initialCapacity, 4)
          : new THREE.InstancedBufferAttribute(new Float32Array(initialCapacity * 4), 4));
        const im = new THREE.InstancedMesh(geo, mat, initialCapacity);
        /* culled on the GPU (engine/tree-gpu-cull.mjs): the tier's buffers are storage buffers too */
        if (TREE_GPU_CULL) im.instanceMatrix = storageInstanceAttribute(initialCapacity, 16);
        im.count = 0;
        im.castShadow = true;
        im.receiveShadow = name === 'trunk';
        /* culled per cell by the tier update; the mesh's own sphere would be the whole course */
        im.frustumCulled = false;
        /* NOT DynamicDrawUsage: three's WebGPU path re-uploads such an attribute whole every frame; the tiers upload their dirty ranges through needsUpdate (flushRanges) */
        im.userData.tag = 'trees';
        im.name = `trees-${tpl.name}-${name}-${label}`;
        /* winter takes a broadleaf's leaves: its crown is not drawn, and the wood is (applyBareTrees) */
        if (name === 'crown' && isBroadleaf(GHIBLI.species[s].foliage.key)) WINTER.crowns.push(im);
        scene.add(im);
        stats.draws++;
        return im;
      });
      return { parts: meshes, fade: meshes.map(im => im.geometry.getAttribute('aFade')),
               tint: meshes.map(im => im.geometry.getAttribute('aTint')).filter(Boolean),
               slots: new Int32Array(meshes.length ? initialCapacity : 0), count: 0, dirtyM: [], dirtyF: [], idx: 0 };
    };
    const hr = tpl.hr, crownMat = crownMaterial(s, true), trunkMat = trunkMaterial(spec.tc, true, s);
    /* the trees a golfer walks among (band A, and not a wood's fill), for the shade round their roots: where each
       stands and how wide its foot is. Band B is past the shade's own reach from the corridor */
    if (WOODLAND_FLOOR?.root) {
      const footRadius = trunkFootRadius(hr.trunk.getAttribute('position'));
      for (let j = 0; j < n; j++) if (zone[j] === 1)
        ROOT_TREES.push(mats[j * 16 + 12], mats[j * 16 + 13], mats[j * 16 + 14], footRadius * Math.hypot(mats[j * 16], mats[j * 16 + 1], mats[j * 16 + 2]));
    }
    const rec = {
      n, treeH, treeCY, zone, species: s, variant: tpl.v,
      where: new Int32Array(n).fill(-1),
      tierOf: new Uint8Array(n),
      pend: new Uint8Array(n), pendN: new Uint8Array(n),
      /* the OUT half of a crossfade: which tier still draws the tree, and where */
      outTier: new Uint8Array(n), whereOut: new Int32Array(n).fill(-1),
      fadeT0: new Float32Array(n), fadeCode: new Uint8Array(n),
      t: [null,
        /* the bark texture needs the procedural trunk's UVs; an authored trunk has none and carries its colour instead */
        tier([['crown', hr.crown, crownMat], ['trunk', hr.trunk, trunkMat]], 't0'),
        /* band B's Full model, in the Hero's materials (TREE_BANDS) */
        tier(tpl.band ? [['crown', tpl.band.crown, crownMat], ['trunk', tpl.band.trunk, trunkMat]] : [], 'band'),
        // A reserved counter keeps existing captures/tools readable, with zero
        // geometry, materials or instance buffers for the removed mesh tier.
        tier([], 'reserved-lite'),
        impostorBatch(s, atlas, initialCapacity, 't3')],
    };
    for (let i = 1; i <= 4; i++) rec.t[i].idx = i;
    TREE_LOD.tiers.push(rec);
    stats.trees += n;
  }
  for (const c of TREE_LOD.cells) {
    c.y0 = c.box.min.y; c.y1 = c.box.max.y;
    c.lists = c.lists.map(l => Int32Array.from(l));
  }
  TREE_LOD.stats.cells = TREE_LOD.cells.length;
  /* the hero tiers culled per tree on the GPU before each frame (engine/tree-gpu-cull.mjs) */
  if (TREE_GPU_CULL) {
    treeGpuCull = createTreeGpuCull({ renderer, scene, sun });
    for (const rec of TREE_LOD.tiers) {
      const hero = rec?.t[1], atlases = rec && TREE_LOD.atlases[rec.species];
      const atlas = atlases && (atlases[rec.variant] ?? atlases[0]);
      if (hero?.parts.length === 2 && atlas) treeGpuCull.register(hero, { centreY: atlas.centreY, halfHeight: atlas.height / 2, radius: atlas.radius });
    }
  }
  /* the patch round the roots: one draw, under the snow with the rest of the cover */
  if (ROOT_TREES.length) {
    const mown = (x, z) => { const c = classify(x, z); return c.fair > 0.03 || c.green > 0.02 || c.tee > 0.02 || c.sand > 0.05 || c.path > 0.1; };
    const placed = rootPatchInstances(ROOT_TREES, { heightAt: terrainH, blocked: mown });
    stats.rootPatches = { trees: ROOT_TREES.length / 4, count: placed.count, shrunk: placed.shrunk, left: placed.left };
    if (placed.count) {
      const patches = rootPatchMesh(DETAIL, placed);
      patches.renderOrder = 1;
      WINTER.cover.push(patches); patches.visible = !WINTER.snow;
      scene.add(patches);
      stats.draws++;
    }
  }
  TREE_LOD.ready = true;
}

function variantOf(x, z, count) {
  return count > 1 ? Math.min(count - 1, Math.floor(hash2(x * 0.13 + 3.3, z * 0.17 + 7.7) * count)) : 0;
}

/* A tree is drawn by up to two tiers at once: its IN tier (tierOf, where)
   and, while a crossfade runs, its OUT tier (outTier, whereOut). Each tier's
   slot list is swap-removed and appended as before; what changed is that an
   entry also carries aFade = (fade start time, mask code), which the shader
   reads to decide per pixel which of a tree's two entries owns it
   (engine/tree-fade.mjs). The matrix and impostor writes copy from the
   tables built at boot, so a move never touches trees[]. */
function treeFadeWrite(tier, slot, t0, code) {
  for (const a of tier.fade) { a.array[slot * 2] = t0; a.array[slot * 2 + 1] = code; }
  tier.dirtyF.push(slot);
}
function treeTierWrite(s, tier, slot, k, t0, code) {
  if (tier.mesh) {
    const imp = TREE_LOD.imp[s];
    tier.pos.array.set(imp.subarray(k * 6, k * 6 + 3), slot * 3);
    tier.par.array[slot * 4] = imp[k * 6 + 3];
    tier.par.array[slot * 4 + 1] = imp[k * 6 + 4];
    tier.par.array[slot * 4 + 2] = imp[k * 6 + 5];
    tier.par.array[slot * 4 + 3] = 0;
  } else {
    const mats = TREE_LOD.mats[s];
    for (const im of tier.parts) im.instanceMatrix.array.set(mats.subarray(k * 16, k * 16 + 16), slot * 16);
  }
  if (tier.tint?.length) { const T = TREE_LOD.tint[s]; for (const a of tier.tint) a.array.set(T.subarray(k * 4, k * 4 + 4), slot * 4); }
  tier.dirtyM.push(slot);
  treeFadeWrite(tier, slot, t0, code);
}
/* the slots written this frame, as runs: a swap-remove touches one slot at
   each end of a tier, and one range from the lowest to the highest slot
   uploaded the whole tier between them -- 640 KB a frame for the pine tier
   on a walk that switches ten trees a frame */
function flushRanges(groups, dirty) {
  if (!dirty.length) return;
  dirty.sort((a, b) => a - b);
  const runs = [];
  let start = dirty[0], end = dirty[0];
  for (let i = 1; i < dirty.length; i++) {
    const v = dirty[i];
    if (v === end || v === end + 1) { end = v; continue; }
    runs.push([start, end]); start = end = v;
  }
  runs.push([start, end]);
  // Position, matrix and tint attributes share slot changes. Sort/coalesce
  // those slots once, then apply the same runs at each attribute's stride.
  for (const [attrs, stride] of groups) for (const a of attrs) {
    a.clearUpdateRanges();
    if (runs.length > 96) a.addUpdateRange(runs[0][0] * stride, (runs[runs.length - 1][1] - runs[0][0] + 1) * stride);
    else for (const [s0, s1] of runs) a.addUpdateRange(s0 * stride, (s1 - s0 + 1) * stride);
    a.needsUpdate = true;
  }
  dirty.length = 0;
}
/* swap-remove: the tree moved into the freed slot may hold this tier as its IN entry or as its OUT entry */
function tierRemove(s, tier, slot) {
  const sp = TREE_LOD.tiers[s], last = --tier.count;
  if (slot !== last) {
    const m = tier.slots[last];
    tier.slots[slot] = m;
    const isIn = sp.tierOf[m] === tier.idx;
    if (isIn) sp.where[m] = slot; else sp.whereOut[m] = slot;
    treeTierWrite(s, tier, slot, m, sp.fadeT0[m], isIn ? sp.fadeCode[m] : PAIR[sp.fadeCode[m]]);
  }
}
function tierAppend(s, tier, k, t0, code) {
  reserveTreeTier(tier, tier.count + 1, TREE_LOD.tiers[s].n);
  const slot = tier.count++;
  tier.slots[slot] = k;
  treeTierWrite(s, tier, slot, k, t0, code);
  return slot;
}
/* move one tree from tier `from` to tier `to` (0 = not drawn). With a fade
   in effect the old entry stays as the OUT half of a crossfade and the new
   one is appended as the IN half, both stamped with the same start time;
   a tree asked to go back while its fade runs swaps the two roles in place
   with the masks continuous; a tree asked for a THIRD tier finishes its
   pending OUT at once (a partial pop, only at cuts and hole jumps). */
function treeTierMove(s, k, from, to) {
  const sp = TREE_LOD.tiers[s], dur = TREE_LOD.fadeS, clock = TREE_LOD.fadeClock;
  TREE_LOD.stats.moves++;
  if (from && to) TREE_LOD.stats.switches++;
  if (dur > 0 && to && sp.outTier[k] === to && sp.tierOf[k] === from) {
    /* a switch back to the tier it is still fading out of: the tree wobbled across a threshold within one fade */
    TREE_LOD.stats.reversals++;
    const { t0, inCode } = reversedFade(clock, sp.fadeT0[k], dur, sp.fadeCode[k]);
    const wIn = sp.where[k], wOut = sp.whereOut[k];
    sp.where[k] = wOut; sp.whereOut[k] = wIn; sp.tierOf[k] = to; sp.outTier[k] = from;
    sp.fadeT0[k] = t0; sp.fadeCode[k] = inCode;
    treeFadeWrite(sp.t[to], wOut, t0, inCode);
    treeFadeWrite(sp.t[from], wIn, t0, PAIR[inCode]);
    TREE_LOD.queue.push({ s, k, t0: sp.fadeT0[k], drainAt: drainAt(sp.fadeT0[k], dur) });
    return;
  }
  if (sp.outTier[k]) { tierRemove(s, sp.t[sp.outTier[k]], sp.whereOut[k]); sp.outTier[k] = 0; }
  if (!to) {
    /* left the frustum: gone now, both halves */
    if (from) tierRemove(s, sp.t[from], sp.where[k]);
    sp.where[k] = -1; sp.tierOf[k] = 0; sp.fadeCode[k] = 0;
  } else if (!from || dur <= 0) {
    /* entered the frustum, or an instant switch */
    if (from) tierRemove(s, sp.t[from], sp.where[k]);
    sp.fadeCode[k] = 0; sp.fadeT0[k] = 0;
    sp.where[k] = tierAppend(s, sp.t[to], k, 0, 0); sp.tierOf[k] = to;
  } else {
    /* the crossfade: polarity alternates per tree so neighbours do not flip in step */
    const inCode = (k & 1) ? 2 : 1, t0 = Math.fround(clock);
    sp.outTier[k] = from; sp.whereOut[k] = sp.where[k];
    treeFadeWrite(sp.t[from], sp.whereOut[k], t0, PAIR[inCode]);
    sp.fadeT0[k] = t0; sp.fadeCode[k] = inCode;
    sp.where[k] = tierAppend(s, sp.t[to], k, t0, inCode); sp.tierOf[k] = to;
    TREE_LOD.queue.push({ s, k, t0, drainAt: drainAt(t0, dur) });
  }
}
/* fades whose OUT entry is fully discarded by now: drop the entry. An entry
   whose tree has since been re-timed (a reversal, a later fade) is stale
   and is skipped; the newer entry drains it. A reversed entry may sit
   behind later ones and drain a little late -- invisible, only a draw. */
function drainTreeFades() {
  const Q = TREE_LOD.queue;
  let changed = false;
  while (TREE_LOD.qHead < Q.length && Q[TREE_LOD.qHead].drainAt <= TREE_LOD.fadeClock) {
    const e = Q[TREE_LOD.qHead++], sp = TREE_LOD.tiers[e.s];
    if (sp.outTier[e.k] && sp.fadeT0[e.k] === e.t0) {
      tierRemove(e.s, sp.t[sp.outTier[e.k]], sp.whereOut[e.k]);
      sp.outTier[e.k] = 0; sp.fadeCode[e.k] = 0;
      treeFadeWrite(sp.t[sp.tierOf[e.k]], sp.where[e.k], 0, 0);
      changed = true;
    }
  }
  if (TREE_LOD.qHead > 4096) { TREE_LOD.queue = Q.slice(TREE_LOD.qHead); TREE_LOD.qHead = 0; }
  return changed;
}
/* the clock is an f32 in the shader: past FADE_EPOCH_S it is wound back by
   an epoch, together with every fade in flight, so a twelve-minute bansafari
   never runs it out of precision */
function rebaseFadeClock() {
  if (TREE_LOD.fadeClock < FADE_EPOCH_S) return;
  const E = FADE_EPOCH_S, Q = TREE_LOD.queue;
  TREE_LOD.fadeClock -= E;
  for (let i = TREE_LOD.qHead; i < Q.length; i++) {
    const e = Q[i], sp = TREE_LOD.tiers[e.s];
    const live = sp.outTier[e.k] && sp.fadeT0[e.k] === e.t0;
    e.t0 = Math.fround(e.t0 - E); e.drainAt -= E;
    if (live) {
      sp.fadeT0[e.k] = e.t0;
      treeFadeWrite(sp.t[sp.tierOf[e.k]], sp.where[e.k], e.t0, sp.fadeCode[e.k]);
      treeFadeWrite(sp.t[sp.outTier[e.k]], sp.whereOut[e.k], e.t0, PAIR[sp.fadeCode[e.k]]);
    }
  }
}
/* the harness's consistency check: every drawn slot belongs to exactly one
   tree as its IN or OUT entry, and no tree holds both in one tier */
function treeTierAudit() {
  const out = { ok: true, species: [] };
  for (let s = 0; s < TREE_LOD.tiers.length; s++) {
    const sp = TREE_LOD.tiers[s];
    if (!sp) continue;
    let sumCount = 0, inCount = 0, outCount = 0, roundTrip = true, noSelfPair = true;
    for (let i = 1; i <= 4; i++) {
      const tier = sp.t[i];
      sumCount += tier.count;
      for (let slot = 0; slot < tier.count; slot++) {
        const k = tier.slots[slot];
        if (!((sp.tierOf[k] === i && sp.where[k] === slot) || (sp.outTier[k] === i && sp.whereOut[k] === slot))) roundTrip = false;
      }
    }
    for (let k = 0; k < sp.n; k++) {
      if (sp.tierOf[k]) inCount++;
      if (sp.outTier[k]) { outCount++; if (sp.outTier[k] === sp.tierOf[k]) noSelfPair = false; }
    }
    const ok = sumCount === inCount + outCount && roundTrip && noSelfPair;
    out.species.push({ sumCount, inCount, outCount, roundTrip, noSelfPair, ok });
    if (!ok) out.ok = false;
  }
  return out;
}

const TREE_FRUSTUM = new THREE.Frustum(), TREE_PROJ = new THREE.Matrix4();
/* per frame: a cell outside the frustum draws nothing, unless its trees can
   shadow the view (castsIntoView): then they stay, as impostors, for their
   shadows alone. Inside it every tree
   is tiered from the pixels its own height projects to at its own distance
   (to the crown centre, height included: from 330 m straight up a tree
   under the camera is 330 m away), with the hysteresis band on each
   boundary; only trees whose tier changed move, and a move is a crossfade */
function updateTreeTiers() {
  if (!TREE_LOD.ready || TREE_LOD.frozen) return;
  const tStart = performance.now();
  rebaseFadeClock();
  let changed = drainTreeFades();
  TREE_PROJ.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  TREE_FRUSTUM.setFromProjectionMatrix(TREE_PROJ, renderer.coordinateSystem, camera.reversedDepth ?? false);
  const viewportH = renderResolution.detailHeight();
  const Kpx = viewportH / (2 * Math.tan(camera.fov * 0.5 * Math.PI / 180));
  const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
  const thr = [TREE_LOD.heroPx, TREE_LOD.switchPx, TREE_LOD.impostorPx], hy = TREE_LOD.hysteresis;
  const force = TREE_LOD.force, reset = TREE_LOD.resetPending, cellMode = TREE_LOD.cellMode;
  // Geographic/forced detail depends only on this policy, not the camera.
  // A settled visible cell can reuse it; frustum checks and fade draining
  // still run every frame. Screen mode and unfinished dwell never reuse it.
  const zoneMode = TREE_LOD.lodMode === 'zone', ZT = TREE_LOD.zoneTiers;
  const distantHeroPx = TREE_LOD.distantHeroPx || 0;
  /* nearness raises a tree's detail only beside the pixel rule (the geographic opt-out keeps place alone), and only
     in the cells within reach of the tallest tree's threshold: the other cells' outer trees are not measured */
  const nearOn = zoneMode && distantHeroPx && !force;
  const nearFullPx = nearOn ? (TREE_LOD.nearFull || 0) * viewportH : 0, nearHeroPx = nearOn ? (TREE_LOD.nearHero || 0) * viewportH : 0;
  let nearReach = 0;
  if (nearFullPx || nearHeroPx) {
    TREE_LOD.tallest ??= TREE_LOD.tiers.reduce((top, sp) => sp ? sp.treeH.reduce((a, b) => Math.max(a, b), top) : top, 1);
    nearReach = TREE_LOD.tallest * Kpx / (Math.min(nearFullPx || Infinity, nearHeroPx || Infinity) * (1 - hy));
  }
  const decisionKey = force || (zoneMode && !distantHeroPx ? ZT.reduce((key, tier, i) => key | ((tier === 4 ? 1 : 0) << i), 16) : 0);
  const floorA = TREE_LOD.floors[0], floorB = TREE_LOD.floors[1], reachH = TREE_LOD.floorReach[0], reachF = TREE_LOD.floorReach[1], floorAFar = Math.max(floorA, 2);
  const cells = TREE_LOD.cells;
  /* set by placeSun; absent, only the trees in view are drawn */
  const sweep = TREE_LOD.shadowSweep;
  let visible = 0, shadowCells = 0, shadowTrees = 0;
  for (let ci = 0; ci < cells.length; ci++) {
    const c = cells[ci];
    if (!TREE_FRUSTUM.intersectsBox(c.box)) {
      if (sweep && castsIntoView(c, sweep)) {
        /* nothing of it is on screen but its shadow, so it changes at once:
           a crossfade would only dither a shadow the two agree on */
        if (!c.shadowOnly) { cellToImpostors(c); c.visible = false; c.shadowOnly = true; changed = true; }
        shadowCells++;
        shadowTrees += c.treeCount ??= c.lists.reduce((n, list) => n + list.length, 0);
        continue;
      }
      if (c.visible || c.shadowOnly) {
        for (let s = 0; s < TREE_LOD.tiers.length; s++) {
          const sp = TREE_LOD.tiers[s];
          if (!sp) continue;
          const L = c.lists[s];
          for (let i = 0; i < L.length; i++) { const k = L[i]; if (sp.tierOf[k]) treeTierMove(s, k, sp.tierOf[k], 0); }
        }
        c.visible = false; c.shadowOnly = false; changed = true;
      }
      continue;
    }
    /* back in view: its trees enter as any tree entering the view does, at
       once in their own tier; those still wanted as impostors stay where they are */
    const entering = c.shadowOnly;
    c.shadowOnly = false;
    const wasVisible = c.visible;
    c.visible = true; visible++;
    if (decisionKey && !reset && wasVisible && c.tierDecisionKey === decisionKey) continue;
    let settled = true;
    let pxCell = 0;
    const nearCell = nearReach > 0 && Math.hypot(Math.max(c.x0 - cx, 0, cx - c.x1), Math.max(c.y0 - cy, 0, cy - c.y1), Math.max(c.z0 - cz, 0, cz - c.z1)) < nearReach;
    if (cellMode) {
      const dx = Math.max(c.x0 - cx, 0, cx - c.x1), dy = Math.max(c.y0 - cy, 0, cy - c.y1), dz = Math.max(c.z0 - cz, 0, cz - c.z1);
      pxCell = TREE_LOD.nominalHeight * Kpx / Math.max(1, Math.hypot(dx, dy, dz));
    }
    for (let s = 0; s < TREE_LOD.tiers.length; s++) {
      const sp = TREE_LOD.tiers[s];
      if (!sp) continue;
      const imp = TREE_LOD.imp[s], L = c.lists[s], H = sp.treeH, CY = sp.treeCY, T = sp.tierOf, Z = sp.zone, PD = sp.pend, PN = sp.pendN, dwell = TREE_LOD.dwell;
      for (let i = 0; i < L.length; i++) {
        const k = L[i];
        // Geographic opt-out and forced review tiers skip distance.
        // The distant-Hero exception only considers zone A/B trees.
        let d = 1, px = 0;
        if (!force && (!zoneMode || (distantHeroPx && ((Z[k] > 0 && Z[k] <= 2) || nearCell)))) {
          const dx = imp[k * 6] - cx, dy = CY[k] - cy, dz = imp[k * 6 + 2] - cz;
          d = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz));
          px = cellMode ? pxCell : H[k] * Kpx / d;
        }
        /* a tree entering from its shadow-only tier is judged as any tree entering the view */
        const cur = T[k], was = entering ? 0 : cur;
        let want;
        if (force) want = force;
        else if (zoneMode) {
          want = ZT[Z[k] ? Z[k] - 1 : 3];
          if (distantHeroPx && want < 4 && Z[k] > 0 && Z[k] <= 2) {
            // Reuse the current tier's 10% hysteresis, six-frame dwell and
            // complementary fade below. Fresh/reset trees use the threshold.
            const band = reset || !was ? 1 : was < 4 ? 1 - hy : 1 + hy;
            if (px < distantHeroPx * band) want = 4;
          }
          /* near the eye: Hero for what fills the view, the Full model for what its impostor can no longer show */
          if (nearCell && want !== 1) {
            const fresh = reset || !was;
            if (nearHeroPx && px > nearHeroPx * (fresh ? 1 : was === 1 ? 1 - hy : 1 + hy)) want = 1;
            else if (want === 4 && nearFullPx && px > nearFullPx * (fresh ? 1 : was < 4 ? 1 - hy : 1 + hy)) want = 2;
          }
        }
        else if (!was || reset) { want = 1; while (want < 4 && px < thr[want - 1]) want++; }
        else {
          want = was;
          while (want > 1 && px > thr[want - 2] * (1 + hy)) want--;
          while (want < 4 && px < thr[want - 1] * (1 - hy)) want++;
        }
        /* the corridor's floor, unless a forced tier is being judged on its own */
        /* the floors are zone A's and B's; the outer band (3) exists for the zone rule and has no floor here */
        if (!force && !zoneMode && Z[k] && Z[k] <= 2) {
          /* the reaches carry the same 10% band as the pixel boundaries, so a tree at a reach does not flip */
          const rH = reachH * (was === floorA ? 1.1 : 1), rF = reachF * (was && was <= 2 ? 1.1 : 1);
          const fl = Z[k] === 1 ? (d < rH ? floorA : d < rF ? floorAFar : 4) : (d < rF ? floorB : 4);
          if (want > fl) want = fl;
        }
        // Old review URLs and screen-mode floors may still request 2/3. Resolve every
        // mesh request to Hero before touching drawable slots, but for band B's Full.
        want = want === 4 ? 4 : want === 2 && zoneMode && !force && TREE_BANDS ? 2 : 1;
        if (want !== cur) {
          /* a tree entering the frustum, a reset or a forced tier switches at once; otherwise
             the new tier has to be wanted for dwell frames running */
          if (!was || reset || force || dwell <= 0 || (PD[k] === want && PN[k] >= dwell - 1)) {
            /* out of the shadow-only tier first, so nothing fades in view */
            if (cur !== was) treeTierMove(s, k, cur, 0);
            treeTierMove(s, k, was, want); changed = true; PN[k] = 0;
          }
          else if (PD[k] === want) { PN[k]++; settled = false; }
          else { PD[k] = want; PN[k] = 1; settled = false; }
        } else PN[k] = 0;
      }
    }
    c.tierDecisionKey = settled ? decisionKey : 0;
  }
  TREE_LOD.resetPending = false;
  TREE_LOD.stats.cellsVisible = visible;
  TREE_LOD.stats.shadowCells = shadowCells;
  TREE_LOD.stats.shadowTrees = shadowTrees;
  TREE_LOD.stats.fading = TREE_LOD.queue.length - TREE_LOD.qHead;
  TREE_LOD.stats.updateMs = performance.now() - tStart;
  if (!changed) return;
  TREE_LOD.stats.updates++;
  TIER_FRAME = FRAME_NO;
  let t0 = 0, t1 = 0, t2 = 0, t3 = 0;
  for (const species of TREE_LOD.tiers) {
    if (!species) continue;
    for (let i = 1; i <= 4; i++) {
      const tier = species.t[i];
      if (tier.dirtyM.length || tier.dirtyF.length) treeUploadsThisFrame++;
      if (tier.mesh) {
        tier.geo.instanceCount = tier.count;
        tier.mesh.visible = tier.count > 0;
        flushRanges([[[tier.pos], 3], [[tier.par], 4], [tier.tint || [], 4]], tier.dirtyM);
      } else {
        for (const im of tier.parts) im.count = tier.count;
        flushRanges([[tier.tint || [], 4], [tier.parts.map(im => im.instanceMatrix), 16]], tier.dirtyM);
      }
      flushRanges([[tier.fade, 2]], tier.dirtyF);
    }
    t0 += species.t[1].count; t1 += species.t[2].count; t2 += species.t[3].count; t3 += species.t[4].count;
  }
  TREE_LOD.stats.tier0 = t0; TREE_LOD.stats.tier1 = t1; TREE_LOD.stats.tier2 = t2; TREE_LOD.stats.tier3 = t3;
}
const TREE_SWEEP = new THREE.Box3(), TREE_SWEEP_POINT = new THREE.Vector3();
/* Can an out-of-view cell shadow the view? Its box must stand inside the
   shadow map's square, in the light's plane; and swept away from the sun as
   far as a shadow of it can fall -- to 30 m below its lowest point, and no
   longer than the map reaches -- it must meet the view's frustum. */
function castsIntoView(c, w) {
  const b = c.box, hx = (b.max.x - b.min.x) / 2, hy = (b.max.y - b.min.y) / 2, hz = (b.max.z - b.min.z) / 2;
  const mx = (b.max.x + b.min.x) / 2 - w.cx, my = (b.max.y + b.min.y) / 2 - w.cy, mz = (b.max.z + b.min.z) / 2 - w.cz;
  if (Math.abs(mx * w.rx + my * w.ry + mz * w.rz) > w.R + hx * Math.abs(w.rx) + hy * Math.abs(w.ry) + hz * Math.abs(w.rz)) return false;
  if (Math.abs(mx * w.ux + my * w.uy + mz * w.uz) > w.R + hx * Math.abs(w.ux) + hy * Math.abs(w.uy) + hz * Math.abs(w.uz)) return false;
  const reach = Math.min(3 * w.R, (b.max.y - b.min.y + 30) / Math.max(w.dy, 0.05));
  TREE_SWEEP.copy(b)
    .expandByPoint(TREE_SWEEP_POINT.set(b.min.x - w.dx * reach, b.min.y - w.dy * reach, b.min.z - w.dz * reach))
    .expandByPoint(TREE_SWEEP_POINT.set(b.max.x - w.dx * reach, b.max.y - w.dy * reach, b.max.z - w.dz * reach));
  return TREE_FRUSTUM.intersectsBox(TREE_SWEEP);
}
/* every tree of a cell to its impostor at once, both halves of any fade included */
function cellToImpostors(c) {
  for (let s = 0; s < TREE_LOD.tiers.length; s++) {
    const sp = TREE_LOD.tiers[s];
    if (!sp) continue;
    for (const k of c.lists[s]) {
      if (sp.tierOf[k] === 4 && !sp.outTier[k]) continue;
      if (sp.tierOf[k]) treeTierMove(s, k, sp.tierOf[k], 0);
      treeTierMove(s, k, 0, 4);
    }
  }
}

lap('tree tiers (Hero + Impostor, cells)', { trees: stats.trees | 0, cells: TREE_LOD.cells.length });
/* The far ring's impostors cast only while the shadow box reaches past its
   tuned 1150 m (placeSun): the camera is then far enough out to see the far
   forest beside the course's, and nearer views pay nothing for it. */
const VISTA_SHADOW_CASTERS = [];
/* Beyond the planted middle ring the hills still carry forest, and a bare green
   hillside a kilometre off reads as clear-cut. One cone per stand-in, no trunks,
   no shadows, one draw call: at that distance a conifer is its silhouette. */
/* A measured-only course used to retain UNKNOWN canopy outside its acquired
   coverage and so planted nothing there -- Lidingö's Bogesundslandet and
   Visby's inland were green plates to the horizon. The land-cover record is a
   measurement of that canopy (the orthophoto, calibrated on this ground's own
   LiDAR stand fields), so where it speaks the far ring stands on it; where it
   is silent such a course still plants nothing. */
const MEASURED_ONLY = M.infra.vegetationPlacement === 'measured-only';
if (BAKE_VISTA && !(!MEASURED_ONLY || LANDCOVER_REC)) {
  // This course plants no far vista at all; the publisher records exactly that.
  VISTA_BAKE_DATA = { none: true, variant: vistaVariant(LOWQ), revision: COURSE_SOURCE_REVISION,
    identity: V2_SELECTION.graph ? await preparedVistaIdentity({ meta: CMETA,
      groundSha256: V2_SELECTION.graph.course.groundManifest.sha256, lowQuality: LOWQ,
      revision: COURSE_SOURCE_REVISION }) : null };
}
if (!MEASURED_ONLY || LANDCOVER_REC) {
  /* THE FAR RING IS NOT THE IMAGERY'S RING, and it used to be gated on it.
     Both loops below sat inside `if (M.cover)`, so a course with no tree-cover
     raster got no distant trees AT ALL -- and the far ring never reads the
     raster's contents anyway, only its box, as the ground it must not close
     over. That was invisible while every course had one; Visby has none (OSM
     carries no vegetation polygon inside its property and the LiDAR generation
     owns everything it covers), and with a ring graph reaching 16 km the
     horizon was bare hills to the skyline. The middle ring, which does read the
     raster, is still gated; the far ring skips the imagery's box where there is
     one and the MEASURED vegetation where there is not, so the six courses that
     have a raster are untouched. */
  const cv = M.cover;
  const inset = 50;
  const rnd2 = (i, j) => hash2(i * 4241 + 5, j * 7573 + 11);
  /* no impostor conifer stands in a field, a garden block, a clear-fell or the yard */
  const openLand = (px, pz) => {
    if (SCENERY?.isLandmarkTreeObstruction?.(px, pz, 5,
      landmarkArchitecture?.replacedLandmarkIds)) return true;
    for (const q of LI.at(px, pz))
      if (q.kind !== 'industrial' && q.kind !== 'commercial' && polygonSignedDistance(px, pz, q, ringSD, 1) < 0) return true;
    for (const q of SI.at(px, pz)) if (ringSD(px, pz, q.ring, 1) < 0) return true;
    return false;
  };
  /* the same test every planter makes: never on a lake, never on its shore
     band, never below its water. These two rings had only the flat sea floor
     to go by, which on an inland course is the lowest lake and says nothing
     about the others -- cones stood in Stor-Rössjön as soon as the ground
     under them was measured rather than carved. */
  const inWater = (px, pz, h) => {
    for (const w of WI.at(px, pz)) {
      if (w.stream || (CONTINUOUS_OCEAN && w.isSea)) continue;
      if (ringSD(px, pz, w.ring, 3) < 3 || h < w.level + 0.5) return true;
    }
    /* and the water only the ground knows: flat lake surfaces past the rings */
    return typeof terrainV2.isFlatWaterAt === 'function' && terrainV2.isFlatWaterAt(px, pz);
  };
  const cvx1 = cv ? cv.x0 + cv.nx * cv.cell : 0, cvz1 = cv ? cv.z0 + cv.nz * cv.cell : 0;
  /* THE FAR RING CONTINUES WHATEVER POPULATION IT MEETS. Where the middle
     band planted nothing -- every candidate fell inside the measured
     coverage, or the course is measured-only -- the first tree outside the
     coverage stands next to a LiDAR stand tree, and it takes that
     population's own heights and stem density (engine/far-ring-calibration
     .mjs), thinning with distance in three bands. Where the lattice planted
     a band the far ring still meets the lattice, and stays as it was. The
     condition is MEASURED at boot, not declared: the lattice's own count. */
  const legacyLatticeCount = treeWhy.reduce((sum, W) => sum + W.filter(w => w < WHY_V2_INDIVIDUAL).length, 0);
  const FAR_CAL = V2_VEG_PLAN && V2_VEG_COVER?.bounds && legacyLatticeCount === 0
    ? calibrateFarRing({
      standHeights: V2_VEG_PLAN.instances.filter(t => t.kind === 'stand').map(t => t.height),
      /* the stand planter's own allometry and overlap, from the DYNAMICALLY
         loaded runtime: the calibration module must not import it, or the
         v2 chunk becomes reachable from the flagless entry (check-app-build) */
      planting: V2_VEGETATION.mod.STAND_PLANTING,
      crownRadiusAt: h => V2_VEGETATION.mod.crownRadiusForHeight(h, V2_VEGETATION.mod.STAND_PLANTING.allometry),
    })
    : null;
  /* One planting run. `replay` is a prepared record's bit reader: a clear bit
     skips the candidate, a set bit plants it with every test skipped and every
     value recomputed below (engine/prepared-vista.mjs). Without it the run
     makes its decisions as it always has, and records them for a bake. */
  const plantVista = async replay => {
  const pts = [], ptsSize = [];   /* ptsSize, calibrated only: [height, crown radius] per far tree, else undefined */
  const farBandCounts = [0, 0, 0];
  let vistaSkippedInsideCoverage = 0;
  const decisions = replay ? null : [];
  /* a planted candidate marks its own decision; only the recording run keeps them */
  const planted = () => { if (decisions) decisions[decisions.length - 1] = 1; };
  /* the data ring: where the plans or the survey still reach */
  const GAP2 = LOWQ ? 18 : 13;
  const dataRing = !!cv && !MEASURED_ONLY;
  /* one candidate of the data ring: every test, then the plant */
  const dataCell = (x, z) => {
    const i = Math.floor(x / GAP2), j = Math.floor(z / GAP2);
    /* inside the planted ring a cone stands only where the planter has
       thinned out: its chance is the complement of the planter's */
    if (!replay && x > MIDR.x0 + inset && x < MIDR.x1 - inset &&
        z > MIDR.z0 + inset && z < MIDR.z1 - inset &&
        rnd2(i + 61, j + 47) < midrEdgeFade(x, z)) return;
    const px = x + (rnd2(i, j) - 0.5) * GAP2 * 1.6;
    const pz = z + (rnd2(i + 7, j + 3) - 0.5) * GAP2 * 1.6;
    if (!replay) {
    if (V2_VEG_COVER && V2_VEG_COVER.covers(px, pz)) return;
    const cvv = coverAt(px, pz);
    let wooded = cvv === 3;
    /* the surveyed rings only speak where the imagery has no answer */
    if (!wooded && cvv === 0) for (const v of VI.at(px, pz)) {
      if ((v.kind === 'forest' || v.kind === 'wood') && polygonSignedDistance(px, pz, v, ringSD, 1) < 0) { wooded = true; break; }
    }
    if (!wooded) return;
    if (openLand(px, pz)) return;
    if (rnd2(i + 19, j + 13) > 0.8) return;
    }
    const h = terrainH(px, pz);
    if (!replay) {
    if (COASTAL_WATER ? (COASTAL_WATER.isWaterAt?.(px, pz, h) ?? COASTAL_WATER.isSeaAt(px, pz)) : h < VISTA_SEA_LEVEL) return;
    if(CONTINUOUS_OCEAN?.isIslandAt?.(px,pz)&&h<SEA_WORLD_LEVEL+3)return;
    if (inWater(px, pz, h)) return;
    }
    pts.push(px, h - 0.4, pz, 0.8 + rnd2(i + 5, j + 23) * 0.7);
    planted();
  };
  const GAP3 = LOWQ ? 42 : 30;
  /* Calibrated, the lattice is walked at the NEAR band's spacing everywhere
     and a coarser band keeps one candidate in (spacing / near)^2 of its
     cells by hash -- one walk, three densities, no seam between them. */
  const farStep = FAR_CAL ? farRingSpacing(0, FAR_CAL, LOWQ) : GAP3;
  /* one candidate of the far ring */
  const farCell = (x, z) => {
    if (cv && x > cv.x0 && x < cvx1 && z > cv.z0 && z < cvz1) return;
    const i = Math.floor(x / farStep), j = Math.floor(z / farStep);
    const px = x + (rnd2(i + 51, j + 29) - 0.5) * farStep * 1.6;
    const pz = z + (rnd2(i + 87, j + 61) - 0.5) * farStep * 1.6;
    /* the measured generation is the box this ring must not close over --
       its trees are already standing there. This used to be tested only
       where a course had no raster, so on a coverage wider than the raster
       (Ängsö, Norrfällsviken) cones stood among the measured stands. */
    if (!replay && V2_VEG_COVER && V2_VEG_COVER.covers(px, pz)) { vistaSkippedInsideCoverage++; return; }
    let band = 2, bandSpacing = farStep;
    if (FAR_CAL) {
      const dCover = V2_VEG_COVER.distanceOutside(px, pz);
      const spacing = farRingSpacing(dCover, FAR_CAL, LOWQ);
      bandSpacing = spacing;
      band = spacing === farStep ? 0 : dCover < 1800 ? 1 : 2;
      const keep = (farStep * farStep) / (spacing * spacing);
      if (!replay && keep < 1 && rnd2(i + 23, j + 91) > keep) return;
    }
    /* THE RECORD SAYS WHERE THE FOREST IS. Where the orthophoto was read, a
       cone stands on closed canopy and nowhere else -- not on the pasture,
       the field, the town or the clear-fell the noise gap used to miss; only
       where the record is silent does the old dressing rule (forest
       everywhere but the noise gaps and the declared open land) still hold. */
    /* A CONE NEVER STANDS ON A PLAYED SURFACE, whatever any classifier says.
       This branch had no defence of its own: openLand knows landuse and
       surroundings rings and nothing about the course, because UNKNOWN had
       never occurred INSIDE one -- within the record's box every cell carries
       a class. Refusing the record's WATER verdict for the colour and ALSO
       handing those cells here would have created exactly that case on the
       one course whose record calls half its cells water, so the
       reclassification is not made (the colour refusal in vistaGround
       stands). Measured, it had not in fact put a cone on any played surface
       -- but it removed the reason the omission was safe, and a misread
       fairway would reach a green by the same route. The guard is cheap and
       explicit; the assumption was neither. */
    const lc = landAt(px, pz);
    if (!replay) {
    if (lc === LANDCOVER.UNKNOWN && MEASURED_ONLY) return;
    if (lc !== LANDCOVER.UNKNOWN) {
      if (!isTreeClass(lc)) return;
      /* inside the planted ring the planter now reads the same record, so
         a cone stands only where it has thinned out -- as the data ring does */
      if (px > MIDR.x0 + inset && px < MIDR.x1 - inset && pz > MIDR.z0 + inset && pz < MIDR.z1 - inset &&
          M.infra.vegetationPlacement !== 'measured-only' && rnd2(i + 61, j + 47) < midrEdgeFade(px, pz)) return;
    } else {
      if (fbm(px * 0.0011, pz * 0.0011, 2) < -0.18) return;   /* pasture gaps */
      if (openLand(px, pz)) return;
    }
    /* the played ground, by the same test the middle planter makes, and only
       where the course actually is -- classify() is the course's own rule and
       says nothing a kilometre out, so the far ring pays for it over playB
       alone */
    if (px > playB.x0 - 60 && px < playB.x1 + 60 && pz > playB.z0 - 60 && pz < playB.z1 + 60) {
      const pc = classify(px, pz);
      if (pc.fair > 0.05 || pc.green > 0.02 || pc.tee > 0.02 || pc.sand > 0.05 || pc.path > 0.15) return;
    }
    /* a course may declare places this ring must not close over -- a churchyard
       it looks across at, a cleared works yard. They are facts about one place,
       so they come from the course's own module, never from the engine: the
       hardcoded coordinate that used to sit here was Norrfällsviken's, and it
       was punching that clearing into five other courses' horizons. */
    if (CLEARINGS.some(cl => Math.hypot(px - cl.c[0], pz - cl.c[1])
          < cl.r + (cl.wobble ? fbm(px * 0.01, pz * 0.01, 2) * cl.wobble : 0))) return;
    /* a ski slope, a jump's landing hill or a pitch is open whatever a 12 m cell says */
    if (SURR && SI.at(px, pz).some(q => (q.kind === 'piste' || q.kind === 'pitch' || q.kind === 'track') && ringSD(px, pz, q.ring, 1) < 0)) return;
    /* the 15% thinning was the dressing rule's own texture; a cell the record
       calls closed canopy is closed, and from 500 m up the far forest read as
       meadow with trees on it at one cone per 1,060 m2 */
    if (lc === LANDCOVER.UNKNOWN && rnd2(i + 9, j + 33) > 0.85) return;
    /* calibrated, a stem's chance is the record's LOCAL tree fraction over
       the cell and its eight neighbours, the way a stand thins at its own
       edge, rather than one cell's whole verdict */
    if (FAR_CAL && lc !== LANDCOVER.UNKNOWN) {
      const fraction = treeFraction(landAt, px, pz, LANDCOVER_REC.cell);
      if (fraction >= 0 && rnd2(i + 41, j + 17) > fraction) return;
    }
    }
    const h = terrainH(px, pz);
    if (!replay) {
    if (COASTAL_WATER ? (COASTAL_WATER.isWaterAt?.(px, pz, h) ?? COASTAL_WATER.isSeaAt(px, pz)) : h < GEO.seaLevel + 1.5) return;
    if(CONTINUOUS_OCEAN?.isIslandAt?.(px,pz)&&h<SEA_WORLD_LEVEL+3)return;
    if (inWater(px, pz, h)) return;
    // Calibrated landcover can call this closed canopy even beside an open
    // jump. Apply the crown clearance to that branch as well as openLand.
    if (SCENERY?.isLandmarkTreeObstruction?.(px, pz, 10,
      landmarkArchitecture?.replacedLandmarkIds)) return;
    }
    pts.push(px, h - 0.5, pz, 1.5 + rnd2(i + 3, j + 71) * 1.1);
    planted();
    if (FAR_CAL) {
      /* the band's own spacing, so a thinned band's quad is grown to cover
         the stems it stands in for instead of drawing one of them */
      const tree = farRingTree(FAR_CAL, rnd2(i + 3, j + 71), rnd2(i + 13, j + 57), lc === LANDCOVER.LIGHT_TREES, undefined, bandSpacing);
      ptsSize[pts.length / 4 - 1] = [tree.height, tree.radius];
      farBandCounts[band]++;
    }
  };
  if (!replay) {
    if (dataRing) for (let z = cv.z0; z < cvz1; z += GAP2) {
      if (shouldYieldWork()) await yieldWork();
      for (let x = cv.x0; x < cvx1; x += GAP2) { decisions.push(0); dataCell(x, z); }
    }
    for (let z = FARR.z0; z < FARR.z1; z += farStep) {
      if (shouldYieldWork()) await yieldWork();
      for (let x = FARR.x0; x < FARR.x1; x += farStep) { decisions.push(0); farCell(x, z); }
    }
  } else {
    /* only the set bits: each is mapped back to its row and column, whose
       coordinates are accumulated exactly as the loops above accumulate them */
    const steps = (from, to, step) => { const out = []; for (let v = from; v < to; v += step) out.push(v); return out; };
    const xsD = dataRing ? steps(cv.x0, cvx1, GAP2) : [], zsD = dataRing ? steps(cv.z0, cvz1, GAP2) : [];
    const xsF = steps(FARR.x0, FARR.x1, farStep), zsF = steps(FARR.z0, FARR.z1, farStep);
    const nD = xsD.length * zsD.length, total = nD + xsF.length * zsF.length;
    if (total !== replay.candidates) return null;
    const bits = replay.bits;
    let kept = 0;
    for (let b = 0; b < bits.length; b++) {
      let byte = bits[b];
      if (!byte) continue;
      if ((b & 4095) === 0 && shouldYieldWork()) await yieldWork();
      for (let bit = 0; byte; bit++, byte >>= 1) {
        if (!(byte & 1)) continue;
        const k = b * 8 + bit;
        if (k >= total) return null;
        const before = pts.length;
        if (k < nD) dataCell(xsD[k % xsD.length], zsD[Math.floor(k / xsD.length)]);
        else { const f = k - nD; farCell(xsF[f % xsF.length], zsF[Math.floor(f / xsF.length)]); }
        if (pts.length === before) return null;   /* a set bit that plants nothing is not this record */
        kept++;
      }
    }
  }
  return { pts, ptsSize, farBandCounts, farStep, decisions,
    skipped: replay ? replay.skipped : vistaSkippedInsideCoverage };
  };
  /* A prepared record is used only for this revision, these inputs and the
     exact planting it was baked from: the replay's digest must reproduce the
     bake's, or the vista is planted the ordinary way. */
  const vistaInputs = preparedVistaInputs({
    landmarks: landmarkArchitecture?.replacedLandmarkIds ? [...landmarkArchitecture.replacedLandmarkIds] : [],
    flags: { vegetation: !!V2_VEG_PLAN, coverage: !!V2_VEG_COVER, landcover: !!LANDCOVER_REC, surroundings: !!SURR,
      mown: !!MOWN_REC, flatWater: typeof terrainV2.isFlatWaterAt === 'function', ocean: !!CONTINUOUS_OCEAN,
      coastal: !!COASTAL_WATER, legacyLattice: legacyLatticeCount },
  });
  const vistaIdentity = V2_SELECTION.graph ? await preparedVistaIdentity({ meta: CMETA,
    groundSha256: V2_SELECTION.graph.course.groundManifest.sha256, lowQuality: LOWQ,
    revision: COURSE_SOURCE_REVISION }) : null;
  let vistaRun = null;
  BOOT_PERF.preparedVista = false;
  const preparedVista = await PREPARED_VISTA_LOADING;
  if (usablePreparedVista(preparedVista, { identity: vistaIdentity, inputs: vistaInputs })) {
    try {
      const replayed = await plantVista({ bits: preparedVista.bits, candidates: preparedVista.candidates,
        skipped: preparedVista.skipped ?? 0 });
      if (replayed && await vistaDigest(replayed.pts, replayed.ptsSize) === preparedVista.digest) {
        vistaRun = replayed; BOOT_PERF.preparedVista = true;
      } else BOOT_PERF.preparedVista = 'mismatch';
    } catch { BOOT_PERF.preparedVista = 'mismatch'; }
  }
  if (!vistaRun) vistaRun = await plantVista(null);
  if (BAKE_VISTA) {
    // The publisher records this exact production planting; no second copy of its rules.
    VISTA_BAKE_DATA = { identity: vistaIdentity, variant: vistaVariant(LOWQ), revision: COURSE_SOURCE_REVISION,
      inputs: vistaInputs, candidates: vistaRun.decisions.length, bits: packVistaBits(vistaRun.decisions),
      digest: await vistaDigest(vistaRun.pts, vistaRun.ptsSize), skipped: vistaRun.skipped, points: vistaRun.pts.length / 4 };
  }
  const { pts, ptsSize, farBandCounts, farStep } = vistaRun;
  const vistaSkippedInsideCoverage = vistaRun.skipped;
  stats.vistaCalibration = FAR_CAL ? {
    samples: FAR_CAL.samples, medianHeight: +FAR_CAL.medianHeight.toFixed(2), m2PerStem: +FAR_CAL.m2PerStem.toFixed(1),
    nearSpacing: +farStep.toFixed(2), bands: farBandCounts, skippedInsideCoverage: vistaSkippedInsideCoverage,
  } : { calibrated: false, legacyLatticeCount, skippedInsideCoverage: vistaSkippedInsideCoverage };
  const n = pts.length / 4;
  VISTA_PTS = pts;
  /* One atlas per species, and the authored set (?ghibli=1) adds alder and
     oak: a test for exactly three sent every far tree of the painted look
     down the flat-cone fallback below, so the whole horizon outside the
     measured coverage was dark cones meeting the painted forest along the
     coverage box. The ring draws the pine-led three and needs no more. */
  if (n && TREE_LOD.atlases.length >= 3) {
    /* the same pictures the planted forest fades into, so the far ring and
       the middle ring are one forest: a cone that stood 12 m x s becomes a
       tree of the same height, species by hash, yaw by hash */
    const vistaForms = TREE_LOD.atlases.map(atlases => atlases.map(() => []));
    /* THE HORIZON IS THE SAME FOREST AS THE COURSE. This used to be the
       engine's own pine-led hash on every ground, so a course whose planter
       follows its own species rule changed species at the coverage box:
       Veckefjarden plants 59% spruce / 30% pine inside it and the ring drew
       58% pine / 32% spruce outside. The far ring asks the same rule the
       planter does -- the course's scenery hook, or a measured leaf-type
       context where one exists -- and falls back to the one default mix the
       planted world uses, so the two agree on a course with no rule too.

       LIGHT_TREES USED TO WIN OVER BOTH, as birch four times in five, on the
       grounds that the record is measured and a rule is not. What the record
       measures is that the canopy is BRIGHT -- classifyCell calls a tree cell
       light when its luminance sits above the midpoint between open ground
       and forest -- and it was never shown that bright means broadleaf.
       Lantmäteriet's colour-infrared orthophoto was asked and could not
       settle it either (the numbers are in CLAUDE.md): its only independent
       broadleaf labels, Ribbingsfors' 72 surveyed protected trees, stand in
       oak PASTURE, and once brightness is divided out their infrared share is
       the grass's (43.8% against 43.4%) and BELOW the closed canopy's 46.8%
       -- so the apparent separation is the ground under the crowns.
       An unsettled measurement is not a licence to name a species, least of
       all one that outranks a course's own measured rule, so the claim is
       gone. What the record does measure is untouched: farRingTree still
       draws a light cell's canopy lower than a closed one's. */
    const farSpeciesRule = (M.scenery?.woodlandContext || SCENERY?.species) ? mappedTreeSpecies : null;
    for (let k = 0; k < n; k++) {
      const r = hash2(k * 7919 + 3, k * 104729 + 11);
      let sp = null;
      if (farSpeciesRule) {
        const got = farSpeciesRule({ r, x: pts[k * 4], z: pts[k * 4 + 2], h: pts[k * 4 + 1] });
        if (Number.isInteger(got) && got >= 0 && got < SPECIES.length) sp = got;
      }
      if (sp === null) sp = defaultTreeSpecies(r);
      const groups = vistaForms[sp];
      groups[variantOf(pts[k * 4], pts[k * 4 + 2], groups.length)].push(k);
    }
    /* what the horizon is made of, so the mix is a number a harness can read
       rather than something argued over screenshots of two different holes */
    stats.vistaSpecies = Object.fromEntries(vistaForms.map((groups, s) =>
      [SPECIES_NAMES[s], groups.reduce((total, group) => total + group.length, 0)]));
    for (const [s, groups] of vistaForms.entries()) for (const [v, list] of groups.entries()) {
      if (!list.length) continue;
      const geo = createImpostorGeometry(list.length);
      const mat = treeImpostorMaterial(TREE_LOD.atlases[s][v], { crownBase: s === 2 ? mix(uLeaf, uLeaf.mul(0.7), uAutumn) : color(SPECIES[s].cc), sunDirection: uSun, autumn: uAutumn, debug: TREE_LOD.debug, backLight: CROWN_BACK_LIGHT, sunlit: SUNLIT, canopy: CANOPY_ON && !GHIBLI.species[s].foliage.realistic, crownSun: CROWN_SUN_FITS.get(TREE_LOD.atlases[s][v]) ?? null });
      const posA = geo.getAttribute('aImpostorPos'), parA = geo.getAttribute('aImpostorParam');
      const form = GHIBLI.species[s].variants[v];
      const th = GHIBLI.summary.woodland ? form.templateHeight : SPECIES[s].templateHeight || 13;
      const tr = GHIBLI.summary.woodland ? form.templateRadius : SPECIES[s].templateRadius || 4;
      const P = posA.array, Q = parA.array, tintA = geo.getAttribute('aTint').array;
      list.forEach((k, i) => {
        const s0 = pts[k * 4 + 3];
        /* a calibrated tree is sized exactly as a planted one is when it
           becomes an impostor: its height over the template's, its crown
           radius over the template's (the tier code's own convention) */
        const size = ptsSize[k];
        const sy = size ? size[0] / th : 12 * s0 * (0.85 + (k % 5) * 0.07) / th;
        const sxz = size ? size[1] / tr : s0 * 0.9 * SPECIES[s].templateRadius / tr;
        /* written in place: a throwaway array per tree was most of this loop */
        P[i * 3] = pts[k * 4]; P[i * 3 + 1] = pts[k * 4 + 1]; P[i * 3 + 2] = pts[k * 4 + 2];
        Q[i * 4] = hash2(k * 31 + 7, k * 17 + 5) * TAU; Q[i * 4 + 1] = sxz; Q[i * 4 + 2] = sy; Q[i * 4 + 3] = 0;
        vistaTint(pts[k * 4], pts[k * 4 + 2], tintA, i * 4, STAND_TINT_ON);
      });
      posA.needsUpdate = parA.needsUpdate = true;
      geo.instanceCount = list.length;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false;
      mesh.userData.tag = 'vista';
      mesh.name = `vista-${SPECIES_NAMES[s]}-impostor${v ? '-' + v : ''}`;
      VISTA_SHADOW_CASTERS.push(mesh);
      scene.add(mesh);
      stats.draws++;
    }
    stats.vista = n;
  } else if (n) {
    const geo = new THREE.ConeGeometry(3.1, 12, 5);
    geo.translate(0, 5.6, 0);
    const mat = new THREE.MeshStandardNodeMaterial({
      color: new THREE.Color(0x2a4a2e), roughness: 0.95, metalness: 0, flatShading: true });
    const im = new THREE.InstancedMesh(geo, mat, n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sv = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      v.set(pts[k * 4], pts[k * 4 + 1], pts[k * 4 + 2]);
      const s = pts[k * 4 + 3];
      sv.set(s, s * (0.85 + (k % 5) * 0.07), s);
      im.setMatrixAt(k, m4.compose(v, q, sv));
    }
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = false; im.receiveShadow = false;
    scene.add(im);
    stats.draws++;
    stats.vista = n;
  }
}

lap('far vista cones', { vista: stats.vista | 0 });
/* ---------------------------------------------------------- ground cover
   Rough at this scale is a hundred hectares of one colour, and no amount of texture
   fixes that on its own: what breaks up heathland in life is that it is lumpy with
   things -- tussocks of fescue, heather, juniper, stones. These are the cheapest
   possible stand-ins, a few triangles each, but they put an object every few metres
   where before there was a smooth surface, and that is most of the difference.

   They go only where the ground is neither mown nor wooded, and never inside the
   playing corridor, because rough this deep is a hazard and the corridor is not.
   Source-only placement cannot turn unmapped rough into bushes or boulders.

   GATED ON THE VEGETATION POLICY, AND ONLY THAT. A tuft of fescue is not a
   mapped OBJECT -- `objectPlacement` governs buildings, benches and bridges,
   the things a ground states the position of -- and gating this on it as well
   cost Upsala GK and Mellanbanan their entire ground cover (5,723 tufts, 1,091
   bushes and 241 stones, measured), because those two declare `mapped-only`
   objects and no vegetation policy at all. They are the only courses that
   declare one without the other, so they were the only ones it could hit, and
   nothing had drawn ground cover on them since. Visby and Lidingö declare
   `vegetationPlacement: 'measured-only'` and are unaffected either way, which
   is what made the extra clause look free. */
if (M.infra.vegetationPlacement !== 'measured-only') {
  const tuft = (() => {
    /* the tour turf's tussock is a clump of fine blades (ground-cover.mjs); ?turf=painted the three wide ones */
    const g = new THREE.BufferGeometry(), { positions, normals } = TOUR_TURF_ON ? tourTussockBlades() : tussockBlades();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(COVER_LIGHT_ON ? bladeNormalsFront(normals) : normals, 3));
    return g;
  })();
  /* the bushes and stones as painted forms (engine/cover-shapes.mjs); ?covershapes=0 is the before, the faceted gems */
  const COVER_SHAPES_ON = new URLSearchParams(location.search).get('covershapes') !== '0';
  const shrubSprigs = COVER_SHAPES_ON && (GHIBLI.shrubSprigs ?? GHIBLI.species.find(s => s.key === 'al' && s.foliage.realistic)?.foliage);
  let bush, stone;
  if (COVER_SHAPES_ON) {
    bush = shrubSprigs ? woodlandShrubGeometry() : puffyBushGeometry();
    stone = roundedStoneGeometry();
  }
  else {
    bush = new THREE.IcosahedronGeometry(0.62, 0);
    bush.scale(1, 0.62, 1); bush.translate(0, 0.34, 0);
    stone = new THREE.DodecahedronGeometry(0.5, 0);
    stone.scale(1, 0.55, 0.85); stone.translate(0, 0.16, 0);
  }

  const T = [], B = [], S = [], STU = [];
  const coverLatticeStarted = performance.now();
  const GAP = 5.2;
  const rnd = (i, j, k) => hash2(i * 6151 + k * 97, j * 24593 + k * 13);
  const coverCell = (x, z, replay, rec) => {
    const i = Math.round(x / GAP), j = Math.round(z / GAP);
    if (!replay && LOWQ && rnd(i, j, 9) < 0.5) return;
    const px = x + (rnd(i, j, 1) - 0.5) * GAP * 1.8, pz = z + (rnd(i, j, 2) - 0.5) * GAP * 1.8;
    if (!replay) {
    const c = classify(px, pz);
    if (c.fair > 0.03 || c.green > 0.02 || c.tee > 0.02 || c.sand > 0.05 || c.path > 0.1) return;
    if (authoredFacilityView && SCENERY?.isFacilityGroundInterior?.(px, pz)) {
      stats.facilityExcludedClutter = (stats.facilityExcludedClutter || 0) + 1;
      return;
    }
    if (c.dLine < 24 || c.dLine > 300) return;
    if (TEE_PLAY?.within(px, pz)) return;
    if (c.forest > 0.55) return;                       /* the trees own that ground */
    let yard = false;
    for (const q of II.at(px, pz)) if (ringSD(px, pz, q.ring, 3) < 3) { yard = true; break; }
    if (!yard) for (const q of LI.at(px, pz))
      if (q.kind !== 'industrial' && q.kind !== 'commercial' && polygonSignedDistance(px, pz, q, ringSD, 1) < 0) { yard = true; break; }
    if (!yard) for (const q of SI.at(px, pz))
      if (q.kind === 'yard' && ringSD(px, pz, q.ring, 1) < 0) { yard = true; break; }
    if (yard) return;                                  /* mown, cropped or worked ground */
    /* the clubhouse lawn is mown: no tussocks, no boulders on it */
    if (CLUB && Math.hypot(px - CLUB.cx, pz - CLUB.cz) < 52) return;
    }
    /* a clear-fell keeps its stumps: pale cut faces where the stand used to be */
    let cut = false;
    for (const q of SI.at(px, pz)) if (q.kind === 'cut' && ringSD(px, pz, q.ring, 1) < 0) { cut = true; break; }
    if (cut) {
      rec?.passed();
      if (rnd(i, j, 8) < 0.55) STU.push(px, terrainH(px, pz) - 0.04, pz, 0.8 + rnd(i, j, 7) * 0.5, rnd(i, j, 5) * TAU);
      return;
    }
    const h = terrainH(px, pz);
    if (!replay) {
    let wet = false;
    for (const w of WI.at(px, pz)) {
      if (w.stream) { if (distToLine(px, pz, w.line, w.w * 3) < w.w * 3) wet = true; }
      else if (ringSD(px, pz, w.ring, 3) < 3 || h < w.level + 0.4) wet = true;
    }
    if (!wet && typeof terrainV2.isFlatWaterAt === 'function' && terrainV2.isFlatWaterAt(px, pz)) wet = true;
    if (wet) return;
    }
    rec?.passed();
    const clump = fbm(px * 0.045, pz * 0.045, 2) * 0.5 + 0.5;
    const r = rnd(i, j, 3);
    const sc = 0.6 + rnd(i, j, 4) * 0.9;
    const rot = rnd(i, j, 5) * TAU;
    if (r < 0.52 + clump * 0.34) T.push(px, h, pz, sc, rot);
    else if (r < 0.90) { if (clump > 0.42) B.push(px, h, pz, sc * (0.7 + clump * 0.7), rot); }
    else {
      /* stones climb with the ground: the boulders belong on the slopes, the way
         hole 2's own drop carries its outcrops, not scattered evenly on the flats */
      const sl = Math.hypot(demH(px + 6, pz) - demH(px - 6, pz), demH(px, pz + 6) - demH(px, pz - 6)) / 12;
      const rocky = smooth(0.20, 0.52, sl);
      if (rnd(i, j, 6) > 0.72 - rocky * 0.5) S.push(px, h - 0.05, pz, sc * (0.8 + rocky * 1.7), rot);
    }
  };
  {
    const excludedBefore = stats.facilityExcludedClutter;
    const extra = await scatterGrid('cover', scatterSteps(MIDR.x0, MIDR.x1, GAP), scatterSteps(MIDR.z0, MIDR.z1, GAP), coverCell, [T, B, S, STU]);
    if (extra) { if (extra.facilityExcludedClutter) stats.facilityExcludedClutter = (excludedBefore || 0) + extra.facilityExcludedClutter; }
    else if (SCATTER_BAKE?.cover) SCATTER_BAKE.cover.extra = { facilityExcludedClutter: (stats.facilityExcludedClutter || 0) - (excludedBefore || 0) };
  }

  /* THE LONG GRASS STARTS WHERE THE MOWER STOPS. The lattice above keeps 24 m off
     every hole line, so between the semi's edge and the first tussock lay twenty
     metres of rough with nothing standing on it, and the cut line -- exact now,
     and striped on its mown side -- ended against a flat wash. On the ground the
     first thing past the last pass is a ragged fringe of uncut grass. This plants
     it from the SAME distance field the material draws that edge from: a texel
     whose semi distance reads 0.25-1.6 m OUTSIDE the cut, and where every other
     class is absent, so nothing stands on a path, a collar, a bunker's lip or
     under the trees. Thickest at the cut and thinning over three metres, so it
     ends in nothing and not in a second line; ragged along its length by the
     clump noise the lattice uses, so it never reads as a hedge.
     ITS OWN TUFT, AND ITS OWN GREEN. The first cut of this planted the outfield's
     tussock -- three splayed blades, 0.3 m, olive to straw -- at the lattice's
     density, and from the semi it was two dead caltrops in forty metres. The
     rough beside the mowing is fed and dense (PRIMARY_ROUGH_SHADE says the same
     thing about its colour), so this is a small clump of five narrow blades in
     the rough's own greens, a handful to the square metre. One more draw. */
  span('ground cover lattice', coverLatticeStarted);
  const edgeTuftsStarted = performance.now();
  const ET = [];
  let edgeTufts = 0;
  const EDGE = groundAtlas?.exactEdges;
  const semiPlane = EDGE?.data?.planes?.get(SURFACE.SEMI);
  if (semiPlane) {
    const eb = groundAtlas.bounds, lim = EDGE.limitMetres;
    const toByte = m => Math.round((m + lim) / (2 * lim) * 255);
    const NEAR = toByte(-0.15), FAR = toByte(-3.0), ABSENT = toByte(-0.6);
    const step = 2 * lim / 255, ATTEMPTS = LOWQ ? 1 : 3;
    const others = EDGE.channels.filter(id => id !== SURFACE.SEMI && id !== SURFACE.HEATH)
      .map(id => EDGE.data.planes.get(id));
    const edgeCell = (i, j, replay, rec) => {
        const k = j * eb.w + i, s = semiPlane[k];
        const cx = eb.x0 + (i + 0.5) * eb.res, cz = eb.z0 + (j + 0.5) * eb.res;
        if (!replay) {
        if (s > NEAR || s < FAR) return;
        let rough = true;
        for (const o of others) if (o[k] > ABSENT) { rough = false; break; }
        if (!rough) return;
        if (CLUB && Math.hypot(cx - CLUB.cx, cz - CLUB.cz) < 52) return;
        let wet = false;
        const h0 = terrainH(cx, cz);
        for (const w of WI.at(cx, cz)) {
          if (w.stream) { if (distToLine(cx, cz, w.line, w.w * 3) < w.w * 3) wet = true; }
          else if (ringSD(cx, cz, w.ring, 3) < 3 || h0 < w.level + 0.4) wet = true;
        }
        if (wet) return;
        }
        rec?.passed();
        const out = lim - s * step;                       /* metres outside the cut */
        const clump = fbm(cx * 0.045, cz * 0.045, 2) * 0.5 + 0.5;
        const chance = (0.30 + 0.60 * smooth(0.25, 0.70, clump)) * (1 - smooth(0.8, 3.0, out));
        for (let a = 0; a < ATTEMPTS; a++) {
          if (rnd(i, j, 13 + a * 5) > chance) continue;
          const px = eb.x0 + (i + rnd(i, j, 11 + a * 5)) * eb.res, pz = eb.z0 + (j + rnd(i, j, 12 + a * 5)) * eb.res;
          ET.push(px, terrainH(px, pz), pz, 0.55 + rnd(i, j, 14 + a * 5) * 0.6, rnd(i, j, 15 + a * 5) * TAU);
          edgeTufts++;
        }
    };
    await scatterGrid('edge', scatterIndex(eb.w), scatterIndex(eb.h), edgeCell, [ET]);
  }
  /* counted from the output, so a rejected replay that is planted again counts once */
  stats.edgeTufts = ET.length / 5;
  span('ground cover edge tufts', edgeTuftsStarted);

  /* `rim`: seated on the lowest ground under that share of its scale (ground-cover.mjs) */
  const place = (name, geo, mat, arr, shadow, rim = 0) => {
    const n = arr.length / 5;
    if (!n) return 0;
    const im = new THREE.InstancedMesh(geo, mat, n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sv = new THREE.Vector3();
    const seat = rim ? { lowered: 0, deepest: 0 } : null;
    for (let k = 0; k < n; k++) {
      v.set(arr[k * 5], arr[k * 5 + 1], arr[k * 5 + 2]);
      const sc = arr[k * 5 + 3];
      if (rim && COVER_SEAT_ON) {
        /* the planted height is the centre's, less its sink: keep the sink, from the lowest ground */
        const centre = terrainH(v.x, v.z), drop = centre - seatHeight(terrainH, v.x, v.z, rim * sc, centre);
        v.y -= drop;
        if (drop > 0.01) seat.lowered++;
        seat.deepest = Math.max(seat.deepest, drop);
      }
      sv.set(sc, sc * (0.8 + (k % 5) * 0.09), sc);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), arr[k * 5 + 4]);
      im.setMatrixAt(k, m4.compose(v, q, sv));
    }
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = shadow; im.receiveShadow = COVER_SHADOW_ON;
    scene.add(im);
    stats.draws++;
    coverDrawn(name, im, seat ? { seat: { lowered: seat.lowered, deepest: +seat.deepest.toFixed(3) } } : {});
    return n;
  };
  /* tussocks catch the low sun through the blade, the way the turf shader does */
  const tuftMat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.95, metalness: 0 });
  {
    const V = normalize(cameraPosition.sub(positionWorld));
    const lit = pow(saturate(V.dot(uSun.negate())), 2.4).mul(0.55).mul(uSunThrough).mul(SUNLIT ?? 1);
    const tint = texture(DETAIL, positionWorld.xz.mul(0.03)).b;
    const tuftColour = mix(color(PAINTED_SCENERY.tuft[0]),
      mix(color(PAINTED_SCENERY.tuft[1]), uReedC, uAutumn), COVER_COLOUR_ON ? tint.mul(COVER_TUNED_SHARE) : tint).mul(float(1).add(lit.mul(0.45)));
    /* the tour turf's tussock is the rough's own grass: its grade, and less of the pale tip colour */
    const tuftGraded = TOUR_TURF_ON ? tuftColour.mul(vec3(0.78, 0.84, 0.66)) : tuftColour;
    tuftMat.colorNode = COVER_COLOUR_ON ? grassCover(tuftGraded) : tuftGraded;
    if (COVER_LIGHT_ON) tuftMat.normalNode = seenBladeNormal();
  }
  const bushMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0, flatShading: !COVER_SHAPES_ON });
  {
    const leaf = texture(DETAIL, positionWorld.xz.mul(0.017)).g;
    const V = normalize(cameraPosition.sub(positionWorld));
    const bushBack = pow(saturate(V.dot(uSun.negate())), 2.5).mul(0.52).mul(uSunThrough).mul(SUNLIT ?? 1);
    const crownGrad = mix(float(0.46), float(1.10), smoothstep(0.0, 0.62, LOCAL_HEIGHT));
    const bushBase = mix(color(PAINTED_SCENERY.bush[0]),
      mix(color(PAINTED_SCENERY.bush[1]), color(0xb87e3c), uAutumn), COVER_COLOUR_ON ? leaf.mul(COVER_TUNED_SHARE) : leaf);
    bushMat.colorNode = bushBase.mul(crownGrad).mul(float(1).add(bushBack));
    if (shrubSprigs) shadeShrubSprigs(bushMat, shrubSprigs, CROWN_COVERAGE_ON);
  }
  /* a reviewed ground's photographed stone (Johannesberg), where it has one */
  const reviewedStone = SCENERY?.groundAppearance?.palette?.rock;
  const stoneColour = COVER_COLOUR_ON && reviewedStone !== undefined ? reviewedStone : PAINTED_SCENERY.stone;
  const stoneMat = createNordicGraniteMaterial(DETAIL, { baseColor: stoneColour, flatShading: !COVER_SHAPES_ON });

  /* the tour turf draws no tussocks or edge tufts: from the tee they read as tall spikes (owner, 3 November);
     the plantings are still made, so the prepared scatter is unchanged. ?turf=painted draws them */
  stats.tufts = TOUR_TURF_ON ? 0 : place('tufts', tuft, tuftMat, T, false);
  if (ET.length) {
    const clumpGeo = (() => {
      /* its normals already lie on its blades' front faces */
      const g = new THREE.BufferGeometry(), { positions, normals } = clumpBlades();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      return g;
    })();
    const clumpMat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.95, metalness: 0 });
    const V = normalize(cameraPosition.sub(positionWorld));
    const lit = pow(saturate(V.dot(uSun.negate())), 2.4).mul(0.55).mul(uSunThrough).mul(SUNLIT ?? 1);
    const tone = texture(DETAIL, positionWorld.xz.mul(0.05)).b;
    /* dark at the root, the rough's own light green at the tip */
    const clumpColour = mix(color(0x3f6a24), color(0x7aa23e),
      saturate(LOCAL_HEIGHT.mul(3.2)).mul(0.7).add((COVER_COLOUR_ON ? tone.mul(COVER_TUNED_SHARE) : tone).mul(0.3))).mul(float(1).add(lit.mul(0.45)));
    clumpMat.colorNode = COVER_COLOUR_ON ? grassCover(clumpColour) : clumpColour;
    if (COVER_LIGHT_ON) clumpMat.normalNode = seenBladeNormal();
    if (!TOUR_TURF_ON) place('edgeTufts', clumpGeo, clumpMat, ET, false);
  }
  /* the shrub's forms (engine/woodland-floor.mjs): the same sites, each drawn as the form its place chooses */
  const shrubForms = WOODLAND_FLOOR?.leaf && shrubSprigs ? woodlandShrubFormGeometries() : null;
  if (shrubForms) {
    const byForm = shrubForms.map(() => []);
    for (let k = 0; k < B.length; k += 5) byForm[shrubFormAt(B[k], B[k + 2])].push(B[k], B[k + 1], B[k + 2], B[k + 3], B[k + 4]);
    stats.bushes = byForm.reduce((sum, sites, f) => sum + place('bushes', shrubForms[f], bushMat, sites, true, SEAT_RIM.bush), 0);
    if (stats.cover.populations.bushes) stats.cover.populations.bushes.count = stats.bushes;
    stats.shrubForms = byForm.map(sites => sites.length / 5);
  }
  else stats.bushes = place('bushes', bush, bushMat, B, true, SEAT_RIM.bush);
  stats.stones = place('stones', stone, stoneMat, S, true, SEAT_RIM.stone);
  stats.cover.stoneColour = stoneMat.color.getHex();
  const stump = new THREE.CylinderGeometry(0.16, 0.2, 0.38, 6);
  stump.translate(0, 0.19, 0);
  const stumpMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0, flatShading: true });
  stumpMat.colorNode = mix(color(PAINTED_SCENERY.wood), color(PAINTED_SCENERY.cutWood),
    smoothstep(0.3, 0.37, LOCAL_HEIGHT));              /* pale cut face on top */
  stats.stumps = place('stumps', stump, stumpMat, STU, false);
}
/* THE TRACED BOULDERS (14 December 2026, owner: "Rock with boulders"): the stones tools/rock-trace.mjs measured
   beside play, or placed by rule inside a traced rock area, as Lätt 3D stands them (engine/rock-stones-mesh.mjs).
   Drawn on every ground whose pack carries them: they are measured, never scattered. ?rockstones=0 is the before. */
{
  const ROCK_STONES_ON = new URLSearchParams(location.search).get('rockstones') !== '0';
  stats.rockStones = { on: ROCK_STONES_ON, packed: M.rock?.stones?.length ?? 0, stones: 0, draws: 0, unseated: 0 };
  if (ROCK_STONES_ON && M.rock?.stones?.length) {
    const granite = createNordicGraniteMaterial(DETAIL, { baseColor: 0xffffff, flatShading: true, instanceTint: true, foot: !!WORN_GROUND?.foot });
    const { meshes, stones, unseated } = rockStoneMeshes(M.rock.stones, terrainH, granite);
    for (const mesh of meshes) { scene.add(mesh); stats.draws++; }
    Object.assign(stats.rockStones, { stones, draws: meshes.length, unseated });
  }
}

lap('ground cover (tufts, bushes, stones, stumps)');
/* THE GRASS ROUND THE BALL. Gated as the ground cover is: a measured-only
   vegetation ground draws what it measured and nothing invented. It needs the
   exact class fields the ground draws its cuts from. No grass grows in water:
   inside a lake's or pond's ring or within 0.3 m of it, on low ground at its
   edge, in a stream, or where the terrain found flat water. */
let nearGrass = null;
stats.nearGrass = { on: NEAR_GRASS_ON, policy: M.infra.vegetationPlacement ?? null, exactEdges: !!groundAtlas?.exactEdges };
if (NEAR_GRASS_ON && M.infra.vegetationPlacement !== 'measured-only' && groundAtlas?.exactEdges) {
  const exact = groundAtlas.exactEdges;
  const wetAt = (x, z, h) => {
    for (const w of WI.at(x, z)) {
      if (w.stream) { if (distToLine(x, z, w.line, w.w * 2) < w.w) return true; }
      else {
        const sd = ringSD(x, z, w.ring, 6);
        if (sd < 0.3 || (sd < 6 && h < w.level + 0.02)) return true;
      }
    }
    return typeof terrainV2.isFlatWaterAt === 'function' && terrainV2.isFlatWaterAt(x, z);
  };
  /* THE GRASS GROWN ON THE GPU (engine/gpu-grass.mjs): on WebGPU at high quality with the tour turf a
     compute pass grows the blades round the eye out to some 60 m and two indirect draws draw them; the
     rings below stay for WebGL2, low quality and phones. ?grass=rings is the before. */
  const gpuGrass = IS_GPU && !LOWQ && TOUR_TURF_ON && new URLSearchParams(location.search).get('grass') !== 'rings';
  nearGrass = (gpuGrass ? createGpuGrass : createNearGrass)({
    renderer, fields: { texF: exact.texF, lateralStepMetres: exact.lateralStepMetres },
    /* the mown turf's short blades laid along the mowing; ?grassmown=0 grows none */
    mown: new URLSearchParams(location.search).get('grassmown') !== '0',
    atlas: { bounds: groundAtlas.bounds, texSdf: exact.texSdf, channels: exact.channels },
    tint: GROUND_TINT, DETAIL, C, SHADE, cutTone: CUT_TONE_STRENGTH, uSun, sunThrough: uSunThrough, sunlit: SUNLIT,
    /* the tour grade, as the ground under the blades takes it (turf-look.mjs) */
    tourGrade: TOUR_TURF_ON,
    quality: LOWQ ? 'lo' : 'hi',
    /* the ground's own terms, as the ground material takes them, so a blade has its root's colour */
    ground: { relief: GROUND_RELIEF_ON, wear: GROUND_WEAR_ON, grain: TURF_GRAIN_ON, gloss: SURFACE_GLOSS },
    turfLight: TURF_LIGHT,
    groundAt: (x, z) => {
      const h = terrainH(x, z);
      const covered = grassExclusions.list.length > 0 && grassExclusions.at(x, z).some(ring => inRing(x, z, ring));
      return { h, grass: Number.isFinite(h) && !covered && !wetAt(x, z, h) };
    },
  });
  scene.add(nearGrass.mesh);
  stats.draws++;
  Object.assign(stats.nearGrass, gpuGrass ? { kind: 'gpu', candidates: nearGrass.layout.candidates, rings: nearGrass.layout.rings.length }
    : { instances: nearGrass.layout.instances, blades: nearGrass.layout.bladesTotal, rings: nearGrass.layout.rings.length });
  /* Meadow flowers in the rough (engine/meadow-flowers.mjs, after serenity-blocks'
     Odyssey meadow life): drifts of oxeye daisy, buttercup, harebell, red clover and
     wood cranesbill on the rough round the eye, on the grass's own class fields and
     ground grid, one instanced draw, swaying with the grass. Off since 3 November (owner:
     "beautiful but they do not fit the environments"): ?flowers=1 draws them. */
  if (new URLSearchParams(location.search).get('flowers') === '1') {
    meadowFlowers = createMeadowFlowers({ atlas: { bounds: groundAtlas.bounds, texSdf: exact.texSdf, channels: exact.channels },
      clip: nearGrass.clip, quality: LOWQ ? 'lo' : 'hi' });
    meadowFlowers.setPreset(presetName);
    scene.add(meadowFlowers.mesh);
    stats.draws++;
  }
  /* Grass cards in the rough (engine/grass-cards.mjs; owner request 3 November: denser, more
     impressive grass, from the Blender MCP): clumps of curved blades rendered in Blender, crossed
     cards on the rough round the eye, short by the cut and full height a few metres out, on the
     ground's own colour. With the tour turf; ?grasscards=0 is the before. */
  /* off since the rough's blades took the clumps (3 November): cards shimmer and read flat; ?grasscards=1 */
  if (TOUR_TURF_ON && new URLSearchParams(location.search).get('grasscards') === '1') {
    const map = await loadGrassCards({ baseUrl: import.meta.env.BASE_URL, THREE })
      .catch(error => { console.warn('grass cards:', error.message); return null; });
    if (map) {
      grassCards = createGrassCards({ map, atlas: { bounds: groundAtlas.bounds, texSdf: exact.texSdf, channels: exact.channels },
        clip: nearGrass.clip, tint: GROUND_TINT, C, SHADE, DETAIL, uSun, tourGrade: TOUR_TURF_ON, quality: LOWQ ? 'lo' : 'hi',
        relief: GROUND_RELIEF_ON });
      scene.add(grassCards.mesh);
      stats.draws++;
    }
  }
  /* The grass mat in shells (engine/grass-shells.mjs; owner request 3 November: "a mat of dense
     grass"): the rough round the eye drawn again as sixteen shells cut from a mat of blades
     baked in Blender, a carpet with depth under the blades and the cards. High quality, with
     the tour turf; ?grassmat=0 is the before. */
  /* off since the rough's blades took the clumps (3 November): shells alias at low angles; ?grassmat=1 */
  if (TOUR_TURF_ON && !LOWQ && new URLSearchParams(location.search).get('grassmat') === '1') {
    const map = await loadGrassMat({ baseUrl: import.meta.env.BASE_URL, THREE })
      .catch(error => { console.warn('grass mat:', error.message); return null; });
    if (map) {
      grassShells = createGrassShells({ map, atlas: { bounds: groundAtlas.bounds, texSdf: exact.texSdf, channels: exact.channels },
        clip: nearGrass.clip, tint: GROUND_TINT, C, SHADE, DETAIL, uSun, tourGrade: TOUR_TURF_ON, relief: GROUND_RELIEF_ON });
      scene.add(grassShells.mesh);
      stats.draws++;
    }
  }
}
if (BAKE_VISTA) {
  // The publisher records these exact production plantings; no second copy of their rules.
  const packed = packScatter(SCATTER_BAKE);
  const context = await scatterContext();
  window.__VISTA_BAKE__ = { ...VISTA_BAKE_DATA, scatter: { identity: context.identity, inputs: context.inputs,
    variant: scatterVariant(LOWQ), sections: packed.sections, payload: packed.payload } };
  await new Promise(() => {}); // Dedicated publishing page closes here.
}
/* ------------------------------------------------------- penalty marking
   Red and yellow stakes trace the margins of the water they mark -- the runs come out
   of the reconciler, which walked the real shorelines, so a stake can never stand away
   from its hazard. White is the property line. Rendered as one instanced mesh per
   colour: some eight hundred stakes, three draw calls. */
{
  const stakeGeo = new THREE.CylinderGeometry(0.035, 0.045, 1.05, 6);
  stakeGeo.translate(0, 0.52, 0);
  const capGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.09, 6);
  capGeo.translate(0, 0.98, 0);
  const COLS = { r: 0xd8443c, y: 0xe8c33a, w: 0xf2f0e8 };
  const byColor = { r: [], y: [], w: [] };
  for (const m of (M.marking || [])) {
    for (const [x, z] of m.pts) {
      /* a stake stands on dry ground; the reconciler put it there, but the sculpted
         bank can differ from the model's flat ring, so check against the built ground */
      const h = terrainH(x, z);
      const drowned = boundaryMarkerSubmerged(x, z, h, WI.at(x, z));
      if (!drowned) byColor[m.c].push(x, h, z);
    }
  }
  for (const [c, arr] of Object.entries(byColor)) {
    const n = arr.length / 3;
    if (!n) continue;
    for (const geo of [stakeGeo, capGeo]) {
      const mat = new THREE.MeshStandardNodeMaterial({
        color: new THREE.Color(COLS[c]), roughness: 0.55, metalness: 0.05,
        emissive: new THREE.Color(COLS[c]), emissiveIntensity: c === 'w' ? 0.05 : 0.12,
      });
      const im = new THREE.InstancedMesh(geo, mat, n);
      if (geo === stakeGeo) {
        im.userData.tag = 'boundary-stakes';
        im.userData.boundaryColour = c;
      }
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3();
      const sc = new THREE.Vector3(1, 1, 1);
      for (let k = 0; k < n; k++) {
        v.set(arr[k * 3], arr[k * 3 + 1], arr[k * 3 + 2]);
        im.setMatrixAt(k, m4.compose(v, q, sc));
      }
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = true;
      scene.add(im);
      stats.draws++;
    }
  }
}

/*@MAPPED_OBJECT_SELECTORS*/
/* Explicit support tags determine placement and asset type. A bend in an OSM
   power way is not evidence of a tower, nor is missing voltage evidence of a pole. */
function mappedPowerSupports(power) {
  const found = new Map();
  for (const [kind, points] of [['tower', power.towers || []], ['pole', power.poles || []]]) {
    for (const value of points) {
      const p = Array.isArray(value) ? value : value.c;
      if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)) throw new Error('Invalid mapped power support');
      const key = p.join(',');
      if (found.has(key)) continue;
      let yaw = 0;
      for (const way of power.lines || []) {
        const i = way.line.findIndex(q => q[0] === p[0] && q[1] === p[1]);
        if (i < 0) continue;
        const a = way.line[Math.max(0, i - 1)], b = way.line[Math.min(way.line.length - 1, i + 1)];
        yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
        break;
      }
      found.set(key, { c: p.slice(), kind, yaw });
    }
  }
  return [...found.values()];
}
function mappedPointObjects(points) {
  const found = new Map();
  for (const p of points || []) {
    const t = p.tags || {};
    const kind = t.amenity === 'fountain' ? 'fountain' : t.barrier === 'gate' ? 'gate' :
      t.man_made === 'mast' ? 'mast' : t.man_made === 'flagpole' ? 'flagpole' : null;
    if (!kind) continue; // OSM tree points must not duplicate the LiDAR crown layer.
    if (!p.id || !Array.isArray(p.c) || p.c.length !== 2 || !p.c.every(Number.isFinite)) throw new Error('Invalid mapped point object');
    if (!found.has(p.id)) found.set(p.id, { id: p.id, c: p.c.slice(), kind, tags: { ...t }, prov: p.prov || 'osm' });
  }
  return [...found.values()];
}
/*@/MAPPED_OBJECT_SELECTORS*/

/* --------------------------------------------------------- power and rail
   Two 130 kV corridors cross the property diagonally -- surveyed tower by tower in
   OSM -- and the Mellansel branch railway runs on its embankment just north of the
   E4. Both are the kind of thing a local sees without seeing; their absence is what
   made the middle distance read as nowhere in particular. */
{
  const PW = M.infra.power || { lines: [], towers: [], poles: [] };
  const mappedOnly = M.infra.objectPlacement === 'mapped-only';
  const supports = mappedOnly ? mappedPowerSupports(PW) : [];
  const supportByPoint = new Map(supports.map(p => [p.c.join(','), p]));
  /* the course's own lines run as far as its terrain does (the far ring); a fixed box written for
     the first course here cut every other course's lines off mid-corridor (?power=before) */
  const POWER_BEFORE = new URLSearchParams(location.search).get('power') === 'before';
  const IN = POWER_BEFORE ? (x, z) => x > -1450 && x < 980 && z > -1900 && z < 700 : inFarRing;
  /* a support's crossarm (along its local x) stands square to its line, so the wires hang from
     its ends; the yaw below turns x onto the line itself, a quarter turn off */
  const ARM_TURN = POWER_BEFORE ? 0 : Math.PI / 2;
  /* a lattice pylon reads at distance as two crossed tapering planes and a crossarm */
  const towerGeo = (() => {
    const p = [], push = (...v) => p.push(...v);
    for (const rot of [0, Math.PI / 2]) {
      const c = Math.cos(rot), s = Math.sin(rot);
      push(-1.6 * c, 0, -1.6 * s, 1.6 * c, 0, 1.6 * s, 0.45 * c, 22, 0.45 * s);
      push(1.6 * c, 0, 1.6 * s, -0.45 * c, 22, -0.45 * s, 0.45 * c, 22, 0.45 * s);
      push(1.6 * c, 0, 1.6 * s, -1.6 * c, 0, -1.6 * s, -0.45 * c, 22, -0.45 * s);
    }
    push(-3.4, 19.2, 0, 3.4, 19.2, 0, 3.4, 20.1, 0);
    push(-3.4, 19.2, 0, 3.4, 20.1, 0, -3.4, 20.1, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    return g;
  })();
  const poleGeo = (() => {
    const g = new THREE.CylinderGeometry(0.14, 0.2, 9.5, 5);
    g.translate(0, 4.75, 0);
    const arm = new THREE.BoxGeometry(2.6, 0.16, 0.16);
    arm.translate(0, 8.6, 0);
    return mergeGeos([g, arm]);
  })();
  const towers = [], polesArr = [], wire = [];
  /* the rails: their own mesh, steel, a rail head's width (with ?wires=lines they ride in the wires, as before) */
  const WIRES_AS_LINES = new URLSearchParams(location.search).get('wires') === 'lines';
  const rails = WIRES_AS_LINES ? wire : [];
  const seen = new Set();
  for (const support of supports) {
    const [x, z] = support.c;
    (support.kind === 'tower' ? towers : polesArr).push([x, terrainH(x, z) - 0.3, z, support.yaw + ARM_TURN]);
  }
  /* the modelled lattice pylon (engine/golf-cart-prop.mjs, built in Blender) for the towers, its
     phases on its insulators' ends; the crossed planes with ?power=before or if it does not load */
  const PYLON = POWER_BEFORE || !PW.lines.length ? null : await loadPaintedProp({ asset: PYLON_ASSET, baseUrl: import.meta.env.BASE_URL })
    .catch(error => { console.warn('pylon:', error.message); return null; });
  for (const ln of PW.lines) {
    const big = mappedOnly ? ln.line.some(p => supportByPoint.get(p.join(','))?.kind === 'tower') : (ln.voltage || 0) >= 100000;
    const attach = big ? 19.5 : 8.2; // Rendering estimate; source support heights are unknown.
    /* each conductor: its offset across the line and its height over the ground (a tower stands 0.3 m in it) */
    const phases = big
      ? (PYLON ? PYLON_ASSET.phases.map(([off, h]) => [off, h - 0.3]) : [[-2.8, attach], [0, attach], [2.8, attach]])
      : [[-1.0, attach], [1.0, attach]];
    const L0 = mappedOnly ? ln.line.filter(p => supportByPoint.has(p.join(','))) : ln.line;
    /* a support at least every 70 m on a pole line and 350 m on a tower line, and on every crest the
       wire would otherwise pass through (engine/power-route.mjs); mapped supports are kept as mapped */
    const L = mappedOnly || POWER_BEFORE ? L0 : followTerrain(L0, {
      ground: terrainH, lift: Math.min(...phases.map(([, h]) => h)), width: Math.max(...phases.map(([off]) => Math.abs(off))),
      maxSpan: big ? 350 : 70, clearance: big ? 6 : 3 });
    if (!mappedOnly) for (let i = 0; i < L.length; i++) {
      const [x, z] = L[i];
      if (ln.surr ? !inFarRing(x, z) : !IN(x, z)) continue;
      const key = Math.round(x / 4) + ',' + Math.round(z / 4);
      if (seen.has(key)) continue;
      seen.add(key);
      const nb = L[Math.min(i + 1, L.length - 1)], pb = L[Math.max(i - 1, 0)];
      const yaw = -Math.atan2(nb[1] - pb[1], nb[0] - pb[0]);
      (big ? towers : polesArr).push([x, terrainH(x, z) - 0.3, z, yaw + ARM_TURN]);
    }
    /* the wires: sagging catenaries between consecutive surveyed supports */
    if (!LOWQ) for (let i = 0; i < L.length - 1; i++) {
      const [x0, z0] = L[i], [x1, z1] = L[i + 1];
      /* a wire only between two drawn supports (the before: either end in the box) */
      if (!mappedOnly && (ln.surr ? !(inFarRing(x0, z0) && inFarRing(x1, z1))
        : POWER_BEFORE ? !IN(x0, z0) && !IN(x1, z1) : !(IN(x0, z0) && IN(x1, z1)))) continue;
      const span = Math.hypot(x1 - x0, z1 - z0);
      if (span < 4 || span > 480) continue;
      const g0 = terrainH(x0, z0), g1 = terrainH(x1, z1);
      const sag = Math.min(4.5, span * 0.035);
      const dx = x1 - x0, dz = z1 - z0;
      const nx = -dz / span, nz = dx / span;
      for (const [off, lift] of phases) {
        const h0 = g0 + lift, h1 = g1 + lift;
        let prev = null;
        for (let k = 0; k <= 8; k++) {
          const t = k / 8;
          const pt = [x0 + dx * t + nx * off, lerp(h0, h1, t) - Math.sin(t * Math.PI) * sag, z0 + dz * t + nz * off];
          if (prev) wire.push(...prev, ...pt);
          prev = pt;
        }
      }
    }
  }
  const inst = (geo, list, colr) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardNodeMaterial({
      color: new THREE.Color(colr), roughness: 0.75, metalness: 0.3, flatShading: true, side: THREE.DoubleSide }), list.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(1, 1, 1);
    for (let k = 0; k < list.length; k++) {
      v3.set(list[k][0], list[k][1], list[k][2]);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), list[k][3]);
      im.setMatrixAt(k, m4.compose(v3, q, s3));
    }
    im.instanceMatrix.needsUpdate = true;
    if (mappedOnly) im.userData = { tag: 'mapped-power-support', placement: 'explicit OSM support point', dimensions: 'estimated height and asset geometry', orientation: 'estimated from mapped power way' };
    scene.add(im);
    stats.draws++;
  };
  if (PYLON && towers.length) {
    const up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), white = new THREE.Color(1, 1, 1);
    const items = towers.map(([x, y, z, yaw]) => ({ colour: white,
      matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(up, yaw), one) }));
    scene.add(placePaintedProp(PYLON, items, { name: 'pylons', tag: 'power', roughness: 0.55, metalness: 0.35 }));
    stats.draws += 2;
  } else inst(towerGeo, towers, 0x7d8287);
  inst(poleGeo, polesArr, 0x5c5148);
  stats.pylons = towers.length + polesArr.length;
  stats.power = { lines: PW.lines.length, surroundingLines: PW.lines.filter(l => l.surr).length, towers: towers.length, poles: polesArr.length,
    modelled: !!PYLON, kv: [...new Set(PW.lines.map(l => l.voltage || 0))].sort((x, y) => x - y) };
  stats.mappedPowerTowers = mappedOnly ? towers.length : 0;
  stats.mappedPowerPoles = mappedOnly ? polesArr.length : 0;

  /* the railway: ballast ribbon, two rails, masts -- and the Botniabanan bridge
     deck held above the water it crosses */
  const RW = (M.infra.railway || []).concat(SURR
    ? SURR.railway.flatMap(r => farRingRuns(r.line).map(line => ({ ...r, line, bridge: false, surr: true })))
    : []).filter(r => r.line.length >= 2
      && !SCENERY?.isReplacedLandmarkRail?.(r, landmarkArchitecture?.replacedLandmarkIds));
  if (SURR) { SURR_STATS.railway = RW.filter(r => r.surr).length; SURR_STATS.railKm = Math.round(RW.filter(r => r.surr).reduce((a, r) => a + polyLen(r.line), 0) / 100) / 10; }
  if (RW.length) {
    const runs = RW.map(r => ({ line: r.line, w: 2.6, lift: 0.14, tone: C.ballast,
                                minH: r.bridge ? ((M.water.find(w => w.isLake) || { level: 22 }).level + 8) : -1e9 }));
    const g = buildRoad(runs, false);
    if (g) {
      const m = new THREE.Mesh(g, nudged(2));
      m.receiveShadow = true; m.renderOrder = 1;
      scene.add(m);
      stats.draws++;
    }
    const masts = [];
    for (const r of RW) {
      const { P, S } = resamp(r.line, 6);
      const bridge = RW.find(q2 => q2 === r).bridge;
      const minH = bridge ? ((M.water.find(w => w.isLake) || { level: 22 }).level + 8) : -1e9;
      let lastMast = -100;
      for (let i = 0; i < P.length - 1; i++) {
        const h = Math.max(terrainH(P[i][0], P[i][1]), minH) + 0.34;
        const hn = Math.max(terrainH(P[i + 1][0], P[i + 1][1]), minH) + 0.34;
        const dx = P[i + 1][0] - P[i][0], dz = P[i + 1][1] - P[i][1];
        const dl = Math.hypot(dx, dz) || 1;
        const nx = -dz / dl, nz = dx / dl;
        if (!LOWQ) for (const off of [-0.75, 0.75])
          rails.push(P[i][0] + nx * off, h, P[i][1] + nz * off,
                    P[i + 1][0] + nx * off, hn, P[i + 1][1] + nz * off);
        if (r.inferMasts !== false && S[i] - lastMast > 58) {
          lastMast = S[i];
          masts.push([P[i][0] + nx * 3.1, Math.max(terrainH(P[i][0] + nx * 3.1, P[i][1] + nz * 3.1), minH - 0.4), P[i][1] + nz * 3.1, -Math.atan2(dz, dx)]);
        }
      }
    }
    const mastGeo = (() => {
      const g2 = new THREE.CylinderGeometry(0.09, 0.12, 7.4, 5);
      g2.translate(0, 3.7, 0);
      const arm = new THREE.BoxGeometry(0.12, 0.12, 3.4);
      arm.translate(0, 6.9, -1.4);
      return mergeGeos([g2, arm]);
    })();
    inst(mastGeo, masts, 0x8a9094);
  }
  /* the wires as ribbons of their real width, faded by what they cover below a pixel
     (engine/wires.mjs); ?wires=lines is the before, one hard pixel at every distance */
  if (wire.length) {
    if (new URLSearchParams(location.search).get('wires') === 'lines') {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
      const m = new THREE.LineSegments(g, new THREE.LineBasicNodeMaterial({
        color: new THREE.Color(0x2e3134), transparent: true, opacity: 0.8 }));
      scene.add(m);
    } else scene.add(createWireMesh(wire, { name: 'power-wires' }));
    stats.draws++;
    stats.wireSegments = wire.length / 6;
  }
  if (rails !== wire && rails.length) {
    scene.add(createWireMesh(rails, { diameter: 0.07, colour: 0x6b6660, opacity: 1, name: 'rails' }));
    stats.draws++;
  }
}

/* ------------------------------------------------- distance plates + signs
   The fairway plates are distance-to-green markers, not pins: red 100, yellow 150,
   white 200, standing at the edge of the corridor where a player looks for them. */
/* One draw per kind of furniture. Each of these used to be its own Mesh --
   288 objects at Puttom, tee markers and plates and posts and poles -- and
   three's per-object work (matrices, bindings, a uniform buffer write each)
   ran twice a frame for every one of them, shadow pass and main pass: at
   rest, with nothing moving, that was most of the frame's CPU time, and an
   uneven frame cadence is what the water's animation shows as jitter. Same
   geometry, same material, same transforms, in an InstancedMesh per kind.
   They take the trees' shade like everything round them: a flagstick, marker
   or plate stood fully sunlit inside a tree's shadow while the flag cloth on
   it darkened. The normal bias (0.22 m and up) is wider than any of them, so
   none shades itself. ?furnitureshadow=0 is the before. */
const FURNITURE_SHADOW = new URLSearchParams(location.search).get('furnitureshadow') !== '0';
const instancedFurniture = (geo, mat, list, { cast = false, colour = false, into, tag = 'furniture' } = {}) => {
  if (!list.length) return null;
  const im = new THREE.InstancedMesh(geo, mat, list.length), M = new THREE.Matrix4();
  list.forEach((e, i) => { M.makeRotationY(e.rot || 0); M.setPosition(e.x, e.y, e.z); im.setMatrixAt(i, M); if (colour) im.setColorAt(i, e.colour); });
  im.instanceMatrix.needsUpdate = true;
  if (colour) im.instanceColor.needsUpdate = true;
  im.castShadow = cast; im.receiveShadow = FURNITURE_SHADOW; im.userData.tag = tag;
  im.computeBoundingSphere();
  into.add(im);
  return im;
};
const hardware = await hardwareReady;
const furnitureGroup = new THREE.Group();
scene.add(furnitureGroup);
const plateSites = [];
if (M.infra.objectPlacement !== 'mapped-only') {
  const plateGeo = hardware?.distance_plate ?? new THREE.BoxGeometry(0.4, 0.28, 0.06).translate(0, 0.62, 0);
  const postGeo = hardware?.distance_post ?? new THREE.CylinderGeometry(0.03, 0.035, 0.62, 5).translate(0, 0.31, 0);
  const postMat = new THREE.MeshStandardNodeMaterial({ color: 0x6b6154, vertexColors: !!hardware, roughness: 0.79 });
  const PLATES = [[100, 0xd8443c], [150, 0xe8c33a], [200, 0xf2f0e8]];
  const plateInst = new Map(PLATES.map(([, col]) => [col, []])), postInst = [];
  /* A yardage plate states the STRAIGHT-LINE distance to the middle of the
     green. It was being placed by the arc length still to run along the hole
     polyline, measured to the line's END -- two different things, and on a
     dogleg they diverge badly: measured across all six courses the plates were
     out by 2.6 m on average, 39 of 252 by more than five metres, and Ängsö's
     14th put its "200" where the green is 233 m away. Walking back from the
     green until the straight-line distance is the number on the plate is what
     the plate actually claims.
     Solved for the POST, not for the centre line: the post stands 15 m out to
     the side, and on a dogleg that offset is not perpendicular to the green, so
     placing the centre-line point correctly still left the post itself up to
     10 m out. What the post claims is the distance from where IT stands. */
  const plateAt = (line, greenC, dist, side) => {
    const total = polyLen(line);
    let best = null, bestErr = Infinity;
    /* the CLOSEST position, not the first one past the number: the post's own
       distance used to jump at a polyline vertex because the lateral offset
       inherited one segment's bearing and then the next one's. Use a centred
       six-metre secant for furniture only: it mitres the corridor edge through
       a dogleg without altering the authored route or any playing distance. */
    for (let s = 0; s <= total; s += 0.25) {
      const f = 1 - s / total;
      const p = alongLine(line, f);
      const before = alongLine(line, f - 3 / total);
      const after = alongLine(line, f + 3 / total);
      p.b = Math.atan2(after.x - before.x, after.z - before.z);
      const R = rightOf(p.b);
      const x = p.x + R[0] * 15 * side, z = p.z + R[1] * 15 * side;
      const err = Math.abs(hyp([x, z], greenC) - dist);   /* hyp takes two POINTS */
      if (err < bestErr) { bestErr = err; best = { p, x, z }; }
    }
    return bestErr <= 3 ? best : null;
  };
  for (const h of HOLES) {
    if (h.par < 4) continue;
    const total = polyLen(h.line);
    for (const [dist, col] of PLATES) {
      if (dist > total - 60) continue;
      for (const side of [-1, 1]) {
        const found = plateAt(h.line, h.green.c, dist, side);
        if (!found) continue;
        const { p, x, z } = found;
        const c = classify(x, z);
        if (c.sand > 0.1 || c.green > 0.1) continue;
        let wet = false;
        const y = terrainH(x, z);
        for (const w of WI.at(x, z)) if (!w.stream && y < w.level + 0.1) wet = true;
        if (wet) continue;
        const rot = p.b + Math.PI / 2;
        plateInst.get(col).push({ x, y, z, rot });
        postInst.push({ x, y, z, rot });
        /* recorded where they are PLANTED, so the gate measures the plate that
           was drawn rather than re-deriving where it ought to be -- a checker
           that restates the formula agrees with the bug */
        plateSites.push({ hole: h.n, says: dist, x, z, side });
      }
    }
  }
  for (const [metres, col] of PLATES) {
    if (plateInst.get(col).length) instancedFurniture(plateGeo, distancePlateFinish(metres, col, !!hardware),
      plateInst.get(col), { cast: true, into: furnitureGroup, tag: 'plates' });
  }
  instancedFurniture(postGeo, postMat, postInst, { cast: true, into: furnitureGroup, tag: 'plates' });
  if (FURNITURE_SHADOW) addFootContacts(furnitureGroup, postInst, 0.09, meshH, DEPTH_SIGN);
}
// These representative signs are generated from the next tee's bearing. Surveyed grounds can omit them independently of other furniture.
if (M.infra.objectPlacement !== 'mapped-only' && M.infra.wayfindingPlacement !== 'mapped-only') {
  /* a small sign at each green pointing at the next tee, so the walk reads */
  const signPlate = new THREE.BoxGeometry(0.5, 0.2, 0.05);
  signPlate.translate(0, 1.02, 0);
  const signPost = new THREE.CylinderGeometry(0.035, 0.04, 1.05, 5);
  signPost.translate(0, 0.52, 0);
  const signMat = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(0x2e4632), roughness: 0.75 });
  /* the plate is 0.5 x 0.2 m, so the face is drawn on a canvas of the same aspect --
     a square texture on a wide box stretches the arrow into a smear */
  const signFace = n => {
    const c = document.createElement('canvas');
    c.width = 160; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#2e4632'; g.fillRect(0, 0, 160, 64);
    g.fillStyle = '#e6efe2';
    g.font = '700 34px Outfit,sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('\u2192 ' + n, 80, 35);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  for (const h of HOLES) {
    const next = HOLES[h.n % NHOLES];
    const to = next.tees.marks[0].c;
    const b = Math.atan2(to[0] - h.pin[0], to[1] - h.pin[1]);
    const gr = Math.max(...h.green.ring.map(q => hyp(q, h.green.c)));
    const x = h.green.c[0] + Math.sin(b) * (gr + 5), z = h.green.c[1] + Math.cos(b) * (gr + 5);
    const g = new THREE.Group();
    g.name = 'representative-next-tee-' + h.n;
    g.position.set(x, terrainH(x, z), z);
    g.rotation.y = b;
    /* both faces read: the plate is passed on one side and met on the other, and a
       real sign at a real green is painted on both */
    const face = new THREE.MeshStandardNodeMaterial({ map: signFace(next.n), roughness: 0.8 });
    g.add(new THREE.Mesh(signPost, signMat),
          new THREE.Mesh(signPlate, [signMat, signMat, signMat, signMat, face, face]));
    furnitureGroup.add(g);
  }
}

/* ------------------------------------------------------------- furniture */
await tick('sätter ut flaggor', 0.72);
const TEE_COLS = CMETA.tees.cols;
const flagGroup = new THREE.Group();
scene.add(flagGroup);
const pins = [];
const FURN = { poles: [], cups: [], markers: [] };
const cupGeometries = [];
/* The baked cloth, or null. Its download began with the module; a stalled one
   must not hold the boot, so it gets a few seconds and the drawn flag stands in. */
const FLAG_CLOTH = await Promise.race([FLAG_CLOTH_READY, new Promise(resolve => setTimeout(() => resolve(null), 6000))]);
const flagGrid = FLAG_CLOTH?.grid ?? FLAG_GRID;
const flagAtlas = createFlagAtlas(HOLES.map(h => h.n));
const flagMat = createFlagMaterial(flagAtlas, uSun, SUNLIT ? uThroughSun.mul(SUNLIT) : uThroughSun);
for (const h of HOLES) {
  const [x, z] = h.pin;
  const cupHeightAt = cupSurfaceHeightAt(x, z, terrainH, cupGreenSurfaces);
  const y = cupHeightAt(x, z);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  FURN.poles.push({ x, y: y + 1.3, z });
  const cloth = new THREE.Mesh(createFlagGeometry(flagGrid, flagAtlas, pins.length), flagMat);
  cloth.receiveShadow = true;
  g.add(cloth);
  FURN.cups.push({ hole: h.n, x, y, z });
  cupGeometries.push(createGolfCupGeometry(x, z, cupHeightAt).translate(x, y, z));
  flagGroup.add(g);
  /* each flag runs its own clock and has its own gusts: eighteen flags flapping
     in step is the first thing that gives a course away as drawn */
  const cs = createFlagMotion(h.n, FLAG_CLOTH ? FLAG_CLOTH.frames / FLAG_CLOTH.fps : 4);
  pins.push({ hole: h.n, cloth, g, cs, dynamics: createFlagDynamics(flagGrid) });

  /* Decorative pairs stay across the direction of play on the same deck.
     Their span fits its width; an unresolved reference may have no pair. */
  // Reviewed platforms may explicitly enable representative colour pairs.
  // Keep the full card order even when an unresolved colour stays hidden.
  const mk = h.tees.marks;
  for (let k = 0; k < mk.length; k++) {
    const m = mk[k];
    if (!canRenderTeeMarker(h, m, M.infra.objectPlacement)) continue;
    const colour = new THREE.Color(TEE_COLS[k]);
    for (const [mx, mz] of reviewedTeeMarkerPositions(h, m)) {
      FURN.markers.push({ x: mx, y: terrainH(mx, mz) + 0.11, z: mz, colour });
    }
  }
}
/* An estate's own flags on their poles round the club (engine/standing-flags.mjs): the pins' baked cloth, made as
   large as each flag and flown in the same wind; the campus model's still cloth stays for the phone map and is
   hidden here. They join once the campus is up, before or after the pins. ?estateflags=0 is the before. */
const standingFlags = [];
let standingFlagsRoot = null;
function installStandingFlags() {
  const root = facilityArchitecture?.report?.status === 'loaded' ? facilityArchitecture.root : null;
  if (!root || root === standingFlagsRoot || new URLSearchParams(location.search).get('estateflags') === '0') return;
  standingFlagsRoot = root;
  try {
    standingFlags.push(...createStandingFlags(root, { parent: flagGroup, grid: flagGrid, sunDirection: uSun,
      throughSun: SUNLIT ? uThroughSun.mul(SUNLIT) : uThroughSun, loopSeconds: FLAG_CLOTH ? FLAG_CLOTH.frames / FLAG_CLOTH.fps : 4 }));
  } catch (error) {
    console.warn(`Estate flags stay still: ${error.message}`);
  }
}
installStandingFlags();
/* The weather is a target; each flag eases toward it. Wind is FROM a compass
   bearing, whereas local +x points DOWNWIND: yaw = -90 deg - from. The URL
   harness remains ?vind=270,6[,gust], with deterministic poses under det=1. */
const FLAG_WIND = { fromDeg: null, ms: null, gust: null, source: 'default', yaw: 0 };
function setFlagWind(fromDeg, ms, source, gustMs = null) {
  if (!Number.isFinite(fromDeg) || !Number.isFinite(ms)) return;
  const s = Math.max(0, ms);
  Object.assign(FLAG_WIND, { fromDeg, ms: s, source, gust: Number.isFinite(gustMs) ? gustMs : null,
    yaw: flagWindYaw(fromDeg) });
}
{
  const forced = (new URLSearchParams(location.search).get('vind') || '').split(',').map(Number);
  if (forced.length === 2 || forced.length === 3) setFlagWind(forced[0], forced[1], 'url', forced[2]);
}
/* The one air follows the flags' wind, and carries the gusts, the sky's
   clouds and their shadows; reduced motion holds it still (one-wind.mjs). */
function stepOneAir(dt) {
  /* the storm brings its own gale into the air (one-wind.mjs lightWind); the flags' target stays the weather's */
  stepAir(AIR, dt, lightWind(FLAG_WIND, preset.wind), { deterministic: DET, still: cameraMotionPreference.matches,
    skySpeed: skyMesh.cloudSpeed.value * 35, cloudPeriod: CLOUD ? CLOUD.period : Infinity });
  applyAir(AIR);
  if (CLOUD) CLOUD.setOffset(AIR.cloudX, AIR.cloudZ);
  if (WATER_WIND_ON) {
    stepWaterMotion(WATER_MOTION, dt, AIR, { deterministic: DET, still: cameraMotionPreference.matches });
    applyWaterMotion(WATER_MOTION);
  }
}
/* Blend adjacent baked wind speeds continuously; the response state survives
   every interrupted gust. The fallback shares that response and its material.
   Distant cloth keeps its last pose while its wind/clock advances. */
/* A flag outside the view is not posed; its clock and wind response still run,
   so it comes back into view in the pose it would have had. The cloth casts no
   shadow, so nothing on screen depends on it. The test runs before this
   frame's controls update, so the sphere is widened by ~1.7 degrees of view to
   cover one frame of a fast pan. det=1 poses every flag, as before. */
const FLAG_FRUSTUM = new THREE.Frustum(), FLAG_PROJ = new THREE.Matrix4(), FLAG_SPHERE = new THREE.Sphere();
const FLAG_VIEW_CULL = new URLSearchParams(location.search).get('flagcull') !== '0';   /* ?flagcull=0 is the before */
function poseFlagCloths(dt) {
  const C = FLAG_CLOTH;
  const far2 = (LOWQ ? 220 : 380) ** 2;
  const cull = FLAG_VIEW_CULL && !DET;
  if (cull) {
    camera.updateMatrixWorld();
    FLAG_PROJ.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    FLAG_FRUSTUM.setFromProjectionMatrix(FLAG_PROJ, renderer.coordinateSystem, camera.reversedDepth ?? false);
  }
  const wind = lightWind(FLAG_WIND, preset.wind);
  for (const p of pins) poseFlagCloth(p, dt, wind, C, cull, far2, 1);
  /* an estate flag is the pin's cloth `scale` times over: its clock runs `slow` times slower, and it is posed
     as far and as often as a pin its apparent size would be */
  for (const p of standingFlags) poseFlagCloth(p, dt / p.slow, wind, C, cull, far2, p.scale);
}
function poseFlagCloth(p, dt, wind, C, cull, far2, k) {
  const s = stepFlagMotion(p.cs, dt, wind, DET);
  p.g.rotation.y = s.yaw + s.swing;
  if (s.posed && !DET) {
    const distance2 = camera.position.distanceToSquared(p.g.position), apparent2 = distance2 / (k * k);
    if (apparent2 > far2) return;
    if (cull) {
      FLAG_SPHERE.center.copy(p.g.position); FLAG_SPHERE.center.y += 1.6 * k;
      FLAG_SPHERE.radius = (4 + 0.03 * Math.sqrt(apparent2)) * k;
      if (!FLAG_FRUSTUM.intersectsSphere(FLAG_SPHERE)) return;
    }
    // Spend the constraint solve on nearby fabric. Small, distant flags still
    // advance at 15/30 Hz while their wind response and orientation run every frame.
    const interval = apparent2 > (LOWQ ? 100 : 150) ** 2 ? 1/15 : apparent2 > 60**2 ? 1/30 : 0;
    if (s.clock - s.lastPoseTime + 1e-6 < interval) return;
  }
  const geo = p.cloth.geometry;
  const out = geo.attributes.position.array;
  if (C) {
    const b = flagBandBlend(C, s.ms, s.blend);
    sampleFlagCloth(C, b, s.poseTime, out, false);
    stepFlagDynamics(flagGrid, p.dynamics, out, s, DET, clearFlagPole);
  } else {
    poseDrawnFlag(flagGrid, s, out);
    turnFlagCloth(flagGrid, s, out);
    clearFlagPole(flagGrid, out);
  }
  anchorFlagHoist(out, p.cloth.position);
  geo.attributes.position.needsUpdate = true;
  geo.computeVertexNormals();
  s.posed = true;
  s.lastPoseTime = s.clock;
}
/* the furniture's draws: one for every pole, one for every cup, one for every
   marker (the colour rides on the instance; a white material times it is the
   colour the material used to carry) */
/* Diameters 4.5 -> 3.5 cm; the shifted cloth hoist stays inside the sleeve. */
// Continue the flagstick down into the cup instead of ending it at turf level.
const poleProfile = FLAG_POLE_PROFILE.map(([r, y], i) => new THREE.Vector2(r, i < 2 ? y - CUP.depth : y));
instancedFurniture(hardware?.flagstick ?? new THREE.LatheGeometry(poleProfile, 10), flagstickFinish(!!hardware),
  FURN.poles, { cast: true, into: flagGroup, tag: 'pins' });
if (cupGeometries.length) {
  const geometry = mergeGeometries(cupGeometries);
  for (const part of cupGeometries) part.dispose();
  cupGeometries.length = 0;
  const cups = new THREE.Mesh(geometry, new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.92 }));
  cups.name = 'Recessed golf cups'; cups.userData.tag = 'pins'; cups.receiveShadow = true;
  flagGroup.add(cups);
  stats.verts += geometry.attributes.position.count; stats.tris += geometry.index.count / 3; stats.draws++;
}
/* THE TEE MARKERS (2 November). An 8 x 6 sphere at 13 cm faceted into a lemon
   from every tee view, half a metre from the lens. A round painted ball now:
   24 x 16, its base settled a little into the turf, and the matte paint of a
   moulded marker rather than polished metal. ?teemarkers=before is the before. */
const TEE_MARKER_BEFORE = new URLSearchParams(location.search).get('teemarkers') === 'before';
const teeMarkerGeometry = TEE_MARKER_BEFORE ? new THREE.SphereGeometry(0.13, 8, 6) : hardware?.tee_marker ?? (() => {
  const g = new THREE.SphereGeometry(0.13, 24, 16);
  /* a ball resting on turf: the lowest tenth flattened onto its seat */
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.105) p.setY(i, -0.105 + (p.getY(i) + 0.105) * 0.35);
  g.computeVertexNormals();
  return g;
})();
instancedFurniture(teeMarkerGeometry,
  new THREE.MeshStandardNodeMaterial(TEE_MARKER_BEFORE ? { color: new THREE.Color(0xffffff), roughness: 0.45, metalness: 0.15 }
    : { color: 0xffffff, vertexColors: !!hardware, roughness: 0.34, metalness: 0.04 }), FURN.markers, { cast: true, colour: true, into: flagGroup, tag: 'markers' });
if (FURNITURE_SHADOW) addFootContacts(flagGroup, FURN.markers, 0.18, meshH, DEPTH_SIGN);

/* Mapped OSM point identities, anchored to their source coordinates. Generic
   dimensions and orientations below are rendering estimates, not measurements.
   A flagpole does not establish a flag design; a fountain does not establish an
   ornamental basin; neither detail is invented here. */
if (M.infra.objectPlacement === 'mapped-only') {
  const objects = mappedPointObjects(M.infra.mappedPoints);
  const metal = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(0x737a7b), roughness: 0.65, metalness: 0.3 });
  const spray = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(0xd9ebef), roughness: 0.1, transparent: true, opacity: 0.7 });
  const numericMetres = value => {
    const match = typeof value === 'string' && value.match(/^([0-9]+(?:\.[0-9]+)?)\s*(?:m)?$/);
    return match && +match[1] > 0 ? +match[1] : null;
  };
  const nearPathBearing = (x, z) => {
    let distance = Infinity, yaw = 0;
    for (const way of [...M.infra.paths, ...M.infra.tracks, ...M.infra.roads]) {
      for (let i = 1; i < way.line.length; i++) {
        const a = way.line[i - 1], b = way.line[i], dx = b[0] - a[0], dz = b[1] - a[1];
        const length2 = dx * dx + dz * dz;
        if (!length2) continue;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / length2));
        const d = Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
        if (d < distance) { distance = d; yaw = Math.atan2(dx, dz); }
      }
    }
    return yaw;
  };
  for (const object of objects) {
    const [x, z] = object.c, group = new THREE.Group();
    let base = terrainH(x, z);
    if (object.kind === 'fountain') {
      for (const water of WI.at(x, z)) if (!water.stream && ringSD(x, z, water.ring) <= 0) base = Math.max(base, water.level);
    }
    group.position.set(x, base, z);
    group.userData = { tag: 'mapped-point-object', sourceId: object.id, kind: object.kind,
      placement: 'OSM point; absolute position accuracy unknown',
      dimensions: 'generic rendering estimate unless an explicit metre-valued source tag is present',
      elevation: 'terrain or water sampled; not measured object elevation' };
    const cylinder = (radius, height, ox = 0, oz = 0, mat = metal) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 6), mat);
      mesh.position.set(ox, height / 2, oz); mesh.castShadow = object.kind !== 'fountain';
      group.add(mesh); stats.draws++;
    };
    if (object.kind === 'fountain') {
      cylinder(0.05, numericMetres(object.tags.height) || 1.4, 0, 0, spray);
    } else if (object.kind === 'gate') {
      const width = numericMetres(object.tags.width) || 3, height = numericMetres(object.tags.height) || 1;
      cylinder(0.055, height, -width / 2); cylinder(0.055, height, width / 2);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(width, 0.07, 0.07), metal);
      bar.position.y = height * 0.8; group.add(bar); stats.draws++;
      group.rotation.y = nearPathBearing(x, z);
      group.userData.orientation = 'estimated perpendicular to nearest mapped route';
    } else {
      const height = numericMetres(object.tags.height) || (object.kind === 'flagpole' ? 6 : 15);
      cylinder(object.kind === 'flagpole' ? 0.05 : 0.14, height);
    }
    scene.add(group);
  }
  stats.mappedPointObjects = objects.length;
}

/* Buildings: every footprint within a kilometre in ONE vertex-coloured mesh --
   walls, gable roofs with the ridge on the long axis, a white fascia line under the
   eaves (the line that sells a Swedish house at three hundred metres) -- and the
   distant town as oriented boxes. Falu red dominates, because it does. The old
   version made two meshes PER building; twenty-eight buildings were fifty-six
   hidden draw calls, and every wall was the same grey. */
{
  const V = [], K = [];
  const tri = (a, b, c, col) => {
    V.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    K.push(...col, ...col, ...col);
  };
  const quad = (a, b, c, d, col) => { tri(a, b, c, col); tri(a, c, d, col); };
  /* a triangle with a colour at each corner, and a gable or hip roof's slope in them:
     a touch darker at its eaves, lit along its ridge (engine/building-paint.mjs) */
  const triC = (a, b, c, ca, cb, cc) => {
    V.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    K.push(...ca, ...cb, ...cc);
  };
  const slope = (points, col, shade = true) => {
    stats.buildingPaint.roofSlopes++;
    if (ROOF_RIDGE_ON) roofSlope(triC, points, col, { shade });
    else if (points.length === 4) quad(...points, col);
    else tri(...points, col);
  };
  const areaOf = r => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(a / 2); };
  const pigment = key => L(PAINTED_SCENERY[key]);
  const WALLS = [[0.55, pigment('wallRed')], [0.70, pigment('wallOchre')],
    [0.82, pigment('wallCream')], [0.92, pigment('wallGrey')], [1.01, pigment('wallWood')]];
  const ROOFA = pigment('roofSlate'), ROOFB = pigment('roofClay'),
    TRIM = pigment('trim'), IND = pigment('industrial');
  const wallOf = (cx, cz, kind, name) => {
    if (name && /golfklubb/i.test(name)) return pigment('clubhouse');
    if (kind === 'industrial' || kind === 'commercial') return IND;
    const k = hash2(Math.round(cx / 2), Math.round(cz / 2));
    for (const [t, c] of WALLS) if (k < t) return c;
    return WALLS[0][1];
  };
  const roofOf = (cx, cz) => hash2(Math.round(cx / 2) + 7, Math.round(cz / 2) + 3) < 0.6 ? ROOFA : ROOFB;

  /* A house stands on the RENDERED ground, at its highest corner: basing on the
     lowest raw-DEM corner buried the sheds beside the clubhouse the moment its
     levelled bench raised the terrain around them. The skirt reaches down past
     the lowest corner so the downhill side never floats. */
  function houseBase(ring) {
    let top = -Infinity, bot = Infinity;
    for (const p of ring) {
      const t = terrainH(p[0], p[1]);
      top = Math.max(top, t); bot = Math.min(bot, t);
    }
    return { base: top + 0.06, skirt: Math.max(1.2, top - bot + 0.5) };
  }
  /* a square post from four quads: the batch's pole helper is declared further
     down this block and the buildings are built before it exists */
  function stick(x, y0, z, h, r, col) {
    const c = [[-r, -r], [r, -r], [r, r], [-r, r]];
    for (let k = 0; k < 4; k++) {
      const [ax, az] = c[k], [bx, bz] = c[(k + 1) % 4];
      quad([x + ax, y0, z + az], [x + bx, y0, z + bz], [x + bx, y0 + h, z + bz], [x + ax, y0 + h, z + az], col);
    }
  }
  function house(ring, hgt, wall, roof, hip) {
    const { base, skirt } = houseBase(ring);
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n];
      quad([a[0], base - skirt, a[1]], [b[0], base - skirt, b[1]],
           [b[0], base + hgt, b[1]], [a[0], base + hgt, a[1]], wall);
      /* fascia: outset a touch so it catches its own light */
      const ex = b[0] - a[0], ez = b[1] - a[1];
      const el = Math.hypot(ex, ez) || 1;
      const ox = -ez / el * 0.05, oz = ex / el * 0.05;
      quad([a[0] + ox, base + hgt - 0.16, a[1] + oz], [b[0] + ox, base + hgt - 0.16, b[1] + oz],
           [b[0] + ox, base + hgt + 0.04, b[1] + oz], [a[0] + ox, base + hgt + 0.04, a[1] + oz], TRIM);
    }
    const B = obb2(ring);
    const area = areaOf(ring);
    if (hip && B) {
      /* The clubhouse's shallow hipped roof. The footprint is stepped, so a hip
         over the whole OBB overhung the notch by ten metres of floating slab --
         instead the footprint gets an exact flat cap (the rear wing's roof) and
         the hip rides only the block behind the longest wall. */
      const capC = roof.map(v => v * 0.8);
      const faces = triangulate(ring);
      for (const [a2, b2, c2] of faces)
        tri([ring[a2][0], base + hgt, ring[a2][1]], [ring[c2][0], base + hgt, ring[c2][1]],
            [ring[b2][0], base + hgt, ring[b2][1]], capC);
      let Lb = 0, Ei = 0;
      for (let i = 0; i < n; i++) {
        const a = ring[i], b = ring[(i + 1) % n];
        const el = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (el > Lb) { Lb = el; Ei = i; }
      }
      const a0 = ring[Ei], a1 = ring[(Ei + 1) % n];
      const ux = (a1[0] - a0[0]) / Lb, uz = (a1[1] - a0[1]) / Lb;
      const cen = centroidOf(ring);
      let nx = -uz, nz = ux;
      if ((cen[0] - a0[0]) * nx + (cen[1] - a0[1]) * nz < 0) { nx = -nx; nz = -nz; }
      let dmax = 0;
      for (const p of ring) dmax = Math.max(dmax, (p[0] - a0[0]) * nx + (p[1] - a0[1]) * nz);
      const dep = Math.min(dmax, 14);
      const rise = clampf(dep * 0.24, 1.6, 3.2), rin = dep * 0.45;
      const P = (u, v, y) => [a0[0] + ux * u + nx * v, y, a0[1] + uz * u + nz * v];
      const e = base + hgt, r = e + rise, rm = dep / 2;
      slope([P(-0.5, -0.5, e), P(Lb + 0.5, -0.5, e), P(Lb + 0.5 - rin, rm, r), P(-0.5 + rin, rm, r)], roof);
      slope([P(Lb + 0.5, dep + 0.5, e), P(-0.5, dep + 0.5, e), P(-0.5 + rin, rm, r), P(Lb + 0.5 - rin, rm, r)], roof);
      slope([P(Lb + 0.5, -0.5, e), P(Lb + 0.5, dep + 0.5, e), P(Lb + 0.5 - rin, rm, r)], roof);
      slope([P(-0.5, dep + 0.5, e), P(-0.5, -0.5, e), P(-0.5 + rin, rm, r)], roof);
    } else if (B && area / (4 * B.hw * B.hd) > 0.68 && B.hd * 2 < 26) {
      /* gable: eaves rectangle inflated for overhang, ridge along the long axis */
      const c = Math.cos(B.ang), s = Math.sin(B.ang);
      const hw = B.hw + 0.35, hd = B.hd + 0.35;
      const rise = clampf(Math.tan(0.52) * B.hd, 1.2, 3.4);
      const P = (u, v, y) => [B.cx + u * c - v * s, y, B.cz + u * s + v * c];
      const e = base + hgt, r = e + rise;
      slope([P(-hw, -hd, e), P(hw, -hd, e), P(hw, 0, r), P(-hw, 0, r)], roof);
      slope([P(hw, hd, e), P(-hw, hd, e), P(-hw, 0, r), P(hw, 0, r)], roof);
      /* the gable ends, cut where the slopes beside them are */
      slope([P(hw, -hd, e), P(hw, hd, e), P(hw, 0, r)], wall, false);
      slope([P(-hw, hd, e), P(-hw, -hd, e), P(-hw, 0, r)], wall, false);
    } else {
      const faces = triangulate(ring);
      for (const [a, b2, c2] of faces)
        tri([ring[a][0], base + hgt, ring[a][1]], [ring[c2][0], base + hgt, ring[c2][1]],
            [ring[b2][0], base + hgt, ring[b2][1]], ROOFA);
    }
  }

  /* An open shelter: a roof on posts with one back wall -- the covered bays at
     the end of a range tee line, a shed with its front open. Traced as a
     building of kind "roof". The back wall is the side away from the range
     field when there is one, else the longest side. */
  function canopy(ring, hgt) {
    const { base } = houseBase(ring);
    const n = ring.length;
    const DARK = L(0x3a3632);
    for (const p of ring) stick(p[0], base - 0.3, p[1], hgt + 0.3, 0.07, DARK);
    const faces = triangulate(ring);
    for (const [a, b2, c2] of faces) {
      tri([ring[a][0], base + hgt, ring[a][1]], [ring[c2][0], base + hgt, ring[c2][1]],
          [ring[b2][0], base + hgt, ring[b2][1]], ROOFA);
      tri([ring[a][0], base + hgt + 0.22, ring[a][1]], [ring[b2][0], base + hgt + 0.22, ring[b2][1]],
          [ring[c2][0], base + hgt + 0.22, ring[c2][1]], ROOFA);
    }
    const field = (M.scenery.range || [])[0];
    const away = field ? centroidOf(field) : null;
    let back = 0, score = -Infinity;
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n];
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const s2 = away ? Math.hypot(mx - away[0], mz - away[1]) : Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (s2 > score) { score = s2; back = i; }
    }
    const a = ring[back], b = ring[(back + 1) % n];
    quad([a[0], base - 0.3, a[1]], [b[0], base - 0.3, b[1]], [b[0], base + hgt, b[1]], [a[0], base + hgt, a[1]], L(0x6b4a3a));
    for (let i = 0; i < n; i++) {
      const p = ring[i], q = ring[(i + 1) % n];
      quad([p[0], base + hgt - 0.3, p[1]], [q[0], base + hgt - 0.3, q[1]], [q[0], base + hgt + 0.22, q[1]], [p[0], base + hgt + 0.22, p[1]], TRIM);
    }
  }

  /* WHICH building is the clubhouse. Matching only /golfklubb/ found
     "Veckefjärdens golfklubb" and "Klubbhus Norrfällsvikens Golfklubb" but not
     "Ängsö GK Klubbhus" or Johannesberg's plain "klubbhus" -- so two of six
     clubhouses were being drawn as ordinary grey houses, 3.4 m tall with a
     generic roof and none of the clubhouse treatment. The marker layer already
     matched the wider pattern; the buildings pass was the odd one out.
     Only ONE building per course gets it, the largest match: Ängsö tags three
     separate structures "Ängsö GK Klubbhus", and its outbuildings are not
     clubhouses. Kept separate from CLUB, which shapes terrain. */
  const clubBuilding = M.infra.buildings
    .filter(b => b.ring.length >= 3
      && (b.amenity === 'clubhouse' || (b.name && /golfklubb|klubbhus/i.test(b.name))))
    .sort((a, b) => areaOf(b.ring) - areaOf(a.ring))[0] || null;

  stats.measuredRoofBuildings = 0;
  stats.measuredRoofTriangles = 0;
  stats.sourceRoofBuildings = 0;
  stats.sourceRoofTriangles = 0;
  stats.architecturalBuildings = 0;
  stats.architecturalTriangles = 0;
  stats.authoredBuildingModels = 0;
  stats.authoredBuildingMeshes = 0;
  stats.authoredBuildingTriangles = 0;
  stats.genericRoofBuildings = 0;
  stats.clubhouseDetails = [];
  stats.sourceBuildingBatchIds = [];
  stats.sourceBuildingBatchIndices = [];
  const sourceBuildingView = new URLSearchParams(location.search).get('buildingGeometry') === 'source';
  /* THE HOUSE KIT (engine/house-kit.mjs): a course that asks for it draws the houses in
     its own extract as houses -- a plinth, a roof with eaves and gables, and the parts
     modelled in Blender on their walls. The kit is fetched while the facilities load;
     if it fails, every house is drawn as before. ?houses=before is the before. */
  const houseKitLoading = SCENERY?.houseKit && !sourceBuildingView && houseKitAllowed()
    ? loadHouseKit({ baseUrl: import.meta.env.BASE_URL }).catch(error => { stats.houseKit.error = String(error?.message || error); return null; })
    : null;
  stats.houseKit = { asked: !!SCENERY?.houseKit, allowed: houseKitAllowed(), status: houseKitLoading ? 'loading' : 'off',
    houses: 0, inferred: 0, stated: 0, loneBlocks: 0, nearHouses: 0, partsReach: allPartsEverywhere() ? null : LOWQ ? 0 : PARTS_REACH, treeBlocked: 0, treeIndexMs: 0, measuredRoofs: 0, byType: {}, shellTriangles: 0, parts: 0, instances: 0, partTriangles: 0, draws: 0, error: null };
  // Authored GLB replacements must be ready before the shared generic batch is
  // emitted. A failed/cancelled load leaves every source building in that batch.
  await installFacilityArchitecture();
  installStandingFlags();
  const houseKit = houseKitLoading ? await houseKitLoading : null;
  stats.houseKit.status = houseKitLoading ? (houseKit ? 'loaded' : 'fallback') : 'off';
  if (houseKitLoading && !houseKit) console.warn(`House kit uses the batch's houses: ${stats.houseKit.error}`);
  const houseKitParts = [], houseKitAllParts = allPartsEverywhere();
  /* at low quality every house takes the kit's flat windows and doors, as the trees take their lighter model */
  const houseKitReach = LOWQ ? -1 : PARTS_REACH;
  /* the trunks round the houses, indexed once in 8 m cells, so a porch is not built round a measured tree */
  let houseKitTreeCells = null;
  const houseKitTreesNear = (x, z, r) => {
    if (!houseKitTreeCells) {
      const started = performance.now();
      houseKitTreeCells = new Map();
      for (const T of trees) for (let k = 0; k < T.length; k += 6) {
        const key = (Math.floor(T[k] / 8) + 65536) * 131072 + Math.floor(T[k + 2] / 8) + 65536;
        (houseKitTreeCells.get(key) || houseKitTreeCells.set(key, []).get(key)).push([T[k], T[k + 2]]);
      }
      stats.houseKit.treeIndexMs = +(performance.now() - started).toFixed(1);
    }
    const out = [], i0 = Math.floor((x - r) / 8), i1 = Math.floor((x + r) / 8), j0 = Math.floor((z - r) / 8), j1 = Math.floor((z + r) / 8);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const cell = houseKitTreeCells.get((i + 65536) * 131072 + j + 65536);
      if (cell) for (const t of cell) out.push(t);
    }
    return out;
  };
  /* a pack that calls every building a house says nothing by it: judge those by size, shape and land use */
  const houseKitGenericHouse = genericHouseTag(M.infra.buildings);
  /* the inner ring: the course's own extract (the surroundings record's inner box), not the town beyond it */
  const houseKitInner = (x, z) => !SURR || (x > SURR.inner.x0 && x < SURR.inner.x1 && z > SURR.inner.z0 && z < SURR.inner.z1);
  const houseKitLanduse = (M.infra.landuse || []).filter(q => !q.surr).map(q => ({ ...q, bb: ringBBox(q.ring) }));
  const houseKitGround = groundCache(terrainH);
  /* the roofs' real colours, read off Lantmäteriet's orthophoto (scenery/<course>-roof-colours.json); ?roofs=palette is the before */
  const houseKitRoofs = houseKit && measuredRoofsAllowed() ? measuredRoofs(SCENERY?.roofColours) : new Map();
  const houseKitRoads = (x, z) => {
    const seen = new Set(), lines = [];
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++)
      for (const q of PI.at(x + i * CELL, z + j * CELL)) if (!seen.has(q)) { seen.add(q); lines.push(q.line); }
    return lines;
  };
  /* the house type of one footprint, from its tags, size and land use, and the would-be blocks near it */
  function kitType(ring, { kind = 'yes', name = null, subtype = null, amenity = null }, company) {
    const [cx, cz] = centroidOf(ring);
    const lu = houseKitLanduse.find(q => cx > q.bb.x0 && cx < q.bb.x1 && cz > q.bb.z0 && cz < q.bb.z1 && pointInPolygon(cx, cz, q, insideRing));
    const box = orientedBox(ring);
    return classifyBuilding({ kind: houseKitGenericHouse && kind === 'house' ? 'yes' : kind, name, area: houseArea(ring),
      landuse: lu?.kind ?? null, seed: seedOf(cx, cz), subtype, amenity, depth: box ? 2 * box.hd : null, company });
  }
  /* a block of flats stands among blocks of flats: the centres of the footprints that would be blocks on
     their own tags, and a footprint is drawn as one only with another of them near (house-kit.mjs BLOCK_COMPANY) */
  const houseKitBlockSites = houseKit ? M.infra.buildings.flatMap(b => {
    if (b.ring.length < 3) return [];
    const c = centroidOf(b.ring);
    return houseKitInner(c[0], c[1]) && kitType(b.ring, { kind: b.kind, name: b.name, subtype: b.municipalSubtype ?? null,
      amenity: b.amenity ?? null }, null) === 'block' ? [[c[0], c[1], b.ring]] : [];
  }) : [];
  /* draw one footprint with the kit: its type from its tags, size, land use and company; its colours
     the ones the batch would have given it; its front toward the nearest road or path */
  function kitHouse(ring, { kind = 'yes', name = null, subtype = null, amenity = null, wall, roof, inferred = false, override = null, measured = false }) {
    const [cx, cz] = centroidOf(ring), seed = seedOf(cx, cz);
    const type = override?.type ?? (inferred ? 'villa'
      : kitType(ring, { kind, name, subtype, amenity }, blockCompany(houseKitBlockSites, cx, cz)));
    if (!type) return null;                       /* a church keeps the batch's drawing */
    if (type !== 'block' && houseKitBlockSites.some(site => site[2] === ring)) stats.houseKit.loneBlocks++;
    const { base, skirt } = houseBase(ring);
    const palette = housePalette(type, { wall: override?.wall != null ? L(override.wall) : wall,
      roof: override?.roof != null ? L(override.roof) : roof, trim: override?.trim != null ? L(override.trim) : TRIM, seed });
    palette.roofMeasured = measured && override?.roof == null;
    const plan = planHouse({ ring, type, base, skirt, seed, palette, override,
      front: nearestRoadDirection(cx, cz, houseKitRoads(cx, cz), 70), groundAt: houseKitGround,
      emit: { tri, quad, slope, triangulate }, mappedOnly: M.infra.objectPlacement === 'mapped-only', treesNear: houseKitTreesNear });
    if (override) stats.houseKit.stated++;
    stats.houseKit.treeBlocked += plan.treeBlocked || 0;
    /* every part as modelled near the holes; further out, flat windows and doors (house-kit.mjs PARTS_REACH) */
    const fromHoles = HOLES.reduce((best, h) => Math.min(best, distToLine(cx, cz, h.line)), Infinity);
    const near = houseKitAllParts || fromHoles <= houseKitReach;
    for (const p of plan.parts) houseKitParts.push(near ? p : partAt(p, fromHoles, houseKitReach));
    const k = stats.houseKit;
    k.houses++; if (inferred) k.inferred++;
    if (near) k.nearHouses++;
    k.byType[type] = (k.byType[type] || 0) + 1;
    k.shellTriangles += plan.triangles;
    return plan;
  }
  /* Per-building authored models, loaded the same way and for the same reason:
     the descriptors are data on the course's scenery module, the module is
     imported only where one exists, and a course without them pays nothing. */
  const authoredBuildings = SCENERY?.authoredBuildings
    ? await (await import('./engine/authored-buildings.mjs')).loadAuthoredBuildings({
      descriptors: SCENERY.authoredBuildings, buildings: M.infra.buildings,
      baseUrl: new URL(import.meta.env.BASE_URL, location.href).href, sourceMode: sourceBuildingView,
    }) : { byBuildingId: new Map(), diagnostics: [] };
  AUTHORED_BUILDING_DIAGNOSTICS.length = 0;
  AUTHORED_BUILDING_DIAGNOSTICS.push(...authoredBuildings.diagnostics);
  for (const item of authoredBuildings.diagnostics) if (item.status === 'fallback') {
    console.warn(`Authored building ${item.buildingId} uses source fallback: ${item.error}`);
  }
  stats.authoredFacilityBuildings = M.infra.buildings.filter((b, index) =>
    facilityArchitecture?.replacedBuildingIndices?.has(index)
    || (b.id != null && facilityArchitecture?.replacedBuildingIds?.has(b.id))).length;
  for (const [buildingIndex, b] of M.infra.buildings.entries()) {
    if (b.ring.length < 3) continue;
    if (b.amenity === 'place_of_worship') continue;   /* the chapel is bespoke */
    if (facilityArchitecture?.replacedBuildingIndices?.has(buildingIndex)
      || (b.id != null && facilityArchitecture?.replacedBuildingIds?.has(b.id))) continue;
    /* A reviewed authored model supersedes this footprint's DRAWING, exactly as
       a facility does -- so it must be taken before the generic batch claims the
       building. The measured roof is still counted: the source surface is
       retained, only the rendering of it is replaced. */
    const authoredModel = authoredBuildings.byBuildingId.get(b.id);
    if (authoredModel) {
      if (b.roofSurface) {
        stats.sourceRoofBuildings++;
        stats.sourceRoofTriangles += b.roofSurface.triangleIndices.length / 3;
      }
      scene.add(authoredModel.object);
      paintBuildingModel(authoredModel.object);
      const details = authoredModel.details;
      stats.authoredBuildingModels++;
      stats.authoredBuildingMeshes += details.meshes;
      stats.authoredBuildingTriangles += details.triangles;
      stats.architecturalBuildings++;
      stats.architecturalTriangles += details.triangles;
      stats.draws += details.meshes; stats.tris += details.triangles; stats.verts += details.vertices;
      stats.clubhouseDetails.push(details);
      continue;
    }
    stats.sourceBuildingBatchIds.push(b.id);
    stats.sourceBuildingBatchIndices.push(buildingIndex);
    const reviewedClubhouse = !sourceBuildingView && SCENERY?.renderClubhouse?.({
      building:b, buildings:M.infra.buildings, features:M.scenery.mappedFeatures || [], terrainH, tri, L });
    if (reviewedClubhouse) {
      stats.architecturalBuildings++;
      stats.architecturalTriangles += reviewedClubhouse.triangles;
      stats.clubhouseDetails.push(reviewedClubhouse);
      continue;
    }
    if (b.roofSurface) {
      stats.sourceRoofBuildings++;
      stats.sourceRoofTriangles += b.roofSurface.triangleIndices.length / 3;
      // Display architecture is explicitly distinct from retained measurements.
      // The source view still renders the complete original TIN for inspection.
      const authored = !sourceBuildingView && SCENERY?.renderArchitecture?.({ building:b, terrainH, tri, L });
      if (authored) {
        stats.architecturalBuildings++;
        stats.architecturalTriangles += authored.triangles;
        stats.clubhouseDetails.push(authored);
        continue;
      }
      const geometry = measuredRoofGeometry(b.roofSurface, terrainH);
      // Render the original measured surface in the source view, or when a
      // course has no display model. Generic roof/decorations stay bypassed.
      const look = SCENERY?.buildingLooks?.[b.id];
      const wall = L(look?.wall ?? 0xc5c0b4), roof = L(look?.roof ?? 0x3c4141);
      for (const [a, c, d] of geometry.triangles) tri(a, c, d, roof);
      for (const [a, c, d, e] of geometry.walls) quad(a, c, d, e, wall);
      stats.measuredRoofBuildings++;
      stats.measuredRoofTriangles += geometry.triangles.length;
      continue;
    }
    const [cx, cz] = centroidOf(b.ring);
    const isClub = b === clubBuilding;
    if (b.kind === 'roof') { canopy(b.ring, b.h || 3.0); continue; }
    const hgt = b.h || (isClub ? CLUB_LOOK.height
              : b.kind === 'industrial' ? 5.5 : b.kind === 'commercial' ? 4.2
              : b.kind === 'house' || b.kind === 'residential' ? 3.0
              : areaOf(b.ring) < 45 ? 2.6 : 3.4);
    /* a course module may state one building's real colours by its id -- the
       annex that continues the clubhouse's blue, a shed with a dark roof --
       where the generic hashed palette would guess */
    const look = (SCENERY && SCENERY.buildingLooks && b.id && SCENERY.buildingLooks[b.id]) || null;
    stats.genericRoofBuildings++;
    if (houseKit && !isClub && houseKitInner(cx, cz)) {
      /* a carport is a roof on posts, as a mapped shelter is */
      if (b.kind === 'carport') { canopy(b.ring, b.h || 2.6); continue; }
      const measured = measuredRoofFor(houseKitRoofs, buildingIndex, b.ring);
      if (kitHouse(b.ring, { kind: b.kind, name: b.name, subtype: b.municipalSubtype ?? null, amenity: b.amenity ?? null,
        wall: look?.wall ? L(look.wall) : wallOf(cx, cz, b.kind, b.name),
        roof: look?.roof ? L(look.roof) : measured ?? roofOf(cx, cz), measured: !look?.roof && !!measured,
        override: b.id != null ? SCENERY?.houseKitBuildings?.[b.id] ?? null : null })) {
        if (measured) stats.houseKit.measuredRoofs++;
        continue;
      }
    }
    house(b.ring, hgt, isClub ? L(CLUB_LOOK.wall) : look?.wall ? L(look.wall) : wallOf(cx, cz, b.kind, b.name),
          isClub ? L(CLUB_LOOK.roof) : look?.roof ? L(look.roof) : roofOf(cx, cz), isClub && !CLUB_LOOK.gable);
    let glazedEdge = -1;
    /* an outbuilding the course knows has a row of white-framed windows on
       every wall long enough to carry them, the way the red buildings round a
       Norrland clubhouse do; the generic pass draws blank walls */
    if (!isClub && look?.windows) {
      const { base } = houseBase(b.ring);
      const GLASS2 = L(0x212830);
      const sill = look.windowSill ?? 1.3;
      for (let e = 0; e < b.ring.length; e++) {
        const a0 = b.ring[e], a1 = b.ring[(e + 1) % b.ring.length];
        const ex = a1[0] - a0[0], ez = a1[1] - a0[1], el = Math.hypot(ex, ez);
        if (el < 5) continue;
        const ux = ex / el, uz = ez / el, nx = -uz, nz = ux;
        const nWin = Math.floor((el - 2.0) / 2.6);
        for (const sgn of [1, -1]) for (let w2 = 0; w2 < nWin; w2++) {
          const t0 = 1.0 + w2 * 2.6 + 0.8;
          const W = (tt, off, y) => [a0[0] + ux * tt + nx * off * sgn, y, a0[1] + uz * tt + nz * off * sgn];
          quad(W(t0 - 0.62, 0.08, base + sill - 0.1), W(t0 + 0.62, 0.08, base + sill - 0.1),
               W(t0 + 0.62, 0.08, base + sill + 1.3), W(t0 - 0.62, 0.08, base + sill + 1.3), TRIM);
          quad(W(t0 - 0.5, 0.12, base + sill), W(t0 + 0.5, 0.12, base + sill),
               W(t0 + 0.5, 0.12, base + sill + 1.12), W(t0 - 0.5, 0.12, base + sill + 1.12), GLASS2);
        }
      }
    }
    if (isClub) {
      /* the old school wears its three storeys of white-framed windows -- the grid
         is most of what says "that building" from the 18th fairway */
      const B = obb2(b.ring);
      if (B) {
        const c = Math.cos(B.ang), s = Math.sin(B.ang);
        /* the same base the walls use, or the windows and terrace drift off them */
        const { base } = houseBase(b.ring);
        const GLASS = L(0x212830);
        const P = (u, v, y) => [B.cx + u * c - v * s, y, B.cz + u * s + v * c];
        /* A two-tone facade: the lower storey in its own colour, a band laid a
           whisker proud of the wall so the joint reads as a change of material. */
        if (CLUB_LOOK.lowerWall && CLUB_LOOK.lowerHeight > 0) {
          const LOW = L(CLUB_LOOK.lowerWall);
          for (let e = 0; e < b.ring.length; e++) {
            const a0 = b.ring[e], a1 = b.ring[(e + 1) % b.ring.length];
            const ex = a1[0] - a0[0], ez = a1[1] - a0[1], el = Math.hypot(ex, ez) || 1;
            const ox = -ez / el * 0.03, oz = ex / el * 0.03;
            for (const sgn of [1, -1])
              quad([a0[0] + ox * sgn, base - 0.5, a0[1] + oz * sgn], [a1[0] + ox * sgn, base - 0.5, a1[1] + oz * sgn],
                   [a1[0] + ox * sgn, base + CLUB_LOOK.lowerHeight, a1[1] + oz * sgn], [a0[0] + ox * sgn, base + CLUB_LOOK.lowerHeight, a0[1] + oz * sgn], LOW);
          }
        }
        /* The glazed gable: the whole end of the building that faces the course
           is a window wall up into the gable, with a balcony along it at first
           floor. The end is chosen by where the course is -- the mean of the
           green centres -- so the module states a fact and not a coordinate. */
        if (CLUB_LOOK.gable && CLUB_LOOK.glazedGable) {
          let tx = 0, tz = 0, tn = 0;
          for (const h of HOLES) if (h.green && h.green.c) { tx += h.green.c[0]; tz += h.green.c[1]; tn++; }
          const T = tn ? [tx / tn, tz / tn] : [B.cx, B.cz];
          const sgn = ((T[0] - B.cx) * c + (T[1] - B.cz) * s) >= 0 ? 1 : -1;
          const hw = B.hw + 0.35, hd = B.hd;
          const rise = clampf(Math.tan(0.52) * B.hd, 1.2, 3.4);
          const yLow = base + Math.max(0.3, CLUB_LOOK.lowerHeight), yEave = base + hgt, yRidge = yEave + rise - 0.25;
          const u = sgn * (hw + 0.06);
          const E = (v, y) => P(u, v, y);
          /* the glass: a rectangle to the eaves and the triangle above it */
          quad(E(-(hd - 0.5), yLow), E(hd - 0.5, yLow), E(hd - 0.5, yEave), E(-(hd - 0.5), yEave), GLASS);
          tri(E(-(hd - 0.5), yEave), E(hd - 0.5, yEave), E(0, yRidge), GLASS);
          tri(E(hd - 0.5, yEave), E(-(hd - 0.5), yEave), E(0, yRidge), GLASS);
          /* white mullions and the floor line, the frame that reads from the fairway */
          const uf = sgn * (hw + 0.1);
          for (let v = -(hd - 0.5); v <= hd - 0.5 + 0.01; v += (2 * hd - 1) / Math.max(2, Math.round((2 * hd - 1) / 1.9))) {
            const top = yEave + (rise - 0.25) * Math.max(0, 1 - Math.abs(v) / (hd - 0.5));
            quad(P(uf, v - 0.06, yLow), P(uf, v + 0.06, yLow), P(uf, v + 0.06, top), P(uf, v - 0.06, top), TRIM);
          }
          for (const y of [yLow + (yEave - yLow) * 0.5, yEave - 0.1])
            quad(P(uf, -(hd - 0.5), y - 0.06), P(uf, hd - 0.5, y - 0.06), P(uf, hd - 0.5, y + 0.06), P(uf, -(hd - 0.5), y + 0.06), TRIM);
          quad(P(uf, -(hd - 0.5), yLow - 0.06), P(uf, hd - 0.5, yLow - 0.06), P(uf, hd - 0.5, yLow + 0.06), P(uf, -(hd - 0.5), yLow + 0.06), TRIM);
          /* the balcony: a slab out from the glass at first-floor level, a rail on posts */
          if (CLUB_LOOK.balcony && M.infra.objectPlacement !== 'mapped-only') {
            const out = 2.2, y0 = yLow - 0.05, y1 = yLow + 0.22;
            const S = (du, v, y) => P(sgn * (hw + du), v, y);
            const bv0 = -(hd - 0.4), bv1 = hd - 0.4;
            quad(S(0, bv0, y1), S(out, bv0, y1), S(out, bv1, y1), S(0, bv1, y1), L(0x8a7d70));
            quad(S(0, bv1, y0), S(out, bv1, y0), S(out, bv0, y0), S(0, bv0, y0), L(0x5b5148));
            quad(S(out, bv0, y0), S(out, bv1, y0), S(out, bv1, y1), S(out, bv0, y1), L(0x5b5148));
            const railY = y1 + 1.05;
            for (let v = bv0; v <= bv1 + 0.01; v += 1.5) { const p = S(out - 0.08, v, y1); stick(p[0], y1, p[2], 1.05, 0.025, TRIM); }
            for (const side of [[bv0, bv1, out - 0.08, out - 0.08], [bv0, bv0, 0, out - 0.08], [bv1, bv1, 0, out - 0.08]]) {
              const [va, vb, da, db] = side;
              quad(S(da, va, railY - 0.04), S(db, vb, railY - 0.04), S(db, vb, railY + 0.04), S(da, va, railY + 0.04), TRIM);
            }
          }
          /* the ring's own end wall under the glass keeps no windows */
          let bestDot = -Infinity;
          for (let e = 0; e < b.ring.length; e++) {
            const a0 = b.ring[e], a1 = b.ring[(e + 1) % b.ring.length];
            const mx = (a0[0] + a1[0]) / 2 - B.cx, mz = (a0[1] + a1[1]) / 2 - B.cz;
            const d = (mx * c + mz * s) * sgn;
            if (d > bestDot) { bestDot = d; glazedEdge = e; }
          }
        }
        /* windows hang on the ring's own walls, not the bounding box -- the first
           two attempts floated them across the gaps where the footprint steps back */
        for (let e = 0; e < b.ring.length; e++) {
          const a0 = b.ring[e], a1 = b.ring[(e + 1) % b.ring.length];
          const ex = a1[0] - a0[0], ez = a1[1] - a0[1];
          const el = Math.hypot(ex, ez);
          if (el < 6 || e === glazedEdge) continue;
          const ux = ex / el, uz = ez / el;
          const nx = -uz, nz = ux;                       /* outward for a CCW-ish ring; DoubleSide forgives */
          const nWin = Math.floor((el - 2.4) / 2.15);
          for (const sgn of [1, -1]) for (const row of CLUB_LOOK.windowRows) {
            for (let w2 = 0; w2 < nWin; w2++) {
              const t0 = 1.2 + w2 * 2.15 + 0.35;
              const W = (tt, off, y) => [a0[0] + ux * tt + nx * off * sgn, y, a0[1] + uz * tt + nz * off * sgn];
              quad(W(t0 - 0.55, 0.09, base + row - 0.1), W(t0 + 0.55, 0.09, base + row - 0.1),
                   W(t0 + 0.55, 0.09, base + row + 1.6), W(t0 - 0.55, 0.09, base + row + 1.6), TRIM);
              quad(W(t0 - 0.42, 0.14, base + row), W(t0 + 0.42, 0.14, base + row),
                   W(t0 + 0.42, 0.14, base + row + 1.42), W(t0 - 0.42, 0.14, base + row + 1.42), GLASS);
            }
          }
        }
        /* the roof frame: the same longest-wall block the hip rides in house() */
        let Lb = 0, Ei = 0;
        for (let i2 = 0; i2 < b.ring.length; i2++) {
          const q0 = b.ring[i2], q1 = b.ring[(i2 + 1) % b.ring.length];
          const el2 = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]);
          if (el2 > Lb) { Lb = el2; Ei = i2; }
        }
        const r0 = b.ring[Ei], r1 = b.ring[(Ei + 1) % b.ring.length];
        const rux = (r1[0] - r0[0]) / Lb, ruz = (r1[1] - r0[1]) / Lb;
        let rnx = -ruz, rnz = rux;
        if ((cx - r0[0]) * rnx + (cz - r0[1]) * rnz < 0) { rnx = -rnx; rnz = -rnz; }
        let dmax = 0;
        for (const p of b.ring) dmax = Math.max(dmax, (p[0] - r0[0]) * rnx + (p[1] - r0[1]) * rnz);
        const dep = Math.min(dmax, 14);
        const ridgeY = base + hgt + clampf(dep * 0.24, 1.6, 3.2);
        const RP = u => [r0[0] + rux * u + rnx * dep / 2, r0[1] + ruz * u + rnz * dep / 2];
        /* The two default chimney positions are decorative, not mapped. */
        for (const uC of M.infra.objectPlacement === 'mapped-only' ? [] : [Lb * 0.28, Lb * 0.72]) {
          const e = ridgeY - 0.45, tC = ridgeY + 1.1;
          const cB = RP(uC);
          const corners = [[-0.45, -0.45], [0.45, -0.45], [0.45, 0.45], [-0.45, 0.45]];
          for (let k = 0; k < 4; k++) {
            const [o0, p0] = corners[k], [o1, p1] = corners[(k + 1) % 4];
            quad([cB[0] + o0, e, cB[1] + p0], [cB[0] + o1, e, cB[1] + p1],
                 [cB[0] + o1, tC, cB[1] + p1], [cB[0] + o0, tC, cB[1] + p0], L(0x8a8378));
          }
          quad([cB[0] - 0.45, tC, cB[1] - 0.45], [cB[0] + 0.45, tC, cB[1] - 0.45],
               [cB[0] + 0.45, tC, cB[1] + 0.45], [cB[0] - 0.45, tC, cB[1] + 0.45], ROOFA);
        }
        /* This generic terrace, four stairs and six flagpoles have inferred
           positions. A mapped-only ground keeps its source building silhouette
           and renders additional physical objects only from their own evidence. */
        if (M.infra.objectPlacement !== 'mapped-only') {
          /* the garden front faces the course -- south-west, toward the putting
             green and the 18th, where every ground photograph stands. Picking the
             west-MOST edge instead hung the terrace on the short gable end. */
          let bestE = -1, bestS = -1e9;
          for (let e2 = 0; e2 < b.ring.length; e2++) {
            const a0 = b.ring[e2], a1 = b.ring[(e2 + 1) % b.ring.length];
            const el2 = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]);
            if (el2 < 14) continue;
            const ex2 = (a1[0] - a0[0]) / el2, ez2 = (a1[1] - a0[1]) / el2;
            let nx2 = -ez2, nz2 = ex2;
            const mx2 = (a0[0] + a1[0]) / 2, mz2 = (a0[1] + a1[1]) / 2;
            if ((mx2 - cx) * nx2 + (mz2 - cz) * nz2 < 0) { nx2 = -nx2; nz2 = -nz2; }
            /* the garden front faces EAST here: the 9th and 18th greens and the
               practice ground all lie east of the clubhouse */
            const s2 = nx2;
            if (s2 > bestS) { bestS = s2; bestE = e2; }
          }
          if (bestE >= 0) {
            const a0 = b.ring[bestE], a1 = b.ring[(bestE + 1) % b.ring.length];
            const ex = a1[0] - a0[0], ez = a1[1] - a0[1];
            const el = Math.hypot(ex, ez);
            const ux = ex / el, uz = ez / el;
            let nx = -uz, nz = ux;
            const mx = (a0[0] + a1[0]) / 2, mz = (a0[1] + a1[1]) / 2;
            if ((mx + nx - cx) ** 2 + (mz + nz - cz) ** 2 < (mx - cx) ** 2 + (mz - cz) ** 2) { nx = -nx; nz = -nz; }
            const A = (t, d, y) => [mx + ux * t + nx * d, y, mz + uz * t + nz * d];
            const HW = el / 2 - 1.0, D = 3.4, dk = base + 1.0;
            /* deck slab, front face, end faces */
            quad(A(-HW, 0, dk), A(HW, 0, dk), A(HW, D, dk), A(-HW, D, dk), TRIM);
            quad(A(-HW, D, base - 0.4), A(HW, D, base - 0.4), A(HW, D, dk), A(-HW, D, dk), TRIM);
            quad(A(-HW, 0, base - 0.4), A(-HW, D, base - 0.4), A(-HW, D, dk), A(-HW, 0, dk), TRIM);
            quad(A(HW, D, base - 0.4), A(HW, 0, base - 0.4), A(HW, 0, dk), A(HW, D, dk), TRIM);
            /* railing: a top band on posts */
            quad(A(-HW, D - 0.10, dk + 0.92), A(HW, D - 0.10, dk + 0.92),
                 A(HW, D - 0.10, dk + 1.06), A(-HW, D - 0.10, dk + 1.06), TRIM);
            for (let t = -HW + 0.5; t < HW; t += 1.7)
              quad(A(t - 0.05, D - 0.10, dk), A(t + 0.05, D - 0.10, dk),
                   A(t + 0.05, D - 0.10, dk + 0.95), A(t - 0.05, D - 0.10, dk + 0.95), TRIM);
            /* the broad stair down the middle of the terrace */
            for (let stp = 0; stp < 4; stp++) {
              const y = dk - (stp + 1) * 0.25, d1 = D + (stp + 1) * 0.36;
              quad(A(-2.6, d1 - 0.36, y), A(2.6, d1 - 0.36, y), A(2.6, d1, y), A(-2.6, d1, y), TRIM);
              quad(A(-2.6, d1, y), A(2.6, d1, y), A(2.6, d1, y - 0.25), A(-2.6, d1, y - 0.25), L(0xc9c7bd));
            }
            /* the flag row on the lawn below the terrace */
            for (let k = -2; k <= 2; k++) {
              const fx = mx + ux * k * 7 + nx * 14, fz = mz + uz * k * 7 + nz * 14;
              const fy = terrainH(fx, fz);
              for (const [ox, oz] of [[0.07, 0], [0, 0.07]])
                quad([fx - ox, fy, fz - oz], [fx + ox, fy, fz + oz],
                     [fx + ox * 0.7, fy + 8, fz + oz * 0.7], [fx - ox * 0.7, fy + 8, fz - oz * 0.7], TRIM);
              quad([fx, fy + 6.9, fz], [fx + ux * 1.15, fy + 6.9, fz + uz * 1.15],
                   [fx + ux * 1.15, fy + 7.7, fz + uz * 1.15], [fx, fy + 7.7, fz], TRIM);
            }
            /* the Swedish flag on the ridge */
            const rc = RP(Lb * 0.5);
            for (const [ox, oz] of [[0.06, 0], [0, 0.06]])
              quad([rc[0] - ox, ridgeY, rc[1] - oz], [rc[0] + ox, ridgeY, rc[1] + oz],
                   [rc[0] + ox, ridgeY + 4.6, rc[1] + oz], [rc[0] - ox, ridgeY + 4.6, rc[1] - oz], TRIM);
            quad([rc[0], ridgeY + 3.3, rc[1]], [rc[0] + ux * 1.5, ridgeY + 3.3, rc[1] + uz * 1.5],
                 [rc[0] + ux * 1.5, ridgeY + 4.25, rc[1] + uz * 1.5], [rc[0], ridgeY + 4.25, rc[1]], L(0x2a5fb4));
            quad([rc[0], ridgeY + 3.68, rc[1]], [rc[0] + ux * 1.5, ridgeY + 3.68, rc[1] + uz * 1.5],
                 [rc[0] + ux * 1.5, ridgeY + 3.88, rc[1] + uz * 1.5], [rc[0], ridgeY + 3.88, rc[1]], L(0xd8b93c));
          }
        }
      }
    }
  }

  stats.courtyardDetails = sourceBuildingView ? null : SCENERY?.renderCourtyard?.({
    features:M.scenery.mappedFeatures || [], buildings:M.infra.buildings, terrainH, tri, L });
  if (SCENERY?.architectureStatus) stats.architectureAssets = {
    ...SCENERY.architectureStatus(), sourceView: sourceBuildingView };

  /* Landuse describes a residential area, not individual house footprints.
     Retain this historical filler only for grounds permitting inferred objects;
     mapped buildings and source-derived far-building boxes above/below remain. */
  stats.inferredBuildings = 0;
  for (const q of (M.infra.landuse || [])) {
    if (M.infra.objectPlacement === 'mapped-only' || q.kind !== 'residential') continue;
    const bb = ringBBox(q.ring);
    let real = 0;
    for (const b of M.infra.buildings) {
      const [cx, cz] = centroidOf(b.ring);
      if (cx > bb.x0 && cx < bb.x1 && cz > bb.z0 && cz < bb.z1 && polygonSignedDistance(cx, cz, q, ringSD) < 0) real++;
    }
    if (real > 2) continue;                       /* OSM already furnished this one */
    for (let z = bb.z0; z < bb.z1; z += 32) for (let x = bb.x0; x < bb.x1; x += 32) {
      const i = Math.floor(x / 32), j = Math.floor(z / 32);
      if (LOWQ && hash2(i + 3, j + 9) < 0.4) continue;
      const px = x + (hash2(i, j) - 0.5) * 22, pz = z + (hash2(i + 91, j + 17) - 0.5) * 22;
      if (polygonSignedDistance(px, pz, q, ringSD) > -9) continue;
      if (hash2(i + 31, j + 5) > 0.62) continue;
      let road = null, rd = 26;
      for (const p of PI.at(px, pz)) {
        const d = distToLine(px, pz, p.line);
        if (d < rd) { rd = d; road = p; }
      }
      if (rd < 8) continue;                       /* on the street itself */
      const h0 = terrainH(px, pz);
      let wetB = false;
      for (const w of WI.at(px, pz)) if (!w.stream && (ringSD(px, pz, w.ring) < 4 || h0 < w.level + 0.5)) wetB = true;
      if (wetB) continue;
      let yaw = hash2(i + 13, j + 7) * TAU;
      if (road) {
        let bi = 0, bd = 1e9;
        for (let k = 0; k < road.line.length - 1; k++) {
          const d = distToLine(px, pz, [road.line[k], road.line[k + 1]]);
          if (d < bd) { bd = d; bi = k; }
        }
        yaw = Math.atan2(road.line[bi + 1][1] - road.line[bi][1], road.line[bi + 1][0] - road.line[bi][0]);
      }
      const hw = 4.6 + hash2(i + 1, j + 2) * 1.6, hd = 3.4 + hash2(i + 4, j + 8) * 0.9;
      const cs = Math.cos(yaw), sn = Math.sin(yaw);
      const ring = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]
        .map(([u, v]) => [px + u * cs - v * sn, pz + u * sn + v * cs]);
      if (houseKit && !q.surr && houseKitInner(px, pz)) kitHouse(ring, { wall: wallOf(px, pz, 'house', null), roof: roofOf(px, pz), inferred: true });
      else house(ring, 3.0, wallOf(px, pz, 'house', null), roofOf(px, pz));
      stats.inferredBuildings++;
      const qq = { ring, bb: ringBBox(ring) };
      II.add(qq, qq.bb, 10);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
  g.computeVertexNormals();
  const buildingMaterial = new THREE.MeshStandardNodeMaterial({
    vertexColors: true, roughness: 0.82, metalness: 0, flatShading: true, side: THREE.DoubleSide });
  /* the wall's foot: every vertex knows the ground under it (engine/building-paint.mjs) */
  if (WALL_BASE_ON) {
    const started = performance.now();
    stats.buildingPaint.batchVertices = stampGround(g, groundCache(terrainH));
    stats.buildingPaint.stampMs += performance.now() - started;
    buildingMaterial.colorNode = wallFootColour(BUILDING_PAINT.foot.batch);
  }
  if (!LOWQ) applyBuildingSurface(buildingMaterial, DETAIL);
  /* winter's snow on the roofs, over the batch's vertex colours, which it takes in itself (engine/building-paint.mjs) */
  if (SNOW_ON) {
    buildingMaterial.colorNode = roofSnowColour(buildingMaterial.colorNode ?? materialColor, { vertexColours: true });
    buildingMaterial.vertexColors = false;
  }
  const m = new THREE.Mesh(g, buildingMaterial);
  m.castShadow = true; m.receiveShadow = true;
  scene.add(m);
  stats.draws++; stats.tris += V.length / 9;
  stats.buildingPaint.batchTriangles = V.length / 9;
  /* the kit's parts on the walls: one instanced draw per part and colour channel */
  if (houseKit && houseKitParts.length) {
    const { group, report } = buildHouseKitMeshes(houseKit, houseKitParts, { wallFoot: WALL_BASE_ON, snow: SNOW_ON });
    scene.add(group);
    Object.assign(stats.houseKit, { parts: report.parts, instances: report.instances, partTriangles: report.triangles, draws: report.draws });
    stats.draws += report.draws; stats.tris += report.triangles;
  }

  /* the distant town: each far building is its oriented box, roof-grey on top,
     read through a kilometre of haze */
  /* ... and the record's town beyond the extract: kind 0 a house, 1 industrial,
     2 a block (apartments, commercial, public), a seventh number where OSM
     tagged a height or a storey count, and the big or named footprints kept
     as footprints -- the arena, the churches, the hospital, the halls -- since
     a town is recognised by exactly those. */
  const FB = (M.infra.farB || []).concat(SURR ? SURR.buildings.filter(b => inFarRing(b[0], b[1])) : []);
  if (SURR) SURR_STATS.buildings = FB.length - (M.infra.farB || []).length;
  if (FB.length) {
    const V2 = [], K2 = [];
    const tri2 = (a, b, c, col) => { V2.push(...a, ...b, ...c); K2.push(...col, ...col, ...col); };
    const q2 = (a, b, c, d, col) => { tri2(a, b, c, col); tri2(a, c, d, col); };
    const BLOCKA = L(0xc9c2b4), BLOCKB = L(0xb8a58e), BLOCKC = L(0xd8d3c6), CHURCH = L(0xe6e4dc), SPIRE = L(0x3a3d40);
    for (const box of FB) {
      if (SCENERY?.isReplacedLandmarkBox?.(box, landmarkArchitecture?.replacedLandmarkIds)) continue;
      const [cx, cz, hw, hd, ang, ind, hTag] = box;
      const h = hTag > 0 ? hTag : ind === 1 ? 6.2 : ind === 2 ? 9.5 : 4.4;
      const base = demH(cx, cz) - 1.2;
      const c = Math.cos(ang), s = Math.sin(ang);
      const P = (u, v, y) => [cx + u * c - v * s, y, cz + u * s + v * c];
      const k = hash2(Math.round(cx / 3), Math.round(cz / 3));
      const wall = ind === 1 ? IND : ind === 2 ? (k < 0.4 ? BLOCKA : k < 0.7 ? BLOCKB : BLOCKC)
        : k < 0.5 ? L(0x86463c) : k < 0.8 ? L(0xb5ac93) : L(0x8f8c82);
      const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
      for (let i = 0; i < 4; i++) {
        const [u0, v0] = corners[i], [u1, v1] = corners[(i + 1) % 4];
        q2(P(u0, v0, base), P(u1, v1, base), P(u1, v1, base + h), P(u0, v0, base + h), wall);
      }
      q2(P(-hw, -hd, base + h), P(hw, -hd, base + h), P(hw, hd, base + h), P(-hw, hd, base + h), ROOFA);
    }
    if (SURR) for (const b of SURR.landmarks) {
      if (landmarkArchitecture?.replacedLandmarkIds.has(b.id)) continue;
      const cc = centroidOf(b.ring);
      if (!inFarRing(cc[0], cc[1]) || b.ring.length < 3) continue;
      const faces = triangulate(b.ring);
      if (!faces.length) continue;
      const base = demH(cc[0], cc[1]) - 1.0, top = base + b.h;
      const church = b.kind === 'church';
      const wall = church ? CHURCH : b.kind === 'stadium' || b.sport ? L(0xb9bdc0) : b.kind === 'industrial' || b.kind === 'warehouse' ? IND : L(0xc4bdae);
      for (let i = 0; i < b.ring.length; i++) {
        const a = b.ring[i], d = b.ring[(i + 1) % b.ring.length];
        q2([a[0], base, a[1]], [d[0], base, d[1]], [d[0], top, d[1]], [a[0], top, a[1]], wall);
      }
      for (const [i, j, k2] of faces) tri2([b.ring[i][0], top, b.ring[i][1]], [b.ring[k2][0], top, b.ring[k2][1]], [b.ring[j][0], top, b.ring[j][1]], church ? SPIRE : ROOFA);
      /* a church carries its tower and spire: the one silhouette a townscape is read by */
      if (church) {
        const sh = b.h * 1.4, sp = b.h * 1.2, r0 = 3.2;
        for (const [ox, oz] of [[r0, 0], [0, r0]]) {
          q2([cc[0] - ox, top, cc[1] - oz], [cc[0] + ox, top, cc[1] + oz], [cc[0] + ox, top + sh, cc[1] + oz], [cc[0] - ox, top + sh, cc[1] - oz], CHURCH);
          tri2([cc[0] - ox, top + sh, cc[1] - oz], [cc[0] + ox, top + sh, cc[1] + oz], [cc[0], top + sh + sp, cc[1]], SPIRE);
        }
      }
      SURR_STATS.landmarks++;
    }
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.Float32BufferAttribute(V2, 3));
    g2.setAttribute('color', new THREE.Float32BufferAttribute(K2, 3));
    g2.computeVertexNormals();
    const m2 = new THREE.Mesh(g2, new THREE.MeshStandardNodeMaterial({
      vertexColors: true, roughness: 0.9, metalness: 0, flatShading: true, side: THREE.DoubleSide }));
    scene.add(m2);
    stats.draws++; stats.tris += V2.length / 9;
  }
}

/* --------------------------------------------------- club furniture and landmarks
   This cape's props: the target flags out on the driving range, the fishing
   village's white chapel of 1649 on its surveyed OSM footprint, and the boats
   along the marina piers -- the things a person standing on this course actually
   sees. The High Coast horizon itself (Mjältön, the Ulvö islands, Högbonden's
   island) needs no modelling: it is real terrain in the vista heightfield. */
/* the painted props (engine/golf-cart-prop.mjs); ?props=0 is the before, the boxes */
const PROPS_ON = new URLSearchParams(location.search).get('props') !== '0';
const CART_ROWS = [M.scenery?.cartPark, ...(M.scenery?.cartParks || [])].filter(row => row?.line?.length >= 2);
const GOLF_CART_LOADING = PROPS_ON && CART_ROWS.length
  ? loadGolfCart({ baseUrl: import.meta.env.BASE_URL }).catch(error => { console.warn('golf cart:', error.message); return null; })
  : Promise.resolve(null);
/* Swans on the lakes (engine/swans.mjs, the swan built in Blender): a pair or
   more on each lake of open water near the course, sometimes with a grey
   cygnet, gliding a slow loop well inside the shore and over open water; two
   instanced draws for them all. Held still under reduced motion, pinned under
   det=1. ?swans=0 is the before. */
{
  const on = new URLSearchParams(location.search).get('swans') !== '0';
  const bodies = on ? M.water.filter(w => !w.stream && !w.isSea && w.ring?.length >= 3 && Number.isFinite(w.level))
    .map(w => ({ id: w.id, ring: w.ring, level: drawnWaterLevel(w) })) : [];
  const plan = bodies.length ? planSwans(bodies, { ground: terrainH, focus: playB }) : [];
  const parts = plan.length ? await loadPaintedProp({ asset: SWAN_ASSET, baseUrl: import.meta.env.BASE_URL })
    .catch(error => { console.warn('swan:', error.message); return null; }) : null;
  if (parts) {
    swans = createSwans(parts, plan, { deterministic: DET });
    /* the swans move by their instance matrices: three's own object velocity is right for them (temporal AA) */
    if (TEMPORAL_AA) for (const mesh of swans.group.children) mesh.material.mrtNode = mrt({ velocity });
    scene.add(swans.group);
    /* a frozen lake has no swans (applyWinter) */
    WINTER.water.push(swans.group); swans.group.visible = !WINTER.snow;
  }
}
/* Herons in the shallows (engine/herons.mjs, the heron built in Blender): one to a
   pond near the course, at most four, standing where the water is 6-32 cm deep by
   the bank and facing out over it; static instanced furniture with its shadows.
   ?herons=0 is the before. */
let heronCount = 0;
/* Mist on the lakes (engine/lake-mist.mjs): the lakes' own water sheets near the course,
   merged, drawn as three thin drifting layers after the water in the lights that
   have them (dawn most). ?lakemist=0 is the before. */
if (new URLSearchParams(location.search).get('lakemist') !== '0') {
  const sheets = WATER_MESHES.filter(m => m.userData.water && !m.userData.water.isSea && !m.userData.water.stream)
    .map(m => ({ geometry: m.geometry, y: m.position.y }));
  const geometry = sheets.length ? mergeLakeSheets(sheets, playB) : null;
  if (geometry) {
    lakeMist = createLakeMist({ geometry, detail: DETAIL, deterministic: DET });
    lakeMist.setPreset(presetName, { haze: fog.color.getHex(), sun: preset.sun, sunDirection: preset.dir });
    scene.add(lakeMist.group);
  }
}
if (new URLSearchParams(location.search).get('herons') !== '0') {
  const bodies = M.water.filter(w => !w.stream && !w.isSea && w.ring?.length >= 3 && Number.isFinite(w.level))
    .map(w => ({ id: w.id, ring: w.ring, level: drawnWaterLevel(w) }));
  const plan = bodies.length ? planHerons(bodies, { ground: terrainH, focus: playB }) : [];
  const parts = plan.length ? await loadPaintedProp({ asset: HERON_ASSET, baseUrl: import.meta.env.BASE_URL })
    .catch(error => { console.warn('heron:', error.message); return null; }) : null;
  if (parts) {
    const up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), white = new THREE.Color(0.95, 0.95, 0.95);
    const items = plan.map(h => ({ colour: white,
      matrix: new THREE.Matrix4().compose(new THREE.Vector3(h.x, h.y, h.z), new THREE.Quaternion().setFromAxisAngle(up, h.yaw), one) }));
    const herons = placePaintedProp(parts, items, { name: 'herons', tag: 'herons', roughness: 0.8 });
    scene.add(herons);
    WINTER.water.push(herons); herons.visible = !WINTER.snow;
    heronCount = items.length;
  }
}
/* Water lilies (engine/water-lilies.mjs): rafts of notched pads, a few white
   flowers among them, in the sheltered shallows of the ponds and small lakes
   near the course (1.5-8 m out, 0.25-2.2 m deep), planned from the water
   outlines and the ground under the water; two instanced draws. ?lilies=0 is
   the before. */
let waterLilies = null;
if (new URLSearchParams(location.search).get('lilies') !== '0') {
  const bodies = M.water.filter(w => !w.stream && !w.isSea && w.ring?.length >= 3 && Number.isFinite(w.level))
    .map(w => ({ id: w.id, ring: w.ring, level: drawnWaterLevel(w) }));
  const plan = planWaterLilies(bodies, { ground: terrainH, focus: playB });
  if (plan.length) {
    waterLilies = createWaterLilies(plan);
    scene.add(waterLilies.group);
    WINTER.water.push(waterLilies.group); waterLilies.group.visible = !WINTER.snow;
  }
}
{
  const V = [], K = [];
  const tri = (a, b, c, col) => { V.push(...a, ...b, ...c); K.push(...col, ...col, ...col); };
  const quad = (a, b, c, d, col) => { tri(a, b, c, col); tri(a, c, d, col); };
  const WHITE = L(0xe8eae8), YEL = L(0xd8bc42), GREY = L(0x9a9fa3), DARKR = L(0x3c3f42);
  const avLights = [];
  const pole = (x, y0, z, h2, r, col) => {
    for (const [ox, oz] of [[r, 0], [0, r]])
      quad([x - ox, y0, z - oz], [x + ox, y0, z + oz], [x + ox * 0.6, y0 + h2, z + oz * 0.6], [x - ox * 0.6, y0 + h2, z - oz * 0.6], col);
  };
  /* The range's target flags, out in the landing field where a range actually
     keeps them. The satellite puts the tee shelter (an OSM hut, drawn with the
     buildings) at the field's NORTH end with the field falling away south of it,
     so the targets march away from the hut down the slope, staggered off the
     centre line at real ball-drop distances. The old version strung ten tall
     poles along the field's edge, which read as a fence across the tee line. */
  const rng = (M.scenery.range || [])[0];
  if (M.infra.objectPlacement !== 'mapped-only' && rng &&
      !(M.scenery.mappedFeatures || []).some(f => f.kind === 'range_target_surface')) {
    /* the tee bays stand on the field's WEST edge and the balls fly east */
    /* The tee end is the end of the field you walk to from the clubhouse. Deriving it
       beats writing it down: five of these six pages carried Norrfallsvikens hut
       coordinate, and a range traced anywhere else put its flags in another field. */
    const hut = (() => {
      /* a course that has MEASURED its tee line says so, and is believed —
         Ribbingsfors's bays are a 369 m2 laser-flat bench at the field's south
         end, which is the far end from its clubhouse */
      if (M.scenery.rangeTee) return M.scenery.rangeTee;
      const B = M.infra.buildings || [];
      const cb = B.find(q => q.amenity === 'clubhouse')
              || B.find(q => q.name && /golfklubb|klubbhus/i.test(q.name));
      if (!cb) return [-359, 229];
      const ref = centroidOf(cb.ring), rcen = centroidOf(rng);
      let best = rng[0], bd = Infinity;
      for (const p of rng) { const d = hyp(p, ref); if (d < bd) { bd = d; best = p; } }
      /* just inside the rim, so the first flag is not standing on the boundary */
      return [best[0] + (rcen[0] - best[0]) * 0.12, best[1] + (rcen[1] - best[1]) * 0.12];
    })();
    const c0 = centroidOf(rng);
    let dx = c0[0] - hut[0], dz = c0[1] - hut[1];
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const rx = -dz, rz = dx;
    const FCOL = [YEL, L(0xc9502e), WHITE];
    for (let k = 0; k < 6; k++) {
      const dist = 60 + k * 29;
      const lat = Math.sin(k * 2.4) * (14 + k * 3.5);
      let fx = hut[0] + dx * dist + rx * lat, fz = hut[1] + dz * dist + rz * lat;
      if (ringSD(fx, fz, rng) > -6) { fx = hut[0] + dx * dist; fz = hut[1] + dz * dist; }
      if (ringSD(fx, fz, rng) > -6) continue;
      const fy = terrainH(fx, fz);
      pole(fx, fy, fz, 3.2, 0.06, WHITE);
      stats.inferredRangeTargets = (stats.inferredRangeTargets || 0) + 1;
      const col = FCOL[k % 3];
      quad([fx, fy + 2.5, fz], [fx + rx * 1.1, fy + 2.5, fz + rz * 1.1],
           [fx + rx * 1.1, fy + 3.1, fz + rz * 1.1], [fx, fy + 3.1, fz], col);
    }
  }
  /* The tee line, where a course has traced one: a mat every bay pitch along
     the line with a divider between bays, a low kerb behind, and the safety
     net on its poles along the sides the trace names. The net is its own
     mesh because it is see-through; everything else joins the batch. */
  const RF = M.scenery.rangeFacilities;
  for (const { c, height } of RF?.poles ?? []) {
    const ground = terrainH(...c);
    for (const { corners } of rangePoleFaces(c, height)) {
      quad(...corners.map(([x, up, z]) => [x, ground + up, z]), L(RANGE_POLE_COLOUR));
    }
  }
  for (const target of M.scenery.mappedFeatures ?? []) {
    if (!target.practiceFlag) continue;
    const c = target.practiceFlag.c, ground = terrainH(...c);
    for (const { corners, colour } of practiceFlagFaces(c)) {
      const vertices = corners.map(([x, up, z]) => [x, ground + up, z]);
      if (vertices.length === 3) tri(...vertices, L(colour));
      else quad(...vertices, L(colour));
    }
  }
  stats.rangeFacilities = RF ? { bays: (RF.bays || []).length, poles: (RF.poles || []).length, nets: (RF.nets || []).length,
    netHeight: RF.netHeight ?? null, netPostPitch: RF.netPostPitch ?? null } : null;
  const authoredMats = RF?.authoredPart && facilityArchitecture?.report.status === 'loaded' &&
    facilityArchitecture.report.facilities?.some(f => f.id === RF.authoredPart);
  stats.authoredRangeFacilities = !!((SCENERY?.replacesRangeFacilities && facilityArchitecture?.report.status === 'loaded') || authoredMats);
  if (photographedMats && !stats.authoredRangeFacilities) {
    const colours = { paving: C.hard.map(v => v * 1.18), mat: L(0x2c5a2b), edge: L(0x323535) };
    for (const { surface, corners } of matLineFaces(photographedMats, terrainH)) {
      if (corners.length === 3) tri(...corners, colours[surface]);
      else quad(...corners, colours[surface]);
    }
  }
  if (RF?.bays?.length >= 2 && !stats.authoredRangeFacilities && (!photographedMats || RF.dividers !== false)) {
    const MAT = L(0x2c5a2b), DIV = L(0xe8e6df), DIVCAP = L(0x2f6f3a), KERB = L(0x8d8a82), STEEL = L(0x4a4d50);
    const STRIP = C.hard.map(v => v * 1.18);
    const pitch = RF.bayPitch || 3;
    const measured = RF.placement === 'mat-centres';
    const TL = measured ? RF.bays : resamp(RF.bays, pitch).P;
    const fieldC = centroidOf(rng || RF.bays);
    /* The tee line is one prepared strip -- pale hardstanding four metres
       deep along the whole line, a kerb at its back -- and the mats and
       dividers stand on it. Drawn as a strip rather than per mat, so it
       reads as a tee line from the clubhouse and not as a row of specks. */
    const side = i => {
      const p = TL[i], q = TL[Math.min(TL.length - 1, i + 1)], o = TL[Math.max(0, i - 1)];
      let ux = q[0] - o[0], uz = q[1] - o[1]; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
      let nx = -uz, nz = ux;                                  /* towards the field */
      if ((fieldC[0] - p[0]) * nx + (fieldC[1] - p[1]) * nz < 0) { nx = -nx; nz = -nz; }
      return { p, ux, uz, nx, nz, y: terrainH(p[0], p[1]) + 0.05 };
    };
    for (let i = 0; !photographedMats && i < TL.length - 1; i++) {
      const a = side(i), b = side(i + 1);
      const A = (bb, yy) => [a.p[0] + a.nx * bb, yy ?? a.y, a.p[1] + a.nz * bb];
      const Bq = (bb, yy) => [b.p[0] + b.nx * bb, yy ?? b.y, b.p[1] + b.nz * bb];
      quad(A(-1.6), Bq(-1.6), Bq(2.4), A(2.4), STRIP);
      /* the kerb at the back of the strip */
      quad(A(-1.6, a.y), Bq(-1.6, b.y), Bq(-1.6, b.y + 0.2), A(-1.6, a.y + 0.2), KERB);
      quad(A(-1.8, a.y + 0.2), Bq(-1.8, b.y + 0.2), Bq(-1.6, b.y + 0.2), A(-1.6, a.y + 0.2), KERB);
    }
    for (let i = 0; i < TL.length; i++) {
      const { p, ux, uz, nx, nz, y } = side(i);
      const M4 = (a, bb, yy) => [p[0] + ux * a + nx * bb, yy ?? y + 0.03, p[1] + uz * a + nz * bb];
      if (!photographedMats && (measured || i < TL.length - 1)) {
        /* the mat, and a white tee-marker line at its front edge */
        const back = measured ? -0.9 : -0.1, front = back + 1.8;
        quad(M4(-0.9, back), M4(0.9, back), M4(0.9, front), M4(-0.9, front), MAT);
        if (!measured) quad(M4(-0.9, front), M4(0.9, front), M4(0.9, 1.85), M4(-0.9, 1.85), DIV);
      }
      /* the divider on the bay boundary: a white panel standing across the
         line with a green cap, 1.1 m tall and a metre and a half deep */
      const D = (bb, yy) => [p[0] + ux * (-pitch / 2 + 0.02) + nx * bb, yy, p[1] + uz * (-pitch / 2 + 0.02) + nz * bb];
      if (i > 0 && RF.dividers !== false) {
        quad(D(-0.4, y), D(1.3, y), D(1.3, y + 1.05), D(-0.4, y + 1.05), DIV);
        quad(D(1.3, y), D(-0.4, y), D(-0.4, y + 1.05), D(1.3, y + 1.05), DIV);
        quad(D(-0.4, y + 1.05), D(1.3, y + 1.05), D(1.3, y + 1.15), D(-0.4, y + 1.15), DIVCAP);
        quad(D(1.3, y + 1.05), D(-0.4, y + 1.05), D(-0.4, y + 1.15), D(1.3, y + 1.15), DIVCAP);
      }
    }
  }
  /* The ball-stop net is drawn whether or not the course also has a mapped BAY
     LINE, because a range can have one without the other. Tortuna's tee line is
     a row of separate mats on grass with no continuous strip to trace, while
     its net stands at the field's far boundary regardless. Measured: only
     Puttom carries nets at all, and it has bays too, so this is inert there;
     a course with no nets draws nothing here. */
  if (RF && !stats.authoredRangeFacilities) {
    const STEEL = L(0x4a4d50);
    for (const net of (RF.nets || [])) {
      const H = RF.netHeight || 10;
      /* Post pitch is a measurement where a course has one -- Tortuna's ten
         posts were read off their own shadows -- and 12 m is the inherited
         default for a net that is traced only as a line. */
      const { P: NP } = resamp(net, RF.netPostPitch || 12);
      const pos = [], idx = [];
      for (let i = 0; i < NP.length; i++) {
        const p = NP[i], y0 = terrainH(p[0], p[1]);
        pole(p[0], y0 - 0.4, p[1], H + 0.4, 0.14, STEEL);
        pos.push(p[0], y0 + 0.15, p[1], p[0], y0 + H, p[1]);
        if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const netMat = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0x1d2622), transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false });
      const m = new THREE.Mesh(g, netMat);
      m.userData.tag = 'range-net';
      scene.add(m);
      stats.draws++;
      stats.rangeNets = (stats.rangeNets || 0) + 1;
    }
  }
  /* The cart fleet, in a row on the gravel where the course puts it: a body,
     a roof on four posts, and a windscreen -- the shape a golf cart is from
     twenty metres. White with a blue one, like the club's own photograph; a fleet
     the photo shows all white says so (`fleet: 'white'`), and a course may keep
     several rows (`cartParks`). */
  const CARTS = [];            /* every row's modelled carts, drawn together */
  stats.carts = 0;
  for (const CP of CART_ROWS) {
    const [a, b] = [CP.line[0], CP.line[CP.line.length - 1]];
    const n = Math.max(1, CP.count || 6);
    let ux = b[0] - a[0], uz = b[1] - a[1]; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
    const nx = -uz, nz = ux;
    const box = (cx, y0, cz, w, h, d, col) => {
      /* w across the row (u), d along the cart (n) */
      const C = (du, dn, y) => [cx + ux * du + nx * dn, y, cz + uz * du + nz * dn];
      const hw = w / 2, hd = d / 2;
      quad(C(-hw, -hd, y0), C(hw, -hd, y0), C(hw, -hd, y0 + h), C(-hw, -hd, y0 + h), col);
      quad(C(hw, hd, y0), C(-hw, hd, y0), C(-hw, hd, y0 + h), C(hw, hd, y0 + h), col);
      quad(C(hw, -hd, y0), C(hw, hd, y0), C(hw, hd, y0 + h), C(hw, -hd, y0 + h), col);
      quad(C(-hw, hd, y0), C(-hw, -hd, y0), C(-hw, -hd, y0 + h), C(-hw, hd, y0 + h), col);
      quad(C(-hw, -hd, y0 + h), C(hw, -hd, y0 + h), C(hw, hd, y0 + h), C(-hw, hd, y0 + h), col);
    };
    /* the modelled cart (engine/golf-cart-prop.mjs, built in Blender), two
       instanced draws for the park; the boxes below if it did not load or
       ?props=0 asks for the before */
    const cartParts = await GOLF_CART_LOADING;
    if (cartParts) {
      for (let k = 0; k < n; k++) {
        const t = n === 1 ? 0.5 : k / (n - 1);
        const cx = a[0] + (b[0] - a[0]) * t, cz = a[1] + (b[1] - a[1]) * t;
        CARTS.push({ x: cx, y: terrainH(cx, cz), z: cz, ax: nx, az: nz,
          colour: new THREE.Color().setRGB(...(k === n - 1 && CP.fleet !== 'white' ? L(0x2f5fa8) : L(0xe9e9e6))) });
      }
    }
    for (let k = 0; k < (cartParts ? 0 : n); k++) {
      const t = n === 1 ? 0.5 : k / (n - 1);
      const cx = a[0] + (b[0] - a[0]) * t, cz = a[1] + (b[1] - a[1]) * t;
      const y = terrainH(cx, cz);
      const body = k === n - 1 && CP.fleet !== 'white' ? L(0x2f5fa8) : L(0xe9e9e6);
      box(cx, y + 0.28, cz, 1.2, 0.55, 2.3, body);
      box(cx, y + 0.28, cz, 1.25, 0.35, 0.9, L(0x1a1a1a));           /* the seat block */
      quad([cx + ux * -0.62 + nx * -0.9, y + 0.83, cz + uz * -0.62 + nz * -0.9], [cx + ux * 0.62 + nx * -0.9, y + 0.83, cz + uz * 0.62 + nz * -0.9],
           [cx + ux * 0.62 + nx * -0.9, y + 1.75, cz + uz * 0.62 + nz * -0.9], [cx + ux * -0.62 + nx * -0.9, y + 1.75, cz + uz * -0.62 + nz * -0.9], L(0x9fb3c2));
      for (const [du, dn] of [[-0.58, -1.05], [0.58, -1.05], [-0.58, 1.0], [0.58, 1.0]])
        pole(cx + ux * du + nx * dn, y + 0.8, cz + uz * du + nz * dn, 1.0, 0.03, L(0x2a2a2a));
      box(cx, y + 1.8, cz, 1.3, 0.06, 2.35, L(0xf2f2ef));
      for (const dn of [-0.85, 0.85]) for (const du of [-0.55, 0.55])
        box(cx + ux * du + nx * dn, y + 0.02, cz + uz * du + nz * dn, 0.2, 0.45, 0.45, L(0x1a1a1a));
    }
    stats.carts += n;
  }
  if (CARTS.length) {
    scene.add(placeGolfCarts(await GOLF_CART_LOADING, CARTS));
    stats.draws += 2;
  }
  /* Motorhomes on a lot that says so (the ställplats west of Puttom's
     clubhouse): white boxes with a dark cab and a window band, nose to the
     lot's long axis, every second bay taken. */
  {
    let vans = 0;
    /* the modelled motorhome (engine/golf-cart-prop.mjs, built in Blender); the boxes with ?props=0 or on a failure */
    const hasVanLot = PROPS_ON && (M.infra.parking || []).some(p => p.vehicles === 'motorhome');
    const vanParts = hasVanLot ? await loadPaintedProp({ asset: MOTORHOME_ASSET, baseUrl: import.meta.env.BASE_URL })
      .catch(error => { console.warn('motorhome:', error.message); return null; }) : null;
    const vanItems = [];
    for (const p of (M.infra.parking || [])) {
      if (p.vehicles !== 'motorhome' || !p.ring || p.ring.length < 3) continue;
      const B = obb2(p.ring);
      if (!B || B.hw < 4) continue;
      const c = Math.cos(B.ang), s = Math.sin(B.ang);
      /* bays run across the long axis, two rows when the lot is deep enough */
      const rows = B.hd > 8 ? [-(B.hd - 4.2), B.hd - 4.2] : [0];
      const box = (cx, cz, du, dn, w, h, d, y0, col) => {
        const ux = c, uz = s, nx = -s, nz = c;
        const X = (a, b, y) => [cx + ux * a + nx * b, y, cz + uz * a + nz * b];
        const hw = w / 2, hd = d / 2;
        quad(X(du - hw, dn - hd, y0), X(du + hw, dn - hd, y0), X(du + hw, dn - hd, y0 + h), X(du - hw, dn - hd, y0 + h), col);
        quad(X(du + hw, dn + hd, y0), X(du - hw, dn + hd, y0), X(du - hw, dn + hd, y0 + h), X(du + hw, dn + hd, y0 + h), col);
        quad(X(du + hw, dn - hd, y0), X(du + hw, dn + hd, y0), X(du + hw, dn + hd, y0 + h), X(du + hw, dn - hd, y0 + h), col);
        quad(X(du - hw, dn + hd, y0), X(du - hw, dn - hd, y0), X(du - hw, dn - hd, y0 + h), X(du - hw, dn + hd, y0 + h), col);
        quad(X(du - hw, dn - hd, y0 + h), X(du + hw, dn - hd, y0 + h), X(du + hw, dn + hd, y0 + h), X(du - hw, dn + hd, y0 + h), col);
      };
      for (const v of rows) {
        for (let u = -B.hw + 2.2; u <= B.hw - 2.2; u += 3.6) {
          const x = B.cx + u * c - v * s, z = B.cz + u * s + v * c;
          if (ringSD(x, z, p.ring) > -1.6) continue;
          if (hash2(Math.round(x * 2), Math.round(z * 2)) > 0.62) continue;
          const y = terrainH(x, z);
          const facing = v >= 0 ? 1 : -1;
          if (vanParts) {
            /* the modelled van, nose along the bay's facing (the lot's n axis) */
            const fx = -s * facing, fz = c * facing;
            vanItems.push({ colour: new THREE.Color().setRGB(...L(hash2(Math.round(x), Math.round(z)) > 0.7 ? 0xece4d2 : 0xf1f0ea)),
              matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
                new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(fx, fz)), new THREE.Vector3(1, 1, 1)) });
            vans++;
            continue;
          }
          box(x, z, 0, 0, 2.3, 2.7, 6.8, y + 0.35, L(0xf1f0ea));
          box(x, z, 0, facing * 2.9, 2.2, 1.7, 1.2, y + 0.4, L(0x3a3d42));       /* the cab */
          box(x, z, 0, -facing * 0.6, 2.36, 0.55, 4.6, y + 1.55, L(0x2a2f36));   /* the window band */
          for (const du of [-0.85, 0.85]) for (const dn of [-2.3, 2.1])
            box(x, z, du, dn, 0.28, 0.5, 0.7, y + 0.02, L(0x1a1a1a));
          vans++;
        }
      }
    }
    if (vanItems.length) {
      scene.add(placePaintedProp(vanParts, vanItems, { name: 'motorhomes', tag: 'motorhomes', roughness: 0.55, bodyRoughness: 0.4, bodyMetalness: 0.1 }));
      stats.draws += 2;
    }
    stats.motorhomes = vans;
  }
  /* Legacy inferred crossings remain for grounds without a reviewed bridge
     inventory. A mapped-only ground renders only its confirmed deck footprints. */
  if (M.infra.bridgePlacement !== 'mapped-only') {
    const PLANK = L(0x8a7455), BEAM = L(0x5a4633);
    let bridges = 0;
    const cross = (p, q, a, b) => {
      const d = (q[0] - p[0]) * (b[1] - a[1]) - (q[1] - p[1]) * (b[0] - a[0]);
      if (Math.abs(d) < 1e-9) return null;
      const t = ((a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0])) / d;
      const u = ((a[0] - p[0]) * (q[1] - p[1]) - (a[1] - p[1]) * (q[0] - p[0])) / d;
      return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
    };
    for (const pth of (M.infra.paths || []).concat(M.infra.tracks || [])) {
      const L2 = pth.line;
      if (!L2 || L2.length < 2) continue;
      const w = pth.kind === 'path' ? 1.5 : 1.9;
      for (let i = 0; i < L2.length - 1; i++) {
        const p = L2[i], q = L2[i + 1];
        const hits = [];
        for (const wq of WI.at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) {
          const segs = wq.stream ? wq.line : wq.ring;
          if (!segs) continue;
          const m = wq.stream ? segs.length - 1 : segs.length;
          for (let j = 0; j < m; j++) {
            const t = cross(p, q, segs[j], segs[(j + 1) % segs.length]);
            if (t !== null) hits.push({ t, level: wq.stream ? null : wq.level });
          }
        }
        if (!hits.length) continue;
        hits.sort((x, y) => x.t - y.t);
        const t0 = Math.max(0, hits[0].t - 1.2 / hyp(p, q)), t1 = Math.min(1, hits[hits.length - 1].t + 1.2 / hyp(p, q));
        const A = [p[0] + (q[0] - p[0]) * t0, p[1] + (q[1] - p[1]) * t0], Bp = [p[0] + (q[0] - p[0]) * t1, p[1] + (q[1] - p[1]) * t1];
        const level = hits.find(h => h.level !== null)?.level;
        const yA = terrainH(A[0], A[1]), yB = terrainH(Bp[0], Bp[1]);
        const deck = Math.max(level !== undefined ? level + 0.45 : -1e9, Math.max(yA, yB) + 0.08);
        let ux = Bp[0] - A[0], uz = Bp[1] - A[1]; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
        const nx = -uz, nz = ux, hw = w / 2 + 0.4;
        const D = (s2, side, y) => [A[0] + ux * s2 + nx * side, y, A[1] + uz * s2 + nz * side];
        quad(D(0, -hw, deck), D(ul, -hw, deck), D(ul, hw, deck), D(0, hw, deck), PLANK);
        quad(D(0, hw, deck - 0.22), D(ul, hw, deck - 0.22), D(ul, hw, deck), D(0, hw, deck), BEAM);
        quad(D(ul, -hw, deck - 0.22), D(0, -hw, deck - 0.22), D(0, -hw, deck), D(ul, -hw, deck), BEAM);
        for (const side of [-hw + 0.06, hw - 0.06]) {
          for (let s2 = 0; s2 <= ul + 0.01; s2 += Math.max(1.2, ul / Math.max(1, Math.round(ul / 1.6)))) {
            const pp = D(Math.min(s2, ul), side, deck);
            pole(pp[0], deck, pp[2], 0.95, 0.04, BEAM);
          }
          quad(D(0, side, deck + 0.9), D(ul, side, deck + 0.9), D(ul, side, deck + 0.98), D(0, side, deck + 0.98), PLANK);
        }
        bridges++;
      }
    }
    stats.bridges = (stats.bridges || 0) + bridges;
  }
  /* Norrfällsvikens kapell -- the fishing village's white wooden chapel of 1649,
     on its surveyed OSM footprint (way 185982798) down by the harbour. It is the
     village's icon and the one built thing on this cape that earns a bespoke
     shape.

     Two things here were WRONG until a photograph and the kommun's own adopted
     kulturmiljöplan were looked at, and both were wrong in the direction this
     repo keeps warning about -- a roof read as dark because it was in shadow,
     and a bell tower assumed to be part of the building because most churches'
     are.

     Kramfors kommun's kulturmiljöplan describes it as "byggnad med sadeltak
     målad i vitt med en fristående klockstapel", and the riksintresse Y 29 text
     adds that it "ligger i ett fritt läge på höjden ovan vattnet ... omgivet av
     en öppen gistvall". So: white, gabled, and its bell frame STANDS CLEAR of
     it. The roof is an orange-red pantile, measured off a ground-level
     photograph at rgb(177,90,48) against walls at rgb(225,225,225) -- not the
     near-black shingle drawn here before.

     One trap worth leaving written down: a travel blog covering this coast
     shows a white chapel with a GREY shingle roof and a big RED TRIPOD bell
     frame. That is Bönhamn's chapel, not this one. Nordingrå parish has four
     fiskekapell and they are easy to swap.

     What is NOT known is where the klockstapel stands, to the metre -- OSM
     carries only the chapel footprint. It is placed off the seaward gable,
     clear of the walls, which is what the photograph shows; the FORM is
     documented, the exact position is not. */
  {
    const ch = (M.infra.buildings || []).find(b => b.amenity === 'place_of_worship');
    if (ch) {
      const R = ch.ring;
      let bi = 0, blen = 0;
      for (let i = 0; i < R.length; i++) {
        const a = R[i], b = R[(i + 1) % R.length];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l > blen) { blen = l; bi = i; }
      }
      const a0 = R[bi], a1 = R[(bi + 1) % R.length];
      const ang = Math.atan2(a1[1] - a0[1], a1[0] - a0[0]);
      const ux = Math.cos(ang), uz = Math.sin(ang);
      const c = centroidOf(R);
      let y0 = Infinity;
      for (const p of R) y0 = Math.min(y0, terrainH(p[0], p[1]));
      y0 -= 0.15;
      const hw = Math.max(3.4, blen / 2 - 0.3), hd = 3.1;
      const P = (u, v, y) => [c[0] + ux * u - uz * v, y, c[1] + uz * u + ux * v];
      /* MEASURED off a ground-level photograph: roof rgb(177,90,48), the
         orange-red pantile of this coast, and not the near-black shingle this
         used to draw. TRIM is the dark boarding of the bell frame's cap. */
      const WALLH = 3.1, RIDGE = 6.4, TILE = L(0xb15a30), TRIM = L(0x3a332c);
      quad(P(-hw, -hd, y0), P(hw, -hd, y0), P(hw, -hd, y0 + WALLH), P(-hw, -hd, y0 + WALLH), WHITE);
      quad(P(hw, hd, y0), P(-hw, hd, y0), P(-hw, hd, y0 + WALLH), P(hw, hd, y0 + WALLH), WHITE);
      tri(P(hw, -hd, y0 + WALLH), P(hw, hd, y0 + WALLH), P(hw, 0, y0 + RIDGE), WHITE);
      tri(P(-hw, hd, y0 + WALLH), P(-hw, -hd, y0 + WALLH), P(-hw, 0, y0 + RIDGE), WHITE);
      quad(P(hw, -hd, y0), P(hw, hd, y0), P(hw, hd, y0 + WALLH), P(hw, -hd, y0 + WALLH), WHITE);
      quad(P(-hw, hd, y0), P(-hw, -hd, y0), P(-hw, -hd, y0 + WALLH), P(-hw, hd, y0 + WALLH), WHITE);
      quad(P(-hw - 0.25, -hd - 0.3, y0 + WALLH - 0.1), P(hw + 0.25, -hd - 0.3, y0 + WALLH - 0.1),
           P(hw + 0.25, 0, y0 + RIDGE), P(-hw - 0.25, 0, y0 + RIDGE), TILE);
      quad(P(hw + 0.25, hd + 0.3, y0 + WALLH - 0.1), P(-hw - 0.25, hd + 0.3, y0 + WALLH - 0.1),
           P(-hw - 0.25, 0, y0 + RIDGE), P(hw + 0.25, 0, y0 + RIDGE), TILE);
      /* The FRISTÅENDE klockstapel: four splayed legs carrying an open bell
         stage under a small boarded pyramid cap, standing clear of the gable
         rather than growing out of it. Its footprint is inferred; its form is
         what the kulturmiljöplan and the photograph both describe. */
      const su = -hw - 3.4;
      const SX = c[0] + ux * su, SZ = c[1] + uz * su;
      const sy = terrainH(SX, SZ) - 0.1;
      const SPREAD = 1.5, WAIST = 0.62, LEGTOP = 4.2, STAGE = 5.4, CAP = 7.0;
      for (let k4 = 0; k4 < 4; k4++) {
        const aa = k4 / 4 * TAU + TAU / 8;
        const fx = Math.cos(aa) * SPREAD, fz = Math.sin(aa) * SPREAD;
        const tx = Math.cos(aa) * WAIST, tz = Math.sin(aa) * WAIST;
        /* each leg as a thin splayed board, wide at the foot and narrow at the
           stage, which is what reads as a klockstapel at any distance */
        quad([SX + fx - Math.sin(aa) * 0.16, sy, SZ + fz + Math.cos(aa) * 0.16],
             [SX + fx + Math.sin(aa) * 0.16, sy, SZ + fz - Math.cos(aa) * 0.16],
             [SX + tx + Math.sin(aa) * 0.10, sy + LEGTOP, SZ + tz - Math.cos(aa) * 0.10],
             [SX + tx - Math.sin(aa) * 0.10, sy + LEGTOP, SZ + tz + Math.cos(aa) * 0.10], WHITE);
      }
      /* the open bell stage: four corner posts and the boarded parapet under them */
      for (let k4 = 0; k4 < 4; k4++) {
        const aa = k4 / 4 * TAU + TAU / 8, ab = (k4 + 1) / 4 * TAU + TAU / 8;
        quad([SX + Math.cos(aa) * WAIST, sy + LEGTOP, SZ + Math.sin(aa) * WAIST],
             [SX + Math.cos(ab) * WAIST, sy + LEGTOP, SZ + Math.sin(ab) * WAIST],
             [SX + Math.cos(ab) * WAIST, sy + LEGTOP + 0.55, SZ + Math.sin(ab) * WAIST],
             [SX + Math.cos(aa) * WAIST, sy + LEGTOP + 0.55, SZ + Math.sin(aa) * WAIST], WHITE);
        pole(SX + Math.cos(aa) * WAIST, sy + LEGTOP, SZ + Math.sin(aa) * WAIST, STAGE - LEGTOP, 0.07, WHITE);
        tri([SX + Math.cos(aa) * (WAIST + 0.18), sy + STAGE, SZ + Math.sin(aa) * (WAIST + 0.18)],
            [SX + Math.cos(ab) * (WAIST + 0.18), sy + STAGE, SZ + Math.sin(ab) * (WAIST + 0.18)],
            [SX, sy + CAP, SZ], TRIM);
      }
      pole(SX, sy + CAP - 0.1, SZ, 0.9, 0.05, WHITE);
      quad([SX - ux * 0.30, sy + CAP + 0.52, SZ - uz * 0.30], [SX + ux * 0.30, sy + CAP + 0.52, SZ + uz * 0.30],
           [SX + ux * 0.30, sy + CAP + 0.65, SZ + uz * 0.30], [SX - ux * 0.30, sy + CAP + 0.65, SZ - uz * 0.30], WHITE);
    }
  }
  /* boats along the marina piers: white hulls, a coloured transom-and-deck line,
     bow out, moored the way the summer harbour fills. Skipped wherever the spot
     is not actually water, so a pier that begins on the beach stays clear. */
  {
    const SHEER = [L(0x3b5a78), L(0xb04a38), L(0x4a7a52), L(0x777d84)];
    const isWater = (x, z) =>
      M.water.some(w => (w.isSea || w.isLake) && inRing(x, z, w.ring)) ||
      (M.infra.basins || []).some(b => inRing(x, z, b.ring));
    let bn = 0;
    for (const p of (M.infra.piers || [])) {
      const line = p.line || p.ring;
      if (!line || line.length < 2) continue;
      for (let i = 0; i < line.length - 1; i++) {
        const A = line[i], Bp = line[i + 1];
        const segL = Math.hypot(Bp[0] - A[0], Bp[1] - A[1]);
        if (segL < 8) continue;
        const dx = (Bp[0] - A[0]) / segL, dz = (Bp[1] - A[1]) / segL;
        for (let d = 5; d + 4 < segL; d += 6.5) {
          bn++;
          if (hash2(bn, i * 7) < 0.38) continue;
          const side = (bn % 2 ? 2.0 : -2.0);
          const cx0 = A[0] + dx * d - dz * side, cz0 = A[1] + dz * d + dx * side;
          if (!isWater(cx0, cz0)) continue;
          const col = SHEER[bn % SHEER.length];
          const y = 0.02, bh = 0.6, hl = 2.6, hwd = 1.0, bow = 2.2;
          const p4 = (u, v, yy) => [cx0 + dx * u - dz * v, yy, cz0 + dz * u + dx * v];
          quad(p4(-hl, -hwd, y), p4(hl, -hwd, y), p4(hl, -hwd, y + bh), p4(-hl, -hwd, y + bh), WHITE);
          quad(p4(hl, hwd, y), p4(-hl, hwd, y), p4(-hl, hwd, y + bh), p4(hl, hwd, y + bh), WHITE);
          tri(p4(hl, -hwd, y + bh), p4(hl, -hwd, y), p4(hl + bow, 0, y + bh * 0.9), WHITE);
          tri(p4(hl, hwd, y), p4(hl, hwd, y + bh), p4(hl + bow, 0, y + bh * 0.9), WHITE);
          quad(p4(-hl, hwd, y), p4(-hl, -hwd, y), p4(-hl, -hwd, y + bh), p4(-hl, hwd, y + bh), col);
          quad(p4(-hl, -hwd, y + bh), p4(hl, -hwd, y + bh), p4(hl, hwd, y + bh), p4(-hl, hwd, y + bh), col);
        }
      }
    }
  }
  /* the course's batched landmarks, if it has any -- Åsmasten at
     Veckefjärden, the 1649 chapel at Norrfällsviken. Loaded by slug and handed
     THIS batch, so a horizon full of bespoke buildings is still one draw call,
     and a course without a module pays nothing at all. */
  await buildScenery(CMETA.slug, { THREE, scene, tri, quad, pole, demH, terrainH, L,
                                   WHITE, GREY, YEL, DARKR, vec3, stats, TAU, avLights });
  /* The surroundings record's skyline, in the same batch: what OpenStreetMap
     surveyed as a point or a ring and the scenery module does not draw from
     its own node. Everything is a rendering estimate on a surveyed position:
     a chimney's height is its tag, a communication tower's is not, an inrun's
     tower height is read from its length. Nothing here stands on the course. */
  const cables = [];
  if (SURR) {
    const CONC = L(0xb3aca1), STEEL = L(0x8f959a), HUT = L(0x5a4a3a), INRUN = L(0xe2e4e6);
    /* aerial lifts: a pylon at every surveyed one, or every 45 m where OSM has
       none, a cable between them at the pylon's height, a hut at each end */
    for (const l of SURR.lifts) {
      if (!l.line.every(p => inFarRing(p[0], p[1])) || l.line.length < 2) continue;
      const chair = l.kind === 'chair_lift';
      const ph = chair ? 9 : 6.5;
      let pyl = l.pylons;
      if (!pyl.length) {
        pyl = [];
        const total = polyLen(l.line);
        for (let d = 0; d <= total; d += 45) { const a = alongLine(l.line, d / total); pyl.push([a.x, a.z]); }
      }
      pyl = [l.line[0], ...pyl.filter(q => hyp(q, l.line[0]) > 8 && hyp(q, l.line[l.line.length - 1]) > 8), l.line[l.line.length - 1]];
      let prev = null;
      for (const [x, z] of pyl) {
        const y0 = demH(x, z) - 0.3;
        pole(x, y0, z, ph, 0.28, STEEL);
        const top = [x, y0 + ph, z];
        if (prev) {
          const dx = top[0] - prev[0], dz = top[2] - prev[2], dl = Math.hypot(dx, dz) || 1;
          const nx = -dz / dl, nz = dx / dl;
          for (const off of chair ? [-1.4, 1.4] : [0]) cables.push(prev[0] + nx * off, prev[1], prev[2] + nz * off, top[0] + nx * off, top[1], top[2] + nz * off);
        }
        prev = top;
      }
      for (const [x, z] of [l.line[0], l.line[l.line.length - 1]]) {
        const y0 = demH(x, z) - 0.4, hw = 2.6, hd = 2.0, hh = 2.8;
        for (const [a, b] of [[[-hw, -hd], [hw, -hd]], [[hw, -hd], [hw, hd]], [[hw, hd], [-hw, hd]], [[-hw, hd], [-hw, -hd]]])
          quad([x + a[0], y0, z + a[1]], [x + b[0], y0, z + b[1]], [x + b[0], y0 + hh, z + b[1]], [x + a[0], y0 + hh, z + a[1]], HUT);
        quad([x - hw - 0.3, y0 + hh, z - hd - 0.3], [x + hw + 0.3, y0 + hh, z - hd - 0.3], [x + hw + 0.3, y0 + hh, z + hd + 0.3], [x - hw - 0.3, y0 + hh, z + hd + 0.3], DARKR);
      }
      SURR_STATS.lifts++;
    }
    /* masts, towers, chimneys, the water tower */
    for (const t of SURR.towers) {
      const [x, z] = t.c;
      if (!inFarRing(x, z)) continue;
      const y0 = demH(x, z) - 0.5;
      if (t.kind === 'chimney') {
        const h = t.h || 40, r0 = Math.max(1.6, h * 0.045), r1 = r0 * 0.7;
        for (const [ox, oz] of [[1, 0], [0, 1]])
          quad([x - ox * r0, y0, z - oz * r0], [x + ox * r0, y0, z + oz * r0], [x + ox * r1, y0 + h, z + oz * r1], [x - ox * r1, y0 + h, z - oz * r1], CONC);
        if (h >= 45) avLights.push([x, y0 + h + 1, z]);
      } else if (t.kind === 'water_tower') {
        /* a shaft under a broad tank: the shape every Swedish town's reads as from afar */
        const h = t.h || 28;
        pole(x, y0, z, h * 0.72, 3.4, CONC);
        const rt = 9.5, yA = y0 + h * 0.62, yB = y0 + h;
        for (let k = 0; k < 8; k++) {
          const a0 = k * TAU / 8, a1 = (k + 1) * TAU / 8;
          quad([x + Math.cos(a0) * 3.6, yA, z + Math.sin(a0) * 3.6], [x + Math.cos(a1) * 3.6, yA, z + Math.sin(a1) * 3.6],
               [x + Math.cos(a1) * rt, yA + 4, z + Math.sin(a1) * rt], [x + Math.cos(a0) * rt, yA + 4, z + Math.sin(a0) * rt], CONC);
          quad([x + Math.cos(a0) * rt, yA + 4, z + Math.sin(a0) * rt], [x + Math.cos(a1) * rt, yA + 4, z + Math.sin(a1) * rt],
               [x + Math.cos(a1) * rt, yB, z + Math.sin(a1) * rt], [x + Math.cos(a0) * rt, yB, z + Math.sin(a0) * rt], CONC);
          tri([x + Math.cos(a0) * rt, yB, z + Math.sin(a0) * rt], [x + Math.cos(a1) * rt, yB, z + Math.sin(a1) * rt], [x, yB + 2.5, z], DARKR);
        }
      } else if (t.kind === 'mast') {
        /* a guyed mast: a thin body and three guy fans */
        const h = t.h || 60;
        pole(x, y0, z, h, Math.max(0.5, h * 0.006), GREY);
        for (let a = 0; a < 3; a++) {
          const ca = Math.cos(a * TAU / 3 + 0.7), sa = Math.sin(a * TAU / 3 + 0.7);
          for (const f of [0.45, 0.9]) {
            const gx = x + ca * h * 0.6 * f, gz = z + sa * h * 0.6 * f, gy = demH(gx, gz);
            const wx = -sa * 0.12, wz = ca * 0.12;
            quad([x - wx, y0 + h * f, z - wz], [x + wx, y0 + h * f, z + wz], [gx + wx, gy, gz + wz], [gx - wx, gy, gz - wz], GREY);
          }
        }
        if (h >= 45) avLights.push([x, y0 + h + 1, z]);
      } else {
        /* a lattice tower reads as two crossed tapering planes */
        const h = t.h || 36;
        for (const [ox, oz] of [[1, 0], [0, 1]])
          quad([x - ox * 2.2, y0, z - oz * 2.2], [x + ox * 2.2, y0, z + oz * 2.2], [x + ox * 0.5, y0 + h, z + oz * 0.5], [x - ox * 0.5, y0 + h, z - oz * 0.5], STEEL);
        if (h >= 45) avLights.push([x, y0 + h + 1, z]);
      }
      SURR_STATS.towers++;
    }
    /* a ski jump's inrun: the elongated ring OSM draws for the structure (the
       small hills' single pitch polygon is the whole hill and is left as tint).
       Its long axis is the inrun, its higher end the top; the deck climbs from
       three metres over the takeoff to a tower whose height is read from the
       inrun's length, on paired posts every eight metres. */
    for (const p of SURR.pistes) {
      if (p.kind !== 'ski_jump') continue;
      if (landmarkArchitecture?.replacedLandmarkIds.has(p.id)) continue;
      const cc = centroidOf(p.ring);
      if (!inFarRing(cc[0], cc[1])) continue;
      /* principal axis by the farthest vertex pair */
      let e0 = null, e1 = null, best = 0;
      for (const a of p.ring) for (const b of p.ring) { const d = hyp(a, b); if (d > best) { best = d; e0 = a; e1 = b; } }
      let width = 0;
      const ax = (e1[0] - e0[0]) / best, az = (e1[1] - e0[1]) / best;
      for (const q of p.ring) width = Math.max(width, Math.abs((q[0] - e0[0]) * -az + (q[1] - e0[1]) * ax));
      if (best < 30 || best > 200 || width > best / 3) continue;   /* an inrun is long and narrow */
      if (demH(e0[0], e0[1]) < demH(e1[0], e1[1])) { const t = e0; e0 = e1; e1 = t; }
      const dx = (e1[0] - e0[0]) / best, dz = (e1[1] - e0[1]) / best, nx = -dz, nz = dx;
      const towerH = clampf(best * 0.3, 8, 24), hw = 1.9;
      const n = Math.max(4, Math.round(best / 8));
      let prev = null;
      for (let k = 0; k <= n; k++) {
        const f = k / n, x = e0[0] + dx * best * f, z = e0[1] + dz * best * f;
        const y = demH(x, z) + lerp(towerH, 3, f);
        const cur = [[x - nx * hw, y, z - nz * hw], [x + nx * hw, y, z + nz * hw]];
        if (prev) {
          quad(prev[0], prev[1], cur[1], cur[0], INRUN);
          quad(prev[0], cur[0], [cur[0][0], cur[0][1] - 0.8, cur[0][2]], [prev[0][0], prev[0][1] - 0.8, prev[0][2]], STEEL);
          quad(prev[1], [prev[1][0], prev[1][1] - 0.8, prev[1][2]], [cur[1][0], cur[1][1] - 0.8, cur[1][2]], cur[1], STEEL);
        }
        if (k < n) for (const sgn of [-1, 1]) {
          const px = x + nx * hw * 0.8 * sgn, pz = z + nz * hw * 0.8 * sgn, gy = demH(px, pz) - 0.3;
          pole(px, gy, pz, y - 0.8 - gy, 0.32, STEEL);
        }
        prev = cur;
      }
      SURR_STATS.skiJumps++;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardNodeMaterial({
    vertexColors: true, roughness: 0.6, metalness: 0.1, flatShading: true, side: THREE.DoubleSide }));
  m.castShadow = true;
  scene.add(m);
  stats.draws++;
  if (cables.length) {
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cables, 3));
    /* a lift's haul rope as a ribbon of its own width (engine/wires.mjs); ?wires=lines is the before */
    const cm = new URLSearchParams(location.search).get('wires') === 'lines'
      ? new THREE.LineSegments(cg, new THREE.LineBasicNodeMaterial({ color: new THREE.Color(0x2e3134), transparent: true, opacity: 0.8 }))
      : createWireMesh(cables, { diameter: 0.045, name: 'lift-cables' });
    scene.add(cm);
    stats.draws++;
  }
  /* the aviation lamps on the mast and the chimney: unlit and pushed past white
     so the bloom picks them out at dusk the way the real lamps read. At 3.0 red
     their luminance was 0.82, under the bloom's 0.86 threshold before any haze:
     they never bloomed. Twice that clears it through most of the haze. */
  if (avLights.length) {
    const P = [];
    for (const [lx, ly, lz] of avLights)
      for (const [ox, oz] of [[0.8, 0], [0, 0.8]]) {
        P.push(lx - ox, ly - 0.7, lz - oz, lx + ox, ly - 0.7, lz + oz, lx, ly + 0.8, lz);
        P.push(lx - ox, ly + 0.7, lz - oz, lx + ox, ly + 0.7, lz + oz, lx, ly - 0.8, lz);
      }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    const lm = new THREE.Mesh(lg, new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }));
    lm.material.colorNode = new URLSearchParams(location.search).get('bloomknee') === 'hard'
      ? vec3(3.0, 0.24, 0.2) : vec3(6.0, 0.48, 0.4);
    scene.add(lm);
    stats.draws++; stats.tris += P.length / 9;
  }
}

/* ------------------------------------------------------------ post-process */
await tick('ställer ljuset', 0.86);
let openingScenePass = null;
const GOD_RAYS_ON = new URLSearchParams(location.search).get('godrays') !== '0';
let godRays = null, godRaysPending = null;
let worldVelocity = null;
/* Contact shadows (engine/contact-ao.mjs): GTAO on the scene pass's depth, at half
   resolution, darkening the colour only where things meet the ground or fold into
   each other. High quality (the pipeline's) only. ?ao=0 is the before. */
const CONTACT_AO_ON = new URLSearchParams(location.search).get('ao') !== '0';
/* ?post=0 renders the scene straight to the canvas, no bloom: the harness's way to tell a scene fault from a pipeline fault */
if (!LOWQ && new URLSearchParams(location.search).get('post') !== '0') {
  const { bloom } = await import('three/addons/tsl/display/BloomNode.js');
  const post = new THREE.RenderPipeline(renderer);
  /* Temporal AA (engine/temporal-aa.mjs): three's TRAANode in place of the scene pass's MSAA,
     reprojected by the world-static velocity. ?aa=msaa is the before */
  const scenePass = TEMPORAL_AA ? pass(scene, camera, { samples: 0 }) : pass(scene, camera);
  if (TEMPORAL_AA) {
    worldVelocity = createWorldVelocity();
    scenePass.setMRT(mrt({ output, velocity: worldVelocity.velocity }));
    /* the water's mirror copies this pass's own target, and no other (engine/water-reflection.mjs) */
    WATER_REFLECTION?.setTarget(scenePass.renderTarget);
  }
  openingScenePass = scenePass;
  const rawSceneColor = scenePass.getTextureNode('output');
  const sceneColor = rawSceneColor;
  contactAO = CONTACT_AO_ON ? await createContactAO({ depthNode: scenePass.getTextureNode('depth'), camera }) : null;
  contactAO?.setPreset(presetName);
  /* the scene's colour as the output takes it: with the contact shadows, if any (the bloom reads the scene's own) */
  const aoColor = contactAO ? contactAO.apply(sceneColor) : sceneColor;
  /* the frames blended after the contact shadows, before the glow and the god rays add theirs */
  const traaNode = TEMPORAL_AA
    ? (await import('three/addons/tsl/display/TRAANode.js')).traa(aoColor, scenePass.getTextureNode('depth'), scenePass.getTextureNode('velocity'), camera)
    : null;
  renderer.__traa = traaNode;
  /* and sharpened again (AMD's contrast-adaptive RCAS, three's SharpenNode), as TAA is in every
     engine that runs it: the blend softens what it steadies. ?sharpen=<0..2>, 2 none */
  const sharpness = Number(new URLSearchParams(location.search).get('sharpen') ?? 0.35);
  const resolved = traaNode
    ? (await import('three/addons/tsl/display/SharpenNode.js')).sharpen(traaNode.getTextureNode(), Number.isFinite(sharpness) ? sharpness : 0.35)
    : null;
  const litColor = resolved ?? aoColor;
  const bloomNode = bloom(resolved ?? sceneColor, 0.14, GLOW.radius, GLOW.threshold);
  /* a knee, not a switch: at the stock 0.01 a sunlit flag or trim crossing the
     threshold turned its whole halo on in one frame. It now grows over 0.3 from
     the preset's threshold (0.86 to 1.16 at noon). ?bloomknee=hard is the before
     (and the lamps' old strength). */
  if (new URLSearchParams(location.search).get('bloomknee') !== 'hard') bloomNode.smoothWidth.value = GLOW.knee;
  const out = litColor.add(bloomNode);
  // Pigments and lighting now carry the colour. A global saturation/contrast
  // boost clipped the grass greens and made high/low quality disagree.
  post.outputNode = out;
  renderer.__post = post;
  renderer.__bloomNode = bloomNode;   /* strength is per-preset; setPreset sets it */
  /* God rays through the trees (engine/god-rays.mjs, from serenity-blocks): the
     scene's depth marched through the sun's shadow map, shafts of lit air in the
     sun's colour toward a low sun, each light's own strength (none in the storm,
     the mist or the blue hour). High quality only; the runtime drop draws without
     the pipeline. GodraysNode reads the shadow map while its graph is built, so
     the shafts join the output once the map exists: before the first frame after
     the opening scene's compile, or on the frame after the first otherwise.
     ?godrays=0 is the before. */
  if (GOD_RAYS_ON) godRaysPending = () => {
    if (!sun.shadow.map) return false;
    godRays = createGodRays({ depthNode: scenePass.getTextureNode('depth'), camera, light: sun });
    godRays.setPreset(presetName, { sunDirection: preset.dir, sunColour: preset.sun });
    post.outputNode = vec4(litColor.rgb.add(godRays.node), litColor.a).add(bloomNode);
    post.needsUpdate = true;
    return true;
  };
}

/* RenderPipeline.render() intentionally takes no scene/camera arguments; the
   scene pass owns them. Keeping this call in one place prevents the WebGPU and
   forced-WebGL paths from quietly exercising different post-processing code. */
function renderActivePipeline() {
  if (godRaysPending && !lowfx) {
    try { if (godRaysPending()) godRaysPending = null; }
    catch (error) { godRaysPending = null; godRays = null; console.error('God rays unavailable:', error); }
  }
  /* the world-static velocity's matrices, unjittered (TRAA jitters only inside the pipeline) */
  if (!lowfx) worldVelocity?.update(camera);
  /* the runtime drop draws straight to the canvas: no copy to mirror from */
  WATER_REFLECTION?.setActive(!lowfx);
  /* the hero trees in view, culled per tree (engine/tree-gpu-cull.mjs) */
  treeGpuCull?.update(camera);
  renderPipeline(renderer, scene, camera, lowfx);
}

/* The shadow camera follows the player, because a 2 km ortho frustum spends its
   whole resolution on ground nobody is looking at -- and it follows in a way
   that does not swim. Two rules: the box is one of a few FIXED sizes, chosen
   with hysteresis, so its texel size changes rarely (a re-fit in 14 m steps
   re-sampled the whole map at every step); and it moves only in whole texels
   of its own map, measured in the light's view space, so the map samples the
   same world points from one frame to the next. With the sun fixed the shadow
   camera's rotation is constant and the rounding is exact; three's
   LightShadow.updateMatrices builds that camera from the light's position and
   its target with y up, which is the basis used here. The normal bias scales
   with the fit, a texel's worth of push whatever the size.
   ?shadowsnap=0 and V3D.setShadowSnap switch the snap off for a before/after.
   The sizes, and the box beyond the tuned 1150 m, are engine/shadow-fit.mjs;
   ?shadowreach=0 is the before, the box stopping at 1150 m. */
const SHADOW_FIT_MAX = new URLSearchParams(location.search).get('shadowreach') === '0' ? SHADOW_FIT_TUNED : SHADOW_FITS[SHADOW_FITS.length - 1];
let shadowSnap = new URLSearchParams(location.search).get('shadowsnap') !== '0';
/* ?shadowcell=0 is the before: the light re-placed from the float target every frame */
const SHADOW_CELL_KEY = new URLSearchParams(location.search).get('shadowcell') !== '0';
let shadowRadiusOverride = null;   /* a harness stepping a flight pose by pose gives it the flight's fixed fit */
const SUN_BASIS = { d: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), m: new THREE.Matrix4(),
                    o: new THREE.Vector3(), texel: 0, remainder: 0, R: 0, version: 0, lightDistance: 1200,
                    placed: { version: -1, texel: 0, iu: 0, iv: 0, iw: 0 } };
/* the shadow box and the sun as updateTreeTiers reads them, one frame late: placeSun runs after it */
const TREE_SHADOW_SWEEP = {};
/* What moves a shadow: the sun or its box (placeSun), a tree changing tier or
   fading (an upload this frame, or a fade queue still draining), the terrain
   (a tile arriving or leaving, and the 240 ms morph after it), a flight -- and
   every 60 frames regardless, so anything not on this list still catches up.
   Nothing else in the scene casts and moves: the flag cloths
   wave but do not cast. At rest none of it fires and the pass is skipped. */
function shadowRest(now) {
  const S = SHADOW_REST_STATE; S.frames++; S.sinceRender++;
  if (!SHADOW_REST) return;
  let why = '';
  if (!sun.position.equals(S.sunPos) || !sun.target.position.equals(S.target)) { S.sunPos.copy(sun.position); S.target.copy(sun.target.position); why = 'sun'; }
  const layer = terrainV2.runtime?.layer ?? terrainV2.batch ?? null;
  if (GRAPHICS_POLISH) {
    /* This revision follows actual texture/instance changes, including the
       final zero-morph buffer. A slow frame can skip a time window entirely;
       it cannot skip this change. Visibility has already synced the layer. */
    const revision = layer?.renderRevision ?? 0;
    if (layer !== S.terrainLayer || revision !== S.terrainRevision) {
      S.terrainLayer = layer; S.terrainRevision = revision;
      if (!why) why = 'terrain';
    }
  } else if (terrainV2.runtime?.layer?.batches) {
    const batches = terrainV2.runtime.layer.batches;
    let tiles = 0, uploads = 0, morphStart = -1, morphMs = 240;
    for (const b of batches.values()) {
      tiles += b.layersByTile.size; uploads += b.textureUploads; morphMs = b.morphDurationMilliseconds;
      for (const t of b.morphStartByTile.values()) if (t !== null && t > morphStart) morphStart = t;
    }
    if (tiles !== S.tiles || uploads !== S.uploads || morphStart !== S.morphStart) { S.tiles = tiles; S.uploads = uploads; S.morphStart = morphStart; S.dirtyUntil = now + morphMs + 80; }
  }
  if (!GRAPHICS_POLISH && !why && now < S.dirtyUntil) why = 'terrain';
  /* a fade under way changes the dither every frame with no upload at all -- the clock is a uniform -- so the map follows the queue, whoever drives the clock */
  if (!why && (treeUploadsThisFrame > 0 || TREE_LOD.queue.length !== TREE_LOD.qHead)) why = 'trees';
  if (!why && flying > 0) why = 'flight';
  if (GRAPHICS_POLISH) {
    /* Finish a changing scene with one settled shadow refresh, after the
       renderer has consumed the previous request. The browser comparison
       catches a different cached image when the last changing frame alone
       is retained. A paused capture must not consume this follow-up. */
    if (why) S.settlePending = true;
    else if (S.settlePending && !sun.shadow.needsUpdate) { why = 'settled'; S.settlePending = false; }
  }
  if (!why && S.sinceRender >= 60) why = 'tick';
  treeUploadsThisFrame = 0;
  if (why) { sun.shadow.needsUpdate = true; S.renders++; S.sinceRender = 0; S.why = why; }
}

function placeSun() {
  const t = controls.target;
  const d = uSun.value;
  const c = sun.shadow.camera;
  const want = shadowRadiusOverride ?? (flying > 0 ? 580 : clampf(camera.position.distanceTo(t) * 1.15 + 90, 260, SHADOW_FIT_MAX));
  /* the fit: the smallest fixed size that holds the want, with hysteresis */
  const R = chooseShadowFit(want, c.top || 0);
  if (R !== c.top) {
    const box = shadowBoxFor(R);
    c.left = -R; c.right = R; c.top = R; c.bottom = -R;
    c.near = box.near; c.far = box.far;
    c.updateProjectionMatrix();
    sun.shadow.normalBias = box.normalBias;
    SUN_BASIS.lightDistance = box.lightDistance;
    for (const m of VISTA_SHADOW_CASTERS) m.castShadow = IMPOSTOR_SHADOWS && R > SHADOW_FIT_TUNED;
  }
  const B = SUN_BASIS, texel = 2 * R / sun.shadow.mapSize.width;
  if (!B.d.equals(d)) {
    B.d.copy(d);
    B.m.lookAt(d, B.o, THREE.Object3D.DEFAULT_UP);
    B.right.setFromMatrixColumn(B.m, 0);
    B.up.setFromMatrixColumn(B.m, 1);
    B.version++;
  }
  let ox = 0, oy = 0, cell = null;
  if (shadowSnap) { cell = shadowSnapCell(t, B.right, B.up, B.d, texel); ox = cell.ox; oy = cell.oy; }
  B.texel = texel; B.R = R; B.remainder = Math.hypot(ox, oy) / texel;
  /* the same cell is the same box: leave the light bit-identical, so float
     noise in the orbit target cannot request a shadow render at rest */
  if (!cell || !SHADOW_CELL_KEY) B.placed.version = -1;
  else if (sameShadowCell(B.placed, B.version, texel, cell)) return;
  const cx = t.x + B.right.x * ox + B.up.x * oy, cy = t.y + B.right.y * ox + B.up.y * oy, cz = t.z + B.right.z * ox + B.up.z * oy;
  const L = B.lightDistance;
  sun.position.set(cx + d.x * L, cy + d.y * L, cz + d.z * L);
  sun.target.position.set(cx, cy, cz);
  sun.target.updateMatrixWorld();
  /* where out-of-view trees can shadow the view (updateTreeTiers): the map's
     square in the light's plane, and the way the sun points */
  if (OFFSCREEN_SHADOWS) {
    Object.assign(TREE_SHADOW_SWEEP, { R, cx, cy, cz, dx: d.x, dy: d.y, dz: d.z,
      rx: B.right.x, ry: B.right.y, rz: B.right.z, ux: B.up.x, uy: B.up.y, uz: B.up.z });
    TREE_LOD.shadowSweep = TREE_SHADOW_SWEEP;
  }
}

/* ------------------------------------------------------------------- ui */
/* A course opens on its YELLOW tee -- the tee most members play -- which the
   manifest names per course as `tees.def`, since the yellow one is second on a
   five-tee card, first at Norrfallsviken and third on the two six-tee cards.
   An old manifest without the field still opens on the back tee. */
const DEF_TEE = CMETA.tees.def ?? 0;
let hole = 1, teeIdx = DEF_TEE, camMode = 'orbit', flying = 0;
const TEE_NAMES = CMETA.tees.names;
const selectedTee = createSelectedTee({ camera, heightAt: terrainH,
  onLocate: docked => setCam(docked ? 'top' : 'tee') });
const selectedGreen = createSelectedGreen({ camera, heightAt: terrainH,
  onLocate: () => setCam('green') });

const holesBar = document.getElementById('holes');
for (let n = 1; n <= NHOLES; n++) {
  const b = document.createElement('button');
  b.className = 'hb'; b.textContent = n;
  b.onclick = () => goHole(n, true);
  holesBar.appendChild(b);
}
const prevBtn = document.getElementById('holePrevBtn');
const nextBtn = document.getElementById('holeNextBtn');
if (prevBtn) {
  prevBtn.onclick = () => {
    const target = hole <= 1 ? NHOLES : hole - 1;
    goHole(target, true);
  };
}
if (nextBtn) {
  nextBtn.onclick = () => {
    const target = hole >= NHOLES ? 1 : hole + 1;
    goHole(target, true);
  };
}
const teesEl = document.getElementById('tees');

function drawCard() {
  const h = HOLES[hole - 1];
  if (!h.tees.marks[teeIdx] || h.t[teeIdx] == null) teeIdx = h.tees.marks[DEF_TEE] ? DEF_TEE : 0;
  selectedTee.select(h, teeIdx, TEE_NAMES);
  selectedGreen.select(h);
  document.getElementById('cno').textContent = h.n;
  document.getElementById('cnm').textContent = h.name || `Hål ${h.n}`;
  /* A korthalsbana is not rated, so it has no stroke index and none is invented:
     h.idx is null there and the line is just the par. Printing "Index null"
     would state something about a real club that no source supports. */
  const cardLine = h.idx == null ? `Par ${h.par}` : `Par ${h.par} · Index ${h.idx}`;
  document.getElementById('cpi').textContent =
    CMETA.cardStatus ? `${cardLine} · Preliminärt kort` : cardLine;
  teesEl.innerHTML = '';
  h.t.forEach((m, k) => {
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'tee' + (k === teeIdx ? ' on' : '');
    d.setAttribute('aria-pressed', String(k === teeIdx));
    d.setAttribute('aria-label', `Tee ${TEE_NAMES[k]}, ${m} meter`);
    d.innerHTML = `<b>${m}</b><i>${TEE_NAMES[k]}</i>`;
    d.onclick = () => {
      teeIdx = k;
      drawCard();
      buildStrategy();
      if (camMode === 'tee') setCam('tee');
      syncURL();
      if (kik) kikRender();
    };
    teesEl.appendChild(d);
  });
  const rise = h.elev.rise;
  let factsHtml = `Tee <b>${h.elev.tee.toFixed(0)} m</b> · Green <b>${h.elev.green.toFixed(0)} m</b> ö.h.`;
  if (CMETA.cardStatus) factsHtml += `<br><span class="data-status">${CMETA.cardStatus}</span>`;
  if (BOOTQ.get('debug') === '1') {
    factsHtml += `<br><span class="debug-pipeline">Ritad <b>${h.lineLen.toFixed(0)} m</b> · kortet <b>${h.t[0]} m</b></span>`;
  }
  document.getElementById('facts').innerHTML = factsHtml;

  const rHoleNum = document.getElementById('railHoleNum');
  if (rHoleNum) rHoleNum.textContent = `HÅL ${h.n}`;
  const rHolePar = document.getElementById('railHolePar');
  if (rHolePar) rHolePar.textContent = `PAR ${h.par}`;
  const rHoleDist = document.getElementById('railHoleDist');
  if (rHoleDist) rHoleDist.textContent = `${(h.t && h.t[teeIdx ?? 0]) || (h.lineLen ? h.lineLen.toFixed(0) : 350)} M`;
  const rHoleIndex = document.getElementById('railHoleIndex');
  const rHoleIndexDot = document.getElementById('railHoleIndexDot');
  if (h.idx != null) {
    if (rHoleIndex) { rHoleIndex.textContent = `INDEX ${h.idx}`; rHoleIndex.style.display = ''; }
    if (rHoleIndexDot) rHoleIndexDot.style.display = '';
  } else {
    if (rHoleIndex) rHoleIndex.style.display = 'none';
    if (rHoleIndexDot) rHoleIndexDot.style.display = 'none';
  }
  const rHoleSub = document.getElementById('railHoleSub');
  if (rHoleSub) {
    rHoleSub.innerHTML = `Spelas <b>${Math.abs(rise).toFixed(0)} m ${rise >= 0 ? 'uppför' : 'nedför'}</b>`;
  }
  document.getElementById('nnm').textContent = h.name || `Hål ${h.n}`;
  document.getElementById('ntx').textContent = h.note || h.shape || '';
  unfoldNoteForAWhile();
  document.querySelectorAll('.hb').forEach((b, i) => b.classList.toggle('on', i + 1 === hole));
  drawMini();
}

/* THE PANELS FOLD (index.html .rail-fold-btn, #note.folded). The hole note opens
   on every hole change and folds to its title after NOTE_FOLD_MS; a det=1
   capture keeps it open, as every harness has measured it. */
const NOTE_FOLD_MS = 8000;
let noteFoldTimer = 0;
function unfoldNoteForAWhile() {
  const note = document.getElementById('note');
  if (!note) return;
  note.classList.remove('folded');
  clearTimeout(noteFoldTimer);
  if (!DET) noteFoldTimer = setTimeout(() => note.classList.add('folded'), NOTE_FOLD_MS);
}
/* the rail folds to its hole summary; the player's choice is remembered, and a
   desktop narrower than 1500 px starts folded (a det=1 capture, open, as before) */
const RAIL_FOLD_KEY = 'banvy-rail';
function setRailFolded(folded, remember = false) {
  document.body.classList.toggle('rail-folded', folded);
  const btn = document.getElementById('railFoldBtn');
  if (btn) {
    btn.setAttribute('aria-expanded', String(!folded));
    btn.title = folded ? 'Visa kameravy, ljus och verktyg' : 'Fäll ihop panelen';
    btn.setAttribute('aria-label', btn.title);
  }
  if (remember) { try { localStorage.setItem(RAIL_FOLD_KEY, folded ? 'folded' : 'open'); } catch {} }
}
{
  let stored = null;
  try { stored = localStorage.getItem(RAIL_FOLD_KEY); } catch {}
  setRailFolded(DET ? false : stored ? stored === 'folded' : innerWidth < 1500);
  document.getElementById('railFoldBtn')?.addEventListener('click', event => {
    event.stopPropagation();
    setRailFolded(!document.body.classList.contains('rail-folded'), true);
  });
  const note = document.getElementById('note');
  note?.addEventListener('click', event => {
    if (event.target.closest('button')) return;
    if (note.classList.contains('folded')) { note.classList.remove('folded'); clearTimeout(noteFoldTimer); }
  });
}

const camTween = { on: false, t: 0, dur: 1.5, arc: 0, from: new THREE.Vector3(), to: new THREE.Vector3(),
                   lookFrom: new THREE.Vector3(), lookTo: new THREE.Vector3() };
let heldFlightLens = false;
/* The ground keeps the camera out of itself gently (engine/camera-clamp.mjs):
   eye height is eased toward, a rise ahead along the camera's own motion is
   climbed before it arrives, and what the ground lifted it gives back when
   the ground falls away. A snap to eye height kicked the view up on every
   bump of the 1 m heightfield -- measured at the 5th tee, 5.6 cm steps under
   a pan and 48 cm steps under an orbit -- which is what "terrain jitter"
   felt like at a tee. */
const groundClamp = createGroundClamp({ heightAt: (x, z) => terrainH(x, z) });

function flyTo(pos, look, dur = 1.5) {
  groundClamp.reset();
  if (dur <= 0) {
    camera.position.copy(pos); controls.target.copy(look); camTween.on = false;
    return;
  }
  camTween.from.copy(camera.position); camTween.to.copy(pos);
  camTween.lookFrom.copy(controls.target); camTween.lookTo.copy(look);
  camTween.t = 0; camTween.dur = dur; camTween.on = true;
  /* A LONG GLIDE ARCS (2 November): from one hole to the next the camera
     rises through the middle of its way, an eighth of the distance and at most
     45 m, so the change reads as a short flight over the course rather than a
     slide through the trees between. Only up, never below the straight line
     the clamp already keeps above the ground. ?camarc=0 is the before. */
  const travel = camTween.from.distanceTo(pos);
  camTween.arc = CAMERA_ARC_ON && travel > 80 ? Math.min(45, travel * 0.125) : 0;
}
const CAMERA_ARC_ON = new URLSearchParams(location.search).get('camarc') !== '0';
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

function setCam(mode, instant) {
  /* Gesture takeover keeps a flight's lens. A later named view deliberately
     returns to the player's lens, without overriding other explicit FOVs. */
  if (heldFlightLens) {
    heldFlightLens = false;
    if (Math.abs(camera.fov - tourFlight.baseFov) > 1e-3) {
      camera.fov = tourFlight.baseFov;
      camera.updateProjectionMatrix();
    }
  }
  camMode = mode;
  const DUR = (instant || RMOTION) ? 0 : 1.5;
  syncURL();
  document.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('on', b.dataset.cam === mode));
  if (window.__navDrawer) window.__navDrawer.updateActiveCam(mode);
  const h = HOLES[hole - 1];
  const mk = h.tees.marks[teeIdx] || h.tees.marks[0];
  const b = alongLine(h.line, 0.02).b;
  const F = [Math.sin(b), Math.cos(b)];
  if (mode === 'tee') {
    // Frame the markers from behind. If the view crosses a measured crown
    // between the lens and the player, look from the tee itself instead.
    const { position: [x, z], aim } = teeView(h, mk);
    const setback = 6, dx = aim.x - x, dz = aim.z - z, aimDistance = Math.hypot(dx, dz);
    const fx = aimDistance > 0 ? dx / aimDistance : F[0], fz = aimDistance > 0 ? dz / aimDistance : F[1];
    const obstructed = SCENERY?.useMeasuredCrownWidths && V2_VEG_PLAN?.instances.some(tree => {
      const rx = x - tree.x, rz = z - tree.z, behind = rx * fx + rz * fz;
      return behind > 0 && behind < setback && Math.abs(rx * fz - rz * fx) < tree.radius;
    });
    const cameraX = obstructed ? x : x - fx * setback;
    const cameraZ = obstructed ? z : z - fz * setback;
    const eyeY = Math.max(terrainH(cameraX, cameraZ), terrainH(x, z)) + GROUND_CLAMP.eye;
    flyTo(V3(cameraX, eyeY, cameraZ), V3(aim.x, terrainH(aim.x, aim.z) + 3, aim.z), DUR);
  } else if (mode === 'green') {
    /* the approach, not a plan of the green: back down the fairway at the height a
       ball is at when it lands, so the complex is seen the way it is played */
    const p = alongLine(h.line, 0.80);
    const G = [Math.sin(p.b), Math.cos(p.b)];
    const x = p.x - G[0] * 24 + G[1] * 16, z = p.z - G[1] * 24 - G[0] * 16;
    flyTo(V3(x, terrainH(x, z) + 15, z),
          V3(h.pin[0], terrainH(h.pin[0], h.pin[1]) + 1.5, h.pin[1]), DUR);
  } else if (mode === 'top') {
    /* The tee low in the frame and the whole hole on screen, in the hole's own
       axes rather than north-up -- engine/top-view.mjs says why, and why the
       camera is nudged BACKWARD ALONG THE HOLE instead of being given a
       horizontal camera.up (OrbitControls takes its pole from that). The frame
       depends on the viewport's shape, so the resize handler re-asks. */
    const t = topView(h, { aspect: camera.aspect, fovDegrees: camera.fov });
    const g = terrainH(t.aim.x, t.aim.z);
    flyTo(V3(t.position.x, g + t.height, t.position.z), V3(t.aim.x, g, t.aim.z), DUR);
  } else {
    /* Behind and above the tee, looking down the hole. High enough to read the shape,
       low enough that the horizon and the sky are in frame -- a plan view from 400 m
       tells you where the bunkers are but nothing about what the shot looks like. */
    const m = alongLine(h.line, 0.4);
    const len = polyLen(h.line);
    const x = mk.c[0] - F[0] * (36 + len * 0.10) - F[1] * 26;
    const z = mk.c[1] - F[1] * (36 + len * 0.10) + F[0] * 26;
    flyTo(V3(x, terrainH(x, z) + 24 + len * 0.045, z),
          V3(m.x, terrainH(m.x, m.z) + 4, m.z), DUR);
  }
}
function goHole(n, recam, instant) {
  hole = Math.min(NHOLES, Math.max(1, n));
  drawCard();
  const activeBtn = holesBar?.children[hole - 1];
  if (activeBtn && holesBar) {
    activeBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }
  kikClear();
  if (kik) kikRender();
  buildStrategy();
  if (gridOn) buildGreenGrid();
  if (recam) setCam(camMode, instant);
  syncURL();
}

/* -------------------------------------------------- deep links + delning
   Any view is a URL: ?hal=14&vy=tee&ljus=host&tee=2. The address bar follows
   along (best-effort: file:// refuses replaceState and that is fine), so a
   plain copy-paste always reproduces what is on screen. */
const VY2CAM = { tee: 'tee', green: 'green', fritt: 'orbit', ovan: 'top' };
const CAM2VY = { tee: 'tee', green: 'green', orbit: 'fritt', top: 'ovan' };
const P2LJUS = {
  golden: 'kvall', noon: 'dag', summer: 'sommar', mist: 'dis', dawn: 'gryning', host: 'host',
  midnight: 'midnattssol', bluehour: 'blatimmen', storm: 'ovader', winter: 'vinter',
};
function syncURL() {
  try {
    const sp = new URLSearchParams(location.search);
    sp.set('hal', hole);
    sp.set('vy', CAM2VY[camMode] || 'fritt');
    sp.set('ljus', lightChoice === 'nu' ? 'nu' : P2LJUS[presetName] || 'kvall');
    if (teeIdx !== DEF_TEE) sp.set('tee', teeIdx + 1); else sp.delete('tee');
    if (CMETA.slug !== COURSE.all[0].slug) sp.set('bana', CMETA.slug); else sp.delete('bana');
    if (skyState !== skyMax) sp.set('skylt', skyState); else sp.delete('skylt');
    sp.delete('kiosk'); sp.delete('ren');
    window.history.replaceState(null, '', location.pathname + '?' + sp.toString());
  } catch (e) { /* file:// */ }
}
let toastT = 0;
function toast(msg, ms = 2600) {
  const el = document.getElementById('toast');
  el.innerHTML = msg;
  el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('show'), ms);
}

document.querySelectorAll('[data-cam]').forEach(b => b.onclick = () => setCam(b.dataset.cam));
document.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => chooseLight(b.dataset.preset));
/* on a phone the rail is a sheet behind the Vy · Ljus button; choosing anything
   closes it so the scene comes straight back */
{
  const railEl = document.getElementById('rail');
  const tog = document.getElementById('uiToggle');
  const railCloseBtn = document.getElementById('railCloseBtn');
  const railBackdrop = document.getElementById('railBackdrop');
  const miniEl = document.getElementById('mini');
  const noteEl = document.getElementById('note');
  const miniTog = document.getElementById('mobileMiniToggle');
  const noteTog = document.getElementById('mobileNoteToggle');
  const miniCloseBtn = document.getElementById('miniCloseBtn');
  const noteCloseBtn = document.getElementById('noteCloseBtn');

  const closeMobileSheet = () => {
    railEl?.classList.remove('open');
    tog?.classList.remove('on');
    railBackdrop?.classList.remove('open');
  };
  const closeMini = () => {
    miniEl?.classList.remove('mobile-open');
    miniTog?.classList.remove('on');
  };
  const closeNote = () => {
    noteEl?.classList.remove('mobile-open');
    noteTog?.classList.remove('on');
  };

  if (tog) {
    tog.onclick = (e) => {
      e?.stopPropagation();
      const open = railEl?.classList.toggle('open');
      tog.classList.toggle('on', open);
      railBackdrop?.classList.toggle('open', open);
      if (open) {
        closeMini();
        closeNote();
      }
    };
  }

  if (railCloseBtn) railCloseBtn.onclick = (e) => { e?.stopPropagation(); closeMobileSheet(); };
  if (railBackdrop) railBackdrop.onclick = () => closeMobileSheet();

  if (miniTog) {
    miniTog.onclick = (e) => {
      e?.stopPropagation();
      const open = miniEl?.classList.toggle('mobile-open');
      miniTog.classList.toggle('on', open);
      if (open) {
        closeMobileSheet();
        closeNote();
        kikSheet(false);
        drawMini();
      }
    };
  }
  if (miniCloseBtn) miniCloseBtn.onclick = (e) => { e?.stopPropagation(); closeMini(); };

  if (noteTog) {
    noteTog.onclick = (e) => {
      e?.stopPropagation();
      const open = noteEl?.classList.toggle('mobile-open');
      noteTog.classList.toggle('on', open);
      if (open) {
        closeMobileSheet();
        closeMini();
        kikSheet(false);
      }
    };
  }
  if (noteCloseBtn) noteCloseBtn.onclick = (e) => { e?.stopPropagation(); closeNote(); };

  railEl?.querySelectorAll('.btn').forEach(b =>
    b.addEventListener('click', () => { if (window.matchMedia('(max-width:768px)').matches) closeMobileSheet(); }));
}
document.getElementById('flyBtn').onclick = () => {
  if (flying > 0) {
    stopFlight();
    setCam(camMode);
  } else {
    initHoleFlight(HOLES[hole - 1]);
    showTourCard();
    flying = 1e-4;
  }
};

/* ------------------------------------------------------------ ren vy */
function setClean(on) {
  document.body.classList.toggle('clean', on);
}
document.getElementById('cleanExit').onclick = () => { if (tour) endTour(); else setClean(false); };

/* ------------------------------------------------------- bansafari & PGA Tour TV flight
   One continuous drone shot per hole, flown the way a broadcast flyover is
   flown: a slow push off from behind the tee, a climb to a cruise high enough
   to read the whole hole, a descent into the approach with the pin held in
   frame, and a wide sweep round the green that ends on the reverse angle,
   looking back down the hole. The shot is decided at build time as a table of
   STATIONS every FL.ds metres -- position, look point, lens -- and the frame
   loop only walks it. Four things make it read as television:

   - the ground under the flight is an ENVELOPE, not the terrain: the highest
     ground across a 24 m swath, lifted where the swath is forest, limited to a
     12 degree climb so no ridge is a bump, then filtered. The drone glides over
     what is there instead of tracing it.
   - speed is a function of distance, integrated once into a time table, so
     the whole shot has one velocity profile (push-off, cruise, ease into the
     sweep, settle) and no seam at the green.
   - the camera is oriented by an explicit lookAt every frame. OrbitControls'
     update() is what used to turn it and that call is skipped while flying, so
     the earlier flight moved the camera along its spline staring in one fixed
     direction -- the "wrong angles" it was known for.
   - position and look point pass through critically damped springs with
     different time constants (a gimbal is slower than an airframe), which is
     what makes a pan start and stop without a kick.                          */
const FL = {
  ds: 3,             // station spacing, m
  preTee: 44,        // the push-off starts this far behind the tee
  altTee: 24,        // metres above the envelope at the tee
  lead: 100,         // the look point runs this far ahead down the line
  orbitDeg: 180,     // the sweep round the green; 180 ends on the reverse angle
  vOrbit: 12,        // m/s on the sweep, at least ...
  sweepRate: 13.5,   // ... and degrees per second round the pin, which is what the eye sees
  sweepPitch: 26,    // degrees down to the PIN on the sweep at the design radius ...
  sweepPitchMax: 33, // ... steepening to this much before the radius widens to clear the trees
  sweepAimBelow: 7,  // the pin sits this many degrees below the frame centre: horizon in, green low
  sweepClear: 14,    // metres the sweep keeps above the envelope, by widening
  swath: 12,         // half-width of the ground swath under the flight
  canopy: 18,        // how much forest lifts the envelope
  climb: 0.22,       // slope limit of the envelope (tan 12.4 degrees)
  fovCruise: 52, fovOrbit: 46,
  offset: 8,         // lateral offset off the line on the fairway
  hold: 1.0,         // seconds on the closing frame before the travel shot leaves
  vTransit: 36,      // m/s between holes ...
  altTransit: 30,    // ... this far above the envelope (crowns included), over whatever lies between
  lookAhead: 110,    // the travel shot looks this far along its route
  lineUp: 40,        // the straight run behind the push-off point the route arrives along
  panMax: 17,        // degrees per second of heading change a bend on the hole may be flown at ...
  panMaxTransit: 28, // ... and on the travel shot, where only the gimbal rate (swingRate) is what the viewer sees
  swingRate: 18,     // degrees per second the gimbal pans on the travel shot ...
  tiltRate: 10,      // ... and tilts
  accel: 3.5,        // m/s^2 the drone brakes and accelerates at around a bend
};
const tourFlight = {
  st: null,                  // the station table
  t: 0, duration: 0, orbitT: 0, holdTimer: 0,
  pos: new THREE.Vector3(), look: new THREE.Vector3(),
  posV: new THREE.Vector3(),
  yaw: 0, pitch: 0, dist: 60, yawV: 0, pitchV: 0, distV: 0,   // the gimbal, about the camera
  fov: 48, fovV: 0, baseFov: camera.fov,
  initialized: false, cardPending: false,
  fairwayRatio: 0.6,
};

/* critically damped spring toward a moving target (Unity's SmoothDamp) */
const _sdC = new THREE.Vector3();
function smoothDamp(cur, vel, target, smoothTime, dt) {
  const w = 2 / Math.max(1e-4, smoothTime), x = w * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  _sdC.subVectors(cur, target);
  const tx = (vel.x + w * _sdC.x) * dt, ty = (vel.y + w * _sdC.y) * dt, tz = (vel.z + w * _sdC.z) * dt;
  vel.x = (vel.x - w * tx) * e; vel.y = (vel.y - w * ty) * e; vel.z = (vel.z - w * tz) * e;
  cur.x = target.x + (_sdC.x + tx) * e; cur.y = target.y + (_sdC.y + ty) * e; cur.z = target.z + (_sdC.z + tz) * e;
}
function smoothDampF(cur, vel, target, smoothTime, dt) {
  const w = 2 / Math.max(1e-4, smoothTime), x = w * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const c = cur - target, tmp = (vel + w * c) * dt;
  return [target + (c + tmp) * e, (vel - w * tmp) * e];
}
/* a polyline [x, z, a] resampled at an even step; the attribute rides along */
function resampleXZ(P, step) {
  const out = [P[0].slice()];
  let need = step;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) continue;
    let pos = 0;
    while (pos + need <= L) {
      pos += need; need = step;
      const f = pos / L;
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
    }
    need -= L - pos;
  }
  const last = P[P.length - 1], o = out[out.length - 1];
  if (Math.hypot(last[0] - o[0], last[1] - o[1]) > step * 0.5) out.push(last.slice());
  return out;
}
/* box-filter the xz of a polyline, endpoints pinned, corners rounded */
function boxSmoothXZ(P, half, passes) {
  let cur = P;
  for (let p = 0; p < passes; p++) {
    const n = cur.length, out = cur.map(q => q.slice());
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - half), b = Math.min(n - 1, i + half);
      let sx = 0, sz = 0;
      for (let j = a; j <= b; j++) { sx += cur[j][0]; sz += cur[j][1]; }
      const m = b - a + 1, w = Math.min(1, Math.min(i, n - 1 - i) / half);
      out[i][0] = cur[i][0] + (sx / m - cur[i][0]) * w;
      out[i][1] = cur[i][1] + (sz / m - cur[i][1]) * w;
    }
    cur = out;
  }
  return cur;
}
const boxSmooth1 = (A, half) => A.map((_, i) => {
  const a = Math.max(0, i - half), b = Math.min(A.length - 1, i + half);
  let s = 0; for (let j = a; j <= b; j++) s += A[j];
  return s / (b - a + 1);
});
/* max(a, b) without the kink: a smooth maximum over a band of `k` metres */
const smax = (a, b, k) => 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + k * k));
/* the tallest crown top per 10 m cell of the planted population, built once
   per population (its size is the cache key, since v2 stands arrive later) */
let treeTops = null;
function treeTopGrid() {
  const total = trees[0].length + trees[1].length + trees[2].length;
  if (treeTops && treeTops.total === total) return treeTops;
  const cell = 10, m = new Map(), key = (i, j) => (i + 50000) * 100000 + (j + 50000);
  for (let sp = 0; sp < 3; sp++) {
    const T = trees[sp], th = SPECIES[sp].templateHeight || 14;
    for (let k = 0; k < T.length; k += 6) {
      const top = T[k + 1] + T[k + 3] * th, kk = key(Math.floor(T[k] / cell), Math.floor(T[k + 2] / cell));
      const v = m.get(kk);
      if (v === undefined || top > v) m.set(kk, top);
    }
  }
  treeTops = {
    total, cell,
    at: (x, z) => {
      const i0 = Math.floor(x / cell), j0 = Math.floor(z / cell);
      let t = -Infinity;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const v = m.get(key(i0 + di, j0 + dj));
        if (v !== undefined && v > t) t = v;
      }
      return t;
    },
  };
  return treeTops;
}

/* `from` is the pose the previous hole's shot ended in ({pos, look, dir}); when
   given, the table starts with a TRAVEL SHOT from there to behind this tee and
   the springs are carried across, so the tour is one continuous take. */
function initHoleFlight(h, from = null) {
  tourFlight.st = null;
  if (!h || !h.line || h.line.length < 2) return;
  const gc = h.green.c, pin = h.pin || gc;
  const L = h.line.map(p => [p[0], p[1]]);
  if (hyp(L[L.length - 1], gc) > 4) L.push([gc[0], gc[1]]);
  const lineLen = polyLen(L);
  if (lineLen < 40) return;

  /* the hole line at 2 m, rounded through its doglegs the way a pilot flies them;
     index i is the parameter s = 2i along the ORIGINAL line, kept through the
     smoothing so a distance down the hole still names the same place */
  const line = boxSmoothXZ(resampleXZ(L.map(p => [p[0], p[1], 0]), 2), 9, 2);
  const lineAt = s => {
    const f = clampf(s / 2, 0, line.length - 1), i = Math.floor(f), t = f - i, j = Math.min(line.length - 1, i + 1);
    return [line[i][0] + (line[j][0] - line[i][0]) * t, line[i][1] + (line[j][1] - line[i][1]) * t];
  };
  const bearingAt = s => { const a = lineAt(Math.max(0, s - 8)), b = lineAt(Math.min(lineLen, s + 8)); return Math.atan2(b[0] - a[0], b[1] - a[1]); };

  /* the envelope sample: the highest ground across the swath and the tallest
     PLANTED crown over it -- the trees themselves, not a forest class, because
     the planter reads the satellite raster and the v2 registry and a class
     lookup misses most of what it stood up. The class-based canopy lift stays
     as the fallback where a stand is not in the population (a far ring). What
     a drone must clear, not what is under it. */
  const tops = treeTopGrid();
  const envAt = (x, z, b) => {
    const rb = rightOf(b);
    let hm = -Infinity, canopy = 0;
    for (const o of [-1, -0.5, 0, 0.5, 1]) {
      const sx = x + rb[0] * o * FL.swath, sz = z + rb[1] * o * FL.swath;
      const g = terrainH(sx, sz);
      hm = Math.max(hm, g, tops.at(sx, sz));
      canopy = Math.max(canopy, g + FL.canopy * (classify(sx, sz).forest || 0));
    }
    return Math.max(hm, canopy);
  };

  /* geometry of the sweep. The side is chosen by MEASURING the envelope on
     both candidate arcs -- the drone sweeps where there is air, not where a
     convention says. The pitch down to the pin is FIXED: where trees or a
     bank behind the green would force the camera up, the radius widens
     instead, because a sweep that climbs over the canopy ends up looking
     straight down at a disc of green with no horizon. */
  const pinY = terrainH(pin[0], pin[1]);
  const tanPitch = Math.tan(FL.sweepPitch * Math.PI / 180);
  const R0 = clampf(34 + lineLen * 0.03, 38, 50);
  const nArc = Math.max(6, Math.round(FL.orbitDeg / 10));
  const arcEnv = (dir, R, phi0) => {
    let mean = 0, max = -Infinity;
    for (let k = 0; k <= nArc; k++) {
      const a = phi0 + dir * (k / nArc) * FL.orbitDeg * Math.PI / 180;
      const e = envAt(pin[0] + Math.sin(a) * R, pin[1] + Math.cos(a) * R, a + dir * Math.PI / 2);
      mean += e / (nArc + 1); max = Math.max(max, e);
    }
    return { mean, max };
  };
  /* Hn is the height the sweep must fly above the pin: the design pitch at the
     design radius, or whatever clears the tallest thing on the arc. The pitch
     may steepen to sweepPitchMax before the radius gives way; past that the
     arc widens, and past the widest arc the height simply rises. */
  const tanMax = Math.tan(FL.sweepPitchMax * Math.PI / 180);
  let R = R0, Hn = R0 * tanPitch, dir = 1, sEnd = 0, phi0 = 0;
  for (let pass = 0; pass < 3; pass++) {
    const dApp = clampf(R + 12, 30, lineLen * 0.45);
    sEnd = lineLen - dApp;
    const pApp = lineAt(sEnd);
    phi0 = Math.atan2(pApp[0] - pin[0], pApp[1] - pin[1]);
    const eP = arcEnv(1, R, phi0), eN = arcEnv(-1, R, phi0);
    if (pass === 0) dir = eP.mean <= eN.mean ? 1 : -1;
    const eMax = (dir > 0 ? eP : eN).max;
    Hn = Math.max(R0 * tanPitch, eMax + FL.sweepClear - pinY);
    R = clampf(Hn / tanMax, R0, 85);
  }
  const bEnd = bearingAt(sEnd);
  const pApp = lineAt(sEnd);
  const arcLen = R * FL.orbitDeg * Math.PI / 180;
  const orbitY = pinY + Hn;
  /* the frame centre aims above the pin so the horizon stays inside the top
     of frame: 7 degrees on a shallow sweep, up to 11 where trees steepened it */
  const pitchPin = Math.atan2(Hn, R);
  const aimBelow = clampf(pitchPin * 180 / Math.PI - 19, FL.sweepAimBelow, FL.sweepAimBelow + 4);
  const lookPin = [pin[0], orbitY - R * Math.tan(pitchPin - aimBelow * Math.PI / 180), pin[1]];
  const a1 = phi0 + dir * 0.2;
  const rEnd = rightOf(bEnd);
  const side = ((Math.sin(a1) * R + pin[0] - pApp[0]) * rEnd[0] + (Math.cos(a1) * R + pin[1] - pApp[1]) * rEnd[1]) >= 0 ? 1 : -1;

  /* waypoints [x, z, lineS]: push-off, the fairway a little off-axis on the
     sweep's side, then the arc. lineS is the distance down the hole a station
     corresponds to, negative behind the tee, past lineLen on the sweep. */
  const W = [];
  const b0 = bearingAt(0), F0 = [Math.sin(b0), Math.cos(b0)], p0 = lineAt(0);
  const preS = -FL.preTee;
  if (from) {
    /* the travel shot: carry the sweep's heading for a beat, cross to a line-up
       point straight behind the next tee, and arrive along the hole's own axis.
       lineS keeps counting down behind the push-off point so every rule that
       reads it (altitude, look, lens) sees the transit as "before the tee". */
    const A = [from.pos[0], from.pos[2]];
    const B = [p0[0] - F0[0] * (FL.preTee + FL.lineUp), p0[1] - F0[1] * (FL.preTee + FL.lineUp)];
    /* The route must ARRIVE at B heading down the hole, and the previous
       green is as often in front of the next tee as behind it -- so the
       last leg is a turning circle tangent to the hole's axis at B, on A's
       side of it, reached from A along its tangent (the straight-then-arc
       path a pilot flies), and the first leg bends out of the sweep's
       heading with a Hermite whose end tangent lies along that straight, so
       nothing in it can overshoot. A single curve straight to B folded into
       a hairpin whenever the tee lay behind the heading. */
    const Rv = rightOf(b0);
    const ang = P => Math.atan2(P[0] - C[0], P[1] - C[1]);
    let Rt = 42, side = Math.sign((A[0] - B[0]) * Rv[0] + (A[1] - B[1]) * Rv[1]) || 1;
    let C = [B[0] + side * Rt * Rv[0], B[1] + side * Rt * Rv[1]];
    let D = Math.hypot(A[0] - C[0], A[1] - C[1]);
    if (D < Rt * 1.05) {
      side = -side; C = [B[0] + side * Rt * Rv[0], B[1] + side * Rt * Rv[1]]; D = Math.hypot(A[0] - C[0], A[1] - C[1]);
      if (D < Rt * 1.05) { Rt = Math.max(12, D * 0.9); C = [B[0] + side * Rt * Rv[0], B[1] + side * Rt * Rv[1]]; D = Math.hypot(A[0] - C[0], A[1] - C[1]); }
    }
    /* increasing angle round C runs to the LEFT of the radius, so the circle
       on the right of the heading (side +1) is flown with decreasing angle */
    const rot = -side, alpha = Math.acos(Math.min(1, Rt / D)), angA = ang(A);
    const headingAt = a => [-rot * -Math.cos(a), -rot * Math.sin(a)];   /* rot * -rightOf(a) */
    let Tp = null, best = -Infinity;
    for (const a of [angA + alpha, angA - alpha]) {
      const P = [C[0] + Math.sin(a) * Rt, C[1] + Math.cos(a) * Rt];
      const dx = P[0] - A[0], dz = P[1] - A[1], L = Math.hypot(dx, dz) || 1, h = headingAt(a);
      const fit = (dx * h[0] + dz * h[1]) / L;
      if (fit > best) { best = fit; Tp = P; }
    }
    const pts = [];
    const dT = Math.hypot(Tp[0] - A[0], Tp[1] - A[1]);
    if (dT > 12) {
      const m = clampf(0.4 * dT, 20, 120), u = [(Tp[0] - A[0]) / dT, (Tp[1] - A[1]) / dT];
      const T0 = [from.dir[0] * m, from.dir[1] * m], T1 = [u[0] * m, u[1] * m];
      const nH = Math.max(3, Math.ceil(dT / 6));
      for (let k = 0; k < nH; k++) {
        const t = k / nH, t2 = t * t, t3 = t2 * t;
        const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
        pts.push([h00 * A[0] + h10 * T0[0] + h01 * Tp[0] + h11 * T1[0], h00 * A[1] + h10 * T0[1] + h01 * Tp[1] + h11 * T1[1]]);
      }
    } else pts.push(A);
    let sweep = (ang(B) - ang(Tp)) * rot;
    sweep = ((sweep % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const nA = Math.max(2, Math.ceil(Rt * sweep / 6));
    for (let k = 0; k <= nA; k++) {
      const a = ang(Tp) + rot * sweep * k / nA;
      pts.push([C[0] + Math.sin(a) * Rt, C[1] + Math.cos(a) * Rt]);
    }
    const ls = new Array(pts.length);
    ls[pts.length - 1] = preS - FL.lineUp;
    for (let k = pts.length - 2; k >= 0; k--) ls[k] = ls[k + 1] - Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
    pts.forEach((p, k) => W.push([p[0], p[1], ls[k]]));
  }
  W.push([p0[0] - F0[0] * FL.preTee, p0[1] - F0[1] * FL.preTee, -FL.preTee]);
  W.push([p0[0] - F0[0] * FL.preTee * 0.5, p0[1] - F0[1] * FL.preTee * 0.5, -FL.preTee * 0.5]);
  for (let s = 0; s <= sEnd + 1e-6; s += 6) {
    const ss = Math.min(s, sEnd), p = lineAt(ss), rb = rightOf(bearingAt(ss));
    const off = FL.offset * side * smooth(0, 120, ss) * smooth(sEnd, sEnd - 100, ss);
    W.push([p[0] + rb[0] * off, p[1] + rb[1] * off, ss]);
  }
  for (let k = 1; k <= nArc; k++) {
    const a = phi0 + dir * (k / nArc) * FL.orbitDeg * Math.PI / 180;
    W.push([pin[0] + Math.sin(a) * R, pin[1] + Math.cos(a) * R, sEnd + (k / nArc) * arcLen]);
  }
  const path = resampleXZ(boxSmoothXZ(resampleXZ(W, 2), 8, 2), FL.ds);
  const n = path.length;

  /* the envelope along the path: max ground, slope-limited both ways, filtered */
  const hRaw = new Float64Array(n), env = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)];
    hRaw[i] = envAt(path[i][0], path[i][1], Math.atan2(b[0] - a[0], b[1] - a[1]));
  }
  env.set(hRaw);
  for (let i = 1; i < n; i++) env[i] = Math.max(env[i], env[i - 1] - FL.climb * FL.ds);
  for (let i = n - 2; i >= 0; i--) env[i] = Math.max(env[i], env[i + 1] - FL.climb * FL.ds);
  const envS = boxSmooth1(Array.from(env), 15);

  /* altitude: tee height above the envelope, a climb to cruise, then a descent
     that lands on the sweep's LEVEL height over the last 120 m of approach.
     Cruise scales with the hole so a par 5 reads whole and a par 3 stays close. */
  const cruise = clampf(24 + lineLen * 0.045, 30, 48);
  const altOf = ls => ls < preS ? lerp(FL.altTransit, FL.altTee, smooth(preS - 160, preS, ls))
    : ls < 0 ? FL.altTee : lerp(FL.altTee, cruise, smooth(0, 160, ls));
  /* the floor is applied against the slope-limited envelope BEFORE the filter,
     so a crown the level sweep did not know about becomes a gentle rise and
     not a pop; the smooth-max after it is a safety net that should not fire */
  let y = path.map((p, i) => Math.max(env[i] + 13, lerp(envS[i] + altOf(p[2]), orbitY, smooth(sEnd - 120, sEnd, p[2]))));
  y = boxSmooth1(y, 6).map((v, i) => smax(v, hRaw[i] + 12, 4));
  /* a travel shot leaves from exactly where the last one stopped */
  if (from) y = y.map((v, i) => lerp(from.pos[1], v, smooth(0, 90, i * FL.ds)));

  /* one velocity profile over path distance, integrated into a time table */
  let iOrbit = n - 1;
  for (let i = 0; i < n; i++) if (path[i][2] >= sEnd - 0.5) { iOrbit = i; break; }
  const sOrbit = iOrbit * FL.ds, sTotal = (n - 1) * FL.ds;
  const vFair = clampf(12 + lineLen * 0.04, 16, 30);
  const vOrbit = Math.max(FL.vOrbit, R * FL.sweepRate * Math.PI / 180);
  /* with a travel shot in front, the route is flown at transit speed and the
     drone all but hovers at the push-off point before the hole's own profile
     takes over -- the beat behind the tee that a flyover opens with */
  let iPre = 0;
  if (from) for (let i = 0; i < n; i++) if (path[i][2] >= preS - 0.5) { iPre = i; break; }
  const sPre = iPre * FL.ds;
  const base = s => s < sPre ? lerp(FL.vTransit, vFair, smooth(sPre - 100, sPre, s))
    : lerp(vFair, vOrbit, smooth(sOrbit - 70, sOrbit + 10, s));
  const dip = s => from ? 1 - 0.6 * Math.exp(-((s - sPre) / 35) * ((s - sPre) / 35)) : 1;
  const vAt = s => base(s) * dip(s)
    * (0.25 + 0.75 * smooth(0, 45, s)) * (0.30 + 0.70 * smooth(sTotal, sTotal - 40, s));
  /* the profile is then capped by the path's own curvature -- a bend is flown
     no faster than FL.panMax degrees per second of heading change -- with the
     cap propagated both ways at FL.accel so the drone brakes into a turn and
     picks up again out of it, never at the turn itself */
  const vCap = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    /* heading change over a two-station baseline, so the resampling's own
       jitter does not read as a bend; the first stations are exempt because
       the shot starts from rest there anyway */
    const a = path[Math.max(0, i - 2)], b = path[i], c = path[Math.min(n - 1, i + 2)];
    let dh = Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]);
    if (dh > Math.PI) dh -= 2 * Math.PI; if (dh < -Math.PI) dh += 2 * Math.PI;
    const kappa = i < 3 ? 0 : Math.abs(dh) / (2 * FL.ds);
    const panMax = path[i][2] < preS ? FL.panMaxTransit : FL.panMax;
    vCap[i] = Math.min(vAt(i * FL.ds), panMax * Math.PI / 180 / Math.max(kappa, 1e-4));
  }
  for (let i = n - 2; i >= 0; i--) vCap[i] = Math.min(vCap[i], Math.sqrt(vCap[i + 1] * vCap[i + 1] + 2 * FL.accel * FL.ds));
  for (let i = 1; i < n; i++) vCap[i] = Math.min(vCap[i], Math.sqrt(vCap[i - 1] * vCap[i - 1] + 2 * FL.accel * FL.ds));
  const times = new Float64Array(n);
  for (let i = 1; i < n; i++) times[i] = times[i - 1] + FL.ds / Math.max(0.5, 0.5 * (vCap[i] + vCap[i - 1]));

  /* the look point: a lead down the line, settling on the pin, which then sits
     a little below the frame centre for the whole sweep. On the travel shot the
     gimbal comes off the pin it was holding, looks 80 m ahead along the route,
     and by the line-up point is looking down the next hole. */
  /* interpolate two look points as seen from the camera at cam [x, z]: bearing
     by the shorter arc, distance and height linearly */
  const blendLook = (cam, a, b, k, turn) => {
    /* a blend that is not yet active tracks nothing: the branch it will keep
       is chosen at the first station where it moves, or the swing found by
       the time it engages has drifted round the long way */
    if (k <= 0) { if (turn) turn.d = null; return a.slice(); }
    const ax = a[0] - cam[0], az = a[2] - cam[1], bx = b[0] - cam[0], bz = b[2] - cam[1];
    const a0 = Math.atan2(ax, az), a1 = Math.atan2(bx, bz);
    let da = a1 - a0; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
    /* when the two bearings are near opposite, "the shorter arc" changes
       sides from one station to the next as the camera moves, and the table
       stepped 172 degrees between two stations 3 m apart. The swing is
       therefore UNWRAPPED against the previous station's: the branch chosen
       at the first station is the one the whole blend keeps. */
    if (turn) {
      if (turn.d !== null) {
        while (da - turn.d > Math.PI) da -= 2 * Math.PI;
        while (da - turn.d < -Math.PI) da += 2 * Math.PI;
      }
      turn.d = da;
    }
    const ang = a0 + da * k, d = lerp(Math.hypot(ax, az), Math.hypot(bx, bz), k);
    return [cam[0] + Math.sin(ang) * d, lerp(a[1], b[1], k), cam[1] + Math.cos(ang) * d];
  };
  const turnIn = { d: null };
  /* the heading the gimbal is holding as the travel shot leaves: the swing
     starts from THAT, held as the aircraft moves, not from the pin itself --
     a route that passes close by the last green would otherwise whip the
     bearing to the pin round at 30-40 degrees a second while it still counted */
  let hold0 = null, track = null;
  if (from) {
    const dx = from.look[0] - from.pos[0], dy = from.look[1] - from.pos[1], dz = from.look[2] - from.pos[2];
    hold0 = { b: Math.atan2(dx, dz), t: dy / (Math.hypot(dx, dz) || 1) };
  }
  const lookFair = ls => {
    const lookS = Math.min(lineLen, Math.max(ls, 0) + FL.lead);
    const q = lineAt(lookS), k = smooth(lineLen - 40, lineLen, lookS);
    return [lerp(q[0], lookPin[0], k), lerp(terrainH(q[0], q[1]) + 2, lookPin[1], k), lerp(q[1], lookPin[2], k)];
  };
  const looks = path.map((p, i) => {
    const ls = p[2];
    if (ls >= sEnd) return lookPin;
    /* the tracker stays in charge past the tee until it has CONVERGED on the
       hole's own look (it hands over the first station it could reach it in
       one step), so the handover is never a jump */
    if (from && !(track && track.done) && ls < 150) {
      /* the route point FL.lookAhead on, pushed out to exactly that far
         horizontally so a bend never puts the look point under the camera.
         The blends between look points are ANGULAR about the camera: a
         straight lerp from the pin behind to the route ahead passes through
         the camera's own footprint and pitched the shot to 89 degrees. */
      const q = path[Math.min(n - 1, i + Math.round(FL.lookAhead / FL.ds))];
      let dx = q[0] - p[0], dz = q[1] - p[1];
      if (Math.hypot(dx, dz) < 1e-3) { const nx = path[Math.min(n - 1, i + 1)]; dx = nx[0] - p[0]; dz = nx[1] - p[1]; }
      const L = Math.hypot(dx, dz) || 1, gx = p[0] + dx / L * FL.lookAhead, gz = p[1] + dz / L * FL.lookAhead;
      const cam = [p[0], p[1]];
      const ahead = ls < preS
        ? blendLook(cam, [gx, terrainH(gx, gz) + 2, gz], lookFair(preS), smooth(preS - 120, preS, ls), turnIn)
        : lookFair(ls);
      /* The gimbal on the travel shot is a RATE-LIMITED tracker of that target:
         starting from the heading it held over the last green, it pans toward
         the route at no more than FL.swingRate degrees a second, whatever the
         route itself is doing under it. A blend on distance or time stacked
         its own swing on the turning arc's rotation and reached 34 deg/s. */
      const tb = Math.atan2(ahead[0] - p[0], ahead[2] - p[1]);
      const tp = Math.atan2(ahead[1] - y[i], Math.hypot(ahead[0] - p[0], ahead[2] - p[1]));
      if (track === null) track = { b: hold0.b, p: Math.atan(hold0.t) };
      else {
        const dtS = Math.max(1e-3, times[i] - times[i - 1]);
        let db = tb - track.b; if (db > Math.PI) db -= 2 * Math.PI; if (db < -Math.PI) db += 2 * Math.PI;
        const stepB = FL.swingRate * Math.PI / 180 * dtS, stepP = FL.tiltRate * Math.PI / 180 * dtS;
        if (ls >= preS && Math.abs(db) <= stepB && Math.abs(tp - track.p) <= stepP) { track = { done: true }; return lookFair(ls); }
        track.b += clampf(db, -stepB, stepB);
        track.p += clampf(tp - track.p, -stepP, stepP);
      }
      const cpv = Math.cos(track.p);
      return [p[0] + Math.sin(track.b) * cpv * FL.lookAhead, y[i] + Math.sin(track.p) * FL.lookAhead, p[1] + Math.cos(track.b) * cpv * FL.lookAhead];
    }
    return lookFair(ls);
  });
  const fovs = path.map(p => lerp(FL.fovCruise, FL.fovOrbit, smooth(sEnd - 140, sEnd + 20, p[2])));


  tourFlight.st = { path, y, looks, fovs, times, n, sTotal, sOrbit, sPre, R, dir };
  tourFlight.duration = times[n - 1];
  tourFlight.orbitT = times[iOrbit];
  tourFlight.transitT = times[iPre];
  tourFlight.fairwayRatio = tourFlight.orbitT / tourFlight.duration;
  tourFlight.t = 0;
  tourFlight.holdTimer = 0;
  tourFlight.cardPending = !!from;
  if (!from) {
    tourFlight.initialized = false;
    tourFlight.posV.set(0, 0, 0); tourFlight.yawV = tourFlight.pitchV = tourFlight.distV = tourFlight.fovV = 0;
  }
}
/* where the shot is right now, in the form the next hole's travel shot starts from */
function flightPose() {
  /* the TABLE's end, not the spring's: the springs lag a metre or two behind
     it and carry over untouched, so the next table starting from the station
     keeps the route's heading exact and the camera's motion continuous */
  const st = tourFlight.st, a = st.path[Math.max(0, st.n - 2)], b = st.path[st.n - 1];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { pos: [b[0], st.y[st.n - 1], b[1]], look: st.looks[st.n - 1].slice(), dir: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] };
}

/* Catmull-Rom across the uniformly spaced stations, by path distance */
function stationAt(s) {
  const st = tourFlight.st, f = clampf(s / FL.ds, 0, st.n - 1), i = Math.floor(f), t = f - i;
  const i0 = Math.max(0, i - 1), i1 = i, i2 = Math.min(st.n - 1, i + 1), i3 = Math.min(st.n - 1, i + 2);
  const cr = (p0, p1, p2, p3) => 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  const P = st.path, Y = st.y, K = st.looks;
  return {
    pos: [cr(P[i0][0], P[i1][0], P[i2][0], P[i3][0]), cr(Y[i0], Y[i1], Y[i2], Y[i3]), cr(P[i0][1], P[i1][1], P[i2][1], P[i3][1])],
    look: [cr(K[i0][0], K[i1][0], K[i2][0], K[i3][0]), cr(K[i0][1], K[i1][1], K[i2][1], K[i3][1]), cr(K[i0][2], K[i1][2], K[i2][2], K[i3][2])],
    fov: cr(st.fovs[i0], st.fovs[i1], st.fovs[i2], st.fovs[i3]),
    ls: lerp(P[i1][2], P[i2][2], t),
  };
}
function flightDistAt(t) {
  const T = tourFlight.st.times, n = tourFlight.st.n;
  if (t <= 0) return 0;
  if (t >= T[n - 1]) return (n - 1) * FL.ds;
  let a = 0, b = n - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (T[m] <= t) a = m; else b = m; }
  return (a + (t - T[a]) / (T[b] - T[a])) * FL.ds;
}
const _flT = new THREE.Vector3();
/* advance the shot by dt and settle the gimbal; the caller applies the result */
function flightStep(dt) {
  const tf = tourFlight;
  tf.t += dt;
  const k = stationAt(flightDistAt(tf.t));
  _flT.set(k.pos[0], k.pos[1], k.pos[2]);
  /* The gimbal is smoothed in PAN, TILT and RANGE about the camera, not in
     space: a look point damped in x, y, z cuts the chord when its target
     swings round the camera, and on a 180 degree swing that chord runs
     through the camera's own footprint -- the shot pitched to 78 degrees
     and whipped through 990 degrees a second on the way out of the 7th. */
  const rel = (L, P) => {
    const dx = L[0] - P.x, dy = L[1] - P.y, dz = L[2] - P.z, hz = Math.hypot(dx, dz);
    return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(dy, hz), dist: Math.hypot(hz, dy) };
  };
  if (!tf.initialized) {
    tf.pos.copy(_flT); tf.fov = k.fov;
    const r = rel(k.look, tf.pos);
    tf.yaw = r.yaw; tf.pitch = r.pitch; tf.dist = r.dist;
    tf.posV.set(0, 0, 0); tf.yawV = tf.pitchV = tf.distV = tf.fovV = 0;
    tf.initialized = true;
  } else {
    smoothDamp(tf.pos, tf.posV, _flT, 0.28, dt);
    const r = rel(k.look, tf.pos);
    let ty = r.yaw;
    while (ty - tf.yaw > Math.PI) ty -= 2 * Math.PI;
    while (ty - tf.yaw < -Math.PI) ty += 2 * Math.PI;
    [tf.yaw, tf.yawV] = smoothDampF(tf.yaw, tf.yawV, ty, 0.85, dt);
    [tf.pitch, tf.pitchV] = smoothDampF(tf.pitch, tf.pitchV, r.pitch, 0.85, dt);
    [tf.dist, tf.distV] = smoothDampF(tf.dist, tf.distV, r.dist, 0.85, dt);
    [tf.fov, tf.fovV] = smoothDampF(tf.fov, tf.fovV, k.fov, 1.2, dt);
  }
  const cp = Math.cos(tf.pitch);
  tf.look.set(tf.pos.x + Math.sin(tf.yaw) * cp * tf.dist, tf.pos.y + Math.sin(tf.pitch) * tf.dist, tf.pos.z + Math.cos(tf.yaw) * cp * tf.dist);
  return { u: Math.min(1, tf.t / tf.duration), done: tf.t >= tf.duration, ls: k.ls };
}
function applyFlightCamera() {
  camera.position.copy(tourFlight.pos);
  controls.target.copy(tourFlight.look);
  camera.lookAt(tourFlight.look);
  if (Math.abs(camera.fov - tourFlight.fov) > 1e-3) { camera.fov = tourFlight.fov; camera.updateProjectionMatrix(); }
}
/* leave the shot: the lens goes back to the player's */
function stopFlight({ preserveView = false } = {}) {
  flying = 0;
  heldFlightLens = preserveView;
  tourFlight.st = null;
  tourFlight.cardPending = false;
  if (!preserveView && Math.abs(camera.fov - tourFlight.baseFov) > 1e-3) { camera.fov = tourFlight.baseFov; camera.updateProjectionMatrix(); }
  const el = document.getElementById('tourCard');
  if (el) el.classList.remove('show');
}
/* run a hole's shot offline at a fixed step and return the camera track, so a
   harness can measure clearance, speed and pan rate instead of watching it */
function flightSim(n, step = 1 / 60, transit = false) {
  if (flying > 0) return null;
  const hn = Math.min(NHOLES, Math.max(1, n));
  const h = HOLES[hn - 1];
  const run = () => {
    const track = [];
    for (let guard = 0; guard < 30000; guard++) {
      const r = flightStep(step);
      const p = tourFlight.pos, l = tourFlight.look;
      track.push({ t: tourFlight.t, x: p.x, y: p.y, z: p.z, lx: l.x, ly: l.y, lz: l.z,
        fov: tourFlight.fov, clear: p.y - terrainH(p.x, p.z) });
      if (r.done) break;
    }
    return track;
  };
  /* with `transit`, the previous hole is flown first (untracked) so this shot
     starts with the travel from its reverse angle, as the tour flies it */
  let from = null;
  if (transit && hn > 1) {
    initHoleFlight(HOLES[hn - 2]);
    if (!tourFlight.st) return null;
    run();
    from = flightPose();
  }
  initHoleFlight(h, from);
  if (!tourFlight.st) return null;
  const track = run();
  const st = tourFlight.st;
  const out = { hole: h.n, duration: tourFlight.duration, orbitT: tourFlight.orbitT, transitT: tourFlight.transitT,
    stations: st.n, sTotal: st.sTotal, sOrbit: st.sOrbit, sPre: st.sPre, R: st.R, dir: st.dir, track,
    table: { path: st.path, y: Array.from(st.y), looks: st.looks, times: Array.from(st.times) } };
  tourFlight.st = null;
  tourFlight.initialized = false;
  return out;
}

let tour = 0;
function showTourCard() {
  const h = HOLES[hole - 1], el = document.getElementById('tourCard');
  if (!el) return;

  const rise = (h.elev && h.elev.green && h.elev.tee) ? (h.elev.green - h.elev.tee) : 0;
  const elevEl = document.getElementById('tourElev');
  if (elevEl) elevEl.textContent = `${Math.abs(rise).toFixed(0)} m ${rise >= 0 ? 'uppför' : 'nedför'}`;

  const tno = el.querySelector('.tno');
  if (tno) tno.textContent = `HÅL ${h.n}`;

  const parEl = document.getElementById('tourPar');
  if (parEl) parEl.textContent = `PAR ${h.par}`;

  const distEl = document.getElementById('tourDist');
  if (distEl) distEl.textContent = `${(h.t && h.t[0]) || (h.lineLen ? h.lineLen.toFixed(0) : 350)} M`;

  const tnm = el.querySelector('.tnm');
  if (tnm) {
    const rawName = (h.name || '').trim();
    // Do not repeat "Hål N" if name is missing or identical to hole number
    const isDup = !rawName || new RegExp(`^hål\\s*${h.n}$`, 'i').test(rawName) || /^hål\s*\d+$/i.test(rawName);
    if (isDup) {
      tnm.textContent = '';
      tnm.style.display = 'none';
    } else {
      tnm.textContent = rawName;
      tnm.style.display = 'block';
    }
  }

  const ttx = el.querySelector('.ttx');
  if (ttx) ttx.textContent = h.note || h.shape || h.desc || 'Följ hålets spellinje mot green.';

  el.classList.add('show');
  // Stays visible all the way until the green!
}

/* the bar runs TEE to GREEN, so it starts counting when the travel shot from
   the previous hole has arrived behind the tee, not when it left the last green */
function updateTourProgress() {
  const t0 = tourFlight.transitT || 0, span = Math.max(1e-3, tourFlight.duration - t0);
  const u = clampf((tourFlight.t - t0) / span, 0, 1);
  const fill = document.getElementById('tourProgressFill');
  if (fill) fill.style.width = Math.min(100, Math.round(u * 100)) + '%';
  const lbl = document.getElementById('tourProgressDist');
  if (lbl) {
    const r = clampf((tourFlight.orbitT - t0) / span, 0.05, 0.95);
    if (u < r) {
      lbl.textContent = `FLYGNING ${Math.round((u / r) * 100)}%`;
    } else {
      lbl.textContent = `GREENSVEP ${Math.round(((u - r) / (1.0 - r)) * 100)}%`;
    }
  }
}

function startTour() {
  tour = 1;
  document.body.classList.add('tour');
  setClean(true);
  goHole(1, false);
  initHoleFlight(HOLES[0]);
  showTourCard();
  flying = 1e-4;
}

function endTour({ preserveView = false } = {}) {
  tour = 0;
  stopFlight({ preserveView });
  document.body.classList.remove('tour');
  setClean(false);
  if (!preserveView) setCam(camMode);
}
document.getElementById('tourBtn').onclick = startTour;

/* A recognized orbit/pan/pinch/wheel gesture owns the current view. Unlike an
   explicit tour stop, takeover must not start a return tween or reset its lens. */
if (GRAPHICS_POLISH) bindCameraGestureInterrupt({
  controls, tween: camTween, isFlying: () => flying > 0, isTour: () => Boolean(tour),
  stopFlight, endTour,
});

/* ------------------------------------------------------- personal caddie
   One local bag drives both the labels painted on the hole and Kikaren's club
   recommendation. It never leaves the device. The 3D strategy is derived from
   the selected tee, fairway/green interiors, placed obstacles and the player's
   carry distances. Explicit limits in the club's note ("max 200 meter") cap
   the first stroke. Each segment is a checked shot to a playable landing. */
const BAG_KEY = 'banvy-caddie-bag-v1';
const htmlEsc = value => String(value ?? '').replace(/[&<>"']/g, ch =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
let playerBag;
try { playerBag = parseBag(localStorage.getItem(BAG_KEY)); }
catch { playerBag = normalizeBag(DEFAULT_BAG); }

const { open: openBag } = createBagEditor({
  getBag: () => playerBag,
  onSave(clubs) {
    playerBag = clubs;
    try { localStorage.setItem(BAG_KEY, JSON.stringify({ version: 3, clubs: playerBag })); }
    catch { /* The in-memory bag still works when storage is unavailable. */ }
    buildStrategy();
    if (kik) kikRender();
    toast('Bagen är sparad · klubbvalen är uppdaterade');
  },
});

const STRATEGY_KEY = 'banvy-strategy-visible-v1';
let strategyOn = true, strategyGroup = null, currentStrategy = null;
try { strategyOn = localStorage.getItem(STRATEGY_KEY) !== 'off'; }
catch { /* local preference is optional */ }
let strategyAnimation = null;
const strategyMotionPreference = matchMedia('(prefers-reduced-motion: reduce)');
let strategyReducedMotion = DET || strategyMotionPreference.matches;
const strategyBtn = document.getElementById('strategyBtn');
strategyBtn.classList.toggle('on', strategyOn);
strategyBtn.setAttribute('aria-pressed', String(strategyOn));

function strategyClear() {
  if (!strategyGroup) return;
  const staleGroup = strategyGroup;
  scene.remove(staleGroup);
  strategyGroup = null;
  strategyAnimation = null;
  /* Do not call dispose() here. Three's WebGPU post pipeline can retain an
     encoded command which names these buffers even after multiple frames and
     GPUQueue.onSubmittedWorkDone(). Destroying them produces "Buffer used in
     submit while destroyed" and freezes only the 3D canvas while the DOM and
     minimap keep running. Once detached and unreferenced, Three's WeakMaps and
     the browser GC release this tiny transient layer at a safe lifetime point. */
}

function sampledRoute(line, from, to, step = 4) {
  const points = [];
  for (let d = from; d < to; d += step) points.push(pointAlongLine(line, d));
  points.push(pointAlongLine(line, to));
  return points.filter(Boolean);
}

function strategyRibbon(points, width, colour, opacity, lift = 0.12) {
  const positions = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
    const nx = -dz / length * width / 2, nz = dx / length * width / 2;
    const corners = [[a[0] + nx, a[1] + nz], [a[0] - nx, a[1] - nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz]];
    const push = index => {
      const p = corners[index];
      positions.push(p[0], terrainH(p[0], p[1]) + lift, p[1]);
    };
    push(0); push(1); push(2); push(2); push(1); push(3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
  const material = new THREE.MeshBasicNodeMaterial({
    color: new THREE.Color(colour), transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
  });
  material.polygonOffset = true; material.polygonOffsetFactor = DEPTH_SIGN * 4; material.polygonOffsetUnits = DEPTH_SIGN * 8;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.baseOpacity = opacity;
  mesh.userData.strategyWidth = width;
  mesh.renderOrder = 5;
  return mesh;
}

function strategyLine(points, colour, opacity = 0.9, lift = 0.18) {
  const positions = points.map(p => new THREE.Vector3(p[0], terrainH(p[0], p[1]) + lift, p[1]));
  const material = new THREE.LineBasicNodeMaterial({ color: new THREE.Color(colour), transparent: true, opacity, depthWrite: false });
  const geometry = new THREE.BufferGeometry().setFromPoints(positions);
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(positions.length * 2), 2));
  const line = new THREE.Line(geometry, material);
  line.userData.baseOpacity = opacity;
  line.renderOrder = 6;
  return line;
}

function strategyLabel(title, subtitle, point, colour = '#b7dfc0', scale = 1, quiet = false) {
  const canvas = document.createElement('canvas');
  canvas.width = quiet ? 224 : 512;
  canvas.height = quiet ? 72 : 120;
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (!quiet) {
    const fill = ctx.createLinearGradient(0, 0, 512, 120);
    /* opaque: at .76 a dark crown behind the card read as a patch inside it (7 December) */
    fill.addColorStop(0, 'rgb(4,12,8)');
    fill.addColorStop(1, 'rgb(10,24,16)');
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.roundRect(3, 3, 506, 114, 25); ctx.fill();
    ctx.strokeStyle = 'rgba(220,240,225,.22)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.roundRect(26, 23, 6, 74, 3); ctx.fill();
    ctx.fillStyle = '#f3f7f4'; ctx.font = '700 27px Outfit, sans-serif';
    ctx.fillText(title, 270, subtitle ? 45 : 61);
    if (subtitle) {
      ctx.fillStyle = 'rgba(224,235,227,.72)'; ctx.font = '500 18px Outfit, sans-serif';
      ctx.fillText(subtitle, 270, 79);
    }
  } else {
    ctx.shadowColor = 'rgba(2,8,5,.9)'; ctx.shadowBlur = 8;
    ctx.fillStyle = 'rgba(236,244,238,.82)'; ctx.font = '650 27px Outfit, sans-serif';
    ctx.fillText(title, 112, 37);
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteNodeMaterial({ map: texture, transparent: true, opacity: 0, depthWrite: false, depthTest: false });
  const sprite = new THREE.Sprite(material);
  const width = quiet ? 13 : 30, height = quiet ? 4.15 : 7.05;
  sprite.scale.set(width * scale, height * scale, 1);
  sprite.position.set(point[0], terrainH(point[0], point[1]) + (quiet ? 2.2 : 3.8) * scale, point[1]);
  sprite.userData.baseOpacity = quiet ? 0.68 : 1;
  sprite.userData.restY = sprite.position.y;
  /* its drawn size in the world, and where it stands, for fitStrategyLabels */
  Object.assign(sprite.userData, { worldW: width * scale, worldH: height * scale, groundY: terrainH(point[0], point[1]),
    lift: (quiet ? 2.2 : 3.8) * scale, maxScreen: quiet ? STRATEGY_LABEL_SCREEN.quiet : STRATEGY_LABEL_SCREEN.full });
  sprite.renderOrder = 7;
  return sprite;
}

function strategyEllipse(strategy, zone, colour) {
  const before = zone.from;
  const after = zone.point;
  const dx = after[0] - before[0], dz = after[1] - before[1], length = Math.hypot(dx, dz) || 1;
  const fx = dx / length, fz = dz / length, rx = -fz, rz = fx;
  const ring = [];
  for (let i = 0; i < 48; i++) {
    const angle = i / 48 * TAU;
    ring.push([
      zone.point[0] + fx * Math.cos(angle) * zone.radiusAlong + rx * Math.sin(angle) * zone.radiusAcross,
      zone.point[1] + fz * Math.cos(angle) * zone.radiusAlong + rz * Math.sin(angle) * zone.radiusAcross,
    ]);
  }
  const positions = [];
  for (let i = 0; i < ring.length; i++) {
    for (const p of [zone.point, ring[i], ring[(i + 1) % ring.length]]) positions.push(p[0], terrainH(p[0], p[1]) + 0.16, p[1]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
  const material = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(colour), transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
  material.polygonOffset = true; material.polygonOffsetFactor = DEPTH_SIGN * 5; material.polygonOffsetUnits = DEPTH_SIGN * 10;
  const mesh = new THREE.Mesh(geometry, material); mesh.renderOrder = 5;
  const outline = strategyLine(ring.concat([ring[0]]), colour, zone.kind === 'approach' ? 0.24 : 0.32, 0.19);
  const dotMaterial = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(colour), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const dot = new THREE.Mesh(new THREE.CircleGeometry(zone.kind === 'approach' ? 0.72 : 1.05, 24), dotMaterial);
  dot.rotation.x = -Math.PI / 2;
  dot.position.set(zone.point[0], terrainH(zone.point[0], zone.point[1]) + 0.22, zone.point[1]);
  dot.renderOrder = 7;
  const visual = {
    fill: material, fillOpacity: zone.kind === 'approach' ? 0.035 : 0.05,
    outline: outline.material, outlineOpacity: outline.userData.baseOpacity,
    dot, dotOpacity: zone.kind === 'approach' ? 0.34 : 0.58,
  };
  material.opacity = 0;
  outline.material.opacity = 0;
  strategyGroup.add(mesh, outline, dot);
  return visual;
}

const strategyEase = value => 1 - Math.pow(1 - clampf(value, 0, 1), 3);

function settleStrategyAnimation() {
  if (!strategyAnimation) return;
  for (const item of strategyAnimation.layers) item.object.material.opacity = item.opacity;
  for (const item of strategyAnimation.fades) item.material.opacity = item.opacity;
  for (const visual of strategyAnimation.zones) {
    visual.fill.opacity = visual.fillOpacity;
    visual.outline.opacity = visual.outlineOpacity;
    visual.dot.material.opacity = visual.dotOpacity;
    visual.dot.scale.setScalar(1);
  }
  for (const label of strategyAnimation.labels) {
    label.material.opacity = label.userData.baseOpacity;
    label.position.y = label.userData.restY;
  }
  strategyAnimation.sweep.visible = false;
  strategyAnimation.settled = true;
}

function startStrategyAnimation() {
  if (!strategyAnimation) return;
  strategyAnimation.started = performance.now();
  strategyAnimation.settled = false;
  for (const item of strategyAnimation.layers) item.object.material.opacity = item.opacity;
  for (const item of strategyAnimation.fades) item.material.opacity = item.opacity;
  for (const visual of strategyAnimation.zones) {
    visual.fill.opacity = visual.fillOpacity;
    visual.outline.opacity = visual.outlineOpacity;
    visual.dot.material.opacity = visual.dotOpacity;
    visual.dot.scale.setScalar(0.96);
  }
  for (const label of strategyAnimation.labels) {
    label.material.opacity = label.userData.baseOpacity;
    label.position.y = label.userData.restY - 0.4;
  }
  strategyAnimation.sweep.visible = true;
  if (strategyReducedMotion) settleStrategyAnimation();
}

strategyMotionPreference.addEventListener?.('change', event => {
  strategyReducedMotion = DET || event.matches;
  if (strategyReducedMotion) settleStrategyAnimation();
  else if (strategyOn) startStrategyAnimation();
});

let strategyEnvironment = null;
const strategyCache = new Map();
function getStrategyEnvironment() {
  if (strategyEnvironment) return strategyEnvironment;
  const obstacles = [];
  for (let ti = 0; ti < TREE_LOD.tiers.length; ti++) {
    const tier = TREE_LOD.tiers[ti], matrices = TREE_LOD.mats[ti];
    if (!tier) continue;
    let radius = 0;
    for (const level of [1, 2, 3]) for (const part of tier.t[level].parts) {
      const vertices = part.geometry.getAttribute('position');
      for (let i = 0; i < vertices.count; i++) radius = Math.max(radius,
        Math.hypot(vertices.getX(i), vertices.getZ(i)));
    }
    // Rendered transforms include authored width clamps, variant proportions
    // and height variation. X/Z scales are equal; yaw preserves this radius.
    // Include the same crown wind envelope as treeTemplateBounds, without the
    // extra diagonal inflation of a rotated bounding box.
    for (let i = 0; i < matrices.length; i += 16) {
      const scale = Math.max(Math.hypot(matrices[i], matrices[i + 2]),
        Math.hypot(matrices[i + 8], matrices[i + 10]));
      obstacles.push({ x: matrices[i + 12], z: matrices[i + 14], radius: (radius + 0.16 * Math.SQRT2) * scale });
    }
  }
  strategyEnvironment = createShotEnvironment({ trees: obstacles, buildings: M.infra.buildings,
    terrainHeight: terrainH,
    landingAllowed: (x, z) => {
      if (kikKindAt(x, z)) return false;
      const ground = classify(x, z);
      return (ground.fair > 0.5 || ground.green > 0.5) && ground.path < 0.2;
    },
  });
  return strategyEnvironment;
}

function syncStrategyStatus() {
  const status = document.getElementById('strategyStatus');
  status.hidden = !strategyOn || currentStrategy?.status === 'playable';
  status.textContent = currentStrategy?.status === 'unavailable'
    ? 'Spellinjen saknar ett verifierbart målområde.'
    : 'Ingen fri spellinje hittades med dina klubblängder.';
}

/* One node graph for every tactical-guide material. A node's shader cache key
   includes its own id, so a graph built anew per material and per hole made
   every hole change compile fresh shaders for the same fade
   (docs/performance-plan-2026-09-23.md, 3.5 and 1.7). */
const STRATEGY_OPACITY = materialOpacity.mul(smoothstep(4, 12, cameraPosition.sub(positionWorld).length()));
function buildStrategy() {
  strategyClear();
  const cacheKey = JSON.stringify([hole, teeIdx, playerBag]);
  if (!strategyCache.has(cacheKey)) {
    if (strategyCache.size >= 128) strategyCache.clear();
    strategyCache.set(cacheKey, strategyForHole(HOLES[hole - 1], teeIdx, playerBag, getStrategyEnvironment()));
  }
  currentStrategy = strategyCache.get(cacheKey);
  syncStrategyStatus();
  strategyBtn.title = currentStrategy?.status === 'playable'
    ? 'Spellinje till fairway och green med fri väg förbi träd och byggnader'
    : 'Ingen fri spellinje hittades med dina klubblängder';
  if (!currentStrategy?.primary || !strategyOn) { drawMini(); return; }
  strategyGroup = new THREE.Group();
  strategyGroup.name = 'tactical-guide';
  strategyGroup.visible = strategyOn;

  /* The complete route is context, not decoration. A small guide marker travels
     it once; after 900 ms every strategy object is static and updateStrategy is
     a no-op, so orbiting the course pays only the overlay's draw calls. */
  const full = sampledRoute(currentStrategy.line, 0, currentStrategy.total, 4);
  const primary = sampledRoute(currentStrategy.line, 0, currentStrategy.primaryDistance, 2.5);
  const seam = strategyRibbon(full, 0.2, 0x91b398, 0.07, 0.105);
  const active = strategyRibbon(primary, 0.27, 0x8fc19a, 0.27, 0.145);
  strategyGroup.add(seam, active);

  const zoneVisuals = [];
  const labels = [];

  currentStrategy.zones.forEach((zone, index) => {
    const colour = zone.kind === 'approach' ? 0xd8bf82 : 0x9fd7aa;
    zoneVisuals.push(strategyEllipse(currentStrategy, zone, colour));
    if (index === 0) {
      const title = zone.kind === 'green'
        ? `Green · ${Math.round(zone.distance)} m`
        : `Sikta här · ${Math.round(zone.distance)} m`;
      const subtitle = zone.kind === 'green'
        ? `${zone.club?.name || 'Klubbval'} · till mitten`
        : `${zone.club?.name || 'Klubbval'} · ${Math.round(zone.remain)} m kvar`;
      labels.push(strategyLabel(title, subtitle, zone.point, '#acdcb5'));
    } else if (zone.surface !== 'green') {
      labels.push(strategyLabel(`${Math.round(zone.remain)} m kvar`, '', zone.point, '#dcc895', 0.76, true));
    }
  });
  for (const label of labels) strategyGroup.add(label);

  const fades = [{ material: seam.material, opacity: seam.userData.baseOpacity }];
  const layers = [active].map(object => ({ object, opacity: object.userData.baseOpacity }));

  const primaryHazards = lineHazards(currentStrategy.origin, currentStrategy.primary, kikKindAt);
  const hazardMaterials = [];
  if (primaryHazards.length) {
    const hazard = primaryHazards[0];
    const point = pointAlongLine(currentStrategy.line, hazard.from);
    const ring = [];
    for (let i = 0; i < 40; i++) {
      const angle = i / 40 * TAU;
      ring.push([point[0] + Math.cos(angle) * 7, point[1] + Math.sin(angle) * 7]);
    }
    const pulse = strategyLine(ring.concat([ring[0]]), hazard.type === 'vatten' ? 0x7bc2d5 : 0xd8bd82, 0.34, 0.2);
    hazardMaterials.push({ material: pulse.material, opacity: pulse.userData.baseOpacity });
    strategyGroup.add(pulse);
  }

  const sweepMaterial = new THREE.MeshBasicNodeMaterial({ color: 0xdaf1df, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide });
  const sweep = new THREE.Mesh(new THREE.CircleGeometry(0.82, 20), sweepMaterial);
  sweep.rotation.x = -Math.PI / 2; sweep.renderOrder = 8; sweep.visible = false;
  sweep.position.set(currentStrategy.origin[0], terrainH(currentStrategy.origin[0], currentStrategy.origin[1]) + 0.24, currentStrategy.origin[1]);
  strategyGroup.add(sweep);

  strategyAnimation = {
    started: performance.now(), settled: false, layers,
    fades: fades.concat(hazardMaterials), zones: zoneVisuals, labels,
    sweep, primaryDistance: currentStrategy.primaryDistance, line: currentStrategy.line,
    arcCount: 0,
  };
  // The tactical target must give way to the physical cup up close. Read the
  // material's animated opacity so this also preserves the entrance animation.
  strategyGroup.traverse(object => {
    if (object.material) object.material.opacityNode = STRATEGY_OPACITY;
  });
  scene.add(strategyGroup);
  startStrategyAnimation();
  drawMini();
}

/* THE TARGET'S CARD STAYS A CARD (2 November). The label is a sprite 30 m wide in
   the world: from the tee, 150 m off, a card; from the Green view, close over
   the green, a dark slab across the middle of the screen covering the very
   green it named. Each frame it is drawn at most this share of the screen's
   height wide (0.26 is about 280 px at 1080), and stands 44 px above its
   target on screen, clear of the pin's marker. ?labelcap=0 is the before. */
const STRATEGY_LABEL_SCREEN = Object.freeze({ full: 0.26, quiet: 0.12 }), STRATEGY_LABEL_GAP_PX = 44;
/* the least share of the view's height a card is drawn at: below it the words are a smudge
   (from above, 7 December), and the HUD's own chip says them (ui/detailed-hud.mjs) */
const STRATEGY_LABEL_LEAST = 0.02;
const STRATEGY_LABEL_CAP = new URLSearchParams(location.search).get('labelcap') !== '0';
function fitStrategyLabels() {
  if (!STRATEGY_LABEL_CAP || !strategyAnimation || !strategyOn) return;
  const halfTan = Math.tan(camera.fov * Math.PI / 360);
  for (const label of strategyAnimation.labels) {
    const u = label.userData;
    if (!u.worldW) continue;
    const distance = camera.position.distanceTo(label.position);
    /* the widest the card may be here: maxScreen of the screen's height, in metres at this distance */
    const f = Math.min(1, u.maxScreen * 2 * halfTan * distance / u.worldW);
    label.scale.set(u.worldW * f, u.worldH * f, 1);
    label.visible = u.worldH * f / (2 * halfTan * distance) >= STRATEGY_LABEL_LEAST;
    /* it stands a gap of STRATEGY_LABEL_GAP_PX on screen above its target, clear of the pin's marker */
    const metresPerPixel = 2 * halfTan * distance / Math.max(1, renderer.domElement.clientHeight || innerHeight);
    u.restY = u.groundY + u.worldH * f * 0.5 + STRATEGY_LABEL_GAP_PX * metresPerPixel;
    if (strategyAnimation.settled || strategyReducedMotion) label.position.y = u.restY;
  }
}

function updateStrategy(now) {
  if (!strategyAnimation || !strategyOn || strategyReducedMotion || strategyAnimation.settled) return;
  const elapsed = now - strategyAnimation.started;
  const targetFade = strategyEase((elapsed - 180) / 480);
  for (const visual of strategyAnimation.zones) {
    visual.dot.scale.setScalar(0.96 + targetFade * 0.04);
  }
  for (const label of strategyAnimation.labels) {
    label.position.y = label.userData.restY - (1 - targetFade) * 0.4;
  }

  if (elapsed < 900) {
    const travel = strategyEase(elapsed / 820);
    const point = pointAlongLine(strategyAnimation.line, strategyAnimation.primaryDistance * travel);
    strategyAnimation.sweep.position.set(point[0], terrainH(point[0], point[1]) + 0.24, point[1]);
    const pulse = Math.sin(Math.PI * clampf(elapsed / 900, 0, 1));
    strategyAnimation.sweep.scale.setScalar(0.72 + pulse * 0.28);
  } else {
    settleStrategyAnimation();
  }
}

strategyBtn.onclick = () => {
  strategyOn = !strategyOn;
  strategyBtn.classList.toggle('on', strategyOn);
  strategyBtn.setAttribute('aria-pressed', String(strategyOn));
  try { localStorage.setItem(STRATEGY_KEY, strategyOn ? 'on' : 'off'); }
  catch { /* local preference is optional */ }
  if (strategyGroup) strategyGroup.visible = strategyOn;
  if (strategyOn) {
    if (strategyGroup) startStrategyAnimation();
    else buildStrategy();
  }
  syncStrategyStatus();
  drawMini();
  toast(strategyOn ? currentStrategy?.primary
    ? 'Spellinje på · följ den ljusa linjen till målområdet'
    : 'Ingen fri spellinje hittades med dina klubblängder' : 'Spellinje av');
};

/* ------------------------------------------------------------ live GPS
   WGS84 fixes enter through the exact flat-earth frame declared by every pack.
   Hole changes use a 28 m hysteresis so two adjacent fairways cannot make the
   UI flicker. GPS is opt-in per visit and never starts from stored state. */
const gpsState = { active: false, watchId: null, point: null, accuracy: null, follow: true, firstFix: true };
let gpsGroup = null;
const gpsBtn = document.getElementById('gpsBtn');
const mobileGpsBtn = document.getElementById('mobileGpsToggle');
const gpsStatus = document.getElementById('gpsStatus');
const gpsStatusText = document.getElementById('gpsStatusText');
const gpsFollowBtn = document.getElementById('gpsFollowBtn');

function syncGpsUi(state, detail) {
  gpsStatus.hidden = false;
  gpsStatus.dataset.state = state;
  gpsStatusText.textContent = detail;
  gpsBtn.classList.toggle('on', gpsState.active);
  mobileGpsBtn?.classList.toggle('on', gpsState.active);
  gpsFollowBtn.classList.toggle('on', gpsState.follow);
  gpsFollowBtn.setAttribute('aria-pressed', String(gpsState.follow));
  gpsFollowBtn.setAttribute('aria-label', gpsState.follow ? 'Kameran följer dig · tryck för att släppa' : 'Följ min position');
  gpsFollowBtn.title = gpsFollowBtn.getAttribute('aria-label');
  /* no fix, no camera to steer: the button only exists while there is a position */
  gpsFollowBtn.hidden = !gpsState.active;
  document.body.classList.toggle('gps-on', gpsState.active);
}

function gpsMarkerClear() {
  if (!gpsGroup) return;
  scene.remove(gpsGroup);
  gpsGroup.traverse(object => { object.geometry?.dispose?.(); object.material?.dispose?.(); });
  gpsGroup = null;
}

function drawGpsMarker() {
  gpsMarkerClear();
  if (!gpsState.point) return;
  const [x, z] = gpsState.point, y = terrainH(x, z);
  const radius = clampf(gpsState.accuracy || 6, 3, 60);
  gpsGroup = new THREE.Group(); gpsGroup.name = 'live-gps-position';
  const ring = [];
  for (let i = 0; i < 64; i++) {
    const angle = i / 64 * TAU;
    const px = x + Math.cos(angle) * radius, pz = z + Math.sin(angle) * radius;
    ring.push(new THREE.Vector3(px, terrainH(px, pz) + 0.32, pz));
  }
  ring.push(ring[0].clone());
  const ringMat = new THREE.LineBasicNodeMaterial({ color: new THREE.Color(0x79e99b), transparent: true, opacity: 0.8, depthWrite: false });
  const ringGeometry = new THREE.BufferGeometry().setFromPoints(ring);
  ringGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(ring.length * 2), 2));
  gpsGroup.add(new THREE.Line(ringGeometry, ringMat));
  const dot = new THREE.Mesh(new THREE.SphereGeometry(1.2, 14, 10), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0xb4ffc4) }));
  dot.position.set(x, y + 1.25, z); gpsGroup.add(dot);
  scene.add(gpsGroup);
}

/* the hole view: behind and above the player, looking up the line to the
   green, high and far enough back that both the player and the green are in
   frame however far apart they are -- the picture every GPS app opens on,
   here with the real ground so the slope reads in the shading. The framing
   is set once per fix; later fixes only translate the camera, so a pinch or
   a drag to look closer survives walking. */
function focusGps(instant = false) {
  if (!gpsState.point) return;
  const h = HOLES[hole - 1], p = gpsState.point, target = h.green.c;
  const dx = target[0] - p[0], dz = target[1] - p[1], length = Math.hypot(dx, dz) || 1;
  const fx = dx / length, fz = dz / length;
  const back = 34 + length * 0.2, up = 18 + length * 0.14;
  /* the frame centre sits 7° above the player, so the player stands just over
     the sheet at the bottom of a phone screen and the green has the rest */
  const aim = Math.max(10, up / Math.tan(Math.atan2(up, back) - 7 * Math.PI / 180) - back);
  const px = p[0] - fx * back - fz * 8, pz = p[1] - fz * back + fx * 8;
  const ax = p[0] + fx * aim, az = p[1] + fz * aim;
  flyTo(V3(px, Math.max(terrainH(px, pz) + 12, terrainH(p[0], p[1]) + up), pz),
        V3(ax, terrainH(ax, az) + 3, az),
        instant || RMOTION ? 0 : 1.1);
}

function receiveGps(position) {
  if (!gpsState.active) return;
  const local = gpsToLocal(position.coords, GEO);
  const nearby = nearestHole(local, HOLES, hole);
  const accuracy = Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : 0;
  if (!nearby || nearby.distance > 450) {
    gpsState.point = null; gpsState.accuracy = accuracy;
    gpsMarkerClear();
    syncGpsUi('error', nearby ? `${Math.round(nearby.distance)} m från närmaste hål` : 'Positionen ligger utanför banan');
    if (kik) kikRender();
    return;
  }

  const previous = gpsState.point;
  gpsState.point = local; gpsState.accuracy = accuracy;
  if (nearby.distance <= 120 && nearby.hole !== hole) goHole(nearby.hole, false);
  drawGpsMarker();
  const weak = accuracy > 35 ? ' · svag noggrannhet' : '';
  syncGpsUi('live', `Hål ${nearby.hole} · ±${Math.max(1, Math.round(accuracy))} m${weak}`);
  if (gpsState.follow) {
    if (gpsState.firstFix || !previous) focusGps();
    else {
      const dx = local[0] - previous[0], dz = local[1] - previous[1];
      const dy = terrainH(local[0], local[1]) - terrainH(previous[0], previous[1]);
      camera.position.add(V3(dx, dy, dz)); controls.target.add(V3(dx, dy, dz)); camTween.on = false;
    }
  }
  gpsState.firstFix = false;
  if (kik) kikRender();
  drawMini();
}

function gpsFailure(error) {
  if (!gpsState.active) return;
  if (gpsState.watchId !== null) navigator.geolocation.clearWatch(gpsState.watchId);
  gpsState.watchId = null; gpsState.active = false; gpsState.point = null;
  gpsMarkerClear();
  const detail = error?.code === 1 ? 'Platsåtkomst nekades · tillåt plats i webbläsaren'
    : error?.code === 2 ? 'Ingen GPS-position hittades'
      : 'GPS svarade inte · försök igen';
  syncGpsUi('error', detail);
}

function startGps() {
  if (!navigator.geolocation) {
    syncGpsUi('error', 'Den här webbläsaren saknar platsåtkomst');
    return;
  }
  gpsState.active = true; gpsState.firstFix = true;
  syncGpsUi('waiting', 'Söker din position…');
  setKik(true, true);
  try {
    gpsState.watchId = navigator.geolocation.watchPosition(receiveGps, gpsFailure, {
      enableHighAccuracy: true, maximumAge: 4000, timeout: 15000,
    });
  } catch (error) { gpsFailure(error); }
}

function stopGps(announce = true) {
  if (gpsState.watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(gpsState.watchId);
  gpsState.watchId = null; gpsState.active = false; gpsState.point = null; gpsState.firstFix = true;
  gpsMarkerClear();
  gpsStatus.hidden = true;
  gpsBtn.classList.remove('on'); mobileGpsBtn?.classList.remove('on');
  document.body.classList.remove('gps-on');
  if (kik) kikRender();
  if (announce) toast('GPS-läge avslutat · Kikaren står kvar');
}

const toggleGps = () => gpsState.active ? stopGps() : startGps();
gpsBtn.onclick = toggleGps;
if (mobileGpsBtn) mobileGpsBtn.onclick = toggleGps;
document.getElementById('gpsStopBtn').onclick = () => stopGps();
gpsFollowBtn.onclick = () => {
  gpsState.follow = !gpsState.follow;
  syncGpsUi(gpsState.point ? 'live' : 'waiting', gpsStatusText.textContent);
  if (gpsState.follow) focusGps();
};
addEventListener('pagehide', () => {
  if (gpsState.watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(gpsState.watchId);
});

/* --------------------------------------------------------------- kikaren
   Tap the course and get what a caddie would say. The ball starts on the
   current tee; a long press (or "Mät härifrån") moves it to where you pressed,
   a tap measures to the tapped point. Always on the card: front, centre and
   back of the green from the ball, what the straight line to it crosses, and
   the layups that leave a full approach. For a tapped point: the distance, the
   climb, what the ball lands in, every hazard the shot crosses with the layup
   that stays short and the carry that clears it, and the plays-like number with
   its parts -- slope a metre per metre, wind from a live reading, temperature
   off 21 °C. The arithmetic and its tests live in engine/rangefinder.js and
   engine/weather.js. The ray marches terrainH so a tree canopy cannot steal the
   hit. */
let kik = false, kikGroup = null, kikPt = null, kikBall = null, kikWx = null, kikWxBusy = false;
const kikBtn = document.getElementById('rangeBtn');
const kikOut = document.getElementById('kikOut');
/* the readout is three surfaces, not one card: the green distances in a stack
   at the screen's edge, the tapped distance floating at the point itself, and
   the sheet with everything else -- which on a phone rests as a single row so
   the course stays in view. Each is rewritten only when its text changes, so a
   GPS fix every few seconds never resets a sheet someone is reading. */
const kikGreen = document.getElementById('kikGreen');
const kikTag = document.getElementById('kikTag');
const kikTagBox = kikTag.querySelector('.kt-box');
const kikTagV = new THREE.Vector3();
const kikTagXY = { x: NaN, y: NaN, visible: false };
const kikHtml = new Map();
const kikSwap = (el, html) => { if (kikHtml.get(el) !== html) { el.innerHTML = html; kikHtml.set(el, html); } };
function kikSheet(open) {
  kikOut.classList.toggle('open', open);
  kikOut.querySelector('.kik-head')?.setAttribute('aria-expanded', String(open));
}
function setKik(on, quiet = false) {
  kik = Boolean(on);
  kikBtn.classList.toggle('on', kik);
  const toolHint = document.getElementById('toolHint');
  if (toolHint) {
    toolHint.style.display = kik ? 'block' : '';
    toolHint.textContent = kik
      ? 'Kikaren aktiv · tryck för mål, håll kvar för boll'
      : 'Tryck på banan för att mäta med Kikaren';
  }
  if (!kik) { kikClear(); return; }
  if (!quiet) toast('Tryck på banan för att mäta · håll kvar för att flytta bollen');
  kikRender();
}
kikBtn.onclick = () => setKik(!kik);
function kikClear() {
  kikErase();
  kikPt = null; kikBall = null;
  kikOut.classList.remove('show');
  kikGreen.classList.remove('show');
  kikTag.hidden = true; kikTagXY.visible = false;
  const toolHint = document.getElementById('toolHint');
  if (toolHint && !kik) toolHint.style.display = '';
}
function kikErase() {
  if (!kikGroup) return;
  scene.remove(kikGroup);
  kikGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  kikGroup = null;
}
function groundHit(clientX, clientY) {
  camera.updateMatrixWorld(true);
  const rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2(clientX / innerWidth * 2 - 1, -(clientY / innerHeight) * 2 + 1), camera);
  const o = rc.ray.origin, d = rc.ray.direction;
  for (let t = 2; t < 5200; t += 3) {
    if (o.y + d.y * t - terrainH(o.x + d.x * t, o.z + d.z * t) < 0) {
      let a = t - 3, b = t;
      for (let i = 0; i < 14; i++) {
        const m = (a + b) / 2;
        if (o.y + d.y * m - terrainH(o.x + d.x * m, o.z + d.z * m) < 0) b = m; else a = m;
      }
      const tm = (a + b) / 2;
      return [o.x + d.x * tm, o.z + d.z * tm];
    }
  }
  return null;
}
/* the live reading for this course: fetched once the course is up (for the
   flags) or when the card first opens, again when the half-hour cache has run
   out, never twice at once */
function kikWeather() {
  if (kikWxBusy || !GEO.origin) return;
  if (kikWx && Number.isFinite(kikWx.fetchedAt) && Date.now() - kikWx.fetchedAt < WEATHER_TTL_MS) return;
  kikWxBusy = true;
  fetchWeather(GEO.origin.lat, GEO.origin.lon)
    .then(w => {
      kikWxBusy = false;
      if (!w || w === kikWx) return;
      kikWx = w;
      if (FLAG_WIND.source !== 'url') setFlagWind(w.windFromDeg, w.windMs, w.stale ? 'stale' : w.source, w.gustMs);
      /* a new reading may change Nu's sky */
      if (lightChoice === 'nu') applyNu();
      if (kik) kikRender();
    })
    .catch(() => { kikWxBusy = false; });
}
/* what a straight shot crosses: water at its own level, sand */
function kikKindAt(x, z) {
  for (const w of WI.at(x, z)) if (!w.stream && ringSD(x, z, w.ring) < 0 && terrainH(x, z) < w.level + 0.3) return 'vatten';
  for (const b of BI.at(x, z)) if (pointInBunker(x, z, b, inRing)) return 'bunker';
  return null;
}
function kikLie(x, z, y) {
  let over = false;
  for (const w of WI.at(x, z)) if (!w.stream && ringSD(x, z, w.ring) < 0 && y < w.level + 0.3) over = true;
  if (over) return 'vatten';
  const c = classify(x, z);
  return c.green > 0.5 ? 'green' : c.waste > 0.4 ? 'sandmark' : c.sand > 0.4 ? 'bunker' : c.tee > 0.5 ? 'tee' : c.fair > 0.4 ? 'fairway'
       : c.path > 0.4 ? 'stig' : c.forest > 0.5 ? 'skog' : 'ruff';
}
/* every number on the card, with no DOM in it, so the harness can ask for the
   same thing: V3D.rangefinder(origin, target) */
function kikCompute(origin = null, target = null) {
  const h = HOLES[hole - 1];
  const mk = h.tees.marks[teeIdx] || h.tees.marks[0];
  const gpsOrigin = !origin && gpsState.active && gpsState.point ? gpsState.point : null;
  const o = origin || gpsOrigin || kikBall || mk.c;
  const fromGps = Boolean(gpsOrigin);
  const fromTee = !origin && !gpsOrigin && !kikBall;
  const oy = terrainH(o[0], o[1]);
  const wx = kikWx;
  const bTo = p => compassBearing(o[0], o[1], p[0], p[1]);
  const windFor = p => (wx ? windAlong(bTo(p), wx.windFromDeg, wx.windMs) : { head: 0, cross: 0 });
  const tempC = wx ? wx.tempC : null;
  const green = greenDistances(o, h.green);
  const gc = h.green.c;
  const gWind = windFor(gc);
  const toGreen = { dist: green.centre, dh: terrainH(gc[0], gc[1]) - oy, hazards: lineHazards(o, gc, kikKindAt), wind: gWind };
  toGreen.plays = playsLike({ dist: toGreen.dist, dh: toGreen.dh, head: gWind.head, tempC });
  const t = target || kikPt;
  let shot = null;
  if (t) {
    const dist = Math.hypot(t[0] - o[0], t[1] - o[1]);
    const ty = terrainH(t[0], t[1]);
    const wind = windFor(t);
    shot = { target: t, dist, dh: ty - oy, lie: kikLie(t[0], t[1], ty), hazards: lineHazards(o, t, kikKindAt), wind,
             plays: playsLike({ dist, dh: ty - oy, head: wind.head, tempC }) };
  }
  return { origin: o, fromTee, fromGps, gpsAccuracy: fromGps ? gpsState.accuracy : null,
           tee: TEE_NAMES[teeIdx], green, toGreen, layups: layupTargets(green.centre), shot, weather: wx };
}
function kikClubAdvice(r) {
  const playsDistance = r.shot ? r.shot.plays.total : r.toGreen.plays.total;
  const advice = recommendClub(playsDistance, playerBag);
  if (!advice) return '';
  const delta = advice.delta;
  const context = advice.beyondBag
    ? 'Green är utom räckhåll · välj en säker landningsyta'
    : Math.abs(delta) <= 6
      ? `Bra match för ${Math.round(playsDistance)} m spelas-som`
      : delta > 0
        ? `${Math.round(delta)} m kort i full carry`
        : `Kan gå ${Math.round(Math.abs(delta))} m långt`;
  return `<div class="kik-recommend">
    <div class="kik-club">${htmlEsc(advice.club.name)}</div>
    <div class="kik-club-copy"><b>${advice.club.carry} m carry</b><span>${context}</span></div>
    <button class="kik-btn" data-act="bag" aria-label="Ändra klubbor">Ändra</button>
  </div>`;
}
function kikRender() {
  kikWeather();
  const r = kikCompute();
  const m = v => `${Math.round(v)}`;
  const sgn = v => (v > 0 ? '+' : '−') + m(Math.abs(v));
  const parts = p => {
    const s = [];
    if (Math.abs(p.slope) >= 1) s.push(`${sgn(p.slope)} höjd`);
    if (Math.abs(p.wind) >= 1) s.push(`${sgn(p.wind)} vind`);
    if (Math.abs(p.temp) >= 1) s.push(`${sgn(p.temp)} temp`);
    return s.length ? ` <small>(${s.join(', ')})</small>` : '';
  };
  const haz = H => H.map(z => z.type === 'vatten'
    ? `<span class="kik-haz water">vatten · kort om <b>${m(z.from)}</b> · bär <b>${m(z.to)}</b> m</span>`
    : `<span class="kik-haz sand">bunker <b>${m(z.from)}–${m(z.to)}</b> m</span>`).join('<br>');

  /* the green: back over centre over front, the way it lies ahead of the ball */
  kikSwap(kikGreen, r.green.front !== null
    ? `<div class="kg-row back"><i>Bak</i><b>${m(r.green.back)}</b></div>` +
      `<div class="kg-row mid"><i>Mitt</i><b>${m(r.green.centre)}<em>m</em></b></div>` +
      `<div class="kg-row front"><i>Fram</i><b>${m(r.green.front)}</b></div>`
    : `<div class="kg-row mid"><i>Green</i><b>${m(r.green.centre)}<em>m</em></b></div>`);
  kikGreen.classList.add('show');

  /* the tapped point carries its own number, where the eye already is */
  const s = r.shot;
  if (s) {
    const rise = Math.abs(s.dh) >= 1 ? ` · ${m(Math.abs(s.dh))} m ${s.dh > 0 ? 'upp' : 'ned'}` : '';
    const over = s.hazards.length ? ` · över ${s.hazards.some(z => z.type === 'vatten') ? '<u>vatten</u>' : 'bunker'}` : '';
    kikSwap(kikTagBox, `<b>${m(s.dist)}<em>m</em></b><span>spelas <i>${m(s.plays.total)}</i>${rise}${over} · ${s.lie}</span>`);
    kikTag.hidden = false;
    kikTagUpdate();
  } else { kikTag.hidden = true; kikTagXY.visible = false; }

  /* the sheet: head, the row that is always shown, the rest behind a tap on a phone */
  const originLabel = r.fromGps ? `GPS · ±${Math.max(1, Math.round(r.gpsAccuracy || 0))} m`
    : r.fromTee ? `från tee ${r.tee}` : 'från bollen';
  let html = `<div class="kik-grab"></div><div class="kik-head" role="button" tabindex="0" aria-expanded="${kikOut.classList.contains('open')}">` +
             `<b>Kikaren</b><span class="${r.fromGps ? 'kik-live' : ''}">${originLabel}</span>` +
             `${r.fromTee || r.fromGps ? '' : '<button class="kik-btn" data-act="tee">Från tee</button>'}` +
             `<svg class="kik-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 14l6-6 6 6"/></svg></div>`;
  html += '<div class="kik-peek">';
  if (s) {
    html += `<div class="kik-line"><span>Till punkten <b>${m(s.dist)}</b> m · spelas som <b>${m(s.plays.total)}</b>${parts(s.plays)} · ${s.lie}</span>` +
            `<button class="kik-btn" data-act="ball">Mät härifrån</button></div>`;
    if (s.hazards.length) html += `<div class="kik-row">${haz(s.hazards)}</div>`;
  } else {
    html += `<div class="kik-line"><span>Till green spelas som <b>${m(r.toGreen.plays.total)}</b> m${parts(r.toGreen.plays)}</span></div>`;
    if (r.toGreen.hazards.length) html += `<div class="kik-row">På linjen: ${haz(r.toGreen.hazards)}</div>`;
  }
  html += kikClubAdvice(r);
  html += '</div><div class="kik-body">';
  if (r.layups.length) html += `<div class="kik-row">Lägg upp: ${r.layups.map(l => `${l.remain} m kvar → <b>${m(l.shot)}</b> m`).join(' · ')}</div>`;
  html += kikWxLine(r);
  html += '</div>';
  kikSwap(kikOut, html);
  kikOut.classList.add('show');
  kikDraw(r);
}
/* the floating number follows its point through every camera move; off screen
   it fades rather than sticking to an edge */
function kikTagUpdate() {
  if (!kik || !kikPt || kikTag.hidden) return;
  const v = kikTagV.set(kikPt[0], terrainH(kikPt[0], kikPt[1]) + 1.1, kikPt[1]).project(camera);
  const off = v.z > 1 || v.x < -1.04 || v.x > 1.04 || v.y < -1.04 || v.y > 1.04;
  kikTag.style.opacity = off ? '0' : '1';
  kikTagXY.visible = !off;
  if (off) return;
  const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
  kikTagXY.x = x; kikTagXY.y = y;
  kikTag.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
}
function kikWxLine(r) {
  const w = r.weather;
  if (!w) return `<div class="kik-wx">Ingen vinddata${typeof navigator !== 'undefined' && navigator.onLine === false ? ' (offline)' : ''} · spelas-som räknar bara höjd</div>`;
  const rel = r.shot ? r.shot.wind : r.toGreen.wind;
  const relTxt = Math.abs(rel.head) >= 0.5 ? `${rel.head > 0 ? 'motvind' : 'medvind'} ${Math.abs(rel.head).toFixed(1)}` : 'sidvind';
  const t = w.time ? w.time.slice(11, 16) : '';
  return `<div class="kik-wx">${weatherWord(w.code)} · vind <b>${w.windMs.toFixed(1)} m/s</b> från ${compassName(w.windFromDeg)} (${relTxt})` +
         ` · ${Math.round(w.tempC)} °C${t ? ` · ${t}` : ''}${w.stale ? ' · gammal avläsning' : ''}</div>`;
}
/* the shot in the scene: the arc from the ball to the point, a tick where each
   hazard starts and ends, and the ball itself when it is not on the tee */
function kikDraw(r) {
  kikErase();
  kikGroup = new THREE.Group();
  kikGroup.name = 'kikaren';
  const [ox, oz] = r.origin, oy = terrainH(ox, oz);
  if (!r.fromTee && !r.fromGps) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0xffffff) }));
    ball.position.set(ox, oy + 0.7, oz);
    kikGroup.add(ball);
  }
  if (r.shot) {
    const [tx, tz] = r.shot.target, ty = terrainH(tx, tz), dist = r.shot.dist;
    const P = [];
    const rise = Math.min(30, 4 + dist * 0.055);
    for (let i = 0; i <= 30; i++) {
      const f = i / 30;
      const x = ox + (tx - ox) * f, z = oz + (tz - oz) * f;
      P.push(new THREE.Vector3(x, oy + (ty - oy) * f + Math.sin(f * Math.PI) * rise, z));
    }
    const arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(P),
      new THREE.LineBasicNodeMaterial({ color: new THREE.Color(0xffdf8a), transparent: true, opacity: 0.95 }));
    arc.name = 'kikaren-shot';
    kikGroup.add(arc);
    const mark = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0xffdf8a) }));
    mark.position.set(tx, ty + 0.9, tz);
    kikGroup.add(mark);
    const ux = (tx - ox) / dist, uz = (tz - oz) / dist;
    for (const z of r.shot.hazards) {
      const col = new THREE.Color(z.type === 'vatten' ? 0x4bb4d8 : 0xe2cf9a);
      for (const s of [z.from, z.to]) {
        const x = ox + ux * s, zz = oz + uz * s, y = terrainH(x, zz);
        kikGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, y + 0.2, zz), new THREE.Vector3(x, y + 4, zz)]),
          new THREE.LineBasicNodeMaterial({ color: col })));
      }
    }
  }
  scene.add(kikGroup);
}
function kikMeasure(clientX, clientY) {
  const hit = groundHit(clientX, clientY);
  if (!hit) return;
  kikPt = hit;
  kikRender();
}
function kikPlaceBall(clientX, clientY) {
  const hit = groundHit(clientX, clientY);
  if (!hit) return;
  if (gpsState.active) stopGps(false);
  kikBall = hit;
  toast('Bollen ligger här nu · tryck för att mäta');
  kikRender();
}
kikOut.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) {
    if (e.target.closest('.kik-head')) kikSheet(!kikOut.classList.contains('open'));
    return;
  }
  if (b.dataset.act === 'tee') kikBall = null;
  else if (b.dataset.act === 'ball' && kikPt) { if (gpsState.active) stopGps(false); kikBall = kikPt; kikPt = null; }
  else if (b.dataset.act === 'bag') { openBag(); return; }
  kikRender();
});
kikOut.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.kik-head') && !e.target.closest('[data-act]')) {
    e.preventDefault(); kikSheet(!kikOut.classList.contains('open'));
  }
});
/* ------------------------------------------------- greengrid (minimalist broadcast & slope visualization)
   Tour-grade green reading inspired by Trackman and PGA Tour 2K:
   - High-density terrain-conforming grid lines with translucent pearl-white wireframe and smooth edge-feathering
   - Contour-synchronized luminous directional slope pulses gliding downhill along the fall line
   - Adaptive elongation and velocity scaling proportional to slope break
   - Refined concentric pin proximity target rings with compass crosshairs */
let gridOn = false;
let gridGroup = null;
/* the beads are drawn by ui/green-beads.mjs, as in Spela (?greengrid=before: the old bead) */
let gridBeads = null;
const GRID_BEADS_LOOK = greenBeadsLook(location.search);

function getSlopeAt(x, z) {
  const delta = 0.45;
  const hL = terrainH(x - delta, z);
  const hR = terrainH(x + delta, z);
  const hD = terrainH(x, z - delta);
  const hU = terrainH(x, z + delta);
  const gx = (hR - hL) / (delta * 2);
  const gz = (hU - hD) / (delta * 2);
  const s = Math.hypot(gx, gz);
  const dirX = s > 1e-4 ? -gx / s : 0;
  const dirZ = s > 1e-4 ? -gz / s : 0;
  return { gx, gz, s, dirX, dirZ };
}

// Tour-grade continuous slope heatmap palette:
// Azure/Cyan (0-1.5%) -> Emerald Green (1.5-3.5%) -> Golden Amber (3.5-5.5%) -> Tangerine (5.5-8.0%) -> Vivid Crimson (>8.0%)
function slopeColor(s) {
  if (s < 0.015) {
    // 0 - 1.5%: Calm Azure Cyan (Flat / Minimal break)
    const t = clampf(s / 0.015, 0, 1);
    return [0.08 + t * 0.04, 0.68 + t * 0.18, 0.96 - t * 0.12];
  } else if (s < 0.035) {
    // 1.5% - 3.5%: Lush Tour Emerald / Mint (Gentle break)
    const t = (s - 0.015) / 0.02;
    return [0.12 + t * 0.10, 0.86 + t * 0.06, 0.84 - t * 0.52];
  } else if (s < 0.055) {
    // 3.5% - 5.5%: Golden Amber / Warm Yellow (Moderate break)
    const t = (s - 0.035) / 0.02;
    return [0.22 + t * 0.74, 0.92 - t * 0.10, 0.32 - t * 0.18];
  } else if (s < 0.080) {
    // 5.5% - 8.0%: Bright Tangerine / Orange (Heavy break)
    const t = (s - 0.055) / 0.025;
    return [0.96 + t * 0.02, 0.82 - t * 0.34, 0.14 - t * 0.04];
  } else {
    // > 8.0%: Rich Vivid Crimson (Severe slope)
    const t = clampf((s - 0.080) / 0.03, 0, 1);
    return [0.98, 0.48 - t * 0.30, 0.10 + t * 0.08];
  }
}

function gridClear() {
  if (gridGroup) {
    scene.remove(gridGroup);
    gridGroup.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material.dispose();
      }
    });
    gridGroup = null;
  }
  gridBeads = null;
}

function updateGreenGrid(dt, now) {
  gridBeads?.update(now * 0.001, cameraMotionPreference.matches, camera);
}

function buildGreenGrid() {
  gridClear();
  const h = HOLES[hole - 1];
  if (!h || !h.green || !h.green.ring) return;

  const ring = h.green.ring;
  const bb = ringBBox(ring);
  const pad = 1.0;
  const x0 = bb.x0 - pad, x1 = bb.x1 + pad;
  const z0 = bb.z0 - pad, z1 = bb.z1 + pad;
  const width = x1 - x0;
  const depth = z1 - z0;

  const CELL = 1.0;
  const nx = Math.max(8, Math.ceil(width / CELL));
  const nz = Math.max(8, Math.ceil(depth / CELL));
  const dx = width / nx;
  const dz = depth / nz;

  gridGroup = new THREE.Group();
  gridGroup.renderOrder = 7;

  const linePositions = [];
  const lineColors = [];
  const beadsList = [];

  let totalSlope = 0;
  let maxSlope = 0;
  let slopeCount = 0;

  // 1. Grid Lines: Heatmap-colored wireframe conforming to terrain with perimeter feathering
  const SUB = 2; // Subdivide each 1m cell into 2 segments for smooth terrain conformance
  const stepX = dx / SUB;
  const stepZ = dz / SUB;

  // Lines along X
  for (let j = 0; j <= nz; j++) {
    const z = z0 + j * dz;
    for (let i = 0; i < nx * SUB; i++) {
      const ax = x0 + i * stepX;
      const bx = ax + stepX;
      const mx = (ax + bx) * 0.5;
      const sd = ringSD(mx, z, ring);
      if (sd > 0.40) continue;

      const edgeFade = clampf((-sd + 0.25) / 0.75, 0.0, 1.0);
      if (edgeFade <= 0.02) continue;

      const slopeA = getSlopeAt(ax, z);
      const slopeB = getSlopeAt(bx, z);
      const colA = slopeColor(slopeA.s).map(c => c * edgeFade);
      const colB = slopeColor(slopeB.s).map(c => c * edgeFade);

      const ay = meshH(ax, z) + 0.030;
      const by = meshH(bx, z) + 0.030;

      linePositions.push(ax, ay, z, bx, by, z);
      lineColors.push(...colA, ...colB);
    }
  }

  // Lines along Z
  for (let i = 0; i <= nx; i++) {
    const x = x0 + i * dx;
    for (let j = 0; j < nz * SUB; j++) {
      const az = z0 + j * stepZ;
      const bz = az + stepZ;
      const mz = (az + bz) * 0.5;
      const sd = ringSD(x, mz, ring);
      if (sd > 0.40) continue;

      const edgeFade = clampf((-sd + 0.25) / 0.75, 0.0, 1.0);
      if (edgeFade <= 0.02) continue;

      const slopeA = getSlopeAt(x, az);
      const slopeB = getSlopeAt(x, bz);
      const colA = slopeColor(slopeA.s).map(c => c * edgeFade);
      const colB = slopeColor(slopeB.s).map(c => c * edgeFade);

      const ay = meshH(x, az) + 0.030;
      const by = meshH(x, bz) + 0.030;

      linePositions.push(x, ay, az, x, by, bz);
      lineColors.push(...colA, ...colB);
    }
  }

  // 2. Cell Analysis: Contour-Synchronized Directional Slope Pulses
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const cx = x0 + (i + 0.5) * dx;
      const cz = z0 + (j + 0.5) * dz;
      const sd = ringSD(cx, cz, ring);
      if (sd > -0.05) continue; // Inside putting surface

      const { s, dirX, dirZ } = getSlopeAt(cx, cz);
      totalSlope += s;
      slopeCount++;
      if (s > maxSlope) maxSlope = s;

      // Emit directional pulses where there is a readable break; pulses along the same
      // contour tier ripple downhill in unison (greenBead's phase)
      if (s >= 0.003) {
        beadsList.push(greenBead({ cx, cz, cy: meshH(cx, cz), slope: s, dirX, dirZ, cell: Math.min(dx, dz), color: slopeColor(s) }));
      }
    }
  }

  // Create Grid Lines Mesh (Heatmap wireframe)
  if (linePositions.length > 0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(lineColors, 3));
    const mat = new THREE.LineBasicNodeMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = DEPTH_SIGN * 5;
    mat.polygonOffsetUnits = DEPTH_SIGN * 10;
    const linesMesh = new THREE.LineSegments(geo, mat);
    gridGroup.add(linesMesh);
  }

  // Create Animated Pulses InstancedMesh (Directional Luminous Streaks)
  if (beadsList.length > 0) {
    gridBeads = createGreenBeads(beadsList, { depthSign: DEPTH_SIGN, look: GRID_BEADS_LOOK });
    gridGroup.add(gridBeads.mesh);
  }

  // 3. Pin Proximity Target Rings (Broadcast silver/pearl rings around cup)
  if (h.pin) {
    const [px, pz] = h.pin;
    const ringConfigs = [
      { radius: 1.0, col: [0.96, 0.98, 1.0], opacity: 0.58, crosshairs: true },
      { radius: 2.0, col: [0.88, 0.94, 1.0], opacity: 0.30, crosshairs: false },
      { radius: 3.0, col: [0.80, 0.88, 1.0], opacity: 0.16, crosshairs: false },
    ];
    const SEGS = 48;

    for (const rc of ringConfigs) {
      const pos = [];
      for (let s = 0; s < SEGS; s++) {
        const a1 = (s / SEGS) * Math.PI * 2;
        const a2 = ((s + 1) / SEGS) * Math.PI * 2;
        const x1 = px + Math.cos(a1) * rc.radius, z1 = pz + Math.sin(a1) * rc.radius;
        const x2 = px + Math.cos(a2) * rc.radius, z2 = pz + Math.sin(a2) * rc.radius;
        pos.push(x1, meshH(x1, z1) + 0.036, z1, x2, meshH(x2, z2) + 0.036, z2);
      }

      if (rc.crosshairs) {
        for (let a = 0; a < 4; a++) {
          const ang = (a / 4) * Math.PI * 2;
          const cosA = Math.cos(ang), sinA = Math.sin(ang);
          const t1x = px + cosA * (rc.radius - 0.15), t1z = pz + sinA * (rc.radius - 0.15);
          const t2x = px + cosA * (rc.radius + 0.15), t2z = pz + sinA * (rc.radius + 0.15);
          pos.push(t1x, meshH(t1x, t1z) + 0.036, t1z, t2x, meshH(t2x, t2z) + 0.036, t2z);
        }
      }

      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const pMat = new THREE.LineBasicNodeMaterial({
        color: new THREE.Color(...rc.col),
        transparent: true,
        opacity: rc.opacity,
        depthWrite: false,
      });
      pMat.polygonOffset = true;
      pMat.polygonOffsetFactor = DEPTH_SIGN * 6;
      pMat.polygonOffsetUnits = DEPTH_SIGN * 12;
      gridGroup.add(new THREE.LineSegments(pGeo, pMat));
    }
  }

  gridGroup.traverse(object => { if (object.material) CUP_MASK.apply(object.material); });
  scene.add(gridGroup);

  // Update HUD facts with slope insights
  if (slopeCount > 0) {
    const meanSlope = (totalSlope / slopeCount) * 100;
    const maxSlopePct = maxSlope * 100;
    const factsEl = document.getElementById('facts');
    if (factsEl) {
      factsEl.innerHTML += `<br>Greenlutning: snitt <b>${meanSlope.toFixed(1)}%</b> · max <b>${maxSlopePct.toFixed(1)}%</b>`;
    }
  }
}

const gridBtn = document.getElementById('gridBtn');
gridBtn.onclick = () => {
  gridOn = !gridOn;
  gridBtn.classList.toggle('on', gridOn);
  if (gridOn) {
    buildGreenGrid();
    /* Inspect move: fly in over green to read break */
    setCam('green');
    const h = HOLES[hole - 1], c = h.green.c;
    const p = alongLine(h.line, 0.9);
    const F = [Math.sin(p.b), Math.cos(p.b)];
    const gy = terrainH(c[0], c[1]);
    flyTo(V3(c[0] - F[0] * 26, gy + 21, c[1] - F[1] * 26), V3(c[0], gy + 1, c[1]), RMOTION ? 0 : 1.4);
    toast('Greengrid aktiv · Broadcast fallinjer & lutning');
  } else {
    gridClear();
  }
};

/* a click is a click only if the pointer did not drag (OrbitControls owns drags) */
{
  let px0 = 0, py0 = 0, pt0 = 0, fingers = 0, pinched = false;
  renderer.domElement.addEventListener('pointerdown', e => {
    px0 = e.clientX; py0 = e.clientY; pt0 = performance.now();
    /* a second finger makes the gesture a pinch for as long as any finger is
       down: neither finger's release is a tap, and a slow pinch is not a long
       press -- it used to move the ball and drop GPS mode when a zoom ended */
    fingers++; if (fingers > 1) pinched = true;
    if (tour && !GRAPHICS_POLISH) endTour();
  });
  const release = () => { fingers = Math.max(0, fingers - 1); if (fingers === 0) pinched = false; };
  renderer.domElement.addEventListener('pointercancel', release);
  renderer.domElement.addEventListener('pointerup', e => {
    const wasPinch = pinched; release();
    if (wasPinch) return;
    const held = performance.now() - pt0, moved = Math.hypot(e.clientX - px0, e.clientY - py0);
    /* in kikaren a long press without a drag puts the ball where the finger is */
    if (kik && moved < 8 && held >= 450 && held < 3000) { kikPlaceBall(e.clientX, e.clientY); return; }
    if (held < 450 && moved < 8) {
      if (kik) {
        kikMeasure(e.clientX, e.clientY);
        return;
      }
      const hitSprite = getSkyHit(e.clientX, e.clientY);
      if (hitSprite) {
        if (hitSprite.userData.fac && hitSprite.userData.facility) {
          viewFacility(hitSprite.userData.facility);
        } else if (hitSprite.userData.n) {
          goHole(hitSprite.userData.n, true);
          toast(`Hål ${hitSprite.userData.n}`);
        }
      }
    }
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if (kik) return;
    const hitSprite = getSkyHit(e.clientX, e.clientY);
    if (hitSprite) {
      renderer.domElement.style.cursor = 'pointer';
      renderer.domElement.title = hitSprite.userData.fac ? (hitSprite.userData.nm || 'Facilitet') : `Hål ${hitSprite.userData.n}`;
    } else {
      renderer.domElement.style.cursor = '';
      renderer.domElement.title = '';
    }
  });
}

/* engine/keyboard-shortcuts.mjs turns a key into one of these; the menu lists
   the same table. A named view or another hole ends a flight first, the way
   the rail's own flight button does, so the new view is not fought over. */
function leaveFlightForKey() {
  if (tour) endTour({ preserveView: true });
  else if (flying > 0) stopFlight({ preserveView: true });
}
const shortcutKeys = createShortcutKeys({ holes: NHOLES, onAction: ({ type, hole: n }) => {
  if (type === 'hole') goHole(n, true);
  else if (type === 'next') goHole(hole >= NHOLES ? 1 : hole + 1, true);
  else if (type === 'prev') goHole(hole <= 1 ? NHOLES : hole - 1, true);
  else if (type === 'camera') { leaveFlightForKey(); setCam(nextInCycle(CAMERA_CYCLE, camMode)); }
  else if (type === 'light') {
    const order = [...document.querySelectorAll('#rail [data-preset]')].map(b => b.dataset.preset);
    const next = nextInCycle(order, lightChoice);
    if (next) {
      chooseLight(next);
      if (next !== 'nu') toast(document.querySelector(`#rail [data-preset="${next}"]`)?.textContent.trim() || next);
    }
  }
  else if (type === 'flight') document.getElementById('flyBtn').click();
  else if (type === 'clean') { if (tour) endTour(); else setClean(!document.body.classList.contains('clean')); }
  else if (type === 'markers') setSky(skyState + 1);
} });
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  /* Typing is not steering. A letter meant for a text field -- the chooser's
     search, a club's name in the bag -- used to reach these shortcuts too.
     Measured key by key in the chooser's search: "n" took the course behind it
     from hole 3 to 4, "p" back again, "m" cycled its markers from 2 to 0 and
     "h" put it into clean view. And while the chooser owns the screen nothing
     behind it should move at all. The body
     class is read, not `railOpen`: that is declared further down the module,
     and a key can arrive during one of the awaits in between. */
  if (e.target?.closest?.('input, textarea, select, [contenteditable]')) return;
  /* The menu drawer is a modal dialog: keys belong to it until it closes. */
  if (document.body.classList.contains('choosing') || document.getElementById('navDrawer')?.classList.contains('open')) {
    shortcutKeys.reset();
    return;
  }
  /* A held key repeats: only the arrows keep stepping holes. Held F or H
     would flicker a flight or the clean view, and a held 1 would type 11. */
  if (e.repeat && !e.key.startsWith('Arrow')) return;
  if (shortcutKeys.press(e.key) && e.key.startsWith('Arrow')) e.preventDefault();
});

/* --------------------------------------------------------------- minimap */
const mini = document.getElementById('minic'), mctx = mini.getContext('2d');
const MB = (() => {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const h of HOLES) for (const p of h.line) {
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]);
  }
  const pad = 90;
  return { x0: x0 - pad, x1: x1 + pad, z0: z0 - pad, z1: z1 + pad };
})();
const MS = Math.min(mini.width / (MB.x1 - MB.x0), mini.height / (MB.z1 - MB.z0));
const MOX = (mini.width - (MB.x1 - MB.x0) * MS) / 2, MOZ = (mini.height - (MB.z1 - MB.z0) * MS) / 2;
const MX = x => MOX + (x - MB.x0) * MS, MZ = z => MOZ + (z - MB.z0) * MS;

/* ------------------------------------------------------------------ skyltar
   Where a hole's number belongs is not a matter of taste. banguide/guide-markers.json
   measured the numbered discs on the club's own overview map at a mean 46 m from the
   hole MIDPOINT, against 185 m and 190 m from the tee and the green -- so the number
   sits at the middle of the hole, the way a Swedish oversiktskarta draws it.

   Facilities get a LETTER, not a pictogram. Somewhere under about sixteen displayed
   pixels a pictogram stops being a picture of anything and becomes a blob, and a
   letter is still a letter. K klubbhus, R rangen, O ovningsgreen. */
const SKY_R = 15, SKY_MIN = 31;
const SKY = { holes: [], fac: [] };
{
  for (const h of HOLES) SKY.holes.push({ n: h.n, f: 0.5, line: h.line, x: 0, z: 0 });
  const B = M.infra.buildings || [];
  const cb = B.find(q => q.amenity === 'clubhouse')
          || B.find(q => q.name && /golfklubb|klubbhus/i.test(q.name));
  if (cb) { const c = centroidOf(cb.ring); SKY.fac.push({ ch: 'K', nm: 'Klubbhus', x: c[0], z: c[1] }); }
  const rg = (M.scenery.range || [])[0];
  if (rg) { const c = centroidOf(rg); SKY.fac.push({ ch: 'R', nm: 'Drivingrange', x: c[0], z: c[1] }); }
  /* A putting green is a scenery green standing by the clubhouse. The ones scattered
     across the property are a short course, which is a different thing and does not
     get called an ovningsgreen: at Veckefjarden nine of the ten scenery greens are
     the korthalsbana, spread over 380 m, and one all-rings centroid would land in
     the middle of it and name it wrongly. */
  if (cb) {
    const k = SKY.fac[0];
    /* a course that NAMES its practice greens (scenery.practiceGreens -- Johannesberg,
       whose nine finishes 47 m from the clubhouse) is believed; the rest fall back
       to every scenery green within 200 m */
    const near = (M.scenery.practiceGreens || M.scenery.greens || []).map(centroidOf).filter(c => hyp(c, [k.x, k.z]) < 200);
    if (near.length) SKY.fac.push({ ch: '\u00d6', nm: '\u00d6vningsgreen',
      x: near.reduce((a, c) => a + c[0], 0) / near.length,
      z: near.reduce((a, c) => a + c[1], 0) / near.length });
  }
  skyMax = SKY.fac.length ? 2 : 1;
  if (skyState > skyMax) skyState = skyMax;
}

function skyAt(m) { const p = alongLine(m.line, m.f); m.x = p.x; m.z = p.z; }

/* Two facilities can genuinely adjoin: Veckefjarden's putting green stands 64 m from
   its clubhouse, which on this map is fourteen pixels -- one square inside the other.
   They are pushed apart ON THE MAP ONLY. The crowding belongs to the map, not to the
   ground, and moving the world markers to tidy a picture would be the wrong way round:
   at 0.22 px/m the same nudge would carry the klubbhus seventy metres off its roof. */
{
  for (const f of SKY.fac) { f.mx = MX(f.x); f.my = MZ(f.z); }
  for (let pass = 0; pass < 60; pass++) {
    let moved = false;
    for (let i = 0; i < SKY.fac.length; i++) for (let j = i + 1; j < SKY.fac.length; j++) {
      const a = SKY.fac[i], b = SKY.fac[j];
      let dx = b.mx - a.mx, dy = b.my - a.my, d = Math.hypot(dx, dy);
      if (d >= SKY_MIN) continue;
      if (d < 1e-3) { dx = 1; dy = 0; d = 1; }
      const k = (SKY_MIN - d) / (2 * d);
      a.mx -= dx * k; a.my -= dy * k; b.mx += dx * k; b.my += dy * k;
      moved = true;
    }
    if (!moved) break;
  }
}
/* A compact routing puts parallel corridors within a disc of each other, and sliding
   every offender toward its own tee -- the obvious rule -- is not enough: it cannot
   separate a SAME-direction pair, and where two holes share a loop hub it drives them
   together. So each offender moves along its OWN centreline in whichever direction buys
   the most room, worst first, and never sideways: a number that has left its corridor is
   worse than one that grazes a neighbour. A disc nothing helps is marked stuck and the
   rest carry on, which is the honest outcome on a tight routing. */
{
  SKY.holes.forEach(skyAt);
  const fixed = SKY.fac.map(f => [f.mx, f.my]);
  const room = (i, c) => {
    let d = 1e9;
    for (let j = 0; j < SKY.holes.length; j++) {
      if (j === i) continue;
      const o = SKY.holes[j];
      d = Math.min(d, Math.hypot(c[0] - MX(o.x), c[1] - MZ(o.z)));
    }
    for (const q of fixed) d = Math.min(d, Math.hypot(c[0] - q[0], c[1] - q[1]));
    /* the north arrow owns its corner of the canvas */
    if (c[0] > 314 && c[1] < 76) d = 0;
    return d;
  };
  const stuck = new Set();
  for (let pass = 0; pass < 400; pass++) {
    let wi = -1, wd = SKY_MIN;
    for (let i = 0; i < SKY.holes.length; i++) {
      if (stuck.has(i)) continue;
      const m = SKY.holes[i], d = room(i, [MX(m.x), MZ(m.z)]);
      if (d < wd) { wd = d; wi = i; }
    }
    if (wi < 0) break;
    const m = SKY.holes[wi];
    let bf = m.f, bd = wd;
    for (const df of [-0.035, 0.035]) {
      const f = Math.min(0.88, Math.max(0.12, m.f + df));
      if (f === m.f) continue;
      const p = alongLine(m.line, f);
      const d = room(wi, [MX(p.x), MZ(p.z)]);
      if (d > bd) { bd = d; bf = f; }
    }
    if (bf === m.f) { stuck.add(wi); continue; }
    m.f = bf; skyAt(m);
  }
}
/* a marker on the rim would render half off the canvas; the clamp costs a few metres
   of position and buys a whole icon (Johannesberg's klubbhus sits 9 px from the top) */
const skyXY = p => {
  const e = mini.width - SKY_R - 2;
  return [Math.min(e, Math.max(SKY_R + 2, p.mx === undefined ? MX(p.x) : p.mx)),
          Math.min(e, Math.max(SKY_R + 2, p.my === undefined ? MZ(p.z) : p.my))];
};

/* One routine draws every marker on both surfaces -- the minimap blits it, the sprite
   layer bakes it into a texture -- so a disc on the map and a disc in the world are
   the same object seen twice. The numeral shrinks for two digits: at the single-digit
   size "18" crosses the rim, which is how the engine's own design.svg sizes it too. */
function drawPuck(g, cx, cy, r, ch, o) {
  o = o || {};
  const s = String(ch);
  g.save();
  g.beginPath();
  if (o.square) {
    const a = r * 0.93, k = a * 0.36;
    g.moveTo(cx - a + k, cy - a);
    g.arcTo(cx + a, cy - a, cx + a, cy + a, k);
    g.arcTo(cx + a, cy + a, cx - a, cy + a, k);
    g.arcTo(cx - a, cy + a, cx - a, cy - a, k);
    g.arcTo(cx - a, cy - a, cx + a, cy - a, k);
    g.closePath();
  } else g.arc(cx, cy, r, 0, TAU);
  g.fillStyle = o.fill || 'rgba(14,26,18,.88)';
  g.fill();
  g.lineWidth = Math.max(1.2, r * 0.11);
  g.strokeStyle = o.stroke || 'rgba(234,243,236,.46)';
  g.stroke();
  g.fillStyle = o.ink || '#eaf3ec';
  g.font = '700 ' + (r * (s.length > 1 ? 1.00 : 1.16)).toFixed(1) + 'px Outfit,sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(s, cx, cy + r * 0.05);
  g.restore();
}

/* static layers: eighteen discs and a handful of squares do not change between
   frames, so they are painted once and blitted, the way the base map already is */
const skyNum = document.createElement('canvas'), skyFac = document.createElement('canvas');
skyNum.width = skyNum.height = skyFac.width = skyFac.height = mini.width;
function paintSky() {
  const g1 = skyNum.getContext('2d'), g2 = skyFac.getContext('2d');
  g1.clearRect(0, 0, skyNum.width, skyNum.height);
  g2.clearRect(0, 0, skyFac.width, skyFac.height);
  for (const m of SKY.holes) { const p = skyXY(m); drawPuck(g1, p[0], p[1], SKY_R, m.n); }
  for (const f of SKY.fac) { const p = skyXY(f); drawPuck(g2, p[0], p[1], SKY_R, f.ch, { square: true, ink: '#e2cf9a' }); }
}
paintSky();

/* The lake, the woods and seventeen of the eighteen holes do not change between
   frames, so they are drawn once into their own canvas and blitted. Redrawing four
   hundred polygons every frame to move one arrow is work for nothing. */
const miniBase = document.createElement('canvas');
miniBase.width = mini.width; miniBase.height = mini.height;
{
  const g = miniBase.getContext('2d');
  const path2 = (pts, close, start = true) => {
    if (start) g.beginPath();
    pts.forEach((p, i) => i ? g.lineTo(MX(p[0]), MZ(p[1])) : g.moveTo(MX(p[0]), MZ(p[1])));
    if (close) g.closePath();
  };
  g.fillStyle = '#101c14'; g.fillRect(0, 0, mini.width, mini.height);
  g.fillStyle = 'rgba(46,72,44,.85)';
  for (const area of M.veg.forest.concat(M.veg.wood)) {
    path2(area.ring ?? area, true);
    for (const island of area.innerRings ?? []) path2(island, true, false);
    g.fill('evenodd');
  }
  g.fillStyle = 'rgba(38,88,116,.95)';
  for (const w of M.water) { if (w.area < 400) continue; path2(w.ring, true); g.fill(); }
  g.fillStyle = 'rgba(68,111,62,.9)';
  for (const feature of approaches) {
    g.beginPath();
    for (const ring of feature.rings) {
      ring.forEach((p, i) => i ? g.lineTo(MX(p[0]), MZ(p[1])) : g.moveTo(MX(p[0]), MZ(p[1])));
      g.closePath();
    }
    g.fill('evenodd');
  }
  g.fillStyle = 'rgba(84,140,78,.9)';
  for (const h of HOLES) { for (const r of h.fairway.rings) { path2(r, true); g.fill(); } }
  for (const r of M.scenery.fairways) { path2(r, true); g.fill(); }
  g.fillStyle = 'rgba(120,196,118,.95)';
  for (const h of HOLES) { path2(h.green.ring, true); g.fill(); }
  g.strokeStyle = 'rgba(190,215,196,.30)'; g.lineWidth = 1.2;
  for (const h of HOLES) { path2(h.line, false); g.stroke(); }
  drawOutOfBoundsOverlay(g, M.outOfBounds, MX, MZ);
  /* the map is north-up, and says so */
  g.strokeStyle = 'rgba(240,240,235,.8)'; g.fillStyle = 'rgba(240,240,235,.8)';
  g.lineWidth = 1.8;
  g.beginPath(); g.moveTo(337, 42); g.lineTo(337, 22); g.stroke();
  g.beginPath(); g.moveTo(337, 15); g.lineTo(331.5, 26); g.lineTo(342.5, 26); g.closePath(); g.fill();
  g.font = '600 13px Outfit,sans-serif'; g.textAlign = 'center';
  g.fillText('N', 337, 58);
}
/* Everything drawMini paints over the static layers. The frame loop redraws
   only when this changes: at rest the minimap is the same picture, and a full
   canvas repaint with text was 0.5 ms a frame on the desktop and 2.2 ms at a
   phone's CPU (docs/performance-plan-2026-09-23.md, 3.6). The camera arrow is
   compared at 1/256 px and 1e-5 rad, far below anything the canvas rasterises,
   so the orbit target's last-bit noise does not count as a move. */
const miniDrawn = [], miniNow = [];
function miniKey(out) {
  out.length = 0;
  const heading = -Math.atan2(controls.target.x - camera.position.x, controls.target.z - camera.position.z);
  out.push(Math.round(MX(camera.position.x) * 256), Math.round(MZ(camera.position.z) * 256), Math.round(heading * 1e5),
    hole, skyState, strategyOn, currentStrategy, kikPt, kikPt?.[0], kikPt?.[1],
    gpsState.active, gpsState.point, gpsState.point?.[0], gpsState.point?.[1], gpsState.accuracy);
  selectedTee.miniKey(out); selectedGreen.miniKey(out);
  return out;
}
function drawMiniIfChanged() {
  miniKey(miniNow);
  if (miniNow.length === miniDrawn.length && miniNow.every((v, i) => v === miniDrawn[i])) return;
  drawMini();
}
function drawMini() {
  miniKey(miniDrawn);
  mctx.clearRect(0, 0, mini.width, mini.height);
  mctx.drawImage(miniBase, 0, 0);
  if (skyState >= 1) mctx.drawImage(skyNum, 0, 0);
  if (skyState >= 2) mctx.drawImage(skyFac, 0, 0);
  const h = HOLES[hole - 1];
  mctx.strokeStyle = strategyOn ? 'rgba(205,231,211,.34)' : '#8cf0a8';
  mctx.lineWidth = strategyOn ? 1.5 : 3.2; mctx.lineJoin = 'round';
  mctx.beginPath();
  const miniRoute = strategyOn ? currentStrategy?.line || [] : h.line;
  miniRoute.forEach((p, i) => i ? mctx.lineTo(MX(p[0]), MZ(p[1])) : mctx.moveTo(MX(p[0]), MZ(p[1])));
  mctx.stroke();
  if (strategyOn && currentStrategy?.primary) {
    mctx.save();
    const primary = sampledRoute(currentStrategy.line, 0, currentStrategy.primaryDistance, 5);
    mctx.strokeStyle = 'rgba(178,225,188,.82)'; mctx.lineWidth = 2.6; mctx.lineCap = 'round'; mctx.lineJoin = 'round';
    mctx.beginPath();
    primary.forEach((p, i) => i ? mctx.lineTo(MX(p[0]), MZ(p[1])) : mctx.moveTo(MX(p[0]), MZ(p[1])));
    mctx.stroke();
    for (const zone of currentStrategy.zones) {
      const before = zone.from;
      const after = zone.point;
      const angle = Math.atan2(after[1] - before[1], after[0] - before[0]);
      mctx.translate(MX(zone.point[0]), MZ(zone.point[1]));
      mctx.rotate(angle);
      mctx.fillStyle = zone.kind === 'approach' ? 'rgba(216,191,130,.09)' : 'rgba(159,215,170,.12)';
      mctx.strokeStyle = zone.kind === 'approach' ? 'rgba(216,191,130,.58)' : 'rgba(178,225,188,.72)'; mctx.lineWidth = 1;
      mctx.beginPath(); mctx.ellipse(0, 0, zone.radiusAlong * MS, zone.radiusAcross * MS, 0, 0, TAU); mctx.fill(); mctx.stroke();
      mctx.fillStyle = zone.kind === 'approach' ? 'rgba(216,191,130,.75)' : 'rgba(190,231,199,.88)';
      mctx.beginPath(); mctx.arc(0, 0, 2.1, 0, TAU); mctx.fill();
      mctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    mctx.restore();
  }
  if (skyState >= 1) {
    const p = skyXY(SKY.holes[hole - 1]);
    drawPuck(mctx, p[0], p[1], SKY_R + 1.5, h.n,
             { fill: '#8cf0a8', stroke: 'rgba(6,18,10,.5)', ink: '#06210f' });
  }
  selectedTee.drawMini(mctx, MX, MZ);
  selectedGreen.drawMini(mctx, MX, MZ);
  if (kikPt) {
    mctx.strokeStyle = '#ffdf8a'; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.arc(MX(kikPt[0]), MZ(kikPt[1]), 5, 0, TAU); mctx.stroke();
  }
  if (gpsState.active && gpsState.point) {
    const px = MX(gpsState.point[0]), pz = MZ(gpsState.point[1]);
    mctx.fillStyle = 'rgba(121,233,155,.12)'; mctx.strokeStyle = 'rgba(121,233,155,.72)'; mctx.lineWidth = 1.3;
    mctx.beginPath(); mctx.arc(px, pz, clampf((gpsState.accuracy || 4) * MS, 3, 26), 0, TAU); mctx.fill(); mctx.stroke();
    mctx.fillStyle = '#b4ffc4'; mctx.strokeStyle = '#0b2514'; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.arc(px, pz, 4.2, 0, TAU); mctx.fill(); mctx.stroke();
  }
  /* where the camera is standing and which way it is looking */
  mctx.save();
  mctx.translate(MX(camera.position.x), MZ(camera.position.z));
  mctx.rotate(-Math.atan2(controls.target.x - camera.position.x, controls.target.z - camera.position.z));
  mctx.fillStyle = 'rgba(255,255,255,.92)';
  mctx.beginPath(); mctx.moveTo(0, -8); mctx.lineTo(5.5, 6); mctx.lineTo(0, 3.5); mctx.lineTo(-5.5, 6);
  mctx.closePath(); mctx.fill();
  mctx.restore();
}

/* ------------------------------------------------- skyltar i varlden
   Ovan is a real camera 330 m above the hole, where a 2.6 m flag is smaller than a
   pixel and nothing whatever says which hole is which. These are the same discs the
   minimap draws, billboarded over the ground and faded in by how high the camera is
   standing -- so they are there in the plan views and gone at eye level, where the
   card already names the hole and a number floating over the fairway is litter.
   Tying them to height rather than to the named view means Flygtur and the Bansafari
   stay clean without either knowing this layer exists. */
const skyGroup = new THREE.Group();
scene.add(skyGroup);
const skySprites = [];
{
  const mk = (ch, x, z, square, ink) => {
    const S = 128, c = document.createElement('canvas');
    c.width = c.height = S;
    const paint = () => {
      const g = c.getContext('2d');
      g.clearRect(0, 0, S, S);
      drawPuck(g, S / 2, S / 2, S * 0.44, ch, { square, ink, fill: 'rgba(14,26,18,.9)' });
    };
    paint();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    const s = new THREE.Sprite(new THREE.SpriteNodeMaterial({
      map: t, transparent: true, depthTest: false, depthWrite: false, opacity: 0 }));
    s.center.set(0.5, 0);
    s.scale.set(26, 26, 1);
    s.position.set(x, terrainH(x, z) + 5, z);
    s.renderOrder = 8;
    s.userData.repaint = () => { paint(); t.needsUpdate = true; };
    skyGroup.add(s);
    skySprites.push(s);
    return s;
  };
  for (const m of SKY.holes) {
    const s = mk(m.n, m.x, m.z, false, null);
    s.userData.fac = false;
    s.userData.n = m.n;
    s.userData.hole = m;
  }
  for (const f of SKY.fac) {
    const s = mk(f.ch, f.x, f.z, true, '#e2cf9a');
    s.userData.fac = true;
    s.userData.facility = f;
    s.userData.nm = f.nm;
    s.userData.ch = f.ch;
  }
}

function viewFacility(fac, dur = 1.5) {
  if (!fac) return;
  const fx = fac.x, fz = fac.z;
  const fy = terrainH(fx, fz);
  flyTo(V3(fx - 60, fy + 34, fz - 60), V3(fx, fy + 4, fz), RMOTION ? 0 : dur);
  toast(`${fac.nm}`);
  const nnm = document.getElementById('nnm');
  const ntx = document.getElementById('ntx');
  if (nnm) nnm.textContent = fac.nm;
  if (ntx) ntx.textContent = `Facilitet på ${CMETA.name}`;
}

function getSkyHit(clientX, clientY) {
  if (!skyGroup.visible || skyHidden || skyState < 1) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  const mouseX = clientX - rect.left;
  const mouseY = clientY - rect.top;

  const v = new THREE.Vector3();
  let bestDist = 34;
  let bestSprite = null;

  for (const s of skySprites) {
    if (!s.visible || s.material.opacity < 0.05) continue;
    v.copy(s.position);
    v.project(camera);
    if (v.z > 1 || v.z < -1) continue;
    const sx = (v.x * 0.5 + 0.5) * rect.width;
    const sy = (-v.y * 0.5 + 0.5) * rect.height;
    const d = Math.hypot(mouseX - sx, mouseY - sy);
    if (d < bestDist) {
      bestDist = d;
      bestSprite = s;
    }
  }
  return bestSprite;
}

function updateSky() {
  const camH = camera.position.y - terrainH(camera.position.x, camera.position.z);
  const a = (skyHidden || skyState < 1) ? 0 : Math.min(1, Math.max(0, (camH - 110) / 110));
  skyGroup.visible = a > 0.01;
  if (!skyGroup.visible) return;
  for (const s of skySprites) {
    s.visible = !(s.userData.fac && skyState < 2);
    /* the hole being played stands at full strength and its neighbours step back --
       enough to orient by, without repainting a second texture for every disc */
    s.material.opacity = a * (s.userData.n === hole ? 1 : 0.66);
  }
}

/* the overview is a selector too -- that is what every golf app makes of it, and the
   canvas carried no handler to get in the way. The store is 360 px shown at 172 or
   232, so a click has to come back through the element's own box before it can be
   tested against the table, and the target is grown well past the disc: a 14 px disc
   is nowhere near a finger. */
mini.style.cursor = 'pointer';
const skyCanvasXY = e => {
  const R = mini.getBoundingClientRect();
  return [(e.clientX - R.left) * (mini.width / R.width),
          (e.clientY - R.top) * (mini.height / R.height)];
};
const skyNearest = (cx, cy, list, reach) => {
  let best = -1, bd = SKY_R * reach;
  list.forEach((m, i) => {
    const p = skyXY(m), d = Math.hypot(cx - p[0], cy - p[1]);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
};
mini.addEventListener('click', e => {
  if (skyState < 1) return;
  const c = skyCanvasXY(e);
  if (skyState >= 2) {
    const f = skyNearest(c[0], c[1], SKY.fac, 2.0);
    if (f >= 0) {
      viewFacility(SKY.fac[f]);
      return;
    }
  }
  const i = skyNearest(c[0], c[1], SKY.holes, 2.2);
  if (i >= 0) {
    goHole(i + 1, true);
    toast(`Hål ${i + 1}`);
  }
});
/* K and R and O are a private code without a legend, and a 360 px canvas has no room
   for one. The browser already owns a way to name a thing under the pointer. */
mini.addEventListener('pointermove', e => {
  if (skyState < 1) { mini.title = ''; mini.style.cursor = 'default'; return; }
  const c = skyCanvasXY(e);
  const f = skyState >= 2 ? skyNearest(c[0], c[1], SKY.fac, 1.8) : -1;
  if (f >= 0) { mini.title = SKY.fac[f].nm; mini.style.cursor = 'pointer'; return; }
  const i = skyNearest(c[0], c[1], SKY.holes, 2.0);
  if (i >= 0) { mini.title = `Hål ${SKY.holes[i].n}`; mini.style.cursor = 'pointer'; return; }
  mini.title = '';
  mini.style.cursor = 'default';
});

const SKY_MSG = ['Skyltar av', 'Skyltar: halnummer', 'Skyltar: hal och faciliteter'];
function setSky(n, quiet) {
  skyState = n > skyMax || n < 0 ? 0 : n;
  document.getElementById('skyltBtn').classList.toggle('on', skyState > 0);
  updateSky();
  drawMini();
  syncURL();
  if (!quiet) toast(SKY_MSG[skyState]);
}
document.getElementById('skyltBtn').onclick = () => setSky(skyState + 1);

/* ------------------------------------------------------------------- rail & navigation
   Shown over the running course when no course was asked for by name, and
   whenever someone asks for another one. */
const railEl = buildRail({
  courses: COURSE.all,
  current: CMETA.slug,
  isInitialBoot: isBareVisit,
  onPick: slug => {
    if (slug === CMETA.slug) {
      closeRail();
    } else {
      goToCourse(slug);
    }
  },
});
document.body.append(railEl);
let railOpen = false;

function openRail() {
  if (navDrawer.isOpen()) navDrawer.close();
  railOpen = true;
  /* The chooser is glass over a LIVE course, which is the whole idea -- but the
     course is what should show through it, not the course's HUD. Left alone, the
     hole strip and the card sit blurred behind the front door, and blurred UI
     behind UI reads as a mistake rather than as depth. */
  document.body.classList.add('choosing');
  railEl.hidden = false;
  railEl.classList.remove('leaving');
  const firstCard = railEl.querySelector('.card');
  if (firstCard) firstCard.focus();
}

function closeRail() {
  if (!railOpen) return;
  railOpen = false;
  railEl.classList.add('leaving');
  document.body.classList.remove('choosing');
  const done = () => { railEl.hidden = true; railEl.classList.remove('leaving'); };
  if (RMOTION) done(); else setTimeout(done, 380);
}

railEl.hidden = true;
const resumeBtn = document.getElementById('chooserResumeBtn');
if (resumeBtn) resumeBtn.onclick = closeRail;

document.getElementById('bytBtn').onclick = () => (railOpen ? closeRail() : openRail());
railEl.addEventListener('click', e => { if (e.target === railEl) closeRail(); });

/* In-game navigation drawer */
const navDrawer = buildNavDrawer({
  courses: COURSE.all,
  current: CMETA.slug,
  onBackToStart: () => openRail(),
  onSwitchCourse: (slug) => goToCourse(slug),
  devOverlay,
  onAction: (type, val) => {
    if (type === 'cam') setCam(val);
    if (type === 'preset') chooseLight(val);
    if (type === 'clean') setClean(true);
    if (type === 'devOverlay') setDevOverlay(val === undefined ? !devOverlay : val === true);
    if (type === 'frameCap') setFrameCap(nextFrameCap(frameCap));
  }
});
window.__navDrawer = navDrawer;
navDrawer.setDevOverlay?.(devOverlay);
document.body.append(navDrawer.el);

const menuToggleBtn = document.getElementById('menuToggle');
if (menuToggleBtn) {
  menuToggleBtn.onclick = () => {
    if (railOpen) closeRail();
    if (navDrawer.isOpen()) navDrawer.close();
    else {
      document.getElementById('rail')?.classList.remove('open');
      document.getElementById('uiToggle')?.classList.remove('on');
      document.getElementById('railBackdrop')?.classList.remove('open');
      document.getElementById('mini')?.classList.remove('mobile-open');
      document.getElementById('mobileMiniToggle')?.classList.remove('on');
      document.getElementById('note')?.classList.remove('mobile-open');
      document.getElementById('mobileNoteToggle')?.classList.remove('on');
      navDrawer.open();
    }
  };
}

addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (navDrawer.isOpen()) { navDrawer.close(); return; }
    if (railOpen) { closeRail(); return; }
    const inGameRail = document.getElementById('rail');
    if (inGameRail?.classList.contains('open')) {
      inGameRail.classList.remove('open');
      document.getElementById('uiToggle')?.classList.remove('on');
      document.getElementById('railBackdrop')?.classList.remove('open');
      return;
    }
    const mini = document.getElementById('mini');
    if (mini?.classList.contains('mobile-open')) {
      mini.classList.remove('mobile-open');
      document.getElementById('mobileMiniToggle')?.classList.remove('on');
      return;
    }
    const note = document.getElementById('note');
    if (note?.classList.contains('mobile-open')) {
      note.classList.remove('mobile-open');
      document.getElementById('mobileNoteToggle')?.classList.remove('on');
      return;
    }
  }
});
/* the webfont lands after the first paint, so every baked glyph is repainted once
   it is really there -- the base map's own N has always raced it */
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => {
  paintSky();
  for (const s of skySprites) s.userData.repaint();
  drawMini();
});

/* ------------------------------------------------------------------- loop */
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  /* Ovan is fitted to the frame it is drawn in: a phone turned sideways is a
     different frame, not the same one wider, so re-ask rather than stretch. */
  if (camMode === 'top' && !flying) setCam('top', true);
  renderResolution.resize(innerWidth, innerHeight, devicePixelRatio, performance.now());
  captureReadbackTarget?.setSize(innerWidth, innerHeight);
});

let last = performance.now(), acc = 0, frames = 0, fps = 0;
/* THE FRAME CAP (engine/frame-pacer.mjs): at most 60 renders a second by
   default, so a 144-240 Hz panel stops drawing the same picture four times
   over; the menu offers unlimited and 30. ?fps=0 lifts it; a det=1 harness
   keeps every vsync unless it asks, so its frame counts are what they were. */
const FRAME_PACER = createFramePacer();
let frameCap = DET && !new URLSearchParams(location.search).has('fps') ? 0
  : resolveFrameCap(location.search, (() => { try { return localStorage; } catch { return null; } })());
function setFrameCap(cap) {
  frameCap = cap;
  try { localStorage.setItem(FRAME_CAP_KEY, String(cap)); } catch {}
  navDrawer.setFrameCap?.(frameCapLabel(cap));
  toast(`Bildfrekvens: ${frameCapLabel(cap)}`, 2200);
}
navDrawer.setFrameCap?.(frameCapLabel(frameCap));
/* frames rendered since boot, monotonic: what a harness waits on after
   changing anything, because under a software renderer a frame can take
   longer than any fixed wait and a screenshot shows the LAST frame drawn */
let FRAME_NO = 0, TIER_FRAME = 0;   /* the frame the tree tiers last changed on */
const FRAME_MS = new Float32Array(120);   /* the last frames' intervals, for the harness (V3D.frameTimes) */
function updateTerrainView() {
  const near = coastalCameraNear({ enabled: COASTAL_DEPTH_ENABLED && terrainV2.kind === 'graph' && terrainV2.active,
    cameraHeight: camera.position.y, terrainCeiling: COASTAL_TERRAIN_CEILING,
    focusDistance: camera.position.distanceTo(controls.target) });
  if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); }
  /* the world graph streams by screen-space error against the real camera */
  if (terrainV2.kind === 'graph' && terrainV2.active) {
    /* The graph adapter refreshes camera matrices before its frustum test;
       tree visibility below consumes that same pose, without a second sync. */
    terrainV2.update({ camera, viewportHeightPixels: renderResolution.terrainDetailHeight(), activeHoleNumber: hole });
  } else if (GRAPHICS_POLISH) camera.updateMatrixWorld(true);
}
function updateFrameVisibility(now, dt) {
  updateTerrainView();
  /* the crossfade clock: real time, a fixed 1/60 under det, or whatever the harness set */
  if (!TREE_LOD.clockDriven) TREE_LOD.fadeClock += DET ? 1 / 60 : dt;
  treeFadeClock.value = TREE_LOD.fadeClock;
  treeFadeDuration.value = TREE_LOD.fadeS;
  updateTreeTiers();
  const interval = now - last;
  FRAME_MS[FRAME_NO % FRAME_MS.length] = interval;
  last = now; frames++; acc += interval / 1000; FRAME_NO++;
  if (acc > 0.5) { fps = frames / acc; frames = 0; acc = 0; }
}

let courseGolfer = null;
/* Spela and Återupplev (apps/golf/src/play), mounted at the end of this file */
let playMode = null;
function frame() {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
  /* a 30 fps cap's idle time is not slowness: the resolution holds still under it */
  renderResolution.sample(now - last, now,
    BOOT_PERF.doneAtMs > 0 && !document.hidden && !captureRenderLocked && (frameCap === 0 || frameCap >= 50));
  /* Morph state remains current before the ground clamp samples terrain. */
  terrainV2.tick(now);
  /* winter's bare broadleaves, once the boot's compiles are done (applyBareTrees) */
  if (WINTER.rebake && BOOT_PERF.doneAtMs > 0) applyBareTrees();
  if (__GOLFER_LAB__) courseGolfer?.update(dt);
  playMode?.update(dt);
  if (!GRAPHICS_POLISH) updateFrameVisibility(now, dt);

  if (camTween.on) {
    camTween.t += dt / camTween.dur;
    const t = Math.min(1, camTween.t);
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    camera.position.lerpVectors(camTween.from, camTween.to, e);
    if (camTween.arc) camera.position.y += Math.sin(Math.PI * e) * camTween.arc;
    controls.target.lerpVectors(camTween.lookFrom, camTween.lookTo, e);
    if (t >= 1) camTween.on = false;
  }
  if (flying > 0) {
    if (!tourFlight.st) initHoleFlight(HOLES[hole - 1]);
    if (!tourFlight.st) stopFlight();
    else {
      const r = flightStep(dt);
      applyFlightCamera();
      camTween.on = false;
      flying = Math.max(1e-4, r.u);
      updateTourProgress();
      /* the next hole's card comes up as the travel shot lines up behind its tee */
      if (tourFlight.cardPending && r.ls >= -FL.preTee - 25) { showTourCard(); tourFlight.cardPending = false; }
      if (r.done) {
        tourFlight.holdTimer += dt;
        if (tourFlight.holdTimer >= FL.hold) {
          if (tour && hole < NHOLES) {
            /* no cut: the camera leaves the reverse angle and flies to the next tee */
            const from = flightPose();
            const card = document.getElementById('tourCard');
            if (card) card.classList.remove('show');
            goHole(hole + 1, false);
            initHoleFlight(HOLES[hole - 1], from);
            if (!tourFlight.st) { endTour(); }
            flying = 1e-4;
          } else if (tour) {
            endTour();
          } else {
            stopFlight();
            setCam('green');
          }
        }
      }
    }
  }
  poseFlagCloths(dt);
  stepOneAir(dt);
  /* a game in play owns the camera: it follows the ball itself and keeps it above the ground */
  if (flying === 0 && !playMode?.ownsCamera) {
    controls.update();
    /* never underground, and never so close to it that the near plane clips through -- eased, see groundClamp */
    groundClamp.step(camera.position, dt);
  } else groundClamp.reset();
  /* Controls/flight have rebuilt the base orientation. Add the breathing gaze
     once, before culling and projecting labels, without moving the ground anchor. */
  const breath = cameraBreathing.step(dt, {
    enabled: BREATH && !DET && !cameraMotionPreference.matches && !document.hidden
      && !captureRenderLocked && camMode !== 'top' && flying === 0,
    active: !camTween.on && !cameraInteracting,
  });
  camera.rotateX(breath.pitch);
  camera.rotateY(breath.yaw);
  /* Motion, controls and the existing ground clamp all finish before the
     preview selects visible terrain/trees. Frame bookkeeping stays beside
     tree updates so settled() still waits for the same two rendered frames. */
  if (GRAPHICS_POLISH) updateFrameVisibility(now, dt);
  placeSun();
  godRays?.setShadowRadius(SUN_BASIS.R);
  shadowRest(now);
  skyMesh.position.copy(camera.position);
  updateSky();
  nearGrass?.update(camera, renderer.domElement.height);
  meadowFlowers?.update(camera, nearGrass?.mesh.visible, renderer.domElement.height);
  grassCards?.update(camera, nearGrass?.mesh.visible);
  grassShells?.update(camera, nearGrass?.mesh.visible);
  /* under winter's snow no blade stands (applyWinter) */
  if (nearGrass && WINTER.snow) nearGrass.mesh.visible = false;
  airMotes?.update({ dt, air: AIR, camera, groundY: terrainH(camera.position.x, camera.position.z), still: cameraMotionPreference.matches });
  birds?.update({ dt, groundY: terrainH(camera.position.x, camera.position.z), still: cameraMotionPreference.matches });
  butterflies?.update({ dt, camera, groundY: terrainH(camera.position.x, camera.position.z), still: cameraMotionPreference.matches });
  fallingLeaves?.update({ dt, air: AIR, camera, groundY: terrainH(camera.position.x, camera.position.z), still: cameraMotionPreference.matches });
  rain?.update({ dt, air: AIR, camera, groundY: terrainH(camera.position.x, camera.position.z), still: cameraMotionPreference.matches });
  swans?.update({ dt, still: cameraMotionPreference.matches });
  lakeMist?.update({ dt, air: AIR, still: cameraMotionPreference.matches });
  updateStrategy(now);
  fitStrategyLabels();
  kikTagUpdate();
  const markerOptions = { now, mode: camMode, hidden: flying !== 0 || document.body.classList.contains('clean') };
  const teeCardRect = selectedTee.update(markerOptions);
  selectedGreen.update({ ...markerOptions, reserved: teeCardRect ? [teeCardRect] : [] });
  drawMiniIfChanged();
  if (gridOn) updateGreenGrid(dt, now);
  if (!captureRenderLocked) renderActivePipeline();
}

/* boot state comes from the URL when there is one: ?hal=14&vy=tee&ljus=host&tee=2
   opens exactly there, ?ren=1 opens clean, ?kiosk=1 starts the bansafari */
const BOOTQ = new URLSearchParams(location.search);
/* the valley mist's base: the low ground under the holes, sampled along their lines */
if (VALLEY_MIST_ON) {
  const heights = [];
  for (const h of HOLES) for (let i = 0; i + 1 < (h.line?.length ?? 0); i++) {
    const [x0, z0] = h.line[i], [x1, z1] = h.line[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / VALLEY_MIST.sampleMetres));
    for (let k = 0; k <= n; k++) heights.push(terrainH(x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n));
  }
  aerialPerspective.setMistBase(valleyMistBase(heights));
}
{
  /* Nu boots under the light it baked at the start (INITIAL_NU), and looks again from there */
  if (INITIAL_NU) setPreset(INITIAL_NU.preset, INITIAL_NU.overrides, 'nu');
  else if (LJUS_ASKED === 'nu') chooseLight('nu');
  else setPreset(LJUS2P[(BOOTQ.get('ljus') || '').toLowerCase()] || 'golden');
  const ti = parseInt(BOOTQ.get('tee'), 10);
  if (ti >= 1 && ti <= 6) teeIdx = ti - 1;
  const n = parseInt(BOOTQ.get('hal'), 10);
  goHole(Number.isFinite(n) ? n : 1, false);
  setCam(VY2CAM[(BOOTQ.get('vy') || '').toLowerCase()] || 'orbit', true);
  /* a bare visit is a choice, not an arbitrary course pretending to be the
     product -- the default boots behind the rail so there is a real place
     rendering while you pick */
  if (!BOOTQ.get('bana') && BOOTQ.get('kiosk') !== '1' && BOOTQ.get('ren') !== '1') openRail();
  const sk = parseInt(BOOTQ.get('skylt'), 10);
  setSky(Number.isFinite(sk) ? sk : skyMax, true);
  if (BOOTQ.get('ren') === '1') setClean(true);
  /* shown or hidden by the opening light before the opening scene is compiled */
  airMotes?.update({ dt: 0, air: AIR, camera, groundY: terrainH(camera.position.x, camera.position.z) });
  birds?.update({ dt: 0, groundY: terrainH(camera.position.x, camera.position.z) });
  butterflies?.update({ dt: 0, camera, groundY: terrainH(camera.position.x, camera.position.z) });
  fallingLeaves?.update({ dt: 0, air: AIR, camera, groundY: terrainH(camera.position.x, camera.position.z) });
  rain?.update({ dt: 0, air: AIR, camera, groundY: terrainH(camera.position.x, camera.position.z) });
}

if (COURSE_DATA_READY) {
  const completion = await COURSE_DATA_READY;
  if (completion.error) throw completion.error;
  BOOT_PERF.courseData = completion.value;
  BOOT_PERF.courseDataReadyAtNavigationMs = completion.atMs;
  // Include the completed tint download in the ground generation's byte budget.
  V2_SELECTION.chunkSource.cache.complete?.().catch(() => {});
}
if (terrainV2.kind === 'graph' && terrainV2.active && typeof terrainV2.settle === 'function') {
  const settleStarted = performance.now();
  if (RENDERER_LOADING) {
    // setCam places the eye/target; OrbitControls establishes the orientation.
    // Settle this URL's view, not the construction camera's earlier frontier.
    controls.update();
    camera.coordinateSystem = renderer.coordinateSystem;
    camera.updateProjectionMatrix();
    updateTerrainView();
  }
  const settled = await terrainV2.settle(60_000);
  span('v2 stream: first frontier fully resident (after the overlap)', settleStarted, settled ? { tiles: settled.renderedTiles } : {});
  if (RENDERER_LOADING) {
    // Upload the resident terrain before scene drawing can put those textures
    // in flight. Later hole changes retain the normal local residency policy.
    const uploadStarted = performance.now();
    for (const batch of terrainV2.runtime.layer.batches.values()) renderer.initTexture(batch.texture);
    span('v2 stream: opening terrain texture upload', uploadStarted);
  }
}
await tick('ritar första vyn', 0.98);
if (!['0', 'unprepared-gpu'].includes(BOOTQ.get('startup'))) {
  const started = performance.now();
  // Populate the opening view's actual tree buffers and position the sun/sky
  // without advancing animation, fades or frame counters before the first draw.
  camera.updateMatrixWorld(true);
  updateTreeTiers();
  placeSun();
  skyMesh.position.copy(camera.position);
  updateSky();
  try {
    /* the grass's ground round the opening eye, filled now; its material compiled with
       the opening view even when that view is too high to draw it */
    const grassHidden = nearGrass ? !nearGrass.prime(camera, renderer.domElement.height) : false;
    /* and the flowers with it, drawn or not (an autumn light keeps a few) */
    meadowFlowers?.update(camera, nearGrass?.mesh.visible, renderer.domElement.height);
    const flowersHidden = meadowFlowers ? !meadowFlowers.mesh.visible : false;
    if (flowersHidden) meadowFlowers.mesh.visible = true;
    /* and the grass cards, compiled with the opening view even when it is too high to draw them */
    grassCards?.update(camera, nearGrass?.mesh.visible);
    const cardsHidden = grassCards ? !grassCards.mesh.visible : false;
    if (cardsHidden) grassCards.mesh.visible = true;
    grassShells?.update(camera, nearGrass?.mesh.visible);
    const shellsHidden = grassShells ? !grassShells.mesh.visible : false;
    if (shellsHidden) grassShells.mesh.visible = true;
    if (grassHidden) nearGrass.mesh.visible = true;
    try {
      BOOT_PERF.gpuPreparation = await prepareOpeningGpu(renderer, scene, camera, { scenePass: lowfx ? null : openingScenePass,
        /* ?gpuprep=branches walks the scene's branches one call at a time; the default compiles it in one */
        mode: BOOTQ.get('gpuprep') === 'branches' ? 'branches' : 'scene' });
    } finally {
      if (grassHidden) nearGrass.mesh.visible = false;
      if (flowersHidden) meadowFlowers.mesh.visible = false;
      if (cardsHidden) grassCards.mesh.visible = false;
      if (shellsHidden) grassShells.mesh.visible = false;
    }
  } catch (error) {
    const retryMessage = 'kunde inte visa banan — ladda om och försök igen';
    msgEl.textContent = retryMessage;
    console.error('Opening scene preparation:', error);
    // The shell's global boot-error handler also displays the thrown message.
    throw new Error(retryMessage, { cause: error });
  }
  span('GPU startup: compile opening scene', started);
  /* what only a frame reaches, the shadow pass and the post passes, built in parallel behind the cover
     (engine/warm-pipelines.mjs); the render half of a frame, so no clock moves. ?warmframe=0 is the before */
  if (BOOTQ.get('warmframe') !== '0') {
    const warmStarted = performance.now();
    sun.shadow.needsUpdate = true;
    BOOT_PERF.warmFrame = await warmFramePipelines(renderer, renderActivePipeline);
    /* its draws were skipped, so the map it was asked for is empty */
    sun.shadow.needsUpdate = true;
    span('GPU startup: warm frame', warmStarted, BOOT_PERF.warmFrame);
  }
}
let resolveFirstSceneFrame, rejectFirstSceneFrame;
const firstSceneFrameReady = new Promise((resolve, reject) => {
  resolveFirstSceneFrame = resolve; rejectFirstSceneFrame = reject;
});
renderer.setAnimationLoop(() => {
  /* capped frames skip everything, the boot's first frames never */
  if (!resolveFirstSceneFrame && BOOT_PERF.firstFrames.length >= 12
    && !shouldRenderFrame(FRAME_PACER, performance.now(), frameCap)) return;
  /* the first frames' wall times, for the profiler: shader compiles and
     texture uploads land here and no stage mark sees them */
  if (BOOT_PERF.firstFrames.length < 12) {
    const t = performance.now();
    try { frame(); }
    catch (error) {
      if (!resolveFirstSceneFrame) throw error;
      resolveFirstSceneFrame = null;
      renderer.setAnimationLoop(null);
      rejectFirstSceneFrame(error);
      return;
    }
    BOOT_PERF.firstFrames.push({ atMs: +(t - bootStarted).toFixed(1), ms: +(performance.now() - t).toFixed(1),
      tris: renderer.info?.render?.triangles ?? null, draws: renderer.info?.render?.drawCalls ?? null,
      tiers: TREE_LOD.ready ? { t0: TREE_LOD.stats.tier0, t1: TREE_LOD.stats.tier1, t2: TREE_LOD.stats.tier2, t3: TREE_LOD.stats.tier3 } : null });
  } else frame();
  if (resolveFirstSceneFrame) {
    const resolve = resolveFirstSceneFrame;
    resolveFirstSceneFrame = null;
    BOOT_PERF.firstSceneSubmittedAtMs = +(performance.now() - bootStarted).toFixed(1);
    waitForGpuFrame(renderer).then(() => {
      BOOT_PERF.firstSceneGpuReadyAtMs = +(performance.now() - bootStarted).toFixed(1);
      // Give the canvas a presentation opportunity before fading the cover.
      requestAnimationFrame(resolve);
    }, rejectFirstSceneFrame);
  }
});
document.getElementById('hdsub').textContent =
  `${CMETA.tag} · ${IS_GPU ? 'WebGPU' : 'WebGL2'}${terrainV2.rendererState.status === 'ready' ? ' · 1 m preview' : ''}`;
stats.draws = renderer.info?.render?.drawCalls || stats.draws;
BOOT_PERF.totalMs = +(performance.now() - bootStarted).toFixed(1);

/* The manifest-driven streaming runtime is measured, not selected. Declared
   here and STARTED below the V3D assignment: a measurement must never be what
   stands between a harness and the debug surface it is waiting on. */
let v2StreamProbe = null;

async function waitForSubmittedGpuWork() {
  const queue = renderer.backend?.device?.queue;
  if (queue?.onSubmittedWorkDone) await queue.onSubmittedWorkDone();
}

/* Presentation screenshots are unreliable on headless WebGPU/SwiftShader: the
   browser can expose a fresh transparent swap texture even though the real app
   rendered correctly. These bounded hooks prove the active app pipeline itself
   without pretending that a software-adapter readback is hardware evidence. */
async function prepareCapture() {
  captureRenderLocked = true;
  try {
    renderer.setRenderTarget(null);
    renderActivePipeline();
    await waitForSubmittedGpuWork();
  } finally {
    captureRenderLocked = false;
  }
}

/* one frame into an RGBA8 target and back: the pixels, no encoding */
async function captureRaw() {
  if (!IS_GPU) throw new Error('render-target readback is only available for WebGPU');
  if (!captureReadbackTarget) {
    captureReadbackTarget = new THREE.RenderTarget(innerWidth, innerHeight, {
      depthBuffer: true,
      stencilBuffer: false,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      samples: 1,
    });
    captureReadbackTarget.texture.colorSpace = THREE.SRGBColorSpace;
  } else if (captureReadbackTarget.width !== innerWidth || captureReadbackTarget.height !== innerHeight) {
    captureReadbackTarget.setSize(innerWidth, innerHeight);
  }
  const width = captureReadbackTarget.width;
  const height = captureReadbackTarget.height;
  const previousTarget = renderer.getRenderTarget();
  captureRenderLocked = true;
  try {
    renderer.setRenderTarget(captureReadbackTarget);
    renderActivePipeline();
    await waitForSubmittedGpuWork();
    const rawPixels = await renderer.readRenderTargetPixelsAsync(
      captureReadbackTarget, 0, 0, width, height,
    );
    const pixels = contiguousRgba8Readback(rawPixels, width, height);
    return { pixels, rawPixels, width, height };
  } finally {
    renderer.setRenderTarget(previousTarget);
    captureRenderLocked = false;
    renderActivePipeline();
    await waitForSubmittedGpuWork();
  }
}

async function captureReadback() {
  const { pixels, rawPixels, width, height } = await captureRaw();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('app WebGPU readback cannot create a 2D encoder');
  context.putImageData(new ImageData(
    new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength),
    width,
    height,
  ), 0, 0);
  const blob = await new Promise((resolve, reject) => canvas.toBlob(
    value => value ? resolve(value) : reject(new Error('app WebGPU PNG encoding failed')),
    'image/png',
  ));
  const encoded = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let offset = 0; offset < encoded.length; offset += 32_768) {
    binary += String.fromCharCode(...encoded.subarray(offset, offset + 32_768));
  }
  return Object.freeze({
    width,
    height,
    mimeType: 'image/png',
    base64: btoa(binary),
    sourceBytes: pixels.byteLength,
    readbackBytes: rawPixels.byteLength,
    rowPaddingStripped: rawPixels.byteLength !== pixels.byteLength,
    encodedBytes: encoded.byteLength,
    provisional: true,
    performanceEvidence: false,
  });
}

/* the pop meter's instrument: how many pixels changed since the last call,
   counted in the page so nothing but three numbers crosses to the harness
   (a 1600x900 frame is 5.8 MB over the protocol, and a meter takes hundreds) */
let pixelDeltaPrev = null, pixelDeltaRef = null;
async function pixelDelta(threshold = 24, sinceMark = false, band = null) {
  const { pixels: cur, width, height } = await captureRaw();
  const prev = sinceMark ? pixelDeltaRef : pixelDeltaPrev, primed = !!(prev && prev.length === cur.length);
  /* band = [top, bottom] as fractions of the height: only those rows are counted (the far
     ground under the horizon, where camera parallax is sub-pixel and a shadow's swim is not) */
  const rowA = band ? Math.floor(band[0] * height) : 0, rowB = band ? Math.ceil(band[1] * height) : height;
  /* besides the per-pixel count, the change averaged over 16 x 16 blocks: a
     whole crown popping moves its blocks by the full step, a dither level
     flipping one pixel in sixteen moves them by a sixteenth -- the eye
     works closer to the block than to the pixel */
  const B = 16, bw = Math.ceil(width / B), bh = Math.ceil(height / B), blocks = new Float32Array(bw * bh), counts = new Float32Array(bw * bh);
  let changed = 0, max = 0, counted = 0;
  if (primed) for (let y = rowA; y < rowB; y++) for (let x = 0; x < width; x++) {
    counted++;
    const i = (y * width + x) * 4;
    const d = Math.max(Math.abs(cur[i] - prev[i]), Math.abs(cur[i + 1] - prev[i + 1]), Math.abs(cur[i + 2] - prev[i + 2]));
    if (d > threshold) changed++;
    if (d > max) max = d;
    const b = ((y / B) | 0) * bw + ((x / B) | 0);
    blocks[b] += d; counts[b]++;
  }
  let blockMax = 0, blocksChanged = 0;
  if (primed) for (let b = 0; b < blocks.length; b++) { const m = blocks[b] / counts[b]; if (m > blockMax) blockMax = m; if (m > 6) blocksChanged++; }
  if (sinceMark) pixelDeltaRef = cur; else pixelDeltaPrev = cur;
  return { changed, total: band ? counted : cur.length / 4, max, blockMax: +blockMax.toFixed(2), blocksChanged, blocks: blocks.length, frame: FRAME_NO, primed };
}

/* published before the boot marker, not after: anything waiting on the marker acts
   the instant it appears, and an interface that is not there yet fails silently */
window.V3D = {
  /* Nu (engine/light-now.mjs): what it drew and why, and a fixed moment and sky for a harness */
  nu: () => ({ choice: lightChoice, light: NU_STATE.light, weather: nuWeather(), applied: NU_STATE.applied,
    summary: NU_STATE.light ? nuSummary(NU_STATE.light) : null }),
  setNuClock(date) { NU_STATE.clock = date ? new Date(date) : null; if (lightChoice === 'nu') applyNu(); },
  setNuWeather(reading) { NU_STATE.weather = reading ?? null; if (lightChoice === 'nu') applyNu(); },
  chooseLight: name => chooseLight(name),
  /* winter on the scene: whether snow lies and the broadleaves are bare, and their impostors' last bake (applyWinter) */
  winter: () => ({ on: SNOW_ON, snow: WINTER.snow, bare: WINTER.bare, bareDrawn: WINTER.bareDrawn, pending: WINTER.rebake,
    branchCoverage: TEMPORAL_AA && WINTER.bareDrawn ? inspectBareBranchBlending(scene) : null,
    rebakes: WINTER.rebakes, rebakeMs: WINTER.rebakeMs, crowns: WINTER.crowns.length, impostors: WINTER.impostors.length,
    cover: WINTER.cover.length, water: WINTER.water.length }),
  /* Read and drive the developer overlay from a harness or the console:
     V3D.devOverlay() reports, V3D.devOverlay(true) turns it on. */
  devOverlay: (on) => (on === undefined ? devOverlay : setDevOverlay(on)),
  treeCatalogue: () => ({ look: 'painted', loaded: true, ...GHIBLI.summary }),
  /* the harness's tree photographs: the nearest tree of species `s` to (x, z) that has no other tree within
     `gap` metres, so it stands clear in the picture; its base, scale and drawn height */
  treeNear: (s, x, z, gap = 8, minHeight = 0) => {
    const list = trees[s] ?? [], found = [];
    for (let i = 0; i < list.length; i += 6) found.push([Math.hypot(list[i] - x, list[i + 2] - z), i]);
    found.sort((a, b) => a[0] - b[0]);
    for (const [, i] of found.slice(0, 3000)) {
      const tx = list[i], tz = list[i + 2];
      if (SPECIES[s].templateHeight * list[i + 3] < minHeight) continue;
      const crowded = trees.some((other, k) => {
        for (let j = 0; j < other.length; j += 6) if ((k !== s || j !== i) && Math.hypot(other[j] - tx, other[j + 2] - tz) < gap) return true;
        return false;
      });
      if (!crowded) return { x: tx, y: list[i + 1], z: tz, scale: list[i + 3], height: SPECIES[s].templateHeight * list[i + 3],
        radius: SPECIES[s].templateRadius * list[i + 3], key: GHIBLI.species[s].key };
    }
    return null;
  },
  stats: { verts: stats.verts | 0, tris: stats.tris | 0, trees: stats.trees, vista: stats.vista | 0,
           vistaSpecies: stats.vistaSpecies ?? null,
           environmentWater: stats.environmentWater ?? null,
           tufts: stats.tufts | 0, edgeTufts: stats.edgeTufts | 0, bushes: stats.bushes | 0, stones: stats.stones | 0,
           rootPatches: stats.rootPatches ?? null, shrubForms: stats.shrubForms ?? null,
           reeds: stats.reeds | 0, cars: stats.cars | 0, authoredParkingCars: stats.authoredParkingCars | 0,
           pylons: stats.pylons | 0, power: stats.power ?? null, wireSegments: stats.wireSegments | 0, stumps: stats.stumps | 0,
           inferredRangeTargets: stats.inferredRangeTargets | 0,
           measuredRoofBuildings: stats.measuredRoofBuildings | 0,
           measuredRoofTriangles: stats.measuredRoofTriangles | 0,
           sourceRoofBuildings: stats.sourceRoofBuildings | 0,
           sourceRoofTriangles: stats.sourceRoofTriangles | 0,
           architecturalBuildings: stats.architecturalBuildings | 0,
           architecturalTriangles: stats.architecturalTriangles | 0,
           buildingPaint: stats.buildingPaint,
           houseKit: stats.houseKit ?? null,
           authoredBuildingModels: stats.authoredBuildingModels | 0,
           authoredBuildingMeshes: stats.authoredBuildingMeshes | 0,
           authoredBuildingTriangles: stats.authoredBuildingTriangles | 0,
           architectureAssets: stats.architectureAssets || null,
           authoredFacilityBuildings: stats.authoredFacilityBuildings | 0,
           facilities: stats.facilities || null,
           sourceBuildingBatchIds: stats.sourceBuildingBatchIds || [],
           sourceBuildingBatchIndices: stats.sourceBuildingBatchIndices || [],
           sourceParkingBatchIds: stats.sourceParkingBatchIds || [],
           sourceParkingBatchIndices: stats.sourceParkingBatchIndices || [],
           authoredRangeFacilities: stats.authoredRangeFacilities || false,
           rangeNets: stats.rangeNets | 0,
           rangeFacilities: stats.rangeFacilities || null,
           facilityExcludedTrees: stats.facilityExcludedTrees || 0,
           facilityExcludedClutter: stats.facilityExcludedClutter || 0,
           genericRoofBuildings: stats.genericRoofBuildings | 0,
           clubhouseDetails: stats.clubhouseDetails || [],
           courtyardDetails: stats.courtyardDetails || null,
           draws: stats.draws | 0, surfaceOverlays: stats.surfaceOverlays | 0,
           backend: IS_GPU ? 'webgpu' : 'webgl2' },
  goHole, setCam, setPreset, terrainH, demH, classify, groundAt, horizonAO, HOLES, M, GEO,
  /* every authored per-building model attempt, loaded or fallen back with its
     reason -- the only way to tell "this course has none" from "this course's
     models failed to load", which look identical on screen */
  authoredBuildings: () => structuredClone(AUTHORED_BUILDING_DIAGNOSTICS),
  landmarkModels: () => structuredClone(landmarkArchitecture?.report || null),
  facilityGeometry: () => {
    const root = facilityArchitecture?.root;
    if (!root?.parent) return null;
    root.updateMatrixWorld(true);
    return { assetSha256: root.userData.assetSha256, facilities: root.children.map(node => {
      const bounds = new THREE.Box3().setFromObject(node);
      let meshes = 0, triangles = 0;
      node.traverse(mesh => { if (mesh.isMesh) {
        meshes++;
        triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
      } });
      return { id: node.userData.facilityId, sourceBuildingId: node.userData.sourceBuildingId,
        sourceBuildingIds: node.userData.sourceBuildingIds,
        sourceBuildingIndices: node.userData.sourceBuildingIndices,
        nodeName: node.name, meshes, triangles, min: bounds.min.toArray(), max: bounds.max.toArray() };
    }) };
  },
  /* the rangefinder numbers for a ball and a target, no DOM: [x, z] each, null = the current tee / no target */
  rangefinder: (origin = null, target = null) => kikCompute(origin, target),
  caddie: () => ({
    bag: playerBag.map(club => ({ ...club })),
    strategyOn,
    visual: strategyAnimation ? {
      activeWidths: strategyAnimation.layers.map(item => item.object.userData.strategyWidth),
      arcCount: strategyAnimation.arcCount,
      labelCount: strategyAnimation.labels.length,
      reducedMotion: strategyReducedMotion,
      settled: strategyAnimation.settled,
    } : null,
    strategy: currentStrategy ? {
      status: currentStrategy.status, line: currentStrategy.line.map(point => [...point]),
      origin: [...currentStrategy.origin], primary: currentStrategy.primary ? [...currentStrategy.primary] : null,
      primaryDistance: currentStrategy.primaryDistance, arcs: [...currentStrategy.arcs],
      zones: currentStrategy.zones.map(zone => ({ ...zone, point: [...zone.point], club: zone.club ? { ...zone.club } : null })),
    } : null,
    gps: { active: gpsState.active, point: gpsState.point ? [...gpsState.point] : null,
           accuracy: gpsState.accuracy, follow: gpsState.follow },
    kik: { on: kik, point: kikPt ? [...kikPt] : null, ball: kikBall ? [...kikBall] : null,
           sheetOpen: kikOut.classList.contains('open'), tag: kikTagXY.visible ? { x: kikTagXY.x, y: kikTagXY.y } : null },
  }),
  strategyCheck: (number = hole, tee = teeIdx) => {
    const environment = getStrategyEnvironment();
    const started = performance.now();
    const plan = strategyForHole(HOLES[number - 1], tee, playerBag, environment);
    return { ...plan, elapsedMs: performance.now() - started,
      obstacles: environment.treeCount,
      originClear: environment.clearSegment(plan.origin, plan.origin),
      segmentsClear: plan.zones.every(zone => environment.clearSegment(zone.from, zone.point)),
      landingsAllowed: plan.zones.every(zone => environment.landingAllowed(...zone.point)) };
  },
  startupWaterFingerprint: async () => WATER_PREPARATION && terrainV2.waterBed ? { levels: M.water.map(w => w.level), ...await WATER_PREPARATION.waterFingerprint(terrainV2) } : null,
  perf: () => ({ ...BOOT_PERF, courseData: V2_SELECTION.chunkSource?.stats() ?? null,
                 marks: BOOT_PERF.marks.map(mark => ({ ...mark })),
                 spans: BOOT_PERF.spans.map(s => ({ ...s })), firstFrames: BOOT_PERF.firstFrames.map(f => ({ ...f })), tintMs: stats.tintMs | 0 }),
  /* the tint rasters' bytes, so a boot can be fingerprinted against another */
  surroundings: () => ({ ...SURR_STATS, box: SURR ? SURR.box : null, inner: SURR ? SURR.inner : null, source: SURR ? SURR.source : null,
    recorded: SURR ? SURR.stats : null }),
  /* where the mowing actually is, and what it cost the measured population */
  mownSurface: () => (MOWN_REC ? {
    cell: MOWN_REC.cell, nx: MOWN_REC.nx, nz: MOWN_REC.nz, bounds: mownAt.bounds,
    mownHectares: MOWN_REC.mownHectares ?? null, calibration: MOWN_REC.calibration ?? null,
    excludedTrees: V2_VEG_PLAN?.stats?.excludedByGround ?? null,
  } : { error: COURSE.mownSurfaceError ?? null, declared: !!CMETA.mownSurface }),
  landcover: () => LANDCOVER_REC ? { cell: LANDCOVER_REC.cell, nx: LANDCOVER_REC.nx, nz: LANDCOVER_REC.nz, bounds: landAt.bounds,
    shares: LANDCOVER_REC.shares ?? null, calibration: LANDCOVER_REC.calibration ?? null, source: LANDCOVER_REC.source ?? null }
    : { error: COURSE.landcoverError ?? null, declared: !!CMETA.landcover },
  groundTint: () => GROUND_TINT ? { near: GROUND_TINT.near.texture.image.data, far: GROUND_TINT.far.texture.image.data } : null,
  groundInfo: () => ({
    mode: 'atlas',
    bounds: groundAtlas ? { ...groundAtlas.bounds } : null,
    classCounts: groundAtlas ? Array.from(groundAtlas.data.classCounts) : null,
  }),
  groundSample: (x, z) => groundAtlas?.sampleAt(x, z) || null,
  v2SurfaceProbe: (x, z) => TERRAIN_PREVIEW.surfaceAtlas?.probeAt(x, z) || null,
  /* every drawn world tile with the bytes the GPU holds for it; harness only */
  v2WorldInventory: () => (typeof terrainV2.inventory === 'function' ? terrainV2.inventory() : []),
  v2WorldPlan: () => (typeof terrainV2.plan === 'function' ? terrainV2.plan() : null),
  v2WorldVisible: () => (typeof terrainV2.visibleTileIds === 'function' ? terrainV2.visibleTileIds() : []),
  v2WorldFrustum: () => (typeof terrainV2.frustumReport === 'function' ? terrainV2.frustumReport() : null),
  vistaPoints: () => (VISTA_PTS ? Array.from(VISTA_PTS) : []),
  /* the far ring's calibration on the measured stands, and its band counts */
  vistaCalibration: () => {
    if (!stats.vistaCalibration) return null;
    /* what was PLANTED inside the measured coverage: measured on the points
       themselves, never taken from the skip counter */
    let inside = 0;
    if (VISTA_PTS && V2_VEG_COVER) for (let k = 0; k < VISTA_PTS.length; k += 4) if (V2_VEG_COVER.covers(VISTA_PTS[k], VISTA_PTS[k + 2])) inside++;
    return { ...stats.vistaCalibration, plantedInsideCoverage: inside };
  },
  setWaterVisible: on => { for (const m of WATER_MESHES) m.visible = on !== false; return WATER_MESHES.length; },
  roadDraping: () => ROAD_DRAPE_PROOFS.map(proof => ({ ...proof })),
  roadRendering: () => ROAD_RENDER_PROOFS.map(proof => ({ ...proof })),
  parkingRendering: () => PARKING_RENDER_PROOFS.map(proof => ({ ...proof })),
  /* hide or show meshes by tag, instance count or material type, to find what draws what */
  setMeshesVisible: ({ tag, minInstances, material, world } = {}, on = true) => {
    let n = 0;
    if (world !== undefined) { if (terrainV2.group) { terrainV2.group.visible = on; n++; } return n; }
    scene.traverse(object => {
      if (!object.isMesh) return;
      if (tag !== undefined && object.userData?.tag !== tag) return;
      if (minInstances !== undefined && !((object.count ?? object.geometry?.instanceCount ?? 0) >= minInstances)) return;
      if (material !== undefined && object.material?.type !== material) return;
      object.visible = on; n++;
    });
    return n;
  },
  /* Read the actual instanced transforms used for decorative tee markers.
     This diagnostic deliberately samples GPU-bound geometry rather than the
     nominal tee references or the furniture input list. */
  teeMarkerGeometry: () => {
    const instances = [], local = new THREE.Matrix4(), world = new THREE.Matrix4();
    const centre = new THREE.Vector3();
    scene.updateMatrixWorld(true);
    scene.traverse(object => {
      if (!object.isInstancedMesh || object.userData?.tag !== 'markers') return;
      if (!object.geometry.boundingSphere) object.geometry.computeBoundingSphere();
      const sphere = object.geometry.boundingSphere;
      for (let index = 0; index < object.count; index++) {
        object.getMatrixAt(index, local);
        world.multiplyMatrices(object.matrixWorld, local);
        centre.copy(sphere?.center || new THREE.Vector3()).applyMatrix4(world);
        instances.push({ index, position: centre.toArray(),
          radius: (sphere?.radius ?? 0) * world.getMaxScaleOnAxis() });
      }
    });
    return instances;
  },
  boundaryMarkerGeometry: () => {
    const instances = [], local = new THREE.Matrix4(), world = new THREE.Matrix4();
    const position = new THREE.Vector3();
    scene.updateMatrixWorld(true);
    scene.traverse(object => {
      if (!object.isInstancedMesh || object.userData?.tag !== 'boundary-stakes') return;
      for (let index = 0; index < object.count; index++) {
        object.getMatrixAt(index, local);
        world.multiplyMatrices(object.matrixWorld, local);
        position.setFromMatrixPosition(world);
        instances.push({ index, colour: object.userData.boundaryColour, position: position.toArray() });
      }
    });
    return instances;
  },
  /* every mesh in the scene with its footprint, to find what is drawing where */
  sceneInventory: () => {
    const out = [];
    const box = new THREE.Box3();
    scene.traverse(object => {
      if (!object.isMesh) return;
      box.setFromObject(object);
      const size = new THREE.Vector3(); box.getSize(size);
      out.push({
        name: object.name || null, tag: object.userData?.tag ?? null, parentTag: object.parent?.userData?.tag ?? object.parent?.name ?? null,
        material: object.material?.type ?? null, transparent: !!object.material?.transparent, order: object.renderOrder, visible: object.visible,
        instances: object.count ?? object.geometry?.instanceCount ?? null,
        vertices: object.geometry?.getAttribute?.('position')?.count ?? null,
        bbox: [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z].map(v => (Number.isFinite(v) ? Math.round(v) : null)),
      });
    });
    return out;
  },
  /* Actual legacy triangles beside the metre-terrain boundary, for coverage
     tests. Sampling the heightfield cannot detect a hole in the mesh index. */
  terrainSeamGeometry: () => {
    const bounds = TERRAIN_PREVIEW.bounds, bridge = TERRAIN_PREVIEW.bridge;
    if (!bounds || !bridge || !terrainV2.active || terrainV2.kind === 'graph') return null;
    const bandMetres = 24, triangles = [];
    for (const object of scene.children) {
      if (!['core', 'mid'].includes(object.userData?.tag)) continue;
      const p = object.geometry.getAttribute('position'), index = object.geometry.getIndex();
      for (let k = 0; k < index.count; k += 3) {
        const t = [];
        for (let v = 0; v < 3; v++) {
          const id = index.getX(k + v), [gx, gz] = bridge.toGrid(p.getX(id), p.getZ(id));
          t.push(gx, p.getY(id), gz);
        }
        const x0 = Math.min(t[0], t[3], t[6]), x1 = Math.max(t[0], t[3], t[6]);
        const z0 = Math.min(t[2], t[5], t[8]), z1 = Math.max(t[2], t[5], t[8]);
        if (x1 < bounds.x0 - bandMetres || x0 > bounds.x1 + bandMetres ||
            z1 < bounds.z0 - bandMetres || z0 > bounds.z1 + bandMetres) continue;
        if (x0 > bounds.x0 + bandMetres && x1 < bounds.x1 - bandMetres &&
            z0 > bounds.z0 + bandMetres && z1 < bounds.z1 - bandMetres) continue;
        triangles.push(t);
      }
    }
    return { bounds: { ...bounds }, sharedFrontierMaterial: !!frontierSurroundMaterial, bridge: {
      rotationRadians: bridge.rotationRadians, scaleX: bridge.scaleX, scaleZ: bridge.scaleZ,
    }, bandMetres, triangles };
  },
  /* push the tint rasters to the GPU again, or recreate them, to see whether what it holds is what was filled */
  tintRefresh: (mode = 'update') => {
    if (!GROUND_TINT) return null;
    const report = {};
    for (const key of ['near', 'far']) {
      const layer = GROUND_TINT[key];
      const d = layer.texture.image.data;
      let sum = 0; for (let i = 0; i < d.length; i += 4013) sum += d[i];
      report[key] = { version: layer.texture.version, n: layer.n, sampleSum: sum, colorSpace: layer.texture.colorSpace, format: layer.texture.format, type: layer.texture.type };
      if (mode === 'dispose') layer.texture.dispose();
      layer.texture.needsUpdate = true;
    }
    return report;
  },
  /* switch parts of the world material off to see which one paints a view */
  v2WorldMaterial: ({ fog, roughness, emissiveBoost, colour, flatNormal, unlit } = {}) => {
    const batches = terrainV2.runtime?.layer?.batches;
    if (!batches) return 0;
    let n = 0;
    for (const batch of batches.values()) {
      const m = batch.material;
      if (fog !== undefined) m.fog = fog;
      if (roughness !== undefined) m.roughnessNode = float(roughness);
      if (emissiveBoost !== undefined) m.emissiveNode = emissiveBoost ? vec3(0.02, 0.02, 0.02) : null;
      if (colour) m.colorNode = vec3(colour[0], colour[1], colour[2]);
      if (flatNormal) m.normalNode = null;
      if (unlit !== undefined) m.lights = !unlit;
      m.needsUpdate = true;
      n++;
    }
    return n;
  },
  v2WorldGroup: () => (terrainV2.group
    ? terrainV2.group.children.map(o => ({ name: o.name, tag: o.userData?.tag ?? null, visible: o.visible, instances: o.geometry?.instanceCount ?? null, material: o.material?.type ?? null, castShadow: o.castShadow }))
    : []),
  /* what the world says about one point: height, the tint bytes under it,
     whether the ground calls it flat or water, and which rings claim it */
  /* the carved lake beds: field membership, depth and level at a legacy point */
  waterBedAt: (x, z) => {
    const bed = terrainV2.waterBed ?? null;
    const grid = TERRAIN_PREVIEW.bridge?.toGrid?.(x, z) ?? null;
    if (!bed || !grid) return null;
    return { inWater: bed.inWater(grid[0], grid[1]), depth: bed.depthAt(grid[0], grid[1]), level: bed.levelAt(grid[0], grid[1]),
      flat: terrainV2.flatWater?.isFlatAt(grid[0], grid[1]) ?? null, ground: terrainH(x, z), adapter: terrainV2.heightAt?.(x, z) ?? null,
      world: terrainV2.worldHeightAt?.(x, z) ?? null };
  },
  /* every water sheet: its level and the depth attribute its vertices carry */
  waterSheets: () => WATER_MESHES.map(m => {
    const dp = m.geometry.getAttribute('aDepth');
    let min = Infinity, max = -Infinity, sum = 0;
    for (let i = 0; i < dp.count; i++) { const v = dp.getX(i); if (v < min) min = v; if (v > max) max = v; sum += v; }
    const bb = m.geometry.boundingBox ?? (m.geometry.computeBoundingBox(), m.geometry.boundingBox);
    return { name: m.name, vertices: dp.count, level: +m.position.y.toFixed(2), y: +bb.min.y.toFixed(2),
      depthMin: +min.toFixed(2), depthMax: +max.toFixed(2), depthMean: +(sum / dp.count).toFixed(2),
      bounds: [bb.min.x, bb.min.z, bb.max.x, bb.max.z].map(v => Math.round(v)) };
  }),
  carvedGpuTiles: () => terrainV2.carvedGpuTiles ?? null,
  /* the measured-sea terrain mask (Lidingö): its raster and a point test, for the harness */
  sourceWaterCoverage: (x, z) => SOURCE_WATER_COVERAGE ? {
    cells: SOURCE_WATER_COVERAGE.cells, hectares: SOURCE_WATER_COVERAGE.hectares, spacing: SOURCE_WATER_COVERAGE.spacing,
    polygons: SOURCE_WATER_COVERAGE.polygons, seaLevel: SOURCE_WATER_COVERAGE.seaLevel,
    maximumCoveredTerrainHeight: SOURCE_WATER_COVERAGE.maximumCoveredTerrainHeight,
    ...(Number.isFinite(x) && Number.isFinite(z) ? { sea: SOURCE_WATER_COVERAGE.isSeaAt(x, z), covered: SOURCE_WATER_COVERAGE.isCoveredAt(x, z) } : {}),
  } : null,
  probeGround: (x, z) => {
    const h = terrainH(x, z);
    const tintAt = layer => {
      if (!layer) return null;
      const i = Math.floor((x - layer.bounds.x0) / layer.dx), j = Math.floor((z - layer.bounds.z0) / layer.dx);
      if (i < 0 || j < 0 || i >= layer.n || j >= layer.n) return null;
      const o = (j * layer.n + i) * 4;
      return [layer.texture.image.data[o], layer.texture.image.data[o + 1], layer.texture.image.data[o + 2]];
    };
    const grid = TERRAIN_PREVIEW.bridge?.toGrid?.(x, z) ?? null;
    return {
      h: +h.toFixed(2),
      land: landAt(x, z),
      slope: +(Math.hypot(terrainH(x + 8, z) - h, terrainH(x, z + 8) - h) / 8).toFixed(3),
      tintNear: tintAt(GROUND_TINT?.near), tintFar: tintAt(GROUND_TINT?.far),
      flat: grid && terrainV2.flatWater ? terrainV2.flatWater.isFlatAt(grid[0], grid[1]) : null,
      water: typeof terrainV2.isFlatWaterAt === 'function' ? terrainV2.isFlatWaterAt(x, z) : null,
      ocean: CONTINUOUS_OCEAN?.isSeaAt(x, z) ?? null,
      island: CONTINUOUS_OCEAN?.isIslandAt?.(x,z) ?? null,
      rings: WI.at(x, z).filter(w => !w.stream && ringSD(x, z, w.ring) < 0).map(w => w.level),
      landuse: LI.at(x, z).filter(q => polygonSignedDistance(x, z, q, ringSD) < 0).map(q => q.kind),
      cover: typeof coverAt === 'function' ? coverAt(x, z) : null,
    };
  },
  /* each lake read off its ground (engine/water-reach.mjs): its lattice and what it found */
  /* the ditches' water (engine/stream-water.mjs): its vertices, for a harness to set against the ground */
  streamWater: () => (STREAM_RIBBONS ? { positions: Array.from(STREAM_RIBBONS.positions), metres: STREAM_RIBBONS.metres, runs: STREAM_RIBBONS.runs } : null),
  waterReaches: () => M.water.filter(w => w.reach).map(w => ({ level: w.level, levelEvidence: w.levelEvidence ?? null,
    bounds: w.reach.bounds, ...w.reach.stats })),
  flatWater: () => (terrainV2.flatWater
    ? { spacing: terrainV2.flatWater.spacing, width: terrainV2.flatWater.width, height: terrainV2.flatWater.height,
        bounds: { x0: terrainV2.flatWater.x0, z0: terrainV2.flatWater.z0,
          x1: terrainV2.flatWater.x0 + (terrainV2.flatWater.width - 1) * terrainV2.flatWater.spacing,
          z1: terrainV2.flatWater.z0 + (terrainV2.flatWater.height - 1) * terrainV2.flatWater.spacing },
        sheets: stats.flatWaterSheets | 0, components: terrainV2.flatWater.components.map(c => ({ hectares: c.hectares, level: +c.level.toFixed(2), surface: +c.surfaceHeight.toFixed(2), known: c.knownCells, uncovered: c.uncoveredCells, bounds: c.bounds })) }
    : null),
  coastalWater: () => COASTAL_WATER ? {
    kind: CONTINUOUS_OCEAN ? 'continuous-ocean' : 'extension', seaWorldLevel:SEA_WORLD_LEVEL,
    geometry: CONTINUOUS_OCEAN?.kind, sourceAsset:OCEAN_SOURCE?.asset,
    sourceIslands:CONTINUOUS_OCEAN?.sourceIslands, sourceGaps:CONTINUOUS_OCEAN?.sourceGaps,
    bounds: COASTAL_WATER.bounds, sourceBounds: COASTAL_WATER.sourceBounds,
    spacingMetres: COASTAL_WATER.spacing, cells: COASTAL_WATER.cells, grownCells: COASTAL_WATER.grownCells ?? 0, quads: COASTAL_WATER.quads,
    sourceSheetDisplayLiftMetres: MEASURED_WATER_CLEARANCE_METRES, extensionDisplayLiftMetres: CONTINUOUS_OCEAN ? OCEAN_DISPLAY_LIFT : VISTA_SEA_BAND + 0.01,
    depthTest: oceanMat.depthTest, polygonOffset: oceanMat.polygonOffset,
    depthFunc: oceanMat.depthFunc,
    polygonOffsetFactor: oceanMat.polygonOffsetFactor, polygonOffsetUnits: oceanMat.polygonOffsetUnits,
    terrainMaskBytes: COASTAL_TERRAIN_MASK?.bytes ?? 0,
    triangles: CONTINUOUS_OCEAN?.triangles, refinedCells: CONTINUOUS_OCEAN?.refinedCells,
    classificationToleranceMetres: null,
    transparent: oceanMat.transparent, terrainCeiling: COASTAL_TERRAIN_CEILING,
    vistaTreesOnSea: CONTINUOUS_OCEAN ? VISTA_PTS.reduce((sum,value,i)=>sum+(i%4===0&&CONTINUOUS_OCEAN.isSeaAt(value,VISTA_PTS[i+2])?1:0),0) : null,
  } : null,
  cameraInfo: () => ({ fov: camera.fov, near: camera.near, far: camera.far, aspect: camera.aspect, coordinateSystem: camera.coordinateSystem, reversedDepth: camera.reversedDepth ?? null, position: camera.position.toArray(), target: controls.target.toArray() }),
  /* put the camera anywhere, at once: the harness stands where a person stood */
  placeCamera: (p, t) => flyTo(V3(p[0], p[1], p[2]), V3(t[0], t[1], t[2]), 0),
  /* the hole lines as drawn, for a harness framing a whole hole */
  holeLines: () => HOLES.map(h => ({ n: h.n, line: h.line.map(p => [p[0], p[1]]) })),
  /* the power lines as drawn from (their mapped points), for harnesses */
  powerLines: () => (M.infra.power?.lines || []).map(l => ({ line: l.line.map(p => [p[0], p[1]]), voltage: Number(l.voltage) || 0, surr: !!l.surr })),
  /* the drawn ground's height at a point, for harnesses that place a camera on it */
  groundAt: (x, z) => terrainH(x, z),
  /* the nearest mapped path, track, road and bunker to a point, for harnesses that look at the ground */
  groundFeaturesNear: (x, z) => {
    const near = list => { let best = null, bd = Infinity;
      for (const item of list) for (const p of (item.line || item.ring || item)) { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; best = [p[0], p[1]]; } }
      return best && { at: best, distance: +bd.toFixed(1) }; };
    return { path: near(M.infra.paths || []), track: near(M.infra.tracks || []), road: near(M.infra.roads || []),
      bunker: near(HOLES.flatMap(h => h.bunkers.map(b => b.ring))) };
  },
  /* the ground cover as drawn (ground-cover.mjs): its switches, and per population its
     count, shadows, blade normal and seat */
  cover: () => structuredClone(stats.cover),
  /* the grass round the ball: its layout, whether it is drawn, and its ground grid */
  nearGrass: () => (nearGrass ? { ...structuredClone(stats.nearGrass), ...nearGrass.stats() } : structuredClone(stats.nearGrass ?? null)),
  /* the GPU grass's two draws' blade counts, read back (engine/gpu-grass.mjs), or null for the rings */
  grassCounts: async () => (nearGrass?.counts ? nearGrass.counts() : null),
  /* the GPU tree cull's tiers and passes, and each tier's drawn and kept trees (engine/tree-gpu-cull.mjs) */
  treeCull: () => treeGpuCull?.stats() ?? null,
  treeCullCounts: async () => (treeGpuCull ? treeGpuCull.counts() : null),
  waterLevels: () => M.water.filter(w => !w.stream).map(w => ({
    id: w.id ?? null, name: w.name ?? null, level: w.level, isLake: !!w.isLake, isSea: !!w.isSea, surroundings: !!w.surr, points: w.ring?.length ?? 0,
    bb: w.ring?.length ? ringBBox(w.ring) : null,
  })),
  v2Terrain: () => ({
    requested: TERRAIN_PREVIEW.requested,
    ready: TERRAIN_PREVIEW.ready,
    status: terrainV2.rendererState.status,
    /* 'graph' when the whole world is the ring graph and no legacy ground is built */
    kind: terrainV2.kind || 'fixed-frontier',
    /* the fixed-frontier seam contract: the legacy CORE rim, MID and FAR draw
       with the frontier's own decorated material, and the legacy heights ease
       onto the frontier's edge over the config's blend width (0 = none) */
    sharedFrontierMaterial: !!frontierSurroundMaterial,
    boundaryBlendMetres: terrainBoundaryTransition ? (TERRAIN_PREVIEW_CONFIG.legacyBoundaryBlendMetres || 0) : 0,
    courseSurfaceOverlayMeshes: stats.surfaceOverlays | 0,
    surfaceDebugMode,
    surfaceRepresentation: TERRAIN_PREVIEW.surfaceAtlas?.data?.representation ||
      (TERRAIN_PREVIEW.surfacePolicy === 'legacy-ground-atlas' ? 'legacy-ground-atlas' : null),
    surfacePolicy: terrainV2.surfacePolicy || 'v2-atlas',
    /* which field draws the cut lines, beside WHERE the surfaces come from: a
       'legacy-ground-atlas' course is still the pack's own vectors, drawn from
       exact per-class distances ('exact') or from the 1 m raster's ('pair') */
    surfaceEdges: groundAtlas?.exactEdges ? 'exact'
      : TERRAIN_PREVIEW.surfaceAtlas ? 'published' : 'pair',
    exactEdges: groundAtlas?.exactEdges
      ? { channels: [...groundAtlas.exactEdges.channels], ...groundAtlas.exactEdges.stats } : null,
    /* what the drawn ground material was built with (ground-material-core.mjs) */
    groundEdges: (() => { let found = null; scene.traverse(o => { if (!found && o.material?.userData?.groundEdges) found = { ...o.material.userData.groundEdges }; }); return found; })(),
    groundDetail: (() => { let found = null; scene.traverse(o => { if (!found && o.material?.userData?.groundDetail) found = { ...o.material.userData.groundDetail }; }); return found; })(),
    reason: TERRAIN_PREVIEW.reason,
    selection: {
      mode: V2_SELECTION.mode,
      requestMode: V2_SELECTION.requestMode,
      defaulted: V2_SELECTION.defaulted,
      publishedGraphSlugs: [...V2_SELECTION.publishedGraphSlugs],
      graph: V2_SELECTION.graph ? { slug: V2_SELECTION.graph.slug, ...V2_SELECTION.graph.summary } : null,
      graphError: V2_SELECTION.graphError,
    },
    label: TERRAIN_PREVIEW.descriptor?.label || null,
    surface: TERRAIN_PREVIEW.surfaceDescriptor ? {
      label: TERRAIN_PREVIEW.surfaceDescriptor.label,
      provisional: TERRAIN_PREVIEW.surfaceDescriptor.provisional,
      reason: TERRAIN_PREVIEW.surfaceDescriptor.provisionalReason,
      sourcePackSha256: TERRAIN_PREVIEW.surfaceDescriptor.source.packSha256,
      tileCount: TERRAIN_PREVIEW.surfaceAtlas?.data?.tileIds?.length || 0,
      classIds: Array.from(TERRAIN_PREVIEW.surfaceClassIds || []),
      classes: TERRAIN_PREVIEW.surfaceAtlas?.data?.classCounts
        ? Array.from(TERRAIN_PREVIEW.surfaceAtlas.data.classCounts, (count, id) => ({ id, count }))
          .filter(item => item.count > 0)
        : [],
      primaryClasses: TERRAIN_PREVIEW.surfaceAtlas?.data?.primaryClassCounts
        ? Array.from(TERRAIN_PREVIEW.surfaceAtlas.data.primaryClassCounts, (count, id) => ({ id, count }))
          .filter(item => item.count > 0)
        : [],
    } : null,
    /* two rectangles, deliberately: `bounds` is the tiles' own EPSG:3006
       rectangle, `legacyBounds` the axis-aligned legacy one inscribed in it
       once the bridge has rotated it -- which is the region the legacy CORE
       actually gave up. */
    bounds: TERRAIN_PREVIEW.bounds ? { ...TERRAIN_PREVIEW.bounds } : null,
    legacyBounds: TERRAIN_PREVIEW.legacyBounds ? { ...TERRAIN_PREVIEW.legacyBounds } : null,
    bridge: TERRAIN_PREVIEW.bridge ? {
      translateX: TERRAIN_PREVIEW.bridge.translateX,
      translateY: TERRAIN_PREVIEW.bridge.translateY,
      translateZ: TERRAIN_PREVIEW.bridge.translateZ,
      rotationRadians: TERRAIN_PREVIEW.bridge.rotationRadians,
      scaleX: TERRAIN_PREVIEW.bridge.scaleX,
      scaleZ: TERRAIN_PREVIEW.bridge.scaleZ,
    } : null,
    source: TERRAIN_PREVIEW.stats(),
    adapter: terrainV2.snapshot(),
    renderer: { ...terrainV2.rendererState },
    stream: v2StreamProbe,
    backend: IS_GPU ? 'webgpu' : 'webgl2',
  }),
  classifyAnalytic,
  /* the vegetation plan's Phase 0 instruments: the legacy population, and the
     object-layer state the v2 selection saw (today: no renderer, no tiles) */
  legacyTrees: ({ instances = false } = {}) => legacyTreeExport(instances),
  // Exact startup parity: the presentation export above rounds coordinates.
  // Hash the actual CPU placement and GPU-input tables only when requested.
  startupWorldFingerprint: async () => {
    const hash = async data => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))]
      .map(value => value.toString(16).padStart(2, '0')).join('');
    return {
      trees: await Promise.all(trees.map(values => hash(new Float64Array(values)))),
      reasons: await Promise.all(treeWhy.map(values => hash(new Uint8Array(values)))),
      vista: await hash(new Float64Array(VISTA_PTS || [])),
      matrices: await Promise.all(TREE_LOD.mats.map(hash)),
      impostors: await Promise.all(TREE_LOD.imp.map(hash)),
      tints: await Promise.all(TREE_LOD.tint.map(hash)),
    };
  },
  /* Live Hero/Impostor counts; legacy Full/Lite counters remain zero. */
  treeTiers: () => ({ ...TREE_LOD.stats, heroPx: TREE_LOD.heroPx, switchPx: TREE_LOD.switchPx, impostorPx: TREE_LOD.impostorPx,
    hysteresis: TREE_LOD.hysteresis, nominalHeight: TREE_LOD.nominalHeight, cell: TREE_LOD.cell, force: TREE_LOD.force,
    fadeS: TREE_LOD.fadeS, frozen: TREE_LOD.frozen, clockDriven: TREE_LOD.clockDriven, cellMode: TREE_LOD.cellMode, floors: [...TREE_LOD.floors] }),
  /* force every visible tree into one tier (1-4) at run time, 0 for the automatic choice */
  setTreeLod: n => { TREE_LOD.force = [1, 2, 3, 4].includes(n | 0) ? n | 0 : 0; },
  /* the tier boundaries in projected pixels, changeable at run time for a
     sweep; reset re-tiers every visible tree with no hysteresis */
  setTreeLodPx: (o = {}) => {
    for (const [key, prop] of [['hero', 'heroPx'], ['full', 'switchPx'], ['impostor', 'impostorPx'], ['distantHero', 'distantHeroPx'], ['hysteresis', 'hysteresis'], ['dwell', 'dwell']]) {
      if (Number.isFinite(o[key])) TREE_LOD[prop] = +o[key];
    }
    if (o.mode === 'zone' || o.mode === 'screen') TREE_LOD.lodMode = o.mode;
    if (o.reset) TREE_LOD.resetPending = true;
    return window.V3D.treeLodPx();
  },
  treeLodPx: () => ({ mode: TREE_LOD.lodMode, zoneTiers: [...TREE_LOD.zoneTiers], distantHero: TREE_LOD.distantHeroPx, hero: TREE_LOD.heroPx, full: TREE_LOD.switchPx, impostor: TREE_LOD.impostorPx, hysteresis: TREE_LOD.hysteresis, dwell: TREE_LOD.dwell, floors: [...TREE_LOD.floors], reach: [...TREE_LOD.floorReach] }),
  /* the corridor floors (zone A, zone B) as tier numbers 1-4; 4 is no floor */
  setTreeLodPin: (a, b, reachHero, reachFull) => {
    TREE_LOD.floors = [Math.min(4, Math.max(1, a | 0 || 4)), Math.min(4, Math.max(1, b | 0 || 4))];
    if (reachHero > 0) TREE_LOD.floorReach[0] = +reachHero;
    if (reachFull > 0) TREE_LOD.floorReach[1] = +reachFull;
    TREE_LOD.resetPending = true;
    return { floors: [...TREE_LOD.floors], reach: [...TREE_LOD.floorReach] };
  },
  /* the crossfade: its length, and the harness's hold on its clock */
  setTreeFade: s => { TREE_LOD.fadeS = Math.max(0, +s || 0); },
  setTreeFadeClock: t => { TREE_LOD.fadeClock = +t || 0; },
  driveTreeFadeClock: on => { TREE_LOD.clockDriven = !!on; },
  freezeTreeTiers: on => { TREE_LOD.frozen = !!on; },
  setTreeLodCellMode: on => { TREE_LOD.cellMode = !!on; TREE_LOD.resetPending = true; },
  treeTierAudit,
  treeTierAllocation: () => treeTierAllocation(TREE_LOD.tiers),
  /* triangles per instance of every (species, tier, part), from the built geometries */
  treeTriangles: () => TREE_LOD.tiers.map(sp => sp ? [1, 2, 3].map(i => sp.t[i].parts.map(im =>
    (im.geometry.index ? im.geometry.index.count : im.geometry.attributes.position.count) / 3)) : null),
  pixelDelta: IS_GPU ? pixelDelta : null,
  /* the same count against a MARKED frame: mark before an event, read after it, and the answer is the event's whole change however it was spread over frames */
  pixelDeltaMark: IS_GPU ? () => pixelDelta(24, true) : null,
  /* the renderer's own per-frame counters, read in a rAF callback after the frame that produced them */
  rendererInfo: () => ({ ...renderer.info.render, memory: { ...renderer.info.memory },
    drawingBuffer: [renderer.domElement.width, renderer.domElement.height], pixelRatio: renderer.getPixelRatio() }),
  frameTimes: () => ({ ms: Array.from(FRAME_MS), frame: FRAME_NO, tris: renderer.info.render.triangles, draws: renderer.info.render.drawCalls }),
  setFov: f => { camera.fov = +f; camera.updateProjectionMatrix(); return camera.fov; },
  setShadowRadius: r => { shadowRadiusOverride = r > 0 ? +r : null; return shadowRadiusOverride; },
  /* the shadow map's fit and snap, for the harness: the size, the texel, and how far the box was moved to land on a texel */
  shadowFit: () => ({ R: SUN_BASIS.R, texel: +SUN_BASIS.texel.toFixed(4), snap: shadowSnap, remainderTexels: +SUN_BASIS.remainder.toFixed(3),
                      normalBias: sun.shadow.normalBias, fits: [...SHADOW_FITS], reversedDepth: renderer.reversedDepthBuffer === true,
                      maxFit: SHADOW_FIT_MAX, lightDistance: SUN_BASIS.lightDistance, near: sun.shadow.camera.near, far: sun.shadow.camera.far,
                      impostorShadows: IMPOSTOR_SHADOWS, vistaShadows: VISTA_SHADOW_CASTERS.some(m => m.castShadow),
                      filter: { grid: sunShadowFilter.grid, taps: sunShadowFilter.taps } }),
  setShadowSnap: on => { shadowSnap = !!on; return shadowSnap; },
  setShadowBoundaryFade: on => { sunShadowFilter.enabled.value = on ? 1 : 0; return !!on; },
  /* the harness's bisection switch: the terrain's level morph length in ms (0 pops) */
  v2WorldMorph: ms => { const batches = terrainV2.runtime?.layer?.batches; if (!batches) return null; for (const b of batches.values()) b.morphDurationMilliseconds = Math.max(0, +ms || 0); return Math.max(0, +ms || 0); },
  /* Live buffer/morph revisions for validation; the adapter's renderer metadata
     describes activation, so it cannot verify subsequent settling/uploads. */
  v2TerrainBuffers: () => (terrainV2.runtime?.layer ?? terrainV2.batch)?.stats() ?? null,
  /* the terrain stream's last plan and residency, for a harness that watches tiles come and go: desired, rendered (fallbacks included), requested, retained, and what is ready or loading */
  v2Plan: () => { const c = terrainV2.runtime?.controller, p = c?.lastPlan; if (!c || !p) return null; const snap = c.snapshot(); return { desired: [...p.desiredTileIds], render: [...p.renderTileIds], requests: p.requests.map(r => r.tileId), retain: [...(p.retainTileIds || [])], ready: [...snap.readyTileIds], loading: [...snap.loadingTileIds] }; },
  quality: () => ({ lowfx, lowq: LOWQ, phone: phoneDevice, autoQualityDone, qualityLocked: QUALITY_LOCK,
                    graphicsPolish: GRAPHICS_POLISH, surfaceRelief: SURFACE_RELIEF, pixelRatio: renderer.getPixelRatio(),
                    resolution: renderResolution.snapshot(),
                    bloom: renderer.__bloomNode ? renderer.__bloomNode.strength.value : null,
                    bloomThreshold: renderer.__bloomNode ? renderer.__bloomNode.threshold.value : null }),
  lightingEnvironment: () => lightingEnvironment.snapshot(),
  airMotes: () => airMotes?.snapshot() ?? null,
  birds: () => birds?.snapshot() ?? null,
  butterflies: () => butterflies?.snapshot() ?? null,
  fallingLeaves: () => fallingLeaves?.snapshot() ?? null,
  rain: () => rain?.snapshot() ?? null,
  swans: () => swans?.snapshot() ?? null,
  herons: () => heronCount,
  lakeMist: () => lakeMist?.stats() ?? null,
  meadowFlowers: () => meadowFlowers?.stats() ?? null,
  grassCards: () => grassCards?.stats() ?? null,
  grassShells: () => grassShells?.stats() ?? null,
  waterLilies: () => waterLilies ? { pads: waterLilies.count, flowers: waterLilies.flowers } : null,
  godRays: () => godRays?.snapshot() ?? (godRaysPending ? { pending: true } : null),
  waterReflection: () => WATER_REFLECTION?.snapshot() ?? { on: false },
  atmosphere: () => ({ ...atmosphereState(skyMesh),
    preset: presetName, aerialPerspective: aerialPerspective.snapshot(),
    /* the lighting batch (docs/visual-lighting-2026-09-25.md): null where its before is asked for */
    shadowTint: shadowTint ? shadowTint.tint.value.toArray() : null, crownBackLight: CROWN_BACK_LIGHT ? foliageBack.value.toArray() : null,
    /* the air batch (docs/visual-air-2026-09-25.md): null where its before is asked for */
    wind: { oneWind: ONE_WIND_ON, ms: AIR.ms, axis: [AIR.axisX, AIR.axisZ], sway: AIR.sway, gust: [AIR.gustX, AIR.gustZ],
      sky: [AIR.skyX, AIR.skyY, AIR.skyRun], target: { ms: FLAG_WIND.ms, fromDeg: FLAG_WIND.fromDeg, source: FLAG_WIND.source },
      /* the light's own wind (the storm's gale) over the target: what the air and the flags answer */
      light: (({ ms, gust, source }) => ({ ms, gust, source }))(lightWind(FLAG_WIND, preset.wind)) },
    cloudShadow: CLOUD ? CLOUD.snapshot() : null }),
  /* GPU milliseconds since the previous resolve, summed over every render
     pass (shadow, scene, bloom); null unless the page booted with ?gputime=1 */
  gpuTimingEnabled: () => renderer.backend?.trackTimestamp === true,
  gpuTime: GPU_TIME ? async () => { await renderer.resolveTimestampsAsync('render'); return { ms: renderer.info.render.timestamp, frame: FRAME_NO }; } : null,
  /* with ?impdbg=1: which term the impostors show (engine/tree-impostor.mjs) */
  setImpostorDebug: n => { impostorDebugMode.value = n | 0; },
  setImpostorBend: k => { impostorBend.value = +k || 0; },
  frame: () => FRAME_NO,
  /* the impostor atlases as the GPU holds them, for the harness: one
     frame of one species' albedo or normal target, decoded to floats
     (row 0 is whichever row the backend's readback puts first) */
  treeAtlas: async (s, kind = 'albedo', i = 0, j = 0, variant = 0) => {
    const atlas = TREE_LOD.atlases[s]?.[variant];
    if (!atlas) return null;
    const rt = atlas.targets[kind === 'normal' ? 1 : 0], fs = atlas.frameSize;
    const raw = await renderer.readRenderTargetPixelsAsync(rt, i * fs, j * fs, fs, fs);
    const half = h => { const e = (h >> 10) & 31, m = h & 1023, sg = h & 0x8000 ? -1 : 1;
      return e === 0 ? sg * m * 2 ** -24 : e === 31 ? (m ? NaN : sg * Infinity) : sg * (1 + m / 1024) * 2 ** (e - 15); };
    const data = raw instanceof Uint16Array ? Array.from(raw, half)
      : raw instanceof Uint8Array ? Array.from(raw, (x, k) => x / 255 * (kind === 'albedo' && k % 4 !== 3 ? 2 : 1)) : Array.from(raw);
    return { frameSize: fs, framesPerSide: atlas.framesPerSide, size: atlas.size, radius: atlas.radius,
             centreY: atlas.centreY, height: atlas.height, data };
  },
  /* the crown colour the mesh tiers multiply in, per species: what an
     impostor's crown must average to before the season and the light */
  treeTemplates: (dx = 0, dy = 0, dz = -1) => SPECIES.map(sp => {
    const c = sp.crown.getAttribute('color'); let r = 0, g = 0, b = 0;
    for (let k = 0; k < c.count; k++) { r += c.getX(k); g += c.getY(k); b += c.getZ(k); }
    /* the crown's mean FACE normal as seen from direction d, each face
       weighted by the area it shows to d -- what an atlas frame from d
       must average to */
    const pos = sp.crown.getAttribute('position'), idx = sp.crown.getIndex();
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
    let nx = 0, ny = 0, nz = 0, wsum = 0;
    for (let f = 0; f < idx.count; f += 3) {
      A.fromBufferAttribute(pos, idx.getX(f)); B.fromBufferAttribute(pos, idx.getX(f + 1)); C.fromBufferAttribute(pos, idx.getX(f + 2));
      N.subVectors(B, A).cross(C.clone().sub(A));
      const area2 = N.length(); if (!area2) continue;
      N.divideScalar(area2);
      const facing = N.x * dx + N.y * dy + N.z * dz;
      if (facing <= 0) continue;
      const w = area2 * facing;
      nx += N.x * w; ny += N.y * w; nz += N.z * w; wsum += w;
    }
    return { cc: sp.cc, tc: sp.tc, vertexColour: [r / c.count, g / c.count, b / c.count], height: sp.templateHeight,
             meanFaceNormal: [nx / wsum, ny / wsum, nz / wsum] };
  }),
  v2Objects: () => ({
    rendererActivated: true,
    gate: V2_OBJECT_LAYER_GATE,
    loaded: V2_VEGETATION ? {
      ...V2_VEGETATION.loaded.counts,
      bytes: V2_VEGETATION.loaded.bytes,
      frameFingerprint: V2_VEGETATION.loaded.frameFingerprint,
    } : null,
    planned: V2_VEG_PLAN ? V2_VEG_PLAN.stats : null,
    coverageTiles: V2_VEG_COVER ? V2_VEG_COVER.tiles : 0,
    error: V2_VEGETATION_ERROR,
    graphObjectTiles: V2_SELECTION.graph?.summary?.objectTiles ?? null,
    graphStandTiles: V2_SELECTION.graph?.summary?.standTiles ?? null,
    graphEncodedObjectBytes: V2_SELECTION.graph?.summary?.encodedObjectBytes ?? null,
    graphError: V2_SELECTION.graphError,
  }),
  plates: () => plateSites.map(p => ({ ...p })),
  cups: () => ({ radius: CUP.radius, depth: CUP.depth, linerInset: CUP.linerInset,
    maskBytes: CUP_MASK.field.data.byteLength, legacyGreenOverlays: cupGreenSurfaces.length,
    positions: FURN.cups.map(p => ({ ...p })) }),
  // CSS-pixel bounds of the live cloth vertices; the phone review needs the flag itself inside the frame.
  flagScreen: number => {
    const cloth = pins.find(p => p.hole === number)?.cloth;
    if (!cloth || !cloth.visible || !flagGroup.visible) return null;
    const positions = cloth.geometry.getAttribute('position'), point = new THREE.Vector3();
    const el = renderer.domElement, box = [Infinity, Infinity, -Infinity, -Infinity];
    cloth.updateWorldMatrix(true, false);
    camera.updateMatrixWorld(true);
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(cloth.matrixWorld).project(camera);
      if (point.z < -1 || point.z > 1) return null;
      const x = (1 + point.x) * el.clientWidth / 2, y = (1 - point.y) * el.clientHeight / 2;
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
    }
    return box;
  },
  /* the wind the flags fly in, and the world bearing each cloth actually points
     (pole to free end, compass degrees): a gate compares the two */
  flags: () => ({ fromDeg: FLAG_WIND.fromDeg, ms: FLAG_WIND.ms, gust: FLAG_WIND.gust, source: FLAG_WIND.source,
    mode: FLAG_CLOTH ? 'baked-cloth' : 'drawn', asset: FLAG_CLOTH ? FLAG_CLOTH_ASSET.sha256 : null,
    hangDeg: Math.min(90, Math.max(3, 8.95 * (FLAG_WIND.ms ?? FLAG_DEFAULT_MS))),
    respondingMs: pins.map(p => +(p.cs.ms ?? FLAG_WIND.ms ?? FLAG_DEFAULT_MS).toFixed(3)),
    /* the baked cloth: the band each flag plays, and its hang MEASURED off the
       vertices the frame drew (hoist middle to free-edge middle) */
    bands: FLAG_CLOTH ? pins.map(p => FLAG_CLOTH.bands[p.cs.blend.weight < 0.5 ? p.cs.blend.lo : p.cs.blend.hi].name) : null,
    blends: FLAG_CLOTH ? pins.map(p => ({ ...p.cs.blend })) : null,
    hangMeasuredDeg: FLAG_CLOTH ? pins.map(p => +flagClothHang(FLAG_CLOTH, p.cloth.geometry.attributes.position.array).toFixed(2)) : null,
    pointing: pins.map(p => {
      const e = p.g.localToWorld(new THREE.Vector3(1, 0, 0)), o = p.g.getWorldPosition(new THREE.Vector3());
      return ((Math.atan2(e.x - o.x, -(e.z - o.z)) * 180 / Math.PI) + 360) % 360;
    }),
    /* the estate's own flags (engine/standing-flags.mjs): which, how large, and the same measures */
    standing: standingFlags.length ? standingFlags.map(p => ({ id: p.id, design: p.design, fly: p.fly, scale: +p.scale.toFixed(3),
      clock: +p.cs.clock.toFixed(3), standInsHidden: p.standIns.every(s => !s.visible), posed: p.cs.posed,
      hangMeasuredDeg: FLAG_CLOTH ? +flagClothHang(FLAG_CLOTH, p.cloth.geometry.attributes.position.array).toFixed(2) : null,
      hoist: (({ x, y, z }) => [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)])(p.g.position) })) : null }),
  course: () => ({ ...CMETA }),
  /* what the shot harness waits on: no camera tween, the tree tiers' last
     change drawn twice -- under a software renderer the frame that compiles a
     tier's materials can outlast any fixed wait -- and the grass round the
     ball's ground read */
  settled: () => !camTween.on && FRAME_NO >= TIER_FRAME + 2 && (TREE_LOD.clockDriven || TREE_LOD.queue.length === TREE_LOD.qHead) && (nearGrass?.settled ?? true),
  /* the bansafari, measurable: simulate a hole's shot offline, or fly it live */
  flightSim: (n, step, transit) => flightSim(n, step, transit),
  flightState: () => ({ flying, tour, t: tourFlight.t, duration: tourFlight.duration, orbitT: tourFlight.orbitT,
    fov: camera.fov, transitT: tourFlight.transitT, cardPending: tourFlight.cardPending, hole }),
  fly: () => { if (flying > 0) return; initHoleFlight(HOLES[hole - 1]); showTourCard(); flying = 1e-4; },
  heightSample: (x, z) => groundHeightSampler.inspectAt(x, z),
  probeH: (x, z) => renderedGroundH(x, z),
  setView: (px, py, pz, lx, ly, lz) => { flyTo(V3(px, py, pz), V3(lx, ly, lz), 0); },
  /* world -> CSS pixel on the canvas, so a harness can read back the pixel it
     drew for a world point and compare it with what the CPU probe says */
  project: (x, y, z) => {
    camera.updateMatrixWorld(true);
    const v = new THREE.Vector3(x, y, z).project(camera);
    const el = renderer.domElement;
    return { x: (v.x + 1) / 2 * el.clientWidth, y: (1 - v.y) / 2 * el.clientHeight,
             depth: v.z, visible: v.z > -1 && v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 };
  },
  pick: (ndcX, ndcY) => {
    camera.updateMatrixWorld(true);
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    const hits = rc.intersectObjects(scene.children, true);
    if (!hits.length) return null;
    const h = hits[0];
    return { dist: +h.distance.toFixed(1), point: h.point.toArray().map(v => +v.toFixed(1)),
             name: h.object.name || h.object.type, order: h.object.renderOrder,
             tag: h.object.userData.tag || null,
             mat: h.object.material?.type, inst: h.object.isInstancedMesh || false };
  },
  camInfo: () => ({ pos: camera.position.toArray().map(v => +v.toFixed(1)),
                    look: controls.target.toArray().map(v => +v.toFixed(1)), mode: camMode }),
  camExact: () => ({ pos: camera.position.toArray(), look: controls.target.toArray(), ground: terrainH(camera.position.x, camera.position.z) }),
  groundClamp: () => ({ lift: +groundClamp.lift.toFixed(4), ...GROUND_CLAMP }),
  /* the water shader's probe gains: {glint, chop}, each 1 by default */
  water: (o = {}) => { if (o.glint != null) uWaterGlint.value = +o.glint; if (o.chop != null) uWaterChop.value = +o.chop;
    return { glint: uWaterGlint.value, chop: uWaterChop.value,
      /* the water batch (docs/visual-water-2026-09-25.md): null where its before is asked for */
      nordic: NORDIC_WATER_ON ? { sun: waterSun.value.toArray(), skyGlow: waterSkyGlow.value.toArray(), treeLine: waterTreeLine.value.toArray() } : null,
      wind: WATER_WIND_ON ? { chop: WATER_MOTION.chop, patch: [...WATER_MOTION.patch], flow: WATER_MOTION.flow.map(f => [...f]) } : null,
      /* the water road pass (docs/visual-water-road-2026-09-25.md): its switches, and the sheets drawn as open sea */
      road: WATER_ROAD_ON, mirror: WATER_MIRROR_ON, relief: WATER_RELIEF_ON ? waterReliefSun.value : null,
      glintAbove: GLINT_ABOVE_ON,
      openSea: { on: OPEN_SEA_ON, sheets: WATER_MESHES.filter(m => m.material === openSeaMat && openSeaMat !== waterMat).length,
        lakeSheets: WATER_MESHES.filter(m => m.material === waterMat).length },
      /* the water from above (docs/visual-water-above-2026-09-25.md): the body's share in a cloud's full shade, and the patches */
      cloudShade: WATER_CLOUD_ON ? waterCloudShade.value.toArray() : null, lanes: WATER_LANES_ON,
      /* the clouds batch (docs/visual-clouds-2026-09-26.md): the body takes long shadows at every angle */
      longShadows: CLOUD_STRETCH_ON }; },
  /* the sun's shadow map: re-rendered every frame (three's default) or frozen as it is, for the cost bisection */
  /* the meter's handle on the scene: hide by name, zero a light, read a pose (tools/glitter-meter.mjs) */
  harness: () => ({ scene, renderer, camera, sun, controls, terrainV2 }),
  setShadowUpdate: on => { sun.shadow.autoUpdate = !!on; if (on) sun.shadow.needsUpdate = true; return sun.shadow.autoUpdate; },
  /* Cache refresh requests; forced auto-update/capture locking can make the
     actual shadow draw count differ. The terrain revision is diagnostic only. */
  shadowRest: () => ({ enabled: SHADOW_REST, renders: SHADOW_REST_STATE.renders, frames: SHADOW_REST_STATE.frames, sinceRender: SHADOW_REST_STATE.sinceRender, why: SHADOW_REST_STATE.why, terrainRevision: SHADOW_REST_STATE.terrainRevision, settlePending: SHADOW_REST_STATE.settlePending }),
  /* what is in the scene, by kind: visible objects with geometry, grouped by type, tag and material, with their draw and triangle counts (instances counted once) */
  census: () => { const by = new Map(); scene.traverse(o => { if (!o.visible || !o.geometry) return; const g = o.geometry, tris = (g.index ? g.index.count : g.attributes.position?.count || 0) / 3; const inst = o.isInstancedMesh ? o.count : 1; const key = [o.type, o.userData?.tag || '', o.material?.type || '', o.name || '', o.parent?.name || '', o.isInstancedMesh ? 'inst' : '', Math.round(tris), o.castShadow ? 'cast' : '', o.matrixAutoUpdate ? 'auto' : ''].join('|'); const e = by.get(key) || { objects: 0, instances: 0, tris: 0 }; e.objects++; e.instances += inst; e.tris += tris * inst; by.set(key, e); }); return [...by.entries()].map(([k, v]) => ({ key: k, ...v })).sort((a, b) => b.objects - a.objects); },
  fps: () => fps,
  prepareCapture,
  captureReadback: IS_GPU ? captureReadback : null,
  /* the drawing buffer as RGBA bytes, for an in-page metric that must not pay for a PNG each frame */
  captureRaw: IS_GPU ? captureRaw : null,
  startTour, endTour, kikMeasure,
  /* the GPS hole view, and where a world point lands on the screen (NDC z > 1 = behind the camera) */
  gpsFocus: (instant = true) => focusGps(instant),
  toScreen: (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, z: v.z }; },
  setSky, skyState: () => skyState, eachSky: fn => skySprites.forEach(fn),
  /* the CANVAS positions, not the world ones: where a marker is actually drawn is
     what a collision check has to measure */
  skyMarks: () => ({
    ppm: MS, r: SKY_R, w: mini.width,
    holes: SKY.holes.map(m => { const p = skyXY(m); return { id: String(m.n), f: +m.f.toFixed(3), px: +p[0].toFixed(1), py: +p[1].toFixed(1) }; }),
    fac: SKY.fac.map(f => { const p = skyXY(f); return { id: f.ch, px: +p[0].toFixed(1), py: +p[1].toFixed(1) }; }) }),
};

/* Only for ?v2stream=1 on a course whose graph resolved, only after boot has
   finished so it cannot colour boot timings, and only into a detached scene.
   Activation needs shell/active-hole evidence plus a statement that the
   streaming worker decode reproduces the heights the verified pilot already
   renders — both obtainable without putting one streamed triangle in front of
   anyone. V3D is already published above, so a harness can see the debug
   surface immediately and wait for `stream` to become non-null. */
if (V2_SELECTION.graph && v2StreamProbeRequested(location.search)) {
  const { runV2StreamProbe } = await import('./engine/v2-stream-probe-run.mjs');
  v2StreamProbe = await runV2StreamProbe({
    graph: V2_SELECTION.graph,
    camera,
    backend: IS_GPU ? 'webgpu' : 'webgl2',
    mobile: LOWQ,
    baseUrl: new URL(import.meta.env.BASE_URL, location.href).href,
    activeHoleNumber: hole,
    viewportHeightPixels: Math.max(1, Math.round(innerHeight)),
    /* v2 against v2: the streamed chunks and the pilot tiles are cut on the
       same EPSG:3006 grid, so this parity comparison stays in that frame and
       never crosses the legacy bridge. Crossing it on one side only is how a
       3.5 degree rotation would read as a terrain mismatch. */
    pilotBounds: TERRAIN_PREVIEW.bounds,
    pilotHeightAt: (x, z) => {
      if (!terrainV2.active) return Number.NaN;
      const sample = TERRAIN_PREVIEW.heightAtGrid(x, z);
      return Number.isFinite(sample) ? sample : sample?.height ?? Number.NaN;
    },
  });
  console.info('v2 streaming probe:', v2StreamProbe);
}

addEventListener('pagehide', event => {
  captureReadbackTarget?.dispose();
  captureReadbackTarget = null;
  if (!event.persisted) lightingEnvironment.dispose();
  if (!event.persisted) V2_SELECTION.chunkSource?.dispose();
}, { once: true });

try {
  await firstSceneFrameReady;
} catch (error) {
  msgEl.textContent = 'Kunde inte visa banan. Ladda om och försök igen.';
  console.error('First scene frame:', error);
  throw error;
}
barEl.style.width = '100%';
msgEl.textContent = 'klar';
BOOT_PERF.doneAtMs = +(performance.now() - bootStarted).toFixed(1);
BOOT_PERF.courseReadyAtNavigationMs = +performance.now().toFixed(1);
bootEl.classList.add('done');
setTimeout(() => { document.getElementById('hint').style.opacity = 0; }, 6000);
if (BOOTQ.get('kiosk') === '1') setTimeout(startTour, 1200);
/* the flags' wind (FLAG_WIND): the live reading once the course is up, and
   again as the half-hour cache runs out. Never under det -- a golden must not
   depend on the weather -- nor in an automated browser, where a harness has no
   business calling a third party and a proxy that resets it would read as a
   failure in every gate; `?vind=` is the way in there. */
if (!DET && !navigator.webdriver && FLAG_WIND.source !== 'url') {
  kikWeather();
  setInterval(kikWeather, WEATHER_TTL_MS + 1000);
}
/* Nu follows the sun as it moves (engine/light-now.mjs NU.refreshMs); a harness moves its clock instead */
if (!DET) setInterval(() => { if (lightChoice === 'nu' && !document.hidden) applyNu(); }, NU.refreshMs);

/* Ten seconds of honest measurement, then a decision: a phone crawling at the
   full treatment gets its pixel ratio and bloom dropped on the fly, and the
   offer of the lightweight build (which also thins the instanced forest). */
if (!LOWQ && !QUALITY_LOCK) setTimeout(() => {
  let checked = 0, bad = 0;
  const qt = window.setInterval(() => {
    if (!fps) return;
    checked++;
    if (fps < 22) bad++;
    if (checked >= 10) {
      window.clearInterval(qt);
      autoQualityDone = true;
      if (bad >= 6) {
        lowfx = true;
        /* not under det: a harness run on a software rasterizer is always slow,
           and it must not leave a verdict behind that changes the next visit.

           And NOT when the URL explicitly asked for hi. This verdict is
           STICKY -- it is read back as rememberedQuality on every later visit
           and forces LOWQ, which drops the canvas to devicePixelRatio 1 and
           lets the browser upscale the whole 3D frame (2.6x on a phone). A
           player who reaches for ?q=hi is overruling exactly that, so writing
           'lo' underneath them means the override cannot survive its own
           session, and nothing in the UI says why the picture is soft.
           Reported as "still blurry on both q low and q hi", and the badge in
           the screenshot read "2 m mesh" -- the tell that LOWQ won anyway. */
        if (!DET && qualityParam !== 'hi') {
          try { localStorage.setItem('banvy-quality', 'lo'); } catch {}
        }
        renderResolution.performanceFallback(performance.now());
        if (renderer.__bloomNode) renderer.__bloomNode.strength.value = 0;
        /* and with the glow gone, the clouds' shine that fed it (engine/glow.mjs) */
        setAtmospherePreset(skyMesh, skyPreset(preset, presetName));
        const sp = new URLSearchParams(location.search);
        sp.set('q', 'lo');
        toast(`Låg bildfrekvens — förenklade grafiken. <a href="${location.pathname}?${sp.toString()}">Starta i lättviktsläge</a>`, 10000);
      }
    }
  }, 1000);
}, 4000);

// Development lab only. Normal builds compile out this integration entirely.
if (__GOLFER_LAB__ && new URLSearchParams(location.search).get('golfer') === '1') {
  import('./engine/golfer-course.mjs').then(async ({ mountCourseGolfer }) => {
    setCam('orbit', true);
    courseGolfer = await mountCourseGolfer({ scene, camera, controls, heightAt: renderedGroundH,
      getTee: () => (HOLES[hole - 1].tees.marks[teeIdx] || HOLES[hole - 1].tees.marks[0]).c,
      getGreen: () => HOLES[hole - 1].green.c, getHole: () => hole, kindAt: kikKindAt });
    window.BANVY_GOLFER = courseGolfer;
  }).catch(error => { console.error('Golfer preview:', error); toast('Golfaren kunde inte laddas.', 6000); });
}

/* Spela (?spela=1) plays the course as a game; Återupplev (?aterupplev=<round>)
   replays a round recorded with the map. Both live in apps/golf/src/play,
   outside the hashed runtime: this handle is everything they read or drive here,
   so the game can grow without expiring the prepared startup data again. */
{
  const query = new URLSearchParams(location.search);
  if (query.get('spela') === '1' || query.has('aterupplev')) {
    import('./play/play-mode.mjs').then(async ({ mountPlay }) => {
      playMode = await mountPlay({
        lieContact: LIE_CONTACT,
        scene, camera, controls, renderer, slug: rawBana, courseName: CMETA.name,
        /* the ground the map records shots in (map/map-frames.mjs carries them into this course's frame) */
        ground: V2_SELECTION.graph ? { groundId: V2_SELECTION.graph.groundId, frame: V2_SELECTION.graph.ground.frame } : null,
        holes: HOLES, hole: () => hole, tee: () => teeIdx, goHole,
        heightAt: renderedGroundH, lieAt: kikLie, classify,
        cups: () => FURN.cups,
        trees: () => ({ lists: trees, species: SPECIES.map(s => ({ height: s.templateHeight, radius: s.templateRadius })) }),
        bulkheads: () => M.infra.bulkheads || [],
        water: () => M.water || [],
        boundaries: () => [...(M.marking || []).filter(m => m.c === 'w').map(m => m.pts), ...(M.outOfBounds?.lines || []).map(l => l.line)],
        wind: () => ({ x: AIR.x, z: AIR.z, fromDeg: FLAG_WIND.fromDeg, ms: FLAG_WIND.ms }),
        bag: () => playerBag,
        releaseCamera: () => { if (tour) endTour({ preserveView: true }); stopFlight({ preserveView: true }); camTween.on = false; },
        /* the course's own aids step aside for a game (not saved: the player's preferences stay theirs) */
        quietCourse: () => { strategyOn = false; if (strategyGroup) strategyGroup.visible = false; if (kik) setKik(false, true); },
        setClean, toast, groundHit,
      });
      window.BANVY_PLAY = playMode;
    }).catch(error => { console.error('Spela:', error); toast('Spelläget kunde inte starta.', 6000); });
  }
}

/* The same ten seconds, the other way round: a visit that is only in LOWQ
   because an earlier one was slow measures itself, and a frame rate that is
   plainly fine clears the verdict so the NEXT visit boots at full quality.
   It does not upgrade in place -- instance counts, tree tiers and the canvas
   resolution are all chosen before the first frame -- so the honest thing is
   to say so and let the player reload. The bar is deliberately not the
   downgrade's: it takes 8 clean seconds of 10 to overturn a verdict, where
   6 slow ones of 10 are enough to make one. */
if (REMEMBERED_LOWQ_ONLY && !DET) setTimeout(() => {
  let checked = 0, good = 0;
  const qt = window.setInterval(() => {
    if (!fps) return;
    checked++;
    if (fps >= 45) good++;
    if (checked >= 10) {
      window.clearInterval(qt);
      autoQualityDone = true;
      if (good >= 8) {
        try { localStorage.removeItem('banvy-quality'); } catch {}
        const sp = new URLSearchParams(location.search);
        sp.set('q', 'hi');
        toast(`Datorn klarar full grafik. <a href="${location.pathname}?${sp.toString()}">Ladda om i full kvalitet</a>`, 10000);
      }
    }
  }, 1000);
}, 4000);
