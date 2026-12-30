/* 잡귀 퇴치 화면 — 방을 만들고 모여서, 판은 ghost-engine.js 가 방의 기록에서 계산한다.
   내가 한 일은 먼저 내 화면에 얹고 뒤이어 저장한다. 그사이 남이 먼저 했으면 서버 것을 따른다. */
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  getFirestore, doc, collection, getDoc, setDoc, deleteDoc, onSnapshot, query, where, runTransaction, updateDoc, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { app, auth } from './firebase-init.js';
import { kstDay } from './camp-engine.js';
import { ghostDays, roomOf } from './club-points.js';
import {
  P, K, EV, ROLE, LEVEL, PRIZE, RATE, E, ADJ, Z, cnt, need, canGive, full, held, turnOf, apply, replay, seedOf
} from './ghost-engine.js';

const db = getFirestore(app);
const $ = (q) => document.querySelector(q);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const IDLE = 180000;   /* 이만큼 움직이지 않으면 다른 사람이 대신할 수 있다 */

/* ── 지도 자리: 학교 그림의 층(8개 층 × 6곳) 위에 원작의 도시를 놓는다 ── */
const SLOT = [29, 33, 34, 32, 36, 31, 27, 30, 25, 28, 26, 24, 35, 40, 38, 39, 41, 47, 46, 37, 44, 45, 43, 42,
  5, 4, 2, 11, 3, 0, 10, 1, 6, 8, 9, 7, 14, 12, 18, 13, 15, 20, 19, 16, 22, 21, 17, 23];
const WRAP = [[0, 38], [0, 45], [12, 47]];
const FL = [
  [[160, 140], [932, 68], [990, 303], [57, 391]], [[60, 475], [908, 577], [978, 792], [95, 662]],
  [[138, 946], [950, 848], [992, 1060], [47, 1174]], [[72, 1240], [921, 1336], [972, 1498], [98, 1414]],
  [[118, 148], [900, 155], [978, 390], [40, 334]], [[122, 575], [968, 480], [926, 688], [45, 790]],
  [[75, 843], [890, 943], [978, 1175], [30, 1060]], [[105, 1328], [958, 1236], [928, 1426], [50, 1500]]];
const UV = [[.1, .27], [.26, .72], [.42, .27], [.58, .72], [.74, .27], [.9, .72]];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const XY = SLOT.map((s) => {
  const k = Math.floor(s / 6), f = FL[k], [u, v] = UV[s % 6], p = mix(mix(f[0], f[1], u), mix(f[3], f[2], u), v);
  return [Math.round(p[0] + (k > 3 ? 1024 : 0)), Math.round(p[1])];
});
const wing = (i) => XY[i][0] > 1024 ? 1 : 0;
/* 원작에서 지도 양쪽 끝을 잇는 길은 가장자리로 나간다 */
function dpath(a, b) {
  if (!WRAP.some((w) => w.includes(a) && w.includes(b))) return `M${XY[a]}L${XY[b]}`;
  if (wing(a)) [a, b] = [b, a];
  return `M${XY[a]}L0,${XY[a][1]}M${XY[b]}L2048,${XY[b][1]}`;
}
const RAIL = E.map(([a, b]) => `<path d="${dpath(a, b)}"/>`).join('') + P.map((_, i) => {
  const w = WRAP.filter((x) => x.includes(i)).map((x) => P[x[0] === i ? x[1] : x[0]]);
  return w.length ? `<text x="${wing(i) ? 2038 : 10}" y="${XY[i][1] - 28}" text-anchor="${wing(i) ? 'end' : 'start'}">${w.join(' ')}</text>` : '';
}).join('');

const COL = ['#e8283f', '#4f9bff', '#f0ad1c', '#f4f1ee'];
const SH = ['<circle cx="10" cy="10" r="9"/>', '<rect x="1.5" y="1.5" width="17" height="17"/>', '<path d="M10 0 20 10 10 20 0 10z"/>', '<path d="M10 .5 20 19H0z"/>'];
const T = (k) => `<svg class="t" viewBox="0 0 20 20" aria-hidden="true"><g fill="${COL[k]}" stroke="#0c090c" stroke-width="1">${SH[k]}</g><circle cx="7.3" cy="${k === 3 ? 12.5 : 9}" r="1.7"/><circle cx="12.7" cy="${k === 3 ? 12.5 : 9}" r="1.7"/></svg>`;
const HOUSE = '<svg class="hb" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 0 12 5.5H10.3V12H7.4V8H4.6V12H1.7V5.5H0z"/></svg>';
const RULES = [
  '선으로 이어진 곳으로 걷는다. 지도 양쪽 끝도 이어져 있다.',
  '한 차례에 행동 4번. 걷기, 잡귀 쫓기, 단서 주고받기가 각각 1번이다.',
  '같은 종류 단서 5장을 모아 거점(집 표시)에 가면 그 잡귀를 봉인한다.',
  '차례가 끝나면 단서 2장을 받고, 잡귀가 새로 나타난다.',
  '같은 잡귀가 셋인 곳에 또 나타나면 소동이 나서 이어진 곳으로 번진다.',
  '<b>네 종류를 모두 봉인하면 성공.</b> 소동 8번, 단서 카드 소진, 한 종류가 24마리를 넘으면 실패.',
  '이기면 방에 있던 모두가 포인트를 받는다. 포인트는 하루에 가장 높은 한 판만 생긴다.'
];

/* ── 상태 ── */
let uid = null, myName = '', epi = 5, stops = [];
let waiting = [], playing = [], today = null;            /* 로비 */
let room = null, id = '', me = -1;                       /* 방 */
let base = [], mine = [], g = null, undo = [], sending = false, failed = false;   /* 서버 기록, 아직 보내는 기록 */
let view = 0, page = 1, mode = null, panel = null, pickCard = null, seen = 0, stand = '', asked = '', prize = '', intro = false;

let toastTimer = 0;
function toast(text) {
  $('#toast').textContent = text;
  clearTimeout(toastTimer);
  if (text) toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 5000);
}
const oops = (text) => (err) => { console.error('[ghost]', err); toast(text); };

/* 둘이 동시에 쓰면 늦은 쪽은 규칙에서 거절된다. 그때는 새로 읽고 다시 한다 */
async function tx(work) {
  for (let i = 0; ; i++) {
    try { return await runTransaction(db, work); } catch (err) {
      if (err.code !== 'permission-denied' || i > 4) throw err;
      await new Promise((r) => { setTimeout(r, 60 + Math.random() * 120 * (i + 1)); });
    }
  }
}

/* ── 로비 ── */
const nameOf = (d, i) => d.names[d.uids[i]] || '부원';
function lobby() {
  if (id) return;
  const news = waiting.filter(([, d]) => !d.uids.includes(uid) && d.uids.length < 4);
  const own = waiting.filter(([, d]) => d.uids.includes(uid));
  const line = (key, a, small, right, hot) => `<button type="button" data-room="${key}"><span><b>${a}</b><small>${small}</small></span><em${hot ? ' class="hot"' : ''}>${right}</em></button>`;
  $('#app').innerHTML = `<div class="home"><div class="cover"></div><h1>잡귀 퇴치</h1>
    <p>${today === null ? '한 명에서 네 명까지 함께 한다.' : today ? `오늘은 포인트 <b>${today}점</b>을 받았다.` : '오늘은 아직 포인트를 받지 않았다.'}</p>
    ${own.length + playing.length ? `<h2>내 방</h2><div class="lst">${own.map(([k, d]) => line(k, d.uids.map((_, i) => esc(nameOf(d, i))).join(', '), LEVEL[d.epi], '모이는 중')).join('')}${playing.map(([k, d, x]) => {
    const my = d.uids[turnOf(x)] === uid;
    return line(k, d.uids.length > 1 ? d.uids.map((_, i) => esc(nameOf(d, i))).join(', ') : '혼자 하는 판', `${LEVEL[d.epi]}, 봉인 ${x.cure.filter(Boolean).length}/4`, d.uids.length < 2 ? '이어서 하기' : my ? '내 차례' : `${esc(nameOf(d, turnOf(x)))} 차례`, my);
  }).join('')}</div>` : ''}
    ${news.length ? `<h2>들어갈 수 있는 방</h2><div class="lst">${news.map(([k, d]) => line(k, `${esc(nameOf(d, 0))}의 방`, `${LEVEL[d.epi]}, 이기면 ${PRIZE[d.epi]}점`, `${d.uids.length}/4명`)).join('')}</div>` : ''}
    <h2>새 방</h2><div class="seg">${[5, 6, 7].map((e) => `<button type="button" data-epi="${e}" aria-pressed="${epi === e}">${LEVEL[e]}<small>${PRIZE[e]}점</small></button>`).join('')}</div>
    <button type="button" class="full main" data-do="make">방 만들기</button><a class="full" href="club.html">신화부로 가기</a>
    <h2>규칙</h2><ol>${RULES.map((r) => `<li>${r}</li>`).join('')}</ol></div>`;
}
async function make() {
  const ref = doc(collection(db, 'club_ghost'));
  try {
    await setDoc(ref, { host: uid, uids: [uid], names: { [uid]: myName }, epi, st: 'wait', s: serverTimestamp(), at: serverTimestamp(), m: [] });
    location.hash = ref.id;
  } catch (err) { oops('방을 만들지 못했어요. 다시 눌러 주세요.')(err); }
}
async function enter(key) {
  const w = waiting.find(([k]) => k === key);
  if (!w || w[1].uids.includes(uid)) { location.hash = key; return; }
  try {
    await tx(async (t) => {
      const ref = doc(db, 'club_ghost', key), s = await t.get(ref);
      if (!s.exists() || s.data().st !== 'wait' || s.data().uids.length > 3) throw new Error('closed');
      if (s.data().uids.includes(uid)) return;
      t.update(ref, { uids: [...s.data().uids, uid], [`names.${uid}`]: myName, at: serverTimestamp() });
    });
    location.hash = key;
  } catch (err) { oops('이미 시작했거나 자리가 찬 방이에요.')(err); }
}
async function leave() {
  const key = id, ref = doc(db, 'club_ghost', key);
  try {
    if (room.host === uid) await deleteDoc(ref);
    else {
      await tx(async (t) => {
        const d = (await t.get(ref)).data(), names = { ...d.names };
        delete names[uid];
        t.update(ref, { uids: d.uids.filter((u) => u !== uid), names, at: serverTimestamp() });
      });
    }
    location.hash = '';
  } catch (err) { oops('나가지 못했어요. 다시 눌러 주세요.')(err); }
}
function gather() {
  const host = room.host === uid, n = room.uids.length;
  $('#app').innerHTML = `<div class="home"><a class="back" href="ghost.html" data-do="out">방 목록</a><h1>모이는 중</h1><p>${LEVEL[room.epi]}, 이기면 모두 ${PRIZE[room.epi]}점</p>
    <div class="lst">${[0, 1, 2, 3].map((i) => i < n ? `<div><b>${esc(nameOf(room, i))}</b><em>${room.uids[i] === uid ? '나' : ''}</em></div>` : '<div><small>빈자리</small></div>').join('')}</div>
    ${host ? `<button type="button" class="full main" data-do="start">${n > 1 ? `${n}명으로 시작하기` : '혼자 시작하기'}</button>` : `<p style="margin-top:16px">${esc(nameOf(room, 0))}의 시작을 기다리고 있다.</p>`}
    <button type="button" class="full" data-do="leave">${host ? '방 없애기' : '나가기'}</button><p style="margin-top:16px">부원들은 잡귀 퇴치 첫 화면에서 이 방에 들어올 수 있다. 역할은 시작할 때 무작위로 정해진다.</p></div>`;
}

/* ── 기록 보내고 받기 ── */
const spec = () => roomOf(id, room);
function rebuild() { ({ g, undo } = replay(spec(), [...base, ...mine])); }
/* 서버에 쌓인 기록을 받는다. 내가 얹어 둔 것과 이어지면 화면은 그대로다 */
function take(m) {
  if (m.length <= base.length) return;
  const fresh = m.slice(base.length), same = fresh.every((x, i) => mine[i] === x);
  base = m;
  if (same && fresh.length <= mine.length) { mine = mine.slice(fresh.length); return; }
  if (mine.length) toast('그사이 다른 부원이 먼저 움직였어요.');
  mine = [];
  const was = g ? g.cur : -1;
  rebuild();
  mode = panel = pickCard = null;
  if (g.cur !== was) turned();
  show();
}
async function flush() {
  if (sending || !mine.length) return;
  sending = true;
  const key = id, ref = doc(db, 'club_ghost', key);
  const slow = setTimeout(() => toast('연결이 늦어지고 있어요. 이어지면 저장돼요.'), 5000);
  while (mine.length && id === key) {
    const from = base.length, batch = mine.slice(0, 20);
    let got = null;
    try {
      got = await tx(async (t) => {
        const m = (await t.get(ref)).data().m;
        if (m.length !== from) return m;
        t.update(ref, { m: [...m, ...batch], at: serverTimestamp() });
        return [...m, ...batch];
      });
      failed = false;
    } catch (err) {
      console.error('[ghost]', err);
      failed = true;
    }
    if (id !== key) break;
    if (failed) { mine = []; rebuild(); mode = panel = pickCard = null; toast('저장하지 못했어요. 연결을 확인하고 다시 해 주세요.'); show(); break; }
    take(got);
  }
  clearTimeout(slow);
  sending = false;
}
/* 기록 하나를 내 화면에 얹고 보낸다 */
function put(...a) {
  const move = a.flat().join(' '), was = g.cur;
  if (!apply(g, move, seedOf(spec(), base.length + mine.length), undo)) { rebuild(); show(); return false; }
  mine.push(move);
  mode = panel = pickCard = null;
  if (g.cur !== was) turned();
  flush();
  return true;
}
function turned() {
  view = Math.max(me, 0);
  if (page < 2 && g.cur === me) page = wing(g.pos[me]);
  if (g.cur === me && document.hidden) document.title = '내 차례 · 잡귀 퇴치';
}

/* ── 판 ── */
const solo = () => g.n === 1;
const pname = (i) => i === me ? '나' : esc(nameOf(room, i));
const idle = () => !solo() && Date.now() - (room.at ? room.at.toMillis() : Date.now()) > IDLE;
const can = (i = turnOf(g)) => me >= 0 && (i === me || stand === `${g.turn}/${i}`);
const card = (c, attr) => {
  const a = attr || (c >= 100 ? `data-ev="${c}"` : `data-p="${c}"`);
  return c >= 100 ? `<button type="button" class="card ev" ${a}>${EV[c][0]}</button>` : `<button type="button" class="card" ${a}>${T(Z(c))}${P[c]}</button>`;
};
const cards = (list, chosen = []) => `<div class="pick">${list.map((c) => card(c, `aria-pressed="${chosen.includes(c)}" data-fc="${c}"`)).join('')}</div>`;

function node(i, free) {
  const c = g.cub[i], at = g.pos[g.cur], go = mode ? mode.ok(i) : free && ADJ[g.pos[g.mv]].includes(i);
  const kinds = c.flatMap((x, k) => Array(x).fill(k)), d = c.map((x, k) => x ? `${K[k]} ${x}` : '').filter(Boolean).join(', '), hub = g.hub.includes(i);
  const ps = g.pos.map((q, j) => q === i && j !== g.cur ? `<span>${j + 1}</span>` : '').join('');
  const hit = seen === g.done && !(panel && panel.log) ? false : g.hits.includes(i);
  return `<button type="button" class="n${go ? ' go' : ''}${i === at ? ' me' : ''}${Math.max(...c) >= 3 ? ' three' : ''}${hit ? ' hit' : ''}" style="--z:${COL[Z(i)]};left:${XY[i][0] / 20.48}%;top:${XY[i][1] / 15.36}%" data-p="${i}" aria-label="${P[i]}${d ? ', ' + d : ''}${hub ? ', 거점' : ''}${i === at ? ', 지금 차례인 부원' : ''}"><i data-t="${i === at ? (solo() ? '나' : g.cur + 1) : ''}"></i><span class="nm">${P[i]}</span><span class="c">${kinds.length > 3 || (ps && kinds.length > 1) ? c.map((x, k) => x ? T(k) + (x > 1 ? x : '') : '').join('') : kinds.map(T).join('')}</span>${ps ? `<span class="ps">${ps}</span>` : ''}${hub ? HOUSE : ''}</button>`;
}
function actions() {
  const at = g.pos[g.cur], h = g.hand[g.cur], A = [], c = g.cub[at], act = (d, t, main) => `<button type="button"${main ? ' class="main"' : ''} ${d}>${t}</button>`;
  if (g.act > 0) {
    if (g.hub.includes(at)) [0, 1, 2, 3].forEach((k) => { if (!g.cure[k] && cnt(h, k) >= need(g)) A.push(act(`data-cu="${k}"`, `${T(k)}${K[k]} 봉인`, 1)); });
    c.forEach((x, k) => { if (x) A.push(act(`data-treat="${k}"`, `${T(k)}${K[k]} 쫓기`, 1)); });
    if ((h.includes(at) || g.role[g.cur] === 3) && !g.hub.includes(at)) A.push(act('data-do="build"', '거점 세우기'));
    g.pos.forEach((q, o) => {
      if (o === g.cur || q !== at) return;
      if (h.some((x) => canGive(g, g.cur, x, at))) A.push(act(`data-give="${o}"`, `${pname(o)}에게 단서 주기`));
      if (g.hand[o].some((x) => canGive(g, o, x, at))) A.push(act(`data-take="${o}"`, `${pname(o)}에게서 단서 받기`));
    });
    if (g.role[g.cur] === 5 && g.stash < 0 && g.evd.length) A.push(act('data-do="recall"', '특수 카드 챙기기'));
    if (g.role[g.cur] === 4 && !solo()) A.push(act('data-do="mover"', g.mv === g.cur ? '다른 부원 움직이기' : `${pname(g.mv)} 움직이는 중`));
  }
  if (undo.length) A.push(act('data-do="undo"', '되돌리기'));
  return A.join('');
}
function draw() {
  if (intro) {
    $('#app').innerHTML = `<div class="home"><h1>역할 배정</h1><div class="roles">${g.role.map((r, i) => `<div><b>${solo() ? '' : `${i + 1} ${pname(i)}, `}${ROLE[r][0]}</b>${ROLE[r][1]}</div>`).join('')}</div><button type="button" class="full main" data-do="begin">시작하기</button></div>`;
    return;
  }
  const free = g.ph === 'act' && g.act > 0 && !g.over && !panel && can(), t = turnOf(g), dk = g.deck.length;
  const last = g.last ? `${pname(g.last[0])}: ${g.last[1]}` : '';
  const standIn = !can(t) && idle() ? '<button type="button" data-do="stand">대신 하기</button>' : '';
  const side = panel ? `<div class="say">${panel.name ? `<h3>${panel.name}</h3>` : ''}${panel.html}</div><div class="acts">${panel.opts.map((o, i) => `<button type="button"${i === 0 && o[2] !== 0 ? ' class="main"' : ''} data-cb="${i}"><span>${o[0]}</span></button>`).join('')}${panel.wait ? standIn : ''}</div>`
    : mode ? `<b>${mode.t}</b><div class="acts"><button type="button" data-do="cancel">취소</button></div>`
      : `<div class="who">${g.hand.map((_, i) => `<button type="button"${!solo() && i === t ? ' class="on"' : ''} data-view="${i}" aria-pressed="${view === i}">${solo() ? `${ROLE[g.role[i]][0]} 역할 보기` : `${i + 1} ${pname(i)}<small>${ROLE[g.role[i]][0]}</small>`}</button>`).join('')}</div>
    <div class="hand">${(g.role[view] === 5 && g.stash >= 0 ? card(g.stash) : '') + g.hand[view].map((c) => card(c)).join('') || '단서가 없다'}</div>
    <div class="acts row">${can() ? `<div class="ax">${actions()}</div><button type="button"${g.act ? '' : ' class="main"'} data-do="end"><span>차례 마치기<small>행동 ${g.act}번 남음</small></span></button>` : `<div class="now"><b>${pname(t)} 차례</b><span>${last}</span></div>${standIn}`}</div>`;
  $('#app').innerHTML = `<div class="game"><div class="top"><a href="ghost.html" data-do="out">나가기</a><span class="${g.out >= 5 ? 'hot' : ''}">소동 <b>${g.out}/8</b></span><span class="${dk < 9 ? 'hot' : ''}">단서 <b>${dk}</b></span><span>출몰 <b>${RATE[Math.min(g.rate, 6)]}</b></span><span class="seal">${[0, 1, 2, 3].map((k) => `<span class="${g.cure[k] ? 'on' : ''}" role="img" aria-label="${K[k]} ${g.cure[k] ? '봉인됨' : '미봉인'}">${T(k)}</span>`).join('')}</span></div>
    <div><div class="bt">${['본관', '구관', '전체'].map((name, b) => {
    const x = b < 2 ? g.cub.filter((c, i) => wing(i) === b && Math.max(...c) >= 3).length : 0;
    return `<button type="button" data-pg="${b}" aria-pressed="${page === b}">${name}${x ? ` <em>위험 ${x}</em>` : ''}</button>`;
  }).join('')}</div>
    <div class="vp${page === 2 ? ' all' : ''}"><div class="map"><span class="snap" style="left:0"></span><span class="snap" style="left:50%"></span><svg class="e" viewBox="0 0 2048 1536" aria-hidden="true">${RAIL}${free && !mode ? ADJ[g.pos[g.mv]].map((b) => `<path class="go" d="${dpath(g.pos[g.mv], b)}"/>`).join('') : ''}</svg>${P.map((_, i) => node(i, free)).join('')}</div></div></div><div class="side">${side}</div></div>`;
  const v = $('.vp');
  if (page > 1) return;
  v.scrollLeft = page * v.clientWidth;
  v.onscroll = () => {
    const p = Math.round(v.scrollLeft / v.clientWidth);
    if (p === page || page > 1 || Math.abs(v.scrollLeft - p * v.clientWidth) >= 3) return;
    page = p;
    document.querySelectorAll('.bt button').forEach((b, i) => b.setAttribute('aria-pressed', i === p));
  };
}
function say(name, html, opts, more = {}) {
  mode = null;
  panel = { name, html: html.startsWith('<') ? html : `<p>${html}</p>`, opts, ...more };
  draw();
  const s = $('.side');
  if (s.getBoundingClientRect().top > innerHeight - 120) s.scrollIntoView({ block: 'end' });
}
function aim(t, ok, go) { panel = null; mode = { t, ok, go }; draw(); }
const look = (i) => { if (page < 2) page = wing(i); };
const logHtml = () => g.log.map(([b, t]) => b ? `<p class="bad"><b>${b}</b> ${t}</p>` : `<p>${t}</p>`).join('');

/* 하던 것을 접고, 판이 기다리는 것을 보여 준다 */
function show() {
  panel = mode = pickCard = null;
  if (intro) { draw(); return; }
  if (g.over) { finish(); return; }
  const f = full(g), t = turnOf(g);
  if (f >= 0) { discard(f); return; }
  if (g.ph !== 'act') {
    const own = held(g).filter(([c, i]) => can(i) && (g.ph === 'pre' || c === 104));
    say('', logHtml() + `<p>${g.ph === 'pre' ? '이제 잡귀가 나타난다.' : '나왔던 곳을 다시 섞기 전이다.'} ${can(t) ? '' : `${pname(t)}의 선택을 기다린다.`}</p>`,
      [...(can(t) ? [['넘어간다', () => { put('next'); show(); }]] : []), ...own.map(([c, i]) => [`${EV[c][0]}<small>특수 카드</small>`, () => event(c, i), 0])], { log: true, wait: true });
    return;
  }
  if (g.done > seen) {
    say(solo() || !g.log.length ? '' : `${pname((g.cur + g.n - 1) % g.n)}의 차례가 끝났다`, logHtml(), [[g.cur === me ? '내 차례 시작' : '계속', () => { seen = g.done; show(); }]], { log: true });
    return;
  }
  draw();
}
const run = (...a) => { if (put(...a)) look(g.pos[g.mv]); show(); };

function choose(text, list, go) {
  say('', `<p>${text}</p>${cards(list)}`, [['그만두기', show, 0]]);
  pickCard = go;
}
function discard(i) {
  const h = g.hand[i], x = h.length - 7;
  view = i;
  if (!can(i)) { say('', `${pname(i)}의 손에 단서가 너무 많다. ${x}장을 버리기를 기다린다.`, [], { wait: true }); return; }
  say('', `<p>손에는 7장까지만 둘 수 있다. ${x}장을 버린다. 특수 카드는 지금 써도 된다.</p>${cards(h)}`, []);
  pickCard = (c) => {
    if (c < 100) { run('drop', c); return; }
    say(EV[c][0], EV[c][1] + '.', [['지금 쓴다', () => event(c, i, true)], ['버린다', () => run('drop', c), 0]]);
  };
}
function swap(kind, o) {
  const i = kind === 'give' ? g.cur : o, x = g.hand[i].filter((c) => canGive(g, i, c, g.pos[g.cur]));
  if (x.length === 1) run(kind, o, x[0]);
  else choose(`${pname(o)}에게${kind === 'give' ? ' 줄' : '서 받을'} 단서를 고른다.`, x, (c) => run(kind, o, c));
}
function build() {
  if (g.hub.length < 6) run('build');
  else choose('거점은 여섯 곳까지다. 옮길 거점을 고른다.', g.hub, (c) => run('build', c));
}
function cure(k) {
  const x = g.hand[g.cur].filter((c) => Z(c) === k), n = need(g);
  const seal = (list) => {
    if (!put('cure', k, list) || g.over) { show(); return; }
    say('봉인', `${K[k]}를 봉인했다. 이제 ${K[k]}는 한 번에 모두 쫓을 수 있다.`, [['계속', show]]);
  };
  if (x.length === n) { seal(x); return; }
  let list = [];
  const ask = () => {
    say('봉인', `<p>쓸 단서 ${n}장을 고른다.</p>${cards(x, list)}`, [...(list.length === n ? [['봉인한다', () => seal(list)]] : []), ['그만두기', show, 0]]);
    pickCard = (c) => { list = list.includes(c) ? list.filter((y) => y !== c) : list.length < n ? [...list, c] : list; ask(); };
  };
  ask();
}
function route(a, b) {
  const from = { [a]: a }, q = [a];
  while (q.length && from[b] === undefined) {
    const x = q.shift();
    for (const y of ADJ[x]) if (from[y] === undefined) { from[y] = x; q.push(y); }
  }
  const path = [];
  for (let x = b; x !== a; x = from[x]) path.unshift(x);
  return path;
}
function tapPlace(p) {
  if (page === 2 && innerWidth < 900) { page = wing(p); draw(); return; }
  if (mode) { if (mode.ok(p)) mode.go(p); return; }
  if (g.over || !g.act || !can()) return;
  const at = g.pos[g.mv], h = g.hand[g.cur], o = [];
  if (p === at) return;
  if (ADJ[at].includes(p)) { run('walk', p); return; }
  const path = route(at, p), near = path.length <= g.act;
  if (g.role[g.cur] === 4 && g.pos.includes(p)) o.push(['부원 곁으로 바로 보내기<small>학생회장, 행동 1</small>', () => run('join', p)]);
  if (near) o.push([`걸어가기<small>행동 ${path.length}</small>`, () => run('path', path)]);
  if (g.hub.includes(at) && g.hub.includes(p)) o.push(['거점으로 이동<small>행동 1</small>', () => run('hub', p)]);
  if (h.includes(p)) o.push([`${P[p]} 단서를 써서 바로 가기<small>행동 1, 단서 1장</small>`, () => run('fly', p)]);
  if (h.includes(at)) o.push([`${P[at]} 단서를 써서 바로 가기<small>행동 1, 단서 1장</small>`, () => run('charter', p)]);
  if (g.role[g.cur] === 3 && !g.ops && g.mv === g.cur && g.hub.includes(at) && h.some((c) => c < 100)) {
    o.push(['아무 단서나 써서 바로 가기<small>시설부, 행동 1, 단서 1장</small>', () => choose('버릴 단서를 고른다.', h.filter((c) => c < 100), (c) => run('ops', p, c))]);
  }
  if (near && o.length === 1) { run('path', path); return; }
  say(P[p], o.length ? '어떻게 갈까?' : `여기서 ${path.length}칸 떨어져 있다. 지금은 갈 수 없다.`, [...o, ['그만두기', show, 0]]);
}
function event(c, i, now) {
  const use = (...a) => { if (put('ev', c, i, a) && c === 100) look(a[1]); show(); };
  const go = () => {
    if (c === 100) {
      const w = (who) => aim(`${pname(who)}, 어디로 옮길까?`, (p) => p !== g.pos[who], (to) => use(who, to));
      if (solo()) w(0); else say(EV[c][0], '누구를 옮길까?', g.pos.map((_, j) => [pname(j), () => w(j), 0]));
    } else if (c === 101) {
      const spot = (...rm) => aim('거점을 세울 곳은?', (p) => !g.hub.includes(p), (to) => use(to, ...rm));
      if (g.hub.length < 6) spot(); else choose('거점은 여섯 곳까지다. 옮길 거점을 고른다.', g.hub, (rm) => spot(rm));
    } else if (c === 102) use();
    else if (c === 104) {
      if (g.infd.length) aim('더는 나오지 않게 할 곳은?', (p) => g.infd.includes(p), (to) => use(to));
      else say(EV[c][0], '아직 나온 장소가 없어서 지금은 쓸 수 없다.', [['알겠다', show]]);
    } else {
      const top = g.inf.slice(-6).reverse();
      let list = [];
      const ask = () => {
        const done = list.length === top.length;
        say(EV[c][0], `<p>먼저 나올 순서대로 누른다.</p><div class="pick">${top.map((p) => card(p, `aria-pressed="${list.includes(p)}" data-fc="${p}"`).replace(P[p], (list.includes(p) ? `${list.indexOf(p) + 1}. ` : '') + P[p])).join('')}</div>`,
          [[done ? '이 순서로 정한다' : '원래 순서로 둔다', () => use(...(done ? list : top))]]);
        pickCard = (p) => { list = list.includes(p) ? list.filter((x) => x !== p) : [...list, p]; ask(); };
      };
      ask();
    }
  };
  if (now) go(); else say(EV[c][0], EV[c][1] + '.', [['쓴다<small>행동을 쓰지 않는다</small>', go], ['아껴 둔다', show, 0]]);
}
function tapCard(c) {
  if (view !== me && !can(view)) { toast('특수 카드는 가진 부원이 쓸 수 있어요.'); return; }
  event(c, view);
}
async function finish() {
  const win = g.over === 'win', key = id;
  say(win ? '퇴치 성공' : '퇴치 실패', win ? `<p>네 잡귀를 모두 봉인했다.</p><p><b>${prize || '포인트를 세고 있다.'}</b></p>` : `<p>${g.why}.</p>${logHtml()}`,
    [['방 목록으로', () => { location.hash = ''; }], ...(win ? [['능력치 올리기', () => { location.href = 'stat.html'; }, 0]] : [])]);
  if (!win || prize || me < 0 || mine.length) { if (win && mine.length) setTimeout(() => { if (id === key && g.over) finish(); }, 600); return; }
  prize = '포인트를 세고 있다.';
  try {
    const got = (await ghostDays(db, uid)).get(kstDay(room.s.toMillis())) || 0;
    prize = got > PRIZE[room.epi] ? `이날은 이미 ${got}점을 받아서 더 생기지 않는다.` : got ? `이날의 포인트는 ${got}점이다.` : '아지트의 열흘이 끝나서 포인트는 생기지 않는다.';
  } catch (err) { console.error('[ghost]', err); prize = '포인트는 능력치 화면에서 볼 수 있다.'; }
  if (id === key) finish();
}
function endTurn() {
  if (g.act && asked !== `${g.turn}`) {
    say('', `행동이 ${g.act}번 남았다. 차례를 마칠까?`, [['마친다', () => { asked = `${g.turn}`; run('end'); }], ['더 한다', show, 0]]);
  } else run('end');
}
function role(i) {
  const [name, about] = ROLE[g.role[i]];
  say(solo() ? name : `${pname(i)}, ${name}`, about, [['닫기', show], ...(can() || idle() ? [['이 판 포기하기', () =>
    say('이 판 포기하기', solo() ? '지금까지 한 것이 사라진다.' : '모두의 판이 실패로 끝난다.', [['계속한다', show], ['포기한다', () => run('quit'), 0]]), 0]] : [])]);
}

/* ── 누르기 ── */
const DO = {
  make, leave, build,
  start: () => updateDoc(doc(db, 'club_ghost', id), { st: 'play', s: serverTimestamp(), at: serverTimestamp() }).catch(oops('시작하지 못했어요. 다시 눌러 주세요.')),
  begin: () => { intro = false; scrollTo(0, 0); show(); },
  out: () => { location.hash = ''; },
  undo: () => run('undo'),
  end: endTurn,
  cancel: show,
  stand: () => { stand = `${g.turn}/${turnOf(g)}`; view = turnOf(g); show(); },
  recall: () => choose('다시 챙길 카드를 고른다.', g.evd, (c) => run('recall', c)),
  mover: () => say('', '누구를 움직일까?', g.pos.map((q, i) => [`${pname(i)}<small>${P[q]}</small>`, () => run('mover', i), 0]))
};
let locked = false;
addEventListener('click', async (e) => {
  const b = e.target.closest('button,a[data-do]');
  if (!b) return;
  const d = b.dataset;
  if (b.tagName === 'A') e.preventDefault();
  if (locked) return;
  if (d.do) {
    if (panel && d.do !== 'stand' && d.do !== 'out') return;
    locked = true;
    try { await DO[d.do](); } finally { locked = false; }
  } else if (d.room) { locked = true; try { await enter(d.room); } finally { locked = false; } }
  else if (d.epi) { epi = Number(d.epi); lobby(); }
  else if (d.pg) { page = Number(d.pg); draw(); }
  else if (d.cb) panel.opts[d.cb][1]();
  else if (d.fc) { if (pickCard) pickCard(Number(d.fc)); }
  else if (panel) return;
  else if (d.p) tapPlace(Number(d.p));
  else if (d.ev) { if (!mode) tapCard(Number(d.ev)); }
  else if (d.cu) cure(Number(d.cu));
  else if (d.treat) run('treat', d.treat);
  else if (d.give) swap('give', Number(d.give));
  else if (d.take) swap('take', Number(d.take));
  else if (d.view) { if (view === Number(d.view)) role(view); else { view = Number(d.view); draw(); } }
});

/* ── 연결 ── */
function door(text) {
  $('#app').innerHTML = `<div class="home"><div class="cover"></div><h1>잡귀 퇴치</h1><p>${text}</p><a class="full" href="club.html">신화부로 가기</a><h2>규칙</h2><ol>${RULES.map((r) => `<li>${r}</li>`).join('')}</ol></div>`;
}
const broken = (err) => { console.error('[ghost]', err); door('연결하지 못했어요. 새로 고쳐 주세요.'); };
const closeAll = () => { for (const s of stops) s(); stops = []; };

function openLobby() {
  today = null;
  waiting = [];
  playing = [];
  lobby();
  stops.push(onSnapshot(query(collection(db, 'club_ghost'), where('st', '==', 'wait')), (q) => {
    waiting = q.docs.map((d) => [d.id, d.data({ serverTimestamps: 'estimate' })]).filter(([, d]) => Date.now() - d.at.toMillis() < 864e5);
    lobby();
  }, broken));
  stops.push(onSnapshot(query(collection(db, 'club_ghost'), where('uids', 'array-contains', uid)), (q) => {
    playing = q.docs.filter((d) => d.data().st === 'play' && d.data().s).map((d) => [d.id, d.data(), replay(roomOf(d.id, d.data()), d.data().m).g])
      .filter(([, , x]) => !x.over).sort((a, b) => b[1].s.seconds - a[1].s.seconds);
    lobby();
  }, broken));
  ghostDays(db, uid).then((days) => { today = days.get(kstDay(Date.now())) || 0; lobby(); }).catch((err) => console.warn('[ghost]', err));
}
function openRoom(key) {
  id = key;
  room = g = null;
  intro = false;
  base = [];
  mine = [];
  seen = 0;
  stand = asked = prize = '';
  mode = panel = pickCard = null;
  $('#app').innerHTML = '<p class="load">방에 들어가고 있어요</p>';
  stops.push(onSnapshot(doc(db, 'club_ghost', key), (s) => {
    if (id !== key || s.metadata.hasPendingWrites) return;
    if (!s.exists()) { toast('없어진 방이에요.'); location.hash = ''; return; }
    const first = !g;
    room = s.data();
    me = room.uids.indexOf(uid);
    if (room.st === 'wait') { gather(); return; }
    if (!first) { const sync = room.m.length <= base.length; take(room.m); if (sync && !panel && !mode) draw(); return; }
    base = room.m;
    rebuild();
    view = Math.max(me, 0);
    page = wing(g.pos[view]);
    scrollTo(0, 0);
    intro = !base.length && me >= 0;
    show();
  }, (err) => { console.error('[ghost]', err); toast('방에 들어가지 못했어요.'); location.hash = ''; }));
}
function follow() {
  closeAll();
  id = '';
  g = room = null;
  scrollTo(0, 0);
  const key = location.hash.slice(1);
  if (/^[A-Za-z0-9]{10,40}$/.test(key)) openRoom(key); else openLobby();
}
addEventListener('hashchange', () => { if (uid && myName) follow(); });
addEventListener('visibilitychange', () => { if (!document.hidden) document.title = '잡귀 퇴치 · 방과후 신화부'; });
/* 오래 멈춰 있으면 '대신 하기'가 나타난다 */
setInterval(() => { if (g && !mode && !can() && idle() && !$('[data-do=stand]')) { if (!panel || panel.wait) draw(); } }, 10000);

onAuthStateChanged(auth, async (user) => {
  closeAll();
  uid = user ? user.uid : null;
  myName = '';
  if (!user) { door('신화부에 로그인한 부원만 들어올 수 있어요.'); return; }
  const now = uid;
  try {
    const [a, s] = await Promise.all([getDoc(doc(db, 'club_assign', now)), getDoc(doc(db, 'club_signups', now))]);
    if (now !== uid) return;
    if (!a.exists() || !s.exists()) { door('누구의 후손인지 정해지면 들어올 수 있어요.'); return; }
    myName = s.data().name;
    follow();
  } catch (err) { broken(err); }
});
