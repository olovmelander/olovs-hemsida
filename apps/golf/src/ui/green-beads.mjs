/* The green grid's beads: the dashes that glide down the fall line, one drawing for
   Detaljerad 3D (main.js) and Spela (play/green-read.mjs). The grid's lines and the
   pin's rings stay with their callers.

   The beads could not be seen without zooming far in (owner, 7 December). Chiefly, on
   WebGPU the green hid them: their polygon offset took its sign from the depth buffer
   (DEPTH_SIGN, +1 when reversed), but three r187 turns an offset round itself under
   reversed depth (WebGPUPipelineUtils, WebGLState.setPolygonOffset), so the offset
   pushed every bead into the ground and only a sliver of its top showed. An offset is
   given as for ordinary depth now: negative, toward the eye, on every backend. And a
   bead was a fixed 9 by 25 cm, shrunk to nothing at both ends of its run, in its
   line's own colour: from the green view, 30-40 m off, 2-3 px. Now:
   - it is at least a share of the view's height across (beadSize), never wider or
     longer than a share of its cell. A share, never pixels: a 4K screen draws the same
     bead as a 1080p one;
   - it keeps its full size over most of its run (beadEnvelope);
   - it keeps its slope's colour, as the legend shows it, and its edge darkens a little
     (a soft rim: a dark one ate a small bead to a hairline). A step toward white, tried
     first, left most beads off-white, saying nothing of the slope;
   - near level ground it is smaller (beadPresence), so the breaks stand out;
   - it lies along the slope, its nose down the fall line, and rests on the ground: its
     foot 3 cm up, where the grid's lines are. Centred 3.6 cm up, a bead half as tall
     as it is wide was cut by the drawn ground to a jagged sliver on WebGPU.
   ?greengrid=before is the bead as it was (GREEN_BEADS_BEFORE, each mode's own size).

   The numbers are green-bead-rules.mjs, which has no three.js. Kept outside the hashed
   folders: tuning a bead bakes no course. */
import * as THREE from 'three/webgpu';
import { dot, float, mix, normalView, positionViewDirection, smoothstep, vec3 } from 'three/tsl';
import { beadColour, beadEnvelope, beadSize, GREEN_BEADS } from './green-bead-rules.mjs';

export { GREEN_BEADS, GREEN_BEADS_BEFORE, beadColour, beadEnvelope, beadPresence, beadSize, greenBead, greenBeadsLook } from './green-bead-rules.mjs';

/** The view's height in metres one metre from the eye (0 for a camera that is not perspective). */
export function viewSpanPerMetre(camera) {
  if (!camera?.isPerspectiveCamera) return 0;
  return 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / (camera.zoom || 1);
}

/* Toward the eye, in three's own terms: it turns the offset round under reversed depth. */
const TOWARD_EYE = -1;

/** The beads of one green, as one instanced draw. update() moves them every frame.
    depthSign: the depth buffer's old sign, read only by the bead before 7 December. */
export function createGreenBeads(beads, { depthSign = -1, look = GREEN_BEADS } = {}) {
  const geometry = new THREE.SphereGeometry(0.5, 12, 8);
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, opacity: look.opacity, depthWrite: false });
  if (!look.radius) {
    /* the edge darkens as it turns from the eye: an outline against the turf */
    const facing = smoothstep(float(0), float(0.3), dot(normalView, positionViewDirection));
    material.colorNode = vec3(mix(float(look.rim), float(1), facing));
  }
  const toward = look.radius ? depthSign : TOWARD_EYE;
  material.polygonOffset = true;
  material.polygonOffsetFactor = toward * 7;
  material.polygonOffsetUnits = toward * 14;
  const mesh = new THREE.InstancedMesh(geometry, material, beads.length);
  mesh.name = 'green-grid-beads';
  mesh.frustumCulled = false;
  const colour = new THREE.Color();
  for (let k = 0; k < beads.length; k++) mesh.setColorAt(k, colour.setRGB(...beadColour(beads[k].color, look)));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const eye = new THREE.Vector3();
  return {
    mesh,
    /** Glide every bead downhill (held still, near full size, under reduced motion). */
    update(timeSec, still = false, camera = null) {
      const perMetre = look.radius ? 0 : viewSpanPerMetre(camera);
      if (perMetre) eye.setFromMatrixPosition(camera.matrixWorld);
      for (let i = 0; i < beads.length; i++) {
        const b = beads[i];
        const u = still ? 0.5 : (((timeSec * b.speed + b.phase) % 1.0) + 1.0) % 1.0;
        const envelope = still ? 0.85 : beadEnvelope(u, look);
        const travel = (u - 0.5) * b.travelDist;
        const x = b.cx + b.vx * travel, z = b.cz + b.vz * travel;
        const ground = b.cy - b.slope * travel;
        const span = perMetre ? perMetre * Math.hypot(x - eye.x, ground - eye.y, z - eye.z) : 0;
        const [across, tall, along] = beadSize(b, look, span);
        const y = ground + (look.radius ? 0.036 : look.foot + tall * envelope / 2);
        dummy.position.set(x, y, z);
        dummy.rotation.set(look.radius ? 0 : Math.atan(b.slope), b.angle, 0);
        dummy.scale.set(across * envelope, tall * envelope, along * envelope);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
