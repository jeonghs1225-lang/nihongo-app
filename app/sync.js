// 기기 간 연동: 같은 "연동 코드"를 넣은 기기끼리 학습 기록을 합쳐서 씀.
// 저장소는 Firebase Realtime Database(REST). 코드에서 계정 주소와 암호 열쇠를 만들고, 기록은 암호화해서 올림.
// 그래서 저장소에는 코드도, 알아볼 수 있는 내용도 남지 않음. API 키 같은 설정값은 올리지 않음.
// 저장 모양: accounts/<주소>/<앱> = { v: 번호, d: 암호문 }. 번호는 저장할 때마다 1씩 커짐.
// 두 기기가 동시에 올리면 저장소 규칙(firebase-rules.json)이 늦은 쪽을 거절 → 다시 받아 합친 뒤 올림

import { mergeDays, mergeRev, hashOf } from './days.js';

const DB = 'https://learn-nihongo-c5ff4-default-rtdb.asia-southeast1.firebasedatabase.app'; // Realtime Database 주소 (비밀이 아님. 읽고 쓰려면 연동 코드가 있어야 함). 비어 있으면 연동 기능이 꺼짐
const APP = 'nihongo';              // 같은 코드를 다른 앱에서도 쓸 수 있게 앱마다 따로 저장
const KEYS = ['progress', 'cards', 'stats', 'heard', 'saved', 'vocab', 'deleted', 'usage', 'tests', 'days', 'marks', 'wmarks', 'pmarks', 'gmarks', 'rev'];
export const CODE_MIN = 12;
export const SYNC_READY = !!DB;

let ctx = null;          // { store, save(fromSync), fix(data), onChanged(), onStatus() }. store.sync = { code, v, h, at }
let timer = null, running = null, again = false;
export const syncStatus = { error: '', offline: false };

export function initSync(c) { ctx = c; }
export const syncOn = () => !!(DB && ctx?.store.sync?.code);
export function scheduleSync() {
  if (!syncOn()) return;
  clearTimeout(timer); timer = setTimeout(syncNow, 15000);
}

export const pick = s => Object.fromEntries(KEYS.map(k => [k, s[k]]));
const max = (x, y) => Math.max(x || 0, y || 0);
// 순서만 다른 기록을 같은 것으로 보기 위한 비교용 글자
const canon = o => Array.isArray(o) ? `[${o.map(canon).sort().join()}]`
  : o && typeof o === 'object' ? `{${Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(o[k])).join()}}`
  : JSON.stringify(o) ?? 'null';

// ---------- 연동 코드 ----------
// 띄어쓰기·하이픈·대소문자는 달라도 같은 코드
export const normCode = s => String(s || '').normalize('NFKC').toUpperCase().replace(/[\s\-‐-―−]/g, '');
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 헷갈리는 0·O·1·I·L은 뺌
export function makeCode() {
  const n = crypto.getRandomValues(new Uint32Array(CODE_MIN));
  return [...n].map(x => LETTERS[x % LETTERS.length]).join('').replace(/(.{4})(?=.)/g, '$1-');
}
const bytes = s => new TextEncoder().encode(s);
let keys = null; // 코드로 만든 { code, id: 계정 주소, key: 암호 열쇠 }. 일부러 느리게 만들어서 코드를 마구 넣어 보기 어렵게 함
async function keysOf(code) {
  if (keys?.code === code) return keys;
  const raw = await crypto.subtle.importKey('raw', bytes(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes('sync-code v1'), iterations: 300000 }, raw, 384));
  const id = [...bits.slice(0, 16)].map(x => x.toString(16).padStart(2, '0')).join('');
  return keys = { code, id, key: await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}

// ---------- 암호화 (압축 → AES-GCM → 글자) ----------
export const pipe = async (data, stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
async function seal(text, key) {
  const zip = typeof CompressionStream === 'function', iv = crypto.getRandomValues(new Uint8Array(12));
  const data = zip ? await pipe(bytes(text), new CompressionStream('gzip')) : bytes(text);
  const enc = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  let s = '';
  for (const part of [iv, enc]) for (let i = 0; i < part.length; i += 8192) s += String.fromCharCode(...part.subarray(i, i + 8192));
  return (zip ? 'z' : 'p') + btoa(s);
}
async function unseal(d, key) {
  try {
    const all = Uint8Array.from(atob(d.slice(1)), c => c.charCodeAt(0));
    const data = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, key, all.slice(12)));
    return JSON.parse(new TextDecoder().decode(d[0] === 'z' ? await pipe(data, new DecompressionStream('gzip')) : data));
  } catch { throw new Error('저장된 기록을 읽지 못했어요. 브라우저를 최신 버전으로 업데이트해 주세요.'); }
}

async function call(path, opts = {}) {
  let r;
  try { r = await fetch(`${DB}/accounts/${path}.json`, { cache: 'no-store', ...opts }); }
  catch { throw Object.assign(new Error('인터넷에 연결되지 않았어요. 연결되면 자동으로 다시 해요.'), { offline: true }); }
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('저장소가 거절했어요. 저장소 규칙을 확인해 주세요.'), { denied: true });
  if (!r.ok) throw new Error(`저장소 오류 (${r.status}). 잠시 뒤에 다시 해 주세요.`);
  return r.json();
}

// 이 코드로 저장된 기록이 있는지 (오타로 새 계정이 생기지 않게 연결 전에 확인)
export async function hasAccount(code) {
  const { id } = await keysOf(normCode(code));
  return !!(await call(`${id}/${APP}/v`));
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
  // 어려운 과 표시와 단어의 ○△✕, 헷갈리는 쌍과 레벨 종합의 결과는 나중에 누른 쪽. 누른 때가 같으면 다음에 볼 날이 있는 쪽, 그중 이른 쪽 (두 기기가 서로 되돌리지 않게)
  const keep = (p, m) => p && (p[1] > m[1] || (p[1] === m[1] && (p.length > m.length || (p.length === m.length && p[3] < m[3]))));
  for (const key of ['marks', 'wmarks', 'pmarks', 'gmarks']) {
    o[key] = { ...b[key] };
    for (const [k, m] of Object.entries(a[key] || {})) if (!keep(o[key][k], m)) o[key][k] = m;
  }
  o.days = mergeDays(a.days, b.days);
  o.rev = mergeRev(a.rev, b.rev);
  o.usage = { ...b.usage };
  for (const [k, u] of Object.entries(a.usage || {})) {
    const w = o.usage[k];
    o.usage[k] = w ? { calls: max(u.calls, w.calls), input: max(u.input, w.input), output: max(u.output, w.output), cost: max(u.cost, w.cost) } : u;
  }
  return o;
}

// 지금 연동. 이미 하는 중이면 그 결과를 기다리고, 그 사이 바뀐 것은 조금 뒤에 다시 올림
export function syncNow() {
  if (!syncOn()) return Promise.resolve(false);
  if (running) { again = true; return running; }
  clearTimeout(timer);
  running = run(ctx.store.sync).then(() => { syncStatus.error = ''; syncStatus.offline = false; return true; }, e => {
    syncStatus.error = e.message; syncStatus.offline = !!e.offline; return false;
  }).finally(() => { running = null; ctx.onStatus?.(); if (again) { again = false; scheduleSync(); } });
  return running;
}
async function run(st) {
  const { id, key } = await keysOf(normCode(st.code)), path = `${id}/${APP}`;
  for (let refused = -1; ; ) {
    let v = (await call(path + '/v')) || 0, remote = null;
    if (v && v !== st.v) { const got = await call(path); v = got.v; remote = await unseal(got.d, key); }
    if (ctx.store.sync !== st) return; // 그 사이 연결을 끊음
    // 여기부터 기록을 바꿔 넣을 때까지는 멈추지 않음 (그 사이에 푼 문제가 사라지지 않게)
    const before = canon(pick(ctx.store)), merged = remote ? merge(pick(ctx.store), remote) : pick(ctx.store);
    if (ctx.fix) ctx.fix(merged);
    Object.assign(ctx.store, merged);
    const now = canon(merged), h = hashOf(now), text = JSON.stringify(merged);
    ctx.save(true);
    if (now !== before) ctx.onChanged();
    if (remote ? now !== canon(remote) : !v || v !== st.v || h !== st.h) {
      const body = JSON.stringify({ v: v + 1, d: await seal(text, key) });
      try { await call(path, { method: 'PUT', body, keepalive: body.length < 60000 }); } // keepalive: 화면을 닫아도 끝까지 보냄
      catch (e) {
        if (!e.denied || refused === v) throw e;
        refused = v; continue; // 다른 기기가 먼저 올림 → 다시 받아서 합침. 번호가 그대로인데 또 거절되면 규칙 문제
      }
      v++;
    }
    if (ctx.store.sync !== st) return;
    st.v = v; st.h = h; st.at = Date.now(); ctx.save(true);
    return;
  }
}
