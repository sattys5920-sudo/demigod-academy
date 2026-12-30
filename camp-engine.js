/* 아지트 — 카탄 규칙을 열두 명, 열흘, 각자 다른 시간에 맞춘 판.
   서버 프로그램 없이 공정하게 돌리려고, 저장하는 것은 "누가 언제 무엇을 했다" 뿐이다.
   지울 수도 고칠 수도 없는 그 기록을 모두의 기기가 처음부터 다시 계산해 같은 판을 얻는다.
   규칙에 어긋난 기록은 그냥 무시된다. 주사위는 기록 번호와 서버가 찍은 시각에서 나온다.
   화면도 저장소도 모르는 순수 계산이라 node 에서 그대로 시험할 수 있다. */

export const R = ['분필', '테이프', '담요', '빵', '열쇠'];
export const ROOM = ['교실', '미술실', '보건실', '급식실', '교무실'];
export const NAME = ['통로', '아지트', '동아리방', '쪽지'];
export const CARD = ['망보기', '개구멍', '압수', '택배', '비밀 기록'];
export const COST = [[1, 1, 0, 0, 0], [1, 1, 1, 1, 0], [0, 0, 0, 2, 3], [0, 0, 1, 1, 1]];
export const ROAD = 0, HUT = 1, CLUB = 2, NOTE = 3;
export const MAX = [15, 5, 4], NP = 12, DAYS = 10, ROWS = 9, S3 = Math.sqrt(3);

/* ── 판의 모양: 59칸, 자리 150곳, 길 208개 ── */
export const HEX = [], VX = [], VH = [], HV = [], ED = [], VE = [], VV = [];
{
  const vk = {}, ek = {};
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < 7 - r % 2; c++) {
    const x = (c + .5 + r % 2 * .5) * S3, y = 1 + r * 1.5, h = HEX.length;
    HEX.push([x, y]);
    HV[h] = [];
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 3 * i - Math.PI / 2, p = [x + Math.cos(a), y + Math.sin(a)];
      const k = p.map((n) => Math.round(n * 20)).join();
      if (!(k in vk)) { vk[k] = VX.length; VX.push(p); VH.push([]); VE.push([]); VV.push([]); }
      VH[vk[k]].push(h);
      HV[h].push(vk[k]);
    }
    for (let i = 0; i < 6; i++) {
      const e = [HV[h][i], HV[h][(i + 1) % 6]].sort((a, b) => a - b), k = e.join();
      if (k in ek) continue;
      ek[k] = ED.length;
      ED.push(e);
      VE[e[0]].push(ek[k]); VE[e[1]].push(ek[k]);
      VV[e[0]].push(e[1]); VV[e[1]].push(e[0]);
    }
  }
}
const HN = HEX.map((_, h) => HEX.map((_, j) => j).filter((j) => j !== h && HV[j].some((v) => HV[h].includes(v))));
const EC = ED.map(([a, b]) => VH[a].filter((h) => VH[b].includes(h)).length);
/* 바깥 가장자리를 한 바퀴 돌며 바자회 탁자 열 곳. 각도에 조금 더하는 것은 왼쪽 끝(π 와 -π)에서
   브라우저마다 순서가 갈리지 않게 하려는 것이다. */
export const PORTE = (() => {
  const cx = 3.5 * S3, cy = 1 + (ROWS - 1) * .75;
  const angle = (e) => {
    const [p, q] = ED[e];
    return Math.atan2((VX[p][1] + VX[q][1]) / 2 - cy + .001, (VX[p][0] + VX[q][0]) / 2 - cx);
  };
  const o = ED.map((_, i) => i).filter((i) => EC[i] === 1).sort((a, b) => angle(a) - angle(b));
  return Array.from({ length: 10 }, (_, i) => o[Math.floor(i * o.length / 10)]);
})();

export const sum = (a) => a.reduce((x, y) => x + y, 0);
/* 한국 시각으로 며칠째 날인가 */
export const kstDay = (ms) => Math.floor((ms + 324e5) / 864e5);

/* 글자열에서 나오는 난수. 정수 연산만 써서 어느 기기에서나 같다. */
export function rng(text) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = h << 13 | h >>> 19;
  }
  const next = () => {
    h = h + 0x6D2B79F5 | 0;
    let t = Math.imul(h ^ h >>> 15, 1 | h);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return (t ^ t >>> 14) >>> 0;
  };
  for (let i = 0; i < 4; i++) next();
  return (n) => Math.floor(next() / 4294967296 * n);
}
function shuf(a, rnd) {
  for (let i = a.length; i--;) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function newGame(seed) {
  const rnd = rng(seed);
  const t = shuf([...Array(56).keys()].map((i) => i % 5).concat(-1, -1, -1), rnd);
  const nums = [2, 2, 2, 12, 12, 12];
  while (nums.length < 56) nums.push([3, 4, 5, 6, 8, 9, 10, 11][(nums.length - 6) % 8]);
  const hot = (n) => n === 6 || n === 8;
  let no;
  do {
    const q = shuf(nums.slice(), rnd);
    no = t.map((x) => x < 0 ? 0 : q.pop());
  } while (no.some((n, h) => hot(n) && HN[h].some((j) => hot(no[j]))));
  return {
    day: 1, t, no, rob: t.indexOf(-1), v: {}, e: {},
    p: Array.from({ length: NP }, () => ({
      hand: [0, 0, 0, 0, 0], box: [0, 0, 0, 0, 0], cards: [], fresh: [],
      k: 0, rolled: false, played: false, start: 0, free: 0, toss: 0, due: false
    })),
    port: shuf([0, 1, 2, 3, 4, 5, 5, 5, 5, 5], rnd),
    deck: [28, 4, 4, 4, 10],
    road: -1, guard: -1, off: [], log: []
  };
}

/* ── 물어보기 ── */
export const own = (g, v) => g.v[v] ? g.v[v][0] : -1;
export const openV = (g, v) => !g.v[v] && VV[v].every((u) => !g.v[u]);
export function cnt(g, i) {
  const c = [0, 0, 0];
  for (const e in g.e) if (g.e[e] === i) c[ROAD]++;
  for (const v in g.v) if (g.v[v][0] === i) c[g.v[v][1]]++;
  return c;
}
export const roadOK = (g, i, e) => g.e[e] === undefined && ED[e].some((v) =>
  own(g, v) === i || (own(g, v) < 0 && VE[v].some((f) => g.e[f] === i)));
/* 지금 놓을 수 있는 자리. 비용은 따지지 않는다. */
export function spots(g, i, k) {
  const c = cnt(g, i);
  if (k === NOTE || c[k] >= MAX[k]) return [];
  if (k === ROAD) return ED.map((_, e) => e).filter((e) => roadOK(g, i, e));
  const all = VX.map((_, v) => v);
  return k === HUT ? all.filter((v) => openV(g, v) && VE[v].some((e) => g.e[e] === i))
    : all.filter((v) => g.v[v] && g.v[v][0] === i && g.v[v][1] === HUT);
}
export const has = (h, c) => c.every((n, r) => h[r] >= n);
export const rate = (g, i, r) => PORTE.reduce((m, e, j) => ED[e].some((v) => own(g, v) === i)
  ? Math.min(m, g.port[j] === r ? 2 : g.port[j] === 5 ? 3 : 4) : m, 4);
export function pub(g, i) {
  const c = cnt(g, i);
  return c[HUT] + 2 * c[CLUB] + (g.road === i ? 2 : 0) + (g.guard === i ? 2 : 0);
}
export const score = (g, i) => pub(g, i) + [...g.p[i].cards, ...g.p[i].fresh].filter((c) => c === 4).length;
export const robbable = (g, i, h) => [...new Set(HV[h].map((v) => own(g, v)))]
  .filter((o) => o >= 0 && o !== i && sum(g.p[o].hand) > 0);
export function roadLen(g, i) {
  const mine = Object.keys(g.e).filter((e) => g.e[e] === i).map(Number), used = new Set();
  let best = 0;
  const go = (v, n) => {
    best = Math.max(best, n);
    if (n && own(g, v) >= 0 && own(g, v) !== i) return;
    for (const e of VE[v]) {
      if (g.e[e] !== i || used.has(e)) continue;
      used.add(e);
      go(ED[e][0] === v ? ED[e][1] : ED[e][0], n + 1);
      used.delete(e);
    }
  };
  for (const v of new Set(mine.flatMap((e) => ED[e]))) go(v, 0);
  return best;
}

/* ── 한 수씩 ── */
function titles(g) {
  const pick = (a, min, cur) => {
    const m = Math.max(...a);
    if (m < min) return -1;
    if (cur >= 0 && a[cur] === m) return cur;
    const w = a.map((x, i) => x === m ? i : -1).filter((i) => i >= 0);
    return w.length === 1 ? w[0] : -1;
  };
  g.road = pick(g.p.map((_, i) => roadLen(g, i)), 5, g.road);
  g.guard = pick(g.p.map((p) => p.k), 3, g.guard);
}
function steal(g, i, h, who, rnd) {
  g.rob = h;
  let r = -1;
  if (robbable(g, i, h).includes(who)) {
    const q = g.p[who].hand;
    let x = rnd(sum(q));
    for (r = 0; x >= q[r]; r++) x -= q[r];
    q[r]--;
    g.p[i].hand[r]++;
  }
  g.log.push(['rob', i, r < 0 ? -1 : who, r]);
  return { who: r < 0 ? -1 : who, r };
}
const res = (r) => Number.isInteger(r) && r >= 0 && r < 5;
const few = (n) => Number.isInteger(n) && n > 0 && n <= 9;

const DO = {
  start(g, i, [v, e]) {
    const p = g.p[i];
    if (p.start >= 2 || !VX[v] || !ED[e] || !openV(g, v) || g.e[e] !== undefined || !ED[e].includes(v)) return null;
    g.v[v] = [i, HUT];
    g.e[e] = i;
    if (++p.start < 2) return { late: 0 };
    for (const h of VH[v]) if (g.t[h] >= 0) p.hand[g.t[h]]++;
    /* 늦게 자리 잡은 사람은 앞의 두 명마다 물건을 하나 더 받는다 */
    const late = Math.floor(g.p.filter((q) => q !== p && q.start === 2).length / 2);
    for (let k = 0; k < late; k++) p.hand[p.hand.indexOf(Math.min(...p.hand))]++;
    return { late };
  },
  in(g, i) {
    const p = g.p[i], got = p.box;
    if (!sum(got)) return null;
    p.box = [0, 0, 0, 0, 0];
    got.forEach((n, r) => { p.hand[r] += n; });
    return { got };
  },
  roll(g, i, a, rnd) {
    const p = g.p[i];
    if (p.rolled) return null;
    p.rolled = true;
    const d = [1 + rnd(6), 1 + rnd(6)], n = d[0] + d[1], got = [0, 0, 0, 0, 0];
    g.log.push(['roll', i, n]);
    if (n !== 7) {
      g.no.forEach((x, h) => {
        if (x !== n || h === g.rob) return;
        for (const v of HV[h]) {
          const o = g.v[v];
          if (!o) continue;
          if (o[0] === i) { p.hand[g.t[h]] += o[1]; got[g.t[h]] += o[1]; }
          else g.p[o[0]].box[g.t[h]] += o[1];
        }
      });
    } else {
      g.p.forEach((q, j) => {
        const s = sum(q.hand);
        if (s <= 7) return;
        if (j === i) { q.toss = s >> 1; return; }
        for (let k = 0; k < s >> 1; k++) q.hand[q.hand.indexOf(Math.max(...q.hand))]--;
        g.log.push(['half', j, s >> 1]);
      });
      p.due = true;
    }
    return { d, n, got };
  },
  toss(g, i, a) {
    const p = g.p[i], need = Math.min(p.toss, sum(p.hand));
    if (!p.toss || a.length !== 5 || a.some((n, r) => !(n >= 0) || n > p.hand[r]) || sum(a) !== need) return null;
    a.forEach((n, r) => { p.hand[r] -= n; });
    p.toss = 0;
    return {};
  },
  rob(g, i, [h, who], rnd) {
    if (!g.p[i].due || g.p[i].toss || !HEX[h] || h === g.rob) return null;
    g.p[i].due = false;
    return steal(g, i, h, who, rnd);
  },
  build(g, i, [k, at], rnd) {
    const p = g.p[i], free = k === ROAD && p.free > 0;
    if (!COST[k] || (!free && !has(p.hand, COST[k]))) return null;
    let card = -1;
    if (k === NOTE) {
      const left = sum(g.deck);
      if (!left) return null;
      let x = rnd(left);
      for (card = 0; x >= g.deck[card]; card++) x -= g.deck[card];
      g.deck[card]--;
      p.fresh.push(card);
    } else {
      if (!spots(g, i, k).includes(at)) return null;
      if (k === ROAD) g.e[at] = i; else g.v[at] = [i, k];
      g.log.push(['build', i, k]);
    }
    if (free) p.free--; else COST[k].forEach((n, r) => { p.hand[r] -= n; });
    if (p.free && !spots(g, i, ROAD).length) p.free = 0;
    titles(g);
    return { card };
  },
  bank(g, i, [a, b]) {
    if (!res(a) || !res(b) || a === b) return null;
    const n = rate(g, i, a), h = g.p[i].hand;
    if (h[a] < n) return null;
    h[a] -= n;
    h[b]++;
    return { n };
  },
  play(g, i, [c, x, y], rnd) {
    const p = g.p[i], j = p.cards.indexOf(c);
    if (j < 0 || c === 4 || p.played) return null;
    if (c === 0 && (!HEX[x] || x === g.rob)) return null;
    if (c === 1 && !spots(g, i, ROAD).length) return null;
    if (c > 1 && !res(x)) return null;
    if (c === 3 && !res(y)) return null;
    p.cards.splice(j, 1);
    p.played = true;
    g.log.push(['play', i, c, x]);
    if (c === 0) { p.k++; titles(g); return steal(g, i, x, y, rnd); }
    if (c === 1) { p.free = 2; return {}; }
    if (c === 3) { p.hand[x]++; p.hand[y]++; return {}; }
    let n = 0;
    g.p.forEach((q, o) => { if (o !== i) { n += q.hand[x]; q.hand[x] = 0; } });
    p.hand[x] += n;
    return { n };
  },
  /* 교환 게시판: 내놓은 물건은 거래가 끝나거나 내릴 때까지 맡겨 둔다 */
  post(g, i, [a, n, b, m]) {
    const h = g.p[i].hand;
    if (!res(a) || !res(b) || a === b || !few(n) || !few(m) || h[a] < n || g.off.some((o) => o.i === i)) return null;
    h[a] -= n;
    g.off.push({ i, a, n, b, m });
    return {};
  },
  pull(g, i) {
    const j = g.off.findIndex((o) => o.i === i);
    if (j < 0) return null;
    const [o] = g.off.splice(j, 1);
    g.p[i].hand[o.a] += o.n;
    return {};
  },
  take(g, i, [who, a, n, b, m]) {
    const h = g.p[i].hand;
    const j = g.off.findIndex((o) => o.i === who && o.a === a && o.n === n && o.b === b && o.m === m);
    if (j < 0 || who === i || h[b] < m) return null;
    g.off.splice(j, 1);
    h[b] -= m;
    h[a] += n;
    g.p[who].box[b] += m;
    g.log.push(['deal', i, who]);
    return {};
  }
};
export const KINDS = Object.keys(DO);

export function advance(g, day) {
  while (g.day < day && g.day <= DAYS) {
    g.day++;
    for (const p of g.p) {
      p.rolled = p.played = false;
      p.cards.push(...p.fresh);
      p.fresh = [];
    }
  }
}

/* 기록 하나를 판에 얹는다. 어긋나면 null 이고 판은 그대로다. */
export function apply(g, i, m) {
  const p = g.p[i];
  if (!p || g.day > DAYS || !KINDS.includes(m.k)) return null;
  if (m.k !== 'start' && p.start < 2) return null;
  if ((p.toss || p.due) && m.k !== 'toss' && m.k !== 'rob') return null;
  const a = m.a ? m.a.split(',').map(Number) : [];
  if (!a.every(Number.isInteger)) return null;
  return DO[m.k](g, i, a, rng(`${m.id}/${m.s}/${m.ns}`));
}

/* game {id, s, roster:[{uid,name}]}, moves [{id, by, k, a, s, ns}] → 판. g.res 에 기록마다의 결과가 남는다. */
export function replay(game, moves, now) {
  const g = newGame(`${game.id}/${game.s}`), first = kstDay(game.s * 1000);
  const who = new Map(game.roster.map((r, i) => [r.uid, i]));
  g.res = new Map();
  /* best 는 지금까지 가장 높았던 점수. 능력치 포인트가 여기서 나온다 — 점수가 내려가도 줄지 않는다. */
  for (const p of g.p) p.best = 0;
  const order = [...moves].sort((x, y) => x.s - y.s || x.ns - y.ns || (x.id < y.id ? -1 : 1));
  for (const m of order) {
    advance(g, kstDay(m.s * 1000) - first + 1);
    const r = who.has(m.by) ? apply(g, who.get(m.by), m) : null;
    g.res.set(m.id, r);
    if (r) g.p.forEach((p, i) => { p.best = Math.max(p.best, score(g, i)); });
  }
  advance(g, kstDay(now) - first + 1);
  return g;
}
