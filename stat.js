/* 능력치 화면. 포인트는 아지트 기록을 다시 계산해서 얻는다 — 따로 적어 두지 않으니 고칠 수도 없다.
   찍은 것은 users/{uid}/club/stats 에, 부원들이 볼 합계는 club_stats/{uid} 에 둔다. */
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  getFirestore, doc, collection, getDoc, getDocs, getDocsFromServer, query, where, orderBy, writeBatch, serverTimestamp, Timestamp
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { app, auth } from './firebase-init.js';
import { replay } from './camp-engine.js';
import { GROUPS, STATS, BORN, base, next, spent, valid, chance } from './club-stats.js';

const db = getFirestore(app);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ZERO = STATS.map(() => 0);

let uid = null, god = '', name = '', points = 0, game = null;
let kept = ZERO, add = [...ZERO], mates = [], tab = 0, busy = false, note = '';

const cost = () => spent(god, kept.map((n, i) => n + add[i]));
const left = () => points - cost();
const staged = () => add.some(Boolean);

/* ── 포인트 ── */
async function campPoints() {
  const now = await getDoc(doc(db, 'club_camp', 'now'));
  if (!now.exists()) { game = null; return 0; }
  const d = now.data(), key = `camp:${d.id}`;
  game = { id: d.id, s: d.at.seconds, roster: d.roster };
  let old = [];
  try { old = JSON.parse(localStorage.getItem(key)) || []; } catch (_) { /* 저장소가 막혀 있으면 전부 받는다 */ }
  const moves = new Map(old.map((m) => [m.id, m]));
  const last = old.reduce((m, x) => Math.max(m, x.s), 0);
  const q = await getDocsFromServer(query(collection(db, 'club_camp', d.id, 'moves'),
    where('at', '>', new Timestamp(Math.max(0, last - 60), 0)), orderBy('at')));
  for (const x of q.docs) {
    const m = x.data();
    moves.set(x.id, { id: x.id, by: m.by, k: m.k, a: m.a, s: m.at.seconds, ns: m.at.nanoseconds });
  }
  try { localStorage.setItem(key, JSON.stringify([...moves.values()])); } catch (_) { /* 다음에 다시 받는다 */ }
  const i = game.roster.findIndex((r) => r.uid === uid);
  if (i < 0) { game = null; return 0; }
  return replay(game, [...moves.values()], Date.now()).p[i].best;
}

/* ── 그리기 ── */
function row(s, i) {
  const b = base(god)[i], was = b + kept[i], now = was + add[i], up = next(now);
  const pips = Array.from({ length: 6 }, (_, n) => `<i class="${n < was ? 'on' : n < now ? 'new' : ''}"></i>`).join('');
  return `<div class="st${add[i] ? ' up' : ''}"><div><b>${s.name}</b>${b === BORN ? '<em>타고남</em>' : ''}<small>${s.about}</small><div class="pips">${pips}<span>${chance(now)}%</span></div></div>
    <button type="button" class="dn" data-i="${i}" data-n="-1" aria-label="${s.name} 내리기"${add[i] ? '' : ' disabled'}>−</button><strong aria-label="${s.name} ${now}">${now}</strong>
    <button type="button" data-i="${i}" data-n="1" aria-label="${s.name} 올리기"${up && up <= left() ? '' : ' disabled'}>${up ? `<span>+</span><small>${up}점</small>` : '최고'}</button></div>`;
}
function classRow(s, i) {
  const top = mates.filter((m) => m.s[i] > 0).sort((a, b) => b.s[i] - a.s[i]).slice(0, 3);
  return `<div class="cl"><b>${s.name}</b>${top.length ? `<span>${top.map((m) => `${esc(m.name)} ${m.s[i]}`).join(', ')}</span>` : '<span class="no">아직 없음</span>'}</div>`;
}
function draw() {
  const focus = document.activeElement && document.activeElement.dataset;
  const f = focus && focus.i !== undefined ? `[data-i="${focus.i}"][data-n="${focus.n}"]` : '';
  $('t0').setAttribute('aria-pressed', tab === 0);
  $('t1').setAttribute('aria-pressed', tab === 1);
  $('list').innerHTML = (tab ? '' : '<p>%는 난이도 10인 일을 주사위 두 개로 해낼 확률이다.</p>') +
    GROUPS.map((g, k) => `<h3>${g}</h3>${STATS.map((s, i) => Math.floor(i / 3) === k ? (tab ? classRow : row)(s, i) : '').join('')}`).join('');
  if (f && $('list').querySelector(f)) $('list').querySelector(f).focus({ preventScroll: true });
  $('bar').hidden = tab === 1;
  $('pt').textContent = `남은 포인트 ${left()}`;
  $('hint').textContent = note || (staged() ? '저장하면 바꿀 수 없다' : !game ? '아지트 판이 열리면 생긴다' : '아지트 점수만큼 생긴다');
  $('undo').hidden = $('save').hidden = !staged();
  $('undo').disabled = $('save').disabled = busy;
}

/* ── 저장 ── */
async function save() {
  if (busy || !staged()) return;
  busy = true;
  note = '저장하고 있어요';
  draw();
  const v = kept.map((n, i) => n + add[i]);
  try {
    const w = writeBatch(db), b = base(god);
    w.set(doc(db, 'users', uid, 'club', 'stats'), { god, v: v.join() });
    w.set(doc(db, 'club_stats', uid), { name, s: v.map((n, i) => n + b[i]).join(), at: serverTimestamp() });
    await w.commit();
    kept = v;
    add = [...ZERO];
    note = '저장했어요';
  } catch (err) {
    console.error('[stat]', err);
    note = '저장하지 못했어요. 다시 눌러 주세요.';
  }
  busy = false;
  draw();
}

async function loadMates() {
  const q = await getDocs(collection(db, 'club_stats'));
  mates = q.docs.map((d) => ({ name: d.data().name, s: d.data().s.split(',').map(Number) }));
}

$('list').onclick = (e) => {
  const t = e.target.closest('[data-i]');
  if (!t || t.disabled || busy) return;
  add[t.dataset.i] += Number(t.dataset.n);
  note = '';
  draw();
};
$('undo').onclick = () => { add = [...ZERO]; note = ''; draw(); };
$('save').onclick = save;
$('t0').onclick = () => { tab = 0; draw(); };
$('t1').onclick = async () => {
  tab = 1;
  draw();
  try { await loadMates(); draw(); } catch (err) { console.error('[stat]', err); }
};

/* ── 연결 ── */
function stop(text) {
  $('who').textContent = text;
  $('body').hidden = $('bar').hidden = true;
}
async function load() {
  const mine = uid;
  const [a, s, saved] = await Promise.all([
    getDoc(doc(db, 'club_assign', mine)), getDoc(doc(db, 'club_signups', mine)), getDoc(doc(db, 'users', mine, 'club', 'stats'))]);
  if (mine !== uid) return;
  if (!a.exists() || !s.exists()) { stop('누구의 후손인지 정해지면 능력치가 생겨요.'); return; }
  const prog = await getDoc(doc(db, 'users', mine, 'club', 'progress'));
  if (!prog.exists() || prog.data().god !== a.data().god) { stop('신화부 첫 화면에서 판정을 먼저 확인해 주세요.'); return; }
  points = await campPoints();
  if (mine !== uid) return;
  god = a.data().god;
  name = s.data().name;
  const v = saved.exists() ? valid(god, saved.data(), points) : ZERO;
  kept = v || ZERO;
  add = [...ZERO];
  note = v ? '' : '판이나 후손이 바뀌어서 다시 나눈다';
  $('who').textContent = `${name}, ${god}의 후손`;
  $('body').hidden = false;
  draw();
  /* 처음 들어왔으면 타고난 능력치부터 반에 알린다 */
  if (!saved.exists()) {
    const w = writeBatch(db);
    w.set(doc(db, 'users', uid, 'club', 'stats'), { god, v: ZERO.join() });
    w.set(doc(db, 'club_stats', uid), { name, s: base(god).join(), at: serverTimestamp() });
    w.commit().catch((err) => console.warn('[stat]', err));
  }
}
const bad = (err) => { console.error('[stat]', err); stop('능력치를 불러오지 못했어요. 새로 고쳐 주세요.'); };
onAuthStateChanged(auth, (user) => {
  uid = user ? user.uid : null;
  if (user) load().catch(bad); else stop('신화부에 로그인한 부원만 볼 수 있어요.');
});
/* 아지트에서 돌아왔을 때 포인트를 다시 센다. 고르던 것이 있으면 그대로 둔다. */
addEventListener('visibilitychange', () => {
  if (!document.hidden && uid && god && !busy && !staged()) load().catch((err) => console.warn('[stat]', err));
});
