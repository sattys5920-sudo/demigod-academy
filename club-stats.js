/* 능력치 규칙 — 화면도 저장소도 모른다. 이야기의 판정(100면체 주사위가 값 이하면 성공)도 여기 숫자를 쓴다.
   저장하는 것은 몇 번 올렸는지(v)뿐이고, 타고난 만큼은 후손에서 나온다.
   번호: 0~2 줄어드는 것, 3~6 바탕, 7~30 서브(바탕마다 여섯, 신마다 둘). */
export const GODS = ['제우스', '포세이돈', '아레스', '헤파이스토스', '헤르메스', '아르테미스',
  '아테나', '아폴론', '데메테르', '헤라', '아프로디테', '디오니소스'];
const ALL = '10 올리면 서브 여섯 개가 5씩 오른다';
export const STATS = [
  ['체력', '다치면 줄어든다'], ['기력', '신의 힘을 쓸 때 든다'], ['정신력', '무서운 것을 보면 줄어든다'],
  ['근력', ALL], ['민첩', ALL], ['지능', ALL], ['매력', ALL],
  ['위협', '겁을 줘서 물러나게 한다'], ['운동', '달리고 뛰고 기어오른다'],
  ['수영', '물속에서 움직인다'], ['버티기', '아픔과 추위를 견딘다'],
  ['격투', '맨손으로 싸운다'], ['투척', '던져서 맞힌다'],
  ['손재주', '작고 섬세한 일을 한다'], ['기계 수리', '고장 난 것을 고친다'],
  ['은신', '들키지 않고 지나간다'], ['자물쇠', '잠긴 것을 연다'],
  ['사격', '멀리서 쏘아 맞힌다'], ['추적', '발자국을 따라간다'],
  ['전략', '약점과 순서를 짚는다'], ['자료 조사', '책과 기록에서 찾아낸다'],
  ['의학', '다친 사람을 치료한다'], ['신화학', '신과 괴물을 알아본다'],
  ['식물학', '풀과 나무를 읽는다'], ['관찰', '숨은 것을 알아챈다'],
  ['심리학', '숨긴 마음을 읽는다'], ['지휘', '여럿을 움직이게 한다'],
  ['설득', '말로 마음을 돌린다'], ['매혹', '호감을 산다'],
  ['연기', '다른 사람인 척한다'], ['거짓말', '들키지 않게 둘러댄다']
].map(([name, about]) => ({ name, about }));

export const N = STATS.length, START = 10;
export const isBase = (i) => i > 2 && i < 7;
export const isSub = (i) => i > 6;
export const baseOf = (i) => 3 + Math.floor((i - 7) / 6);
export const subs = (b) => [0, 1, 2, 3, 4, 5].map((n) => 7 + (b - 3) * 6 + n);
export const step = (i) => isBase(i) ? 10 : 5;
const top = (i) => isSub(i) ? 50 : 100;   /* 서브는 바탕의 절반에 익힌 만큼(최고 50)을 더한다 */

export function born(god) {
  const k = GODS.indexOf(god);
  return STATS.map((_, i) => i < 3 ? 50 : isBase(i) ? (i === 3 + Math.floor(k / 3) ? 50 : 40) : Math.floor((i - 7) / 2) === k ? 30 : 0);
}
/* 이만큼일 때 한 번 더 올리는 값. 0 이면 끝까지 올린 것이다. */
function price(i, own) {
  if (own >= top(i)) return 0;
  if (!isSub(i)) return isBase(i) ? 3 : 1;
  return own < 30 ? 1 : own < 40 ? 2 : 3;
}
export const next = (god, v, i) => price(i, born(god)[i] + v[i] * step(i));
export function spent(god, v) {
  let n = 0;
  born(god).forEach((b, i) => { for (let k = 0; k < v[i]; k++) n += price(i, b + k * step(i)); });
  return n;
}
/* 화면에 보이고 판정에 쓰는 0~100 */
export function values(god, v) {
  const own = born(god).map((b, i) => b + v[i] * step(i));
  return own.map((x, i) => isSub(i) ? x + own[baseOf(i)] / 2 : x);
}
/* 저장된 것이 지금 후손과 포인트에 맞지 않으면 처음부터 다시 나눈다 */
export function valid(god, saved, points) {
  if (!saved || saved.god !== god) return null;
  const v = String(saved.v).split(',').map(Number), b = born(god);
  if (v.length !== N || !v.every((n, i) => Number.isInteger(n) && n >= 0 && b[i] + n * step(i) <= top(i))) return null;
  return spent(god, v) <= points ? v : null;
}
