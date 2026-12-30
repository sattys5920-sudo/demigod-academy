/* 이야기 규칙 — 화면도 저장소도 모른다.
   부원 한 명의 하루가 기록 하나다: {uid, name, god, t:{열쇠:시각}, c:{열쇠:내용}}
     start          시작한 때
     c1, c2 …       고른 것 "선택지|능력치 번호|목표값|신의 힘(0,1)"
     l1_0, l1_1 …   지워진 줄 읽기 "목표값|신의 힘"
     s0, s1 …       돌이 된 부원 풀어 주기 "그 부원의 uid"
   주사위는 저장된 시각에서 나온다. 누르기 전에는 아무도 모르고, 다시 굴릴 수도 없다. */
import { kstDay, rng } from './camp-engine.js';
import { STATS } from './club-stats.js';

export const HELP = 30, BOOST = 20, COST = 10, TIRED = 20, DAY = 86400, THAW = 21600;
export const skill = (name) => STATS.findIndex((s) => s.name === name);
export const linesOf = (script) => script.filter((x) => x[0] === 'line').map(([, id, god, s, text]) => ({ id, god, s: skill(s), text }));
export const clamp = (n) => Math.min(95, Math.max(5, Math.floor(n)));
export const roll = (uid, key, t) => rng(`${uid}/${key}/${t.s}/${t.ns}`)(100) + 1;

/* 지워진 줄 하나에 대한 시도들. 하루(한국 날짜)에 한 번, 다른 신의 후손은 자기 이야기를 시작하고 하루 뒤부터 */
export function tries(log, line) {
  const out = [];
  if (!log.t.start) return out;
  for (let k = 0; log.t[`${line.id}_${k}`]; k++) {
    const key = `${line.id}_${k}`, t = log.t[key], [n, b] = String(log.c[key]).split('|').map(Number);
    if (out.length && kstDay(out.at(-1).t.s * 1000) >= kstDay(t.s * 1000)) continue;
    if (log.god !== line.god && t.s < log.t.start.s + DAY) continue;
    const r = roll(log.uid, key, t);
    out.push({ t, r, n: clamp(n), b, ok: r <= clamp(n) });
  }
  return out;
}
/* 드러난 줄: 번호 → {uid, name, god, r, n} */
export function found(script, logs) {
  const map = new Map();
  for (const line of linesOf(script)) {
    for (const log of logs) {
      const hit = tries(log, line).find((x) => x.ok), old = map.get(line.id);
      if (hit && (!old || hit.t.s < old.t.s || (hit.t.s === old.t.s && hit.t.ns < old.t.ns))) map.set(line.id, { ...hit, uid: log.uid, name: log.name, god: log.god });
    }
  }
  return map;
}
/* 고른 것 하나의 결과 */
export function result(log, node) {
  const [, id, opts] = node, t = log.t[id];
  if (!t) return null;
  const [o, s, n, b] = String(log.c[id]).split('|').map(Number), opt = opts[o];
  if (!opt || !STATS[s]) return null;
  const r = roll(log.uid, id, t), need = clamp(n);
  return { o, opt, s, n: need, b, r, ok: r <= need };
}
/* 돌이 된 부원. 돌이 아니면 null, 풀렸으면 by 에 풀어 준 부원(시간이 지나 풀렸으면 이름이 빈 것) */
export function stoned(script, log, logs, now) {
  const at = script.find((x) => x[0] === 'stone'), node = at && script.find((x) => x[0] === 'pick' && x[1] === at[1]);
  const res = node && result(log, node);
  if (!res || res.ok) return null;
  const t = log.t[at[1]], s = t.s + THAW;
  const helped = logs.filter((l) => l.uid !== log.uid).flatMap((l) => Object.keys(l.t).filter((k) => k[0] === 's' && k !== 'start' && l.c[k] === log.uid && l.t[k].s >= t.s).map((k) => ({ uid: l.uid, name: l.name, s: l.t[k].s })))
    .filter((h) => h.s < s).sort((a, b) => a.s - b.s)[0];
  return { until: s, by: helped || (now / 1000 >= s ? { uid: '', name: '' } : null) };
}
/* 내 이야기를 지금 읽을 수 있는 데까지 편다. 고르지 않은 곳이나 닫힌 셔터에서 멈춘다 */
export function unfold(script, log, seen, now, logs = []) {
  const out = [];
  for (const x of script) {
    if (x[0] === 'gate') {
      if (seen.size < x[1] && now / 1000 < log.t.start.s + DAY) { out.push(x); return { nodes: out, end: false }; }
    } else if (x[0] === 'stone') {
      const st = stoned(script, log, logs, now);
      if (!st) continue;
      if (!st.by) { out.push(['stone', st.until]); return { nodes: out, end: false }; }
      out.push(['p', st.by.name ? `누가 거울을 내밀었다. 거울 속에 내 얼굴이 있었다. 손끝부터 따뜻해졌다. 거울을 든 사람은 ${st.by.name}, 우리 반이었다.` : '아주 긴 꿈을 꾸었다. 눈을 뜨니 손끝부터 따뜻해지고 있었다. 누가 내 어깨에 외투를 걸쳐 놓고 갔다.']);
    } else if (x[0] === 'more') {
      if (seen.size >= x[1]) out.push(...x[2]);
    } else if (x[0] === 'pick') {
      const res = result(log, x);
      out.push(['pick', x[1], x[2], res]);
      if (!res) return { nodes: out, end: false };
      out.push(...(res.ok ? res.opt.ok : res.opt.no));
    } else out.push(x);
  }
  return { nodes: out, end: true };
}
/* 체력, 기력, 정신력이 얼마나 남았나. upto 까지 읽은 것만 친다 */
export function body(max, log, nodes, script) {
  const now = max.slice(0, 3);
  for (const x of nodes) {
    if (x[0] !== 'pick' || !x[3]) continue;
    if (!x[3].ok) now[skill(x[3].opt.hurt[0])] -= x[3].opt.hurt[1];
  }
  for (const line of linesOf(script)) now[1] -= tries(log, line).filter((t) => t.b).length * COST;
  for (const x of script) if (x[0] === 'pick') { const r = result(log, x); if (r && r.b) now[1] -= COST; }
  now[1] -= Object.keys(log.t).filter((k) => /^s\d$/.test(k)).length * COST;
  return now.map((n) => Math.max(0, n));
}
/* 성공할 확률(100면체가 이 값 이하). now 는 남은 체력·기력·정신력 */
export function chance(value, now, { help = 0, half = false, boost = false }) {
  return clamp((half ? value / 2 : value) + help + (boost ? BOOST : 0) - (now[0] && now[2] ? 0 : TIRED));
}
