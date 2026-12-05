/* Simulator-owned 3D visual FX: physical golf tee peg (with pop/tumble on drive),
   divot & turf spray, bunker sand plumes, water splash droplets & concentric rings,
   tree foliage bursts, green pitch marks, pure-strike compression puff and cup sparkles.
   All meshes live purely in the play runtime and never touch course data. */
import * as THREE from 'three/webgpu';

const MAX_PARTICLES = 240;
const MAX_RINGS = 6;
const MAX_MARKS = 8;

const COLOR_TURF = new THREE.Color('#476b33');
const COLOR_DIRT = new THREE.Color('#4a3724');
const COLOR_SAND = new THREE.Color('#e2cea0');
const COLOR_SAND_DARK = new THREE.Color('#c8b07d');
const COLOR_WATER = new THREE.Color('#e8f7ff');
const COLOR_LEAF = new THREE.Color('#3b6e35');
const COLOR_PINE = new THREE.Color('#274d2c');
const COLOR_GOLD = new THREE.Color('#ffe082');
const COLOR_PUFF = new THREE.Color('#fff9ea');

export function createPlayFx({ scene, heightAt }) {
  // 1) Physical Golf Tee Peg (wood shaft + cup top sitting right under the ball)
  const teeGroup = new THREE.Group();
  const teeMat = new THREE.MeshStandardNodeMaterial({ color: '#f3ecd8', roughness: 0.55, metalness: 0.02 });
  const teeShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0014, 0.046, 8), teeMat);
  teeShaft.position.y = 0.023;
  const teeCup = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0028, 0.007, 10), teeMat);
  teeCup.position.y = 0.047;
  teeGroup.add(teeShaft, teeCup);
  teeGroup.visible = false;
  scene.add(teeGroup);
  const teeState = { flying: false, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, age: 0 };

  // 2) Unified Instanced Burst Particles (single draw call, zero GC per frame)
  const partGeo = new THREE.DodecahedronGeometry(0.018, 0);
  const partMat = new THREE.MeshStandardNodeMaterial({ color: '#ffffff', roughness: 0.82, metalness: 0.0 });
  const partMesh = new THREE.InstancedMesh(partGeo, partMat, MAX_PARTICLES);
  partMesh.count = MAX_PARTICLES;
  partMesh.frustumCulled = false;
  partMesh.renderOrder = 2;
  const particles = Array.from({ length: MAX_PARTICLES }, () => ({
    alive: false, age: 0, life: 1, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0,
    gravity: 9.8, drag: 1.4, size: 1, spin: 0, flutter: 0,
  }));
  const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < MAX_PARTICLES; i++) {
    partMesh.setMatrixAt(i, zeroMat);
    partMesh.setColorAt(i, COLOR_TURF);
  }
  partMesh.instanceMatrix.needsUpdate = true;
  if (partMesh.instanceColor) partMesh.instanceColor.needsUpdate = true;
  scene.add(partMesh);
  let partCursor = 0;

  function spawnParticle(cfg) {
    const idx = partCursor;
    partCursor = (partCursor + 1) % MAX_PARTICLES;
    const p = particles[idx];
    p.alive = true;
    p.age = 0;
    p.life = cfg.life ?? 0.65;
    p.x = cfg.x; p.y = cfg.y; p.z = cfg.z;
    p.vx = cfg.vx; p.vy = cfg.vy; p.vz = cfg.vz;
    p.gravity = cfg.gravity ?? 9.8;
    p.drag = cfg.drag ?? 1.5;
    p.size = cfg.size ?? 1.0;
    p.spin = (Math.random() - 0.5) * 14;
    p.flutter = cfg.flutter ?? 0;
    partMesh.setColorAt(idx, cfg.color || COLOR_TURF);
    if (partMesh.instanceColor) partMesh.instanceColor.needsUpdate = true;
  }

  // 3) Expanding Water Ripple Rings
  const ringGeo = new THREE.RingGeometry(0.76, 1.0, 36);
  ringGeo.rotateX(-Math.PI / 2);
  const rings = Array.from({ length: MAX_RINGS }, () => {
    const mat = new THREE.MeshBasicNodeMaterial({
      color: '#e6f6ff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
    return { mesh, mat, alive: false, age: 0, life: 1.2, maxR: 2.2 };
  });
  let ringCursor = 0;

  // 4) Ground Marks (divot scuffs & green pitch marks — cleared on next hole/reset)
  const markGeo = new THREE.CircleGeometry(1, 18);
  markGeo.rotateX(-Math.PI / 2);
  const marks = Array.from({ length: MAX_MARKS }, () => {
    const mat = new THREE.MeshBasicNodeMaterial({
      color: '#342718', transparent: true, opacity: 0, depthWrite: false,
    });
    const mesh = new THREE.Mesh(markGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 1;
    scene.add(mesh);
    return { mesh, mat };
  });
  let markCursor = 0;

  function placeMark(x, z, { rx = 0.06, rz = 0.14, yaw = 0, color = '#342718', opacity = 0.55 } = {}) {
    const slot = marks[markCursor];
    markCursor = (markCursor + 1) % MAX_MARKS;
    slot.mesh.position.set(x, heightAt(x, z) + 0.012, z);
    slot.mesh.rotation.y = yaw;
    slot.mesh.scale.set(rx, 1, rz);
    slot.mat.color.set(color);
    slot.mat.opacity = opacity;
    slot.mesh.visible = true;
  }

  // 5) Pure-Strike Impact Compression Puff
  const puffMat = new THREE.MeshBasicNodeMaterial({
    color: '#fff8e2', transparent: true, opacity: 0, depthWrite: false,
  });
  const puffMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), puffMat);
  puffMesh.visible = false;
  puffMesh.renderOrder = 3;
  scene.add(puffMesh);
  const puff = { alive: false, age: 0, life: 0.17 };

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _e = new THREE.Euler();

  return {
    /** Place the physical tee peg directly beneath a teed ball. */
    showTee(x, yGround, z, teeHeight = 0.025) {
      teeState.flying = false;
      teeGroup.position.set(x, yGround - (0.047 - teeHeight), z);
      teeGroup.rotation.set(0, 0, 0);
      teeGroup.visible = true;
    },
    hideTee() {
      teeState.flying = false;
      teeGroup.visible = false;
    },
    /** Pop and spin the wooden tee peg forward when the driver/iron strikes. */
    launchTee(yaw, power = 1) {
      if (!teeGroup.visible) return;
      const spd = (1.6 + 2.4 * Math.min(1, power)) * (0.85 + Math.random() * 0.35);
      const spread = (Math.random() - 0.5) * 0.55;
      teeState.flying = true;
      teeState.age = 0;
      teeState.vx = Math.sin(yaw + spread) * spd;
      teeState.vz = Math.cos(yaw + spread) * spd;
      teeState.vy = 2.0 + Math.random() * 1.4;
      teeState.rx = (Math.random() > 0.5 ? 1 : -1) * (12 + Math.random() * 10);
      teeState.rz = (Math.random() - 0.5) * 14;
    },
    /** Turf divot & grass blade spray along the swing path + divot scuff on the ground. */
    divotBurst(pos, yaw, surface = 'fairway', power = 1) {
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const rx = fz, rz = -fx;
      const count = surface === 'rough' || surface === 'forest' ? 28 : 20;
      const pwr = Math.max(0.35, Math.min(1.1, power));
      for (let i = 0; i < count; i++) {
        const fwd = (1.6 + Math.random() * 4.4) * pwr;
        const side = (Math.random() - 0.5) * 1.6 * pwr;
        const up = (1.2 + Math.random() * 2.8) * pwr;
        const isDirt = i % 3 === 0;
        spawnParticle({
          x: pos[0] + fx * (Math.random() * 0.08) + rx * (Math.random() - 0.5) * 0.08,
          y: pos[1] + 0.02,
          z: pos[2] + fz * (Math.random() * 0.08) + rz * (Math.random() - 0.5) * 0.08,
          vx: fx * fwd + rx * side,
          vy: up,
          vz: fz * fwd + rz * side,
          gravity: 9.8,
          drag: isDirt ? 0.9 : 2.6,
          size: isDirt ? (0.7 + Math.random() * 0.85) : (0.55 + Math.random() * 0.7),
          life: 0.45 + Math.random() * 0.42,
          color: isDirt ? COLOR_DIRT : COLOR_TURF,
          flutter: isDirt ? 0 : 1.4,
        });
      }
      if (surface === 'fairway' || surface === 'rough' || surface === 'fringe') {
        placeMark(pos[0] + fx * 0.08, pos[2] + fz * 0.08, { rx: 0.055, rz: 0.145, yaw, color: '#392919', opacity: 0.56 });
      }
    },
    /** Rich bunker sand explosion plume on bunker strokes and high-energy bunker landings. */
    sandBurst(pos, yaw = 0, power = 1, { landing = false, plugged = false } = {}) {
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const count = plugged ? 42 : landing ? 28 : 38;
      const pwr = Math.max(0.35, Math.min(1.2, power));
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const rad = (landing ? 1.4 : 0.9) * Math.random() * pwr;
        const fwd = landing ? 0 : (1.5 + Math.random() * 3.8) * pwr;
        spawnParticle({
          x: pos[0] + Math.cos(ang) * 0.06,
          y: pos[1] + 0.025,
          z: pos[2] + Math.sin(ang) * 0.06,
          vx: fx * fwd + Math.cos(ang) * rad,
          vy: (1.4 + Math.random() * (plugged ? 3.8 : 3.0)) * pwr,
          vz: fz * fwd + Math.sin(ang) * rad,
          gravity: 8.6,
          drag: 2.2,
          size: 0.65 + Math.random() * 1.15,
          life: 0.55 + Math.random() * 0.48,
          color: i % 4 === 0 ? COLOR_SAND_DARK : COLOR_SAND,
        });
      }
      placeMark(pos[0], pos[2], { rx: plugged ? 0.12 : 0.15, rz: plugged ? 0.12 : 0.18, yaw, color: '#b89f6e', opacity: 0.45 });
    },
    /** Upward water droplet spray + 2 concentric expanding water ripple rings. */
    waterSplash(pos, speed = 10) {
      const pwr = Math.max(0.4, Math.min(1.3, speed / 14));
      for (let i = 0; i < 36; i++) {
        const ang = Math.random() * Math.PI * 2;
        const rad = (0.6 + Math.random() * 2.2) * pwr;
        spawnParticle({
          x: pos[0], y: pos[1] + 0.03, z: pos[2],
          vx: Math.cos(ang) * rad,
          vy: (2.2 + Math.random() * 4.4) * pwr,
          vz: Math.sin(ang) * rad,
          gravity: 11.2,
          drag: 1.2,
          size: 0.5 + Math.random() * 0.95,
          life: 0.48 + Math.random() * 0.42,
          color: COLOR_WATER,
        });
      }
      for (let k = 0; k < 2; k++) {
        const r = rings[ringCursor];
        ringCursor = (ringCursor + 1) % MAX_RINGS;
        r.alive = true;
        r.age = -k * 0.14;
        r.life = 1.25 + k * 0.25;
        r.maxR = (1.7 + k * 0.85) * pwr;
        r.mesh.position.set(pos[0], pos[1] + 0.035, pos[2]);
        r.mesh.scale.setScalar(0.15);
        r.mat.opacity = 0;
        r.mesh.visible = true;
      }
    },
    /** Fluttering foliage burst when clipping tree crowns or trunks. */
    leafBurst(pos) {
      for (let i = 0; i < 22; i++) {
        const ang = Math.random() * Math.PI * 2;
        const rad = 0.5 + Math.random() * 1.9;
        spawnParticle({
          x: pos[0] + (Math.random() - 0.5) * 0.25,
          y: pos[1] + (Math.random() - 0.5) * 0.25,
          z: pos[2] + (Math.random() - 0.5) * 0.25,
          vx: Math.cos(ang) * rad,
          vy: 0.4 + Math.random() * 1.4,
          vz: Math.sin(ang) * rad,
          gravity: 2.2,
          drag: 3.4,
          size: 0.75 + Math.random() * 0.85,
          life: 0.9 + Math.random() * 0.7,
          color: i % 2 === 0 ? COLOR_LEAF : COLOR_PINE,
          flutter: 3.2,
        });
      }
    },
    /** Subtle ball-mark depression where an approach shot lands firmly on the green. */
    pitchMark(pos, speed = 8) {
      if (speed < 4.5) return;
      placeMark(pos[0], pos[2], { rx: 0.048, rz: 0.048, color: '#244a1f', opacity: 0.48 });
      for (let i = 0; i < 8; i++) {
        const ang = Math.random() * Math.PI * 2;
        spawnParticle({
          x: pos[0], y: pos[1] + 0.02, z: pos[2],
          vx: Math.cos(ang) * 0.7, vy: 0.9 + Math.random() * 0.8, vz: Math.sin(ang) * 0.7,
          gravity: 9.8, drag: 2.0, size: 0.45, life: 0.35, color: COLOR_TURF,
        });
      }
    },
    /** Crisp compression puff at clubface on pure strikes. */
    impactFlash(pos, pure = 0.9) {
      if (pure < 0.78) return;
      puff.alive = true;
      puff.age = 0;
      puff.life = 0.16;
      puffMesh.position.set(pos[0], pos[1] + 0.02, pos[2]);
      puffMesh.scale.setScalar(0.5);
      puffMat.opacity = 0.45;
      puffMesh.visible = true;
      for (let i = 0; i < 8; i++) {
        const ang = Math.random() * Math.PI * 2;
        spawnParticle({
          x: pos[0], y: pos[1] + 0.02, z: pos[2],
          vx: Math.cos(ang) * 1.3, vy: 0.6 + Math.random() * 1.1, vz: Math.sin(ang) * 1.3,
          gravity: 3.5, drag: 4.0, size: 0.4, life: 0.24, color: COLOR_PUFF,
        });
      }
    },
    /** Tasteful golden shimmer around the cup when holing a birdie, eagle or HIO. */
    cupSparkle(pos, big = false) {
      const count = big ? 34 : 18;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + Math.random() * 0.25;
        const rad = 0.35 + Math.random() * (big ? 1.5 : 0.9);
        spawnParticle({
          x: pos[0], y: pos[1] + 0.05, z: pos[2],
          vx: Math.cos(ang) * rad,
          vy: (big ? 2.4 : 1.5) + Math.random() * 1.8,
          vz: Math.sin(ang) * rad,
          gravity: 4.5,
          drag: 2.4,
          size: big ? 0.8 : 0.55,
          life: 0.7 + Math.random() * 0.5,
          color: i % 3 === 0 ? COLOR_PUFF : COLOR_GOLD,
        });
      }
    },
    /** Clear lingering divots / pitch marks when starting a new hole. */
    clearMarks() {
      for (const m of marks) { m.mesh.visible = false; m.mat.opacity = 0; }
    },
    update(dt) {
      if (!(dt > 0)) return;
      const step = Math.min(0.05, dt);
      // Flying tee peg physics
      if (teeState.flying) {
        teeState.age += step;
        teeState.vy -= 9.8 * step;
        teeGroup.position.x += teeState.vx * step;
        teeGroup.position.y += teeState.vy * step;
        teeGroup.position.z += teeState.vz * step;
        teeGroup.rotation.x += teeState.rx * step;
        teeGroup.rotation.z += teeState.rz * step;
        const g = heightAt(teeGroup.position.x, teeGroup.position.z);
        if (teeGroup.position.y < g + 0.008) {
          teeGroup.position.y = g + 0.008;
          teeState.vy = Math.abs(teeState.vy) * 0.32;
          teeState.vx *= 0.45;
          teeState.vz *= 0.45;
          teeState.rx *= 0.4;
          teeState.rz *= 0.4;
          if (teeState.vy < 0.22) teeState.flying = false;
        }
        if (teeState.age > 2.4) teeState.flying = false;
      }
      // Particles
      let dirty = false;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = particles[i];
        if (!p.alive) continue;
        dirty = true;
        p.age += step;
        if (p.age >= p.life) {
          p.alive = false;
          partMesh.setMatrixAt(i, zeroMat);
          continue;
        }
        const damp = Math.exp(-p.drag * step);
        p.vx *= damp; p.vz *= damp;
        p.vy = (p.vy - p.gravity * step) * (p.flutter ? Math.exp(-1.5 * step) : 1);
        if (p.flutter) {
          p.vx += Math.sin(p.age * 9 + i) * p.flutter * step;
          p.vz += Math.cos(p.age * 7 + i) * p.flutter * step;
        }
        p.x += p.vx * step; p.y += p.vy * step; p.z += p.vz * step;
        const g = heightAt(p.x, p.z);
        if (p.y < g + 0.01) { p.y = g + 0.01; p.vy *= -0.18; p.vx *= 0.5; p.vz *= 0.5; }
        const fade = 1 - (p.age / p.life) ** 1.6;
        const sc = p.size * Math.max(0.01, fade);
        _p.set(p.x, p.y, p.z);
        _e.set(p.age * p.spin, p.age * p.spin * 0.7, 0);
        _q.setFromEuler(_e);
        _s.set(sc, sc * 0.7, sc);
        partMesh.setMatrixAt(i, _m.compose(_p, _q, _s));
      }
      if (dirty) partMesh.instanceMatrix.needsUpdate = true;
      // Expanding water rings
      for (const r of rings) {
        if (!r.alive) continue;
        r.age += step;
        if (r.age < 0) continue;
        if (r.age >= r.life) { r.alive = false; r.mesh.visible = false; continue; }
        const u = r.age / r.life;
        r.mesh.scale.setScalar(0.18 + (r.maxR - 0.18) * Math.sqrt(u));
        r.mat.opacity = 0.72 * (1 - u) * (1 - u);
      }
      // Impact puff
      if (puff.alive) {
        puff.age += step;
        if (puff.age >= puff.life) { puff.alive = false; puffMesh.visible = false; }
        else {
          const u = puff.age / puff.life;
          puffMesh.scale.setScalar(0.45 + u * 2.1);
          puffMat.opacity = 0.42 * (1 - u);
        }
      }
    },
    dispose() {
      scene.remove(teeGroup); teeShaft.geometry.dispose(); teeCup.geometry.dispose(); teeMat.dispose();
      scene.remove(partMesh); partGeo.dispose(); partMat.dispose(); partMesh.dispose?.();
      for (const r of rings) { scene.remove(r.mesh); r.mat.dispose(); }
      ringGeo.dispose();
      for (const m of marks) { scene.remove(m.mesh); m.mat.dispose(); }
      markGeo.dispose();
      scene.remove(puffMesh); puffMesh.geometry.dispose(); puffMat.dispose();
    },
  };
}
