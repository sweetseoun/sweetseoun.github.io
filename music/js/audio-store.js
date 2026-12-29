/* ============================================================
   스위트서누 뮤직 — 내 오디오 보관소 (IndexedDB)
   진짜 MP3 / WAV / M4A / OGG 파일을 통째로 담아 둡니다.
   localStorage 는 5MB 근처에서 멈추니 큰 파일은 여기에 넣어요.
   ============================================================ */
(function (root) {
  'use strict';

  var HM = root.HM || (root.HM = {});

  var DB_NAME = 'hyeri_music_tracks';
  var DB_VERSION = 1;
  var STORE = 'tracks';

  var mem = {};          /* fallback: IndexedDB 가 막힌 기기에서 쓰는 임시 보관 */
  var dbPromise = null;
  var mode = null;
  var lastError = '';

  /* ----------------------------------------------------- indexeddb */

  function hasIndexedDB() {
    try {
      return !!(root.indexedDB && typeof root.indexedDB.open === 'function');
    } catch (e) {
      return false;
    }
  }

  function currentMode() {
    if (mode) return mode;
    mode = hasIndexedDB() ? 'idb' : 'memory';
    return mode;
  }

  function fail(e) {
    mode = 'memory';
    lastError = (e && e.message) ? e.message : String(e || '');
    throw e;
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!hasIndexedDB()) {
        reject(new Error('indexedDB unavailable'));
        return;
      }
      var req;
      try {
        req = root.indexedDB.open(DB_NAME, DB_VERSION);
      } catch (e) {
        reject(e);
        return;
      }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames || db.objectStoreNames.contains(STORE)) return;
        db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = function () {
        var db = req.result;
        try {
          db.onversionchange = function () { try { db.close(); } catch (e) { } };
        } catch (e) { }
        resolve(db);
      };
      req.onerror = function () { reject(req.error || new Error('indexedDB open failed')); };
      req.onblocked = function () { reject(new Error('indexedDB blocked')); };
    }).catch(function (e) {
      mode = 'memory';
      lastError = (e && e.message) ? e.message : 'open failed';
      throw e;
    });
    return dbPromise;
  }

  function tx(modeName, run) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t;
        try {
          t = db.transaction(STORE, modeName);
        } catch (e) {
          reject(e);
          return;
        }
        var req;
        try {
          req = run(t.objectStore(STORE));
        } catch (e) {
          reject(e);
          return;
        }
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error || new Error('request failed')); };
        t.onabort = function () { reject((t.error) || new Error('transaction aborted')); };
      });
    });
  }

  /* -------------------------------------------------------- records */
  /* record = { id, name, mime, size, duration, blob, createdAt } */

  function meta(rec) {
    if (!rec) return null;
    return {
      id: rec.id,
      name: rec.name || '',
      mime: rec.mime || '',
      size: rec.size || (rec.blob && rec.blob.size) || 0,
      duration: rec.duration || 0,
      createdAt: rec.createdAt || 0
    };
  }

  var audioStore = {
    /**
     * Save (or replace) one audio record. Falls back to memory when the
     * browser refuses IndexedDB, so the app keeps working for this session.
     */
    put: function (record) {
      var rec = record || {};
      if (!rec.id) return Promise.reject(new Error('id required'));
      if (!rec.createdAt) rec.createdAt = Date.now();
      if (!rec.size && rec.blob) rec.size = rec.blob.size || 0;
      return tx('readwrite', function (s) { return s.put(rec); })
        .then(function () { mode = 'idb'; return meta(rec); })
        .catch(function () {
          mem[rec.id] = rec;
          mode = mode || 'memory';
          return meta(rec);
        });
    },

    get: function (id) {
      if (!id) return Promise.resolve(null);
      return tx('readonly', function (s) { return s.get(id); })
        .then(function (rec) { return rec || mem[id] || null; })
        .catch(function () { return mem[id] || null; });
    },

    remove: function (id) {
      if (!id) return Promise.resolve(false);
      delete mem[id];
      return tx('readwrite', function (s) { return s.delete(id); })
        .then(function () { return true; })
        .catch(function () { return true; });
    },

    list: function () {
      return tx('readonly', function (s) { return s.getAll(); })
        .then(function (all) {
          return (all || []).map(meta);
        })
        .catch(function () {
          return Object.keys(mem).map(function (k) { return meta(mem[k]); });
        });
    },

    usage: function () {
      return audioStore.list().then(function (list) {
        return list.reduce(function (sum, r) { return sum + (r.size || 0); }, 0);
      });
    },

    clear: function () {
      mem = {};
      return tx('readwrite', function (s) { return s.clear(); }).catch(function () { return null; });
    },

    /** best effort: ask the browser not to evict our tracks */
    requestPersist: function () {
      try {
        var st = root.navigator && root.navigator.storage;
        if (st && typeof st.persist === 'function') {
          return Promise.resolve(st.persist()).catch(function () { return false; });
        }
      } catch (e) { }
      return Promise.resolve(false);
    },

    available: function () { return currentMode() === 'idb'; },
    mode: function () { return currentMode(); },
    lastError: function () { return lastError; },
    supported: hasIndexedDB
  };

  /* ------------------------------------------------ audio file help */

  var MIME_BY_EXT = {
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    mp4: 'audio/mp4',
    aac: 'audio/aac',
    wav: 'audio/wav',
    wave: 'audio/wav',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    opus: 'audio/ogg',
    flac: 'audio/flac',
    webm: 'audio/webm',
    weba: 'audio/webm',
    amr: 'audio/amr',
    '3gp': 'audio/3gpp'
  };

  var EXT_LABEL = {
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/aac': 'aac',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/ogg': 'ogg',
    'audio/flac': 'flac',
    'audio/webm': 'webm',
    'audio/amr': 'amr'
  };

  function extOf(name) {
    var m = /\.([a-z0-9]+)\s*$/i.exec(String(name || ''));
    return m ? m[1].toLowerCase() : '';
  }

  function mimeFor(file) {
    var type = (file && file.type) ? String(file.type).toLowerCase() : '';
    if (type && type.indexOf('audio/') === 0) return type;
    var guess = MIME_BY_EXT[extOf(file && file.name)];
    return guess || '';
  }

  function isAudioFile(file) {
    return !!mimeFor(file);
  }

  function extForMime(mime) {
    var m = String(mime || '').toLowerCase().split(';')[0].trim();
    return EXT_LABEL[m] || 'm4a';
  }

  /** "01 - 저녁의 스위트서누_final.mp3" -> "저녁의 스위트서누 final" */
  function titleFor(name) {
    var base = String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '');
    base = base.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
    base = base.replace(/^\d{1,3}[\s.\-]+/, '').trim();
    if (!base) base = '내 노래';
    return base.slice(0, 34);
  }

  function sizeLabel(bytes) {
    var n = Number(bytes) || 0;
    if (n >= 1048576) return (n / 1048576).toFixed(n >= 10485760 ? 0 : 1) + 'MB';
    if (n >= 1024) return Math.round(n / 1024) + 'KB';
    return n + 'B';
  }

  /** Read the duration without decoding the whole file. 0 when unknown. */
  function probeDuration(blob, opts) {
    var timeout = (opts && opts.timeout) || 4000;
    return new Promise(function (resolve) {
      var url = null, el = null, done = false, timer = null;
      function finish(v) {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        try {
          if (el) { el.onloadedmetadata = null; el.onerror = null; el.removeAttribute('src'); }
        } catch (e) { }
        try {
          if (url && root.URL && root.URL.revokeObjectURL) root.URL.revokeObjectURL(url);
        } catch (e) { }
        var d = Number(v);
        resolve(isFinite(d) && d > 0 ? d : 0);
      }
      try {
        if (!root.URL || !root.URL.createObjectURL || !root.Audio || !blob) {
          resolve(0);
          return;
        }
        el = new root.Audio();
        el.preload = 'metadata';
        el.onloadedmetadata = function () { finish(el.duration); };
        el.onerror = function () { finish(0); };
        url = root.URL.createObjectURL(blob);
        el.src = url;
        timer = setTimeout(function () { finish(el.duration); }, timeout);
      } catch (e) {
        finish(0);
      }
    });
  }

  HM.audioStore = audioStore;
  HM.audioFile = {
    mimeFor: mimeFor,
    isAudioFile: isAudioFile,
    extForMime: extForMime,
    extOf: extOf,
    titleFor: titleFor,
    sizeLabel: sizeLabel,
    probeDuration: probeDuration,
    MIME_BY_EXT: MIME_BY_EXT
  };
  HM.audioReady = true;
})(typeof globalThis !== 'undefined' ? globalThis : this);
