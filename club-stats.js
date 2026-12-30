/* 능력치 규칙 — 화면도 저장소도 모른다. 이야기의 주사위 판정도 여기 숫자를 쓴다.
   찍은 만큼(v)만 저장하고, 타고난 만큼(BASE)은 후손에서 나온다. */
export const GROUPS = ['힘', '기교', '지혜', '마음'];

/* 셋씩 한 묶음. 신 하나가 능력치 하나를 타고난다. */
export const STATS = [
  { name: '담력', god: '제우스', about: '겁나는 일에 먼저 나선다' },
  { name: '체력', god: '포세이돈', about: '오래 버티고 멀리 헤엄친다' },
  { name: '완력', god: '아레스', about: '밀고 들고 부순다' },
  { name: '손재주', god: '헤파이스토스', about: '고치고 만들고 연다' },
  { name: '민첩', god: '헤르메스', about: '빨리 달리고 몰래 지나간다' },
  { name: '관찰', god: '아르테미스', about: '흔적과 숨은 것을 찾는다' },
  { name: '논리', god: '아테나', about: '앞뒤를 맞추고 약점을 짚는다' },
  { name: '직감', god: '아폴론', about: '일어날 일을 미리 느낀다' },
  { name: '지식', god: '데메테르', about: '풀, 약, 옛이야기를 안다' },
  { name: '의지', god: '헤라', about: '흔들리지 않고 약속을 지킨다' },
  { name: '말솜씨', god: '아프로디테', about: '마음을 움직이고 달랜다' },
  { name: '연기', god: '디오니소스', about: '속이고 흉내 내고 둘러댄다' }
];
export const BORN = 3, MAX = 6;
const COST = [0, 1, 1, 1, 2, 2, 3];   /* 그 숫자가 되는 데 드는 포인트 */

export const base = (god) => STATS.map((s) => s.god === god ? BORN : 0);
export const next = (level) => level < MAX ? COST[level + 1] : 0;
export function spent(god, v) {
  let n = 0;
  base(god).forEach((b, i) => { for (let l = b + 1; l <= b + v[i]; l++) n += COST[l]; });
  return n;
}
/* 저장된 것이 지금 후손과 포인트에 맞지 않으면 처음부터 다시 나눈다 */
export function valid(god, saved, points) {
  if (!saved || saved.god !== god) return null;
  const v = String(saved.v).split(',').map(Number), b = base(god);
  if (v.length !== STATS.length || !v.every((n, i) => Number.isInteger(n) && n >= 0 && b[i] + n <= MAX)) return null;
  return spent(god, v) <= points ? v : null;
}
/* 주사위 두 개 + 능력치가 난이도 이상일 확률(%) */
export function chance(level, need = 10) {
  let n = 0;
  for (let a = 1; a < 7; a++) for (let b = 1; b < 7; b++) if (a + b + level >= need) n++;
  return Math.round(n / 36 * 100);
}
