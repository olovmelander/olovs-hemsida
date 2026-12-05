"""Every clip of the v3 golfer, as pose functions of time.

The runtime contract is unchanged: the same twenty clip names, in-place
locomotion with a manifest speed, quarter turns whose heading the runtime
applies, and strokes with an impact time and contact point.

Off the course the club rests on the trail (right) shoulder -- a golfer's
carry that reads the same with every club length -- and the free lead arm
swings against the legs.
"""
import math
from mathutils import Vector as V, Matrix
from rig_math import (Spline, frame, mat4, rot_axis, smooth, smoother, mix, clamp,
                      UP, FWD, LEFT, PI)
from swing_v3 import Swing, CHIP, CHIP_GOALS, SWINGS, scaled
import clubs_v3

D = math.radians
TAU = 2 * PI

# --- putting: the shoulders rock the arms-and-putter triangle -------------------
PUTT = dict(
    t=[0.0, .30, .86, 1.22, 1.58, 2.9],
    pelvis_yaw=[0] * 6, pelvis_x=[0] * 6, pelvis_y=[0] * 6, pelvis_z=[0] * 6,
    thorax_yaw=[0, 0, -9.5, 0, 9.5, 9.5],
    tilt=[0, 0, 0, 0, 0, 0], side=[0, 0, -.5, 0, .6, .6],
    lift=[0] * 6, across=[0] * 6, hinge=[0, 0, 1.5, 0, -1, -1], flex=[0] * 6,
    roll=[0, 0, 1.0, 0, -1.0, -1.0], elbow=[3] * 6,
    trail_roll=[0] * 6, trail_yaw=[0] * 6, lead_roll=[0] * 6,
    clav_lead=[(0, 0)] * 6, clav_trail=[(0, 0)] * 6,
)
SWINGS['Putter'] = dict(table=PUTT, impact_index=3, goals={})


class Stroke:
    """A stroke clip: the swing, then watching the ball."""

    def __init__(self, G, cid):
        self.sw = Swing(G, cid)
        self.duration = self.sw.duration
        self.impact = self.sw.impact

    def pose(self, t):
        return self.sw.pose(t)


class Address:
    """The address held as a loop: breathing, a look down the line, a waggle."""

    def __init__(self, G, cid, duration=4.0):
        self.sw = Swing(G, cid)
        self.duration = duration
        self.cid = cid
        self.putt = cid == 'Putter'

    def pose(self, t):
        sw = self.sw; d = self.duration
        p = t / d
        breath = math.sin(TAU * p * 2) * .5 + .5          # two breaths per loop
        # Look at the target: the head swivels about the spine, then back.
        look = smooth((t - .9) / .45) * (1 - smooth((t - 1.85) / .5))
        waggle = 0 if self.putt else math.sin(PI * clamp((t - 2.55) / .7)) ** 2
        spec = sw.spec(0.0)
        # Breathing: a little rise of the chest and shoulders.
        spec['clavicle'] = {s: (v[0] + D(1.2) * breath, v[1]) for s, v in spec['clavicle'].items()}
        if waggle:
            # Re-solve the lead hand with a hinge waggle (the club head lifts).
            T = spec['thorax_rot']
            probe = sw.b.solve(dict(pelvis_pos=spec['pelvis_pos'], pelvis_rot=spec['pelvis_rot'],
                                    thorax_rot=T, feet=spec['feet'], clavicle=spec['clavicle']))
            hand_l, elbow_l = sw.lead_hand(0.0, probe['UpperArm_L'].translation.copy(), T, (0, 2 * waggle, 14 * waggle, -4 * waggle))
            club = hand_l @ sw.GLi
            spec.update(hands={'L': hand_l, 'R': club @ sw.GR}, club=club,
                        fingers={side: sw.grip.fingers(side, club) for side in 'LR'})
        target = sw.st.ball + V((18, 0, 1.2))
        spec['look'] = sw.st.ball.lerp(target, look * .92)
        spec['eyes'] = sw.st.ball.lerp(target, look)
        spec['level'] = .25 + .45 * look
        spec['pelvis_pos'] = spec['pelvis_pos'] + V((.004 * math.sin(TAU * p), 0, -.002 * breath))
        return sw.b.solve(spec)


class Carry:
    """Shared upright body with the club resting on the trail shoulder."""

    def __init__(self, G):
        self.G = G; self.b = G['bodypose']; self.s = G['skel']; self.J = G['joints']
        # Carrying a club over the shoulder is not a golf grip: the shaft crosses the
        # palm at the angle that lets the wrist stay neutral.
        import grip_v3
        P = {'lead': dict(grip_v3.DEFAULT['lead']),
             'trail': dict(grip_v3.DEFAULT['trail'], alpha=math.radians(37), gamma=math.radians(-10), y=.74)}
        self.grip = grip_v3.Grip(self.b, P)
        self.k = max(self.J['head_top'].z, 1.0) / 1.70
        self.GR = self.grip.hand_frame('R')
        self.GRi = self.GR.inverted()
        self.hips0 = self.s.head['Hips'].copy()
        f = self.b.foot
        self.ankle_x = {side: f[side]['ankle'].x for side in 'LR'}

    def plant(self, side, x, y, yaw=0.0):
        f = self.b.foot[side]
        d = rot_axis(UP, yaw) @ (f['ankle'] - f['ball_ground'])
        return V((x - d.x, y - d.y, 0))

    def carry_frame(self):
        """The carrying hand in chest coordinates.

        The shaft runs from the hand, in front of the chest, over the top of the
        trail shoulder with the head behind. Of the hand orientations that hold
        the grip along that line, the one closest to the forearm (the most
        neutral wrist) is chosen. Solved once: the carry is fixed to the chest.

        The club then rests on the posed shirt by `carry_rise` (carry_v3.py), a
        rise along the chest's up that rides it on the shoulder as it moves.
        """
        if getattr(self, '_carry', None) is not None:
            return self._carry
        from rig_math import two_bone
        k = self.k; s = self.s
        hand_pt = V((-.03, -.13, -.085)) * k          # the fist just in front of the shoulder
        over = V((.025, .045, .07)) * k                # the top of the shoulder
        self.carry_over = over                         # where the shaft rests: the pivot of a lift
        self.carry_hint = V((-.25, .2, -1)).normalized()   # the elbow hangs below the fist
        shaft = (over - hand_pt).normalized()
        self.carry_shaft = shaft
        along = self.grip.along('R')
        butt = hand_pt - shaft * along
        GRi = self.GRi; GR = self.GR
        D_local = GRi.to_3x3() @ V((0, 1, 0))          # the shaft in hand coordinates
        base = D_local.rotation_difference(shaft).to_matrix()
        H = None
        wrist = hand_pt
        for _ in range(3):
            elbow, _w = two_bone(V(), wrist, s.length['UpperArm_R'], s.length['Forearm_R'], self.carry_hint)
            fore = (wrist - elbow).normalized()
            best = None
            for r in range(0, 360, 2):
                Hr = rot_axis(shaft, D(r)) @ base
                cost = (Hr @ V((0, 1, 0))).angle(fore)
                if best is None or cost < best[0]:
                    best = (cost, Hr)
            club = mat4(best[1] @ GRi.to_3x3(), butt)
            H = club @ GR
            wrist = H.translation
        self.carry_wrist_deg = math.degrees(best[0])
        self._carry = H
        return H

    # Set by the bake (carry_v3.py): in contact, the authored bounces and lifts are left out;
    # carry_rise(t) is the rise that rests the club on the shirt; carry_t is the frame's time.
    carry_contact = False
    carry_rise = None
    carry_t = 0.0

    def club_on_shoulder(self, chest, shoulder_r, bob=0.0, lift=0.0, sway=0.0):
        """Club frame for the trail-shoulder carry, following the chest and shoulder.

        A sway slides the club along its own shaft, over the shoulder (sliding it
        level instead raised and lowered it on the slope by a few centimetres).
        """
        T = chest
        H = self.carry_frame()
        if self.carry_contact:
            bob = 0.0; lift = 0.0
        rise = V((0, 0, self.carry_rise(self.carry_t) if self.carry_rise else 0.0))
        hand = mat4(T @ H.to_3x3(), shoulder_r + T @ (H.translation - self.carry_shaft * sway + rise) + V((0, 0, bob)))
        if lift:
            pivot = shoulder_r + T @ (self.carry_over + rise)
            R = rot_axis(T @ LEFT, D(lift))
            hand = mat4(R @ hand.to_3x3(), pivot + R @ (hand.translation - pivot))
        return hand @ self.GRi

    def free_arm(self, side, shoulder, T, swing, abduct=8, elbow=12, wrist=6):
        """A relaxed hanging arm by forward kinematics (swing > 0 is forward)."""
        s = self.s; sgn = 1 if side == 'L' else -1
        l1 = s.length['UpperArm_' + side]; l2 = s.length['Forearm_' + side]
        down = T @ V((0, 0, -1))
        lat = T @ LEFT
        d1 = rot_axis(lat, -D(swing)) @ rot_axis(T @ FWD, sgn * D(abduct)) @ down
        hinge = rot_axis(lat, -D(swing)) @ lat
        d2 = rot_axis(hinge, -D(elbow)) @ d1
        elbow_p = shoulder + d1 * l1
        wrist_p = elbow_p + d2 * l2
        dorsal = (T @ V((sgn, 0, 0)))
        hand_dir = rot_axis(hinge, -D(wrist)) @ d2
        H = frame(hand_dir, dorsal)
        bend = (T @ V((0, 1, -.1)))
        return mat4(H, wrist_p), bend

    def base(self, pelvis_pos, pelvis_rot, thorax_rot, feet, look, root=None, lead_swing=0.0,
             lead_elbow=12, club_bob=0.0, clav=None, head_rot=None, lead_hand=None, lead_fingers=None,
             club_twirl=0.0, club_lift=0.0, right_hand=None, club_sway=0.0):
        b = self.b
        clav = clav or {'L': (0.0, 0.0), 'R': (D(4), D(6))}
        spec = dict(pelvis_pos=pelvis_pos, pelvis_rot=pelvis_rot, thorax_rot=thorax_rot,
                    feet=feet, clavicle=clav)
        if root is not None:
            spec['root'] = root
        probe = b.solve(dict(spec))
        rootm = root if root is not None else Matrix.Identity(4)
        # Solve-space (root-local) shoulder positions and chest rotation.
        sh = {side: rootm.inverted() @ probe['UpperArm_' + side].translation for side in 'LR'}
        chest = thorax_rot
        club = self.club_on_shoulder(chest, sh['R'], club_bob, club_lift, club_sway)
        held = club
        hand_r = right_hand if right_hand is not None else held @ self.GR
        if club_twirl:
            # The club spins in the fingers; the hand stays put.
            shaft = club.to_3x3().col[1]
            pivot = club @ V((0, self.grip.along('R'), 0))
            R = rot_axis(shaft, club_twirl) @ club.to_3x3()
            club = mat4(R, pivot - R @ V((0, self.grip.along('R'), 0)))
        if lead_hand is None:
            hand_l, bend_l = self.free_arm('L', sh['L'], chest, lead_swing, elbow=lead_elbow)
        else:
            hand_l, bend_l = lead_hand
        spec['hands'] = {'L': rootm @ hand_l, 'R': rootm @ hand_r}
        self.carry_frame()
        spec['elbow'] = {'L': rootm.to_3x3() @ bend_l, 'R': rootm.to_3x3() @ (chest @ self.carry_hint)}
        spec['club'] = club
        spec['fingers'] = {'R': self.grip.fingers('R', rootm @ held)}
        if lead_fingers is not None:
            spec['fingers']['L'] = lead_fingers
        if head_rot is not None:
            spec['head_rot'] = head_rot
        else:
            spec['look'] = look
            spec['level'] = .9
        spec['eyes'] = look
        return spec


def upright_feet(c, stance=.105, yaw=D(5)):
    k = c.k
    return {'L': c.plant('L', stance * k, c.s.head['Foot_L'].y, yaw),
            'R': c.plant('R', -stance * k, c.s.head['Foot_R'].y, -yaw)}


class Idle(Carry):
    """Standing at ease: poised athletic weight shift, breathing, relaxed free arm,
    shading the eyes down the fairway, and a casual shoulder club tap."""
    duration = 6.4
    hand_on_hip = False

    @staticmethod
    def shading(t):
        """How far the free hand rises to shade the eyes (about 1.3-2.7 s in)."""
        return smooth((t - 1.30) / .38) * (1 - smooth((t - 2.30) / .40))

    def pose(self, t):
        b = self.b; d = self.duration; p = t / d
        breath = .5 - .5 * math.cos(TAU * p * 3)
        sway = math.sin(TAU * p)
        plants = upright_feet(self, .115)
        feet = {s: b.foot_pose(s, plants[s], D(7) if s == 'L' else D(-9)) for s in 'LR'}
        # Weight in the left hip (natural contrapposto), easing gently across and back.
        shift = .020 * self.k * (.55 + .45 * sway)
        pel = self.hips0 + V((shift, .008, -.012 - .004 * breath))
        prot = rot_axis(FWD, D(-3.2) * (.55 + .45 * sway)) @ rot_axis(UP, D(3.0) * sway)
        trot = rot_axis(FWD, D(2.2) * (.55 + .45 * sway)) @ rot_axis(LEFT, D(2.0 + .8 * breath)) @ rot_axis(UP, D(-2.0) * sway)
        # Looks: scanning down the fairway, back, then a casual glance down.
        yaw = 34 * smooth((t - 1.2) / .6) * (1 - smooth((t - 2.7) / .7)) - 26 * smooth((t - 3.9) / .5) * (1 - smooth((t - 5.0) / .6))
        pitch = -8 * math.sin(PI * clamp((t - 5.1) / 1.0)) ** 2
        eye = V((0, -.06, 1.58)) * self.k
        look = eye + rot_axis(UP, D(yaw)) @ (rot_axis(LEFT, D(pitch - 3)) @ V((0, -6, 0)))
        stretch = math.sin(PI * clamp((t - 2.9) / 1.0)) ** 2
        trot = rot_axis(LEFT, D(-2.5 * stretch)) @ trot
        tap = sum(math.sin(PI * clamp((t - t0) / .30)) ** 2 for t0 in (4.28, 4.62))
        clav = {'L': (D(1.2 * breath + 4.5 * stretch), D(-2 - 2.5 * stretch)),
                'R': (D(4 + 1.5 * breath + 4 * stretch), D(6 - 2 * stretch))}
        # Natural relaxed athletic hang on the free left arm (zero floating hip-hand gap!).
        probe0 = b.solve(dict(pelvis_pos=pel, pelvis_rot=prot, thorax_rot=trot, feet=feet, clavicle=clav))
        sh_l = probe0['UpperArm_L'].translation
        hand_a, hint_a = self.free_arm('L', sh_l, trot, swing=2.5 + 2.5 * sway, abduct=12.5, elbow=16 + 3.5 * breath, wrist=6)
        def relaxed_l(hand_m):
            return b.relaxed_fingers(hand_m, 'L', amount=.32, spread=.08)
        spec = self.base(pel, prot, trot, feet, look, clav=clav,
                         lead_hand=(hand_a, hint_a), lead_fingers=relaxed_l,
                         club_lift=-11 * tap, club_bob=.004 * self.k * tap)
        # Shading the eyes: during the fairway look the free hand rises smoothly up under the bill.
        tug = self.shading(t)
        if tug > 1e-4:
            pose = b.solve(dict(spec))
            Hm = pose['Head'] @ self.s.rest['Head'].inverted()
            Hr = Hm.to_3x3()
            J = self.J; k = self.k
            eye_mid = (J['eye_L'] + J['eye_R']) / 2
            pinch = Hm @ V((.072 * k, eye_mid.y - .082 * k, eye_mid.z + .044 * k))
            wrist_b = Hm @ V((.152 * k, eye_mid.y - .058 * k, eye_mid.z + .050 * k))
            hand_dir = (pinch - wrist_b).normalized()
            Hb = frame(hand_dir, Hr @ V((.1, .1, 1)))
            qa = hand_a.to_quaternion(); qb = Hb.to_quaternion()
            if qa.dot(qb) < 0:
                qb.negate()
            a_ = hand_a.translation; c_ = wrist_b
            ctrl = (a_ + c_) * .5 + trot @ V((.16 * k, -.08 * k, -.01 * k))
            u = tug
            pos = a_ * (1 - u) ** 2 + ctrl * (2 * u * (1 - u)) + c_ * (u * u)
            M = mat4(qa.slerp(qb, smooth(tug)).to_matrix(), pos)
            hint = V(hint_a).lerp(trot @ V((1, .1, -.7)), tug)
            def fingers(hand_m, tug=tug):
                w = smooth(tug / .35)
                a = mix(.32, .42 - .28 * tug, w); sp = mix(.08, .55 - .30 * tug, w)
                return b.relaxed_fingers(hand_m, 'L', amount=a, spread=sp)
            spec = self.base(pel, prot, trot, feet, look,
                             clav={'L': (clav['L'][0] + D(9) * tug, clav['L'][1] + D(4) * tug), 'R': clav['R']},
                             lead_hand=(M, hint), lead_fingers=fingers,
                             club_lift=-11 * tap, club_bob=.004 * self.k * tap)
        return b.solve(spec)


class Gait(Carry):
    """Walk, jog, backward walk and side steps -- in place, feet planted at speed."""

    def __init__(self, G, kind):
        super().__init__(G)
        self.kind = kind
        k = self.k
        if kind == 'Walk':
            self.duration, self.stride, self.stance = 1.12, 1.30 * k, .62
        elif kind == 'Jog':
            self.duration, self.stride, self.stance = .72, 1.86 * k, .46
        elif kind == 'WalkBackward':
            self.duration, self.stride, self.stance = 1.20, .86 * k, .64
        else:
            self.duration, self.stride, self.stance = 1.20, .82 * k, .64
        self.speed = self.stride / self.duration
        self.direction = {'Walk': (0, -1), 'Jog': (0, -1), 'WalkBackward': (0, 1),
                          'StrafeLeft': (1, 0), 'StrafeRight': (-1, 0)}[kind]

    def foot(self, side, phase):
        """Planted-foot travel and roll for one leg at its own phase."""
        b = self.b; beta = self.stance; S = self.stride
        jog = self.kind == 'Jog'; back = self.kind == 'WalkBackward'
        strafe = self.kind.startswith('Strafe')
        half = beta * S / 2
        if phase < beta:
            u = phase / beta
            along = mix(half, -half, u)                    # moves back under the body
            lift = 0.0
            if strafe or back:
                roll = 0.0 if strafe else mix(D(8), D(-10), smooth((u - .55) / .45))
            else:
                heel = D(-16 if not jog else -6) * (1 - smooth(u / (.16 if not jog else .1)))
                toe = D(38 if not jog else 42) * smooth((u - (.60 if not jog else .82)) / (.40 if not jog else .18))
                roll = heel + toe
            pitch = 0.0
        else:
            u = (phase - beta) / (1 - beta)
            along = mix(-half, half, smoother(u))
            lift = (.11 if not jog else .17) * self.k * math.sin(PI * u) ** (1.4 if not jog else 1.1)
            if jog:
                lift += .06 * self.k * math.sin(PI * clamp(u / .6)) ** 2  # heel kick
            roll = 0.0
            if strafe:
                pitch = 0.0
            elif back:
                pitch = D(-10) * math.sin(PI * u)
            else:
                # Toe-off flexion straightens, then the toes rise for the heel strike.
                pitch = D(38 if not jog else 42) * (1 - smooth(u / .45)) - D(14 if not jog else 8) * smooth((u - .55) / .45)
                toe_release = D(38 if not jog else 42) * (1 - smooth(u / .3))
        sgn = 1 if side == 'L' else -1
        dx, dy = self.direction
        width = (.105 if not jog else .085) * self.k
        if strafe:
            x = sgn * (width + .04 * self.k) + along * dx
            y = self.s.head['Foot_' + side].y
        else:
            x = sgn * width
            y = self.s.head['Foot_' + side].y + (-along if not back else along)
        yaw = sgn * D(6)
        plant = self.plant(side, x, y, yaw)
        self.travel = getattr(self, 'travel', {}); self.travel[side] = along / max(half, 1e-6)
        if phase >= beta and not strafe and not back:
            # Leave the ground still rolled on the ball, then ease into flight.
            u = (phase - beta) / (1 - beta)
            end_roll = D(38 if not jog else 42)
            A = b.foot_pose(side, plant, yaw, roll=end_roll, lift=V((0, 0, lift)))
            B = b.foot_pose(side, plant, yaw, lift=V((0, 0, lift)), pitch=pitch, toe_bend=toe_release)
            w = smooth(u / .38)
            return tuple(mat4(a.to_quaternion().slerp(bb.to_quaternion(), w).to_matrix(), a.translation.lerp(bb.translation, w))
                         for a, bb in zip(A, B))
        return b.foot_pose(side, plant, yaw, roll=roll, lift=V((0, 0, lift)), pitch=pitch)

    def pose(self, t):
        b = self.b; d = self.duration; p = t / d
        jog = self.kind == 'Jog'; strafe = self.kind.startswith('Strafe'); back = self.kind == 'WalkBackward'
        fwd_walk = not (strafe or back)
        feet = {'L': self.foot('L', p % 1), 'R': self.foot('R', (p + .5) % 1)}
        # Pelvis: lowest at double support (walk) / mid-stance (jog), sway over the stance leg.
        if jog:
            bob = -.05 * self.k * math.cos(TAU * 2 * (p - .20))
            base_drop = -.036 * self.k
        else:
            bob = .024 * self.k * math.cos(TAU * 2 * (p - .27))
            base_drop = -.026 * self.k
        sway = (.020 if not jog else .013) * self.k * math.sin(TAU * (p - .06))
        pel = self.hips0 + V((sway if not strafe else .0, 0.0, base_drop + bob))
        lean = 8 if jog else 4 if not back else -2
        # The pelvis turns with the forward leg; the chest counter-turns with the free arm.
        yaw = (6.5 if not jog else 8) * math.cos(TAU * p) * (0 if strafe else 1) * (-1 if back else 1)
        drop = (4.5 if not jog else 3) * math.sin(TAU * (p - .06))
        # A small forward pitch of the chest on each push-off.
        push = (1.2 if not jog else 2.2) * math.cos(TAU * 2 * (p - .1)) * (1 if fwd_walk else 0)
        prot = rot_axis(UP, D(-yaw)) @ rot_axis(FWD, D(drop)) @ rot_axis(LEFT, D(lean * .6))
        trot = rot_axis(UP, D(yaw * .85)) @ rot_axis(LEFT, D(lean + push)) @ rot_axis(FWD, D(-drop * .45))
        if strafe:
            prot = rot_axis(FWD, D(drop * .6)); trot = rot_axis(LEFT, D(2)) @ rot_axis(FWD, D(-drop * .3))
        # The free arm swings against the left leg (forward with the right foot), bending
        # as it comes through; the carrying hand bobs and sways a little.
        lead_fwd = self.travel['L']            # +1 = left foot forward
        swing_amp = (-27 if not jog else -30) * (0 if strafe else 1)
        arm = swing_amp * lead_fwd
        if back:
            arm *= -.55      # walking backward the foot moves the other way along the stride
        forward_share = clamp((arm / (abs(swing_amp) or 1)) * .5 + .5)
        elbow = (16 + 17 * forward_share ** 1.6) if not jog else (84 + 16 * forward_share)
        sway_c = (.024 if not jog else .032) * (1.6 if back else 1) * self.k * (-self.travel['R']) * (0 if strafe else 1) * (-1 if back else 1)
        # The shoulders ride the arm swing: the lead clavicle lifts as its arm comes forward.
        clav_l = (D(2.5 * forward_share), D(-3 + 6 * forward_share)) if fwd_walk else (0.0, 0.0)
        look = V((0, -8, 1.55 * self.k)) if not strafe else V((0, -8, 1.52 * self.k))
        # The club bounces up off the shoulder and comes back to rest on it, never down into it.
        club_bob = ((.009 * (1 - math.cos(TAU * 2 * (p - .08)))) if jog else (.003 * (1 - math.cos(TAU * 2 * (p - .3))))) * self.k
        loose_fist = (lambda hand_m: b.fist(hand_m, 'L', .5)) if jog else None
        spec = self.base(pel, prot, trot, feet, look, lead_swing=arm + (2 if jog else 1), lead_elbow=elbow,
                         club_bob=club_bob, club_sway=sway_c, lead_fingers=loose_fist,
                         clav={'L': clav_l, 'R': (D(4 + (1.5 if jog else .8) * math.cos(TAU * 2 * (p - .1))), D(6))})
        return b.solve(spec)


class Turn(Carry):
    """A quarter turn in two steps; the runtime turns the actor with the same smoothstep."""
    duration = .9

    def __init__(self, G, kind):
        super().__init__(G)
        self.sign = 1 if kind == 'TurnLeft' else -1
        self.angle = self.sign * PI / 2

    def pose(self, t):
        b = self.b; p = t / self.duration
        yaw = self.angle * smooth(p)
        root = Matrix.Rotation(yaw, 4, 'Z')
        # Each foot steps from the start heading to the end heading, the turn-side foot first.
        lead_side = 'L' if self.sign > 0 else 'R'
        feet = {}
        for side in 'LR':
            first = side == lead_side
            a, z = (.06, .52) if first else (.40, .92)
            u = smooth((p - a) / (z - a))
            stance = .11 * self.k
            sgn = 1 if side == 'L' else -1
            start = Matrix.Rotation(0, 3, 'Z'); end = Matrix.Rotation(self.angle, 3, 'Z')
            pos0 = V((sgn * stance, self.s.head['Foot_' + side].y, 0))
            pos1 = end @ pos0
            heading = self.angle * u
            pos = pos0.lerp(pos1, u)
            lift = .07 * self.k * math.sin(PI * u)
            plant_world = self.plant(side, pos.x, pos.y, heading)
            fm, tm = b.foot_pose(side, plant_world, heading, lift=V((0, 0, lift)), pitch=D(8) * math.sin(PI * u))
            inv = root.inverted()
            feet[side] = (inv @ fm, inv @ tm)
        dip = -.012 * self.k * math.sin(PI * p) ** 2
        lean_into = self.sign * D(3) * math.sin(PI * p)
        pel = self.hips0 + V((0, 0, -.018 * self.k + dip))
        prot = rot_axis(UP, self.sign * D(6) * math.sin(PI * p)) @ rot_axis(FWD, -lean_into * .5)
        trot = rot_axis(UP, self.sign * D(12) * math.sin(PI * clamp(p * 1.3))) @ rot_axis(LEFT, D(2))
        # The head leads the turn.
        look_yaw = self.angle * smooth(clamp(p * 1.35)) - yaw
        look = rot_axis(UP, look_yaw) @ V((0, -8, 1.55 * self.k))
        spec = self.base(pel, prot, trot, feet, look, root=root, lead_swing=6 * math.sin(TAU * p))
        return b.solve(spec)


class ClubChange(Carry):
    """The club comes off the shoulder, twirls once as it changes, and goes back."""
    duration = 1.4

    def pose(self, t):
        b = self.b; p = t / self.duration
        plants = upright_feet(self, .11)
        feet = {s: b.foot_pose(s, plants[s], D(6) if s == 'L' else D(-6)) for s in 'LR'}
        down = math.sin(PI * clamp((t - .05) / 1.25)) ** 2
        twirl = TAU * smoother((t - .38) / .72)
        pel = self.hips0 + V((.004, 0, -.014 * self.k))
        trot = rot_axis(LEFT, D(4 + 6 * down)) @ rot_axis(UP, D(-6 * down))
        prot = Matrix.Identity(3)
        look_pt = V((-.05, -.55, 1.05)) * self.k
        look = V((0, -8, 1.5 * self.k)).lerp(look_pt, down)
        spec = self.base(pel, prot, trot, feet, look, lead_swing=4 + 10 * down, lead_elbow=12 + 30 * down,
                         club_lift=-62 * down, club_twirl=twirl)
        return b.solve(spec)


class Celebrate(Carry):
    """A big moment: an anticipation crouch, the fist punched overhead with a hop off
    the toes, a soft landing, two fist pumps, then a proud stand that turns to the
    gallery. The club stays on the trail shoulder throughout."""
    duration = 2.6

    # Lead-hand key poses in chest coordinates (wrist offset from the shoulder,
    # forearm direction, fist closure).
    ARM = {
        'rest': ((.05, .03, -.50), (0, 0, -1), .30),
        'wind': ((.10, .12, -.40), (0, .35, -1), .95),
        'rise': ((.27, -.24, .02), (.1, -.35, 1), 1.0),
        'high': ((.05, -.05, .53), (0, -.08, 1), 1.0),
        'out':  ((.12, -.38, .16), (0, -.35, 1), 1.0),
        'up':   ((.07, -.27, .07), (0, -.22, 1), 1.0),
        'down': ((.08, -.19, -.31), (0, -.62, .22), 1.0),
    }
    ARM_KEYS = [(0, 'rest'), (.20, 'wind'), (.32, 'rise'), (.43, 'high'), (.66, 'high'), (.76, 'out'), (.88, 'down'), (1.02, 'up'),
                (1.18, 'down'), (1.58, 'down'), (2.18, 'rest'), (2.6, 'rest')]

    # Body channels: pelvis height (x k), hop height (x k), heel roll, chest pitch (+ leans
    # forward), chest yaw, look pitch (+ looks down), look yaw, club lift.
    CHANNELS = dict(
        crouch=[(0, 0), (.22, -.075), (.36, 0), (.44, .018), (.66, .01), (.74, -.062), (.88, -.05),
                (1.02, -.022), (1.18, -.056), (1.58, -.03), (2.18, -.012), (2.6, -.012)],
        hop=[(0, 0), (.40, 0), (.50, .052), (.58, .05), (.68, 0), (2.6, 0)],
        heel=[(0, 0), (.24, 0), (.38, 34), (.50, 24), (.62, 16), (.70, 4), (.76, 0), (2.6, 0)],
        pitch=[(0, 0), (.22, 16), (.40, -9), (.62, -6), (.76, 11), (.88, 14), (1.02, 6), (1.18, 14),
               (1.58, 7), (2.18, 1.5), (2.6, 1.5)],
        yaw=[(0, 0), (.88, 7), (1.18, 7), (1.6, 3), (2.05, -9), (2.6, -4)],
        look_p=[(0, -4), (.22, -14), (.42, 16), (.66, 10), (.88, -6), (1.18, -8), (1.6, 2), (2.6, 0)],
        look_y=[(0, 0), (1.6, 0), (2.05, 34), (2.6, 18)],
        lift=[(0, 0), (.22, 6), (.42, -16), (.66, -10), (.9, 0), (2.6, 0)],
    )

    def __init__(self, G):
        super().__init__(G)
        A = self.ARM
        self.wrist = Spline([(t, A[n][0]) for t, n in self.ARM_KEYS])
        self.fore = Spline([(t, A[n][1]) for t, n in self.ARM_KEYS])
        self.fist_s = Spline([(t, A[n][2]) for t, n in self.ARM_KEYS])
        for name, keys in self.CHANNELS.items():
            setattr(self, name, Spline(keys))

    def pose(self, t):
        b = self.b; k = self.k
        plants = upright_feet(self, .12)
        hop = self.hop.scalar(t) * k; heel = D(self.heel.scalar(t))
        feet = {s: b.foot_pose(s, plants[s], D(7) if s == 'L' else D(-7), roll=heel, lift=V((0, 0, hop)))
                for s in 'LR'}
        crouch = self.crouch.scalar(t)
        pitch = self.pitch.scalar(t); yaw = self.yaw.scalar(t)
        # On the toes the ankles rise with the heels: the pelvis rides up with them.
        toe_rise = .045 * k * math.sin(heel) if heel > 0 else 0.0
        pel = self.hips0 + V((.004, .010 * max(0.0, pitch) / 16, crouch * k + hop + toe_rise))
        prot = rot_axis(LEFT, D(pitch * .45)) @ rot_axis(UP, D(yaw * .5))
        trot = rot_axis(LEFT, D(pitch)) @ rot_axis(UP, D(yaw))
        probe = b.solve(dict(pelvis_pos=pel, pelvis_rot=prot, thorax_rot=trot, feet=feet,
                             clavicle={'L': (0, 0), 'R': (D(4), D(6))}))
        sh = probe['UpperArm_L'].translation
        T = trot
        wrist = sh + T @ V(self.wrist(t)) * k
        # The hand follows the solved forearm, bent toward the keyed direction by at
        # most 20 degrees (interpolating directions directly can pass through zero).
        from rig_math import two_bone
        hint = T @ V((1, .25, -.45))          # outward and back: valid along the whole path
        el, wr = two_bone(sh, wrist, self.s.length['UpperArm_L'], self.s.length['Forearm_L'], hint)
        fore = (wr - el).normalized()
        want = T @ V(self.fore(t))
        if want.length > 1e-4:
            want.normalize()
            ang = fore.angle(want)
            d = fore.slerp(want, min(1.0, math.radians(20) / ang)) if ang > 1e-4 else fore
        else:
            d = fore
        H = frame(d, T @ V((1, .25, 0)))
        fist = clamp(self.fist_s.scalar(t))
        def fingers(hand_m):
            return b.fist(hand_m, 'L', fist)
        raise_ = clamp((self.wrist(t)[2] + .3) / .8)
        eye = V((0, -.06, 1.58)) * k
        look = eye + rot_axis(UP, D(self.look_y.scalar(t))) @ (rot_axis(LEFT, D(self.look_p.scalar(t))) @ V((0, -6, 0)))
        spec = self.base(pel, prot, trot, feet, look, lead_hand=(mat4(H, wrist), hint), lead_fingers=fingers,
                         clav={'L': (D(14 * raise_), D(4 * raise_)), 'R': (D(4 + 5 * raise_), D(6))},
                         club_lift=self.lift.scalar(t))
        return b.solve(spec)


class FistPump(Celebrate):
    """A par saved: a short, firm pump of the fist at chest height, and a nod. No hop."""
    duration = 1.9
    # The fist comes up in front of the shoulder before it is pulled down: straight from the
    # wind-up to the pump the hand turned 29 degrees in one sample (the audit's limit is 25).
    ARM_KEYS = [(0, 'rest'), (.24, 'wind'), (.44, 'rise'), (.60, 'out'), (.76, 'down'), (.94, 'up'), (1.12, 'down'),
                (1.36, 'down'), (1.9, 'rest')]
    CHANNELS = dict(
        crouch=[(0, 0), (.24, -.028), (.60, -.02), (.76, -.046), (.94, -.022), (1.12, -.044), (1.36, -.022), (1.9, -.012)],
        hop=[(0, 0), (1.9, 0)],
        heel=[(0, 0), (1.9, 0)],
        pitch=[(0, 0), (.24, 5), (.60, 2), (.76, 12), (.94, 6), (1.12, 12), (1.36, 6), (1.9, 1.5)],
        yaw=[(0, 0), (.76, 5), (1.3, 5), (1.9, 0)],
        look_p=[(0, -4), (.60, -2), (.76, 9), (.94, 2), (1.12, 8), (1.5, -3), (1.9, 0)],
        look_y=[(0, 0), (1.9, 0)],
        lift=[(0, 0), (.24, 3), (.64, -4), (1.05, 0), (1.9, 0)],
    )


class Disappointed(Celebrate):
    """A shot let go: shoulders slump, head shakes visibly (eyes clear beneath visor/cap),
    the free hand opens palm-up ('what was that?'), a resigned sigh to the sky, then settles."""
    duration = 2.9
    ARM = dict(Celebrate.ARM,
               open=((.19, -.27, -.27), (.22, -.80, -.42), .0),
               loose=((.08, .05, -.50), (0, .12, -1), .08))
    ARM_KEYS = [(0, 'rest'), (.40, 'rest'), (.86, 'open'), (1.36, 'open'), (1.84, 'loose'), (2.9, 'rest')]
    CHANNELS = dict(
        crouch=[(0, 0), (.5, -.016), (1.3, -.03), (2.0, -.016), (2.9, -.012)],
        hop=[(0, 0), (2.9, 0)],
        heel=[(0, 0), (2.9, 0)],
        pitch=[(0, 0), (.45, 7), (1.2, 11), (1.75, -3), (2.2, 3), (2.9, 1.5)],
        yaw=[(0, 0), (.8, -8), (1.4, -10), (2.1, -3), (2.9, 0)],
        # Moderate downward pitch (+15 deg max) so eyes and worried brows read clearly beneath cap/visor!
        look_p=[(0, -2), (.5, 13), (1.25, 15), (1.75, -18), (2.05, -15), (2.5, -2), (2.9, 0)],
        look_y=[(0, 0), (.55, -14), (.82, 8), (1.08, -13), (1.34, -3), (1.9, -5), (2.9, 0)],
        lift=[(0, 0), (2.9, 0)],
    )


class ClubTwirl(Carry):
    """Confident tour-pro club twirl after a pure strike: admires the flight, spins the club
    effortlessly in front of the right hip, nods proudly and returns it to the shoulder."""
    duration = 2.1

    def pose(self, t):
        b = self.b; k = self.k
        plants = upright_feet(self, .115)
        feet = {s: b.foot_pose(s, plants[s], D(8) if s == 'L' else D(-8)) for s in 'LR'}
        down = smooth((t - .10) / .38) * (1 - smooth((t - 1.38) / .52))
        twirl = TAU * smoother((t - .46) / .82)
        admire = smooth((t - .08) / .34) * (1 - smooth((t - 1.55) / .45))
        nod = math.sin(PI * clamp((t - 1.05) / .42)) ** 2
        pel = self.hips0 + V((.014 * k * admire, 0, -.012 * k))
        prot = rot_axis(UP, D(8 * admire))
        trot = rot_axis(UP, D(14 * admire)) @ rot_axis(LEFT, D(1.5 - 3.0 * admire))
        eye = V((0, -.06, 1.58)) * k
        look = eye + rot_axis(UP, D(32 * admire)) @ (rot_axis(LEFT, D(-8 * admire + 6 * nod)) @ V((0, -8, 0)))
        spec = self.base(pel, prot, trot, feet, look,
                         lead_swing=3 + 5 * admire, lead_elbow=16 + 10 * admire,
                         club_lift=-54 * down, club_twirl=twirl, club_bob=.003 * k * down)
        return b.solve(spec)


class ReactBigCelebrate(Celebrate):
    """Emphatic Eagle / Hole-in-One celebration: energetic anticipation crouch, athletic joy hop
    with skyward fist punch and raised club, landing into double triumphant pumps & crowd wave."""
    duration = 3.0
    ARM_KEYS = [(0, 'rest'), (.24, 'wind'), (.40, 'rise'), (.54, 'high'), (.82, 'high'), (.96, 'out'),
                (1.12, 'down'), (1.28, 'up'), (1.46, 'down'), (1.66, 'up'), (1.88, 'down'), (2.45, 'rest'), (3.0, 'rest')]
    CHANNELS = dict(
        crouch=[(0, 0), (.26, -.088), (.42, 0), (.52, .022), (.80, .012), (.92, -.072), (1.12, -.055),
                (1.28, -.020), (1.46, -.058), (1.66, -.022), (1.88, -.045), (2.45, -.012), (3.0, -.012)],
        hop=[(0, 0), (.44, 0), (.58, .078), (.70, .074), (.84, 0), (3.0, 0)],
        heel=[(0, 0), (.28, 0), (.44, 38), (.58, 28), (.74, 18), (.86, 4), (.94, 0), (3.0, 0)],
        pitch=[(0, 0), (.26, 17), (.48, -11), (.76, -8), (.94, 12), (1.12, 14), (1.28, 5), (1.46, 14),
               (1.66, 6), (1.88, 9), (2.45, 1.5), (3.0, 1.5)],
        yaw=[(0, 0), (.60, -6), (1.12, 9), (1.50, 9), (1.95, 4), (2.38, -12), (3.0, -4)],
        look_p=[(0, -4), (.26, -12), (.50, -14), (.80, -8), (1.12, 5), (1.46, 6), (1.90, -2), (3.0, 0)],
        look_y=[(0, 0), (1.85, 0), (2.35, 36), (3.0, 14)],
        lift=[(0, 0), (.26, 5), (.52, -22), (.82, -16), (1.15, 0), (3.0, 0)],
    )


class ReactRelieved(Celebrate):
    """Tough par / bunker save relief: brief tense inhale, free hand lifts to lightly tap/wipe
    near the brow, shoulders exhale and drop into a warm relieved nod."""
    duration = 2.4
    ARM = dict(Celebrate.ARM,
               mid=((.22, -.24, -.04), (.05, -.35, 1.0), .18),
               brow=((.16, -.20, .24), (-.32, -.15, .92), .10),
               settle=((.08, -.05, -.46), (0, -.12, -1), .22))
    ARM_KEYS = [(0, 'rest'), (.26, 'rest'), (.54, 'mid'), (.82, 'brow'), (1.22, 'brow'),
                (1.58, 'mid'), (1.96, 'settle'), (2.4, 'rest')]
    CHANNELS = dict(
        crouch=[(0, 0), (.30, -.010), (.85, -.004), (1.35, -.026), (1.95, -.016), (2.4, -.012)],
        hop=[(0, 0), (2.4, 0)],
        heel=[(0, 0), (2.4, 0)],
        pitch=[(0, 0), (.35, 4), (.85, -5), (1.40, 4), (1.95, 2), (2.4, 1.5)],
        yaw=[(0, 0), (.85, -4), (1.50, 5), (2.4, 0)],
        look_p=[(0, -2), (.40, 6), (.95, -9), (1.45, 7), (1.78, -2), (2.4, 0)],
        look_y=[(0, 0), (.90, -8), (1.55, 10), (2.4, 0)],
        lift=[(0, 0), (.85, -5), (1.45, 0), (2.4, 0)],
    )


class ReactFrustrated(Celebrate):
    """Hazard / OB / plugged-lie frustration: sharp recoil, brisk dissatisfied head shake,
    emphatic open-palm 'come on!' gesture, then crisp recovery."""
    duration = 2.5
    ARM = dict(Celebrate.ARM,
               snap=((.24, -.26, -.12), (.25, -.75, -.15), .05),
               out_open=((.27, -.28, -.18), (.35, -.75, -.32), .0),
               drop=((.10, .04, -.50), (.05, .05, -1), .25))
    ARM_KEYS = [(0, 'rest'), (.22, 'rest'), (.54, 'snap'), (.88, 'out_open'), (1.28, 'out_open'),
                (1.68, 'drop'), (2.5, 'rest')]
    CHANNELS = dict(
        crouch=[(0, 0), (.36, -.036), (.90, -.026), (1.50, -.022), (2.5, -.012)],
        hop=[(0, 0), (2.5, 0)],
        heel=[(0, 0), (2.5, 0)],
        pitch=[(0, 0), (.36, 12), (.90, 8), (1.45, 11), (1.95, 3), (2.5, 1.5)],
        yaw=[(0, 0), (.45, -12), (.92, 6), (1.42, -9), (2.5, 0)],
        look_p=[(0, -2), (.40, 12), (.95, 9), (1.55, -8), (2.05, 2), (2.5, 0)],
        look_y=[(0, 0), (.38, -18), (.68, 15), (.98, -15), (1.28, 8), (1.70, -4), (2.5, 0)],
        lift=[(0, 0), (.36, 4), (.95, 0), (2.5, 0)],
    )


CLIP_ORDER = ['Idle', 'Walk', 'WalkBackward', 'StrafeLeft', 'StrafeRight', 'Jog', 'TurnLeft', 'TurnRight',
              'AddressDriver', 'AddressWood', 'AddressIron', 'AddressWedge', 'AddressPutter',
              'SwingDriver', 'SwingWood', 'SwingIron', 'ChipWedge', 'Putt', 'ClubChange', 'Celebrate',
              'FistPump', 'Disappointed',
              'SwingPunch', 'SwingFlop', 'ClubTwirl', 'ReactBigCelebrate', 'ReactRelieved', 'ReactFrustrated']
STROKE_CLUB = {'SwingDriver': 'Driver', 'SwingWood': 'Wood', 'SwingIron': 'Iron', 'ChipWedge': 'Wedge', 'Putt': 'Putter',
               'SwingPunch': 'Punch', 'SwingFlop': 'Flop'}


def make_clip(G, name):
    if name == 'Idle':
        return Idle(G), 'Iron', True
    if name in ('Walk', 'Jog', 'WalkBackward', 'StrafeLeft', 'StrafeRight'):
        return Gait(G, name), 'Iron', True
    if name.startswith('Turn'):
        return Turn(G, name), 'Iron', False
    if name.startswith('Address'):
        cid = name[len('Address'):]
        return Address(G, cid), cid, True
    if name in STROKE_CLUB:
        sw_id = STROKE_CLUB[name]
        st = Stroke(G, sw_id)
        return st, st.sw.cid, False
    if name == 'ClubChange':
        return ClubChange(G), 'Iron', False
    if name == 'ClubTwirl':
        return ClubTwirl(G), 'Iron', False
    if name == 'Celebrate':
        return Celebrate(G), 'Iron', False
    if name == 'ReactBigCelebrate':
        return ReactBigCelebrate(G), 'Iron', False
    if name == 'FistPump':
        return FistPump(G), 'Iron', False
    if name == 'ReactRelieved':
        return ReactRelieved(G), 'Iron', False
    if name == 'Disappointed':
        return Disappointed(G), 'Iron', False
    if name == 'ReactFrustrated':
        return ReactFrustrated(G), 'Iron', False
    raise KeyError(name)
