/* 방과후 신화부 — 입부 신청 → 관리자 배정 → 정체 공개 → 기록
   누가 무엇을 읽고 쓰는지는 firestore.rules 가 정한다. 여기서 버튼을 숨기는 것은 편의일 뿐이다. */
import {
  onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile, signOut
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  getFirestore, doc, collection, getDoc, setDoc, deleteDoc, onSnapshot, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { app, auth, emailOf, idBytes, MAX_ID_BYTES } from './firebase-init.js';
import { STORY } from './club-story.js';

const GODS = ['제우스', '포세이돈', '아레스', '헤파이스토스', '헤르메스', '아르테미스',
  '아테나', '아폴론', '데메테르', '헤라', '아프로디테', '디오니소스'];
const db = getFirestore(app);
const $ = (id) => document.getElementById(id);
const say = (id, text) => { $(id).textContent = text; };
const wantAdmin = new URLSearchParams(location.search).has('admin');

let uid = null, isAdmin = false, sign = null, assigned = null, progress = {};
let ready = false, failed = '', wantEnter = false, submitting = false;
let filed = null;   /* 방금 낸 신청서 {uid, data}. 저장 전에 떠난 '없음' 답이 늦게 와도 이쪽을 믿는다 */
let screen = 'home', pos = 0, stops = [];

function reason(err) {
  console.error('[club]', err);
  switch (err && err.code) {
    case 'auth/email-already-in-use': return '이미 쓰이고 있는 아이디예요. 내 아이디라면 처음 화면에서 로그인해 주세요.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found': return '아이디나 비밀번호가 맞지 않아요.';
    case 'auth/too-many-requests': return '여러 번 틀려서 잠시 막혔어요. 조금 뒤에 다시 해 주세요.';
    case 'auth/weak-password': return '비밀번호는 6자 이상이어야 해요.';
    case 'auth/invalid-email': return '이 아이디는 쓸 수 없어요. 다른 아이디로 해 주세요.';
    default: return '연결하지 못했어요. 잠시 뒤 다시 해 주세요.';
  }
}

/* ── 화면 ─────────────────────────────────── */
function paintNext(name) {
  $('nextbar').hidden = name !== 'log';
  $('next').hidden = pos >= STORY.length;
  $('today').hidden = pos < STORY.length;
}
function show(name) {
  screen = name;
  document.body.dataset.s = name;
  for (const s of document.querySelectorAll('section')) s.inert = s.id !== name;
  paintNext(name);
  $('reveal').hidden = true;
  $('acct').hidden = !!uid;
  if (name !== 'log') scrollTo(0, 0);
}

const done = () => (progress.pos || 0) >= STORY.length;

function paintHome() {
  $('enter').firstElementChild.textContent =
    !ready ? '입장하기'
      : assigned ? (progress.god === assigned.god ? (done() ? '첫째 날로' : '이어 읽기') : '판정 확인하기')
        : sign ? '판정 기다리기' : '입부 신청하기';
  $('tologin').hidden = !ready || !!uid;
  $('logout').hidden = !uid;
  $('tocamp').hidden = !(isAdmin || (assigned && progress.god === assigned.god));
  $('toghost').hidden = $('tostat').hidden = !(assigned && progress.god === assigned.god);
  $('tolog').hidden = $('tostat').hidden || !done();
  $('toadmin').hidden = !(isAdmin || (wantAdmin && uid));
}

function enter() {
  if (failed) { say('hm', failed); return; }
  if (!ready) { wantEnter = true; say('hm', '부원 명단을 확인하고 있어요'); return; }
  wantEnter = false;
  say('hm', '');
  if (assigned) { if (progress.god !== assigned.god) reveal(); else if (done()) location.href = 'story.html'; else openLog(); }
  else if (sign) { say('wn', sign.name); show('wait'); }
  else { show('join'); $(uid ? 'nm' : 'id').focus({ preventScroll: true }); }
}

function reveal() {
  show('wait');
  say('wn', sign ? sign.name : '');
  say('rg', assigned.god);
  $('reveal').hidden = false;
  $('start').focus({ preventScroll: true });
}

/* ── 기록 ─────────────────────────────────── */
function addLine(entry, fresh) {
  const li = document.createElement('li');
  li.className = 'e ' + entry[0] + (fresh ? ' new' : '');
  if (entry.length > 2) {
    const b = document.createElement('b');
    b.textContent = entry[1];
    li.append(b, entry[2]);
  } else li.textContent = entry[1];
  $('lines').append(li);
}

function openLog() {
  pos = Math.min(Math.max(progress.pos || 1, 1), STORY.length);
  $('lines').textContent = '';
  for (const e of STORY.slice(0, pos)) addLine(e);
  show('log');
  scrollTo(0, pos > 1 ? document.documentElement.scrollHeight : 0);
}

let saveTimer = null;
function saveProgress() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (uid) setDoc(doc(db, 'users', uid, 'club', 'progress'), progress).catch((e) => console.warn('[club] 읽은 위치 저장 실패', e));
}

$('start').onclick = () => {
  progress = { god: assigned.god, pos: progress.pos || 1 };
  saveProgress();
  openLog();
  $('next').focus({ preventScroll: true });
};
$('next').onclick = () => {
  if (pos >= STORY.length) return;
  addLine(STORY[pos++], true);
  progress = { ...progress, pos };
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveProgress, 700);
  paintNext(screen);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  scrollTo({ top: document.documentElement.scrollHeight, behavior: calm ? 'auto' : 'smooth' });
};
addEventListener('pagehide', () => { if (saveTimer) saveProgress(); });

/* ── 가입 · 로그인 ─────────────────────────── */
$('enter').onclick = enter;
$('tologin').onclick = () => { show('login'); $('lid').focus({ preventScroll: true }); };
$('logout').onclick = async () => { if (saveTimer) saveProgress(); await signOut(auth); show('home'); };
for (const b of document.querySelectorAll('.back')) b.onclick = () => { show('home'); paintHome(); };
$('tolog').onclick = openLog;
$('today').onclick = () => { if (saveTimer) saveProgress(); };
$('edit').onclick = () => { $('nm').value = sign.name; $('nt').value = sign.note || ''; show('join'); };

$('f').onsubmit = async (e) => {
  e.preventDefault();
  if (submitting) return;
  const id = $('id').value.trim(), pw = $('pw').value, name = $('nm').value.trim();
  const stop = (text, field) => { say('jm', text); $(field).focus(); };
  if (!uid) {
    if (!id) return stop('아이디를 적어 주세요', 'id');
    if (idBytes(id) > MAX_ID_BYTES) return stop('아이디가 너무 길어요. 한글은 10자까지예요.', 'id');
    if (pw.length < 6) return stop('비밀번호는 6자 이상이어야 해요', 'pw');
  }
  if (!name) return stop('캐릭터 이름을 적어 주세요', 'nm');

  submitting = true;
  say('jm', '신청서를 내고 있어요');
  try {
    let me = uid;
    if (!me) {
      const cred = await createUserWithEmailAndPassword(auth, emailOf(id), pw);
      me = cred.user.uid;
      await updateProfile(cred.user, { displayName: id }).catch(() => {});
      $('pw').value = '';
    }
    const data = { name, note: $('nt').value.trim(), at: (sign && sign.at) || serverTimestamp() };
    filed = { uid: me, data };
    await setDoc(doc(db, 'club_signups', me), data);
    say('jm', '');
    submitting = false;
    sign = data;
    enter();
  } catch (err) {
    filed = null;
    say('jm', reason(err));
    $('acct').hidden = !!uid;
  }
  submitting = false;
};

$('lf').onsubmit = async (e) => {
  e.preventDefault();
  if (submitting) return;
  const id = $('lid').value.trim(), pw = $('lpw').value;
  if (!id || !pw) { say('lm', '아이디와 비밀번호를 모두 적어 주세요'); return; }
  submitting = true;
  say('lm', '출석부를 확인하고 있어요');
  try {
    wantEnter = !wantAdmin;
    await signInWithEmailAndPassword(auth, emailOf(id), pw);
    $('lpw').value = '';
    say('lm', '');
    if (wantAdmin) show('home');
  } catch (err) { wantEnter = false; say('lm', reason(err)); }
  submitting = false;
};

/* ── 관리자 ───────────────────────────────── */
const people = new Map(), gods = new Map(), rows = new Map();

function makeRow(id) {
  const make = (tag) => document.createElement(tag);
  const r = { el: make('article'), name: make('b'), note: make('p'), pick: make('select'), ok: make('button'), del: make('button'), msg: make('p'), touched: false, busy: false };
  const box = make('div');
  r.el.className = 'row';
  r.ok.type = r.del.type = 'button';
  r.del.className = 'plain del';
  r.del.textContent = '신청 삭제';
  r.msg.setAttribute('role', 'status');
  r.msg.hidden = true;
  r.pick.append(new Option('배정 안 함', ''), ...GODS.map((g) => new Option(g, g)));
  box.append(r.pick, r.ok);
  r.el.append(r.name, r.note, box, r.del, r.msg);
  const run = async (work) => {
    r.busy = true; r.msg.hidden = true; paintRows();
    try { await work(); r.touched = false; }
    catch (err) { console.error('[club]', err); r.msg.textContent = '저장하지 못했어요. 다시 눌러 주세요.'; r.msg.hidden = false; }
    r.busy = false; paintRows();
  };
  r.pick.onchange = () => { r.touched = true; paintRows(); };
  r.ok.onclick = () => {
    const god = r.pick.value;
    if (god && [...gods].some(([other, g]) => other !== id && g === god)) return;
    run(() => god ? setDoc(doc(db, 'club_assign', id), { god, at: serverTimestamp() }) : deleteDoc(doc(db, 'club_assign', id)));
  };
  r.del.onclick = () => {
    if (!r.sure) {
      r.sure = true; r.del.textContent = '한 번 더 누르면 삭제돼요';
      setTimeout(() => { r.sure = false; r.del.textContent = '신청 삭제'; }, 4000);
      return;
    }
    run(async () => { await deleteDoc(doc(db, 'club_assign', id)); await deleteDoc(doc(db, 'club_signups', id)); });
  };
  $('rows').append(r.el);
  rows.set(id, r);
  return r;
}

function paintRows() {
  const owner = new Map([...gods].filter(([id]) => people.has(id)).map(([id, g]) => [g, id]));
  for (const [id, r] of rows) if (!people.has(id)) { r.el.remove(); rows.delete(id); }
  for (const [id, p] of people) {
    const r = rows.get(id) || makeRow(id), now = gods.get(id) || '';
    r.name.textContent = p.name;
    r.note.textContent = p.note || '남긴 말 없음';
    r.pick.setAttribute('aria-label', p.name + ' 배정');
    if (!r.touched) r.pick.value = now;
    for (const o of r.pick.options) {
      if (!o.value) continue;
      const taken = owner.has(o.value) && owner.get(o.value) !== id;
      o.disabled = taken;
      o.textContent = o.value + (taken ? ' (배정됨)' : '');
    }
    const same = r.pick.value === now;
    r.ok.disabled = r.busy || same;
    r.ok.textContent = r.busy ? '저장 중' : same ? (now ? '배정됨' : '배정하기') : r.pick.value ? '배정하기' : '배정 취소';
  }
  say('am', people.size ? `신청 ${people.size}명, 배정 ${owner.size}명` : '아직 신청한 사람이 없어요. 신청이 들어오면 여기에 바로 나타나요.');
}

let watching = false;
$('toadmin').onclick = () => {
  show('admin');
  $('reg').hidden = isAdmin;
  say('key', uid);
  if (!isAdmin) { say('am', ''); return; }
  if (watching) return;
  watching = true;
  say('am', '신청 목록을 불러오고 있어요');
  let a = false, b = false;
  const bad = (err) => { console.error('[club]', err); say('am', '목록을 불러오지 못했어요. 새로 고쳐 주세요.'); };
  const when = (d) => { const t = d.data().at; return t ? t.toMillis() : Infinity; };
  stops.push(onSnapshot(collection(db, 'club_signups'), (q) => {
    people.clear();
    for (const d of [...q.docs].sort((x, y) => when(x) - when(y))) people.set(d.id, d.data());
    a = true; if (b) paintRows();
  }, bad));
  stops.push(onSnapshot(collection(db, 'club_assign'), (q) => {
    gods.clear();
    for (const d of q.docs) gods.set(d.id, d.data().god);
    b = true; if (a) paintRows();
  }, bad));
};

/* ── 연결 ─────────────────────────────────── */
const slow = setTimeout(() => { if (!ready) say('hm', '연결이 늦어지고 있어요. 조금만 기다려 주세요.'); }, 10000);

onAuthStateChanged(auth, (user) => {
  for (const s of stops) s();
  stops = [];
  uid = user ? user.uid : null;
  isAdmin = watching = ready = false;
  failed = '';
  sign = assigned = null;
  progress = {};
  people.clear(); gods.clear(); rows.clear(); $('rows').textContent = '';

  const settle = () => {
    clearTimeout(slow);
    const first = !ready;
    ready = true;
    paintHome();
    if (first) { say('hm', ''); if (wantEnter) enter(); }
    else if (screen === 'wait' && assigned && progress.god !== assigned.god && $('reveal').hidden) reveal();
  };
  if (!user) { settle(); return; }
  paintHome();

  const mine = uid;
  let got = 0;
  const step = (bit) => { got |= bit; if (got === 7) settle(); };
  const bad = (err) => {
    if (mine !== uid || ready) return;
    console.error('[club]', err);
    clearTimeout(slow);
    failed = '부원 명단에 연결하지 못했어요. 새로 고쳐 주세요.';
    if (wantEnter) { wantEnter = false; show('home'); say('hm', failed); }
  };
  Promise.all([getDoc(doc(db, 'users', mine, 'club', 'progress')), getDoc(doc(db, 'club_admins', mine))]).then(([p, a]) => {
    if (mine !== uid) return;
    if (p.exists()) progress = p.data();
    isAdmin = a.exists();
    step(1);
  }, bad);
  stops.push(onSnapshot(doc(db, 'club_signups', mine), (s) => {
    sign = s.exists() ? s.data() : filed && filed.uid === mine ? filed.data : null;
    step(2);
  }, bad));
  stops.push(onSnapshot(doc(db, 'club_assign', mine), (s) => { assigned = s.exists() && GODS.includes(s.data().god) ? s.data() : null; step(4); }, bad));
});
