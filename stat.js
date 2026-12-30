/* 능력치 화면. 포인트는 처음 받는 것에 아지트와 잡귀 퇴치 기록을 다시 계산한 것을 더한다 — 따로 적어 두지 않으니 고칠 수도 없다.
   찍은 것은 users/{uid}/club/stats 에, 부원들이 볼 합계는 club_stats/{uid} 에 둔다. */
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  getFirestore, doc, collection, getDoc, getDocs, getDocsFromServer, query, where, orderBy, writeBatch, serverTimestamp, Timestamp
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { app, auth } from './firebase-init.js';
import { replay } from './camp-engine.js';
import { ghostDays } from './club-points.js';
import { STATS, N, START, isBase, isSub, subs, step, born, next, spent, values, valid } from './club-stats.js';

const db = getFirestore(app);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ZERO = STATS.map(() => 0);
const HINT = '아지트와 잡귀 퇴치에서 포인트가 생긴다';

let uid = null, god = '', name = '', points = 0, game = null;
let kept = ZERO, add = [...ZERO], mates = [], all = false, busy = false, note = '';
let group = 3, sel = 3;   /* 펼친 바탕, 고른 능력치 */

const cur = () => kept.map((n, i) => n + add[i]);
const left = () => points - spent(god, cur());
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
const xy = (n, r) => {
  const a = Math.PI / 3 * n - Math.PI / 2;
  return [Math.round(Math.cos(a) * r * 10) / 10, Math.round(Math.sin(a) * r * 10) / 10];
};
const hex = (f) => [0, 1, 2, 3, 4, 5].map((n) => xy(n, f(n) * 1.08)).join(' ');

/* 회색은 바탕에서 오는 만큼, 검정은 익힌 만큼, 빨강은 방금 올린 만큼 */
function graph(was, now) {
  const list = subs(group);
  const grid = [25, 50, 75, 100].map((l) => `<polygon class="grid" points="${hex(() => l)}"/>`).join('') +
    list.map((_, n) => `<path class="grid" d="M0 0L${xy(n, 108)}"/>`).join('');
  const marks = list.map((i, n) => {
    const p = xy(n, now[i] * 1.08), t = xy(n, n % 3 ? 138 : 130), up = now[i] > was[i];
    return `<g data-s="${i}" role="button" tabindex="0" aria-pressed="${i === sel}" aria-label="${STATS[i].name} ${now[i]}"${up ? ' class="up"' : ''}>
      <circle cx="${p[0]}" cy="${p[1]}" r="${i === sel ? 8 : 5}"/><rect x="${t[0] - 34}" y="${t[1] - 21}" width="68" height="42"/>
      <text x="${t[0]}" y="${t[1] - 3}">${STATS[i].name}</text><text class="v" x="${t[0]}" y="${t[1] + 15}">${now[i]}</text></g>`;
  }).join('');
  return `<svg viewBox="-172 -152 344 304" role="group" aria-label="${STATS[group].name} 그래프">${grid}<polygon class="new" points="${hex((n) => now[list[n]])}"/><polygon class="own" points="${hex((n) => was[list[n]])}"/><polygon class="low" points="${hex(() => was[group] / 2)}"/>${marks}</svg>`;
}
function classList() {
  return `<div class="mates">${subs(group).map((i) => {
    const best = mates.map((m) => [m.s[i], m.name]).sort((a, b) => b[0] - a[0]).slice(0, 3);
    return `<div><b>${STATS[i].name}</b><span>${best.map(([v, who]) => `${esc(who)} <b>${v}</b>`).join(', ')}</span></div>`;
  }).join('')}</div>`;
}
function draw() {
  const at = document.activeElement && document.activeElement.dataset, key = at && Object.keys(at)[0];
  const was = values(god, kept), now = values(god, cur()), rest = left(), price = next(god, cur(), sel), st = STATS[sel];
  const up = (i) => now[i] > was[i] ? ' class="up"' : '';
  $('pt').innerHTML = `포인트<b>${rest}</b>`;
  $('class').textContent = all ? '내 능력치' : '13반 보기';
  const gauges = [0, 1, 2].map((i) => `<button type="button" data-s="${i}" aria-pressed="${i === sel}"${up(i)}><span>${STATS[i].name}<b>${now[i]}</b></span><i><s class="new" style="width:${now[i]}%"></s><s style="width:${was[i]}%"></s></i></button>`).join('');
  const tabs = [3, 4, 5, 6].map((i) => `<button type="button" data-g="${i}" aria-pressed="${i === group}"${up(i)}>${STATS[i].name}${all ? '' : `<b>${now[i]}</b>`}</button>`).join('');
  $('body').innerHTML = (all ? '' : `<div class="gauge">${gauges}</div>`) + `<div class="base">${tabs}</div>` + (all ? classList() : `<div class="graph">${graph(was, now)}</div>
    <div class="pick"><div><b>${st.name}</b>${isSub(sel) && born(god)[sel] ? '<em>타고남</em>' : ''}<small>${st.about}</small></div>
      <button type="button" class="down" data-n="-1" aria-label="${st.name} 내리기"${add[sel] && !busy ? '' : ' disabled'}>−</button><strong${up(sel)}>${now[sel]}</strong>
      <button type="button" class="plus" data-n="1" aria-label="${st.name} 올리기, ${price}점"${price && price <= rest && !busy ? '' : ' disabled'}>${price ? `+${step(sel)}<small>${price}점</small>` : '최고'}</button></div>
    <div class="save"><p role="status">${note || (staged() ? '저장하면 바꿀 수 없다' : HINT)}</p>${staged() ? `<button type="button" id="undo"${busy ? ' disabled' : ''}>되돌리기</button><button type="button" id="save"${busy ? ' disabled' : ''}>저장하기</button>` : ''}</div>`);
  const again = key && $('body').querySelector(`[data-${key}="${at[key]}"]:not([disabled])`);
  if (again) again.focus({ preventScroll: true });
}

/* ── 저장 ── */
async function save() {
  if (busy || !staged()) return;
  busy = true;
  note = '저장하고 있어요';
  draw();
  const v = cur();
  try {
    const w = writeBatch(db);
    w.set(doc(db, 'users', uid, 'club', 'stats'), { god, v: v.join() });
    w.set(doc(db, 'club_stats', uid), { name, s: values(god, v).join(), at: serverTimestamp() });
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
  mates = q.docs.map((d) => ({ name: d.data().name, s: d.data().s.split(',').map(Number) })).filter((m) => m.s.length === N);
}

$('body').onclick = (e) => {
  const t = e.target.closest('button,[data-s]');
  if (!t || t.disabled || busy) return;
  const d = t.dataset;
  if (t.id === 'save') { save(); return; }
  if (t.id === 'undo') add = [...ZERO];
  else if (d.s) sel = Number(d.s);
  else if (d.g) group = sel = Number(d.g);
  else if (d.n) add[sel] += Number(d.n);
  note = '';
  draw();
};
$('body').onkeydown = (e) => {
  if ((e.key !== 'Enter' && e.key !== ' ') || !e.target.closest('g[data-s]')) return;
  e.preventDefault();
  e.target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
};
$('class').onclick = async () => {
  if (!all) {
    try { await loadMates(); } catch (err) { console.error('[stat]', err); note = '13반을 불러오지 못했어요.'; draw(); return; }
  }
  all = !all;
  if (!all && !isBase(sel)) sel = group;
  $('class').setAttribute('aria-pressed', all);
  draw();
};

/* ── 연결 ── */
function stop(text) {
  $('who').textContent = text;
  $('body').textContent = '';
  $('pt').hidden = $('class').hidden = true;
}
async function load() {
  const mine = uid;
  const [a, s, saved] = await Promise.all([
    getDoc(doc(db, 'club_assign', mine)), getDoc(doc(db, 'club_signups', mine)), getDoc(doc(db, 'users', mine, 'club', 'stats'))]);
  if (mine !== uid) return;
  if (!a.exists() || !s.exists()) { stop('누구의 후손인지 정해지면 능력치가 생겨요.'); return; }
  const prog = await getDoc(doc(db, 'users', mine, 'club', 'progress'));
  if (!prog.exists() || prog.data().god !== a.data().god) { stop('신화부 첫 화면에서 판정을 먼저 확인해 주세요.'); return; }
  const [camp, ghost] = await Promise.all([campPoints(), ghostDays(db, mine)]);
  if (mine !== uid) return;
  points = START + camp + [...ghost.values()].reduce((a, b) => a + b, 0);
  if (god !== a.data().god) group = sel = 3 + born(a.data().god).slice(3, 7).indexOf(50);
  god = a.data().god;
  name = s.data().name;
  const v = saved.exists() ? valid(god, saved.data(), points) : ZERO;
  kept = v || ZERO;
  add = [...ZERO];
  note = v ? '' : '판이나 후손이 바뀌어서 다시 나눈다';
  $('who').textContent = `${name}, ${god}의 후손`;
  $('pt').hidden = $('class').hidden = false;
  draw();
  /* 처음 들어왔으면 타고난 능력치부터 반에 알린다 */
  if (!saved.exists()) {
    const w = writeBatch(db);
    w.set(doc(db, 'users', uid, 'club', 'stats'), { god, v: ZERO.join() });
    w.set(doc(db, 'club_stats', uid), { name, s: values(god, ZERO).join(), at: serverTimestamp() });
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
