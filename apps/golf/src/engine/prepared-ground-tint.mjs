import { canonicalJson } from '../../../../packages/course-v2/canonical-json.mjs';
import { inflateBounded, sha256Hex } from '../../../../packages/course-v2/runtime/decode-web.mjs';
import { createHttpByteFetcher, resolveV2AssetUrl } from '../../../../packages/course-v2/runtime/http.mjs';
import { CacheStorageByteCache, VerifiedImmutableStore } from '../../../../packages/course-v2/runtime/cache.mjs';

export async function groundTintIdentity({ meta, groundSha256, painted, lowQuality, revision }) {
  return sha256Hex(new TextEncoder().encode(canonicalJson({ version: 1, revision,
    slug: meta.slug, pack: meta.sha256, ground: groundSha256,
    landcover: meta.landcover?.sha256 ?? null, mown: meta.mownSurface?.sha256 ?? null,
    surroundings: meta.surroundings?.sha256 ?? null, painted, lowQuality })));
}

export function preparedTintAllowed(search) {
  const params = new URLSearchParams(search);
  if (params.get('startup') === '0' || params.has('bakeTint')) return false;
  const displayOnly = new Set(['bana', 'hal', 'vy', 'ljus', 'tee', 'skylt', 'ren', 'q', 'det',
    'ghibli', 'gl', 'rdepth', 'hero', 'trees', 'look', 'qualitylock', 'startup', 'v2', 'kiosk',
    'distanthero', 'treemesh', 'treeset', 'treerelief', // drawable tree detail does not change prepared planting/color inputs
    'warmframe', 'treehoist', 'treebands', // nor does when the opening's pipelines and trees are fetched and built
    'impostorshadow', 'foliageshadow', 'shadowreach', 'offscreenshadow', // nor does what casts into the sun's shadow map
    'offcourse', // nor does drawn terrain detail: CPU heights come from the 1 m source
    // nor do the visual fixes' before switches: shading, textures and draw order only
    'detailupload', 'mowfade', 'localheight', 'coverglow', 'pondfetch', 'waternormal',
    'dither', 'bloomknee', 'skyhaze', 'skyorder', 'furnitureshadow',
    // nor do the lighting batch's before switches: light, sky and crown colour only
    'shadowtint', 'sunglow', 'hazewarm', 'crowndepth', 'backlight',
    // nor do the landscape batch's: tree colour from the planted positions, and ground shading
    'standtint', 'surfacegloss', 'surfaceedges', 'groundrelief',
    'pineboughs', 'birchveil', 'birchsprigs', 'autumnstands',
    // nor do the air batch's: sway, sky drift, cloud shade and mist are drawn, not prepared
    'onewind', 'cloudshadows', 'valleymist', 'skyreturn', 'hollowair',
    // nor do the water batch's: the water's light and ripples are drawn; its prepared fields are untouched
    'nordicwater', 'waterwind',
    // nor do the glow batch's: the glow's threshold and the clouds' shine are drawn
    'glowthreshold', 'cloudglow',
    // nor do the buildings batch's: a wall's foot and a roof's ridge are drawn
    'wallbase', 'roofridge',
    // nor does the house kit: the houses' shells, their Blender parts and their measured roofs are drawn
    'houses', 'roofs', 'houseparts',
    // nor do the water road pass's: the sun's road, the water's mirror, the waves' relief and the open sea are drawn
    'waterroad', 'watermirror', 'waterrelief', 'opensea',
    // nor does the glint from above: a field of sparkles is drawn
    'glintabove',
    // nor do the water from above's: the water's cloud shade and its patches seen from above are drawn
    'watercloud', 'waterlanes',
    // nor does the shores' fade: the sheet's opacity is drawn (waterreach, waterlevel and
    // shoredamp move the beds and the bank's colour, so they are not on this list)
    'shorefade',
    // nor does a clipped lake's shore: the shallows band's distance on the sheet is drawn
    'clippedshore',
    // nor does a measured ground's sheet: how high its lakes' sheets stand over their levels is drawn
    'measuredsheet',
    // nor does the lights audit's: the lights' colours, the glaze on the land and the storm's wind are drawn
    'lights',
    // nor does winter's snow, nor Nu's moment: snow, bare broadleaves, ice and the sun's place are drawn
    'snow', 'klocka', 'snowpack', 'snowrim', 'iceedge',
    // nor do the clouds batch's: the clouds' light and their shadows' stretch are drawn
    'cloudlight', 'cloudstretch',
    // nor do the ground batch's: the class edges, the stripes' reach, the hard ground's finish, and the
    // cover's light, shadows, colours and seat are drawn (?reedlakes=0 moves plantings, and is not here),
    'groundedges', 'stripereach', 'hardground', 'coverlight', 'covershadow', 'covercolour', 'coverseat',
    // nor do the turf batch's: the turf's grain, the wear and damp, and the bare ground's mottle and edges are drawn
    'turfgrain', 'groundwear', 'bareground',
    // Surface response and the bend of existing blades only, after tint preparation.
    'nap', 'cutwear', 'tuftblend', 'liecontact',
    // Rake runs, wear bands and a stone's foot: colour on surfaces and stones already placed.
    'rakerun', 'wearband', 'stonefoot', 'rootlight', 'coverleaf',
    // nor does the green grid's bead: its size, run and rim are drawn
    'greengrid',
    // nor does the grass round the ball: its blades are drawn round the eye, from the ground's own fields
    'neargrass',
    // nor does the crowns' cut through the MSAA samples: the leaf cards' cut is drawn
    'crowncoverage',
    // nor does the shadow's filter: the grid or the noise-turned disc is how the map is read
    'shadowgrid',
    // nor does the haze's spectrum: distance's blue is drawn over the land's colour
    'hazespectrum',
    // nor do the air's motes: drawn round the eye, from nothing prepared
    'airmotes',
    // nor do the god rays: the scene's depth marched through the sun's shadow map after it is drawn
    'godrays',
    // nor do the martall's further forms: the same trees, planted where they were, drawn by more templates
    'martallforms',
    // nor the tree shading and detail befores: the sun through a crown, and a model for what stands near the eye
    'crownsun', 'neartree', 'fillbands',
    // nor the ditches' water drawn over the coarser ground round it: its depth is drawn nearer the eye
    'ditchdrape',
    // nor the traced boulders, which stand on the ground and change none of it
    'rockstones',
    // nor an estate's flags flown as cloth: the pins' cloth drawn on its poles, from nothing prepared
    'estateflags',
    // and the surface relief pilot, which the painted finish never read
    'surfaceRelief']);
  return [...params.keys()].every(key => displayOnly.has(key));
}

export async function loadPreparedGroundTint({ reference, identity, baseUrl, fetchImpl = globalThis.fetch, cacheStorage, cache }) {
  if (!reference || reference.identity !== identity) return null;
  if (!Number.isSafeInteger(reference.bytes) || reference.bytes < 1 || reference.bytes > 8 * 1024 * 1024 ||
      !Number.isSafeInteger(reference.decodedBytes) || reference.decodedBytes < 1 || reference.decodedBytes > 16 * 1024 * 1024 ||
      !/^[a-f0-9]{64}$/.test(reference.sha256) || !/^[a-f0-9]{64}$/.test(reference.decodedSha256)) return null;
  const store = new VerifiedImmutableStore({ fetchBytes: createHttpByteFetcher(fetchImpl),
    cache: cache || new CacheStorageByteCache({ cacheStorage, cacheName: 'banvy-prepared-ground-tint-v1' }),
    urlFor: ref => resolveV2AssetUrl(ref.url, baseUrl) });
  try {
    const result = await store.load(reference, { verify: async (ref, bytes) => {
      if (bytes.byteLength !== ref.bytes || await sha256Hex(bytes) !== ref.sha256) throw new Error('prepared tint transport mismatch');
      const payload = await inflateBounded(bytes, ref.decodedBytes);
      if (payload.byteLength !== ref.decodedBytes || await sha256Hex(payload) !== ref.decodedSha256) throw new Error('prepared tint identity mismatch');
      return payload;
    } });
    return { bytes: result.value, layers: reference.layers };
  } catch { return null; }
}

export function applyPreparedGroundTint(tint, prepared) {
  if (!prepared || !Array.isArray(prepared.layers) || prepared.layers.length !== 2) return false;
  let offset = 0;
  for (let i = 0; i < 2; i++) {
    const layer = tint[i ? 'far' : 'near'], meta = prepared.layers[i];
    if (!meta || !meta.bounds || meta.n !== layer.n || meta.dx !== layer.dx || canonicalJson(meta.bounds) !== canonicalJson(layer.bounds) ||
        meta.bytes !== layer.texture.image.data.byteLength || meta.offset !== offset) return false;
    offset += meta.bytes;
  }
  if (offset !== prepared.bytes.byteLength) return false;
  for (let i = 0; i < 2; i++) {
    const layer = tint[i ? 'far' : 'near'], meta = prepared.layers[i];
    layer.texture.image.data.set(prepared.bytes.subarray(meta.offset, meta.offset + meta.bytes));
    layer.texture.needsUpdate = true;
  }
  return true;
}
