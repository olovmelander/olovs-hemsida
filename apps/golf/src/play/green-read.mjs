/* The green's read: small arrows laid on the green round the putt, each
   drifting slowly downhill, faster and warmer in colour where the green is
   steeper (the tour games' grid). They read the drawn ground itself, the same
   heights the ball rolls on, so the break they show is the break it takes.

   One instanced draw; the arrows' places are measured once a putt, their
   drift is a per-frame matrix update. Overlay order 3, depth tested. */
import * as THREE from 'three/webgpu';

const SPACING = .9;
const MAX = 1400;
/* Slope (as a fraction) to colour: level greens pale, steep ones amber to red. */
const STOPS = [[0, [.75, .88, 1]], [.01, [.55, .95, .7]], [.022, [1, .86, .35]], [.035, [1, .55, .25]], [.06, [.95, .25, .2]]];

export function slopeColour(slope) {
  const s = Math.max(0, slope);
  for (let i = 1; i < STOPS.length; i++) {
    const [b, cb] = STOPS[i], [a, ca] = STOPS[i - 1];
    if (s <= b) { const t = (s - a) / (b - a); return ca.map((c, k) => c + (cb[k] - c) * t); }
  }
  return STOPS.at(-1)[1];
}

/** The arrows for a putt: points on the green near the line, each with its downhill direction and slope. */
export function greenArrows({ heightAt, isGreen, from, to, margin = 5, spacing = SPACING, limit = MAX }) {
  const minX = Math.min(from[0], to[0]) - margin, maxX = Math.max(from[0], to[0]) + margin;
  const minZ = Math.min(from[1], to[1]) - margin, maxZ = Math.max(from[1], to[1]) + margin;
  const out = [], e = .45;
  // A stagger on alternate rows keeps the grid from reading as stripes.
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

export function createGreenRead({ scene, heightAt }) {
  // 1) Crisp EA-style 3D topological 1 m × 1 m contour grid draped over the green.
  const GRID_STEP = 1.0;
  const MAX_SEG_VERTS = 12000;
  const gridPos = new Float32Array(MAX_SEG_VERTS * 3);
  const gridCol = new Float32Array(MAX_SEG_VERTS * 3);
  const gridGeo = new THREE.BufferGeometry();
  const gridPosAttr = new THREE.BufferAttribute(gridPos, 3);
  const gridColAttr = new THREE.BufferAttribute(gridCol, 3);
  gridGeo.setAttribute('position', gridPosAttr);
  gridGeo.setAttribute('color', gridColAttr);
  gridGeo.setDrawRange(0, 0);
  const gridMat = new THREE.LineBasicNodeMaterial({
    vertexColors: true, transparent: true, opacity: .48, depthWrite: false,
  });
  const gridMesh = new THREE.LineSegments(gridGeo, gridMat);
  gridMesh.renderOrder = 3; gridMesh.frustumCulled = false; gridMesh.visible = false;
  scene.add(gridMesh);

  // 2) Flowing downhill gradient chevrons/beads overlaid at grid cells (EA PGA Tour style).
  const shape = new THREE.Shape();
  shape.moveTo(0, .15); shape.lineTo(.10, -.055); shape.lineTo(0, .005); shape.lineTo(-.10, -.055); shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(Math.PI / 2);                       // the shape's y becomes the world's +z
  const material = new THREE.MeshBasicNodeMaterial({ color: '#ffffff', transparent: true, opacity: .86, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geometry, material, MAX);
  mesh.count = 0; mesh.renderOrder = 3; mesh.frustumCulled = false; mesh.visible = false;
  const colour = new THREE.Color();
  for (let i = 0; i < MAX; i++) mesh.setColorAt(i, colour.setRGB(1, 1, 1));
  scene.add(mesh);

  let arrows = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

  function buildGrid({ from, to, isGreen, margin = 6.5 }) {
    const minX = Math.floor((Math.min(from[0], to[0]) - margin) / GRID_STEP) * GRID_STEP;
    const maxX = Math.ceil((Math.max(from[0], to[0]) + margin) / GRID_STEP) * GRID_STEP;
    const minZ = Math.floor((Math.min(from[1], to[1]) - margin) / GRID_STEP) * GRID_STEP;
    const maxZ = Math.ceil((Math.max(from[1], to[1]) + margin) / GRID_STEP) * GRID_STEP;
    const cols = Math.min(48, Math.max(2, Math.round((maxX - minX) / GRID_STEP) + 1));
    const rows = Math.min(48, Math.max(2, Math.round((maxZ - minZ) / GRID_STEP) + 1));
    const on = new Uint8Array(cols * rows);
    const ys = new Float32Array(cols * rows);
    const sl = new Float32Array(cols * rows);
    const e = 0.45;
    for (let r = 0; r < rows; r++) {
      const z = minZ + r * GRID_STEP;
      for (let c = 0; c < cols; c++) {
        const x = minX + c * GRID_STEP;
        const idx = r * cols + c;
        if (!isGreen(x, z)) continue;
        on[idx] = 1;
        ys[idx] = heightAt(x, z) + 0.02;
        const gx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
        const gz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
        sl[idx] = Math.hypot(gx, gz);
      }
    }
    let v = 0;
    const pushSeg = (ax, ay, az, as, bx, by, bz, bs) => {
      if (v + 2 > MAX_SEG_VERTS) return;
      const ca = slopeColour(as), cb = slopeColour(bs);
      const o = v * 3;
      gridPos[o] = ax; gridPos[o + 1] = ay; gridPos[o + 2] = az;
      gridPos[o + 3] = bx; gridPos[o + 4] = by; gridPos[o + 5] = bz;
      gridCol[o] = ca[0]; gridCol[o + 1] = ca[1]; gridCol[o + 2] = ca[2];
      gridCol[o + 3] = cb[0]; gridCol[o + 4] = cb[1]; gridCol[o + 5] = cb[2];
      v += 2;
    };
    for (let r = 0; r < rows; r++) {
      const z = minZ + r * GRID_STEP;
      for (let c = 0; c < cols; c++) {
        const x = minX + c * GRID_STEP;
        const idx = r * cols + c;
        if (!on[idx]) continue;
        if (c + 1 < cols && on[idx + 1]) {
          pushSeg(x, ys[idx], z, sl[idx], x + GRID_STEP, ys[idx + 1], z, sl[idx + 1]);
        }
        if (r + 1 < rows && on[idx + cols]) {
          pushSeg(x, ys[idx], z, sl[idx], x, ys[idx + cols], z + GRID_STEP, sl[idx + cols]);
        }
      }
    }
    gridPosAttr.needsUpdate = true;
    gridColAttr.needsUpdate = true;
    gridGeo.setDrawRange(0, v);
    gridMesh.visible = v > 0;
  }

  return {
    show({ from, to, isGreen, margin = 5.5 }) {
      arrows = greenArrows({ heightAt, isGreen, from, to, margin });
      mesh.count = arrows.length; mesh.visible = arrows.length > 0;
      arrows.forEach((a, i) => mesh.setColorAt(i, colour.setRGB(...slopeColour(a.slope))));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      buildGrid({ from, to, isGreen, margin: margin + 1 });
      return arrows.length;
    },
    hide() { mesh.visible = false; mesh.count = 0; gridMesh.visible = false; gridGeo.setDrawRange(0, 0); arrows = []; },
    get visible() { return mesh.visible || gridMesh.visible; },
    /** Drift each arrow downhill; still under reduced motion. */
    update(time, still = false) {
      if (!mesh.visible) return;
      for (let i = 0; i < arrows.length; i++) {
        const a = arrows[i];
        const u = still ? .5 : (a.phase + time * (.26 + a.slope * 15)) % 1;
        const shift = (u - .5) * SPACING * .74, grow = still ? 1 : Math.sin(u * Math.PI);
        // Downhill by `shift` is lower by slope x shift: no height lookups per frame.
        p.set(a.x + a.dx * shift, a.y - a.slope * shift + .028, a.z + a.dz * shift);
        q.setFromAxisAngle(up, Math.atan2(a.dx, a.dz));
        const size = (.42 + Math.min(1, a.slope * 25) * .42) * grow;
        s.set(size, 1, size);
        mesh.setMatrixAt(i, m.compose(p, q, s));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      scene.remove(mesh); geometry.dispose(); material.dispose(); mesh.dispose?.();
      scene.remove(gridMesh); gridGeo.dispose(); gridMat.dispose();
    },
  };
}
