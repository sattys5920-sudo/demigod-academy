/* 잡귀 퇴치 규칙 — 화면도 저장소도 모른다. 펜데믹과 같은 규칙이다.
   방에 쌓인 기록(m)을 처음부터 얹으면 판이 나온다. 섞기는 시작 시각과 기록의 순번에서 나오므로 누가 계산해도 같다. */
import { kstDay, rng } from './camp-engine.js';

export const P = [
  '새장', '자습실', '기록실', '숙직실', '13반', '계단참', '무대', '빈교실', '연습실', '영사실', '다락', '종탑', '골방', '목공실', '미술실',
  '재봉실', '암실', '소각장', '체육관', '분장실', '지하실', '뒷문', '탈의실', '보일러', '합주실', '음악실', '방송실', '복도', '천문대',
  '옥상', '인쇄실', '난간', '교무실', '상담실', '1반', '학생회', '급식실', '매점', '도서관', '창고', '조리실', '과학실', '현관', '보건실',
  '온실', '열람실', '휴게실', '전산실'
];
export const K = ['낙서귀', '방송귀', '급식귀', '분필귀'];
export const EV = {
  100: ['순간 이동', '부원 한 명을 원하는 곳으로 옮긴다'],
  101: ['비밀 거점', '원하는 곳에 거점을 세운다'],
  102: ['고요한 밤', '이번 차례에는 잡귀가 나타나지 않는다'],
  103: ['예보', '다음에 나타날 여섯 곳을 보고 순서를 바꾼다'],
  104: ['출입 금지', '이미 나온 장소 하나에 더는 잡귀가 나오지 않는다']
};
export const ROLE = [
  ['청소당번', '같은 잡귀를 한 번에 모두 쫓는다. 봉인된 잡귀는 지나가기만 해도 사라진다.'],
  ['과학부', '단서 4장으로 봉인한다. 다른 부원은 5장이 필요하다.'],
  ['도서부', '같은 곳에 있는 부원에게 어떤 단서든 줄 수 있다.'],
  ['시설부', '단서 없이 거점을 세운다. 거점에서 아무 단서나 1장 쓰면 어디로든 간다. 한 차례에 한 번이다.'],
  ['학생회장', '내 행동으로 다른 부원을 움직인다. 부원을 다른 부원 곁으로 바로 보낸다.'],
  ['주번', '이미 쓴 특수 카드 1장을 다시 챙긴다.'],
  ['선도부', '서 있는 곳과 바로 옆에는 잡귀가 나타나지 못한다.']
];
export const LEVEL = { 5: '입문', 6: '보통', 7: '어려움' }, PRIZE = { 5: 3, 6: 6, 7: 10 };   /* 폭주 카드 수 → 이름, 포인트 */
export const RATE = [2, 2, 2, 3, 3, 4, 4], CUBES = 24, MAXOUT = 8, START = 4;
/* 펜데믹 원작의 48곳, 93개 길과 같은 연결 */
export const E = [
  [0, 1], [0, 12], [0, 38], [0, 45], [1, 2], [1, 4], [1, 12], [1, 13], [2, 3], [2, 5], [3, 5],
  [3, 6], [3, 7], [4, 5], [4, 14], [5, 14], [6, 7], [6, 8], [6, 9], [7, 8], [7, 24], [7, 19],
  [8, 9], [8, 10], [8, 24], [9, 10], [9, 11], [10, 25], [11, 25], [11, 26], [12, 13], [12, 47],
  [13, 14], [13, 15], [13, 16], [14, 15], [15, 16], [15, 18], [15, 19], [16, 17], [18, 19],
  [19, 20], [20, 21], [20, 23], [21, 23], [21, 22], [22, 23], [23, 27], [24, 25], [24, 27],
  [25, 26], [25, 27], [25, 28], [26, 29], [27, 28], [27, 30], [28, 29], [28, 30], [28, 31],
  [29, 31], [29, 32], [30, 31], [31, 32], [31, 33], [32, 33], [32, 35], [32, 34], [33, 34],
  [34, 35], [34, 43], [34, 46], [35, 43], [35, 40], [36, 37], [36, 39], [37, 39], [37, 38],
  [38, 39], [38, 42], [39, 40], [39, 41], [42, 41], [40, 41], [40, 45], [40, 44], [40, 43],
  [41, 45], [43, 44], [43, 46], [44, 45], [44, 46], [45, 47], [46, 47]
];
export const ADJ = P.map((_, i) => E.filter((e) => e.includes(i)).map((e) => e[0] === i ? e[1] : e[0]));
export const Z = (i) => i >= 100 ? -1 : Math.floor(i / 12);

let rnd = null;   /* 기록 하나를 얹을 때마다 그 기록의 것으로 바뀐다 */
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const sort = (h) => h.sort((a, b) => a - b);

export function newGame(n, epi, seed) {
  rnd = rng(seed);
  const g = {
    n, epi, role: shuffle(ROLE.map((_, i) => i)).slice(0, n),
    cub: P.map(() => [0, 0, 0, 0]), cure: [0, 0, 0, 0], out: 0, rate: 0, hub: [START], pos: Array(n).fill(START),
    hand: [], deck: [], inf: shuffle(P.map((_, i) => i)), infd: [], evd: [], stash: -1,
    cur: 0, mv: 0, act: 4, ops: 0, quiet: 0, turn: 1, over: '', why: '',
    ph: 'act', go: 0, log: [], hits: [], done: 0, last: null
  };
  for (const c of [3, 3, 3, 2, 2, 2, 1, 1, 1]) {
    const p = g.inf.pop();
    g.cub[p][Z(p)] = c;
    g.infd.push(p);
  }
  const d = shuffle([...P.map((_, i) => i), 100, 101, 102, 103, 104]), each = [5, 4, 3, 2][n - 1];
  for (let i = 0; i < n; i++) g.hand.push(sort(d.splice(0, each)));
  const piles = Array.from({ length: epi }, () => []);
  d.forEach((c, i) => piles[i % epi].push(c));
  g.deck = piles.flatMap((p) => shuffle([...p, -1]));
  return g;
}

/* ── 물어보기 ── */
export const who = (g, r) => g.role.indexOf(r);
export const cnt = (h, k) => h.filter((c) => Z(c) === k).length;
export const need = (g, i = g.cur) => g.role[i] === 1 ? 4 : 5;
export const canGive = (g, i, c, at) => c < 100 && (c === at || g.role[i] === 2);
export const full = (g) => g.ph === 'act' || g.ph === 'pre' ? g.hand.findIndex((h) => h.length > 7) : -1;
export function held(g) {
  const o = [];
  g.hand.forEach((h, i) => h.forEach((c) => { if (c >= 100) o.push([c, i]); }));
  if (g.stash >= 0) o.push([g.stash, who(g, 5)]);
  return o;
}
/* 지금 움직여야 하는 사람 */
export const turnOf = (g) => full(g) >= 0 ? full(g) : g.cur;
const left = (g, k) => CUBES - g.cub.reduce((s, c) => s + c[k], 0);

/* ── 잡귀 ── */
function lose(g, why) {
  if (!g.over) { g.over = 'lose'; g.why = why; }
}
function safe(g, p, k) {
  const q = who(g, 6), m = who(g, 0);
  return (q >= 0 && (g.pos[q] === p || ADJ[p].includes(g.pos[q]))) || (m >= 0 && g.cure[k] && g.pos[m] === p);
}
function add(g, p, k, ev, seen) {
  if (g.over || seen.has(p) || safe(g, p, k)) return;
  if (g.cub[p][k] >= 3) {
    seen.add(p);
    g.out++;
    ev.push(['out', p, k]);
    if (g.out >= MAXOUT) { lose(g, '소동이 여덟 번 일어났다'); return; }
    for (const q of ADJ[p]) add(g, q, k, ev, seen);
    return;
  }
  if (left(g, k) <= 0) { lose(g, K[k] + '가 학교를 뒤덮었다'); return; }
  g.cub[p][k]++;
}
export function infect(g, p, n, ev) {
  const k = Z(p), seen = new Set();
  if (g.cure[k] && left(g, k) === CUBES) return;
  for (let i = 0; i < n; i++) add(g, p, k, ev, seen);
}
function refill(g) {
  if (!g.inf.length) { g.inf = shuffle(g.infd); g.infd = []; }
}
function clean(g) {
  const m = who(g, 0);
  if (m >= 0) g.cure.forEach((c, k) => { if (c) g.cub[g.pos[m]][k] = 0; });
}

/* ── 행동: 되면 참. 되지 않으면 판을 건드리지 않는다 ── */
function drop(g, i, c) {
  const h = g.hand[i];
  h.splice(h.indexOf(c), 1);
  if (c >= 100) g.evd.push(c);
}
const go = (g, to) => { g.pos[g.mv] = to; clean(g); return true; };
const place = (to) => to >= 0 && to < P.length;
/* 거점은 여섯 곳까지. 다 찼으면 하나를 골라 옮긴다 */
function room(g, rm) {
  if (g.hub.length < 6) return true;
  const j = g.hub.indexOf(rm);
  if (j < 0) return false;
  g.hub.splice(j, 1);
  return true;
}
function pass(g, from, to, c) {
  const at = g.pos[g.cur];
  if (from === to || g.pos[from] !== at || g.pos[to] !== at || !g.hand[from].includes(c) || !canGive(g, from, c, at)) return false;
  drop(g, from, c);
  g.hand[to].push(c);
  sort(g.hand[to]);
  return true;
}
const ACT = {
  walk: (g, to) => ADJ[g.pos[g.mv]].includes(to) && go(g, to),
  hub(g, to) {
    const at = g.pos[g.mv];
    return g.hub.includes(to) && g.hub.includes(at) && to !== at && go(g, to);
  },
  fly(g, to) {
    if (!place(to) || !g.hand[g.cur].includes(to) || to === g.pos[g.mv]) return false;
    drop(g, g.cur, to);
    return go(g, to);
  },
  charter(g, to) {
    const at = g.pos[g.mv];
    if (!place(to) || !g.hand[g.cur].includes(at) || to === at) return false;
    drop(g, g.cur, at);
    return go(g, to);
  },
  join: (g, to) => g.role[g.cur] === 4 && to !== g.pos[g.mv] && g.pos.includes(to) && go(g, to),
  ops(g, to, c) {
    const at = g.pos[g.cur];
    if (!place(to) || g.role[g.cur] !== 3 || g.ops || g.mv !== g.cur || !g.hub.includes(at) || c >= 100 || !g.hand[g.cur].includes(c) || to === at) return false;
    drop(g, g.cur, c);
    g.ops = 1;
    return go(g, to);
  },
  build(g, rm) {
    const at = g.pos[g.cur], free = g.role[g.cur] === 3;
    if (g.hub.includes(at) || (!free && !g.hand[g.cur].includes(at)) || !room(g, rm)) return false;
    if (!free) drop(g, g.cur, at);
    g.hub.push(at);
    return true;
  },
  treat(g, k) {
    const c = g.cub[g.pos[g.cur]];
    if (!c[k]) return false;
    c[k] = g.cure[k] || g.role[g.cur] === 0 ? 0 : c[k] - 1;
    return true;
  },
  give: (g, o, c) => o >= 0 && o < g.n && pass(g, g.cur, o, c),
  take: (g, o, c) => o >= 0 && o < g.n && pass(g, o, g.cur, c),
  recall(g, c) {
    const j = g.evd.indexOf(c);
    if (g.role[g.cur] !== 5 || g.stash >= 0 || j < 0) return false;
    g.evd.splice(j, 1);
    g.stash = c;
    return true;
  },
  cure(g, k, ...pick) {
    const h = g.hand[g.cur];
    if (g.cure[k] !== 0 || !g.hub.includes(g.pos[g.cur]) || pick.length !== need(g) || new Set(pick).size !== pick.length ||
      !pick.every((c) => Z(c) === k && h.includes(c))) return false;
    pick.forEach((c) => drop(g, g.cur, c));
    g.cure[k] = 1;
    clean(g);
    if (g.cure.every(Boolean)) g.over = 'win';
    return true;
  }
};
/* 특수 카드. i 는 가진 사람 */
function special(g, c, i, a) {
  const kept = g.stash === c && g.role[i] === 5;
  if (!g.hand[i] || (!kept && !g.hand[i].includes(c))) return false;
  if (c === 100) {
    if (!(a[0] >= 0 && a[0] < g.n) || !place(a[1])) return false;
    g.pos[a[0]] = a[1];
    clean(g);
  } else if (c === 101) {
    if (!place(a[0]) || g.hub.includes(a[0]) || !room(g, a[1])) return false;
    g.hub.push(a[0]);
  } else if (c === 102) g.quiet = 1;
  else if (c === 103) {
    const top = g.inf.slice(-6);
    if (a.length !== top.length || new Set(a).size !== a.length || !a.every((p) => top.includes(p))) return false;
    g.inf.splice(-top.length, top.length, ...a.slice().reverse());
  } else if (c === 104) {
    const j = g.infd.indexOf(a[0]);
    if (j < 0) return false;
    g.infd.splice(j, 1);
  } else return false;
  if (kept) g.stash = -1; else drop(g, i, c);
  return true;
}

/* ── 차례 끝: 단서 두 장 → (폭주면 번지고 다시 섞기) → 잡귀 출몰. 특수 카드를 쓸 틈이 있으면 멈춘다 ── */
function note(g, ev) {
  const got = [], inf = [], out = {};
  for (const [t, p, k] of ev) {
    if (t === 'got') got.push(p >= 100 ? EV[p][0] : P[p]);
    else if (t === 'inf') { inf.push(P[p]); g.hits.push(p); }
    else if (t === 'quiet') g.log.push(['', '고요한 밤. 잡귀가 나타나지 않았다.']);
    else if (t === 'epi') { g.log.push(['폭주.', `${P[p]}에 셋이 나타났다. 나왔던 곳에서 다시 나온다.`]); g.hits.push(p); }
    else { (out[K[k]] ??= []).push(P[p]); g.hits.push(...ADJ[p]); }
  }
  const had = g.log.find(([, t]) => t.startsWith('받은 단서: '));
  if (got.length && had) had[1] += ', ' + got.join(', ');
  else if (got.length) g.log.push(['', '받은 단서: ' + got.join(', ')]);
  if (inf.length) g.log.push(['', '나타난 곳: ' + inf.join(', ')]);
  for (const k in out) g.log.push(['소동.', `${out[k].join(', ')}의 ${k}가 이어진 곳으로 번졌다.`]);
}
function settle(g) {
  while (!g.over && full(g) < 0 && g.ph !== 'act') {
    const ev = [];
    if (g.ph === 'd0' || g.ph === 'd1') {
      const nx = g.ph === 'd0' ? 'd1' : 'pre';
      if (!g.deck.length) { lose(g, '단서 카드가 다 떨어졌다'); return; }
      const c = g.deck.shift();
      if (c >= 0) {
        g.hand[g.cur].push(c);
        sort(g.hand[g.cur]);
        ev.push(['got', c]);
        g.ph = nx;
      } else {
        g.rate++;
        refill(g);
        const p = g.inf.shift();
        ev.push(['epi', p]);
        infect(g, p, 3, ev);
        g.infd.push(p);
        g.ph = 'mix-' + nx;
      }
    } else if (g.ph.startsWith('mix-')) {
      if (!g.go && held(g).some(([c]) => c === 104)) return;
      g.go = 0;
      g.inf.push(...shuffle(g.infd));
      g.infd = [];
      g.ph = g.ph.slice(4);
    } else {
      if (!g.go && held(g).length) return;
      g.go = 0;
      if (g.quiet) { g.quiet = 0; ev.push(['quiet']); }
      else {
        for (let i = 0; i < RATE[Math.min(g.rate, 6)] && !g.over; i++) {
          refill(g);
          const p = g.inf.pop();
          ev.push(['inf', p]);
          infect(g, p, 1, ev);
          g.infd.push(p);
        }
      }
      if (!g.over) {
        g.ph = 'act';
        g.done = g.turn++;
        g.cur = g.mv = (g.cur + 1) % g.n;
        g.act = 4;
        g.ops = 0;
      }
    }
    note(g, ev);
  }
}

const SAY = {
  walk: (a) => P[a[0]] + ' 이동', path: (a) => P[a[a.length - 1]] + ' 이동', hub: (a) => P[a[0]] + ' 이동', fly: (a) => P[a[0]] + ' 이동',
  charter: (a) => P[a[0]] + ' 이동', join: (a) => P[a[0]] + ' 이동', ops: (a) => P[a[0]] + ' 이동', build: () => '거점 세우기',
  treat: (a) => K[a[0]] + ' 쫓기', give: (a) => P[a[1]] + ' 단서 주기', take: (a) => P[a[1]] + ' 단서 받기',
  recall: () => '특수 카드 챙기기', cure: (a) => K[a[0]] + ' 봉인'
};
/* 기록 하나("이름 수 수 …")를 얹는다. 어긋나면 false 이고 판은 그대로다. undo 는 되돌릴 판들. */
export function apply(g, move, seed, undo) {
  const [name, ...rest] = String(move).split(' '), a = rest.map(Number);
  if (g.over || !a.every(Number.isInteger)) return false;
  rnd = rng(seed);
  const over = full(g), acting = g.ph === 'act' && over < 0;
  const before = acting ? JSON.stringify(g) : '';
  if (name === 'quit') { lose(g, '도중에 그만두었다'); return true; }
  if (name === 'ev') {
    if (!special(g, a[0], a[1], a.slice(2))) return false;
    g.last = [a[1], EV[a[0]][0] + ' 사용'];
    if (acting && a[0] !== 103) undo.push(before); else undo.length = 0;
    settle(g);
    return true;
  }
  if (name === 'drop') {
    if (over < 0 || !g.hand[over].includes(a[0])) return false;
    drop(g, over, a[0]);
    undo.length = 0;
    settle(g);
    return true;
  }
  if (over >= 0) return false;
  if (name === 'next') {
    if (g.ph === 'act') return false;
    g.go = 1;
    settle(g);
    return true;
  }
  if (g.ph !== 'act') return false;
  if (name === 'undo') {
    if (!undo.length) return false;
    Object.assign(g, JSON.parse(undo.pop()));
    return true;
  }
  if (name === 'mover') {
    if (g.role[g.cur] !== 4 || !(a[0] >= 0 && a[0] < g.n)) return false;
    g.mv = a[0];
    return true;
  }
  if (name === 'end') {
    undo.length = 0;
    g.ph = 'd0';
    g.log = [];
    g.hits = [];
    settle(g);
    return true;
  }
  const steps = name === 'path' ? a.map((p) => ['walk', p]) : [[name, ...a]];
  if (!steps.length || steps.length > g.act || !Object.hasOwn(ACT, steps[0][0])) return false;
  for (const [k, ...x] of steps) {
    if (!ACT[k](g, ...x)) { Object.assign(g, JSON.parse(before)); return false; }
    g.act--;
  }
  g.last = [g.cur, SAY[name](a)];
  if (name === 'cure') undo.length = 0; else undo.push(before);
  return true;
}

/* 방 {id, n, epi, s, ns} 에 기록 m 을 얹은 판. 이어서 얹을 수 있게 되돌리기 더미도 준다 */
export const seedOf = (r, i) => `${r.id}/${r.s}/${r.ns}/${i}`;
export function replay(r, m) {
  const undo = [], g = newGame(r.n, r.epi, seedOf(r, 'start'));
  m.forEach((x, i) => apply(g, x, seedOf(r, i), undo));
  return { g, undo };
}

/* 하루에 가장 높은 한 판만 포인트가 된다. 날짜는 시작한 날. camp 가 있으면 아지트가 열린 날부터 열흘 동안 */
export function pointsByDay(rooms, camp, days) {
  const from = camp ? kstDay(camp.s * 1000) : -Infinity, best = new Map();
  for (const r of rooms) {
    const day = kstDay(r.s * 1000);
    if (day < from || (camp && day >= from + days) || (best.get(day) || 0) >= PRIZE[r.epi]) continue;
    if (replay(r, r.m).g.over === 'win') best.set(day, PRIZE[r.epi]);
  }
  return best;
}
