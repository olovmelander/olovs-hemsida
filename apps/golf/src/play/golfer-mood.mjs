/* Live character mood, contextual shot/hole reactions, shot-type swing selection,
   subtle procedural facial bias, live aim target glance, and wind-driven braid flutter. */
import * as THREE from 'three/webgpu';
import { GOLF_SWINGS } from '../engine/golfer.mjs';

const DEG = Math.PI / 180;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export const MOODS = Object.freeze(['composed', 'focused', 'confident', 'elated', 'relieved', 'tense', 'frustrated']);

/** Subtle facial expression overlays (in degrees, additive on top of neutral/idle/address clips). */
const MOOD_FACE = Object.freeze({
  composed:   { smile: 0.14, frown: 0.0,  browIn: 0.04,  browOut: 0.08,  cheek: 0.10, squint: 0.04, jaw: 0.0 },
  focused:    { smile: 0.0,  frown: 0.08, browIn: -0.34, browOut: -0.14, cheek: 0.04, squint: 0.24, jaw: -0.4 },
  confident:  { smile: 0.34, frown: 0.0,  browIn: 0.08,  browOut: 0.22,  cheek: 0.28, squint: 0.16, jaw: 0.0 },
  elated:     { smile: 0.56, frown: 0.0,  browIn: 0.28,  browOut: 0.42,  cheek: 0.48, squint: 0.32, jaw: 0.8 },
  relieved:   { smile: 0.32, frown: 0.0,  browIn: 0.34,  browOut: 0.26,  cheek: 0.24, squint: 0.14, jaw: 0.4 },
  tense:      { smile: 0.0,  frown: 0.24, browIn: 0.30,  browOut: -0.22, cheek: 0.0,  squint: 0.18, jaw: -0.5 },
  frustrated: { smile: 0.0,  frown: 0.46, browIn: -0.52, browOut: -0.26, cheek: 0.0,  squint: 0.36, jaw: -0.6 },
});

const REACTION_CLIPS = new Set([
  'Celebrate', 'ReactBigCelebrate', 'FistPump', 'Disappointed', 'ReactFrustrated', 'ReactRelieved', 'ClubTwirl',
]);

/** Resolve the best swing animation clip for a club's swing family + shot type (punch/flop). */
export function swingClipFor(golfer, swingFamily, shotType = 'full') {
  const clips = golfer?.clips;
  if (shotType === 'punch' && clips?.has('SwingPunch')) return 'SwingPunch';
  if ((shotType === 'flop' || shotType === 'blast') && clips?.has('SwingFlop')) return 'SwingFlop';
  return GOLF_SWINGS[swingFamily] || 'SwingIron';
}

/** Choose the richest available reaction clip at the end of a hole, gracefully falling back on v1. */
export function selectHoleReaction(golfer, { strokes, par, picked = false, hadHazard = false } = {}) {
  const has = name => Boolean(golfer?.clips?.has(name));
  if (picked) return has('Disappointed') ? 'Disappointed' : null;
  if (!Number.isFinite(strokes) || !Number.isFinite(par)) return null;
  const diff = strokes - par;
  if (diff <= -2) return has('ReactBigCelebrate') ? 'ReactBigCelebrate' : has('Celebrate') ? 'Celebrate' : null;
  if (diff === -1) return has('Celebrate') ? 'Celebrate' : null;
  if (diff === 0) {
    if (hadHazard && has('ReactRelieved')) return 'ReactRelieved';
    return has('FistPump') ? 'FistPump' : null;
  }
  if (diff >= 2) return has('Disappointed') ? 'Disappointed' : null;
  return null;
}

/** Choose a contextual mid-hole shot reaction (pure strike club twirl, hazard frustration, stiff approach). */
export function selectShotReaction(golfer, {
  outcome = '', pure = 0, surface = '', plugged = false, toPinAfter = Infinity, distFrom = 0, putt = false, fromLie = '',
  lippedOut = false, pinHits = 0,
} = {}) {
  const has = name => Boolean(golfer?.clips?.has(name));
  if (outcome === 'water' || outcome === 'out') {
    return has('ReactFrustrated') ? 'ReactFrustrated' : has('Disappointed') ? 'Disappointed' : null;
  }
  if (plugged || (lippedOut && outcome !== 'holed')) {
    return has('ReactFrustrated') ? 'ReactFrustrated' : has('Disappointed') ? 'Disappointed' : null;
  }
  if (!putt && pinHits > 0 && surface === 'green' && toPinAfter <= 3.5) {
    return has('FistPump') ? 'FistPump' : null;
  }
  if (!putt && distFrom >= 28 && surface === 'green' && toPinAfter <= 2.8) {
    return has('FistPump') ? 'FistPump' : null;
  }
  if (!putt && fromLie === 'sand' && surface === 'green' && toPinAfter <= 6) {
    return has('ReactRelieved') ? 'ReactRelieved' : has('FistPump') ? 'FistPump' : null;
  }
  if (!putt && pure >= 0.84 && distFrom >= 40 && (surface === 'fairway' || surface === 'green')) {
    return has('ClubTwirl') ? 'ClubTwirl' : null;
  }
  return null;
}

/** Stateful live round mood + aim glance + wind hair phase tracker. */
export function createGolferMood(initial = 'composed') {
  const state = {
    mood: MOODS.includes(initial) ? initial : 'composed',
    momentum: 0,
    glanceYaw: 0,
    glanceGoal: 0,
    windPhase: 0,
    hadHazardOnHole: false,
    manual: false,
    _blend: { ...MOOD_FACE[MOODS.includes(initial) ? initial : 'composed'] },
  };
  return {
    state,
    get mood() { return state.mood; },
    setMood(mood, manual = false) {
      if (!MOODS.includes(mood)) return;
      state.mood = mood;
      state.manual = manual;
    },
    startHole() {
      state.hadHazardOnHole = false;
      state.momentum *= 0.65;
      if (!state.manual) {
        state.mood = state.momentum >= 1.2 ? 'confident' : state.momentum <= -1.2 ? 'tense' : 'composed';
      }
    },
    nudgeGlance(deltaRad) {
      state.glanceGoal = clamp(state.glanceGoal + deltaRad * 0.55, -0.34, 0.34);
    },
    recordShot({ outcome = '', pure = 0, surface = '', plugged = false, toPinAfter = Infinity, distFrom = 0, putt = false, fromLie = '', lippedOut = false, pinHits = 0 } = {}) {
      if (outcome === 'water' || outcome === 'out') {
        state.hadHazardOnHole = true;
        state.momentum = clamp(state.momentum - 1.15, -3, 3);
        if (!state.manual) state.mood = 'frustrated';
        return;
      }
      if (plugged || (lippedOut && outcome !== 'holed')) {
        if (plugged) state.hadHazardOnHole = true;
        state.momentum = clamp(state.momentum - 0.85, -3, 3);
        if (!state.manual) state.mood = 'frustrated';
        return;
      }
      if (!putt && pinHits > 0 && surface === 'green' && toPinAfter <= 3.5) {
        state.momentum = clamp(state.momentum + 1.1, -3, 3);
        if (!state.manual) state.mood = 'elated';
        return;
      }
      if (!putt && distFrom >= 28 && surface === 'green' && toPinAfter <= 2.8) {
        state.momentum = clamp(state.momentum + 1.0, -3, 3);
        if (!state.manual) state.mood = 'elated';
        return;
      }
      if (!putt && fromLie === 'sand' && surface === 'green' && toPinAfter <= 6) {
        state.momentum = clamp(state.momentum + 0.5, -3, 3);
        if (!state.manual) state.mood = 'relieved';
        return;
      }
      if (!putt && pure >= 0.84 && (surface === 'fairway' || surface === 'green')) {
        state.momentum = clamp(state.momentum + 0.55, -3, 3);
        if (!state.manual) state.mood = 'confident';
        return;
      }
      if (surface === 'sand') {
        state.hadHazardOnHole = true;
        state.momentum = clamp(state.momentum - 0.35, -3, 3);
        if (!state.manual) state.mood = 'tense';
      }
    },
    recordHole({ strokes, par, picked = false, hadHazard = state.hadHazardOnHole } = {}) {
      if (picked || (Number.isFinite(strokes) && Number.isFinite(par) && strokes >= par + 2)) {
        state.momentum = clamp(state.momentum - 1.25, -3, 3);
        if (!state.manual) state.mood = 'frustrated';
      } else if (Number.isFinite(strokes) && Number.isFinite(par)) {
        const diff = strokes - par;
        if (diff <= -2) { state.momentum = clamp(state.momentum + 2.2, -3, 3); if (!state.manual) state.mood = 'elated'; }
        else if (diff === -1) { state.momentum = clamp(state.momentum + 1.2, -3, 3); if (!state.manual) state.mood = 'elated'; }
        else if (diff === 0) {
          state.momentum = clamp(state.momentum + (hadHazard ? 0.55 : 0.3), -3, 3);
          if (!state.manual) state.mood = hadHazard ? 'relieved' : 'confident';
        } else {
          state.momentum = clamp(state.momentum - 0.45, -3, 3);
          if (!state.manual) state.mood = 'tense';
        }
      }
      return state.mood;
    },
  };
}

// Per-golfer cached bone handles and saved pre-overlay quaternions (zero GC churn per frame).
const boneCache = new WeakMap();
const savedQuats = new WeakMap();
const _qTmp = new THREE.Quaternion();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);

const OVERLAY_BONES = [
  'Neck', 'Head', 'Eye_L', 'Eye_R', 'Jaw', 'LipUp', 'LipLo',
  'Mouth_L', 'Mouth_R', 'Cheek_L', 'Cheek_R', 'BrowIn_L', 'BrowIn_R', 'BrowOut_L', 'BrowOut_R',
  'LidLow_L', 'LidLow_R', 'Braid2', 'Braid3', 'Braid4', 'Braid5', 'Braid6',
  'Hand_L', 'Hand_R',
];

function getBones(golfer) {
  let map = boneCache.get(golfer.root);
  if (!map) {
    map = {};
    for (const name of OVERLAY_BONES) {
      const b = golfer.root.getObjectByName(name);
      if (b) map[name] = b;
    }
    boneCache.set(golfer.root, map);
  }
  return map;
}

/** Restore bones modified by applyMoodLayer BEFORE golfer.update(dt) runs the mixer. */
export function restoreMoodLayer(golfer) {
  const saved = savedQuats.get(golfer?.root);
  if (!saved) return;
  for (let i = 0; i < saved.length; i++) {
    saved[i][0].quaternion.copy(saved[i][1]);
  }
  saved.length = 0;
}

function mulLocalAxis(bone, saved, axis, rad) {
  if (!bone || Math.abs(rad) < 1e-5) return;
  // Save original once per frame before first mutation.
  let found = false;
  for (let i = 0; i < saved.length; i++) {
    if (saved[i][0] === bone) { found = true; break; }
  }
  if (!found) saved.push([bone, bone.quaternion.clone()]);
  _qTmp.setFromAxisAngle(axis, rad);
  bone.quaternion.multiply(_qTmp);
}

/** Apply live subtle mood face overlay, aim glance, and wind braid flutter after mixer.update(). */
export function applyMoodLayer(golfer, moodCtrl, dt = 0.016, { wind = [0, 0], allowFace = true, allowGlance = true } = {}) {
  if (!golfer?.root || !moodCtrl?.state) return;
  const st = moodCtrl.state;
  const bones = getBones(golfer);
  let saved = savedQuats.get(golfer.root);
  if (!saved) { saved = []; savedQuats.set(golfer.root, saved); }
  saved.length = 0;

  const clipName = golfer.current || '';
  const clip = golfer.clips?.get(clipName);
  const inReaction = REACTION_CLIPS.has(clipName);
  const inSwing = Boolean(clip?.impact != null);

  // Smoothly blend mood facial target weights.
  const target = MOOD_FACE[st.mood] || MOOD_FACE.composed;
  const kBlend = 1 - Math.exp(-4.5 * Math.max(0, dt));
  for (const key of Object.keys(st._blend)) {
    st._blend[key] += (target[key] - st._blend[key]) * kBlend;
  }

  // Subtle face overlay: active during Idle/Address/Walk, eased out during authored reactions & impact.
  const faceGain = allowFace && !inReaction ? (inSwing ? 0.25 : 1.0) : 0.0;
  if (faceGain > 0.01 && bones.Jaw) {
    const f = st._blend;
    // In glTF bone local space for face bones (tail along -Y/+Z in Blender -> +Y local bone axis):
    // X is lateral right/left, Z is dorsal/up relative to the skull-to-landmark bone ray.
    mulLocalAxis(bones.Jaw, saved, _axisX, f.jaw * DEG * faceGain);
    mulLocalAxis(bones.LipUp, saved, _axisX, (-2.0 * f.smile + 0.6 * f.frown) * DEG * faceGain);
    mulLocalAxis(bones.LipLo, saved, _axisX, (0.8 * f.smile - 1.2 * f.frown) * DEG * faceGain);
    for (const [side, sgn] of [['L', 1], ['R', -1]]) {
      mulLocalAxis(bones[`Mouth_${side}`], saved, _axisX, (-2.6 * f.smile + 2.0 * f.frown) * DEG * faceGain);
      mulLocalAxis(bones[`Mouth_${side}`], saved, _axisZ, sgn * (1.8 * f.smile - 0.5 * f.frown) * DEG * faceGain);
      mulLocalAxis(bones[`Cheek_${side}`], saved, _axisX, (-2.2 * f.cheek) * DEG * faceGain);
      mulLocalAxis(bones[`BrowIn_${side}`], saved, _axisX, (-2.4 * f.browIn) * DEG * faceGain);
      mulLocalAxis(bones[`BrowOut_${side}`], saved, _axisX, (-2.0 * f.browOut) * DEG * faceGain);
      mulLocalAxis(bones[`LidLow_${side}`], saved, _axisX, (-7.0 * Math.max(f.squint, f.smile * 0.6)) * DEG * faceGain);
    }
  }

  // Live aim target glance + subtle tour pre-shot club waggle while at address.
  st.glanceGoal *= Math.exp(-1.5 * Math.max(0, dt));
  st.glanceYaw += (st.glanceGoal - st.glanceYaw) * (1 - Math.exp(-8.0 * Math.max(0, dt)));
  st.wagglePhase = (st.wagglePhase || 0) + Math.max(0, dt);
  if (allowGlance && clipName.startsWith('Address')) {
    if (Math.abs(st.glanceYaw) > 0.002) {
      mulLocalAxis(bones.Neck, saved, _axisY, st.glanceYaw * 0.35);
      mulLocalAxis(bones.Head, saved, _axisY, st.glanceYaw * 0.65);
      mulLocalAxis(bones.Eye_L, saved, _axisY, st.glanceYaw * 0.45);
      mulLocalAxis(bones.Eye_R, saved, _axisY, st.glanceYaw * 0.45);
    }
    // Gentle two-beat wrist waggle pulse every ~4.2 s while lining up (never during putts)
    if (clipName !== 'AddressPutter' && !golfer.paused) {
      const cycle = st.wagglePhase % 4.4;
      if (cycle < 0.85) {
        const env = Math.sin((cycle / 0.85) * Math.PI);
        const waggle = Math.sin(cycle * Math.PI * 4.7) * env * 2.6 * DEG;
        mulLocalAxis(bones.Hand_R, saved, _axisZ, waggle);
        mulLocalAxis(bones.Hand_L, saved, _axisZ, waggle * 0.75);
      }
    }
  }

  // Live wind-driven braid flutter (projected into golfer's local orientation; supports {x,z} or [x,z]).
  if (bones.Braid3) {
    const wx = Number(Array.isArray(wind) ? wind[0] : wind?.x) || 0;
    const wz = Number(Array.isArray(wind) ? wind[1] : wind?.z) || 0;
    const speed = Math.hypot(wx, wz);
    const eff = clamp(speed, 0.8, 14);
    st.windPhase += dt * (2.2 + eff * 0.32);
    const yaw = golfer.root.rotation.y || 0;
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    // Transform world wind into golfer local X (lateral) and Z (forward).
    const lx = wx * cosY - wz * sinY;
    const lz = wx * sinY + wz * cosY;
    const scale = clamp(eff / 12, 0.06, 0.85);
    const braidNames = ['Braid3', 'Braid4', 'Braid5', 'Braid6'];
    for (let i = 0; i < braidNames.length; i++) {
      const b = bones[braidNames[i]];
      if (!b) continue;
      const share = (i + 1) / braidNames.length;
      const gust = Math.sin(st.windPhase - i * 0.7) * 0.60 + Math.sin(st.windPhase * 1.73 - i * 0.45) * 0.28;
      const swayZ = ((lx / (eff + 1)) * 0.95 * scale + gust * 0.75 * scale) * share * DEG;
      const swayX = ((lz / (eff + 1)) * 0.55 * scale + gust * 0.45 * scale) * share * DEG;
      mulLocalAxis(b, saved, _axisZ, swayZ);
      mulLocalAxis(b, saved, _axisX, swayX);
    }
  }
}
