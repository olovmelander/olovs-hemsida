/* The map's renderer: raw WebGL2, no engine.

   This is deliberately not the simulator's renderer. A map needs a handful of
   materials and no post, so three.js would be most of the download and none of
   the picture. But it draws the same world: the same 1 m heights, and the same
   trees, as the billboards of the simulator's own impostors (see
   engine/tree-impostor.mjs, whose mapping the tree shaders here must keep to).

   One frame, in order:
   - the ground: one shared grid per patch, moved by each tile's height texture.
     The mesh only carries the silhouette; light, contours and surface read every
     1 m sample per pixel, so it stays a few tens of thousands of triangles;
   - the shadows: every tree and building flattened along the sun onto the ground.
     Stencil lets each pixel darken once, so a wood's shadows join instead of
     stacking up into black;
   - buildings, then trees, then the sky behind what is left. */
import { createGreenCache, CACHED_PULSE_INK, FOREGROUND_UNIT, VISIBILITY_UNIT } from './map-green-cache.mjs';
import { GRID_VERTEX_FLOATS, PULSE_FLOATS } from './map-greengrid.mjs';
import { SLOPE_LIMIT } from './map-height.mjs';
import { SHADE_SIZE } from './map-horizon.mjs';
import { PATCH_GRIDS, shareTrees, TILE_SAMPLES, TILE_SEGMENTS } from './map-lod.mjs';
import { HOUSE_FLOATS, MAP_WALL_FOOT } from './map-houses.mjs';

/* How much larger a thinned tile's trees may stand: past twice their size they read as
   other trees, not as the same wood seen from further off. */
const MAX_THIN = 2;
/* The shore's tone is read over this many metres on every tile: a 1 m tile's old mip 4. */
export const WATER_TONE_METRES = 16;
/* The texture unit of the whole ground's shore field. The green cache's layers have
   their own (GREEN_CACHE_UNITS, 9 to 11), and no texture here may take one: on the
   scene layer's unit, a still green view was copied into this one-channel field and
   shown red (map-green-cache.test.mjs). */
export const SHORE_UNIT = 8;

const GROUND_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aGrid;
uniform mat4 uClip;
uniform vec3 uPatch;      /* world x, z and size of this patch */
uniform vec3 uRange;      /* u, v and span of this patch in its tile */
uniform vec2 uHeight;     /* the tile's height base, its skirt's depth */
uniform float uExaggeration;
uniform sampler2D uHeights;
out vec2 vUv;
out vec2 vSample;
out vec3 vWorld;
out vec3 vShown;
void main() {
  vec2 uv = uRange.xy + aGrid.xy * uRange.z;
  vec2 st = (uv * ${TILE_SEGMENTS}.0 + 0.5) / ${TILE_SAMPLES}.0;
  float ground = textureLod(uHeights, st, 0.0).r + uHeight.x;
  vec3 world = vec3(uPatch.x + aGrid.x * uPatch.z,
                    ground * uExaggeration - aGrid.z * uHeight.y,
                    uPatch.y + aGrid.y * uPatch.z);
  vUv = uv;
  vSample = st;
  vWorld = vec3(world.x, ground, world.z);
  vShown = world;
  gl_Position = uClip * vec4(world, 1.0);
}`;

// An equal-height area has no unique contour path. Include the same two-pixel
// fringe used to draw the line, so the adjacent cell cannot outline its edge.
export const PLATEAU_CONTOUR_GLSL = `
bool flatContourCell(sampler2D heights, ivec2 cell, ivec2 last, float target, float tolerance) {
  if (any(lessThan(cell, ivec2(0))) || any(greaterThanEqual(cell, last))) return false;
  float first = texelFetch(heights, cell, 0).r;
  if (abs(first - target) > tolerance) return false;
  vec3 rest = vec3(texelFetch(heights, cell + ivec2(1, 0), 0).r,
                   texelFetch(heights, cell + ivec2(0, 1), 0).r,
                   texelFetch(heights, cell + ivec2(1, 1), 0).r);
  return all(equal(rest, vec3(first)));
}
bool onContourPlateau(sampler2D heights, vec2 post, vec2 fringe, float target, float tolerance) {
  ivec2 cell = ivec2(floor(post)), last = textureSize(heights, 0) - 1;
  if (flatContourCell(heights, cell, last, target, tolerance)) return true;
  vec2 within = fract(post);
  ivec2 side = ivec2(greaterThan(within, 1.0 - fringe)) - ivec2(lessThan(within, fringe));
  if (side.x != 0 && flatContourCell(heights, cell + ivec2(side.x, 0), last, target, tolerance)) return true;
  if (side.y != 0 && flatContourCell(heights, cell + ivec2(0, side.y), last, target, tolerance)) return true;
  return side.x != 0 && side.y != 0 && flatContourCell(heights, cell + side, last, target, tolerance);
}`;

const GROUND_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
in vec2 vSample;
in vec3 vWorld;
in vec3 vShown;
uniform sampler2D uPaint;
uniform sampler2D uMask;     /* water, mown turf, sand; all three is forest */
uniform sampler2D uRelief;
uniform sampler2D uHeights;
uniform sampler2D uDetail;
uniform vec2 uHeightEncoding;    /* tile minimum, native height increment in metres */
uniform float uMaskTexel;    /* metres a texel of this tile's mask covers */
uniform float uToneMetres;   /* how wide the shore's tone is read; 0 is the before, a fixed mip */
uniform sampler2D uShoreField; /* how much of the ground round a point is water, the whole ground's */
uniform vec4 uShore;         /* the field's corner and its size in metres; no field at size 0 */
uniform float uShoreTexel;   /* metres a texel of the field covers */
uniform vec3 uSun;
uniform vec3 uFill;
uniform float uSlopeGain;
uniform vec3 uEye;
uniform vec2 uFog;
uniform vec3 uHaze;
uniform vec3 uZenith;
uniform vec3 uContour;    /* interval, strength, index every Nth */
uniform vec2 uTint;       /* the course's height range, for the broad tint */
uniform vec4 uShading;    /* darkest, brightest, near relief, broad relief */
uniform float uCloseness; /* 0 from afar, 1 close enough to see the turf */
uniform vec3 uGrade;      /* the light's exposure and colour */
uniform vec3 uWarm;       /* what sunlit ground takes on */
uniform vec3 uCool;       /* and shaded ground */
uniform float uSunShare;  /* how much of the shaping light is direct sun */
uniform vec2 uCloud;      /* how much sky is cloud, how much sun its shade takes */
uniform vec3 uWaterNear;
uniform vec3 uWaterFar;
uniform float uSaturation;
uniform float uAutumn;
uniform float uDormant;
uniform float uSnow;
uniform float uIce;
uniform sampler2D uHillShade;
uniform float uHillDark;  /* how much sun a hill's shadow takes; 0 for a high sun */
out vec4 colour;

const float SLOPE_LIMIT = ${SLOPE_LIMIT.toFixed(1)};

${PLATEAU_CONTOUR_GLSL}

void main() {
  vec3 ground = texture(uPaint, vUv).rgb;
  vec3 kind = texture(uMask, vUv).rgb;
  vec4 baked = texture(uRelief, vSample);
  vec4 fine = texture(uDetail, vWorld.xz / 21.0);
  vec4 broad = texture(uDetail, vWorld.xz / 187.0);
  float blades = texture(uDetail, vWorld.xz / 4.7).r;

  /* White is forest. The classes stay separate through the texture's filtering,
     because a blend of two pure colours is still a sum of the two. */
  float forest = min(kind.r, min(kind.g, kind.b));
  float water = kind.r - forest;
  float turf = (kind.g - forest) * (1.0 - water), sand = (kind.b - forest) * (1.0 - water);
  float wild = max(1.0 - water - turf - sand - forest, 0.0);

  /* The surface itself: rough in clumps, mown turf nearly even, sand grained. */
  ground *= 1.0
    + wild * ((broad.g - 0.5) * 0.13 + ((fine.g - 0.5) * 0.3 + (blades - 0.5) * 0.28) * uCloseness)
    + turf * ((broad.b - 0.5) * 0.04 + (blades - 0.5) * 0.09 * uCloseness)
    + sand * (blades - 0.5) * 0.08 * uCloseness;

  /* The seasons: broadleaves turn in stands, the rough goes to straw. */
  if (uAutumn > 0.0) {
    float stand = smoothstep(0.42, 0.6, broad.g + (fine.g - 0.5) * 0.3);
    ground = mix(ground, ground * vec3(1.9, 1.16, 0.5), forest * stand * uAutumn * 0.62);
    ground = mix(ground, ground * vec3(1.13, 1.02, 0.8), wild * uAutumn * 0.42);
  }
  if (uDormant > 0.0) {
    float grey = dot(ground, vec3(0.3, 0.59, 0.11));
    vec3 straw = grey * vec3(1.12, 1.0, 0.72);
    ground = mix(ground, straw, (wild * 0.62 + turf * 0.3) * uDormant);
  }

  /* Snow settles over everything, thinnest under the trees, and leaves the course
     just visible beneath it: a map still has to show where the fairway is. */
  if (uSnow > 0.0) {
    float settled = uSnow * (wild * 0.97 + turf * 0.72 + sand * 0.9 + forest * 0.52);
    ground = mix(ground, vec3(0.92, 0.95, 0.99) * (1.0 + (broad.g - 0.5) * 0.05), settled);
  }

  vec2 e = baked.rg * 2.0 - 1.0;
  vec2 slope = sign(e) * e * e * SLOPE_LIMIT * uSlopeGain;
  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));

  /* Level ground keeps its colour exactly: the light only ever departs from it,
     so a green is the same green on every hole. The fill comes from the top left
     of the screen and turns with the map, so slopes still read when the sun is
     behind the view. */
  float lit = (dot(normal, uSun) - uSun.y) * 1.25 * uSunShare + (dot(normal, uFill) - uFill.y) * 0.5;
  /* Sand is bright and takes less from the light than grass does: a bunker's
     face should read as a slope, not as a grey stain. */
  float shade = 1.0 + clamp(lit, uShading.x, uShading.y) * (1.0 - 0.45 * sand);

  /* Hollows hold shade and crests catch light, near and broad. */
  shade *= 1.0 + (baked.b - 0.5) * -uShading.z + (baked.a - 0.5) * -uShading.w;

  /* A little more light higher up, which reads as height from any distance. */
  float rise = clamp((vWorld.y - uTint.x) / max(uTint.y - uTint.x, 1.0), 0.0, 1.0);
  shade *= 0.95 + 0.1 * rise;

  /* The shadow of the land itself, when the sun is low enough to throw one. */
  if (uHillDark > 0.0) {
    float lit = texture(uHillShade, (vUv * ${SHADE_SIZE - 1}.0 + 0.5) / ${SHADE_SIZE}.0).r;
    shade *= 1.0 - (1.0 - lit) * uHillDark;
  }

  /* Cloud shade drifting over the land, the largest scale the eye reads as air. */
  if (uCloud.y > 0.0) {
    float cloud = smoothstep(0.62 - uCloud.x, 0.84 - uCloud.x, texture(uDetail, vWorld.xz / 2600.0).g);
    shade *= 1.0 - cloud * uCloud.y * 0.34;
  }

  vec3 shown = ground * shade;
  /* Sunlit ground warms and shaded ground cools, as it does outdoors. */
  shown *= mix(uWarm, uCool, clamp(0.5 + (1.0 - shade) * 1.8, 0.0, 1.0)) * uGrade;

  if (water > 0.01) {
    vec3 toEye = normalize(uEye - vShown);
    vec2 ripple = (fine.ab - 0.5) * 0.09 + (broad.ab - 0.5) * 0.05;
    vec3 surface = normalize(vec3(ripple.x, 1.0, ripple.y));
    float facing = 1.0 - max(dot(surface, toEye), 0.0);
    float fresnel = 0.03 + 0.97 * facing * facing * facing * facing * facing;
    vec3 reflected = reflect(-toEye, surface);
    vec3 sky = mix(uHaze, uZenith, pow(clamp(reflected.y, 0.0, 1.0), 0.65));
    float glint = pow(max(dot(reflected, uSun), 0.0), 260.0) * 1.2;
    /* How far from the shore: shallows run teal and the open water deep. It is
       read off the whole ground's shore field over the same metres everywhere: a
       tile's own mask sees no shore past its edge, so where a shore lay near one
       the lake turned tone along a straight seam (the blind review, Bro Hof
       Stadium 13, 15 and 17, 27 November). Off the field, and before it has
       arrived, the tile's own mask; ?watertone=before is its fixed mip. */
    vec2 shoreAt = (vWorld.xz - uShore.xy) / max(uShore.zw, vec2(1e-3));
    float open;
    if (uToneMetres > 0.0 && uShore.z > 0.0 && shoreAt == clamp(shoreAt, 0.0, 1.0)) {
      float share = textureLod(uShoreField, shoreAt, max(0.0, log2(uToneMetres / uShoreTexel))).r;
      open = smoothstep(0.45, 0.98, share);
    } else {
      float toneMip = uToneMetres > 0.0 ? max(0.0, log2(uToneMetres / max(uMaskTexel, 1e-3))) : 4.0;
      vec3 wide = textureLod(uMask, vUv, toneMip).rgb;
      open = smoothstep(0.45, 0.98, wide.r - min(wide.g, wide.b));
    }
    vec3 body = mix(uWaterNear, uWaterFar, open);
    vec3 open_water = mix(body, sky, clamp(fresnel * 1.6 + 0.16, 0.0, 1.0)) + glint;
    /* A lake frozen and snowed over; the sea stays open. */
    vec3 ice = mix(vec3(0.8, 0.87, 0.93), vec3(0.93, 0.95, 0.98), broad.g) * shade;
    shown = mix(shown, mix(open_water, ice, uIce), clamp(water * 1.4, 0.0, 1.0));
  }

  float height = texture(uHeights, vSample).r + uHeightEncoding.x;
  float level = height / uContour.x;
  float across = fwidth(level);
  /* Wide enough on a dense screen to stay a line instead of breaking into dots. */
  float line = 1.0 - smoothstep(0.9, 2.0, abs(fract(level - 0.5) - 0.5) / max(across, 1e-5));
  vec2 post = vSample * vec2(textureSize(uHeights, 0)) - 0.5;
  vec2 fringe = min(vec2(0.49), 2.0 * fwidth(post));
  if (uContour.y > 0.0 && line > 0.0 && onContourPlateau(uHeights, post, fringe,
        round(level) * uContour.x - uHeightEncoding.x, uHeightEncoding.y * 0.5)) line = 0.0;
  /* Contours thin out rather than fill in where the ground is too steep for
     the eye to separate them. */
  float room = 1.0 - smoothstep(0.16, 0.34, across);
  float major = 1.0 - step(0.5 / uContour.z, abs(fract(level / uContour.z - 0.5 / uContour.z + 0.5) - 0.5));
  shown = mix(shown, shown * 0.66, (1.0 - water) * line * room * uContour.y * (0.55 + 0.45 * major));

  float reach = length(vShown.xz - uEye.xz);
  float fog = smoothstep(uFog.x, uFog.y, reach);
  /* Blue scatters first, so distance goes blue before it goes pale. */
  shown = mix(shown, uHaze, pow(vec3(fog), vec3(1.5, 1.2, 0.9)));
  shown = mix(vec3(dot(shown, vec3(0.3, 0.59, 0.11))), shown, uSaturation);
  colour = vec4(shown, 1.0);
}`;

const SKY_VERTEX = `#version 300 es
out vec2 vClip;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  vClip = p;
  gl_Position = vec4(p, 1.0, 1.0);
}`;
const SKY_FRAGMENT = `#version 300 es
precision mediump float;
in vec2 vClip;
uniform vec3 uHaze;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform sampler2D uDetail;
uniform vec2 uClouds;     /* how much cloud, how far the map has turned */
out vec4 colour;
void main() {
  float up = clamp(vClip.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 sky = mix(uHorizon, uZenith, up * up);
  /* Soft clouds near the horizon, turning with the view. */
  vec2 place = vec2(vClip.x * 0.22 + uClouds.y, 0.2 + up * 0.46);
  float cloud = smoothstep(0.5, 0.74, texture(uDetail, place).g) * uClouds.x;
  sky = mix(sky, mix(uHaze, vec3(1.0), 0.7), cloud * (1.0 - up * up));
  colour = vec4(sky, 1.0);
}`;

/* The impostor's mapping, in GLSL. engine/tree-impostor.mjs holds it in JS and TSL;
   these must keep to it, and map.test.mjs holds the JS and this file together. */
const IMPOSTOR_COMMON = `
const float FRAMES = 8.0;
void viewBasis(vec3 v, out vec3 right, out vec3 up) {
  float a = 1.0 / max(v.y + 1.0, 1e-4);
  right = vec3(1.0 - v.x * v.x * a, -v.x, -v.x * v.z * a);
  up = vec3(v.x * v.z * a, v.z, v.z * v.z * a - 1.0);
}
vec3 turnBack(vec3 v, float c, float s) { return vec3(v.x * c - v.z * s, v.y, v.x * s + v.z * c); }
vec3 frameDirection(vec2 frame) {
  vec2 t = frame / (FRAMES - 1.0) * 2.0 - 1.0;
  float x = (t.x - t.y) * 0.5, z = (t.x + t.y) * 0.5;
  return normalize(vec3(x, max(1.0 - abs(x) - abs(z), 0.0), z));
}
vec2 inFrame(vec2 frame, vec3 local, float radius) {
  vec3 right, up;
  viewBasis(frameDirection(frame), right, up);
  return vec2(dot(local, right), dot(local, up)) / (2.0 * radius) + 0.5;
}
vec2 gridOf(vec3 local) {
  float l1 = max(abs(local.x) + abs(local.y) + abs(local.z), 1e-6);
  float px = local.x / l1, pz = local.z / l1;
  return clamp(vec2(px + pz, pz - px) * 0.5 + 0.5, 0.0, 1.0) * (FRAMES - 1.0);
}`;

const TREE_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aTree;    /* x, ground, z, yaw */
layout(location = 2) in vec4 aSize;    /* crown scale, height scale, species layer, tone */
uniform mat4 uClip;
uniform float uExaggeration;
uniform vec3 uEye;
uniform vec2 uFade;
uniform bool uFullSize;
uniform float uThin;                   /* a thinned tile's trees stand larger, so its wood keeps its cover */
uniform vec2 uFog;
uniform vec2 uCalm;                    /* where far crowns begin and end settling */
uniform vec3 uShapes[6];               /* radius, centre, height of each layer */
${IMPOSTOR_COMMON}
uniform int uDetailedCount;
flat out int vSingleFrame;
out vec4 vFramesAB;
out vec4 vFrameCDominant;
out vec4 vUvAB;
out vec2 vUvC;
out vec3 vWeights;
out vec4 vTree;                        /* layer, tone, cos yaw, sin yaw */
out vec3 vLevel;                       /* how far up the tree, how far away, how calm */
void main() {
  vec3 shape = uShapes[int(aSize.z)];
  float reach = distance(vec2(aTree.x, aTree.z), uEye.xz);
  /* Distant landscape fades into its canopy. Foreground crowns keep their size. */
  float grown = uFullSize ? 1.0 : 1.0 - smoothstep(uFade.x, uFade.y, reach);
  vec3 scale = vec3(aSize.x, aSize.y, aSize.x) * max(grown, 0.0001) * uThin;
  vec3 base = vec3(aTree.x, aTree.y * uExaggeration, aTree.z);
  vec3 centre = base + vec3(0.0, shape.y * scale.y, 0.0);
  vec3 view = normalize(uEye - centre);
  vec3 right, up;
  viewBasis(view, right, up);
  float halfW = length(right * scale) * shape.x, halfH = length(up * scale) * shape.x;
  vec3 offset = right * (aCorner.x * halfW * 2.0) + up * (aCorner.y * halfH * 2.0);
  vec3 world = centre + offset;

  float c = cos(aTree.w), s = sin(aTree.w);
  vec3 local = normalize(turnBack(view, c, s) / scale);
  vec3 localOffset = turnBack(offset, c, s) / scale;
  vec2 grid = clamp(gridOf(local), 0.0, FRAMES - 1.0 - 1e-4);
  vec2 i0 = floor(grid), f = grid - i0;
  bool lower = f.x + f.y <= 1.0;
  vec2 frameA = i0 + (lower ? 0.0 : 1.0), frameB = vec2(i0.x + 1.0, i0.y), frameC = vec2(i0.x, i0.y + 1.0);
  vec3 weights = lower ? vec3(1.0 - f.x - f.y, f.x, f.y) : vec3(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x);
  vFramesAB = vec4(frameA, frameB);
  vFrameCDominant = vec4(frameC, weights.x >= weights.y && weights.x >= weights.z ? frameA : weights.y >= weights.z ? frameB : frameC);
  vUvAB = vec4(inFrame(frameA, localOffset, shape.x), inFrame(frameB, localOffset, shape.x));
  vUvC = inFrame(frameC, localOffset, shape.x);
  vWeights = weights;
  vSingleFrame = gl_InstanceID >= uDetailedCount ? 1 : 0;
  vTree = vec4(aSize.z, aSize.w, c, s);
  vLevel = vec3(clamp((world.y - base.y) / max(shape.z * scale.y, 0.01), 0.0, 1.0), smoothstep(uFog.x, uFog.y, reach), smoothstep(uCalm.x, uCalm.y, reach));
  gl_Position = uClip * vec4(world, 1.0);
}`;

const TREE_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2DArray;
flat in int vSingleFrame;
in vec4 vFramesAB;
in vec4 vFrameCDominant;
in vec4 vUvAB;
in vec2 vUvC;
in vec3 vWeights;
in vec4 vTree;
in vec3 vLevel;
uniform sampler2DArray uColours;
uniform sampler2DArray uNormals;
uniform vec3 uSun;
uniform vec3 uHaze;
uniform vec3 uSunLight;
uniform vec3 uSkyLight;
uniform float uAutumn;
uniform float uBare;
uniform float uSnow;
uniform vec3 uRamps[27];
uniform vec2 uBreaks[3];
uniform float uSaturation;
out vec4 colour;
const float FRAMES = 8.0;
vec4 picture(sampler2DArray atlas, vec2 frame, vec2 p) {
  if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) return vec4(0.0);
  return texture(atlas, vec3((frame + clamp(p, 0.004, 0.996)) / FRAMES, vTree.x));
}
void main() {
  vec2 dominant = vFrameCDominant.zw == vFramesAB.xy ? vUvAB.xy : vFrameCDominant.zw == vFramesAB.zw ? vUvAB.zw : vUvC;
  // Extra foreground crowns keep species, lighting, size and position. The
  // dominant view alone costs two fewer colour samples and no shadow pass.
  vec4 albedo = vSingleFrame == 1 ? picture(uColours, vFrameCDominant.zw, dominant)
              : picture(uColours, vFramesAB.xy, vUvAB.xy) * vWeights.x
              + picture(uColours, vFramesAB.zw, vUvAB.zw) * vWeights.y
              + picture(uColours, vFrameCDominant.xy, vUvC) * vWeights.z;
  float coverage = albedo.a;
  /* Cut through the MSAA samples: a hard alpha test keeps or drops whole pixels,
     which is what makes a crown sparkle against the ground as the map moves. */
  float cut = clamp((coverage - 0.42) / max(fwidth(coverage), 0.0001) + 0.5, 0.0, 1.0);
  if (cut <= 0.0) discard;
  vec3 skin = albedo.rgb / max(coverage, 0.001);

  vec3 local = picture(uNormals, vFrameCDominant.zw, dominant).rgb * 2.0 - 1.0;
  float c = vTree.z, s = vTree.w;
  vec3 normal = normalize(vec3(local.x * c + local.z * s, local.y, -local.x * s + local.z * c));

  /* Sunlit needles are warm and the crown's far side takes the sky. */
  /* A bare broadleaf keeps its trunk, and its crown thins to a grey haze of twigs:
     the same outline at a fraction of the coverage, which the MSAA samples turn
     into something see-through. Leaves are told from bark by their green. */
  if (uBare > 0.0 && vTree.x > 1.5) {
    float leaf = smoothstep(0.0, 0.05, skin.g - skin.b);
    cut *= 1.0 - leaf * uBare * 0.68;
    skin = mix(skin, vec3(0.3, 0.26, 0.23), leaf * uBare);
  }

  /* Broadleaves turn by the simulator's own ramps. A birch's white trunk has no
     green in it and keeps its colour. */
  if (uAutumn > 0.0 && vTree.x > 1.5) {
    int family = vTree.x < 2.5 ? 0 : vTree.x < 3.5 ? 2 : 1;
    vec2 breaks = uBreaks[family];
    int ramp = vTree.y < breaks.x ? 0 : vTree.y < breaks.y ? 1 : 2;
    vec3 c0 = uRamps[family * 9 + ramp * 3], c1 = uRamps[family * 9 + ramp * 3 + 1], c2 = uRamps[family * 9 + ramp * 3 + 2];
    float level = clamp(dot(skin, vec3(0.3, 0.59, 0.11)) * 1.9, 0.0, 1.0);
    vec3 turned = level < 0.5 ? mix(c0, c1, level * 2.0) : mix(c1, c2, level * 2.0 - 1.0);
    skin = mix(skin, turned, uAutumn * smoothstep(0.0, 0.05, skin.g - skin.b));
  }

  /* Snow lies on what faces the sky. */
  if (uSnow > 0.0 && vTree.x < 1.5) skin = mix(skin, vec3(0.9, 0.93, 0.97), uSnow * 0.62 * smoothstep(0.25, 0.85, normal.y));

  float sun = clamp(dot(normal, uSun) * 0.62 + 0.42, 0.0, 1.0);
  vec3 light = mix(uSkyLight, uSunLight, sun);
  /* A stand's lower crowns sit in each other's shade. */
  light *= mix(0.66, 1.08, smoothstep(0.08, 0.72, vLevel.x));
  /* Far off, a crown is a few pixels: one tree's tone and a sunlit top read as glitter
     on the painted wood under it, so they settle toward the wood's (owner, 27 November). */
  vec3 tone = mix(mix(vec3(0.9, 0.95, 0.84), vec3(1.1, 1.06, 0.94), vTree.y), vec3(0.97, 0.99, 0.9), vLevel.z * 0.6);
  vec3 lit = skin * tone * light;
  lit = mix(lit, mix(vec3(dot(lit, vec3(0.3, 0.59, 0.11))), lit, 0.85) * vec3(0.9, 0.92, 0.93), vLevel.z);
  vec3 shown = mix(lit, uHaze, vLevel.y * vLevel.y);
  colour = vec4(mix(vec3(dot(shown, vec3(0.3, 0.59, 0.11))), shown, uSaturation), cut);
}`;

/* A tree's shadow is its picture as the sun sees it, laid along the sun's rays. */
const SHADOW_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aTree;
layout(location = 2) in vec4 aSize;
uniform mat4 uClip;
uniform float uExaggeration;
uniform vec3 uEye;
uniform vec2 uFade;
uniform bool uFullSize;
uniform float uThin;                   /* a thinned tile's trees stand larger, so its wood keeps its cover */
uniform vec3 uSun;
uniform vec3 uShapes[6];
${IMPOSTOR_COMMON}
out vec2 vUv;
flat out float vLayer;
void main() {
  vec3 shape = uShapes[int(aSize.z)];
  float reach = distance(vec2(aTree.x, aTree.z), uEye.xz);
  float grown = uFullSize ? 1.0 : 1.0 - smoothstep(uFade.x, uFade.y, reach);
  vec3 scale = vec3(aSize.x, aSize.y, aSize.x) * max(grown, 0.0001) * uThin;
  vec3 base = vec3(aTree.x, aTree.y * uExaggeration, aTree.z);
  vec3 centre = base + vec3(0.0, shape.y * scale.y, 0.0);
  vec3 right, up;
  viewBasis(uSun, right, up);
  float halfW = length(right * scale) * shape.x, halfH = length(up * scale) * shape.x;
  vec3 offset = right * (aCorner.x * halfW * 2.0) + up * (aCorner.y * halfH * 2.0);
  vec3 world = centre + offset;
  vec3 ground = world - uSun * ((world.y - base.y) / uSun.y);

  float c = cos(aTree.w), s = sin(aTree.w);
  vec3 local = normalize(turnBack(uSun, c, s) / scale);
  vec3 localOffset = turnBack(offset, c, s) / scale;
  vec2 frame = floor(clamp(gridOf(local), 0.0, FRAMES - 1.0) + 0.5);
  vec2 p = inFrame(frame, localOffset, shape.x);
  vUv = (frame + clamp(p, 0.004, 0.996)) / FRAMES;
  vLayer = aSize.z;
  gl_Position = uClip * vec4(ground, 1.0);
}`;
const SHADOW_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 vUv;
flat in float vLayer;
uniform sampler2DArray uColours;
uniform vec3 uShadow;
uniform float uBare;
out vec4 colour;
void main() {
  /* A bare tree throws little more than its trunk. */
  if (vLayer > 1.5 && uBare > 0.5) discard;
  /* A shadow is softer than the leaves that cast it, so it reads a mip above the
     crown, and its edge goes through the MSAA samples as a crown's does. */
  float cover = texture(uColours, vec3(vUv, vLayer), 0.8).a;
  float cut = clamp((cover - 0.3) / max(fwidth(cover), 0.0001) + 0.5, 0.0, 1.0);
  if (cut <= 0.0) discard;
  colour = vec4(uShadow, cut);
}`;

/* The dark at a tree's foot, whichever way the sun falls: what stands it on the
   ground instead of floating over it. */
const CONTACT_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aTree;
layout(location = 2) in vec4 aSize;
uniform mat4 uClip;
uniform float uExaggeration;
uniform vec3 uEye;
uniform vec2 uFade;
uniform bool uFullSize;
uniform float uThin;                   /* a thinned tile's trees stand larger, so its wood keeps its cover */
uniform vec3 uShapes[6];
out vec2 vSpot;
void main() {
  float reach = distance(vec2(aTree.x, aTree.z), uEye.xz);
  float grown = uFullSize ? 1.0 : 1.0 - smoothstep(uFade.x, uFade.y, reach);
  float size = uShapes[int(aSize.z)].x * aSize.x * 1.15 * max(grown, 0.0001) * uThin;
  vec3 place = vec3(aTree.x + aCorner.x * size, aTree.y * uExaggeration, aTree.z + aCorner.y * size);
  vSpot = aCorner * 2.0;
  gl_Position = uClip * vec4(place, 1.0);
}`;
const CONTACT_FRAGMENT = `#version 300 es
precision mediump float;
in vec2 vSpot;
out vec4 colour;
void main() {
  float d = dot(vSpot, vSpot);
  if (d >= 1.0) discard;
  float dark = (1.0 - d) * (1.0 - d);
  colour = vec4(mix(vec3(1.0), vec3(0.62, 0.68, 0.66), dark), 1.0);
}`;

const HOUSE_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPlace;    /* x, height above its ground, z */
layout(location = 1) in float aGround;
layout(location = 2) in vec3 aNormal;
layout(location = 3) in vec3 aColour;
layout(location = 4) in float aModel;  /* 1 for a club's own building, which takes the lighter foot */
layout(location = 5) in float aReliefOffset;
uniform mat4 uClip;
uniform float uExaggeration;
uniform vec3 uEye;
uniform vec2 uFade;
uniform vec2 uFog;
uniform vec3 uSun;
uniform vec3 uHaze;
uniform vec3 uSunLight;
uniform vec3 uSkyLight;
uniform vec4 uFoot;                    /* a house's floor and metres, a model's floor and metres */
uniform vec2 uSteep;
out vec3 vColour;
void main() {
  float reach = distance(aPlace.xz, uEye.xz);
  float grown = 1.0 - smoothstep(uFade.x, uFade.y, reach);
  float height = aPlace.y + (uExaggeration - 1.0) * aReliefOffset;
  vec3 world = vec3(aPlace.x, aGround * uExaggeration + height * grown, aPlace.z);
  /* The side of a face the eye sees is the side that is lit, as the detailed course's two-sided materials light
     it: a club's model carries its faces as modelled, and Johannesberg's manor has most of its roof wound
     downward, so its roof drew dark with pale triangles where a face was wound up (the blind look of 14 December).
     A closed house wound outward changes only on faces hidden behind it. */
  vec3 normal = dot(aNormal, uEye - world) < 0.0 ? -aNormal : aNormal;
  float sun = max(dot(normal, uSun), 0.0);
  /* A wall darkens at its foot, by the detailed course's rule (engine/building-paint.mjs
     wallFootAt): a share of its colour at the ground, all of it a little higher up. */
  vec2 rule = aModel > 0.5 ? uFoot.zw : uFoot.xy;
  float foot = mix(rule.x, 1.0, smoothstep(0.0, rule.y, aPlace.y));
  float shade = 1.0 + (foot - 1.0) * (1.0 - smoothstep(uSteep.x, uSteep.y, abs(aNormal.y)));
  vec3 lit = aColour * shade * (uSkyLight + uSunLight * 0.56 * sun);
  float fog = smoothstep(uFog.x, uFog.y, reach);
  vColour = mix(lit, uHaze, fog * fog);
  gl_Position = uClip * vec4(world, 1.0);
}`;
const HOUSE_FRAGMENT = `#version 300 es
precision mediump float;
in vec3 vColour;
out vec4 colour;
void main() { colour = vec4(vColour, 1.0); }`;

const HOUSE_SHADOW_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPlace;
layout(location = 1) in float aGround;
layout(location = 5) in float aReliefOffset;
uniform mat4 uClip;
uniform float uExaggeration;
uniform vec3 uSun;
void main() {
  float height = aPlace.y + (uExaggeration - 1.0) * aReliefOffset;
  vec3 world = vec3(aPlace.x, aGround * uExaggeration + height, aPlace.z);
  gl_Position = uClip * vec4(world - uSun * (height / uSun.y), 1.0);
}`;
const HOUSE_SHADOW_FRAGMENT = `#version 300 es
precision mediump float;
uniform vec3 uShadow;
out vec4 colour;
void main() { colour = vec4(uShadow, 1.0); }`;

/* The greengrid: the simulator's 1 m wireframe and its pulses. The lines are cut in the
   fragment shader, a pixel or so wide at any zoom, where GL's own would be a third of
   a CSS pixel on a phone. Depth stays out of it, as for shadows: the ground's mesh
   is coarser than this one. */
const GREEN_LINES_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPlace;
layout(location = 1) in vec3 aColour;
layout(location = 2) in float aEdge;
layout(location = 3) in vec2 aCell;
uniform mat4 uClip;
uniform float uExaggeration;
out vec3 vColour;
out float vEdge;
out vec2 vCell;
void main() {
  vColour = aColour;
  vEdge = aEdge;
  vCell = aCell;
  gl_Position = uClip * vec4(aPlace.x, aPlace.y * uExaggeration, aPlace.z, 1.0);
}`;

const GREEN_LINES_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vColour;
in float vEdge;
in vec2 vCell;
out vec4 colour;
void main() {
  vec2 across = fwidth(vCell);
  vec2 near = abs(fract(vCell - 0.5) - 0.5) / across;
  float line = 1.0 - smoothstep(0.7, 1.7, min(near.x, near.y));
  /* Cells too small to tell apart close up into a tint, not a moire. */
  float room = 1.0 - smoothstep(0.22, 0.45, max(across.x, across.y));
  line *= room;
  /* The map's greens are painted paler than the simulator's lit turf, and its colours
     wash out on them: a shade under the lines gives them the same ground to read on. */
  colour = vec4(mix(vec3(0.03, 0.16, 0.09), vColour, line), mix(0.3, 0.86, line) * vEdge);
}`;

const GREEN_PULSE_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aPlace;   /* x, height, z, slope */
layout(location = 2) in vec4 aFall;    /* fall x, fall z, speed, phase */
layout(location = 3) in vec2 aRun;     /* travel, scale */
layout(location = 4) in vec3 aColour;
uniform mat4 uClip;
uniform float uExaggeration;
uniform float uTime;
uniform float uScale;
out vec3 vColour;
out vec2 vCorner;
void main() {
  float u = fract(uTime * aFall.z + aFall.w);
  float s = pow(sin(u * 3.14159265), 1.6) * aRun.y * uScale;
  float travel = (u - 0.5) * aRun.x;
  vec2 fall = aFall.xy, side = vec2(fall.y, -fall.x);
  /* The simulator's flattened sphere of 0.062 m, drawn out along the fall line. */
  vec2 place = aPlace.xz + fall * travel
    + fall * aCorner.y * 0.124 * s * (1.8 + aPlace.w * 14.0)
    + side * aCorner.x * 0.124 * s * 0.72;
  vColour = aColour;
  vCorner = aCorner * 2.0;
  gl_Position = uClip * vec4(place.x, (aPlace.y - aPlace.w * travel) * uExaggeration, place.y, 1.0);
}`;

const greenPulseFragment = cached => `#version 300 es
precision highp float;
in vec3 vColour;
in vec2 vCorner;
${cached ? CACHED_PULSE_INK : ''}
out vec4 colour;
void main() {
  float d = length(vCorner);
  vec3 ink = mix(vColour, vec3(1.0), 0.25 * (1.0 - d));
  ${cached ? 'ink = cachedPulseInk(ink);' : ''}
  colour = vec4(ink, (1.0 - smoothstep(0.55, 1.0, d)) * 0.94);
}`;

function compile(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`map shader: ${gl.getShaderInfoLog(shader)}`);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`map program: ${gl.getProgramInfoLog(program)}`);
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const { name } = gl.getActiveUniform(program, i);
    uniforms[name.replace('[0]', '')] = gl.getUniformLocation(program, name);
  }
  return { program, u: uniforms };
}

/* A square of n x n quads plus a skirt: the edge repeated and dropped, which
   closes the crack where two patches of different density meet. */
function createGrid(gl, n) {
  const side = n + 1, inner = side * side, vertices = new Float32Array((inner + 4 * side) * 3);
  let v = 0;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    vertices[v++] = i / n; vertices[v++] = j / n; vertices[v++] = 0;
  }
  const indices = [];
  const quad = (a, b, c, d) => indices.push(a, c, b, b, c, d);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * side + i;
    quad(a, a + 1, a + side, a + side + 1);
  }
  let next = inner;
  const edge = at => {
    const start = next;
    for (let i = 0; i <= n; i++) {
      const [x, y] = at(i);
      vertices[v++] = x / n; vertices[v++] = y / n; vertices[v++] = 1;
      next++;
      if (i) {
        const [px, py] = at(i - 1);
        quad(py * side + px, y * side + x, start + i - 1, start + i);
      }
    }
  };
  edge(i => [i, 0]);
  edge(i => [i, n]);
  edge(i => [0, i]);
  edge(i => [n, i]);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(indices), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: indices.length };
}

export function createMapRenderer(canvas, { onLost, onRestored } = {}) {
  const options = { alpha: false, antialias: true, depth: true, stencil: true, preserveDrawingBuffer: false };
  const gl = canvas.getContext('webgl2', options);
  if (!gl) throw new Error('den här webbläsaren saknar WebGL2');

  let ground, sky, tree, shadow, contact, house, houseShadow, grids, anisotropy, anisotropyLimit, cornerBuffer, detailTexture;
  let atlases = null, atlasSource = null, detailSource = null, noShade = null;
  let shoreSource = null, shoreTexture = null;

  let greenCache, cachedPulseProgram, cachedView;
  let greenLines = null, greenPulses = null, gridGpu = null, gridSource = null;

  function texture(unit, internal, width, height, filter, levels = 1) {
    const handle = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, handle);
    gl.texStorage2D(gl.TEXTURE_2D, levels, internal, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    return handle;
  }

  function repaintTile(node, paint) {
    for (const [unit, target, image] of [[0, node.gpu.paintTexture, paint.colour], [3, node.gpu.maskTexture, paint.mask]]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, target);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
  }

  /* A white pixel: every tile's hill shade until it has one of its own. */
  function whiteTexture() {
    const handle = gl.createTexture();
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, handle);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return handle;
  }

  function uploadDetail({ pixels, size }) {
    detailSource = { pixels, size };
    detailTexture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, detailTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (anisotropy) gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, anisotropyLimit);
  }

  /* The whole ground's shore field (map-paint.mjs shoreField), one channel, mip-mapped
     so its tone can be read over any width. Null takes it away. */
  function uploadShoreField(field) {
    shoreSource = field;
    if (shoreTexture) gl.deleteTexture(shoreTexture);
    shoreTexture = null;
    if (!field) return;
    shoreTexture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + SHORE_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, shoreTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, field.canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  function arrayTexture(unit, images, premultiplied) {
    const handle = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, handle);
    const { width, height } = images[0];
    const levels = 1 + Math.floor(Math.log2(Math.max(width, height)));
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, width, height, images.length);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiplied);
    images.forEach((image, layer) => {
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, width, height, 1, gl.RGBA, gl.UNSIGNED_BYTE, image);
    });
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return handle;
  }

  function uploadAtlases(source) {
    atlasSource = source;
    atlases = {
      colours: arrayTexture(5, source.colours, true),
      normals: arrayTexture(6, source.normals, false),
      shapes: new Float32Array(source.shapes.flat()),
    };
  }

  function build() {
    ground = compile(gl, GROUND_VERTEX, GROUND_FRAGMENT);
    sky = compile(gl, SKY_VERTEX, SKY_FRAGMENT);
    tree = compile(gl, TREE_VERTEX, TREE_FRAGMENT);
    shadow = compile(gl, SHADOW_VERTEX, SHADOW_FRAGMENT);
    contact = compile(gl, CONTACT_VERTEX, CONTACT_FRAGMENT);
    house = compile(gl, HOUSE_VERTEX, HOUSE_FRAGMENT);
    houseShadow = compile(gl, HOUSE_SHADOW_VERTEX, HOUSE_SHADOW_FRAGMENT);
    greenLines = compile(gl, GREEN_LINES_VERTEX, GREEN_LINES_FRAGMENT);
    greenPulses = compile(gl, GREEN_PULSE_VERTEX, greenPulseFragment(false));
    greenCache = createGreenCache(gl, compile);
    cachedPulseProgram = null;
    cachedView = null;
    grids = new Map(PATCH_GRIDS.map(n => [n, createGrid(gl, n)]));
    cornerBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
    anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
    anisotropyLimit = anisotropy ? Math.min(8, gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 1;
    gl.useProgram(ground.program);
    gl.uniform1i(ground.u.uPaint, 0);
    gl.uniform1i(ground.u.uRelief, 1);
    gl.uniform1i(ground.u.uHeights, 2);
    gl.uniform1i(ground.u.uMask, 3);
    gl.uniform1i(ground.u.uDetail, 4);
    gl.uniform1i(ground.u.uHillShade, 7);
    gl.uniform1i(ground.u.uShoreField, SHORE_UNIT);
    gl.useProgram(tree.program);
    gl.uniform1i(tree.u.uColours, 5);
    gl.uniform1i(tree.u.uNormals, 6);
    gl.useProgram(shadow.program);
    gl.uniform1i(shadow.u.uColours, 5);
    gl.useProgram(sky.program);
    gl.uniform1i(sky.u.uDetail, 4);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0.7, 0.84, 0.9, 1);
    atlases = null;
    detailTexture = null;
    noShade = whiteTexture();
    shoreTexture = null;
    if (detailSource) uploadDetail(detailSource);
    if (shoreSource) uploadShoreField(shoreSource);
    if (atlasSource) uploadAtlases(atlasSource);
    gridGpu = null;
    if (gridSource) uploadGreenGrid(gridSource);
  }

  function releaseGreenFrame() {
    greenCache.release();
    cachedView = null;
  }

  /* One hole's grid at a time; null takes it away. Kept, so a lost context gets it back. */
  function uploadGreenGrid(source) {
    releaseGreenFrame();
    if (gridGpu) {
      gl.deleteVertexArray(gridGpu.lines);
      gl.deleteVertexArray(gridGpu.pulses);
      for (const buffer of gridGpu.buffers) gl.deleteBuffer(buffer);
      gridGpu = null;
    }
    gridSource = source;
    if (!source) return;
    const meshBuffer = gl.createBuffer(), indexBuffer = gl.createBuffer(), pulseBuffer = gl.createBuffer();
    const lines = gl.createVertexArray();
    gl.bindVertexArray(lines);
    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, source.mesh, gl.STATIC_DRAW);
    [[3, 0], [3, 12], [1, 24], [2, 28]].forEach(([size, offset], location) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, GRID_VERTEX_FLOATS * 4, offset);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, source.indices, gl.STATIC_DRAW);
    const pulses = gl.createVertexArray();
    gl.bindVertexArray(pulses);
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, pulseBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, source.pulses, gl.STATIC_DRAW);
    [[4, 0], [4, 16], [2, 32], [3, 40]].forEach(([size, offset], k) => {
      gl.enableVertexAttribArray(k + 1);
      gl.vertexAttribPointer(k + 1, size, gl.FLOAT, false, PULSE_FLOATS * 4, offset);
      gl.vertexAttribDivisor(k + 1, 1);
    });
    gl.bindVertexArray(null);
    gridGpu = { lines, pulses, buffers: [meshBuffer, indexBuffer, pulseBuffer], count: source.indices.length, pulseCount: source.pulses.length / PULSE_FLOATS };
  }

  build();
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); onLost?.(); });
  canvas.addEventListener('webglcontextrestored', () => { build(); onRestored?.(); });

  function instanceVao(buffer) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
    return vao;
  }

  function houseVao(buffer) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = HOUSE_FLOATS * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 16);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 40);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 1, gl.FLOAT, false, stride, 44);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 3, gl.FLOAT, false, stride, 28);
    gl.bindVertexArray(null);
    return vao;
  }

  const setShared = (program, view) => {
    gl.useProgram(program.program);
    const u = program.u;
    gl.uniformMatrix4fv(u.uClip, false, view.clip);
    if (u.uExaggeration) gl.uniform1f(u.uExaggeration, view.exaggeration);
    if (u.uEye) gl.uniform3fv(u.uEye, view.eye);
    if (u.uSun) gl.uniform3fv(u.uSun, view.sun);
    if (u.uHaze) gl.uniform3fv(u.uHaze, view.haze);
    if (u.uFog) gl.uniform2f(u.uFog, view.fog[0], view.fog[1]);
    if (u.uFade) gl.uniform2f(u.uFade, view.treeFade[0], view.treeFade[1]);
    if (u.uShadow) gl.uniform3fv(u.uShadow, view.shadow);
    if (u.uShapes && atlases) gl.uniform3fv(u.uShapes, atlases.shapes);
    if (u.uSunLight) gl.uniform3fv(u.uSunLight, view.treeSun);
    if (u.uSkyLight) gl.uniform3fv(u.uSkyLight, view.treeSky);
    if (u.uAutumn) gl.uniform1f(u.uAutumn, view.autumn);
    if (u.uBare) gl.uniform1f(u.uBare, view.bare);
    if (u.uSnow) gl.uniform1f(u.uSnow, view.snow);
    if (u.uSaturation) gl.uniform1f(u.uSaturation, view.saturation);
    if (u.uRamps) {
      gl.uniform3fv(u.uRamps, view.ramps.colours);
      gl.uniform2fv(u.uBreaks, view.ramps.breaks);
    }
  };

  function drawPulses(program, view, time) {
    setShared(program, view);
    gl.uniform1f(program.u.uTime, time);
    gl.uniform1f(program.u.uScale, view.greenGrid.scale);
    gl.bindVertexArray(gridGpu.pulses);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, gridGpu.pulseCount);
  }

  function drawGreenPulseFrame(time) {
    if (!cachedView || !greenCache.present()) return false;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    drawPulses(cachedPulseProgram, cachedView, time);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    return true;
  }

  return {
    gl,
    drawGreenPulseFrame,
    releaseGreenFrame,
    uploadDetail,
    uploadAtlases,
    uploadShoreField,
    uploadGreenGrid,
    resize(width, height) {
      releaseGreenFrame();
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    },

    uploadTile(node, decoded, relief, paint) {
      const { width, height, heights, min } = decoded;
      const relative = new Float32Array(heights.length);
      for (let i = 0; i < heights.length; i++) relative[i] = heights[i] - min;

      const heightTexture = texture(2, gl.R16F, width, height, gl.LINEAR);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RED, gl.FLOAT, relative);

      const reliefTexture = texture(1, gl.RGBA8, width, height, gl.LINEAR);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, relief);

      const mips = image => 1 + Math.floor(Math.log2(image.width));
      const paintTexture = texture(0, gl.RGBA8, paint.colour.width, paint.colour.height, gl.LINEAR_MIPMAP_LINEAR, mips(paint.colour));
      if (anisotropy) gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, anisotropyLimit);

      const maskTexture = texture(3, gl.RGBA8, paint.mask.width, paint.mask.height, gl.LINEAR_MIPMAP_LINEAR, mips(paint.mask));

      node.gpu = { heightTexture, reliefTexture, paintTexture, maskTexture, maskTexel: node.size / paint.mask.width };
      repaintTile(node, paint);
    },

    /* A set of houses, raised on whatever ground is in memory (map-tiles.mjs houses). */
    uploadHouses(houses) {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, houses, gl.STATIC_DRAW);
      return { vao: houseVao(buffer), buffer, count: houses.length / HOUSE_FLOATS };
    },

    releaseHouses(set) {
      gl.deleteVertexArray(set.vao);
      gl.deleteBuffer(set.buffer);
    },

    repaintTile,

    /* A tile's trees alone: the forest stands on tiles the view has no need to load. */
    uploadForest(trees) {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, trees, gl.STATIC_DRAW);
      return { vao: instanceVao(buffer), buffer, count: trees.length / 8 };
    },

    releaseForest(set) {
      gl.deleteVertexArray(set.vao);
      gl.deleteBuffer(set.buffer);
    },

    uploadShade(node, pixels) {
      if (!node.gpu) return;
      if (!node.gpu.shadeTexture) node.gpu.shadeTexture = texture(7, gl.R8, SHADE_SIZE, SHADE_SIZE, gl.LINEAR);
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, node.gpu.shadeTexture);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SHADE_SIZE, SHADE_SIZE, gl.RED, gl.UNSIGNED_BYTE, pixels);
    },

    releaseTile(node) {
      if (!node.gpu) return;
      for (const handle of [node.gpu.heightTexture, node.gpu.reliefTexture, node.gpu.paintTexture, node.gpu.maskTexture, node.gpu.shadeTexture]) if (handle) gl.deleteTexture(handle);
      node.gpu = null;
    },

    draw: function drawScene(patches, view, captureGreen = false) {
      cachedView = null;
      greenCache.invalidate();
      const capture = captureGreen && gridGpu && view.greenGrid && greenCache.prepare();
      if (capture && !cachedPulseProgram) {
        cachedPulseProgram = compile(gl, GREEN_PULSE_VERTEX, greenPulseFragment(true));
        gl.useProgram(cachedPulseProgram.program);
        gl.uniform1i(cachedPulseProgram.u.uForeground, FOREGROUND_UNIT);
        gl.uniform1i(cachedPulseProgram.u.uVisibility, VISIBILITY_UNIT);
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

      setShared(ground, view);
      const u = ground.u;
      gl.uniform3fv(u.uFill, view.fill);
      gl.uniform1f(u.uSlopeGain, view.slopeGain);
      gl.uniform3fv(u.uZenith, view.zenith);
      gl.uniform3fv(u.uContour, view.contour);
      gl.uniform2f(u.uTint, view.tint[0], view.tint[1]);
      gl.uniform4fv(u.uShading, view.shading);
      gl.uniform1f(u.uCloseness, view.closeness);
      gl.uniform3fv(u.uGrade, view.grade);
      gl.uniform3fv(u.uWarm, view.warm);
      gl.uniform3fv(u.uCool, view.cool);
      gl.uniform1f(u.uSunShare, view.sunShare);
      gl.uniform2f(u.uCloud, view.cloud[0], view.cloud[1]);
      gl.uniform3fv(u.uWaterNear, view.waterNear);
      gl.uniform3fv(u.uWaterFar, view.waterFar);
      gl.uniform1f(u.uDormant, view.dormant);
      gl.uniform1f(u.uIce, view.ice);
      gl.uniform1f(u.uHillDark, view.hillDark);
      gl.uniform1f(u.uToneMetres, view.waterToneMetres ?? WATER_TONE_METRES);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, detailTexture);
      gl.activeTexture(gl.TEXTURE0 + SHORE_UNIT);
      gl.bindTexture(gl.TEXTURE_2D, shoreTexture ?? noShade);
      if (shoreTexture) {
        const { x0, z0, metres, canvas } = shoreSource;
        gl.uniform4f(u.uShore, x0, z0, canvas.width * metres, canvas.height * metres);
        gl.uniform1f(u.uShoreTexel, metres);
      } else gl.uniform4f(u.uShore, 0, 0, 0, 0);

      let triangles = 0, bound = null, boundGrid = null;
      for (const { node, u0, v0, span, grid } of patches) {
        if (node !== bound) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, node.gpu.paintTexture);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, node.gpu.reliefTexture);
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, node.gpu.heightTexture);
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, node.gpu.maskTexture);
          gl.activeTexture(gl.TEXTURE7);
          gl.bindTexture(gl.TEXTURE_2D, node.gpu.shadeTexture ?? noShade);
          gl.uniform2f(u.uHeightEncoding, node.minHeight, node.decoded.heightScaleMetres);
          gl.uniform1f(u.uMaskTexel, node.gpu.maskTexel);
          bound = node;
        }
        const size = node.size * span;
        gl.uniform3f(u.uPatch, node.x0 + u0 * node.size, node.z0 + v0 * node.size, size);
        gl.uniform3f(u.uRange, u0, v0, span);
        gl.uniform2f(u.uHeight, node.minHeight, Math.max(1.5, size / grid * 0.5) * view.exaggeration);
        const mesh = grids.get(grid);
        if (grid !== boundGrid) { gl.bindVertexArray(mesh.vao); boundGrid = grid; }
        gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
        triangles += mesh.count / 3;
      }

      const houses = view.houses ?? [];
      const sources = atlases ? (view.forest ?? []).map(({ node, reach, foreground }) =>
        ({ vao: node.forestGpu.vao, count: node.forestGpu.count, reach, foreground })) : [];
      const lists = shareTrees(sources.sort((a, b) => a.reach - b.reach), view.treeBudget, view.treeFade[1]);
      let trees = 0, detailedTrees = 0, holeTrees = 0;
      for (const source of lists) {
        trees += source.count;
        detailedTrees += source.detailed;
        if (source.foreground) holeTrees += source.count;
      }

      function drawForest(program, crowns = false) {
        let foreground;
        for (const source of lists) {
          const count = crowns ? source.count : source.detailed;
          if (!count) continue;
          if (foreground !== Boolean(source.foreground)) {
            foreground = Boolean(source.foreground);
            // A long fit or a low quality setting must not shrink the trees on
            // the hole. Distant landscape keeps its normal fade into the canopy.
            gl.uniform1i(program.u.uFullSize, foreground ? 1 : 0);
          }
          if (crowns) gl.uniform1i(program.u.uDetailedCount, source.detailed);
          gl.uniform1f(program.u.uThin, source.foreground || !source.detailed || view.treeThin === false ? 1
            : Math.min(MAX_THIN, Math.sqrt(source.total / source.detailed)));
          gl.bindVertexArray(source.vao);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        }
      }

      /* Shadows sit on the ground, so depth stays out of it: the ground is already
         drawn and the plane under a shadow can dip below a slope. */
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(gl.EQUAL, 0, 255);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
      if (lists.length) {
        setShared(contact, view);
        gl.disable(gl.STENCIL_TEST);
        drawForest(contact);
        gl.enable(gl.STENCIL_TEST);
        setShared(shadow, view);
        gl.uniform3fv(shadow.u.uSun, view.shadowSun);
        gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        drawForest(shadow);
        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      }
      setShared(houseShadow, view);
      gl.uniform3fv(houseShadow.u.uSun, view.shadowSun);
      for (const set of houses) {
        gl.bindVertexArray(set.vao);
        gl.drawArrays(gl.TRIANGLES, 0, set.count);
      }
      gl.disable(gl.STENCIL_TEST);
      if (gridGpu && view.greenGrid) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        setShared(greenLines, view);
        gl.bindVertexArray(gridGpu.lines);
        gl.drawElements(gl.TRIANGLES, gridGpu.count, gl.UNSIGNED_INT, 0);
        if (!capture) drawPulses(greenPulses, view, view.greenGrid.time);
        triangles += gridGpu.count / 3 + gridGpu.pulseCount * 2;
      }
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);

      if (capture) greenCache.markForeground();
      setShared(house, view);
      if (view.houseFade) gl.uniform2f(house.u.uFade, view.houseFade[0], view.houseFade[1]);
      const { house: foot, model, steep } = view.wallFoot ?? MAP_WALL_FOOT;
      gl.uniform4f(house.u.uFoot, foot.floor, foot.metres, model.floor, model.metres);
      gl.uniform2f(house.u.uSteep, steep[0], steep[1]);
      for (const set of houses) {
        gl.bindVertexArray(set.vao);
        gl.drawArrays(gl.TRIANGLES, 0, set.count);
        triangles += set.count / 3;
      }

      if (lists.length) {
        setShared(tree, view);
        gl.uniform2f(tree.u.uCalm, view.treeCalm?.[0] ?? 1e9, view.treeCalm?.[1] ?? 2e9);
        gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        drawForest(tree, true);
        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      }

      gl.useProgram(sky.program);
      gl.uniform3fv(sky.u.uHaze, view.haze);
      gl.uniform3fv(sky.u.uZenith, view.zenith);
      gl.uniform3fv(sky.u.uHorizon, view.horizon);
      gl.uniform2f(sky.u.uClouds, view.skyClouds, view.turn);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, detailTexture);
      gl.depthMask(false);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);
      if (capture) {
        // If the GPU cannot retain the copies, paint the original scene back immediately.
        if (!greenCache.finish()) return drawScene(patches, view);
        cachedView = { clip: view.clip, exaggeration: view.exaggeration, greenGrid: view.greenGrid };
        drawGreenPulseFrame(view.greenGrid.time);
      }
      return { triangles: triangles + trees * 2, trees, detailedTrees, holeTrees, patches: patches.length };
    },
  };
}
