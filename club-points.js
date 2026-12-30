/* 잡귀 퇴치에서 받은 포인트. 저장해 두지 않고 내가 있던 방의 기록에서 다시 센다. */
import {
  collection, doc, getDoc, getDocsFromServer, query, where
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { DAYS } from './camp-engine.js';
import { pointsByDay } from './ghost-engine.js';

export const roomOf = (id, d) => ({ id, s: d.s.seconds, ns: d.s.nanoseconds, n: d.uids.length, epi: d.epi, m: d.m });

/* 날짜(한국) → 그날 받은 포인트 */
export async function ghostDays(db, uid) {
  const [now, q] = await Promise.all([
    getDoc(doc(db, 'club_camp', 'now')),
    getDocsFromServer(query(collection(db, 'club_ghost'), where('uids', 'array-contains', uid)))]);
  const rooms = q.docs.filter((d) => d.data().st === 'play').map((d) => roomOf(d.id, d.data()));
  return pointsByDay(rooms, now.exists() ? { s: now.data().at.seconds } : null, DAYS);
}
