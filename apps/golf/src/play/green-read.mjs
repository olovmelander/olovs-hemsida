/* Tour-grade green reading unified with Detailed 3D (main.js):
   - Subdivided (0.5 m) terrain-conforming 5-stop heatmap wireframe clipped to
     the green's exact ring SDF with smooth perimeter feathering
   - Contour-synchronized luminous directional slope pulses gliding downhill
     in unison along the fall line
   - Broadcast silver/pearl concentric pin proximity rings (1 m, 2 m, 3 m)
     with compass crosshairs on the 1 m ring
   - Reversed-depth-safe polygonOffset matching Detailed 3D (zero z-fighting)

   Reads the exact same `heightAt` the ball rolls on, so grid break and ball
   physics always agree 100%. Cached per hole so toggling on/off is instant. */
import * as THREE from 'three/webgpu';

const SPACING = .9;
const MAX = 1400;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/* Legacy export kept for unit test parity (shot-setup.test.mjs). */
const STOPS = [[0, [.75, .88, 1]], [.01, [.55, .95, .7]], [.022, [1, .86, .35]], [.035, [1, .55, .25]], [.06, [.95, .25, .2]]];
export function slopeColour(slope) {
  const s = Math.max(0, slope);
  for (let i = 1; i < STOPS.length; i++) {
    const [b, cb] = STOPS[i], [a, ca] = STOPS[i - 1];
    if (s <= b) { const t = (s - a) / (b - a); return ca.map((c, k) => c + (cb[k] - c) * t); }
  }
  return STOPS.at(-1)[1];
}

/**
 * Exact Detailed 3D continuous 5-stop Tour heatmap palette:
 * Azure/Cyan (0-1.5%) -> Emerald (1.5-3.5%) -> Golden Amber (3.5-5.5%)
 * -> Tangerine (5.5-8.0%) -> Vivid Crimson (>8.0%).
 */
export function tourSlopeColour(s) {
  if (s < 0.015) {
    const t = clamp(s / 0.015, 0, 1);
    return [0.08 + t * 0.04, 0.68 + t * 0.18, 0.96 - t * 0.12];
  }
  if (s < 0.035) {
    const t = (s - 0.015) / 0.02;
    return [0.12 + t * 0.10, 0.86 + t * 0.06, 0.84 - t * 0.52];
  }
  if (s < 0.055) {
    const t = (s - 0.035) / 0.02;
    return [0.22 + t * 0.74, 0.92 - t * 0.10, 0.32 - t * 0.18];
  }
  if (s < 0.080) {
    const t = (s - 0.055) / 0.025;
    return [0.96 + t * 0.02, 0.82 - t * 0.34, 0.14 - t * 0.04];
  }
  const t = clamp((s - 0.080) / 0.03, 0, 1);
  return [0.98, 0.48 - t * 0.30, 0.10 + t * 0.08];
}

/** Signed distance to a closed 2D polygon ring (negative inside, positive outside). */
export function greenRingSD(x, z, ring) {
  let minD2 = Infinity;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    if (((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / (zj - zi) + xi)) inside = !inside;
    const dx = xj - xi, dz = zj - zi;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 1e-12 ? clamp(((x - xi) * dx + (z - zi) * dz) / len2, 0, 1) : 0;
    const px = xi + t * dx, pz = zi + t * dz;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < minD2) minD2 = d2;
  }
  return (inside ? -1 : 1) * Math.sqrt(minD2);
}

/** Pure helper kept for unit tests: points on the green with downhill direction and slope. */
export function greenArrows({ heightAt, isGreen, from, to, margin = 5, spacing = SPACING, limit = MAX }) {
  const minX = Math.min(from[0], to[0]) - margin, maxX = Math.max(from[0], to[0]) + margin;
  const minZ = Math.min(from[1], to[1]) - margin, maxZ = Math.max(from[1], to[1]) + margin;
  const out = [], e = .45;
  for (let z = minZ, row = 0; z <= maxZ && out.length < limit; z += spacing, row++) {
    for (let x = minX + (row % 2) * spacing / 2; x <= maxX && out.length < limit; x += spacing) {
      if (!isGreen(x, z)) continue;
      const gx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e), gz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
      const slope = Math.hypot(gx, gz);
      if (!Number.isFinite(slope) || slope < .002) continue;
      out.push({ x, z, y: heightAt(x, z), dx: -gx / slope, dz: -gz / slope, slope, phase: ((x * 12.9898 + z * 78.233) % 1 + 1) % 1 });
    }
  }
  return out;
}

export function createGreenRead({ scene, heightAt, depthSign = -1 }) {
  let group = null;
  let beadsMesh = null;
  let beadsData = [];
  let cachedKey = null;
  let summary = { count: 0, meanSlope: 0, maxSlope: 0 };
  const dummy = new THREE.Object3D();

  function slopeAt(x, z) {
    const e = 0.45;
    const gx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
    const gz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
    const s = Math.hypot(gx, gz);
    if (!Number.isFinite(s)) return { s: 0, dirX: 0, dirZ: 0 };
    return { s, dirX: s > 1e-4 ? -gx / s : 0, dirZ: s > 1e-4 ? -gz / s : 0 };
  }

  function clearGroup() {
    if (!group) return;
    scene.remove(group);
    group.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material.dispose();
      }
    });
    group = null;
    beadsMesh = null;
    beadsData = [];
    cachedKey = null;
  }

  function build({ from, to, isGreen, ring = null, pin = null, margin = 6.5 }) {
    clearGroup();

    let x0, x1, z0, z1;
    const hasRing = Array.isArray(ring) && ring.length >= 3;
    if (hasRing) {
      x0 = Infinity; x1 = -Infinity; z0 = Infinity; z1 = -Infinity;
      for (const pt of ring) {
        if (pt[0] < x0) x0 = pt[0];
        if (pt[0] > x1) x1 = pt[0];
        if (pt[1] < z0) z0 = pt[1];
        if (pt[1] > z1) z1 = pt[1];
      }
      x0 -= 1.0; x1 += 1.0; z0 -= 1.0; z1 += 1.0;
    } else {
      x0 = Math.min(from[0], to[0]) - margin;
      x1 = Math.max(from[0], to[0]) + margin;
      z0 = Math.min(from[1], to[1]) - margin;
      z1 = Math.max(from[1], to[1]) + margin;
    }

    const width = Math.max(1, x1 - x0);
    const depth = Math.max(1, z1 - z0);
    const CELL = 1.0;
    const nx = Math.min(54, Math.max(8, Math.ceil(width / CELL)));
    const nz = Math.min(54, Math.max(8, Math.ceil(depth / CELL)));
    const dx = width / nx;
    const dz = depth / nz;

    group = new THREE.Group();
    group.renderOrder = 7;

    const linePositions = [];
    const lineColors = [];
    const beadsList = [];

    let totalSlope = 0, maxSlope = 0, slopeCount = 0;

    // 1. High-density terrain-conforming heatmap wireframe (SUB = 2 -> 0.5 m segments)
    const SUB = 2;
    const stepX = dx / SUB;
    const stepZ = dz / SUB;

    const fadeAt = (x, z) => {
      if (hasRing) {
        const sd = greenRingSD(x, z, ring);
        if (sd > 0.40) return 0;
        return clamp((-sd + 0.25) / 0.75, 0, 1);
      }
      return isGreen(x, z) ? 1 : 0;
    };

    // Lines along X
    for (let j = 0; j <= nz; j++) {
      const z = z0 + j * dz;
      for (let i = 0; i < nx * SUB; i++) {
        const ax = x0 + i * stepX, bx = ax + stepX, mx = (ax + bx) * 0.5;
        const fade = fadeAt(mx, z);
        if (fade <= 0.02) continue;
        const sA = slopeAt(ax, z).s, sB = slopeAt(bx, z).s;
        const cA = tourSlopeColour(sA), cB = tourSlopeColour(sB);
        linePositions.push(ax, heightAt(ax, z) + 0.030, z, bx, heightAt(bx, z) + 0.030, z);
        lineColors.push(cA[0] * fade, cA[1] * fade, cA[2] * fade, cB[0] * fade, cB[1] * fade, cB[2] * fade);
      }
    }

    // Lines along Z
    for (let i = 0; i <= nx; i++) {
      const x = x0 + i * dx;
      for (let j = 0; j < nz * SUB; j++) {
        const az = z0 + j * stepZ, bz = az + stepZ, mz = (az + bz) * 0.5;
        const fade = fadeAt(x, mz);
        if (fade <= 0.02) continue;
        const sA = slopeAt(x, az).s, sB = slopeAt(x, bz).s;
        const cA = tourSlopeColour(sA), cB = tourSlopeColour(sB);
        linePositions.push(x, heightAt(x, az) + 0.030, az, x, heightAt(x, bz) + 0.030, bz);
        lineColors.push(cA[0] * fade, cA[1] * fade, cA[2] * fade, cB[0] * fade, cB[1] * fade, cB[2] * fade);
      }
    }

    // 2. Contour-Synchronized Directional Slope Pulses (same wave-phase formula as Detailed 3D)
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const cx = x0 + (i + 0.5) * dx;
        const cz = z0 + (j + 0.5) * dz;
        if (hasRing) {
          if (greenRingSD(cx, cz, ring) > -0.05) continue;
        } else if (!isGreen(cx, cz)) {
          continue;
        }
        const { s, dirX, dirZ } = slopeAt(cx, cz);
        totalSlope += s;
        slopeCount++;
        if (s > maxSlope) maxSlope = s;

        if (s >= 0.003) {
          const curY = heightAt(cx, cz);
          const elevCycle = (curY * 1.35) % 1.0;
          const fallLineCoord = ((cx * dirX + cz * dirZ) * 0.22) % 1.0;
          const wavePhase = ((elevCycle + fallLineCoord) % 1.0 + 1.0) % 1.0;
          beadsList.push({
            cx, cz, cy: curY,
            vx: dirX, vz: dirZ,
            angle: Math.atan2(dirX, dirZ),
            slope: s,
            speed: clamp(s * 14.0 + 0.35, 0.38, 1.6),
            phase: wavePhase,
            travelDist: Math.min(dx, dz) * 1.15,
            baseScale: clamp(0.85 + s * 5.0, 0.80, 1.30),
            color: tourSlopeColour(s),
          });
        }
      }
    }

    if (linePositions.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(lineColors, 3));
      const mat = new THREE.LineBasicNodeMaterial({
        vertexColors: true, transparent: true, opacity: 0.56, depthWrite: false,
      });
      mat.polygonOffset = true;
      mat.polygonOffsetFactor = depthSign * 5;
      mat.polygonOffsetUnits = depthSign * 10;
      group.add(new THREE.LineSegments(geo, mat));
    }

    if (beadsList.length > 0) {
      beadsData = beadsList;
      const bGeo = new THREE.SphereGeometry(0.046, 12, 8);
      const bMat = new THREE.MeshBasicNodeMaterial({
        transparent: true, opacity: 0.9, depthWrite: false,
      });
      bMat.polygonOffset = true;
      bMat.polygonOffsetFactor = depthSign * 7;
      bMat.polygonOffsetUnits = depthSign * 14;
      beadsMesh = new THREE.InstancedMesh(bGeo, bMat, beadsList.length);
      beadsMesh.frustumCulled = false;
      const cObj = new THREE.Color();
      for (let k = 0; k < beadsList.length; k++) {
        cObj.setRGB(...beadsList[k].color);
        beadsMesh.setColorAt(k, cObj);
      }
      if (beadsMesh.instanceColor) beadsMesh.instanceColor.needsUpdate = true;
      group.add(beadsMesh);
    }

    // 3. Broadcast Concentric Pin Proximity Rings (1 m, 2 m, 3 m + 1 m compass crosshairs)
    const pinPt = pin || to;
    if (pinPt && Number.isFinite(pinPt[0]) && Number.isFinite(pinPt[1])) {
      const [px, pz] = pinPt;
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
          pos.push(x1, heightAt(x1, z1) + 0.036, z1, x2, heightAt(x2, z2) + 0.036, z2);
        }
        if (rc.crosshairs) {
          for (let a = 0; a < 4; a++) {
            const ang = (a / 4) * Math.PI * 2;
            const cosA = Math.cos(ang), sinA = Math.sin(ang);
            const t1x = px + cosA * (rc.radius - 0.15), t1z = pz + sinA * (rc.radius - 0.15);
            const t2x = px + cosA * (rc.radius + 0.15), t2z = pz + sinA * (rc.radius + 0.15);
            pos.push(t1x, heightAt(t1x, t1z) + 0.036, t1z, t2x, heightAt(t2x, t2z) + 0.036, t2z);
          }
        }
        const pGeo = new THREE.BufferGeometry();
        pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        const pMat = new THREE.LineBasicNodeMaterial({
          color: new THREE.Color(...rc.col), transparent: true, opacity: rc.opacity, depthWrite: false,
        });
        pMat.polygonOffset = true;
        pMat.polygonOffsetFactor = depthSign * 6;
        pMat.polygonOffsetUnits = depthSign * 12;
        group.add(new THREE.LineSegments(pGeo, pMat));
      }
    }

    scene.add(group);
    summary = {
      count: beadsList.length,
      meanSlope: slopeCount ? (totalSlope / slopeCount) * 100 : 0,
      maxSlope: maxSlope * 100,
    };
  }

  return {
    show({ from, to, isGreen, ring = null, pin = null, cacheKey = null, margin = 6.5 }) {
      const key = cacheKey != null ? String(cacheKey) : null;
      if (key && group && cachedKey === key) {
        group.visible = true;
        return summary.count;
      }
      build({ from, to, isGreen, ring, pin, margin });
      cachedKey = key;
      if (group) group.visible = true;
      return summary.count;
    },
    hide() {
      if (group) group.visible = false;
    },
    clear() {
      clearGroup();
    },
    get visible() { return Boolean(group?.visible); },
    get summary() { return summary; },
    /** Animate contour-synchronized luminous slope pulses gliding downhill (static under reduced motion). */
    update(timeSec, still = false) {
      if (!group?.visible || !beadsMesh || !beadsData.length) return;
      for (let i = 0; i < beadsData.length; i++) {
        const b = beadsData[i];
        const u = still ? 0.5 : (((timeSec * b.speed + b.phase) % 1.0) + 1.0) % 1.0;
        const envelope = still ? 0.85 : Math.pow(Math.sin(u * Math.PI), 1.6);
        const travel = (u - 0.5) * b.travelDist;
        const curX = b.cx + b.vx * travel;
        const curZ = b.cz + b.vz * travel;
        // Exact downhill elevation change without per-frame terrain queries
        const curY = b.cy - b.slope * travel + 0.036;
        const s = envelope * b.baseScale;
        dummy.position.set(curX, curY, curZ);
        dummy.rotation.y = b.angle;
        dummy.scale.set(s * 0.72, s * 0.38, s * (1.8 + b.slope * 14.0));
        dummy.updateMatrix();
        beadsMesh.setMatrixAt(i, dummy.matrix);
      }
      beadsMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { clearGroup(); },
  };
}
