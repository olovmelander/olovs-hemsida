/* The play camera: behind the ball at address, with the ball as it flies, at
   the landing spot as it comes down, and settled on it where it rests.

   The whole flight is simulated before the ball leaves the club, so the camera
   knows where it lands: as the ball turns down it hands over, smoothly, to a
   view from beside the landing spot, the way a broadcast cuts to the green.
   Every pose is eased (critically damped) and kept above the drawn ground. */
import * as THREE from 'three/webgpu';
import { topView } from '../engine/top-view.mjs';

const UP = new THREE.Vector3(0, 1, 0);

export function createPlayCamera({ camera, heightAt }) {
  const eye = camera.position.clone(), look = new THREE.Vector3();
  camera.getWorldDirection(look); look.multiplyScalar(20).add(eye);
  const goalEye = eye.clone(), goalLook = look.clone(), launchEye = eye.clone();
  let stiffness = 3.2, shakeAmp = 0, shakeTime = 0, shakePhase = 0;
  const keepAbove = (p, clearance) => {
    const g = heightAt(p.x, p.z);
    if (Number.isFinite(g) && p.y < g + clearance) p.y = g + clearance;
    return p;
  };
  const dirOf = yaw => new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  return {
    /** Snap to the goal (after a cut or a teleport). */
    snap() { eye.copy(goalEye); look.copy(goalLook); },
    /** Subtle damped camera punch on pure driver strikes or hard trunk hits. */
    impactShake(intensity = 0.04) {
      shakeAmp = Math.max(shakeAmp, Math.min(0.08, intensity));
      shakeTime = 0.14;
    },
    /** Behind the ball, looking down the aim line. */
    address(ball, yaw, { putt = false, distance = 150, handed = 'right' } = {}) {
      const d = dirOf(yaw), left = new THREE.Vector3(d.z, 0, -d.x);
      const handSign = handed === 'left' ? -1 : 1;
      // A portrait screen sees a narrow slice: stand further back and a little
      // toward the golfer, so the golfer stays cleanly in frame.
      const narrow = Math.max(0, Math.min(1, (1.2 - camera.aspect) / .75));
      const back = (putt ? 3.1 : 4.6) * (1 + narrow * .75), high = (putt ? 1.25 : 1.9) * (1 + narrow * .25);
      goalEye.copy(ball).addScaledVector(d, -back).addScaledVector(UP, high).addScaledVector(left, narrow * (putt ? .35 : .55) * handSign);
      keepAbove(goalEye, 1.2);
      const ahead = putt ? Math.min(10, Math.max(3, distance)) : Math.min(60, Math.max(20, distance * .4));
      goalLook.copy(ball).addScaledVector(d, ahead).addScaledVector(UP, putt ? 0 : .8);
      stiffness = 3.2;
    },
    /** EA-style Zoom-to-Landing camera: drops right onto the aimed landing ring to read green/bunker slope. */
    targetZoom(ball, target, yaw) {
      const d = new THREE.Vector3(target.x - ball.x, 0, target.z - ball.z);
      const dist = d.length();
      if (dist < 1e-3) d.copy(dirOf(yaw)); else d.multiplyScalar(1 / dist);
      const side = new THREE.Vector3(-d.z, 0, d.x);
      const back = Math.min(22, Math.max(9, dist * 0.14));
      const high = Math.min(14, Math.max(4.8, back * 0.62));
      goalEye.copy(target).addScaledVector(d, -back).addScaledVector(side, back * 0.16).addScaledVector(UP, high);
      keepAbove(goalEye, 2.2);
      goalLook.copy(target).addScaledVector(UP, 0.35);
      stiffness = 3.6;
    },
    /** EA-style low green-level crouch camera behind the ball for reading subtle putt break. */
    puttLow(ball, cup) {
      const d = new THREE.Vector3(cup.x - ball.x, 0, cup.z - ball.z);
      const dist = d.length();
      if (dist < 1e-3) d.set(0, 0, 1); else d.multiplyScalar(1 / dist);
      goalEye.copy(ball).addScaledVector(d, -1.85).addScaledVector(UP, 0.62);
      const aheadG = heightAt(goalEye.x + d.x * 0.45, goalEye.z + d.z * 0.45);
      const behindG = heightAt(goalEye.x - d.x * 0.3, goalEye.z - d.z * 0.3);
      const maxG = Math.max(heightAt(goalEye.x, goalEye.z), Number.isFinite(aheadG) ? aheadG : -1e9, Number.isFinite(behindG) ? behindG : -1e9);
      if (Number.isFinite(maxG) && goalEye.y < maxG + 0.52) goalEye.y = maxG + 0.52;
      goalLook.copy(ball).addScaledVector(d, Math.min(dist, 9)).addScaledVector(UP, 0.08);
      stiffness = 4.0;
    },
    /** EA-style reverse putt-read camera crouching behind the cup looking back at the ball. */
    puttReverse(ball, cup) {
      const d = new THREE.Vector3(ball.x - cup.x, 0, ball.z - cup.z);
      const dist = d.length();
      if (dist < 1e-3) d.set(0, 0, 1); else d.multiplyScalar(1 / dist);
      goalEye.copy(cup).addScaledVector(d, -2.35).addScaledVector(UP, 0.72);
      keepAbove(goalEye, 0.54);
      goalLook.copy(ball).addScaledVector(UP, 0.06);
      stiffness = 3.8;
    },
    /** EA Heartbeat Moment: low dramatic pin-side zoom tracking an incoming near-hole-out or eagle putt. */
    heartbeat(ball, cup, start) {
      const line = new THREE.Vector3(cup.x - start.x, 0, cup.z - start.z);
      if (line.lengthSq() < 1e-5) line.set(0, 0, 1); else line.normalize();
      const side = new THREE.Vector3(-line.z, 0, line.x);
      goalEye.copy(cup).addScaledVector(line, 2.5).addScaledVector(side, 1.35).addScaledVector(UP, 0.68);
      keepAbove(goalEye, 0.42);
      goalLook.copy(ball).lerp(cup, 0.35);
      stiffness = 5.4;
    },
    /** High over the landing zone, looking down the hole (the overview). */
    overview(ball, target, yaw) {
      const d = dirOf(yaw);
      const mid = ball.clone().lerp(target, .62);
      goalEye.copy(ball).addScaledVector(d, -12).addScaledVector(UP, 38 + ball.distanceTo(target) * .18);
      goalLook.copy(mid);
      stiffness = 2.4;
    },
    /** Ovanifrån: straight down on the rest of the hole, the ball low in the frame and the
        green high, fitted to the screen as Detaljerad 3D's own (engine/top-view.mjs).
        `line` runs from the ball along the hole to the green. */
    topDown(line) {
      if (!Array.isArray(line) || line.length < 2) return;
      const t = topView({ line }, { aspect: camera.aspect, fovDegrees: camera.fov });
      const g = heightAt(t.aim.x, t.aim.z), ground = Number.isFinite(g) ? g : 0;
      goalEye.set(t.position.x, ground + t.height, t.position.z);
      goalLook.set(t.aim.x, ground, t.aim.z);
      stiffness = 2.4;
    },
    /** At the strike: the eye holds where it is while the ball climbs away. */
    launch() { launchEye.copy(eye); },
    /** Through a flight: broadcast cut with tree-aware open-side selection, or smooth trailing follow-cam. */
    flight(ball, velocity, { landing, start, progress, putt = false, trees = null, mode = 'broadcast' }) {
      const horizontal = new THREE.Vector3(velocity.x, 0, velocity.z);
      const along = horizontal.lengthSq() > 1e-4 ? horizontal.normalize() : new THREE.Vector3().subVectors(landing, start).setY(0).normalize();
      if (putt) {
        goalEye.copy(ball).addScaledVector(along, -2.6).addScaledVector(UP, 1.1);
        keepAbove(goalEye, .9); goalLook.copy(ball); stiffness = 4; return;
      }
      if (mode === 'follow') {
        const back = 6.5 + Math.min(7, ball.y - heightAt(ball.x, ball.z) * 0.25);
        goalEye.copy(ball).addScaledVector(along, -Math.max(5.5, Math.min(12, back))).addScaledVector(UP, 2.4);
        keepAbove(goalEye, 1.8);
        goalLook.copy(ball).lerp(landing, 0.28);
        stiffness = 4.6;
        return;
      }
      if (progress < .42) {
        // The broadcast shot: from behind the golfer, the eye rises gently and tracks the ball.
        goalEye.copy(launchEye).addScaledVector(UP, 1.35 * Math.min(1, progress / .32));
        goalLook.copy(ball);
        stiffness = 5;
      } else {
        // Pick whichever side of the landing zone is clearest of tree crowns (never park behind a pine).
        const line = new THREE.Vector3().subVectors(landing, start).setY(0);
        const length = line.length();
        if (length > 1e-4) line.multiplyScalar(1 / length); else line.set(0, 0, 1);
        const side = new THREE.Vector3().crossVectors(UP, line);
        const away = Math.min(28, 8 + length * .09);
        const candPos = sgn => new THREE.Vector3().copy(landing)
          .addScaledVector(line, -away * .9)
          .addScaledVector(side, away * .55 * sgn)
          .addScaledVector(UP, 4.2 + away * .3);
        const rightCand = candPos(1);
        let chosen = rightCand;
        if (trees?.near) {
          const scoreTrees = pt => trees.near(pt.x, pt.z, 6).reduce((acc, t) => acc + (Math.hypot(pt.x - t.x, pt.z - t.z) < t.radius + 3.2 ? 1 : 0), 0);
          const rHits = scoreTrees(rightCand);
          if (rHits > 0) {
            const leftCand = candPos(-1);
            const lHits = scoreTrees(leftCand);
            if (lHits < rHits) chosen = leftCand;
            else chosen.y += 4.5; // both sides wooded: rise gracefully above canopy edge
          }
        }
        goalEye.copy(chosen);
        goalLook.copy(ball);
        stiffness = 2.6;
      }
      keepAbove(goalEye, 1.5);
    },
    /** Settled on the ball where it rests, the hole beyond it. */
    rest(ball, toward) {
      const d = new THREE.Vector3().subVectors(toward, ball).setY(0);
      if (d.lengthSq() < 1e-6) d.set(0, 0, 1);
      d.normalize();
      goalEye.copy(ball).addScaledVector(d, -6).addScaledVector(UP, 2.4);
      keepAbove(goalEye, 1.4);
      goalLook.copy(ball).addScaledVector(d, 6);
      stiffness = 2.2;
    },
    /** The green: from over it for a putt or a chip (to read its slope), from short of it otherwise. */
    greenView(ball, pin) {
      const d = new THREE.Vector3(pin.x - ball.x, 0, pin.z - ball.z);
      const dist = d.length();
      if (dist < 1e-3) d.set(0, 0, 1); else d.multiplyScalar(1 / dist);
      const side = new THREE.Vector3(-d.z, 0, d.x);
      if (dist < 35) {
        const mid = ball.clone().lerp(pin, .5);
        goalEye.copy(mid).addScaledVector(d, -(dist * .35 + 3)).addScaledVector(UP, dist * .85 + 5).addScaledVector(side, 1.5);
        goalLook.copy(mid);
      } else {
        goalEye.copy(pin).addScaledVector(d, -18).addScaledVector(UP, 10).addScaledVector(side, 5);
        goalLook.copy(pin);
      }
      keepAbove(goalEye, 1.5);
      stiffness = 2.6;
    },
    /** Take the camera from wherever it was left (the free view), and ease on from there. */
    adopt() {
      eye.copy(camera.position);
      camera.getWorldDirection(look); look.multiplyScalar(20).add(eye);
    },
    /** The replay's swing: face on, from the far side of the ball, the golfer filling the frame. */
    replaySwing(ball, yaw, { putt = false } = {}) {
      const d = dirOf(yaw), right = new THREE.Vector3(-d.z, 0, d.x);
      goalEye.copy(ball).addScaledVector(right, putt ? 2.4 : 3.4).addScaledVector(d, putt ? .2 : .5).addScaledVector(UP, putt ? .8 : 1.15);
      keepAbove(goalEye, .7);
      goalLook.copy(ball).addScaledVector(right, -.55).addScaledVector(UP, putt ? .55 : .85);
      stiffness = 6;
    },
    /** The replay's flight: from the side as it climbs, then from beyond the landing, looking back at it coming in. */
    replay(ball, { start, landing, progress, putt = false, cup = null }) {
      const line = new THREE.Vector3().subVectors(landing, start).setY(0);
      if (line.lengthSq() < 1e-6) line.set(0, 0, 1);
      const length = line.length(); line.normalize();
      const side = new THREE.Vector3(-line.z, 0, line.x);
      if (putt) {
        // Low behind the cup, the ball rolling toward the eye.
        const at = cup || landing;
        goalEye.copy(at).addScaledVector(line, 2.2).addScaledVector(side, .7).addScaledVector(UP, .5);
        keepAbove(goalEye, .35); goalLook.copy(ball); stiffness = 3.5; return;
      }
      if (progress < .55) {
        goalEye.copy(start).addScaledVector(side, 9 + length * .05).addScaledVector(line, Math.min(40, length * .18)).addScaledVector(UP, 2.2 + length * .02);
        stiffness = 3;
      } else {
        goalEye.copy(landing).addScaledVector(line, 10 + length * .04).addScaledVector(side, -5).addScaledVector(UP, 2.4);
        stiffness = 2.4;
      }
      keepAbove(goalEye, 1.2);
      goalLook.copy(ball);
    },
    /** Broadcast 3/4 portrait framing on the golfer during hole and shot reactions. */
    reaction(golferPos, golferYaw) {
      const fwd = new THREE.Vector3(Math.sin(golferYaw), 0, Math.cos(golferYaw));
      const left = new THREE.Vector3(Math.cos(golferYaw), 0, -Math.sin(golferYaw));
      const narrow = Math.max(0, Math.min(1, (1.2 - camera.aspect) / .75));
      const dist = 2.65 * (1 + narrow * .32);
      goalEye.copy(golferPos).addScaledVector(fwd, dist).addScaledVector(left, .88).addScaledVector(UP, 1.46);
      keepAbove(goalEye, 1.0);
      goalLook.copy(golferPos).addScaledVector(UP, 1.18);
      stiffness = 4.2;
    },
    /** Looking at a point from a given spot (a cut). */
    frame(eyeAt, lookAt, k = 3) { goalEye.copy(eyeAt); goalLook.copy(lookAt); stiffness = k; },
    update(dt) {
      const a = 1 - Math.exp(-stiffness * dt);
      eye.lerp(goalEye, a); look.lerp(goalLook, a);
      keepAbove(eye, .28);
      camera.position.copy(eye);
      if (shakeTime > 0 && shakeAmp > 1e-4) {
        shakeTime = Math.max(0, shakeTime - dt);
        shakePhase += dt * 78;
        const env = (shakeTime / 0.14) * shakeAmp;
        camera.position.x += Math.sin(shakePhase * 1.1) * env;
        camera.position.y += Math.cos(shakePhase * 1.7) * env * 0.8;
        if (shakeTime <= 0) shakeAmp = 0;
      }
      camera.lookAt(look);
    },
  };
}
