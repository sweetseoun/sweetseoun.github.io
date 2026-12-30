/* ============================================================
   스위트서누 뮤직 — app UI
   ============================================================ */
(function (root) {
  'use strict';

  var HM = root.HM;
  var doc = root.document;
  var state = {
    song: null,
    library: [],
    tab: 'melody',
    theme: 'dawn',
    variant: 0,
    playing: false,
    sheet: null,
    playerOpen: false,
    progIndex: 0,
    grooveIndex: 0,
    saving: false,
    importing: false,
    booted: false,
    dragTitle: false,
    seekPos: 0,
    recState: 'idle',
    mode: 'studio',
    /* v1.3.0 */
    pos: 0,
    seekDragging: false,
    albumQuery: '',
    albumFilter: 'all',
    trimBusy: false
  };
  var player = null;
  var previewCtx = null;
  var tickTimer = null;
  var toastTimer = null;
  var saveTimer = null;
  var renderTimer = null;
  var rollColumns = [];
  var drumColumns = [];
  var lastLyricIndex = -1;

  /* real audio playback (imported tracks + recordings) */
  var audioEl = null;
  var audioUrl = null;
  var audioLoadedFor = null;

  /* vocal recorder */
  var recTimerId = null;
  var recResult = null;
  var recUrl = null;
  var recNative = false;

  /* a mood opens the lyric helper on the theme that suits it */
  var MOOD_THEME = {
    '감성 발라드': 'breakup',
    '시티팝': 'city',
    '어쿠스틱': 'season',
    '로파이': 'dawn',
    '신스팝': 'dream'
  };

  var BIZ = {
    company: '주식회사 스위트서누',
    bizno: '350-34-00458',
    address: '서울특별시 양천구 목동서로 236, 102동 502호'
  };

  /* ------------------------------------------------------- utilities */

  function $(id) { return doc.getElementById(id); }

  function make(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function toast(msg, ms) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, ms || 2400);
  }

  function sanitizeName(name) {
    return String(name || '스위트서누의 노래')
      .replace(/[\\/:*?"<>|\n\r\t]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60) || '스위트서누의 노래';
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function artistOf(song) {
    var a = (song && song.artist) ? String(song.artist).replace(/^\s+|\s+$/g, '') : '';
    /* v1.3.0: 기본 가수(또는 빈 값)는 프로필의 아티스트 이름을 따라간다 */
    if (!a || a === '스위트서누') {
      return (profile && profile.artist) || '스위트서누';
    }
    return a;
  }

  function isLocalSong(song) {
    return !!(song && (song.kind === 'audio' || song.kind === 'voice') && song.audioId);
  }

  function durationOf(song) {
    if (!song) return 0;
    var d = Number(song.duration);
    if (isLocalSong(song) && isFinite(d) && d > 0) return d;
    if (song.kind === 'voice' || song.kind === 'audio') return isFinite(d) && d > 0 ? d : 0;
    return HM.songDuration(song);
  }

  function debounceDraft() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      if (state.song) HM.store.saveDraft(state.song);
    }, 350);
  }

  function copyText(text) {
    var b = root.AndroidBridge;
    if (b && typeof b.copy === 'function') {
      try { b.copy(text); return; } catch (e) { }
    }
    /* 웹·미니앱: 클립보드 API 대신 선택 가능한 문구 시트로 보여 준다 (클립보드 API 0건) */
    if (typeof supOpenShareSheet === 'function') {
      supOpenShareSheet(text);
      toast('아래 문구를 길게 눌러 복사해 주세요');
      return;
    }
    toast(text);
  }

  function base64ToBlob(b64, mime) {
    try {
      var bin = root.atob(b64);
      var len = bin.length;
      var bytes = new Uint8Array(len);
      for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
      return new (root.Blob)([bytes], { type: mime || 'audio/mp4' });
    } catch (e) {
      return null;
    }
  }

  /* ------------------------------------------------------ song setup */

  function freshSong() {
    var song = HM.moodToSong('감성 발라드', {
      title: '저녁의 스위트서누',
      lyrics: HM.generateLyrics('dawn', 0)
    });
    return song;
  }

  function migrate(song) {
    if (song && (song.kind === 'audio' || song.kind === 'voice') && song.audioId) {
      var local = {
        id: song.id || HM.uid(),
        kind: song.kind,
        audioId: song.audioId,
        title: song.title || (song.kind === 'voice' ? '내 목소리' : '내 노래'),
        artist: song.artist || (song.kind === 'voice' ? '스위트서누' : '내 노래'),
        mood: song.mood || (song.kind === 'voice' ? '보컬 녹음' : '내 노래'),
        lyrics: typeof song.lyrics === 'string' ? song.lyrics : '',
        cover: song.cover || null,
        duration: Number(song.duration) || 0,
        mime: song.mime || '',
        size: Number(song.size) || 0,
        fileName: song.fileName || '',
        uri: song.uri || '',
        bpm: Math.max(60, Math.min(160, Number(song.bpm) || 76)),
        key: song.key || 'C',
        scale: song.scale === 'minor' ? 'minor' : 'major',
        progression: (song.progression && song.progression.length === 4) ? song.progression : HM.PROGRESSIONS[0].chords,
        melody: [],
        drums: song.drums || HM.emptyDrums(),
        repeat: 2,
        createdAt: song.createdAt || Date.now()
      };
      if (song.tags) local.tags = String(song.tags).slice(0, 40);
      if (song.memo) local.memo = String(song.memo).slice(0, 60);
      if (song.mix) local.mix = normMixObj(song.mix);
      return local;
    }

    var base = HM.moodToSong(song.mood || '감성 발라드', {});
    var out = base;
    out.kind = 'synth';
    out.id = song.id || base.id;
    out.title = song.title || base.title;
    out.artist = song.artist || '스위트서누';
    out.mood = song.mood || base.mood;
    out.bpm = Math.max(60, Math.min(160, Number(song.bpm) || base.bpm));
    out.key = song.key || base.key;
    out.scale = song.scale === 'minor' ? 'minor' : (song.scale === 'major' ? 'major' : base.scale);
    out.progression = (song.progression && song.progression.length === 4) ? song.progression : base.progression;
    out.melody = Array.isArray(song.melody) ? song.melody : base.melody;
    out.drums = song.drums || base.drums;
    out.lyrics = typeof song.lyrics === 'string' ? song.lyrics : '';
    out.cover = song.cover || null;
    out.createdAt = song.createdAt || Date.now();
    out.repeat = song.repeat || 2;
    if (song.tags) out.tags = String(song.tags).slice(0, 40);
    if (song.memo) out.memo = String(song.memo).slice(0, 60);
    if (song.preset) out.preset = String(song.preset).slice(0, 20);
    if (song.mix) out.mix = normMixObj(song.mix);
    return out;
  }

  /* ------------------------------------------------------ rendering */

  function renderMoods() {
    var box = $('mood-chips');
    box.textContent = '';
    if (isLocalSong(state.song)) {
      var chip = make('button', 'mood-chip on', state.song.mood || '내 노래');
      chip.type = 'button';
      chip.disabled = true;
      box.appendChild(chip);
      return;
    }
    HM.MOOD_NAMES.forEach(function (name) {
      var b = make('button', 'mood-chip' + (state.song.mood === name ? ' on' : ''), name);
      b.type = 'button';
      b.addEventListener('click', function () { applyMood(name); });
      box.appendChild(b);
    });
  }

  function renderKeys() {
    var box = $('key-row');
    box.textContent = '';
    ['C', 'D', 'E', 'F', 'G', 'A', 'B'].forEach(function (k) {
      var b = make('button', 'key-pill' + (state.song.key === k ? ' on' : ''), k);
      b.type = 'button';
      b.setAttribute('aria-label', k + ' 키');
      b.addEventListener('click', function () {
        state.song.key = k;
        renderKeys();
        renderChords();
        renderRoll();
        debounceDraft();
      });
      box.appendChild(b);
    });
  }

  function renderScale() {
    var buttons = $('scale-toggle').querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) {
      var on = buttons[i].getAttribute('data-scale') === state.song.scale;
      buttons[i].classList.toggle('on', on);
    }
  }

  function currentProgression() {
    return HM.PROGRESSIONS[state.progIndex % HM.PROGRESSIONS.length];
  }

  function renderChords() {
    var row = $('chord-row');
    row.textContent = '';
    var s = state.song;
    var names = [];
    s.progression.forEach(function (ch, i) {
      names.push(HM.theory.chordName(s.key, s.scale, ch[0], ch[1]));
      var cell = make('div', 'chord-cell');
      cell.appendChild(doc.createTextNode(HM.theory.chordName(s.key, s.scale, ch[0], ch[1])));
      var sub = make('span', null, 'BAR ' + (i + 1));
      cell.appendChild(sub);
      row.appendChild(cell);
    });
    var found = null;
    HM.PROGRESSIONS.forEach(function (p, i) {
      if (JSON.stringify(p.chords) === JSON.stringify(s.progression)) found = i;
    });
    if (found != null) state.progIndex = found;
    var p = HM.PROGRESSIONS[state.progIndex];
    $('prog-name').textContent = (p ? p.name + ' · ' + p.roman : names.join(' – '));
  }

  function melodyCellMap() {
    var map = {};
    (state.song.melody || []).forEach(function (ev) {
      var row = Math.max(0, Math.min(7, ev[0]));
      var start = Math.max(0, Math.min(15, ev[1]));
      var len = Math.max(1, Math.min(16 - start, ev[2] || 1));
      for (var k = 0; k < len; k++) map[row + ':' + (start + k)] = true;
    });
    return map;
  }

  function renderRollLabels() {
    var box = $('roll-labels');
    box.textContent = '';
    for (var r = 0; r < 8; r++) {
      var midi = HM.theory.scaleMidi(state.song.key, state.song.scale, r, 5);
      box.appendChild(make('span', null, HM.theory.noteName(midi) + (r === 0 ? '⁵' : '')));
    }
  }

  function renderRoll() {
    var roll = $('roll');
    var scroller = roll.parentNode;
    var keepScroll = scroller ? scroller.scrollLeft : 0;
    roll.textContent = '';
    rollColumns = [];
    for (var c = 0; c < 16; c++) rollColumns.push([]);

    for (var s = 0; s < 16; s++) {
      var num = make('div', 'step-num' + (s % 4 === 0 ? ' beat' : ''), String(s + 1));
      roll.appendChild(num);
    }
    var map = melodyCellMap();
    for (var r = 0; r < 8; r++) {
      for (var st = 0; st < 16; st++) {
        var cell = make('button', 'cell' + (st % 4 === 0 ? ' beat' : ''));
        cell.type = 'button';
        cell.setAttribute('data-row', String(r));
        cell.setAttribute('data-step', String(st));
        cell.setAttribute('aria-label', '멜로디 ' + (r + 1) + '행 ' + (st + 1) + '칸');
        if (map[r + ':' + st]) cell.classList.add('on');
        roll.appendChild(cell);
        rollColumns[st].push(cell);
      }
    }
    renderRollLabels();
    if (scroller) scroller.scrollLeft = keepScroll;
  }

  function toggleMelodyCell(row, step) {
    var mel = state.song.melody || (state.song.melody = []);
    for (var i = 0; i < mel.length; i++) {
      var ev = mel[i];
      if (ev[0] === row && ev[1] <= step && step < ev[1] + (ev[2] || 1)) {
        mel.splice(i, 1);
        return;
      }
    }
    mel.push([row, step, 1]);
  }

  function renderDrums() {
    var grid = $('drum-grid');
    grid.textContent = '';
    drumColumns = [];
    for (var c = 0; c < 16; c++) drumColumns.push([]);
    var rows = [
      { key: 'kick', label: '킥', sub: 'K' },
      { key: 'snare', label: '스네어', sub: 'S' },
      { key: 'hat', label: '하이햇', sub: 'H' }
    ];
    rows.forEach(function (row) {
      var line = make('div', 'drum-row');
      var name = make('b', null, row.label);
      name.appendChild(make('i', null, row.sub));
      line.appendChild(name);
      for (var st = 0; st < 16; st++) {
        var pad = make('button', 'drum-pad' + (st % 4 === 0 ? ' beat' : ''));
        pad.type = 'button';
        pad.setAttribute('data-drum', row.key);
        pad.setAttribute('data-step', String(st));
        pad.setAttribute('aria-label', row.label + ' ' + (st + 1) + '칸');
        var grid2 = state.song.drums[row.key];
        if (grid2 && grid2[st]) {
          pad.classList.add('on');
          if (row.key === 'snare') pad.classList.add('snare');
          if (row.key === 'hat') pad.classList.add('hat');
          if (row.key === 'hat' && grid2[st] === 2) pad.classList.add('open');
        }
        line.appendChild(pad);
        drumColumns[st].push(pad);
      }
      grid.appendChild(line);
    });
  }

  function toggleDrum(key, step) {
    var grid = state.song.drums[key];
    if (!grid) return;
    if (key === 'hat') {
      grid[step] = grid[step] ? (grid[step] === 1 ? 2 : 0) : 1;
    } else {
      grid[step] = grid[step] ? 0 : 1;
    }
  }

  function renderPiano() {
    var piano = $('piano');
    piano.textContent = '';
    var whites = [0, 2, 4, 5, 7, 9, 11];
    var blackAfter = { 0: 1, 1: 3, 3: 6, 4: 8, 5: 10 };
    var startMidi = 60 + (HM.theory.KEY_OFFSET[state.song.key] || 0);
    var whiteIndex = 0;
    var totalWhite = 15;
    for (var oct = 0; oct < 2; oct++) {
      for (var w = 0; w < whites.length; w++) {
        var midi = startMidi + oct * 12 + whites[w];
        var key = make('button', 'pkey');
        key.type = 'button';
        key.setAttribute('data-midi', String(midi));
        key.textContent = HM.theory.noteName(midi) + (oct === 0 ? '4' : '5');
        piano.appendChild(key);
        whiteIndex++;
        if (blackAfter[w] != null && (oct === 0 || oct === 1)) {
          var bm = startMidi + oct * 12 + blackAfter[w];
          var bk = make('button', 'bkey');
          bk.type = 'button';
          bk.setAttribute('data-midi', String(bm));
          bk.setAttribute('aria-label', HM.theory.noteName(bm));
          bk.style.left = (((whiteIndex / totalWhite) * 100) - 2.2) + '%';
          piano.appendChild(bk);
        }
      }
    }
    var last = make('button', 'pkey');
    last.type = 'button';
    last.setAttribute('data-midi', String(startMidi + 24));
    last.textContent = HM.theory.noteName(startMidi + 24) + '5';
    piano.appendChild(last);
  }

  /** what the current song *is* decides which tools make sense */
  function applyKind() {
    var s = state.song;
    var local = isLocalSong(s);
    var voice = local && s.kind === 'voice';
    $('sound-card').classList.toggle('hidden', local);
    $('seq-card').classList.toggle('hidden', local);
    if ($('mix-card')) $('mix-card').classList.toggle('hidden', local);
    $('local-note').classList.toggle('hidden', !local);
    $('btn-wav-label').textContent = local ? '기기에 저장' : 'WAV로 저장';
    $('btn-player-wav').textContent = local ? '기기에 저장' : 'WAV 저장';
    $('hero-kicker').textContent = local
      ? (voice ? 'MY VOICE · 2026' : 'MY TRACK · 2026')
      : 'SINGLE · 2026';
    if (local) {
      var bits = [];
      if (s.fileName) bits.push(s.fileName);
      else bits.push(voice ? '내 목소리 녹음' : '내 오디오');
      if (s.size) bits.push(HM.audioFile.sizeLabel(s.size));
      if (s.mime) bits.push(HM.audioFile.extForMime(s.mime).toUpperCase());
      $('local-file').textContent = bits.join(' · ');
      $('local-badge').textContent = voice ? '🎙️ 내 녹음' : '🎵 내 노래';
      $('local-desc').textContent = voice
        ? '방금 녹음한 내 목소리예요. 제목·가사·커버를 바꾸고 앨범에 담아두세요.'
        : '폰에서 가져온 오디오 파일이에요. 제목·가수·가사·커버는 자유롭게 바꿀 수 있어요.';
    }
  }

  function renderAll() {
    var s = state.song;
    $('song-title').value = s.title;
    if ($('song-artist')) $('song-artist').value = artistOf(s);
    $('hero-mood').textContent = s.mood;
    $('bpm-range').value = String(s.bpm || 76);
    $('bpm-value').textContent = String(s.bpm || 76);
    $('lyrics').value = s.lyrics || '';
    updateLyricCount();
    renderMoods();
    renderKeys();
    renderScale();
    renderRoll();
    renderDrums();
    renderPiano();
    renderChords();
    updateCover();
    $('transport-title').textContent = s.title;
    if ($('transport-artist')) $('transport-artist').textContent = artistOf(s);
    $('player-title').textContent = s.title;
    $('player-meta').textContent = artistOf(s) + ' · ' + s.mood;
    $('transport-lyric').textContent = isLocalSong(s)
      ? (s.kind === 'voice' ? '내가 녹음한 목소리예요' : '내가 넣은 노래예요') + ' · 재생을 눌러보세요'
      : idleLyricText(s);
    applyKind();
    state.pos = 0;
    renderMixTracks();
    renderPresets();
    paintPlayUi();
    updateTransport(0, durationOf(s));
  }

  function updateLyricCount() {
    var text = ($('lyrics').value || '').trim();
    $('lyric-count').textContent = text.length + '자';
  }

  function updateCover() {
    var src = state.song.cover || 'hyeri.jpg';
    $('cover-img').src = src;
    $('player-cover').src = src;
    $('player-bg').style.backgroundImage = 'url("' + src + '")';
  }

  /* -------------------------------------------------------- actions */

  function applyMood(name) {
    if (isLocalSong(state.song)) return;
    var m = HM.moodOf(name);
    var s = state.song;
    s.mood = name;
    s.bpm = m.bpm;
    s.key = m.key;
    s.scale = m.scale;
    s.progression = clone(m.progression);
    s.melody = clone(m.melody);
    s.drums = clone(m.drums);
    state.grooveIndex = 0;
    if (state.playing) stopPlayback();
    renderMoods();
    renderKeys();
    renderScale();
    renderRoll();
    renderDrums();
    renderChords();
    $('bpm-range').value = String(s.bpm);
    $('bpm-value').textContent = String(s.bpm);
    $('hero-mood').textContent = name;
    $('player-meta').textContent = artistOf(s) + ' · ' + name;
    toast(name + ' 사운드로 바꿨어요');
    debounceDraft();
  }

  function updateBpm(v) {
    state.song.bpm = Math.max(60, Math.min(160, Math.round(Number(v) || 76)));
    $('bpm-value').textContent = String(state.song.bpm);
    if (state.playing) stopPlayback();
    updateTransport(0, durationOf(state.song));
    debounceDraft();
  }

  function shuffleProgression() {
    state.progIndex = (state.progIndex + 1) % HM.PROGRESSIONS.length;
    state.song.progression = clone(HM.PROGRESSIONS[state.progIndex].chords);
    renderChords();
    if (state.playing) stopPlayback();
    debounceDraft();
  }

  function randomMelody() {
    var events = [];
    var steps = [0, 2, 3, 4, 6, 8, 10, 11, 12, 14];
    var count = 5 + Math.floor(Math.random() * 4);
    for (var i = 0; i < count; i++) {
      var st = steps[Math.floor(Math.random() * steps.length)];
      var row = 2 + Math.floor(Math.random() * 5);
      var len = Math.random() < 0.3 ? 2 : 1;
      var clash = events.some(function (e) { return !(st + len <= e[1] || st >= e[1] + (e[2] || 1)); });
      if (!clash) events.push([row, st, len]);
    }
    state.song.melody = events.sort(function (a, b) { return a[1] - b[1]; });
    renderRoll();
    debounceDraft();
    toast('새 멜로디를 그려봤어요');
  }

  function grooveSuggestion() {
    var m = HM.moodOf(state.song.mood);
    var variants = [
      m.drums,
      {
        kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
        snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
        hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0]
      },
      {
        kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
        snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
        hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1]
      },
      {
        kick: [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0],
        snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
        hat: [0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0]
      }
    ];
    state.grooveIndex = (state.grooveIndex + 1) % variants.length;
    state.song.drums = clone(variants[state.grooveIndex]);
    renderDrums();
    debounceDraft();
    toast('박자를 바꿔봤어요');
  }

  /* --------------------------------------------------------- lyrics */

  var SHEETS = ['lyric', 'album', 'info', 'links', 'account', 'statement', 'share', 'profile', 'trim', 'meta'];

  function openSheet(name) {
    state.sheet = name;
    SHEETS.forEach(function (key) {
      var bd = $(key + '-backdrop');
      if (bd) bd.classList.add('show');
      var sheet = $('sheet-' + key);
      if (!sheet) return;
      sheet.classList.toggle('show', name === key);
      sheet.setAttribute('aria-hidden', name === key ? 'false' : 'true');
    });
    if (name === 'album') renderAlbum();
    if (name === 'info') renderInfo();
    if (name === 'profile') {
      if ($('prof-studio')) $('prof-studio').value = profile.studio;
      if ($('prof-intro')) $('prof-intro').value = profile.intro;
      if ($('prof-artist')) $('prof-artist').value = profile.artist;
      if ($('prof-ava-img')) $('prof-ava-img').src = avatarUrl || PROF_DEFAULT_AVATAR;
      supShowProfErr('');
    }
    if (name === 'trim') { paintTrimUi(); }
    if (name === 'meta') { supShowMetaErr(''); }
    if (name === 'account') supSyncBankCustom();
    if (name === 'statement') {
      var sp = supStmtId ? supFindPayout(supStmtId) : null;
      if (sp) { supRenderStatement(sp); supDrawStatement(sp); }
    }
  }

  function closeSheets() {
    var prev = state.sheet;
    state.sheet = null;
    SHEETS.forEach(function (key) {
      var bd = $(key + '-backdrop');
      if (bd) bd.classList.remove('show');
      var sheet = $('sheet-' + key);
      if (!sheet) return;
      sheet.classList.remove('show');
      sheet.setAttribute('aria-hidden', 'true');
    });
    if (prev === 'links') supShowLinkErr('');
    var appEl = $('app'); if (appEl) appEl.scrollTop = 0;   /* 포커스로 밀린 화면을 제자리로 */
    if (prev === 'account') {
      supShowAccErr('');
      var fields = ['acc-number', 'acc-bank-custom', 'acc-owner', 'acc-memo'];
      for (var f = 0; f < fields.length; f++) { var el = $(fields[f]); if (el) el.value = ''; }
      supAccEditId = null;
    }
  }

  function renderInfo() {
    var b = root.AndroidBridge;
    var version = SUP_VER;
    try { if (b && b.appVersion) version = b.appVersion(); } catch (e) { }
    if ($('info-version')) $('info-version').textContent = version;
    if ($('foot-version')) $('foot-version').textContent = 'v' + version;
    if ($('info-app')) $('info-app').textContent = profStudio();
  }

  function openLyricSheet() {
    state.theme = MOOD_THEME[state.song.mood] || state.theme;
    state.variant = 0;
    openSheet('lyric');
    renderThemeChips();
    refreshLyricPreview();
  }

  function renderThemeChips() {
    var box = $('theme-chips');
    box.textContent = '';
    HM.THEMES.forEach(function (theme) {
      var b = make('button', 'theme-chip' + (state.theme === theme.id ? ' on' : ''),
        theme.emoji + ' ' + theme.name);
      b.type = 'button';
      b.addEventListener('click', function () {
        state.theme = theme.id;
        state.variant = 0;
        renderThemeChips();
        refreshLyricPreview();
      });
      box.appendChild(b);
    });
  }

  function refreshLyricPreview() {
    var text = HM.generateLyrics(state.theme, state.variant);
    $('lyric-preview').textContent = text;
    $('lyric-preview').scrollTop = 0;
  }

  /* ------------------------------------------------- real audio play */

  function ensureAudioEl() {
    if (audioEl) return audioEl;
    audioEl = new root.Audio();
    audioEl.preload = 'metadata';
    if (audioEl.addEventListener) {
      audioEl.addEventListener('timeupdate', function () {
        if (!state.playing) return;
        var total = (audioEl.duration && isFinite(audioEl.duration)) ? audioEl.duration : durationOf(state.song);
        var t = audioEl.currentTime || 0;
        state.pos = t;
        if (abLoopCheck(t)) return;
        updateTransport(t, total);
        syncLyric(t, total);
      });
      audioEl.addEventListener('ended', function () {
        if (!state.playing) return;
        onTrackEnded();
      });
      audioEl.addEventListener('error', function () {
        if (!state.playing) return;
        state.playing = false;
        setPlayIcons(false);
        toast('이 파일을 재생하지 못했어요');
      });
    }
    return audioEl;
  }

  function revokeAudioUrl() {
    try {
      if (audioUrl && root.URL && root.URL.revokeObjectURL) root.URL.revokeObjectURL(audioUrl);
    } catch (e) { }
    audioUrl = null;
    audioLoadedFor = null;
  }

  /** Load the stored blob for a song into the <audio> element. */
  function loadAudioFor(song) {
    var el = ensureAudioEl();
    if (audioLoadedFor === song.audioId && audioUrl) return Promise.resolve(el);
    return HM.audioStore.get(song.audioId).then(function (rec) {
      if (!rec || !rec.blob) throw new Error('missing audio');
      if (rec.duration && !song.duration) song.duration = rec.duration;
      revokeAudioUrl();
      try {
        audioUrl = (root.URL && root.URL.createObjectURL) ? root.URL.createObjectURL(rec.blob) : null;
      } catch (e) {
        audioUrl = null;
      }
      el.src = audioUrl || '';
      audioLoadedFor = song.audioId;
      return new Promise(function (resolve) {
        var done = false;
        var finish = function () { if (!done) { done = true; resolve(el); } };
        try {
          el.addEventListener('loadedmetadata', finish);
        } catch (e) { }
        setTimeout(finish, 2500);
      });
    });
  }

  /* --------------------------------------------------------- player */

  function ensurePlayer() {
    if (!player) player = HM.createPlayer();
    return player;
  }

  function startAudioPlayback(from) {
    var song = state.song;
    state.playing = true;
    lastLyricIndex = -1;
    setPlayIcons(true);
    $('transport-lyric').textContent = song.kind === 'voice' ? '내 목소리를 재생하고 있어요' : '내가 넣은 노래를 재생하고 있어요';
    if (state.playerOpen) openPlayerView();
    loadAudioFor(song).then(function (el) {
      if (!state.playing) return;
      try { el.currentTime = Math.max(0, from || 0); } catch (e) { }
      state.pos = Math.max(0, from || 0);
      applyAudioFx();
      var pr = null;
      try { pr = el.play(); } catch (e) { pr = null; }
      if (pr && typeof pr.catch === 'function') {
        pr.catch(function () {
          state.playing = false;
          setPlayIcons(false);
          toast('재생을 시작하지 못했어요. 다시 눌러주세요');
        });
      }
      var total = (el.duration && isFinite(el.duration)) ? el.duration : durationOf(song);
      updateTransport(from || 0, total);
      if (root.AndroidBridge && root.AndroidBridge.vibrate) { try { root.AndroidBridge.vibrate(12); } catch (e) { } }
    }).catch(function () {
      state.playing = false;
      setPlayIcons(false);
      toast('오디오를 불러오지 못했어요. 다시 넣어주세요', 3000);
    });
  }

  function startPlayback(from) {
    var s = state.song;
    if (isLocalSong(s)) {
      startAudioPlayback(from || 0);
      return;
    }
    if (!root.AudioContext && !root.webkitAudioContext) {
      toast('이 기기에서는 미리듣기를 지원하지 않아요');
      return;
    }
    try {
      var p = ensurePlayer();
      state.playing = true;
      lastLyricIndex = -1;
      setPlayIcons(true);
      var playSong = playSongFor(s);
      var total = p.play(playSong, from || 0, function (pos, len) {
        state.pos = pos;
        if (abLoopCheck(pos)) return;
        updateTransport(pos, len);
        highlightPlayhead(pos);
        syncLyric(pos, len);
      }, function () {
        if (!state.playing) return;
        onTrackEnded();
      }, { volume: effVolume() });
      $('player-total').textContent = fmtTime(total);
      $('transport-lyric').textContent = profArtist() + '가 노래를 부르고 있어요…';
      if (state.playerOpen) openPlayerView();
    } catch (e) {
      state.playing = false;
      setPlayIcons(false);
      toast('재생을 시작하지 못했어요');
    }
  }

  function stopPlayback() {
    state.playing = false;
    lastLyricIndex = -1;
    state.seekPos = 0;
    state.pos = 0;
    if (audioEl) {
      try { audioEl.pause(); } catch (e) { }
      try { audioEl.currentTime = 0; } catch (e) { }
    }
    if (player) player.stop();
    setPlayIcons(false);
    updateTransport(0, durationOf(state.song));
    highlightPlayhead(-1);
    $('transport-lyric').textContent = idleLyricText(state.song);
  }

  function togglePlay() {
    if (state.playing) stopPlayback();
    else startPlayback(state.seekPos || 0);
  }

  function setPlayIcons(playing) {
    $('play-icon').classList.toggle('hidden', playing);
    $('pause-icon').classList.toggle('hidden', !playing);
    $('player-play-icon').classList.toggle('hidden', playing);
    $('player-pause-icon').classList.toggle('hidden', !playing);
    $('btn-play').setAttribute('aria-label', playing ? '정지' : '재생');
  }

  function updateTransport(pos, total) {
    state.pos = pos;
    var pct = total > 0 ? Math.min(100, (pos / total) * 100) : 0;
    $('transport-fill').style.width = pct + '%';
    $('transport-time').textContent = fmtTime(pos);
    $('player-fill').style.width = pct + '%';
    $('player-now').textContent = fmtTime(pos);
    $('player-total').textContent = fmtTime(total);
    paintSeekUi(pos, total);
  }

  /** 0..1 position from the progress bar */
  function seekRatio(r) {
    r = Number(r);
    if (!isFinite(r)) return;
    r = Math.max(0, Math.min(1, r));
    var total = durationOf(state.song);
    if (!total) return;
    var at = total * r;
    if (isLocalSong(state.song)) {
      state.seekPos = at;
      state.pos = at;
      loadAudioFor(state.song).then(function (el) {
        var dur = (el.duration && isFinite(el.duration)) ? el.duration : total;
        try { el.currentTime = dur * r; } catch (e) { }
        applyAudioFx();
        updateTransport(dur * r, dur);
        if (state.playing) syncLyric(dur * r, dur);
      }).catch(function () { });
      return;
    }
    state.seekPos = at;
    state.pos = at;
    if (state.playing) {
      if (player) player.stop();
      startPlayback(at);
    } else {
      updateTransport(at, total);
      highlightPlayhead(at);
    }
  }

  var lastStep = -1;
  function highlightPlayhead(pos) {
    if (pos < 0) {
      if (lastStep >= 0) {
        for (var i = 0; i < rollColumns.length; i++) {
          rollColumns[i].forEach(function (c) { c.classList.remove('playhead'); });
          if (drumColumns[i]) drumColumns[i].forEach(function (c) { c.classList.remove('playhead'); });
        }
      }
      lastStep = -1;
      return;
    }
    if (isLocalSong(state.song)) return;
    var step = Math.floor(pos / HM.stepSeconds(state.song)) % 16;
    if (step === lastStep) return;
    lastStep = step;
    for (var s = 0; s < 16; s++) {
      var on = s === step;
      (rollColumns[s] || []).forEach(function (c) { c.classList.toggle('playhead', on); });
      (drumColumns[s] || []).forEach(function (c) { c.classList.toggle('playhead', on); });
    }
  }

  function syncLyric(pos, total) {
    var lines = HM.lyricLines(state.song.lyrics);
    if (!lines.length) return;
    var idx = Math.min(lines.length - 1, Math.floor((pos / Math.max(total, 0.001)) * lines.length));
    if (idx === lastLyricIndex) return;
    lastLyricIndex = idx;
    $('transport-lyric').textContent = lines[idx];
    $('player-lyric').textContent = lines[idx];
  }

  function openPlayerView() {
    state.playerOpen = true;
    var p = $('player');
    p.classList.add('show');
    p.setAttribute('aria-hidden', 'false');
    $('player-title').textContent = state.song.title;
    $('player-meta').textContent = artistOf(state.song) + ' · ' + state.song.mood;
    var lines = HM.lyricLines(state.song.lyrics);
    $('player-lyric').textContent = lines.length ? lines[0] : '가사를 적으면 여기에 흘러요';
    updateCover();
    updateTransport(0, durationOf(state.song));
  }

  function closePlayerView() {
    state.playerOpen = false;
    var p = $('player');
    p.classList.remove('show');
    p.setAttribute('aria-hidden', 'true');
  }

  /* ------------------------------------------------------ audio save */

  function setRenderProgress(pct, title, sub) {
    $('render-fill').style.width = Math.max(0, Math.min(100, pct)) + '%';
    $('render-pct').textContent = Math.round(pct) + '%';
    if (title) $('render-title').textContent = title;
    if (sub) $('render-sub').textContent = sub;
  }

  function showRender(on) {
    var box = $('render');
    box.classList.toggle('show', on);
    box.setAttribute('aria-hidden', on ? 'false' : 'true');
  }

  function renderSongFile(mode) {
    if (state.saving) return;
    if (isLocalSong(state.song)) {
      exportLocalSong(mode);
      return;
    }
    state.saving = true;
    if (state.playing) stopPlayback();
    var song = clone(state.song);
    showRender(true);
    setRenderProgress(4, '노래를 담는 중이에요', profArtist() + '가 마지막 화음을 정리하고 있어요…');
    var pct = 4;
    clearInterval(renderTimer);
    renderTimer = setInterval(function () {
      pct = Math.min(88, pct + Math.max(1, (90 - pct) * 0.08));
      setRenderProgress(pct);
    }, 220);

    var finish = function (ok, msg) {
      clearInterval(renderTimer);
      setRenderProgress(100, ok ? '저장 완료' : '저장하지 못했어요', msg || '');
      setTimeout(function () {
        showRender(false);
        state.saving = false;
      }, ok ? 700 : 1300);
    };

    Promise.resolve().then(function () {
      return HM.renderWavBase64(song);
    }).then(function (res) {
      clearInterval(renderTimer);
      setRenderProgress(92, '파일로 만드는 중이에요', 'WAV · 44.1kHz · 16bit 스테레오');
      var filename = sanitizeName(artistOf(song) + ' - ' + song.title) + '.wav';
      saveOrShare(mode, res, filename, finish);
    }).catch(function (e) {
      finish(false, (e && e.message) ? e.message : '오디오를 만들지 못했어요');
    });
  }

  function saveOrShare(mode, res, filename, finish) {
    var bridge = root.AndroidBridge;
    var native = bridge && (mode === 'save' ? typeof bridge.saveAudio === 'function' : typeof bridge.shareAudio === 'function');
    if (native) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        finish(false, '시간이 오래 걸려요. 잠시 후 다시 시도해 주세요');
      }, 30000);
      root.__onAudioSaved = function (ok, path) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (ok) {
          finish(true, path ? path : '내 폰 음악 폴더에 저장했어요');
          toast(mode === 'save'
            ? '저장했어요 · ' + (path || 'Music/스위트서누')
            : '공유 창을 열었어요', 3200);
        } else {
          finish(false, path || '저장에 실패했어요');
          toast('저장에 실패했어요. 다시 시도해 주세요');
        }
      };
      try {
        if (mode === 'save') bridge.saveAudio(res.base64, filename);
        else bridge.shareAudio(res.base64, filename);
        setRenderProgress(97, mode === 'save' ? '내 폰에 저장하는 중' : '공유 창을 여는 중', filename);
      } catch (e) {
        finish(false, '안드로이드 저장 모듈을 부르지 못했어요');
      }
      return;
    }

    try {
      var bin = root.atob(res.base64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var blob = new Blob([bytes], { type: 'audio/wav' });
      var url = URL.createObjectURL(blob);
      var a = doc.createElement('a');
      a.href = url;
      a.download = filename;
      doc.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
      finish(true, filename + ' · ' + (res.bytes / 1048576).toFixed(1) + 'MB');
      if (mode === 'share' && typeof supOpenShareSheet === 'function') {
        supOpenShareSheet(songShareText(state.song));
        toast('WAV를 내려받고 공유 문구를 열었어요');
      } else {
        toast('WAV 파일을 내려받았어요 (' + (res.bytes / 1048576).toFixed(1) + 'MB)');
      }
    } catch (e) {
      finish(false, '파일을 만들지 못했어요');
    }
  }

  /* ------------------------------------------------- local audio save */

  function decodeAudioBlob(blob) {
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return Promise.reject(new Error('이 기기에서는 오디오 변환을 지원하지 않아요'));
    return new Promise(function (resolve, reject) {
      var ctx;
      try { ctx = new AC(); } catch (e) { reject(e); return; }
      var settled = false;
      var done = function (buf) {
        if (settled) return;
        settled = true;
        try { if (ctx.close) ctx.close(); } catch (e) { }
        if (buf) resolve(buf);
        else reject(new Error('오디오를 읽지 못했어요'));
      };
      try {
        var reader = new (root.FileReader)();
        reader.onload = function () {
          try {
            var p = ctx.decodeAudioData(reader.result, done, function () { done(null); });
            if (p && typeof p.then === 'function') p.then(function (b) { done(b); }).catch(function () { done(null); });
          } catch (e) { done(null); }
        };
        reader.onerror = function () { done(null); };
        reader.readAsArrayBuffer(blob);
      } catch (e) {
        done(null);
      }
    });
  }

  function exportBlobAsWav(audioId, base, ready) {
    var bridge = root.AndroidBridge;
    if (!bridge || typeof bridge.saveAudioData !== 'function') {
      toast('이 기기에서는 저장을 지원하지 않아요');
      return;
    }
    state.saving = true;
    showRender(true);
    setRenderProgress(10, '오디오를 옮기는 중이에요', 'WAV · 44.1kHz · 16bit');
    var pct = 10;
    clearInterval(renderTimer);
    renderTimer = setInterval(function () {
      pct = Math.min(84, pct + Math.max(1, (88 - pct) * 0.1));
      setRenderProgress(pct);
    }, 200);
    var finish = function (ok, msg) {
      clearInterval(renderTimer);
      setRenderProgress(100, ok ? '저장 완료' : '저장하지 못했어요', msg || '');
      setTimeout(function () { showRender(false); state.saving = false; }, ok ? 700 : 1400);
    };
    HM.audioStore.get(audioId).then(function (rec) {
      if (!rec || !rec.blob) throw new Error('오디오 파일을 찾지 못했어요');
      return decodeAudioBlob(rec.blob);
    }).then(function (buffer) {
      setRenderProgress(88, 'WAV 파일로 만드는 중', base + '.wav');
      var bytes = HM.encodeWav(buffer);
      var b64 = HM.bytesToBase64(bytes);
      if (b64.length > 27 * 1048576) throw new Error('오디오가 너무 길어요. 3분 안으로 나눠 주세요');
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        finish(false, '시간이 오래 걸려요. 잠시 후 다시 시도해 주세요');
      }, 30000);
      root.__onAudioSaved = function (ok, path) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (ok) {
          finish(true, path || 'Music/스위트서누');
          toast('저장했어요 · ' + (path || 'Music/스위트서누'), 3200);
          if (ready) ready(true, path);
        } else {
          finish(false, path || '저장에 실패했어요');
          if (ready) ready(false, path);
        }
      };
      bridge.saveAudioData(b64, base + '.wav', 'audio/wav');
    }).catch(function (e) {
      finish(false, (e && e.message) ? e.message : '오디오를 변환하지 못했어요');
      if (ready) ready(false, (e && e.message) || '실패');
    });
  }

  function exportLocalSong(mode) {
    var song = state.song;
    var bridge = root.AndroidBridge;
    var base = sanitizeName(song.title || '내 노래');
    if (mode === 'share') {
      if (bridge && song.uri && typeof bridge.shareAudioUri === 'function') {
        try {
          bridge.shareAudioUri(song.uri, base);
          toast('공유 창을 열었어요');
          return;
        } catch (e) { }
      }
      toast('이 파일은 이미 내 폰에 있어요 · 앨범에서 그대로 들을 수 있어요', 3000);
      return;
    }
    if (bridge && song.uri && typeof bridge.exportAudioUri === 'function') {
      state.saving = true;
      showRender(true);
      setRenderProgress(20, '내 폰 음악 폴더에 담는 중', base);
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        showRender(false);
        state.saving = false;
      }, 20000);
      root.__onAudioSaved = function (ok, path) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (ok) {
          setRenderProgress(100, '저장 완료', path || '');
          setTimeout(function () { showRender(false); state.saving = false; }, 700);
          toast('저장했어요 · ' + (path || 'Music/스위트서누'), 3200);
          return;
        }
        showRender(false);
        state.saving = false;
        /* the content:// grant from the picker can expire — copy the stored
           blob back out as a WAV instead of leaving the user with nothing */
        if (song.audioId) {
          toast('원본을 열 수 없어 WAV로 저장할게요', 2600);
          setTimeout(function () { exportBlobAsWav(song.audioId, base, null); }, 300);
          return;
        }
        toast(path || '저장에 실패했어요', 3000);
      };
      try {
        bridge.exportAudioUri(song.uri, base + '.' + HM.audioFile.extForMime(song.mime));
      } catch (e) {
        done = true;
        showRender(false);
        state.saving = false;
        toast('저장하지 못했어요');
      }
      return;
    }
    if (song.audioId) {
      exportBlobAsWav(song.audioId, base, null);
      return;
    }
    toast('기기에 저장할 파일을 찾지 못했어요', 2800);
  }

  /* ---------------------------------------------------- audio import */

  function pickAudio() {
    var input = $('audio-input');
    if (!input) return;
    try { input.value = ''; } catch (e) { }
    input.click();
  }

  function importOne(file, uri) {
    var mime = HM.audioFile.mimeFor(file);
    if (!mime) return Promise.resolve(null);
    var id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    var title = HM.audioFile.titleFor(file.name);
    var record = {
      id: id,
      name: file.name || (title + '.' + HM.audioFile.extForMime(mime)),
      mime: mime,
      size: file.size || 0,
      duration: 0,
      blob: file,
      createdAt: Date.now()
    };
    return HM.audioStore.put(record).then(function () {
      return HM.audioFile.probeDuration(file, { timeout: 4000 });
    }).then(function (dur) {
      record.duration = dur || 0;
      return HM.audioStore.put(record);
    }).then(function () {
      var song = {
        id: HM.uid(),
        kind: 'audio',
        audioId: id,
        title: title,
        artist: '내 노래',
        mood: '내 노래',
        lyrics: '',
        cover: null,
        duration: record.duration,
        mime: mime,
        size: record.size,
        fileName: record.name,
        uri: uri || '',
        bpm: 76,
        key: 'C',
        scale: 'major',
        progression: clone(HM.PROGRESSIONS[0].chords),
        melody: [],
        drums: HM.emptyDrums(),
        repeat: 2,
        createdAt: Date.now()
      };
      state.library.unshift(song);
      return song;
    }).catch(function () {
      toast('‘' + title + '’을 담지 못했어요', 2800);
      return null;
    });
  }

  function importFiles(files) {
    var all = files ? Array.prototype.slice.call(files) : [];
    var list = all.filter(function (f) { return HM.audioFile.isAudioFile(f); });
    if (!list.length) {
      toast('MP3 · WAV · M4A · OGG 파일만 넣을 수 있어요', 2800);
      return Promise.resolve([]);
    }
    if (list.length > 12) list = list.slice(0, 12);

    var uris = [];
    try {
      var b = root.AndroidBridge;
      if (b && typeof b.pickedAudioUris === 'function') {
        var raw = b.pickedAudioUris();
        var parsed = raw ? JSON.parse(raw) : [];
        if (parsed && parsed.length) uris = parsed.slice(-list.length);
      }
    } catch (e) { uris = []; }

    state.importing = true;
    toast(list.length === 1 ? '노래를 불러오는 중이에요…' : list.length + '곡을 불러오는 중이에요…', 1800);

    var added = [];
    var chain = Promise.resolve();
    list.forEach(function (file, idx) {
      chain = chain.then(function () {
        return importOne(file, uris[idx] || '').then(function (song) {
          if (song) added.push(song);
        });
      });
    });

    return chain.then(function () {
      state.importing = false;
      state.library = HM.store.save(state.library);
      $('album-count').textContent = String(state.library.length);
      renderAlbum();
      if (added.length) {
        loadSong(added[0]);
        toast(added.length === 1
          ? '‘' + added[0].title + '’을 넣었어요 · 재생을 눌러보세요'
          : added.length + '곡을 넣었어요 · 재생을 눌러보세요', 3000);
      }
      if (HM.audioStore.mode() === 'memory' && added.length) {
        toast('이 기기는 큰 파일 보관이 제한돼요 · 앱을 끄면 사라질 수 있어요', 3600);
      }
      return added;
    }).catch(function () {
      state.importing = false;
      return added;
    });
  }

  /* --------------------------------------------------------- album */

  function saveToAlbum() {
    var song = clone(state.song);
    song.createdAt = Date.now();
    var idx = -1;
    for (var i = 0; i < state.library.length; i++) {
      if (state.library[i].id === song.id) { idx = i; break; }
    }
    if (idx >= 0) {
      song.createdAt = state.library[idx].createdAt || song.createdAt;
      state.library[idx] = song;
      toast('앨범의 ‘' + song.title + '’을 업데이트했어요');
    } else {
      state.library.unshift(song);
      toast('앨범에 ‘' + song.title + '’을 담았어요');
    }
    state.library = HM.store.save(state.library);
    $('album-count').textContent = String(state.library.length);
    renderAlbum();
  }

  function renderAlbum() {
    var list = $('album-list');
    list.textContent = '';
    $('album-count').textContent = String(state.library.length);
    $('album-empty').classList.toggle('show', state.library.length === 0);
    var shown = albumFiltered();
    if ($('album-search-empty')) $('album-search-empty').hidden = !(state.library.length > 0 && shown.length === 0);
    $('album-sub').textContent = state.library.length
      ? state.library.length + '곡 · ' + profArtist() + '와 함께 만든 노래'
      : profStudio() + '에서 만든 노래를 모아봐요';

    shown.forEach(function (song) {
      var item = make('div', 'album-item' + (isLocalSong(song) ? ' album-item--local' : ''));
      item.setAttribute('data-id', song.id);
      var img = doc.createElement('img');
      img.src = song.cover || 'hyeri.jpg';
      img.alt = '';
      item.appendChild(img);

      var meta = make('div', 'album-meta');
      var titleLine = make('b', null, song.title);
      if (isLocalSong(song)) {
        var badge = make('i', 'album-kind', song.kind === 'voice' ? '🎙️' : '🎵');
        titleLine.appendChild(badge);
      }
      meta.appendChild(titleLine);
      var dur = durationOf(song);
      var when = new Date(song.createdAt || Date.now());
      var dateStr = (when.getMonth() + 1) + '월 ' + when.getDate() + '일';
      var label = isLocalSong(song)
        ? (song.kind === 'voice' ? '내 녹음' : '내 노래') + ' · ' + fmtTime(dur) + ' · ' + dateStr
        : artistOf(song) + ' · ' + song.mood + ' · ' + fmtTime(dur) + ' · ' + dateStr;
      meta.appendChild(make('span', null, label));
      if (song.tags) {
        var tagTxt = String(song.tags).split(',').map(function (t) { return profTrim(t); }).filter(function (t) { return !!t; }).join(' #');
        if (tagTxt) meta.appendChild(make('span', 'album-tags', '#' + tagTxt));
      }
      if (song.memo) meta.appendChild(make('span', 'album-memo', '“' + song.memo + '”'));
      item.appendChild(meta);

      var acts = make('div', 'album-acts');
      var play = make('button', 'icon-act');
      play.type = 'button';
      play.setAttribute('data-aact', 'play');
      play.setAttribute('aria-label', '불러오기');
      play.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5.5v13a1 1 0 0 0 1.53.85l10-6.5a1 1 0 0 0 0-1.7l-10-6.5A1 1 0 0 0 8 5.5Z"/></svg>';
      acts.appendChild(play);

      var wav = make('button', 'icon-act');
      wav.type = 'button';
      wav.setAttribute('data-aact', 'wav');
      wav.setAttribute('aria-label', isLocalSong(song) ? '기기에 저장' : 'WAV 저장');
      wav.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v10"/><path d="m7.5 10 4.5 4.5L16.5 10"/><path d="M5 19h14"/></svg>';
      acts.appendChild(wav);

      var moreBtn = make('button', 'icon-act');
      moreBtn.type = 'button';
      moreBtn.setAttribute('data-aact', 'more');
      moreBtn.setAttribute('aria-label', '더보기');
      moreBtn.textContent = '⋯';
      acts.appendChild(moreBtn);

      var del = make('button', 'icon-act danger');
      del.type = 'button';
      del.setAttribute('data-aact', 'del');
      del.setAttribute('aria-label', '삭제');
      del.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14M10 7V5h4v2M6.5 7l.8 12h9.4l.8-12"/></svg>';
      acts.appendChild(del);
      item.appendChild(acts);

      /* v1.3.0: ⋯ 더보기 — 정보 수정 · 순서 이동 · 복제 */
      var more = make('div', 'album-more');
      more.hidden = true;
      [['edit', '✏️ 정보 수정'], ['up', '⬆ 위로'], ['down', '⬇ 아래로'], ['dup', '⧉ 복제']].forEach(function (a) {
        var b = make('button', 'chip-btn', a[1]);
        b.type = 'button';
        b.setAttribute('data-aact', a[0]);
        more.appendChild(b);
      });
      item.appendChild(more);
      list.appendChild(item);
    });
  }

  function onAlbumListClick(e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-aact]') : null;
    if (!btn) return;
    var item = btn.closest('.album-item');
    var id = item ? item.getAttribute('data-id') : '';
    var act = btn.getAttribute('data-aact');
    if (act === 'play') {
      var s = albumItemById(id);
      if (s) loadSong(s);
    } else if (act === 'wav') {
      var s2 = albumItemById(id);
      if (s2) { loadSong(s2); renderSongFile('save'); }
    } else if (act === 'more') {
      var more = item.querySelector('.album-more');
      if (more) { more.hidden = !more.hidden; btn.classList.toggle('is-on', !more.hidden); }
    } else if (act === 'edit') {
      openMetaSheet(id);
    } else if (act === 'up') {
      albumSwap(id, -1);
    } else if (act === 'down') {
      albumSwap(id, 1);
    } else if (act === 'dup') {
      albumDuplicate(id);
    } else if (act === 'del') {
      albumArmDelete(btn, id);
    }
  }

  function newSong() {
    if (state.playing) stopPlayback();
    closeSheets();
    revokeAudioUrl();
    if (audioEl) {
      try { audioEl.pause(); audioEl.removeAttribute('src'); } catch (e) { }
    }
    state.song = freshSong();
    state.song.title = '무제';
    state.seekPos = 0;
    delete state.song.preset;
    abClear(true);
    clearRecording();
    renderAll();
    HM.store.saveDraft(state.song);
    try {
      if ($('scroll').scrollTo) $('scroll').scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { }
    toast('새 노래를 시작해요');
  }

  function loadSong(song, opts) {
    var silent = !!(opts && opts.silent);
    if (state.playing) stopPlayback();
    state.song = migrate(clone(song));
    state.seekPos = 0;
    state.pos = 0;
    abClear(true);
    if (isLocalSong(state.song)) {
      if (audioLoadedFor !== state.song.audioId) {
        revokeAudioUrl();
        if (audioEl) { try { audioEl.removeAttribute('src'); } catch (e) { } }
      }
    } else {
      revokeAudioUrl();
      if (audioEl) { try { audioEl.pause(); audioEl.removeAttribute('src'); } catch (e) { } }
    }
    if (!silent) {
      closeSheets();
      closePlayerView();
    }
    renderAll();
    HM.store.saveDraft(state.song);
    if (silent) {
      if (state.playerOpen) openPlayerView();
      return;
    }
    try {
      if ($('scroll').scrollTo) $('scroll').scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { /* older WebView */ }
    toast('‘' + state.song.title + '’을 불러왔어요');
  }

  /* --------------------------------------------------------- cover */

  function pickCover() {
    var input = $('cover-input');
    if (!input) return;
    input.value = '';
    input.click();
  }

  function handleCoverFile(file) {
    if (!file) return;
    var reader = new root.FileReader();
    reader.onload = function () {
      var dataUrl = String(reader.result || '');
      var img = new root.Image();
      img.onload = function () {
        try {
          var size = 512;
          var canvas = doc.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          var ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('no canvas');
          var side = Math.min(img.width, img.height);
          var sx = (img.width - side) / 2;
          var sy = (img.height - side) / 2;
          ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
          state.song.cover = canvas.toDataURL('image/jpeg', 0.82);
        } catch (e) {
          state.song.cover = dataUrl;
        }
        updateCover();
        debounceDraft();
        toast('앨범 커버를 바꿨어요');
      };
      img.onerror = function () {
        state.song.cover = dataUrl;
        updateCover();
        debounceDraft();
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  /* ---------------------------------------------------- piano notes */

  function playPreviewNote(midi) {
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    try {
      if (!previewCtx || previewCtx.state === 'closed') previewCtx = new AC();
      var t = previewCtx.currentTime + 0.01;
      var o = previewCtx.createOscillator();
      var o2 = previewCtx.createOscillator();
      var g = previewCtx.createGain();
      var f = previewCtx.createBiquadFilter();
      o.type = 'triangle';
      o2.type = 'sine';
      o.frequency.value = HM.theory.midiToFreq(midi);
      o2.frequency.value = HM.theory.midiToFreq(midi) * 2;
      f.type = 'lowpass';
      f.frequency.value = 3800;
      var g2 = previewCtx.createGain();
      g2.gain.value = 0.25;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
      o.connect(f);
      o2.connect(g2);
      g2.connect(f);
      f.connect(g);
      g.connect(previewCtx.destination);
      o.start(t);
      o2.start(t);
      o.stop(t + 0.9);
      o2.stop(t + 0.9);
      var btn = doc.querySelector('.pkey[data-midi="' + midi + '"], .bkey[data-midi="' + midi + '"]');
      if (btn) {
        btn.classList.add('active');
        setTimeout(function () { btn.classList.remove('active'); }, 240);
      }
      $('piano-note').textContent = HM.theory.noteName(midi) + (Math.floor(midi / 12) - 1);
    } catch (e) { /* silent */ }
  }

  /* ------------------------------------------------------ recording */

  function recPaintLevel(v) {
    var bar = $('rec-level');
    if (!bar) return;
    var pct = Math.max(2, Math.round(Math.min(1, v || 0) * 100));
    bar.style.width = pct + '%';
    bar.classList.toggle('hot', pct > 88);
  }

  function startRecTimer() {
    stopRecTimer();
    var dot = $('rec-dot');
    var t0 = Date.now() - (HM.recorder.isRecording() ? 0 : 0);
    recTimerId = setInterval(function () {
      var sec;
      if (recNative) {
        sec = (Date.now() - t0) / 1000;
      } else {
        sec = HM.recorder.elapsed();
        if (!sec) sec = (Date.now() - t0) / 1000;
      }
      $('rec-time').textContent = fmtTime(sec);
      if (dot) dot.classList.toggle('on', Math.floor(sec * 2) % 2 === 0);
    }, 200);
  }

  function stopRecTimer() {
    if (recTimerId) clearInterval(recTimerId);
    recTimerId = null;
    var dot = $('rec-dot');
    if (dot) dot.classList.remove('on');
  }

  function setRecState(next) {
    state.recState = next;
    var label = $('btn-rec-label');
    var stateLabel = $('rec-state');
    var btn = $('btn-rec');
    if (btn) btn.classList.toggle('recording', next === 'recording');
    if (stateLabel) stateLabel.classList.toggle('recording', next === 'recording');
    if (next === 'recording') {
      if (label) label.textContent = '녹음 멈추기';
      if (stateLabel) stateLabel.textContent = '녹음 중';
      if ($('rec-hint')) $('rec-hint').textContent = '녹음 중이에요. 다 부르면 ‘녹음 멈추기’를 눌러주세요.';
    } else if (next === 'preview') {
      if (label) label.textContent = '다시 녹음';
      if (stateLabel) stateLabel.textContent = '녹음 완료';
      if ($('rec-hint')) $('rec-hint').textContent = '들어보고 괜찮으면 내 노래로 저장해요.';
    } else {
      if (label) label.textContent = '녹음 시작';
      if (stateLabel) stateLabel.textContent = '대기';
      if ($('rec-hint')) $('rec-hint').textContent = '비트를 틀어 놓고 그 위에 목소리를 녹음할 수 있어요. 이어폰을 끼면 목소리가 더 깔끔해요.';
    }
    var preview = $('rec-preview');
    if (preview) preview.classList.toggle('hidden', next !== 'preview');
    if (next !== 'recording') stopRecTimer();
  }

  function revokeRecUrl() {
    try {
      if (recUrl && root.URL && root.URL.revokeObjectURL) root.URL.revokeObjectURL(recUrl);
    } catch (e) { }
    recUrl = null;
  }

  function showRecPreview(result) {
    revokeRecUrl();
    recResult = result;
    try {
      recUrl = (root.URL && root.URL.createObjectURL) ? root.URL.createObjectURL(result.blob) : null;
    } catch (e) {
      recUrl = null;
    }
    var el = $('rec-audio');
    if (el) {
      if (recUrl) el.src = recUrl;
      try { el.load(); } catch (e) { }
    }
    $('rec-preview-meta').textContent = fmtTime(result.duration) + ' · '
      + HM.audioFile.sizeLabel(result.size) + ' · ' + HM.audioFile.extForMime(result.mime).toUpperCase();
    setRecState('preview');
    toast('녹음했어요 · 들어보고 저장해요', 2400);
  }

  function clearRecording() {
    revokeRecUrl();
    recResult = null;
    var el = $('rec-audio');
    if (el) {
      try { el.pause(); el.removeAttribute('src'); el.load(); } catch (e) { }
    }
    if ($('rec-preview-meta')) $('rec-preview-meta').textContent = '—';
    if ($('rec-time')) $('rec-time').textContent = '0:00';
    recPaintLevel(0);
    setRecState('idle');
  }

  function startRecording() {
    if (state.recState === 'recording') return;
    clearRecording();
    var beat = $('rec-beat') && $('rec-beat').checked;
    state.seekPos = 0;
    if (HM.recorder.supported()) {
      recNative = false;
      setRecState('recording');
      startRecTimer();
      if (beat) { try { startPlayback(0); } catch (e) { } }
      HM.recorder.start({ onLevel: recPaintLevel }).catch(function (err) {
        cancelRecordingUi();
        var name = String((err && err.name) || '');
        if (/NotAllowed|Permission|Security/i.test(name)) toast('마이크 권한을 허용해 주세요', 3000);
        else if (/NotFound|Devices/i.test(name)) toast('마이크를 찾지 못했어요', 2800);
        else toast('녹음을 시작하지 못했어요', 2800);
      });
      return;
    }
    if (HM.recorder.nativeAvailable()) {
      recNative = true;
      setRecState('recording');
      startRecTimer();
      if (beat) { try { startPlayback(0); } catch (e) { } }
      try { root.AndroidBridge.startNativeRecording(); } catch (e) { cancelRecordingUi(); }
      return;
    }
    toast('이 기기에서는 녹음을 지원하지 않아요', 2800);
  }

  function toggleRecording() {
    if (state.recState !== 'recording') {
      startRecording();
      return;
    }
    stopRecTimer();
    if (recNative) {
      try { root.AndroidBridge.stopNativeRecording(); } catch (e) { cancelRecordingUi(); }
      return;
    }
    var dur = HM.recorder.elapsed();
    HM.recorder.stop().then(function (out) {
      if (state.playing) stopPlayback();
      if (!out || !out.blob || !out.blob.size) {
        setRecState('idle');
        toast('녹음된 소리가 없어요. 다시 해볼까요?', 2800);
        return;
      }
      showRecPreview({
        blob: out.blob,
        mime: out.mime,
        duration: out.duration || dur,
        size: out.size
      });
    });
  }

  function cancelRecordingUi() {
    if (recNative) {
      try { root.AndroidBridge.cancelNativeRecording(); } catch (e) { }
    } else if (HM.recorder.isRecording()) {
      HM.recorder.cancel();
    }
    if (state.playing) stopPlayback();
    recNative = false;
    clearRecording();
  }

  function saveRecording() {
    if (!recResult || !recResult.blob) return;
    var id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    var n = 1;
    state.library.forEach(function (s) { if (s.kind === 'voice') n++; });
    var song = {
      id: HM.uid(),
      kind: 'voice',
      audioId: id,
      title: '내 목소리 ' + n,
      artist: artistOf(state.song) || '스위트서누',
      mood: '보컬 녹음',
      lyrics: '',
      cover: state.song.cover || null,
      duration: recResult.duration || 0,
      mime: recResult.mime,
      size: recResult.size,
      fileName: 'vocal_' + n + '.' + HM.audioFile.extForMime(recResult.mime),
      uri: '',
      bpm: state.song.bpm || 76,
      key: state.song.key || 'C',
      scale: state.song.scale || 'major',
      progression: clone(state.song.progression || HM.PROGRESSIONS[0].chords),
      melody: [],
      drums: state.song.drums || HM.emptyDrums(),
      repeat: 2,
      createdAt: Date.now()
    };
    HM.audioStore.put({
      id: id,
      name: song.fileName,
      mime: recResult.mime,
      size: recResult.size,
      duration: recResult.duration,
      blob: recResult.blob,
      createdAt: Date.now()
    }).then(function () {
      state.library.unshift(song);
      state.library = HM.store.save(state.library);
      $('album-count').textContent = String(state.library.length);
      renderAlbum();
      clearRecording();
      loadSong(song);
      toast('녹음을 내 앨범에 담았어요', 2800);
    }).catch(function () {
      toast('녹음을 저장하지 못했어요', 2800);
    });
  }

  function exportRecording() {
    if (!recResult || !recResult.blob) return;
    var id = 'x' + Date.now().toString(36);
    var base = sanitizeName('스위트서누 - ' + (state.song.title || '보컬 녹음'));
    HM.audioStore.put({
      id: id,
      name: base + '.' + HM.audioFile.extForMime(recResult.mime),
      mime: recResult.mime,
      size: recResult.size,
      duration: recResult.duration,
      blob: recResult.blob,
      createdAt: Date.now()
    }).then(function () {
      exportBlobAsWav(id, base, function () {
        HM.audioStore.remove(id);
      });
    });
  }

  /* ════════════════════════════════════════════════════════════
     v1.2.0 — 💝 후원 · 정산 (모의 응원 · 정산 계좌 · 송금 링크 · 명세서)
     💛 카카오페이 후원 · 💙 토스 후원 · ⚙ 송금 링크 설정(https만·localStorage)
     💰 수익 대시보드(총 누적 후원·정산 가능 금액·최근 7일 SVG 막대)
     🏦 정산 계좌 관리(최대 5개·기기에만 저장·가운데 마스킹) · 수수료·세금 계산
     🧾 모의 정산 요청(MUS-YYYYMMDD-NNN · D+7) · 1080×1350 정산 명세서 PNG
     실제 계좌번호는 코드에 절대 넣지 않는다 — 계좌는 사용자가 이 기기에만 입력한다.
     클립보드 API 0건 — 복사는 선택 가능한 문구 시트로 보여 준다.
     ════════════════════════════════════════════════════════════ */
  var SUP_TOSS_DEFAULT = '';
  var SUP_KAKAO_DEFAULT = 'https://qr.kakaopay.com/Ej7mYPCqg';
  var SUP_LINK_MAX = 300;
  var SUP_BANKS = ['토스뱅크', '카카오페이증권', '카카오뱅크', '케이뱅크', '국민', '신한', '우리', '하나', '농협', '기업', 'SC제일', '부산', '대구', '기타'];
  var SUP_ACCOUNT_KINDS = ['개인', '개인사업자', '법인'];
  var SUP_MAX_ACCOUNTS = 5;
  var SUP_PAY_STATUSES = ['요청됨', '검토중', '완료(모의)'];
  var SUP_DEFAULT_FEE = 3.3;
  var SUP_WH_INDIVIDUAL = 3.3;
  var SUP_VAT_RATE = 10;
  var SUP_SETTLE_DAYS = 7;
  var SUP_TIP_MIN = 100, SUP_TIP_MAX = 100000;
  var SUP_LS_LINKS = 'hyeri_music_links_v1';
  var SUP_LS_SUPPORT = 'hyeri_music_support_v1';
  var SUP_PRIVACY = '입력한 계좌 정보는 이 기기(localStorage)에만 저장되며 외부 서버로 전송되지 않습니다. 실제 자동 입금·정산은 추후 결제/PG 연동이 필요합니다.';
  var SUP_NOTICE = '※ 기기 내 모의 체험 · 외부 송금 링크 모드예요(실제 자동 입금·결제는 PG/서버 연동이 필요해요).';
  var SUP_FONT = '"Noto Sans CJK KR","Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
  var SUP_W = 1080, SUP_H = 1350;
  var SUP_HANDLE = '@sweetseoun';
  var SUP_APP = '스위트서누 뮤직';
  var SUP_VER = '1.3.0';
  var SUP_URL = 'https://sweetseoun.github.io/music/';
  var SUP_WD = ['일', '월', '화', '수', '목', '금', '토'];

  function supAll(sel) { return Array.prototype.slice.call(doc.querySelectorAll(sel)); }
  function supEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function supUid(prefix) { return (prefix || 'id') + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); }
  function supPad2(n) { return (n < 10 ? '0' : '') + n; }
  function supPad3(n) { return n < 10 ? '00' + n : (n < 100 ? '0' + n : '' + n); }
  function supDateStr(d) { return d.getFullYear() + '-' + supPad2(d.getMonth() + 1) + '-' + supPad2(d.getDate()); }
  function supToday() { return supDateStr(new Date()); }
  function supAddDays(dateStrIn, days) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStrIn || ''));
    var d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
    d.setDate(d.getDate() + (Number(days) || 0));
    return supDateStr(d);
  }
  function supNum(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function supWon(n) { n = Math.round(Number(n) || 0); return (n < 0 ? '-₩' : '₩') + supNum(Math.abs(n)); }
  function supCompactWon(v) { if (v >= 10000) { var m = Math.round(v / 1000) / 10; return '₩' + m + '만'; } return '₩' + supNum(v); }
  function supClamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function supTrim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }
  function supDigits(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
  function supRate(n) { return String(Math.round((Number(n) || 0) * 10) / 10); }
  function supIsHttps(u) {
    var s = supTrim(u);
    if (!/^https:\/\/[^\s]+$/i.test(s)) return false;
    try { var p = new URL(s); return p.protocol === 'https:' && !!p.hostname && p.hostname.indexOf('.') > 0; } catch (e) { return false; }
  }
  function supMaskAccount(num) {
    var d = supDigits(num);
    if (d.length <= 4) return '****';
    return d.slice(0, 3) + '-****-' + d.slice(-4);
  }
  function supBankLabel(a) { if (!a) return ''; return a.bank === '기타' ? (a.bankName || '기타 은행') : a.bank; }
  function supStorageGet(key) { try { var raw = root.localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } }
  function supStorageSet(key, val) { try { root.localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; } }
  function supBridge() { try { return root.AndroidBridge || null; } catch (e) { return null; } }
  function supTxt(id, v) { var el = $(id); if (el) { var t = String(v); if (el.textContent !== t) el.textContent = t; } return el; }
  function supHTML(id, html) {
    var el = $(id); if (!el) return false;
    if (el.__supHtml === html) return false;
    el.__supHtml = html; el.innerHTML = html; return true;
  }
  function supDownload(dataUrl, filename) {
    try {
      var a = doc.createElement('a');
      a.href = dataUrl; a.download = filename || 'download.png';
      doc.body.appendChild(a); a.click();
      setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 300);
    } catch (e) { }
  }

  /* ── 탭 전환 (🎵 스튜디오 ↔ 💝 후원·정산) ─────────────────── */
  function switchModeTab(name) {
    if (name !== 'support') name = 'studio';
    state.mode = name;
    var isSup = name === 'support';
    var supView = $('view-support'), studio = $('scroll'), tr = $('transport');
    if (supView) supView.classList.toggle('hidden', !isSup);
    if (studio) studio.classList.toggle('hidden', isSup);
    if (tr) tr.classList.toggle('hidden', isSup);
    supAll('#mode-tabs [data-tab]').forEach(function (b) {
      var on = b.getAttribute('data-tab') === name;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (isSup) { supRenderSupport(); try { if (supView) supView.scrollTop = 0; } catch (e) { } }
    return name;
  }

  /* ── 후원 송금 링크 (토스 · 카카오페이) ─────────────────── */
  var supLinks = { toss: SUP_TOSS_DEFAULT, kakao: SUP_KAKAO_DEFAULT };
  function supNormalizeLinks(o) {
    var t = supTrim(o && o.toss), k = supTrim(o && o.kakao);
    return {
      toss: supIsHttps(t) ? t.slice(0, SUP_LINK_MAX) : SUP_TOSS_DEFAULT,
      kakao: supIsHttps(k) ? k.slice(0, SUP_LINK_MAX) : SUP_KAKAO_DEFAULT
    };
  }
  function supLoadLinks() {
    supLinks = supNormalizeLinks(supStorageGet(SUP_LS_LINKS));
    if (!supIsHttps(supLinks.kakao)) supLinks.kakao = SUP_KAKAO_DEFAULT;
  }
  function supDonateUrlOf(kind) {
    var v = supTrim(kind === 'toss' ? supLinks.toss : supLinks.kakao);
    if (supIsHttps(v)) return v;
    var d = supTrim(kind === 'toss' ? SUP_TOSS_DEFAULT : SUP_KAKAO_DEFAULT);
    return supIsHttps(d) ? d : '';
  }
  var supLastExternal = null;
  function supOpenExternalUrl(url) {
    url = String(url || '');
    if (!/^https:\/\//i.test(url)) return '';
    var b = supBridge();
    if (b && b.openUrl) { try { b.openUrl(url); supLastExternal = { url: url, via: 'bridge' }; return 'app'; } catch (e) { } }
    try {
      var a = doc.createElement('a');
      a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.style.display = 'none';
      doc.body.appendChild(a);
      a.click();
      supLastExternal = { url: url, via: 'anchor' };
      setTimeout(function () { try { if (a.parentNode) a.parentNode.removeChild(a); } catch (e) { } }, 400);
      return 'web';
    } catch (e) { return ''; }
  }
  function supShowLinkErr(msg) {
    var el = $('link-err'); if (!el) return false;
    if (!msg) { el.hidden = true; el.textContent = ''; return false; }
    el.hidden = false; el.textContent = msg; return false;
  }
  function supOpenLinksSheet(focus) {
    var t = $('link-toss'), k = $('link-kakao');
    if (t) t.value = supLinks.toss || '';
    if (k) k.value = supLinks.kakao || '';
    supShowLinkErr('');
    openSheet('links');
    /* 시트가 올라온 뒤에 포커스한다 — 애니메이션 중 포커스하면 overflow:hidden 조상(.app)이 스크롤돼 화면이 밀린다 */
    setTimeout(function () {
      try {
        var el = focus === 'kakao' ? k : (focus === 'toss' ? t : null);
        if (el && el.focus) el.focus({ preventScroll: true });
      } catch (e) { }
    }, 380);
    return focus || null;
  }
  function supOpenDonateLink(kind) {
    kind = kind === 'kakao' ? 'kakao' : 'toss';
    var label = kind === 'toss' ? '토스' : '카카오페이';
    var url = supDonateUrlOf(kind);
    if (!url) { toast('송금 링크를 입력해 주세요'); supOpenLinksSheet(kind); return false; }
    var how = supOpenExternalUrl(url);
    if (!how) { toast('링크를 열지 못했어요'); return false; }
    toast(label + ' 후원 링크를 열었어요');
    return true;
  }
  function supValidateLinks(tossRaw, kpRaw) {
    var t = supTrim(tossRaw), k = supTrim(kpRaw);
    if (t && !supIsHttps(t)) return { ok: false, err: '토스 송금 링크는 https://로 시작하는 주소만 입력할 수 있어요. (예: https://toss.me/...)' };
    if (k && !supIsHttps(k)) return { ok: false, err: '카카오페이 송금 링크는 https://로 시작하는 주소만 입력할 수 있어요. (예: https://qr.kakaopay.com/...)' };
    if (t.length > SUP_LINK_MAX || k.length > SUP_LINK_MAX) return { ok: false, err: '송금 링크는 300자 이하로 입력해 주세요.' };
    return { ok: true, toss: t, kakao: k };
  }
  function supSaveLinksFromSheet(vToss, vKakao) {
    var t = vToss != null ? vToss : (($('link-toss') || {}).value || '');
    var k = vKakao != null ? vKakao : (($('link-kakao') || {}).value || '');
    var v = supValidateLinks(t, k);
    if (!v.ok) return supShowLinkErr(v.err);
    supLinks = { toss: v.toss || SUP_TOSS_DEFAULT, kakao: v.kakao || SUP_KAKAO_DEFAULT };
    supStorageSet(SUP_LS_LINKS, supLinks);
    supRenderLinksUI();
    closeSheets();
    toast('송금 링크를 저장했어요');
    return true;
  }
  function supRenderLinksUI() {
    var t = supDonateUrlOf('toss'), k = supDonateUrlOf('kakao');
    supTxt('sup-links-state', '💛 카카오페이 ' + (k ? '연결됨' : '미등록') + ' · 💙 토스 ' + (t ? '연결됨' : '미등록'));
  }

  /* ── 정산 상태 (기기 localStorage 전용) ─────────────────── */
  var sup = null;
  var supRevealed = {};
  var supArmedId = null, supArmedTimer = null;
  var supAccEditId = null, supAccKind = '개인';
  var supStmtId = null;

  function supDefaultState() {
    return {
      accounts: [], defaultAccountId: null, tips: [], payouts: [],
      settle: { feeRate: SUP_DEFAULT_FEE, whKind: '개인', vat: false }
    };
  }
  function supNormalizeAccount(a) {
    if (!a || typeof a !== 'object') return null;
    var number = supTrim(a.number).slice(0, 24);
    if (/[^0-9\-]/.test(number)) return null;
    var d = supDigits(number);
    if (d.length < 8 || d.length > 20) return null;
    var bank = SUP_BANKS.indexOf(a.bank) >= 0 ? a.bank : '토스뱅크';
    return {
      id: String(a.id || supUid('acc')),
      bank: bank,
      bankName: bank === '기타' ? supTrim(a.bankName).slice(0, 20) : '',
      owner: supTrim(a.owner).slice(0, 20),
      number: number,
      kind: SUP_ACCOUNT_KINDS.indexOf(a.kind) >= 0 ? a.kind : '개인',
      memo: supTrim(a.memo).slice(0, 40),
      ts: Number(a.ts) || Date.now()
    };
  }
  function supNormalizeTip(t) {
    if (!t || typeof t !== 'object') return null;
    var amt = Math.round(Number(t.amount));
    if (!isFinite(amt) || amt < SUP_TIP_MIN || amt > SUP_TIP_MAX) return null;
    var ds = /^\d{4}-\d{2}-\d{2}$/.test(String(t.date)) ? String(t.date) : supToday();
    return { id: String(t.id || supUid('tip')), amount: amt, note: supTrim(t.note).slice(0, 40), date: ds, ts: Number(t.ts) || Date.now(), kind: 'tip' };
  }
  function supNormalizePayout(p) {
    if (!p || typeof p !== 'object') return null;
    var amt = Math.round(Number(p.amount));
    if (!isFinite(amt) || amt <= 0) return null;
    var ds = /^\d{4}-\d{2}-\d{2}$/.test(String(p.date)) ? String(p.date) : supToday();
    return {
      id: String(p.id || supUid('pay')),
      no: String(p.no || ('MUS-' + ds.replace(/-/g, '') + '-001')).slice(0, 32),
      amount: amt,
      feeRate: supClamp(Number(p.feeRate) || 0, 0, 30), fee: Math.max(0, Math.round(Number(p.fee) || 0)),
      vatOn: !!p.vatOn, vat: Math.max(0, Math.round(Number(p.vat) || 0)),
      whKind: p.whKind === '사업자·법인' ? '사업자·법인' : '개인',
      whRate: supClamp(Number(p.whRate) || 0, 0, 30), wh: Math.max(0, Math.round(Number(p.wh) || 0)),
      net: Math.max(0, Math.round(Number(p.net) || 0)),
      status: SUP_PAY_STATUSES.indexOf(p.status) >= 0 ? p.status : '요청됨',
      date: ds,
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(p.dueDate)) ? String(p.dueDate) : supAddDays(ds, SUP_SETTLE_DAYS),
      ts: Number(p.ts) || Date.now(),
      accountId: String(p.accountId || ''), bank: supTrim(p.bank).slice(0, 24),
      numberMasked: supTrim(p.numberMasked).slice(0, 24), owner: supTrim(p.owner).slice(0, 20),
      accountKind: SUP_ACCOUNT_KINDS.indexOf(p.accountKind) >= 0 ? p.accountKind : '개인'
    };
  }
  function supFindAccount(id) { for (var i = 0; i < sup.accounts.length; i++) if (sup.accounts[i].id === id) return sup.accounts[i]; return null; }
  function supDefaultAccount() {
    if (!sup.accounts.length) return null;
    var a = sup.defaultAccountId ? supFindAccount(sup.defaultAccountId) : null;
    if (a) return a;
    sup.defaultAccountId = sup.accounts[0].id;
    return sup.accounts[0];
  }
  function supLoad() {
    var raw = supStorageGet(SUP_LS_SUPPORT);
    var s = supDefaultState();
    sup = s;
    if (raw && typeof raw === 'object') {
      var accs = Array.isArray(raw.accounts) ? raw.accounts : [];
      for (var i = 0; i < accs.length && s.accounts.length < SUP_MAX_ACCOUNTS; i++) { var a = supNormalizeAccount(accs[i]); if (a) s.accounts.push(a); }
      s.defaultAccountId = raw.defaultAccountId || null;
      if (s.defaultAccountId && !supFindAccount(s.defaultAccountId)) s.defaultAccountId = s.accounts.length ? s.accounts[0].id : null;
      if (!s.defaultAccountId && s.accounts.length) s.defaultAccountId = s.accounts[0].id;
      var tips = Array.isArray(raw.tips) ? raw.tips : [];
      for (var j = 0; j < tips.length; j++) { var tp = supNormalizeTip(tips[j]); if (tp) s.tips.push(tp); }
      var pays = Array.isArray(raw.payouts) ? raw.payouts : [];
      for (var k = 0; k < pays.length; k++) { var po = supNormalizePayout(pays[k]); if (po) s.payouts.push(po); }
      var cfg = raw.settle || {};
      var fr = Number(cfg.feeRate);
      s.settle.feeRate = isFinite(fr) ? supClamp(fr, 0, 30) : SUP_DEFAULT_FEE;
      s.settle.whKind = cfg.whKind === '사업자·법인' ? '사업자·법인' : '개인';
      s.settle.vat = !!cfg.vat;
    }
    sup = s;
  }
  var supSaveTimer = null;
  function supSave() { if (supSaveTimer) { clearTimeout(supSaveTimer); supSaveTimer = null; } supStorageSet(SUP_LS_SUPPORT, sup); }
  /* 슬라이더 드래그처럼 연속 input 이벤트가 오면 localStorage 쓰기를 200ms 로 묶는다 */
  function supSaveSoon() {
    if (supSaveTimer) clearTimeout(supSaveTimer);
    supSaveTimer = setTimeout(function () { supSaveTimer = null; supStorageSet(SUP_LS_SUPPORT, sup); }, 200);
  }
  function supSettleCfg() {
    if (!sup.settle) sup.settle = { feeRate: SUP_DEFAULT_FEE, whKind: '개인', vat: false };
    return sup.settle;
  }
  function supSettleCalc(gross, cfg) {
    gross = Math.max(0, Math.round(Number(gross) || 0));
    cfg = cfg || supSettleCfg();
    var feeRate = supClamp(Number(cfg.feeRate) || 0, 0, 30);
    var fee = Math.round(gross * feeRate / 100);
    var vatOn = !!cfg.vat;
    var vat = vatOn ? Math.round(fee * SUP_VAT_RATE / 100) : 0;
    var whKind = cfg.whKind === '사업자·법인' ? '사업자·법인' : '개인';
    var whRate = whKind === '개인' ? SUP_WH_INDIVIDUAL : 0;
    var wh = Math.round(gross * whRate / 100);
    var net = Math.max(0, gross - fee - vat - wh);
    return { gross: gross, feeRate: feeRate, fee: fee, vatOn: vatOn, vat: vat, whKind: whKind, whRate: whRate, wh: wh, net: net };
  }
  function supSyncSettleWithAccount(a) {
    if (!a) return;
    var s = supSettleCfg();
    if (a.kind === '개인') { s.whKind = '개인'; s.vat = false; }
    else { s.whKind = '사업자·법인'; s.vat = true; }
  }

  function supTipsTotal() { var s = 0; if (!sup) return 0; for (var i = 0; i < sup.tips.length; i++) s += Number(sup.tips[i].amount) || 0; return s; }
  function supPayoutTotal() { var s = 0; if (!sup) return 0; for (var i = 0; i < sup.payouts.length; i++) s += Number(sup.payouts[i].amount) || 0; return s; }
  function supTotalRevenue() { return supTipsTotal(); }
  function supAvailableRevenue() { return Math.max(0, supTotalRevenue() - supPayoutTotal()); }
  function supDailyTip(key) {
    var n = 0;
    for (var i = 0; i < sup.tips.length; i++) if (sup.tips[i].date === key) n += Number(sup.tips[i].amount) || 0;
    return n;
  }
  function supLast7() {
    var out = [], now = new Date();
    for (var i = 6; i >= 0; i--) {
      var dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      out.push({ key: supDateStr(dt), label: SUP_WD[dt.getDay()], today: i === 0 });
    }
    return out;
  }

  /* ── 응원(팁) 보내기 (모의) ─────────────────────────────── */
  function supPaintTipChips(amount) {
    supAll('#tip-chips .sup-tip-amt').forEach(function (c) { c.classList.toggle('is-on', Number(c.getAttribute('data-tip')) === Number(amount)); });
  }
  function supPickTip(amount) {
    amount = Math.round(Number(amount) || 0);
    var inp = $('tip-custom'); if (inp) inp.value = String(amount);
    supPaintTipChips(amount);
    return amount;
  }
  function supSendTip() {
    var inp = $('tip-custom');
    var raw = supTrim(inp ? inp.value : '');
    if (!/^\d+$/.test(raw)) { toast('응원 금액은 100원~100,000원까지 숫자로 입력해 주세요'); return null; }
    var amt = Number(raw);
    if (amt < SUP_TIP_MIN || amt > SUP_TIP_MAX) { toast('응원 금액은 100원~100,000원까지 보낼 수 있어요'); return null; }
    var note = supTrim(($('tip-note') || {}).value || '').slice(0, 40);
    var rec = { id: supUid('tip'), amount: amt, note: note, date: supToday(), ts: Date.now(), kind: 'tip' };
    sup.tips.push(rec);
    supSave();
    supRenderSupport();
    var ni = $('tip-note'); if (ni) ni.value = '';
    var ic = $('tip-custom'); if (ic) ic.value = '';
    supPaintTipChips(0);
    toast(supWon(amt) + ' 응원을 보냈어요 (모의) · 정산 가능 ' + supWon(supAvailableRevenue()));
    return rec;
  }

  /* ── 수익 대시보드 (통계 · 최근 7일 SVG 막대 · 최근 응원 내역) ── */
  function supRenderRevenue() {
    var tot = supTotalRevenue(), avail = supAvailableRevenue();
    supTxt('rev-total', supWon(tot));
    supTxt('rev-avail', supWon(avail));
    supTxt('rev-paid', supWon(supPayoutTotal()));
    supTxt('sup-tip-count', '응원 ' + sup.tips.length + '건');
    supTxt('tip-total-note', sup.tips.length ? ('총 ' + supWon(tot)) : '');
    supTxt('payout-avail', '출금 가능 ' + supWon(avail));

    var days = supLast7();
    var vals = days.map(function (d) { return supDailyTip(d.key); });
    var max = Math.max.apply(null, vals.concat([1]));
    var baseY = 118, plotH = 84, barW = 24, gap = 18, x0 = 22;
    var parts = ['<line class="ch-base" x1="12" y1="' + baseY + '" x2="308" y2="' + baseY + '"/>'];
    days.forEach(function (d, i) {
      var v = vals[i];
      var h = v > 0 ? Math.max(4, Math.round(v / max * plotH)) : 3;
      var x = x0 + i * (barW + gap), y = baseY - h;
      var cls = 'ch-bar' + (v > 0 ? ' on' : '') + (d.today ? ' today' : '');
      parts.push('<rect class="' + cls + '" x="' + x + '" y="' + y + '" width="' + barW + '" height="' + h + '" rx="6" data-date="' + d.key + '" data-amt="' + v + '"/>');
      if (v > 0) parts.push('<text class="ch-val" x="' + (x + barW / 2) + '" y="' + (y - 4) + '" text-anchor="middle">' + supEsc(supCompactWon(v)) + '</text>');
      parts.push('<text class="ch-label" x="' + (x + barW / 2) + '" y="137" text-anchor="middle">' + (d.today ? '오늘' : d.label) + '</text>');
    });
    var svg = $('rev-chart'); if (svg) svg.innerHTML = parts.join('');
    var total7 = vals.reduce(function (a, b) { return a + b; }, 0);
    supTxt('rev-7sum', '최근 7일 합계 ' + supWon(total7));

    var ledger = sup.tips.slice().sort(function (a, b) { return b.ts - a.ts; });
    if (!ledger.length) {
      supHTML('tip-list', '<li class="sup-empty">아직 응원 내역이 없어요.<br>위에서 응원을 보내 보세요.</li>');
    } else {
      supHTML('tip-list', ledger.slice(0, 30).map(function (x) {
        return '<li class="tip-item">' +
          '<div class="sup-led-main"><b>' + supEsc(x.note || '응원(팁)') + ' <span class="sup-st-badge">모의</span></b>' +
          '<span>' + supEsc(x.date) + ' · 응원(팁) · 실제 입금 없음</span></div>' +
          '<b class="sup-led-amt">+' + supWon(x.amount) + '</b></li>';
      }).join(''));
    }
  }

  /* ── 정산 UI · 계좌 · 모의 정산 · 명세서 ─────────────────── */
  function supRenderSettleUI() {
    var cfg = supSettleCfg();
    var rEl = $('fee-rate');
    if (rEl && Number(rEl.value) !== Number(cfg.feeRate)) rEl.value = String(cfg.feeRate);
    supTxt('fee-rate-v', supRate(cfg.feeRate) + '%');
    supAll('#fee-chips [data-fee]').forEach(function (b) { b.classList.toggle('is-on', Number(b.getAttribute('data-fee')) === Number(cfg.feeRate)); });
    supAll('#wh-seg [data-wh]').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-wh') === cfg.whKind); });
    var vc = $('vat-chk'); if (vc) vc.checked = !!cfg.vat;
    var c = supSettleCalc(supAvailableRevenue(), cfg);
    supTxt('settle-gross', '정산 가능 ' + supWon(c.gross));
    supTxt('st-gross', supWon(c.gross));
    supTxt('st-fee-rate', supRate(c.feeRate) + '%');
    supTxt('st-fee', '-' + supWon(c.fee));
    supTxt('st-vat', c.vatOn ? ('-' + supWon(c.vat)) : '미적용');
    var vr = $('st-vat-row'); if (vr) vr.classList.toggle('is-off', !c.vatOn);
    supTxt('st-vat-rate', SUP_VAT_RATE + '%');
    supTxt('st-wh-rate', supRate(c.whRate) + '%');
    supTxt('st-wh-kind', c.whKind);
    supTxt('st-wh', '-' + supWon(c.wh));
    supTxt('st-net', supWon(c.net));
  }
  function supRenderAccounts() {
    var list = sup.accounts || [];
    var def = supDefaultAccount();
    var html = list.map(function (a) {
      var isDef = !!def && def.id === a.id;
      var show = !!supRevealed[a.id];
      var armed = supArmedId === a.id;
      var bits = [a.owner ? ('예금주 ' + a.owner) : '예금주 미입력'];
      if (a.kind === '법인') bits.push('법인(주식회사 스위트서누)');
      else if (a.kind) bits.push(a.kind);
      if (a.memo) bits.push(a.memo);
      bits.push('기기에만 저장');
      return '<li class="sup-acc-card' + (isDef ? ' is-default' : '') + '" data-acc-id="' + supEsc(a.id) + '">' +
        '<div class="sup-acc-top"><b class="sup-acc-bank">' + supEsc(supBankLabel(a)) + '</b>' +
          (isDef ? '<span class="sup-badge-def">기본 정산 계좌</span>' : '') +
          '<span class="sup-badge-soft">' + supEsc(a.kind || '개인') + '</span></div>' +
        '<p class="sup-acc-num" data-acc-num>' + supEsc(show ? a.number : supMaskAccount(a.number)) + '</p>' +
        '<p class="sup-acc-sub">' + supEsc(bits.join(' · ')) + '</p>' +
        '<div class="sup-acc-acts">' +
          '<button class="sup-linkbtn" type="button" data-aact="reveal">' + (show ? '🙈 번호 숨기기' : '👁 번호 보기') + '</button>' +
          '<button class="sup-linkbtn" type="button" data-aact="copy">📋 복사</button>' +
          (isDef ? '' : '<button class="sup-linkbtn accent" type="button" data-aact="default">기본 지정</button>') +
          '<button class="sup-linkbtn" type="button" data-aact="edit">수정</button>' +
          '<button class="sup-linkbtn ' + (armed ? 'is-armed' : 'danger') + '" type="button" data-aact="del">' + (armed ? '정말 삭제?' : '삭제') + '</button>' +
        '</div>' +
      '</li>';
    }).join('');
    supHTML('acc-list', html);
    supTxt('acc-count', list.length + '/' + SUP_MAX_ACCOUNTS);
    var emp = $('acc-empty'); if (emp) emp.hidden = list.length > 0;
    var pa = $('payout-acct');
    if (pa) {
      if (def) {
        pa.classList.remove('is-empty');
        var ph = '기본 정산 계좌 · <b>' + supEsc(supBankLabel(def)) + ' ' + supEsc(supMaskAccount(def.number)) + '</b>' + (def.owner ? ' (' + supEsc(def.owner) + ')' : '');
        if (pa.__supHtml !== ph) { pa.__supHtml = ph; pa.innerHTML = ph; }
      } else {
        pa.classList.add('is-empty');
        if (pa.__supHtml !== '') { pa.__supHtml = ''; pa.textContent = '기본 정산 계좌가 없어요 — 정산 계좌를 먼저 등록해 주세요'; }
      }
    }
  }
  function supRenderPayouts() {
    if (!sup.payouts.length) {
      supHTML('payout-list', '<li class="sup-empty">아직 정산 요청이 없어요. 은행 계좌를 등록하고 [🏦 정산 요청 (모의)]를 눌러 보세요.</li>');
      return;
    }
    supHTML('payout-list', sup.payouts.slice().sort(function (a, b) { return b.ts - a.ts; }).map(function (p) {
      var stIdx = SUP_PAY_STATUSES.indexOf(p.status); if (stIdx < 0) stIdx = 0;
      var nextLabel = stIdx === 0 ? '검토중으로' : (stIdx === 1 ? '완료(모의)로' : '');
      return '<li class="pay-item" data-pay-id="' + supEsc(p.id) + '">' +
        '<div class="sup-led-main">' +
          '<b>정산 요청 (모의) <span class="sup-st-badge">' + supEsc(p.status) + '</span></b>' +
          '<span>' + supEsc(p.no) + ' · ' + supEsc(p.date) + ' · ' + supEsc(supPayoutWhere(p)) + ' · 입금 없음</span>' +
          '<span>총 ' + supWon(p.amount) + ' → 실수령 ' + supWon(p.net) + ' · 예정일 ' + supEsc(p.dueDate) + '</span>' +
        '</div>' +
        '<b class="sup-led-amt">' + supWon(p.amount) + '</b>' +
        '<div class="sup-led-acts">' +
          (nextLabel ? '<button class="sup-linkbtn" type="button" data-pact="status">' + nextLabel + '</button>' : '') +
          '<button class="sup-linkbtn accent" type="button" data-pact="statement">정산 명세서</button>' +
        '</div>' +
      '</li>';
    }).join(''));
  }
  function supShowAccErr(msg) {
    var el = $('acc-err'); if (!el) return false;
    if (!msg) { el.hidden = true; el.textContent = ''; return false; }
    el.hidden = false; el.textContent = msg; return false;
  }
  function supAccKindNote(kind) {
    if (kind === '법인') return '법인(주식회사 스위트서누 · 사업자등록번호 350-34-00458) 명의 계좌로 정산받아요';
    if (kind === '개인사업자') return '개인사업자 명의 계좌로 정산받아요';
    return '개인 명의 계좌로 정산받아요';
  }
  function supSelectAccKind(kind) {
    if (SUP_ACCOUNT_KINDS.indexOf(kind) < 0) kind = '개인';
    supAccKind = kind;
    supAll('#acc-kind [data-acc-kind]').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-acc-kind') === kind); });
    supTxt('acc-kind-note', supAccKindNote(kind));
    return kind;
  }
  function supSyncBankCustom() {
    var sel = $('acc-bank');
    var show = !!sel && sel.value === '기타';
    var f = $('acc-bank-custom-field'); if (f) f.hidden = !show;
    return show;
  }
  function supPaintBankOptions() {
    var sel = $('acc-bank'); if (!sel) return;
    sel.innerHTML = SUP_BANKS.map(function (b) { return '<option value="' + supEsc(b) + '">' + supEsc(b) + '</option>'; }).join('');
  }
  function supOpenAccountSheet(id) {
    var a = id ? supFindAccount(id) : null;
    supAccEditId = a ? a.id : null;
    supTxt('acc-title', a ? '정산 계좌 수정' : '정산 계좌 등록');
    supTxt('acc-sub', SUP_PRIVACY);
    var v = function (eid, val) { var el = $(eid); if (el) el.value = val; };
    v('acc-bank', a ? a.bank : '토스뱅크');
    v('acc-bank-custom', a ? (a.bankName || '') : '');
    v('acc-owner', a ? (a.owner || '') : '');
    v('acc-number', a ? a.number : '');
    v('acc-memo', a ? (a.memo || '') : '');
    supSelectAccKind(a ? a.kind : '개인');
    supSyncBankCustom();
    supShowAccErr('');
    openSheet('account');
    return a;
  }
  function supSaveAccount() {
    var bank = ($('acc-bank') || {}).value || '토스뱅크';
    if (SUP_BANKS.indexOf(bank) < 0) bank = '토스뱅크';
    var bankName = supTrim(($('acc-bank-custom') || {}).value || '').slice(0, 20);
    if (bank === '기타' && !bankName) return supShowAccErr('기타 은행은 은행 이름을 직접 입력해 주세요.');
    var owner = supTrim(($('acc-owner') || {}).value || '').slice(0, 20);
    var numberRaw = supTrim(($('acc-number') || {}).value || '');
    if (!numberRaw) return supShowAccErr('계좌번호를 입력해 주세요.');
    if (/[^0-9\-]/.test(numberRaw)) return supShowAccErr('계좌번호는 숫자와 하이픈(-)만 입력할 수 있어요.');
    var digits = supDigits(numberRaw);
    if (digits.length < 8 || digits.length > 20) return supShowAccErr('계좌번호는 숫자 8~20자리로 입력해 주세요. (현재 ' + digits.length + '자리)');
    var kind = SUP_ACCOUNT_KINDS.indexOf(supAccKind) >= 0 ? supAccKind : '개인';
    var memo = supTrim(($('acc-memo') || {}).value || '').slice(0, 40);
    for (var i = 0; i < sup.accounts.length; i++) {
      var x = sup.accounts[i];
      if (x.id !== supAccEditId && supDigits(x.number) === digits) return supShowAccErr('이미 등록된 계좌번호예요.');
    }
    if (supAccEditId) {
      var target = supFindAccount(supAccEditId);
      if (!target) return supShowAccErr('계좌를 찾을 수 없어요.');
      target.bank = bank; target.bankName = bank === '기타' ? bankName : '';
      target.owner = owner; target.number = numberRaw; target.kind = kind; target.memo = memo;
      delete supRevealed[target.id];
      if (sup.defaultAccountId === target.id) supSyncSettleWithAccount(target);
      supSave();
      closeSheets();
      supRenderSupport();
      toast('정산 계좌를 수정했어요');
      supAccEditId = null;
      return true;
    }
    if (sup.accounts.length >= SUP_MAX_ACCOUNTS) return supShowAccErr('정산 계좌는 최대 ' + SUP_MAX_ACCOUNTS + '개까지 등록할 수 있어요.');
    var acc = {
      id: supUid('acc'), bank: bank, bankName: bank === '기타' ? bankName : '',
      owner: owner, number: numberRaw, kind: kind, memo: memo, ts: Date.now()
    };
    sup.accounts.push(acc);
    var becameDefault = false;
    if (!sup.defaultAccountId || !supFindAccount(sup.defaultAccountId)) { sup.defaultAccountId = acc.id; becameDefault = true; }
    if (becameDefault) supSyncSettleWithAccount(acc);
    supSave();
    closeSheets();
    supRenderSupport();
    toast('정산 계좌를 등록했어요 · ' + supBankLabel(acc) + ' ' + supMaskAccount(acc.number));
    supAccEditId = null;
    return true;
  }
  function supSetDefaultAccount(id) {
    var a = supFindAccount(id); if (!a) return false;
    if (sup.defaultAccountId === id) return true;
    sup.defaultAccountId = id;
    supSyncSettleWithAccount(a);
    supSave();
    supRenderSupport();
    toast('기본 정산 계좌로 지정했어요 · ' + supBankLabel(a) + ' ' + supMaskAccount(a.number));
    return true;
  }
  function supDeleteAccount(id) {
    var a = supFindAccount(id); if (!a) return false;
    sup.accounts = sup.accounts.filter(function (x) { return x.id !== id; });
    delete supRevealed[id];
    var changedTo = null;
    if (sup.defaultAccountId === id || !supFindAccount(sup.defaultAccountId)) {
      sup.defaultAccountId = sup.accounts.length ? sup.accounts[0].id : null;
      if (sup.defaultAccountId) { changedTo = supFindAccount(sup.defaultAccountId); supSyncSettleWithAccount(changedTo); }
    }
    supSave();
    supRenderSupport();
    return { ok: true, changedTo: changedTo };
  }
  function supToggleAccReveal(id) {
    var a = supFindAccount(id); if (!a) return false;
    if (supRevealed[id]) delete supRevealed[id]; else supRevealed[id] = true;
    supRenderAccounts();
    return !!supRevealed[id];
  }
  function supArmOrDeleteAccount(id) {
    if (supArmedId === id) {
      if (!supFindAccount(id)) return false;
      supArmedId = null;
      if (supArmedTimer) { clearTimeout(supArmedTimer); supArmedTimer = null; }
      var res = supDeleteAccount(id);
      toast('정산 계좌를 삭제했어요' + (res.changedTo ? ' · 기본 계좌를 ' + supBankLabel(res.changedTo) + ' ' + supMaskAccount(res.changedTo.number) + '로 바꿨어요' : ''));
      return true;
    }
    supArmedId = id;
    if (supArmedTimer) clearTimeout(supArmedTimer);
    supArmedTimer = setTimeout(function () { supArmedId = null; try { supRenderAccounts(); } catch (e) { } }, 3200);
    supRenderAccounts();
    toast('한 번 더 누르면 삭제돼요');
    return false;
  }
  function supOpenShareSheet(text) {
    var ta = $('share-text'); if (ta) ta.value = String(text == null ? '' : text);
    openSheet('share');
    return true;
  }
  function supSelectShareText() { try { var el = $('share-text'); el.focus({ preventScroll: true }); el.select(); } catch (e) { } }
  /* 클립보드 API 0건: 복사는 선택 가능한 문구 시트로 보여 준다 */
  function supCopyAccount(id) {
    var a = supFindAccount(id); if (!a) return false;
    var text = supBankLabel(a) + ' ' + a.number + '\n예금주: ' + (a.owner || '—');
    supOpenShareSheet(text);
    toast('아래 문구를 길게 눌러 복사해 주세요');
    return true;
  }

  /* ── 모의 정산 요청 · 정산 명세서 (MUS-YYYYMMDD-NNN · D+7) ── */
  function supFindPayout(id) {
    for (var i = 0; i < sup.payouts.length; i++) if (sup.payouts[i].id === id) return sup.payouts[i];
    return null;
  }
  function supPayoutWhere(p) {
    return (p.bank || p.numberMasked) ? ((p.bank || '계좌') + ' ' + (p.numberMasked || '')) : '계좌 미지정';
  }
  function supRequestPayout() {
    var acc = supDefaultAccount();
    if (!acc) { toast('정산 계좌를 먼저 등록해 주세요'); supOpenAccountSheet(); return null; }
    var avail = supAvailableRevenue();
    if (avail <= 0) { toast('정산할 수 있는 수익이 없어요 · 먼저 응원(팁)으로 모의 수익을 만들어 보세요'); return null; }
    var calc = supSettleCalc(avail, supSettleCfg());
    var date = supToday();
    var seq = 1;
    sup.payouts.forEach(function (p) { if (p.date === date) seq++; });
    var rec = {
      id: supUid('pay'), no: 'MUS-' + date.replace(/-/g, '') + '-' + supPad3(seq),
      amount: avail, feeRate: calc.feeRate, fee: calc.fee, vatOn: calc.vatOn, vat: calc.vat,
      whKind: calc.whKind, whRate: calc.whRate, wh: calc.wh, net: calc.net,
      status: '요청됨', date: date, dueDate: supAddDays(date, SUP_SETTLE_DAYS), ts: Date.now(),
      accountId: acc.id, bank: supBankLabel(acc), numberMasked: supMaskAccount(acc.number),
      owner: acc.owner || '', accountKind: acc.kind || '개인'
    };
    sup.payouts.push(rec);
    supSave();
    supRenderSupport();
    toast('정산 요청(모의) 완료 · 총 ' + supWon(avail) + ' → 실수령 예정 ' + supWon(calc.net) + ' (실제 입금 없음)');
    return rec;
  }
  function supAdvancePayoutStatus(id) {
    var p = supFindPayout(id); if (!p) return null;
    var i = SUP_PAY_STATUSES.indexOf(p.status); if (i < 0) i = 0;
    if (i >= SUP_PAY_STATUSES.length - 1) { toast('이미 완료(모의) 상태예요'); return p.status; }
    p.status = SUP_PAY_STATUSES[i + 1];
    supSave();
    supRenderSupport();
    toast('정산 상태를 "' + p.status + '"(으)로 바꿨어요');
    return p.status;
  }
  function supStatementRows(p) {
    return {
      meta: [
        ['정산 번호', p.no || '—'],
        ['일자', p.date],
        ['정산 예정일', p.dueDate],
        ['상태', p.status],
        ['은행', p.bank || '—'],
        ['예금주', p.owner || '미입력'],
        ['계좌', p.numberMasked || '—'],
        ['사업자 구분', p.accountKind || '—']
      ],
      amt: [
        ['총 정산 금액', supWon(p.amount)],
        ['플랫폼/PG 수수료 (' + supRate(p.feeRate) + '%)', '-' + supWon(p.fee)],
        ['부가세 (' + SUP_VAT_RATE + '%' + (p.vatOn ? '' : ' · 미적용') + ')', p.vatOn ? '-' + supWon(p.vat) : '미적용'],
        ['원천징수 (' + supRate(p.whRate) + '% · ' + p.whKind + ')', '-' + supWon(p.wh)],
        ['실수령 예정액', supWon(p.net)]
      ]
    };
  }
  function supRenderStatement(p) {
    var rows = supStatementRows(p);
    supHTML('stmt-meta', rows.meta.map(function (r) {
      return '<li><span>' + supEsc(r[0]) + '</span><b>' + supEsc(r[1]) + '</b></li>';
    }).join(''));
    supHTML('stmt-amt', rows.amt.map(function (r, i) {
      return '<li' + (i === rows.amt.length - 1 ? ' class="is-net"' : '') + '><span>' + supEsc(r[0]) + '</span><b>' + supEsc(r[1]) + '</b></li>';
    }).join(''));
    supTxt('stmt-sub', '모의 정산 명세서 · ' + (p.no || p.date) + ' · 실제 입금 없음');
  }
  function supOpenStatement(id) {
    var p = supFindPayout(id); if (!p) return null;
    supStmtId = id;
    supRenderStatement(p);
    supDrawStatement(p);
    openSheet('statement');
    return p;
  }

  /* ── 1080×1350 정산 명세서 카드 (웜 선셋 스튜디오 · 코랄 · 피치 · 골드) ── */
  function supRRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  function supFitText(ctx, text, x, y, maxW, base, weight, color, align) {
    var size = base;
    for (var i = 0; i < 22; i++) {
      ctx.font = (weight || '700') + ' ' + size + 'px ' + SUP_FONT;
      var w = 0;
      try { w = ctx.measureText(String(text)).width; } catch (e) { w = 0; }
      if (w <= maxW || size <= 18) break;
      size -= 2;
    }
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(text), x, y);
  }
  function supPaintStatementBackdrop(ctx) {
    var g = ctx.createLinearGradient(0, 0, 0, SUP_H);
    g.addColorStop(0, '#2b1729');
    g.addColorStop(0.45, '#1b1120');
    g.addColorStop(1, '#150e18');
    ctx.fillStyle = g; ctx.fillRect(0, 0, SUP_W, SUP_H);
    try {
      var rg = ctx.createRadialGradient(900, 80, 10, 900, 80, 600);
      rg.addColorStop(0, 'rgba(255,142,124,0.36)'); rg.addColorStop(1, 'rgba(255,142,124,0)');
      ctx.fillStyle = rg; ctx.fillRect(0, 0, SUP_W, SUP_H);
      var pg = ctx.createRadialGradient(120, 1290, 10, 120, 1290, 560);
      pg.addColorStop(0, 'rgba(201,180,255,0.24)'); pg.addColorStop(1, 'rgba(201,180,255,0)');
      ctx.fillStyle = pg; ctx.fillRect(0, 0, SUP_W, SUP_H);
      var gg = ctx.createRadialGradient(540, 1340, 10, 540, 1340, 420);
      gg.addColorStop(0, 'rgba(255,197,155,0.22)'); gg.addColorStop(1, 'rgba(255,197,155,0)');
      ctx.fillStyle = gg; ctx.fillRect(0, 0, SUP_W, SUP_H);
    } catch (e) { }
    ctx.strokeStyle = 'rgba(255,210,184,0.2)'; ctx.lineWidth = 2;
    supRRect(ctx, 40, 40, SUP_W - 80, SUP_H - 80, 44); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,142,124,0.6)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(64, 142); ctx.lineTo(190, 142); ctx.stroke();
  }
  function supPaintStatementCard(ctx, p) {
    supPaintStatementBackdrop(ctx);
    var brand = profStudio();
    ctx.font = '700 24px ' + SUP_FONT;
    var bw = 440;
    try { bw = Math.max(360, Math.round(ctx.measureText(brand).width) + 64); } catch (e) { }
    supRRect(ctx, 64, 66, bw, 54, 27);
    ctx.fillStyle = 'rgba(255,142,124,0.2)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,142,124,0.62)'; ctx.lineWidth = 2;
    supRRect(ctx, 64, 66, bw, 54, 27); ctx.stroke();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffc59b';
    ctx.fillText(brand, 96, 101);

    ctx.fillStyle = '#fff4ea';
    ctx.font = '800 72px ' + SUP_FONT;
    ctx.fillText('정산 명세서', 64, 232);
    ctx.fillStyle = '#e6d1d6';
    ctx.font = '700 28px ' + SUP_FONT;
    ctx.textAlign = 'right';
    ctx.fillText('모의 · 실제 입금 없음', 1016, 228);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,244,234,0.82)';
    ctx.font = '600 28px ' + SUP_FONT;
    ctx.fillText((p.no || '—') + ' · ' + p.date, 66, 286);

    var meta = [
      ['정산번호', p.no || '—'],
      ['일자 / 예정일', p.date + ' / ' + p.dueDate],
      ['상태', p.status],
      ['은행 · 예금주', (p.bank || '—') + ' · ' + (p.owner || '미입력')],
      ['계좌 (마스킹)', p.numberMasked || '—'],
      ['사업자 구분', p.accountKind || '—']
    ];
    for (var i = 0; i < meta.length; i++) {
      var yy = 356 + i * 46;
      ctx.fillStyle = 'rgba(255,244,234,0.62)';
      ctx.font = '600 28px ' + SUP_FONT;
      ctx.fillText(meta[i][0], 66, yy);
      supFitText(ctx, meta[i][1], 350, yy, 668, 30, '700', '#fff4ea', 'left');
    }

    supRRect(ctx, 62, 648, 956, 372, 30);
    ctx.fillStyle = 'rgba(255,246,238,0.07)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,210,184,0.24)'; ctx.lineWidth = 2;
    supRRect(ctx, 62, 648, 956, 372, 30); ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,244,234,0.85)';
    ctx.font = '600 30px ' + SUP_FONT;
    ctx.fillText('총 정산 금액', 92, 712);
    supFitText(ctx, supWon(p.amount), 988, 714, 420, 46, '800', '#fff4ea', 'right');
    ctx.strokeStyle = 'rgba(255,210,184,0.2)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(92, 744); ctx.lineTo(988, 744); ctx.stroke();

    var rows = [
      ['플랫폼/PG 수수료 (' + supRate(p.feeRate) + '%)', '-' + supWon(p.fee)],
      ['부가세 (' + SUP_VAT_RATE + '%' + (p.vatOn ? '' : ' · 미적용') + ')', p.vatOn ? '-' + supWon(p.vat) : '미적용'],
      ['원천징수 (' + supRate(p.whRate) + '% · ' + p.whKind + ')', '-' + supWon(p.wh)]
    ];
    for (var r = 0; r < rows.length; r++) {
      var ry = 796 + r * 46;
      supFitText(ctx, rows[r][0], 92, ry, 560, 28, '600', 'rgba(255,244,234,0.82)', 'left');
      supFitText(ctx, rows[r][1], 988, ry, 280, 30, '700', '#fff4ea', 'right');
    }
    ctx.strokeStyle = 'rgba(255,210,184,0.24)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(92, 922); ctx.lineTo(988, 922); ctx.stroke();
    supFitText(ctx, '실수령 예정액', 92, 982, 420, 38, '700', '#ffc59b', 'left');
    supFitText(ctx, supWon(p.net), 988, 986, 440, 66, '800', '#ff9d8b', 'right');

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,244,234,0.82)';
    ctx.font = '600 26px ' + SUP_FONT;
    ctx.fillText('모의 정산 명세서예요. 실제 은행 이체·입금은 없어요.', 66, 1066);
    ctx.fillStyle = 'rgba(255,244,234,0.6)';
    ctx.font = '600 24px ' + SUP_FONT;
    ctx.fillText('자동 정산·입금은 서버/PG 연동 후 가능해요.', 66, 1104);

    ctx.strokeStyle = 'rgba(255,210,184,0.24)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(120, 1148); ctx.lineTo(SUP_W - 120, 1148); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,244,234,0.95)';
    ctx.font = '800 34px ' + SUP_FONT;
    ctx.fillText(SUP_HANDLE, SUP_W / 2, 1208);
    ctx.fillStyle = 'rgba(255,244,234,0.8)';
    ctx.font = '600 25px ' + SUP_FONT;
    ctx.fillText('주식회사 스위트서누 · 대표 박선우 · 사업자등록번호 350-34-00458', SUP_W / 2, 1254);
    ctx.fillStyle = 'rgba(255,244,234,0.58)';
    ctx.font = '600 22px ' + SUP_FONT;
    ctx.fillText(profStudio() + ' · ' + profArtist() + ' v' + SUP_VER, SUP_W / 2, 1290);
  }
  function supDrawStatement(p) {
    var canvas = $('stmt-canvas'); if (!canvas || !p) return;
    var ctx = null;
    try { ctx = canvas.getContext('2d'); } catch (e) { ctx = null; }
    if (!ctx) return;
    var skey = [p.id, p.no, p.date, p.dueDate, p.status, p.amount, p.feeRate, p.fee, p.vatOn, p.vat, p.whKind, p.whRate, p.wh, p.net, p.bank, p.numberMasked, p.owner, p.accountKind, profStudio(), profArtist()].join('|');
    if (canvas.__supKey === skey) return;   // 같은 명세서면 캔버스를 다시 그리지 않는다
    try {
      ctx.clearRect(0, 0, SUP_W, SUP_H);
      supPaintStatementCard(ctx, p);
      canvas.__supKey = skey;
    } catch (e) { }
  }
  function supStatementDataUrl() {
    var c = $('stmt-canvas');
    try { return c.toDataURL('image/png'); } catch (e) { return ''; }
  }
  function supStatementFilename(p) { return 'SweetSeonu_Music_statement_' + (p && p.no ? p.no : supToday()) + '.png'; }
  function supStatementShareText(p) {
    return profStudio() + ' · ' + profArtist() + ' 🎵\n정산 명세서 (모의) · ' + (p.no || p.date) + '\n총 ' + supWon(p.amount) + ' → 실수령 예정 ' + supWon(p.net) + ' · ' + supPayoutWhere(p) + '\n' + SUP_URL;
  }
  function supSaveStatementPng() {
    var p = supFindPayout(supStmtId); if (!p) { toast('정산 내역을 찾을 수 없어요'); return false; }
    var dataUrl = supStatementDataUrl(); if (!dataUrl) { toast('명세서를 만들지 못했어요'); return false; }
    var filename = supStatementFilename(p);
    var b = supBridge();
    if (b && b.saveImage) { try { b.saveImage(dataUrl, filename); toast('갤러리 Pictures/스위트서누에 저장했어요'); return true; } catch (e) { } }
    supDownload(dataUrl, filename);
    toast('명세서 PNG를 저장했어요');
    return true;
  }
  function supShareStatementPng() {
    var p = supFindPayout(supStmtId); if (!p) { toast('정산 내역을 찾을 수 없어요'); return false; }
    var dataUrl = supStatementDataUrl(); if (!dataUrl) { toast('명세서를 만들지 못했어요'); return false; }
    var filename = supStatementFilename(p), text = supStatementShareText(p);
    var b = supBridge();
    if (b && b.shareImage) { try { b.shareImage(dataUrl, filename, text); toast('공유 창을 열었어요'); return true; } catch (e) { } }
    supDownload(dataUrl, filename);
    supOpenShareSheet(text);
    toast('명세서 PNG를 저장하고 공유 문구를 열었어요');
    return true;
  }

  function supRenderSupport() {
    if (!sup) return;
    supRenderLinksUI();
    supRenderRevenue();
    supRenderSettleUI();
    supRenderAccounts();
    supRenderPayouts();
    supTxt('sup-notice', SUP_NOTICE);
    supTxt('acc-privacy', SUP_PRIVACY);
    supTxt('sup-foot-ver', profStudio() + ' v' + SUP_VER);
  }

  /* ── 후원·정산 이벤트 바인딩 ───────────────────────────── */
  function bindSupport() {
    supLoadLinks();
    supLoad();
    supPaintBankOptions();
    supRenderSupport();

    var mt = $('mode-tabs');
    if (mt) mt.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-tab]') : null;
      if (b) switchModeTab(b.getAttribute('data-tab'));
    });

    var on = function (id, ev, fn) { var el = $(id); if (el) el.addEventListener(ev, fn); };
    on('sup-kakao-btn', 'click', function () { supOpenDonateLink('kakao'); });
    on('sup-toss-btn', 'click', function () { supOpenDonateLink('toss'); });
    on('sup-links-btn', 'click', function () { supOpenLinksSheet(); });
    on('link-save', 'click', function () { supSaveLinksFromSheet(); });
    supAll('#tip-chips .sup-tip-amt').forEach(function (b) { b.addEventListener('click', function () { supPickTip(b.getAttribute('data-tip')); }); });
    on('tip-custom', 'input', function () { supPaintTipChips(Number(this.value)); });
    on('btn-tip-send', 'click', function () { supSendTip(); });
    on('btn-payout', 'click', function () { supRequestPayout(); });
    on('btn-statement-last', 'click', function () {
      if (!sup.payouts.length) { toast('정산 명세서가 없어요 · 먼저 모의 정산을 요청해 주세요'); return; }
      var last = sup.payouts.slice().sort(function (a, b) { return b.ts - a.ts; })[0];
      supOpenStatement(last.id);
    });
    on('fee-rate', 'input', function () {
      supSettleCfg().feeRate = supClamp(Number(this.value) || 0, 0, 30);
      supRenderSettleUI(); supSaveSoon();
    });
    on('fee-rate', 'change', function () { supSave(); });
    supAll('#fee-chips [data-fee]').forEach(function (b) {
      b.addEventListener('click', function () {
        supSettleCfg().feeRate = supClamp(Number(b.getAttribute('data-fee')) || 0, 0, 30);
        supSave(); supRenderSettleUI();
      });
    });
    supAll('#wh-seg [data-wh]').forEach(function (b) {
      b.addEventListener('click', function () {
        supSettleCfg().whKind = b.getAttribute('data-wh') === '사업자·법인' ? '사업자·법인' : '개인';
        supSave(); supRenderSettleUI();
      });
    });
    on('vat-chk', 'change', function () { supSettleCfg().vat = !!this.checked; supSave(); supRenderSettleUI(); });

    var pl = $('payout-list');
    if (pl) pl.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('button[data-pact]') : null;
      if (!t) return;
      var li = t.closest('.pay-item');
      var id = li ? li.getAttribute('data-pay-id') : '';
      var act = t.getAttribute('data-pact');
      if (act === 'status') supAdvancePayoutStatus(id);
      else if (act === 'statement') supOpenStatement(id);
    });
    var al = $('acc-list');
    if (al) al.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('button[data-aact]') : null;
      if (!t) return;
      var card = t.closest('.sup-acc-card');
      var id = card ? card.getAttribute('data-acc-id') : '';
      var act = t.getAttribute('data-aact');
      if (act === 'reveal') supToggleAccReveal(id);
      else if (act === 'copy') supCopyAccount(id);
      else if (act === 'default') supSetDefaultAccount(id);
      else if (act === 'edit') supOpenAccountSheet(id);
      else if (act === 'del') supArmOrDeleteAccount(id);
    });
    on('btn-acc-add', 'click', function () {
      if (sup.accounts.length >= SUP_MAX_ACCOUNTS) { toast('정산 계좌는 최대 ' + SUP_MAX_ACCOUNTS + '개까지 등록할 수 있어요'); return; }
      supOpenAccountSheet();
    });
    on('acc-bank', 'change', supSyncBankCustom);
    supAll('#acc-kind [data-acc-kind]').forEach(function (b) { b.addEventListener('click', function () { supSelectAccKind(b.getAttribute('data-acc-kind')); }); });
    on('acc-save', 'click', function () { supSaveAccount(); });
    on('stmt-save', 'click', function () { supSaveStatementPng(); });
    on('stmt-share', 'click', function () { supShareStatementPng(); });
    on('share-select', 'click', supSelectShareText);

    ['links', 'account', 'statement', 'share'].forEach(function (key) {
      var bd = $(key + '-backdrop');
      if (bd) bd.addEventListener('click', closeSheets);
    });
  }

  /* ============================================================
     v1.3.0 — ✏️ 이름·프로필 · 🎛️ 자유 재생 · ✂️ 자르기·편집 · 🎭 자유 믹싱 · 내 앨범 관리
     ============================================================ */

  /* ── ✏️ 이름·프로필 ─────────────────────────────────────── */
  var PROF_LS = 'hyeri_music_profile_v1';
  var PROF_DEFAULTS = { studio: '스위트서누 뮤직', intro: '스위트서누와 만드는 나만의 노래', artist: '스위트서누' };
  var PROF_DEFAULT_AVATAR = 'hyeri_sm.jpg';
  var PROF_DB = 'hyeri_music_profile';
  var PROF_STORE = 'meta';
  var profile = { studio: PROF_DEFAULTS.studio, intro: PROF_DEFAULTS.intro, artist: PROF_DEFAULTS.artist };
  var avatarUrl = null;   /* 현재 대표 사진 (object URL 또는 data URL) */
  var avatarMem = null;   /* IndexedDB 를 못 쓸 때 이번 세션 보관 */

  function profTrim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, '').replace(/\s+/g, ' '); }
  function profStudio() { return profile.studio || PROF_DEFAULTS.studio; }
  function profArtist() { return profile.artist || PROF_DEFAULTS.artist; }
  function profIntro() { return profile.intro || PROF_DEFAULTS.intro; }

  function profNormalize(o) {
    var src = o || {};
    return {
      studio: profTrim(src.studio).slice(0, 20) || PROF_DEFAULTS.studio,
      intro: profTrim(src.intro).slice(0, 40) || PROF_DEFAULTS.intro,
      artist: profTrim(src.artist).slice(0, 16) || PROF_DEFAULTS.artist
    };
  }
  function profLoad() {
    profile = profNormalize(supStorageGet(PROF_LS));
  }
  function profPersist() {
    supStorageSet(PROF_LS, { studio: profile.studio, intro: profile.intro, artist: profile.artist });
  }
  function profDbOpen() {
    return new Promise(function (resolve, reject) {
      try {
        if (!root.indexedDB) { reject(new Error('no idb')); return; }
        var req = root.indexedDB.open(PROF_DB, 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames || !db.objectStoreNames.contains(PROF_STORE)) {
            db.createObjectStore(PROF_STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error || new Error('idb')); };
        req.onblocked = function () { reject(new Error('idb blocked')); };
      } catch (e) { reject(e); }
    });
  }
  function profAvatarSave(blob) {
    avatarMem = blob;
    return profDbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        try {
          var t = db.transaction(PROF_STORE, 'readwrite');
          var req = t.objectStore(PROF_STORE).put({ id: 'avatar', blob: blob, mime: blob.type || 'image/jpeg', createdAt: Date.now() });
          req.onsuccess = function () { try { db.close(); } catch (e) { } resolve(true); };
          req.onerror = function () { reject(req.error || new Error('put')); };
        } catch (e) { reject(e); }
      });
    }).catch(function () { return false; });
  }
  function profAvatarRemove() {
    avatarMem = null;
    return profDbOpen().then(function (db) {
      return new Promise(function (resolve) {
        try {
          var t = db.transaction(PROF_STORE, 'readwrite');
          var req = t.objectStore(PROF_STORE).delete('avatar');
          req.onsuccess = function () { try { db.close(); } catch (e) { } resolve(true); };
          req.onerror = function () { resolve(false); };
        } catch (e) { resolve(false); }
      });
    }).catch(function () { return false; });
  }
  function profAvatarGet() {
    return profDbOpen().then(function (db) {
      return new Promise(function (resolve) {
        try {
          var t = db.transaction(PROF_STORE, 'readonly');
          var req = t.objectStore(PROF_STORE).get('avatar');
          req.onsuccess = function () { try { db.close(); } catch (e) { } resolve(req.result || null); }
          req.onerror = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    }).catch(function () { return null; });
  }
  function profBlobToUrl(blob) {
    try {
      if (root.URL && root.URL.createObjectURL) return root.URL.createObjectURL(blob);
    } catch (e) { }
    return null;
  }
  function profBlobToDataUrl(blob) {
    return new Promise(function (resolve) {
      try {
        var r = new root.FileReader();
        r.onload = function () { resolve(String(r.result || '')); };
        r.onerror = function () { resolve(''); };
        r.readAsDataURL(blob);
      } catch (e) { resolve(''); }
    });
  }
  function profLoadAvatarAsync() {
    return profAvatarGet().then(function (rec) {
      if (!rec || !rec.blob) return null;
      avatarMem = rec.blob;
      if (avatarUrl && /^blob:/.test(avatarUrl)) { try { root.URL.revokeObjectURL(avatarUrl); } catch (e) { } }
      avatarUrl = profBlobToUrl(rec.blob);
      if (avatarUrl) return true;
      return profBlobToDataUrl(rec.blob).then(function (u) { avatarUrl = u || null; return !!avatarUrl; });
    }).then(function () { applyProfile(); return true; }).catch(function () { return false; });
  }
  /** 사진 파일 → 320×320 정사각 JPEG Blob 으로 줄인다 */
  function profResizeToBlob(file) {
    return new Promise(function (resolve) {
      if (!file) { resolve(null); return; }
      if (!root.FileReader || !root.Image || !doc.createElement) { resolve(file); return; }
      try {
        var reader = new root.FileReader();
        reader.onload = function () {
          var dataUrl = String(reader.result || '');
          var img = new root.Image();
          img.onload = function () {
            try {
              var size = 320;
              var cv = doc.createElement('canvas');
              cv.width = size; cv.height = size;
              var ctx = cv.getContext('2d');
              if (!ctx) throw new Error('no canvas');
              var iw = img.width || size, ih = img.height || size;
              var side = Math.min(iw, ih);
              var sx = (iw - side) / 2, sy = (ih - side) / 2;
              ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
              var out = cv.toDataURL('image/jpeg', 0.84);
              var blob = base64ToBlob(out.split(',')[1] || '', 'image/jpeg');
              resolve(blob || file);
            } catch (e) { resolve(file); }
          };
          img.onerror = function () { resolve(file); };
          img.src = dataUrl;
        };
        reader.onerror = function () { resolve(file); };
        reader.readAsDataURL(file);
      } catch (e) { resolve(file); }
    });
  }
  function profSetAvatarBlob(blob) {
    if (!blob) return Promise.resolve(false);
    return profAvatarSave(blob).then(function () {
      if (avatarUrl && /^blob:/.test(avatarUrl)) { try { root.URL.revokeObjectURL(avatarUrl); } catch (e) { } }
      avatarUrl = profBlobToUrl(blob);
      if (avatarUrl) return true;
      return profBlobToDataUrl(blob).then(function (u) { avatarUrl = u || null; return !!avatarUrl; });
    }).then(function (ok) {
      applyProfile();
      if ($('prof-ava-img')) $('prof-ava-img').src = avatarUrl || PROF_DEFAULT_AVATAR;
      return ok;
    });
  }
  function profSetAvatarDataUrl(dataUrl) {
    var s = String(dataUrl || '');
    var m = /^data:([^;,]+)?(;base64)?,(.*)$/.exec(s);
    if (!m) return Promise.resolve(false);
    var mime = m[1] || 'image/jpeg';
    var blob;
    if (m[2]) blob = base64ToBlob(m[3], mime);
    else { try { blob = new root.Blob([decodeURIComponent(m[3])], { type: mime }); } catch (e) { blob = null; } }
    if (!blob) return Promise.resolve(false);
    return profSetAvatarBlob(blob);
  }
  function profHandleFile(file) {
    if (!file) return Promise.resolve(false);
    if (file.type && String(file.type).indexOf('image/') !== 0) {
      toast('사진 파일만 넣을 수 있어요');
      return Promise.resolve(false);
    }
    toast('사진을 다듬는 중이에요…', 1200);
    return profResizeToBlob(file).then(function (blob) {
      return profSetAvatarBlob(blob);
    }).then(function (ok) {
      if (ok) toast('대표 사진을 바꿨어요');
      else toast('사진을 저장하지 못했어요');
      return ok;
    }).catch(function () { toast('사진을 읽지 못했어요'); return false; });
  }
  function supShowProfErr(msg) {
    var el = $('prof-err'); if (!el) return false;
    if (!msg) { el.hidden = true; el.textContent = ''; return false; }
    el.hidden = false; el.textContent = msg; return false;
  }
  function openProfileSheet() {
    if ($('prof-studio')) $('prof-studio').value = profile.studio;
    if ($('prof-intro')) $('prof-intro').value = profile.intro;
    if ($('prof-artist')) $('prof-artist').value = profile.artist;
    if ($('prof-apply-all')) $('prof-apply-all').checked = true;
    if ($('prof-ava-img')) $('prof-ava-img').src = avatarUrl || PROF_DEFAULT_AVATAR;
    supShowProfErr('');
    openSheet('profile');
  }
  function profSaveFromSheet() {
    var studio = profTrim(($('prof-studio') || {}).value);
    var intro = profTrim(($('prof-intro') || {}).value);
    var artist = profTrim(($('prof-artist') || {}).value);
    if (!artist) { supShowProfErr('아티스트 이름을 입력해 주세요'); return false; }
    if (!studio) { supShowProfErr('스튜디오·앱 이름을 입력해 주세요'); return false; }
    profile = profNormalize({ studio: studio, intro: intro, artist: artist });
    profPersist();
    /* 일괄 반영: 앨범의 모든 곡을 새 아티스트 이름(프로필 따라가기)으로 */
    var applyAll = !!($('prof-apply-all') && $('prof-apply-all').checked);
    if (applyAll) {
      for (var i = 0; i < state.library.length; i++) state.library[i].artist = '';
      state.library = HM.store.save(state.library);
      if (state.song) {
        state.song.artist = '';
        HM.store.saveDraft(state.song);
        renderAll();
      }
    }
    supShowProfErr('');
    applyProfile();
    if ($('song-artist')) $('song-artist').value = artistOf(state.song);
    closeSheets();
    toast(applyAll ? '아티스트 이름을 바꿔 앨범 전체에 반영했어요' : '아티스트 이름·프로필을 저장했어요');
    return true;
  }
  function profResetAll() {
    profile = profNormalize(null);
    profPersist();
    return profAvatarRemove().then(function () {
      if (avatarUrl && /^blob:/.test(avatarUrl)) { try { root.URL.revokeObjectURL(avatarUrl); } catch (e) { } }
      avatarUrl = null;
      applyProfile();
      if ($('prof-studio')) {
        $('prof-studio').value = profile.studio;
        $('prof-intro').value = profile.intro;
        $('prof-artist').value = profile.artist;
        $('prof-ava-img').src = PROF_DEFAULT_AVATAR;
      }
      toast('이름·프로필을 기본값으로 되돌렸어요');
      return true;
    });
  }
  function idleLyricText(song) {
    if (isLocalSong(song)) return '재생을 눌러 내 노래를 들어보세요';
    return '재생을 눌러 ' + profArtist() + '의 노래를 들어보세요';
  }
  function applyProfile() {
    var name = profStudio(), intro = profIntro(), artist = profArtist();
    if ($('brand-name')) $('brand-name').textContent = name;
    if ($('brand-intro')) $('brand-intro').textContent = intro;
    if ($('foot-brand')) $('foot-brand').textContent = name;
    if ($('info-app')) $('info-app').textContent = name;
    var src = avatarUrl || PROF_DEFAULT_AVATAR;
    ['brand-avatar', 'profile-avatar', 'prof-ava-img'].forEach(function (id) {
      var el = $(id); if (el) el.src = src;
    });
    var disc = doc.querySelector ? doc.querySelector('#render .render-disc img') : null;
    if (disc) disc.src = src;
    try { doc.title = name; } catch (e) { }
    if ($('profile-name')) $('profile-name').textContent = name;
    if ($('profile-artist')) $('profile-artist').textContent = '아티스트 ' + artist + ' · ' + intro;
    supTxt('sup-foot-ver', name + ' v' + SUP_VER);
    var s = state.song;
    if (s) {
      if ($('song-artist') && doc.activeElement !== $('song-artist')) $('song-artist').value = artistOf(s);
      if ($('player-meta')) $('player-meta').textContent = artistOf(s) + ' · ' + s.mood;
      if ($('transport-artist')) $('transport-artist').textContent = artistOf(s);
      if (!state.playing && $('transport-lyric')) $('transport-lyric').textContent = idleLyricText(s);
    }
    renderAlbum();
    if (sup) supRenderSupport();
    var cv = $('stmt-canvas'); if (cv) cv.__supKey = '';
  }

  /* ── 🎛️ 자유 재생 (속도·피치·A-B·연속 재생·볼륨) ─────────── */
  var PL_LS = 'hyeri_music_player_v1';
  var playPrefs = { speed: 1, pitch: 0, repeat: 'seq', volume: 100, muted: false };
  var playState = { abA: null, abB: null };
  var REPEAT_MODES = ['seq', 'one', 'all', 'shuffle'];
  var REPEAT_LABELS = { seq: '순차', one: '한 곡 반복', all: '전체 반복', shuffle: '셔플' };
  function clampNum(v, a, b) { v = Number(v); if (!isFinite(v)) v = a; return Math.max(a, Math.min(b, v)); }
  function loadPlayPrefs() {
    var raw = supStorageGet(PL_LS);
    if (raw && typeof raw === 'object') {
      playPrefs.speed = Math.round(clampNum(raw.speed == null ? 1 : raw.speed, 0.5, 2) * 100) / 100;
      playPrefs.pitch = Math.round(clampNum(raw.pitch == null ? 0 : raw.pitch, -6, 6));
      playPrefs.repeat = REPEAT_MODES.indexOf(raw.repeat) >= 0 ? raw.repeat : 'seq';
      playPrefs.volume = Math.round(clampNum(raw.volume == null ? 100 : raw.volume, 0, 100));
      playPrefs.muted = !!raw.muted;
    }
  }
  function savePlayPrefs() { supStorageSet(PL_LS, playPrefs); }
  function effVolume() { return playPrefs.muted ? 0 : playPrefs.volume / 100; }
  function speedLabel(v) {
    var n = Math.round((Number(v) || 1) * 100) / 100;
    var s = n.toFixed(2);
    if (/0$/.test(s)) s = s.slice(0, -1);
    return s + '×';
  }
  function currentPos() {
    if (isLocalSong(state.song)) {
      try { if (audioEl && isFinite(audioEl.currentTime) && audioEl.currentTime > 0) return audioEl.currentTime; } catch (e) { }
      return state.seekPos || 0;
    }
    return state.pos || 0;
  }
  function playSongFor(song) {
    if (!song) return song;
    if (playPrefs.speed === 1 && playPrefs.pitch === 0) return song;
    var c = clone(song);
    c.rate = playPrefs.speed;
    c.transpose = playPrefs.pitch;
    return c;
  }
  function applyAudioFx() {
    if (!audioEl) return;
    try {
      var pitch = playPrefs.pitch;
      var rate = playPrefs.speed * (pitch ? Math.pow(2, pitch / 12) : 1);
      audioEl.playbackRate = clampNum(rate, 0.25, 4);
      /* 피치가 0이면 preservesPitch=true 로 음정을 지키고 속도만 바꾼다.
         피치가 0이 아니면 테이프처럼 재생률을 함께 바꿔 음정을 올리거나 내린다. */
      audioEl.preservesPitch = (pitch === 0);
      audioEl.mozPreservesPitch = (pitch === 0);
      audioEl.webkitPreservesPitch = (pitch === 0);
      audioEl.volume = clampNum(effVolume(), 0, 1);
    } catch (e) { }
  }
  function restartSynthAtPos() {
    var at = state.pos || 0;
    if (player) player.stop();
    state.playing = false;
    startPlayback(at);
  }
  function applyVolumeLive() {
    if (isLocalSong(state.song)) { applyAudioFx(); return; }
    if (player && player.setVolume) player.setVolume(effVolume());
  }
  function setSpeed(v) {
    var n = Math.round(clampNum(v, 0.5, 2) * 100) / 100;
    if (n === playPrefs.speed) { paintPlayUi(); return n; }
    playPrefs.speed = n;
    savePlayPrefs();
    paintPlayUi();
    if (isLocalSong(state.song)) applyAudioFx();
    else if (state.playing) restartSynthAtPos();
    return n;
  }
  function setPitch(v) {
    var n = Math.round(clampNum(v, -6, 6));
    if (n === playPrefs.pitch) { paintPlayUi(); return n; }
    playPrefs.pitch = n;
    savePlayPrefs();
    paintPlayUi();
    if (isLocalSong(state.song)) applyAudioFx();
    else if (state.playing) restartSynthAtPos();
    return n;
  }
  function setVolumePct(v) {
    playPrefs.volume = Math.round(clampNum(v, 0, 100));
    if (playPrefs.volume > 0) playPrefs.muted = false;
    savePlayPrefs();
    paintPlayUi();
    applyVolumeLive();
    return playPrefs.volume;
  }
  function toggleMute() {
    playPrefs.muted = !playPrefs.muted;
    savePlayPrefs();
    paintPlayUi();
    applyVolumeLive();
    return playPrefs.muted;
  }
  function setRepeatMode(mode) {
    if (REPEAT_MODES.indexOf(mode) < 0) return false;
    playPrefs.repeat = mode;
    savePlayPrefs();
    paintPlayUi();
    toast('연속 재생 · ' + REPEAT_LABELS[mode] + ' 모드');
    return true;
  }
  function abSet(which) {
    var total = durationOf(state.song) || 0;
    var pos = clampNum(currentPos(), 0, total);
    if (which === 'a') {
      playState.abA = pos;
      if (playState.abB != null && playState.abB <= playState.abA + 0.1) playState.abB = null;
      toast('A 지점을 ' + fmtTime(pos) + '에 놓았어요');
    } else {
      if (playState.abA == null) { toast('먼저 A 지점을 설정해 주세요'); return false; }
      if (pos <= playState.abA + 0.2) { toast('B 지점은 A보다 뒤여야 해요'); return false; }
      playState.abB = pos;
      toast('B 지점 ' + fmtTime(pos) + ' · ' + fmtTime(playState.abA) + '~' + fmtTime(pos) + ' 반복');
    }
    paintAbUi();
    return true;
  }
  function abClear(silent) {
    playState.abA = null;
    playState.abB = null;
    paintAbUi();
    if (!silent) toast('A-B 구간을 풀었어요');
  }
  function paintAbUi() {
    var el = $('ab-state'); if (!el) return;
    if (playState.abA == null) el.textContent = 'A-B 구간 반복 · 아직 설정 안 함';
    else if (playState.abB == null) el.textContent = 'A-B 구간 반복 · A ' + fmtTime(playState.abA) + ' · B를 설정해 주세요';
    else el.textContent = 'A-B 구간 반복 · ' + fmtTime(playState.abA) + ' ~ ' + fmtTime(playState.abB) + ' (' + (playState.abB - playState.abA).toFixed(1) + '초)';
    var a = $('btn-ab-a'), b = $('btn-ab-b');
    if (a) a.classList.toggle('is-on', playState.abA != null);
    if (b) b.classList.toggle('is-on', playState.abB != null);
  }
  function abLoopCheck(pos) {
    if (playState.abA == null || playState.abB == null) return false;
    if (pos < playState.abB) return false;
    var a = playState.abA;
    if (isLocalSong(state.song)) {
      try { if (audioEl) audioEl.currentTime = a; } catch (e) { }
      state.seekPos = a;
      state.pos = a;
      return true;
    }
    state.seekPos = a;
    state.pos = a;
    state.playing = false;
    setTimeout(function () {
      if (player) player.stop();
      if (!state.playing) startPlayback(a);
    }, 0);
    return true;
  }
  function paintSeekUi(pos, total) {
    var bar = $('seek-bar');
    if (bar && !state.seekDragging) {
      var ms = total > 0 ? Math.round(clampNum(pos / total, 0, 1) * 1000) : 0;
      bar.value = String(ms);
    }
    supTxt('seek-now', fmtTime(pos));
    supTxt('seek-total', fmtTime(total));
  }
  function paintPlayUi() {
    supTxt('speed-value', speedLabel(playPrefs.speed));
    if ($('speed-range')) $('speed-range').value = String(playPrefs.speed);
    supAll('#speed-chips [data-speed]').forEach(function (b) {
      b.classList.toggle('is-on', Math.abs(Number(b.getAttribute('data-speed')) - playPrefs.speed) < 0.001);
    });
    supTxt('pitch-value', (playPrefs.pitch > 0 ? '+' : '') + playPrefs.pitch + ' 반음');
    if ($('pitch-range')) $('pitch-range').value = String(playPrefs.pitch);
    supAll('#repeat-modes [data-repeat]').forEach(function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-repeat') === playPrefs.repeat);
    });
    supTxt('repeat-note', REPEAT_LABELS[playPrefs.repeat] || '순차');
    supTxt('vol-value', playPrefs.muted ? '음소거' : playPrefs.volume + '%');
    if ($('vol-range')) $('vol-range').value = String(playPrefs.volume);
    var mb = $('btn-mute');
    if (mb) {
      mb.textContent = (playPrefs.muted || playPrefs.volume === 0) ? '🔇' : (playPrefs.volume < 50 ? '🔉' : '🔊');
      mb.classList.toggle('is-on', playPrefs.muted);
      mb.setAttribute('aria-pressed', playPrefs.muted ? 'true' : 'false');
    }
    paintAbUi();
    if (state.song) paintSeekUi(state.pos || 0, durationOf(state.song));
  }
  function skipBy(delta) {
    var total = durationOf(state.song) || 0;
    if (!total) return 0;
    var pos = clampNum(currentPos() + (Number(delta) || 0), 0, Math.max(0, total - 0.05));
    seekRatio(total > 0 ? pos / total : 0);
    return pos;
  }
  function libraryIndex(song) {
    if (!song) return -1;
    for (var i = 0; i < state.library.length; i++) if (state.library[i].id === song.id) return i;
    return -1;
  }
  function playLibrarySong(song, autoplay) {
    if (!song) return false;
    loadSong(song, { silent: true });
    if (autoplay) {
      toast('다음 곡 · ' + song.title, 1600);
      setTimeout(function () { startPlayback(0); }, 30);
    }
    return true;
  }
  function onTrackEnded() {
    state.playing = false;
    setPlayIcons(false);
    highlightPlayhead(-1);
    state.seekPos = 0;
    state.pos = 0;
    var lib = state.library;
    var mode = playPrefs.repeat;
    var endedMsg = function () {
      updateTransport(0, durationOf(state.song));
      $('transport-lyric').textContent = '노래가 끝났어요. 다시 들어볼까요?';
      $('player-lyric').textContent = '노래가 끝났어요';
    };
    if (!lib.length) { endedMsg(); return null; }
    if (mode === 'one') { playLibrarySong(state.song, true); return state.song.id; }
    if (mode === 'shuffle') {
      var others = lib.filter(function (s) { return s.id !== state.song.id; });
      var pool = others.length ? others : lib;
      var pick = pool[Math.floor(Math.random() * pool.length)];
      playLibrarySong(pick, true);
      return pick.id;
    }
    var idx = libraryIndex(state.song);
    var next = null;
    if (idx >= 0) {
      if (idx + 1 < lib.length) next = lib[idx + 1];
      else if (mode === 'all') next = lib[0];
    }
    if (!next) { endedMsg(); return null; }
    playLibrarySong(next, true);
    return next.id;
  }
  function stepSong(dir) {
    var lib = state.library;
    if (!lib.length) { toast('앨범에 담긴 노래가 없어요'); return null; }
    var pick;
    if (playPrefs.repeat === 'shuffle' && lib.length > 1) {
      var others = lib.filter(function (s) { return s.id !== state.song.id; });
      pick = others[Math.floor(Math.random() * others.length)];
    } else {
      var idx = libraryIndex(state.song);
      if (idx < 0) pick = dir > 0 ? lib[0] : lib[lib.length - 1];
      else pick = lib[(idx + (dir > 0 ? 1 : -1) + lib.length) % lib.length];
    }
    playLibrarySong(pick, true);
    return pick.id;
  }
  function songShareText(song) {
    var s = song || state.song;
    if (!s) return '';
    var lines = [];
    lines.push('🎵 ' + s.title + ' · ' + artistOf(s));
    lines.push(profStudio() + '에서 만든 노래예요' + (s.mood ? ' · ' + s.mood : '') + (s.tags ? ' · ' + s.tags : ''));
    if (s.memo) lines.push('“' + s.memo + '”');
    lines.push(SUP_URL);
    return lines.join('\n');
  }

  /* ── ✂️ 자르기·편집 (OfflineAudioContext → WAV) ─────────── */
  function fmtTenths(sec) {
    sec = Math.max(0, Number(sec) || 0);
    var m = Math.floor(sec / 60);
    var s = sec - m * 60;
    var whole = Math.floor(s);
    var tenth = Math.floor((s - whole) * 10 + 0.0001);
    return m + ':' + (whole < 10 ? '0' : '') + whole + '.' + tenth;
  }
  function trimMaxDur() {
    return Math.max(0.5, Math.floor((durationOf(state.song) || 0.5) * 10) / 10);
  }
  function openTrimSheet() {
    var total = trimMaxDur();
    var sr = $('trim-start-range'), er = $('trim-end-range');
    if (sr) { sr.min = '0'; sr.max = String(total); sr.step = '0.1'; sr.value = '0'; }
    if (er) { er.min = '0'; er.max = String(total); er.step = '0.1'; er.value = String(total); }
    ['trim-fade-in', 'trim-fade-out'].forEach(function (id) {
      var b = $(id); if (b) { b.classList.remove('is-on'); b.setAttribute('aria-pressed', 'false'); }
    });
    if ($('trim-gain')) $('trim-gain').value = '100';
    if ($('trim-title')) $('trim-title').value = state.song.title || '';
    if ($('trim-artist')) $('trim-artist').value = artistOf(state.song);
    supTxt('trim-sub', '‘' + state.song.title + '’ · 전체 ' + fmtTime(total) + ' (' + total.toFixed(1) + '초)');
    paintTrimUi();
    openSheet('trim');
  }
  function paintTrimUi() {
    var total = trimMaxDur();
    var sr = $('trim-start-range'), er = $('trim-end-range');
    if (!sr || !er) return;
    var st = clampNum(Number(sr.value) || 0, 0, total);
    var en = clampNum(Number(er.value) || 0, 0, total);
    var len = Math.max(0, en - st);
    supTxt('trim-start-v', fmtTenths(st));
    supTxt('trim-end-v', fmtTenths(en));
    supTxt('trim-summary', fmtTenths(st) + ' → ' + fmtTenths(en) + ' · ' + len.toFixed(1) + '초 (원곡 ' + total.toFixed(1) + '초)');
    supTxt('trim-gain-v', Math.round(clampNum(Number(($('trim-gain') || {}).value) || 100, 0, 200)) + '%');
  }
  function trimReadUi() {
    var total = trimMaxDur();
    var st = clampNum(Number(($('trim-start-range') || {}).value) || 0, 0, total);
    var en = clampNum(Number(($('trim-end-range') || {}).value) || total, 0, total);
    return {
      start: st,
      end: en,
      fadeIn: !!($('trim-fade-in') && $('trim-fade-in').classList.contains('is-on')),
      fadeOut: !!($('trim-fade-out') && $('trim-fade-out').classList.contains('is-on')),
      gain: clampNum((Number(($('trim-gain') || {}).value) || 100) / 100, 0, 2),
      title: profTrim(($('trim-title') || {}).value) || state.song.title,
      artist: profTrim(($('trim-artist') || {}).value) || artistOf(state.song)
    };
  }
  function processEditBufferDirect(buffer, cfg) {
    var sr = buffer.sampleRate;
    var frames = Math.max(1, Math.round(cfg.len * sr));
    var startFrame = Math.round(cfg.start * sr);
    var channels = Math.min(2, buffer.numberOfChannels || 1);
    var fadeInN = cfg.fadeIn ? Math.round(Math.min(1.5, cfg.len / 4) * sr) : 0;
    var fadeOutN = cfg.fadeOut ? Math.round(Math.min(1.5, cfg.len / 4) * sr) : 0;
    var chans = [];
    for (var c = 0; c < channels; c++) {
      var src = buffer.getChannelData(c);
      var out = new Float32Array(frames);
      for (var i = 0; i < frames; i++) {
        var si = startFrame + i;
        var x = si < src.length ? src[si] : 0;
        var g = cfg.gain;
        if (fadeInN > 0 && i < fadeInN) g *= i / fadeInN;
        if (fadeOutN > 0 && i >= frames - fadeOutN) g *= Math.max(0, (frames - i) / fadeOutN);
        out[i] = x * g;
      }
      chans.push(out);
    }
    return {
      numberOfChannels: channels,
      length: frames,
      sampleRate: sr,
      duration: frames / sr,
      getChannelData: function (ci) { return chans[ci]; }
    };
  }
  /** 구간 자르기 + 페이드 인/아웃 + 볼륨 게인 → AudioBuffer (OfflineAudioContext) */
  function processEditBuffer(buffer, cfg) {
    var sr = buffer.sampleRate;
    var dur = buffer.duration;
    var start = clampNum(cfg.start, 0, Math.max(0, dur - 0.05));
    var end = clampNum(cfg.end, start + 0.05, dur);
    var len = Math.max(0.05, end - start);
    var frames = Math.max(1, Math.round(len * sr));
    var gain = clampNum(cfg.gain, 0, 2);
    var fadeIn = cfg.fadeIn ? Math.min(1.5, len / 4) : 0;
    var fadeOut = cfg.fadeOut ? Math.min(1.5, len / 4) : 0;
    var direct = { start: start, end: end, len: len, gain: gain, fadeIn: fadeIn > 0, fadeOut: fadeOut > 0 };
    var C = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    if (C) {
      try {
        var ctx = new C(2, frames, sr);
        var src = ctx.createBufferSource();
        src.buffer = buffer;
        var g = ctx.createGain();
        g.gain.setValueAtTime(fadeIn > 0 ? 0.0001 : gain, 0);
        if (fadeIn > 0) g.gain.linearRampToValueAtTime(gain, fadeIn);
        if (fadeOut > 0) {
          g.gain.setValueAtTime(gain, Math.max(fadeIn, len - fadeOut));
          g.gain.linearRampToValueAtTime(0.0001, len);
        }
        src.connect(g);
        g.connect(ctx.destination);
        src.start(0, start, len);
        var p = ctx.startRendering();
        if (p && typeof p.then === 'function') {
          return p.catch(function () { return processEditBufferDirect(buffer, direct); });
        }
        return new Promise(function (resolve, reject) {
          try {
            ctx.oncomplete = function (e) { resolve(e.renderedBuffer); };
            setTimeout(function () { reject(new Error('timeout')); }, 30000);
          } catch (e) { reject(e); }
        }).catch(function () { return processEditBufferDirect(buffer, direct); });
      } catch (e) { /* fall through */ }
    }
    return Promise.resolve(processEditBufferDirect(buffer, direct));
  }
  function trimBuildBuffer(cfg) {
    var song = state.song;
    if (isLocalSong(song)) {
      return HM.audioStore.get(song.audioId).then(function (rec) {
        if (!rec || !rec.blob) throw new Error('오디오 파일을 찾지 못했어요');
        return decodeAudioBlob(rec.blob);
      }).then(function (buf) { return processEditBuffer(buf, cfg); });
    }
    return HM.renderBuffer(song).then(function (buf) { return processEditBuffer(buf, cfg); });
  }
  function trimRun(action) {
    if (state.trimBusy) return Promise.resolve(null);
    var cfg = trimReadUi();
    if (cfg.end - cfg.start < 0.1) { toast('구간이 너무 짧아요 · 0.1초 이상으로 잡아 주세요'); return Promise.resolve(null); }
    if (!$('trim-title') || !profTrim($('trim-title').value)) cfg.title = (state.song.title || '노래') + ' (편집)';
    state.trimBusy = true;
    var btn = $(action === 'wav' ? 'trim-export-wav' : 'trim-save-album');
    if (btn) btn.disabled = true;
    showRender(true);
    setRenderProgress(8, '편집본을 만드는 중이에요', 'OfflineAudioContext · ' + fmtTime(cfg.start) + ' → ' + fmtTime(cfg.end));
    var pct = 8;
    clearInterval(renderTimer);
    renderTimer = setInterval(function () {
      pct = Math.min(84, pct + Math.max(1, (88 - pct) * 0.1));
      setRenderProgress(pct);
    }, 200);
    return trimBuildBuffer(cfg).then(function (outBuf) {
      clearInterval(renderTimer);
      setRenderProgress(90, 'WAV로 담는 중', '44.1kHz · 16bit 스테레오');
      var bytes = HM.encodeWav(outBuf, { normalize: false });
      var durSec = outBuf.duration || (cfg.end - cfg.start);
      if (action === 'wav') {
        var res = { base64: HM.bytesToBase64(bytes), bytes: bytes.length, duration: durSec };
        var filename = sanitizeName(cfg.artist + ' - ' + cfg.title + ' (편집)') + '.wav';
        return new Promise(function (resolve) {
          saveOrShare('save', res, filename, function (ok, msg) {
            setRenderProgress(100, ok ? '저장 완료' : '저장하지 못했어요', msg || '');
            setTimeout(function () {
              showRender(false); state.trimBusy = false; if (btn) btn.disabled = false;
            }, ok ? 700 : 1300);
            resolve(ok ? { action: 'wav', bytes: bytes.length, filename: filename, duration: durSec } : null);
          });
        });
      }
      var blob = new root.Blob([bytes], { type: 'audio/wav' });
      var audioId = 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      var rec = {
        id: audioId,
        name: sanitizeName(cfg.title) + '.wav',
        mime: 'audio/wav',
        size: blob.size,
        duration: durSec,
        blob: blob,
        createdAt: Date.now()
      };
      return HM.audioStore.put(rec).then(function () {
        var ns = {
          id: HM.uid(),
          kind: 'audio',
          audioId: audioId,
          title: cfg.title,
          artist: cfg.artist,
          mood: '편집본',
          tags: '편집',
          memo: '',
          lyrics: '',
          cover: state.song.cover || null,
          duration: durSec,
          mime: 'audio/wav',
          size: blob.size,
          fileName: rec.name,
          uri: '',
          bpm: 76,
          key: 'C',
          scale: 'major',
          progression: clone(HM.PROGRESSIONS[0].chords),
          melody: [],
          drums: HM.emptyDrums(),
          repeat: 2,
          createdAt: Date.now()
        };
        state.library.unshift(ns);
        state.library = HM.store.save(state.library);
        $('album-count').textContent = String(state.library.length);
        renderAlbum();
        setRenderProgress(100, '앨범에 담았어요', rec.name);
        setTimeout(function () {
          showRender(false); state.trimBusy = false; if (btn) btn.disabled = false;
        }, 700);
        closeSheets();
        toast('‘' + cfg.title + '’ 편집본을 앨범에 담았어요', 3000);
        return { action: 'album', id: ns.id, audioId: audioId, bytes: bytes.length, duration: durSec };
      });
    }).catch(function (e) {
      clearInterval(renderTimer);
      setRenderProgress(100, '편집하지 못했어요', (e && e.message) || '');
      setTimeout(function () {
        showRender(false); state.trimBusy = false; if (btn) btn.disabled = false;
      }, 1300);
      toast('편집본을 만들지 못했어요' + (e && e.message ? ' · ' + e.message : ''), 3000);
      return null;
    });
  }

  /* ── 🎭 자유 믹싱 · 무드 프리셋 ─────────────────────────── */
  var TRACK_LABELS = [
    { key: 'pad', name: '패드' },
    { key: 'bass', name: '베이스' },
    { key: 'drums', name: '드럼' },
    { key: 'melody', name: '멜로디' }
  ];
  var SOUND_PRESETS = [
    { id: 'ballad', name: '감성 발라드', mood: '감성 발라드', bpm: 76, key: 'C', scale: 'major' },
    { id: 'citypop', name: '시티팝', mood: '시티팝', bpm: 112, key: 'A', scale: 'major' },
    { id: 'acoustic', name: '어쿠스틱', mood: '어쿠스틱', bpm: 92, key: 'G', scale: 'major' },
    { id: 'lofi', name: '로파이', mood: '로파이', bpm: 72, key: 'F', scale: 'major' },
    { id: 'synthpop', name: '신스팝', mood: '신스팝', bpm: 124, key: 'D', scale: 'minor' },
    { id: 'deephouse', name: '딥 하우스', mood: '신스팝', bpm: 118, key: 'A', scale: 'minor' },
    { id: 'dawnjazz', name: '새벽 재즈', mood: '로파이', bpm: 84, key: 'C', scale: 'major' },
    { id: 'powerrock', name: '파워 록', mood: '신스팝', bpm: 148, key: 'E', scale: 'minor' }
  ];
  function emptyMix() {
    return {
      pad: { vol: 1, mute: false, solo: false },
      bass: { vol: 1, mute: false, solo: false },
      drums: { vol: 1, mute: false, solo: false },
      melody: { vol: 1, mute: false, solo: false }
    };
  }
  function normMixObj(m) {
    var out = {};
    ['pad', 'bass', 'drums', 'melody'].forEach(function (k) {
      var s = (m && m[k]) || {};
      out[k] = {
        vol: clampNum(s.vol == null ? 1 : s.vol, 0, 2),
        mute: !!s.mute,
        solo: !!s.solo
      };
    });
    return out;
  }
  function mixOf(song) { return (song && song.mix) ? normMixObj(song.mix) : emptyMix(); }
  function ensureMix() {
    var s = state.song;
    if (!s.mix) s.mix = emptyMix();
    else s.mix = normMixObj(s.mix);
    return s.mix;
  }
  function renderMixTracks() {
    var box = $('mix-tracks'); if (!box) return;
    box.textContent = '';
    var mix = mixOf(state.song);
    TRACK_LABELS.forEach(function (t) {
      var m = mix[t.key] || { vol: 1, mute: false, solo: false };
      var row = make('div', 'mix-row' + (m.mute ? ' is-muted' : ''));
      row.setAttribute('data-track', t.key);
      row.appendChild(make('b', 'mix-name', t.name));
      var r = doc.createElement('input');
      r.type = 'range';
      r.className = 'mix-vol';
      r.min = '0'; r.max = '150'; r.step = '5';
      r.value = String(Math.round(clampNum(m.vol == null ? 1 : m.vol, 0, 1.5) * 100));
      r.setAttribute('data-mix-vol', t.key);
      r.setAttribute('aria-label', t.name + ' 볼륨');
      row.appendChild(r);
      var mb = make('button', 'mix-ms' + (m.mute ? ' is-on' : ''), 'M');
      mb.type = 'button';
      mb.setAttribute('data-mix-mute', t.key);
      mb.setAttribute('aria-pressed', m.mute ? 'true' : 'false');
      mb.setAttribute('aria-label', t.name + ' 뮤트');
      row.appendChild(mb);
      var sb = make('button', 'mix-ms' + (m.solo ? ' is-on' : ''), 'S');
      sb.type = 'button';
      sb.setAttribute('data-mix-solo', t.key);
      sb.setAttribute('aria-pressed', m.solo ? 'true' : 'false');
      sb.setAttribute('aria-label', t.name + ' 솔로');
      row.appendChild(sb);
      box.appendChild(row);
    });
  }
  function renderPresets() {
    var box = $('preset-chips'); if (!box) return;
    box.textContent = '';
    var s = state.song || {};
    SOUND_PRESETS.forEach(function (p, i) {
      var on = s.preset === p.id || (!s.preset && s.mood === p.mood && s.bpm === p.bpm && s.key === p.key && s.scale === p.scale);
      var b = make('button', 'mood-chip' + (on ? ' on' : ''), p.name);
      b.type = 'button';
      b.setAttribute('data-preset', p.id);
      b.addEventListener('click', function () { applyPreset(i); });
      box.appendChild(b);
    });
  }
  function applyPreset(idx) {
    if (isLocalSong(state.song)) return false;
    var p = SOUND_PRESETS[idx];
    if (!p) return false;
    var m = HM.moodOf(p.mood);
    var s = state.song;
    s.mood = p.mood;
    s.preset = p.id;
    s.bpm = p.bpm;
    s.key = p.key;
    s.scale = p.scale;
    s.progression = clone(m.progression);
    s.melody = clone(m.melody);
    s.drums = clone(m.drums);
    state.grooveIndex = 0;
    if (state.playing) stopPlayback();
    renderAll();
    toast(p.name + ' 프리셋으로 바꿨어요');
    debounceDraft();
    return true;
  }
  var mixRestartTimer = null;
  function scheduleMixRestart() {
    if (!state.playing || isLocalSong(state.song)) return;
    clearTimeout(mixRestartTimer);
    mixRestartTimer = setTimeout(function () { if (state.playing) restartSynthAtPos(); }, 260);
  }
  function mixToggleField(kind, key) {
    if (isLocalSong(state.song)) return false;
    if (['pad', 'bass', 'drums', 'melody'].indexOf(key) < 0) return false;
    var mix = ensureMix();
    if (kind === 'mute') mix[key].mute = !mix[key].mute;
    else if (kind === 'solo') mix[key].solo = !mix[key].solo;
    else return false;
    renderMixTracks();
    debounceDraft();
    scheduleMixRestart();
    return true;
  }
  function mixSetVol(key, pct) {
    if (isLocalSong(state.song)) return false;
    if (['pad', 'bass', 'drums', 'melody'].indexOf(key) < 0) return false;
    var mix = ensureMix();
    mix[key].vol = clampNum((Number(pct) || 0) / 100, 0, 1.5);
    debounceDraft();
    scheduleMixRestart();
    return mix[key].vol;
  }
  function mixResetAll() {
    if (isLocalSong(state.song)) return false;
    delete state.song.mix;
    renderMixTracks();
    debounceDraft();
    scheduleMixRestart();
    toast('믹싱을 기본값으로 되돌렸어요');
    return true;
  }

  /* ── 내 앨범 관리 (검색·필터·정보 수정·순서·복제·파일 교체) ── */
  var metaEditId = null;
  function supShowMetaErr(msg) {
    var el = $('meta-err'); if (!el) return false;
    if (!msg) { el.hidden = true; el.textContent = ''; return false; }
    el.hidden = false; el.textContent = msg; return false;
  }
  function albumFiltered() {
    var q = profTrim(state.albumQuery).toLowerCase();
    var f = state.albumFilter || 'all';
    return state.library.filter(function (s) {
      var kind = isLocalSong(s) ? s.kind : 'synth';
      if (f !== 'all' && kind !== f) return false;
      if (!q) return true;
      var hay = [s.title, artistOf(s), s.tags || '', s.memo || '', s.mood || ''].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function albumItemById(id) {
    for (var i = 0; i < state.library.length; i++) if (state.library[i].id === id) return state.library[i];
    return null;
  }
  function albumSwap(id, dir) {
    var idx = -1;
    for (var i = 0; i < state.library.length; i++) if (state.library[i].id === id) { idx = i; break; }
    var to = idx + (dir < 0 ? -1 : 1);
    if (idx < 0 || to < 0 || to >= state.library.length) {
      toast(dir < 0 ? '이미 맨 위예요' : '이미 맨 아래예요');
      return false;
    }
    var t = state.library[idx];
    state.library[idx] = state.library[to];
    state.library[to] = t;
    state.library = HM.store.save(state.library);
    renderAlbum();
    toast(dir < 0 ? '한 칸 위로 옮겼어요' : '한 칸 아래로 옮겼어요');
    return true;
  }
  function albumDuplicate(id) {
    var idx = -1;
    for (var i = 0; i < state.library.length; i++) if (state.library[i].id === id) { idx = i; break; }
    if (idx < 0) return null;
    var src = state.library[idx];
    var copy = clone(src);
    copy.id = HM.uid();
    copy.title = String(src.title || '무제').slice(0, 30) + ' (복사)';
    copy.createdAt = Date.now();
    state.library.splice(idx + 1, 0, copy);
    state.library = HM.store.save(state.library);
    $('album-count').textContent = String(state.library.length);
    renderAlbum();
    toast('‘' + src.title + '’을 복제했어요');
    return copy;
  }
  function albumDelete(id) {
    var song = albumItemById(id);
    if (!song) return false;
    state.library = state.library.filter(function (s) { return s.id !== id; });
    state.library = HM.store.save(state.library);
    if (song.audioId && HM.audioStore) {
      var stillUsed = state.library.some(function (s) { return s.audioId === song.audioId; });
      if (!stillUsed) {
        HM.audioStore.remove(song.audioId);
        if (audioLoadedFor === song.audioId) {
          revokeAudioUrl();
          if (audioEl) { try { audioEl.removeAttribute('src'); } catch (e) { } }
        }
      }
    }
    $('album-count').textContent = String(state.library.length);
    renderAlbum();
    toast('앨범에서 지웠어요');
    return true;
  }
  function albumArmDelete(btn, id) {
    if (btn.getAttribute('data-armed') === '1') {
      albumDelete(id);
      return true;
    }
    btn.setAttribute('data-armed', '1');
    btn.style.background = 'rgba(255,120,110,0.22)';
    toast('한 번 더 누르면 삭제돼요', 2000);
    setTimeout(function () {
      btn.removeAttribute('data-armed');
      btn.style.background = '';
    }, 2600);
    return false;
  }
  function openMetaSheet(id) {
    var song = albumItemById(id);
    if (!song) return false;
    metaEditId = id;
    if ($('meta-title')) $('meta-title').value = song.title || '';
    if ($('meta-artist')) $('meta-artist').value = artistOf(song);
    if ($('meta-tags')) $('meta-tags').value = song.tags || '';
    if ($('meta-memo')) $('meta-memo').value = song.memo || '';
    var local = isLocalSong(song);
    if ($('meta-file-row')) $('meta-file-row').hidden = !local;
    if ($('meta-file-name')) {
      $('meta-file-name').textContent = local
        ? (song.fileName || '내 오디오 파일') + (song.size ? ' · ' + HM.audioFile.sizeLabel(song.size) : '')
        : '';
    }
    supShowMetaErr('');
    openSheet('meta');
    return true;
  }
  function metaSaveFromSheet() {
    var song = albumItemById(metaEditId);
    if (!song) { closeSheets(); return false; }
    var title = profTrim(($('meta-title') || {}).value);
    if (!title) { supShowMetaErr('제목을 입력해 주세요'); return false; }
    song.title = title.slice(0, 34);
    var metaArtist = profTrim(($('meta-artist') || {}).value);
    /* 프로필 아티스트 이름과 같으면 '따라가기(빈 값)', 다르면 이 곡만의 아티스트로 저장 */
    song.artist = (metaArtist && metaArtist !== profArtist()) ? metaArtist.slice(0, 20) : '';
    song.tags = profTrim(($('meta-tags') || {}).value).slice(0, 40);
    song.memo = profTrim(($('meta-memo') || {}).value).slice(0, 60);
    for (var i = 0; i < state.library.length; i++) {
      if (state.library[i].id === song.id) { state.library[i] = song; break; }
    }
    state.library = HM.store.save(state.library);
    if (state.song && state.song.id === song.id) {
      state.song.title = song.title;
      state.song.artist = song.artist;
      state.song.tags = song.tags;
      state.song.memo = song.memo;
      renderAll();
      HM.store.saveDraft(state.song);
    }
    renderAlbum();
    supShowMetaErr('');
    closeSheets();
    toast('곡 정보를 저장했어요');
    return true;
  }
  function handleReplaceAudioFile(file) {
    var song = albumItemById(metaEditId);
    if (!song || !file) return Promise.resolve(false);
    var mime = HM.audioFile.mimeFor(file);
    if (!mime) { supShowMetaErr('MP3 · WAV · M4A · OGG 파일만 넣을 수 있어요'); return Promise.resolve(false); }
    var id = song.audioId || ('a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
    return HM.audioFile.probeDuration(file, { timeout: 4000 }).then(function (dur) {
      var rec = {
        id: id,
        name: file.name || ((song.title || '내 노래') + '.' + HM.audioFile.extForMime(mime)),
        mime: mime,
        size: file.size || 0,
        duration: dur || 0,
        blob: file,
        createdAt: Date.now()
      };
      return HM.audioStore.put(rec).then(function () {
        song.audioId = id;
        song.duration = rec.duration;
        song.mime = mime;
        song.size = rec.size;
        song.fileName = rec.name;
        song.uri = '';
        if (song.kind !== 'audio' && song.kind !== 'voice') song.kind = 'audio';
        state.library = HM.store.save(state.library);
        if (audioLoadedFor === id) {
          revokeAudioUrl();
          if (audioEl) { try { audioEl.removeAttribute('src'); } catch (e) { } }
        }
        if (state.song && state.song.id === song.id) {
          if (state.playing) stopPlayback();
          state.song = migrate(clone(song));
          renderAll();
          HM.store.saveDraft(state.song);
        }
        if ($('meta-file-name')) $('meta-file-name').textContent = rec.name + ' · ' + HM.audioFile.sizeLabel(rec.size);
        supShowMetaErr('');
        renderAlbum();
        toast('음원 파일을 바꿨어요 · ' + rec.name, 2600);
        return true;
      });
    }).catch(function () { supShowMetaErr('파일을 넣지 못했어요'); return false; });
  }
  function albumsReplaceAudio(id, file) { metaEditId = id; return handleReplaceAudioFile(file); }

  /* -------------------------------------------------------- binding */

  function bind() {
    $('btn-album').addEventListener('click', function () { openSheet('album'); });
    $('btn-new-song').addEventListener('click', newSong);
    $('lyric-backdrop').addEventListener('click', closeSheets);
    $('album-backdrop').addEventListener('click', closeSheets);
    $('info-backdrop').addEventListener('click', closeSheets);
    ['profile-backdrop', 'trim-backdrop', 'meta-backdrop'].forEach(function (id) {
      var bd = $(id); if (bd) bd.addEventListener('click', closeSheets);
    });
    var closers = doc.querySelectorAll('[data-close]');
    for (var i = 0; i < closers.length; i++) {
      closers[i].addEventListener('click', closeSheets);
    }
    if ($('btn-info-close')) $('btn-info-close').addEventListener('click', closeSheets);
    $('btn-info').addEventListener('click', function () { openSheet('info'); });
    $('info-bizno-row').addEventListener('click', function () { copyText(BIZ.bizno); });
    $('info-addr-row').addEventListener('click', function () { copyText(BIZ.address); });
    $('foot-biz').addEventListener('click', function () { openSheet('info'); });

    $('btn-play').addEventListener('click', togglePlay);
    $('btn-player-play').addEventListener('click', togglePlay);
    $('btn-expand').addEventListener('click', openPlayerView);
    $('btn-player-close').addEventListener('click', closePlayerView);
    bindSeek($('transport-progress'));
    bindSeek($('player-bar'));

    $('song-title').addEventListener('input', function () {
      state.song.title = this.value || '무제';
      $('transport-title').textContent = state.song.title;
      $('player-title').textContent = state.song.title;
      debounceDraft();
    });
    if ($('song-artist')) {
      $('song-artist').addEventListener('input', function () {
        var v = String(this.value || '').replace(/^\s+|\s+$/g, '');
        state.song.artist = (!v || v === profArtist()) ? '' : v;
        if ($('transport-artist')) $('transport-artist').textContent = artistOf(state.song);
        $('player-meta').textContent = artistOf(state.song) + ' · ' + state.song.mood;
        debounceDraft();
      });
    }

    $('bpm-range').addEventListener('input', function () { updateBpm(this.value); });
    $('btn-prog-next').addEventListener('click', shuffleProgression);

    var scaleBtns = $('scale-toggle').querySelectorAll('button');
    for (var s = 0; s < scaleBtns.length; s++) {
      scaleBtns[s].addEventListener('click', function () {
        state.song.scale = this.getAttribute('data-scale');
        renderScale();
        renderRoll();
        renderChords();
        renderPiano();
        debounceDraft();
      });
    }

    var tabs = $('seq-tabs').querySelectorAll('button');
    for (var t = 0; t < tabs.length; t++) {
      tabs[t].addEventListener('click', function () {
        state.tab = this.getAttribute('data-tab');
        for (var k = 0; k < tabs.length; k++) tabs[k].classList.toggle('on', tabs[k] === this);
        $('pane-melody').classList.toggle('hidden', state.tab !== 'melody');
        $('pane-drums').classList.toggle('hidden', state.tab !== 'drums');
      });
    }

    $('roll').addEventListener('click', function (e) {
      var cell = e.target.closest ? e.target.closest('.cell') : null;
      if (!cell) return;
      var row = Number(cell.getAttribute('data-row'));
      var step = Number(cell.getAttribute('data-step'));
      toggleMelodyCell(row, step);
      renderRoll();
      playPreviewNote(HM.theory.scaleMidi(state.song.key, state.song.scale, row, 5));
      debounceDraft();
    });

    $('drum-grid').addEventListener('click', function (e) {
      var pad = e.target.closest ? e.target.closest('.drum-pad') : null;
      if (!pad) return;
      var key = pad.getAttribute('data-drum');
      var step = Number(pad.getAttribute('data-step'));
      toggleDrum(key, step);
      var val = state.song.drums[key][step];
      pad.classList.toggle('on', !!val);
      pad.classList.toggle('snare', key === 'snare' && !!val);
      pad.classList.toggle('hat', key === 'hat' && !!val);
      pad.classList.toggle('open', key === 'hat' && val === 2);
      playDrumPreview(key);
      debounceDraft();
    });

    $('piano').addEventListener('click', function (e) {
      var key = e.target.closest ? e.target.closest('.pkey, .bkey') : null;
      if (!key) return;
      playPreviewNote(Number(key.getAttribute('data-midi')));
    });

    $('btn-idea').addEventListener('click', randomMelody);
    $('btn-groove').addEventListener('click', grooveSuggestion);
    $('btn-clear-melody').addEventListener('click', function () {
      state.song.melody = [];
      renderRoll();
      debounceDraft();
      toast('멜로디를 지웠어요');
    });
    $('btn-clear-drums').addEventListener('click', function () {
      state.song.drums = HM.emptyDrums();
      renderDrums();
      debounceDraft();
      toast('드럼을 지웠어요');
    });
    $('btn-reset-sound').addEventListener('click', function () {
      var m = HM.moodOf(state.song.mood);
      state.song.bpm = m.bpm;
      state.song.key = m.key;
      state.song.scale = m.scale;
      state.song.progression = clone(m.progression);
      state.song.melody = clone(m.melody);
      state.song.drums = clone(m.drums);
      $('bpm-range').value = String(m.bpm);
      $('bpm-value').textContent = String(m.bpm);
      renderKeys();
      renderScale();
      renderRoll();
      renderDrums();
      renderChords();
      toast('사운드를 기본값으로 되돌렸어요');
      debounceDraft();
    });

    $('lyrics').addEventListener('input', function () {
      state.song.lyrics = this.value;
      updateLyricCount();
      debounceDraft();
    });

    $('btn-lyric').addEventListener('click', openLyricSheet);
    $('btn-lyric-again').addEventListener('click', function () {
      state.variant = (state.variant + 1) % 2;
      refreshLyricPreview();
    });
    $('btn-lyric-apply').addEventListener('click', function () {
      var text = HM.generateLyrics(state.theme, state.variant);
      state.song.lyrics = text;
      $('lyrics').value = text;
      updateLyricCount();
      var theme = HM.themeById(state.theme);
      if (!state.song.title || state.song.title === '무제' || state.song.title === '저녁의 스위트서누' || state.song.title === '스위트서누의 노래') {
        state.song.title = HM.suggestTitle(state.theme, state.variant);
        $('song-title').value = state.song.title;
        $('transport-title').textContent = state.song.title;
        $('player-title').textContent = state.song.title;
      }
      debounceDraft();
      closeSheets();
      toast(theme.name + ' 가사를 채웠어요');
    });

    $('btn-save').addEventListener('click', saveToAlbum);
    $('btn-wav').addEventListener('click', function () { renderSongFile('save'); });
    $('btn-share').addEventListener('click', function () { renderSongFile('share'); });
    $('btn-player-wav').addEventListener('click', function () { renderSongFile('save'); });
    $('btn-player-share').addEventListener('click', function () { renderSongFile('share'); });

    $('btn-cover').addEventListener('click', pickCover);
    $('btn-player-cover').addEventListener('click', pickCover);
    $('cover-input').addEventListener('change', function () {
      handleCoverFile(this.files && this.files[0]);
    });

    /* 내 노래 넣기 */
    $('btn-import').addEventListener('click', pickAudio);
    if ($('btn-import-album')) $('btn-import-album').addEventListener('click', pickAudio);
    $('audio-input').addEventListener('change', function () {
      var files = this.files;
      importFiles(files);
      try { this.value = ''; } catch (e) { }
    });

    /* 보컬 녹음 */
    $('btn-rec').addEventListener('click', toggleRecording);
    $('btn-rec-save').addEventListener('click', saveRecording);
    $('btn-rec-export').addEventListener('click', exportRecording);
    $('btn-rec-discard').addEventListener('click', function () {
      clearRecording();
      toast('녹음을 지웠어요');
    });

    /* 내가 넣은 오디오 액션 */
    $('btn-local-export').addEventListener('click', function () { exportLocalSong('save'); });
    $('btn-local-share').addEventListener('click', function () { exportLocalSong('share'); });

    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (state.sheet) closeSheets();
        else if (state.playerOpen) closePlayerView();
      }
    });

    root.__onNativeRecording = function (ok, base64, mime, seconds) {
      if (!ok || !base64) {
        cancelRecordingUi();
        toast('녹음을 저장하지 못했어요', 2800);
        return;
      }
      var blob = base64ToBlob(base64, mime || 'audio/mp4');
      if (!blob) {
        cancelRecordingUi();
        toast('녹음 파일을 읽지 못했어요', 2800);
        return;
      }
      if (state.playing) stopPlayback();
      recNative = false;
      showRecPreview({
        blob: blob,
        mime: mime || 'audio/mp4',
        duration: Number(seconds) || 0,
        size: blob.size
      });
    };
    root.__onNativeRecordingState = function (st) {
      if (st === 'recording' && state.recState !== 'recording') {
        recNative = true;
        setRecState('recording');
        startRecTimer();
      }
    };

    bindSupport();
    bindV130();

    root.__handleBack = function () {
      if (state.playerOpen) { closePlayerView(); return true; }
      if (state.sheet) { closeSheets(); return true; }
      if (state.mode === 'support') { switchModeTab('studio'); return true; }
      if (state.recState === 'recording') { cancelRecordingUi(); return true; }
      if (state.playing) { stopPlayback(); return true; }
      return false;
    };
  }

  function bindV130() {
    var on = function (id, ev, fn) { var el = $(id); if (el) el.addEventListener(ev, fn); };

    /* ✏️ 이름·아티스트 */
    on('btn-profile', 'click', openProfileSheet);
    on('btn-profile-edit', 'click', openProfileSheet);
    on('btn-profile-reset', 'click', function () { profResetAll(); });
    on('prof-save', 'click', function () { profSaveFromSheet(); });
    on('prof-reset', 'click', function () { profResetAll(); });
    on('btn-avatar-pick', 'click', function () { var i = $('avatar-input'); if (i) { try { i.value = ''; } catch (e) { } i.click(); } });
    on('avatar-input', 'change', function () {
      var f = this.files && this.files[0];
      var self = this;
      profHandleFile(f).then(function () { try { self.value = ''; } catch (e) { } });
    });
    on('btn-avatar-clear', 'click', function () {
      profAvatarRemove().then(function () {
        if (avatarUrl && /^blob:/.test(avatarUrl)) { try { root.URL.revokeObjectURL(avatarUrl); } catch (e) { } }
        avatarUrl = null;
        applyProfile();
        if ($('prof-ava-img')) $('prof-ava-img').src = PROF_DEFAULT_AVATAR;
        toast('대표 사진을 지웠어요');
      });
    });

    /* 🎛️ 노래 다루기 */
    var seekBar = $('seek-bar');
    if (seekBar) {
      var dragStart = function () { state.seekDragging = true; };
      var dragEnd = function () { state.seekDragging = false; };
      if (seekBar.addEventListener) {
        seekBar.addEventListener('pointerdown', dragStart);
        seekBar.addEventListener('touchstart', dragStart);
        seekBar.addEventListener('pointerup', dragEnd);
        seekBar.addEventListener('touchend', dragEnd);
        seekBar.addEventListener('pointercancel', dragEnd);
      }
      seekBar.addEventListener('input', function () {
        var r = Number(this.value) / 1000;
        if (!isFinite(r)) return;
        seekRatio(Math.max(0, Math.min(1, r)));
      });
      seekBar.addEventListener('change', function () {
        state.seekDragging = false;
      });
    }
    on('btn-skip-back', 'click', function () { skipBy(-5); });
    on('btn-skip-fwd', 'click', function () { skipBy(5); });
    on('btn-ab-a', 'click', function () { abSet('a'); });
    on('btn-ab-b', 'click', function () { abSet('b'); });
    on('btn-ab-clear', 'click', function () { abClear(false); });
    on('btn-prev-song', 'click', function () { stepSong(-1); });
    on('btn-next-song', 'click', function () { stepSong(1); });
    supAll('#speed-chips [data-speed]').forEach(function (b) {
      b.addEventListener('click', function () { setSpeed(Number(b.getAttribute('data-speed'))); });
    });
    on('speed-range', 'input', function () { setSpeed(Number(this.value)); });
    on('pitch-range', 'input', function () { setPitch(Number(this.value)); });
    supAll('#repeat-modes [data-repeat]').forEach(function (b) {
      b.addEventListener('click', function () { setRepeatMode(b.getAttribute('data-repeat')); });
    });
    on('vol-range', 'input', function () { setVolumePct(Number(this.value)); });
    on('btn-mute', 'click', function () { toggleMute(); });

    /* 🎭 자유 믹싱 */
    var mt = $('mix-tracks');
    if (mt) {
      mt.addEventListener('input', function (e) {
        var el = e.target && e.target.closest ? e.target.closest('[data-mix-vol]') : null;
        if (el) mixSetVol(el.getAttribute('data-mix-vol'), el.value);
      });
      mt.addEventListener('click', function (e) {
        var mb = e.target && e.target.closest ? e.target.closest('[data-mix-mute]') : null;
        if (mb) { mixToggleField('mute', mb.getAttribute('data-mix-mute')); return; }
        var sb = e.target && e.target.closest ? e.target.closest('[data-mix-solo]') : null;
        if (sb) mixToggleField('solo', sb.getAttribute('data-mix-solo'));
      });
    }
    on('btn-mix-reset', 'click', function () { mixResetAll(); });

    /* ✂️ 자르기·편집 */
    on('btn-trim-open', 'click', openTrimSheet);
    on('trim-start-range', 'input', function () {
      var total = trimMaxDur();
      var er = $('trim-end-range');
      var en = Number(er.value) || total;
      var st = Number(this.value) || 0;
      if (st > en - 0.1) { st = Math.max(0, en - 0.1); this.value = String(st); }
      paintTrimUi();
    });
    on('trim-end-range', 'input', function () {
      var total = trimMaxDur();
      var sr = $('trim-start-range');
      var st = Number(sr.value) || 0;
      var en = Number(this.value) || total;
      if (en < st + 0.1) { en = Math.min(total, st + 0.1); this.value = String(en); }
      paintTrimUi();
    });
    ['trim-fade-in', 'trim-fade-out'].forEach(function (id) {
      on(id, 'click', function () {
        var onNow = !this.classList.contains('is-on');
        this.classList.toggle('is-on', onNow);
        this.setAttribute('aria-pressed', onNow ? 'true' : 'false');
        paintTrimUi();
      });
    });
    on('trim-gain', 'input', paintTrimUi);
    on('trim-reset', 'click', function () {
      var total = trimMaxDur();
      if ($('trim-start-range')) $('trim-start-range').value = '0';
      if ($('trim-end-range')) $('trim-end-range').value = String(total);
      if ($('trim-gain')) $('trim-gain').value = '100';
      ['trim-fade-in', 'trim-fade-out'].forEach(function (id) {
        var b = $(id); if (b) { b.classList.remove('is-on'); b.setAttribute('aria-pressed', 'false'); }
      });
      paintTrimUi();
    });
    on('trim-save-album', 'click', function () { trimRun('album'); });
    on('trim-export-wav', 'click', function () { trimRun('wav'); });

    /* 내 앨범 관리 */
    on('album-list', 'click', onAlbumListClick);
    on('album-search', 'input', function () {
      state.albumQuery = this.value || '';
      renderAlbum();
    });
    supAll('#album-filters [data-filter]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.albumFilter = b.getAttribute('data-filter') || 'all';
        supAll('#album-filters [data-filter]').forEach(function (x) { x.classList.toggle('is-on', x === b); });
        renderAlbum();
      });
    });
    on('meta-save', 'click', function () { metaSaveFromSheet(); });
    on('btn-meta-replace', 'click', function () { var i = $('replace-audio-input'); if (i) { try { i.value = ''; } catch (e) { } i.click(); } });
    on('replace-audio-input', 'change', function () {
      var f = this.files && this.files[0];
      var self = this;
      handleReplaceAudioFile(f).then(function () { try { self.value = ''; } catch (e) { } });
    });
  }

  function bindSeek(el) {
    if (!el || !el.addEventListener) return;
    el.addEventListener('click', function (e) {
      var rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (!rect || !rect.width) return;
      var x = (e.clientX == null ? 0 : e.clientX) - rect.left;
      seekRatio(x / rect.width);
    });
  }

  function playDrumPreview(key) {
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    try {
      if (!previewCtx || previewCtx.state === 'closed') previewCtx = new AC();
      var ctx = previewCtx;
      var t = ctx.currentTime + 0.005;
      if (key === 'kick') {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(130, t);
        o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
        g.gain.setValueAtTime(0.35, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
        o.connect(g); g.connect(ctx.destination);
        o.start(t); o.stop(t + 0.32);
      } else {
        var len = Math.floor(ctx.sampleRate * 0.12);
        var buf = ctx.createBuffer(1, len, ctx.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        var src = ctx.createBufferSource();
        src.buffer = buf;
        var f = ctx.createBiquadFilter();
        f.type = key === 'hat' ? 'highpass' : 'bandpass';
        f.frequency.value = key === 'hat' ? 8000 : 1900;
        var g2 = ctx.createGain();
        g2.gain.setValueAtTime(key === 'hat' ? 0.16 : 0.3, t);
        g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        src.connect(f); f.connect(g2); g2.connect(ctx.destination);
        src.start(t);
      }
    } catch (e) { /* silent */ }
  }

  /* ------------------------------------------------------------ boot */

  function boot() {
    if (!doc || !HM || !HM.ready || state.booted) return;
    state.booted = true;
    profLoad();
    loadPlayPrefs();
    state.library = HM.store.load();
    $('album-count').textContent = String(state.library.length);

    var draft = HM.store.loadDraft();
    if (draft) {
      state.song = migrate(draft);
    } else if (state.library.length) {
      state.song = migrate(state.library[0]);
    } else {
      state.song = freshSong();
    }
    if (!state.song.lyrics && !isLocalSong(state.song)) state.song.lyrics = HM.generateLyrics('dawn', 0);

    bind();
    renderAll();
    renderAlbum();
    applyProfile();
    paintPlayUi();
    setRecState('idle');
    setRenderProgress(0);
    setPlayIcons(false);
    renderInfo();
    HM.store.saveDraft(state.song);
    profLoadAvatarAsync();
    if (HM.audioStore) { try { HM.audioStore.requestPersist(); } catch (e) { } }
    if (root.AndroidBridge && typeof root.AndroidBridge.appReady === 'function') {
      try { root.AndroidBridge.appReady(); } catch (e) { }
    }
  }

  HM.app = {
    boot: boot,
    state: state,
    renderAll: renderAll,
    saveToAlbum: saveToAlbum,
    newSong: newSong,
    togglePlay: togglePlay,
    stopPlayback: stopPlayback,
    startPlayback: startPlayback,
    renderSongFile: renderSongFile,
    openSheet: openSheet,
    closeSheets: closeSheets,
    applyMood: applyMood,
    shuffleProgression: shuffleProgression,
    randomMelody: randomMelody,
    openLyricSheet: openLyricSheet,
    importFiles: importFiles,
    seekRatio: seekRatio,
    durationOf: durationOf,
    isLocalSong: isLocalSong,
    startRecording: startRecording,
    toggleRecording: toggleRecording,
    saveRecording: saveRecording,
    exportRecording: exportRecording,
    clearRecording: clearRecording,
    exportLocalSong: exportLocalSong,
    copyText: copyText,
    BIZ: BIZ,
    switchModeTab: switchModeTab,
    saveOrShare: saveOrShare,
    profile: {
      get: function () { return { studio: profStudio(), intro: profIntro(), artist: profArtist(), avatar: avatarUrl || '' }; },
      defaults: function () { return clone(PROF_DEFAULTS); },
      load: profLoad,
      openSheet: openProfileSheet,
      saveFromSheet: profSaveFromSheet,
      saveData: function (o) {
        profile = profNormalize(o);
        profPersist();
        applyProfile();
        return true;
      },
      reset: profResetAll,
      setAvatarDataUrl: profSetAvatarDataUrl,
      setAvatarBlob: profSetAvatarBlob,
      handleFile: profHandleFile,
      artistOf: artistOf,
      storageKey: PROF_LS
    },
    playback: {
      prefs: function () { return clone(playPrefs); },
      ab: function () { return { a: playState.abA, b: playState.abB }; },
      setSpeed: setSpeed,
      setPitch: setPitch,
      setVolume: setVolumePct,
      toggleMute: toggleMute,
      setRepeatMode: setRepeatMode,
      skipBy: skipBy,
      seekRatio: seekRatio,
      abSet: abSet,
      abClear: abClear,
      abLoopCheck: abLoopCheck,
      end: onTrackEnded,
      next: function () { return stepSong(1); },
      prev: function () { return stepSong(-1); },
      currentPos: currentPos,
      applyAudioFx: applyAudioFx,
      audioEl: function () { return audioEl; }
    },
    trim: {
      open: openTrimSheet,
      read: trimReadUi,
      run: trimRun,
      processBuffer: processEditBuffer,
      direct: processEditBufferDirect,
      maxDur: trimMaxDur
    },
    mix: {
      presets: function () { return clone(SOUND_PRESETS); },
      of: mixOf,
      gains: function (song) { return HM.mixGains ? HM.mixGains(song || state.song) : null; },
      applyPreset: applyPreset,
      setVol: mixSetVol,
      toggle: mixToggleField,
      reset: mixResetAll
    },
    albums: {
      filtered: albumFiltered,
      openMeta: openMetaSheet,
      saveMeta: metaSaveFromSheet,
      swap: albumSwap,
      duplicate: albumDuplicate,
      remove: albumDelete,
      replaceAudio: albumsReplaceAudio,
      setQuery: function (q) { state.albumQuery = String(q || ''); renderAlbum(); },
      setFilter: function (f) { state.albumFilter = String(f || 'all'); renderAlbum(); }
    },
    shareText: songShareText,
    support: {
      sup: function () { return sup; },
      links: function () { return supLinks; },
      lastExternal: function () { return supLastExternal; },
      maskAccount: supMaskAccount,
      settleCalc: supSettleCalc,
      statementRows: supStatementRows,
      statementShareText: supStatementShareText,
      tipsTotal: supTipsTotal,
      availableRevenue: supAvailableRevenue,
      sendTip: supSendTip,
      requestPayout: supRequestPayout,
      advancePayoutStatus: supAdvancePayoutStatus,
      openStatement: supOpenStatement,
      saveAccount: supSaveAccount,
      deleteAccount: supDeleteAccount,
      setDefaultAccount: supSetDefaultAccount,
      saveLinks: supSaveLinksFromSheet
    }
  };

  if (doc) {
    if (doc.readyState === 'loading') {
      doc.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
