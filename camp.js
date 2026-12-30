/* 아지트 화면 — 판은 camp-engine.js 가 기록에서 계산하고, 여기서는 그리고 묻고 기록을 덧붙인다.
   누가 무엇을 쓸 수 있는지는 firestore.rules 가 정한다. */
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  getFirestore, doc, collection, getDoc, getDocs, setDoc, onSnapshot, query, where, orderBy, serverTimestamp, Timestamp
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { app, auth } from './firebase-init.js';
import {
  R, ROOM, NAME, CARD, COST, ROAD, HUT, CLUB, NOTE, NP, DAYS, ROWS, S3, HEX, VX, VH, ED, VE, PORTE,
  sum, openV, cnt, spots, has, rate, pub, score, robbable, replay
} from './camp-engine.js';

const db = getFirestore(app);
const $ = (q) => document.querySelector(q);
const TINT = ['#52625a', '#8a4538', '#6b4f6c', '#a17c50', '#455369', '#1f0c12'];
const NOTES = [
  '당직을 옮기고 한 개를 빼앗는다. 세 번부터 가장 많이 쓴 사람은 2점을 얻는다.',
  '통로 두 개를 공짜로 놓는다.',
  '물건 하나를 고르면 모두의 손에서 그 물건을 가져온다.',
  '원하는 물건 두 개를 받는다.',
  '1점. 마지막 날까지 남에게 보이지 않는다.'
];
const RULES = [
  '첫날 아지트 두 곳과 거기에 붙은 통로를 놓는다.',
  '하루에 한 번 주사위 두 개를 굴린다. 나온 수의 방 옆에 아지트가 있는 사람은 모두 그 방의 물건을 받는다. 교실은 분필, 미술실은 테이프, 보건실은 담요, 급식실은 빵, 교무실은 열쇠다. 동아리방은 두 개씩 받는다.',
  '남이 굴려서 받은 물건은 사물함에 쌓인다. 사물함을 열면 손에 들어온다. 사물함은 빼앗기지 않는다.',
  '짓기와 교환은 하루 중 언제든 몇 번이든 한다. 아지트끼리는 통로 두 칸 이상 떨어져야 한다.',
  '7이 나오면 물건은 없다. 8개 이상 쥔 사람은 절반을 버리고, 굴린 사람이 당직 선생님을 옮겨 한 개를 빼앗는다. 당직이 선 방에서는 물건이 나오지 않는다.',
  '아지트 1점, 동아리방 2점, 비밀 기록 1점. 다섯 칸부터 가장 긴 통로와 세 번부터 가장 많은 망보기는 2점씩이다.',
  '날짜는 자정에 바뀌고 열흘째에 끝난다. 점수가 오를 때마다 능력치 포인트를 받는다.'
];

/* 판의 상태 */
let uid = null, member = false, admin = false, game = null, moves = new Map(), g = null, me = -1;
/* 화면의 상태 */
let panel = null, mode = null, pick = null, focus = -1, busy = false, loaded = false, stops = [], stopMoves = null;

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* 저장소가 막혀 있어도 게임은 된다 */ } }
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/* 받침에 맞춘 조사 */
const josa = (word, a, b) => {
  const c = word.charCodeAt(word.length - 1) - 0xAC00;
  return c >= 0 && c < 11172 ? (c % 28 ? a : b) : `${a}(${b})`;
};
const raw = (i) => i === me ? '나' : game.roster[i].name;
const nm = (i) => esc(raw(i));
const nmGa = (i) => i === me ? '내가' : nm(i) + josa(raw(i), '이', '가');
const list = (a) => a.map((n, r) => n ? `${R[r]} ${n}` : '').filter(Boolean).join(', ') || '없음';
const cost = (k) => COST[k].map((n, r) => n ? R[r] + (n > 1 ? n : '') : '').filter(Boolean).join(' ');
const players = () => game.roster.map((_, i) => i);
const mine = () => g.p[me];
const seenKey = () => `camp-seen:${game.id}:${uid}`;

let toastTimer = 0;
function toast(text) {
  $('#toast').textContent = text;
  clearTimeout(toastTimer);
  if (text) toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 5000);
}

/* ── 저장: 기록 한 줄을 덧붙이고, 서버 시각이 찍혀 돌아오면 결과를 받는다 ── */
const waits = new Map();
async function act(k, ...a) {
  if (busy) return null;
  busy = true;
  document.body.classList.add('busy');
  const ref = doc(collection(db, 'club_camp', game.id, 'moves'));
  const back = new Promise((ok) => { waits.set(ref.id, ok); });
  const slow = setTimeout(() => toast('연결이 늦어지고 있어요. 이어지면 저장돼요.'), 5000);
  let out = null;
  try {
    await setDoc(ref, { by: uid, k, a: a.flat().join(), at: serverTimestamp() });
    await back;
    out = g.res.get(ref.id);
    if (!out) toast('그사이 판이 바뀌어서 되지 않았어요. 다시 골라 주세요.');
  } catch (err) {
    console.error('[camp]', err);
    toast('저장하지 못했어요. 새로 고친 뒤 다시 해 주세요.');
  }
  waits.delete(ref.id);
  clearTimeout(slow);
  busy = false;
  document.body.classList.remove('busy');
  return out;
}

/* ── 그리기 ── */
const hexP = (x, y, s) => Array.from({ length: 6 }, (_, i) => {
  const a = Math.PI / 3 * i - Math.PI / 2;
  return (x + Math.cos(a) * s).toFixed(2) + ',' + (y + Math.sin(a) * s).toFixed(2);
}).join(' ');

function house([x, y], o, kind) {
  const m = o === me, s = kind === CLUB ? .36 : .27;
  return `<path data-o="${o}" d="M${x - s} ${y + s}V${y - s * .35}L${x} ${y - s * 1.15}L${x + s} ${y - s * .35}V${y + s}Z" fill="${m ? '#e0233f' : '#f3f0ee'}" stroke="${m ? '#fff' : '#121014'}" stroke-width="${m ? .09 : .07}" stroke-linejoin="round"/>`;
}
function road(e, color, w) {
  const [a, b] = ED[e].map((v) => VX[v]), at = (k) => [0, 1].map((d) => (a[d] + (b[d] - a[d]) * k).toFixed(2));
  return `<path d="M${at(.2)}L${at(.8)}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
}
function table(e, j) {
  const [a, b] = ED[e].map((v) => VX[v]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const h = HEX[VH[ED[e][0]].find((x) => VH[ED[e][1]].includes(x))], q = g.port[j];
  const dx = mx - h[0], dy = my - h[1], l = Math.hypot(dx, dy), flat = Math.abs(dy) < .1;
  const x = (mx + dx / l * (flat ? .36 : .55)).toFixed(2), y = my + dy / l * (!flat && dy > 0 ? .92 : .68) + .12;
  return `<path d="M${a}L${b}" stroke="#e8cfa0" stroke-width=".11" stroke-linecap="round"/><text x="${x}" y="${y}" font-size=".34" fill="#e8cfa0" style="font-weight:500;text-anchor:${flat ? (dx > 0 ? 'start' : 'end') : 'middle'}">${q === 5 ? '3:1' : `<tspan x="${x}" dy="-.18">${R[q]}</tspan><tspan x="${x}" dy=".34">2:1</tspan>`}</text>`;
}
function target(i) {
  const k = mode.k, p = k === 'e' ? [0, 1].map((d) => (VX[ED[i][0]][d] + VX[ED[i][1]][d]) / 2) : k === 'h' ? HEX[i] : VX[i];
  const what = k === 'h' ? (ROOM[g.t[i]] || '잠긴 교실') + ' ' + (g.no[i] || '') : `자리 ${i}`;
  return `<g class="tg" data-at="${i}" role="button" tabindex="0" aria-label="${what}"><circle cx="${p[0]}" cy="${p[1]}" r="${k === 'h' ? .8 : .42}" fill="#fff" fill-opacity="0"/>${k === 'h'
    ? `<polygon points="${hexP(...p, .9)}" fill="none" stroke="#fff" stroke-width=".07"/>`
    : `<circle cx="${p[0]}" cy="${p[1]}" r="${mode.at.length > 60 ? .13 : .2}" fill="#fff" stroke="#121014" stroke-width=".06"/>`}</g>`;
}
function board() {
  const out = [];
  for (const [c, w, dy] of [['#0b090c', .62, .2], ['#f3f0ee', .38, 0], ['#17141a', .26, 0]]) {
    out.push(`<g fill="${c}" stroke="${c}" stroke-width="${w}" stroke-linejoin="round">${HEX.map(([x, y]) => `<polygon points="${hexP(x, y + dy, 1)}"/>`).join('')}</g>`);
  }
  out.push('<g class="tx">');
  HEX.forEach(([x, y], h) => {
    const t = g.t[h], b = g.rob === h, big = g.no[h] === 6 || g.no[h] === 8;
    out.push(`<polygon points="${hexP(x, y, .965)}" fill="${TINT[t < 0 ? 5 : t]}"${b && t >= 0 ? ' opacity=".4"' : ''}/>`);
    if (t >= 0) out.push(`<text x="${x}" y="${y + (b ? .52 : .24)}" font-size="${b ? .5 : big ? .76 : .6}"${b ? ' fill-opacity=".55"' : ''}>${g.no[h]}</text>`);
    if (b) out.push(`<rect x="${x - .52}" y="${y - .5}" width="1.04" height=".42" rx=".08" fill="#f3f0ee"/><text x="${x}" y="${y - .17}" font-size=".34" style="fill:#121014">당직</text>`);
  });
  out.push('</g>', ...PORTE.map(table));
  for (const e in g.e) {
    const m = g.e[e] === me;
    out.push(road(e, m ? '#fff' : '#121014', m ? .27 : .2), road(e, m ? '#e0233f' : g.e[e] === focus ? '#ffd98a' : '#c9c3c6', m ? .17 : .13));
  }
  for (const v in g.v) out.push(house(VX[v], ...g.v[v]));
  if (mode && mode.pre !== undefined) out.push(house(VX[mode.pre], me, HUT));
  if (mode) out.push(...mode.at.map(target));
  return `<svg class="bd" viewBox="-1.2 -1 ${7 * S3 + 2.4} ${ROWS * 1.5 + 2.7}" role="group" aria-label="학교 지도">${out.join('')}</svg>`;
}

/* 물건 다섯 칸. how: 0 보기, 1 고르기, 2 색 안내 */
const tray = (a, how = 0, on = -1) => `<div class="hand">${R.map((n, r) => {
  const tag = how === 1 ? 'button' : 'div';
  return `<${tag} class="rs${a[r] || how === 2 ? '' : ' no'}"${how === 1 ? ` type="button" data-r="${r}" aria-pressed="${on === r}"` : ''}><i style="background:${TINT[r]}"></i>${how === 2 ? '' : `<b>${a[r]}</b>`}<span>${n}</span>${how === 2 ? `<em>${ROOM[r]}</em>` : ''}</${tag}>`;
}).join('')}</div>`;

function mainSide() {
  if (me < 0) return '<p>이번 판에는 참가하지 않아서 구경만 할 수 있어요.</p>';
  const p = mine(), c = p.cards.length + p.fresh.length, offers = g.off.filter((o) => o.i !== me).length;
  const build = [ROAD, HUT, CLUB, NOTE].map((k) => {
    const can = has(p.hand, COST[k]) && (k === NOTE ? sum(g.deck) > 0 : spots(g, me, k).length > 0);
    return `<button type="button" data-b="${k}"${can ? '' : ' disabled'}>${NAME[k]}<small>${cost(k)}</small></button>`;
  }).join('');
  return `${tray(p.hand)}${sum(p.box) ? `<div class="acts o1"><button type="button" class="main" data-do="box">사물함 열기<small>${list(p.box)}</small></button></div>` : ''}
    <div class="acts">${build}</div>
    <div class="acts"><button type="button" data-do="trade">교환<small>${offers ? `올라온 제안 ${offers}` : '제안 없음'}</small></button><button type="button" data-do="notes"${c ? '' : ' disabled'}>내 쪽지<small>${c}장</small></button></div>
    ${sum(p.hand) > 7 ? `<p>물건 ${sum(p.hand)}개를 쥐고 있다. 누군가 7을 굴리면 절반을 버린다.</p>` : ''}
    <div class="acts o1 ck">${p.rolled ? '<button type="button" disabled>오늘은 굴렸다<small>자정이 지나면 다시 굴린다</small></button>' : '<button type="button" class="main" data-do="roll">주사위 굴리기<small>하루에 한 번</small></button>'}</div>`;
}

function draw() {
  if (!g) return;
  const rank = me < 0 ? 0 : players().filter((i) => pub(g, i) > pub(g, me)).length + 1;
  let side;
  if (mode) side = `<div class="say"><p>${mode.text}</p></div>${mode.legend ? tray([0, 0, 0, 0, 0], 2) : ''}${mode.no ? '<div class="acts o1"><button type="button" data-do="shut">취소</button></div>' : ''}`;
  else if (panel) {
    side = `<div class="say">${panel.title ? `<h3>${panel.title}</h3>` : ''}${panel.html}</div><div class="ck"><div class="acts${panel.o.length === 1 ? ' o1' : ''}">${panel.o.map((x, i) => `<button type="button" data-cb="${i}"${i === 0 && x[2] !== 0 ? ' class="main"' : ''}>${x[0]}</button>`).join('')}</div></div>`;
  } else side = mainSide();
  $('#app').innerHTML = `<div class="game"><div class="top"><a href="club.html" aria-label="신화부로 돌아가기">나가기</a><span><b>${Math.min(g.day, DAYS)}</b>/${DAYS}일째</span>${me < 0 ? '' : `<span>점수 <b>${score(g, me)}</b></span>${mine().start > 1 ? `<span><b>${rank}</b>위</span>` : ''}`}<button type="button" data-do="rank">순위</button></div><div class="play">${board()}<div class="side">${side}</div></div></div>`;
}
function say(title, html, o, live) {
  panel = { title, html: html.startsWith('<') ? html : `<p>${html}</p>`, o, live };
  mode = null;
  draw();
  const r = $('.side').getBoundingClientRect();
  if (r.top > innerHeight - 140) $('.side').scrollIntoView({ block: 'end' });
}
function choose(text, k, at, go, more = {}) {
  panel = null;
  mode = { text, k, at, go, no: true, ...more };
  draw();
}
/* 하던 일을 접고, 지금 꼭 해야 하는 일이 있으면 그리로 간다 */
function shut() {
  panel = mode = pick = null;
  focus = -1;
  next();
}
const close = [['닫기', shut, 0]];

function next() {
  if (g.day > DAYS) { say('열흘이 끝났다', `${me < 0 ? '' : `<p>내 점수는 <b>${score(g, me)}점</b>이다.</p>`}${ranks()}`, [...(me < 0 ? [] : [['능력치 올리기', () => { location.href = 'stat.html'; }]]), ...adminButtons()], next); return; }
  if (me < 0) { draw(); return; }
  const p = mine();
  if (p.start < 2) placeHut();
  else if (p.toss) toss();
  else if (p.due) moveGuard();
  else if (p.free) build(ROAD);
  else if (!news()) draw();
}

/* ── 첫날 ── */
function placeHut() {
  const at = VX.map((_, v) => v).filter((v) => openV(g, v));
  choose(`${mine().start ? '둘째' : '첫째'} 아지트를 놓을 자리를 고른다. 숫자가 6이나 8에 가까울수록 자주 나온다.`, 'v', at, (v) => {
    choose('여기에 붙일 통로를 고른다.', 'e', VE[v].filter((e) => g.e[e] === undefined), async (e) => {
      const r = await act('start', v, e);
      if (r && mine().start === 2) say('자리를 잡았다', `둘째 아지트 둘레의 물건을 받았다.${r.late ? ` 늦게 자리를 잡아서 ${r.late}개를 더 받았다.` : ''}`, [['들어가기', shut]]);
      else shut();
    }, { pre: v });
  }, { no: false, legend: true, start: true });
}

/* ── 자리를 비운 동안 ── */
/* 화면을 보고 있는 중(live)이면 나에게 생긴 일만 알린다 */
function news(live) {
  const from = store.get(seenKey()) || 0, L = g.log.slice(from).filter((l) => l[1] !== me || l[0] === 'half');
  if (!L.length) return false;
  const mineToo = (l) => l[0] === 'half' ? l[1] === me : l[0] === 'play' ? l[2] === 2 : (l[0] === 'rob' || l[0] === 'deal') && l[2] === me;
  if (live && !L.some(mineToo)) {
    store.set(seenKey(), g.log.length);
    return false;
  }
  const o = [], rolls = L.filter((l) => l[0] === 'roll').map((l) => l[2]);
  if (rolls.length) o.push(rolls.length > 12 ? `주사위를 ${rolls.length}번 굴렸다.` : `나온 수: ${rolls.join(', ')}`);
  for (const [k, t] of [[HUT, '새 아지트'], [CLUB, '새 동아리방']]) {
    const who = [...new Set(L.filter((l) => l[0] === 'build' && l[2] === k).map((l) => nm(l[1])))];
    if (who.length) o.push(`${t}: ${who.join(', ')}`);
  }
  for (const l of L) {
    if (l[0] === 'half' && l[1] === me) o.push(`7이 나와서 물건 ${l[2]}개를 버렸다.`);
    if (l[0] === 'rob' && l[2] === me) o.push(`${nmGa(l[1])} ${R[l[3]]} 한 개를 가져갔다.`);
    if (l[0] === 'play' && l[2] === 2) o.push(`${nmGa(l[1])} 압수를 써서 모두의 ${R[l[3]]}${josa(R[l[3]], '을', '를')} 가져갔다.`);
    if (l[0] === 'deal' && l[2] === me) o.push(`${nmGa(l[1])} 내 제안을 받았다.`);
  }
  const box = mine().box, mark = g.log.length;
  if (!o.length) { store.set(seenKey(), mark); return false; }
  say('그동안 있었던 일', `${o.map((t) => `<p>${t}</p>`).join('')}<p><b>사물함: ${list(box)}</b></p>`, [[sum(box) ? '사물함 열고 들어가기' : '들어가기', async () => {
    store.set(seenKey(), mark);
    if (sum(mine().box)) await act('in');
    shut();
  }]], () => news());
  return true;
}

/* ── 주사위와 당직 ── */
async function roll() {
  const x = await act('roll');
  if (!x) return shut();
  const d = `<p><span class="dice"><i>${x.d[0]}</i><i>${x.d[1]}</i></span><b>${x.n}</b></p>`;
  if (x.n === 7) return say('7이 나왔다', d + '<p>물건은 나오지 않는다.</p>', [[mine().toss ? '절반 버리기' : '당직 옮기기', shut]]);
  return say('', d + `<p>${sum(x.got) ? '받은 물건: ' + list(x.got) : '내 아지트에는 나온 것이 없다.'}</p>`, [['확인', shut]]);
}
function toss() {
  let c = [0, 0, 0, 0, 0];
  const show = () => {
    const h = mine().hand;
    if (h.some((n, r) => n < c[r])) c = [0, 0, 0, 0, 0];
    const need = Math.min(mine().toss, sum(h)), left = need - sum(c);
    const again = ['다시 고르기', () => { c = [0, 0, 0, 0, 0]; show(); }, 0];
    say('절반 버리기', `<p>${need}개를 버린다.${left ? ` ${left}개 더 고른다.` : ''}</p>${tray(h.map((n, r) => n - c[r]), 1)}`,
      left ? [again] : [['버리기', async () => { pick = null; await act('toss', c); shut(); }], again], show);
    pick = (r) => { if (left && h[r] > c[r]) c[r]++; show(); };
  };
  show();
}
function guardAt(go, no) {
  choose('당직을 세울 방을 고른다.', 'h', HEX.map((_, h) => h).filter((h) => h !== g.rob), (h) => {
    const w = robbable(g, me, h);
    if (w.length < 2) return go(h, w.length ? w[0] : -1);
    return say('', '누구에게서 한 개를 빼앗을까?', w.map((o) => [`${nm(o)}<small>물건 ${sum(g.p[o].hand)}개</small>`, () => go(h, o), 0]));
  }, { no });
}
function robbed(x) {
  if (x && x.who >= 0) say('', `${nm(x.who)}에게서 ${R[x.r]} 한 개를 빼앗았다.`, [['확인', shut]]);
  else shut();
}
const moveGuard = () => guardAt(async (h, w) => robbed(await act('rob', h, w)), false);

/* ── 짓기 ── */
async function build(k) {
  if (k === NOTE) {
    const x = await act('build', NOTE, 0);
    if (!x) return shut();
    return say(CARD[x.card], NOTES[x.card] + (x.card < 4 ? ' 내일부터 쓸 수 있다.' : ''), [['확인', shut]]);
  }
  return choose(['통로를 놓을 자리를 고른다.', '아지트를 놓을 자리를 고른다.', '동아리방으로 키울 아지트를 고른다.'][k],
    k === ROAD ? 'e' : 'v', spots(g, me, k), async (i) => { await act('build', k, i); shut(); }, { no: !mine().free });
}

/* ── 쪽지 ── */
function notes() {
  const p = mine(), all = [...new Set([...p.cards, ...p.fresh])].sort(), o = [];
  const rows = all.map((c) => {
    const a = p.cards.filter((x) => x === c).length, b = p.fresh.filter((x) => x === c).length;
    if (c < 4 && a && !p.played) o.push([CARD[c] + ' 쓰기', () => useNote(c), 0]);
    return `<div><span><b>${CARD[c]} ${a + b}장</b><br>${NOTES[c]}${b && !a && c < 4 ? ' 내일부터 쓸 수 있다.' : ''}</span></div>`;
  });
  say('내 쪽지', `<div class="lst">${rows.join('')}</div>${p.played ? '<p>쪽지는 하루에 한 장만 쓴다.</p>' : ''}`, [...o, ...close], notes);
}
function oneItem(title, text, go, on) {
  say(title, `<p>${text}</p>${tray(mine().hand, 1, on)}`, [['취소', shut, 0]]);
  pick = (r) => { pick = null; go(r); };
}
async function useNote(c) {
  if (c === 0) return guardAt(async (h, w) => robbed(await act('play', 0, h, w)), true);
  if (c === 1) {
    if (!spots(g, me, ROAD).length) return say('', '지금은 통로를 놓을 곳이 없다.', [['확인', shut]]);
    await act('play', 1);
    return shut();
  }
  if (c === 2) {
    return oneItem(CARD[2], '가져올 물건을 고른다.', async (r) => {
      const x = await act('play', 2, r);
      if (x) say(CARD[2], `${R[r]} ${x.n}개를 가져왔다.`, [['확인', shut]]); else shut();
    });
  }
  return oneItem(CARD[3], '첫째 물건을 고른다.', (a) => oneItem(CARD[3], '둘째 물건을 고른다.', async (b) => { await act('play', 3, a, b); shut(); }, a));
}

/* ── 교환 ── */
function trade() {
  const h = mine().hand, own1 = g.off.find((o) => o.i === me);
  const rows = g.off.filter((o) => o.i !== me).map((o) => `<button type="button" data-of="${o.i}"${h[o.b] >= o.m ? '' : ' disabled'}><span><b>${nm(o.i)}</b>의 ${R[o.a]} ${o.n}개</span><span>내 ${R[o.b]} ${o.m}개 주기</span></button>`).join('');
  say('교환', `<div class="lst">${rows || '<div>올라온 제안이 없다.</div>'}</div>${own1 ? `<p>내가 올린 제안: ${R[own1.a]} ${own1.n}개를 주고 ${R[own1.b]} ${own1.m}개 받기</p>` : ''}`,
    [['바자회에서 바꾸기', () => give(true), 0], own1 ? ['내 제안 내리기', async () => { await act('pull'); trade(); }, 0] : ['제안 올리기', () => give(false), 0], ...close], trade);
}
async function takeOffer(i) {
  const o = g.off.find((x) => x.i === i);
  if (o) await act('take', o.i, o.a, o.n, o.b, o.m);
  trade();
}
function give(fair) {
  const h = mine().hand, title = fair ? '바자회에서 바꾸기' : '제안 올리기', back = ['뒤로', trade, 0];
  say(title, `<p>${fair ? `줄 물건을 고른다. 다른 물건 1개로 바꾸려면 ${R.map((n, r) => `${n} ${rate(g, me, r)}개`).join(', ')}가 든다.` : '내놓을 물건을 고른다.'}</p>${tray(h, 1)}`, [back]);
  pick = (a) => {
    const n = fair ? rate(g, me, a) : 1;
    if (mine().hand[a] < n) return;
    say(`${R[a]}${fair ? ` ${n}개` : ''}`, `<p>받을 물건을 고른다.</p>${tray(mine().hand, 1, a)}`, [['뒤로', () => give(fair), 0]]);
    pick = async (b) => {
      if (a === b) return;
      pick = null;
      if (fair) {
        const x = await act('bank', a, b);
        if (x) say('', `${R[a]} ${x.n}개를 ${R[b]} 1개로 바꿨다.`, [['확인', shut], ['더 바꾸기', () => give(true)]]); else shut();
        return;
      }
      const o = [[1, 1], [2, 1], [1, 2], [3, 1]].filter(([x]) => mine().hand[a] >= x).map(([x, y]) =>
        [`${R[a]} ${x}개 주고<small>${R[b]} ${y}개 받기</small>`, async () => { await act('post', a, x, b, y); trade(); }, 0]);
      say(title, '몇 개씩 바꿀까? 올린 물건은 거래가 끝나거나 내릴 때까지 맡겨 둔다.', [...o, back]);
    };
  };
}

/* ── 순위와 관리 ── */
function ranks() {
  const end = g.day > DAYS;
  return `<div class="lst">${players().map((i) => [end || i === me ? score(g, i) : pub(g, i), i]).sort((a, b) => b[0] - a[0]).map(([s, i], n) => {
    const c = cnt(g, i), t = [g.road === i ? '긴 통로' : '', g.guard === i ? '망보기' : ''].filter(Boolean).join(', ');
    return `<div${i === me ? ' class="me"' : ''}><span><b>${n + 1}. ${nm(i)}</b></span><span>${g.p[i].start < 2 ? '아직 안 옴' : `${t} 아지트 ${c[HUT] + c[CLUB]}`} <b>${s}점</b></span></div>`;
  }).join('')}</div>`;
}
const adminButtons = () => admin ? [['판 관리', manage, 0]] : [];
function about(i) {
  const c = cnt(g, i), p = g.p[i];
  focus = i;
  say(nm(i), `${pub(g, i)}점. 물건 ${sum(p.hand)}개, 쪽지 ${p.cards.length + p.fresh.length}장, 통로 ${c[ROAD]}개, 망보기 ${p.k}번.`, close);
}
async function roster() {
  const [s, a] = await Promise.all([getDocs(collection(db, 'club_signups')), getDocs(collection(db, 'club_assign'))]);
  const names = new Map(s.docs.map((d) => [d.id, d.data().name]));
  return a.docs.filter((d) => names.has(d.id)).map((d) => ({ uid: d.id, name: names.get(d.id) })).sort((x, y) => x.uid < y.uid ? -1 : 1).slice(0, NP);
}
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => n.toString(16).padStart(2, '0')).join('');
async function open(people) {
  try { await setDoc(doc(db, 'club_camp', 'now'), { id: newId(), at: serverTimestamp(), roster: people }); }
  catch (err) { console.error('[camp]', err); toast('시작하지 못했어요. 다시 눌러 주세요.'); }
}
async function manage() {
  let people;
  try { people = await roster(); } catch (err) { console.error('[camp]', err); toast('명단을 불러오지 못했어요.'); return; }
  const had = new Set(game.roster.map((r) => r.uid)), fresh = people.filter((p) => !had.has(p.uid)).slice(0, NP - game.roster.length);
  const o = [['처음부터 다시 하기', () => say('처음부터 다시 하기', `지금 판이 끝나고 ${people.length}명으로 새 판이 1일째부터 시작된다. 되돌릴 수 없다.`, [['취소', shut], ['새 판 시작', () => open(people), 0]]), 0], ...close];
  if (fresh.length && g.day <= DAYS) {
    o.unshift([`새 부원 ${fresh.length}명 넣기`, async () => {
      try { await setDoc(doc(db, 'club_camp', 'now'), { id: game.id, at: game.at, roster: [...game.roster, ...fresh] }); toast('새 부원을 넣었어요.'); }
      catch (err) { console.error('[camp]', err); toast('넣지 못했어요. 다시 눌러 주세요.'); }
      shut();
    }, 0]);
  }
  say('판 관리', `<p>지금 ${game.roster.length}명이 하고 있다.</p>${fresh.length ? `<p>새로 배정된 부원: ${fresh.map((p) => esc(p.name)).join(', ')}</p>` : ''}`, o);
}

/* ── 누르기 ── */
addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-cb],[data-do],[data-b],[data-at],[data-r],[data-of],[data-o]');
  if (!t || t.disabled || busy) return;
  const d = t.dataset;
  if (d.cb) { pick = null; panel.o[d.cb][1](); }
  else if (d.at) mode.go(Number(d.at));
  else if (d.r) { if (pick) pick(Number(d.r)); }
  else if (d.of) takeOffer(Number(d.of));
  else if (d.b) build(Number(d.b));
  else if (d.o) { if (!mode && (!panel || focus >= 0)) about(Number(d.o)); }
  else if (d.do === 'box') act('in').then(shut);
  else if (d.do === 'roll') roll();
  else if (d.do === 'trade') trade();
  else if (d.do === 'notes') notes();
  else if (d.do === 'shut') shut();
  else if (d.do === 'open') { t.disabled = true; roster().then(open, () => toast('명단을 불러오지 못했어요.')); }
  else if (d.do === 'rank') { pick = null; say('순위', ranks(), [['닫기', shut], ...adminButtons()]); }
});
addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('g.tg')) {
    e.preventDefault();
    e.target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }
});

/* ── 문 앞: 아직 판에 들어갈 수 없을 때 ── */
function door(text, extra = '') {
  g = null;
  $('#app').innerHTML = `<div class="home"><div class="cover"></div><h1>아지트</h1><p>${text}</p>${extra}<a class="full" href="club.html">신화부로 가기</a><h2>규칙</h2><ol>${RULES.map((r) => `<li>${r}</li>`).join('')}</ol></div>`;
}
async function waiting() {
  if (!admin) { door('열두 명이 열흘 동안 학교를 나눠 갖는다. 관리자가 판을 열면 시작된다.'); return; }
  door('명단을 불러오고 있어요.');
  try {
    const people = await roster();
    if (game) return;
    door(people.length ? `배정된 부원 ${people.length}명: ${people.map((p) => esc(p.name)).join(', ')}` : '아직 배정된 부원이 없어요.',
      people.length ? '<p>누르면 오늘이 1일째가 된다.</p><button type="button" class="full main" data-do="open">판 열기</button>' : '');
  } catch (err) { console.error('[camp]', err); door('명단을 불러오지 못했어요. 새로 고쳐 주세요.'); }
}

/* ── 연결 ── */
function recount() {
  g = replay(game, [...moves.values()], Date.now());
  me = game.roster.findIndex((r) => r.uid === uid);
}
/* 다른 사람이 움직였을 때: 고르던 것은 두고 판만 새로 그린다 */
function refresh() {
  if (busy) return;
  if (mode && mode.start && mine().start < 2) placeHut();
  else if (panel && panel.live) { const p = pick; panel.live(); if (!pick) pick = p; }
  else if (panel || mode || document.hidden) draw();
  else if (me < 0 || g.day > DAYS || !news(true)) shut();
}
function follow(id) {
  const key = `camp:${id}`, old = store.get(key) || [];
  moves = new Map(old.map((m) => [m.id, m]));
  loaded = false;
  panel = mode = pick = null;
  const last = old.reduce((m, x) => Math.max(m, x.s), 0);
  /* 받아 둔 기록은 바뀌지 않으니 그 뒤만 받는다. 1분은 겹쳐서 받는다. */
  const from = new Timestamp(Math.max(0, last - 60), 0);
  return onSnapshot(query(collection(db, 'club_camp', id, 'moves'), where('at', '>', from), orderBy('at')), (q) => {
    const got = [];
    for (const d of q.docs) {
      if (d.metadata.hasPendingWrites || moves.has(d.id)) continue;
      const m = d.data();
      if (!m.at) continue;
      moves.set(d.id, { id: d.id, by: m.by, k: m.k, a: m.a, s: m.at.seconds, ns: m.at.nanoseconds });
      got.push(d.id);
    }
    if (got.length) store.set(key, [...moves.values()]);
    if (!loaded && q.metadata.fromCache) return;
    if (loaded && !got.length) return;
    recount();
    if (!loaded) { loaded = true; next(); } else refresh();
    for (const m of got) if (waits.has(m)) waits.get(m)();
  }, broken);
}
function broken(err) {
  console.error('[camp]', err);
  door('판에 연결하지 못했어요. 새로 고쳐 주세요.');
}
addEventListener('visibilitychange', () => {
  if (!document.hidden && loaded && !busy && !panel && !mode) next();
});
setInterval(() => {
  if (!g || !loaded || busy) return;
  const day = g.day;
  recount();
  if (g.day !== day) refresh();
}, 15000);

onAuthStateChanged(auth, async (user) => {
  for (const s of stops) s();
  if (stopMoves) stopMoves();
  stops = [];
  stopMoves = null;
  uid = user ? user.uid : null;
  game = null;
  if (!user) { door('신화부에 로그인한 부원만 들어올 수 있어요.'); return; }
  const me1 = uid;
  try {
    const [a, b] = await Promise.all([getDoc(doc(db, 'club_assign', uid)), getDoc(doc(db, 'club_admins', uid))]);
    if (me1 !== uid) return;
    member = a.exists();
    admin = b.exists();
  } catch (err) { broken(err); return; }
  if (!member && !admin) { door('누구의 후손인지 정해지면 들어올 수 있어요.'); return; }
  stops.push(onSnapshot(doc(db, 'club_camp', 'now'), (s) => {
    if (s.metadata.hasPendingWrites) return;
    if (!s.exists()) { waiting(); return; }
    const d = s.data(), before = game && game.id;
    game = { id: d.id, s: d.at.seconds, at: d.at, roster: d.roster };
    if (before === d.id) { if (loaded) { recount(); refresh(); } return; }
    if (stopMoves) stopMoves();
    stopMoves = follow(d.id);
  }, broken));
});
