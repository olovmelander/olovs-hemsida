import { Vector3 } from 'three';
import { oneMinus, positionWorld, saturate, uniform } from 'three/tsl';

// Only the playing camera needs these uniforms. No decals, extra receivers
// or changes to the course shadow map. Measuring distance in three dimensions
// also lifts the contact off a slope when the golfer raises a heel.
export function createLieContact() {
  const point = () => uniform(new Vector3(0, -1e5, 0));
  const ball = point();
  const feet = ['Foot_L', 'Foot_R'].map(name => ({ name, heel: point(), toe: point() }));
  const hide = p => p.value.set(0, -1e5, 0);

  function bind(root) {
    const bones = feet.map(({ name }) => root.getObjectByName(name));
    return function update(mesh) {
      if (mesh?.visible) ball.value.copy(mesh.position);
      else hide(ball);
      feet.forEach(({ heel, toe }, i) => {
        const bone = bones[i];
        if (mesh && root.visible && bone) {
          // Centres just inside the two ends of the v3 outsoles, in the
          // foot bone's own frame. Works through a mirrored stance too.
          bone.updateWorldMatrix(true, false);
          heel.value.set(0, .03, -.05).applyMatrix4(bone.matrixWorld);
          toe.value.set(0, .168, .014).applyMatrix4(bone.matrixWorld);
        } else {
          hide(heel);
          hide(toe);
        }
      });
    };
  }

  function transmission() {
    const falloff = (d2, radius) => {
      const t = saturate(oneMinus(d2.div(radius * radius)));
      return t.mul(t);
    };
    const delta = positionWorld.sub(ball);
    const d2 = delta.dot(delta);
    const sphere = falloff(d2, .085).mul(.52).add(falloff(d2, .045).mul(.32));
    const soles = feet.map(({ heel, toe }) => {
      const axis = toe.sub(heel), v = positionWorld.sub(heel);
      const along = saturate(v.dot(axis).div(axis.dot(axis).max(.0001)));
      const r = v.sub(axis.mul(along));
      const rr = r.dot(r);
      return falloff(rr, .17).mul(.35).add(falloff(rr, .094).mul(.48));
    });
    return oneMinus(sphere.max(soles[0]).max(soles[1]));
  }
  return { bind, transmission };
}
