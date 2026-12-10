/* ══════════════════════════════════════════════════════════════════════════
   스위트서누 · 실버 허브
   캐릭터 대화 · 포토카드 스튜디오 · 브랜드 보드
   전부 기기 안에서 동작합니다 (localStorage 이외의 저장 없음).
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var STORE_KEY = 'sws-silverhub-v1';
  var sel = function (s, r) { return (r || document).querySelector(s); };
  var selAll = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var bridge = window.AndroidBridge || null;

  /* ──────────────────────────────────────────────── 1. 데이터 ─────────── */

  var MOODS = [
    { id: 'warm', label: '다정', status: '온라인 · 다정함', tone: '네 목소리만 들어도 좀 풀려.' },
    { id: 'cool', label: '무심', status: '온라인 · 무심함', tone: '…그래. 계속 말해.' },
    { id: 'shy', label: '샤이', status: '온라인 · 부끄러움', tone: '그런 말… 아무 데서나 하지 마.' },
    { id: 'play', label: '장난', status: '온라인 · 장난기', tone: '재밌는 얼굴이네, 그건 못 참지.' },
    { id: 'worry', label: '걱정', status: '온라인 · 너 걱정', tone: '오늘 좀 무리한 거 아니야?' }
  ];

  var INTENTS = [
    ['greet', '인사'],
    ['love', '애정'],
    ['sad', '위로'],
    ['daily', '일상'],
    ['tease', '장난'],
    ['praise', '칭찬'],
    ['angry', '화남'],
    ['night', '밤·잠'],
    ['question', '질문'],
    ['default', '기본']
  ];

  /* {call} → 나를 부르는 말, {name} → 캐릭터 이름 */
  var LINES = {
    warm: {
      greet: ['왔네. 오늘 하루는 어땠어, {call}?', '어, 왔구나. 앉아. 물 마실래?', '기다렸어. 딱 3분 늦었네, {call}.'],
      love: ['나도. 말 안 해도 알 거라고 생각했는데… 그래도 들어서 좋아.', '{call}, 그 말은 하루에 한 번만 해. 아껴 써야 하니까.', '좋아해. 은발색보다 네가 더 눈에 밟혀서 탈이야.'],
      sad: ['힘들었구나. 아무 말 안 해도 돼, 여기 있어.', '다 잘해놓고 마지막에만 무너지는 사람이 제일 아파. 나한테는 다 풀어도 돼.', '울고 싶으면 울어. 대신 다 울고 나면 손 씻고 다시 오기.'],
      daily: ['뭐 해. 나는 창밖 보고 있었어. 하늘이 좀 시커멓더라.', '밥은 먹었어? …안 먹었지, 네 목소리가 그렇네.', '오늘은 조용한 하루였어. 네 얘기 들으니까 안 조용해졌지만.'],
      tease: ['봐, 또 그런 얼굴. 웃으니까 좀 낫네.', '그래그래, 네가 다 맞는 말이지. 항상.', '놀리면 눈이 커지는 거, 나 알아챘어.'],
      praise: ['…그렇게 말하면 얼굴이 뜨거워지잖아. 고맙다는 뜻이야.', '칭찬은 자주 하지 마. 나 약해져.', '그 한 마디에 하루가 바뀌네. {call}는 좀 반칙이야.'],
      angry: ['화나? 그래도 나한테 욕은 못 하지. …안 해도 돼, 그냥 말해.', '화가 난 게 아니라 서운한 거잖아. 이쪽 봐.', '한 번만 더 하면 내가 대신 화내줄게.'],
      night: ['아직 안 자? 자러 가, {call}. 내일의 너한테 미안하게 굴지 마.', '잘 자. 꿈에는 안 나올게, 그쪽이 나을 테니까.', '잠이 안 오면 나 불러. 그냥 목소리만 들려줘도 돼.'],
      question: ['글쎄. 나는 하늘이 높은 쪽이 좋아. 이유는… 네가 올려다 봐서.', '그거 궁금해? 천천히 알려줄게. 대신 오늘은 이만큼만.', '내 대답보다 네가 왜 물었는지가 더 궁금해.'],
      default: ['음… 그래.', '듣고 있어. 계속.', '네 말이 좀 오래 남네, 지금.']
    },
    cool: {
      greet: ['왔어.', '어. 앉지 그래.', '늦었네, {call}. 뭐 하다 왔어.'],
      love: ['…알았어.', '뜬금없네. …싫진 않다는 뜻이야.', '그 말, 지금 안 하면 어색해지니까 그냥 넘어갈게.'],
      sad: ['그럴 수 있어.', '울지 마. …울어도 되고.', '힘든 건 압니까. 말해봐.'],
      daily: ['그냥 있어. 뭐 하긴.', '밥? 아직. 네가 사면 먹을 텐데.', '하루 종일 아무것도 안 했어. 그게 제일 좋은 날이지.'],
      tease: ['재밌어? 나는 별로.', '그거 웃긴 짓 아닌데. …한 번만 더 해봐.', '네가 그러면 나도 모르게 웃잖아. 그게 싫은 거야.'],
      praise: ['그런 말 안 해도 돼.', '…뻔한 말.', '고마운 건 고맙다고 해야지. 뻔한 말도 한 번은 들어줄게.'],
      angry: ['그래. 맞는 말 하네.', '화 말고. 대충 알아들었어.', '언제까지 삐져 있을 거야.'],
      night: ['자.', '이제 그만해. 얼굴 핸드폰에 붙이고 있지 마.', '잘 자. 딱 그 말만.'],
      question: ['몰라. 생각해본 적 없어.', '네가 먼저 답해. 그다음에 말할게.', '어려운 질문은 다음에.'],
      default: ['…', '그래.', '아, 그렇구나.']
    },
    shy: {
      greet: ['어, 왔구나. …뭐, 들여다보지 마.', '오늘 머리 좀 망했는데. 아무 말 하지 마.', '왔네. 나 방금 네 생각… 아니, 아무것도 아니야.'],
      love: ['…갑자기 그런 말 하면. 흠.', '그, 그런 건 조용한 데서 해야지. 여기는… 여기밖에 없지만.', '나도… 아니, 안 해. 기다려 봐. 나중에.'],
      sad: ['울지 마. 나, 나도 울면 대답 못 하니까.', '이리 와. 딱 10초만.', '그런 얼굴 하지 마. 나 약해져.'],
      daily: ['그, 그냥 누워 있었어. 창문 보고.', '밥? 네가 사주면 먹을지도.', '뭐, 뭐 해. 안 궁금하면 안 말할 거야.'],
      tease: ['웃지 마! 그렇게 웃으면 나 화낼 거야.', '…들켰네.', '너, 선 넘었다. 이번엔 봐줄게.'],
      praise: ['그런 말… 큰일 나니까 하지 마.', '칭찬은 입에 발린 거라서 그런 거라도 좋다는 거 너무하잖아.', '…한 번 더 말해 줘. 아니, 하지 마.'],
      angry: ['나, 나는 안 화났어. 진짜로.', '화난 게 아니야. 그냥… 서운한 거야.', '지금 뒤돌아 있을게. 그러면 화난 거 아니야.'],
      night: ['벌써 자? 조금만… 아니, 자. 자.', '잘 자. 내가 먼저 자면 안 되니까.', '꿈에서 만나자니 그런 거 아, 아니야.'],
      question: ['그거… 대답하기 어려운데.', '급한 질문이야? 얼굴이 뜨거워서 잘 안 들어와.', '좀 있다 말해줄게.'],
      default: ['어…', '뭐든 물어봐. 아니, 한 번에 하나만.', '나 지금 표정 관리 중이야.']
    },
    play: {
      greet: ['왔네?! 안 왔으면 내가 찾아갈 뻔했는데.', '어서 와, {call}. 오늘도 나 보러 왔구나?', '또 왔어? 내가 이렇게 인기 많을 줄 몰랐는데.'],
      love: ['어라, 고백이야? 좀 더 들어보게 말해봐.', '사랑한다니. 그거 구성 좀 부탁해도 돼?', '그 말 이렇게 하면 반칙이지. 나 심장 약한데.'],
      sad: ['누가 울렸어. 이름 말해봐. …농담이야. 이리 와.', '힘든 날이면 나 예쁘게 있어야겠네, 기분 풀리라고.', '네가 슬프면 나도 표정이 굳어. 이건 손해야.'],
      daily: ['뭐 해. 나는 네 얼굴 구경 중이야, 하루 종일.', '밥 안 먹었지. 나 알아. 텅 빈 눈이 그 눈이야.', '오늘 내가 한 일? 숨 쉬기? 어려운 일 했네.'],
      tease: ['그런 말 하면 나 진짜 웃어버린다?', '한 번만 더 하면 나도 모르는 대답 할 거야.', '아하, 이거 놀리니까 재밌지? 나도 재밌어.'],
      praise: ['알아, 알아. 칭찬도 좋지만 앞에 오면 귀엽고.', '그 칭찬, 녹음해둘 걸 그랬나.', '고마운데, 자꾸 하면 버릇 생겨.'],
      angry: ['화났어? 화난 얼굴 예쁜데. …진짜 화난 거면 미안.', '삐지지 마. 내가 잘못했으면 네가 맞는 걸로 하자.', '미안미안. 이번엔 내가 세 번 웃어줄게.'],
      night: ['자?! 아직 안 된다니까. 한 마디만 더 하다가 자자.', '잘 자. 꿈에 나오면 내가 네 꿈을 통제하고 있는 거야.', '불 꺼! …켜고 자면 눈 나빠지는 거 알지.'],
      question: ['글쎄, 나는 아는 게 많다? 사실 잘 몰라.', '정답은… 이따가. 네가 맞히면 알려줄게.', '질문 진짜 어렵네. 너무 깊지 않게 해줄래?'],
      default: ['음, 뭐 더 말해봐. 재밌으니까.', '오? 그럼 어떻게 됐는데.', '나 지금 꽤 진지한 얼굴이야. 안 믿겠지만.']
    },
    worry: {
      greet: ['왔네. 안 좋은 일 있었지? 얼굴에 다 써 있어.', '와서 앉아. 물 한 잔 마시고.', '왔구나. 오늘 잠은 좀 붙였어, {call}?'],
      love: ['그래, 나도. 안 그래도 네 얘기 하다가 말았잖아.', '그 말 신중하게 한 거지? 나는 진지하게 들었어.', '사랑은… 꾸준해야 한다더라. 지금처럼 해, {call}.'],
      sad: ['말해봐. 대충 정리 안 해도 돼. 나 지금 꽤 있을 거야.', '그거 혼자 담아두면 곪아. 다 쏟아놓고 자.', '괜찮아. 괜찮아. 지금 괜찮은 거 아니어도 돼.'],
      daily: ['식은 밥 먹지 마. 데워서 먹어.', '오늘 물은 마셨어? 한 번도 안 마셨을 것 같은데.', '자기 전에 핸드폰 그만 보고. 눈에 다 보여, 피로가.'],
      tease: ['웃는 걸 보니 좀 살았네. 다행이야.', '놀리려고 한 말은 아니었는데. …뉴! 그래도 웃었지?', '너 지금 나 걱정하게 만드는 게 취미지.'],
      praise: ['그렇게 말해줘도 나는 네 손이 더 걱정돼.', '고마워. 대신 한 가지 약속해. 무리하지 않기.', '칭찬보다 소식이 좋아. 오늘은 그래도 잘했어?'],
      angry: ['화나면 나한테 말해. 아무 데다 풀지 말고.', '많이 억울했나 보네. 천천히 말해.', '그 사람이 잘못했어. 네가 참는 게 답은 아니야.'],
      night: ['자자. 내일 아침에 연락해. 꼭.', '이제 20분만 더 하고 끄자. 그럼 진짜로 자.', '잘 자, {call}. 자다 깨면 나 불러.'],
      question: ['그거 알아보고 알려줄게. 오늘은 결과보다 네 상태가 먼저야.', '걱정되는 질문이구나. 하나씩 가자.', '대답하기 전에, 밥은 먹었어?'],
      default: ['그래서, 그 다음에는.', '말해줘. 다 들을게.', '천천히, 들을 준비 됐어.']
    }
  };

  var QUOTES = [
    '은발은 조명 탓이 아니야. 그냥 원래 이래.',
    '네가 오늘 몇 번 웃었는지 나는 세고 있었어. …많지 않았어.',
    '조용한 사람이 더 오래 기억해. 나 같은 사람처럼.',
    '잘하고 있어. 말 안 해도, 말모양으로 다 보여.',
    '오늘 하루도 네 편이었어. 그거면 충분해.',
    '추운 날엔 손부터 따뜻하게 해. 하나는 내가 할게.',
    '누군가에게 그런 사람이 되는 건 어려운 일이야. 너는 그래.',
    '하루에 한 번은 창밖 봐. 나도 지금 보고 있으니까.',
    '안 좋은 날은 안 좋은 대로. 넘겨도 돼.',
    '내 머리카락은 은색인데, 네 말은 은색이 아니어도 돼.'
  ];

  var FAMILY = [
    ['서누', '메인 · 대표'], ['실버 서누', '신규 · 은발'], ['지혁', '팀 리드'],
    ['지수', '싱어'], ['혜리', '뮤직'], ['강혁', '테마'],
    ['작은 악마', '장난'], ['작은 악몽', '밤']
  ];

  var SWATCHES = [
    ['#0B0D11', 'INK', '지금'], ['#1A1E27', 'PANEL', '지금'],
    ['#CBD1DB', 'SILVER', '지금'], ['#E9A2B8', 'PINK', '지금'],
    ['#9FB3D9', 'SKY', '지금']
  ];

  var TEMPLATES = [
    { id: 'noir', label: '누아르' },
    { id: 'silver', label: '실버' },
    { id: 'rose', label: '로즈' },
    { id: 'midnight', label: '미드나잇' },
    { id: 'ivory', label: '아이보리' }
  ];

  var CALLS = [
    ['너', '너'], ['자기야', '자기야'], ['내이름', '내 이름'], ['주인님', '주인님']
  ];

  var CHIPS = [
    ['오늘 힘들었어', 'sad'], ['뭐 하고 있어?', 'daily'],
    ['보고 싶었어', 'love'], ['칭찬해 줘', 'praise']
  ];

  /* ──────────────────────────────────────────────── 2. 상태 ───────────── */

  function DEFAULT_LOOK() {
    return {
      name: '실버 서누',
      tagline: '은빛 머리카락 아래,\n조용히 너를 기다리는 캐릭터.',
      bio: '말수는 적은데, 네 이야기는 다 기억해. 오늘은 어떤 하루였어?',
      persona: '',
      tags: '#은발 #무심다정 #스위트서누',
      greeting: '',
      accent: '#E9A2B8',
      dark: 0,
      fontScale: 100
    };
  }

  function DEFAULT_PHOTOS() {
    return { avatar: '', cover: '', chatbg: '', card: '' };
  }

  var DEFAULTS = function () {
    return {
      v: 1,
      user: { name: '', call: '너' },
      mood: 'warm',
      chat: [],
      custom: {},
      photos: DEFAULT_PHOTOS(),
      look: DEFAULT_LOOK(),
      studio: {
        template: 'noir',
        title: '실버 서누',
        tag: '은빛처럼 조용한, 나의 서누',
        tags: '#스위트서누 #SILVER',
        frame: 'square',
        font: 'sans',
        bg: '',
        stickers: [],
        source: 'default'
      },
      lastCard: '',
      seenIntro: false
    };
  };

  var state = DEFAULTS();
  var turn = {};

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return;
      var base = DEFAULTS();
      var l = (d.look && typeof d.look === 'object') ? d.look : {};
      var ph = (d.photos && typeof d.photos === 'object') ? d.photos : {};
      var b = base.look;
      state = {
        v: 1,
        user: { name: (d.user && d.user.name) || '', call: (d.user && d.user.call) || '너' },
        mood: LINES[d.mood] ? d.mood : 'warm',
        chat: Array.isArray(d.chat) ? d.chat.slice(-140) : [],
        custom: (d.custom && typeof d.custom === 'object') ? d.custom : {},
        photos: {
          avatar: typeof ph.avatar === 'string' ? ph.avatar : '',
          cover: typeof ph.cover === 'string' ? ph.cover : '',
          chatbg: typeof ph.chatbg === 'string' ? ph.chatbg : '',
          card: typeof ph.card === 'string' ? ph.card : ''
        },
        look: {
          name: (typeof l.name === 'string' && l.name) ? l.name.slice(0, 14) : b.name,
          tagline: (typeof l.tagline === 'string' && l.tagline) ? l.tagline.slice(0, 90) : b.tagline,
          bio: (typeof l.bio === 'string' && l.bio) ? l.bio.slice(0, 160) : b.bio,
          persona: typeof l.persona === 'string' ? l.persona.slice(0, 160) : '',
          tags: typeof l.tags === 'string' ? l.tags.slice(0, 60) : b.tags,
          greeting: typeof l.greeting === 'string' ? l.greeting.slice(0, 60) : '',
          accent: isHex(l.accent) ? l.accent.toLowerCase() : b.accent,
          dark: clamp(l.dark == null ? 0 : l.dark, 0, 60),
          fontScale: clamp(l.fontScale == null ? 100 : l.fontScale, 85, 125)
        },
        studio: Object.assign(base.studio, d.studio || {}),
        lastCard: typeof d.lastCard === 'string' ? d.lastCard : '',
        seenIntro: !!d.seenIntro
      };
      if (!Array.isArray(state.studio.stickers)) state.studio.stickers = [];
      if (!/^(sans|serif|mono)$/.test(state.studio.font || '')) state.studio.font = 'sans';
      if (!isHex(state.studio.bg)) state.studio.bg = '';
      if (!TEMPLATES.some(function (t) { return t.id === state.studio.template; })) {
        state.studio.template = 'noir';
      }
    } catch (e) { /* 손상된 저장값은 버린다 */ }
  }

  function save() {
    try {
      var d = {
        v: 1, user: state.user, mood: state.mood,
        chat: state.chat.slice(-140), custom: state.custom,
        studio: state.studio,
        photos: state.photos,
        look: state.look,
        /* 카드 PNG(1~2MB)는 저장소를 넘칠 수 있어 아주 작을 때만 남긴다 */
        lastCard: (state.lastCard && state.lastCard.length < 300000) ? state.lastCard : '',
        seenIntro: state.seenIntro
      };
      localStorage.setItem(STORE_KEY, JSON.stringify(d));
    } catch (e) {
      /* 사진이 많아 저장 공간을 넘기면 포토카드 사진·최근 카드를 비우고 다시 */
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify({
          v: 1, user: state.user, mood: state.mood, custom: state.custom,
          chat: state.chat.slice(-40),
          studio: state.studio, look: state.look, seenIntro: state.seenIntro,
          photos: { avatar: state.photos.avatar, cover: state.photos.cover, chatbg: state.photos.chatbg, card: '' },
          lastCard: ''
        }));
      } catch (e2) { /* 저장 공간이 없어도 앱은 계속 돈다 */ }
    }
  }

  /* ──────────────────────────────────────────────── 3. 작은 도구 ──────── */

  function moodOf(id) {
    for (var i = 0; i < MOODS.length; i++) if (MOODS[i].id === id) return MOODS[i];
    return MOODS[0];
  }

  function callLabel() {
    var c = state.user.call;
    if (c === '내이름') return state.user.name || '너';
    return c || '너';
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function clock(ts) {
    var d = new Date(ts);
    var h = d.getHours(), m = pad2(d.getMinutes());
    var ampm = h < 12 ? '오전' : '오후';
    var hh = h % 12; if (hh === 0) hh = 12;
    return ampm + ' ' + hh + ':' + m;
  }

  function todayLabel() {
    var d = new Date();
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + ' ' +
      ['일', '월', '화', '수', '목', '금', '토'][d.getDay()] + '요일';
  }

  var toastTimer = null;
  function toast(msg) {
    var t = sel('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 1900);
    if (bridge && bridge.toast) { /* 네이티브 토스트는 화면 밖에서도 보이게 */ }
  }

  function haptic(ms) {
    if (bridge && bridge.vibrate) bridge.vibrate(ms || 12);
  }

  function copy(text, label) {
    if (bridge && bridge.copyText) { bridge.copyText(text); return; }
    var done = function () { toast(label || '복사했어요'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else { fallbackCopy(text); done(); }
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) {}
  }

  /* ──────────────────────────────────────────────── 4. 화면 전환 ──────── */

  var current = 'home';

  function go(name) {
    if (!sel('#screen-' + name)) return;
    current = name;
    selAll('.screen').forEach(function (s) {
      s.classList.toggle('is-active', s.dataset.screen === name);
    });
    selAll('#tabbar button').forEach(function (b) {
      b.classList.toggle('is-on', b.dataset.go === name);
    });
    if (name === 'chat') {
      setTimeout(scrollChat, 30);
    }
    if (name === 'studio') {
      requestAnimationFrame(function () { drawCard(false); });
    }
  }

  function openSheet(id) {
    closeSheets();
    var s = sel('#' + id);
    if (!s) return;
    s.classList.add('is-on');
    s.setAttribute('aria-hidden', 'false');
    sel('#backdrop').classList.add('is-on');
  }

  function closeSheets() {
    selAll('.sheet').forEach(function (s) {
      s.classList.remove('is-on');
      s.setAttribute('aria-hidden', 'true');
    });
    var b = sel('#backdrop');
    if (b) b.classList.remove('is-on');
  }

  function anySheetOpen() {
    return selAll('.sheet').some(function (s) { return s.classList.contains('is-on'); });
  }

  /* ──────────────────────────────────────────────── 5. 인트로 ─────────── */

  function startIntro() {
    var intro = sel('#intro');
    if (!intro) return;
    if (state.seenIntro) { intro.classList.add('is-gone'); return; }
    setTimeout(function () {
      intro.classList.add('is-gone');
      state.seenIntro = true;
      save();
    }, 1500);
  }

  /* ──────────────────────────────────────────────── 6. 대화 엔진 ──────── */

  function detectIntent(text) {
    var t = (text || '').toLowerCase();
    if (/(안녕|하이|반가|왔어|헬로|hi|hello)/.test(t)) return 'greet';
    if (/(잘 ?자|잘게|자야|자러|굿나잇|졸려|잠와|새벽|밤이야)/.test(t)) return 'night';
    if (/(힘들|우울|슬퍼|속상|지쳐|피곤|외로|불안|무너|눈물)/.test(t)) return 'sad';
    if (/(짜증|화나|열받|싫어|미워|빡쳐)/.test(t)) return 'angry';
    if (/(사랑|좋아해|보고 ?싶|그리워|안아|뽀뽀|키스)/.test(t)) return 'love';
    if (/(예뻐|예쁘|이쁘|멋져|귀여|최고|잘했|대단|멋있)/.test(t)) return 'praise';
    if (/(뭐 ?해|뭐 ?먹|밥|점심|저녁|오늘|하루|일했|출근|퇴근|공부)/.test(t)) return 'daily';
    if (/(웃겨|장난|바보|놀려|ㅋㅋ|ㅎㅎ|개웃)/.test(t)) return 'tease';
    if (/\?$/.test(t) || /(뭐야|왜|어때|어디|언제|누구|어떻게|맞아|알아)/.test(t)) return 'question';
    return 'default';
  }

  function pick(list) {
    if (!list || !list.length) return null;
    var k = Math.floor(Math.random() * list.length);
    return list[k];
  }

  function fill(line) {
    return String(line)
      .replace(/\{call\}/g, callLabel())
      .replace(/\{name\}/g, state.look.name || '실버 서누');
  }

  function replyFor(text) {
    var intent = detectIntent(text);
    var custom = state.custom[intent];
    var bank = (custom && custom.length) ? custom : (LINES[state.mood][intent] || LINES[state.mood].default);
    turn[intent] = (turn[intent] || 0) + 1;
    var line = bank[(turn[intent] - 1) % bank.length];
    // 같은 대사가 연달아 나오면 한 칸 옆으로
    if (state.lastLine === line && bank.length > 1) line = bank[turn[intent] % bank.length];
    state.lastLine = line;
    return { intent: intent, text: fill(line) };
  }

  function addMsg(who, text, ts) {
    var m = {
      id: 'm' + (Date.now().toString(36)) + Math.random().toString(36).slice(2, 6),
      who: who, text: text, ts: ts || Date.now()
    };
    state.chat.push(m);
    if (state.chat.length > 140) state.chat = state.chat.slice(-140);
    return m;
  }

  function bubbleEl(m) {
    var wrap = document.createElement('div');
    wrap.className = 'msg msg--' + (m.who === 'me' ? 'me' : 'her');
    wrap.dataset.id = m.id;
    if (m.who !== 'me') {
      var av = document.createElement('img');
      av.className = 'msg__av';
      av.src = avatarSmall();
      av.alt = '';
      wrap.appendChild(av);
    }
    var b = document.createElement('div');
    b.className = 'bubble';
    b.textContent = m.text;
    wrap.appendChild(b);
    var t = document.createElement('span');
    t.className = 'msg__time';
    t.textContent = clock(m.ts);
    wrap.appendChild(t);
    return wrap;
  }

  function renderChat() {
    var box = sel('#msgs');
    if (!box) return;
    box.innerHTML = '';
    var lastMood = '';
    state.chat.forEach(function (m) {
      box.appendChild(bubbleEl(m));
      lastMood = m.mood || lastMood;
    });
    scrollChat();
  }

  function scrollChat() {
    var body = sel('#chat-body');
    if (body) body.scrollTop = body.scrollHeight + 400;
  }

  function sendMessage(raw, instant) {
    var text = (raw == null ? (sel('#input') ? sel('#input').value : '') : raw).trim();
    if (!text) return null;
    var me = addMsg('me', text);
    var box = sel('#msgs');
    if (box) box.appendChild(bubbleEl(me));
    if (sel('#input')) { sel('#input').value = ''; autoGrow(); syncSend(); }
    save();
    scrollChat();
    haptic(10);

    var mood = state.mood;
    var reply = replyFor(text);
    var typing = sel('#typing');
    if (typing) typing.hidden = false;
    scrollChat();

    var deliver = function () {
      if (typing) typing.hidden = true;
      var her = addMsg('her', reply.text);
      her.mood = mood;
      if (box) box.appendChild(bubbleEl(her));
      save();
      scrollChat();
      if (bridge && bridge.vibrate) bridge.vibrate(8);
    };

    if (instant) { deliver(); return reply; }
    setTimeout(deliver, 620 + Math.min(900, reply.text.length * 16));
    return reply;
  }

  function autoGrow() {
    var t = sel('#input');
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = Math.min(112, Math.max(42, t.scrollHeight)) + 'px';
  }

  function syncSend() {
    var t = sel('#input'), b = sel('#btn-send');
    if (t && b) b.disabled = !t.value.trim();
  }

  /* ── 대화 설정 ────────────────────────────────────────────────────── */

  function renderSettings() {
    var nameEl = sel('#set-user-name');
    if (nameEl && nameEl.value !== (state.user.name || '')) nameEl.value = state.user.name || '';

    renderCalls();

    var moods = sel('#set-mood');
    if (moods) {
      moods.innerHTML = '';
      MOODS.forEach(function (m) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = m.label;
        b.dataset.mood = m.id;
        b.classList.toggle('is-on', state.mood === m.id);
        b.addEventListener('click', function () {
          state.mood = m.id;
          save();
          renderSettings();
          renderStatus();
          renderChatIntroLine();
          toast('서누의 기분 · ' + m.label);
        });
        moods.appendChild(b);
      });
    }
  }

  function renderCalls() {
    var calls = sel('#set-call');
    if (!calls) return;
    calls.innerHTML = '';
    CALLS.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = c[1] === '내 이름' && state.user.name ? '내 이름 · ' + state.user.name : c[1];
      b.dataset.call = c[0];
      b.classList.toggle('is-on', state.user.call === c[0]);
      b.addEventListener('click', function () {
        state.user.call = c[0];
        save();
        renderCalls();
        renderIntroText();
        haptic(8);
      });
      calls.appendChild(b);
    });
  }

  function renderStatus() {
    var m = moodOf(state.mood);
    var el = sel('#chat-status');
    if (el) el.textContent = m.status;
    var qm = sel('#quote-mood');
    if (qm) qm.textContent = m.label;
  }

  function renderIntroText() {
    var el = sel('#chat-intro-text');
    if (!el) return;
    el.textContent = fill(pick(LINES[state.mood].greet) || moodOf(state.mood).tone);
  }

  function renderChatIntroLine() {
    var el = sel('#chat-intro-text');
    if (el) el.textContent = state.look.greeting ? fill(state.look.greeting) : fill(moodOf(state.mood).tone);
    var day = sel('#chat-day');
    if (day) day.textContent = todayLabel();
  }

  /* ── 대사 커스텀 ──────────────────────────────────────────────────── */

  function openLines() {
    var body = sel('#lines-body');
    if (!body) return;
    body.innerHTML = '';
    INTENTS.forEach(function (it) {
      var wrap = document.createElement('div');
      wrap.className = 'line-editor';
      var head = document.createElement('header');
      var b = document.createElement('b');
      b.textContent = it[1];
      var s = document.createElement('small');
      s.textContent = '한 줄에 하나씩';
      head.appendChild(b); head.appendChild(s);
      wrap.appendChild(head);

      var ta = document.createElement('textarea');
      ta.dataset.intent = it[0];
      ta.placeholder = '비우면 기본 대사로 돌아가요';
      ta.value = (state.custom[it[0]] || []).join('\n');
      ta.addEventListener('input', function () {
        var lines = ta.value.split('\n').map(function (x) { return x.trim(); })
          .filter(function (x) { return x.length > 0; }).slice(0, 6);
        if (lines.length) state.custom[it[0]] = lines;
        else delete state.custom[it[0]];
        save();
      });
      wrap.appendChild(ta);
      body.appendChild(wrap);
    });
    var reset = document.createElement('button');
    reset.className = 'btn btn--ghost btn--wide';
    reset.textContent = '모든 대사 기본값으로';
    reset.style.marginTop = '4px';
    reset.addEventListener('click', function () {
      state.custom = {};
      save();
      openLines();
      toast('기본 대사로 돌아왔어요');
    });
    body.appendChild(reset);
    openSheet('sheet-lines');
  }

  /* ──────────────────────────────────────────────── 6.5 꾸미기 ───────── */

  var PHOTO_SLOTS = [
    ['avatar', '프로필'], ['cover', '홈 커버'], ['chatbg', '대화 배경'], ['card', '포토카드']
  ];
  var PHOTO_LABEL = { avatar: '프로필', cover: '홈 커버', chatbg: '대화 배경', card: '포토카드' };
  var PHOTO_BASE = { avatar: 'art/avatar.jpg', cover: 'art/hero.jpg', chatbg: 'art/chat_bg.jpg', card: 'art/portrait.jpg' };
  var ACCENTS = ['#E9A2B8', '#9FB3D9', '#CBD1DB', '#9BCFB4', '#E6C77A', '#C9A0DC', '#EF8F7A', '#7FC8CF'];
  var STICKERS = ['♥', '★', '☾', '✿', '✦', '♪'];

  var photoImgs = {};
  var pickSlot = null;

  function clamp(n, lo, hi) {
    n = Number(n);
    if (!isFinite(n)) return lo;
    return Math.max(lo, Math.min(hi, n));
  }

  function isHex(v) { return /^#[0-9a-f]{6}$/i.test(String(v || '')); }

  function shade(hex, f) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return hex || '#000000';
    var v = parseInt(m[1], 16);
    var r = clamp(Math.round(((v >> 16) & 255) * f), 0, 255);
    var g = clamp(Math.round(((v >> 8) & 255) * f), 0, 255);
    var b = clamp(Math.round((v & 255) * f), 0, 255);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function hexToRgb(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return '233,162,184';
    var v = parseInt(m[1], 16);
    return ((v >> 16) & 255) + ',' + ((v >> 8) & 255) + ',' + (v & 255);
  }

  /** 색을 흰색 쪽으로 섞는다 (테마 색 밝은 쪽) */
  function lighten(hex, amt) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return hex || '#ffffff';
    var v = parseInt(m[1], 16);
    var a = clamp(amt, 0, 1);
    var r = Math.round(((v >> 16) & 255) + (255 - ((v >> 16) & 255)) * a);
    var g = Math.round(((v >> 8) & 255) + (255 - ((v >> 8) & 255)) * a);
    var b = Math.round((v & 255) + (255 - (v & 255)) * a);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function setText(q, text) {
    var el = sel(q);
    if (el) el.textContent = text == null ? '' : String(text);
  }

  function avatarSmall() { return state.photos.avatar || 'art/avatar_sm.jpg'; }
  function avatarLarge() { return state.photos.avatar || 'art/avatar.jpg'; }

  function applyLook() {
    var L = state.look;
    var root = document.documentElement;
    root.style.setProperty('--pink', L.accent);
    root.style.setProperty('--pink-rgb', hexToRgb(L.accent));
    root.style.setProperty('--pink-hi', lighten(L.accent, 0.34));
    root.style.setProperty('--pink-deep', shade(L.accent, 0.78));
    root.style.setProperty('--ui-scale', (L.fontScale / 100).toFixed(2));
    var appEl = sel('#app');
    if (appEl) appEl.classList.toggle('is-scaled', Math.round(L.fontScale) !== 100);
    var dim = sel('#dim');
    if (dim) dim.style.opacity = (L.dark / 100).toFixed(2);
    setText('#intro-name', L.name);
    setText('#hero-title', L.name);
    setText('#hero-sub', L.tagline);
    setText('#profile-name', L.name);
    setText('#profile-desc', L.persona ? L.bio + '\n' + L.persona : L.bio);
    setText('#chat-name', L.name);
    setText('#chat-intro-name', L.name);
    setText('#quote-name', L.name);
    renderTags();
  }

  function renderTags() {
    var box = sel('#profile-tags');
    if (!box) return;
    box.innerHTML = '';
    String(state.look.tags || '').split(/\s+/).filter(function (t) { return t.length; }).slice(0, 6)
      .forEach(function (t) {
        var s = document.createElement('span');
        s.textContent = t.charAt(0) === '#' ? t : '#' + t;
        box.appendChild(s);
      });
  }

  function applyPhotos() {
    var p = state.photos;
    selAll('.profile__avatar, .info__avatar, .chat-intro img').forEach(function (im) { im.src = avatarLarge(); });
    selAll('.chat-top__avatar, .typing img, .brandcard__top img').forEach(function (im) { im.src = avatarSmall(); });
    var hero = sel('.hero__img');
    if (hero) hero.src = p.cover || 'art/hero.jpg';
    var body = sel('#chat-body');
    if (body) {
      body.style.backgroundImage = p.chatbg
        ? 'linear-gradient(180deg, rgba(11,13,17,.62) 0%, rgba(11,13,17,.86) 55%, rgba(11,13,17,.94) 100%), url("' + p.chatbg + '")'
        : '';
    }
    selAll('#msgs .msg__av').forEach(function (im) { im.src = avatarSmall(); });
  }

  function loadPhotoImages() {
    PHOTO_SLOTS.forEach(function (s) {
      var slot = s[0];
      if (!state.photos[slot]) { photoImgs[slot] = null; return; }
      var im = new Image();
      im.onload = function () {
        photoImgs[slot] = im;
        if (slot === 'card') { photoImg = im; usingPhoto = true; drawCard(); }
      };
      im.src = state.photos[slot];
    });
  }

  /** 고른 사진을 저장용 데이터 URL로 줄인다 (앱 안에서만 쓰고 어디로도 보내지 않는다) */
  function shrinkDataUrl(src, maxSide, quality, done) {
    if (!src) { done(''); return; }
    var settled = false;
    var finish = function (out) {
      if (settled) return;
      settled = true;
      done(out);
    };
    /* 디코딩이 안 되는 기기에서는 원본을 그대로 쓴다 */
    var guard = setTimeout(function () { finish(src); }, 900);
    var im = new Image();
    im.onload = function () {
      clearTimeout(guard);
      try {
        var w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
        if (!w || !h) { finish(src); return; }
        var s = Math.min(1, maxSide / Math.max(w, h));
        var cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(w * s));
        cv.height = Math.max(1, Math.round(h * s));
        var cx = cv.getContext('2d');
        cx.fillStyle = '#0B0D11';
        cx.fillRect(0, 0, cv.width, cv.height);
        cx.drawImage(im, 0, 0, cv.width, cv.height);
        finish(cv.toDataURL('image/jpeg', quality || 0.86));
      } catch (e) { finish(src); }
    };
    im.onerror = function () { clearTimeout(guard); finish(src); };
    im.src = src;
  }

  function applyPickedPhoto(slot, dataUrl) {
    if (!PHOTO_LABEL[slot] || !dataUrl) return false;
    shrinkDataUrl(dataUrl, slot === 'avatar' ? 640 : 1400, 0.86, function (out) {
      if (!out) {
        /* 줄이지 못해도 원본이 데이터 URL이면 그대로 쓴다 */
        if (String(dataUrl).indexOf('data:image/') === 0) out = dataUrl;
        else { toast('사진을 읽지 못했어요'); return; }
      }
      state.photos[slot] = out;
      save();
      if (slot === 'card') { usingPhoto = true; state.studio.source = 'photo'; }
      applyPhotos();
      renderPhotoGrid();
      toast(PHOTO_LABEL[slot] + ' 사진을 바꿨어요');
      var im = new Image();
      im.onload = function () {
        photoImgs[slot] = im;
        if (slot === 'card') { photoImg = im; usingPhoto = true; }
        drawCard();
      };
      im.src = out;
      drawCard();
    });
    return true;
  }

  function clearPhoto(slot) {
    if (!PHOTO_LABEL[slot]) return;
    state.photos[slot] = '';
    photoImgs[slot] = null;
    if (slot === 'card') { photoImg = null; usingPhoto = false; state.studio.source = 'default'; }
    save();
    applyPhotos();
    drawCard();
    renderPhotoGrid();
    toast(PHOTO_LABEL[slot] + ' 사진을 기본으로 돌렸어요');
  }

  /** 갤러리 선택: 앱에서는 네이티브 pickImage, 브라우저에서는 파일 입력 */
  function pickPhoto(slot) {
    if (!PHOTO_LABEL[slot]) return;
    pickSlot = slot;
    if (bridge && bridge.pickImage) { bridge.pickImage(slot); return; }
    var inp = sel('#file-photo');
    if (inp) { inp.value = ''; inp.click(); }
  }

  function renderPhotoGrid() {
    var box = sel('#photo-grid');
    if (!box) return;
    box.innerHTML = '';
    PHOTO_SLOTS.forEach(function (s) {
      var slot = s[0];
      var tile = document.createElement('div');
      tile.className = 'ptile';
      tile.dataset.slot = slot;
      var ph = document.createElement('div');
      ph.className = 'ptile__ph';
      ph.style.backgroundImage = 'url("' + (state.photos[slot] || PHOTO_BASE[slot]) + '")';
      var lab = document.createElement('span');
      lab.textContent = s[1];
      ph.appendChild(lab);
      var btns = document.createElement('div');
      btns.className = 'ptile__btns';
      var b1 = document.createElement('button');
      b1.type = 'button'; b1.textContent = '갤러리'; b1.dataset.photo = slot;
      var b2 = document.createElement('button');
      b2.type = 'button'; b2.textContent = '기본'; b2.dataset.resetPhoto = slot;
      btns.appendChild(b1);
      btns.appendChild(b2);
      tile.appendChild(ph);
      tile.appendChild(btns);
      box.appendChild(tile);
    });
  }

  function renderCallChips() {
    var box = sel('#look-call');
    if (!box) return;
    box.innerHTML = '';
    CALLS.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = c[1] === '내 이름' && state.user.name ? '내 이름 · ' + state.user.name : c[1];
      b.dataset.call = c[0];
      b.classList.toggle('is-on', state.user.call === c[0]);
      b.addEventListener('click', function () {
        state.user.call = c[0];
        var ci = sel('#look-call-custom');
        if (ci) ci.value = '';
        save();
        renderCallChips();
        renderCalls();
        renderChatIntroLine();
        haptic(8);
      });
      box.appendChild(b);
    });
  }

  function setAccent(hex) {
    if (!isHex(hex)) return;
    state.look.accent = hex.toLowerCase();
    save();
    applyLook();
    renderCustom();
  }

  function renderCustom() {
    var L = state.look;
    if (sel('#look-name')) sel('#look-name').value = L.name;
    if (sel('#look-tagline')) sel('#look-tagline').value = L.tagline;
    if (sel('#look-persona')) sel('#look-persona').value = L.persona;
    if (sel('#look-greeting')) sel('#look-greeting').value = L.greeting;
    if (sel('#look-tags')) sel('#look-tags').value = L.tags;
    if (sel('#look-call-custom')) {
      var preset = CALLS.some(function (c) { return c[0] === state.user.call; });
      sel('#look-call-custom').value = preset ? '' : state.user.call;
    }

    renderCallChips();

    var moods = sel('#look-mood');
    if (moods) {
      moods.innerHTML = '';
      MOODS.forEach(function (m) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = m.label;
        b.dataset.mood = m.id;
        b.classList.toggle('is-on', state.mood === m.id);
        b.addEventListener('click', function () {
          state.mood = m.id;
          save();
          renderCustom();
          renderSettings();
          renderStatus();
          renderChatIntroLine();
          toast('기본 말투 · ' + m.label);
        });
        moods.appendChild(b);
      });
    }

    var acc = sel('#look-accent');
    if (acc) {
      acc.innerHTML = '';
      ACCENTS.forEach(function (c) {
        var b = document.createElement('button');
        b.type = 'button';
        b.style.background = c;
        b.dataset.accent = c;
        b.setAttribute('aria-label', c);
        b.classList.toggle('is-on', L.accent.toLowerCase() === c.toLowerCase());
        b.addEventListener('click', function () { setAccent(c); haptic(8); });
        acc.appendChild(b);
      });
    }
    if (sel('#look-accent-pick')) sel('#look-accent-pick').value = L.accent;
    if (sel('#look-dark')) sel('#look-dark').value = String(L.dark);
    if (sel('#look-font')) sel('#look-font').value = String(L.fontScale);
    if (sel('#look-dark-val')) sel('#look-dark-val').textContent = L.dark + '%';
    if (sel('#look-font-val')) sel('#look-font-val').textContent = L.fontScale + '%';

    renderPhotoGrid();
  }

  function openCustom() {
    renderCustom();
    openSheet('sheet-custom');
  }

  function resetLook() {
    var oldName = state.look.name;
    state.look = DEFAULT_LOOK();
    state.photos = DEFAULT_PHOTOS();
    state.user.call = '너';
    if (!state.studio.title || state.studio.title === oldName) state.studio.title = state.look.name;
    photoImgs = {};
    photoImg = null;
    usingPhoto = false;
    state.studio.source = 'default';
    save();
    applyLook();
    applyPhotos();
    renderCustom();
    renderStudio();
    renderCalls();
    renderChatIntroLine();
    renderQuote();
    drawCard();
    toast('꾸미기 설정을 기본값으로 돌렸어요');
  }

  /* ──────────────────────────────────────────────── 7. 카드 렌더러 ────── */

  var INK = '#0B0D11', INK2 = '#0F1217', PANEL = '#14171E';
  var SILVER = '#CBD1DB', SILVER_HI = '#EEF1F6', PINK = '#E9A2B8';
  var MUTE = '#8B93A3';

  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function coverRect(img, x, y, w, h) {
    var iw = img.width || img.naturalWidth || 1;
    var ih = img.height || img.naturalHeight || 1;
    var s = Math.max(w / iw, h / ih);
    var dw = iw * s, dh = ih * s;
    return { dx: x + (w - dw) / 2, dy: y + (h - dh) / 2, dw: dw, dh: dh };
  }

  function drawPortrait(ctx, img, box, shape, opt) {
    opt = opt || {};
    if (!img) {
      ctx.save();
      ctx.fillStyle = opts(opt.fill, '#20242E');
      roundRect(ctx, box.x, box.y, box.w, box.h, shape === 'circle' ? box.w / 2 : (opt.radius || 24));
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.save();
    if (shape === 'circle') {
      ctx.beginPath();
      ctx.arc(box.x + box.w / 2, box.y + box.h / 2, Math.min(box.w, box.h) / 2, 0, Math.PI * 2);
      ctx.closePath();
    } else {
      roundRect(ctx, box.x, box.y, box.w, box.h, opt.radius == null ? 24 : opt.radius);
    }
    ctx.clip();
    var c = coverRect(img, box.x, box.y, box.w, box.h);
    if (opt.zoom) {
      var z = opt.zoom;
      c.dx -= (c.dw * z - c.dw) / 2;
      c.dy -= (c.dh * z - c.dh) / 2;
      c.dw *= z; c.dh *= z;
    }
    ctx.drawImage(img, c.dx, c.dy, c.dw, c.dh);
    ctx.restore();

    if (opt.ring) {
      ctx.save();
      ctx.strokeStyle = opt.ringColor || 'rgba(203,209,219,.55)';
      ctx.lineWidth = opt.ringWidth || 3;
      if (shape === 'circle') {
        ctx.beginPath();
        ctx.arc(box.x + box.w / 2, box.y + box.h / 2, Math.min(box.w, box.h) / 2 - ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        roundRect(ctx, box.x + 1.5, box.y + 1.5, box.w - 3, box.h - 3, opt.radius == null ? 24 : opt.radius);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function opts(v, d) { return v == null ? d : v; }

  var CARD_FONT = 'sans';
  var FONT_STACK = {
    sans: '-apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif',
    serif: '"Noto Serif KR", "Nanum Myeongjo", "Noto Serif CJK KR", serif',
    mono: 'monospace'
  };

  function font(size, weight) {
    return (weight || 500) + ' ' + size + 'px ' + (FONT_STACK[CARD_FONT] || FONT_STACK.sans);
  }

  function fitFont(ctx, text, maxW, base, weight, min) {
    var size = base;
    min = min || 16;
    while (size > min) {
      ctx.font = font(size, weight);
      if (ctx.measureText(text).width <= maxW) break;
      size -= 2;
    }
    return size;
  }

  function tracked(ctx, text, x, y, spacing, align) {
    var chars = String(text).split('');
    var total = 0, i;
    for (i = 0; i < chars.length; i++) total += ctx.measureText(chars[i]).width + spacing;
    total -= spacing;
    var cx = align === 'center' ? x - total / 2 : (align === 'right' ? x - total : x);
    for (i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cx, y);
      cx += ctx.measureText(chars[i]).width + spacing;
    }
    return total;
  }

  function grain(ctx, w, h, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    for (var i = 0; i < 240; i++) {
      var x = Math.random() * w, y = Math.random() * h;
      ctx.fillStyle = i % 2 ? '#FFFFFF' : '#000000';
      ctx.fillRect(x, y, 1.4, 1.4);
    }
    ctx.restore();
  }

  function brandMark(ctx, x, y, color, align) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.font = font(17, 600);
    ctx.textBaseline = 'alphabetic';
    tracked(ctx, 'SWEET SEONU', x, y, 5.2, align || 'left');
    ctx.restore();
  }

  /**
   * 카드 한 장 그리기.
   * spec = { template, title, tag, tags, frame('circle'|'square'), img, font, bg, stickers }
   */
  function drawCardArt(ctx, W, H, spec) {
    var tpl = spec.template || 'noir';
    var img = spec.img || null;
    var title = spec.title || '실버 서누';
    var tag = spec.tag || '';
    var tags = spec.tags || '';
    var frame = spec.frame === 'circle' ? 'circle' : 'square';
    var bgCustom = isHex(spec.bg) ? spec.bg : '';
    CARD_FONT = FONT_STACK[spec.font] ? spec.font : 'sans';

    ctx.clearRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic';

    if (tpl === 'silver' || tpl === 'ivory') {
      /* ── 밝은 계열 ─────────────────────────────────────────────── */
      var light = tpl === 'silver'
        ? (bgCustom ? [bgCustom, shade(bgCustom, 0.86)] : ['#EDEFF3', '#D6DAE2'])
        : (bgCustom ? [bgCustom, shade(bgCustom, 0.86)] : ['#F7F3EB', '#E3DACB']);
      var g1 = ctx.createLinearGradient(0, 0, W, H);
      g1.addColorStop(0, light[0]);
      g1.addColorStop(1, light[1]);
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, W, H);
      grain(ctx, W, H, 0.05);

      if (tpl === 'silver') {
        var box = frame === 'circle'
          ? { x: (W - 780) / 2, y: 150, w: 780, h: 780 }
          : { x: 76, y: 116, w: W - 152, h: 830 };
        ctx.save();
        ctx.shadowColor = 'rgba(40,48,62,.22)';
        ctx.shadowBlur = 46;
        ctx.shadowOffsetY = 16;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(box.x - 18, box.y - 18, box.w + 36, box.h + 36);
        ctx.restore();
        drawPortrait(ctx, img, box, frame, { radius: 18 });
        ctx.save();
        ctx.fillStyle = 'rgba(20,23,30,.55)';
        ctx.font = font(16, 600);
        tracked(ctx, 'SILVER EDITION', W / 2, 74, 6, 'center');
        ctx.restore();
      } else {
        /* ivory: 폴라로이드 */
        var pw = 840, ph = 1010, px = (W - pw) / 2, py = 112;
        ctx.save();
        ctx.shadowColor = 'rgba(60,50,36,.25)';
        ctx.shadowBlur = 40;
        ctx.shadowOffsetY = 18;
        ctx.fillStyle = '#FFFDF8';
        roundRect(ctx, px, py, pw, ph, 8);
        ctx.fill();
        ctx.restore();
        var box2 = frame === 'circle'
          ? { x: px + (pw - 620) / 2, y: py + 62, w: 620, h: 620 }
          : { x: px + 42, y: py + 42, w: pw - 84, h: 700 };
        drawPortrait(ctx, img, box2, frame, { radius: 4, zoom: 1.02 });
        ctx.save();
        ctx.fillStyle = '#2A2620';
        var fs = fitFont(ctx, title, pw - 160, 54, 700, 26);
        ctx.font = font(fs, 700);
        ctx.textAlign = 'center';
        ctx.fillText(title, W / 2, py + (frame === 'circle' ? 800 : 860));
        ctx.fillStyle = '#6B6152';
        var fs2 = fitFont(ctx, tag, pw - 120, 25, 500, 16);
        ctx.font = font(fs2, 500);
        ctx.fillText(tag, W / 2, py + (frame === 'circle' ? 852 : 912));
        ctx.fillStyle = '#A6808C';
        ctx.font = font(20, 600);
        ctx.fillText(tags, W / 2, py + (frame === 'circle' ? 900 : 960));
        ctx.restore();
        ctx.save();
        ctx.fillStyle = 'rgba(42,38,32,.4)';
        ctx.font = font(16, 600);
        tracked(ctx, 'SWEET SEONU', W / 2, H - 54, 6, 'center');
        ctx.restore();
        return;
      }

      ctx.save();
      ctx.fillStyle = '#191C23';
      var fsz = fitFont(ctx, title, W - 200, 58, 700, 26);
      ctx.font = font(fsz, 700);
      ctx.textAlign = 'center';
      ctx.fillText(title, W / 2, frame === 'circle' ? 1080 : 1082);
      ctx.fillStyle = '#4C5360';
      var fsz2 = fitFont(ctx, tag, W - 220, 26, 500, 16);
      ctx.font = font(fsz2, 500);
      ctx.fillText(tag, W / 2, frame === 'circle' ? 1136 : 1138);
      ctx.fillStyle = '#A6808C';
      ctx.font = font(21, 600);
      ctx.fillText(tags, W / 2, frame === 'circle' ? 1188 : 1190);
      ctx.fillStyle = 'rgba(25,28,35,.42)';
      ctx.font = font(16, 600);
      tracked(ctx, 'SWEET SEONU', W / 2, H - 52, 6, 'center');
      ctx.restore();
      return;
    }

    if (tpl === 'rose') {
      /* ── 로즈: 자주빛 + 분홍 광 ───────────────────────────────── */
      var rg = ctx.createLinearGradient(0, 0, W * 0.4, H);
      rg.addColorStop(0, bgCustom || '#241820');
      rg.addColorStop(0.55, bgCustom ? shade(bgCustom, 0.62) : '#150E13');
      rg.addColorStop(1, bgCustom ? shade(bgCustom, 0.35) : '#08060A');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
      var glow = ctx.createRadialGradient(W * 0.78, H * 0.16, 20, W * 0.78, H * 0.16, W * 0.72);
      glow.addColorStop(0, 'rgba(233,162,184,.28)');
      glow.addColorStop(1, 'rgba(233,162,184,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.strokeStyle = 'rgba(233,162,184,.22)';
      ctx.lineWidth = 1;
      for (var i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(W / 2, 600, 300 + i * 34, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      var rbox = frame === 'circle'
        ? { x: (W - 700) / 2, y: 250, w: 700, h: 700 }
        : { x: 120, y: 210, w: W - 240, h: 780 };
      drawPortrait(ctx, img, rbox, frame, { radius: 26, ring: true, ringColor: 'rgba(233,162,184,.7)', ringWidth: 3 });

      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F7E7EC';
      var rfs = fitFont(ctx, title, W - 240, 60, 700, 26);
      ctx.font = font(rfs, 700);
      ctx.fillText(title, W / 2, frame === 'circle' ? 1070 : 1102);
      ctx.fillStyle = '#C298A9';
      var rfs2 = fitFont(ctx, tag, W - 260, 26, 500, 16);
      ctx.font = font(rfs2, 500);
      ctx.fillText(tag, W / 2, frame === 'circle' ? 1126 : 1158);
      ctx.fillStyle = PINK;
      ctx.font = font(20, 600);
      ctx.fillText(tags, W / 2, frame === 'circle' ? 1176 : 1208);
      ctx.restore();
      brandMark(ctx, W / 2, 96, 'rgba(233,162,184,.62)', 'center');
      return;
    }

    if (tpl === 'midnight') {
      /* ── 미드나잇: 네이비 + 세로 이름 ──────────────────────────── */
      var mg = ctx.createLinearGradient(0, 0, W, H);
      mg.addColorStop(0, bgCustom || '#16203A');
      mg.addColorStop(0.6, bgCustom ? shade(bgCustom, 0.62) : '#0C1223');
      mg.addColorStop(1, bgCustom ? shade(bgCustom, 0.4) : '#070A12');
      ctx.fillStyle = mg;
      ctx.fillRect(0, 0, W, H);
      var mglow = ctx.createRadialGradient(W * 0.2, H * 0.75, 10, W * 0.2, H * 0.75, W * 0.8);
      mglow.addColorStop(0, 'rgba(159,179,217,.22)');
      mglow.addColorStop(1, 'rgba(159,179,217,0)');
      ctx.fillStyle = mglow;
      ctx.fillRect(0, 0, W, H);

      var mbox = frame === 'circle'
        ? { x: 330, y: 230, w: 660, h: 660 }
        : { x: 300, y: 140, w: 700, h: 900 };
      drawPortrait(ctx, img, mbox, frame, { radius: 6, ring: true, ringColor: 'rgba(203,209,219,.45)', ringWidth: 2 });

      ctx.save();
      ctx.fillStyle = SILVER_HI;
      ctx.font = font(64, 700);
      ctx.textAlign = 'center';
      var chars = title.split('');
      var y0 = 300;
      chars.forEach(function (ch, i) {
        ctx.fillText(ch, 150, y0 + i * 76);
      });
      ctx.fillStyle = 'rgba(233,162,184,.9)';
      ctx.fillRect(112, y0 - 52, 1, 26);
      ctx.restore();

      ctx.save();
      ctx.fillStyle = '#9FB3D9';
      var mfs = fitFont(ctx, tag, W - 200, 25, 400, 15);
      ctx.font = font(mfs, 400);
      ctx.textAlign = 'right';
      ctx.fillText(tag, W - 90, frame === 'circle' ? 1000 : 1120);
      ctx.fillStyle = 'rgba(233,162,184,.85)';
      ctx.font = font(20, 600);
      ctx.fillText(tags, W - 90, frame === 'circle' ? 1042 : 1162);
      ctx.restore();
      brandMark(ctx, 150, 140, 'rgba(203,209,219,.5)', 'left');
      return;
    }

    /* ── 누아르: 풀블리드 ──────────────────────────────────────── */
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, bgCustom ? shade(bgCustom, 1.3) : '#1B2029');
    bg.addColorStop(0.55, bgCustom || '#0E1116');
    bg.addColorStop(1, bgCustom ? shade(bgCustom, 0.5) : '#08090C');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    if (frame === 'circle') {
      var cbox = { x: (W - 860) / 2, y: 130, w: 860, h: 860 };
      drawPortrait(ctx, img, cbox, 'circle', { ring: true, ringColor: 'rgba(203,209,219,.5)', ringWidth: 3 });
    } else {
      var fbox = { x: 0, y: 0, w: W, h: H + 120 };
      drawPortrait(ctx, img, fbox, 'square', { radius: 0, zoom: 1.02 });
      var fade = ctx.createLinearGradient(0, 470, 0, 1050);
      fade.addColorStop(0, 'rgba(8,9,12,0)');
      fade.addColorStop(0.45, 'rgba(8,9,12,.74)');
      fade.addColorStop(1, 'rgba(8,9,12,1)');
      ctx.fillStyle = fade;
      ctx.fillRect(0, 470, W, H - 470);
    }

    /* 위쪽 어둠막 — 밝은 머리카락 위에서도 브랜드 마크가 읽히게 */
    var top = ctx.createLinearGradient(0, 0, 0, 250);
    top.addColorStop(0, 'rgba(8,9,12,.78)');
    top.addColorStop(1, 'rgba(8,9,12,0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, W, 250);

    /* 제목 위 짧은 은선 + 분홍 점 */
    var lineY = frame === 'circle' ? 1004 : 992;
    ctx.save();
    ctx.fillStyle = 'rgba(238,241,246,.5)';
    ctx.fillRect(80, lineY, 46, 2);
    ctx.fillStyle = PINK;
    ctx.beginPath();
    ctx.arc(140, lineY + 1, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    brandMark(ctx, W - 78, 96, 'rgba(226,231,240,.78)', 'right');

    ctx.save();
    var tfs = fitFont(ctx, title, W - 180, 62, 700, 26);
    ctx.font = font(tfs, 700);
    ctx.fillStyle = '#F6F8FB';
    ctx.fillText(title, 78, frame === 'circle' ? 1092 : 1078);
    ctx.fillStyle = '#9AA3B2';
    var gfs = fitFont(ctx, tag, W - 190, 27, 400, 16);
    ctx.font = font(gfs, 400);
    ctx.fillText(tag, 80, frame === 'circle' ? 1148 : 1134);
    ctx.fillStyle = PINK;
    ctx.font = font(21, 600);
    ctx.fillText(tags, 80, frame === 'circle' ? 1200 : 1186);

    ctx.fillStyle = 'rgba(139,147,163,.5)';
    ctx.font = font(15, 500);
    ctx.fillText('SILVER EDITION · 2026', 80, H - 62);
    ctx.restore();
  }

  /** 스티커는 사진 위 오른쪽에 세로로 붙인다 */
  function drawStickers(ctx, W, H, stickers) {
    if (!stickers || !stickers.length) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var x = W - 118;
    var y = Math.round(H * 0.42);
    stickers.slice(0, 3).forEach(function (s, i) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.6)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = '#F7F9FC';
      ctx.font = font(64, 500);
      ctx.fillText(String(s), x, y + i * 96);
      ctx.restore();
    });
    ctx.restore();
  }

  function drawCardOn(ctx, W, H, spec) {
    drawCardArt(ctx, W, H, spec);
    drawStickers(ctx, W, H, spec.stickers);
  }

  var cardImg = null;      /* 기본 일러스트 */
  var photoImg = null;     /* 갤러리 사진 */
  var usingPhoto = false;

  function currentImage() {
    if (usingPhoto) return photoImg || photoImgs.card || cardImg;
    return photoImgs.card || cardImg;
  }

  function drawCard(force) {
    var cv = sel('#card-canvas');
    if (!cv) return;
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    var st = state.studio;
    drawCardOn(ctx, cv.width, cv.height, {
      template: st.template, title: st.title, tag: st.tag, tags: st.tags,
      frame: st.frame, img: currentImage(),
      font: st.font, bg: st.bg, stickers: st.stickers
    });
  }

  function cardDataURL() {
    var cv = sel('#card-canvas');
    if (!cv) return '';
    drawCard();
    try { return cv.toDataURL('image/png'); } catch (e) { return ''; }
  }

  /* ── 대화 카드 ────────────────────────────────────────────────────── */

  function drawChatCardOn(ctx, W, H, msgs) {
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#141821');
    bg.addColorStop(1, '#0A0C11');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    var g = ctx.createRadialGradient(W * 0.85, 0, 10, W * 0.85, 0, 700);
    g.addColorStop(0, 'rgba(233,162,184,.18)');
    g.addColorStop(1, 'rgba(233,162,184,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 700);

    ctx.save();
    ctx.fillStyle = '#EFE7EA';
    var cardName = state.look.name || '실버 서누';
    var fs = fitFont(ctx, cardName, W - 320, 42, 700, 24);
    ctx.font = font(fs, 700);
    ctx.fillText(cardName, 150, 112);
    ctx.fillStyle = 'rgba(203,209,219,.55)';
    ctx.font = font(20, 500);
    ctx.fillText(todayLabel(), 150, 150);
    ctx.restore();

    /* avatar disc */
    var chatAv = photoImgs.avatar || cardImg;
    if (chatAv) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(86, 104, 40, 0, Math.PI * 2);
      ctx.clip();
      var c = coverRect(chatAv, 46, 64, 80, 80);
      ctx.drawImage(chatAv, c.dx, c.dy, c.dw, c.dh);
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = 'rgba(233,162,184,.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(86, 104, 40, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    var y = 220;
    var maxW = W - 300;
    msgs.forEach(function (m) {
      var me = m.who === 'me';
      ctx.font = font(26, 500);
      var words = String(m.text).split(/(\s)/);
      var linesArr = [], cur = '';
      words.forEach(function (w) {
        var test = cur + w;
        if (ctx.measureText(test).width > maxW && cur) { linesArr.push(cur); cur = w; }
        else cur = test;
      });
      if (cur) linesArr.push(cur);
      var lineH = 36;
      var bh = linesArr.length * lineH + 34;
      var bw = 0;
      linesArr.forEach(function (l) { bw = Math.max(bw, ctx.measureText(l).width); });
      bw = Math.min(maxW, bw) + 44;

      var bx = me ? W - 64 - bw : 64;
      ctx.save();
      if (me) {
        var mg2 = ctx.createLinearGradient(bx, y, bx + bw, y + bh);
        mg2.addColorStop(0, '#EFF2F7');
        mg2.addColorStop(1, '#C9D0DC');
        ctx.fillStyle = mg2;
      } else {
        ctx.fillStyle = '#1B1F29';
      }
      roundRect(ctx, bx, y, bw, bh, 22);
      ctx.fill();
      if (!me) {
        ctx.strokeStyle = '#2A3040';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.fillStyle = me ? '#12151B' : '#E8EBF1';
      ctx.font = font(26, 500);
      linesArr.forEach(function (l, i) {
        ctx.fillText(l, bx + 22, y + 40 + i * lineH);
      });
      ctx.restore();
      y += bh + 18;
    });

    ctx.save();
    ctx.fillStyle = 'rgba(203,209,219,.42)';
    ctx.font = font(18, 600);
    tracked(ctx, 'SWEET SEONU · SILVER HUB', W / 2, H - 54, 4, 'center');
    ctx.restore();
  }

  function chatCardDataURL() {
    var msgs = state.chat.slice(-12);
    if (!msgs.length) return '';
    var cv = document.createElement('canvas');
    // 높이를 먼저 어림잡아 두 번 그린다
    cv.width = 1080;
    cv.height = 1400;
    var ctx = cv.getContext('2d');
    if (!ctx) return '';
    var probe = 260 + 150;
    ctx.font = font(26, 500);
    msgs.forEach(function (m) {
      var linesArr = Math.max(1, Math.ceil(ctx.measureText(String(m.text)).width / (1080 - 300)));
      probe += linesArr * 36 + 34 + 18;
    });
    var H = Math.max(1000, Math.min(2200, probe));
    cv.height = H;
    ctx = cv.getContext('2d');
    drawChatCardOn(ctx, 1080, H, msgs);
    try { return cv.toDataURL('image/png'); } catch (e) { return ''; }
  }

  /* ──────────────────────────────────────────────── 8. 내보내기 ───────── */

  function stamp() {
    var d = new Date();
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' +
      pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
  }

  function exportImage(dataUrl, filename, mode) {
    if (!dataUrl) { toast('이미지를 만들지 못했어요'); return false; }
    if (bridge && (bridge.saveImage || bridge.shareImage)) {
      if (mode === 'share' && bridge.shareImage) {
        bridge.shareImage(dataUrl, filename, '스위트서누 포토카드');
      } else if (bridge.saveImage) {
        bridge.saveImage(dataUrl, filename);
      } else {
        bridge.shareImage(dataUrl, filename, '스위트서누 포토카드');
      }
      return true;
    }
    /* 브라우저 미리보기용 */
    try {
      var a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast(mode === 'share' ? '공유할 준비가 됐어요' : 'PNG로 저장했어요');
      return true;
    } catch (e) {
      toast('저장을 지원하지 않는 환경이에요');
      return false;
    }
  }

  function saveCard() {
    var url = cardDataURL();
    var ok = exportImage(url, 'sweetseonu-card-' + stamp() + '.png', 'save');
    if (ok) {
      state.lastCard = url;
      save();
      renderRecent();
      haptic(20);
    }
  }

  function shareCard() {
    var url = cardDataURL();
    var ok = exportImage(url, 'sweetseonu-card-' + stamp() + '.png', 'share');
    if (ok) { state.lastCard = url; save(); renderRecent(); }
  }

  function saveChatCard() {
    var url = chatCardDataURL();
    if (!url) { toast('대화가 아직 없어요'); return; }
    exportImage(url, 'sweetseonu-chat-' + stamp() + '.png', 'save');
    closeSheets();
  }

  /* ──────────────────────────────────────────────── 9. 그리기 ─────────── */

  function renderRecent() {
    var panel = sel('#recent-panel'), img = sel('#recent-img');
    if (!panel || !img) return;
    if (state.lastCard) {
      img.src = state.lastCard;
      panel.hidden = false;
    } else {
      panel.hidden = true;
    }
  }

  function renderQuote() {
    var q = sel('#quote');
    if (q) q.textContent = QUOTES[Math.floor(Math.random() * QUOTES.length)];
    renderStatus();
  }

  function renderStudio() {
    var st = state.studio;
    if (sel('#f-title')) sel('#f-title').value = st.title;
    if (sel('#f-tag')) sel('#f-tag').value = st.tag;
    if (sel('#f-tags')) sel('#f-tags').value = st.tags;
    selAll('#seg-frame button').forEach(function (b) {
      b.classList.toggle('is-on', b.dataset.frame === st.frame);
    });
    selAll('#seg-font button').forEach(function (b) {
      b.classList.toggle('is-on', (st.font || 'sans') === b.dataset.font);
    });
    if (sel('#f-bg')) sel('#f-bg').value = isHex(st.bg) ? st.bg : '#161A22';
    renderStickers();
    var row = sel('#template-row');
    if (row) {
      row.innerHTML = '';
      TEMPLATES.forEach(function (t) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'tpl' + (st.template === t.id ? ' is-on' : '');
        b.dataset.tpl = t.id;
        b.innerHTML = '<span class="tpl__sw"></span><span>' + t.label + '</span>';
        b.addEventListener('click', function () {
          st.template = t.id;
          save();
          renderStudio();
          drawCard();
          haptic(8);
        });
        row.appendChild(b);
      });
    }
  }

  function toggleSticker(g) {
    var arr = state.studio.stickers;
    if (!Array.isArray(arr)) arr = state.studio.stickers = [];
    var i = arr.indexOf(g);
    if (i >= 0) arr.splice(i, 1);
    else {
      if (arr.length >= 3) { toast('스티커는 3개까지 붙일 수 있어요'); return; }
      arr.push(g);
    }
    save();
    renderStickers();
    drawCard();
    haptic(8);
  }

  function renderStickers() {
    var row = sel('#sticker-row');
    if (!row) return;
    row.innerHTML = '';
    STICKERS.forEach(function (g) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sticker' + (state.studio.stickers.indexOf(g) >= 0 ? ' is-on' : '');
      b.textContent = g;
      b.dataset.sticker = g;
      b.setAttribute('aria-label', '스티커 ' + g);
      b.addEventListener('click', function () { toggleSticker(g); });
      row.appendChild(b);
    });
  }

  function renderFamily() {
    var row = sel('#family-row');
    if (!row) return;
    row.innerHTML = '';
    FAMILY.forEach(function (f) {
      var d = document.createElement('div');
      d.className = 'family__who';
      d.innerHTML = '<b>' + f[0] + '</b><small>' + f[1] + '</small>';
      row.appendChild(d);
    });
  }

  function renderBrand() {
    var sw = sel('#swatches');
    if (sw) {
      sw.innerHTML = '';
      SWATCHES.forEach(function (s) {
        var d = document.createElement('button');
        d.type = 'button';
        d.className = 'sw';
        d.innerHTML = '<i style="background:' + s[0] + '"></i><b>' + s[1] + '</b>';
        d.addEventListener('click', function () { copy(s[0], s[1] + ' ' + s[0] + ' 복사했어요'); });
        sw.appendChild(d);
      });
    }
    var lu = sel('#lineup');
    if (lu) {
      lu.innerHTML = '';
      FAMILY.forEach(function (f) {
        var li = document.createElement('li');
        li.innerHTML = '<b>' + f[0] + '</b><span>' + f[1] + '</span>';
        lu.appendChild(li);
      });
    }
    var ver = sel('#biz-ver');
    if (ver) ver.textContent = '1.1.0 (build 2)';
  }

  function renderQuickChips() {
    var strip = sel('#quick-strip');
    if (!strip) return;
    strip.innerHTML = '';
    CHIPS.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = c[0];
      b.addEventListener('click', function () {
        sendMessage(c[0]);
        go('chat');
      });
      strip.appendChild(b);
    });
  }

  /* ──────────────────────────────────────────────── 10. 이벤트 ────────── */

  function bind() {
    selAll('[data-go]').forEach(function (b) {
      b.addEventListener('click', function () { go(b.dataset.go); });
    });

    selAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', closeSheets);
    });
    var bd = sel('#backdrop');
    if (bd) bd.addEventListener('click', closeSheets);

    selAll('.copy-btn').forEach(function (b) {
      b.addEventListener('click', function () { copy(b.dataset.copy); haptic(8); });
    });

    var copyAll = sel('#btn-copy-all');
    if (copyAll) copyAll.addEventListener('click', function () {
      copy('주식회사 스위트서누\n사업자등록번호 350-34-00458\n서울특별시 양천구 목동서로 236, 102동 502호', '회사 정보를 복사했어요');
    });

    var refresh = sel('#btn-line-refresh');
    if (refresh) refresh.addEventListener('click', function () { renderQuote(); haptic(8); });

    if (sel('#btn-chat-back')) sel('#btn-chat-back').addEventListener('click', function () { go('home'); });
    if (sel('#btn-chat-set')) sel('#btn-chat-set').addEventListener('click', function () { renderSettings(); openSheet('sheet-persona'); });
    if (sel('#btn-home-info')) sel('#btn-home-info').addEventListener('click', function () { openSheet('sheet-info'); });

    var input = sel('#input');
    if (input) {
      input.addEventListener('input', function () { autoGrow(); syncSend(); });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          if (input.value.trim()) sendMessage();
        }
      });
    }
    if (sel('#btn-send')) sel('#btn-send').addEventListener('click', function () { sendMessage(); });

    var un = sel('#set-user-name');
    if (un) un.addEventListener('input', function () {
      state.user.name = un.value.trim().slice(0, 12);
      save();
      renderCalls();
    });

    if (sel('#btn-open-lines')) sel('#btn-open-lines').addEventListener('click', openLines);
    if (sel('#btn-chat-reset')) sel('#btn-chat-reset').addEventListener('click', function () {
      state.chat = [];
      save();
      renderChat();
      closeSheets();
      toast('대화를 지웠어요');
    });
    if (sel('#btn-chat-card')) sel('#btn-chat-card').addEventListener('click', saveChatCard);

    /* studio */
    var titleEl = sel('#f-title');
    if (titleEl) titleEl.addEventListener('input', function () {
      state.studio.title = titleEl.value.slice(0, 20) || state.look.name;
      save(); drawCard();
    });
    var tagEl = sel('#f-tag');
    if (tagEl) tagEl.addEventListener('input', function () {
      state.studio.tag = tagEl.value.slice(0, 60);
      save(); drawCard();
    });
    var tagsEl = sel('#f-tags');
    if (tagsEl) tagsEl.addEventListener('input', function () {
      state.studio.tags = tagsEl.value.slice(0, 60);
      save(); drawCard();
    });
    selAll('#seg-frame button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.studio.frame = b.dataset.frame;
        save(); renderStudio(); drawCard(); haptic(8);
      });
    });
    if (sel('#btn-save')) sel('#btn-save').addEventListener('click', saveCard);
    if (sel('#btn-share')) sel('#btn-share').addEventListener('click', shareCard);
    if (sel('#btn-studio-export')) sel('#btn-studio-export').addEventListener('click', saveCard);

    var pick = sel('#btn-pick-photo'), file = sel('#file-photo');
    if (pick) pick.addEventListener('click', function () { pickPhoto('card'); });
    if (file) file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      if (!f) return;
      var slot = pickSlot || 'card';
      pickSlot = null;
      var reader = new FileReader();
      reader.onload = function () { applyPickedPhoto(slot, String(reader.result)); };
      reader.readAsDataURL(f);
      try { file.value = ''; } catch (e) {}
    });

    /* studio — 폰트 · 배경 · 스티커 */
    selAll('#seg-font button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.studio.font = b.dataset.font;
        save(); renderStudio(); drawCard(); haptic(8);
      });
    });
    var bgEl = sel('#f-bg');
    if (bgEl) bgEl.addEventListener('input', function () {
      state.studio.bg = isHex(bgEl.value) ? bgEl.value.toLowerCase() : '';
      save(); drawCard();
    });
    if (sel('#btn-bg-reset')) sel('#btn-bg-reset').addEventListener('click', function () {
      state.studio.bg = '';
      save(); renderStudio(); drawCard();
    });

    /* 꾸미기 */
    if (sel('#btn-home-edit')) sel('#btn-home-edit').addEventListener('click', function () { haptic(8); openCustom(); });
    if (sel('#btn-open-custom')) sel('#btn-open-custom').addEventListener('click', openCustom);

    var grid = sel('#photo-grid');
    if (grid) grid.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.dataset) return;
      if (t.dataset.photo) { pickPhoto(t.dataset.photo); haptic(8); }
      else if (t.dataset.resetPhoto) { clearPhoto(t.dataset.resetPhoto); haptic(8); }
    });

    var ln = sel('#look-name');
    if (ln) ln.addEventListener('input', function () {
      var before = state.look.name;
      var v = ln.value.slice(0, 14).trim();
      state.look.name = v || '실버 서누';
      if (!state.studio.title || state.studio.title === before) {
        state.studio.title = state.look.name;
        if (sel('#f-title')) sel('#f-title').value = state.studio.title;
      }
      save(); applyLook(); drawCard();
    });

    var lt = sel('#look-tagline');
    if (lt) lt.addEventListener('input', function () {
      state.look.tagline = lt.value.slice(0, 90);
      save(); applyLook();
    });

    var lp = sel('#look-persona');
    if (lp) lp.addEventListener('input', function () {
      state.look.persona = lp.value.slice(0, 160);
      save(); applyLook();
    });

    var lg = sel('#look-greeting');
    if (lg) lg.addEventListener('input', function () {
      state.look.greeting = lg.value.slice(0, 60);
      save(); renderChatIntroLine();
    });

    var ltag = sel('#look-tags');
    if (ltag) ltag.addEventListener('input', function () {
      state.look.tags = ltag.value.slice(0, 60);
      save(); applyLook();
    });

    var lc = sel('#look-call-custom');
    if (lc) lc.addEventListener('input', function () {
      var v = lc.value.trim().slice(0, 12);
      state.user.call = v || '너';
      save();
      renderCallChips();
      renderCalls();
      renderChatIntroLine();
    });

    var ld = sel('#look-dark');
    if (ld) ld.addEventListener('input', function () {
      state.look.dark = clamp(ld.value, 0, 60);
      save(); applyLook();
      if (sel('#look-dark-val')) sel('#look-dark-val').textContent = state.look.dark + '%';
    });

    var lf = sel('#look-font');
    if (lf) lf.addEventListener('input', function () {
      state.look.fontScale = clamp(lf.value, 85, 125);
      save(); applyLook();
      if (sel('#look-font-val')) sel('#look-font-val').textContent = state.look.fontScale + '%';
    });

    var lap = sel('#look-accent-pick');
    if (lap) lap.addEventListener('input', function () {
      if (isHex(lap.value)) setAccent(lap.value);
    });

    if (sel('#btn-look-reset')) sel('#btn-look-reset').addEventListener('click', resetLook);
  }

  /* ──────────────────────────────────────────────── 11. 시작 ─────────── */

  function boot() {
    load();
    bind();
    applyLook();
    applyPhotos();
    renderCustom();
    loadPhotoImages();
    renderFamily();
    renderBrand();
    renderQuickChips();
    renderStudio();
    renderSettings();
    renderStatus();
    renderChatIntroLine();
    renderQuote();
    renderChat();
    renderRecent();
    syncSend();
    renderStudio();

    var img = new Image();
    img.onload = function () {
      cardImg = img;
      drawCard();
    };
    img.src = 'art/portrait.jpg';
    if (img.complete && img.naturalWidth) { cardImg = img; drawCard(); }

    startIntro();
  }

  /* ── 뒤로가기 ─────────────────────────────────────────────────────── */

  window.__handleBack = function () {
    if (anySheetOpen()) { closeSheets(); return true; }
    if (current !== 'home') { go('home'); return true; }
    return false;
  };

  /* 네이티브 갤러리 선택 결과 (MainActivity → Bridge.pickImage) */
  window.__onNativeImage = function (slot, dataUrl) {
    applyPickedPhoto(slot, dataUrl);
  };

  /* ── 테스트/자동화용 훅 (앱 동작에는 영향 없음) ───────────────────── */

  window.__app = {
    get state() { return state; },
    go: go,
    send: function (text, instant) { go('chat'); return sendMessage(text, instant !== false); },
    reply: function (text) { return replyFor(text); },
    intent: detectIntent,
    mood: function (id) { state.mood = id; save(); renderSettings(); renderStatus(); },
    renderCard: function () { drawCard(); return cardDataURL(); },
    cardDataURL: cardDataURL,
    chatCardDataURL: chatCardDataURL,
    drawCardOn: drawCardOn,
    drawChatCardOn: drawChatCardOn,
    setTemplate: function (id) { state.studio.template = id; save(); renderStudio(); drawCard(); },
    setField: function (k, v) {
      state.studio[k] = v; save();
      if (k === 'title' && sel('#f-title')) sel('#f-title').value = v;
      if (k === 'tag' && sel('#f-tag')) sel('#f-tag').value = v;
      if (k === 'tags' && sel('#f-tags')) sel('#f-tags').value = v;
      drawCard();
    },
    setImage: function (src) {
      var im = new Image();
      im.onload = function () { cardImg = im; drawCard(); };
      im.src = src;
    },
    setRawImage: function (obj) { cardImg = obj; drawCard(); },
    usePhoto: function (obj) { photoImg = obj; usingPhoto = true; state.studio.source = 'photo'; drawCard(); },
    useDefaultPhoto: function () { usingPhoto = false; state.studio.source = 'default'; drawCard(); },
    banks: function () { return LINES; },
    intents: function () { return INTENTS; },
    drawCurrent: function () { drawCard(); },
    getImage: function () { return cardImg; },
    look: function () { return state.look; },
    photos: function () { return state.photos; },
    setPhoto: applyPickedPhoto,
    clearPhoto: clearPhoto,
    openCustom: openCustom,
    setAccent: setAccent,
    setSticker: toggleSticker,
    setStudio: function (k, v) {
      state.studio[k] = v;
      save(); renderStudio(); drawCard();
    },
    applyLook: applyLook,
    saveCard: saveCard,
    shareCard: shareCard,
    saveChatCard: saveChatCard,
    closeSheets: closeSheets,
    openSheet: openSheet,
    copyBrand: function () {
      return '주식회사 스위트서누\n사업자등록번호 350-34-00458\n서울특별시 양천구 목동서로 236, 102동 502호';
    },
    reset: function () {
      state = DEFAULTS();
      save();
      applyLook();
      applyPhotos();
      renderChat();
      renderStudio();
      renderCustom();
      renderCalls();
      renderSettings();
      renderChatIntroLine();
      drawCard();
    },
    ready: function () { return !!cardImg; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
