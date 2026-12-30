// 단어 외우기 표시와 다음에 볼 날. N5·N4 단어장, 단어 수업, 내 단어장이 함께 씀
// store.wmarks = { 단어: [표시, 누른 때, 단계, 다음에 볼 날, ✕ 횟수, 쉬는 중, 새로 고른 날] }
//   표시: o 외웠어요 · t 애매해요 · x 몰라요 · '' 없음 (지운 것도 다른 기기에 전해지게 남김)
//   단계: INTERVALS의 자리. 5부터 "외운 말", 6은 30일 뒤 확인까지 끝난 말 (다음에 볼 날 0)
import { hashOf } from './days.js';

export const INTERVALS = [0, 1, 3, 7, 14, 30]; // 일
const KNOWN = 5, DONE = 6;
const HARD = 3;    // ✕를 이만큼 누르면 "자꾸 틀리는 말"
const REST = 14;   // 쉬게 하는 날 수
const SPREAD = 30; // 예전 ○를 나눠서 확인하는 날 수
const HARD_A_DAY = 10; // 예전 △·✕를 하루에 넣는 수
// 그날 0시. 날짜로 세어야 어제 밤에 외운 단어가 오늘 아침에 나옴
export const dayStart = (n = 0, now = Date.now()) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime(); };

export const isNew = e => !e || (!e[0] && !e[3]);
export const isKnown = e => e?.[2] >= KNOWN;
export const isLearning = e => !!e?.[3] && !isKnown(e);
export const isDue = (e, now = Date.now()) => e?.[3] > 0 && e[3] <= now;
export const isHard = e => (e?.[4] || 0) >= HARD;
export const isResting = e => !!e?.[5];

// ○△✕를 누른 뒤의 기록. e는 그날 처음 누르기 전의 기록 (같은 날 고쳐 눌러도 단계가 두 번 바뀌지 않게)
export function nextMark(e, mk, now = Date.now()) {
  const [, , box = 0, due = 0, miss = 0, , born = 0] = e || [];
  if (!mk) return ['', now];
  if (mk === 'x') return ['x', now, 0, dayStart(1, now), miss + 1, 0, born];
  if (mk === 't') return ['t', now, Math.min(box, KNOWN - 1), dayStart(1, now), miss, 0, born];
  if (box === DONE || due > now) return ['o', now, box, due, miss, 0, born]; // 볼 날이 되기 전에 누른 ○는 날짜를 바꾸지 않음
  const b = box + 1;
  return ['o', now, b, b === DONE ? 0 : dayStart(INTERVALS[b], now), b >= KNOWN - 1 ? 0 : miss, 0, born];
}
// "외울게요": 오늘 카드에 넣음. "이미 알아요": 30일 뒤에 한 번만 확인
export const pickMark = (now = Date.now()) => ['', now, 0, dayStart(0, now), 0, 0, dayStart(0, now)];
export const knowMark = (now = Date.now()) => ['o', now, KNOWN, dayStart(INTERVALS[KNOWN], now), 0, 0, 0];
export const restMark = (e, on, now = Date.now()) => [e[0], now, e[2], dayStart(on ? REST : 0, now), e[4], on ? 1 : 0, e[6]];

// 32차까지의 기록에 날짜를 붙임. 여러 번 불러도, 어느 기기에서 불러도 같은 결과. 누른 때는 바꾸지 않음
// keyOf 단어장 항목 → 단어, lessons 단어 수업, order 단어 → 순서
export function fixMarks(d, { keyOf, lessons, order, now = Date.now() }) {
  const W = d.wmarks ??= {};
  for (const x of d.vocab || []) if (x.mk) { // 내 단어장에 따로 있던 표시: 나중에 누른 쪽
    const k = keyOf(x), at = x.mkAt || x.at || 0;
    if (!W[k] || W[k][1] < at) W[k] = [x.mk, at];
  }
  const cards = new Map((d.cards || []).filter(c => /-w\d+$/.test(c.id)).map(c => [c.jp, c])); // 31차의 단어 복습 카드
  for (const l of lessons) if (d.progress?.[l.id]?.done) for (const [w] of l.words) if (!W[w]) {
    const at = d.progress[l.id].at || 0, c = cards.get(w);
    W[w] = ['', at, c?.box || 0, c?.due || dayStart(1, at), 0, 0, 0];
  }
  const old = Object.entries(W).filter(([, e]) => e[0] && e.length < 4);
  const hard = old.filter(([w, e]) => e[0] !== 'o' && !cards.has(w)).map(([w]) => w).sort((a, b) => order(a) - order(b) || (a < b ? -1 : 1));
  const at = new Map(hard.map((w, i) => [w, Math.floor(i / HARD_A_DAY)]));
  for (const [w, e] of old) {
    const c = cards.get(w), miss = e[0] === 'x' ? 1 : 0;
    W[w] = c ? [e[0], e[1], c.box, c.due, miss, 0, 0]
      : e[0] === 'o' ? [e[0], e[1], KNOWN, dayStart(1 + parseInt(hashOf(w), 36) % SPREAD, now), 0, 0, 0]
      : [e[0], e[1], 0, dayStart(at.get(w), now), miss, 0, 0];
  }
}
