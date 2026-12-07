import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import {
  GREEN_BEADS, beadColour, beadEnvelope, beadPresence, beadSize, createGreenBeads, greenBead, greenBeadsLook, viewSpanPerMetre,
} from './green-beads.mjs';

const bead = (slope = 0.03, cell = 1) => greenBead({ cx: 10, cz: 20, cy: 31.2, slope, dirX: 0.6, dirZ: 0.8, cell, color: [0.2, 0.9, 0.5] });
const GREEN_VIEW = viewSpanPerMetre(new THREE.PerspectiveCamera(48, 16 / 9, 1, 1000));

describe('the green grid beads', () => {
  it('keeps each mode\'s old bead behind ?greengrid=before', () => {
    expect(greenBeadsLook('')).toBe(GREEN_BEADS);
    expect(greenBeadsLook('?bana=x&greengrid=before').radius).toBe(0.062);
    expect(greenBeadsLook('?greengrid=before', 0.046, 0.9)).toEqual({ radius: 0.046, opacity: 0.9 });
    const old = bead(0.04), base = old.baseScale, d = 2 * 0.062 * base;
    const [across, tall, along] = beadSize(old, { radius: 0.062 });
    expect(across).toBeCloseTo(d * 0.72, 9);
    expect(tall).toBeCloseTo(d * 0.38, 9);
    expect(along).toBeCloseTo(d * (1.8 + 0.04 * 14), 9);
    expect(beadColour([0.2, 0.9, 0.5], { radius: 0.062 })).toEqual([0.2, 0.9, 0.5]);
  });

  it('runs downhill from a cell as before: its heading, pace, phase and reach', () => {
    const b = bead(0.03, 0.9);
    expect(b.angle).toBeCloseTo(Math.atan2(0.6, 0.8), 12);
    expect(b.speed).toBeCloseTo(0.35 + 0.03 * 14, 12);
    expect(b.phase).toBeGreaterThanOrEqual(0);
    expect(b.phase).toBeLessThan(1);
    expect(b.travelDist).toBeCloseTo(0.9 * 1.15, 12);
  });

  it('stays its close-up size up close and a readable share of the view from the green view', () => {
    const b = bead(0.03);
    expect(beadSize(b)[0]).toBeCloseTo(GREEN_BEADS.width * b.baseScale, 12);
    // the green view stands some 33 m off: the old bead was 9 cm there, 2-3 px of a 1080-row view
    const span = GREEN_VIEW * 33;
    const [across, , along] = beadSize(b, GREEN_BEADS, span);
    expect(across / span * 1080).toBeGreaterThanOrEqual(4.5);
    expect(along / span * 1080).toBeGreaterThanOrEqual(15);
    expect(across).toBeGreaterThan(beadSize(b, { radius: 0.062 })[0] * 1.4);
    // a dash, never a grain: three or more times as long as it is wide
    expect(along / across).toBeGreaterThanOrEqual(3);
  });

  it('never outgrows its cell, however far the eye', () => {
    for (const cell of [0.8, 1]) {
      const [across, tall, along] = beadSize(bead(0.08, cell), GREEN_BEADS, GREEN_VIEW * 400);
      expect(across).toBeCloseTo(GREEN_BEADS.maxWidth * cell, 12);
      expect(along).toBeCloseTo(GREEN_BEADS.maxLength * cell, 12);
      expect(tall).toBeCloseTo(across * GREEN_BEADS.tall, 12);
    }
  });

  it('stretches with the slope until its cell stops it', () => {
    const span = GREEN_VIEW * 12;
    const lengths = [0.005, 0.02, 0.04].map(slope => beadSize(bead(slope), GREEN_BEADS, span)[2]);
    expect(lengths[1]).toBeGreaterThan(lengths[0]);
    expect(lengths[2]).toBeGreaterThan(lengths[1]);
  });

  it('holds its full size over most of its run, where the old bead was full only at its middle', () => {
    expect(beadEnvelope(0)).toBe(0);
    expect(beadEnvelope(1)).toBe(0);
    for (const u of [0.2, 0.35, 0.5, 0.65, 0.8]) expect(beadEnvelope(u)).toBeCloseTo(1, 12);
    const mean = look => Array.from({ length: 200 }, (_, i) => beadEnvelope((i + 0.5) / 200, look)).reduce((a, b) => a + b) / 200;
    expect(mean(GREEN_BEADS)).toBeGreaterThan(0.75);
    expect(mean({ radius: 0.062 })).toBeLessThan(0.6);
  });

  it("keeps its slope's colour, as the legend shows it", () => {
    expect(beadColour([0.2, 0.9, 0.5])).toEqual([0.2, 0.9, 0.5]);
    const [r] = beadColour([0.2, 0.9, 0.5], { ...GREEN_BEADS, lighten: 0.5 });
    expect(r).toBeCloseTo(0.6, 12);
  });

  it('is quieter near level ground, so the breaks stand out', () => {
    expect(beadPresence(0.002)).toBeCloseTo(GREEN_BEADS.quiet[2], 12);
    expect(beadPresence(0.02)).toBe(1);
    expect(beadPresence(0.01)).toBeGreaterThan(beadPresence(0.006));
    expect(beadPresence(0.002, { radius: 0.062 })).toBe(1);
    const span = GREEN_VIEW * 33;
    const flat = beadSize(bead(0.004), GREEN_BEADS, span), steep = beadSize(bead(0.03), GREEN_BEADS, span);
    expect(flat[0]).toBeLessThan(steep[0] * 0.7);
    expect(flat[2]).toBeLessThan(steep[2] * 0.7);
  });

  it('reads the view from a perspective camera only, zoom included', () => {
    const camera = new THREE.PerspectiveCamera(48, 1, 1, 100);
    expect(viewSpanPerMetre(camera)).toBeCloseTo(2 * Math.tan(24 * Math.PI / 180), 12);
    camera.zoom = 2;
    expect(viewSpanPerMetre(camera)).toBeCloseTo(Math.tan(24 * Math.PI / 180), 12);
    expect(viewSpanPerMetre(new THREE.OrthographicCamera())).toBe(0);
    expect(viewSpanPerMetre(null)).toBe(0);
  });

  it('pulls the beads toward the eye on every backend, as three wants an offset given', () => {
    for (const depthSign of [1, -1]) {
      const beads = createGreenBeads([bead()], { depthSign });
      expect(beads.mesh.material.polygonOffsetFactor).toBeLessThan(0);
      expect(beads.mesh.material.polygonOffsetUnits).toBeLessThan(0);
      beads.dispose();
    }
    // the bead before 7 December kept the depth buffer's sign: into the ground under reversed depth
    const before = createGreenBeads([bead()], { depthSign: 1, look: { radius: 0.062, opacity: 0.94 } });
    expect(before.mesh.material.polygonOffsetFactor).toBe(7);
    before.dispose();
  });

  it('lays each bead along the slope, nose down the fall line, at the size the view asks for', () => {
    const b = bead(0.05);
    const beads = createGreenBeads([b]);
    const camera = new THREE.PerspectiveCamera(48, 1, 1, 1000);
    camera.position.set(10, 60, 60);
    camera.updateMatrixWorld();
    beads.update(0, true, camera);
    const matrix = new THREE.Matrix4();
    beads.mesh.getMatrixAt(0, matrix);
    const position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
    matrix.decompose(position, rotation, scale);
    expect(position.x).toBeCloseTo(10, 9);
    expect(position.z).toBeCloseTo(20, 9);
    // it rests on the ground, its foot where the grid's lines are, never sunk into it
    expect(position.y - scale.y / 2).toBeCloseTo(b.cy + GREEN_BEADS.foot, 5);
    const nose = new THREE.Vector3(0, 0, 1).applyQuaternion(rotation);
    expect(nose.x / nose.z).toBeCloseTo(0.6 / 0.8, 6);
    expect(nose.y).toBeCloseTo(-Math.sin(Math.atan(0.05)), 6);
    const span = viewSpanPerMetre(camera) * new THREE.Vector3(10, b.cy, 20).distanceTo(camera.position);
    expect(scale.x).toBeCloseTo(beadSize(b, GREEN_BEADS, span)[0] * 0.85, 6);
    beads.dispose();
  });
});
