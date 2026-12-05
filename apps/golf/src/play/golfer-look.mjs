/* Runtime WebGPU/WebGL2 TSL shader & PBR material upgrade for the Banvy golfers.
   Applied post-load in Spela, Återupplev and Character Studio without modifying
   the course-revision-hashed engine/golfer.mjs module. */
import * as THREE from 'three/webgpu';
import { color, dot, float, max, normalView, positionViewDirection } from 'three/tsl';

const SKIN_SCATTER_TINT = { female: '#e07a5f', male: '#b85c3e' };
const HAIR_SHEEN_TINT = { female: '#b98b60', male: '#4d3c30' };

/** Curated Nordic tour outfit palettes applied at runtime with 0 KB extra GLB data. */
export const GOLFER_PALETTES = Object.freeze({
  default:     { id: 'default',     label: 'Nordisk Tour',  polo: null,      trim: null,      bottom: null,      hat: null,      accent: '#2c5e3f' },
  archipelago: { id: 'archipelago', label: 'Skärgård',      polo: '#244b73', trim: '#e8eff7', bottom: '#d8d3c5', hat: '#1b3552', accent: '#3d7bb3' },
  sand:        { id: 'sand',        label: 'Sand & Grädde', polo: '#ece4d3', trim: '#8a6b43', bottom: '#4d463c', hat: '#c8b48e', accent: '#c9b38c' },
  midnight:    { id: 'midnight',    label: 'Tour Svart',    polo: '#262b30', trim: '#5fd07a', bottom: '#1c2024', hat: '#1e2226', accent: '#5fd07a' },
});

/** Copy standard PBR fields from a GLTF MeshStandardMaterial onto a NodeMaterial. */
function copyStandardProps(src, dst) {
  dst.name = src.name;
  dst.color.copy(src.color);
  dst.map = src.map;
  dst.normalMap = src.normalMap;
  if (src.normalScale) dst.normalScale.copy(src.normalScale);
  dst.roughnessMap = src.roughnessMap;
  dst.metalnessMap = src.metalnessMap;
  dst.aoMap = src.aoMap;
  dst.aoMapIntensity = src.aoMapIntensity;
  dst.roughness = src.roughness;
  dst.metalness = src.metalness;
  dst.vertexColors = src.vertexColors;
  dst.side = src.side;
  dst.transparent = src.transparent;
  dst.opacity = src.opacity;
  dst.alphaTest = src.alphaTest;
  return dst;
}

function upgradeSkin(src, variant) {
  const mat = copyStandardProps(src, new THREE.MeshStandardNodeMaterial());
  // Subtle warm subsurface grazing scatter + warm shadow fill using view-space built-ins
  // (adds zero extra vertex shader outputs and compiles identically on WebGPU & WebGL2).
  const ndotv = max(dot(normalView, positionViewDirection), float(0));
  const rim = float(1).sub(ndotv).clamp(0, 1).pow(float(2.6));
  const tint = color(SKIN_SCATTER_TINT[variant] || SKIN_SCATTER_TINT.female);
  const ambientWarm = color('#5a261a').mul(float(0.028));
  mat.emissiveNode = tint.mul(rim).mul(float(0.115)).add(ambientWarm);
  mat.envMapIntensity = 0.72;
  return mat;
}

function upgradeEye(src) {
  const mat = copyStandardProps(src, new THREE.MeshPhysicalNodeMaterial());
  mat.roughness = 0.06;
  mat.metalness = 0.0;
  mat.clearcoat = 1.0;
  mat.clearcoatRoughness = 0.015;
  mat.ior = 1.42;
  mat.envMapIntensity = 1.35;
  // Gentle sclera lift prevents eyes going dark under a cap or visor brim.
  mat.emissive.set('#1a1715');
  mat.emissiveIntensity = 0.14;
  return mat;
}

function upgradeHair(src, variant) {
  const mat = copyStandardProps(src, new THREE.MeshPhysicalNodeMaterial());
  const fem = variant !== 'male';
  mat.roughness = fem ? 0.40 : 0.56;
  mat.sheen = fem ? 0.40 : 0.18;
  mat.sheenRoughness = fem ? 0.42 : 0.65;
  mat.sheenColor = new THREE.Color(HAIR_SHEEN_TINT[variant] || HAIR_SHEEN_TINT.female);
  mat.clearcoat = fem ? 0.18 : 0.04;
  mat.clearcoatRoughness = 0.34;
  mat.envMapIntensity = fem ? 0.85 : 0.68;
  return mat;
}

function upgradeCloth(src) {
  const mat = copyStandardProps(src, new THREE.MeshPhysicalNodeMaterial());
  mat.sheen = 0.24;
  mat.sheenRoughness = 0.78;
  mat.sheenColor = src.color.clone().lerp(new THREE.Color('#ffffff'), 0.45);
  mat.envMapIntensity = 0.62;
  return mat;
}

function upgradeLeather(src) {
  const mat = copyStandardProps(src, new THREE.MeshPhysicalNodeMaterial());
  mat.clearcoat = 0.12;
  mat.clearcoatRoughness = 0.46;
  mat.envMapIntensity = 0.78;
  return mat;
}

function classifyMaterial(name = '') {
  const lower = name.toLowerCase();
  if (lower.includes('| skin')) return 'skin';
  if (lower.includes('| eye')) return 'eye';
  if (lower.includes('| hair')) return 'hair';
  if (lower.includes('| polo') || lower.includes('| collar') || lower.includes('| tipping')
    || lower.includes('| sleeve band') || lower.includes('| placket') || lower.includes('| trousers')
    || lower.includes('| headwear') || lower.includes('| bill under') || lower.includes('| sock')
    || lower.includes('| cap seam') || lower.includes('| skort') || lower.includes('| tie')) {
    return 'cloth';
  }
  if (lower.includes('| shoe leather') || lower.includes('| shoe panel') || lower.includes('| glove')
    || lower.includes('| belt')) {
    return 'leather';
  }
  if (lower.includes('| buckle') || lower.includes('| gold') || lower.includes('| watch bezel')
    || lower.includes('| eyelet')) {
    return 'metal';
  }
  return null;
}

/** Upgrade a loaded Golfer's materials with TSL skin SSS, glossy wet eyes, hair sheen and cloth finish. */
export function enhanceGolferMaterials(golfer) {
  if (!golfer?.root || golfer._lookEnhanced) return golfer;
  golfer._lookEnhanced = true;
  const variant = golfer.character || golfer.manifest?.id || 'female';
  const cache = new Map();
  const convert = src => {
    if (!src || !src.isMeshStandardMaterial) return src;
    if (cache.has(src)) return cache.get(src);
    const kind = classifyMaterial(src.name);
    let dst = src;
    if (kind === 'skin') dst = upgradeSkin(src, variant);
    else if (kind === 'eye') dst = upgradeEye(src);
    else if (kind === 'hair') dst = upgradeHair(src, variant);
    else if (kind === 'cloth') dst = upgradeCloth(src);
    else if (kind === 'leather') dst = upgradeLeather(src);
    else if (kind === 'metal') {
      src.envMapIntensity = 1.25;
      dst = src;
    }
    cache.set(src, dst);
    if (dst !== src) src.dispose();
    return dst;
  };
  golfer.root.traverse(obj => {
    if (!obj.isMesh || !obj.material) return;
    if (Array.isArray(obj.material)) obj.material = obj.material.map(convert);
    else obj.material = convert(obj.material);
  });
  return golfer;
}

function paletteSlot(name = '') {
  const lower = name.toLowerCase();
  if (lower.includes('| polo') || lower.includes('| placket')) return 'polo';
  if (lower.includes('| collar') || lower.includes('| tipping') || lower.includes('| sleeve band') || lower.includes('| tie')) return 'trim';
  if (lower.includes('| trousers') || lower.includes('| skort')) return 'bottom';
  if (lower.includes('| headwear') || lower.includes('| cap seam') || lower.includes('| bill under')) return 'hat';
  return null;
}

/** Apply a curated outfit palette to an already-loaded golfer at runtime (reversible to 'default'). */
export function applyGolferPalette(golfer, paletteId = 'default') {
  if (!golfer?.root) return golfer;
  const pal = GOLFER_PALETTES[paletteId] || GOLFER_PALETTES.default;
  if (!golfer._baseColors) golfer._baseColors = new WeakMap();
  const seen = new Set();
  golfer.root.traverse(obj => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || seen.has(mat) || !mat.color) continue;
      seen.add(mat);
      const slot = paletteSlot(mat.name);
      if (!slot) continue;
      if (!golfer._baseColors.has(mat)) golfer._baseColors.set(mat, mat.color.clone());
      const hex = pal[slot];
      if (hex) mat.color.set(hex);
      else mat.color.copy(golfer._baseColors.get(mat));
      if (mat.sheenColor) mat.sheenColor.copy(mat.color).lerp(new THREE.Color('#ffffff'), 0.45);
    }
  });
  golfer.palette = pal.id;
  return golfer;
}
