/* 이야기 화면. 누가 무엇을 골랐고 어떤 줄을 읽어 냈는지는 club_day/{몇째 날}/by/{uid} 에 부원마다 문서 하나로 쌓이고,
   주사위와 이야기의 갈래는 club-day.js 가 거기서 계산한다. 어디까지 읽었는지만 users/{uid}/club/day1, day2 … 에 따로 둔다. */
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  getFirestore, doc, collection, getDoc, setDoc, updateDoc, onSnapshot, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { app, auth } from './firebase-init.js';
import { kstDay } from './camp-engine.js';
import { STATS, values, valid } from './club-stats.js';
import { STORY } from './club-story.js';
import * as day1 from './club-day1.js';
import * as day2 from './club-day2.js';
import { HELP, BOOST, COST, DAY, skill, linesOf, tries, found, stoned, unfold, body, chance } from './club-day.js';

const db = getFirestore(app);
const $ = (q) => document.querySelector(q);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const DAYS = [null, day1, day2], NAME = ['', '첫째 날', '둘째 날', '셋째 날'];
let no = 1, SCRIPT = day1.SCRIPT, LINES = linesOf(SCRIPT), later = false;   /* 몇째 날, 다음 날로 넘어갈 수 있나 */
const lineOf = (id) => LINES.find((l) => l.id === id);

let uid = null, name = '', god = '', stat = [], logs = [], me = null, seen = new Map();
let nodes = [], pos = 0, book = false, boost = false, busy = false, stops = [], waits = null;

let toastTimer = 0;
function toast(text) {
  $('#toast').textContent = text;
  clearTimeout(toastTimer);
  if (text) toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 5000);
}

/* ── 저장 ── */
const mine = () => doc(db, 'club_day', String(no), 'by', uid);
async function act(key, content) {
  if (busy) return;
  busy = true;
  document.body.classList.add('busy');
  const slow = setTimeout(() => toast('연결이 늦어지고 있어요. 조금만 기다려 주세요.'), 5000);
  try {
    const shown = new Promise((ok) => { waits = { key, ok }; });
    if (key === 'start') await setDoc(mine(), { name, god, k: key, t: { start: serverTimestamp() }, c: { start: 'go' } });
    else await updateDoc(mine(), { k: key, [`t.${key}`]: serverTimestamp(), [`c.${key}`]: content });
    await shown;
    toast('');
  } catch (err) {
    console.error('[story]', err);
    toast('저장하지 못했어요. 다시 눌러 주세요.');
  }
  clearTimeout(slow);
  waits = null;
  busy = false;
  boost = false;
  document.body.classList.remove('busy');
  draw();
}
let saveTimer = null;
function savePos() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try { localStorage.setItem(`day${no}:${uid}`, pos); } catch (_) { /* 서버에 남는다 */ }
  setDoc(doc(db, 'users', uid, 'club', `day${no}`), { pos }).catch((e) => console.warn('[story] 읽은 위치 저장 실패', e));
}
addEventListener('pagehide', () => { if (saveTimer) savePos(); });

/* ── 계산 ── */
function count() {
  seen = found(SCRIPT, logs);
  if (me) ({ nodes } = unfold(SCRIPT, me, seen, Date.now(), logs));
  pos = Math.max(0, Math.min(pos, nodes.length - 1));
  while (nodes[pos] && nodes[pos][0] === 't' && pos < nodes.length - 1) pos++;
}
const now = () => body(stat, me, nodes.slice(0, pos + 1), SCRIPT);

/* 지워진 줄에 지금 할 수 있는 것 */
function reading(line) {
  const past = tries(me, line), last = past.at(-1), today = kstDay(Date.now()), own = line.god === god;
  if (seen.has(line.id)) return { state: 'open' };
  if (last && kstDay(last.t.s * 1000) >= today) return { state: 'done', last };
  if (!own && Date.now() / 1000 < me.t.start.s + DAY) return { state: 'wait' };
  let k = 0;
  while (me.t[`${line.id}_${k}`]) k++;
  if (k > 9) return { state: 'wait' };
  const b = now(), odds = (up) => chance(stat[line.s], b, { half: !own, boost: up });
  return { state: 'can', own, key: `${line.id}_${k}`, plain: odds(false), up: b[1] >= COST ? odds(true) : 0 };
}
const credit = (id) => {
  const f = seen.get(id);
  return `밝혀낸 부원: ${esc(f.name)} (${esc(f.god)}의 후손)`;
};
function lineNote(line, r) {
  if (r.state === 'open') return credit(line.id);
  if (r.state === 'done') return `주사위 ${r.last.r}, ${r.last.n} 이하여야 했다. 내일 다시 읽을 수 있다.`;
  if (r.state === 'can') return r.own ? `${line.god}의 후손만 읽을 수 있다. 읽어 내면 모두의 기록에 드러난다.` : `${line.god}의 후손이 아직 읽지 못했다. 반의 확률로 읽어 볼 수 있다.`;
  return `${line.god}의 후손만 읽을 수 있다`;
}
const readKeys = (r) => r.state !== 'can' ? [] : [
  [`data-read="${r.key}|${r.plain}|0"`, '읽어 본다', '', r.plain],
  ...(r.up ? [[`data-read="${r.key}|${r.up}|1"`, '신의 힘으로 읽는다', `기력 ${COST}을 쓴다`, r.up]] : [])];

/* ── 대화창 ── */
const btn = (attr, text, small, odds, cls = '') => `<button type="button" class="ch ${cls}" ${attr}><span>${text}${small ? `<small>${small}</small>` : ''}</span>${odds ? `<b>${odds}%</b>` : ''}</button>`;
const next = (text = '다음') => btn('data-do="next"', text, '', 0, 'nx');
const same = (id, o) => logs.filter((l) => l.uid !== uid && l.t[id] && Number(String(l.c[id]).split('|')[0]) === o).map((l) => esc(l.name));

function gateList() {
  return `<ul class="need">${LINES.slice(0, -2).map((l) => `<li${seen.has(l.id) ? ' class="on"' : ''}>${l.god}${seen.has(l.id) ? ` ${esc(seen.get(l.id).name)}` : ''}</li>`).join('')}</ul>`;
}
function scene(x) {
  const [k] = x;
  if (k === 'd') return [`<div class="name${x[1].length > 5 ? ' long' : ''}"><span>${x[1]}</span></div><p class="line">${x[2]}</p>`, next()];
  if (k === 'x') return [`<p class="big">${x[1]}</p>`, next()];
  if (k === 'line') {
    const line = lineOf(x[1]), r = reading(line);
    return [`<p class="line${r.state === 'open' ? ' found' : ''}">${r.state === 'open' ? line.text : `<span class="ink" role="img" aria-label="지워진 줄">${line.text.replace(/\S/g, '■')}</span>`}<small>${lineNote(line, r)}</small></p>`,
      readKeys(r).map(([a, t, s, o]) => btn(a, t, `${STATS[line.s].name} ${stat[line.s]}${s ? `. ${s}` : ''}`, o)).join('') + next(r.state === 'can' ? '넘어간다' : '다음')];
  }
  if (k === 'gate') {
    const left = x[1] - seen.size, own = LINES.find((l) => l.god === god), r = nodes.some((n) => n[1] === own.id) ? reading(own) : {}, when = Math.ceil((me.t.start.s + DAY - Date.now() / 1000) / 3600);
    return [`<p class="line">셔터는 꿈쩍도 하지 않는다. 지워진 줄 ${left}개를 더 밝혀내면 열린다.<small>기다리면 ${when}시간 뒤에 저절로 열린다.</small></p>${gateList()}`,
      (r.state === 'can' ? btn('data-do="mine"', '내가 읽을 줄로 간다', '', 0) : '') + btn('data-do="book"', '기록 보기', '', 0, 'nx')];
  }
  if (k === 'stone') {
    return [`<p class="line">몸이 돌이 되었다. 목소리도 나오지 않는다. 다른 부원이 거울을 들고 오면 풀려난다.<small>아무도 오지 않아도 ${Math.max(1, Math.ceil((x[1] - Date.now() / 1000) / 3600))}시간 뒤에는 저절로 풀린다.</small></p>`, btn('data-do="book"', '기록 보기', '', 0, 'nx')];
  }
  if (k === 'pick' && x[3]) {
    const r = x[3], mates = same(x[1], r.o), hurt = r.ok ? '' : ` ${r.opt.hurt[0]} ${r.opt.hurt[1]}${r.opt.hurt[1] === 10 ? '을' : '를'} 잃었다.`;
    return [`<div class="dice${r.ok ? ' ok' : ''}"><b>${r.r}</b><div><strong>${r.ok ? '성공' : '실패'}</strong>${STATS[r.s].name}, ${r.n} 이하면 성공</div></div><p class="sub">${r.opt.t}.${hurt}${mates.length ? `<br>같은 것을 고른 부원: ${mates.join(', ')}` : ''}</p>`, next()];
  }
  if (k === 'pick') {
    const b = now(), up = boost && b[1] >= COST, list = x[2].map((o, i) => [o, i]).sort((p, q) => Boolean(q[0].need && seen.has(q[0].need)) - Boolean(p[0].need && seen.has(p[0].need)));
    const last = nodes.slice(0, pos).reverse().find((n) => n[0] === 'p' || n[0] === 'd');
    return [`<p class="line">${last ? last.at(-1) : ''}${b[0] && b[2] ? '' : `<small>지쳐서 성공률이 20 낮다</small>`}</p>`,
      (b[1] >= COST ? `<button type="button" class="god" data-do="boost" aria-pressed="${up}">신의 힘 쓰기: 기력 ${COST}, 성공률 +${BOOST}</button>` : '') +
      list.map(([o, i]) => {
        const s = skill(o.s), line = o.need && lineOf(o.need), open = line && seen.has(o.need);
        if (line && !open) return `<div class="ch shut"><i></i><small>${line.god}의 후손이 지워진 줄을 읽으면 열린다</small></div>`;
        const odds = chance(stat[s], b, { help: open ? HELP : 0, boost: up });
        return btn(`data-pick="${x[1]}|${i}|${s}|${odds}|${up ? 1 : 0}"`, o.t, `${open ? `${esc(seen.get(o.need).name)} 덕분에 열림. ` : ''}${o.s} ${stat[s]}${open ? ` + 도움 ${HELP}` : ''}`, odds, open ? 'new' : '');
      }).join('')];
  }
  if (k === 'n') {
    const all = nodes.filter((n) => n[0] === 'pick'), win = all.filter((n) => n[3].ok).length, hidden = SCRIPT.find((n) => n[0] === 'more' && seen.size < n[1]);
    return [`<p class="line"><b>${x[1]}</b><br>${x[2]}<small>판정 ${all.length}번 가운데 ${win}번 성공. 13반이 밝혀낸 줄 ${seen.size}/${LINES.length}.${hidden ? `<br>줄이 ${hidden[1]}개 모이면 숨은 장면이 이어진다.` : ''}</small></p>`,
      (later ? `<a class="ch new" href="story.html?day=${no + 1}"><span>${NAME[no + 1]}로</span></a>` : '') + btn('data-do="book"', `${NAME[no]}의 기록 보기`, '', 0) + '<a class="ch" href="club.html"><span>신화부로 돌아가기</span></a>'];
  }
  return [`<p class="line">${x[1]}</p>`, next()];
}
/* 돌이 된 부원. 그 장면을 지나온 사람만 풀어 줄 수 있다 */
function helpList(b) {
  const at = SCRIPT.find((x) => x[0] === 'stone'), t = Date.now(), here = nodes.findIndex((x) => at && x[0] === 'pick' && x[1] === at[1]);
  const mine0 = at && stoned(SCRIPT, me, logs, t);
  if (!at || !me.t[at[1]] || pos <= here || (mine0 && !mine0.by)) return '';
  const list = logs.filter((l) => l.uid !== uid && (stoned(SCRIPT, l, logs, t) || { by: 1 }).by === null);
  let k = 0;
  while (me.t[`s${k}`]) k++;
  if (!list.length || k > 9) return '';
  return `<div class="stone">${list.slice(0, 3).map((l) => b[1] >= COST ? `<button type="button" data-free="s${k}|${l.uid}">돌이 된 ${esc(l.name)} 풀어 주기 (기력 ${COST})</button>` : `<span>돌이 된 부원: ${esc(l.name)}</span>`).join('')}</div>`;
}
function draw() {
  if (!me) { opening(); return; }
  if (book) { drawBook(); return; }
  const x = nodes[pos], when = nodes.slice(0, pos + 1).reverse().find((n) => n[0] === 't'), [text, keys] = scene(x), b = now();
  $('#app').innerHTML = `<div class="play"><div class="bar"><a href="club.html">나가기</a><button type="button" data-do="book">기록</button><div class="body">${b.map((n, i) => `<span${n <= 10 ? ' class="low"' : ''}>${STATS[i].name} <b>${n}</b></span>`).join('')}</div></div>
    ${when ? `<div class="when">${when[1]}</div>` : ''}${helpList(b)}<div class="talk"><div class="say" aria-live="polite">${text}</div><div class="box">${keys}</div></div></div>`;
}
function opening() {
  $('#app').innerHTML = `<div class="play"><div class="bar"><a href="club.html">나가기</a></div><div class="talk"><div class="say"><p class="line">${DAYS[no].TITLE}<small>${DAYS[no].ABOUT}</small></p></div><div class="box">${btn('data-do="begin"', '시작한다', '', 0, 'nx')}</div></div></div>`;
}

/* ── 지난 기록 ── */
function drawBook() {
  const list = nodes.slice(0, pos + 1).map((x) => {
    const [k] = x;
    if (k === 'gate' || k === 'stone') return '';
    if (k === 'd' || k === 'n') return `<li><b>${x[1]}</b>${x[2]}</li>`;
    if (k === 'pick') {
      if (!x[3]) return '';
      const mates = same(x[1], x[3].o);
      return `<li class="my"><b>${x[3].opt.t}</b>${STATS[x[3].s].name} ${x[3].n}, 주사위 ${x[3].r}, ${x[3].ok ? '성공' : '실패'}${mates.length ? `<small>같은 것을 고른 부원: ${mates.join(', ')}</small>` : ''}</li>`;
    }
    if (k === 'line') {
      const line = lineOf(x[1]), r = reading(line);
      return `<li data-line="${line.id}">${r.state === 'open' ? `<span class="found">${line.text}</span>` : `<span class="ink" role="img" aria-label="지워진 줄">${line.text.replace(/\S/g, '■')}</span>`}<small>${lineNote(line, r)}</small>${readKeys(r).map(([a, t, , o]) => `<button type="button" ${a}>${t} ${o}%</button>`).join('')}</li>`;
    }
    return `<li class="${k}">${x[1]}</li>`;
  }).join('');
  $('#app').innerHTML = `<div class="book"><div class="bar"><button type="button" data-do="back">돌아가기</button>${no > 1 ? `<a href="story.html?day=${no - 1}">${NAME[no - 1]}</a>` : ''}</div><h1>${NAME[no]}</h1><div>13반이 밝혀낸 줄 ${seen.size}/${LINES.length}</div><ol class="old">${list}</ol></div>`;
}

/* ── 누르기 ── */
const DO = {
  begin: () => act('start', 'go'),
  next: () => {
    if (pos >= nodes.length - 1) return;
    pos++;
    count();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(savePos, 700);
    draw();
    scrollTo(0, 0);
  },
  boost: () => { boost = !boost; draw(); },
  book: () => { book = true; draw(); scrollTo(0, document.documentElement.scrollHeight); },
  mine: () => {
    book = true;
    draw();
    const li = $(`[data-line="${LINES.find((l) => l.god === god).id}"]`);
    if (li) li.scrollIntoView({ block: 'center' });
  },
  back: () => { book = false; draw(); scrollTo(0, 0); }
};
addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) {
    if (!busy && e.target.closest('.say') && $('[data-do=next]') && !$('[data-read]')) DO.next();
    return;
  }
  if (busy) return;
  const d = b.dataset;
  if (d.do) DO[d.do]();
  else if (d.read) { const [key, n, up] = d.read.split('|'); act(key, `${n}|${up}`); }
  else if (d.free) act(...d.free.split('|'));
  else if (d.pick) { const [key, ...rest] = d.pick.split('|'); act(key, rest.join('|')); }
});

/* ── 연결 ── */
function door(text, href = 'club.html', go = '신화부로 가기') {
  $('#app').innerHTML = `<div class="door"><p>${text}</p><a class="ch" href="${href}"><span>${go}</span></a></div>`;
}
const broken = (err) => { console.error('[story]', err); door('연결하지 못했어요. 새로 고쳐 주세요.'); };
const time = (map) => Object.fromEntries(Object.entries(map).map(([k, t]) => [k, { s: t.seconds, ns: t.nanoseconds }]));

function watch(user, first) {
  let started = false;
  stops.push(onSnapshot(collection(db, 'club_day', String(no), 'by'), { includeMetadataChanges: true }, (q) => {
    if (user !== uid) return;
    /* 처음에는 내 기록만 먼저 올 수 있다. 모두의 것이 올 때까지 기다린다 */
    if (!started && q.metadata.fromCache) return;
    /* 내 글의 시각은 서버에 닿아야 정해진다 */
    if (q.docs.some((d) => d.metadata.hasPendingWrites)) return;
    const before = new Set(seen.keys());
    logs = q.docs.map((d) => ({ uid: d.id, name: d.data().name, god: d.data().god, t: time(d.data().t), c: d.data().c }));
    me = logs.find((l) => l.uid === uid) || null;
    if (me && !started) pos = first;
    count();
    if (started) for (const [id, f] of seen) if (!before.has(id) && f.uid !== uid) toast(`${f.name}: 지워진 줄 하나를 밝혀냈다`);
    if (waits && me && me.t[waits.key]) { waits.ok(); return; }
    if (busy) return;
    const top = scrollY;
    if (!started && me && me.god !== god) { updateDoc(mine(), { god, name }).catch(broken); return; }
    started = true;
    draw();
    scrollTo(0, top);
  }, broken));
}

onAuthStateChanged(auth, async (user) => {
  for (const s of stops) s();
  stops = [];
  uid = user ? user.uid : null;
  if (!user) { door('신화부에 로그인한 부원만 읽을 수 있어요.'); return; }
  const id = uid;
  try {
    const own = (k) => getDoc(doc(db, 'users', id, 'club', k));
    const [a, s, pr, st] = await Promise.all([getDoc(doc(db, 'club_assign', id)), getDoc(doc(db, 'club_signups', id)), own('progress'), own('stats')]);
    if (id !== uid) return;
    const read = pr.exists() ? pr.data() : {};
    if (!a.exists() || !s.exists() || read.god !== a.data().god) { door('누구의 후손인지 확인한 다음에 읽을 수 있어요.'); return; }
    if ((read.pos || 0) < STORY.length) { door('13반의 첫 기록을 끝까지 읽으면 이어집니다.', 'club.html', '첫 기록 읽기'); return; }
    god = a.data().god;
    name = s.data().name;
    stat = values(god, valid(god, st.exists() ? st.data() : null, Infinity) || STATS.map(() => 0));
    /* 하루를 끝까지 고르고 날이 바뀌면(한국 시각) 다음 날이 열린다. 주소에 날이 없으면 열린 마지막 날로 간다 */
    const one = await getDoc(doc(db, 'club_day', '1', 'by', id));
    const open = one.exists() && one.data().t.c6 && kstDay(Date.now()) > kstDay(one.data().t.start.toMillis()) ? 2 : 1;
    const ask = Number(new URLSearchParams(location.search).get('day')) || open;
    no = ask >= 1 && ask <= open ? ask : open;
    later = no < open;
    ({ SCRIPT } = DAYS[no]);
    LINES = linesOf(SCRIPT);
    const at = await own(`day${no}`);
    if (id !== uid) return;
    let here = 0;
    try { here = Number(localStorage.getItem(`day${no}:${id}`)) || 0; } catch (_) { /* 서버 것을 쓴다 */ }
    watch(id, Math.max(here, at.exists() ? at.data().pos : 0));
  } catch (err) { broken(err); }
});
/* 돌이 풀리거나 셔터가 저절로 열리는 때를 놓치지 않게 */
setInterval(() => {
  if (!me || busy || book || !nodes[pos] || !['stone', 'gate'].includes(nodes[pos][0])) return;
  const [was] = nodes[pos];
  count();
  if (nodes[pos][0] !== was) draw();
}, 30000);
