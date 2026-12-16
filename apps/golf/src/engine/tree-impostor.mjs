/* Octahedral impostors for the distant trees -- docs/tree-lod-plan.md, phase 2.
 *
 * A tree past the last mesh tier is two triangles: a billboard that samples
 * pictures of the same template the mesh tiers draw, rendered at boot from
 * the vertices of a hemi-octahedron (views from the horizon up; the camera
 * never looks up at a crown from below). At run time the view vector in the
 * tree's own frame is mapped onto that octahedron, the three frames around
 * it are blended, and the result is LIT, not baked: the atlas holds albedo
 * and alpha in one texture and the tree-local normal plus a crown mask in
 * the other, so the impostor takes the sun, the sky, the fog and the season
 * from the same material model as the meshes. That is Ryan Brucks's
 * technique (Fortnite, and the UE plugin), written here in TSL for the
 * WebGPU renderer rather than imported. In the sun's shadow pass the same
 * billboard turns to the sun and casts the tree's silhouette as its shadow.
 *
 * The mapping functions exist twice on purpose: once in plain JS, which
 * places the bake cameras and is what the unit test exercises, and once in
 * TSL for the shader. They must agree, and the test says so. */
import * as THREE from 'three/webgpu';
import {
  Fn, float, vec2, vec3, vec4, color, uv, attribute, varying, texture, cameraPosition, uniform,
  cameraProjectionMatrix, cameraWorldMatrix,
  normalize, abs, floor, fract, select, dot, pow, saturate, sin, cos, smoothstep,
  transformNormalToView, positionWorld, positionGeometry, normalWorldGeometry,
} from 'three/tsl';
import { treeFadeMask, createFadeAttribute } from './tree-fade.mjs';
import { paintedFoliageColour, foliageLight, foliageSurfacePigment, foliageFacingSun, leafNormal, crownSunToward, IMPOSTOR_BACK_EDGE } from './ghibli-foliage-material.mjs';
import { coverOpaqueBackdrop } from './msaa-coverage.mjs';
import { isBroadleaf } from './snow.mjs';

/** The harness's debug switch for materials built with `debug: true`:
 *  0 view-space normal, 1 dot(normal, view) in world, 2 the same in the
 *  tree's frame (before the yaw), 3 albedo as baked, 4 the crown mask,
 *  5 the frame weights. Unlit and unfogged; the dot terms are banded
 *  (red < 0, yellow < 0.3, green) because the output is still tone-mapped. */
export const impostorDebugMode = uniform(0);
/**
 * How far the lighting normal is bent toward the viewer: 0 the atlas
 * normal, 1 the view direction. The atlas normal is the crown's mean face
 * normal, verified against the template on the CPU -- and lighting the
 * MEAN normal is not the mean of lighting the facets: the sideways facets
 * cancel, what is left leans up into the sky, and against a low sun the
 * crown read 37% brighter than the same tree as a mesh. Swept under
 * ?impdbg=lit on Puttom's 14th at golden hour (hill and near trees) and
 * 5th at noon: 0.5 lands within 2% of the mesh tier on the hill and 3% on
 * the noon treeline, 0.7 already 6% dark at noon. A uniform so the
 * harness can sweep it; the value is the calibration.
 */
export const IMPOSTOR_BEND = 0.5;
export const impostorBend = uniform(IMPOSTOR_BEND);
/**
 * The atlas coverage above which an impostor occludes the sun. The shadow
 * map holds one depth per texel, so coverage has to become a yes or no; the
 * mesh crowns make the same cut on their cards' alpha
 * (engine/ghibli-foliage-material.mjs), and the two shadows agree at every
 * box size (docs/tree-shadows-zoom.md).
 */
export const IMPOSTOR_SHADOW_COVERAGE = 0.5;
/**
 * A CROWN OF SPRAYS IS HALF SKY. Where one shadow texel spans metres of a crown the filtered coverage sits near
 * the crown's mean, and the cut that keeps a twig's gaps open at a fine texel then drops most of an airy crown's
 * shadow: in the sun's widest boxes the alder's and the martall's impostors kept under 0.7 of theirs, down to
 * 0.44 (2 December, with the finer cards of the 12,000-triangle crowns; check-tree-shadows' `thin` rows). So
 * between `texels` metres a shadow texel the realistic crowns' cut eases down by `ease`. Under a metre -- every
 * box the mesh-against-impostor gate reads -- it is as it was.
 */
export const IMPOSTOR_FAR_SHADOW = Object.freeze({ texels: [1.0, 2.2], ease: 0.09 });

/* Two facts about render targets that decide the atlas layout, both read
   out of three.js 0.185 rather than assumed:
   - the WebGL backend places a viewport from the BOTTOM of the target and
     the WebGPU backend from the TOP, so a frame put in place by
     `renderTarget.viewport` lands in a different row on each backend;
   - both backends sample a render-target texture with v = 0 at the TOP of
     the rendered image (WebGL flips v for render-target textures in
     TextureNode.setupUV; WebGPU stores row 0 at the top).
   So a frame is placed by the PROJECTION -- an NDC scale-and-offset, which
   both backends agree on (y up) -- and it is read back with v flipped. */

/** Where frame (i, j) of an N x N atlas sits in NDC: the offset matrix that
 *  maps the tree's own clip space into that cell. j counts from the bottom. */
export function frameNdcOffset(i, j, framesPerSide) {
  const s = 1 / framesPerSide;
  return { scale: s, x: -1 + (2 * i + 1) * s, y: -1 + (2 * j + 1) * s };
}

/** The atlas uv a point (u, v) of frame (i, j) is sampled at, with u, v in
 *  [0, 1] across the frame and v = 1 the TOP of the tree. `size` is the
 *  atlas edge in texels; the sample is inset a texel from the frame edge. */
export function frameUv(i, j, u, v, framesPerSide, size) {
  const cell = 1 / framesPerSide, inset = 1 / size, span = cell - inset * 2;
  return [i * cell + inset + u * span, (framesPerSide - 1 - j) * cell + inset + (1 - v) * span];
}

/* ------------------------------------------------------------ the mapping */

/** A unit direction with y >= 0 -> [0,1]^2 on the hemi-octahedron. */
export function hemiOctahedralEncode(x, y, z) {
  const l1 = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  const px = x / l1, pz = z / l1;
  return [(px + pz) * 0.5 + 0.5, (pz - px) * 0.5 + 0.5];
}

/** The inverse: [0,1]^2 -> a unit direction on the upper hemisphere. */
export function hemiOctahedralDecode(u, v) {
  const tx = u * 2 - 1, ty = v * 2 - 1;
  const x = (tx - ty) * 0.5, z = (tx + ty) * 0.5;
  const y = Math.max(0, 1 - Math.abs(x) - Math.abs(z));
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

/**
 * The three frames of an N x N grid that surround a point of the mapping,
 * and their barycentric weights (sum to one). The grid samples the unit
 * square at i / (N - 1); a query falls in one of the two triangles of its
 * cell.
 */
export function frameBlend(u, v, framesPerSide) {
  const n = framesPerSide - 1;
  const gx = Math.min(n - 1e-9, Math.max(0, u * n)), gy = Math.min(n - 1e-9, Math.max(0, v * n));
  const i0 = Math.floor(gx), j0 = Math.floor(gy);
  const fx = gx - i0, fy = gy - j0;
  if (fx + fy <= 1) {
    return { frames: [[i0, j0], [i0 + 1, j0], [i0, j0 + 1]], weights: [1 - fx - fy, fx, fy] };
  }
  return { frames: [[i0 + 1, j0 + 1], [i0 + 1, j0], [i0, j0 + 1]], weights: [fx + fy - 1, 1 - fy, 1 - fx] };
}

/** Continuous at the zenith: north is up there, with no polar cap switch.
 * The singularity is at the SOUTH pole, outside the baked hemisphere. */
export function viewBasis(dx, dy, dz) {
  if (dy < -0.9999) return { right: [1, 0, 0], up: [0, 0, 1] };
  const a = 1 / (1 + dy);
  return { right: [1 - dx * dx * a, -dx, -dx * dz * a],
    up: [dx * dz * a, dz, -1 + dz * dz * a] };
}

/**
 * Which way a billboard faces: back along the ray to a perspective camera,
 * and along the axis of an orthographic one. The sun's shadow camera is
 * orthographic, so in the shadow pass every impostor turns to the sun and
 * draws the tree as the sun sees it -- its silhouette, which is its shadow --
 * whatever the player's camera is doing. The choice is read from the
 * projection's last row (0 0 -1 0 perspective, 0 0 0 1 orthographic), not
 * from the camera at build time: three reuses a material's shader for every
 * camera whose cache key matches, and the key does not hold the camera type.
 * `projection` and `world` are the camera's column-major matrix elements;
 * returns the unit vector from `centre` toward the camera.
 */
export function impostorViewDirection(projection, world, centre) {
  const [x, y, z] = projection[15] > 0.5
    ? [world[8], world[9], world[10]]
    : [world[12] - centre[0], world[13] - centre[1], world[14] - centre[2]];
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

/* Shader twin of impostorViewDirection. */
function viewDirectionNode(centre) {
  const orthographic = cameraProjectionMatrix.element(3).w.greaterThan(0.5);
  return normalize(select(orthographic, cameraWorldMatrix.element(2).xyz, cameraPosition.sub(centre)));
}

/* Shader twin. Atlas directions all have y >= 0; a camera directly BELOW
   a distant tree uses a finite fallback, rather than NaNs in its vertices. */
function viewBasisNode(view) {
  const a = float(1).div(view.y.add(1).max(1e-4));
  const south = view.y.lessThan(-0.9999);
  return {
    right: select(south, vec3(1, 0, 0), vec3(float(1).sub(view.x.mul(view.x).mul(a)), view.x.negate(), view.x.mul(view.z).mul(a).negate())),
    up: select(south, vec3(0, 0, 1), vec3(view.x.mul(view.z).mul(a), view.z, view.z.mul(view.z).mul(a).sub(1))),
  };
}

/* ------------------------------------------------------------------ bake */

/**
 * Render one species' templates into two atlases. `crown` and `trunk` are
 * the geometries the mesh tiers draw (the crown carries the vertex colour
 * the mesh material multiplies in); `crownBase` is NOT baked -- the crown
 * pixels hold the vertex colour alone, so the season tint and the birch
 * leaf colour are applied at draw time through the crown mask.
 *
 * Returns the atlases, the frame geometry, and the extent the frames were
 * framed with: a square of half-size `radius` centred `centreY` above the
 * base, which is exactly the quad the impostor draws.
 */
/* the realistic crowns' frames (treeset v2): their lacy needle pads and leaf clusters kept too little
   of their shape at 96 px, and the impostors' shadows strayed from the meshes' under a low sun */
export const REALISTIC_IMPOSTOR_FRAME = 128;

// All views of a growth form share its geometry, material and depth target.
// Instance the orthographic clip transforms. Leaf and bark shading still see
// their original tree-local positions and normals in every tile.
function instancedBakeViews(camera, radius, centreY, count, geometries, materials) {
  const rows = Array.from({ length: 3 }, () => new Float32Array(count * count * 4));
  const clip = new THREE.Matrix4(), tile = new THREE.Matrix4();
  camera.updateProjectionMatrix();
  for (let j = 0; j < count; j++) for (let i = 0; i < count; i++) {
    const [x, y, z] = hemiOctahedralDecode(i / (count - 1), j / (count - 1));
    camera.position.set(x * radius * 2, centreY + y * radius * 2, z * radius * 2);
    camera.up.fromArray(viewBasis(x, y, z).up);
    camera.lookAt(0, centreY, 0);
    camera.updateMatrixWorld(true);
    const o = frameNdcOffset(i, j, count);
    tile.makeScale(o.scale, o.scale, 1).setPosition(o.x, o.y, 0);
    clip.multiplyMatrices(tile, camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    const offset = (j * count + i) * 4;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) rows[r][offset + c] = clip.elements[c * 4 + r];
  }
  const names = ['aBakeX', 'aBakeY', 'aBakeZ'];
  const attributes = rows.map(row => new THREE.InstancedBufferAttribute(row, 4));
  const p = vec4(positionGeometry, 1);
  const projected = vec4(...names.map(name => dot(attribute(name, 'vec4'), p)), 1);
  for (const material of materials) material.vertexNode = projected;
  return geometries.map(source => {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(source.index);
    for (const [name, data] of Object.entries(source.attributes)) geometry.setAttribute(name, data);
    names.forEach((name, i) => geometry.setAttribute(name, attributes[i]));
    geometry.instanceCount = count * count;
    return geometry;
  });
}
/* `into`: an atlas this bake made before, baked again in place -- the same targets, framing and
   textures, so every material that reads it follows. `bare`: the wood alone, no crown (a broadleaf
   in winter, engine/snow.mjs); its frames keep the leafy tree's framing, so a billboard keeps its size. */
export function bakeImpostorAtlas(renderer, { crown, trunk, trunkColor, foliage = null, framesPerSide = null, frameSize = null, into = null, bare = false, vertexBark = false } = {}) {
  if (!renderer || !crown || !trunk) throw new TypeError('bakeImpostorAtlas needs the renderer and both template geometries');
  if (into) ({ framesPerSide, frameSize } = into);
  const openCrown = foliage?.playingHeight && foliage.key === 'bjork';
  // Open oak scaffolds and separated pine fans need more viewing angles:
  // at low sun a few degrees expose different branches through each gap.
  const openBoughs = foliage?.woodland && ['tall', 'martall', 'ek'].includes(foliage.key);
  // Keep the pilot atlas within the same 1024 px budget, distributing its
  // samples across more directions to track gaps between open boughs.
  framesPerSide ??= openBoughs ? 16 : openCrown ? 9 : 8;
  // Desktop high quality bakes crisp 128 px frames (4x pixels on open pine/oak, 2.5-3x on birch/spruce/alder)
  // so mid-range and distant LOD impostors stay sharp up to the Full-tier handover; low quality keeps compact atlases.
  frameSize ??= foliage?.woodland
    ? (foliage.lowQuality ? (openBoughs ? 64 : openCrown ? 72 : 80) : REALISTIC_IMPOSTOR_FRAME)
    : openCrown ? 112 : foliage?.realistic === true ? REALISTIC_IMPOSTOR_FRAME : 96;
  crown.computeBoundingBox(); trunk.computeBoundingBox();
  const box = new THREE.Box3().union(crown.boundingBox).union(trunk.boundingBox);
  const height = box.max.y, radiusXZ = Math.max(Math.abs(box.min.x), box.max.x, Math.abs(box.min.z), box.max.z);
  const centreY = height * 0.5;
  /* a square that holds the tree from any direction on the hemisphere */
  let enclosingRadius = Math.hypot(height * 0.5, radiusXZ);
  for (const geometry of [crown, trunk]) {
    const p = geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) enclosingRadius = Math.max(enclosingRadius,
      Math.hypot(p.getX(i), p.getY(i) - centreY, p.getZ(i)));
  }
  const radius = enclosingRadius * 1.02;
  const size = framesPerSide * frameSize;

  const target = kind => {
    /* mipmapped: an impostor is drawn at a fifth of its baked size and
       more, and an unfiltered atlas under an alpha test is a tree full of
       holes; the clear texels are black at zero coverage, so the mip chain
       is premultiplied by construction and the draw divides it back out */
    const rt = new THREE.RenderTarget(size, size, {
      depthBuffer: true, stencilBuffer: false, format: THREE.RGBAFormat,
      type: foliage?.woodland ? THREE.UnsignedByteType : THREE.HalfFloatType,
      samples: 0, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
    rt.texture.name = `impostor-${kind}`;
    return rt;
  };
  const albedoTarget = into ? into.targets[0] : target('albedo'), normalTarget = into ? into.targets[1] : target('normal');

  const scene = new THREE.Scene();
  const crownAlbedo = new THREE.MeshBasicNodeMaterial();
  crownAlbedo.colorNode = attribute('color', 'vec3');
  const trunkBase = new THREE.Color(trunkColor);
  /* THE BARK IS THE MEASURED MEAN (`trunkColor`). The woodland wood's vertex colours tint the
     mesh's bark texture; baked alone, without it, the lower trunks came out near black and the
     grey dead twigs lay over the crowns as pale specks, so far pines beside play read as dark
     columns (Ängsö 1's approach, 15 December: against the Full meshes the forced impostors
     differed by 9.2 luma levels with vertex bark and 8.0 with the mean, 5.1% and 3.9% of the
     tree band past 40 levels). `vertexBark` is the 14 December bake, for comparison only. */
  const trunkVertexColour = Boolean(vertexBark && foliage?.woodland && trunk.getAttribute('color'));
  const trunkAlbedo = new THREE.MeshBasicNodeMaterial(trunkVertexColour ? { vertexColors: true } : { color: trunkBase });
  if (trunkVertexColour) trunkAlbedo.colorNode = attribute('color', 'vec3');
  /* the normal in the tree's frame, and the crown mask in alpha. The mesh
     tiers are flat shaded, so the picture carries FACE normals from the
     screen-space derivatives, not the smoothed vertex normals the geometry
     holds -- the tree is at the origin unturned, so world space is its own
     frame. (three's WGSL builder emits -dpdy, so the cross product has the
     same sign on both backends.) */
  const faceNormal = positionWorld.dFdx().cross(positionWorld.dFdy()).normalize().mul(0.5).add(0.5);
  const crownNormal = new THREE.MeshBasicNodeMaterial();
  crownNormal.colorNode = faceNormal;
  crownNormal.opacityNode = float(1);
  if (foliage) {
    if (!crown.getAttribute('uv') || !foliage.map) throw new Error('Foliage impostor bake needs UVs and its shared atlas');
    crownAlbedo.colorNode = crownAlbedo.colorNode.mul(foliageSurfacePigment(texture(foliage.map), foliage.realistic === true, foliage.mean ?? null));
    /* the realistic sprigs (treeset v2) are cut from the atlas's full resolution, as the mesh's own
       shadow cuts them (maskShadowNode): at a 96 px frame their fine leaves and needles average under
       half on the mipmaps, and the impostors' shadows kept only 0.6-0.7 of the meshes' */
    const mask = foliage.realistic === true ? texture(foliage.map).level(0).a : texture(foliage.map).a;
    for (const mat of [crownAlbedo, crownNormal]) {
      mat.side = THREE.DoubleSide;
      mat.maskNode = mask.greaterThan(.5);
    }
    /* the modelled sprigs' leaves tilt the baked normal as they tilt the mesh's light */
    crownNormal.colorNode = (foliage.realistic === true && foliage.normals ? leafNormal({ normals: foliage.normals }) : normalWorldGeometry).mul(.5).add(.5);
  }
  // The two byte targets keep all three forms resident. Albedo carries a
  // reflectance multiplier up to two. Alpha is always unscaled coverage.
  if (foliage?.woodland) {
    crownAlbedo.colorNode = crownAlbedo.colorNode.mul(.5);
    trunkAlbedo.colorNode = (trunkVertexColour ? attribute('color', 'vec3') : color(trunkBase)).mul(.5);
  }
  const trunkNormal = new THREE.MeshBasicNodeMaterial();
  trunkNormal.colorNode = faceNormal;
  trunkNormal.opacityNode = float(0);
  /* an opaque NodeMaterial under NormalBlending writes alpha 1 whatever its
     opacity node says (NodeMaterial.setupDiffuseColor), which is what made
     every trunk a crown in the mask; NoBlending writes the four channels
     as computed, and nothing here needs to blend */
  for (const m of [crownAlbedo, trunkAlbedo, crownNormal, trunkNormal]) m.blending = THREE.NoBlending;
  const crownMesh = new THREE.Mesh(crown, crownAlbedo), trunkMesh = new THREE.Mesh(trunk, trunkAlbedo);
  crownMesh.frustumCulled = trunkMesh.frustumCulled = false;
  crownMesh.visible = !bare;
  scene.add(crownMesh, trunkMesh);

  const camera = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0.1, radius * 4);
  /* the renderer rewrites a camera's projection the first time it sees a
     coordinate system or depth convention it did not expect; declare both
     up front so the per-frame projection below is the one that renders */
  camera.coordinateSystem = renderer.coordinateSystem;
  if (renderer.reversedDepthBuffer === true) camera._reversedDepth = true;
  const instanced = foliage?.woodland ? instancedBakeViews(camera, radius, centreY, framesPerSide, [crown, trunk],
    [crownAlbedo, trunkAlbedo, crownNormal, trunkNormal]) : null;
  if (instanced) [crownMesh.geometry, trunkMesh.geometry] = instanced;
  const ndcOffset = new THREE.Matrix4();
  const previous = {
    target: renderer.getRenderTarget(), autoClear: renderer.autoClear,
    clearColor: renderer.getClearColor(new THREE.Color()), clearAlpha: renderer.getClearAlpha(),
    toneMapping: renderer.toneMapping,
  };
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NoToneMapping;
  const passes = [
    { rt: albedoTarget, crownMat: crownAlbedo, trunkMat: trunkAlbedo },
    { rt: normalTarget, crownMat: crownNormal, trunkMat: trunkNormal },
  ];
  const empty = new THREE.Scene();
  for (const pass of passes) {
    crownMesh.material = pass.crownMat; trunkMesh.material = pass.trunkMat;
    renderer.setRenderTarget(pass.rt);
    renderer.autoClear = true;
    renderer.clear();
    renderer.autoClear = false;
    /* the target was created mipmapped so its chain is allocated, but
       three regenerates that chain after EVERY render into it, and there
       are 64 renders a pass: 4.4 s of boot. Off for the frames, then one
       empty render with it on builds the chain once. */
    if (instanced) {
      renderer.render(scene, camera);
      continue;
    }
    pass.rt.texture.generateMipmaps = false;
    for (let j = 0; j < framesPerSide; j++) {
      for (let i = 0; i < framesPerSide; i++) {
        const [dx, dy, dz] = hemiOctahedralDecode(i / (framesPerSide - 1), j / (framesPerSide - 1));
        const { up } = viewBasis(dx, dy, dz);
        camera.position.set(dx * radius * 2, centreY + dy * radius * 2, dz * radius * 2);
        camera.up.set(up[0], up[1], up[2]);
        camera.lookAt(0, centreY, 0);
        camera.updateMatrixWorld(true);
        /* the whole target is the viewport; this frame's cell of it is
           chosen in clip space, where both backends agree which way is up.
           Nothing spills into a neighbour: `radius` holds the tree from
           every direction, so no vertex leaves the cell */
        const o = frameNdcOffset(i, j, framesPerSide);
        camera.updateProjectionMatrix();
        ndcOffset.makeScale(o.scale, o.scale, 1).setPosition(o.x, o.y, 0);
        camera.projectionMatrix.premultiply(ndcOffset);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        renderer.render(scene, camera);
      }
    }
    pass.rt.texture.generateMipmaps = true;
    renderer.render(empty, camera);
  }
  renderer.setRenderTarget(previous.target);
  renderer.autoClear = previous.autoClear;
  renderer.setClearColor(previous.clearColor, previous.clearAlpha);
  renderer.toneMapping = previous.toneMapping;
  for (const geometry of instanced ?? []) {
    // The player owns the shared mesh buffers. Only release this wrapper and
    // the three per-view attributes, including when winter rebakes the atlas.
    geometry.setIndex(null);
    for (const name of Object.keys(crown.attributes)) geometry.deleteAttribute(name);
    for (const name of Object.keys(trunk.attributes)) geometry.deleteAttribute(name);
    geometry.dispose();
  }
  crownAlbedo.dispose(); trunkAlbedo.dispose(); crownNormal.dispose(); trunkNormal.dispose();

  if (into) return into;
  return Object.freeze({
    albedo: albedoTarget.texture, normal: normalTarget.texture,
    targets: [albedoTarget, normalTarget],
    framesPerSide, frameSize, size, radius, centreY, height, trunkColor: trunkBase,
    foliage: foliage ? { key: foliage.key, realistic: foliage.realistic === true,
      autumnStands: foliage.autumnStands === true,
      woodland: foliage.woodland === true, playingHeight: foliage.playingHeight === true, meshTier: foliage.meshTier,
      trunkVertexColour } : null,
  });
}

/* --------------------------------------------------------------- material */

/* the impostor's coverage, shared with the mesh crowns' cards (msaa-coverage.mjs) */
const enableImpostorCoverage = coverOpaqueBackdrop;

/** Bare wood occupies only a fraction of a distant texel. The temporal scene
 * pass has one sample, so alpha-to-coverage there makes every surviving texel
 * opaque. Composite the filtered wood after opaque terrain and foliage. */
export function setBareBranchBlending(material, bare) {
  material.transparent = bare;
  material.depthWrite = !bare;
  if (bare) {
    material.alphaToCoverage = false;
    material.blending = THREE.NormalBlending;
  } else {
    enableImpostorCoverage(material);
  }
  material.needsUpdate = true;
}

/** Inspect the actual scene batches so a missed near or vista material fails
 * the ordinary winter capture even when the underlying atlas was baked bare. */
export function inspectBareBranchBlending(scene) {
  let checked = 0;
  const opaque = [];
  scene.traverse(mesh => {
    const material = mesh.material, key = material?.userData?.foliageKey;
    if (!mesh.name.includes('impostor') || !key || !isBroadleaf(key)) return;
    checked++;
    if (!material.transparent || material.depthWrite || material.alphaToCoverage ||
        material.blending !== THREE.NormalBlending) opaque.push(mesh.name);
  });
  return { checked, opaque };
}

/**
 * The impostor material: a lit billboard. Instances come from an
 * InstancedBufferGeometry carrying `aImpostorPos` (x, y, z of the base),
 * `aImpostorParam` (yaw, scaleXZ, scaleY, 0) and, for a tier batch that
 * crossfades (`fade`), `aFade` (engine/tree-fade.mjs). The quad's own `uv`
 * runs 0..1.
 */
export function createImpostorMaterial(atlas, { crownBase, sunDirection, autumn = float(0), roughness = 0.92, debug = null, fade = false, backLight = true, sunlit = null, canopy = false, crownSun = null } = {}) {
  const material = atlas.foliage ? new THREE.MeshBasicNodeMaterial() : new THREE.MeshStandardNodeMaterial({ roughness, metalness: 0, flatShading: false });
  const n = atlas.framesPerSide;
  const cell = 1 / n;
  /* inset the sample by a texel so a frame never bleeds into its neighbour */
  const inset = 1 / atlas.size;

  /* --- vertex: the billboard, and which frames to blend --- */
  const base = attribute('aImpostorPos', 'vec3');
  const param = attribute('aImpostorParam', 'vec4');
  const yaw = param.x, scaleXZ = param.y, scaleY = param.z;
  const centre = base.add(vec3(0, float(atlas.centreY).mul(scaleY), 0));   /* a number times a node is NaN in JS, and NaN in the shader */
  /* toward the player's camera in the colour pass, toward the sun in the shadow pass */
  const view = viewDirectionNode(centre);
  const { right, up } = viewBasisNode(view);
  const q = uv().sub(0.5);
  /* Support of the scaled template sphere along each billboard axis. The
     old scaleXZ/scaleY rectangle squashed a tall tree viewed from above. */
  const scale = vec3(scaleXZ, scaleY, scaleXZ);
  const halfW = right.mul(scale).length().mul(atlas.radius);
  const halfH = up.mul(scale).length().mul(atlas.radius);
  const offset = right.mul(q.x.mul(halfW).mul(2)).add(up.mul(q.y.mul(halfH).mul(2)));
  const world = centre.add(offset);

  /* the view vector in the tree's frame: the instance is the template turned
     by yaw about y, so turn the view back by -yaw */
  const c = cos(yaw), s = sin(yaw);
  const inverseYaw = v => vec3(v.x.mul(c).sub(v.z.mul(s)), v.y, v.x.mul(s).add(v.z.mul(c)));
  const local = normalize(inverseYaw(view).div(scale));
  const localOffset = inverseYaw(offset).div(scale);
  const l1 = abs(local.x).add(abs(local.y)).add(abs(local.z)).max(1e-6);
  const px = local.x.div(l1), pz = local.z.div(l1);
  const ou = px.add(pz).mul(0.5).add(0.5), ov = pz.sub(px).mul(0.5).add(0.5);
  const grid = vec2(ou, ov).mul(n - 1).clamp(0, n - 1 - 1e-4);
  const i0 = floor(grid), f = fract(grid);
  const lower = f.x.add(f.y).lessThanEqual(1);
  /* Keep the shared cell origin OUTSIDE select's branches. In Three r185,
     select(lower, i0, i0.add(1)) can initialise floor(grid) only in the
     lower branch, then read that uninitialised variable in the upper one
     and in frames B/C. Which material is compiled first affects the result. */
  const fA = i0.add(select(lower, float(0), float(1)));
  const fB = vec2(i0.x.add(1), i0.y);
  const fC = vec2(i0.x, i0.y.add(1));
  const wA = select(lower, float(1).sub(f.x).sub(f.y), f.x.add(f.y).sub(1));
  const wB = select(lower, f.x, float(1).sub(f.y));
  const wC = select(lower, f.y, float(1).sub(f.x));

  /* PACKED IN FOURS. WebGPU allows 16 vertex outputs (D3D12 on an RTX 5080
     reports exactly that), and the distant-hero batch with its crossfade, the
     tint, the haze's colour, its spectral offset and the valley mist reached
     17: its pipelines failed and their whole command buffer was dropped
     (2 November). Two frames to a vec4 and the yaw beside the weights cost
     four fewer outputs; every value is the one it was. */
  const vFramesAB = varying(vec4(fA, fB));
  const vFrameA = vFramesAB.xy, vFrameB = vFramesAB.zw;
  const vWeightsYaw = varying(vec4(wA, wB, wC, yaw));
  const vWeights = vWeightsYaw.xyz, vYaw = vWeightsYaw.w;
  const vLocal = varying(local);
  material.positionNode = world;

  /* Project the same point into EACH bake camera before blending. Sampling
     all three views at the same UV made their trunks/crowns rotate through
     each other, most visibly overhead and on trees with an instance yaw.
     Projection is vertex work; the fragment still uses six texture reads. */
  const projectedUv = frame => {
    const t = frame.div(n - 1).mul(2).sub(1);
    const x = t.x.sub(t.y).mul(0.5), z = t.x.add(t.y).mul(0.5);
    const direction = normalize(vec3(x, float(1).sub(abs(x)).sub(abs(z)).max(0), z));
    const basis = viewBasisNode(direction);
    return vec2(dot(localOffset, basis.right), dot(localOffset, basis.up)).div(2 * atlas.radius).add(0.5);
  };
  const vFrameCUvA = varying(vec4(fC, projectedUv(fA)));
  const vUvBC = varying(vec4(projectedUv(fB), projectedUv(fC)));
  const vFrameC = vFrameCUvA.xy, uvA = vFrameCUvA.zw, uvB = vUvBC.xy, uvC = vUvBC.zw;

  /* --- fragment: blend the three frames, light the result --- */
  /* the TSL twin of frameUv(): frame rows count from the bottom of the
     atlas, texture v from the top, and the tree's top is at v = 0 of its
     frame (the unit test holds the two to each other) */
  const span = cell - inset * 2;
  const atlasUv = (frame, p) => atlas.foliage?.woodland ? vec2(
    frame.x.mul(cell).add(p.x.mul(cell).clamp(inset, cell - inset)),
    float(n - 1).sub(frame.y).mul(cell).add(float(1).sub(p.y).mul(cell).clamp(inset, cell - inset))) : vec2(
    frame.x.mul(cell).add(p.x.clamp(0, 1).mul(span)).add(inset),
    float(n - 1).sub(frame.y).mul(cell).add(float(1).sub(p.y.clamp(0, 1)).mul(span)).add(inset));
  const sample = (tex, frame, p) => texture(tex, atlasUv(frame, p)).mul(
    select(p.x.greaterThanEqual(0).and(p.x.lessThanEqual(1)).and(p.y.greaterThanEqual(0)).and(p.y.lessThanEqual(1)), float(1), float(0)));
  const albedoA = sample(atlas.albedo, vFrameA, uvA), albedoB = sample(atlas.albedo, vFrameB, uvB), albedoC = sample(atlas.albedo, vFrameC, uvC);
  const normalA = sample(atlas.normal, vFrameA, uvA), normalB = sample(atlas.normal, vFrameB, uvB), normalC = sample(atlas.normal, vFrameC, uvC);
  const w = vWeights;
  const albedo = albedoA.mul(w.x).add(albedoB.mul(w.y)).add(albedoC.mul(w.z));
  const nrm = normalA.mul(w.x).add(normalB.mul(w.y)).add(normalC.mul(w.z));
  const coverage = albedo.a;
  /* premultiplied by coverage in the blend; divide it back out */
  const reflectance = atlas.foliage?.woodland ? albedo.rgb.mul(2) : albedo.rgb;
  const colourLocal = reflectance.div(coverage.max(1e-4));
  const crownCoverage = nrm.a.clamp(0, coverage);
  const crownMask = crownCoverage.div(coverage.max(1e-4));
  /* Filtering mixes untinted crown RGB with the trunk's baked colour. Tinting
     that mixture by a filtered mask creates bright, desaturated cross terms.
     Recover both premultiplied contributions before tinting only the crown;
     clamp the mask to coverage to absorb half-float rounding between atlases. */
  const trunkPremultiplied = color(atlas.trunkColor).mul(coverage.sub(crownCoverage));
  const crownPremultiplied = reflectance.sub(trunkPremultiplied).max(0);
  const nLocalRaw = nrm.rgb.div(coverage.max(1e-4)).mul(2).sub(1);
  /* the blend of three frames' facet normals (and the mip chain under
     them) is SHORT where the facets disagreed: the sideways components of
     a crown cancel and what is left leans up. Renormalising that points
     the whole crown at the sky, 40% too bright against a low sun; its
     length is the share of the facets that agreed, an occlusion term */
  const nLen = nLocalRaw.length().clamp(0.05, 1);
  const nLocal = nLocalRaw.div(nLen);
  /* tree frame -> world: turn by +yaw about y */
  const cy = cos(vYaw), sy = sin(vYaw);
  const nWorld = normalize(vec3(nLocal.x.mul(cy).add(nLocal.z.mul(sy)), nLocal.y, nLocal.z.mul(cy).sub(nLocal.x.mul(sy))));
  /* with `debug`, modes 10+ of impostorDebugMode ablate the LIT material
     one term at a time: 10 no back-light, 11 the normal facing the camera,
     12 the normal straight up, 13 the normal negated */
  const m = impostorDebugMode;
  const bend = debug ? impostorBend : float(IMPOSTOR_BEND);
  const bentToView = normalize(nWorld.mul(float(1).sub(bend)).add(view.mul(bend)));
  const nLit = !debug ? bentToView : select(m.lessThan(10.5), bentToView, select(m.lessThan(11.5), view, select(m.lessThan(12.5), vec3(0, 1, 0), nWorld.negate())));
  material.normalNode = transformNormalToView(nLit);
  /* The mipmapped atlas already stores filtered coverage. Pass that to MSAA
     directly: another 0.5 cutoff destroys thin branches and makes regions
     covered by just one of two equally weighted views blink at the zenith. */
  enableImpostorCoverage(material);
  const coveredOpacity = Fn(() => {
    // Colour has already sampled both atlases before this discard. Keep
    // empty texels out of the depth buffer, including single-sample capture.
    coverage.lessThanEqual(0.001).discard();
    if (fade) treeFadeMask().not().discard();
    return coverage;
  })();
  material.opacityNode = coveredOpacity;
  /* The shadow pass draws every caster with one shared depth material and
     keeps none of this material's discards: three copies the position and a
     mask into it and nothing else (Renderer._getShadowNodes). So the cut is
     stated again as that mask -- the coverage, and for a crossfading batch
     the same dither, so an impostor's shadow fades in and out with it as a
     mesh tier's does. The billboard faces the light there (viewDirectionNode),
     and three draws a front-sided caster's back faces into the map. */
  // Open spruce whorls and birch sprays have small sunlit gaps between adjacent
  // atlas views. Preserve those gaps when filtered coverage becomes a depth bit.
  let shadowCoverage = IMPOSTOR_SHADOW_COVERAGE;
  if (atlas.foliage?.playingHeight && atlas.foliage.key === 'gran') {
    // The full tier groups its needles into larger sprays. Seen from above,
    // overlapping frames otherwise close over the space between its whorls.
    // Sub-metre shadow texels can resolve the individual gaps. Coarser ones
    // integrate several twigs and use the crown's mean coverage instead.
    const shadowTexel = uv().fwidth().length().mul(2 * atlas.radius);
    const overhead = atlas.foliage.meshTier === 'full' ? shadowTexel.sub(.2).mul(2).clamp(0, 1).mul(-.14).add(.45) : .31;
    shadowCoverage = vLocal.y.clamp(0, 1).pow(2).mul(overhead).add(.53);
  }
  if (atlas.foliage?.playingHeight && atlas.foliage.key === 'bjork') shadowCoverage = .55;
  // The reduced woodland spruce has open combs of needles. Its distant
  // silhouette keeps those gaps in the baked coverage without the much
  // higher overhead cutoff of the earlier, denser spruce model.
  if (atlas.foliage?.woodland && atlas.foliage.key === 'gran' && atlas.foliage.meshTier === 'full') shadowCoverage = .55;
  if (atlas.foliage?.realistic) {
    const farTexel = uv().fwidth().length().mul(2 * atlas.radius);
    shadowCoverage = float(shadowCoverage).sub(smoothstep(IMPOSTOR_FAR_SHADOW.texels[0], IMPOSTOR_FAR_SHADOW.texels[1], farTexel).mul(IMPOSTOR_FAR_SHADOW.ease));
  }
  const shadowCut = coverage.greaterThan(atlas.shadowThreshold ?? shadowCoverage);
  material.maskShadowNode = fade ? shadowCut.and(treeFadeMask()) : shadowCut;
  material.shadowSide = THREE.DoubleSide;
  /* the crown takes the species' base colour (the birch its season), the
     trunk keeps the colour it was baked with; and the same back-lit glow
     the mesh crowns carry against a low sun */
  const V = normalize(cameraPosition.sub(positionWorld));
  const backLit = pow(saturate(dot(V, sunDirection.negate())), 2.6).mul(0.55).add(1);
  const back = !debug ? backLit : select(m.greaterThan(9.5).and(m.lessThan(10.5)), float(1), backLit);
  /* 14: the colour scaled by the normal's length; 15: the length as ambient occlusion */
  const lenScale = !debug ? float(1) : select(m.greaterThan(13.5).and(m.lessThan(14.5)), nLen, float(1));
  if (debug) material.aoNode = select(m.greaterThan(14.5).and(m.lessThan(15.5)), nLen, float(1));
  material.colorNode = crownPremultiplied.mul(crownBase).mul(back).add(trunkPremultiplied)
    .div(coverage.max(1e-4)).mul(lenScale);
  if (atlas.foliage) {
    const tint = attribute('aTint', 'vec4');
    /* the mesh crowns' back-light (foliageBackLight): how squarely the eye looks
       at the sun through the tree, at the edge weight's mean over a crown */
    const crownColour = paintedFoliageColour({key:atlas.foliage.key,normal:nWorld,sunDirection,
      tint:tint.xyz,seed:tint.w,autumn,realistic:atlas.foliage.realistic,
      autumnStands:atlas.foliage.autumnStands,
      backLight:backLight ? foliageFacingSun(view.negate(), sunDirection).mul(IMPOSTOR_BACK_EDGE) : null, sunlit,
      /* the painted canopy's tones, per pixel from the baked normal; the crown's depth is already in the baked albedo */
      canopy,
      /* the sun through the crown (crown-depth.mjs CROWN_SUN): the crown's mean fit along the baked normal */
      crownSun:crownSun?crownSunToward(vec3(...crownSun),nWorld,sunDirection):null});
    /* the trunk's direct light gives way in a cloud's shade as the crown's does (sunlit, cloud-shadow.mjs) */
    const barkDirect = nWorld.dot(sunDirection).max(0).mul(.78);
    const barkLight = (sunlit ? barkDirect.mul(sunlit) : barkDirect).add(.38);
    /* Normal-agreement volumetric occlusion gives distant impostor canopies real 3D crown depth instead of flat cards */
    const crownDepthAO = atlas.foliage.realistic ? smoothstep(0.32, 0.92, nLen).mul(0.20).add(0.84) : float(1);
    if (atlas.foliage.trunkVertexColour) {
      const crownLit = colourLocal.mul(crownColour).mul(crownDepthAO);
      const trunkLit = colourLocal.mul(barkLight).mul(foliageLight);
      material.colorNode = crownLit.mul(crownMask).add(trunkLit.mul(float(1).sub(crownMask)));
    } else {
      material.colorNode = crownPremultiplied.mul(crownColour).mul(crownDepthAO)
        .add(trunkPremultiplied.mul(barkLight).mul(foliageLight)).div(coverage.max(1e-4));
    }
    material.userData.foliageKey = atlas.foliage.key;
  }
  if (debug && debug !== 'lit') {
    /* the harness's view of one term at a time (impostorDebugMode), on
       the same billboard with the same cut, and nothing between the value
       and the pixel but the output transfer function */
    const unlit = new THREE.MeshBasicNodeMaterial();
    unlit.positionNode = world;
    enableImpostorCoverage(unlit);
    unlit.opacityNode = coveredOpacity;
    unlit.maskShadowNode = material.maskShadowNode;
    unlit.shadowSide = material.shadowSide;
    unlit.fog = false;
    unlit.toneMapped = false;
    /* the frame is tone-mapped and sRGB-encoded whatever a material says,
       so a dot product is shown in bands a reader can count: red facing
       away, yellow grazing (0..0.3), green facing (> 0.3) */
    const grey = v => select(v.lessThan(0), vec3(1, 0, 0), select(v.lessThan(0.3), vec3(1, 1, 0), vec3(0, 1, 0)));
    unlit.colorNode = select(m.lessThan(0.5), transformNormalToView(nWorld).mul(0.5).add(0.5),
      select(m.lessThan(1.5), grey(dot(nWorld, view)),
      select(m.lessThan(2.5), grey(dot(nLocal, normalize(vLocal))),
      select(m.lessThan(3.5), colourLocal,
      select(m.lessThan(4.5), vec3(crownMask), vec3(w))))));
    return unlit;
  }
  return material;
}

/** One quad, instanced: the geometry every impostor batch shares the shape of. */
export function createImpostorGeometry(capacity) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const pos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  const par = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  /* not DynamicDrawUsage: three's WebGPU renderer re-uploads such an attribute whole every frame; the slots go up as dirty ranges through needsUpdate */
  geometry.setAttribute('aImpostorPos', pos);
  geometry.setAttribute('aImpostorParam', par);
  /* zero = steady; a batch that never fades (the far ring) never writes it */
  geometry.setAttribute('aFade', createFadeAttribute(capacity));
  const tint = new Float32Array(capacity * 4);
  for (let i = 0; i < capacity; i++) tint.set([1, 1, 1, .5], i * 4);
  geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 4));
  geometry.instanceCount = 0;
  /* the instances are placed in world space by the material; the geometry's
     own box is meaningless, so it is never used for culling */
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  return geometry;
}
