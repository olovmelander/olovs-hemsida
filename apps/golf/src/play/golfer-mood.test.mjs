import { describe, it, expect } from 'vitest';
import * as THREE from 'three/webgpu';
import {
  createGolferMood, swingClipFor, selectHoleReaction, selectShotReaction,
  applyMoodLayer, restoreMoodLayer,
} from './golfer-mood.mjs';

function mockGolfer(clipNames = []) {
  const root = new THREE.Group();
  const names = ['Neck', 'Head', 'Eye_L', 'Eye_R', 'Jaw', 'LipUp', 'LipLo', 'Mouth_L', 'Mouth_R',
    'Cheek_L', 'Cheek_R', 'BrowIn_L', 'BrowIn_R', 'BrowOut_L', 'BrowOut_R', 'LidLow_L', 'LidLow_R',
    'Braid2', 'Braid3', 'Braid4'];
  for (const name of names) {
    const b = new THREE.Bone(); b.name = name; root.add(b);
  }
  return {
    root,
    current: 'Idle',
    clips: new Map(clipNames.map(n => [n, { name: n }])),
  };
}

describe('golfer-mood', () => {
  it('resolves SwingPunch and SwingFlop when present and falls back cleanly for v1 golfers', () => {
    const v4 = mockGolfer(['SwingIron', 'ChipWedge', 'SwingPunch', 'SwingFlop']);
    const v1 = mockGolfer(['SwingIron', 'ChipWedge']);
    expect(swingClipFor(v4, 'Iron', 'punch')).toBe('SwingPunch');
    expect(swingClipFor(v4, 'Wedge', 'flop')).toBe('SwingFlop');
    expect(swingClipFor(v4, 'Iron', 'full')).toBe('SwingIron');
    expect(swingClipFor(v1, 'Iron', 'punch')).toBe('SwingIron');
    expect(swingClipFor(v1, 'Wedge', 'flop')).toBe('ChipWedge');
  });

  it('selects nuanced hole reactions including eagle, birdie, tough par save, par, and double+', () => {
    const v4 = mockGolfer(['Celebrate', 'ReactBigCelebrate', 'FistPump', 'ReactRelieved', 'Disappointed']);
    const v1 = mockGolfer(['Celebrate', 'FistPump', 'Disappointed']);
    expect(selectHoleReaction(v4, { strokes: 2, par: 4 })).toBe('ReactBigCelebrate');
    expect(selectHoleReaction(v1, { strokes: 2, par: 4 })).toBe('Celebrate');
    expect(selectHoleReaction(v4, { strokes: 3, par: 4 })).toBe('Celebrate');
    expect(selectHoleReaction(v4, { strokes: 4, par: 4, hadHazard: true })).toBe('ReactRelieved');
    expect(selectHoleReaction(v1, { strokes: 4, par: 4, hadHazard: true })).toBe('FistPump');
    expect(selectHoleReaction(v4, { strokes: 4, par: 4, hadHazard: false })).toBe('FistPump');
    expect(selectHoleReaction(v4, { strokes: 5, par: 4 })).toBeNull();
    expect(selectHoleReaction(v4, { strokes: 6, par: 4 })).toBe('Disappointed');
    expect(selectHoleReaction(v4, { strokes: 4, par: 4, picked: true })).toBe('Disappointed');
  });

  it('selects contextual mid-hole shot reactions (club twirl, frustration, stiff approach, bunker save)', () => {
    const v4 = mockGolfer(['ClubTwirl', 'ReactFrustrated', 'ReactRelieved', 'FistPump', 'Disappointed']);
    expect(selectShotReaction(v4, { outcome: 'water' })).toBe('ReactFrustrated');
    expect(selectShotReaction(v4, { outcome: 'out' })).toBe('ReactFrustrated');
    expect(selectShotReaction(v4, { plugged: true })).toBe('ReactFrustrated');
    expect(selectShotReaction(v4, { distFrom: 95, surface: 'green', toPinAfter: 1.9 })).toBe('FistPump');
    expect(selectShotReaction(v4, { distFrom: 22, fromLie: 'sand', surface: 'green', toPinAfter: 4.0 })).toBe('ReactRelieved');
    expect(selectShotReaction(v4, { distFrom: 185, pure: 0.92, surface: 'fairway', toPinAfter: 80 })).toBe('ClubTwirl');
    expect(selectShotReaction(v4, { distFrom: 140, pure: 0.65, surface: 'rough', toPinAfter: 45 })).toBeNull();
  });

  it('tracks live mood state across shots and holes and restores bones cleanly before mixer update', () => {
    const mood = createGolferMood();
    expect(mood.mood).toBe('composed');
    mood.recordShot({ outcome: 'water' });
    expect(mood.mood).toBe('frustrated');
    expect(mood.state.hadHazardOnHole).toBe(true);
    mood.recordHole({ strokes: 4, par: 4 });
    expect(mood.mood).toBe('relieved');

    const golfer = mockGolfer(['Idle', 'AddressIron']);
    golfer.current = 'AddressIron';
    mood.setMood('elated', true);
    mood.nudgeGlance(0.25);
    const beforeHead = golfer.root.getObjectByName('Head').quaternion.clone();
    const beforeMouth = golfer.root.getObjectByName('Mouth_L').quaternion.clone();
    const beforeBraid = golfer.root.getObjectByName('Braid3').quaternion.clone();

    applyMoodLayer(golfer, mood, 0.25, { wind: { x: 5, z: 2 } });
    expect(golfer.root.getObjectByName('Head').quaternion.angleTo(beforeHead)).toBeGreaterThan(0.01);
    expect(golfer.root.getObjectByName('Mouth_L').quaternion.angleTo(beforeMouth)).toBeGreaterThan(0.005);
    expect(golfer.root.getObjectByName('Braid3').quaternion.angleTo(beforeBraid)).toBeGreaterThan(0.001);

    restoreMoodLayer(golfer);
    expect(golfer.root.getObjectByName('Head').quaternion.angleTo(beforeHead)).toBeLessThan(1e-6);
    expect(golfer.root.getObjectByName('Mouth_L').quaternion.angleTo(beforeMouth)).toBeLessThan(1e-6);
    expect(golfer.root.getObjectByName('Braid3').quaternion.angleTo(beforeBraid)).toBeLessThan(1e-6);
  });
});
