/* ============================================================
   스위트서누 뮤직 — 보컬 녹음 (MediaRecorder)
   마이크 스트림을 받아 녹음하고, 레벨 미터와 길이를 돌려줍니다.
   ============================================================ */
(function (root) {
  'use strict';

  var HM = root.HM || (root.HM = {});

  var stream = null;
  var rec = null;
  var chunks = [];
  var mime = '';
  var startedAt = 0;
  var ac = null;
  var analyser = null;
  var meterBuf = null;
  var raf = 0;
  var levelCb = null;

  /* opus-in-webm is what Android WebView records best; mp4 for the rest */
  var PREFERRED = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/aac',
    'audio/wav'
  ];

  function pickMime() {
    var MR = root.MediaRecorder;
    if (!MR || typeof MR.isTypeSupported !== 'function') return '';
    for (var i = 0; i < PREFERRED.length; i++) {
      try {
        if (MR.isTypeSupported(PREFERRED[i])) return PREFERRED[i];
      } catch (e) { }
    }
    return '';
  }

  function mediaDevices() {
    return (root.navigator && root.navigator.mediaDevices) || null;
  }

  function supported() {
    var md = mediaDevices();
    return !!(root.MediaRecorder && md && typeof md.getUserMedia === 'function');
  }

  function nativeAvailable() {
    var b = root.AndroidBridge;
    return !!(b && typeof b.startNativeRecording === 'function' && b.platform && b.platform() === 'android');
  }

  /* ------------------------------------------------------- meter */

  function startMeter(s, cb) {
    levelCb = cb || null;
    if (!levelCb) return;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    try {
      ac = new AC();
      var src = ac.createMediaStreamSource(s);
      analyser = ac.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.6;
      meterBuf = new Uint8Array(analyser.fftSize);
      src.connect(analyser);
      if (ac.state === 'suspended' && ac.resume) { try { ac.resume(); } catch (e) { } }
      var tick = function () {
        if (!analyser || !levelCb) return;
        var peak = 0;
        try {
          analyser.getByteTimeDomainData(meterBuf);
          for (var i = 0; i < meterBuf.length; i++) {
            var v = (meterBuf[i] - 128) / 128;
            if (v < 0) v = -v;
            if (v > peak) peak = v;
          }
        } catch (e) { }
        try { levelCb(Math.min(1, peak * 1.6)); } catch (e) { }
        raf = root.requestAnimationFrame ? root.requestAnimationFrame(tick) : setTimeout(tick, 60);
      };
      tick();
    } catch (e) {
      /* no meter — recording still works */
    }
  }

  function stopMeter() {
    if (raf) {
      try { root.cancelAnimationFrame ? root.cancelAnimationFrame(raf) : clearTimeout(raf); } catch (e) { }
      raf = 0;
    }
    levelCb = null;
    analyser = null;
    meterBuf = null;
    try { if (ac && ac.state !== 'closed' && ac.close) ac.close(); } catch (e) { }
    ac = null;
  }

  /* ------------------------------------------------------- recording */

  function cleanup() {
    stopMeter();
    try {
      if (stream && stream.getTracks) {
        stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { } });
      }
    } catch (e) { }
    stream = null;
    rec = null;
    chunks = [];
  }

  function start(opts) {
    var o = opts || {};
    if (rec) return Promise.reject(new Error('already recording'));
    var md = mediaDevices();
    if (!root.MediaRecorder || !md || typeof md.getUserMedia !== 'function') {
      return Promise.reject(new Error('unsupported'));
    }
    var constraints = {
      audio: {
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: true,
        autoGainControl: true
      }
    };
    return md.getUserMedia(constraints).then(function (s) {
      stream = s;
      chunks = [];
      mime = pickMime();
      try {
        rec = mime ? new root.MediaRecorder(s, { mimeType: mime }) : new root.MediaRecorder(s);
      } catch (e) {
        rec = new root.MediaRecorder(s);
        mime = '';
      }
      rec.ondataavailable = function (e) {
        if (e && e.data && (e.data.size || e.data.byteLength)) chunks.push(e.data);
      };
      rec.onerror = function () { };
      startMeter(s, o.onLevel);
      rec.start(o.timeslice || 250);
      startedAt = Date.now();
      return mime || rec.mimeType || '';
    }).catch(function (e) {
      cleanup();
      throw e;
    });
  }

  function stop() {
    return new Promise(function (resolve) {
      var r = rec;
      if (!r) {
        cleanup();
        resolve(null);
        return;
      }
      var finished = false;
      var finish = function () {
        if (finished) return;
        finished = true;
        var blob = null;
        var type = mime || (r && r.mimeType) || 'audio/webm';
        try {
          blob = new (root.Blob)(chunks.slice(0), { type: type });
        } catch (e) {
          blob = null;
        }
        var out = {
          blob: blob,
          mime: type,
          duration: startedAt ? Math.max(0, (Date.now() - startedAt) / 1000) : 0,
          size: blob ? blob.size : 0
        };
        cleanup();
        startedAt = 0;
        resolve(out);
      };
      r.onstop = finish;
      try {
        if (r.state && r.state !== 'inactive') r.stop();
        else finish();
      } catch (e) {
        finish();
      }
      setTimeout(finish, 3000);
    });
  }

  function cancel() {
    try {
      if (rec && rec.state && rec.state !== 'inactive') rec.stop();
    } catch (e) { }
    cleanup();
    startedAt = 0;
  }

  function elapsed() {
    return startedAt ? Math.max(0, (Date.now() - startedAt) / 1000) : 0;
  }

  function isRecording() {
    return !!(rec && rec.state === 'recording');
  }

  HM.recorder = {
    supported: supported,
    nativeAvailable: nativeAvailable,
    pickMime: pickMime,
    start: start,
    stop: stop,
    cancel: cancel,
    elapsed: elapsed,
    isRecording: isRecording
  };
  HM.recorderReady = true;
})(typeof globalThis !== 'undefined' ? globalThis : this);
