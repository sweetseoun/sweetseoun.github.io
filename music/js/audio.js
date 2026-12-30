/* ============================================================
   스위트서누 뮤직 — audio engine
   - pure Web Audio graph (works in the app WebView and in Node
     tests through `web-audio-engine`'s OfflineAudioContext)
   - one graph builder for live playback and offline WAV render
   ============================================================ */
(function (root) {
  'use strict';

  var HM = root.HM || (root.HM = {});

  /* ---------------------------------------------------------- theory */

  var KEY_OFFSET = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var SCALES = {
    major: [0, 2, 4, 5, 7, 9, 11],
    minor: [0, 2, 3, 5, 7, 8, 10]
  };
  var CHORDS = {
    maj: [0, 4, 7],
    min: [0, 3, 7],
    maj7: [0, 4, 7, 11],
    min7: [0, 3, 7, 10],
    '7': [0, 4, 7, 10],
    sus4: [0, 5, 7],
    dim: [0, 3, 6],
    add9: [0, 4, 7, 14]
  };
  var CHORD_LABEL = {
    maj: '', min: 'm', maj7: 'M7', min7: 'm7', '7': '7', sus4: 'sus4', dim: 'dim', add9: 'add9'
  };

  function clamp(v, lo, hi) {
    v = Number(v);
    if (!isFinite(v)) v = lo;
    return Math.max(lo, Math.min(hi, v));
  }

  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  function noteName(midi) {
    return NOTE_NAMES[((midi % 12) + 12) % 12];
  }

  /** scale degree (0-based, may exceed the octave) -> midi note */
  function scaleMidi(key, scale, degree, octave) {
    var steps = SCALES[scale] || SCALES.major;
    var oct = Math.floor(degree / steps.length);
    var d = ((degree % steps.length) + steps.length) % steps.length;
    return 12 * (octave + 1 + oct) + (KEY_OFFSET[key] || 0) + steps[d];
  }

  function chordMidi(key, scale, degree, quality, octave) {
    var root = scaleMidi(key, scale, degree, octave);
    var iv = CHORDS[quality] || CHORDS.maj;
    var out = [];
    for (var i = 0; i < iv.length; i++) out.push(root + iv[i]);
    return out;
  }

  function chordName(key, scale, degree, quality) {
    var root = scaleMidi(key, scale, degree, 3);
    return noteName(root) + (CHORD_LABEL[quality] == null ? '' : CHORD_LABEL[quality]);
  }

  /* ------------------------------------------------------ mood presets */

  var MOODS = {
    '감성 발라드': {
      bpm: 76, key: 'C', scale: 'major',
      progression: [[0, 'maj7'], [4, 'sus4'], [5, 'min7'], [3, 'maj7']],
      style: {
        padWave: 'triangle', padCutoff: 1900, padAttack: 0.5, padLevel: 0.20, padOct: 4, padPulse: [0],
        bassWave: 'sine', bassLevel: 0.145, bassCutoff: 520, bassPattern: [{ s: 0, l: 7 }, { s: 8, l: 7 }],
        leadWave: 'sine', leadLevel: 0.22, leadCutoff: 2400, leadAttack: 0.03,
        kick: 0.85, snare: 0.34, hat: 0.12, swing: 0, delay: 0.22, vinyl: 0, energy: 1
      },
      melody: [[4, 0, 3], [5, 4, 2], [4, 6, 2], [2, 8, 4], [3, 12, 2], [2, 14, 2]],
      drums: {
        kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0],
        snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
        hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0]
      }
    },
    '시티팝': {
      bpm: 112, key: 'A', scale: 'major',
      progression: [[3, 'maj7'], [4, '7'], [2, 'min7'], [5, 'min7']],
      style: {
        padWave: 'sawtooth', padCutoff: 2600, padAttack: 0.12, padLevel: 0.125, padOct: 4, padPulse: [0, 6, 10],
        bassWave: 'triangle', bassLevel: 0.145, bassCutoff: 700,
        bassPattern: [{ s: 0, l: 2 }, { s: 2, l: 2 }, { s: 4, l: 2 }, { s: 6, l: 2 }, { s: 8, l: 2 }, { s: 10, l: 2 }, { s: 12, l: 2 }, { s: 14, l: 2 }],
        leadWave: 'triangle', leadLevel: 0.21, leadCutoff: 3200, leadAttack: 0.02,
        kick: 0.9, snare: 0.38, hat: 0.17, swing: 0, delay: 0.19, vinyl: 0, energy: 1.1
      },
      melody: [[5, 0, 2], [7, 2, 2], [5, 4, 2], [4, 6, 2], [5, 8, 2], [4, 10, 2], [2, 12, 3], [4, 15, 1]],
      drums: {
        kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0],
        snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
        hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1]
      }
    },
    '어쿠스틱': {
      bpm: 92, key: 'G', scale: 'major',
      progression: [[0, 'maj'], [4, 'maj'], [5, 'min'], [3, 'maj']],
      style: {
        padWave: 'triangle', padCutoff: 2400, padAttack: 0.08, padLevel: 0.15, padOct: 4, padPulse: [0, 3, 6, 8, 11, 14],
        bassWave: 'triangle', bassLevel: 0.135, bassCutoff: 900, bassPattern: [{ s: 0, l: 4 }, { s: 8, l: 4 }],
        leadWave: 'triangle', leadLevel: 0.22, leadCutoff: 3000, leadAttack: 0.008, pluck: true,
        kick: 0.65, snare: 0.24, hat: 0.10, swing: 0.04, delay: 0.12, vinyl: 0, energy: 0.95
      },
      melody: [[2, 0, 2], [3, 2, 2], [4, 4, 2], [6, 6, 2], [4, 8, 2], [3, 10, 2], [2, 12, 2], [0, 14, 2]],
      drums: {
        kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
        snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
        hat: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1]
      }
    },
    '로파이': {
      bpm: 72, key: 'F', scale: 'major',
      progression: [[1, 'min7'], [4, '7'], [0, 'maj7'], [5, 'min7']],
      style: {
        padWave: 'triangle', padCutoff: 1300, padAttack: 0.28, padLevel: 0.20, padOct: 4, padPulse: [0, 10],
        bassWave: 'sine', bassLevel: 0.14, bassCutoff: 380, bassPattern: [{ s: 0, l: 6 }, { s: 8, l: 6 }],
        leadWave: 'sine', leadLevel: 0.19, leadCutoff: 1700, leadAttack: 0.05,
        kick: 0.78, snare: 0.26, hat: 0.10, swing: 0.16, delay: 0.26, vinyl: 0.022, energy: 0.9
      },
      melody: [[4, 0, 4], [3, 6, 2], [2, 8, 4], [0, 12, 4]],
      drums: {
        kick: [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0],
        snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
        hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0]
      }
    },
    '신스팝': {
      bpm: 124, key: 'D', scale: 'minor',
      progression: [[0, 'min'], [5, 'maj'], [2, 'maj'], [6, 'maj']],
      style: {
        padWave: 'sawtooth', padCutoff: 3000, padAttack: 0.06, padLevel: 0.105, padOct: 4, padPulse: [0, 4, 8, 12],
        bassWave: 'sawtooth', bassLevel: 0.125, bassCutoff: 620,
        bassPattern: [{ s: 0, l: 1 }, { s: 1, l: 1 }, { s: 2, l: 1 }, { s: 3, l: 1 }, { s: 4, l: 1 }, { s: 5, l: 1 }, { s: 6, l: 1 }, { s: 7, l: 1 }, { s: 8, l: 1 }, { s: 9, l: 1 }, { s: 10, l: 1 }, { s: 11, l: 1 }, { s: 12, l: 1 }, { s: 13, l: 1 }, { s: 14, l: 1 }, { s: 15, l: 1 }],
        leadWave: 'sawtooth', leadLevel: 0.15, leadCutoff: 3600, leadAttack: 0.012,
        kick: 1.0, snare: 0.44, hat: 0.20, swing: 0, delay: 0.20, vinyl: 0, energy: 1.15
      },
      melody: [[4, 0, 2], [4, 2, 1], [6, 3, 1], [4, 4, 2], [2, 6, 2], [4, 8, 2], [4, 10, 1], [5, 11, 1], [4, 12, 2], [2, 14, 2]],
      drums: {
        kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
        snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
        hat: [0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2]
      }
    }
  };

  var MOOD_NAMES = ['감성 발라드', '시티팝', '어쿠스틱', '로파이', '신스팝'];

  function moodOf(name) {
    return MOODS[name] || MOODS['감성 발라드'];
  }

  /* --------------------------------------------------------- helpers */

  function stepSeconds(song) {
    /* v1.3.0: 재생 속도(rate)는 재생용 복사본에만 실린다 — 곡의 BPM은 그대로 */
    var bpm = clamp(song.bpm, 60, 160) * clamp(Number(song.rate) || 1, 0.25, 4);
    return (60 / Math.max(20, Math.min(400, bpm))) / 4;
  }

  function barSeconds(song) {
    return stepSeconds(song) * 16;
  }

  function totalBars(song) {
    var len = (song.progression && song.progression.length) || 4;
    return len * (song.repeat || 2);
  }

  function songDuration(song) {
    return totalBars(song) * barSeconds(song);
  }

  function seededRandom(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function noiseBuffer(ctx, seconds, seed) {
    var cache = ctx.__hmNoise;
    if (cache && cache[seconds + ':' + seed]) return cache[seconds + ':' + seed];
    var sr = ctx.sampleRate;
    var len = Math.max(1, Math.floor(sr * seconds));
    var buf = ctx.createBuffer(1, len, sr);
    var data = buf.getChannelData(0);
    var rnd = seededRandom(seed || 20261201);
    for (var i = 0; i < len; i++) data[i] = rnd() * 2 - 1;
    cache = ctx.__hmNoise || (ctx.__hmNoise = {});
    cache[seconds + ':' + seed] = buf;
    return buf;
  }

  function panner(ctx, pan) {
    if (typeof ctx.createStereoPanner !== 'function') return null;
    var p = ctx.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    return p;
  }

  function setParam(p, value, time) {
    try {
      if (p.setValueAtTime) p.setValueAtTime(value, time);
      else p.value = value;
    } catch (e) {
      p.value = value;
    }
  }

  function ramp(p, value, time) {
    try {
      p.exponentialRampToValueAtTime(Math.max(0.00001, value), time);
    } catch (e) {
      p.value = value;
    }
  }

  /* -------------------------------------------------------- instrument */

  function padChord(ctx, dest, when, dur, notes, st, levelScale, pan) {
    var g = ctx.createGain();
    var level = st.padLevel * (levelScale == null ? 1 : levelScale);
    var attack = Math.min(st.padAttack, dur * 0.4);
    g.gain.setValueAtTime(0.00001, when);
    ramp(g, level, when + attack);
    g.gain.setValueAtTime(level, when + dur * 0.65);
    ramp(g, 0.00001, when + dur + 0.35);

    var filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = st.padCutoff;
    filt.Q.value = 0.5;

    var p = panner(ctx, pan == null ? -0.15 : pan);
    var tail = p || g;
    if (p) p.connect(g);

    for (var i = 0; i < notes.length; i++) {
      var m = notes[i];
      var vg = ctx.createGain();
      vg.gain.value = 0.5 / Math.sqrt(notes.length);
      vg.connect(filt);

      var o1 = ctx.createOscillator();
      o1.type = st.padWave;
      o1.frequency.value = midiToFreq(m);
      o1.detune.value = -6;
      o1.connect(vg);
      o1.start(when);
      o1.stop(when + dur + 0.4);

      var o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.value = midiToFreq(m);
      o2.detune.value = 7;
      var vg2 = ctx.createGain();
      vg2.gain.value = 0.35;
      o2.connect(vg2);
      vg2.connect(filt);
      o2.start(when);
      o2.stop(when + dur + 0.4);
    }
    filt.connect(tail);
    g.connect(dest);
    return g;
  }

  function bassNote(ctx, dest, when, dur, midi, st, levelScale) {
    var g = ctx.createGain();
    var level = st.bassLevel * (levelScale == null ? 1 : levelScale);
    g.gain.setValueAtTime(0.00001, when);
    ramp(g, level, when + 0.025);
    g.gain.setValueAtTime(level * 0.82, when + Math.min(dur * 0.6, 0.5));
    ramp(g, 0.00001, when + dur);

    var filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = st.bassCutoff;
    filt.Q.value = 0.9;

    var rumbleCut = ctx.createBiquadFilter();
    rumbleCut.type = 'highpass';
    rumbleCut.frequency.value = 38;
    rumbleCut.Q.value = 0.7;

    var o = ctx.createOscillator();
    o.type = st.bassWave;
    o.frequency.value = midiToFreq(midi);

    var sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = midiToFreq(midi - 12);
    var sg = ctx.createGain();
    sg.gain.value = 0.18;
    sub.connect(sg);

    o.connect(filt);
    sg.connect(filt);
    filt.connect(rumbleCut);
    rumbleCut.connect(g);
    g.connect(dest);
    o.start(when);
    o.stop(when + dur + 0.05);
    sub.start(when);
    sub.stop(when + dur + 0.05);
  }

  function leadNote(ctx, dest, when, dur, midi, st, levelScale) {
    var g = ctx.createGain();
    var level = st.leadLevel * (levelScale == null ? 1 : levelScale);
    var a = st.leadAttack || 0.02;
    var d = st.pluck ? Math.min(dur * 0.9, 0.5) : Math.min(dur * 0.8, 0.9);

    g.gain.setValueAtTime(0.00001, when);
    ramp(g, level, when + a);
    if (st.pluck) {
      ramp(g, 0.00001, when + a + d);
    } else {
      g.gain.setValueAtTime(level * 0.72, when + a + 0.09);
      g.gain.setValueAtTime(level * 0.66, when + Math.max(a + 0.1, when + dur - 0.05));
      ramp(g, 0.00001, when + dur + 0.2);
    }

    var filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(st.leadCutoff, when);
    ramp(filt, Math.max(700, st.leadCutoff * 0.55), when + Math.min(0.35, dur));
    filt.Q.value = 1.1;

    var o = ctx.createOscillator();
    o.type = st.leadWave;
    o.frequency.value = midiToFreq(midi);
    var o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = midiToFreq(midi);
    o2.detune.value = 4;
    var g2 = ctx.createGain();
    g2.gain.value = 0.3;

    var p = panner(ctx, 0.14);
    o.connect(filt);
    o2.connect(g2);
    g2.connect(filt);
    filt.connect(g);
    if (p) {
      g.connect(p);
      p.connect(dest);
    } else {
      g.connect(dest);
    }
    o.start(when);
    o.stop(when + dur + 0.25);
    o2.start(when);
    o2.stop(when + dur + 0.25);
    return g;
  }

  function kickHit(ctx, dest, when, level) {
    var o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, when);
    ramp(o, 46, when + 0.12);
    var g = ctx.createGain();
    g.gain.setValueAtTime(level, when);
    ramp(g, 0.00001, when + 0.34);
    o.connect(g);
    g.connect(dest);
    o.start(when);
    o.stop(when + 0.4);

    var n = ctx.createBufferSource();
    n.buffer = noiseBuffer(ctx, 0.08, 7);
    var nf = ctx.createBiquadFilter();
    nf.type = 'highpass';
    nf.frequency.value = 1200;
    var ng = ctx.createGain();
    ng.gain.setValueAtTime(level * 0.35, when);
    ramp(ng, 0.00001, when + 0.02);
    n.connect(nf);
    nf.connect(ng);
    ng.connect(dest);
    n.start(when);
    n.stop(when + 0.05);
  }

  function snareHit(ctx, dest, when, level) {
    var n = ctx.createBufferSource();
    n.buffer = noiseBuffer(ctx, 0.3, 11);
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 0.8;
    var g = ctx.createGain();
    g.gain.setValueAtTime(level, when);
    ramp(g, 0.00001, when + 0.19);
    n.connect(bp);
    bp.connect(g);
    g.connect(dest);
    n.start(when);
    n.stop(when + 0.24);

    var o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(196, when);
    var og = ctx.createGain();
    og.gain.setValueAtTime(level * 0.4, when);
    ramp(og, 0.00001, when + 0.12);
    o.connect(og);
    og.connect(dest);
    o.start(when);
    o.stop(when + 0.15);
  }

  function hatHit(ctx, dest, when, level, open) {
    var n = ctx.createBufferSource();
    n.buffer = noiseBuffer(ctx, 0.4, 13);
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7800;
    var g = ctx.createGain();
    g.gain.setValueAtTime(level, when);
    ramp(g, 0.00001, when + (open ? 0.18 : 0.045));
    var p = panner(ctx, 0.28);
    n.connect(hp);
    hp.connect(g);
    if (p) { g.connect(p); p.connect(dest); } else g.connect(dest);
    n.start(when);
    n.stop(when + (open ? 0.24 : 0.08));
  }

  function vinylBed(ctx, dest, when, dur, level) {
    var n = ctx.createBufferSource();
    n.buffer = noiseBuffer(ctx, 3, 23);
    n.loop = true;
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 500;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.00001, when);
    ramp(g, level, when + 0.6);
    g.gain.setValueAtTime(level, when + Math.max(1, dur - 0.8));
    ramp(g, 0.00001, when + dur);
    n.connect(hp);
    hp.connect(lp);
    lp.connect(g);
    g.connect(dest);
    n.start(when);
    n.stop(when + dur + 0.1);
  }

  /* ------------------------------------------------------- song graph */

  /**
   * Builds the whole arrangement into `ctx`.
   * Returns { duration, start } — duration is the musical length (seconds).
   */
  /** v1.3.0: 트랙별 볼륨/뮤트/솔로 — 유효 게인(0~)을 돌려준다 */
  function mixGains(song) {
    var mix = (song && song.mix) || {};
    var keys = ['pad', 'bass', 'drums', 'melody'];
    var anySolo = false;
    for (var i = 0; i < keys.length; i++) {
      if (mix[keys[i]] && mix[keys[i]].solo) anySolo = true;
    }
    var out = {};
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j];
      var m = mix[k] || {};
      if (m.mute || (anySolo && !m.solo)) out[k] = 0;
      else out[k] = clamp(m.vol == null ? 1 : Number(m.vol), 0, 2);
    }
    return out;
  }

  function buildSong(ctx, song, opts) {
    var o = opts || {};
    var start = o.startTime == null ? ctx.currentTime + 0.08 : o.startTime;
    var mood = moodOf(song.mood);
    var st = mood.style;
    var step = stepSeconds(song);
    var bar = step * 16;
    var bars = totalBars(song);
    var dur = bars * bar;
    var key = song.key || mood.key;
    var scale = song.scale || mood.scale;
    var prog = (song.progression && song.progression.length) ? song.progression : mood.progression;
    var drums = song.drums || mood.drums;
    var melody = song.melody || [];
    var tr = Number(song.transpose) || 0;
    var mg = mixGains(song);
    var gPad = mg.pad, gBass = mg.bass, gDrums = mg.drums, gMelody = mg.melody;

    /* master chain */
    var out = ctx.createGain();
    out.gain.value = 0.9 * clamp(o.volume == null ? 1 : Number(o.volume), 0, 1.5);
    var comp = null;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      try {
        comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 22;
        comp.ratio.value = 3;
        comp.attack.value = 0.006;
        comp.release.value = 0.24;
        out.connect(comp);
        comp.connect(ctx.destination);
      } catch (e) {
        comp = null;
      }
    }
    if (!comp) out.connect(ctx.destination);

    var dry = ctx.createGain();
    dry.gain.value = 1;
    try {
      var air = ctx.createBiquadFilter();
      air.type = 'highshelf';
      air.frequency.value = 3800;
      air.gain.value = 3.5;
      dry.connect(air);
      air.connect(out);
    } catch (e) {
      dry.connect(out);
    }

    /* simple stereo delay as space (cheap, deterministic, works offline) */
    var wet = ctx.createGain();
    wet.gain.value = st.delay || 0.2;
    var delayIn = ctx.createGain();
    delayIn.gain.value = 1;
    var delay;
    try {
      delay = ctx.createDelay(1.5);
      delay.delayTime.value = Math.min(0.62, Math.max(0.12, step * 2.4));
      var fb = ctx.createGain();
      fb.gain.value = 0.26;
      var damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 2600;
      delayIn.connect(delay);
      delay.connect(damp);
      damp.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(out);
    } catch (e) {
      delay = null;
    }

    if (st.vinyl && gPad > 0) {
      /* v1.3.0: 중간부터 재생(startTime < 0)해도 과거 시각 노드는 예약하지 않는다 */
      var vinylStart = Math.max(start, 0);
      var vinylDur = Math.max(0.1, start + dur + 0.4 - vinylStart);
      vinylBed(ctx, dry, vinylStart, vinylDur, st.vinyl * gPad);
    }

    var melodyByStep = {};
    for (var mi = 0; mi < melody.length; mi++) {
      var ev = melody[mi];
      var row = clamp(ev[0], 0, 7);
      var s0 = clamp(ev[1], 0, 15);
      var len = clamp(ev[2] == null ? 1 : ev[2], 1, 16 - s0);
      for (var k = 0; k < len; k++) melodyByStep[s0 + k] = { row: row, first: k === 0, len: len };
    }

    for (var b = 0; b < bars; b++) {
      var t0 = start + b * bar;
      if (t0 + bar <= 0) continue;   /* 이미 지나간 마디는 건너뛴다 */
      var ch = prog[b % prog.length];
      var levelScale = b === 0 ? 0.9 : 1;
      var chordNotes = chordMidi(key, scale, ch[0], ch[1], st.padOct - 1).map(function (n) { return n + tr; });

      /* pad: sustained + rhythm pulses */
      var pulses = st.padPulse && st.padPulse.length ? st.padPulse : [0];
      if (gPad > 0) {
        for (var pi = 0; pi < pulses.length; pi++) {
          var ps = pulses[pi];
          var pdur = pi === pulses.length - 1
            ? bar - ps * step
            : (pulses[pi + 1] - ps) * step;
          var pAt = t0 + ps * step;
          if (pAt < 0) continue;
          var pVoice = padChord(ctx, dry, pAt, Math.max(step * 2, pdur * 0.96), chordNotes, st, levelScale * gPad, -0.18);
          if (delayIn && pVoice) {
            /* send a little of the pad tail into the delay */
            var sendG = ctx.createGain();
            sendG.gain.value = 0.16;
            sendG.connect(delayIn);
            pVoice.connect(sendG);
          }
        }
      }

      /* bass */
      var bassRoot = scaleMidi(key, scale, ch[0], 2) + tr;
      var bp = st.bassPattern;
      if (gBass > 0) {
        for (var bi = 0; bi < bp.length; bi++) {
          var note = bp[bi];
          var bStart = t0 + note.s * step + (st.swing && note.s % 2 ? step * st.swing : 0);
          if (bStart < 0) continue;
          bassNote(ctx, dry, bStart, Math.max(step * 1.1, note.l * step * 0.95), bassRoot, st, levelScale * gBass);
          if (note.s >= 8 && note.s % 4 === 0) {
            bassNote(ctx, dry, bStart, step * 1.0, bassRoot + 12, st, levelScale * gBass * 0.35);
          }
        }
      }

      /* drums */
      if (b > 0 && gDrums > 0) {
        for (var d = 0; d < 16; d++) {
          var dAt = t0 + d * step + (st.swing && d % 2 ? step * st.swing : 0);
          if (dAt < 0) continue;
          if (drums.kick && drums.kick[d]) kickHit(ctx, dry, dAt, 0.38 * st.kick * st.energy * gDrums);
          if (drums.snare && drums.snare[d]) snareHit(ctx, dry, dAt, 0.62 * st.snare * gDrums);
          if (drums.hat && drums.hat[d]) hatHit(ctx, dry, dAt, 0.6 * st.hat * gDrums, drums.hat[d] === 2);
        }
        if (b === bars - 1) {
          /* last-bar fill */
          if (t0 + 14 * step >= 0) snareHit(ctx, dry, t0 + 14 * step, 0.5 * st.snare * gDrums);
          if (t0 + 15 * step >= 0) snareHit(ctx, dry, t0 + 15 * step, 0.6 * st.snare * gDrums);
        }
      }

      /* melody (one-bar pattern loops) */
      if (gMelody > 0) {
        for (var s = 0; s < 16; s++) {
          var m = melodyByStep[s];
          if (!m || !m.first) continue;
          var noteLen = m.len * step * 0.92;
          var midi = scaleMidi(key, scale, m.row, 5) + tr;
          var mt = t0 + s * step + (st.swing && s % 2 ? step * st.swing : 0);
          if (mt < 0) continue;
          var lVoice = leadNote(ctx, dry, mt, noteLen, midi, st, gMelody);
          if (delayIn && lVoice) {
            var sG = ctx.createGain();
            sG.gain.value = 0.42;
            sG.connect(delayIn);
            lVoice.connect(sG);
          }
        }
      }

      /* gentle lift on the second half */
      if (b === Math.floor(bars / 2)) {
        /* nothing timing-critical; arrangement contrast is handled by drums */
      }
    }

    return { duration: dur, start: start, out: out };
  }

  /* -------------------------------------------------------- offline */

  function acquireOfflineContext(channels, length, sampleRate) {
    var C = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    if (!C) throw new Error('OfflineAudioContext is not available');
    try {
      return new C(channels, length, sampleRate);
    } catch (e) {
      return new C(channels, length, sampleRate);
    }
  }

  function renderBuffer(song, opts) {
    var sampleRate = (opts && opts.sampleRate) || 44100;
    var tail = (opts && opts.tail) || 2.4;
    var dur = songDuration(song) + tail;
    var ctx = acquireOfflineContext(2, Math.ceil(dur * sampleRate), sampleRate);
    buildSong(ctx, song, { startTime: 0.02 });
    var p = ctx.startRendering();
    if (p && typeof p.then === 'function') return p;
    return new Promise(function (resolve, reject) {
      try {
        ctx.oncomplete = function (e) { resolve(e.renderedBuffer); };
      } catch (err) { reject(err); }
    });
  }

  /* ------------------------------------------------------------- wav */

  function writeStr(view, offset, str) {
    for (var i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }

  /** 16-bit PCM stereo WAV from an AudioBuffer, peak-normalised to -1.2 dBFS.
   *  v1.3.0: opts.normalize === false keeps the exact gain (트림/게인 편집본용). */
  function encodeWav(buffer, opts) {
    var channels = Math.min(2, buffer.numberOfChannels);
    var length = buffer.length;
    var sampleRate = buffer.sampleRate;
    var data = [];
    var peak = 0;
    for (var c = 0; c < channels; c++) {
      var ch = buffer.getChannelData(c);
      data.push(ch);
      if (!opts || opts.normalize !== false) {
        for (var i = 0; i < length; i++) {
          var v = ch[i] < 0 ? -ch[i] : ch[i];
          if (v > peak) peak = v;
        }
      }
    }
    var gain = (opts && opts.normalize === false) ? 1 : (peak > 0.000001 ? Math.min(4, 0.87 / peak) : 1);

    var bytes = new Uint8Array(44 + length * channels * 2);
    var view = new DataView(bytes.buffer);
    writeStr(view, 0, 'RIFF');
    view.setUint32(4, 36 + length * channels * 2, true);
    writeStr(view, 8, 'WAVE');
    writeStr(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);              /* PCM */
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * channels * 2, true);
    view.setUint16(32, channels * 2, true);
    view.setUint16(34, 16, true);
    writeStr(view, 36, 'data');
    view.setUint32(40, length * channels * 2, true);

    var off = 44;
    for (var n = 0; n < length; n++) {
      for (var cc = 0; cc < channels; cc++) {
        var x = data[cc][n] * gain;
        if (x > 1) x = 1;
        if (x < -1) x = -1;
        view.setInt16(off, Math.round(x * 32767), true);
        off += 2;
      }
    }
    return bytes;
  }

  function bytesToBase64(bytes) {
    if (typeof root.btoa === 'function') {
      var chunk = 0x8000;
      var parts = [];
      for (var i = 0; i < bytes.length; i += chunk) {
        parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunk)));
      }
      return root.btoa(parts.join(''));
    }
    /* Node fallback */
    return root.Buffer.from(bytes).toString('base64');
  }

  /** Full path used by the app: song -> { base64, bytes, duration }. */
  function renderWavBase64(song, opts) {
    return renderBuffer(song, opts).then(function (buffer) {
      var bytes = encodeWav(buffer);
      return {
        base64: bytesToBase64(bytes),
        bytes: bytes.length,
        duration: buffer.duration,
        sampleRate: buffer.sampleRate,
        channels: buffer.numberOfChannels,
        peak: (function () {
          var p = 0;
          for (var c = 0; c < buffer.numberOfChannels; c++) {
            var d = buffer.getChannelData(c);
            for (var i = 0; i < d.length; i += 7) {
              var v = d[i] < 0 ? -d[i] : d[i];
              if (v > p) p = v;
            }
          }
          return p;
        })()
      };
    });
  }

  /* ---------------------------------------------------------- export */

  HM.theory = {
    KEY_OFFSET: KEY_OFFSET,
    SCALES: SCALES,
    CHORDS: CHORDS,
    midiToFreq: midiToFreq,
    noteName: noteName,
    scaleMidi: scaleMidi,
    chordMidi: chordMidi,
    chordName: chordName,
    scaleNotes: function (key, scale) {
      var out = [];
      for (var i = 0; i < 7; i++) out.push(noteName(scaleMidi(key, scale, i, 5)));
      return out;
    }
  };

  HM.MOODS = MOODS;
  HM.MOOD_NAMES = MOOD_NAMES;
  HM.moodOf = moodOf;
  HM.stepSeconds = stepSeconds;
  HM.barSeconds = barSeconds;
  HM.totalBars = totalBars;
  HM.songDuration = songDuration;
  HM.buildSong = buildSong;
  HM.renderBuffer = renderBuffer;
  HM.encodeWav = encodeWav;
  HM.bytesToBase64 = bytesToBase64;
  HM.renderWavBase64 = renderWavBase64;

  /* ------------------------------------------------------ live player */

  function createPlayer() {
    var AC = root.AudioContext || root.webkitAudioContext;
    var ctx = null;
    var current = null;
    var startedAt = 0;
    var elapsedBefore = 0;
    var timer = null;
    var state = { playing: false, songId: null, position: 0 };

    function now() { return ctx ? ctx.currentTime : 0; }

    function stopNodes() {
      if (ctx) {
        try { ctx.close(); } catch (e) {}
      }
      ctx = null;
      current = null;
      startedAt = 0;
      elapsedBefore = 0;
    }

    var master = null;
    var volume = 1;

    function play(song, fromSecond, onTick, onEnd, opts) {
      stopNodes();
      if (!AC) throw new Error('AudioContext is not available');
      ctx = new AC();
      var start = ctx.currentTime + 0.06;
      var offset = fromSecond || 0;
      volume = clamp((opts && opts.volume != null) ? Number(opts.volume) : 1, 0, 1.5);
      var built = buildSong(ctx, song, { startTime: start - offset, volume: volume });
      master = built && built.out ? built.out : null;
      current = song;
      startedAt = start;
      elapsedBefore = offset;
      state.playing = true;
      state.songId = song.id;
      var total = songDuration(song);

      function tick() {
        if (!state.playing) return;
        var pos = (now() - startedAt) + elapsedBefore;
        if (pos < 0) pos = 0;
        state.position = pos;
        if (onTick) onTick(Math.min(pos, total), total);
        if (pos >= total + 0.6) {
          state.playing = false;
          clearInterval(timer);
          timer = null;
          if (onEnd) onEnd();
          return;
        }
        timer = setTimeout(tick, 60);
      }
      tick();
      return total;
    }

    function stop() {
      state.playing = false;
      state.position = 0;
      if (timer) { clearInterval(timer); timer = null; }
      stopNodes();
      master = null;
    }

    function setVolume(v) {
      volume = clamp(Number(v), 0, 1.5);
      if (master && ctx) {
        try { master.gain.value = 0.9 * volume; } catch (e) { }
      }
      return volume;
    }

    function pause() {
      state.playing = false;
      state.position = (now() - startedAt) + elapsedBefore;
      if (timer) { clearInterval(timer); timer = null; }
      stopNodes();
      return state.position;
    }

    return {
      play: play,
      stop: stop,
      pause: pause,
      setVolume: setVolume,
      state: state,
      isPlaying: function () { return state.playing; },
      context: function () { return ctx; }
    };
  }

  HM.createPlayer = createPlayer;
  HM.mixGains = mixGains;
  HM.ready = true;
})(typeof globalThis !== 'undefined' ? globalThis : this);
