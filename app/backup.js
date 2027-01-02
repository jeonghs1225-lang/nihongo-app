// 매일 자동 저장(백업)과 복구.
// ① 브라우저 안(IndexedDB)에 하루 한 벌: 최근 30일 + 달마다 첫 기록 24개월치
// ② 노트북 폴더(Chrome·Edge): 한 번 정해 두면 날마다 파일 하나(nihongo-2026-12-27.json.gz). 브라우저 기록을 지워도 남음
// 하루 안에서는 마지막 상태로 덮어씀. 단, 기록이 갑자기 크게 줄었으면 덮어쓰지 않음 (사라진 뒤의 상태가 저장되지 않게)
// API 키와 연동 코드는 넣지 않음
import { dayKey, hashOf } from './days.js';
import { pick, merge, pipe } from './sync.js';

const EXTRA = ['lastStep', 'drillPage', 'rpDone', 'calls', 'rpCalls']; // 연동은 안 하지만 복구할 때는 필요한 것
const KEEP_DAYS = 30, KEEP_MONTHS = 24;
export const canFolder = () => typeof window.showDirectoryPicker === 'function';
export const backupStatus = { last: 0, error: '', folder: '', folderAt: 0, folderError: '', ask: false }; // ask: 폴더에 쓰려면 사용자가 한 번 눌러야 함

// ---------- 브라우저 안 저장소 ----------
const wait = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let opened = null;
const db = () => opened ??= (() => {
  const r = indexedDB.open('nihongo-backup', 1);
  r.onupgradeneeded = () => ['info', 'data', 'meta'].forEach(n => r.result.createObjectStore(n));
  return wait(r).catch(e => { opened = null; throw e; });
})();
const read = async (name, key) => wait((await db()).transaction(name).objectStore(name).get(key));
async function write(names, fn) {
  const t = (await db()).transaction(names, 'readwrite');
  fn(n => t.objectStore(n));
  return new Promise((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });
}

// ---------- 하루치 ----------
export const countOf = d => ({
  done: Object.values(d.progress || {}).filter(p => p.done).length,
  said: Object.values(d.stats || {}).reduce((a, m) => a + Object.keys(m).length, 0),
  heard: Object.values(d.heard || {}).reduce((a, x) => a + x.length, 0),
  words: (d.vocab || []).length, saved: (d.saved || []).length,
  marks: Object.values(d.wmarks || {}).filter(m => m[0]).length, // N5·N4 단어장에 표시한 단어
});
const total = n => n.said + n.heard + n.words + n.saved + (n.marks || 0);
const snapshot = store => ({ app: 'nihongo', at: Date.now(), data: pick(store), extra: Object.fromEntries(EXTRA.map(k => [k, store[k]])) });
const pack = async text => typeof CompressionStream === 'function' ? pipe(new TextEncoder().encode(text), new CompressionStream('gzip')) : new TextEncoder().encode(text);
const unpack = async b => new TextDecoder().decode(b[0] === 0x1f && b[1] === 0x8b ? await pipe(b, new DecompressionStream('gzip')) : b);

let queue = Promise.resolve(), timer = null, target = null, onStatus = () => {};
export function initBackup(store, cb) { target = store; onStatus = cb; navigator.storage?.persist?.().catch(() => {}); } // persist: 브라우저가 공간이 모자랄 때 마음대로 지우지 않게
export function scheduleBackup() { if (!timer) timer = setTimeout(backupNow, 20000); }
// 지금 상태를 오늘 기록으로 저장. 내용은 부르는 순간의 것으로 정해지고, 저장은 차례대로
export function backupNow() {
  clearTimeout(timer); timer = null;
  if (!target) return Promise.resolve();
  const { at, ...rest } = snapshot(target), n = countOf(rest.data);
  if (!total(n)) return Promise.resolve(); // 아직 공부한 것이 없음
  const h = hashOf(JSON.stringify(rest)), text = JSON.stringify({ ...rest, at }), day = dayKey();
  return queue = queue.then(() => run(day, at, n, h, text)).then(() => { backupStatus.error = ''; }, e => { backupStatus.error = e?.message || '저장하지 못했어요'; }).then(() => onStatus());
}
async function run(day, at, n, h, text) {
  const old = await read('info', day);
  if (old && total(n) < total(old.n) * 0.9) return;
  let bytes = null;
  if (old?.h !== h) {
    bytes = await pack(text);
    await write(['info', 'data'], s => { s('info').put({ day, at, n, h, size: bytes.length }, day); s('data').put(bytes, day); });
    await prune();
  }
  backupStatus.last = at;
  await toFolder(day, n, h, bytes, text);
}
async function prune() {
  const days = (await wait((await db()).transaction('info').objectStore('info').getAllKeys())).sort().reverse();
  const recent = days.slice(0, KEEP_DAYS), first = new Map();
  for (const d of days) first.set(d.slice(0, 7), d); // 거꾸로 도니까 마지막에 남는 것이 그 달의 첫 기록
  const keep = new Set([...recent, ...[...first.values()].slice(0, KEEP_MONTHS)]), drop = days.filter(d => !keep.has(d));
  if (drop.length) await write(['info', 'data'], s => drop.forEach(d => { s('info').delete(d); s('data').delete(d); }));
}
export const listBackups = async () => (await wait((await db()).transaction('info').objectStore('info').getAll())).sort((a, b) => a.day < b.day ? 1 : -1);
export const loadBackup = async day => parse(await read('data', day));

// ---------- 노트북 폴더 ----------
const FILE = day => `nihongo-${day}.json.gz`;
async function toFolder(day, n, h, bytes, text) {
  const dir = await read('meta', 'dir');
  backupStatus.folder = dir?.name || ''; backupStatus.ask = false; backupStatus.folderError = '';
  if (!dir) return;
  const done = await read('meta', 'dirDone');
  backupStatus.folderAt = done?.at || 0;
  if (done?.day === day && done.h === h) return;
  if (dir.queryPermission && await dir.queryPermission({ mode: 'readwrite' }) !== 'granted') { backupStatus.ask = true; return; }
  let name = done?.day === day && done.name || FILE(day);
  if (done?.day !== day) { // 오늘 처음 쓸 때: 이미 있는 오늘 파일에 기록이 더 많으면 (브라우저 기록을 지운 뒤 등) 덮어쓰지 않고 새 이름으로
    try {
      const prev = await readBackupFile(await (await dir.getFileHandle(name)).getFile());
      if (total(n) < total(countOf(prev.data)) * 0.9) name = `nihongo-${day}-${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.json.gz`;
    } catch { /* 파일이 없거나 깨짐 → 그냥 씀 */ }
  }
  try {
    const f = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await f.write(bytes || await pack(text)); await f.close();
    const at = Date.now();
    await write(['meta'], s => s('meta').put({ day, h, at, name }, 'dirDone'));
    backupStatus.folderAt = at;
  } catch (e) { backupStatus.folderError = e?.name === 'NotFoundError' ? '백업 폴더를 찾을 수 없어요. 폴더를 다시 정해 주세요.' : '백업 폴더에 저장하지 못했어요. 폴더를 다시 정해 주세요.'; }
}
export async function chooseFolder() {
  const dir = await window.showDirectoryPicker({ id: 'nihongo-backup', mode: 'readwrite', startIn: 'documents' });
  await write(['meta'], s => { s('meta').put(dir, 'dir'); s('meta').delete('dirDone'); });
  return backupNow();
}
// 브라우저를 새로 열면 폴더에 다시 써도 되는지 물어볼 수 있음 (버튼을 누른 순간에만 물을 수 있어서 따로 둠)
export async function allowFolder() {
  const dir = await read('meta', 'dir');
  if (dir?.requestPermission && await dir.requestPermission({ mode: 'readwrite' }) !== 'granted') return;
  return backupNow();
}
export async function forgetFolder() {
  await write(['meta'], s => { s('meta').delete('dir'); s('meta').delete('dirDone'); });
  Object.assign(backupStatus, { folder: '', folderAt: 0, folderError: '', ask: false });
}

// ---------- 파일 ----------
export async function backupFile() {
  const zip = typeof CompressionStream === 'function', b = await pack(JSON.stringify(snapshot(target)));
  return new File([b], `nihongo-${dayKey()}.json${zip ? '.gz' : ''}`, { type: zip ? 'application/gzip' : 'application/json' });
}
const TYPES = { progress: 'o', cards: 'a', stats: 'o', heard: 'o', saved: 'a', vocab: 'a', deleted: 'o', usage: 'o', tests: 'o', days: 'o', marks: 'o', wmarks: 'o', pmarks: 'o', gmarks: 'o', rev: 'o', lastStep: 'o', drillPage: 'o', rpDone: 'o', calls: 'a', rpCalls: 'o' };
async function parse(bytes) {
  let s;
  try { s = JSON.parse(await unpack(bytes)); } catch { throw new Error('백업 파일이 아니거나 파일이 깨졌어요.'); }
  if (s?.app !== 'nihongo' || !s.data) throw new Error('이 앱의 백업 파일이 아니에요.');
  for (const [k, v] of Object.entries({ ...s.data, ...s.extra })) {
    if (v !== undefined && TYPES[k] && (!v || typeof v !== 'object' || Array.isArray(v) !== (TYPES[k] === 'a'))) throw new Error('백업 파일의 내용이 올바르지 않아요.');
  }
  return s;
}
export const readBackupFile = async file => parse(new Uint8Array(await file.arrayBuffer()));

// ---------- 복구 ----------
// 지금 기록과 합침: 지금 있는 것은 줄어들지 않고, 없어진 것만 돌아옴.
// 그 뒤에 지운 단어·문장도 되살림. 다른 기기의 "지움" 기록에 다시 지워지지 않게 추가한 때를 지금으로 바꿈
export function restore(store, snap) {
  const now = Date.now(), old = snap.data, gone = { ...old.deleted, ...store.deleted };
  const revive = (list, key) => (list || []).map(x => gone[key(x)] > (x.at || 0) ? { ...x, at: now } : x);
  const merged = merge(pick(store), { ...old, vocab: revive(old.vocab, x => 'v:' + x.w), saved: revive(old.saved, x => 's:' + x.jp) });
  Object.assign(store, merged);
  const ex = snap.extra || {};
  for (const k of ['lastStep', 'drillPage', 'rpDone', 'rpCalls']) store[k] = { ...ex[k], ...store[k] };
  const have = new Set(store.calls.map(c => c.id));
  store.calls = [...store.calls, ...(ex.calls || []).filter(c => !have.has(c.id))].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 10);
}
