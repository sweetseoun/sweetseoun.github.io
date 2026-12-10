/* ══════════════════════════════════════════════════════════════════════
   스위트서누 커플톡 · BLACK SUIT EDITION
   캐릭터 대화 · 프로필 커스텀 · 대화 카드/앱 공유
   ══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var APP_URL = 'https://sweetseoun.github.io/chat/';
  var APK_URL = 'https://drive.usercontent.google.com/download?id=15v-NCP3F5iatlH3X0OlzOshEeZ7AKoIj&export=download&confirm=t';
  var APK_READY = APK_URL.indexOf('__') < 0;
  var LS_KEY = 'sweetseonu.coupletalk.v1';
  var GROUP = '__group';

  function $(s) { return document.querySelector(s); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function bridge() { return window.AndroidBridge && window.AndroidBridge.platform ? window.AndroidBridge : null; }

  /* ─────────────────────────────── 기본값 ─────────────────────────────── */

  var DEFAULT_ME = {
    name: '너',
    status: '오늘도 수트 잘 어울림',
    avatar: ''
  };

  var DEFAULT_CHARS = [
    {
      id: 'jihyeok',
      name: '지혁',
      tone: 'ji',
      tagline: '말은 짧게, 챙김은 길게.',
      avatar: 'art/avatar_ji.jpg',
      greet: '어, 왔어. 오늘 하루 어땠어.',
      affinity: 42,
      added: false
    },
    {
      id: 'seonu',
      name: '서누',
      tone: 'seo',
      tagline: '네 하루에 제일 먼저 끼어들고 싶어.',
      avatar: 'art/avatar_seo.jpg',
      greet: '왔어?! 기다렸어 진짜. 오늘 뭐 했어?',
      affinity: 46,
      added: false
    }
  ];

  /* ─────────────────────────────── 상태 ─────────────────────────────── */

  var state = load();

  function blankState() {
    return {
      v: 1,
      me: JSON.parse(JSON.stringify(DEFAULT_ME)),
      chars: JSON.parse(JSON.stringify(DEFAULT_CHARS)),
      rooms: {},
      room: 'jihyeok',
      cards: 0,
      createdAt: Date.now()
    };
  }

  function load() {
    var s = blankState();
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return s;
      var p = JSON.parse(raw);
      if (!p || !p.chars) return s;
      s.me = Object.assign({}, DEFAULT_ME, p.me || {});
      s.chars = (p.chars || []).filter(function (c) { return c && c.id && c.name; });
      if (!s.chars.length) s.chars = JSON.parse(JSON.stringify(DEFAULT_CHARS));
      s.rooms = p.rooms || {};
      s.room = p.room || s.chars[0].id;
      s.cards = p.cards || 0;
      s.createdAt = p.createdAt || Date.now();
      return s;
    } catch (e) { return s; }
  }

  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function charById(id) {
    for (var i = 0; i < state.chars.length; i++) if (state.chars[i].id === id) return state.chars[i];
    return null;
  }
  function room(id) {
    if (!state.rooms[id]) state.rooms[id] = { msgs: [] };
    return state.rooms[id];
  }
  function meName() { return (state.me.name || '너').trim() || '너'; }

  /* ─────────────────────────────── 대화 엔진 ─────────────────────────────── */

  /* 캐릭터별 대사. {me} 는 사용자 이름으로 바뀐다. */
  var P = {
    ji: {
      hello: [
        '어, 왔어.',
        '앉아. 기다렸어.',
        '늦었네. …뭐, 와줬으니까.',
        '네 얼굴 보니까 오늘은 좀 낫다.',
        '오늘도 그 수트구나. 좋아.',
        '{me}, 하루 다 끝났네.'
      ],
      morning: [
        '일어났어? 물부터 마셔.',
        '아침부터 그 얼굴이면 오늘은 괜찮겠네.',
        '커피는 마셨어? 안 마셨으면 그거부터.',
        '출근길 조심해. 사람 많은 데서는 나한테 붙어.',
        '오늘 뭐 입고 나갈 거야. 수트면 내가 봐줄게.'
      ],
      night: [
        '이 시간에 안 자고 뭐 해.',
        '불 끄고 누워. 생각은 내일 해도 돼.',
        '잘 자. 꿈엔 내가 나가도 되지.',
        '마지막으로 한마디만 하고 자. 잘 자라.',
        '핸드폰 내려놔. 나는 여기 있으니까.'
      ],
      love: [
        '…알아. 나도.',
        '그런 말 하면 내가 못 참아.',
        '좋아해. 말 안 해도 알겠지만, 한 번 더.',
        '너한테 약해. 이건 비밀로 해줘.',
        '손 잡아. 말보다 그게 빨라.',
        '내 하루에 제일 좋은 부분은 너야.'
      ],
      miss: [
        '나도. 계속.',
        '보고 싶으면 그냥 와. 연락은 안 해도 돼, 와.',
        '지금 어디야. 데리러 갈까.',
        '네 사진 한 장만 보내. 그걸로 오늘 버틸게.'
      ],
      tired: [
        '오늘은 아무것도 하지 마. 그게 숙제야.',
        '힘들면 힘들다고 해. 나한테는.',
        '어깨 내놔. 말 안 해도 돼.',
        '네가 다 감당 안 해도 돼. 절반은 내가 들게.',
        '물 마셔. 그리고 천천히 숨 쉬어.',
        '옆에 있을게. 조용히.'
      ],
      work: [
        '그 회사 사람들 또? 이름 대봐.',
        '야근이면 저녁은 챙겨 먹어. 라면 말고.',
        '잘하고 있어. 결과 말고, 네가.',
        '상사 말은 반만 들어. 나머지 반은 내가 웃겨줄게.',
        '끝나면 연락해. 택시 태워줄게.'
      ],
      food: [
        '뭐 먹었어. …그거 말고.',
        '배고프면 지금 나와. 30분 안에.',
        '오늘은 내가 고를게. 넌 그냥 따라와.',
        '야식은 반만. 나머지 반은 내가 먹어줄게.',
        '커피는 하루 두 잔까지. 세 잔째면 내가 뺏어.'
      ],
      sleep: [
        '자. 핸드폰 내려놓고.',
        '오늘 잠 못 자면 내일 내가 재워줄게.',
        '불면이면 나 불러. 말동무 해줄게.',
        '좋은 꿈 꿔. 내가 나오는 걸로.'
      ],
      weather: [
        '비 온다. 우산 챙겨. 없으면 내가 들고 갈게.',
        '추워. 얇게 입지 마.',
        '더우면 그만큼 짜증 날 테니까, 내가 참아줄게.',
        '창밖 봐. 오늘 하늘 네 머리색이랑 비슷해.'
      ],
      angry: [
        '화났어? 누가. 내가 가서 말해줄까.',
        '지금은 화내도 돼. 대신 나한테만.',
        '숨 크게 쉬어. 그리고 하나씩 말해.',
        '내가 네 편이야. 판단은 나중에.'
      ],
      thanks: [
        '고맙긴. 당연한 걸.',
        '그 말 들으려고 한 거야.',
        '다음엔 나한테도 해줘.'
      ],
      sorry: [
        '미안할 일 아니야.',
        '괜찮아. 진짜로.',
        '그렇게 말하면 내가 더 미안해져.'
      ],
      compliment: [
        '…그런 말은 조용히 해. 반응이 커지잖아.',
        '알아. 근데 네가 하면 다르게 들려.',
        '더 해봐. 안 들은 척할게.'
      ],
      outfit: [
        '수트? 오늘 네 거 손 봐줄게.',
        '넥타이 풀렀어. 내가 다시 맬까.',
        '그 셔츠, 단추 하나는 열어두는 게 나아.',
        '향수 뭐 썼어. …좋네.',
        '피어싱은 하나만. 오늘은 그걸로 충분해.'
      ],
      date: [
        '언제? 시간만 말해. 나머지는 맞출게.',
        '주말 비워뒀어. 네가 정해.',
        '만나면 말할 게 있어. 좋은 쪽이야.',
        '데리러 갈게. 어디서든.'
      ],
      laugh: [
        '뭐가 웃겨. …네가 웃으면 나도.',
        '그 웃음 소리 좋아.',
        '웃는 얼굴이 낫다. 오늘은 그거로 하자.'
      ],
      photo: [
        '사진? 보내. 내 눈으로 봐야 알겠어.',
        '한 장만. 너무 예쁘게 나오면 내가 곤란해져.',
        '찍어줄게. 서 있어.'
      ],
      name: [
        '지혁. 블랙 수트에 리플 링 하나. 그게 다야.',
        '이름은 지혁. 네 옆에 있는 사람.',
        '궁금해? 그럼 하나씩 물어봐.'
      ],
      bye: [
        '잘 자. 내일도 와.',
        '가. 대신 내일 또.',
        '연락해. 안 하면 내가 해.'
      ],
      question: [
        '글쎄. 네가 어떻게 생각하는지부터 말해.',
        '답은 정해져 있어. 너.',
        '그건 만나서 얘기하자.',
        '궁금하면 더 물어봐. 다 답해줄게.'
      ],
      yes: [
        '그래. 그렇게 하자.',
        '좋아. 콜.',
        '그 말 들으니까 좋네.'
      ],
      no: [
        '알겠어. 억지로 안 해.',
        '싫으면 싫다고 해. 그게 낫다.',
        '그럼 다른 걸로 하자.'
      ],
      fallback: [
        '…그래서? 더 말해봐.',
        '듣고 있어. 계속.',
        '그 얘기, 좀 더 하고 싶었던 거지.',
        '너의 하루가 궁금해. 아무 얘기나 해.',
        '음. 그건 내가 기억해둘게.',
        '오늘은 네 얘기가 더 듣고 싶어.'
      ]
    },

    seo: {
      hello: [
        '왔어?! 기다렸어 진짜.',
        '어 왔네~ 오늘 하루 어땠어?',
        '네 얼굴 보니까 나까지 기분 좋아졌어.',
        '이리 와. 오늘은 내가 다 들어줄게.',
        '완전 보고 싶었는데. 말 안 할 뻔했네.'
      ],
      morning: [
        '좋은 아침! 오늘 뭐 입고 나가?',
        '일어났어? 물 한 잔부터 마셔!',
        '아침부터 네 생각했어. 진짜로.',
        '출근길 파이팅! 점심에 연락해줘.'
      ],
      night: [
        '안 자? 나도 안 자는데 ㅎㅎ',
        '오늘 하루 수고했어. 진짜 많이.',
        '잘 자! 내일 또 이야기하자.',
        '자기 전에 생각났어. 좋은 꿈 꿔.'
      ],
      love: [
        '나도! 나도 완전 좋아해.',
        '이런 거 말로 들으니까 심장 어때?',
        '헐 나 지금 웃고 있어. 얼굴 봐.',
        '너는 왜 이렇게 말을 잘해.',
        '좋아해. 오늘도 내일도.',
        '손잡아. 그리고 놓지 마.'
      ],
      miss: [
        '나도 보고 싶었어! 엄청.',
        '지금 뭐 해? 통화할까?',
        '네 사진 보내줘. 오늘 거.',
        '그 말만 하면 내가 다 용서해.'
      ],
      tired: [
        '힘들었구나. 다 내려놔.',
        '오늘은 아무것도 하지 마! 내가 허락 안 해.',
        '울고 싶으면 울어. 옆에 있을게.',
        '네 잘못 아니야. 진짜야.',
        '따뜻한 거 마셔. 그거부터.'
      ],
      work: [
        '회사에서 또 힘들었어? 무슨 일인데.',
        '그 사람 말은 흘려! 넌 잘하고 있어.',
        '야근이면 내가 도시락 사줄게.',
        '끝나면 바로 와. 오늘은 널 위한 날.',
        '칭찬할 게 하나 있어. 들어봐. 오늘 너 진짜 멋있었어.'
      ],
      food: [
        '나도 배고파! 뭐 먹을까.',
        '그거 먹고 싶어? 그럼 나도 그거.',
        '디저트 먼저! 순서는 내가 정해 ㅎㅎ',
        '커피 마실래? 내가 사줄게.',
        '야식? 좋아. 대신 내일 같이 운동.'
      ],
      sleep: [
        '졸려? 그럼 자. 내가 재워줄게.',
        '핸드폰 내려놓고 이불 덮어!',
        '잠이 안 오면 나 생각해. 효과 좋아.'
      ],
      weather: [
        '비 온다! 우산 챙겼어?',
        '추워, 따뜻하게 입어! 진짜로.',
        '날씨가 네 기분이랑 비슷하다. 같이 넘기자.',
        '오늘 하늘 예뻐. 같이 보자.'
      ],
      angry: [
        '화났어? 누가! 내가 혼내줄까.',
        '속상했겠다. 다 말해봐.',
        '네 편이야. 무조건.',
        '짜증나는 날엔 맛있는 거 먹어. 그게 답.'
      ],
      thanks: [
        '고맙긴! 당연하지.',
        '그 말 들으니까 힘이 나.',
        '다음엔 더 잘해줄게.'
      ],
      sorry: [
        '미안할 일 아니야! 괜찮아.',
        '딴 거 없어. 그냥 와.',
        '안 괜찮아 보여. 조금 더 이야기하자.'
      ],
      compliment: [
        '헐. 나 지금 빨개졌어.',
        '그런 말 한 번 더 해줘. 네 이목구비 좋아.',
        '네가 그러면 나 진짜 들떠.'
      ],
      outfit: [
        '수트 잘 어울려. 오늘 진짜 멋있어.',
        '안에 셔츠 색깔 좋다! 어디서 샀어?',
        '머리 내린 거 좋아. 오늘 그게 좋아.',
        '둘이 수트 맞춰 입자! 나도 입을게.'
      ],
      date: [
        '좋아! 언제로 할까?',
        '토요일 어때? 하루 다 비울게.',
        '만나면 뭐 하고 싶어? 아무거나 말해.',
        '내가 데이트 코스 알아볼게!'
      ],
      laugh: [
        'ㅋㅋㅋ 진짜 웃기다.',
        '웃는 거 너무 좋아. 그거 다 보이잖아.',
        '이야기 더 해줘. 너 웃을 때 앱이 밝아져.'
      ],
      photo: [
        '사진? 보내줘! 지금.',
        '나도 찍을래. 같이 찍자.',
        '너 예쁘게 나왔겠다. 아니 멋지게.'
      ],
      name: [
        '나는 서누! 같은 수트, 다른 사람.',
        '궁금한 거 있으면 다 물어봐!',
        '지혁이랑은… 비밀이야. ㅎㅎ'
      ],
      bye: [
        '가? 다음에 또 와!',
        '잘 자! 오늘 고생했어.',
        '조금만 더 있다 가면 안 돼?'
      ],
      question: [
        '음… 그거 내가 답해도 돼?',
        '내 생각엔! 너 좋아하는 쪽.',
        '그건 만나서 얼굴 보고 말할래.'
      ],
      yes: [
        '좋아! 그렇게 하자.',
        '콜! 약속.',
        '응응~ 그게 나아.'
      ],
      no: [
        '알겠어… 네가 원하는 대로.',
        '그래도 나는 네 편이야.',
        '싫으면 말해. 사람은 상관없으니까.'
      ],
      fallback: [
        '그다음엔? 더 말해줘!',
        '너 일기 쓰는 것처럼 얘기하면 진짜 좋다.',
        '오늘 하루 어땠는지 다 들려줘.',
        '나는 그 얘기 좋아. 계속해.',
        '네 목소리 상상하면서 읽고 있어.',
        '와… 그건 나도 처음 듣는다.'
      ]
    }
  };

  /* 단체방에서 서로에게 던지는 한마디 */
  var BANTER = {
    ji: ['서누 말도 맞아.', '둘 다 내가 챙길게.', '…또 시작이네.', '서누, 너무 들뜨지 마.', '네가 웃으면 나도 웃어.'],
    seo: ['지혁이 또 그렇게 말해~', '나도 끼워줘!', '지혁은 말만 짧지 진짜 다정해.', '둘이 수트 맞춰 입으면 완벽해.', '헐 나 지금 설렜어.']
  };

  var MOOD = {
    love: '설렘', miss: '설렘', tired: '걱정', angry: '걱정', work: '다정',
    food: '다정', sleep: '다정', weather: '다정', laugh: '장난',
    compliment: '뿌듯', outfit: '장난', date: '설렘', thanks: '뿌듯',
    sorry: '다정', photo: '장난', question: '다정', yes: '다정',
    no: '무심', bye: '다정', hello: '다정', default: '다정'
  };

  var GAIN = {
    love: 4, miss: 4, compliment: 3, thanks: 2, sorry: 2, tired: 2, angry: 2,
    work: 2, food: 2, laugh: 2, date: 3, night: 2, morning: 1, hello: 1, default: 1
  };

  var RULES = [
    ['miss', /(보고\s*싶|그리워|그립|생각났|생각나|생각하)/],
    ['love', /(사랑|좋아해|좋아한다|좋아하|설레|심쿵|반했|안아|뽀뽀|키스|애정|헤어지|같이 있고)/],
    ['tired', /(힘들|지쳐|지친|피곤|우울|슬퍼|슬프|눈물|외로|멘탈|번아웃|버겁|포기하)/],
    ['angry', /(화나|화가 나|짜증|싫어|미워|서운|열받|빡쳐|억울|화났)/],
    ['work', /(회사|야근|업무|출근|퇴근|상사|팀장|부장|과장|회의|마감|일이|일 많|프로젝트|발표|면접|거래처|보고서)/],
    ['food', /(배고|배가|밥|먹었|먹을|점심|저녁|아침은|카페|커피|디저트|야식|치킨|술|소주|와인|맛집|빵)/],
    ['sleep', /(잠이|잠 안|잠을|졸려|자야|새벽|불면|뒤척|잠깐 자)/],
    ['weather', /(비 와|비가|비 온|눈이|눈 와|날씨|추워|추운|더워|더운|바람|우산|장마|미세먼지|하늘)/],
    ['thanks', /(고마|고맙|감사|땡큐)/],
    ['sorry', /(미안|죄송|잘못했|내가 잘못)/],
    ['outfit', /(수트|옷|헤어|머리|향수|귀걸이|피어싱|립|넥타이|셔츠|자켓|재킷|입고|입었)/],
    ['compliment', /(멋있|멋지|잘생|최고|대단|귀엽|예쁘|예뻐|잘한다|훌륭)/],
    ['date', /(만나|데이트|약속|주말|언제|시간 있|볼까|놀러|같이 갈|모레|내일|오늘은)/],
    ['laugh', /(ㅋㅋ|ㅎㅎ|웃겨|웃기|재밌|재미있|웃었|빵 터)/],
    ['photo', /(사진|셀카|찍어|찍자|프사|화면|보여줘)/],
    ['name', /(이름이|이름은|누구야|누구세요|몇 살|나이|직업|정체)/],
    ['bye', /(잘\s*자|잘자|안녕히|바이|이만|갈게|끊을게|내일 봐|다음에)/],
    ['hello', /^(ㅎㅇ|하이|안녕|헬로|안뇽|반가|hi\b|hello|왔어|왔습니다)/i],
    ['no', /^(아니|ㄴㄴ|싫어|안돼|모르겠|글쎄)/],
    ['yes', /^(ㅇㅇ|응|어어|네|넵|그래|맞아|좋아|콜|오케이|ok|당연)/i]
  ];

  function classify(text) {
    var t = (text || '').trim();
    if (!t) return 'fallback';
    for (var i = 0; i < RULES.length; i++) {
      if (RULES[i][1].test(t)) return RULES[i][0];
    }
    if (/(\?|까|냐|니\?|어때|뭐야|무슨|어디|왜|어떻게)/.test(t)) return 'question';
    return 'fallback';
  }

  function hourNow() { return new Date().getHours(); }

  var usedIdx = {};   // 캐릭터·카테고리별 최근 사용 기억
  function pickLine(tone, cat, charId) {
    var pool = (P[tone] && P[tone][cat]) ? P[tone][cat] : P[tone].fallback;
    var key = charId + ':' + cat;
    var seen = usedIdx[key] || [];
    var idx = Math.floor(Math.random() * pool.length);
    var guard = 0;
    while (seen.indexOf(idx) >= 0 && seen.length < pool.length && guard++ < 12) {
      idx = Math.floor(Math.random() * pool.length);
    }
    seen = seen.concat([idx]).slice(-Math.max(1, pool.length - 1));
    usedIdx[key] = seen;
    return pool[idx].replace(/\{me\}/g, meName());
  }

  /** 캐릭터 한 명의 답장을 만든다. */
  function replyFor(char, text, isGroup, partnerName) {
    var cat = classify(text);
    if (cat === 'hello') {
      var h = hourNow();
      if (h >= 5 && h < 11) cat = 'morning';
      else if (h >= 22 || h < 5) cat = 'night';
    }

    var moodKey = MOOD[cat] || '다정';
    char.mood = moodKey;
    var gain = GAIN[cat] || 1;
    char.affinity = Math.min(100, Math.round((char.affinity || 40) + gain));
    if (char.affinity >= 82 && Math.random() < 0.25) char.mood = '설렘';

    var line = pickLine(char.tone, cat, char.id);

    // 단체방: 가끔 서로에게 말을 건다
    if (isGroup && partnerName && Math.random() < 0.32) {
      var b = BANTER[char.tone];
      if (b && b.length) line = line + '\n' + b[Math.floor(Math.random() * b.length)];
    }
    return { text: line, cat: cat };
  }

  /* ─────────────────────────────── 추천 답장 칩 ─────────────────────────────── */

  var CHIPS = {
    start: ['오늘 어땠어?', '보고 싶었어', '뭐 해?', '사진 보여줘'],
    hello: ['오늘 하루 어땠어', '그냥 생각났어', '뭐 하고 있었어'],
    love: ['나도 좋아해', '한 번 더 해줘', '안아줘', '그 말 듣고 싶었어'],
    miss: ['나도 보고 싶었어', '지금 통화할까', '내일 만날까'],
    tired: ['오늘 진짜 힘들었어', '잠깐만 기대도 돼?', '위로해줘'],
    angry: ['짜증나 진짜', '내 편이야?', '다 들어줄래'],
    work: ['회사에서 일이 많아', '야근이야', '상사가 또'],
    food: ['배고파', '뭐 먹을까', '커피 한잔'],
    sleep: ['잠이 안 와', '졸려', '오늘은 일찍 잘래'],
    weather: ['비 온대', '추워', '날씨 좋다'],
    thanks: ['고마워', '역시 너야'],
    sorry: ['미안해', '내가 잘못했어'],
    outfit: ['오늘 수트 입었어', '머리 바꿨어', '향수 뭐가 좋아'],
    compliment: ['넌 진짜 멋있어', '네가 최고야'],
    date: ['우리 언제 만나?', '주말 비었어', '데이트하고 싶어'],
    laugh: ['ㅋㅋㅋ 웃기다', '또 웃겼어'],
    photo: ['사진 보내줄게', '같이 찍자'],
    name: ['너 이름 뭐야', '몇 살이야', '직업이 뭐야'],
    bye: ['잘 자', '이만 갈게', '내일 봐'],
    question: ['네 생각은 어때?', '어떻게 하면 좋을까', '그거 진짜야?'],
    yes: ['응 좋아', '그래', '콜'],
    no: ['아니야', '싫어'],
    fallback: ['오늘 하루 어땠어', '너 생각하고 있었어', '뭐 해?', '더 얘기해줘']
  };

  function chipsFor(cat) {
    var set = CHIPS[cat] || CHIPS.fallback;
    var out = set.slice();
    if (cat !== 'love' && Math.random() < 0.6) out.push('보고 싶었어');
    if (cat !== 'date' && Math.random() < 0.4) out.push('우리 언제 만나?');
    return out.slice(0, 4);
  }

  /* ─────────────────────────────── 화면 · 홈 ─────────────────────────────── */

  var app = $('#app');
  var screens = $('#screens');

  function go(name) {
    var list = document.querySelectorAll('.screen');
    for (var i = 0; i < list.length; i++) list[i].classList.toggle('is-active', list[i].dataset.screen === name);
  }

  function avatarOf(c) {
    if (!c) return 'art/avatar_pair.jpg';
    if (c.avatar) return c.avatar;
    return c.tone === 'seo' ? 'art/avatar_seo.jpg' : 'art/avatar_ji.jpg';
  }

  function renderHome() {
    // quick cards
    var q = $('#quick-row');
    q.innerHTML = '';
    var chars = state.chars.slice(0, 2);
    chars.forEach(function (c) {
      var b = el('button', 'qcard');
      b.dataset.room = c.id;
      var av = el('div', 'qcard__av');
      var img = el('img'); img.src = avatarOf(c); img.alt = c.name;
      av.appendChild(img); av.appendChild(el('i'));
      var heart = el('span', 'qcard__heart', '♥ ' + (c.affinity || 40));
      b.appendChild(heart);
      b.appendChild(av);
      b.appendChild(el('b', null, c.name));
      b.appendChild(el('small', null, '1:1 대화'));
      b.addEventListener('click', function () { openRoom(c.id); });
      q.appendChild(b);
    });
    var g = el('button', 'qcard qcard--group');
    g.dataset.room = GROUP;
    var gav = el('div', 'qcard__av');
    var gimg = el('img'); gimg.src = 'art/avatar_pair.jpg'; gimg.alt = '단체방';
    gav.appendChild(gimg);
    g.appendChild(gav);
    g.appendChild(el('b', null, '우리 셋'));
    g.appendChild(el('small', null, groupNames()));
    g.addEventListener('click', function () { openRoom(GROUP); });
    q.appendChild(g);

    // char list
    var list = $('#char-list');
    list.innerHTML = '';
    state.chars.forEach(function (c) {
      var row = el('div', 'charrow');
      var img = el('img', 'charrow__av'); img.src = avatarOf(c); img.alt = c.name;
      var body = el('div', 'charrow__body');
      var nm = el('div', 'charrow__name');
      nm.appendChild(document.createTextNode(c.name));
      var ch = el('span', 'chip', '♥ ' + (c.affinity || 40));
      nm.appendChild(ch);
      body.appendChild(nm);
      body.appendChild(el('div', 'charrow__tag', c.tagline || ''));
      var bar = el('div', 'bar');
      var fill = el('i'); fill.style.width = Math.max(6, Math.min(100, c.affinity || 40)) + '%';
      bar.appendChild(fill);
      body.appendChild(bar);
      var goBtn = el('button', 'charrow__go');
      goBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';
      goBtn.setAttribute('aria-label', c.name + '와 대화');
      goBtn.addEventListener('click', function (e) { e.stopPropagation(); openRoom(c.id); });
      row.appendChild(img); row.appendChild(body); row.appendChild(goBtn);
      row.addEventListener('click', function () { openRoom(c.id); });
      list.appendChild(row);
    });

    // me
    var meAv = $('#me-avatar');
    meAv.src = state.me.avatar || 'art/avatar_pair.jpg';
    $('#me-name').textContent = meName();
    $('#me-status').textContent = state.me.status || '상태 메시지를 남겨봐';

    // stats
    var msgs = 0;
    Object.keys(state.rooms).forEach(function (k) { msgs += (state.rooms[k].msgs || []).length; });
    var heartTotal = 0;
    state.chars.forEach(function (c) { heartTotal += Math.max(0, (c.affinity || 40) - 40); });
    $('#stat-msgs').textContent = msgs;
    $('#stat-heart').textContent = heartTotal;
    $('#stat-rooms').textContent = 1 + state.chars.length;

    // APK link if released
    var apk = $('#btn-get-apk');
    if (APK_READY) { apk.href = APK_URL; apk.hidden = false; } else { apk.hidden = true; }
  }

  function groupNames() {
    return state.chars.map(function (c) { return c.name; }).join(' · ');
  }

  /* ─────────────────────────────── 대화방 ─────────────────────────────── */

  var currentRoom = null;
  var replying = false;
  var timers = [];

  function isGroup() { return currentRoom === GROUP; }

  function openRoom(id) {
    currentRoom = id;
    state.room = id;
    save();
    go('chat');
    renderRoomChrome();
    renderMessages();
    renderChips('start');
    var inp = $('#input');
    inp.value = '';
    autoGrow();
    setTimeout(function () { inp.focus(); }, 260);
  }

  function renderRoomChrome() {
    var name, avatar, status;
    if (isGroup()) {
      name = '우리 셋';
      avatar = 'art/avatar_pair.jpg';
      status = '단체방 · ' + groupNames();
    } else {
      var c = charById(currentRoom);
      if (!c) return;
      name = c.name;
      avatar = avatarOf(c);
      status = '온라인 · ' + (c.mood || '다정') + ' · ♥ ' + (c.affinity || 40);
    }
    $('#chat-name').textContent = name;
    $('#chat-avatar').src = avatar;
    $('#chat-status').textContent = status;

    $('#chat-intro-img').src = isGroup() ? 'art/avatar_pair.jpg' : avatar;
    $('#chat-intro-name').textContent = isGroup() ? '우리 셋' : name;
    $('#chat-intro-text').textContent = isGroup()
      ? '지혁도 서누도 여기 있어. 셋이서 얘기해.'
      : (charById(currentRoom).tagline || '');
    var d = new Date();
    $('#chat-day').textContent = (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }

  function fmtTime(ts) {
    var d = new Date(ts);
    var h = d.getHours(), m = d.getMinutes();
    var ap = h < 12 ? '오전' : '오후';
    var hh = h % 12; if (hh === 0) hh = 12;
    return ap + ' ' + hh + ':' + (m < 10 ? '0' : '') + m;
  }

  function bubbleFor(m) {
    var mine = m.by === 'me';
    var wrap = el('div', 'msg' + (mine ? ' msg--me' : ''));
    wrap.dataset.id = m.id;
    if (!mine) {
      var c = charById(m.by);
      var av = el('img', 'msg__av');
      av.src = avatarOf(c);
      av.alt = c ? c.name : '';
      wrap.appendChild(av);
    }
    var col = el('div', 'msg__col');
    if (!mine && isGroup()) {
      var c2 = charById(m.by);
      col.appendChild(el('div', 'msg__who', c2 ? c2.name : ''));
    }
    var b = el('div', 'bubble', m.text);
    col.appendChild(b);
    col.appendChild(el('div', 'msg__time', fmtTime(m.t)));
    wrap.appendChild(col);
    return wrap;
  }

  function renderMessages() {
    var box = $('#msgs');
    box.innerHTML = '';
    var msgs = room(currentRoom).msgs;
    for (var i = 0; i < msgs.length; i++) box.appendChild(bubbleFor(msgs[i]));
    scrollBottom();
  }

  function appendMessage(m) {
    $('#msgs').appendChild(bubbleFor(m));
    scrollBottom();
  }

  function scrollBottom() {
    var body = $('#chat-body');
    requestAnimationFrame(function () { body.scrollTop = body.scrollHeight; });
  }

  function renderChips(cat) {
    var row = $('#chips');
    row.innerHTML = '';
    chipsFor(cat).forEach(function (t) {
      var b = el('button', 'chip-btn', t);
      b.addEventListener('click', function () { send(t); });
      row.appendChild(b);
    });
  }

  function autoGrow() {
    var i = $('#input');
    i.style.height = 'auto';
    i.style.height = Math.min(104, i.scrollHeight) + 'px';
  }

  function pushMsg(by, text) {
    var r = room(currentRoom);
    var m = { id: 'm' + Date.now() + Math.random().toString(36).slice(2, 6), by: by, text: text, t: Date.now() };
    r.msgs.push(m);
    if (r.msgs.length > 220) r.msgs = r.msgs.slice(-220);
    save();
    return m;
  }

  function send(raw) {
    var text = (raw || '').trim();
    if (!text) return;
    if (replying) { toast('잠깐만, 답장 쓰는 중이야'); return; }

    appendMessage(pushMsg('me', text));
    $('#input').value = '';
    autoGrow();
    buzz(8);

    var targets = isGroup() ? state.chars.slice() : [charById(currentRoom)].filter(Boolean);
    if (!targets.length) { renderHome(); return; }

    replying = true;
    $('#typing').hidden = false;
    $('#typing-avatar').src = isGroup() ? avatarOf(targets[0]) : avatarOf(targets[0]);
    scrollBottom();

    var delay = 620 + Math.random() * 420;
    var lastCat = 'fallback';

    targets.forEach(function (c, i) {
      var t = setTimeout(function () {
        var partner = isGroup() ? state.chars.filter(function (x) { return x.id !== c.id; }).map(function (x) { return x.name; })[0] : null;
        var res = replyFor(c, text, isGroup(), partner);
        lastCat = res.cat;
        appendMessage(pushMsg(c.id, res.text));
        save();
        if (i === targets.length - 1) {
          replying = false;
          $('#typing').hidden = true;
          renderChips(res.cat);
          renderRoomChrome();
          renderHome();
          buzz(12);
        } else {
          $('#typing-avatar').src = avatarOf(targets[i + 1]);
        }
      }, delay);
      timers.push(t);
      delay += 900 + Math.random() * 700;
    });
  }

  function buzz(ms) {
    var b = bridge();
    if (b && b.vibrate) { try { b.vibrate(ms); } catch (e) {} }
  }

  /* ─────────────────────────────── 카드 렌더 ─────────────────────────────── */

  var FONT = '"Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';

  function rrect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }

  function wrapLines(g, text, maxW) {
    var out = [];
    var paras = String(text).split('\n');
    paras.forEach(function (para) {
      var line = '';
      var words = para.split(' ');
      words.forEach(function (w) {
        var test = line ? line + ' ' + w : w;
        if (g.measureText(test).width <= maxW) { line = test; return; }
        if (line) { out.push(line); line = ''; }
        // 한 단어가 너무 길면 글자 단위로
        if (g.measureText(w).width > maxW) {
          var chunk = '';
          for (var i = 0; i < w.length; i++) {
            if (g.measureText(chunk + w[i]).width > maxW && chunk) { out.push(chunk); chunk = w[i]; }
            else chunk += w[i];
          }
          line = chunk;
        } else { line = w; }
      });
      out.push(line);
    });
    return out;
  }

  function coverDraw(g, img, W, H) {
    var iw = img.width, ih = img.height;
    var s = Math.max(W / iw, H / ih);
    var w = iw * s, h = ih * s;
    g.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  }

  function cardSource() {
    var id = currentRoom || state.room || state.chars[0].id;
    return id;
  }

  function buildCard() {
    var cvs = $('#card-canvas');
    var g = cvs.getContext('2d');
    var W = cvs.width, H = cvs.height;
    var id = cardSource();
    var group = id === GROUP;
    var c = group ? null : charById(id);
    if (!group && !c) { id = state.chars[0].id; c = charById(id); }

    // background
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#08080A';
    g.fillRect(0, 0, W, H);
    var bg = new Image();
    bg.onload = function () {
      coverDraw(g, bg, W, H);
      paintCard(g, W, H, group, c, id);
    };
    bg.onerror = function () { paintCard(g, W, H, group, c, id); };
    if (window.__COVER_DATA) bg.src = window.__COVER_DATA; else bg.src = 'art/cover.jpg';
  }

  function paintCard(g, W, H, group, c, id) {
    // veil + scrims: the whole photo dims so dialogue stays crisp
    g.fillStyle = 'rgba(8,8,10,.38)';
    g.fillRect(0, 0, W, H);

    var top = g.createLinearGradient(0, 0, 0, H * 0.46);
    top.addColorStop(0, 'rgba(8,8,10,.92)');
    top.addColorStop(0.42, 'rgba(8,8,10,.45)');
    top.addColorStop(1, 'rgba(8,8,10,0)');
    g.fillStyle = top; g.fillRect(0, 0, W, H * 0.46);

    var bot = g.createLinearGradient(0, H * 0.42, 0, H);
    bot.addColorStop(0, 'rgba(8,8,10,0)');
    bot.addColorStop(0.42, 'rgba(8,8,10,.55)');
    bot.addColorStop(1, 'rgba(8,8,10,.97)');
    g.fillStyle = bot; g.fillRect(0, H * 0.42, W, H * 0.58);

    // header
    g.fillStyle = '#D8C39A';
    g.font = '600 22px ' + FONT;
    g.textAlign = 'left';
    g.letterSpacing = '8px';
    g.fillText('SWEET SEONU', 68, 96);
    g.letterSpacing = '0px';
    g.fillStyle = 'rgba(243,238,231,.55)';
    g.font = '500 17px ' + FONT;
    g.fillText('COUPLE TALK · BLACK SUIT', 68, 126);

    // title
    g.shadowColor = 'rgba(0,0,0,.7)';
    g.shadowBlur = 22;
    g.fillStyle = '#F3EEE7';
    g.font = '700 54px ' + FONT;
    g.fillText(group ? '우리 셋의 대화' : c.name + withJosa(c.name) + ' 대화', 68, 214);
    g.fillStyle = 'rgba(243,238,231,.72)';
    g.font = '400 22px ' + FONT;
    var who = group ? groupNames() : (c.tagline || '');
    g.fillText(who.length > 30 ? who.slice(0, 30) + '…' : who, 68, 252);
    g.shadowBlur = 0;
    g.shadowColor = 'transparent';

    // messages live straight on the photo, no hard panel edge
    var px = 52, py = 300, pw = W - 104, ph = 720;

    var msgs = room(id).msgs.slice(-14);
    if (!msgs.length) {
      g.textAlign = 'center';
      g.fillStyle = 'rgba(243,238,231,.55)';
      g.font = '400 26px ' + FONT;
      g.fillText('아직 대화가 없어. 먼저 말을 걸어봐.', W / 2, py + ph / 2);
      g.textAlign = 'left';
    } else {
      var maxBubbleW = pw - 220;
      var sizes = [];
      msgs.forEach(function (m) {
        g.font = '400 28px ' + FONT;
        var lines = wrapLines(g, m.text, maxBubbleW - 56);
        var hh = lines.length * 40 + 34;
        var ww = 0;
        lines.forEach(function (l) { ww = Math.max(ww, g.measureText(l).width); });
        var label = (group && m.by !== 'me') ? 34 : 0;
        sizes.push({ m: m, lines: lines, h: hh, label: label, w: Math.min(maxBubbleW, ww + 56) });
      });
      // 마지막 메시지부터 위로 채워 넣기
      var total = 0, start = sizes.length;
      for (var i = sizes.length - 1; i >= 0; i--) {
        var need = sizes[i].h + sizes[i].label + 26;
        if (total + need > ph - 48) break;
        total += need; start = i;
      }
      var y = py + 26;
      for (var k = start; k < sizes.length; k++) {
        var s = sizes[k];
        var mine = s.m.by === 'me';
        var bx = mine ? (px + pw - 34 - s.w) : (px + 34);
        if (s.label) {
          var by = charById(s.m.by);
          g.fillStyle = 'rgba(243,238,231,.62)';
          g.font = '500 20px ' + FONT;
          g.textAlign = 'left';
          g.fillText(by ? by.name : '', bx + 6, y + 22);
        }
        var by2 = y + s.label;
        g.fillStyle = mine ? '#EFE9E0' : 'rgba(40,40,50,.95)';
        rrect(g, bx, by2, s.w, s.h, 22);
        g.fill();
        g.fillStyle = mine ? '#141419' : '#EDE8E1';
        g.font = '400 28px ' + FONT;
        g.textAlign = 'left';
        for (var li = 0; li < s.lines.length; li++) {
          g.fillText(s.lines[li], bx + 28, by2 + 34 + li * 40 + 14);
        }
        y = by2 + s.h + 26;
      }
    }

    // footer
    g.textAlign = 'left';
    g.fillStyle = 'rgba(243,238,231,.9)';
    g.font = '600 24px ' + FONT;
    g.fillText(group ? '지혁 · 서누 · ' + meName() : c.name + ' · ' + meName(), 68, H - 168);

    var d = new Date();
    g.fillStyle = 'rgba(243,238,231,.5)';
    g.font = '400 19px ' + FONT;
    g.fillText(d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + '  ·  sweetseoun.github.io/chat', 68, H - 132);

    g.fillStyle = 'rgba(243,238,231,.34)';
    g.font = '400 17px ' + FONT;
    g.fillText('주식회사 스위트서누 · 사업자등록번호 350-34-00458', 68, H - 92);

    // 하트 마크 — 서명 줄 오른쪽
    g.fillStyle = 'rgba(196,121,127,.9)';
    g.font = '600 22px ' + FONT;
    g.textAlign = 'right';
    g.fillText('♥', W - 70, H - 130);
    g.textAlign = 'left';
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  /** 받침에 따라 '와의' / '과의' */
  function withJosa(name) {
    var t = String(name || '');
    if (!t.length) return '와의';
    var c = t.charCodeAt(t.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return '와의';
    return ((c - 0xAC00) % 28 === 0) ? '와의' : '과의';
  }

  /* ─────────────────────────────── 공유 ─────────────────────────────── */

  function cardText() {
    var id = cardSource();
    var group = id === GROUP;
    var c = group ? null : charById(id);
    var head = group ? '우리 셋의 대화' : c.name + withJosa(c.name) + ' 대화';
    var lines = ['🖤 ' + head + ' · 스위트서누 커플톡', ''];
    room(id).msgs.slice(-10).forEach(function (m) {
      var who = m.by === 'me' ? meName() : ((charById(m.by) || {}).name || '');
      lines.push(who + ': ' + m.text);
    });
    lines.push('');
    lines.push(APP_URL);
    return lines.join('\n');
  }

  function copyText(text) {
    var b = bridge();
    if (b && b.copyText) { b.copyText(text); return; }
    legacyCopy(text);
  }

  /** 클립보드가 없는 화면(앱 미니앱 뷰)에서는 직접 고를 수 있게 보여준다. */
  var lastCopyText = '';
  function showCopySheet(text) {
    lastCopyText = text;
    var ta = $('#copy-text');
    ta.value = text;
    openSheet('sheet-copy');
    setTimeout(function () { try { ta.focus(); ta.setSelectionRange(0, ta.value.length); } catch (e) {} }, 260);
  }

  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var done = false;
    try { done = document.execCommand('copy'); } catch (e) { done = false; }
    document.body.removeChild(ta);
    if (done) { toast('복사했어'); closeSheets(); } else { showCopySheet(text); }
  }

  function shareText(title, text) {
    var b = bridge();
    if (b && b.shareText) { b.shareText(title, text); return; }
    if (navigator.share) {
      navigator.share({ title: title, text: text }).catch(function () { copyText(text); });
    } else copyText(text);
  }

  function dataUrlToFile(dataUrl, name) {
    var parts = dataUrl.split(',');
    var mime = /:(.*?);/.exec(parts[0])[1];
    var bin = atob(parts[1]);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new File([arr], name, { type: mime });
  }

  function shareCardImage(mode) {
    var cvs = $('#card-canvas');
    var name = 'sweetseonu_couple_' + Date.now() + '.png';
    var dataUrl;
    try { dataUrl = cvs.toDataURL('image/png'); } catch (e) { toast('카드를 만들지 못했어'); return; }

    var b = bridge();
    if (b && b.shareImage) {
      if (mode === 'save' && b.saveImage) b.saveImage(dataUrl, name);
      else b.shareImage(dataUrl, name, '블랙 수트 커플 대화 카드');
      toast(mode === 'save' ? '갤러리에 저장했어' : '공유 창을 열었어');
      return;
    }

    if (mode !== 'save' && navigator.canShare) {
      try {
        var file = dataUrlToFile(dataUrl, name);
        if (navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: '스위트서누 커플톡', text: '블랙 수트 커플과의 대화' })
            .catch(function () { downloadDataUrl(dataUrl, name); });
          return;
        }
      } catch (e) {}
    }
    downloadDataUrl(dataUrl, name);
    toast(mode === 'save' ? '이미지로 저장했어' : '이미지를 저장했어');
  }

  function downloadDataUrl(dataUrl, name) {
    var a = document.createElement('a');
    a.href = dataUrl;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { document.body.removeChild(a); }, 300);
  }

  /* ─────────────────────────────── 시트 열고 닫기 ─────────────────────────────── */

  var openSheetId = null;

  function openSheet(id) {
    closeSheets();
    var s = $('#' + id);
    if (!s) return;
    s.hidden = false;
    openSheetId = id;
  }

  function closeSheets() {
    document.querySelectorAll('.sheet').forEach(function (s) { s.hidden = true; });
    openSheetId = null;
  }

  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove('is-on'); }, 1700);
  }

  /* ─────────────────────────────── 프로필 편집 ─────────────────────────────── */

  function openMeEditor() {
    $('#me-edit-avatar').src = state.me.avatar || 'art/avatar_pair.jpg';
    $('#me-edit-name').value = state.me.name || '';
    $('#me-edit-status').value = state.me.status || '';
    openSheet('sheet-me');
  }

  function readPhoto(input, cb) {
    var f = input.files && input.files[0];
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () {
        var size = 360;
        var c = document.createElement('canvas');
        c.width = size; c.height = size;
        var g = c.getContext('2d');
        var s = Math.max(size / img.width, size / img.height);
        var w = img.width * s, h = img.height * s;
        g.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        cb(c.toDataURL('image/jpeg', 0.84));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(f);
    input.value = '';
  }

  /* ─────────────────────────────── 캐릭터 편집 ─────────────────────────────── */

  var editingChar = null;

  function openCharEditor(id) {
    if (id) {
      editingChar = charById(id);
      $('#char-sheet-title').textContent = editingChar.name + ' 편집';
      $('#char-edit-avatar').src = avatarOf(editingChar);
      $('#char-edit-name').value = editingChar.name;
      $('#char-edit-tagline').value = editingChar.tagline || '';
      $('#char-edit-tone').value = editingChar.tone === 'seo' ? 'seo' : 'ji';
      $('#btn-char-delete').hidden = !editingChar.added;
    } else {
      editingChar = { id: 'c' + Date.now().toString(36), name: '', tone: 'ji', tagline: '', avatar: '', affinity: 40, added: true, new: true };
      $('#char-sheet-title').textContent = '캐릭터 추가';
      $('#char-edit-avatar').src = 'art/avatar_ji.jpg';
      $('#char-edit-name').value = '';
      $('#char-edit-tagline').value = '';
      $('#char-edit-tone').value = 'ji';
      $('#btn-char-delete').hidden = true;
    }
    openSheet('sheet-char');
  }

  function saveCharEditor() {
    if (!editingChar) return;
    var name = $('#char-edit-name').value.trim();
    if (!name) { toast('이름을 적어줘'); return; }
    var tone = $('#char-edit-tone').value === 'seo' ? 'seo' : 'ji';
    editingChar.name = name.slice(0, 12);
    editingChar.tone = tone;
    editingChar.tagline = $('#char-edit-tagline').value.trim().slice(0, 50) ||
      (tone === 'seo' ? '네 하루에 제일 먼저 끼어들고 싶어.' : '말은 짧게, 챙김은 길게.');
    if (editingChar.new) {
      delete editingChar.new;
      editingChar.greet = tone === 'seo' ? '왔어?! 기다렸어 진짜.' : '어, 왔어.';
      state.chars.push(editingChar);
      room(editingChar.id);
    }
    save();
    closeSheets();
    renderHome();
    toast(name + ' 저장했어');
  }

  /* ─────────────────────────────── 이벤트 연결 ─────────────────────────────── */

  function bind() {
    // home
    $('#btn-share-app').addEventListener('click', openAppShare);
    $('#btn-share-app-2').addEventListener('click', openAppShare);
    $('#btn-info').addEventListener('click', function () { openSheet('sheet-info'); });
    $('#btn-card-home').addEventListener('click', function () {
      if (!currentRoom) currentRoom = state.room || state.chars[0].id;
      openCard();
    });
    $('#btn-edit-me').addEventListener('click', openMeEditor);
    $('#btn-add-char').addEventListener('click', function () { openCharEditor(null); });

    // chat
    $('#btn-chat-back').addEventListener('click', function () { closeSheets(); go('home'); renderHome(); });
    $('#btn-chat-card').addEventListener('click', openCard);
    $('#btn-chat-set').addEventListener('click', function () {
      if (isGroup()) { toast('단체방은 캐릭터 설정에서 바꿀 수 있어'); return; }
      openCharEditor(currentRoom);
    });

    var form = $('#composer');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      send($('#input').value);
    });
    var inp = $('#input');
    inp.addEventListener('input', autoGrow);
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        send(inp.value);
      }
    });

    // sheets
    document.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', closeSheets);
    });
    document.querySelectorAll('.sheet').forEach(function (s) {
      s.addEventListener('click', function (e) { if (e.target === s) closeSheets(); });
    });

    // card sheet
    $('#btn-card-share').addEventListener('click', function () { shareCardImage('share'); });
    $('#btn-card-save').addEventListener('click', function () { shareCardImage('save'); });
    $('#btn-card-text').addEventListener('click', function () { copyText(cardText()); toast('대화를 텍스트로 복사했어'); });

    // app sheet
    $('#btn-copy-link').addEventListener('click', function () { copyText(APP_URL); toast('링크를 복사했어'); });
    $('#btn-share-link').addEventListener('click', function () {
      shareText('스위트서누 커플톡', '🖤 블랙 수트 커플 지혁·서누와 대화하는 앱\n대화를 포토카드로 만들어 공유할 수 있어.\n' + APP_URL);
    });

    // copy sheet
    var tryBtn = $('#btn-copy-try');
    if (tryBtn) tryBtn.addEventListener('click', function () { legacyCopy(lastCopyText); });

    // me editor
    $('#me-photo').addEventListener('change', function () {
      readPhoto(this, function (url) { $('#me-edit-avatar').src = url; $('#me-edit-avatar').dataset.pending = url; });
    });
    $('#btn-me-save').addEventListener('click', function () {
      var pending = $('#me-edit-avatar').dataset.pending;
      if (pending) { state.me.avatar = pending; delete $('#me-edit-avatar').dataset.pending; }
      state.me.name = ($('#me-edit-name').value.trim() || '너').slice(0, 12);
      state.me.status = $('#me-edit-status').value.trim().slice(0, 40);
      save(); closeSheets(); renderHome(); renderRoomChrome();
      toast('프로필 저장했어');
    });

    // char editor
    $('#char-photo').addEventListener('change', function () {
      readPhoto(this, function (url) { $('#char-edit-avatar').src = url; $('#char-edit-avatar').dataset.pending = url; });
    });
    $('#btn-char-save').addEventListener('click', function () {
      if (!editingChar) return;
      var pending = $('#char-edit-avatar').dataset.pending;
      if (pending) editingChar.avatar = pending;
      saveCharEditor();
    });
    $('#btn-char-clear').addEventListener('click', function () {
      if (!editingChar) return;
      state.rooms[editingChar.id] = { msgs: [] };
      if (state.rooms[GROUP]) state.rooms[GROUP] = { msgs: [] };
      save();
      if (currentRoom === editingChar.id) renderMessages();
      toast('대화 기록을 지웠어');
    });
    $('#btn-char-delete').addEventListener('click', function () {
      if (!editingChar || !editingChar.added) return;
      state.chars = state.chars.filter(function (c) { return c.id !== editingChar.id; });
      delete state.rooms[editingChar.id];
      if (state.chars.length === 0) state.chars = JSON.parse(JSON.stringify(DEFAULT_CHARS));
      save(); closeSheets(); renderHome();
      if (currentRoom === editingChar.id) { currentRoom = null; go('home'); }
      toast('캐릭터를 지웠어');
      editingChar = null;
    });
  }

  /* ─────────────────────────────── 카드/공유 열기 ─────────────────────────────── */

  function openCard() {
    if (!currentRoom) currentRoom = state.room || state.chars[0].id;
    if (!state.rooms[currentRoom]) state.rooms[currentRoom] = { msgs: [] };
    buildCard();
    setTimeout(function () { $('#card-hint').textContent = room(currentRoom).msgs.length ? '최근 대화가 포토카드로 담겼어. 저장하거나 바로 보내.' : '아직 대화가 없어. 카드를 만들려면 먼저 말을 걸어봐.'; }, 120);
    openSheet('sheet-card');
    buzz(10);
  }

  function openAppShare() {
    openSheet('sheet-app');
  }

  /* ─────────────────────────────── 시작 ─────────────────────────────── */

  function handleBack() {
    if (openSheetId) { closeSheets(); return true; }
    var chat = document.querySelector('.screen[data-screen="chat"]');
    if (chat && chat.classList.contains('is-active')) {
      go('home'); renderHome(); return true;
    }
    return false;
  }
  window.__handleBack = handleBack;

  function boot() {
    bind();
    renderHome();
    renderRoomChrome();
    // 대화방은 열릴 때 그린다
    setTimeout(function () {
      var intro = $('#intro');
      if (intro) {
        intro.classList.add('is-gone');
        setTimeout(function () { intro.style.display = 'none'; }, 800);
      }
    }, 1500);

  }

  window.__app = {
    state: state,
    send: send,
    openRoom: openRoom,
    classify: classify,
    buildCard: buildCard,
    cardText: cardText,
    replyFor: replyFor,
    goHome: function () { go('home'); renderHome(); },
    closeSheets: closeSheets
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

})();
