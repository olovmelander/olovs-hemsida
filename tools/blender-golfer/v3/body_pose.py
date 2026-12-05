"""High-level body posing for the v3 golfer.

Body.solve(spec) turns a compact description -- pelvis, thorax, head, clavicles,
hand targets, foot plants, finger shapes, eye target, club -- into a complete
armature-space pose for the fitted rig.
"""
import math
from mathutils import Vector as V, Matrix, Quaternion
from rig_math import (frame, mat4, rot_axis, two_bone, swing_twist, clamp, mix, smooth,
                      UP, FWD, LEFT, PI)

FINGER_NAMES = ('Index', 'Middle', 'Ring', 'Pinky')
SIDES = (('L', 1), ('R', -1))
# Upper lids (radians about the head's lateral axis, + closes): a relaxed droop over
# the top of the iris, a share of the gaze's downward pitch, and closed for a blink.
LID_DROOP = math.radians(13)
LID_FOLLOW = .55
LID_CLOSED = math.radians(60)


def limb_axis(bend, hint, axis, length):
    """The bend direction of a limb, falling back to the hint as it straightens."""
    perp = V(hint) - axis * axis.dot(V(hint))
    perp = perp.normalized() if perp.length > 1e-6 else axis.orthogonal().normalized()
    if bend.length < 1e-6:
        return perp
    w = smooth(bend.length / (.03 * length))
    return (bend.normalized() * w + perp * (1 - w)).normalized()


def hinge_frame(upper, direction):
    """The lower segment shares the upper segment's hinge (X) axis: no flips at deep bends."""
    x = upper.col[0].normalized(); y = V(direction).normalized()
    y = (y - x * x.dot(y)).normalized()
    return Matrix((x, y, x.cross(y))).transposed()


def slerp3(r, t):
    q = r.to_quaternion()
    return Quaternion().slerp(q, t).to_matrix()


class Body:
    def __init__(self, skel, joints, finger_radius=.0085):
        self.s = skel
        self.j = joints
        self.finger_radius = finger_radius
        self.blink = 0.0            # set per frame by the bake
        self.face = None            # the expression, set per frame by the bake (see bake_v3.expression)
        self.dart = None            # a small gaze offset (yaw, pitch in radians), set per frame by the bake
        s = skel
        self.hip_offset = {side: s.head['Thigh_' + side] - s.head['Hips'] for side, _ in SIDES}
        self.lengths = {n: s.length[n] for n in s.order}
        self.foot = {}
        for side, _ in SIDES:
            ankle = s.head['Foot_' + side]; ball = s.head['Toe_' + side]
            sole = joints['sole_z_' + side]
            heel = V((joints['heel_' + side].x, joints['heel_' + side].y, sole))
            tip = V((ball.x, joints['toe_tip_' + side].y, sole))
            self.foot[side] = dict(ankle=ankle, ball=ball, heel=heel, tip=tip, sole=sole,
                                   ball_ground=V((ball.x, ball.y, sole)))

    # -- feet ---------------------------------------------------------------
    def foot_pose(self, side, plant, yaw=0.0, roll=0.0, lift=V(), pitch=0.0, toe_bend=None, clamp_ground=True):
        """Foot and toe frames.

        plant: world xy (z ignored) of the ball-of-foot ground contact.
        roll > 0 raises the heel about the ball, keeping the toes flat (up to
        about 55 deg, then the whole foot pivots on the toe tip); roll < 0
        lifts the toes about the heel. pitch tilts the whole foot in flight
        about the ankle; lift translates it.
        """
        f = self.foot[side]; s = self.s
        yawm = rot_axis(UP, yaw)
        ground = V((plant[0], plant[1], f['sole']))
        def place(p):  # rest point -> flat planted world point
            return ground + yawm @ (p - f['ball_ground'])
        lateral = yawm @ LEFT
        foot_rot = yawm.copy(); toe_rot = yawm.copy()
        ankle = place(f['ankle']); ball = place(f['ball'])
        if roll > 0:
            ball_roll = min(roll, math.radians(55)); tip_roll = roll - ball_roll
            r = rot_axis(lateral, ball_roll)      # heel up about the ball
            pivot = place(f['ball_ground'])
            ankle = pivot + r @ (ankle - pivot); foot_rot = r @ foot_rot
            if tip_roll > 0:
                r2 = rot_axis(lateral, tip_roll); pivot2 = place(f['tip'])
                ankle = pivot2 + r2 @ (ankle - pivot2); ball = pivot2 + r2 @ (ball - pivot2)
                foot_rot = r2 @ foot_rot; toe_rot = r2 @ toe_rot
        elif roll < 0:
            r = rot_axis(lateral, roll)            # toes up about the heel
            pivot = place(f['heel'])
            ankle = pivot + r @ (ankle - pivot); ball = pivot + r @ (ball - pivot)
            foot_rot = r @ foot_rot; toe_rot = r @ toe_rot
        if pitch:
            r = rot_axis(lateral, pitch)
            ball = ankle + r @ (ball - ankle); foot_rot = r @ foot_rot; toe_rot = r @ toe_rot
        if toe_bend is not None:
            toe_rot = rot_axis(lateral, -toe_bend) @ foot_rot
        ankle = ankle + V(lift); ball = ball + V(lift)
        if clamp_ground:
            # No part of the sole may go below the ground.
            def world(p):
                return ankle + foot_rot @ (yawm.transposed() @ (place(p) - place(f['ankle'])))
            lowest = min(world(f['heel']).z, world(f['tip']).z, world(f['ball_ground']).z) - f['sole']
            toe_tip = ball + toe_rot @ (yawm.transposed() @ (place(f['tip']) - place(f['ball'])))
            lowest = min(lowest, toe_tip.z - f['sole'])
            if lowest < 0:
                ankle = ankle + V((0, 0, -lowest)); ball = ball + V((0, 0, -lowest))
        foot_m = mat4(foot_rot @ s.rest3['Foot_' + side], ankle)
        toe_m = mat4(toe_rot @ s.rest3['Toe_' + side], ball)
        return foot_m, toe_m

    # -- fingers ------------------------------------------------------------
    def finger_chain(self, hand_m, side, finger, angles, base_extra=None):
        s = self.s; out = {}
        parent_name = 'Hand_' + side; parent_m = hand_m
        for i in range(3):
            name = f'{finger}{i + 1}_{side}'
            local = s.rest[parent_name].inverted() @ s.rest[name]
            basis = Matrix.Rotation(-angles[i], 4, 'X')
            if i == 0 and base_extra is not None:
                basis = base_extra @ basis
            m = parent_m @ local @ basis
            out[name] = m; parent_m = m; parent_name = name
        return out

    def relaxed_fingers(self, hand_m, side, amount=.35, spread=0.0):
        pose = {}
        for k, finger in enumerate(FINGER_NAMES):
            a = amount * (1 + .18 * k)
            extra = Matrix.Rotation(spread * (k - 1.2) * .06, 4, 'Z')
            pose.update(self.finger_chain(hand_m, side, finger, (a * .55, a * 1.0, a * .7), extra))
        pose.update(self.finger_chain(hand_m, side, 'Thumb', (amount * .2, amount * .35, amount * .3)))
        return pose

    def resting_thumb(self, side, lie):
        """The thumb of a hand resting flat on a surface: (base turn, first bend) in radians.

        A relaxed thumb stands out from the palm, so on a hand laid on the hip it ran into
        the body and forced the whole hand off it. Of the base turns and first-joint bends
        tried, this is the smallest that keeps every thumb joint within `lie` of the palm's
        plane on the palm side (the hand frame's -Z) and close to it on the back. Cached.
        """
        cache = self.__dict__.setdefault('_resting_thumbs', {})
        key = (side, round(lie, 5))
        if key in cache:
            return cache[key]
        I = Matrix.Identity(4)
        best = None
        for i in range(-16, 9):
            az = i * .1
            for j in range(-10, 5):
                a1 = j * .1
                chain = self.finger_chain(I, side, 'Thumb', (a1, .15, .1), Matrix.Rotation(az, 4, 'Z'))
                pts = [chain[f'Thumb{n}_{side}'] @ V((0, self.s.length[f'Thumb{n}_{side}'], 0)) for n in (1, 2, 3)]
                palmar = max(-p.z for p in pts)
                proud = max(p.z for p in pts)
                over = max(0.0, palmar - lie) + max(0.0, proud - 2.5 * lie)
                cost = (over * 100, abs(az) + abs(a1))
                if best is None or cost < best[0]:
                    best = (cost, (az, a1))
        cache[key] = best[1]
        return best[1]

    def resting_hand(self, hand_m, side, lie, amount=.18, spread=.15):
        """Fingers for a hand resting on a surface: lightly curled, close together, the thumb laid along."""
        pose = self.relaxed_fingers(hand_m, side, amount=amount, spread=spread)
        az, a1 = self.resting_thumb(side, lie)
        pose.update(self.finger_chain(hand_m, side, 'Thumb', (a1, .15, .1), Matrix.Rotation(az, 4, 'Z')))
        return pose

    def fist(self, hand_m, side, amount=1.0):
        pose = {}
        for finger in FINGER_NAMES:
            pose.update(self.finger_chain(hand_m, side, finger, (1.45 * amount, 1.6 * amount, 1.0 * amount)))
        pose.update(self.finger_chain(hand_m, side, 'Thumb', (.5 * amount, .7 * amount, .6 * amount),
                                      Matrix.Rotation(.5 * amount, 4, 'Z')))
        return pose

    # -- whole body ---------------------------------------------------------
    def solve(self, spec):
        """spec keys:
        root (4x4, optional), pelvis_pos (V), pelvis_rot (3x3 world rotation of rest),
        thorax_rot (3x3), head_rot (3x3) or look (V), clavicle {side: (elev, protract)},
        hands {side: 4x4 absolute hand frame at the wrist}, elbow {side: bend hint},
        feet {side: (foot_m, toe_m)}, knee {side: hint}, fingers {side: dict of bone 4x4 or
        callable(hand_m)->dict}, eyes (V), club (4x4 absolute ClubGrip frame), extra {bone: 4x4}.
        """
        s = self.s; pose = {}
        root = spec.get('root', Matrix.Identity(4))
        pose['Root'] = root @ s.rest['Root']
        R = root.to_3x3()
        def W(p):
            return root @ V(p)
        pr = R @ spec.get('pelvis_rot', Matrix.Identity(3))
        tr = R @ spec.get('thorax_rot', spec.get('pelvis_rot', Matrix.Identity(3)))
        pelvis_pos = V(spec['pelvis_pos'])
        if spec.get('fit_legs', True) and 'feet' in spec:
            # A planted foot the leg cannot reach lowers the pelvis instead.
            pl = spec.get('pelvis_rot', Matrix.Identity(3))
            for side, _ in SIDES:
                foot_m = spec['feet'][side][0]
                ankle = foot_m.translation
                off = pl @ self.hip_offset[side]
                L = (s.length['Thigh_' + side] + s.length['Shin_' + side]) * .993
                hip = pelvis_pos + off
                horiz = V((hip.x - ankle.x, hip.y - ankle.y)).length
                if horiz < L:
                    zmax = ankle.z + math.sqrt(L * L - horiz * horiz) - off.z
                    if pelvis_pos.z > zmax:
                        pelvis_pos.z = zmax
        hips_head = W(pelvis_pos)
        pose['Hips'] = mat4(pr @ s.rest3['Hips'], hips_head)
        rel = pr.transposed() @ tr
        weights = spec.get('spine_share', (.30, .66, 1.0))
        parent = 'Hips'
        for name, w in zip(('Spine', 'Chest', 'UpperChest'), weights):
            head = (pose[parent] @ s.rest[parent].inverted() @ s.rest[name]).translation
            pose[name] = mat4(pr @ slerp3(rel, w) @ s.rest3[name], head)
            parent = name
        ut = pose['UpperChest'].to_3x3() @ s.rest3['UpperChest'].transposed()
        # Head: either a world rotation or a look-at with a level-ish horizon.
        if 'look' in spec:
            eye_mid = (s.head['Eye_L'] + s.head['Eye_R']) / 2
            neck_head = (pose['UpperChest'] @ s.rest['UpperChest'].inverted() @ s.rest['Neck']).translation
            approx_eye = neck_head + ut @ (eye_mid - s.head['Neck'])
            d = (W(spec['look']) - approx_eye).normalized()
            up_ref = (ut @ UP).lerp(R @ UP, spec.get('level', .55)).normalized()
            look_rot = frame(-d, up_ref)         # head rest: -Y forward, Z up
            rest_look = frame(-FWD, UP)
            hr = look_rot @ rest_look.transposed()
            if 'head_tilt' in spec:
                hr = rot_axis(d, spec['head_tilt']) @ hr
        else:
            hr = R @ spec.get('head_rot', spec.get('thorax_rot', Matrix.Identity(3)))
        relh = ut.transposed() @ hr
        neck_head = (pose['UpperChest'] @ s.rest['UpperChest'].inverted() @ s.rest['Neck']).translation
        pose['Neck'] = mat4(ut @ slerp3(relh, .42) @ s.rest3['Neck'], neck_head)
        head_head = (pose['Neck'] @ s.rest['Neck'].inverted() @ s.rest['Head']).translation
        pose['Head'] = mat4(hr @ s.rest3['Head'], head_head)
        # Clavicles, arms, hands.
        hands = spec.get('hands', {})
        for side, sgn in SIDES:
            cl = 'Clavicle_' + side
            base = pose['UpperChest'] @ s.rest['UpperChest'].inverted() @ s.rest[cl]
            elev, protract = spec.get('clavicle', {}).get(side, (0.0, 0.0))
            fwd_t = ut @ FWD; up_t = ut @ UP
            crot = rot_axis(up_t, -sgn * protract) @ rot_axis(fwd_t, sgn * elev)
            pose[cl] = mat4(crot @ base.to_3x3(), base.translation)
            shoulder = (pose[cl] @ V((0, s.length[cl], 0)))
            ua, fa, hn = 'UpperArm_' + side, 'Forearm_' + side, 'Hand_' + side
            if side in hands:
                hand_m = hands[side]
                wrist = hand_m.translation
                hint = spec.get('elbow', {}).get(side, ut @ V((sgn * .3, 1, -.2)))
                l1, l2 = s.length[ua], s.length[fa]
                rel_rest = s.rest3[fa].transposed() @ s.rest3[hn]
                def arm_frames(h):
                    elbow, wrist2 = two_bone(shoulder, wrist, l1, l2, h)
                    axis = (wrist2 - shoulder).normalized()
                    bend = elbow - (shoulder + axis * (elbow - shoulder).dot(axis))
                    b = limb_axis(bend, h, axis, l1 + l2)
                    F1 = frame(elbow - shoulder, -b)
                    return elbow, wrist2, F1, hinge_frame(F1, wrist2 - elbow)
                if spec.get('elbow_auto', {}).get(side):
                    # Choose the elbow plane that needs the least forearm twist and wrist bend.
                    axis = (wrist - shoulder).normalized()
                    best = None
                    for kk in range(-12, 13):
                        h = rot_axis(axis, PI / 3 * kk / 12) @ V(hint)
                        elbow, wrist2, F1, F2 = arm_frames(h)
                        rel = F2.transposed() @ hand_m.to_3x3()
                        tw = abs(swing_twist((rel @ rel_rest.transposed()).to_quaternion(), V((0, 1, 0))))
                        bendw = hand_m.to_3x3().col[1].angle(wrist2 - elbow)
                        cost = tw + 2.0 * max(0.0, bendw - 1.05) + 1.1 * h.angle(V(hint))
                        if best is None or cost < best[0]:
                            best = (cost, h)
                    hint = best[1]
                elbow, wrist2, F1, F2 = arm_frames(hint)
                pose[ua] = mat4(F1, shoulder)
                pose[fa] = mat4(F2, elbow)
                hm = hand_m.copy(); hm.translation = wrist2
                pose[hn] = hm
                self.max_reach_gap = max(getattr(self, 'max_reach_gap', 0.0), (wrist2 - wrist).length)
            else:
                # Hanging arms if no target: follow the clavicle rigidly.
                pose[ua] = s.child_rigid(pose, ua); pose[fa] = s.child_rigid(pose, fa); pose[hn] = s.child_rigid(pose, hn)
            # Forearm twist takes half the hand's roll about the forearm.
            fa_m = pose[fa]; tw = 'ForearmTwist_' + side
            rel_rest = s.rest3[fa].transposed() @ s.rest3[hn]
            rel_now = fa_m.to_3x3().transposed() @ pose[hn].to_3x3()
            q = (rel_now @ rel_rest.transposed()).to_quaternion()
            raw = swing_twist(q, V((0, 1, 0)))
            # Continuous through the +-180 wrap: past 115 deg the share eases back to zero.
            a = abs(raw); lim = 2.0
            share = a if a <= lim else lim * (PI - a) / (PI - lim)
            angle = math.copysign(share, raw)
            twist_rot = fa_m.to_3x3() @ Matrix.Rotation(angle * .5, 3, 'Y')
            tw_head = (fa_m @ s.rest[fa].inverted() @ s.rest[tw]).translation
            pose[tw] = mat4(twist_rot @ (s.rest3[fa].transposed() @ s.rest3[tw]), tw_head)
            # Fingers.
            fingers = spec.get('fingers', {}).get(side)
            if callable(fingers):
                pose.update(fingers(pose[hn]))
            elif isinstance(fingers, dict):
                pose.update(fingers)
            else:
                pose.update(self.relaxed_fingers(pose[hn], side))
        # Legs.
        feet = spec['feet']
        for side, sgn in SIDES:
            th, sh, ft, to = 'Thigh_' + side, 'Shin_' + side, 'Foot_' + side, 'Toe_' + side
            hip = (pose['Hips'] @ s.rest['Hips'].inverted() @ s.rest[th]).translation
            foot_m, toe_m = feet[side]
            foot_m = root @ foot_m; toe_m = root @ toe_m
            ankle = foot_m.translation
            foot_fwd = (foot_m.to_3x3() @ s.rest3[ft].transposed()) @ FWD
            hint = spec.get('knee', {}).get(side, (foot_fwd + R @ V((sgn * .12, 0, 0))).normalized())
            knee, ankle2 = two_bone(hip, ankle, s.length[th], s.length[sh], hint)
            self.max_leg_gap = max(getattr(self, 'max_leg_gap', 0.0), (ankle2 - ankle).length)
            axis = (ankle2 - hip).normalized()
            bend = knee - (hip + axis * (knee - hip).dot(axis))
            bend = limb_axis(bend, hint, axis, s.length[th] + s.length[sh])
            F1 = frame(knee - hip, bend)
            pose[th] = mat4(F1, hip)
            pose[sh] = mat4(hinge_frame(F1, ankle2 - knee), knee)
            fm = foot_m.copy(); fm.translation = ankle2
            pose[ft] = fm
            tm = toe_m.copy(); tm.translation = (fm @ s.rest[ft].inverted() @ s.rest[to]).translation
            pose[to] = tm
        # Eyes.
        for side, _ in SIDES:
            e = 'Eye_' + side
            base = pose['Head'] @ s.rest['Head'].inverted() @ s.rest[e]
            if 'eyes' in spec:
                d = (W(spec['eyes']) - base.translation).normalized()
                hf = pose['Head'].to_3x3() @ s.rest3['Head'].transposed()
                dart = spec.get('dart', self.dart)
                if dart:
                    # Eyes never rest: a quick, small shift of the gaze about the head's own axes.
                    d = (hf @ (Matrix.Rotation(dart[0], 3, 'Z') @ Matrix.Rotation(dart[1], 3, 'X')) @ hf.transposed()) @ d
                fwd = hf @ FWD
                ang = fwd.angle(d)
                limit = math.radians(32)
                if ang > limit:
                    d = fwd.slerp(d, limit / ang) if hasattr(fwd, 'slerp') else d
                pose[e] = mat4(frame(d, hf @ UP), base.translation)
            else:
                pose[e] = base
            # The upper lid: a relaxed droop over the iris, following the gaze down
            # (and a little up), subtle narrowing on squint/smile, and the blink closing it.
            lid = 'Lid_' + side
            if lid in s.rest:
                hf = pose['Head'].to_3x3() @ s.rest3['Head'].transposed()
                gaze = pose[e].to_3x3() @ s.rest3[e].transposed() @ FWD
                local = hf.transposed() @ gaze
                pitch = math.atan2(local.z, -local.y)
                face_now = spec.get('face', self.face) or {}
                sq = clamp(face_now.get('squint', 0.0), 0, 1)
                sm = clamp(face_now.get('smile', 0.0), 0, 1)
                open_a = LID_DROOP + LID_FOLLOW * max(0.0, -pitch) - .35 * max(0.0, pitch) + math.radians(5.5) * max(sq, .45 * sm)
                blink = spec.get('blink', self.blink)
                a = open_a + (LID_CLOSED - open_a) * blink
                lbase = pose['Head'] @ s.rest['Head'].inverted() @ s.rest[lid]
                rot = hf @ Matrix.Rotation(a, 3, 'X') @ hf.transposed()
                push = hf @ V((0, -.0009 * blink, 0))
                pose[lid] = mat4(rot @ lbase.to_3x3(), lbase.translation + push)
        # The face: jaw (deg, + opens), smile/frown/squint/cheek (0..1), brow/brow_in/brow_out (-1..1).
        face = spec.get('face', self.face)
        if face and 'Jaw' in s.rest:
            H = pose['Head'] @ s.rest['Head'].inverted()
            hf = H.to_3x3()

            def turn(name, rx=0.0, rz=0.0, parent_xf=None):
                if name not in s.rest:
                    return
                Pxf = H if parent_xf is None else parent_xf
                pf = Pxf.to_3x3()
                base = Pxf @ s.rest[name]
                R = pf @ (Matrix.Rotation(rz, 3, 'Z') @ Matrix.Rotation(rx, 3, 'X')) @ pf.transposed()
                pose[name] = mat4(R @ base.to_3x3(), base.translation)

            jaw_deg = face.get('jaw', 0.0)
            smile = clamp(face.get('smile', 0.0), 0, 1)
            frown = clamp(face.get('frown', 0.0), 0, 1)
            brow = clamp(face.get('brow', 0.0), -1, 1)
            brow_in = clamp(face.get('brow_in', brow), -1, 1)
            brow_out = clamp(face.get('brow_out', brow), -1, 1)
            squint = clamp(face.get('squint', 0.0), 0, 1)
            cheek = clamp(face.get('cheek', max(smile * .88, squint * .42)), 0, 1)
            lip_up = clamp(face.get('lip_up', 0.0), -1, 1)
            lip_lo = clamp(face.get('lip_lo', 0.0), -1, 1)
            # About the head's lateral axis (+X) a positive turn carries the front of the face down.
            turn('Jaw', rx=math.radians(jaw_deg))
            for side, sgn in SIDES:
                # Smile lifts and widens each corner cleanly; frown gently draws corners down.
                turn('Mouth_' + side,
                     rx=-math.radians(2.9) * smile + math.radians(2.5) * frown,
                     rz=sgn * (math.radians(2.1) * smile - math.radians(0.6) * frown))
                # Malar cheek pad rises smoothly into a Duchenne smile / squint.
                turn('Cheek_' + side, rx=-math.radians(3.0) * cheek, rz=sgn * math.radians(1.3) * cheek)
                # Split inner/outer brows: enables expressive worry/sadness (+in, -out), focus (-in, -out), surprise (+in, +out).
                if 'BrowIn_' + side in s.rest:
                    turn('BrowIn_' + side,
                         rx=-math.radians(3.4 * brow_in if brow_in > 0 else 2.6 * brow_in),
                         rz=-sgn * math.radians(1.9) * max(0.0, -brow_in))
                    turn('BrowOut_' + side,
                         rx=-math.radians(3.0 * brow_out if brow_out > 0 else 2.2 * brow_out),
                         rz=sgn * math.radians(0.9) * max(0.0, brow_out))
                else:
                    turn('Brow_' + side,
                         rx=-math.radians(2.6 * brow if brow > 0 else 1.9 * brow),
                         rz=-sgn * math.radians(1.3) * max(0.0, -brow))
                turn('LidLow_' + side, rx=-math.radians(11.5) * max(squint, .75 * smile))
            # Cohesive upper-lip arch: lifts smoothly across centre & sides with zero W-dip or snarl.
            turn('LipUp', rx=-math.radians(2.3 * smile + .06 * max(0.0, jaw_deg) + 1.4 * lip_up - .6 * frown))
            # Lower lip follows Jaw automatically, adding subtle shape for smiles, frowns and pouts.
            if 'LipLo' in s.rest:
                J_xf = pose['Jaw'] @ s.rest['Jaw'].inverted()
                turn('LipLo', rx=math.radians(1.1 * smile - 1.6 * frown - 1.4 * lip_lo), parent_xf=J_xf)
        if 'club' in spec:
            pose['ClubGrip'] = root @ spec['club']
        for name, m in spec.get('extra', {}).items():
            pose[name] = m
        return s.fill(pose)
