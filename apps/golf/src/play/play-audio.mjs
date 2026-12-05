/* Spela's soundscape, synthesized live with Web Audio (zero external audio files).

   Includes:
   - Stereo bus with soft procedural open-air outdoor reverb so impacts ring
     naturally across the fairway instead of stopping dry.
   - Dynamic Nordic ambience: layered stereo pine wind, subtle seasonal birdsong
     adapted to the active lighting/weather preset, and gentle rain patter in storm.
   - Rich multi-layer golf acoustics: driver crack + wooden tee snap, forged iron
     compression + turf divot, bunker sand splash, flagstick clank, lip-out rim
     rattle, organic hollow cup drop, heartbeat tension pulse, optional Tour
     gallery reactions, and tactile UI/club cues. */

export function createPlayAudio({ enabled = true, gallery = true } = {}) {
  let ctx = null, out = null, wetSend = null, noise = null, on = enabled, galleryOn = gallery;
  let windGain = null, windFilterL = null, windFilterR = null, rollGain = null, rollFilter = null;
  let rainGain = null, windTarget = 0, presetNow = 'golden', birdTimer = 0;

  function makeOutdoorImpulse(audioCtx) {
    const dur = 0.68, len = Math.floor(audioCtx.sampleRate * dur);
    const buf = audioCtx.createBuffer(2, len, audioCtx.sampleRate);
    let seed = 918273;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const u = i / len;
        // Soft open-air early reflections + smooth warm high-cut decay
        const env = Math.exp(-5.4 * u) * (i < 900 ? i / 900 : 1);
        lp = lp * 0.72 + rand() * 0.28;
        d[i] = lp * env * 0.45;
      }
    }
    return buf;
  }

  function ensure() {
    if (ctx || !on) return ctx;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch { return null; }
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 3.8;
    out = ctx.createGain(); out.gain.value = .78;
    out.connect(comp); comp.connect(ctx.destination);

    // Subtle open-air stereo reverb bus for strikes, pin hits, trunks and gallery
    try {
      const conv = ctx.createConvolver();
      conv.buffer = makeOutdoorImpulse(ctx);
      wetSend = ctx.createGain();
      wetSend.gain.value = 0.24;
      wetSend.connect(conv);
      conv.connect(out);
    } catch { wetSend = null; }

    // Two seconds of white noise, looped by every noisy sound.
    const length = ctx.sampleRate * 2;
    noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < length; i++) { seed = seed * 16807 % 2147483647; data[i] = seed / 1073741823.5 - 1; }

    // Stereo layered wind in pines
    windGain = ctx.createGain(); windGain.gain.value = 0; windGain.connect(out);
    const makeWindChannel = (panVal, baseFreq, lfoHz) => {
      const src = loop();
      const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = baseFreq; filter.Q.value = .65;
      const gust = ctx.createOscillator(), depth = ctx.createGain();
      gust.frequency.value = lfoHz; depth.gain.value = 140;
      gust.connect(depth); depth.connect(filter.frequency); gust.start();
      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner(); pan.pan.value = panVal;
        src.connect(filter); filter.connect(pan); pan.connect(windGain);
      } else {
        src.connect(filter); filter.connect(windGain);
      }
      return filter;
    };
    windFilterL = makeWindChannel(-0.55, 360, 0.09);
    windFilterR = makeWindChannel(0.55, 440, 0.13);

    // Subtle rain bed (only raised during storm)
    const rainSrc = loop();
    const rainFilter = ctx.createBiquadFilter(); rainFilter.type = 'bandpass'; rainFilter.frequency.value = 2600; rainFilter.Q.value = 0.5;
    rainGain = ctx.createGain(); rainGain.gain.value = 0;
    rainSrc.connect(rainFilter); rainFilter.connect(rainGain); rainGain.connect(out);

    // Ball rolling on short grass
    const rollSource = loop();
    rollFilter = ctx.createBiquadFilter(); rollFilter.type = 'bandpass'; rollFilter.frequency.value = 720; rollFilter.Q.value = .8;
    rollGain = ctx.createGain(); rollGain.gain.value = 0;
    rollSource.connect(rollFilter); rollFilter.connect(rollGain); rollGain.connect(out);

    setWind(windTarget);
    scheduleBird();
    return ctx;
  }

  function loop() {
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
    src.loopStart = Math.random(); src.start(0, Math.random() * 1.5);
    return src;
  }
  const ready = () => ctx && on && ctx.state === 'running';

  function routeNode(node, { pan = 0, wet = 0 } = {}) {
    let dest = node;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      dest.connect(p);
      dest = p;
    }
    dest.connect(out);
    if (wet > 0 && wetSend) {
      const wg = ctx.createGain();
      wg.gain.value = wet;
      dest.connect(wg);
      wg.connect(wetSend);
    }
  }

  /** A burst of filtered noise. */
  function hiss(at, { type = 'bandpass', freq = 1000, freqEnd = null, q = 1, gain = .5, attack = .002, decay = .08, hold = 0, pan = 0, wet = 0 }) {
    const src = ctx.createBufferSource(); src.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, at); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), at + attack + hold + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.setValueAtTime(gain, at + attack + hold);
    g.gain.exponentialRampToValueAtTime(.0005, at + attack + hold + decay);
    src.connect(f); f.connect(g); routeNode(g, { pan, wet });
    const length = attack + hold + decay + .05;
    src.start(at, Math.random() * Math.max(0, 1.9 - length)); src.stop(at + length);
  }
  /** A struck tone. */
  function tone(at, { freq = 440, freqEnd = null, type = 'sine', gain = .3, attack = .001, decay = .1, pan = 0, wet = 0 }) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, at);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), at + attack + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(.0005, at + attack + decay);
    o.connect(g); routeNode(g, { pan, wet });
    o.start(at); o.stop(at + attack + decay + .05);
  }

  function playNordicBird() {
    if (!ready()) return;
    if (presetNow === 'storm' || presetNow === 'winter' || presetNow === 'bluehour') return;
    const t = ctx.currentTime + 0.04;
    const pan = (Math.random() - 0.5) * 1.4;
    const vol = (presetNow === 'dawn' || presetNow === 'summer' ? 0.026 : 0.017) * (0.7 + Math.random() * 0.6);
    const base = 2400 + Math.random() * 1400;
    const notes = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < notes; i++) {
      const at = t + i * (0.11 + Math.random() * 0.06);
      const up = Math.random() > 0.45 ? 1.18 : 0.86;
      tone(at, { freq: base * (0.94 + Math.random() * 0.14), freqEnd: base * up, gain: vol, attack: 0.014, decay: 0.085, pan, wet: 0.55 });
    }
  }

  function scheduleBird() {
    clearTimeout(birdTimer);
    if (!on) return;
    const waitMs = presetNow === 'dawn' ? (4500 + Math.random() * 5500) : (8500 + Math.random() * 11000);
    birdTimer = setTimeout(() => {
      playNordicBird();
      scheduleBird();
    }, waitMs);
  }

  function setWind(ms) {
    windTarget = ms;
    if (!ctx) return;
    const level = ms > .3 ? Math.min(.20, .022 + ms * .015) : .011;
    windGain.gain.setTargetAtTime(on ? level : 0, ctx.currentTime, .8);
    windFilterL.frequency.setTargetAtTime(290 + ms * 42, ctx.currentTime, .8);
    windFilterR.frequency.setTargetAtTime(380 + ms * 48, ctx.currentTime, .8);
    if (rainGain) rainGain.gain.setTargetAtTime(on && presetNow === 'storm' ? 0.045 : 0, ctx.currentTime, 1.0);
  }

  const onVisibility = () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (on) ctx.resume(); };
  globalThis.document?.addEventListener('visibilitychange', onVisibility);

  return {
    /** Call from a user gesture: makes or wakes the audio. */
    unlock() { if (!on) return; ensure(); if (ctx?.state === 'suspended' && !document.hidden) ctx.resume(); },
    get enabled() { return on; },
    setEnabled(value) {
      on = Boolean(value);
      if (on) { ensure(); ctx?.resume(); setWind(windTarget); scheduleBird(); }
      else {
        clearTimeout(birdTimer);
        if (ctx) {
          windGain.gain.setTargetAtTime(0, ctx.currentTime, .05);
          rollGain.gain.setTargetAtTime(0, ctx.currentTime, .05);
          if (rainGain) rainGain.gain.setTargetAtTime(0, ctx.currentTime, .05);
        }
      }
    },
    setGallery(value) { galleryOn = Boolean(value); },
    setAmbience({ preset = 'golden' } = {}) {
      presetNow = preset || 'golden';
      if (ctx && rainGain) rainGain.gain.setTargetAtTime(on && presetNow === 'storm' ? 0.045 : 0, ctx.currentTime, 1.0);
    },
    wind(ms) { setWind(Number(ms) || 0); },
    /** The club meeting the ball. kind: driver|wood|iron|wedge|putter; pure: 0..1; lie: surface. */
    strike(kind, { pure = .5, power = 1, lie = 'fairway' } = {}) {
      if (!ready()) return;
      const t = ctx.currentTime + .005, p = Math.max(.15, Math.min(1.1, power));
      if (kind === 'putter') {
        tone(t, { freq: 1120, freqEnd: 940, gain: .30 * p + .08, decay: .042, wet: .12 });
        tone(t, { freq: 2580, gain: .08 * p, decay: .018 });
        hiss(t, { freq: 1850, q: 2, gain: .11 * p, decay: .02 });
        return;
      }
      if (lie === 'sand' || lie === 'waste') {
        hiss(t, { freq: 1350, freqEnd: 560, q: .55, gain: .82 * p, attack: .004, decay: .36, wet: .32 });
        hiss(t + .018, { freq: 2900, freqEnd: 1400, q: .9, gain: .35 * p, attack: .006, decay: .24 });
        tone(t, { freq: 130, freqEnd: 85, gain: .28 * p, decay: .11 });
        return;
      }
      const v = .35 + .65 * p;
      if (kind === 'driver' || kind === 'wood') {
        // Titanium/composite hollow crack + sub punch + wooden tee snap
        hiss(t, { freq: 4400, freqEnd: 2800, q: 1.0, gain: .88 * v, decay: .085, wet: .48 });
        tone(t, { freq: kind === 'driver' ? 1920 : 2180, freqEnd: 1420, type: 'triangle', gain: .34 * v, decay: .068, wet: .42 });
        tone(t, { freq: kind === 'driver' ? 3150 : 3450, freqEnd: 2700, type: 'sine', gain: .14 * v * pure, decay: .08, wet: .35 });
        tone(t, { freq: 165, freqEnd: 110, gain: .32 * v, decay: .08 });
        if (lie === 'tee') tone(t + .006, { freq: 3900, freqEnd: 2200, type: 'triangle', gain: .14 * v, decay: .018 });
      } else {
        const wedge = kind === 'wedge';
        // Crisp forged-iron compression click + lush turf divot rip
        hiss(t, { freq: wedge ? 2650 : 3250, freqEnd: 1900, q: 1.4, gain: (wedge ? .58 : .78) * v, decay: .058, wet: .38 });
        tone(t, { freq: wedge ? 2150 : 2520, freqEnd: 1800, gain: .21 * v, decay: .03, wet: .28 });
        if (lie !== 'tee') {
          hiss(t + .010, { type: 'lowpass', freq: 860, freqEnd: 340, gain: .52 * v, attack: .004, decay: .16, wet: .16 });
        } else {
          tone(t + .005, { freq: 3600, freqEnd: 2100, type: 'triangle', gain: .10 * v, decay: .016 });
        }
        tone(t, { freq: 125, freqEnd: 82, gain: .26 * v, decay: .105 });
      }
      if (pure > .84) tone(t, { freq: 3450, freqEnd: 3100, gain: .11, decay: .09, wet: .4 });
    },
    /** The club through the air, peaking `inSeconds` from now (at impact). */
    whoosh(inSeconds = .3, power = 1) {
      if (!ready() || power < .12) return;
      const t = ctx.currentTime, rise = Math.max(.08, inSeconds);
      hiss(t, { freq: 380, freqEnd: 2450, q: 1.5, gain: .11 + .26 * Math.min(1, power), attack: rise, decay: .17, wet: .12 });
    },
    bounce(surface, speed = 5, pan = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + .003, v = Math.max(.06, Math.min(1, speed / 14));
      if (surface === 'sand' || surface === 'waste') { hiss(t, { freq: 1650, freqEnd: 920, q: .75, gain: .54 * v, decay: .16, pan, wet: .18 }); return; }
      if (surface === 'path') { tone(t, { freq: 980, gain: .32 * v, decay: .03, pan, wet: .2 }); hiss(t, { freq: 3300, gain: .42 * v, decay: .022, pan }); return; }
      if (surface === 'rough' || surface === 'forest') {
        hiss(t, { type: 'lowpass', freq: 380, gain: .42 * v, decay: .085, pan });
        hiss(t, { freq: 2500, gain: .14 * v, decay: .06, pan });
        return;
      }
      tone(t, { freq: 82 + 48 * v, freqEnd: 62, gain: .46 * v, decay: .065, pan, wet: .15 });
      hiss(t, { type: 'lowpass', freq: 540, gain: .45 * v, decay: .055, pan });
    },
    trunk(pan = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + .003;
      tone(t, { freq: 350, freqEnd: 240, gain: .52, decay: .11, pan, wet: .42 });
      tone(t, { freq: 720, gain: .22, decay: .055, pan, wet: .3 });
      hiss(t, { freq: 920, q: 2.8, gain: .36, decay: .075, pan, wet: .3 });
    },
    bulkhead(kind = 'timber', speed = 8, pan = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + .003, v = Math.max(.12, Math.min(1, speed / 14));
      if (kind === 'stone') {
        tone(t, { freq: 1320, freqEnd: 980, gain: .42 * v, decay: .045, pan, wet: .35 });
        hiss(t, { freq: 3400, q: 1.8, gain: .48 * v, decay: .03, pan, wet: .25 });
      } else {
        tone(t, { freq: 290, freqEnd: 210, gain: .55 * v, decay: .09, pan, wet: .3 });
        tone(t, { freq: 620, gain: .22 * v, decay: .04, pan });
        hiss(t, { freq: 820, q: 2.5, gain: .32 * v, decay: .06, pan });
      }
    },
    leaves(pan = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + .003;
      hiss(t, { type: 'highpass', freq: 2300, gain: .30, attack: .02, decay: .38, pan, wet: .25 });
      hiss(t + .05, { freq: 5000, gain: .16, attack: .01, decay: .24, pan });
    },
    /** Metallic / fiberglass flagstick clank. */
    pin(speed = 6, pan = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + .003, v = Math.max(.22, Math.min(1, speed / 10));
      tone(t, { freq: 1640, freqEnd: 1580, type: 'triangle', gain: .34 * v, decay: .14, pan, wet: .48 });
      tone(t, { freq: 2980, freqEnd: 2860, type: 'sine', gain: .18 * v, decay: .09, pan, wet: .42 });
      hiss(t, { freq: 3800, q: 3.2, gain: .30 * v, decay: .035, pan, wet: .3 });
    },
    /** Painful cup-rim rattle when a putt lips out. */
    lipout(speed = 1.6, pan = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + .003, v = Math.max(.35, Math.min(1, speed / 2.2));
      tone(t, { freq: 1480, freqEnd: 1120, type: 'triangle', gain: .24 * v, decay: .032, pan, wet: .22 });
      tone(t + .048, { freq: 1180, freqEnd: 880, type: 'triangle', gain: .18 * v, decay: .038, pan, wet: .22 });
      hiss(t, { freq: 1900, q: 2.4, gain: .18 * v, decay: .05, pan });
    },
    /** Organic hollow cup rattle and deep drop. */
    cup(pan = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + .003;
      tone(t, { freq: 1580, freqEnd: 1320, type: 'triangle', gain: .18, decay: .024, pan, wet: .22 });
      tone(t + .046, { freq: 1340, freqEnd: 1060, type: 'triangle', gain: .16, decay: .028, pan, wet: .22 });
      tone(t + .095, { freq: 980, freqEnd: 740, type: 'triangle', gain: .14, decay: .032, pan, wet: .22 });
      hiss(t + .02, { freq: 1600, q: 2.0, gain: .16, decay: .09, pan, wet: .2 });
      tone(t + .145, { freq: 290, freqEnd: 195, gain: .44, decay: .22, pan, wet: .32 });
    },
    splash(pan = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + .003;
      hiss(t, { type: 'lowpass', freq: 2400, freqEnd: 420, gain: .64, attack: .008, decay: .75, pan, wet: .35 });
      for (let i = 0; i < 5; i++) tone(t + .10 + i * .085 + Math.random() * .04, { freq: 580 + Math.random() * 440, freqEnd: 1180, gain: .06, decay: .055, pan: pan + (Math.random() - .5) * .3, wet: .2 });
    },
    /** EA-style Heartbeat Moment double pulse. */
    heartbeat() {
      if (!ready()) return;
      const t = ctx.currentTime + .005;
      tone(t, { freq: 64, freqEnd: 42, gain: .38, attack: .012, decay: .14 });
      tone(t + .19, { freq: 56, freqEnd: 38, gain: .28, attack: .012, decay: .16 });
    },
    /** Subtle optional Tour Gallery crowd reactions (applause, cheers, collective ooh). */
    gallery(kind = 'approach') {
      if (!ready() || !galleryOn) return;
      const t = ctx.currentTime + .05;
      if (kind === 'lipout' || kind === 'pin') {
        // Collective soft "oooh!" murmur across stereo field
        tone(t, { freq: 340, freqEnd: 240, type: 'sine', gain: .065, attack: .12, decay: .65, pan: -0.25, wet: .6 });
        tone(t + .02, { freq: 410, freqEnd: 290, type: 'sine', gain: .055, attack: .14, decay: .68, pan: 0.25, wet: .6 });
        hiss(t, { freq: 780, freqEnd: 520, q: 1.4, gain: .08, attack: .14, decay: .65, wet: .55 });
        return;
      }
      const big = kind === 'eagle';
      const dur = big ? 2.4 : kind === 'birdie' ? 1.65 : 1.15;
      const gain = big ? 0.17 : kind === 'birdie' ? 0.12 : 0.085;
      // Stereo diffused applause bed + crisp hand-clap scatter
      hiss(t, { freq: 1450, freqEnd: 1100, q: 0.7, gain, attack: .22, hold: dur * 0.4, decay: dur * 0.6, pan: -0.35, wet: .6 });
      hiss(t + .04, { freq: 1850, freqEnd: 1280, q: 0.8, gain: gain * 0.9, attack: .25, hold: dur * 0.35, decay: dur * 0.65, pan: 0.35, wet: .6 });
      const claps = big ? 16 : 9;
      for (let i = 0; i < claps; i++) {
        hiss(t + 0.08 + i * (dur / claps) * 0.75 + Math.random() * 0.05, {
          freq: 1600 + Math.random() * 1400, q: 1.4, gain: gain * 0.48, decay: .028, pan: (Math.random() - 0.5) * 1.1, wet: .4,
        });
      }
      if (big) {
        tone(t + .08, { freq: 520, freqEnd: 640, gain: .06, attack: .18, decay: 1.1, pan: -0.2, wet: .65 });
        tone(t + .12, { freq: 660, freqEnd: 790, gain: .05, attack: .2, decay: 1.0, pan: 0.2, wet: .65 });
      }
    },
    /** Subtle tactile cues: metallic club swap, UI tick, or 3:1 sweet-spot shimmer. */
    ui(kind = 'tick') {
      if (!ready()) return;
      const t = ctx.currentTime + .002;
      if (kind === 'club') {
        tone(t, { freq: 2450, freqEnd: 2100, type: 'triangle', gain: .055, decay: .045, wet: .2 });
        tone(t + .022, { freq: 3180, freqEnd: 2900, type: 'sine', gain: .032, decay: .035, wet: .15 });
      } else if (kind === 'sweet') {
        tone(t, { freq: 1175, gain: .075, attack: .006, decay: .18, wet: .35 });
        tone(t + .045, { freq: 1568, gain: .065, attack: .006, decay: .24, wet: .35 });
      } else {
        tone(t, { freq: 880, freqEnd: 720, gain: .035, decay: .02 });
      }
    },
    /** A putt's roll: its loudness follows the ball's speed (0 stops it). */
    roll(speed) {
      if (!ctx || !rollGain) return;
      const level = on ? Math.min(.16, Math.max(0, speed) * .05) : 0;
      rollGain.gain.setTargetAtTime(level, ctx.currentTime, .05);
      rollFilter.frequency.setTargetAtTime(500 + Math.min(4, speed) * 120, ctx.currentTime, .05);
    },
    /** Warm harmonic chord for a hole played at par or better. */
    chime(good = true) {
      if (!ready()) return;
      const t = ctx.currentTime + .02;
      tone(t, { freq: 587.3, gain: .10, attack: .012, decay: .55, pan: -0.15, wet: .45 });
      tone(t + .11, { freq: good ? 740 : 659.3, gain: .10, attack: .012, decay: .62, pan: 0.15, wet: .45 });
      if (good) tone(t + .22, { freq: 880, gain: .11, attack: .015, decay: .85, wet: .5 });
    },
    dispose() {
      clearTimeout(birdTimer);
      globalThis.document?.removeEventListener('visibilitychange', onVisibility);
      ctx?.close?.(); ctx = null;
    },
  };
}
