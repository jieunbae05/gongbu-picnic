// ─────────────────────────────────────────────────────────────
//  공부 소풍 · p5.js + ml5.js(Teachable Machine) + p5.party
//  몸 동작은 카메라 앞의 "나"가 하고, 캐릭터는 그 결과만 보여줘요.
// ─────────────────────────────────────────────────────────────
'use strict';

const PEOPLE = CONFIG.PEOPLE;
const KO_STATE = { study: '공부 중', sleep: '조는 중', phone: '딴짓 중', away: '자리 비움', tab: '다른 창 보는 중' };
// 공부 과목을 정하면 책상 위 그림이 달라져요: 작업 → 노트북 / 인강 → 패드 보며 필기 / 공부·독서 → 노트 (config.js SUBJECT_POSE 에서 단어를 더하거나 빼요)
function subjectPose(sub, dflt) {
  const t = String(sub || '').toLowerCase(); if (!t) return dflt;
  for (const [pose, words] of Object.entries(CONFIG.SUBJECT_POSE)) if (words.some(w => t.includes(String(w).toLowerCase()))) return pose;
  return dflt;
}
// 깨울 수 있는 친구: 졸거나(sleep) 폰 보는(phone) 친구 — "야 일어나"(목소리)·귀신 보내기 버튼·6번 키로 귀신이 가요
const wakeable = g => g.zone === 'study' && (g.state === 'sleep' || g.state === 'phone' || g.state === 'tab');
const GESTURES = ['wave', 'ten', 'fist', 'open', 'raise', 'clap'];
const POSTURES = ['study', 'sleep', 'phone', 'away'];
const CONFUSABLE = ['ten', 'fist', 'wave', 'raise'];
const CONFLICTS = { ten: ['fist'], fist: ['ten'] };            // 열손 ↔ 주먹은 사이에 모델이 번갈아 헷갈리기 쉬워서, 최근에 상대가 보였으면 보류해요
const lastTop = {};     // 손이 펴져 있어서 모델이 헷갈리기 쉬운 동작들
const GESTURE_TEXT = {
  wave: ['손 흔들기', '띠링! 들어왔다고 알렸어요'],
  ten: ['열 손가락 펼치기', '10분 쉬러 가요'],
  fist: ['입 앞에서 주먹', '음소거했어요 · 캐릭터는 계속 공부해요'],
  open: ['손 펴기', '음소거를 풀었어요'],
  raise: ['머리 위로 손 들기', '할 말 있어요를 띄웠어요'],
  clap: ['깨우기', '조는 친구에게 귀신을 보냈어요'],
  back: ['엄지 눕혀서 가자', '쉬다가 자리로 돌아가요'],
};
const CLICK_CHIP = { wave: '인사', ten: '쉬는 시간', fist: '음소거', open: '음소거 해제', raise: '손 들기', clap: '귀신 보내기', back: '돌아가기' };
const FONTS = [
  { k: 'galmuri', label: '갈무리(픽셀)', css: "'Galmuri11'" },
  { k: 'pretendard', label: '프리텐다드', css: "'Pretendard Variable', Pretendard" },
  { k: 'dodum', label: '고운돋움', css: "'Gowun Dodum'" },
  { k: 'jua', label: '주아', css: "'Jua'" },
  { k: 'melody', label: '하이멜로디', css: "'Hi Melody'" },
];
const FALLBACK_FONT = "'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
let fontStack = FALLBACK_FONT;
const KEYS = { '1': 'wave', '2': 'ten', '3': 'fist', '4': 'open', '5': 'raise', '6': 'clap', '-': 'back', '7': 'sleep', '8': 'phone', '9': 'study', '0': 'away' };
const HELP = [
  ['1', '손 흔들기 (띠링)'], ['2', '열 손가락 (쉬러 가기)'], ['3', '음소거 (버튼과 같아요)'], ['4', '음소거 해제'], ['5', '손 들기 (할 말 있어요)'],
  ['6', '깨우기 (조는 친구에게 귀신 보내기)'], ['-', '왼손 엄지 눕히기 (쉬다가 자리로 돌아가기)'], ['7', '졸기'], ['Z', '졸기 켜고 끄기 (시연용)'], ['F', '얼굴 다시 맞추기'], ['G', '내 화면에 귀신 오게 해 보기'], ['N', '알림 소리 켜기 / 끄기 (대화창 소리는 그대로)'], ['9', '공부 중'], ['0', '자리 비움'], ['C', '내 카메라 화면 보기 / 숨기기'], ['D', '카메라 창에 자세한 숫자 · 이유 보기 (고칠 때만)'], ['[ ]', '시각 −1시간 / +1시간 (연습용)'], ['H', '이 도움말'], ['Esc', '창 닫기'],
];
const QS = new URLSearchParams(location.search);
const PRESENT = QS.has('present');
const FLOW = PRESENT && QS.has('flow');                       // 발표용 + 처음부터: 시작 창·얼굴 맞추기를 그대로 거치고, 친구는 키로 조종해요                           // 발표용: 바로 지은으로 입장, 소정·수빈은 이미 들어와 있어요
const FAKE = !!CONFIG.FAKE_FRIENDS && !QS.has('real');             // 친구들이 이미 접속한 걸로 보여주기(진짜 접속은 ?real)
let DEMO = QS.has('demo') || PRESENT || FAKE;                                   // 혼자 연습: 친구 둘을 가짜로 움직여요
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
let STUDY_S = (QS.get('study') ? +QS.get('study') : +lsGet('gs_study_min_v2', CONFIG.STUDY_MIN)) * 60;            // 공부 시간(초) — 설정에서 바꿔요
let REST_MS = (QS.get('rest') ? +QS.get('rest') : CONFIG.REST_MIN * 60) * 1000;           // 쉬는 시간(ms) — 설정에서 바꿔요
const REV = {};                                              // TM 클래스 이름 → 동작
Object.keys(CONFIG.CLASS_MAP).forEach(k => { [].concat(CONFIG.CLASS_MAP[k]).forEach(n => { REV[String(n).trim().toLowerCase()] = k; }); });   // 값이 배열이면 이름이 여러 개여도 돼요

// ── 상태 ──────────────────────────────────────────────────────
let imgs = { bg: {}, ch: {} };
let me = { idx: -1, state: 'study', zone: 'study', muted: false, restEnd: 0, handAt: 0, talkAt: 0, subject: '', vote: '', name: '' };
let guests = [];
let bots = [];
let partyReady = false;
let started = false;
let place = null;           // 지금 보이는 장소 (과반수가 말한 곳)
let pickedIdx = -1, pickedPlace = null, startPlaceTouched = false;
let video = null, classifier = null, camOK = false, tmReady = false;
let classifier2 = null, gate2 = { ok: false, idleUntil: 0, note: '' };   // 두 번째 모델(선택): '그냥 있음'을 알려주는 용도
let armed = {}, why = '', lastLabel = '', lastConf = 0, lastSecond = '', lastMargin = 1;
let toastMsg = null;
let zoomT = 0, hourShift = 0, curU = 0;
let cycleSec = 0, lastMs = 0, totalToday = 0, lastSave = 0;
let seen = new Set();
let talkUntil = [0, 0, 0];
let speech = [];            // (안 씀) 예전 말풍선
let shakeUntil = 0;
let enterAt = 0, sleepSeen = {}, mySleepSince = 0, botGhostCool = 0;
let ghost = { on: false, t0: 0, until: 0, master: null, from: 1 }, ghostSent = {};      // 귀신: 받는 쪽 화면 효과 / 보낸 쪽에서 친구 머리 위에 뜨는 귀신
let sleepSince = 0, lastCondAt = 0, autoSleep = false, sleepBlockUntil = 0, sleepLast = null, sleepEma = 0, sleepAt = 0, sleepWhy = '';   // 졸음 의심(포즈 + 움직임)
let pendingRaise = null;
let raiseSeen = {};
let ac = null;
let holdAct = null, holdN = 0, postureAct = null, postureN = 0, lastFire = {};
let recogChat = null, recogPlace = null, chatLive = false;
let chatMsgs = [], chatBook = null;

const $ = id => document.getElementById(id);

// ── p5: 이미지 불러오기 ───────────────────────────────────────
function preload() {
  if (!DEMO && typeof partyConnect === 'function') {          // p5.party: 공식 방식 (setup은 연결이 끝나야 시작돼요)
    partyConnect(CONFIG.PARTY_SERVER, CONFIG.APP_NAME, CONFIG.ROOM);
    me = partyLoadMyShared({ idx: -1, name: '', state: 'study', zone: 'study', muted: false, restEnd: 0, handAt: 0, talkAt: 0, subject: '', vote: '' });
    guests = partyLoadGuestShareds();
    board = partyLoadShared('board', { t: {} });
    chatBook = partyLoadShared('chatlog', {});                     // 쉬는 곳 지난 대화 (각자 자기 칸에만 써요)                 // 우리 셋 순공 비교 (각자 자기 칸만 써요)
  } else DEMO = true;
  const poses = ['study', 'note', 'lecture', 'sleep', 'phone', 'lounge', 'raise', 'wave', 'talk', 'stand'];
  for (const pl in CONFIG.PLACES) for (const t of ['day', 'dusk', 'night']) imgs.bg[pl + '_' + t] = loadImage('assets/bg/' + pl + '_' + t + '.jpg');
  PEOPLE.forEach(p => {
    ['hoodie', 'yukata', 'fleece'].forEach(o => poses.forEach(ps => { imgs.ch[p.id + '_' + o + '_' + ps] = loadImage('assets/chars/' + p.id + '_' + o + '_' + ps + '.png'); }));
    ['lounge', 'talk'].forEach(ps => { imgs.ch[p.id + '_towel_' + ps] = loadImage('assets/chars/' + p.id + '_towel_' + ps + '.png'); });
  });
}

function setup() {
  createCanvas(...viewSize());
  pixelDensity(Math.min(CONFIG.MAX_PD || 1.5, window.devicePixelRatio || 1));   // 레티나에서 2배로 그리면 무거워서 1.5배까지만
  frameRate(CONFIG.FPS || 30);                                                     // 1초에 30번만 그려요 (인식 모델이 쓸 여유를 남겨요)
  window.__ready = true;
  buildStart(); buildStartSubj(); fitStart(); setTimeout(fitStart, 300); setTimeout(fitStart, 1200);
  initFont();
  initParty();
  buildHelp();
  buildDock();
  window.addEventListener('keydown', onKey);
  window.addEventListener('pointerdown', onCanvasClick);
  $('camViewX').addEventListener('click', () => closeCam(true));
  $('chatForm').addEventListener('submit', e => { e.preventDefault(); const v = $('chatIn').value.trim(); if (v) { sendChat(v); $('chatIn').value = ''; } });
  $('chatMic').addEventListener('click', toggleChatMic);
  if ($('micPlace')) $('micPlace').addEventListener('click', togglePlaceMic);
  $('enter').addEventListener('click', enter);
  try {   // config.js 의 주소를 바꾸면(새 모델) 브라우저에 저장돼 있던 예전 주소 대신 새 주소를 써요
    if (CONFIG.TM_URL && localStorage.getItem('gs_tm_cfg') !== CONFIG.TM_URL) { localStorage.setItem('gs_tm', CONFIG.TM_URL); localStorage.setItem('gs_tm_cfg', CONFIG.TM_URL); }
  } catch (e) { }
  try { if (localStorage.getItem('gs_snd_cfg') !== (CONFIG.TM_SOUND_URL || '')) { localStorage.setItem('gs_tm_snd', CONFIG.TM_SOUND_URL || ''); localStorage.setItem('gs_snd_cfg', CONFIG.TM_SOUND_URL || ''); } } catch (e) { }
  $('tmSound').value = QS.get('sound') || localStorage.getItem('gs_tm_snd') || CONFIG.TM_SOUND_URL || '';
  $('tmUrl').value = QS.get('tm') || localStorage.getItem('gs_tm') || CONFIG.TM_URL || '';
  setInterval(refreshStart, 600);
  if (PRESENT && !FLOW) setTimeout(soundHint, 1500);
  if (PRESENT && !FLOW) setTimeout(() => { pickedIdx = 0; pickedPlace = CONFIG.PLACES[QS.get('place')] ? QS.get('place') : 'hangang'; refreshStart(); enter(); }, 700);

  window.__app = { trigger, setPosture, leave, applyFont, snapshot: () => ({ me: JSON.parse(JSON.stringify(me)), place, zoomT, cycleSec, started, guests: players().map(g => ({ idx: g.idx, zone: g.zone, state: g.state })) }) };
}
function fitStart() {                                           // 시작 화면이 화면보다 크면 통째로 줄여서 스크롤이 안 생기게
  const w = document.querySelector('#start .win'); if (!w || $('start').style.display === 'none') return;
  w.style.zoom = 1; const k = Math.min(1, innerHeight * 0.76 / w.offsetHeight, innerWidth * 0.76 / w.offsetWidth); w.style.zoom = k < 1 ? k : 1;   // 화면의 76% 안에 들어오게 (배경이 넉넉히 보이게)
}
setInterval(() => {                                              // 시작 화면에서 '지금 서버에 연결된 사람'을 보여줘서, 친구가 안 보일 때 이유를 알 수 있게 해요
  const st = $('status'); if (!st || DEMO || !partyReady || $('start').style.display === 'none') return;
  const n = guests ? guests.length : 0, names = (guests || []).filter(g => g && g.idx >= 0 && g.idx < 3).map(g => PEOPLE[g.idx].name);
  st.textContent = '서버에 연결된 사람 ' + n + '명' + (names.length ? ' · 들어온 친구: ' + names.join(', ') : '') + ' (방: ' + CONFIG.ROOM + ')';
}, 1000);
function windowResized() { const [vw, vh] = viewSize(); resizeCanvas(vw, vh); fitStart(); }

// ── p5.party ──────────────────────────────────────────────────
function initParty() {
  if (DEMO) { guests = [me]; return; }
  partyReady = true;
  partySubscribe('hello', onHello);
  partySubscribe('wake', onWake);
  partySubscribe('chat', onChat);
  partySubscribe('bye', onBye);
  partySubscribe('rtc', onRtc);
}
function emit(name, data) {
  if (DEMO) { if (name !== 'bye') ({ hello: onHello, wake: onWake, chat: onChat })[name](data); return; }
  partyEmit(name, data);
}
function players() {
  const a = guests.filter(g => g && g.idx >= 0 && g.idx < 3);
  if (me.idx >= 0 && !a.some(g => g.idx === me.idx)) a.push(me);   // 내가 목록에 없어도 나는 보이게
  return a;
}

// ── 시작 화면 ─────────────────────────────────────────────────
function buildStart() {
  if ($('fontRow')) chipRow('fontRow', FONTS.map(f => ({ k: f.k, label: f.label, css: f.css })), k => applyFont(k));
  const wr = $('whoRow');
  PEOPLE.forEach((p, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'who'; b.dataset.i = i;
    b.innerHTML = '<img alt="" src="assets/chars/' + p.id + '_hoodie_stand.png"><span>' + p.name + '</span>';
    b.onclick = () => { pickedIdx = i; refreshStart(); };
    wr.appendChild(b);
  });
  const pr = $('placeRow');
  for (const k in CONFIG.PLACES) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'place'; b.dataset.k = k;
    b.innerHTML = '<img alt="" src="assets/bg/' + k + '_day.jpg"><span>' + CONFIG.PLACES[k].ko + '<small>쉬는 곳 · ' + CONFIG.PLACES[k].rest + '</small></span>';
    b.onclick = () => { pickedPlace = k; startPlaceTouched = true; refreshStart(); };
    pr.appendChild(b);
  }
}
function refreshStart() {
  if (started) return;
  document.querySelectorAll('.who').forEach(b => {
    const i = +b.dataset.i;
    const taken = !DEMO && players().some(g => g.idx === i && g !== me);
    b.disabled = taken; b.classList.toggle('on', pickedIdx === i);
  });
  document.querySelectorAll('.place').forEach(b => b.classList.toggle('on', pickedPlace === b.dataset.k));
  { const fp = friendsPlace(); document.querySelectorAll('.place').forEach(b => { let t = b.querySelector('.fhere'); if (fp === b.dataset.k) { if (!t) { t = document.createElement('span'); t.className = 'fhere'; t.textContent = '친구들이 여기 있어요'; b.appendChild(t); } } else if (t) t.remove(); });
    if (fp && !startPlaceTouched) { pickedPlace = fp; document.querySelectorAll('.place').forEach(b => b.classList.toggle('on', pickedPlace === b.dataset.k)); } }
  const ok = pickedIdx >= 0 && pickedPlace && (DEMO || partyReady);
  $('enter').disabled = !ok;
  $('status').textContent = DEMO ? '혼자 연습 중이에요 (친구 연결이 안 됐어요)' : (partyReady ? '친구들과 연결됐어요' : '친구 방에 연결하는 중…');
}
function friendsPlace() {                                                 // 이미 들어와 있는 친구들이 있는 장소 (제일 많은 곳 · 같으면 먼저 온 친구 쪽)
  if (DEMO) return null;
  const os = (guests || []).filter(g => g && g !== me && g.idx >= 0 && g.idx !== pickedIdx && g.vote && CONFIG.PLACES[g.vote]);
  if (!os.length) return null;
  const cnt = {}; os.forEach(g => { cnt[g.vote] = (cnt[g.vote] || 0) + 1; });
  return Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || os.findIndex(g => g.vote === a) - os.findIndex(g => g.vote === b))[0];
}
async function enter() {
  localStorage.setItem('gs_tm', $('tmUrl').value.trim());
  { const fp = friendsPlace(); if (fp && fp !== pickedPlace) { pickedPlace = fp; setTimeout(() => showToast('장소', '친구들이 있는 ' + CONFIG.PLACES[fp].ko + '(으)로 들어왔어요', 3000), 1200); } }   // 친구가 먼저 와 있으면 그 장소로 같이 들어가요
  audio();
  me.idx = pickedIdx; me.name = PEOPLE[pickedIdx].name; me.zone = 'study'; me.state = 'study'; me.muted = false; me.restEnd = 0; me.handAt = 0; me.talkAt = 0; me.vote = pickedPlace; setSubject(($('subjStart') && $('subjStart').value.trim()) || lsGet('gs_subject', ''), true);
  place = pickedPlace;
  if (DEMO) { bots = makeBots(); guests = [me].concat(bots); }
  seen = new Set(players().map(g => g.idx));
  const d = new Date(); const key = 'gs_total_' + d.getFullYear() + (d.getMonth() + 1) + d.getDate();
  totalToday = +localStorage.getItem(key) || 0;
  startCamera($('tmUrl').value.trim()); if (!QS.has('demo')) { startMic(); startSound(); }
  started = true; if (CONFIG.CALL && !DEMO) setTimeout(() => getMic().catch(() => { }), 2500); lastMs = millis(); enterAt = Date.now(); sleepSeen = {}; mySleepSince = 0;
  $('start').style.display = 'none';
  $('dock').classList.add('show'); dockWake(); $('bBack').classList.add('show'); $('placeBox').classList.add('show'); buildPlaceMenu(); $('tmUrl2').value = $('tmUrl').value.trim(); $('tmSound2').value = soundUrl(); buildSettings();
  stopRecog(recogPlace);
  emit('hello', { idx: me.idx });
  if (CONFIG.FACE_CAL && (!PRESENT || FLOW)) startFaceCal();   // 들어올 때마다 얼굴을 다시 맞춰요 (건너뛰면 지난번 값을 그대로 써요)
}

// ── 카메라 + Teachable Machine ────────────────────────────────
function startCamera(url) {
  const useTM = CONFIG.GESTURE_ENGINE !== 'hand';
  if (!url && useTM) return;                           // TM을 쓸 땐 모델 주소가 있을 때만 카메라를 켜요 (손 인식만 쓸 땐 주소 없이도 켜요)
  try {
    video = createCapture(VIDEO, () => { camOK = true; });
    video.size(320, 240); video.hide();
  } catch (e) { console.warn('카메라를 못 켰어요', e); return; }
  if (useTM && url) {
    const model = /model\.json$/.test(url) ? url : url.replace(/\/?$/, '/') + 'model.json';
    try {
      classifier = ml5.imageClassifier(model, { flipped: true }, () => { tmReady = true; classifier.classifyStart(video, onResults); });
    } catch (e) { console.warn('모델을 못 불러왔어요', e); }
  }
  const url2 = (QS.get('tm2') || CONFIG.TM_URL2 || '').trim();
  gate2 = { ok: false, idleUntil: 0, note: '' };
  startHands(); startFace(); startObjects();
  if (useTM && url2 && url2 !== url) {
    const m2 = /model\.json$/.test(url2) ? url2 : url2.replace(/\/?$/, '/') + 'model.json';
    try { classifier2 = ml5.imageClassifier(m2, { flipped: true }, () => { classifier2.classifyStart(video, onResults2); }); } catch (e) { console.warn('두 번째 모델을 못 불러왔어요', e); }
  }
  startPose();
}
function stopCamera() {
  stopPose(); stopHands(); stopFace(); stopObjects();
  try { if (classifier && classifier.classifyStop) classifier.classifyStop(); } catch (e) { }
  try { if (classifier2 && classifier2.classifyStop) classifier2.classifyStop(); } catch (e) { }
  classifier2 = null; gate2 = { ok: false, idleUntil: 0, note: '' };
  try { const st = video && video.elt && video.elt.srcObject; if (st) st.getTracks().forEach(t => t.stop()); if (video) video.remove(); } catch (e) { }
  video = null; classifier = null; camOK = false; tmReady = false; lastLabel = ''; lastConf = 0;
  holdAct = null; holdN = 0; holdT0 = 0; holdLost = 0; postureAct = null; postureN = 0;
}
function onResults(a, b) {
  const r = Array.isArray(a) ? a : (Array.isArray(b) ? b : null);
  if (!r || !r.length) return;
  lastLabel = r[0].label; lastConf = r[0].confidence;
  lastSecond = r[1] ? r[1].label : ''; lastMargin = r[1] ? r[0].confidence - r[1].confidence : 1;
  updateMotion();
  if (gate2.ok && Date.now() < gate2.idleUntil) { why = '2번 모델: 그냥 있는 중 → 무시'; handleLabel('idle', 1); return; }   // 2번 모델이 '그냥 있음'이라고 하면 1번 결과는 안 믿어요
  handleLabel(lastLabel, lastConf, lastSecond, lastMargin);
}
// 두 번째 모델: 클래스에 '동작'이 하나라도 섞여 있어야 '그냥 있음'을 가려낼 수 있어요(그냥있기 클래스만 있으면 늘 그냥있기 100%라서 못 써요).
function onResults2(a, b) {
  const r = Array.isArray(a) ? a : (Array.isArray(b) ? b : null);
  if (!r || !r.length) return;
  const isIdle = l => CONFIG.IDLE_NAMES.some(n => String(l).trim().toLowerCase().includes(n));
  const hasMove = r.some(x => !isIdle(x.label));
  gate2.ok = hasMove;
  gate2.note = hasMove ? '' : '2번 모델에 동작 클래스가 없어서 안 써요';
  if (!hasMove) return;
  if (isIdle(r[0].label)) { if (r[0].confidence >= CONFIG.GATE_CONF) gate2.idleUntil = Date.now() + 500; }
  else handleLabel(r[0].label, r[0].confidence, r[1] ? r[1].label : '', r[1] ? r[0].confidence - r[1].confidence : 1);   // 2번 모델의 동작도 그대로 인정
}
// ── 목소리 모델(Teachable Machine '오디오 프로젝트') ─────────────
// 이미지 · 포즈 · 오디오는 Teachable Machine에서 프로젝트를 따로 만들어야 하지만, 앱에서는 세 모델을 동시에 돌릴 수 있어요.
// 오디오 프로젝트의 클래스 이름이 CLASS_MAP 이름(예: '귀신')과 같으면 말했을 때 그 동작이 일어나요. 'Background Noise'는 아무 일도 안 일어나요.
let soundClf = null, soundOn = false, soundNote = '';
function soundUrl() { return ($('tmSound') && $('tmSound').value.trim()) || QS.get('sound') || CONFIG.TM_SOUND_URL || ''; }
function startSound() {
  const url = soundUrl(); stopSound(); if (!url || !(window.ml5 && ml5.soundClassifier)) return;
  const model = /model\.json$/.test(url) ? url : url.replace(/\/?$/, '/') + 'model.json';
  try {
    soundClf = ml5.soundClassifier(model, { probabilityThreshold: 0.5 }, () => { soundOn = true; soundNote = '목소리 모델 준비됐어요'; try { soundClf.classifyStart(onSound); } catch (e) { soundNote = '목소리 모델 시작 실패'; } });
  } catch (e) { console.warn('목소리 모델을 못 불러왔어요', e); soundNote = '목소리 모델을 못 불러왔어요'; soundClf = null; }
}
function stopSound() { try { if (soundClf && soundClf.classifyStop) soundClf.classifyStop(); } catch (e) { } soundClf = null; soundOn = false; }
function onSound(a, b) {
  let r = Array.isArray(a) ? a : (Array.isArray(b) ? b : (a && a.label ? [a] : null)); if (!r || !r.length || !started) return;
  r = r.slice().sort((x, y) => y.confidence - x.confidence); const top = r[0], lb = String(top.label).trim().toLowerCase();
  if (CONFIG.SOUND_IDLE.some(n => lb.includes(n))) { soundNote = '조용해요'; return; }
  const M = CONFIG.SOUND_MAP; let act = M[lb];                                          // 목소리 모델은 자기 이름표(SOUND_MAP)로만 읽어요
  if (!act) { const hit = Object.keys(M).filter(n => n.length >= 2 && lb.includes(n.toLowerCase())).sort((x, y) => y.length - x.length)[0]; if (hit) act = M[hit]; }
  if (!act) { soundNote = '모르는 이름 "' + top.label + '" → config.js SOUND_MAP'; return; }
  soundNote = act + ' ' + Math.round(top.confidence * 100) + '%';
  if ((CONFIG.DISABLED || []).includes(act) || top.confidence < CONFIG.SOUND_CONF) return;
  if (Date.now() - (lastFire[act] || 0) < CONFIG.COOLDOWN_MS) return;
  lastFire[act] = Date.now(); why = '✓ ' + act + ' 인정! (목소리)'; trigger(act);
}
// ── 손뼉(소리) · 손 흔들기(움직임) 도우미 ─────────────────────
// 손뼉은 사진 모델이 못 들어서 마이크 소리로 잡아요. 짧고 큰 소리가 CLAP_COUNT번 연달아 나면 손뼉으로 인정해요.
let micCtx = null, micAn = null, micBuf = null, micStream = null, micAvg = 0.01, micHits = [], micLvl = 0, micTimer = null;
function feedLevel(rms, now) {                         // rms: 지금 소리 크기(0~1). 손뼉이면 true
  const loud = rms > CONFIG.CLAP_LEVEL && rms > micAvg * CONFIG.CLAP_JUMP;
  micAvg = micAvg * 0.96 + rms * 0.04;                 // 평소 소리 크기(천천히 따라가요)
  if (!loud) return false;
  if (micHits.length && now - micHits[micHits.length - 1] < 120) return false;   // 한 번의 짝 소리를 두 번으로 세지 않기
  micHits = micHits.filter(t => now - t < CONFIG.CLAP_WINDOW_MS); micHits.push(now);
  if (micHits.length >= CONFIG.CLAP_COUNT) { micHits = []; return true; }
  return false;
}
async function startMic() {
  if (!CONFIG.CLAP_BY_MIC || micStream) return;
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    micCtx = new (window.AudioContext || window.webkitAudioContext)();
    micAn = micCtx.createAnalyser(); micAn.fftSize = 1024; micBuf = new Float32Array(micAn.fftSize);
    micCtx.createMediaStreamSource(micStream).connect(micAn);
    micTimer = setInterval(() => {
      if (!started || !micAn) return;
      micAn.getFloatTimeDomainData(micBuf);
      let sum = 0; for (let i = 0; i < micBuf.length; i++) sum += micBuf[i] * micBuf[i];
      micLvl = Math.sqrt(sum / micBuf.length);
      if (!(CONFIG.DISABLED || []).includes('clap') && feedLevel(micLvl, Date.now()) && Date.now() - (lastFire.clap || 0) > CONFIG.COOLDOWN_MS) { lastFire.clap = Date.now(); trigger('clap'); }
    }, 25);
  } catch (e) { console.warn('마이크를 못 켰어요', e); }
}
function stopMic() {
  try { clearInterval(micTimer); if (micStream) micStream.getTracks().forEach(t => t.stop()); if (micCtx) micCtx.close(); } catch (e) { }
  micCtx = micAn = micStream = micTimer = null; micHits = [];
}
// ── 포즈 모델(ml5 bodyPose) : 머리 위로 손 들기 ────────────────
// 사진 모델 말고 몸의 관절 위치(눈 · 어깨 · 손목)를 직접 읽어요. 손목이 눈보다 확실히 위에 있으면 '손 들기'예요. 따로 학습할 필요가 없어요.
// 인식 모델을 쉬지 않고 돌리면 화면이 버벅여요 → 정한 횟수만큼만 돌려요 (창이 숨겨지면 쉬어요)
function throttle(model, cb, fps) {
  const loop = async () => {
    if (!model || (model !== bodyPose && model !== handPose)) return;   // 모델을 끄거나 바꾸면 멈춰요
    try { if (!document.hidden && video && video.elt && video.elt.videoWidth) cb(await model.detect(video)); } catch (e) { }
    setTimeout(loop, 1000 / fps);
  };
  loop();
}
let bodyPose = null, poseKp = null, poseHold = 0, poseWhy = '';
function startPose() {
  const needRaise = CONFIG.POSE_RAISE && !(CONFIG.DISABLED || []).includes('raise');
  if ((!needRaise && !CONFIG.SLEEP_AUTO && CONFIG.GESTURE_ENGINE === 'tm') || bodyPose || !(window.ml5 && ml5.bodyPose)) return;
  try {
    bodyPose = ml5.bodyPose('MoveNet', { flipped: true }, () => { throttle(bodyPose, onPoses, CONFIG.POSE_FPS || 2); });   // 어깨(자리 비움)만 보면 돼서 1초에 2번
  } catch (e) { console.warn('포즈 모델을 못 불러왔어요', e); bodyPose = null; }
}
function stopPose() { try { if (bodyPose && bodyPose.detectStop) bodyPose.detectStop(); } catch (e) { } bodyPose = null; poseKp = null; poseHold = 0; poseWhy = ''; sleepSince = 0; sleepLast = null; sleepEma = 0; autoSleep = false; }
// ── 손 인식: 모델을 따로 학습하지 않고 손 21점(ml5 handPose)과 규칙으로 읽어요 ─────────────
// 열손(3) = 양손을 쫙 폄 · 손들기(2) = 한 손을 펴서 눈보다 위로 · 돌아가기(1) = 주먹을 쥐고 엄지만 뻗음.
// 거울 모드라 왼손/오른손이 뒤바뀌어 보여서, 어느 손인지는 따지지 않고 모양과 높이만 봐요.
let handPose = null, handsNow = [], handOK = false, handWhy = '', handAct = '';
const HAND_KO = { ten: '열손', raise: '손들기', back: '돌아가기' };
function loadScript(src) { return new Promise((ok, no) => { const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = no; document.head.appendChild(e); }); }
async function startHands() {
  if (CONFIG.GESTURE_ENGINE === 'tm' || handPose || !(window.ml5 && ml5.handPose)) return;
  const opt = { maxHands: 2, flipped: true }, rt = QS.get('handrt') || CONFIG.HAND_RUNTIME;   // handrt·handpath: 시험용
  if (rt) opt.runtime = rt; if (QS.get('handpath')) opt.solutionPath = QS.get('handpath');
  try {
    if (rt === 'mediapipe' && !window.Hands) await loadScript((opt.solutionPath || 'https://cdn.jsdelivr.net/npm/@mediapipe/hands') + '/hands.js');   // mediapipe 방식은 이 파일이 먼저 있어야 해요
    const hp = ml5.handPose(opt, () => {
      if (!hp.model) { console.warn('손 모델을 못 불러왔어요 (인터넷이 막혔나요? config.js HAND_RUNTIME 을 "mediapipe" 로 바꿔 보세요)'); lastLabel = '손 모델 못 불러옴'; return; }
      handOK = true; tmReady = true; if (handPose) throttle(handPose, onHands, CONFIG.HAND_FPS || 12);   // 손은 1초에 12번 (2초 유지 동작엔 충분)
    });
    handPose = hp;
  } catch (e) { console.warn('손 모델을 못 불러왔어요', e); handPose = null; lastLabel = '손 모델 못 불러옴'; }
}
function stopHands() { try { if (handPose && handPose.detectStop) handPose.detectStop(); } catch (e) { } handPose = null; handsNow = []; handOK = false; handAct = ''; handWhy = ''; }
const handUse = () => !!(handPose && handOK);
function vidSize() { const e = video && video.elt; return { vw: (e && e.videoWidth) || 320, vh: (e && e.videoHeight) || 240 }; }   // 모델이 돌려주는 좌표는 카메라 원래 크기 기준이에요
function handShape(h) {                                   // 손 하나의 모양: 손가락 펴짐 정도(손목~끝 / 손목~뿌리), 엄지가 뻗었는지, 손목 위치
  const k = h && h.keypoints; if (!k || k.length < 21) return null;
  const D = (a, b) => Math.hypot(k[a].x - k[b].x, k[a].y - k[b].y), palm = Math.max(D(0, 9), 1e-6);
  const ext = [[5, 8], [9, 12], [13, 16], [17, 20]].map(([m, t]) => D(0, t) / Math.max(D(0, m), 1e-6));
  return { ext, open: ext.filter(v => v > CONFIG.HAND_OPEN).length, curled: ext.filter(v => v < CONFIG.HAND_CURL).length, thumb: D(4, 17) / palm, wrist: k[0], palm, side: String(h.handedness || '').toLowerCase() };   // side: 'left'|'right' (거울 모드 기준이 아니라 내 실제 손)
}
function raiseRef() {                                     // 손이 '위'인지 재는 기준: 눈 높이(포즈 모델) · 없으면 화면 위쪽 35%
  const g = n => poseKp && poseKp[n] && poseKp[n].confidence > CONFIG.POSE_MIN_CONF ? poseKp[n] : null;
  const le = g('left_eye'), re = g('right_eye'), ls = g('left_shoulder'), rs = g('right_shoulder');
  const eyeY = le && re ? (le.y + re.y) / 2 : (le || re || g('nose') || {}).y;
  if (eyeY === undefined) return null;
  return { eyeY, sw: ls && rs ? Math.abs(ls.x - rs.x) : 80 };
}
function classifyHands(hands) {                           // → 'ten' | 'raise' | 'back' | ''  (+ handWhy 설명)
  const S = hands.map(handShape).filter(Boolean);
  if (!S.length) { handWhy = '손이 안 보여요'; return ''; }
  const ref = raiseRef(), vh = vidSize().vh;
  const up = s => ref ? s.wrist.y < ref.eyeY - CONFIG.POSE_ABOVE * ref.sw : s.wrist.y < vh * 0.35;
  const sideOK = (act, s) => { const w = String((CONFIG.HAND_SIDE || {})[act] || 'any').toLowerCase(); return w === 'any' || !s.side || s.side === w; };   // 돌아가기=왼손 · 손들기=오른손
  const opens = S.filter(s => s.open >= 4), back = S.filter(s => s.curled >= 3 && s.open === 0 && s.thumb > CONFIG.HAND_THUMB && sideOK('back', s));
  handWhy = S.map(s => s.ext.map(v => v.toFixed(1)).join('/') + '·엄지' + s.thumb.toFixed(1)).join(' | ');
  if (opens.length >= 2) return 'ten';                                       // 양손 폄 → 열손 (손들기·전화 기능은 뺐어요)
  if (back.length) return 'back';                                           // 주먹 + 엄지 → 돌아가기
  return '';
}
function onHands(res) {
  handsNow = Array.isArray(res) ? res : [];
  if (!started) return;
  const act = classifyHands(handsNow); handAct = act;
  lastLabel = act ? HAND_KO[act] : ''; lastConf = act ? 0.99 : 0; lastSecond = ''; lastMargin = 1;
  if (CONFIG.GESTURE_ENGINE === 'both' && !act) return;                      // 둘 다 쓸 땐 손 모델은 '봤을 때'만 말해요
  handleLabel(act ? HAND_KO[act] : '그냥', 0.99, undefined, 1);
}
function raiseFromKeypoints(kp) {                      // kp: {이름: {x, y, confidence}} → 손 든 쪽 ('왼'/'오른') 또는 ''
  const g = n => kp[n] && kp[n].confidence > CONFIG.POSE_MIN_CONF ? kp[n] : null;
  const le = g('left_eye'), re = g('right_eye'), ls = g('left_shoulder'), rs = g('right_shoulder');
  const eyeY = le && re ? (le.y + re.y) / 2 : (le || re || g('nose') || {}).y;
  if (eyeY === undefined) return '';
  const sw = ls && rs ? Math.abs(ls.x - rs.x) : 80;     // 어깨 너비를 '몸 크기' 기준으로 써요
  const up = n => { const w = g(n); return w && w.y < eyeY - CONFIG.POSE_ABOVE * sw; };
  const l = up('left_wrist'), r = up('right_wrist');
  return l && r ? '양' : l ? '왼' : r ? '오른' : '';
}
function onPoses(res) {
  const p = res && res[0]; if (!p || !p.keypoints) { poseKp = null; poseHold = 0; return; }
  const kp = {}; p.keypoints.forEach(k => { kp[k.name] = k; }); poseKp = kp;
  updateMotion(); trackSleep(kp);
  if (!CONFIG.POSE_RAISE || handUse() || (CONFIG.DISABLED || []).includes('raise')) return;   // 손 모델이 일하는 동안은 포즈로 손들기를 따로 안 봐요
  const side = raiseFromKeypoints(kp);
  if (!side) { poseHold = 0; return; }
  poseHold++; poseWhy = side + '손 들기 ' + Math.min(poseHold, CONFIG.POSE_HOLD) + '/' + CONFIG.POSE_HOLD;
  if (poseHold >= CONFIG.POSE_HOLD && Date.now() - (lastFire.raise || 0) > CONFIG.COOLDOWN_MS) { lastFire.raise = Date.now(); poseHold = 0; why = '✓ raise 인정! (포즈)'; trigger('raise'); }
}
// 졸음 의심: 따로 학습시키지 않고 숫자로 재요. 고개를 숙였는데(코가 어깨선 근처 · 얼굴이 안 보임) 코 · 어깨 · 손목이 오래 거의 안 움직이면 '졸음 의심'이에요.
// 필기를 하거나 페이지를 넘기면 손목이 움직이니까 공부 중인 사람은 걸리지 않아요.
function trackSleep(kp) {
  if (!CONFIG.SLEEP_AUTO || !started) return;
  const now = Date.now(), g = n => kp[n] && kp[n].confidence > CONFIG.POSE_MIN_CONF ? kp[n] : null;
  const ls = g('left_shoulder'), rs = g('right_shoulder');
  if (!ls || !rs) { sleepSince = 0; sleepWhy = '어깨가 안 보여요'; return; }          // 화면 밖이면 졸음으로 보지 않아요
  const sw = Math.abs(ls.x - rs.x) || 80, sy = (ls.y + rs.y) / 2, nose = g('nose'), le = g('left_eye'), re = g('right_eye');
  const headY = nose ? nose.y : (le && re ? (le.y + re.y) / 2 : null);
  const drop = headY === null ? 9 : (headY - sy) / sw;                                 // 앉아 있으면 약 -0.6, 숙이면 0 가까이, 엎드리면 얼굴이 안 보여요
  const down = drop > CONFIG.SLEEP_DROP;
  if (now - sleepAt >= 500) {                                                          // 0.5초마다 코 · 어깨 · 손목이 얼마나 움직였나 (어깨 너비 기준)
    const cur = {}; ['nose', 'left_wrist', 'right_wrist', 'left_shoulder', 'right_shoulder'].forEach(n => { const k = g(n); if (k) cur[n] = [k.x, k.y]; });
    if (sleepLast) { let sum = 0, c = 0; for (const n in cur) if (sleepLast[n]) { sum += Math.hypot(cur[n][0] - sleepLast[n][0], cur[n][1] - sleepLast[n][1]) / sw; c++; } if (c) sleepEma = sleepEma * 0.6 + (sum / c) * 0.4; }
    sleepLast = cur; sleepAt = now;
  }
  const still = sleepEma < CONFIG.SLEEP_MOVE && motionNow < CONFIG.SLEEP_MOTION;
  const eyesOpen = faceOK && faceNow && now - faceT < 1500 && faceNow.ear >= eyeThr;          // 책을 보느라 고개를 숙인 건 눈이 떠 있으니 졸음이 아니에요
  const cond = down && still && !eyesOpen && me.zone === 'study' && now > sleepBlockUntil && me.state !== 'away';
  if (cond) { lastCondAt = now; if (!sleepSince) sleepSince = now; } else if (now - lastCondAt > 2500) sleepSince = 0;
  const el = sleepSince ? (now - sleepSince) / 1000 : 0;
  sleepWhy = (down ? '고개 숙임' : '고개 듦') + (still ? ' · 가만히' : ' · 움직임') + (el ? ' ' + Math.floor(el) + '/' + CONFIG.SLEEP_SECONDS + '초' : '');
  if (el >= CONFIG.SLEEP_SECONDS && me.state === 'study') { me.state = 'sleep'; autoSleep = true; why = '졸음 의심'; }
  if (autoSleep && me.state === 'sleep' && !cond && now - lastCondAt > 3000) { me.state = 'study'; autoSleep = false; sleepSince = 0; }   // 고개를 들거나 움직이면 다시 공부 중
}
// ── 손들기 = 전화 연결 ─────────────────────────────────────────────────────────────────────
// 오른손을 들면(또는 6번 키) 내 목소리가 친구들에게 바로 들려요. 다시 한 번 들면 끝나고, CALL_MAX_S 가 지나면 저절로 끝나요.
// 브라우저끼리 바로 소리를 주고받는 WebRTC(서버를 거치지 않아요)이고, 연결 신호만 p5.party 로 주고받아요. 말하는 사람 → 듣는 사람 한 방향이라 서로 동시에 말해도 꼬이지 않아요.
let blockedAud = {}; window.addEventListener('pointerdown', () => { Object.keys(blockedAud).forEach(k => { blockedAud[k].play().catch(() => { }); delete blockedAud[k]; }); });
let callStream = null, tx = {}, rx = {}, rxAudio = {}, callTimer = 0, rtcQ = {};
function rtcSend(d) { if (DEMO) { if (window.__rtcOut) window.__rtcOut(d); return; } partyEmit('rtc', d); }
const rtcNew = () => new RTCPeerConnection({ iceServers: CONFIG.ICE_SERVERS });
(function loadTurn() {                                                    // 다른 와이파이·폰 핫스팟끼리도 이어지게 TURN 서버 주소를 받아와요 (Cloudflare)
  if (!CONFIG.TURN_URL) return;
  fetch(CONFIG.TURN_URL, { cache: 'no-store' }).then(r => r.json()).then(j => {
    const s = j && j.iceServers; const arr = Array.isArray(s) ? s : s ? [s] : [];
    if (arr.length) { CONFIG.ICE_SERVERS = CONFIG.ICE_SERVERS.concat(arr); console.log('[연결] TURN 준비됨'); }
  }).catch(e => console.warn('[연결] TURN 못 받음', e));
})();
// 꾹 눌러 말하기: 들어오면 친구마다 소리 연결을 미리 맺어 두고(마이크는 꺼둔 채), 버튼을 누르는 동안만 마이크를 켜요 → 누르자마자 바로 들려요
let micReady = null, txAt = {};
function getMic() {
  if (callStream) return Promise.resolve(callStream);
  if (micReady) return micReady;
  micReady = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    .then(st => { callStream = st; st.getAudioTracks().forEach(t => t.enabled = false); callSync(); return st; })
    .catch(e => { micReady = null; throw e; });
  return micReady;
}
async function startCall() {
  if (!CONFIG.CALL || me.talkAt || !started) return;
  me.talkAt = Date.now();
  try { await getMic(); } catch (e) { me.talkAt = 0; showToast('마이크', '마이크를 못 켜서 말을 전할 수 없어요'); return; }
  if (!me.talkAt) return;
  callStream.getAudioTracks().forEach(t => t.enabled = true);
  callSync(); clearTimeout(callTimer); callTimer = setTimeout(endCall, CONFIG.CALL_MAX_S * 1000);
}
function callSync() {                                                     // 친구마다 연결이 살아 있는지 보고, 끊겼으면 다시 맺어요
  if (!callStream || !started) return;
  const now = Date.now(), here = players().filter(g => g.idx !== me.idx && !g.bot).map(g => g.idx);
  here.forEach(to => {
    const pc = tx[to], st = pc && pc.connectionState;
    if (!pc || st === 'failed' || st === 'closed' || (st !== 'connected' && now - (txAt[to] || 0) > 15000)) makeTx(to);
  });
  Object.keys(tx).forEach(to => { if (!here.includes(+to)) { try { tx[to].close(); } catch (e) { } delete tx[to]; } });
}
async function makeTx(to) {
  if (tx[to]) { try { tx[to].close(); } catch (e) { } }
  const pc = rtcNew(); tx[to] = pc; txAt[to] = Date.now(); rtcQ['t' + to] = [];
  callStream.getTracks().forEach(t => pc.addTrack(t, callStream));
  pc.onicecandidate = e => { if (e.candidate) rtcSend({ to, from: me.idx, t: 'tx', c: e.candidate.toJSON() }); };
  pc.onconnectionstatechange = () => rtcLog('소리→' + PEOPLE[to].name, pc.connectionState);
  try { const off = await pc.createOffer(); await pc.setLocalDescription(off); rtcSend({ to, from: me.idx, t: 'offer', sdp: off.sdp }); } catch (e) { console.warn('연결 실패', e); }
}
const rtcState = {};
function rtcLog(k, st) { rtcState[k] = st; console.log('[연결]', k, st); if (st === 'failed') showToast('연결', k.replace('→', ' → ') + ' 연결이 막혔어요 · 다시 시도할게요', 3000); }
async function onRtc(d) {
  if (!d || d.to !== me.idx || d.from === me.idx) return;
  if (String(d.t)[0] === 'v') return onVid(d);
  const f = d.from;
  try {
    if (d.t === 'offer') {
      closeRx(f); const pc = rtcNew(); rx[f] = pc; rtcQ['r' + f] = [];
      pc.onconnectionstatechange = () => rtcLog(PEOPLE[f].name + '→소리', pc.connectionState);
      pc.ontrack = e => { const a = rxAudio[f] || (rxAudio[f] = new Audio()); a.srcObject = e.streams[0] || new MediaStream([e.track]); a.muted = me.muted; a.play().catch(() => { blockedAud[f] = a; showToast('소리가 막혔어요', '화면을 한 번 눌러주세요 (Safari)', 3500); }); };
      pc.onicecandidate = e => { if (e.candidate) rtcSend({ to: f, from: me.idx, t: 'rx', c: e.candidate.toJSON() }); };
      await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp }); await drainQ('r' + f, pc);
      const ans = await pc.createAnswer(); await pc.setLocalDescription(ans); rtcSend({ to: f, from: me.idx, t: 'answer', sdp: ans.sdp });
    } else if (d.t === 'answer') { const pc = tx[f]; if (pc) { await pc.setRemoteDescription({ type: 'answer', sdp: d.sdp }); await drainQ('t' + f, pc); } }
    else if (d.t === 'tx' || d.t === 'rx') {
      const pc = d.t === 'tx' ? rx[f] : tx[f], q = rtcQ[(d.t === 'tx' ? 'r' : 't') + f];
      if (pc && pc.remoteDescription) await pc.addIceCandidate(d.c); else if (q) q.push(d.c);
    } else if (d.t === 'end') closeRx(f);
  } catch (e) { console.warn('음성 연결 오류', e); }
}
async function drainQ(k, pc) { const q = rtcQ[k] || []; rtcQ[k] = []; for (const c of q) { try { await pc.addIceCandidate(c); } catch (e) { } } }
function closeRx(f) { if (rx[f]) { try { rx[f].close(); } catch (e) { } delete rx[f]; } if (rxAudio[f]) { rxAudio[f].pause(); rxAudio[f].srcObject = null; delete rxAudio[f]; } }
function endCall() {                                                     // 손 떼면 마이크만 꺼요 (연결은 그대로 둬서 다음에 바로 들려요)
  clearTimeout(callTimer); me.talkAt = 0;
  if (callStream) callStream.getAudioTracks().forEach(t => t.enabled = false);
}
function dropCall() {
  endCall(); Object.keys(tx).forEach(to => { try { tx[to].close(); } catch (e) { } rtcSend({ to: +to, from: me.idx, t: 'end' }); delete tx[to]; });
  if (callStream) { callStream.getTracks().forEach(t => t.stop()); callStream = null; } micReady = null;
  
}
function hangUpAll() { dropCall(); Object.keys(rx).forEach(closeRx); }
const talking = g => g.talkAt && Date.now() - g.talkAt < (CONFIG.CALL_MAX_S + 4) * 1000;
function drawCallBanner() {
  const t = players().filter(talking); if (!t.length) return;
  const mine = t.some(g => g.idx === me.idx), others = t.filter(g => g.idx !== me.idx);
  const txt = (mine ? '🎙 내가 말하는 중 ' + Math.max(0, CONFIG.CALL_MAX_S - Math.floor((Date.now() - me.talkAt) / 1000)) + '초 (손 떼면 끝)' : '') + (mine && others.length ? '  ·  ' : '') + (others.length ? '📞 ' + others.map(g => PEOPLE[g.idx].name).join(', ') + ' 말하는 중' + (me.muted ? ' (음소거라 안 들려요)' : '') : '');
  pill(width / 2 - (textW(txt, 15) + 32) / 2, 126, txt, { size: 15, h: 32, pad: 16, bg: mine ? '#FFE14D' : '#FFFFFF' });
}
function botTalk(now) {                                                   // 데모: 가끔 친구가 손을 들고 말하는 척 (소리는 없어요)
  if (!DEMO || PRESENT || !CONFIG.BOT_TALK_MS) return;
  bots.forEach(b => { if (b.talkAt && now - b.talkAt > 6000) b.talkAt = 0; });
  if (!botTalk.next) botTalk.next = now + 20000;
  if (now < botTalk.next) return; botTalk.next = now + CONFIG.BOT_TALK_MS[0] + Math.random() * (CONFIG.BOT_TALK_MS[1] - CONFIG.BOT_TALK_MS[0]);
  const b = bots.filter(x => !x.out && x.zone === 'study' && x.state === 'study')[0]; if (b) { b.handAt = now; b.talkAt = now; }
}
// ── 캐릭터를 누르면 그 친구의 캠 ───────────────────────────────────────────────────────────
// 친구 캐릭터를 누르면 그 친구 브라우저와 영상 연결(WebRTC)을 맺어 작은 창으로 보여줘요. 서버를 거치지 않아요.
// 보이는 쪽에는 '○○이 내 캠을 보고 있어요' 알림과 표시가 계속 떠요. 설정에서 '내 캠 보여주기'를 끄면 아무도 못 봐요. 내 캐릭터를 누르면 내 캠이 보여요.
const hitBoxes = {};
let vtx = {}, vrx = {}, vq = {}, camWatchers = {}, camShown = -1, camTimer = 0;
let camAllow = lsGet('gs_camview', 'on') !== 'off';
function noteHit(i, x, y, w, h) {                                     // 지금 그린 캐릭터가 화면에서 차지하는 자리(CSS px)를 기억해요
  const m = drawingContext.getTransform(), pd = pixelDensity(), P = (X, Y) => [(m.a * X + m.c * Y + m.e) / pd, (m.b * X + m.d * Y + m.f) / pd];
  const a = P(x, y), b = P(x + w, y + h); hitBoxes[i] = { x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]) };
}
function onCanvasClick(e) {
  if (!started || !CONFIG.CAM_VIEW || (e.target && e.target.tagName !== 'CANVAS')) return;
  const r = e.target.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  for (const k in hitBoxes) { const b = hitBoxes[k]; if (mx >= b.x0 && mx <= b.x1 && my >= b.y0 && my <= b.y1 && players().some(g => g.idx === +k)) { toggleTile(+k); return; } }
}
function camBox(name, stream, note) {
  $('camViewName').textContent = name; $('camViewNote').textContent = note || '';
  const v = $('camViewVid'); if (stream !== undefined) { v.srcObject = stream; if (stream) v.play().catch(() => { }); }
  $('camView').classList.add('show');
}
function closeCam(sendStop) {
  clearTimeout(camTimer); const was = camShown; camShown = -1;
  if (was >= 0 && was !== me.idx) { if (sendStop) rtcSend({ to: was, from: me.idx, t: 'vstop' }); closeVrx(was); }
  $('camViewVid').srcObject = null; $('camView').classList.remove('show');
}
function openCam(i) {
  if (camShown === i) { closeCam(true); return; }
  if (camShown >= 0) closeCam(true);
  const name = PEOPLE[i].name;
  if (i === me.idx) {
    const st = video && video.elt && video.elt.srcObject;
    if (!st) { showToast('캠', '내 카메라가 꺼져 있어요'); return; }
    camShown = i; camBox(name + ' (나)', st, '내 모습이에요 · 친구에게 영상이 가는 건 아니에요'); return;
  }
  const g = players().find(x => x.idx === i);
  if (!g || g.bot) { showToast('캠', name + '은 연습용 친구라 캠이 없어요'); return; }
  camShown = i; camBox(name, null, '연결하는 중…'); rtcSend({ to: i, from: me.idx, t: 'vreq' });
  clearTimeout(camTimer); camTimer = setTimeout(() => { if (camShown === i && !$('camViewVid').srcObject) { $('camViewNote').textContent = '연결이 안 돼요 (친구가 캠을 꺼뒀거나 네트워크가 막혔어요)'; } }, 9000);
  camAutoClose(i);
}
let camT = {}, camBaseS = 0;                                                         // 캐릭터마다 따로 뜨는 캠 (캐릭터 바로 아래)
function stripSet(i, stream) {                                        // 친구 영상이 도착하면 그 칸에 붙여요
  const t = camT[i]; if (!t || !stream) return; const v = t.querySelector('video');
  v.srcObject = stream; v.play().catch(() => { }); t.classList.add('live');
}
function openTile(i) {
  if (!started || camT[i]) return; if (camShown >= 0) closeCam(true);
  const g = players().find(x => x.idx === i); if (!g) return;
  if (g.bot && i !== me.idx) { showToast('캠', PEOPLE[i].name + '은 연습용 친구라 캠이 없어요'); return; }
  const t = document.createElement('div'); t.className = 'camTile';
  t.innerHTML = '<div class="cvBox"><video autoplay playsinline muted></video><button type="button" aria-label="닫기">✕</button></div>';
  t.querySelector('button').addEventListener('click', () => closeTile(i)); document.body.appendChild(t); camT[i] = t;
  if (i === me.idx) { const st = video && video.elt && video.elt.srcObject; if (!st) { closeTile(i, true); showToast('캠', '내 카메라가 꺼져 있어요'); return; } t.querySelector('video').classList.add('mirror'); stripSet(i, st); return; }
  rtcSend({ to: i, from: me.idx, t: 'vreq' });
  setTimeout(() => { if (camT[i] && !camT[i].classList.contains('live')) { closeTile(i); showToast('캠', PEOPLE[i].name + ' 캠이 연결이 안 돼요'); } }, 10000);
}
function closeTile(i, quiet) {
  const t = camT[i]; if (!t) return; delete camT[i];
  if (i !== me.idx) { rtcSend({ to: i, from: me.idx, t: 'vstop' }); closeVrx(i); }
  t.querySelector('video').srcObject = null; t.remove();
}
function toggleTile(i) { camT[i] ? closeTile(i) : openTile(i); }
function toggleAllTiles() { const any = Object.keys(camT).length; if (any) Object.keys(camT).forEach(k => closeTile(+k)); else players().forEach(g => { if (!g.bot || g.idx === me.idx) openTile(g.idx); }); }
function closeStrip() { Object.keys(camT).forEach(k => closeTile(+k)); }
function placeTiles() {                                               // 원래 캠 창(260px) 그대로, 각자 캐릭터 아래에 · 겹치면 옆으로 비켜요
  const cv = document.querySelector('canvas'); const r = cv ? cv.getBoundingClientRect() : { left: 0, top: 0 };
  const gap = 8, W = Math.round(Math.max(150, Math.min(230, 240 * (camBaseS || 0.8) - gap))), list = [];   // 공부 자리 간격(240)에 맞춘 고정 크기 · 창 크기가 바뀔 때만 달라져요
  for (const k in camT) {
    const t = camT[k], b = hitBoxes[k]; if (!b) { t.style.display = 'none'; continue; }
    const tx = r.left + (b.x0 + b.x1) / 2 - W / 2, ty = r.top + b.y1 + 54;   // 캐릭터가 들썩여도 캠 창은 가만히
    if (t._x === undefined || Math.abs(tx - t._x) > 150 || Math.abs(ty - t._y) > 150) { t._x = tx; t._y = ty; t._dx = tx; t._dy = ty; }
    t._x += (tx - t._x) * 0.04; t._y += (ty - t._y) * 0.04;
    if (Math.abs(t._x - t._dx) > 4) t._dx = t._x; if (Math.abs(t._y - t._dy) > 4) t._dy = t._y;
    list.push(t);
  }
  list.sort((a, b) => a._dx - b._dx);
  const xs = list.map(t => t._dx);
  for (let n = 1; n < xs.length; n++) if (Math.abs(list[n]._dy - list[n - 1]._dy) < 200 && xs[n] < xs[n - 1] + W + gap) xs[n] = xs[n - 1] + W + gap;
  if (xs.length) { const over = xs[xs.length - 1] + W + 12 - window.innerWidth; if (over > 0) for (let n = 0; n < xs.length; n++) xs[n] -= over; const under = 12 - xs[0]; if (under > 0) for (let n = 0; n < xs.length; n++) xs[n] += under; }
  list.forEach((t, n) => { t.style.display = 'block'; t.style.width = W + 'px'; t.style.left = Math.round(xs[n]) + 'px'; t.style.top = Math.round(Math.min(t._dy, window.innerHeight - t.offsetHeight - 12)) + 'px'; });
  requestAnimationFrame(placeTiles);
}
requestAnimationFrame(placeTiles);
function camAutoClose(i) { setTimeout(() => { if (camShown === i) closeCam(true); }, CONFIG.CAM_VIEW_S * 1000); }
function closeVrx(f) { if (vrx[f]) { try { vrx[f].close(); } catch (e) { } delete vrx[f]; } }
function closeVtx(to, notify) { if (vtx[to]) { try { vtx[to].close(); } catch (e) { } delete vtx[to]; } if (camWatchers[to]) { delete camWatchers[to]; } if (notify) rtcSend({ to: +to, from: me.idx, t: 'vend' }); }
async function onVid(d) {
  const f = d.from;
  try {
    if (d.t === 'vreq') {                                              // 친구가 내 캠을 보고 싶어 해요
      const st = video && video.elt && video.elt.srcObject;
      if (!camAllow || !CONFIG.CAM_VIEW || !st) { rtcSend({ to: f, from: me.idx, t: 'vdeny', why: !st ? 'off' : 'blocked' }); return; }
      closeVtx(f, false); const pc = rtcNew(); vtx[f] = pc; vq['t' + f] = [];
      st.getVideoTracks().forEach(t => pc.addTrack(t, st));
      pc.onicecandidate = e => { if (e.candidate) rtcSend({ to: f, from: me.idx, t: 'vtx', c: e.candidate.toJSON() }); };
      const off = await pc.createOffer(); await pc.setLocalDescription(off);
      try { const sn = pc.getSenders()[0], pr = sn.getParameters(); pr.encodings = pr.encodings && pr.encodings.length ? pr.encodings : [{}]; pr.encodings[0].maxBitrate = 250000; await sn.setParameters(pr); } catch (e) { }
      rtcSend({ to: f, from: me.idx, t: 'voffer', sdp: off.sdp });
      camWatchers[f] = Date.now(); showToast('내 캠', PEOPLE[f].name + '이 내 캠을 보고 있어요', 3500);
    } else if (d.t === 'vdeny') {
      if (camShown === f) { $('camViewNote').textContent = d.why === 'off' ? PEOPLE[f].name + '의 카메라가 꺼져 있어요' : PEOPLE[f].name + '이 캠 보여주기를 꺼뒀어요'; }
      if (camT[f]) { closeTile(f, true); showToast('캠', d.why === 'off' ? PEOPLE[f].name + '의 카메라가 꺼져 있어요' : PEOPLE[f].name + '이 캠 보여주기를 꺼뒀어요'); }
    } else if (d.t === 'voffer') {
      const toStrip = !!camT[f]; if (camShown !== f && !toStrip) return;
      closeVrx(f); const pc = rtcNew(); vrx[f] = pc; vq['r' + f] = [];
      pc.ontrack = e => { const st = e.streams[0] || new MediaStream([e.track]); if (toStrip) stripSet(f, st, ''); else camBox(PEOPLE[f].name, st, '친구 눈치 보며 잠깐만 봐요 · 다시 누르면 닫혀요'); };
      pc.onicecandidate = e => { if (e.candidate) rtcSend({ to: f, from: me.idx, t: 'vrx', c: e.candidate.toJSON() }); };
      await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp }); await drainQ2('r' + f, pc);
      const ans = await pc.createAnswer(); await pc.setLocalDescription(ans); rtcSend({ to: f, from: me.idx, t: 'vanswer', sdp: ans.sdp });
    } else if (d.t === 'vanswer') { const pc = vtx[f]; if (pc) { await pc.setRemoteDescription({ type: 'answer', sdp: d.sdp }); await drainQ2('t' + f, pc); } }
    else if (d.t === 'vtx' || d.t === 'vrx') {
      const pc = d.t === 'vtx' ? vrx[f] : vtx[f], k = (d.t === 'vtx' ? 'r' : 't') + f;
      if (pc && pc.remoteDescription) await pc.addIceCandidate(d.c); else (vq[k] = vq[k] || []).push(d.c);
    }
    else if (d.t === 'vstop') { closeVtx(f, false); }
    else if (d.t === 'vend') { if (camShown === f) { closeCam(false); showToast('캠', PEOPLE[f].name + '이 캠을 껐어요'); } if (camT[f]) closeTile(f, true); }
  } catch (e) { console.warn('캠 연결 오류', e); }
}
async function drainQ2(k, pc) { const q = vq[k] || []; vq[k] = []; for (const c of q) { try { await pc.addIceCandidate(c); } catch (e) { } } }
function setCamAllow(on, quiet) {
  camAllow = on; try { localStorage.setItem('gs_camview', on ? 'on' : 'off'); } catch (e) { }
  if (!on) Object.keys(vtx).forEach(k => closeVtx(k, true));
  if (!quiet) showToast('내 캠 보여주기', on ? '켰어요 · 친구가 내 캐릭터를 누르면 볼 수 있어요' : '껐어요 · 아무도 못 봐요');
  syncSettings(true);
}
function drawCamWatch() {                                              // 누가 내 캠을 보고 있으면 계속 표시해요
  const ks = Object.keys(camWatchers); if (!ks.length) return;
  const t = '👁 ' + ks.map(k => PEOPLE[k].name).join(', ') + '이 내 캠을 보는 중';
  pill(width / 2 - (textW(t, 14) + 28) / 2, 166, t, { size: 14, h: 28, pad: 14, bg: '#FFD9D9' });
}
// ── 폰 감지: 손에 든 휴대폰(사물 인식 COCO-SSD) + 웃는 얼굴 ─────────────────────────────────
// 카메라에 휴대폰이 PHONE_SECONDS 초 이어서 보이면 '딴짓 중(폰)'. 폰을 보며 웃고 있으면(입꼬리가 평소보다 올라감) PHONE_SMILE_SECONDS 초만에 판정해요.
// 웃기만 하는 건 딴짓이 아니에요(책이 웃길 수도 있으니까요) — 폰이 같이 보일 때만 힌트로 써요. 모델은 처음 한 번 인터넷에서 받아요(수 MB).
let objDet = null, objOK = false, objTimer = 0, phoneAt = 0, phoneConf = 0, smileBase = [], smileNow = 0, smileSince = 0;
async function startObjects() {
  if (!CONFIG.JUDGE_PHONE || objDet || !(window.ml5 && ml5.objectDetector)) return;
  try {
    const od = ml5.objectDetector('cocossd', { base: CONFIG.OBJ_BASE }, () => {
      objOK = true;
      const loop = async () => {
        if (!objDet) return;
        try { if (video && video.elt && video.elt.videoWidth && me.zone === 'study' && !document.hidden) onObjects(await od.detect(video.elt)); } catch (e) { }
        objTimer = setTimeout(loop, 1000 / CONFIG.OBJ_FPS);
      }; loop();
    });
    objDet = od;
  } catch (e) { console.warn('폰 감지 모델을 못 불러왔어요 → 폰 판정만 빠지고 나머지는 돼요', e); objDet = null; }
}
function stopObjects() { clearTimeout(objTimer); objDet = null; objOK = false; phoneAt = 0; }
function onObjects(list) {                                         // 사물 인식 결과 → 휴대폰이 있으면 시각을 기록해요
  const ph = (list || []).filter(o => /cell phone|phone|remote/i.test(o.label || '') && o.confidence >= (/remote/i.test(o.label || '') ? CONFIG.PHONE_CONF + 0.1 : CONFIG.PHONE_CONF)).sort((a, b) => b.confidence - a.confidence)[0];
  if (ph) { phoneAt = Date.now(); phoneConf = ph.confidence; }
}
function smileOf(k) {                                              // 입꼬리 사이가 얼굴 너비의 몇 배인지 (웃으면 커져요)
  const D = (a, b) => Math.hypot(k[a].x - k[b].x, k[a].y - k[b].y); return D(61, 291) / (D(234, 454) || 1);
}
// ── 집중 판정: 졸음 · 딴짓 · 창 나감 · 자리 비움 ───────────────────────────────────────────
// 학습 없이 숫자로 재요. 얼굴(ml5 faceMesh) + 몸(포즈) + 브라우저 창 상태를 합쳐서 '지금 어떤지'를 화면에 보여주고, 오래 이어지면 내 상태를 바꿔요.
//  · 눈 감음: 눈 가로세로 비(EAR)가 평소(최근 2분)의 55%보다 작은 상태가 EYE_SECONDS 이어지면 → 조는 중
//  · 시선 돌림: 코가 얼굴 가운데에서 한쪽으로 LOOK_YAW 넘게 치우친 상태가 LOOK_SECONDS 이어지면 → 딴짓 중
//  · 창 나감: 다른 탭·창을 보고 있으면 WINDOW_AWAY_S 뒤 → 다른 창 보는 중 (이 동안은 공부 시간도 멈춰요)
//  · 안 보임: 얼굴도 어깨도 안 보인 채 GONE_SECONDS → 자리 비움   ·  (고개 숙이고 가만히는 위의 포즈 판정이 따로 봐요)
let faceMesh = null, faceOK = false, faceNow = null, faceT = 0, faceTimer = 0, autoState = '', lastCand = 0, winAway = false, winOutSince = 0;
let earHist = [], eyeBase = [], eyeBaseAt = 0, eyeOpen = 0, eyeFixed = (lsGet('gs_eye_day', '') === todayStr() ? +lsGet('gs_eye', 0) : 0) || 0, eyeCl = eyeFixed ? +lsGet('gs_eye_cl', 0) || 0 : 0, eyeOp = eyeFixed ? +lsGet('gs_eye_op', 0) || 0 : 0, eyeDn = eyeFixed ? +lsGet('gs_eye_dn', 0) || 0 : 0, calib = null, eyeThr = eyeFixed || 0.2, jd = { ear: 0, dev: 0, thr: 0.2 }, jt = {};
async function startFace() {
  if (!CONFIG.JUDGE_FACE || faceMesh || !(window.ml5 && ml5.faceMesh)) return;
  const opt = { maxFaces: 1, flipped: true, refineLandmarks: false }, rt = QS.get('facert') || CONFIG.FACE_RUNTIME;     // facert·facepath: 시험용
  if (rt) opt.runtime = rt; if (QS.get('facepath')) opt.solutionPath = QS.get('facepath');
  try {
    if (rt === 'mediapipe' && !window.FaceMesh) await loadScript((opt.solutionPath || 'https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh') + '/face_mesh.js');
    const fm = ml5.faceMesh(opt, () => {
      if (!fm.model) { console.warn('얼굴 모델을 못 불러왔어요 → 눈 감음·시선 판정만 빠지고 나머지는 돼요'); return; }
      faceOK = true; const loop = async () => { if (!faceMesh) return; try { if (video && video.elt && video.elt.videoWidth) onFace(await fm.detect(video)); } catch (e) { } faceTimer = setTimeout(loop, 1000 / CONFIG.FACE_FPS); }; loop();
    });
    faceMesh = fm;
  } catch (e) { console.warn('얼굴 모델을 못 불러왔어요', e); faceMesh = null; }
}
function stopFace() { clearTimeout(faceTimer); faceMesh = null; faceOK = false; faceNow = null; }
function faceMetrics(k) {                                         // 얼굴 점(468개, MediaPipe 순서) → 눈 감은 정도, 고개 돌린 정도
  if (!k || k.length < 400) return null;
  const D = (a, b) => Math.hypot(k[a].x - k[b].x, k[a].y - k[b].y);
  const ear = ((D(160, 144) + D(158, 153)) / (2 * D(33, 133)) + (D(385, 380) + D(387, 373)) / (2 * D(362, 263))) / 2;
  const w = k[454].x - k[234].x, dev = Math.abs(((k[1].x - k[234].x) / (w || 1)) - 0.5);
  return { ear, dev, smile: smileOf(k) };
}
function onFace(faces) {
  const f = faces && faces[0], m = f && faceMetrics(f.keypoints), now = Date.now();
  if (!m) { faceNow = null; return; }
  earHist.push(m.ear); if (earHist.length > 5) earHist.shift();            // 최근 5번의 중간값으로 봐서, 깜빡임·잠깐 내려다봄·인식 튐에 안 속게 해요
  m.ear = earHist.length >= 3 ? earHist.slice().sort((x, y) => x - y)[Math.floor(earHist.length / 2)] : m.ear;
  faceNow = m; faceT = now; jd.ear = m.ear; jd.dev = m.dev;
  if (calib) calibStep(m.ear, now);
  // 눈 크기 기준: 처음 몇 초의 '뜬 눈' 크기를 잡고, 그 뒤엔 눈을 뜬 것 같은 값으로만 천천히 맞춰요 (오래 감고 있어도 기준이 같이 내려가지 않게). 눈 감음 = 기준의 EYE_RATIO 배보다 작을 때
  if (!eyeOpen) { eyeBase.push(m.ear); if (eyeBase.length >= 20) { const a = eyeBase.slice().sort((x, y) => x - y); eyeOpen = a[Math.floor(a.length * 0.75)]; } }
  else if (m.ear >= eyeOpen * 0.85) eyeOpen = eyeOpen * 0.97 + m.ear * 0.03;
  if (!eyeFixed && eyeOpen) eyeThr = Math.min(CONFIG.EYE_CLOSED_EAR, eyeOpen * CONFIG.EYE_RATIO);
  else if (eyeFixed) eyeThr = eyeFixed;
  jd.thr = eyeThr;
  smileBase.push(m.smile); if (smileBase.length > 600) smileBase.shift();
  const sb = smileBase.slice().sort((a, b) => a - b), med = sb[Math.floor(sb.length / 2)];
  smileNow = smileBase.length > 40 && m.smile > med * CONFIG.SMILE_RATIO ? 1 : 0;      // 평소 입 너비보다 넓어지면 웃는 중
  if (smileNow) { if (!smileSince) smileSince = Date.now(); } else smileSince = 0;
}
const med = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };
let dockT = 0;
function dockWake() { const d = $('dock'); if (!d) return; d.classList.add('wake'); clearTimeout(dockT); dockT = setTimeout(() => d.classList.remove('wake'), 2500); }
addEventListener('mousemove', dockWake, { passive: true }); addEventListener('touchstart', dockWake, { passive: true });
function todayStr() { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function saveEye(v, cl, op, dn) { try { localStorage.setItem('gs_eye', String(v)); localStorage.setItem('gs_eye_day', todayStr()); if (cl && op) { eyeCl = cl; eyeOp = op; eyeDn = dn || 0; localStorage.setItem('gs_eye_cl', String(cl)); localStorage.setItem('gs_eye_op', String(op)); localStorage.setItem('gs_eye_dn', String(dn || 0)); } } catch (e) { } }
function eyeSureThr() {                                            // '확실히 감은 눈' 기준 (졸음은 이 기준으로만 세요)
  if (eyeCl && eyeOp && eyeOp > eyeCl) {
    const t = eyeCl + (eyeOp - eyeCl) * CONFIG.EYE_SURE;
    return eyeDn && eyeDn > eyeCl ? Math.min(t, eyeCl + (eyeDn - eyeCl) * CONFIG.EYE_SURE_DOWN) : t;   // 내려다본 눈 근처까지는 올라가지 않게
  }
  if (eyeFixed) return eyeFixed;                                     // 예전에 맞춘 값만 있을 때
  if (eyeOpen) return Math.min(CONFIG.EYE_CLOSED_EAR, eyeOpen * CONFIG.EYE_SURE_AUTO);
  return CONFIG.EYE_CLOSED_EAR;
}

// ── 오늘 얼굴 맞추기: 들어가자마자 10초 동안 뜬 눈 · 감은 눈 · 손 · 밝기를 재요 ─────────────
// 머리카락이나 옷은 인식에 쓰지 않아요(얼굴 점 468개와 손 점 21개만 봐요). 대신 그날의 조명 · 거리 · 눈 크기가 중요해서 매일 한 번 맞춰요.
let faceCalOn = false, fc = null;
function startFaceCal() {
  if (faceCalOn) return;
  faceCalOn = true; fc = { ph: 'ready', t0: Date.now(), open: [], closed: [], hand: false, light: -1 };
  $('faceCal').classList.add('show'); $('fcSkip').onclick = () => endFaceCal('skip');
  fcReady();
  fc.timer = setInterval(faceCalTick, 100);
}
function fcReady() {                                               // 시작 전: 내가 '시작하기'를 눌러야 재기 시작해요
  fc.ph = 'ready'; fc.open = []; fc.down = []; fc.closed = []; fc.hand = false; fc.light = -1;
  $('fcChk').innerHTML = ''; $('fcVals').textContent = ''; $('fcBig').textContent = ''; $('fcSkip').style.display = '';
  const go = $('fcGo'); go.textContent = '시작하기'; go.classList.remove('sub2'); go.style.display = '';
  go.onclick = () => { if (fc && fc.ph === 'ready') { fc.ph = 'wait'; fc.t0 = Date.now(); go.style.display = 'none'; } };
  fcSay('오늘 얼굴을 맞춰요', '얼굴이 점선 안에 오게 앉고, 준비되면 시작하기를 눌러요. 화면 보기 → 내려다보기 → 눈 감기 → 손 보여 주기 순서예요.', '', 0);
}
function fcSay(msg, sub, step, prog) { $('fcMsg').textContent = msg; if (sub !== null) $('fcSub').textContent = sub; $('fcStep').textContent = step; $('fcProg').style.width = (prog * 100).toFixed(1) + '%'; }
function fcLight() {                                               // 카메라 화면 밝기 (0~255)
  try { const c = document.createElement('canvas'); c.width = 32; c.height = 24; const x = c.getContext('2d'); x.drawImage(video.elt, 0, 0, 32, 24); const d = x.getImageData(0, 0, 32, 24).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; return s / (d.length / 4); } catch (e) { return -1; }
}
const FC_OPEN = 5, FC_DOWN = 5, FC_CLOSED = 4, FC_HAND = 8;
function faceCalTick() {
  if (!fc) return;
  const now = Date.now(), t = (now - fc.t0) / 1000, fresh = faceOK && faceNow && now - faceT < 900;
  const v = $('fcVid'); if (video && video.elt && video.elt.srcObject && v.srcObject !== video.elt.srcObject) v.srcObject = video.elt.srcObject;
  const live = $('fcLive'); live.textContent = !faceOK ? '얼굴 인식 켜는 중' : fresh ? '얼굴 보여요 ✓' : '얼굴이 안 보여요'; live.classList.toggle('no', faceOK && !fresh);
  if (fc.ph === 'ready') { $('fcGo').disabled = !fresh; return; }
  if (fc.ph === 'wait') {
    if (fresh) { fc.ph = 'open'; fc.t0 = now; return; }
    if (t > 20) { fcSay('얼굴 인식을 켜지 못했어요', '카메라를 허용했는지 확인해 주세요. 지금은 자동으로 맞춰 가며 쓸게요.', '', 1); fc.ph = 'end'; setTimeout(() => endFaceCal('fail'), 2600); }
    else fcSay('얼굴을 찾는 중이에요', null, '', 0);
    return;
  }
  if (fc.ph === 'open') {                                          // 평소처럼 화면 보기
    if (t > 0.8 && fresh) fc.open.push(faceNow.ear);
    if (t > 1.5 && fc.light < 0) fc.light = fcLight();
    fcSay('평소처럼 화면을 봐 주세요', '눈을 편하게 뜨고 있어요.', '1 / 4', t / FC_OPEN * 0.3); $('fcBig').textContent = Math.max(1, Math.ceil(FC_OPEN - t));
    if (t >= FC_OPEN) { fc.ph = 'down'; fc.t0 = now; ding(); }
    return;
  }
  if (fc.ph === 'down') {                                          // 필기하듯 내려다보기 (눈은 뜬 채로)
    if (t > 1.2 && fresh) fc.down.push(faceNow.ear);
    fcSay('필기하듯 노트를 내려다봐 주세요', '눈은 뜬 채로, 평소 공부할 때처럼 책상 쪽을 봐요.', '2 / 4', 0.3 + t / FC_DOWN * 0.25); $('fcBig').textContent = Math.max(1, Math.ceil(FC_DOWN - t));
    if (t >= FC_DOWN) { fc.ph = 'closed'; fc.t0 = now; ding(); }
    return;
  }
  if (fc.ph === 'closed') {                                        // 눈 꼭 감기
    if (t > 1.2 && fresh) fc.closed.push(faceNow.ear);
    fcSay('이제 고개를 들고 눈을 꼭 감아 주세요', '띠링 소리가 다시 나면 떠요.', '3 / 4', 0.55 + t / FC_CLOSED * 0.25); $('fcBig').textContent = Math.max(1, Math.ceil(FC_CLOSED - t));
    if (t >= FC_CLOSED) { fc.ph = 'hand'; fc.t0 = now; ding(); }
    return;
  }
  if (fc.ph === 'hand') {                                          // 손 하나 보여 주기 (보이면 바로 넘어가요)
    if (handsNow && handsNow.length) { if (!fc.hand) fc.handAt = now; fc.hand = true; }
    fcSay('한 손을 펴서 카메라에 보여 주세요', handOK ? '손이 보이면 바로 넘어가요.' : '손 인식을 켜는 중이에요.', '4 / 4', 0.8 + Math.min(1, t / FC_HAND) * 0.2); $('fcBig').textContent = fc.hand ? '✓' : '';
    if (t >= FC_HAND || (fc.hand && now - fc.handAt > 1200)) { fc.ph = 'end'; faceCalDone(); }
  }
}
function faceCalDone() {
  const o = med(fc.open), cl = med(fc.closed), eyeOk = fc.open.length >= 5 && fc.closed.length >= 4 && o - cl >= 0.04;
  const dn = fc.down.length >= 4 ? med(fc.down) : 0, downOk = eyeOk && dn && dn - cl >= 0.025, sure = downOk ? Math.min(cl + (o - cl) * CONFIG.EYE_SURE, cl + (dn - cl) * CONFIG.EYE_SURE_DOWN) : cl + (o - cl) * CONFIG.EYE_SURE;
  const dark = fc.light >= 0 && fc.light < 60;
  const chk = [['눈', eyeOk], ['내려다보기', eyeOk ? !!downOk : null], ['손', handOK ? fc.hand : null], ['밝기', fc.light < 0 ? null : !dark]];
  $('fcChk').innerHTML = chk.filter(c => c[1] !== null).map(c => '<span class="' + (c[1] ? 'ok' : 'no') + '">' + c[0] + ' ' + (c[1] ? '✓' : '✗') + '</span>').join('');
  $('fcVals').textContent = fc.open.length && fc.closed.length ? '뜬 눈 ' + o.toFixed(2) + (dn ? ' · 내려다본 눈 ' + dn.toFixed(2) : '') + ' · 감은 눈 ' + cl.toFixed(2) + (eyeOk ? ' → ' + sure.toFixed(2) + '보다 작으면 감은 걸로 봐요' : '') : '';
  let sub = eyeOk ? '이대로 저장할까요? 마음에 안 들면 다시 할 수 있어요.' : '뜬 눈과 감은 눈 차이가 작아서 잘 구분이 안 돼요. 얼굴을 밝게 하고 다시 해 볼까요?';
  if (eyeOk && !downOk) sub += ' 내려다볼 때와 감았을 때 눈이 비슷하게 잡혀서, 필기하다가 잘못 잡힐 수 있어요. 카메라를 조금 낮추거나 다시 해 봐요.';
  if (dark) sub += ' 얼굴이 조금 어두워요.';
  if (handOK && !fc.hand) sub += ' 손은 안 보였어요.';
  fcSay(eyeOk ? '다 쟀어요' : '다시 해 볼까요?', sub, '', 1); $('fcBig').textContent = '';
  fc.result = eyeOk ? { thr: cl + (o - cl) * 0.6, open: o, cl, dn: downOk ? dn : 0 } : null;
  const go = $('fcGo'); go.disabled = false; go.style.display = ''; go.classList.remove('sub2');
  go.textContent = eyeOk ? '확인하고 들어가기' : '이대로 들어가기';
  go.onclick = () => { if (fc && fc.result) { eyeFixed = fc.result.thr; eyeThr = eyeFixed; eyeOpen = fc.result.open; saveEye(eyeFixed, fc.result.cl, fc.result.open, fc.result.dn); } endFaceCal(fc && fc.result ? 'done' : 'auto'); };
  const sk = $('fcSkip'); sk.style.display = ''; sk.textContent = '다시 하기';
  sk.onclick = () => { if (!fc) return; sk.textContent = '건너뛰기'; sk.onclick = () => endFaceCal('skip'); fcReady(); };
}
function endFaceCal(why) {
  if (!fc) return; clearInterval(fc.timer); fc = null; faceCalOn = false;
  $('faceCal').classList.remove('show'); try { $('fcVid').srcObject = null; } catch (e) { }
  $('fcSkip').textContent = '건너뛰기';
  if (why === 'skip') showToast('얼굴 맞추기', '건너뛰었어요 · 설정에서 다시 할 수 있어요', 2600);
  else if (why === 'done') showToast('얼굴 맞추기', '오늘 눈 기준을 저장했어요', 2400);
  else if (why === 'auto') showToast('얼굴 맞추기', '자동으로 맞춰 가며 쓸게요', 2400);
}
function calibEyes() {                                              // 설정의 '눈 감음 맞추기': 눈 뜬 크기와 감은 크기를 직접 재서 기준을 정해요
  if (!faceOK || !faceNow || Date.now() - faceT > 1500) { showToast('눈 맞추기', '얼굴이 안 보여요 · 카메라와 얼굴 모델이 켜졌는지 확인해요', 3000); return; }
  calib = { ph: 0, t0: Date.now(), open: [], closed: [] }; showToast('눈 맞추기', '눈을 뜨고 화면을 봐요 (2초)', 2200);
}
function calibStep(ear, now) {
  const t = (now - calib.t0) / 1000;
  if (calib.ph === 0) { if (t > 0.4) calib.open.push(ear); if (t >= 2.4) { calib.ph = 1; calib.t0 = now; ding(); showToast('눈 맞추기', '이제 눈을 꼭 감고 있어요 (3초)', 3200); } }
  else if (t >= 1.0) { calib.closed.push(ear); if (t >= 4.0) {
    const o = med(calib.open), cl = med(calib.closed); calib = null; ding();
    if (o - cl < 0.04) { showToast('눈 맞추기', '감은 눈을 못 알아봤어요 · 얼굴을 밝게, 카메라 쪽으로 해보세요', 4200); return; }
    eyeFixed = cl + (o - cl) * 0.6; eyeThr = eyeFixed; saveEye(eyeFixed, cl, o);
    showToast('눈 맞추기', '맞췄어요 · 뜬 눈 ' + o.toFixed(2) + ' / 감은 눈 ' + cl.toFixed(2), 4200);
  } }
}
function resetEyes() { eyeFixed = 0; eyeOpen = 0; eyeBase = []; try { localStorage.removeItem('gs_eye'); localStorage.removeItem('gs_eye_day'); eyeCl = 0; eyeOp = 0; eyeDn = 0; } catch (e) { } showToast('눈 맞추기', '자동으로 돌렸어요'); }
function holdCond(key, cond, now, gapMs) {                        // 조건이 이어진 시간(초). gapMs(기본 2.5초) 안쪽으로 끊기는 건 봐줘요
  const o = jt[key] || (jt[key] = { since: 0, last: 0 });
  if (cond) { o.last = now; if (!o.since) o.since = now; } else if (now - o.last > (gapMs || 2500)) o.since = 0;
  return o.since ? (now - o.since) / 1000 : 0;
}
let poseSeenAt = 0;
function judgeStep(now) {
  if (!CONFIG.JUDGE || !started) return;
  const hidden = document.hidden || !document.hasFocus();
  if (hidden) { if (!winOutSince) winOutSince = now; } else winOutSince = 0;
  const tabEl = winOutSince ? (now - winOutSince) / 1000 : 0; winAway = CONFIG.JUDGE_TAB && (tabEl >= CONFIG.WINDOW_AWAY_S || (winAway && hidden));   // 기본은 허용: 다른 창을 봐도 딴짓이 아니에요 (자료 찾기·인강 등)
  const study = me.zone === 'study', fresh = faceNow && now - faceT < 1500;
  if (poseKp && poseKp.left_shoulder && poseKp.left_shoulder.confidence > CONFIG.POSE_MIN_CONF) poseSeenAt = now;
  const poseSeen = !!poseKp && now - poseSeenAt < 2000;
  const eyeRaw = holdCond('eye', study && !hidden && fresh && faceNow.ear < eyeSureThr(), now, CONFIG.EYE_GAP_S * 1000);
  const eyeEl = Math.max(0, eyeRaw - CONFIG.EYE_CONFIRM_S);          // 확실히 감은 게 3초 이어진 뒤부터 12초를 세요
  const lookEl = holdCond('look', CONFIG.JUDGE_LOOK && study && !hidden && fresh && faceNow.dev > CONFIG.LOOK_YAW, now);   // 기본은 꺼짐: 책·노트를 보는 것일 수 있어서
  const goneEl = holdCond('gone', study && !hidden && !fresh && !poseSeen && (faceOK || !!poseKp), now);
  const phoneVis = study && !hidden && now - phoneAt < 2500, smiling = smileSince && now - smileSince > 800;
  const phoneEl = holdCond('phone', phoneVis, now), phoneNeed = smiling ? CONFIG.PHONE_SMILE_SECONDS : CONFIG.PHONE_SECONDS;
  jt.sec = { eye: eyeEl, look: lookEl, gone: goneEl, tab: tabEl, phone: phoneEl, phoneNeed, smile: !!smiling };
  const cand = CONFIG.JUDGE_TAB && tabEl >= CONFIG.WINDOW_AWAY_S ? 'tab' : eyeEl >= CONFIG.EYE_SECONDS ? 'sleep' : phoneEl >= phoneNeed ? 'phone' : lookEl >= CONFIG.LOOK_SECONDS ? 'phone' : goneEl >= CONFIG.GONE_SECONDS ? 'away' : '';
  if (cand) lastCand = now;
  if (cand && me.state === 'study' && study) {
    me.state = cand; autoState = cand; autoSleep = cand === 'sleep';
    showToast('판정', { tab: '다른 창을 보고 있어요', sleep: '눈을 오래 감고 있어요', phone: '폰을 보고 있어요', away: '자리에 없는 것 같아요' }[cand], 2600);
  } else if (autoState && me.state === autoState && !cand && now - lastCand > 800) { me.state = 'study'; autoState = ''; autoSleep = false; }
}
function judgeLine() {                                             // 화면에 보이는 '지금 내 상태' 한 줄 → { t, lv(0 좋음 · 1 의심 · 2 판정) }
  if (!CONFIG.JUDGE || me.zone === 'rest' || !started) return null;
  const sec = jt.sec || {}, N = v => Math.floor(v);
  const done = { sleep: '😴 조는 중으로 판정', phone: '📱 폰 보는 중으로 판정', tab: '🪟 다른 창 보는 중', away: '🚶 자리 비움' };
  if (done[me.state]) return { t: done[me.state] + (autoState === me.state ? '' : ' (직접 고름)'), lv: 2 };
  if (sec.tab >= 1) return CONFIG.JUDGE_TAB ? { t: '🪟 창을 나갔어요 ' + N(sec.tab) + '/' + CONFIG.WINDOW_AWAY_S + '초', lv: 1 } : { t: '🪟 다른 창 보는 중 · 공부 시간은 그대로 가요', lv: 0 };
  if (sec.phone >= 1) return { t: (sec.smile ? '📱😄 폰 보며 웃는 중 ' : '📱 폰 보이는 중 ') + N(sec.phone) + '/' + N(sec.phoneNeed) + '초', lv: 1 };
  if (sec.eye >= CONFIG.EYE_SECONDS - 5) return { t: '😪 눈 감는 중 ' + N(sec.eye) + '/' + CONFIG.EYE_SECONDS + '초', lv: 1 };   // 판정 5초 전부터만 보여줘요 (자주 뜨면 방해돼서)
  if (sec.look >= 2) return { t: '👀 딴 곳 보는 중 ' + N(sec.look) + '/' + CONFIG.LOOK_SECONDS + '초', lv: 1 };
  if (sleepSince && (Date.now() - sleepSince) / 1000 >= 5) return { t: '💤 고개 숙이고 가만히 ' + N((Date.now() - sleepSince) / 1000) + '/' + CONFIG.SLEEP_SECONDS + '초', lv: 1 };
  if (sec.gone >= 2) return { t: '🚶 안 보여요 ' + N(sec.gone) + '/' + CONFIG.GONE_SECONDS + '초', lv: 1 };
  return { t: '🙂 집중 중', lv: 0 };
}
// 손 흔들기는 '움직임'이라, 사진 한 장으로는 손 펴고 서 있는 것과 구별이 어려워요 → 화면이 실제로 움직이는지도 같이 봐요.
let motionCv = null, motionPrev = null, motionNow = 0;
function updateMotion() {
  try {
    if (!video || !video.elt || !video.elt.videoWidth) return;
    motionCv = motionCv || document.createElement('canvas'); motionCv.width = 40; motionCv.height = 30;
    const c = motionCv.getContext('2d', { willReadFrequently: true }); c.drawImage(video.elt, 0, 0, 40, 30);
    const d = c.getImageData(0, 0, 40, 30).data; let diff = 0;
    if (motionPrev) for (let i = 0; i < d.length; i += 4) diff += Math.abs(d[i] - motionPrev[i]) + Math.abs(d[i + 1] - motionPrev[i + 1]) + Math.abs(d[i + 2] - motionPrev[i + 2]);
    motionNow = motionNow * 0.6 + (motionPrev ? diff / (40 * 30 * 3) : 0) * 0.4;   // 0~255, 평균 변화량
    motionPrev = d.slice();
  } catch (e) { }
}
// 손 동작은 CONFIG.HOLD_MS(3초) 동안 이어서 보여야 인정돼요. 중간에 0.5초(HOLD_GRACE_MS)쯤 끊겨도 봐줘요.
let holdT0 = 0, holdLost = 0;
const holdNeedMs = act => (CONFIG.HOLD_MS_BY || {})[act] ?? CONFIG.HOLD_MS;
function holdReset() {
  if (!holdAct) return;
  if (!holdLost) holdLost = Date.now();
  if (Date.now() - holdLost > CONFIG.HOLD_GRACE_MS) { holdAct = null; holdN = 0; holdT0 = 0; holdLost = 0; }
}
function holdProgress() { if (!holdAct || !holdT0) return 0; return Math.min(1, (Date.now() - holdT0) / holdNeedMs(holdAct)); }
function handleLabel(label, conf, second, margin) {
  const lb = String(label).trim().toLowerCase();
  let idle = CONFIG.IDLE_NAMES.some(n => lb.includes(n));      // '배경' · '아무것도 안 함' 같은 대기 클래스는 아무 일도 안 일어나요
  let act = idle ? null : REV[lb];
  if (!act && !idle) { const hit = Object.keys(REV).filter(n => n.length >= 2 && lb.includes(n)).sort((a, b) => b.length - a.length)[0]; if (hit) act = REV[hit]; }   // 가장 긴 이름이 맞는 걸로   // 이름 일부만 같아도 인정
  if (act && conf > 0.5) lastTop[act] = Date.now();
  if (act && (CONFIG.DISABLED || []).includes(act)) { act = null; idle = true; }   // 꺼 둔 동작은 보여도 무시(대기 취급)
  Object.keys(CONFIG.CLASS_MAP).forEach(k => { if (k !== act) armed[k] = true; });   // 동작을 풀면(다른 모습이 보이면) 다시 쓸 수 있어요
  if (!act) { holdReset(); why = idle ? '' : '모르는 이름 "' + label + '" → config.js CLASS_MAP 에 적어 주세요'; return; }
  if (POSTURES.includes(act)) {                       // 자세: 오래 이어져야 바뀜
    holdReset();
    if (conf < 0.7) return;
    if (postureAct === act) postureN++; else { postureAct = act; postureN = 1; }
    if (postureN >= CONFIG.POSTURE_FRAMES && me.state !== act) setPosture(act);
    return;
  }
  if (CONFUSABLE.includes(act) && second !== undefined) {   // 비슷한 손 동작끼리는 1등과 2등이 확실히 벌어질 때만 인정해요
    const sl = String(second).trim().toLowerCase(); let sa = REV[sl];
    if (!sa) { const h = Object.keys(REV).filter(n => n.length >= 2 && sl.includes(n)).sort((x, y) => y.length - x.length)[0]; if (h) sa = REV[h]; }
    if (sa && sa !== act && CONFUSABLE.includes(sa) && margin < CONFIG.CONFUSE_MARGIN) { holdReset(); why = act + ': 2등(' + second + ')과 비슷해서 보류 (차이 ' + Math.round(margin * 100) + '% < ' + Math.round(CONFIG.CONFUSE_MARGIN * 100) + '%)'; return; }
  }
  postureAct = null; postureN = 0;
  if (act === 'back' && me.zone !== 'rest') { holdReset(); why = '돌아가기: 쉬는 곳에 있을 때만 (열손으로 쉬러 간 뒤)'; return; }   // 쉬는 중이 아닐 땐 돌아가기를 아예 안 봐요
  const minMargin = (CONFIG.MIN_MARGIN_BY || {})[act] ?? CONFIG.MIN_MARGIN, needConf = (CONFIG.THRESHOLD_BY || {})[act] ?? CONFIG.THRESHOLD;
  if (margin !== undefined && margin < minMargin) { holdReset(); why = act + ': 1등이 2등과 너무 비슷해서 보류'; return; }                   // 손 동작: 확신도 + 연속 프레임 + 쿨다운
  if (conf < needConf) { holdReset(); why = act + ': 확신도 ' + Math.round(conf * 100) + '% < ' + Math.round(needConf * 100) + '%'; return; }
  if (act === 'wave' && CONFIG.WAVE_NEEDS_MOTION && motionNow < CONFIG.WAVE_MOTION_MIN) { holdReset(); return; }   // 가만히 있는 손은 흔들기가 아니에요
  if ((CONFLICTS[act] || []).some(o => Date.now() - (lastTop[o] || 0) < CONFIG.CONFLICT_MS)) { holdReset(); why = act + ': 방금 ' + CONFLICTS[act].join('·') + ' 모습이 보여서 보류'; return; }
  holdLost = 0;
  if (holdAct === act && holdT0) holdN++; else { holdAct = act; holdN = 1; holdT0 = Date.now(); }
  const needMs = holdNeedMs(act), needN = (act === 'wave' ? CONFIG.WAVE_HOLD_FRAMES : (CONFIG.HOLD_BY[act] || CONFIG.HOLD_FRAMES)), heldMs = Date.now() - holdT0;
  why = act + ': ' + (heldMs / 1000).toFixed(1) + ' / ' + (needMs / 1000).toFixed(0) + '초 유지';
  if (heldMs >= needMs && holdN >= needN && Date.now() - (lastFire[act] || 0) > CONFIG.COOLDOWN_MS && armed[act] !== false) { lastFire[act] = Date.now(); armed[act] = false; holdAct = null; holdN = 0; holdT0 = 0; why = '✓ ' + act + ' 인정!'; trigger(act); }
}
// ── 동작 → 일어나는 일 ────────────────────────────────────────
function setPosture(s) { if (!started || me.state === s) return; me.state = s; autoSleep = false; autoState = ''; sleepSince = 0; }
function trigger(act, via) {
  if (faceCalOn) return;                                // 얼굴 맞추는 동안엔 손 동작을 무시해요
  if (!started) return;
  if (ghost.on && act !== 'clap') stopGhost();
  if (POSTURES.includes(act)) { setPosture(act); return; }
  const t = GESTURE_TEXT[act].slice();
  if (via === 'click') t[0] = CLICK_CHIP[act];
  const now = Date.now();
  switch (act) {
    case 'wave':
      emit('hello', { idx: me.idx });
      break;
    case 'ten':
      if (me.zone === 'rest') return;
      if (CONFIG.REST_ONLY_AFTER_STUDY && cycleSec < STUDY_S) { showToast('아직이에요', '공부 시간이 ' + mmss(STUDY_S - cycleSec) + ' 남았어요', 2600); return; }
      me.zone = 'rest'; me.restEnd = now + REST_MS;
      break;
    case 'back':
      if (me.zone !== 'rest') { why = '돌아가기는 쉬는 곳에 있을 때만 돼요 (열손으로 쉬러 간 뒤에)'; return; }
      endRest(true);
      return;
    case 'fist':
      me.muted = via === 'click' ? true : !me.muted;      // 주먹 동작은 쥘 때마다 음소거 ↔ 해제 (풀었다가 다시 쥐어야 바뀌어요)
      break;
    case 'open':
      if (!me.muted) return;                          // 음소거 중이 아닐 땐 손 펴기를 아예 무시해요 → 열손·흔들기와 안 겹쳐요
      me.muted = false;
      if (pendingRaise && now - pendingRaise.at < 60000) showToast('할 말 있어요', pendingRaise.name + '이 음소거 중에 손을 들었어요');
      pendingRaise = null;
      break;
    case 'raise':
      return;                                                  // 손들기·전화 기능은 뺐어요
    case 'clap': {
      const sleepers = players().filter(g => g.idx !== me.idx && wakeable(g));
      sleepers.forEach(g => { ghostSent[g.idx] = Date.now() + 2400; emit('wake', { to: g.idx, from: me.idx }); });
      if (!sleepers.length) return;
      break;
    }
  }
}
function onHello(d) {
  if (!started) return;
  if (d.idx === me.idx) return;
  if (!me.muted) ding();
  showToast('띠링!', PEOPLE[d.idx].name + '이 왔어요');
  if (tx[d.idx]) { try { tx[d.idx].close(); } catch (e) { } delete tx[d.idx]; } setTimeout(callSync, 1500);   // 새로 들어온 친구와 소리 연결을 새로 맺어요
}
function onBye(d) {
  if (!started || d.idx === me.idx || !PEOPLE[d.idx]) return;
  seen.delete(d.idx); if (tx[d.idx]) { try { tx[d.idx].close(); } catch (e) { } delete tx[d.idx]; } closeRx(d.idx);
  showToast('안녕!', PEOPLE[d.idx].name + '이 나갔어요');
}
function onWake(d) {
  if (DEMO) { const bt = bots.find(x => x.idx === d.to); if (bt) { setTimeout(() => { if (bt.state !== 'study') { bt.state = 'study'; showToast('일어났어요', bt.name + '이 눈을 떴어요'); } }, 2000); return; } }   // 연습·발표 때 가짜 친구도 귀신을 보면 깨요
  if (!started || d.to !== me.idx) return;
  startGhost(d.from);
}
function endRest(early) {
  if (early) backNag.on = false;
  me.zone = 'study'; me.restEnd = 0; cycleSec = 0; studyMet = false;
  stopRecog(recogChat); chatLive = false; $('chatMic').classList.remove('live');
  chatMsgs = [];
}

// ── 나가기 ────────────────────────────────────────────────────
function leave() {
  if (!started) return;
  if (!DEMO) emit('bye', { idx: me.idx });
  started = false;
  stopCamera(); stopMic(); stopSound(); stopRecog(recogChat); stopRecog(recogPlace);
  chatLive = false; $('chatMic').classList.remove('live');
  hangUpAll(); closeCam(true); closeStrip(); Object.keys(vtx).forEach(k => closeVtx(k, true));
  me.idx = -1; me.name = ''; me.zone = 'study'; me.state = 'study'; me.muted = false; me.restEnd = 0; me.handAt = 0; me.talkAt = 0; me.vote = '';
  bots = []; if (DEMO) guests = [me];
  chatMsgs = []; speech = []; toastMsg = null; cycleSec = 0; studyMet = false; seen = new Set(); raiseSeen = {}; pendingRaise = null; zoomT = 0; place = null; for (const k in walkPos) delete walkPos[k];
  ['dock', 'bBack', 'placeBox', 'settings', 'modal', 'chat'].forEach(id => $(id).classList.remove('show'));
  $('start').style.display = '';
  if ($('micPlace')) $('micPlace').textContent = '🎙 장소 이름 말하기';
  refreshStart();
}

// ── 채팅 (쉬는 곳 사람들끼리만) ───────────────────────────────
function sendChat(text) {
  if (me.zone !== 'rest') return;
  const d = { from: me.idx, text: String(text).slice(0, 80), t: Date.now() };
  emit('chat', d);
  try { if (chatBook) { const k = 'p' + me.idx; const arr = (chatBook[k] || []).slice(-29); arr.push(d); chatBook[k] = arr; } } catch (e) { }   // 지난 대화로 남겨요
}
function chatHistory() {                                           // 셋의 지난 대화를 시간순으로 (최근 30개 · 2일 안)
  if (!chatBook && DEMO) { const n = Date.now(), fr = [0, 1, 2].filter(i => i !== me.idx); chatBook = {};
    chatBook['p' + fr[0]] = [{ from: fr[0], text: '오늘 몇 시까지 할 거야?', t: n - 3 * 3600e3 }, { from: fr[0], text: '라면 먹을 사람', t: n - 3 * 3600e3 + 60e3 }];
    chatBook['p' + fr[1]] = [{ from: fr[1], text: '나 12시까지!', t: n - 3 * 3600e3 + 30e3 }]; }
  const all = []; Object.keys(chatBook || {}).forEach(k => (chatBook[k] || []).forEach(m => { if (m && Date.now() - m.t < 2 * 86400e3) all.push(m); }));
  return all.sort((a, b) => a.t - b.t).slice(-30);
}
function onChat(d) {
  if (!started || me.zone !== 'rest') return;
  if (chatMsgs.some(m => m.from === d.from && m.t === d.t)) return;
  chatMsgs.push(d); if (chatMsgs.length > 40) chatMsgs.shift();
  if (chatHidden && d.from !== me.idx) unreadChat++;
  talkUntil[d.from] = Date.now() + 4000;
  if (d.from !== me.idx && !me.muted) popSnd();
  renderChat();
}
const TINT = ['#E3EAFB', '#FBF1D3', '#FBE3E8'];
function renderChat() {
  const log = $('chatLog'); log.innerHTML = '';
  const lastOld = chatMsgs.map(m => !!m.old).lastIndexOf(true);
  chatMsgs.forEach((m, i) => {
    const el = document.createElement('div');
    el.className = 'msg' + (m.from === me.idx ? ' me' : '') + (m.old ? ' old' : '');
    el.style.background = TINT[m.from];
    const b = document.createElement('b'); b.textContent = PEOPLE[m.from].name;
    if (m.old && m.t) { const d = new Date(m.t), s = document.createElement('span'); s.className = 'tm'; s.textContent = (d.getHours() < 12 ? '오전 ' : '오후 ') + ((d.getHours() + 11) % 12 + 1) + ':' + nf(d.getMinutes(), 2); b.appendChild(s); }
    el.appendChild(b); el.appendChild(document.createTextNode(m.text));
    log.appendChild(el);
    if (i === lastOld) { const dv = document.createElement('div'); dv.className = 'chatDiv'; dv.textContent = '여기까지 지난 대화'; log.appendChild(dv); }
  });
  log.scrollTop = log.scrollHeight;
}

// ── 말로 입력 (Web Speech API) ────────────────────────────────
function makeRecog(onText) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  const r = new SR(); r.lang = 'ko-KR'; r.continuous = true; r.interimResults = false;
  r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onText(e.results[i][0].transcript.trim()); };
  r.onend = () => { if (r._keep) { try { r.start(); } catch (e) { } } };
  return r;
}
function stopRecog(r) { if (r) { r._keep = false; try { r.stop(); } catch (e) { } } }
function togglePlaceMic() {
  if (!recogPlace) recogPlace = makeRecog(t => {
    if (/한강/.test(t)) pickedPlace = 'hangang'; else if (/료칸|온천/.test(t)) pickedPlace = 'ryokan'; else if (/캠핑/.test(t)) pickedPlace = 'camping';
    $('status').textContent = '들었어요: ' + t; refreshStart();
  });
  if (!recogPlace) { $('status').textContent = '이 브라우저는 음성 인식을 지원하지 않아요 (Chrome 추천)'; return; }
  recogPlace._keep = !recogPlace._keep;
  try { recogPlace._keep ? recogPlace.start() : recogPlace.stop(); } catch (e) { }
  if ($('micPlace')) $('micPlace').textContent = recogPlace._keep ? '🔴 듣는 중… 한강 · 료칸 · 캠핑장' : '🎙 장소 이름 말하기';
}
function toggleChatMic() {
  if (!recogChat) recogChat = makeRecog(t => { if (t) sendChat(t); });
  if (!recogChat) { showToast('음성 입력', '이 브라우저는 지원하지 않아요 · 글자로 입력해 주세요'); return; }
  chatLive = !chatLive; recogChat._keep = chatLive;
  try { chatLive ? recogChat.start() : recogChat.stop(); } catch (e) { }
  $('chatMic').classList.toggle('live', chatLive);
}

// ── 연습 모드: 가짜 친구 ──────────────────────────────────────
function makeBots() {
  if (!(QS.has('demo') || PRESENT)) return [];                // 가짜 친구는 주소에 ?demo 나 ?present 를 붙였을 때만 나와요
  const lines = ['라면 먹을 사람', '과제 어디까지 했어?', '나 10분만 쉬고 올게', '졸려…', '이거 진짜 끝나긴 해?', '조금만 더 하자'];
  return [0, 1, 2].filter(i => i !== me.idx).map(i => ({ idx: i, name: PEOPLE[i].name, state: PRESENT ? 'study' : (CONFIG.BOTS_FREE ? i === [0, 1, 2].filter(k => k !== me.idx)[0] : CONFIG.BOTS_SLEEP) ? 'sleep' : 'study', zone: 'study', muted: false, restEnd: 0, handAt: 0, vote: me.vote, bot: true, talkAt: 0, subject: ['공부', '인강', '작업'][i], out: false, next: Date.now() + (CONFIG.BOTS_FREE ? 5000 + Math.random() * 4000 : 6000), lines }));
}
let mySleepState = '';
function botsWakeMe(now) {                                                          // 연습·발표: 내가 졸거나 폰을 보면 가짜 친구가 잠시 뒤 귀신을 보내요
  if (!CONFIG.BOT_GHOST || !bots.length) return;
  const need = me.state === 'sleep' ? CONFIG.BOT_GHOST_DELAY_MS : ((me.state === 'phone' || me.state === 'tab') && CONFIG.BOT_GHOST_PHONE_MS ? CONFIG.BOT_GHOST_PHONE_MS : 0);
  if (need && me.zone === 'study' && !ghost.on) {
    if (!mySleepSince || mySleepState !== me.state) { mySleepSince = now; mySleepState = me.state; }
    else if (now - mySleepSince > need && now > botGhostCool) {
      const here = bots.filter(x => !x.out), pool = here.filter(x => x.zone === 'study').length ? here.filter(x => x.zone === 'study') : here;
      if (!pool.length) return;
      const b = pool[Math.floor(Math.random() * pool.length)]; botGhostCool = now + CONFIG.BOT_GHOST_COOL_MS;
      b.zone = 'study'; b.state = 'study'; b.awakeAt = now; onWake({ to: me.idx, from: b.idx });
    }
  } else mySleepSince = 0;
}
// 친구 둘이 자유롭게 오가요: 졸고, 폰 보고, 쉬러 갔다 오고, 손 들고, 잠깐 나갔다 들어와요
const rnd = r => r[0] + Math.random() * (r[1] - r[0]);
function freeBots(now) {
  bots.forEach(b => {
    b.vote = me.vote;
    if (b.out) { if (now >= b.outUntil) { b.out = false; b.zone = 'study'; b.state = 'study'; b.next = now + rnd([3000, 6000]); } return; }
    if (b.zone === 'rest' && now >= b.restEnd) { b.zone = 'study'; b.state = 'study'; b.subject = ['공부', '인강', '작업', '독서', '과제'][Math.floor(Math.random() * 5)]; b.next = now + rnd([3000, 7000]); }
    if (now >= b.next) {
      const r = Math.random();
      if (b.zone === 'study') {
        if (r < CONFIG.BOT_P_SLEEP) { b.state = 'sleep'; }
        else if (r < CONFIG.BOT_P_SLEEP + 0.14) b.state = 'study';
        else if (r < CONFIG.BOT_P_SLEEP + 0.14 + 0.22) { b.zone = 'rest'; b.state = 'study'; b.restEnd = now + rnd(CONFIG.BOT_REST_MS); }
        else if (r < CONFIG.BOT_P_SLEEP + 0.14 + 0.22 + CONFIG.BOT_P_OUT) { b.out = true; b.outUntil = now + rnd(CONFIG.BOT_OUT_MS); showToast('안녕!', b.name + '이 나갔어요'); }
        else { b.state = 'study'; }
      }
      b.next = now + rnd([5000, 10000]);
    }
    if (b.zone === 'rest' && me.zone === 'rest' && Math.random() < 0.006) onChat({ from: b.idx, text: b.lines[Math.floor(Math.random() * b.lines.length)], t: now });
  });
  guests = [me].concat(bots.filter(b => !b.out));
}
function stepBots() {
  const now = Date.now();
  botsWakeMe(now); 
  if (PRESENT) { bots.forEach(b => { if (b.zone === 'rest' && now >= b.restEnd) { b.zone = 'study'; b.state = 'study'; } }); return; }   // 발표: 친구들은 키(Q·W·E·R·T)로 시킬 때만 움직여요
  if (CONFIG.BOTS_FREE) { freeBots(now); return; }
  if (CONFIG.BOTS_SLEEP) {                                                           // 졸음 시연: 친구들은 쉬러 가지 않고 계속 졸아요. 깨워도 잠깐 일어났다가 다시 졸아요
    bots.forEach(b => {
      b.vote = me.vote; b.zone = 'study'; b.handAt = 0;
      if (b.state === 'sleep') b.awakeAt = 0;
      else if (!b.awakeAt) b.awakeAt = now;
      else if (now - b.awakeAt > CONFIG.BOTS_RESLEEP_MS) { b.state = 'sleep'; b.awakeAt = 0; }
    });
    return;
  }
  if (PRESENT) { bots.forEach(b => { if (b.zone === 'rest' && now >= b.restEnd) { b.zone = 'study'; b.state = 'study'; } }); return; }   // 발표 중엔 친구들이 멋대로 움직이지 않아요
  bots.forEach(b => {
    b.vote = me.vote;
    if (b.zone === 'rest' && now >= b.restEnd) { b.zone = 'study'; b.state = 'study'; }
    if (now >= b.next) {
      const r = Math.random();
      if (b.zone === 'study') {
        if (r < 0.28) b.state = 'sleep'; else if (r < 0.42) b.state = 'study'; else if (r < 0.58) { b.zone = 'rest'; b.restEnd = now + REST_MS; }
        else b.state = 'study';
      }
      b.next = now + 7000 + Math.random() * 7000;
    }
    if (b.zone === 'rest' && me.zone === 'rest' && Math.random() < 0.006) onChat({ from: b.idx, text: b.lines[Math.floor(Math.random() * b.lines.length)], t: now });
  });
}

// ── 키보드 ────────────────────────────────────────────────────
function onKey(e) {
  if (e.key === 'Escape') { $('modal').classList.remove('show'); $('settings').classList.remove('show'); return; }
  if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  if (!started) return;
  if (e.key === 'h' || e.key === 'H') { $('help').classList.toggle('show'); return; }
  if (e.key === 'c' || e.key === 'C') { showCam = !showCam; return; }
  if (e.key === 'a' || e.key === 'A') { if ($('archive').classList.contains('show')) $('archive').classList.remove('show'); else openArchive(); return; }
  if (e.key === 'd' || e.key === 'D') { debugCam = !debugCam; return; }
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) startCall(); return; }   // 스페이스바를 누르고 있는 동안 말하기
  if (e.key === 'v' || e.key === 'V') { toggleAllTiles(); return; }
  if ((e.key === 'i' || e.key === 'I') && !PRESENT) { netInfo(); return; }                                  // I: 연결 상태 보기
  if (e.key === 'f' || e.key === 'F') { startFaceCal(); return; }                       // F: 얼굴 다시 맞추기
  if ((e.key === 'z' || e.key === 'Z') && started) { trigger(me.state === 'sleep' ? 'study' : 'sleep'); return; }
  if ((e.key === 'n' || e.key === 'N') && started) { setNotif(!notifOn); return; }
  if ((e.key === 'g' || e.key === 'G') && started) { startGhost(1); return; }
  if (e.key === '[') hourShift -= 1;
  if (e.key === ']') hourShift += 1;
  if (PRESENT && presentKey(e.key)) return;
  if (KEYS[e.key]) trigger(KEYS[e.key]);
}
// 발표용 친구 조종: 시연할 때 친구들이 보이는 모습을 키보드로 불러와요
function presentKey(k) {
  const so = bots.find(b => b.idx === 1), su = bots.find(b => b.idx === 2), now = Date.now();
  switch (k.toLowerCase()) {
    case 'q': if (so) { so.zone = 'study'; so.state = 'sleep'; } return true;
    case 'w': if (su) { su.zone = 'study'; su.state = 'sleep'; } return true;
    case 'e': if (so) { so.zone = 'rest'; so.restEnd = now + REST_MS; } return true;
    case 'r': if (su) { su.zone = 'rest'; su.restEnd = now + REST_MS; } return true;
    case 'y': if (so) onChat({ from: 1, text: '라면 먹을 사람', t: now }); return true;
    case 'u': if (su) onChat({ from: 2, text: '과제 어디까지 했어?', t: now }); return true;
    case 'i': bots.forEach(b => { b.zone = 'study'; b.state = 'study'; }); return true;
  }
  return false;
}
const HELP_P = [['Q / W', '소정 / 수빈이 졸아요'], ['E / R', '소정 / 수빈이 쉬러 가요'], ['Y / U', '소정 / 수빈이 한마디 (쉬는 곳에서)'], ['I', '친구들 모두 공부로 되돌리기']];
function buildHelp() { $('help').innerHTML = '<b>키보드로 연습</b><br>' + HELP.map(h => '<b>' + h[0] + '</b> ' + h[1]).join('<br>') + (PRESENT ? '<br><br><b>발표용 · 친구 조종</b><br>' + HELP_P.map(h => '<b>' + h[0] + '</b> ' + h[1]).join('<br>') : ''); }

// ── 글꼴 ──────────────────────────────────────────────────────
function initFont() {
  const k = CONFIG.FONT;
  applyFont(FONTS.some(f => f.k === k) ? k : 'galmuri');
  // 캔버스 글자는 글꼴이 미리 내려받아져 있어야 보여서, 쓰는 한글을 미리 불러와요
  if (document.fonts && document.fonts.load) {
    const sample = (window.FONT_SAMPLE || '') + '공부소풍0123456789';
    FONTS.forEach(f => { ['400', '700'].forEach(w => document.fonts.load(w + ' 16px ' + f.css.split(',')[0], sample).catch(() => { })); });
  }
}
function applyFont(k) {
  const f = FONTS.find(q => q.k === k) || FONTS[0];
  fontStack = f.css + ', ' + FALLBACK_FONT;
  document.documentElement.style.setProperty('--font', fontStack);
  textFont(f.css.split(',')[0].replace(/['"]/g, '').trim());   // p5는 글꼴 이름 하나만 받아요 (여러 개를 넣으면 통째로 무시돼요)
  try { localStorage.setItem('gs_font2', f.k); } catch (e) { }
  document.querySelectorAll('#sFont button, #fontRow button').forEach(b => b.classList.toggle('on', b.dataset.k === f.k));
}

// ── 아래 버튼 줄 · 설정 ───────────────────────────────────────
function btn(id, fn) { const b = $(id); b.onclick = () => { b.blur(); audio(); fn(); }; }
function buildDock() {
  btn('bRest', () => trigger(me.zone === 'rest' ? 'back' : 'ten', 'click'));
  { const b = $('bMute'), down = e => { e.preventDefault(); audio(); startCall(); }, up = () => { if (me.talkAt) endCall(); };   // 꾹 눌러 말하기
    b.addEventListener('pointerdown', down); ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => b.addEventListener(t, up)); b.addEventListener('contextmenu', e => e.preventDefault()); }
  window.addEventListener('keyup', e => { if (e.code === 'Space' && me.talkAt) endCall(); });
  btn('bHello', () => trigger('wave', 'click'));
  btn('bWake', () => trigger('clap', 'click'));
  btn('bSet', () => $('settings').classList.toggle('show'));
  btn('bArch', openArchive); btn('archX', () => $('archive').classList.remove('show'));
  btn('tabWeek', () => setArchTab('week')); btn('tabCal', () => setArchTab('cal')); btn('calPrev', () => calMove(-1)); btn('calNext', () => calMove(1));
  document.querySelectorAll('#vsTab button').forEach(b => b.addEventListener('click', () => { vsView = b.dataset.v; drawVs(); }));
  btn('archClear', () => { try { localStorage.setItem('gs_sample_off', '1'); } catch (e) { } openArchive(); showToast('예시 지움', '이제 내 진짜 기록만 보여요'); });
  btn('subjApply', () => setSubject($('subjIn').value));
  btn('bSubj', () => { $('subjPop').classList.toggle('show'); if ($('subjPop').classList.contains('show')) { $('subjIn2').value = me.subject; $('subjIn2').focus(); } });
  btn('subjApply2', () => { setSubject($('subjIn2').value); $('subjPop').classList.remove('show'); });
  $('subjIn2').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { setSubject($('subjIn2').value); $('subjPop').classList.remove('show'); } else if (e.key === 'Escape') $('subjPop').classList.remove('show'); });
  btn('sEyeCal', startFaceCal); btn('sEyeReset', resetEyes);
  $('subjIn').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') setSubject($('subjIn').value); });
  buildSubjChips();
  btn('bBack', () => $('modal').classList.add('show'));
  btn('mStay', () => $('modal').classList.remove('show'));
  btn('mLeave', () => leave());
  btn('sClose', () => $('settings').classList.remove('show'));
  btn('sCam', () => { showCam = !showCam; });
  btn('tmApply', applyModel); btn('sndApply', applySound);
  $('modal').addEventListener('click', e => { if (e.target === $('modal')) $('modal').classList.remove('show'); });
  makeDrag($('chat'), $('chatTitle'));
  $('chatX').onpointerdown = e => e.stopPropagation();
  btn('chatX', () => { chatHidden = true; });
  btn('chatOpen', () => { chatHidden = false; unreadChat = 0; });
}
function chipRow(id, items, onPick) {
  const row = $(id); row.innerHTML = '';
  items.forEach(it => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.k = it.k; b.textContent = it.label; if (it.css) b.style.fontFamily = it.css;
    b.onclick = () => { b.blur(); onPick(it.k); syncSettings(true); };
    row.appendChild(b);
  });
}
function buildSettings() {
  chipRow('sPlace', Object.keys(CONFIG.PLACES).map(k => ({ k, label: CONFIG.PLACES[k].ko })), k => {
    me.vote = k;
    if (DEMO) return;
    if (place !== k) showToast('장소 투표', CONFIG.PLACES[k].ko + '에 한 표 · 과반수가 되면 옮겨요');
  });
  $('sGhostTest').onclick = () => { startGhost(me.idx >= 0 ? (me.idx + 1) % 3 : 1); showToast('소리 테스트', ghostSoundOk || '재생 중…', 2500); setTimeout(() => showToast('소리 테스트', '방식: ' + (ghostSoundOk || '아직 안 남') + ' · 아무 동작이나 하면 멈춰요', 3500), 600); };
  chipRow('sStudy', CONFIG.STUDY_CHOICES.map(m => ({ k: String(m), label: m + '분' })), k => { STUDY_S = +k * 60; try { localStorage.setItem('gs_study_min_v2', k); } catch (e) { } showToast('공부 시간', k + '분으로 바꿨어요'); syncTimeChips(); });
  syncTimeChips();
  chipRow('sCamView', [{ k: 'on', label: '내 캠 보여주기 켜기' }, { k: 'off', label: '끄기' }], k => setCamAllow(k === 'on', true));
  chipRow('sNotif', [{ k: 'on', label: '알림 소리 켜기' }, { k: 'off', label: '알림 소리 끄기' }], k => setNotif(k === 'on', true));
  chipRow('sState', ['study', 'sleep', 'away'].map(k => ({ k, label: KO_STATE[k] })), k => setPosture(k));
  applyFont((FONTS.find(f => fontStack.indexOf(f.css) === 0) || FONTS[0]).k);
  syncSettings(true);
}
function applyModel() {
  const url = $('tmUrl2').value.trim();
  try { localStorage.setItem('gs_tm', url); } catch (e) { }
  stopCamera();
  if (!url) { $('tmStat').textContent = '모델 주소가 비어서 카메라를 껐어요. 버튼으로 쓰면 돼요.'; return; }
  startCamera(url); $('tmStat').textContent = '카메라와 모델을 불러오는 중…';
}
function applySound() {
  const url = $('tmSound2').value.trim(); try { localStorage.setItem('gs_tm_snd', url); } catch (e) { }
  $('tmSound').value = url; startSound(); $('tmStat').textContent = url ? '목소리 모델을 불러오는 중… (마이크를 허용해 주세요)' : '목소리 모델을 껐어요.';
}
let setSig = '', statAt = 0;
const SUBJECTS = ['작업', '공부', '인강'];
function setSubject(v, quiet) {
  v = String(v || '').trim(); if (!SUBJECTS.includes(v)) v = me.subject && SUBJECTS.includes(me.subject) ? me.subject : '공부'; me.subject = v; try { localStorage.setItem('gs_subject', v); } catch (e) { }
  if (v) { let r = []; try { r = JSON.parse(lsGet('gs_subjects', '[]')); } catch (e) { } r = [v].concat(r.filter(x => x !== v)).slice(0, 8); try { localStorage.setItem('gs_subjects', JSON.stringify(r)); } catch (e) { } }
  if ($('subjIn')) { $('subjIn').value = v; if ($('subjIn2')) $('subjIn2').value = v; buildSubjChips(); }
  if (!quiet) showToast('공부 과목', v ? v + '(으)로 바꿨어요' : '과목을 지웠어요');
}
function syncSubjBtn() { if ($('bSubj')) $('bSubj').querySelector('span').textContent = '공부: ' + (me.subject || '정하기'); }
function buildStartSubj() {
  const v = lsGet('gs_subject', ''); $('subjStart').value = SUBJECTS.includes(v) ? v : '공부';
  const row = $('subjStartRow'); row.innerHTML = '';
  SUBJECTS.forEach(k => { const b = document.createElement('button'); b.type = 'button'; b.dataset.k = k; b.textContent = k; b.onclick = () => { $('subjStart').value = k; row.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.k === k)); }; row.appendChild(b); });
  row.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.k === $('subjStart').value));
}
function buildSubjChips() {
  const items = SUBJECTS.map(k => ({ k, label: k }));
  chipRow('sSubj', items, k => setSubject(k)); chipRow('pSubj', items, k => { setSubject(k); $('subjPop').classList.remove('show'); });
  document.querySelectorAll('#subjStartRow button').forEach(b => b.classList.toggle('on', b.dataset.k === $('subjStart').value));
  document.querySelectorAll('#sSubj button, #pSubj button').forEach(b => b.classList.toggle('on', b.dataset.k === me.subject)); syncSubjBtn();
}
// 주간 기록: 날짜별 · 과목별로 공부한 시간을 이 브라우저에 쌓아요 (공부 중일 때만)
const dayKey = d => d.getFullYear() + '-' + nf(d.getMonth() + 1, 2) + '-' + nf(d.getDate(), 2);
let studyLog = null, logDirty = false, logSaveAt = 0, board = null, boardAt = 0, vsView = 'week';
function myTotals() {                                              // 오늘, 이번 주(오늘 포함 7일)
  const L = mergedLog(), sumAll = o => Object.values(o || {}).reduce((a, b) => a + b, 0); let week = 0; const today = sumAll(L[dayKey(new Date())]);   // 위 그래프와 같은 기록으로 세요
  for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i); week += sumAll(L[dayKey(d)]); }
  return { today, week };
}
function pushBoard(force) {                                        // 10초마다 내 순공을 방에 올려요
  if (!board || !started || me.idx < 0) return; const now = Date.now(); if (!force && now - boardAt < 10000) return; boardAt = now;
  const t = myTotals(); if (!board.t) board.t = {};
  board.t[me.idx] = { day: dayKey(new Date()), today: Math.round(t.today), week: Math.round(t.week), at: now };
}
function drawVs() {
  if (!board && DEMO) { const td0 = dayKey(new Date()), demo = [[9000, 101000], [16200, 88000], [7200, 79000]]; board = { t: {} };   // 혼자 연습할 땐 예시 친구 기록
    PEOPLE.forEach((p, i) => { if (i !== me.idx) board.t[i] = { day: td0, today: demo[i][0], week: demo[i][1], at: Date.now() }; }); }
  const B = (board && board.t) || {}, td = dayKey(new Date()), rows = PEOPLE.map((p, i) => {
    let e = B[i]; if (i === me.idx) { const t = myTotals(); e = { day: td, today: t.today, week: t.week }; }
    const has = !!e, v = !e ? 0 : vsView === 'today' ? (e.day === td ? e.today : 0) : e.week;
    return { i, p, has, v };
  }).sort((a, b) => b.v - a.v);
  const max = Math.max(1, ...rows.map(r => r.v)), top = rows[0].v > 0 ? rows[0].i : -1;
  $('vsRows').innerHTML = rows.map(r => `<div class="vsRow${r.i === me.idx ? ' me' : ''}${r.has ? '' : ' none'}"><span class="nm"><i style="background:${r.p.color}"></i>${r.p.name}${r.i === me.idx ? ' (나)' : ''}${r.i === top ? '<span class="crown">1등</span>' : ''}</span><span class="tr"><b style="width:${(r.v / max * 100).toFixed(1)}%;background:${r.p.color}"></b></span><span class="v">${r.has ? (r.v ? hm(r.v) : '0분') : '아직 기록 없음'}</span></div>`).join('');
  document.querySelectorAll('#vsTab button').forEach(b => b.classList.toggle('on', b.dataset.v === vsView));
}
function loadLog() { try { studyLog = JSON.parse(lsGet('gs_log', '{}')) || {}; } catch (e) { studyLog = {}; } }
function logStudy(dt) {
  if (!studyLog) loadLog();
  const k = dayKey(new Date()), sub = me.subject || '기타'; studyLog[k] = studyLog[k] || {}; studyLog[k][sub] = (studyLog[k][sub] || 0) + dt; logDirty = true;
  if (millis() - logSaveAt > 5000) saveLog();
}
// 발표·시연용 예시 기록: 지난 6일(+오늘 조금)을 과목별로 채워서 그래프가 비어 보이지 않게 해요. 진짜 기록은 따로 쌓이고, 아래 '예시 지우기'로 언제든 없앨 수 있어요.
const SAMPLE_PLAN = [   // 오늘로부터 며칠 전 : [과목, 분]
  [[ '작업', 150 ], [ '인강', 60 ], [ '공부', 40 ]],   // 오늘 (진짜 기록이 위에 더해져요)
  [[ '작업', 130 ], [ '인강', 50 ], [ '공부', 75 ]],   // 어제
  [[ '작업', 190 ], [ '공부', 60 ]],
  [[ '인강', 110 ], [ '공부', 95 ], [ '작업', 40 ]],
  [[ '작업', 60 ], [ '공부', 120 ]],
  [[ '작업', 170 ], [ '인강', 70 ], [ '공부', 30 ]],
  [[ '공부', 90 ], [ '인강', 45 ]],
];
function sampleLog() {
  if (!CONFIG.SAMPLE_LOG || lsGet('gs_sample_off', '') === '1') return {};
  const o = {}; SAMPLE_PLAN.forEach((day, i) => { const d = new Date(); d.setDate(d.getDate() - i); o[dayKey(d)] = {}; day.forEach(([k, m]) => o[dayKey(d)][k] = m * 60); }); return o;
}
function mergedLog() {                                                   // 예시 + 진짜 기록
  const a = sampleLog(), out = {}; if (!studyLog) loadLog();
  [a, studyLog].forEach(src => Object.keys(src).forEach(d => { out[d] = out[d] || {}; Object.keys(src[d]).forEach(k => out[d][k] = (out[d][k] || 0) + src[d][k]); }));
  return out;
}
function saveLog() { logSaveAt = millis(); if (!logDirty) return; logDirty = false; try { localStorage.setItem('gs_log', JSON.stringify(studyLog)); } catch (e) { } }
const hm = sec => { const m = Math.round(sec / 60); return m >= 60 ? Math.floor(m / 60) + '시간 ' + (m % 60 ? (m % 60) + '분' : '') : m + '분'; };
const SUBJ_COLORS = ['#4C7BE8', '#F2B84B', '#E96F93', '#59B98A', '#9B7BE0', '#EF8A4D', '#58B6D8', '#A0A8A4'];
let archTab = 'week', calMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1), calSel = '';
function setArchTab(t) { archTab = t; $('archWeek').style.display = t === 'week' ? '' : 'none'; $('archCal').style.display = t === 'cal' ? '' : 'none'; document.querySelectorAll('#archTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); if (t === 'cal') drawCal(); }
function drawCal() {                                                       // 달력: 날마다 순공 시간 + 과목 막대, 누르면 그날 자세히
  const LOG = mergedLog(), y = calMonth.getFullYear(), m = calMonth.getMonth(), first = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate();
  const sumOf = o => Object.values(o || {}).reduce((a, b) => a + b, 0), tot = {};
  for (let d = 1; d <= n; d++) { const o = LOG[dayKey(new Date(y, m, d))] || {}; Object.keys(o).forEach(k => tot[k] = (tot[k] || 0) + o[k]); }
  const subs = Object.keys(tot).filter(k => tot[k] >= 30).sort((a, b) => tot[b] - tot[a]), col = k => SUBJ_COLORS[Math.max(0, subs.indexOf(k)) % SUBJ_COLORS.length];
  let days = 0, month = 0, best = 0; const cells = [];
  for (let i = 0; i < first; i++) cells.push('<div class="cEmpty"></div>');
  for (let d = 1; d <= n; d++) {
    const key = dayKey(new Date(y, m, d)), o = LOG[key] || {}, sum = sumOf(o); if (sum >= 60) { days++; month += sum; best = Math.max(best, sum); }
    const heat = sum >= 60 ? Math.min(1, sum / (4 * 3600)) : 0, today = key === dayKey(new Date());
    cells.push(`<div class="cDay${today ? ' today' : ''}${calSel === key ? ' sel' : ''}${sum ? ' has' : ''}" data-k="${key}" style="${sum ? `background:rgba(76,123,232,${0.10 + heat * 0.45})` : ''}"><div class="cNum">${d}</div>${sum >= 60 ? `<div class="cTime">${hm(sum)}</div><div class="cBar">${Object.keys(o).sort((a, b) => o[b] - o[a]).map(k => `<i style="flex:${o[k]};background:${col(k)}"></i>`).join('')}</div>` : ''}</div>`);
  }
  $('calTitle').textContent = y + '년 ' + (m + 1) + '월';
  $('calGrid').innerHTML = ['일', '월', '화', '수', '목', '금', '토'].map(x => `<div class="cDow">${x}</div>`).join('') + cells.join('');
  $('calSum').innerHTML = month ? `<b>이번 달 ${hm(month)}</b> · 공부한 날 ${days}일 · 하루 평균 ${hm(month / days)} · 최고 ${hm(best)}` : '이 달엔 아직 기록이 없어요';
  const o = LOG[calSel] || {}, sel = Object.keys(o).sort((a, b) => o[b] - o[a]);
  $('calDetail').innerHTML = !calSel ? '날짜를 누르면 그날 뭘 공부했는지 보여요' : `<b>${calSel.slice(5).replace('-', '월 ')}일</b> · ${sel.length ? hm(sumOf(o)) : '기록 없음'}` + sel.map(k => ` <span><i style="background:${col(k)}"></i>${k} ${hm(o[k])}</span>`).join('');
  document.querySelectorAll('#calGrid .cDay').forEach(el => el.addEventListener('click', () => { calSel = el.dataset.k; drawCal(); }));
}
function calMove(dm) { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + dm, 1); drawCal(); }
function openArchive() {
  saveLog(); if (!studyLog) loadLog(); const LOG = mergedLog();
  const days = []; for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(d); }
  const tot = {}, per = days.map(d => { const o = LOG[dayKey(d)] || {}, sum = Object.values(o).reduce((a, b) => a + b, 0); Object.keys(o).forEach(k => tot[k] = (tot[k] || 0) + o[k]); return { d, o, sum }; });
  const subs = Object.keys(tot).filter(k => tot[k] >= 30).sort((a, b) => tot[b] - tot[a]), col = k => SUBJ_COLORS[subs.indexOf(k) % SUBJ_COLORS.length];
  const max = Math.max(7200, ...per.map(p => p.sum)), week = per.reduce((a, p) => a + p.sum, 0), DOW = ['일', '월', '화', '수', '목', '금', '토'];
  $('archBars').innerHTML = per.map(p => `<div class="aCol${dayKey(p.d) === dayKey(new Date()) ? ' today' : ''}"><div class="aVal">${p.sum ? hm(p.sum) : ''}</div><div class="aBar">${Object.keys(p.o).sort((a, b) => tot[b] - tot[a]).map(k => `<i style="height:${(p.o[k] / max) * 100}%;background:${col(k)}" title="${k} ${hm(p.o[k])}"></i>`).join('')}</div><div class="aDay">${DOW[p.d.getDay()]}<small>${p.d.getMonth() + 1}/${p.d.getDate()}</small></div></div>`).join('');
  $('archSum').innerHTML = `<b>이번 주 ${week ? hm(week) : '아직 기록이 없어요'}</b>${week ? ` · 하루 평균 ${hm(week / 7)}` : ''}`;
  $('archLeg').innerHTML = subs.map(k => `<span><i style="background:${col(k)}"></i>${k} <b>${hm(tot[k])}</b></span>`).join('') || '<span>공부를 시작하면 여기에 쌓여요</span>';
  $('archNote').style.display = Object.keys(sampleLog()).length ? '' : 'none';
  $('archive').classList.add('show'); setArchTab(archTab); pushBoard(true); drawVs();
}
function syncTimeChips() {
  document.querySelectorAll('#sStudy button').forEach(b => b.classList.toggle('on', +b.dataset.k * 60 === STUDY_S));
  document.querySelectorAll('#sRestT button').forEach(b => b.classList.toggle('on', +b.dataset.k * 60000 === REST_MS));
}
function syncSettings(force) {
  const sig = [me.vote, me.state].join('|');
  if (force || sig !== setSig) {
    setSig = sig;
    document.querySelectorAll('#sPlace button').forEach(b => b.classList.toggle('on', b.dataset.k === me.vote));
    document.querySelectorAll('#sState button').forEach(b => b.classList.toggle('on', b.dataset.k === me.state));
    document.querySelectorAll('#sCamView button').forEach(b => b.classList.toggle('on', (b.dataset.k === 'on') === camAllow));
    document.querySelectorAll('#sNotif button').forEach(b => b.classList.toggle('on', (b.dataset.k === 'on') === notifOn));
  }
}
let dockSig = '';
function syncDock(now) {
  const rest = me.zone === 'rest', left = STUDY_S - cycleSec;
  const sleepers = players().some(g => g.idx !== me.idx && wakeable(g));
  const sig = [rest, me.muted, !!me.talkAt, left <= 0, sleepers, rest ? Math.floor((me.restEnd - now) / 1000) : -1].join('|');
  if (sig !== dockSig) {
    dockSig = sig;
    $('bRest').querySelector('span').textContent = rest ? '돌아가기 ' + mmss((me.restEnd - now) / 1000) : '쉬러 가기';
    $('bRest').disabled = false;
    $('bRest').classList.toggle('on', !rest && left <= 0);
    $('bMute').querySelector('span').textContent = me.talkAt ? '🎙 말하는 중…' : '🎙 꾹 눌러 말하기';
    $('bMute').classList.toggle('talk', !!me.talkAt);
    $('bWake').classList.toggle('hl', sleepers && !rest);
  }
  syncSettings(false);
  if ($('settings').classList.contains('show') && millis() - statAt > 250) {
    statAt = millis();
    $('tmStat').textContent = !video ? '카메라 꺼짐 · 브라우저에서 카메라를 허용했는지 확인해요' : ['손 ' + (handOK ? '✓' : '불러오는 중'), '얼굴 ' + (faceOK ? (faceNow && Date.now() - faceT < 1500 ? '✓ 눈 ' + jd.ear.toFixed(2) + ' (감음 기준 ' + eyeSureThr().toFixed(2) + (eyeCl ? ' · 맞춤' : '') + ')' : '✓ 얼굴이 안 보여요') : '불러오는 중'), (CONFIG.JUDGE_PHONE ? '폰 ' + (objOK ? '✓' + (phoneAt && Date.now() - phoneAt < 3000 ? ' 보임 ' + Math.round(phoneConf * 100) + '%' : '') : '불러오는 중') : null), '목소리 ' + (soundOn ? '✓ ' + (soundNote || '') : '불러오는 중')].filter(Boolean).join(' · ');
  }
}
function makeDrag(box, handle) {                      // 채팅창을 끌어서 옮길 수 있어요
  let sx, sy, ox, oy, on = false;
  handle.addEventListener('pointerdown', e => { const r = box.getBoundingClientRect(); sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top; on = true; handle.setPointerCapture(e.pointerId); });
  handle.addEventListener('pointermove', e => {
    if (!on) return;
    const nx = constrain(ox + e.clientX - sx, 0, window.innerWidth - box.offsetWidth), ny = constrain(oy + e.clientY - sy, 0, window.innerHeight - box.offsetHeight);
    box.style.left = nx + 'px'; box.style.top = ny + 'px'; box.style.right = 'auto'; box.style.bottom = 'auto';
  });
  handle.addEventListener('pointerup', () => { on = false; });
}

// ── 소리 (파일 없이 WebAudio) ─────────────────────────────────
function audio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); } catch (e) { } }
['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, audio, { passive: true }));   // 화면을 한 번 누르면 소리가 켜져요(브라우저가 처음엔 소리를 막아요)
function tone(f, t0, dur, type, vol) {
  if (!ac) return; const o = ac.createOscillator(), g = ac.createGain();
  o.type = type || 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, ac.currentTime + t0);
  g.gain.exponentialRampToValueAtTime(vol || 0.15, ac.currentTime + t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t0 + dur);
  o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + t0); o.stop(ac.currentTime + t0 + dur + 0.05);
}
let notifOn = true; try { notifOn = localStorage.getItem('gs_notif') !== 'off'; } catch (e) { }    // 알림 소리(띠링): 끄면 대화창 소리(popSnd)만 나요
const ding = () => { if (!notifOn) return; tone(988, 0, 0.35); tone(1319, 0.12, 0.5); };       // 띠링
function setNotif(on, quiet) {
  notifOn = on; try { localStorage.setItem('gs_notif', on ? 'on' : 'off'); } catch (e) { }
  if (on) { audio(); ding(); }
  if (!quiet) showToast('알림 소리', on ? '켰어요' : '껐어요 · 대화창 소리만 나요');
  syncSettings(true);
}
const alarm = () => { for (let k = 0; k < 6; k++) tone(k % 2 ? 660 : 880, k * 0.14, 0.12, 'square', 0.08); };
// 쉬는 시간이 끝났는데 아직 안 돌아왔을 때: 나한테만 들리는 알림이에요 (친구들에게는 아무것도 안 가요). 음소거여도 울려요 — 돌아오라고 하는 소리라서요.
const backBell = () => { audio(); for (let k = 0; k < 3; k++) { tone(1175, k * 0.28, 0.22, 'sine', 0.22); tone(1568, k * 0.28 + 0.1, 0.3, 'sine', 0.18); } };
let backNag = { on: false, n: 0, next: 0, until: 0 };
function backNagStep(now) {                                    // 쉬는 시간은 끝나면 무조건 자리로 돌아가요. 돌아와서 딴짓(딴 곳 봄·다른 창·졸음)하면 그때 나한테만 종소리가 울려요
  if (!backNag.on) return;
  if (me.zone === 'rest' || now > backNag.until || backNag.n >= CONFIG.BACK_NAG_MAX) { backNag.on = false; return; }
  if (me.state === 'study' && !winAway) { backNag.next = Math.max(backNag.next, now + 1500); return; }   // 잘 하고 있으면 조용히
  if (now < backNag.next) return;
  backBell(); backNag.n++; backNag.next = now + CONFIG.BACK_NAG_S * 1000;
  showToast('공부로 돌아와요!', '쉬는 시간이 끝났어요', 3000);
}
const popSnd = () => tone(740, 0, 0.12, 'triangle', 0.1);
// 귀신 소리: 낮게 깔리는 울림 → 어긋난 높은 소리가 올라가다 → 쾅 하고 터져요 (파일 없이 WebAudio로 만들어요)
// 귀신 소리는 assets/sound/ghost.wav 파일을 <audio>로 틀어요(가장 잘 들려요). 파일이 안 틀어지면 WebAudio로 만들어요.
let ghostAud = null;
function ghostAudio() { if (!ghostAud) { ghostAud = new Audio('assets/sound/ghost.wav'); ghostAud.preload = 'auto'; } return ghostAud; }
// (예전엔 첫 클릭 때 소리를 미리 틀어 봤는데, 시작할 때 귀신 소리가 날 수 있어서 뺐어요. 파일은 불러오기만 해 둬요)
window.addEventListener('load', () => { try { ghostAudio().load(); } catch (e) { } });
// 소리 잠금 풀기: 브라우저는 사람이 한 번 누르기 전엔 소리를 막아요. 처음 누르거나 키를 칠 때 귀신 소리를 '소리 없이' 한 번 틀었다 멈춰서 풀어 둬요
let soundOpen = false;
function unlockSound() {
  audio();
  if (!soundOpen) {
    try { const a = ghostAudio(); if (!ghost.on) { a.muted = true; const p = a.play(); if (p && p.then) p.then(() => { if (!ghost.on) { a.pause(); a.currentTime = 0; } a.muted = false; }).catch(() => { a.muted = false; }); } } catch (e) { }
    soundOpen = true;
  }
  const h = document.getElementById('sndHint'); if (h) h.remove();
}
['pointerdown', 'keydown', 'touchend'].forEach(ev => window.addEventListener(ev, unlockSound, { capture: true, passive: true }));
function soundHint() {                                                    // 발표용(?present)은 누르지 않고 바로 들어가서, 소리를 켜 달라는 안내를 띄워요
  if (soundOpen || document.getElementById('sndHint')) return;
  const d = document.createElement('div'); d.id = 'sndHint'; d.textContent = '🔊 화면을 한 번 눌러 주세요 · 귀신 소리가 켜져요';
  d.style.cssText = 'position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:60;background:#FFE14D;border:2px solid #2E3A3B;border-radius:3px;padding:8px 16px;font-size:14px;box-shadow:3px 3px 0 rgba(0,0,0,.25);cursor:pointer';
  d.onclick = unlockSound; document.body.appendChild(d);
}
let ghostSoundOk = '';                                                                         // 디버그용: 어떤 방식으로 소리가 났는지
function ghostSound(sec) {
  const a = ghostAudio(); a.muted = false; a.volume = Math.max(0, Math.min(1, CONFIG.SCARE_VOLUME)); a.currentTime = 0;
  const p = a.play();
  if (p && p.then) p.then(() => { ghostSoundOk = '파일 재생'; }).catch(err => { ghostSoundOk = 'WebAudio(파일 막힘: ' + (err && err.name) + ')'; ghostSoundWeb(sec); });
  else ghostSoundWeb(sec);
}
function ghostSoundWeb(sec) {
  audio(); if (!ac) return;
  if (ac.state !== 'running') { ac.resume().then(() => ghostSoundPlay(sec)).catch(() => { }); return; }   // 소리가 막혀 있으면 풀린 뒤에 재생해요
  ghostSoundPlay(sec);
}
function ghostSoundPlay(sec) {
  if (!ac || !ghost.on) return;
  const t0 = ac.currentTime, V = CONFIG.SCARE_VOLUME;
  const master = ac.createGain(); master.gain.setValueAtTime(0.0001, t0);
  master.gain.exponentialRampToValueAtTime(V * 0.35, t0 + 0.6); master.gain.linearRampToValueAtTime(V * 0.6, t0 + 1.9);
  master.gain.linearRampToValueAtTime(V, t0 + 2.2); master.gain.linearRampToValueAtTime(V * 0.75, t0 + 3.2); master.gain.linearRampToValueAtTime(0.0001, t0 + sec);
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -24; comp.ratio.value = 6;       // 작은 소리도 크게 들리게 눌러 줘요
  const out = ac.createGain(); out.gain.value = 0.7;                                                      // 찌그러지지 않게 마지막에 살짝 낮춰요
  master.connect(comp); comp.connect(out); out.connect(ac.destination); ghost.master = master;
  const osc = (type, f0, f1, tA, tB, vol, vib) => {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t0 + tA); o.frequency.exponentialRampToValueAtTime(f1, t0 + tB);
    g.gain.value = vol; o.connect(g); g.connect(master);
    if (vib) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = vib[0]; lg.gain.value = vib[1]; l.connect(lg); lg.connect(o.frequency); l.start(t0); l.stop(t0 + sec + 0.1); }
    o.start(t0 + tA); o.stop(t0 + sec + 0.1);
  };
  osc('sawtooth', 150, 96, 0, 3, 0.45, [5.5, 6]);               // 낮게 깔리는 울림 (노트북 스피커에서도 들리는 높이)
  osc('sawtooth', 158, 101, 0, 3, 0.35, [4.5, 6]);              // 살짝 어긋난 울림
  osc('square', 75, 48, 0, 3, 0.25, null);                      // 아주 낮은 바닥
  osc('sine', 622, 1244, 0.6, 2.2, 0.4, [6, 14]);               // 올라가는 높은 소리 (둘이 서로 불협)
  osc('sine', 880, 1760, 0.7, 2.2, 0.32, [7, 20]);
  osc('sawtooth', 1200, 300, 2.2, 2.9, 0.6, [30, 40]);          // 쾅 (터지는 소리)
  osc('square', 400, 90, 2.2, 3.2, 0.35, [18, 30]);
  const len = Math.floor(ac.sampleRate), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource(), bp = ac.createBiquadFilter(), ng = ac.createGain(); src.buffer = buf; src.loop = true; bp.type = 'bandpass'; bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(400, t0); bp.frequency.exponentialRampToValueAtTime(3000, t0 + 2.2);
  ng.gain.setValueAtTime(0.1, t0); ng.gain.linearRampToValueAtTime(0.4, t0 + 2.1); ng.gain.linearRampToValueAtTime(1.0, t0 + 2.25); ng.gain.linearRampToValueAtTime(0.15, t0 + 3);
  src.connect(bp); bp.connect(ng); ng.connect(master); src.start(t0); src.stop(t0 + sec + 0.1);
}
function startGhost(from) {
  console.log('[귀신] 시작 · 보낸 사람', from, '· 내 상태', me.state, '· 들어온 지', Math.round((Date.now() - enterAt) / 1000) + '초'); console.trace();
  const now = Date.now(), ms = CONFIG.GHOST_MS;
  me.state = 'study'; postureAct = null; postureN = 0; autoSleep = false; sleepSince = 0; sleepBlockUntil = now + CONFIG.SLEEP_BLOCK_S * 1000;   // 깨웠으니 한동안은 다시 졸음으로 안 봐요
  ghost.on = true; ghost.t0 = now; ghost.until = now + ms; ghost.from = from; shakeUntil = now + 1700; mySleepSince = 0;
  ghostSound(ms / 1000);
}
function ghostDone() { const f = PEOPLE[ghost.from]; if (f) showToast('귀신', f.name + '이 귀신을 보냈어요', 2000); }
function stopGhost() {                                                    // 아무 동작이나 하면 귀신이 사라져요
  if (!ghost.on) return; ghost.on = false; ghostDone();
  try { if (ghostAud) { ghostAud.pause(); ghostAud.currentTime = 0; } } catch (e) { }
  try { if (ghost.master) { ghost.master.gain.cancelScheduledValues(ac.currentTime); ghost.master.gain.setTargetAtTime(0.0001, ac.currentTime, 0.05); } } catch (e) { }
}

// ── 시간 (한국 시각) ──────────────────────────────────────────
function kstHour() {
  const d = new Date(Date.now() + (new Date().getTimezoneOffset() + 540) * 60000);
  return ((d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600 + hourShift) % 24 + 24) % 24;
}
function timeU(h) {                                   // 0 낮 · 1 노을 · 2 밤 (연속)
  const k = [[0, 2], [5, 2], [6.5, 1], [8.5, 0], [16.5, 0], [18.5, 1], [21, 2], [24, 2]];
  for (let i = 0; i < k.length - 1; i++) {
    if (h >= k[i][0] && h <= k[i + 1][0]) { const t = (h - k[i][0]) / (k[i + 1][0] - k[i][0]); return lerp(k[i][1], k[i + 1][1], t * t * (3 - 2 * t)); }
  }
  return 2;
}
function clockText(h) {
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  const ph = (h >= 8.5 && h < 16.5) ? '낮' : (h >= 16.5 && h < 21) ? '저녁' : (h >= 5 && h < 8.5) ? '아침' : '밤';
  return [(hh < 12 ? '오전 ' : '오후 ') + (hh % 12 === 0 ? 12 : hh % 12) + ':' + nf(mm, 2), ph];
}
const mmss = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + nf(s % 60, 2); };
const hmss = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600); return h ? h + ':' + nf(Math.floor(s % 3600 / 60), 2) + ':' + nf(s % 60, 2) : mmss(s); };
let studyMet = false;                                                   // 이번 공부에서 정한 시간을 채웠다는 알림을 한 번만 띄워요

// ── 그리기 ────────────────────────────────────────────────────
function viewSize() { const d = document.documentElement; return [Math.round(d.clientWidth || innerWidth), Math.round(d.clientHeight || innerHeight)]; }
function draw() {
  { const [vw, vh] = viewSize(); if (vw && vh && (vw !== width || vh !== height)) resizeCanvas(vw, vh); }   // 창 크기가 바뀌면 그림도 항상 꽉 차게 (사파리에서 크기 알림이 늦을 때 대비)
  background('#DCE6EA');
  if (!started || !place) return;
  const now = Date.now();
  if (DEMO) stepBots();
  tick(now);
  updatePlace();
  const rest = me.zone === 'rest';
  zoomT = lerp(zoomT, rest ? 1 : 0, 0.06);
  const e = zoomT * zoomT * (3 - 2 * zoomT);
  const SP = CONFIG.SPOTS[place], zf = lerp(1, CONFIG.ZOOM_ON_REST ? 1.75 : 1, e);
  const S = Math.min(width / 1600, height / 1000); camBaseS = S;     // 장면 전체가 잘리지 않고 다 보이게 (남는 가장자리는 아래에서 흐린 배경으로 채워요)
  curScale = S * zf;
  const viewW = width / curScale, viewH = height / curScale;
  const mid = (c, view, total) => view >= total ? total / 2 : constrain(c, view / 2, total - view / 2);
  const cx = mid(lerp(800, SP.crop[0], e), viewW, 1600), cy = mid(lerp(500, SP.crop[1], e), viewH, 1000);
  const sh = now < shakeUntil ? [Math.sin(now / 24) * 8, Math.cos(now / 19) * 5] : [0, 0];
  const h = kstHour(), u = timeU(h); curU = u;

  if (Math.abs(width / height - 1.6) > 0.01) {                       // 화면 비율이 장면(16:10)과 다르면, 남는 가장자리를 같은 배경으로 어둡게 채워요
    push(); translate(width / 2, height / 2); scale(Math.max(width / 1600, height / 1000) * 1.04); translate(-800, -500); drawBg(u); pop();
    push(); noStroke(); fill(12, 16, 34, 150); rect(0, 0, width, height); pop();
  }
  push();
  translate(width / 2 + sh[0], height / 2 + sh[1]); scale(curScale); translate(-cx, -cy);
  drawBg(u);
  const t = now / 1000;
  const all = players().slice().sort((a, b) => walkY(a, SP) - walkY(b, SP));
  all.filter(g => !(g.zone === 'rest' || isWalking(g))).forEach(g => drawPlayer(g, SP, t));      // 공부 자리 쪽
  drawFocus(e, u);                                                                                 // 쉬는 중엔 공부 자리가 어두워져요
  all.filter(g => g.zone === 'rest' || isWalking(g)).forEach(g => drawPlayer(g, SP, t));          // 쉬는 곳 쪽
  pop();
  drawHud(h);
  drawCam();
  drawToast(now);
  drawGhostFx(now);
  syncChat(now);
  syncDock(now);
}

function tick(now) {
  judgeStep(now); if (frameCount % 120 === 0) callSync(); Object.keys(rxAudio).forEach(k => rxAudio[k].muted = me.muted);
  const dt = Math.min(0.2, (millis() - lastMs) / 1000); lastMs = millis();
  if (me.zone === 'study' && me.state === 'study' && !winAway) { cycleSec += dt; totalToday += dt; logStudy(dt); }
  if (me.zone === 'rest' && now >= me.restEnd) { endRest(); backNag = { on: !!CONFIG.BACK_NAG_S, n: 0, next: now + 3000, until: now + CONFIG.BACK_WATCH_S * 1000 }; showToast('쉬는 시간 끝', '자리로 돌아가요'); }
  backNagStep(now);
  pushBoard(); if ($('archive').classList.contains('show') && frameCount % 60 === 0) drawVs();
  if (millis() - lastSave > 5000) { lastSave = millis(); const d = new Date(); localStorage.setItem('gs_total_' + d.getFullYear() + (d.getMonth() + 1) + d.getDate(), String(Math.round(totalToday))); }
  const here = new Set(players().map(g => g.idx)); seen.forEach(i => { if (!here.has(i)) seen.delete(i); });
  if (now - enterAt > 2500) {                                   // 친구가 졸기 시작하면 짧게 알려줘요
    const nowSleep = [];
    players().forEach(g => { if (g.idx === me.idx) return; const cur = wakeable(g); if (cur && !sleepSeen[g.idx]) nowSleep.push(PEOPLE[g.idx].name + (g.state === 'sleep' ? '(졸음)' : '(딴짓)')); sleepSeen[g.idx] = cur; });
    if (nowSleep.length) showToast('깨워주세요', nowSleep.join(' · ') + ' — "야 일어나" 하거나 귀신 보내기를 눌러요', 2200);
  }
  players().forEach(g => {                                      // 새 친구 들어옴
    if (!seen.has(g.idx)) { seen.add(g.idx); if (g.idx !== me.idx) { if (!me.muted) ding(); showToast('띠링!', PEOPLE[g.idx].name + '이 들어왔어요'); } }
    if (g.idx !== me.idx && g.handAt && now - g.handAt < 8000 && raiseSeen[g.idx] !== g.handAt) {   // 손 든 친구
      raiseSeen[g.idx] = g.handAt;
      if (me.muted) pendingRaise = { name: PEOPLE[g.idx].name, at: g.handAt }; else { ding(); showToast('할 말 있어요', PEOPLE[g.idx].name + '이 손을 들었어요'); }
    }
  });
}
// 왼쪽 위 장소 이름: 누르면 목록이 열리고, 고르면 그 장소로 옮겨요(여럿이 접속했을 땐 과반수 투표)
function buildPlaceMenu() {
  const menu = $('placeMenu'); menu.innerHTML = ''; menu.classList.remove('open');
  Object.keys(CONFIG.PLACES).forEach(k => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.k = k; b.textContent = CONFIG.PLACES[k].ko;
    b.onclick = () => { b.blur(); audio(); menu.classList.remove('open'); me.vote = k; if (!DEMO && place !== k) showToast('장소 투표', CONFIG.PLACES[k].ko + '에 한 표 · 과반수가 되면 옮겨요'); syncPlaceBtn(); };
    menu.appendChild(b);
  });
  $('placeBtn').onclick = e => { e.stopPropagation(); $('placeBtn').blur(); menu.classList.toggle('open'); };
  document.addEventListener('pointerdown', e => { if (!e.target.closest || !e.target.closest('#placeBox')) menu.classList.remove('open'); });
}
let placeSig = '';
function syncPlaceBtn() {
  if (!place || placeSig === place + '|' + me.vote) return; placeSig = place + '|' + me.vote;
  $('placeBtn').textContent = CONFIG.PLACES[place].ko + ' ▾';
  document.querySelectorAll('#placeMenu button').forEach(b => b.classList.toggle('on', b.dataset.k === place));
}
function updatePlace() {
  syncPlaceBtn();                                        // 과반수가 말한 장소로 옮겨요
  const ps = players().filter(g => g.vote); if (!ps.length) return;
  const cnt = {}; ps.forEach(g => { cnt[g.vote] = (cnt[g.vote] || 0) + 1; });
  const n = players().length;
  for (const k in cnt) if (cnt[k] > n / 2 && k !== place && CONFIG.PLACES[k]) { place = k; showToast('장소 이동', CONFIG.PLACES[k].ko + '로 옮겼어요'); return; }
}
const spotOf = (g, SP) => (g.zone === 'rest' ? SP.lounge : SP.study)[g.idx];

let bgCache = { cv: null, key: '' };
function drawBg(u) {                                                     // 낮·노을·밤을 섞은 배경은 시간이 조금 바뀔 때만 다시 만들어 두고, 매번은 한 장만 그려요
  const day = imgs.bg[place + '_day'], dusk = imgs.bg[place + '_dusk'], night = imgs.bg[place + '_night'];
  const key = place + '|' + (Math.round(u * 200) / 200);
  if (bgCache.key !== key || !bgCache.cv) {
    const W = dusk.width || 2400, H = dusk.height || 1500;
    if (!bgCache.cv) bgCache.cv = document.createElement('canvas');
    const cv = bgCache.cv; if (cv.width !== W) { cv.width = W; cv.height = H; }
    const x = cv.getContext('2d'); x.globalAlpha = 1; x.drawImage(dusk.canvas, 0, 0, W, H);
    if (u <= 1) { x.globalAlpha = 1 - u; x.drawImage(day.canvas, 0, 0, W, H); } else { x.globalAlpha = u - 1; x.drawImage(night.canvas, 0, 0, W, H); }
    x.globalAlpha = 1; bgCache.key = key;
  }
  const c = drawingContext;
  c.save(); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  c.drawImage(bgCache.cv, 0, 0, 1600, 1000);
  c.restore();
}
// 쉬는 중엔 쉬는 곳(오른쪽 40%)만 또렷하게, 공부 자리(왼쪽 60%)는 어둡게 눌러요 (확대 대신 '거기로 시선이 모이는' 효과)
const REST_X = 960, CHAR_W = 150;           // 캐릭터 크기 (예전 184)
let curScale = 1;
function drawFocus(e, u) {
  if (e < 0.01) return;
  const c = drawingContext, g = c.createLinearGradient(0, 0, REST_X + 60, 0), a = 0.62 * e;
  g.addColorStop(0, 'rgba(14,18,36,' + a + ')'); g.addColorStop(0.86, 'rgba(14,18,36,' + a + ')'); g.addColorStop(1, 'rgba(14,18,36,0)');
  c.save(); c.fillStyle = g; c.fillRect(-4, -4, REST_X + 64, 1008); c.restore();
}
// 걸어가기: 자리가 바뀌면 천천히 이동해요
const walkPos = {};
function walkTarget(g, SP) { return spotOf(g, SP); }
function stepWalk(g, SP) {
  const tg = walkTarget(g, SP);
  let w = walkPos[g.idx];
  if (!w || (g.state === 'away' && g.zone !== 'rest')) { w = walkPos[g.idx] = { x: tg[0], y: tg[1], moving: false }; return w; }
  const dx = tg[0] - w.x, dy = tg[1] - w.y, d = Math.hypot(dx, dy), step = 520 * Math.min(0.1, (deltaTime || 16) / 1000);
  if (d <= step) { w.x = tg[0]; w.y = tg[1]; w.moving = false; } else { w.x += dx / d * step; w.y += dy / d * step; w.moving = true; }
  return w;
}
const isWalking = g => !!(walkPos[g.idx] && walkPos[g.idx].moving);
const walkY = (g, SP) => { const w = walkPos[g.idx]; return w ? w.y : spotOf(g, SP)[1]; };
// 캐릭터 그림은 화면에 그릴 크기에 맞춰 미리 곱게 줄여 두어요 (그냥 줄이면 가장자리가 깨져 보여요)
const spriteCache = {};
function crisp(im, key, cssW) {
  const tw = Math.max(32, Math.round(cssW * curScale * pixelDensity() / 8) * 8);
  if (tw >= im.width) return im;
  const ck = key + '@' + tw; if (spriteCache[ck]) return spriteCache[ck];
  if (Object.keys(spriteCache).length > 300) for (const k in spriteCache) delete spriteCache[k];
  let src = im.canvas, sw = im.width, sh = im.height;
  while (sw / 2 >= tw) {
    const c = document.createElement('canvas'); c.width = Math.round(sw / 2); c.height = Math.round(sh / 2);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
    src = c; sw = c.width; sh = c.height;
  }
  const th = Math.round(tw * im.height / im.width), out = createImage(tw, th);
  out.drawingContext.imageSmoothingQuality = 'high'; out.drawingContext.drawImage(src, 0, 0, tw, th); out.setModified(true);
  return spriteCache[ck] = out;
}
function drawPlayer(g, SP, t) {
  const i = g.idx, p = PEOPLE[i], rest = g.zone === 'rest', now = Date.now();
  const wk = stepWalk(g, SP), sp = [wk.x, wk.y], moving = wk.moving;
  if (!rest && g.state === 'away') {                                   // 자리 비움: 빈자리 표시
    delete hitBoxes[i];
    pill(sp[0] - 62, sp[1] - 40, p.name + ' · 자리 비움', { size: 15, h: 30, dot: '#B9BECF' });
    return;
  }
  const hand = g.handAt && now - g.handAt < 8000;
  let pose;
  if (moving) pose = 'stand';
  else if (rest) pose = talkUntil[i] > now ? 'talk' : 'lounge';
  else if (hand) pose = 'raise';
  else pose = g.state === 'sleep' ? 'sleep' : (g.state === 'phone' || g.state === 'tab') ? 'phone' : subjectPose(g.subject, i === 1 ? 'note' : 'study');
  let outfit = CONFIG.PLACES[place].outfit, soak = false;
  if (place === 'ryokan' && rest && !moving) { outfit = 'towel'; soak = true; }
  const im = imgs.ch[p.id + '_' + outfit + '_' + pose];
  const w = CHAR_W, hh = w * im.height / im.width, baseY = sp[1] + 0.08 * 228;
  const spr = crisp(im, p.id + '_' + outfit + '_' + pose, w);
  const bob = (g.state === 'sleep' && !rest) ? Math.sin(t * 1.4 + i) * 2.5 : (moving ? -Math.abs(Math.sin(t * 11 + i)) * 7 : Math.sin(t * 2.2 + i * 1.7) * 2) + ((!rest && pose === 'study' || pose === 'note' || pose === 'lecture') ? Math.sin(t * 14 + i) * 0.7 : 0);
  const x = sp[0] - w / 2, y = (soak ? sp[1] - 0.62 * hh : baseY - hh) + bob;
  let bottom = y + hh;
  const night = constrain(curU - 1, 0, 1), dim = constrain(curU, 0, 1);
  if (!soak) groundShadow(sp[0], y + hh - 7, im.height / im.width > 1.4 ? w * 0.55 : w, night, dim);           // 바닥에 닿는 그림자 (밤엔 더 짙게)
  tint(...charTint(curU));                                              // 장면 밝기에 맞춰 캐릭터도 어두워져요
  if (soak) {
    image(spr, x, y, w, hh * 0.66, 0, 0, spr.width, spr.height * 0.66);
    noFill(); stroke(255, 230); strokeWeight(4); ellipse(x + w / 2, y + hh * 0.65, w * 0.88, hh * 0.1); noStroke();
    bottom = y + hh * 0.66;
  } else image(spr, x, y, w, hh);
  noTint(); noteHit(i, x, y, w, soak ? hh * 0.66 : hh);
  // 이름표
  let st = moving ? (rest ? '쉬러 가는 중' : '돌아오는 중') : rest ? '쉬는 중 ' + mmss((g.restEnd - now) / 1000) : (KO_STATE[g.state] || '');
  if (g.muted) st += ' · 음소거';
  pill(sp[0] - textW(p.name + ' · ' + st, 15) / 2 - 21, bottom + 16, p.name + ' · ' + st, { size: 15, h: 28, dot: p.color, pad: 12 });
  if (g.subject && !rest) pill(sp[0] - textW(g.subject, 13) / 2 - 12, bottom + 44, g.subject, { size: 13, h: 24, pad: 10, bg: '#FFF6C9' });   // 지금 하는 공부
  if (hand && !rest) pill(sp[0] - 62, y - 8, talking(g) ? '🎙 말하는 중' : '할 말 있어요', { bg: '#FFE14D', size: 16, h: 32 });
  if (ghostSent[i] && now < ghostSent[i]) { const q = 1 - (ghostSent[i] - now) / 2400; drawGhost(x + w * 0.5 + Math.sin(t * 5) * 8, y - 30 - q * 70, 70 + q * 40, 255 * Math.min(1, (1 - q) * 3), t); }
  if (g.state === 'sleep' && !rest) for (let k = 0; k < 3; k++) {
    const ph = (t * 0.5 + k / 3) % 1; push(); noStroke(); fill(lerp(34, 236, night), lerp(32, 238, night), lerp(42, 255, night), Math.sin(ph * Math.PI) * 255); textStyle(BOLD); textSize(20 + ph * 12); textAlign(CENTER, CENTER);
    text('z', x + w * 0.78 + ph * 28, y + 36 - ph * 44); pop();
  }
  if (g.muted && !rest) { push(); noStroke(); fill(224, 106, 106); ellipse(x + w * 0.82, y + 26, 30, 30); fill(255); textAlign(CENTER, CENTER); textSize(15); textStyle(BOLD); text('✕', x + w * 0.82, y + 27); pop(); }
}
function drawGhost(cx, cy, s, a, t) {                                      // 흰 귀신 (둥근 머리 + 물결 치마 + 까만 눈 · 입)
  push(); translate(cx, cy); noStroke();
  fill(190, 215, 255, a * 0.18); ellipse(0, 0, s * 1.5, s * 1.6);          // 으스스한 푸른 빛
  fill(238, 245, 255, a); beginShape(); vertex(-s * 0.5, s * 0.55); vertex(-s * 0.5, -s * 0.1);
  bezierVertex(-s * 0.5, -s * 0.78, s * 0.5, -s * 0.78, s * 0.5, -s * 0.1); vertex(s * 0.5, s * 0.55);
  for (let i = 0; i <= 24; i++) vertex(s * 0.5 - s * i / 24, s * 0.58 + Math.sin(i / 24 * Math.PI * 6 + t * 7) * s * 0.07);
  endShape(CLOSE);
  ellipse(-s * 0.55, s * 0.12 + Math.sin(t * 6) * s * 0.03, s * 0.2, s * 0.3); ellipse(s * 0.55, s * 0.12 + Math.sin(t * 6 + 2) * s * 0.03, s * 0.2, s * 0.3);   // 팔
  fill(18, 20, 40, a); ellipse(-s * 0.18, -s * 0.15, s * 0.17, s * 0.27); ellipse(s * 0.18, -s * 0.15, s * 0.17, s * 0.27);                                  // 눈
  ellipse(0, s * 0.17, s * 0.2, s * (0.26 + 0.1 * Math.sin(t * 9)));                                                                                         // 입
  pop();
}
function drawGhostFx(now) {                                                // 귀신이 천천히 다가와 화면을 가득 채워요
  if (!ghost.on) return;
  if (now > ghost.until) { ghost.on = false; ghostDone(); return; }
  const p = (now - ghost.t0) / CONFIG.GHOST_MS, a = p < 0.06 ? p / 0.06 : p > 0.82 ? (1 - p) / 0.18 : 1, ease = Math.min(1, p / 0.5), e = ease * ease * (3 - 2 * ease), t = now / 1000;
  push(); noStroke(); fill(6, 8, 28, 175 * a); rect(0, 0, width, height);
  const k = p > 0.38 && p < 0.62 ? 8 : 2, jx = (Math.random() - 0.5) * k, jy = (Math.random() - 0.5) * k;
  const s = lerp(110, Math.min(width, height) * 0.8, e);
  drawGhost(width / 2 + Math.sin(t * 2.4) * 28 * (1 - e) + jx, lerp(height * 0.95, height * 0.5, e) + jy, s, 255 * a, t);
  if (p > 0.42 && p < 0.5 && Math.floor(now / 70) % 2) { fill(255, 255, 255, 90 * a); rect(0, 0, width, height); }   // 번쩍
  pop();
}
function charTint(u) {                               // 낮 → 노을 → 밤 색 곱하기
  if (u <= 1) return [255, lerp(255, 226, u), lerp(255, 210, u)];
  const t = u - 1; return [lerp(255, 176, t), lerp(226, 188, t), lerp(210, 232, t)];
}
function groundShadow(cx, cy, w, night, dim) {      // 부드러운 접지 그림자
  push(); noStroke(); const a = lerp(0.12, 0.40, night) * (0.7 + 0.3 * dim);
  for (let k = 0; k < 4; k++) { const f = 1 - k * 0.2; fill(16, 18, 40, 255 * a * 0.32); ellipse(cx, cy, w * 0.92 * f, 30 * f); }
  pop();
}
function textW(s, size) { push(); textSize(size); textStyle(BOLD); const w = textWidth(s); pop(); return w; }
function drawSpeech(s, SP) {
  const g = players().find(q => q.idx === s.from); if (!g || g.zone !== 'rest') return;
  const sp = SP.lounge[s.from]; push(); textSize(17); textStyle(NORMAL);
  const w = Math.min(280, textWidth(s.text) + 30), x = sp[0] - w / 2, y = (place === 'ryokan' ? sp[1] - 0.62 * 228 * CHAR_W / 184 : sp[1] + 0.08 * 228 - 294 * CHAR_W / 184) - 44;
  noStroke(); fill(38, 48, 43, 50); rect(x + 3, y + 3, w, 36, 3); stroke('#3A4741'); strokeWeight(2); fill('#F3F7F7'); rect(x, y, w, 36, 3); noStroke(); triangle(sp[0] - 8, y + 36, sp[0] + 8, y + 36, sp[0], y + 48);
  fill('#26302B'); textAlign(CENTER, CENTER); text(s.text, x + w / 2, y + 19); pop();
}

// ── 화면 위 안내 (HUD · 내 카메라 · 안내문) ───────────────────
function pill(x, y, label, o) {
  o = o || {}; push(); textSize(o.size || 15); textStyle(BOLD);
  const pad = o.pad || 16, h = o.h || 36, w = textWidth(label) + pad * 2 + (o.dot ? 18 : 0);
  if (o.ghost) {                                                   // 투명한 글씨 칩: 색 채움 없이 글자 + 가는 테두리
    const col = color(o.fg || '#FFFFFF'), tx = x + pad + (o.dot ? 18 : 0);
    noStroke(); fill(20, 26, 40, 58); rect(x, y - h / 2, w, h, 3);                                    // 밝은 하늘에서도 읽히게 아주 옅은 어두운 막
    noFill();     stroke(red(col), green(col), blue(col), 200); strokeWeight(2); rect(x, y - h / 2, w, h, 3);
    if (o.dot) { noStroke(); fill(o.dot); ellipse(x + pad + 5, y, 9, 9); }
    noStroke(); textAlign(LEFT, CENTER);
    fill(20, 26, 40, 170); text(label, tx + 1, y + 2);                                                  // 글자 그림자 (1px)
    fill(col); text(label, tx, y + 1); pop();
    return w;
  }
  noStroke(); fill(0, 0, 0, 30); rect(x + 2, y - h / 2 + 2, w, h, 3);
  stroke('#3A4741'); strokeWeight(2); fill(o.bg || '#E3ECEE'); rect(x, y - h / 2, w, h, 3); noStroke();
  if (o.dot) { fill(o.dot); ellipse(x + pad + 5, y, 9, 9); }
  fill(o.fg || '#26302B'); textAlign(LEFT, CENTER); text(label, x + pad + (o.dot ? 18 : 0), y + 1); pop();
  return w;
}
// 내 카메라 화면 (오른쪽 위 작은 창) — 동작이 어떻게 읽히는지 눈으로 볼 수 있어요. C 키나 설정창 버튼으로 켜고 꺼요.
let showCam = CONFIG.SHOW_CAM !== false, debugCam = false;
function drawCam() {
  if (!showCam || !video || !camOK) return;
  const w = 150, h = 112, x = width - w - 18, y = 76, c = drawingContext;   // 오른쪽 위 알약(순공·음소거) 아래
  c.save();
  c.fillStyle = 'rgba(247,250,250,0.92)'; c.fillRect(x - 6, y - 6, w + 12, h + (debugCam ? 134 : 30));
  c.strokeStyle = '#3A4741'; c.lineWidth = 2; c.strokeRect(x - 6, y - 6, w + 12, h + (debugCam ? 134 : 30));
  c.translate(x + w, y); c.scale(-1, 1);                 // 거울처럼 좌우 반전
  try { c.drawImage(video.elt, 0, 0, w, h); } catch (e) { }
  c.restore(); c.save();
  const hp = holdProgress();
  if (hp > 0) {                                          // 유지 진행 막대
    c.fillStyle = 'rgba(38,48,43,0.55)'; c.fillRect(x, y + h - 14, w, 14);
    c.fillStyle = '#7BD389'; c.fillRect(x, y + h - 14, w * hp, 14);
    c.fillStyle = '#FFFFFF'; c.font = "bold 11px " + fontStack; c.textBaseline = 'middle';
    c.fillText(((CONFIG.ACT_KO || {})[holdAct] || holdAct) + ' ' + (hp * holdNeedMs(holdAct) / 1000).toFixed(1) + '초', x + 5, y + h - 7);
  }
  c.restore(); c.save();
  const vz = vidSize();
  if (poseKp) {                                          // 포즈 모델이 읽은 눈 · 손목 점
    const dot = (n, col) => { const k = poseKp[n]; if (k && k.confidence > CONFIG.POSE_MIN_CONF) { c.fillStyle = col; c.beginPath(); c.arc(x + k.x * w / vz.vw, y + k.y * h / vz.vh, 4, 0, 7); c.fill(); } };
    dot('left_eye', '#4CAF50'); dot('right_eye', '#4CAF50'); dot('left_wrist', '#2F6BFF'); dot('right_wrist', '#FF4D6D');
  }
  handsNow.forEach(hd => { (hd.keypoints || []).forEach((k, i) => { c.fillStyle = [4, 8, 12, 16, 20].includes(i) ? '#FFB020' : '#FFFFFF'; c.beginPath(); c.arc(x + k.x * w / vz.vw, y + k.y * h / vz.vh, 2.2, 0, 7); c.fill(); }); });   // 손 21점
  c.fillStyle = '#26302B'; c.font = "12px " + fontStack; c.textBaseline = 'top';
  const act = lastLabel ? (REV[String(lastLabel).trim().toLowerCase()] || '') : '';
  c.fillText((tmReady ? (lastLabel || '…') : '모델 불러오는 중…').slice(0, 20) + (tmReady && lastLabel ? ' ' + Math.round(lastConf * 100) + '%' : ''), x, y + h + 6);
  if (!debugCam) { c.restore(); return; }
  c.fillStyle = '#55635F'; c.font = "12px " + fontStack;
  c.fillText('움직임 ' + motionNow.toFixed(1) + (micStream ? ' · 소리 ' + Math.round(micLvl * 100) : '') + (act ? ' · ' + act : ''), x, y + h + 24);
  c.fillStyle = why.startsWith('✓') ? '#2E7D32' : '#8A3B2E'; c.font = "12px " + fontStack;
  if (soundOn) { c.fillStyle = '#55635F'; c.fillText(('소리 ' + soundNote).slice(0, 20), x, y + h + 106); }
  if (CONFIG.SLEEP_AUTO) { c.fillStyle = '#55635F'; c.fillText(sleepWhy.slice(0, 20), x, y + h + 78); c.fillText('움직임 ' + sleepEma.toFixed(3), x, y + h + 92); }
  if (handUse()) { c.fillStyle = '#55635F'; c.fillText(('손 ' + handWhy).slice(0, 22), x, y + h + 120); }
  c.fillText(why.slice(0, 18), x, y + h + 42); if (why.length > 18) c.fillText(why.slice(18, 36), x, y + h + 56);
  c.restore();
}
function drawHud(h) {
  const rest = me.zone === 'rest', now = Date.now(), left = STUDY_S - cycleSec;
  let label, frac, hi = false;
  if (rest) { const rem = Math.max(0, (me.restEnd - now) / 1000); label = '쉬는 시간  ' + mmss(rem) + ' 남음'; frac = 1 - rem / (REST_MS / 1000); }
  else {                                                                // 공부한 시간이 계속 올라가요 (정한 시간을 넘겨도 그대로 이어서 공부할 수 있어요)
    label = '공부  ' + hmss(cycleSec) + (me.state === 'study' ? '' : '  (멈춤)'); frac = cycleSec / STUDY_S;
    if (left <= 0) studyMet = true;                                    // 알림 없이 조용히 세요 — 채운 뒤엔 쉬러 갈 때 막지 않아요
  }
  textSize(17); textStyle(BOLD);
  const w = pill(width / 2 - (textWidth(label) + 32) / 2, 34, label, { size: 17, ghost: true, fg: hi ? '#FFE14D' : '#FFFFFF' });
  const bx = width / 2 - w / 2, by = 58;                                  // 얼마나 남았는지 보이는 진행 막대
  noStroke(); fill(20, 26, 40, 90); rect(bx, by, w, 7, 3);
  fill(rest ? '#8EC9F0' : (left > 0 ? '#7BD389' : '#FFE14D')); rect(bx, by, w * constrain(frac, 0, 1), 7, 3);
  drawCallBanner(); drawCamWatch();
  const jl = judgeLine();
  if (jl) pill(width / 2 - (textW(jl.t, 14) + 28) / 2, 90, jl.t, { size: 14, h: 28, pad: 14, ghost: true, fg: jl.lv === 2 ? '#FF9A9A' : jl.lv === 1 ? '#FFE14D' : '#FFFFFF' });
  if (me.muted) pill(width - 20 - 96, 34, '음소거 중', { size: 14, ghost: true, fg: '#FF9A9A' });
  else { const tt = '오늘 순공 ' + Math.floor(totalToday / 60) + '분'; const tw = textW(tt, 14) + 32; pill(width - 20 - tw, 34, tt, { size: 14, ghost: true }); }
  drawHoldRing();
}
function drawHoldRing() {                                                   // 손동작을 유지하는 동안 아래쪽 가운데에 차오르는 링 (글씨 없이)
  const p = holdProgress(), ic = { ten: '🖐', raise: '✋', back: '👍' }[holdAct];
  if (p <= 0 || !ic) return;
  const cx = width / 2, cy = height - 58, r = 30;
  push(); noStroke(); fill(20, 26, 40, 110); ellipse(cx, cy, r * 2 + 12);
  noFill(); stroke(255, 255, 255, 70); strokeWeight(5); ellipse(cx, cy, r * 2);
  stroke('#7BD389'); strokeCap(ROUND); arc(cx, cy, r * 2, r * 2, -HALF_PI, -HALF_PI + TWO_PI * p);
  noStroke(); textAlign(CENTER, CENTER); textSize(28); fill(255); text(ic, cx, cy + 2); pop();
}
function showToast(chip, text, ms) { toastMsg = { chip, text, until: Date.now() + (ms || 2200) }; }
function drawToast(now) {
  if (!toastMsg || now > toastMsg.until) return;
  push(); textSize(13); textStyle(BOLD);
  const tw = textWidth(toastMsg.text); textSize(11); const cw = textWidth(toastMsg.chip) + 18; textSize(13);
  const w = cw + tw + 30, h = 34, y = 126;                       // '집중 중' 알약 바로 아래
  let x = width / 2 - w / 2; if (showCam && video && camOK) x = Math.min(x, width - 224 - 18 - 6 - 14 - w); x = Math.max(8, x);   // 위쪽에 띄우고, 오른쪽 카메라 창은 피해요
  noStroke(); fill(38, 48, 43, 60); rect(x + 3, y + 3, w, h, 3); stroke('#3A4741'); strokeWeight(1.5); fill('#E3ECEE'); rect(x, y, w, h, 3); noStroke();
  fill('#C6DCB1'); stroke('#3A4741'); strokeWeight(1); rect(x + 5, y + 5, cw, h - 10, 2); noStroke(); fill('#26302B'); textAlign(LEFT, CENTER); textSize(11); text(toastMsg.chip, x + 14, y + h / 2 + 1);
  fill('#26302B'); textSize(13); text(toastMsg.text, x + cw + 15, y + h / 2 + 1); pop();
}
let chatHidden = false, wasRest = false, unreadChat = 0;     // 채팅을 닫아 둔 동안 새로 온 메시지 수
function syncChat(now) {
  const resting = me.zone === 'rest' && zoomT > 0.55 && !isWalking(me);
  if (resting && !wasRest) { chatHidden = false; const live = chatMsgs.slice(); chatMsgs = chatHistory().map(m => Object.assign({}, m, { old: true })); live.forEach(m => { if (!chatMsgs.some(x => x.from === m.from && x.t === m.t)) chatMsgs.push(m); }); renderChat(); }   // 새로 쉬러 가면 채팅창이 다시 열리고, 지난 대화도 보여요
  wasRest = resting;
  const show = resting && !chatHidden;
  $('chat').classList.toggle('show', show);
  $('chatOpen').classList.toggle('show', resting && chatHidden);
  if (!chatHidden || !resting) unreadChat = 0;
  const bd = $('chatBadge'); bd.textContent = unreadChat > 99 ? '99+' : String(unreadChat || ''); bd.classList.toggle('on', unreadChat > 0);
  if (show) $('chatLeft').textContent = '쉬는 시간 ' + mmss((me.restEnd - now) / 1000) + ' 남음';
}

// 시작 창: 어떤 화면에서도 같은 비율로 (가로 74% · 세로 80% 안에서 최대한 크게)
function fitStart() {
  const st = document.getElementById('start'); if (!st) return; const w = st.querySelector('.win'); if (!w) return;
  w.style.zoom = 1; const h = w.offsetHeight || 600;
  const z = Math.min(window.innerWidth * 0.74 / 740, window.innerHeight * 0.8 / h);
  w.style.zoom = Math.max(0.5, Math.min(2.2, z)).toFixed(3);
}
window.addEventListener('resize', fitStart);
window.addEventListener('load', fitStart);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitStart);
setTimeout(fitStart, 300); setTimeout(fitStart, 1500);
if (window.ResizeObserver) window.addEventListener('DOMContentLoaded', () => { const w = document.querySelector('#start .winBody'); if (w) new ResizeObserver(() => fitStart()).observe(w); });

// I 키: 연결 상태 (소리·캠이 안 될 때 원인 찾기)
let netBox = null;
function netInfo() {
  if (netBox) { clearInterval(netBox.t); netBox.remove(); netBox = null; return; }
  netBox = document.createElement('div');
  netBox.style.cssText = 'position:fixed;left:16px;top:64px;z-index:40;background:#fff;border:2px solid #2E3A3B;border-radius:3px;padding:10px 12px;font:12px/1.6 monospace;white-space:pre;box-shadow:3px 3px 0 rgba(0,0,0,.2)';
  document.body.appendChild(netBox);
  const draw = () => {
    const same = guests.filter(g => g && g.idx === me.idx).length;
    const cam = video && video.elt && video.elt.srcObject, ok = v => v ? 'O' : 'X';
    const L = ['연결 상태 (I 키로 닫기)', '버전  v30', '주소  ' + location.host, 'TURN  ' + ok(CONFIG.ICE_SERVERS.some(x => JSON.stringify(x.urls).includes('turn:'))),
      '마이크 ' + ok(callStream && callStream.getAudioTracks().some(t => t.readyState === 'live')) + '   카메라 ' + ok(cam && cam.getVideoTracks().some(t => t.readyState === 'live')) + '   캠 보여주기 ' + ok(camAllow),
      '나로 접속한 창  ' + same + (same > 1 ? '  ← 창이 두 개예요! 하나 닫아요' : '')];
    players().filter(g => g.idx !== me.idx).forEach(g => {
      const st = pc => pc ? pc.connectionState : '-';
      L.push(PEOPLE[g.idx].name + (g.bot ? '(연습)' : '') + '  소리 보내기 ' + st(tx[g.idx]) + ' · 받기 ' + st(rx[g.idx]) + ' · 캠 ' + (vrx[g.idx] ? st(vrx[g.idx]) : vtx[g.idx] ? '보내는중 ' + st(vtx[g.idx]) : '-'));
    });
    if (window.__errs && window.__errs.length) { L.push('', '최근 오류'); window.__errs.slice(-4).forEach(x => L.push('  ' + x)); }
    netBox.textContent = L.join('\n');
  };
  draw(); netBox.t = setInterval(draw, 1000);
}
setInterval(() => {                                                       // 같은 사람으로 두 창이 열려 있으면 알려줘요 (소리·캠이 엉켜요)
  if (!started || DEMO || !guests) return;
  if (guests.filter(g => g && g.idx === me.idx).length > 1 && !netInfo.warned) { netInfo.warned = 1; showToast('창이 두 개예요', PEOPLE[me.idx].name + '(으)로 다른 창이나 탭에서도 들어와 있어요. 하나만 남겨 주세요', 6000); }
}, 5000);

// 오류 기록: 발표·사용 중 생긴 오류를 모아 두고 I 키 연결 상태 창 맨 아래에 보여줘요 (디버깅용)
window.__errs = [];
function noteErr(m) { try { const t = new Date().toTimeString().slice(0, 8); window.__errs.push(t + ' ' + String(m).slice(0, 140)); if (window.__errs.length > 20) window.__errs.shift(); localStorage.setItem('gs_errs', JSON.stringify(window.__errs)); } catch (e) { } }
window.addEventListener('error', e => noteErr((e.message || 'error') + (e.filename ? ' @' + e.filename.split('/').pop() + ':' + e.lineno : '')));
window.addEventListener('unhandledrejection', e => noteErr('promise: ' + (e.reason && (e.reason.message || e.reason.name) || e.reason)));
