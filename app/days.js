// 날짜별 공부 기록: 그날 들은 예문과 말한 문장. store.days = { '2026-12-26': { 과 id: { 문장 해시: [말한 횟수, OK 횟수] } } }
// 단어 카드로 공부한 단어는 'W-과 id' 아래에, "오늘의 단어"는 'W-list' 아래에 단어 해시로 적음
// 듣기만 한 예문은 [0, 0]. 문장 대신 짧은 해시로 적어 두고, 화면에 보일 때 그 과의 문장에서 찾음 (기록이 커지지 않게)
const p2 = n => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const dateOf = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
export const dayLabel = key => { const d = dateOf(key); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`; };
export function hashOf(jp) {
  let h = 0x811c9dc5;
  for (const c of jp) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

// grade가 없으면 들은 것. 새로 적은 것이 있으면 true
export function logDay(days, lid, jp, grade = '') {
  const m = (days[dayKey()] ??= {})[lid] ??= {}, k = hashOf(jp), had = k in m;
  const e = m[k] ??= [0, 0];
  if (!grade) return !had;
  e[0]++; if (grade === 'ok') e[1]++;
  return true;
}
export const isWordDay = lid => lid.startsWith('W-');
// total 공부한 문장(겹치지 않게), said 말한 문장, clean 틀린 적 없는 문장, wrong 틀린 적 있는 문장, words 공부한 단어
export function dayStat(day = {}) {
  const all = Object.entries(day).flatMap(([lid, m]) => isWordDay(lid) ? [] : Object.values(m)), said = all.filter(e => e[0]);
  const clean = said.filter(e => e[0] === e[1]).length;
  const words = Object.entries(day).reduce((n, [lid, m]) => n + (isWordDay(lid) ? Object.keys(m).length : 0), 0);
  return { total: all.length, words, said: said.length, clean, wrong: said.length - clean, heard: all.length - said.length, hard: said.length >= 5 && clean / said.length < 0.7 };
}
export function streakOf(days) {
  const d = new Date(); let n = 0;
  if (!days[dayKey(d)]) d.setDate(d.getDate() - 1); // 오늘 아직 안 했어도 어제까지 이어진 것은 유지
  while (days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
// 두 기기의 기록 합치기: 문장마다 더 많이 한 쪽
export function mergeDays(a = {}, b = {}) {
  const o = {};
  for (const src of [b, a]) for (const [k, day] of Object.entries(src)) for (const [lid, m] of Object.entries(day)) {
    const t = (o[k] ??= {})[lid] ??= {};
    for (const [h, [n, ok]] of Object.entries(m)) { const c = t[h] || [0, 0]; t[h] = [Math.max(c[0], n), Math.max(c[1], ok)]; }
  }
  return o;
}

// 날짜별 복습의 진행: rev[날짜][문제] = [마지막으로 복습한 때, 맞혔으면 1, 그때까지 그날 틀린 횟수]. '*all' · '*wrong'은 "처음부터 다시"를 누른 때
// 두 기기의 기록은 문제마다 나중 것. 마지막으로 복습한 지 30일이 지난 날은 지움 (기록이 계속 쌓이지 않게)
export function mergeRev(a, b) {
  const o = {}, old = Date.now() - 30 * 86400000;
  for (const src of [b, a]) for (const [day, m] of Object.entries(src || {})) {
    const t = o[day] ??= {};
    for (const [k, e] of Object.entries(m)) if (!(t[k]?.[0] >= e[0])) t[k] = e;
  }
  for (const [day, m] of Object.entries(o)) if (!Object.values(m).some(e => e[0] > old)) delete o[day];
  return o;
}
