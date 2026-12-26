// 기기 간 동기화: 사용자의 GitHub 비공개 gist 하나에 학습 기록을 저장하고, 기기마다 합쳐서 씀.
// 서버가 없는 앱이라 GitHub 토큰(gist 권한만)을 기기마다 한 번 입력. API 키 같은 설정값은 동기화하지 않음.

import { mergeDays } from './days.js';

const API = 'https://api.github.com';
const FILE = 'nihongo-data.json';
const KEYS = ['progress', 'cards', 'stats', 'heard', 'saved', 'vocab', 'deleted', 'usage', 'tests', 'days', 'marks'];

let ctx = null;          // { store, save(fromSync), token(), fix(data), onChanged() }
let timer = null, busy = false;
export const syncStatus = { last: 0, error: '' };

export function initSync(c) { ctx = c; }
export function scheduleSync() {
  if (!ctx || !ctx.token()) return;
  clearTimeout(timer); timer = setTimeout(syncNow, 15000);
}

const pick = s => Object.fromEntries(KEYS.map(k => [k, s[k]]));
const max = (x, y) => Math.max(x || 0, y || 0);

async function gh(path, opts = {}) {
  const r = await fetch(API + path, {
    ...opts,
    headers: { Authorization: 'Bearer ' + ctx.token(), Accept: 'application/vnd.github+json', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (r.status === 401) throw new Error('토큰이 올바르지 않아요 (401). 설정에서 다시 확인해 주세요.');
  if (!r.ok) { const e = new Error('GitHub 오류 ' + r.status); e.status = r.status; throw e; }
  return r.json();
}

async function findGist() {
  if (ctx.store.syncGistId) return ctx.store.syncGistId;
  for (let page = 1; page <= 3; page++) {
    const list = await gh(`/gists?per_page=100&page=${page}`);
    const g = list.find(x => x.files && x.files[FILE]);
    if (g) return g.id;
    if (list.length < 100) break;
  }
  return null;
}

// 두 기기의 기록 합치기: 진도·정답 기록은 더 많이 한 쪽, 목록은 합집합(삭제 기록 반영)
export function merge(a, b) {
  const o = {};
  o.progress = { ...b.progress };
  for (const [k, v] of Object.entries(a.progress || {})) {
    const w = o.progress[k];
    o.progress[k] = w ? { done: v.done || w.done, at: Math.min(v.at || Infinity, w.at || Infinity) } : v;
  }
  o.stats = {};
  for (const src of [b.stats || {}, a.stats || {}]) for (const [lid, m] of Object.entries(src)) {
    const t = o.stats[lid] ??= {};
    for (const [jp, s] of Object.entries(m)) { const c = t[jp]; t[jp] = c ? { n: max(c.n, s.n), ok: max(c.ok, s.ok) } : { ...s }; }
  }
  o.heard = {};
  for (const src of [b.heard || {}, a.heard || {}]) for (const [lid, arr] of Object.entries(src)) o.heard[lid] = [...new Set([...(o.heard[lid] || []), ...arr])];
  const cards = new Map();
  for (const c of [...(b.cards || []), ...(a.cards || [])]) {
    const p = cards.get(c.id);
    if (!p || (c.at || 0) > (p.at || 0) || ((c.at || 0) === (p.at || 0) && c.due > p.due)) cards.set(c.id, c);
  }
  o.cards = [...cards.values()];
  o.deleted = { ...b.deleted };
  for (const [k, t] of Object.entries(a.deleted || {})) o.deleted[k] = max(o.deleted[k], t);
  const list = (pa, pb, keyOf, prefix) => {
    const m = new Map();
    for (const x of [...(pb || []), ...(pa || [])]) {
      const k = keyOf(x), p = m.get(k);
      if (!p) m.set(k, x);
      else m.set(k, { ...p, ...x, at: Math.min(p.at, x.at), ...((p.memoAt || 0) > (x.memoAt || 0) ? { memo: p.memo, memoAt: p.memoAt } : {}),
        ...((p.mkAt || 0) > (x.mkAt || 0) ? { mk: p.mk, mkAt: p.mkAt } : {}) }); // 메모와 ○△✕ 표시는 나중에 바꾼 쪽
      // 단어장: 과별 예문 목록은 합집합
      if (p && (p.srcs || x.srcs)) { const s = new Map(); [...(p.srcs || []), ...(x.srcs || [])].forEach(e => s.set(e.lid, e)); m.get(k).srcs = [...s.values()]; }
    }
    return [...m.values()].filter(x => !(o.deleted[prefix + keyOf(x)] > (x.at || 0))).sort((x, y) => (y.at || 0) - (x.at || 0));
  };
  o.saved = list(a.saved, b.saved, x => x.jp, 's:');
  o.vocab = list(a.vocab, b.vocab, x => x.w, 'v:');
  o.tests = { ...b.tests }; // 과 테스트 점수는 최근 것
  for (const [k, t] of Object.entries(a.tests || {})) if (!(o.tests[k]?.at > t.at)) o.tests[k] = t;
  o.marks = { ...b.marks }; // 어려운 과 표시는 나중에 누른 쪽
  for (const [k, m] of Object.entries(a.marks || {})) if (!(o.marks[k]?.[1] > m[1])) o.marks[k] = m;
  o.days = mergeDays(a.days, b.days);
  o.usage = { ...b.usage };
  for (const [k, u] of Object.entries(a.usage || {})) {
    const w = o.usage[k];
    o.usage[k] = w ? { calls: max(u.calls, w.calls), input: max(u.input, w.input), output: max(u.output, w.output), cost: max(u.cost, w.cost) } : u;
  }
  return o;
}

export async function syncNow({ retried = false } = {}) {
  if (!ctx || !ctx.token() || busy) return false;
  busy = true;
  try {
    let id = await findGist();
    let remote = null;
    if (id) {
      const g = await gh('/gists/' + id);
      const f = g.files[FILE];
      if (f) remote = JSON.parse(f.truncated ? await (await fetch(f.raw_url)).text() : f.content);
    }
    const before = JSON.stringify(pick(ctx.store));
    const merged = remote ? merge(pick(ctx.store), remote) : pick(ctx.store);
    if (ctx.fix) ctx.fix(merged);
    Object.assign(ctx.store, merged);
    const content = JSON.stringify({ ...merged, savedAt: Date.now() });
    if (id) await gh('/gists/' + id, { method: 'PATCH', body: JSON.stringify({ files: { [FILE]: { content } } }) });
    else id = (await gh('/gists', { method: 'POST', body: JSON.stringify({ description: 'nihongo-app 학습 기록 (자동 동기화)', public: false, files: { [FILE]: { content } } }) })).id;
    ctx.store.syncGistId = id;
    ctx.save(true);
    syncStatus.last = Date.now(); syncStatus.error = '';
    if (JSON.stringify(merged) !== before) ctx.onChanged();
    return true;
  } catch (e) {
    if (e.status === 404 && ctx.store.syncGistId && !retried) { ctx.store.syncGistId = null; busy = false; return syncNow({ retried: true }); }
    syncStatus.error = e.message;
    return false;
  } finally { busy = false; }
}
