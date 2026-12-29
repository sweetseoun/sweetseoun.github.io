/* ============================================================
   스위트서누 뮤직 — data: chord presets, lyric helper, song factory
   ============================================================ */
(function (root) {
  'use strict';
  var HM = root.HM || (root.HM = {});

  /* ------------------------------------------------- chord presets */
  /* degree is 0-based on the song scale */
  var PROGRESSIONS = [
    {
      id: 'ballad', name: '감성 발라드', roman: 'I – V – vi – IV',
      chords: [[0, 'maj7'], [4, 'sus4'], [5, 'min7'], [3, 'maj7']]
    },
    {
      id: 'city', name: '시티팝', roman: 'IV – V – iii – vi',
      chords: [[3, 'maj7'], [4, '7'], [2, 'min7'], [5, 'min7']]
    },
    {
      id: 'lofi', name: '로파이', roman: 'ii – V – I – vi',
      chords: [[1, 'min7'], [4, '7'], [0, 'maj7'], [5, 'min7']]
    },
    {
      id: 'minor', name: '몽환', roman: 'i – VI – III – VII',
      chords: [[0, 'min'], [5, 'maj'], [2, 'maj'], [6, 'maj']]
    },
    {
      id: 'acoustic', name: '어쿠스틱', roman: 'I – V – vi – IV',
      chords: [[0, 'maj'], [4, 'maj'], [5, 'min'], [3, 'maj']]
    }
  ];

  /* ------------------------------------------------- lyric helper */
  /* two variations per theme so "다시 쓰기" gives a different song */
  var THEMES = [
    {
      id: 'breakup', name: '이별', emoji: '🥀',
      titles: ['남겨진 저녁', '너의 빈자리', '마지막 인사', '아직 그 자리'],
      lines: [
        [
          '창밖에 비가 내려와', '너의 이름을 그려봐', '우리 사진 위로', '먼지가 쌓여가',
          '길었던 하루 끝에', '너의 목소리가 맴돌아', '잡으려 하면', '손끝만 시려와'
        ],
        [
          '이별은 생각보다 조용해서', '어느 저녁 모퉁이에 앉아', '너의 웃음 하나', '꺼내 보는 나',
          '괜찮다는 말은', '아직 서툴러서', '한 번만 더', '너를 부르고 싶어'
        ]
      ]
    },
    {
      id: 'dawn', name: '새벽', emoji: '🌙',
      titles: ['새벽 세 시의 너', '잠들지 못한 마음', '푸른 새벽', '별이 남은 시간'],
      lines: [
        [
          '새벽 세 시 창가에 기대어', '조용한 도시를 바라봐', '아무도 모르는', '이 시간의 노래',
          '잠들지 못한 마음들이', '별처럼 떠다니고', '너도 지금쯤', '같은 하늘 아래'
        ],
        [
          '달빛이 이불처럼 덮이고', '숨소리만 방 안에 남아', '괜히 커진 생각들', '하나씩 지워봐',
          '아침이 오면', '다 괜찮아질 거야',          '그 말을 믿으며', '눈을 감아본다'
        ]
      ]
    },
    {
      id: 'firstlove', name: '첫사랑', emoji: '🍑',
      titles: ['너를 처음 본 날', '두근두근', '여름의 너', '서툰 고백'],
      lines: [
        [
          '너를 처음 본 날을 기억해', '햇살이 유난히 따뜻했지', '인사 한마디 못 하고', '웃기만 했던 나',
          '두근거리는 마음이', '들킬까 봐 숨겼지만', '오늘은 말할래', '너를 좋아한다고'
        ],
        [
          '교복 위로 바람이 불고', '너의 웃음이 번져왔어', '하루 종일 생각나서', '집에 가는 길도 몰랐어',
          '서툰 고백이지만', '받아줄 수 있을까', '용기 내 볼게', '이번엔 도망치지 않을게'
        ]
      ]
    },
    {
      id: 'season', name: '계절', emoji: '🍂',
      titles: ['너의 계절', '가을 편지', '지나간 여름', '눈 내리는 밤'],
      lines: [
        [
          '계절이 바뀌는 소리가 나', '낙엽 위를 걷는 발끝에서', '너와 함께 걷던', '그 길이 떠올라',
          '여름은 너무 짧았고', '겨울은 아직 멀어서', '이 가을 끝에서', '너를 기다려'
        ],
        [
          '첫눈이 내리면 알려줄게', '작년처럼 웃으며 말했지', '약속은 남아 있는데', '너는 어디쯤일까',
          '봄이 오면 괜찮아질 거야', '라고 쓰던 일기장', '오늘도 한 줄', '너로 가득해'
        ]
      ]
    },
    {
      id: 'city', name: '도시', emoji: '🌃',
      titles: ['네온 속의 너', '도시의 밤', '지하철 마지막 칸', '퇴근길'],
      lines: [
        [
          '네온이 번지는 거리에서', '이어폰 볼륨을 높여봐', '사람들 물결 속에', '너를 닮은 뒷모습',
          '마지막 지하철이 떠나고', '텅 빈 플랫폼에 서면', '오늘 하루도', '너를 생각했어'
        ],
        [
          '빌딩 숲 사이로 달이 뜨면', '도시는 숨을 고르고', '택시 불빛 하나', '나를 데려가',
          '집으로 가는 길', '자꾸만 멀어져', '너에게 가는 길이', '더 짧았으면 좋겠어'
        ]
      ]
    },
    {
      id: 'comfort', name: '위로', emoji: '🌤️',
      titles: ['괜찮아, 오늘도', '너에게 보내는 노래', '다 잘될 거야', '쉬어가도 돼'],
      lines: [
        [
          '오늘도 많이 지쳤지', '말하지 않아도 알아', '아무 일 없는 듯', '웃고 있었으니까',
          '잠깐은 울어도 돼', '그 다음에 웃으면 돼', '너는 그 자체로', '충분히 괜찮아'
        ],
        [
          '모두가 빠르게 달려도', '너는 너의 속도로 가', '한 걸음 늦어도', '괜찮으니까',
          '힘들었다는 말', '아껴두지 말고', '오늘은 나에게', '다 털어놓아도 돼'
        ]
      ]
    },
    {
      id: 'dream', name: '꿈', emoji: '✨',
      titles: ['꿈에서 만나', '별을 걷는 밤', '구름 위에서', '너의 우주'],
      lines: [
        [
          '꿈속에서 너를 만났어', '하늘을 걷고 있었지', '구름이 우리 발밑에서', '부드럽게 흩어져',
          '깨고 나면 사라질 테지만', '그 한순간만큼은', '세상에서 제일', '행복했어'
        ],
        [
          '별을 하나 세어보면', '너의 이름이 떠올라', '우주 끝까지 가도', '너를 찾을 수 있을까',
          '눈을 감으면 시작되는', '나만의 작은 세계', '오늘 밤에도', '너를 만나러 갈게'
        ]
      ]
    }
  ];

  function pickLines(themeId, variant) {
    for (var i = 0; i < THEMES.length; i++) {
      if (THEMES[i].id === themeId) {
        var sets = THEMES[i].lines;
        return sets[(variant || 0) % sets.length];
      }
    }
    return THEMES[0].lines[0];
  }

  /** Builds a full lyric sheet: verse 1, chorus, verse 2 (variant), chorus. */
  function generateLyrics(themeId, variant) {
    var v = variant || 0;
    var verse1 = pickLines(themeId, v);
    var verse2 = pickLines(themeId, v + 1);
    var chorus = [];
    for (var i = 4; i < 8; i++) chorus.push(verse1[i]);
    var chorus2 = [];
    for (var j = 4; j < 8; j++) chorus2.push(verse2[j]);
    return [
      '[' + 'Verse 1' + ']',
      verse1[0], verse1[1], verse1[2], verse1[3],
      '',
      '[Chorus]',
      chorus[0], chorus[1], chorus[2], chorus[3],
      '',
      '[Verse 2]',
      verse2[0], verse2[1], verse2[2], verse2[3],
      '',
      '[Chorus]',
      chorus2[0], chorus2[1], chorus2[2], chorus2[3]
    ].join('\n');
  }

  function suggestTitle(themeId, variant) {
    for (var i = 0; i < THEMES.length; i++) {
      if (THEMES[i].id === themeId) {
        var list = THEMES[i].titles;
        return list[(variant || 0) % list.length];
      }
    }
    return '너의 노래';
  }

  function themeById(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
    return THEMES[0];
  }

  /* ------------------------------------------------- song factory */

  function uid() {
    return 'h' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function moodToSong(mood, opts) {
    var m = HM.moodOf(mood);
    var o = opts || {};
    return {
      id: uid(),
      title: o.title || '스위트서누의 노래',
      artist: '스위트서누',
      mood: mood,
      bpm: m.bpm,
      key: m.key,
      scale: m.scale,
      progression: clone(m.progression),
      repeat: 2,
      melody: clone(m.melody),
      drums: clone(m.drums),
      lyrics: o.lyrics || '',
      cover: null,
      createdAt: Date.now()
    };
  }

  function emptyDrums() {
    return {
      kick: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      hat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    };
  }

  var STORE_KEY = 'hyeri_music_library_v1';
  var DRAFT_KEY = 'hyeri_music_draft_v1';
  var LIMIT = 40;

  var store = {
    load: function () {
      var raw = null;
      try { raw = root.localStorage.getItem(STORE_KEY); } catch (e) {}
      if (!raw && root.AndroidBridge && root.AndroidBridge.loadLibrary) {
        try { raw = root.AndroidBridge.loadLibrary(); } catch (e) {}
      }
      var list = [];
      if (raw) {
        try {
          var parsed = JSON.parse(raw);
          if (Object.prototype.toString.call(parsed) === '[object Array]') list = parsed;
        } catch (e) {}
      }
      return list.filter(function (s) { return s && s.id && s.title; });
    },
    save: function (list) {
      var trimmed = list.slice(0, LIMIT);
      var raw = JSON.stringify(trimmed);
      try { root.localStorage.setItem(STORE_KEY, raw); } catch (e) {}
      if (root.AndroidBridge && root.AndroidBridge.saveLibrary) {
        try { root.AndroidBridge.saveLibrary(raw); } catch (e) {}
      }
      return trimmed;
    },
    saveDraft: function (song) {
      try { root.localStorage.setItem(DRAFT_KEY, JSON.stringify(song)); } catch (e) {}
    },
    loadDraft: function () {
      try {
        var raw = root.localStorage.getItem(DRAFT_KEY);
        if (!raw) return null;
        var s = JSON.parse(raw);
        return s && s.id ? s : null;
      } catch (e) { return null; }
    }
  };

  /* Korean line distribution for karaoke sync */
  function lyricLines(text) {
    return String(text || '')
      .split(/\r?\n/)
      .map(function (l) { return l.trim(); })
      .filter(function (l) { return l && !/^\[.*\]$/.test(l); });
  }

  HM.PROGRESSIONS = PROGRESSIONS;
  HM.THEMES = THEMES;
  HM.generateLyrics = generateLyrics;
  HM.suggestTitle = suggestTitle;
  HM.themeById = themeById;
  HM.moodToSong = moodToSong;
  HM.emptyDrums = emptyDrums;
  HM.uid = uid;
  HM.clone = clone;
  HM.store = store;
  HM.lyricLines = lyricLines;
  HM.dataReady = true;
})(typeof globalThis !== 'undefined' ? globalThis : this);
