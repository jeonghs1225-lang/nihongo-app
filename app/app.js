import { LEVELS, TOPICS } from './levels.js';
import { PLUS_TESTS, PLUS_POINT_EX, PLUS_MARKS } from './lessons-plus.js';
import { WORDLISTS, WL_SIZE } from './wordlists.js';
import { EXTRA } from './lessons-extra.js';
import { FORMS, FORM_CATS, FORM_LINKS, GROUP_VERBS } from './forms.js';
import { POINT_EX } from './points-ex.js';
import { TESTS, linesOf } from './tests.js';
import { addHintWords, withRuby, hintChunks, MORE as HINT_WORDS } from './hints.js';
import { initWords, setLessons, unfamiliar } from './words.js';
import { logDay, dayStat, dayKey, dayLabel, dateOf, streakOf, hashOf, isWordDay, mergeRev } from './days.js';
import { ROLEPLAYS, RP_WORDS } from './roleplays.js';
import { coreHTML, addMarks } from './core.js';
import { judge, ALT_TEXTS } from './answers.js';
import { INTERVALS, dayStart, isNew, isKnown, isLearning, isDue, isHard, isResting, nextMark, pickMark, knowMark, restMark, fixMarks } from './wordmarks.js';
import { splitWord } from './gap.js';
import { BLANKS, BLANK_SETS, KINDS, EASY } from './blanks.js';
import { choicesFor, sameMean } from './choices.js';
import { READS, fitsShape, readAs } from './readings.js';
import { PAIR_KINDS, PAIR_SET } from './pairs.js';
import { REVIEWS, blanksOf } from './reviews.js';
import { addSwaps } from './why.js';
import { initSync, syncNow, syncOn, syncStatus, scheduleSync, makeCode, normCode, hasAccount, CODE_MIN, SYNC_READY } from './sync.js';
import { initBackup, scheduleBackup, backupNow, backupStatus, listBackups, loadBackup, canFolder, chooseFolder, allowFolder, forgetFolder, backupFile, readBackupFile, restore, countOf } from './backup.js';
import {
  toSurface, toReading, toSpeech, toRubyHTML, rubyInHTML, escapeHTML, registerReadings, scoreAttempt,
  speak, speakMixed, speakLong, stopSpeaking, setVolume, listen, switchListening, clearListening, pauseListening, resumeListening, stopListening, recognitionSupported, voicesFor,
} from './speech.js';
import { askInLesson, hearNotes, conversationSystem, roleplaySystem, conversationTurn, setUsageHook } from './tutor.js';

// ---------- 저장소 ----------
const KEY = 'nihongo-app-v1';
const SETTINGS_VER = 4;
const DEFAULT_SETTINGS = { apiKey: '', model: 'claude-opus-5-5', furigana: true, rate: 1.0, voiceJa: '', threshold: 0.85, silence: 2.0, callSilence: 3.0, webSearch: true, ver: SETTINGS_VER };
const store = (() => {
  let s;
  try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { s = {}; }
  s.progress ??= {}; s.cards ??= []; s.usage ??= {}; s.stats ??= {}; s.heard ??= {}; s.drillPage ??= {}; s.saved ??= []; s.lastStep ??= {}; s.vocab ??= []; s.deleted ??= {}; s.ui ??= {}; s.calls ??= []; s.tests ??= {}; s.days ??= {}; s.marks ??= {}; s.wmarks ??= {}; s.pmarks ??= {}; s.gmarks ??= {}; s.rev = mergeRev(s.rev); s.rpDone ??= {}; s.rpCalls ??= {};
  // 16차까지 '이어서 하기'에 섞여 있던 롤플레잉을 버튼별로 하나씩 옮김 (가장 최근 것)
  for (const c of s.calls) if (c.rp) s.rpCalls[c.rp.id] ??= c;
  s.calls = s.calls.filter(c => !c.rp); s.deviceId ??= Math.random().toString(36).slice(2, 8);
  s.settings = { ...DEFAULT_SETTINGS, ...(s.settings || {}) };
  const v = s.settings.ver || 1;
  if (v < 2) s.settings.rate = 1.0;          // 기본 읽기 속도 상향
  if (v < 3) s.progress = {};                // 탭만 눌러서 생긴 "완료"는 무효 (이제 실제 학습량으로 판정)
  if (v < 4) { delete s.settings.ghToken; delete s.syncGistId; } // GitHub 동기화 → 연동 코드로 바꿈
  s.settings.ver = SETTINGS_VER;
  return s;
})();
const save = (fromSync = false) => { localStorage.setItem(KEY, JSON.stringify(store)); if (fromSync !== true) scheduleSync(); scheduleBackup(); };
const S = () => store.settings;
save();

// ---------- API 사용량 (대략적인 비용 추정) ----------
const PRICES = { 'claude-opus-5-5': [4, 20], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5],
  'claude-opus-5': [5, 25], 'claude-opus-4-8': [5, 25], 'claude-sonnet-5': [2, 10] }; // $ / 100만 토큰 (입력, 출력)
const monthKey = () => new Date().toISOString().slice(0, 7);
// 기기마다 따로 적어야 동기화할 때 합산됨 (예전 기록은 '2026-12'처럼 달만 있는 키)
const monthUsage = () => Object.entries(store.usage).filter(([k]) => k.startsWith(monthKey()))
  .reduce((a, [, u]) => ({ calls: a.calls + u.calls, input: a.input + u.input, output: a.output + u.output, cost: a.cost + u.cost }), { calls: 0, input: 0, output: 0, cost: 0 });
// tag: 비용을 함께 적어 둘 대화나 질문 { cost, turns }
setUsageHook((model, u, tag) => {
  const [pi, po] = PRICES[model] || PRICES['claude-opus-5-5'];
  const inTok = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
  const cost = (inTok * pi + (u.output_tokens || 0) * po) / 1e6 + (u.server_tool_use?.web_search_requests || 0) * 0.01; // 웹 검색은 1번에 $0.01
  const m = store.usage[`${monthKey()}|${store.deviceId}`] ??= { calls: 0, input: 0, output: 0, cost: 0 };
  m.calls++; m.input += inTok; m.output += u.output_tokens || 0; m.cost += cost;
  if (tag?.more) tag.more.cost += cost; else if (tag) { tag.cost += cost; tag.turns++; }
  save();
});
const won = usd => `$${usd.toFixed(usd < 0.1 ? 3 : 2)} (약 ${usd * 1450 < 10 ? (usd * 1450).toFixed(1) : Math.round(usd * 1450).toLocaleString()}원)`;

// ---------- 수업 데이터 정리 ----------
const COURSES = [...LEVELS, ...TOPICS]; // 문법 구문 수업(레벨 1~9)과 단어 수업(주제별, id 201부터)
// 홈에서는 둘 중 하나만 보여줌. 마지막에 고른 쪽을 기기마다 기억
const CATS = { gram: { name: '문법 구문', icon: '📘', courses: LEVELS }, word: { name: '단어', icon: '📗', courses: TOPICS } };
const homeCat = () => store.ui.homeCat === 'word' ? 'word' : 'gram';
const levelClosed = id => store.ui['fold' + id] ?? (id >= 4 && id < 100); // 레벨 4부터는 처음에 접어 둠
const ALL = COURSES.flatMap(L => L.lessons.map(l => Object.assign(l, { level: L.id })));
const courseOf = l => COURSES.find(L => L.id === l.level);
const lessonNum = l => courseOf(l).lessons.indexOf(l) + 1;
// 제목 예문: |는 줄을 바꿔도 되는 자리, {}는 그 과의 구문 (색을 다르게)
const exHTML = ex => toRubyHTML(ex).replaceAll('|', '<wbr>').replaceAll('{', '<span class="pt">').replaceAll('}', '</span>');
const lessonLabel = l => `${courseOf(l).name} · ${lessonNum(l)}과`;
const DRILL_PAGE = 4;     // 바꿔 말하기 한 번에 보여줄 문장 수
const DRILL_NEED = 4;     // 완료에 필요한 바꿔 말하기 OK 수
const DONE_AT = 0.8;      // 학습량 80% 이상이면 완료
const WRONG_AT = 0.8;     // 정확도 80% 미만이면 오답 노트 (1번 틀리면 이후 4번 맞혀야 빠짐)

// 예문(대화는 줄 단위로 펼침) · 따라 말하기 · 바꿔 말하기를 같은 모양으로
function lessonItems(l) {
  const ex = [];
  l.examples.forEach(e => {
    if (e.lines) e.lines.forEach(([sp, jp, ko], j) => ex.push({ kind: 'ex', jp, ko, sp, ctx: j > 0 ? `${e.lines[j - 1][0]}: ${e.lines[j - 1][2]}` : '' }));
    else ex.push({ kind: 'ex', jp: e.jp, ko: e.ko });
  });
  return {
    ex,
    follow: l.follow.map(f => ({ kind: 'follow', ...f })),
    drills: l.drills.map(d => ({ kind: 'drill', ...d })),
  };
}
// 보충 데이터 합치기 (제목 풀이, 따라 말하기 단어, 바꿔 말하기 추가 4문장)
ALL.forEach(l => {
  const e = EXTRA[l.id]; if (!e) return;
  if (e.parts) l.parts = e.parts;
  (e.followW || []).forEach((w, i) => { if (l.follow[i]) l.follow[i].w = w; });
  if (e.drills) l.drills = [...l.drills, ...e.drills];
});
registerReadings(Object.values(POINT_EX).flat().map(x => x[0]));
registerReadings(ALL.flatMap(l => {
  const it = lessonItems(l);
  return [...it.ex, ...it.follow, ...it.drills].map(x => x.jp)
    .concat([...l.drills, ...l.follow].flatMap(d => (d.w || []).map(w => w[0])));
}).concat(FORMS.flatMap(f => f.items.map(x => x.jp)), Object.values(TESTS).flatMap(t => t.flat().flatMap(x => [...linesOf(x).map(y => y[1]), ...x.w.map(w => w[0])])), ALT_TEXTS, ROLEPLAYS.flatMap(r => [...r.say, ...r.steps.flatMap(s => s.phrases)].map(x => x[0]))));
const wordsOf = (lessons, tests) => [
  ...lessons.flatMap(l => [...l.kanji.map(([k, r, m]) => [withRuby(k, r), m]), ...[...l.drills, ...l.follow].flatMap(d => d.w || [])]),
  ...Object.values(tests).flat(2).flatMap(x => x.w),
];
// 같은 단어는 먼저 나온 뜻을 쓰므로 단어 수업은 맨 뒤에 둠
const WORD_LIST = [...wordsOf(ALL.filter(l => !l.plus), TESTS), ...RP_WORDS, ...wordsOf(ALL.filter(l => l.plus), PLUS_TESTS)];
// 단어 수업의 테스트 · 핵심 정리 예문 · 굵은 표시도 다른 수업과 같은 곳에서 찾게 더함
Object.assign(TESTS, PLUS_TESTS); Object.assign(POINT_EX, PLUS_POINT_EX); addMarks(PLUS_MARKS);
ALL.filter(l => l.words).forEach(l => addSwaps(l.words.map(([w]) => w))); // 새 단어를 같은 과의 다른 단어로 말하면 틀린 답
registerReadings([...Object.values(PLUS_POINT_EX).flat().map(x => x[0]), ...Object.values(PLUS_TESTS).flat(2).flatMap(x => [...linesOf(x).map(y => y[1]), ...x.w.map(w => w[0])])]);
addHintWords(WORD_LIST);
initWords([...HINT_WORDS, ...WORD_LIST]);
// 단어 수업은 레벨 3까지 배운 것으로 보고 "낯선 단어"를 고름
setLessons([...ALL.filter(l => l.level <= 3), ...ALL.filter(l => l.plus), ...ALL.filter(l => l.level > 3 && !l.plus)].map(l => { const it = lessonItems(l); return { id: l.id, plus: l.plus, jps: [...it.ex, ...it.follow, ...it.drills].map(x => x.jp) }; }));
const lessonOf = id => ALL.find(l => l.id === id);
const lessonIdOfCard = cid => cid.split('-').slice(0, 2).join('-');

// ---------- 학습 기록 ----------
const statOf = (lid, jp) => store.stats[lid]?.[jp] || { n: 0, ok: 0 };
function record(lid, jp, grade) {
  const e = (store.stats[lid] ??= {})[jp] ??= { n: 0, ok: 0 };
  e.n++; if (grade === 'ok') e.ok++;
  logDay(store.days, lid, jp, grade);
  save(); afterProgress(lid);
}
function markHeard(lid, jp) {
  const h = store.heard[lid] ??= [], isNew = logDay(store.days, lid, jp);
  if (!h.includes(jp)) { h.push(jp); save(); afterProgress(lid); } else if (isNew) save();
}
function progressOf(l) {
  if (l.words) { // 단어 수업: 뜻 고르기 · 단어 고르기에서 맞힌 문제, 말하기에서 OK를 받은 문장. 세 단계를 똑같이 셈
    const sum = k => SETS.reduce((n, set) => n + blankDone(l, k, set), 0);
    const a = sum('a'), b = sum('b'), c = l.cards.filter(x => statOf(l.id, x.fill.jp).ok > 0).length, total = l.cards.length, quiz = total * BLANK_SETS;
    return { a, b, c, total, quiz, pct: (a / quiz + b / quiz + c / total) / 3 };
  }
  const it = lessonItems(l);
  const heard = store.heard[l.id] || [];
  const okd = jp => statOf(l.id, jp).ok > 0;
  const exDone = it.ex.filter(x => heard.includes(x.jp) || okd(x.jp)).length;
  if (l.review) { // 레벨 종합: 예문 듣기, 새 대화의 빈칸, 역할 말하기를 똑같이 셈 (51차)
    const { fresh } = REVIEWS[l.id], gaps = fresh.flatMap(blanksOf), lines = fresh.flatMap(t => t.lines), b = gaps.filter(x => gmark(x.key) === 'o').length, c = lines.filter(x => gmark(sayKey(x)) === 'o').length;
    return { exDone, exTotal: it.ex.length, b, bTotal: gaps.length, c, cTotal: lines.length, pct: (exDone / it.ex.length + b / gaps.length + c / lines.length) / 3 };
  }
  const fDone = it.follow.filter(x => okd(x.jp)).length;
  const dDone = Math.min(DRILL_NEED, it.drills.filter(x => okd(x.jp)).length);
  const total = it.ex.length + it.follow.length + DRILL_NEED;
  return { exDone, exTotal: it.ex.length, fDone, fTotal: it.follow.length, dDone, pct: (exDone + fDone + dDone) / total };
}
function wrongItems(l) { // 레벨 종합에는 오답 노트 대신 점검표가 있음 (weakGrams)
  if (l.review) return [];
  const it = lessonItems(l);
  return [...it.ex, ...it.follow, ...it.drills].filter(x => { const s = statOf(l.id, x.jp); return s.n > 0 && s.ok / s.n < WRONG_AT - 1e-9; });
}
function afterProgress(lid) {
  const l = lessonOf(lid); if (!l) return;
  const p = progressOf(l);
  if (!store.progress[lid]?.done && p.pct >= DONE_AT) {
    store.progress[lid] = { done: true, at: Date.now() };
    addCards(l); save();
    toast(`🎉 ${lessonLabel(l)} 완료! ${l.words ? '이 과의 단어는 "오늘의 단어"에서 다시 나와요.' : '이 과의 문장이 복습 카드에 등록됐어요.'}`);
  }
  updateLessonProgress(l);
}

// 단어 수업의 빈칸 문제를 푼 기록. 외운 표시(wmarks)는 문제마다 처음 고른 것으로 정함
// 맞히면 처음 배우는 단어만 ○ (내일 복습에 나옴. 넷 중 하나를 고른 것이라 이미 외우는 단어의 날짜는 미루지 않음), 틀리면 ✕. 맞혔어도 애매하면 △를 직접 누름 (blankStep)
function markBlank(lid, key, w, ok, first) {
  const e = (store.stats[lid] ??= {})[key] ??= { n: 0, ok: 0 };
  e.n++; if (ok) e.ok++;
  if (first && (!ok || isNew(store.wmarks[w]))) setMark(w, ok ? 'o' : 'x');
  logDay(store.days, 'W-' + lid, w, ok ? 'ok' : 'ng');
  save(); afterProgress(lid);
}

// ---------- 어려운 과 표시 ----------
// store.marks = { 과 id: [단계, 누른 때] }. 표시를 지우면 0 (지운 것도 다른 기기에 전해지게)
const MARKS = { 1: '🟡 다시 복습', 2: '🔴 아직 안 돼요' };
const markOf = lid => store.marks[lid]?.[0] || 0;
const markTag = lid => markOf(lid) ? `<span class="mark-tag m${markOf(lid)}">${MARKS[markOf(lid)]}</span>` : '';
const markedLessons = (lv = 0) => ALL.filter(l => lv ? markOf(l.id) === lv : markOf(l.id)).sort((a, b) => markOf(b.id) - markOf(a.id));
const markBoxHTML = lid => `<div class="card mark-box" data-lid="${lid}"><b>이 과, 어려웠나요?</b>
  <div class="muted small">표시해 두면 복습 화면에 모여요. 다시 누르면 지워져요.</div>
  <div class="row">${Object.entries(MARKS).map(([k, t]) => `<button class="btn m${k} ${markOf(lid) === Number(k) ? 'on' : ''}" data-mark="${k}">${t}</button>`).join('')}</div></div>`;
const bindMarkBox = () => $$('.mark-box').forEach(box => $$('[data-mark]', box).forEach(b => b.onclick = () => {
  const lid = box.dataset.lid, k = Number(b.dataset.mark), v = markOf(lid) === k ? 0 : k;
  store.marks[lid] = [v, Date.now()]; save();
  $$('[data-mark]', box).forEach(x => x.classList.toggle('on', Number(x.dataset.mark) === v));
  if ($('#heroMark')) $('#heroMark').innerHTML = markTag(lid);
  toast(v ? `${MARKS[v].slice(0, 2)} 표시했어요. 복습 화면에 모여요.` : '표시를 지웠어요');
}));

const main = document.getElementById('main');
const say = (text, lang = 'ja') => speak(lang === 'ja' ? toSpeech(text) : text, { lang, rate: S().rate, voiceName: lang === 'ja' ? S().voiceJa : '' });
const sayslow = text => speak(toSpeech(text), { rate: Math.max(0.5, S().rate - 0.15), voiceName: S().voiceJa });
// 한국어 설명 속 일본어는 일본어 음성으로
const sayMixed = text => speakMixed(text, { rate: S().rate, voiceName: S().voiceJa });
const sayLong = text => speakLong(toSpeech(text), { rate: S().rate, voiceName: S().voiceJa });
const hear = (opts = {}) => listen({ silenceMs: S().silence * 1000, ...opts });
const applyFurigana = () => document.body.classList.toggle('no-furi', !S().furigana);
applyFurigana();

function render(html) { stopListening(); stopSpeaking(); callScreenNo++; main.innerHTML = html; window.scrollTo(0, 0); }
function keepScroll(draw) { const y = window.scrollY; draw(); window.scrollTo(0, y); }
const $ = (sel, root = main) => root.querySelector(sel);
const $$ = (sel, root = main) => [...root.querySelectorAll(sel)];
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

// ---------- 라우터 ----------
function go(hash) { location.hash = hash; }
let prevHash = '';
let fromLesson = '';      // 수업에서 다른 화면으로 나온 경우, 뒤로 가면 돌아갈 수업
const held = new Map();   // 잠깐 다녀올 화면 보관: 주소 → { nodes, y }. 진행 중인 문제·채점 결과가 그대로 남음
const screenOf = hash => hash.replace(/^#\/?/, '').split('/')[0];
// 설정에 다녀올 때(모든 화면), 수업에서 활용 연습에 다녀올 때 보던 화면을 보관
function holdScreen(oldHash, newHash) {
  const a = screenOf(oldHash), b = screenOf(newHash);
  if (a === 'lesson' && !['', 'lesson'].includes(b)) fromLesson = oldHash;
  else if (['', 'lesson'].includes(b)) fromLesson = '';
  if (!['settings', 'forms'].includes(b) && !held.has(newHash)) held.clear();
  if ((b === 'settings' && !['settings', 'call'].includes(a)) || (a === 'lesson' && b === 'forms') || (a === '' && ['test', 'leveltest'].includes(b))) {
    const y = window.scrollY;
    // 목록 화면은 새로 그리고 위치만 되돌림 (설정에서 동기화하면 목록이 바뀔 수 있음)
    const nodes = ['', 'saved', 'vocab'].includes(a) ? null : [...main.childNodes];
    if (nodes) main.replaceChildren();
    held.set(oldHash, { nodes, y });
  }
}
window.addEventListener('hashchange', e => { prevHash = new URL(e.oldURL).hash;
  holdScreen(prevHash, location.hash);
  if (settingsDraft) {
    if (settingsDirty() && confirm('저장하지 않은 설정이 있어요. 저장할까요?\n(취소를 누르면 바꾼 내용을 버려요)')) saveSettings();
    settingsDraft = null;
  }
  route();
});
function route() {
  const [name, a, b] = location.hash.replace(/^#\/?/, '').split('/');
  document.getElementById('back').hidden = !name;
  const kept = held.get(location.hash);
  if (kept) {
    held.delete(location.hash);
    if (kept.nodes) { render(''); main.replaceChildren(...kept.nodes); } else homeOrList(name);
    window.scrollTo(0, kept.y);
    return;
  }
  if (name === 'lesson') return lessonScreen(a, Number(b) || 0);
  if (name === 'review') return a === 'cards' ? reviewScreen(b in CATS ? b : 'gram') : a === 'marks' ? markTestScreen(Number(b) || 0) : a ? dayTestScreen(a, b) : reviewHome();
  if (name === 'call') return callScreen(a);
  if (name === 'settings') return settingsScreen();
  if (name === 'saved') return savedScreen();
  if (name === 'savedtest') return savedTestScreen();
  if (name === 'vocab') return vocabRoute();
  if (name === 'vquiz') return location.replace('#vocab/test/mine'); // 46차까지의 단어 시험 주소
  if (name === 'forms') return formsScreen(a);
  if (name === 'test') return lessonTestScreen(a);
  if (name === 'leveltest') return levelTestScreen(Number(a));
  homeScreen();
}
// 홈 화면을 내려가면 오른쪽 아래에 작은 "맨 위로" 버튼
const toTop = document.getElementById('toTop');
const drawToTop = () => { toTop.hidden = !!location.hash.replace(/^#\/?/, '') || window.scrollY < 400; };
window.addEventListener('scroll', drawToTop, { passive: true });
window.addEventListener('hashchange', drawToTop);
toTop.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
const homeOrList = name => name === 'saved' ? savedScreen() : name === 'vocab' ? vocabRoute() : homeScreen();
// 설정·복습 등에서 뒤로 가면 보던 수업으로 돌아감
document.getElementById('back').onclick = () => {
  const [here, sub, sub2] = location.hash.replace(/^#\/?/, '').split('/');
  if ((here === 'call' || here === 'review') && sub) return go(here);
  if (here === 'vocab' && sub) return go(sub2 ? 'vocab/' + sub : 'vocab'); // N5 3묶음 → N5 전체 → 단어장
  if (here === 'settings') return go(prevHash.slice(1)); // 설정은 항상 보던 화면으로
  go(here !== 'lesson' ? fromLesson.slice(1) : '');
};
document.getElementById('gear').onclick = () => go('settings');

// ---------- 볼륨 (모든 화면의 위쪽 🔊) ----------
// 설정의 "저장"과 상관없이 바로 적용. 기기마다 따로 저장 (동기화 안 함)
const volBtn = document.getElementById('vol');
const volIcon = () => { const v = store.ui.volume ?? 1; volBtn.textContent = v === 0 ? '🔇' : v < 0.5 ? '🔉' : '🔊'; };
setVolume(store.ui.volume ?? 1); volIcon();
volBtn.onclick = () => {
  const open = document.querySelector('.vol-pop');
  if (open) return open.remove();
  const v = Math.round((store.ui.volume ?? 1) * 100);
  const d = document.createElement('div');
  d.className = 'vol-pop';
  d.innerHTML = `<div class="row"><span>🔉</span><input type="range" min="0" max="100" step="5" value="${v}" aria-label="볼륨"><b>${v}%</b></div>
    <div class="row"><button class="btn tiny">소리 확인</button><span class="muted tinytext">다음에 읽는 소리부터 적용돼요. 더 크게 들으려면 기기 볼륨을 올려 주세요.</span></div>`;
  document.querySelector('.top').appendChild(d);
  const inp = d.querySelector('input');
  inp.oninput = () => { store.ui.volume = inp.value / 100; setVolume(store.ui.volume); d.querySelector('b').textContent = inp.value + '%'; volIcon(); };
  inp.onchange = () => save();
  d.querySelector('button').onclick = () => { if (!document.querySelector('.listening')) say('こんにちは。'); };
};
// 바깥을 누르거나 화면을 옮기면 닫힘
document.addEventListener('pointerdown', e => { if (!e.target.closest('.vol-pop, #vol')) document.querySelector('.vol-pop')?.remove(); });
window.addEventListener('hashchange', () => document.querySelector('.vol-pop')?.remove());

// ---------- 모은 문장 (여러 과에 걸쳐 직접 고른 문장) ----------
const isSaved = jp => store.saved.some(x => x.jp === jp);
const onSavedScreen = () => location.hash.replace(/^#\/?/, '') === 'saved';
function toggleSaved(item) {
  const i = store.saved.findIndex(x => x.jp === item.jp);
  if (i >= 0) { store.saved.splice(i, 1); store.deleted['s:' + item.jp] = Date.now(); }
  else store.saved.unshift({ ...item, at: Date.now() });
  save();
  return i < 0;
}

// ---------- 단어장 ----------
// { w, r, m, lid, srcs: [{ lid, jp, ko }] }  ☆는 앱 전체에서 공통: 어느 과에서 저장했든 같은 단어면 ★
// 같은 단어라도 과마다 표기가 다를 수 있어(学生 + がくせい / 学生[がくせい]) 표면형과 읽기로 비교
const readsOf = (w, r) => (r || toReading(w)).split('/');
const sameWord = (a, b) => toSurface(a.w) === toSurface(b.w) && readsOf(a.w, a.r).some(x => readsOf(b.w, b.r).includes(x));
const vocabOf = (w, r = '') => store.vocab.find(x => sameWord(x, { w, r }));
// 단어가 실제로 들어간 예문 찾기: ① 그 단어를 단어 목록(w)에 가진 문장 ② 한자+읽기가 같은 문장 ③ 표기가 같은 문장
// 단어가 실제로 들어간 예문 모두 (우선순위 순): ① 단어 목록(w)에 그 단어가 있는 문장 ② 한자+읽기가 같은 문장
// ③ 표기만 같은 문장은 ①②가 하나도 없을 때만
function findExamplesIn(l, w, r, strict = false) {
  const it = lessonItems(l);
  const items = [...it.ex, ...it.follow, ...it.drills];
  const out = [];
  const add = x => { if (!out.some(y => y.jp === x.jp)) out.push(x); };
  items.filter(x => (x.w || []).some(y => y[0] === w)).forEach(add);
  if (/\[/.test(w)) { const stem = w.replace(/[ぁ-ん]+$/, ''); items.filter(x => x.jp.includes(stem)).forEach(add); } // 磨[みが]く → 磨[みが]
  if (r && !r.includes('/')) items.filter(x => x.jp.includes(`${w}[${r}]`)).forEach(add);            // 学生 + がくせい
  if (out.length || strict) return out;
  let stem = toSurface(w);
  if (/[一-鿿]/.test(stem)) stem = stem.replace(/[ぁ-ん]+$/, '') || stem;
  else if (stem.length > 2) stem = stem.replace(/[るうくすつむぶぐぬ]$/, '');
  return items.filter(x => toSurface(x.jp).includes(stem));
}
const findExampleIn = (l, w, r) => findExamplesIn(l, w, r)[0] || null;
// 단어장에 보여줄 예문: 저장한 과 → 그 단어가 나오는, 이미 열어 본 다른 과 순서 (최대 6개)
function vocabExamples(x) {
  const out = [];
  for (const s of x.srcs) {
    const l = lessonOf(s.lid);
    const found = l ? findExamplesIn(l, x.w, x.r) : [];
    (found.length ? found : s.jp ? [s] : []).forEach(e => { if (!out.some(o => o.jp === e.jp)) out.push({ lid: s.lid, jp: e.jp, ko: e.ko }); });
  }
  for (const l of ALL) {
    if (out.length >= 6) break;
    if (x.srcs.some(s => s.lid === l.id) || !(l.id in store.lastStep || store.progress[l.id] || store.heard[l.id])) continue;
    findExamplesIn(l, x.w, x.r, true).forEach(e => { if (!out.some(o => o.jp === e.jp)) out.push({ lid: l.id, jp: e.jp, ko: e.ko }); });
  }
  return out.slice(0, 6);
}
function vocabSrc(w, r, lid) {
  const own = lessonOf(lid) && findExampleIn(lessonOf(lid), w, r);
  const inTest = !own && (TESTS[lid] || []).flat().find(x => x.w.some(y => y[0] === w));
  if (inTest) return { lid, jp: inTest.jp, ko: inTest.ko };
  const order = [lessonOf(lid), ...ALL.filter(l => l.id !== lid)].filter(Boolean);
  for (const l of order) { const hit = findExampleIn(l, w, r); if (hit) return { lid, jp: hit.jp, ko: hit.ko }; }
  return { lid, jp: '', ko: '' };
}
// 예전 형식(ex 하나) → srcs로 옮기면서 예문을 새 기준으로 다시 찾음
// 표기만 다르게 두 번 저장된 같은 단어는 하나로 합침
// 수업 문장의 표기가 바뀌면(いちばん → 一番) 예전 표기로 저장된 기록을 새 표기로 옮김. 소리가 같은 문장끼리 이음.
// 동기화할 때는 합친 결과를 올리기 전에 부름 (안 그러면 예전 표기가 계속 되돌아옴)
const curByRead = new Map(ALL.map(l => { const it = lessonItems(l); return [l.id, new Map([...it.ex, ...it.follow, ...it.drills, ...(TESTS[l.id] || []).flat().flatMap(x => linesOf(x).map(y => ({ jp: y[1] })))].map(x => [toReading(x.jp), x.jp]))]; }));
// 복습 카드 id → 지금 그 자리의 문장 (단어 수업의 예전 카드는 그대로 둠)
const cardNow = new Map(ALL.filter(l => !l.words).flatMap(l => { const it = lessonItems(l); return [['x', it.ex], ['f', it.follow], ['d', it.drills]].flatMap(([k, xs]) => xs.map((x, i) => [`${l.id}-${k}${i}`, x])); }));
const cardJps = new Set([...cardNow].map(([id, s]) => lessonIdOfCard(id) + s.jp));
const RESPELLED = { おもしろい: '面白[おもしろ]い', むずかしい: '難[むずか]しい', からい: '辛[から]い', ほしい: '欲[ほ]しい', いす: '椅子[いす]', すし: '寿司[すし]', となり: '隣[となり]', つくえ: '机[つくえ]', めがね: '眼鏡[めがね]', かぎ: '鍵[かぎ]', めがねをかける: '眼鏡[めがね]をかける' };
function fixSpelling(d) {
  const now = (lid, jp) => { const m = curByRead.get(lid); return m?.get(toReading(jp)) || m?.get(toReading(jp.replace('で、', 'の中[なか]で、'))) || jp; }; // 뒤쪽: 季節で、いつ → 季節の中で、いつ (45차)
  for (const [lid, m] of Object.entries(d.stats || {})) for (const jp of Object.keys(m)) {
    const to = now(lid, jp); if (to === jp) continue;
    const a = m[jp], b = m[to]; delete m[jp];
    m[to] = b ? { n: Math.max(a.n, b.n), ok: Math.max(a.ok, b.ok) } : a;
  }
  for (const lid of Object.keys(d.heard || {})) d.heard[lid] = [...new Set(d.heard[lid].map(jp => now(lid, jp)))];
  for (const c of d.cards || []) c.jp = now(lessonIdOfCard(c.id), c.jp);
  // 수업에서 없어진 문장의 카드는 그 자리의 새 문장으로 바꿈 (44차). 같은 문장이 다른 자리에 남아 있어도 그 자리의 카드가 따로 있으면 바꿈
  const own = new Set((d.cards || []).filter(c => cardNow.get(c.id)?.jp === c.jp).map(c => lessonIdOfCard(c.id) + c.jp));
  for (const c of d.cards || []) {
    const lid = lessonIdOfCard(c.id), s = cardNow.get(c.id);
    if (s && s.jp !== c.jp && (own.has(lid + c.jp) || !cardJps.has(lid + c.jp))) Object.assign(c, { jp: s.jp, ko: s.ko, sp: s.sp || '', ctx: s.ctx || '', box: 0, due: Date.now() + 864e5, at: Date.now() });
  }
  const words = new Set();
  d.vocab = (d.vocab || []).map(x => ({ ...x, w: RESPELLED[x.w] || x.w, srcs: x.srcs?.map(s => ({ ...s, jp: now(s.lid, s.jp || '') })) })).filter(x => !words.has(x.w) && words.add(x.w));
  const seen = new Set();
  d.saved = (d.saved || []).map(x => !x.lid ? x : x.dialog
    ? (dl => ({ ...x, dialog: dl, jp: dialogKey(dl) }))(x.dialog.map(([sp, jp, ko]) => [sp, now(x.lid, jp), ko]))
    : { ...x, jp: now(x.lid, x.jp) }).filter(x => !seen.has(x.jp) && seen.add(x.jp));
}
// 단어의 열쇠(store.wmarks): N5·N4 단어장과 단어 수업의 표기. 내 단어장은 표기가 다를 수 있어서 표면형과 읽기로 찾음
const wordOrder = new Map([...Object.values(WORDLISTS).flatMap(L => L.items.map(x => x.w)), ...ALL.flatMap(l => (l.words || []).map(([w]) => w))].map((w, i) => [w, i]));
const wordKeys = new Map([...wordOrder.keys()].map(w => [toSurface(w) + '|' + toReading(w), w]));
const wkey = x => { for (const r of readsOf(x.w, x.r)) { const k = wordKeys.get(toSurface(x.w) + '|' + r); if (k) return k; } return x.r ? `${x.w}[${readsOf(x.w, x.r)[0]}]` : x.w; };
const fixWords = d => fixMarks(d, { keyOf: wkey, lessons: ALL.filter(l => l.words), order: w => wordOrder.get(w) ?? 1e9 });
const wmarkOf = k => store.wmarks[k]?.[0] || '';
// 같은 날 고쳐 누르면 그날 처음 누르기 전의 기록에서 다시 계산
const markBase = new Map(); // 단어 → { day, e }
const baseOf = k => markBase.get(k)?.day === dayKey() ? markBase.get(k).e : store.wmarks[k];
function setMark(k, mk) {
  const e = baseOf(k);
  markBase.set(k, { day: dayKey(), e }); store.wmarks[k] = nextMark(e, mk);
}
function putMark(k, e) { markBase.delete(k); store.wmarks[k] = e; save(); }
fixSpelling(store); fixWords(store); save();
function fixVocab() {
  store.vocab.forEach(v => { if (!v.srcs) { v.srcs = [vocabSrc(v.w, v.r, v.lid)]; delete v.ex; } });
  const keep = [];
  for (const v of store.vocab) {
    const k = keep.find(x => sameWord(x, v));
    if (!k) { keep.push(v); continue; }
    v.srcs.forEach(s => { if (!k.srcs.some(y => y.lid === s.lid)) k.srcs.push(s); });
    if (v.w !== k.w) store.deleted['v:' + v.w] = Date.now();
  }
  if (keep.length !== store.vocab.length) { store.vocab = keep; save(); }
}
fixVocab();
// 반환: 저장됨(true) / 빠짐(false)
function toggleVocab(w, m, lid, r = '') {
  const v = vocabOf(w, r);
  if (v) { removeVocab(v.w); return false; }
  store.vocab.unshift({ w, r, m, lid, srcs: [vocabSrc(w, r, lid)], at: Date.now() });
  save();
  return true;
}
function removeVocab(w) {
  const i = store.vocab.findIndex(x => x.w === w);
  if (i >= 0) { store.vocab.splice(i, 1); store.deleted['v:' + w] = Date.now(); save(); }
}
// 단어 칩: 탭하면 발음, ☆는 단어장 저장
function wordChip(w, m, { r = '', say: sayText = '', cls = '' } = {}) {
  const on = !!vocabOf(w, r);
  // 예문 분석의 한자 칩과 같은 모양: 굵은 단어 + 작은 글씨로 (읽기 ·) 뜻
  const surf = toSurface(w), read = r || (surf !== w ? toReading(w) : '');
  const label = `<b>${escapeHTML(r ? w : surf)}</b><small>${read ? escapeHTML(read) + ' · ' : ''}${escapeHTML(m)}</small>`;
  // 발음은 가나로 읽힘 (단어 하나만 읽으면 음성 엔진이 歯를 し로 읽는 식의 오류가 생김)
  return `<span class="chip wchip ${cls}" data-say="${escapeHTML(sayText || toReading(w))}" data-w="${escapeHTML(w)}" data-m="${escapeHTML(m)}" data-r="${escapeHTML(r)}">${label}<button class="wstar ${on ? 'on' : ''}" title="단어장에 저장">${on ? '★' : '☆'}</button></span>`;
}
function bindWordChips(root, lid) {
  $$('.wchip .wstar', root).forEach(b => b.onclick = e => {
    e.stopPropagation();
    const c = b.parentElement;
    const on = toggleVocab(c.dataset.w, c.dataset.m, lid, c.dataset.r);
    b.classList.toggle('on', on); b.textContent = on ? '★' : '☆';
    toast(on ? '📒 단어장에 저장했어요' : '단어장에서 뺐어요');
  });
}
const wordBank = (title, words, lid) => `<div class="card words"><div class="small muted">${title} · 탭하면 발음, ☆는 단어장에 저장</div>
  <div class="chips">${words.map(([w, m]) => wordChip(w, m)).join('')}</div></div>`;

// 다른 화면에 다녀와도 어디까지 했는지 보이게: 들은 예문은 뜻을 펼치고, 말한 적 있는 문장엔 지난 기록 표시
function showPastState(root, lid) {
  const heard = store.heard[lid] || [];
  $$('.sentence', root).forEach(card => {
    const jp = card.dataset.jp, kind = card.dataset.kind, s = statOf(lid, jp);
    if ((kind === 'ex' && (heard.includes(jp) || s.n)) || (kind === 'follow' && s.n)) revealKo(card);
    if ($('.acc', card)) return;
    let txt = '';
    if (s.n) txt = `지난 기록: ${s.ok ? '✅' : '🔴'} OK ${s.ok}/${s.n}`;
    else if (kind === 'ex' && heard.includes(jp)) txt = '✓ 들음';
    if (!txt) return;
    const d = document.createElement('div');
    d.className = 'acc small muted'; d.textContent = txt;
    $('.result', card).before(d);
  });
}

// ---------- 공통: 문장 카드 + 발음 체크 ----------
// koMode: 'show' 뜻 항상 보임 / 'play' 🔊 누르면 보임 / 'grade' 채점 후 보임
function sentenceCard(jp, ko, { hideJp = false, idx = '', hint = null, koMode = 'show', sp = '', ctx = '', note = '', kind = '', acc = '', noStar = false, koRuby = false, practice = true, gap = '' } = {}) {
  const koPh = { play: '🔊를 누르면 뜻이 보여요', grade: '말하고 나면 뜻이 보여요' }[koMode];
  const saved = isSaved(jp);
  return `<div class="card sentence ${sp ? 'line' : ''} ${note ? 'noted' : ''} ${gap ? 'gap-card' : ''}" data-jp="${escapeHTML(jp)}" data-ko="${escapeHTML(ko)}" data-sp="${sp}" data-ctx="${escapeHTML(ctx)}" data-kind="${kind}">
    ${idx !== '' ? `<span class="idx">${idx}</span>` : ''}
    ${note ? `<div class="note">📌 ${rubyInHTML(note)}</div>` : ''}
    ${ctx ? `<div class="ctx muted small">${escapeHTML(ctx)}</div>` : ''}
    <div class="jp-row">${sp ? `<span class="sp sp-${sp}">${sp}</span>` : ''}<div class="jp ${hideJp ? 'hidden-jp' : gap ? 'gapped' : ''}">${gap ? gapHTML(jp, gap) : ((kind === 'ex' || kind === 'follow') && coreHTML(jp, { toSurface, toRubyHTML })) || toRubyHTML(jp)}</div></div>
    <div class="ko">${koPh ? `<span class="ko-ph">${koPh}</span><span class="ko-txt" hidden>${koRuby ? toRubyHTML(ko) : escapeHTML(ko)}</span>` : koRuby ? `<span class="cue">${toRubyHTML(ko)}</span>` : escapeHTML(ko)}</div>
    ${hint ? `<div class="chips hint-chips" hidden>${hint.map(([w, m]) => `<button class="chip" data-say="${escapeHTML(toReading(w))}">${toRubyHTML(w)} <small>${escapeHTML(m)}</small></button>`).join('')}</div>` : ''}
    <div class="row">
      <button class="btn icon play" title="듣기">🔊</button>
      <button class="btn icon slow" title="천천히">🐢</button>
      ${practice ? '' : '<button class="btn mic">🎤 말하기</button>'}
      <button class="btn icon ask" title="이 문장에 대해 질문">❓</button>
      ${noStar ? '' : `<button class="btn icon star ${saved ? 'on' : ''}" title="모은 문장에 저장">${saved ? '★' : '☆'}</button>`}
    </div>
    ${practice ? '<div class="row speak-row"><button class="btn practice" title="점수·기록 없이 연습">🗣 연습</button><button class="btn mic">🎤 채점</button></div>' : ''}
    ${hint || hideJp || gap ? `<div class="row">${hint ? '<button class="btn ghost hintBtn">💡 단어 힌트</button>' : ''}${hideJp || gap ? '<button class="btn ghost reveal">정답 보기</button>' : ''}</div>` : ''}
    ${acc ? `<div class="acc small muted">${acc}</div>` : ''}
    <div class="result"></div>
  </div>`;
}

// 새 단어만 비워 둔 문장 (단어 수업)
const gapHTML = (jp, gap) => { const i = jp.indexOf(gap); return `${toRubyHTML(jp.slice(0, i))}<span class="gap"><span>${toRubyHTML(gap)}</span></span>${toRubyHTML(jp.slice(i + gap.length))}`; };
function revealCard(card) {
  $('.jp', card).classList.remove('hidden-jp', 'gapped'); card.classList.remove('gap-card');
  const rv = $('.reveal', card); if (rv) rv.remove();
}
function revealKo(card) {
  const ph = $('.ko-ph', card); if (!ph) return;
  ph.remove(); $('.ko-txt', card).hidden = false;
}

// lid가 있으면 학습 기록(들음·정답률)을 남김
function bindSentenceCards({ onGraded = null, root = main, lid = null, koMode = 'show' } = {}) {
  $$('.sentence', root).forEach(card => {
    const jp = card.dataset.jp;
    const kind = card.dataset.kind;
    const alts = $('.jp', card).matches('.hidden-jp, .gapped'); // 한→일 문제와 빈칸 문장만 다른 표현도 인정
    const heardIt = () => { if (lid && kind === 'ex') markHeard(lid, jp); };
    $('.play', card).onclick = () => { say(jp); if (koMode === 'play') revealKo(card); heardIt(); };
    $('.slow', card).onclick = () => { sayslow(jp); if (koMode === 'play') revealKo(card); heardIt(); };
    const rv = $('.reveal', card);
    if (rv) rv.onclick = () => { revealCard(card); say(jp); };
    const hb = $('.hintBtn', card);
    if (hb) hb.onclick = () => { $('.hint-chips', card).hidden = false; hb.remove(); };
    $$('[data-say]', card).forEach(b => b.onclick = () => say(b.dataset.say));
    $('.ask', card).onclick = () => koQuestionModal(lessonOf(lid) || null, jp);
    if ($('.star', card)) $('.star', card).onclick = e => {
      const btn = e.currentTarget;
      if (isSaved(jp) && onSavedScreen() && !confirm('이 문장을 모은 문장에서 지울까요?')) return;
      const on = toggleSaved({ jp, ko: card.dataset.ko, sp: card.dataset.sp, ctx: card.dataset.ctx, kind, lid });
      btn.classList.toggle('on', on); btn.textContent = on ? '★' : '☆';
      toast(on ? '⭐ 모은 문장에 저장했어요' : '모은 문장에서 뺐어요');
    };
    const pr = $('.practice', card);
    if (pr) pr.onclick = async () => {
      // 연습: 들린 문장과 틀린 글자는 보여주지만, 점수·정확도 기록·완료 진도에는 넣지 않음
      if ($('.mic', card).classList.contains('listening')) return;
      const r = await attempt(jp, pr, $('.result', card), { practice: true, alts, ko: card.dataset.ko });
      if (r) revealKo(card);
    };
    $('.mic', card).onclick = async () => {
      if (pr && pr.classList.contains('listening')) return;
      const r = await attempt(jp, $('.mic', card), $('.result', card), { alts, ko: card.dataset.ko });
      if (!r) return;
      const ask = $('.why-ask', card);
      if (ask) ask.onclick = () => koQuestionModal(lessonOf(lid) || null, jp, `한국어 문제는 "${card.dataset.ko}"인데, 제 답은 「${r.heard}」예요. 제 답도 맞는 표현인가요? 정답과 뭐가 달라요?`);
      revealKo(card); revealCard(card); // 채점이 끝나면 흐리게 가린 일본어를 보여줌
      if (lid) { record(lid, jp, r.grade); heardIt(); }
      if (onGraded) onGraded(card, r);
    };
  });
}

async function attempt(target, btn, resultEl, { practice = false, alts = false, ko = '' } = {}) {
  const idle = btn.textContent;
  if (btn.classList.contains('listening')) { stopListening(); return null; }
  // 침묵 감지로 채점이 막 끝난 순간에 "끝내기" 탭이 들어오면 새 녹음이 시작돼 결과가 지워지던 문제 방지
  if (Date.now() - (Number(btn.dataset.doneAt) || 0) < 1200) return null;
  btn.classList.add('listening'); btn.textContent = '● 듣는 중… (다 말하면 탭)';
  const screen = callScreenNo;
  const prev = resultEl.innerHTML;
  if (prev) resultEl.style.opacity = '.4'; else resultEl.innerHTML = '<div class="heard muted">…</div>';
  try {
    const { alternatives } = await hear({ lang: 'ja', onInterim: t => { resultEl.style.opacity = ''; resultEl.innerHTML = `<div class="heard muted">${escapeHTML(t)}</div>`; } });
    resultEl.style.opacity = '';
    if (screen !== callScreenNo) { resultEl.innerHTML = prev; return null; } // 말하던 중 다른 화면으로 감 → 채점하지 않음
    if (!alternatives.length) { resultEl.innerHTML = '<div class="grade ng">잘 못 들었어요. 다시 말해 보세요.</div>'; return null; }
    const r = judge(target, alternatives, S().threshold, { alts, ko });
    resultEl.innerHTML = practice ? practiceHTML(r, alts) : resultHTML(r);
    return r;
  } catch (e) {
    resultEl.innerHTML = `<div class="grade ng">${escapeHTML(e.message)}</div>`;
    return null;
  } finally {
    resultEl.style.opacity = '';
    btn.dataset.doneAt = Date.now();
    btn.classList.remove('listening'); btn.textContent = idle;
  }
}
// 채점 이유. 한→일 문제의 연습에서는 정답이 드러나므로 보여주지 않음
const whyHTML = r => r.why?.length ? `<div class="why"><b>${r.grade === 'ok' ? '조금 다른 곳' : '틀린 이유'}</b><ul>${r.why.map(x => `<li>${x}</li>`).join('')}</ul></div>` : '';
const REG_WHY = { casual: '이 문제는 <b>반말</b>이에요. 정중체(です·ます)로 말해서 틀린 것으로 기록했어요.', polite: '이 문제는 <b>정중체(です·ます)</b>예요. 반말로 말해서 틀린 것으로 기록했어요.' };
function practiceHTML(r, hidden) {
  const same = r.grade === 'ok';
  return `<div class="grade practice-tag">🗣 연습 · 기록되지 않아요</div>
    <div class="heard">들린 문장: <b>${escapeHTML(r.heard)}</b> <span class="match ${same ? 'ok' : 'ng'}">${same ? '✓ 일치' : '≠ 다름'}</span></div>
    ${r.alt ? '<div class="small alt-ok">👍 수업 문장과는 다르지만 맞는 표현이에요.</div>' : ''}${r.reg ? `<div class="small alt-ok">👌 뜻은 통해요. ${r.reg === 'casual' ? '반말' : '정중체(です·ます)'}로 바꿔 말해 보세요.</div>` : hidden ? '' : whyHTML(r)}`;
}

function resultHTML(r) {
  const label = r.reg ? '🟡 뜻은 통해요' : { ok: '✅ OK!', close: '🟡 거의 맞아요', ng: '🔴 다시 해봐요' }[r.grade];
  const kana = [...r.expKana].map((c, i) => r.marks[i] === 'miss' ? `<span class="miss">${escapeHTML(c)}</span>` : escapeHTML(c)).join('');
  return `<div class="grade ${r.grade}">${label} <span class="pct">${Math.round(r.score * 100)}%</span></div>
    <div class="heard">들린 문장: <b>${escapeHTML(r.heard)}</b></div>
    ${r.alt ? `<div class="small alt-ok">👍 이 표현도 맞아요! 위는 수업에서 쓴 문장이에요.</div>${r.note ? `<div class="why">💡 ${r.note}</div>` : ''}` : ''}
    ${r.reg ? `<div class="why">👌 뜻은 맞았어요. 말투만 달라요.<br>${REG_WHY[r.reg]}</div>` : whyHTML(r)}
    ${r.grade !== 'ok' && r.expKana.startsWith('ううん') ? '<div class="small">💡 ううん은 가운데를 낮췄다가 다시 올려요 (높-낮-높). 앞부분이 안 잡히면 ううん 뒤에서 잠깐 쉬어 보세요.</div>' : ''}
    ${r.hourMiss ? '<div class="small">⚠️ 숫자나 요일이 달라요. 다시 확인하세요.</div>' : ''}
    ${r.specialMiss && !r.meaning ? '<div class="small">⚠️ 장음(ー)·촉음(っ) 길이를 확인하세요. 한 박자 차이로 다른 단어가 돼요.</div>' : ''}
    ${r.grade !== 'ok' ? `<div class="kana">목표 발음: ${kana} <span class="muted">(빨간 글자를 확인)</span></div>
      <button class="btn ghost tiny why-ask">🤔 내 답도 맞는지 AI에게 묻기</button>` : ''}`;
}

// ---------- 홈 ----------
// "이어서 하기": 마지막에 연 과. 그 과를 끝냈으면 그 뒤의 안 끝낸 과
function resumeOf(cat) {
  const ls = CATS[cat].courses.flatMap(L => L.lessons), done = l => store.progress[l.id]?.done;
  const last = Object.keys(store.lastStep).reverse().map(id => ls.findIndex(l => l.id === id)).find(i => i >= 0) ?? -1;
  const l = ls[last] && !done(ls[last]) ? ls[last] : [...ls.slice(last + 1), ...ls.slice(0, last + 1)].find(l => !done(l));
  return l && { l, step: store.lastStep[l.id] || 0, label: last < 0 ? '시작하기' : l === ls[last] ? '이어서 하기' : '다음 과' };
}
function homeScreen() {
  const words = dueWords().length, due = dueCards('gram').length + words, cat = homeCat(), resume = resumeOf(cat);
  render(`
    ${!recognitionSupported ? '<div class="banner">⚠️ 이 브라우저는 음성인식을 지원하지 않아요. 안드로이드 Chrome 또는 iPhone Safari에서 열어주세요.</div>' : ''}
    <div id="syncWarn"></div><div id="backupAsk"></div>
    <nav class="home-nav">
      <button id="toReview"><i>🔁</i>복습${due ? `<span class="badge" aria-label="복습할 카드 ${due}개">${due}</span>` : ''}</button>
      <button id="toCall"><i>📞</i>전화 회화</button>
      <button id="toSaved"><i>⭐</i>모은 문장</button>
      ${cat === 'gram' ? '<button id="toForms"><i>✏️</i>활용 연습</button>' : `<button id="toVocab"><i>📒</i>단어장${words ? `<span class="badge" aria-label="복습할 단어 ${words}개">${words}</span>` : ''}</button>`}
    </nav>
    <div class="cat-tabs">${Object.entries(CATS).map(([k, C]) => { const ls = C.courses.flatMap(L => L.lessons);
      return `<button class="${k === cat ? 'on' : ''}" data-cat="${k}" aria-pressed="${k === cat}">${C.icon} ${C.name} 공부 <small>${ls.filter(l => store.progress[l.id]?.done).length}/${ls.length}과</small></button>`; }).join('')}</div>
    ${resume ? `<button class="resume" id="resume"><span><small>${resume.label}${resume.step ? ` · ${stepName(resume.l, resume.step)}부터` : ''}</small><b>${lessonLabel(resume.l)} <span>${escapeHTML(resume.l.pattern)}</span></b></span><i>▶</i></button>` : ''}
    ${CATS[cat].courses.map(L => {
      const doneN = L.lessons.filter(l => store.progress[l.id]?.done).length;
      const closed = levelClosed(L.id);
      return `<button class="level-head" data-level="${L.id}" aria-expanded="${!closed}"><h2>${escapeHTML(L.title)} <span class="muted small">${doneN}/${L.lessons.length}${[2, 1].map(k => { const n = L.lessons.filter(l => markOf(l.id) === k).length; return n ? ` ${MARKS[k].slice(0, 2)}${n}` : ''; }).join('')}</span></h2><span class="fold ${closed ? 'closed' : ''}">${closed ? `수업 ${L.lessons.length}개 보기 ▾` : '접기 ▴'}</span></button>
    <div class="progress"><div style="width:${(doneN / L.lessons.length) * 100}%"></div></div>
    <p class="muted small">${escapeHTML(L.desc)}</p>
    <div class="lessons" ${closed ? 'hidden' : ''}>
      ${L.lessons.map((l, i) => {
        const isDone = store.progress[l.id]?.done;
        const pct = Math.round(progressOf(l).pct * 100);
        const nWrong = l.words ? weakWords(l).length : l.review ? weakGrams(l).length : wrongItems(l).length;
        const t = store.tests[l.id];
        return `<div class="lesson-item ${isDone ? 'done' : ''}" data-id="${l.id}">
          <span class="num">${i + 1}</span>
          <button class="txt"><b class="${l.words ? 'w-topic' : l.ex ? 'ex' : ''}">${l.ex && !l.words ? exHTML(l.ex) : escapeHTML(l.pattern)}${l.gram ? ` <span class="form-tag">레벨 ${l.gram} 문법</span>` : ''}${FORM_LINKS[l.id] ? ' <span class="form-tag">✏️ 활용 연습</span>' : ''}</b></button>
          <span class="side">${nWrong || isDone || pct > 0 ? `<span class="chk">${l.words ? weakBadge(l) : l.review && nWrong ? `<span class="wrong-badge">약한 구문 ${nWrong}</span>` : nWrong ? `<span class="wrong-badge">오답 ${nWrong}</span>` : ''}${isDone ? '✓' : pct > 0 ? `${pct}%` : ''}</span>` : ''}
            <button class="btn test-btn" data-test="${l.id}" aria-label="${i + 1}과 테스트">📝 ${t ? `${t.ok}/${t.n}` : '테스트'}</button></span>
          <span class="sub">${l.words ? `<span class="w-list">${l.words.map(([w]) => `<span class="${wordState(w)}">${toRubyHTML(w)}</span>`).join('')}</span>` : `${l.ex ? `<span class="pat">${escapeHTML(l.pattern)}</span>` : ''}<small>${escapeHTML(l.ko)}</small>`}${markTag(l.id)}
            ${!isDone && pct > 0 ? `<span class="mini-bar"><span style="width:${pct}%"></span></span>` : ''}</span>
        </div>`;
      }).join('')}
    </div>
    ${!closed || openedLessons(L).length ? levelTestBtn(L) : '' /* 접으면 설명 바로 아래, 펼치면 수업 목록 맨 밑 */}`;
    }).join('')}
  `);
  drawSyncWarn(); drawBackupAsk();
  $('#toReview').onclick = () => go('review');
  $('#toCall').onclick = () => go('call');
  $('#toSaved').onclick = () => go('saved');
  $$('[data-cat]').forEach(b => b.onclick = () => { store.ui.homeCat = b.dataset.cat; save(); keepScroll(homeScreen); });
  if ($('#toVocab')) $('#toVocab').onclick = () => go('vocab');
  if (resume) $('#resume').onclick = () => go(`lesson/${resume.l.id}/${resume.step}`);
  if ($('#toForms')) $('#toForms').onclick = () => go('forms/' + (FORMS.some(f => f.id === store.ui.lastForm) ? store.ui.lastForm : FORMS[0].id));
  $$('.level-head').forEach(b => b.onclick = () => {
    const id = Number(b.dataset.level);
    store.ui['fold' + id] = !levelClosed(id); save(); keepScroll(homeScreen);
  });
  $$('.lesson-item').forEach(b => b.onclick = () => go(`lesson/${b.dataset.id}/${store.lastStep[b.dataset.id] || 0}`));
  bindLevelTestBtn();
  $$('.test-btn').forEach(b => b.onclick = e => { e.stopPropagation(); go('test/' + b.dataset.test); });
}

// ---------- 수업 ----------
const STEPS = ['예문·분석', '따라 말하기', '바꿔 말하기', '오답 노트'];
const WSTEPS = ['목록', '익히기', '뜻 고르기', '단어 고르기', '말하기']; // 단어 수업
const RSTEPS = ['예문·분석', '대화 빈칸', '역할 말하기', '점검표']; // 레벨 종합
const stepsOf = l => (l.words ? WSTEPS : l.review ? RSTEPS : STEPS), stepName = (l, i) => stepsOf(l)[i];

function lessonProgressHTML(l) {
  const p = progressOf(l);
  const done = store.progress[l.id]?.done;
  return `<div class="progress"><div style="width:${Math.min(100, p.pct / DONE_AT * 100)}%" class="${done ? '' : 'partial'}"></div></div>
    <div class="small muted">${done ? '✅ 완료한 과예요' : `학습 ${Math.round(p.pct * 100)}%${l.words ? '' : ' · 80%를 넘으면 완료'}`}
     · ${l.words ? `뜻 ${p.a}/${p.quiz} · 단어 ${p.b}/${p.quiz} · 말하기 ${p.c}/${p.total}` : l.review ? `예문 듣기 ${p.exDone}/${p.exTotal} · 빈칸 ${p.b}/${p.bTotal} · 말하기 ${p.c}/${p.cTotal}` : `예문 듣기 ${p.exDone}/${p.exTotal} · 따라 말하기 ${p.fDone}/${p.fTotal} · 바꿔 말하기 ${p.dDone}/${DRILL_NEED}`}</div>`;
}
function updateLessonProgress(l) {
  const box = document.getElementById('lprog');
  if (box && box.dataset.lid === l.id) box.innerHTML = lessonProgressHTML(l);
}

function dialogKey(lines) { return 'D:' + lines[0][1]; }
function dialogBlock(lines, { idx = '', note = '', koMode = 'play', hideJp = false, extra = '' } = {}) {
  const key = dialogKey(lines), on = isSaved(key);
  return `<div class="card dialog" data-key="${escapeHTML(key)}"><span class="idx">${idx}💬 대화</span>
    <button class="btn icon dstar ${on ? 'on' : ''}" title="대화 전체를 모은 문장에 저장">${on ? '★' : '☆'}</button>
    ${note ? `<div class="note">📌 ${rubyInHTML(note)}</div>` : ''}
    ${lines.map(([sp, jp, ko]) => sentenceCard(jp, ko, { sp, koMode, kind: 'ex', noStar: true, hideJp })).join('')}${extra}</div>`;
}
function bindDialogStars(root, lid, findLines) {
  $$('.dialog .dstar', root).forEach(b => b.onclick = () => {
    const key = b.closest('.dialog').dataset.key;
    const lines = findLines(key);
    if (isSaved(key) && onSavedScreen() && !confirm('이 대화(A·B 전체)를 모은 문장에서 지울까요?')) return;
    const on = toggleSaved({ jp: key, dialog: lines, lid, kind: 'dialog' });
    b.classList.toggle('on', on); b.textContent = on ? '★' : '☆';
    toast(on ? '⭐ 대화 전체를 모은 문장에 저장했어요' : '모은 문장에서 뺐어요');
    if (!on && onSavedScreen()) setTimeout(savedScreenKeepScroll, 300);
  });
}
function exampleBlock(e, i) {
  if (!e.lines) return sentenceCard(e.jp, e.ko, { idx: i + 1, koMode: 'play', note: e.note, kind: 'ex' });
  return dialogBlock(e.lines, { idx: `${i + 1} · `, note: e.note });
}

// 핵심 정리 한 칸: 제목 + 설명 + 짧은 예문 (누르면 발음)
function pointHTML(h, t, ex, i) {
  const [jp, ko] = ex || [];
  const exJp = jp && (jp.includes('{') ? toRubyHTML(jp).replaceAll('{', '<b class="core">').replaceAll('}', '</b>') : coreHTML(jp, { toSurface, toRubyHTML }) || toRubyHTML(jp));
  return `<div class="sum-item"><span class="sum-n">${i + 1}</span><div class="sum-body">
      <div class="sum-h">${toRubyHTML(h)}</div><p>${rubyInHTML(t)}</p>
      ${jp ? `<button class="sum-ex" data-say="${escapeHTML(jp.replace(/[{}]/g, ''))}"><span class="jp">${exJp}</span><small>${escapeHTML(ko)}</small><span class="sum-play">🔊</span></button>` : ''}
    </div></div>`;
}

function lessonScreen(id, step) {
  const lesson = lessonOf(id);
  if (!lesson) return go('');
  afterProgress(id); // 다른 화면(복습 등)에서 쌓인 기록으로 완료됐을 수도 있음
  const end = stepsOf(lesson).length - 1;
  step = Math.min(Math.max(step, 0), end);
  delete store.lastStep[id]; store.lastStep[id] = step; save(); // 마지막에 연 과가 맨 뒤에 오게 (홈의 "이어서 하기")
  const boxed = lesson.words || (lesson.review && step > 0); // 한 문제씩 푸는 화면 (#wbox에 그림)
  const nWrong = lesson.words ? 0 : lesson.review ? weakGrams(lesson).length : wrongItems(lesson).length;
  const stepper = `<div class="stepper wrap">${stepsOf(lesson).map((s, i) => `<button class="${i === step ? 'on' : ''}" data-step="${i}">${s}${i === 3 && nWrong ? ` (${nWrong})` : ''}</button>`).join('')}<button id="toTest">📝 테스트${store.tests[id] ? ` ${store.tests[id].ok}/${store.tests[id].n}` : ''}</button></div>`;
  const quiz = boxed && step > 0; // 한 문제씩 푸는 화면: 떠 있는 질문 버튼이 "다음"을 가려서 아래 줄에 넣음
  const nav = `<div class="nav">
      ${step > 0 ? '<button class="btn ghost" id="prev">← 이전</button>' : '<span></span>'}
      ${quiz ? '<button class="btn ghost" id="koAsk" title="한국어로 질문">🇰🇷 질문</button>' : ''}
      ${step < end ? `<button class="btn ${boxed && step ? '' : 'primary'}" id="next">${lesson.words || lesson.review ? stepName(lesson, step + 1) : '다음'} →</button>` : '<button class="btn primary" id="toHome">홈으로</button>'}
    </div>`;
  const fab = quiz ? '' : '<button class="fab" id="koAsk" title="한국어로 질문">🇰🇷<span>질문</span></button>';
  const testBtn = `<button class="btn wide" id="toTest2">📝 이 과 테스트 보기 (새 문제 ${TESTS[id][0].length}개씩 ${TESTS[id].length}세트)</button>`;
  const bindFrame = () => {
    $$('.stepper [data-step]').forEach(b => b.onclick = () => go(`lesson/${id}/${b.dataset.step}`));
    $('#prev') && ($('#prev').onclick = () => go(`lesson/${id}/${step - 1}`));
    $('#next') && ($('#next').onclick = () => go(`lesson/${id}/${step + 1}`));
    $('#toHome') && ($('#toHome').onclick = () => go(''));
    $$('#toTest, #toTest2').forEach(b => b.onclick = () => go('test/' + id));
    $('#koAsk').onclick = () => koQuestionModal(lesson, null);
    bindMarkBox();
  };
  if (boxed) {
    render(`<div class="lesson-head"><div class="lesson-hero slim">
        <div class="small hero-label">${lessonLabel(lesson)} · ${lesson.words ? `레벨 ${lesson.gram} 문법` : '레벨 마무리'} <span id="heroMark">${markTag(id)}</span></div>
        <h1>${escapeHTML(lesson.pattern)}${step ? '' : ` <small>${escapeHTML(lesson.ko)}</small>`}</h1></div>
      <div id="lprog" class="lprog" data-lid="${id}">${lessonProgressHTML(lesson)}</div></div>
      ${stepper}<div id="wbox"></div>${step === end ? testBtn + (lesson.review ? levelTestBtn(courseOf(lesson)) : '') : ''}${step === 0 || step === end ? markBoxHTML(id) : ''}${nav}${fab}`);
    bindFrame(); bindLevelTestBtn();
    if (lesson.review) {
      for (const s of [rvb, rvs]) if (s?.queue && s.i >= s.queue.length) s.queue = null; // 끝 화면에서 나갔다가 다시 오면 목록부터
      if (rvc && rvc.i >= rvc.queue.length) rvc = null;
      return [null, talkStep, roleStep, checkStep][step](lesson);
    }
    return [wordListStep, learnStep, l => blankStep(l, 'a'), l => blankStep(l, 'b'), fillStep][step](lesson);
  }
  const head = `<div class="lesson-head">
    <div class="lesson-hero">
      <div class="small hero-label">${lessonLabel(lesson)} · 이번 과에서 배울 구문 <span id="heroMark">${markTag(id)}</span></div>
      ${lesson.ex ? `<h1 class="ex">${exHTML(lesson.ex)}</h1><div class="hero-pat">${escapeHTML(lesson.pattern)}</div>` : `<h1>${escapeHTML(lesson.pattern)}</h1>`}
      <div class="hero-ko">${escapeHTML(lesson.ko)} <span class="muted small">· ${escapeHTML(lesson.title)}</span></div>
      ${lesson.parts ? `<div class="parts">${lesson.parts.map(([a, b]) => `<span class="part"><b>${toRubyHTML(a)}</b><small>${toRubyHTML(b)}</small></span>`).join('<span class="plus">+</span>')}</div>` : ''}
    </div>
    <div id="lprog" class="lprog" data-lid="${lesson.id}">${lessonProgressHTML(lesson)}</div></div>`;
  let body = '';
  let koMode = 'show';

  if (step === 0) {
    koMode = 'play';
    const pastDialogs = lesson.review ? courseOf(lesson).lessons.filter(l => l !== lesson).flatMap(l => l.examples.filter(e => e.lines).map(e => ({ e, l }))) : [];
    body = `<div class="card words"><div class="small muted">이번 과의 한자 · 탭하면 발음, ☆는 단어장에 저장</div>
        <div class="chips">${lesson.kanji.map(([k, r, m]) => wordChip(k, m, { r, say: r.split('/')[0], cls: 'kanji' })).join('')}</div></div>
      <p class="guide">📌에서 구문을 먼저 보고, 🔊를 누르면 발음과 함께 뜻이 나와요.<br>🗣 연습은 점수·기록 없이 몇 번이든, 🎤 채점은 진도${lesson.review ? '' : '와 오답 노트'}에 기록돼요.</p>
      ${lesson.examples.map(exampleBlock).join('')}
      <div class="card summary"><h3>📝 이번 과 핵심 정리</h3>
        ${lesson.points.map(([h, t], i) => pointHTML(h, t, POINT_EX[id]?.[i], i)).join('')}
        ${FORM_LINKS[id] ? `<div class="form-links"><span class="small muted">이 활용을 더 연습하려면</span>${FORM_LINKS[id].map(k => `<button class="btn" data-form="${k}">✏️ ${escapeHTML(FORMS.find(f => f.id === k).title)} 연습하기</button>`).join('')}</div>` : ''}</div>
      ${pastDialogs.length ? `<details class="card past"><summary><b>📚 지난 과 대화 모음 (${pastDialogs.length}편)</b></summary>
        ${pastDialogs.map(({ e, l }) => dialogBlock(e.lines, { idx: `${lessonNum(l)}과 · `, note: e.note })).join('')}</details>` : ''}
      ${lesson.review ? levelTestBtn(courseOf(lesson)) : ''}`;
  } else if (step === 1) {
    koMode = 'grade';
    body = `<p class="guide">예문과 다른 새 문장이에요. 🔊로 듣고 🎤로 따라 말하세요. 뜻은 말하고 나면 보여요. 중간에 잠깐 쉬어도 괜찮아요.</p>
      ${wordBank('이번 문장에 쓰이는 단어', [...new Map(lesson.follow.flatMap(f => f.w || []).map(w => [w[0], w])).values()])}
      ${lesson.follow.map((f, i) => sentenceCard(f.jp, f.ko, { idx: i + 1, koMode: 'grade', kind: 'follow' })).join('')}`;
  } else if (step === 2) {
    const pages = Math.ceil(lesson.drills.length / DRILL_PAGE);
    const page = (store.drillPage[id] || 0) % pages;
    const shown = lesson.drills.slice(page * DRILL_PAGE, page * DRILL_PAGE + DRILL_PAGE);
    const words = [...new Map(shown.flatMap(d => d.w).map(w => [w[0], w])).values()];
    body = `<p class="guide">한국어를 보고 일본어로 말해 보세요. 모르면 "정답 보기". 틀리면 정답을 들려줘요.</p>
      ${wordBank('이번 문장에 쓰이는 단어', words)}
      ${shown.map((d, i) => sentenceCard(d.jp, d.ko, { hideJp: true, idx: page * DRILL_PAGE + i + 1, kind: 'drill' })).join('')}
      ${pages > 1 ? `<button class="btn wide" id="morePage">🔄 다른 문장 ${DRILL_PAGE}개 (${page + 1}/${pages}세트)</button>` : ''}`;
  } else {
    const items = wrongItems(lesson);
    const accText = x => { const s = statOf(id, x.jp); return `정확도 ${s.ok}/${s.n} (${Math.round(s.ok / s.n * 100)}%)`; };
    const label = { ex: '예문', follow: '따라 말하기', drill: '바꿔 말하기' };
    body = items.length
      ? `<p class="guide">정확도가 80% 미만인 문장을 모았어요. OK를 받아 80% 이상이 되면 빠져요. (한 번 틀리면 4번 더 맞혀야 빠져요)</p>
        ${items.map(x => sentenceCard(x.jp, x.ko, { hideJp: x.kind === 'drill', kind: x.kind, ctx: x.ctx, sp: x.sp, idx: label[x.kind], acc: accText(x) })).join('')}`
      : `<div class="card center"><div class="big-emoji">👍</div><p>틀린 문장이 없어요.</p><p class="muted small">예문·따라 말하기·바꿔 말하기에서 정확도가 80% 미만인 문장이 여기에 모여요.</p></div>`;
  }

  if (step === 3) body += testBtn;
  render(`${head}${stepper}${body}${markBoxHTML(id)}${nav}${fab}`);
  bindFrame();
  $$('[data-say]').forEach(b => b.onclick = () => say(b.dataset.say));
  $$('[data-form]').forEach(b => b.onclick = () => go('forms/' + b.dataset.form));
  bindLevelTestBtn();
  $('#morePage') && ($('#morePage').onclick = () => { store.drillPage[id] = (store.drillPage[id] || 0) + 1; save(); lessonScreen(id, step); });
  bindWordChips(main, id);
  bindDialogStars(main, id, key => {
    for (const l of [lesson, ...ALL]) for (const e of l.examples) if (e.lines && dialogKey(e.lines) === key) return e.lines;
    return [];
  });

  bindSentenceCards({
    lid: id, koMode,
    onGraded: (card, r) => {
      if (step === 2 && r.grade !== 'ok') { revealCard(card); say(card.dataset.jp); }
      if (step === 3) {
        const s = statOf(id, card.dataset.jp);
        const acc = $('.acc', card);
        if (acc) acc.textContent = `정확도 ${s.ok}/${s.n} (${Math.round(s.ok / s.n * 100)}%)` + (s.ok / s.n >= WRONG_AT - 1e-9 ? ' · ✅ 다음에 오답 노트에서 빠져요' : '');
        if (r.grade !== 'ok') { revealCard(card); say(card.dataset.jp); }
      }
    },
  });
  if (step < 3) showPastState(main, id);
}

// ---------- 단어 수업 ----------
// 단어 목록(뜻 가리기) → 익히기(3~4개씩) → 뜻 고르기 → 단어 고르기 → 말하기(빈칸 문장)
// 홈 목록의 단어 색: 표시 없음(아직 안 배움) 연한 회색 · ○ 검정 · △ 파랑 · ✕ 빨강
const wordState = w => ({ o: 'w-ok', t: 'mk-t', x: 'mk-x' })[wmarkOf(w)] || '';
const weakBadge = l => ['t', 'x'].map(k => { const n = l.cards.filter(x => wmarkOf(x.w) === k).length; return n ? `<span class="wrong-badge mk-${k}">${VMARKS[k][0]} ${n}</span>` : ''; }).join('');
const weakWords = l => l.cards.filter(x => /[tx]/.test(wmarkOf(x.w)));
const listHidden = {}; // 과 id → 단어 목록에서 뜻을 가렸는지. 고르기 전에는, 처음 보는 과면 뜻을 보여 줌
function wordListStep(l) {
  const box = $('#wbox'), fresh = l.cards.every(x => !wmarkOf(x.w)), hide = listHidden[l.id] ?? !fresh, count = () => markCount(l.cards.map(x => wmarkOf(x.w)));
  box.innerHTML = `<div class="row"><button class="btn ${hide ? 'primary' : ''}" id="wHide">🙈 뜻 가리고 외우기</button><button class="btn ${hide ? '' : 'primary'}" id="wShow">뜻 보기</button></div>
    <div class="v-count" id="vCount">${count()}</div>
    <p class="guide">${hide ? READ_GUIDE : '새 단어 10개를 훑어보고, 이미 아는 단어만 ○를 누르세요. 나머지는 다음 단계 "익히기"에서 3~4개씩 나눠서 외워요. 단어를 누르면 발음이 나와요.'}</p>
    ${l.cards.map((x, i) => wordRowHTML(x, i, hide)).join('')}
    <details class="card summary"><summary><b>📝 함께 알아 두기</b></summary>${l.points.map(([h, t], i) => pointHTML(h, t, POINT_EX[l.id]?.[i], i)).join('')}</details>`;
  const set = v => { listHidden[l.id] = v; keepScroll(() => wordListStep(l)); };
  $('#wHide').onclick = () => set(true); $('#wShow').onclick = () => set(false);
  bindWordRows(l.cards, hide, () => { listHidden[l.id] = hide; $('#vCount').innerHTML = count(); }, l.id);
  $$('[data-say]', box).forEach(b => b.onclick = () => say(b.dataset.say));
}

// 단어 카드 (새 단어 외우기와 테스트): 떠올려 보고 눌러서 확인한 뒤 ✕ △ ○
// d = { dir, queue 남은 카드, total, first { 단어: 처음 누른 표시 }, ask 객관식에서 풀고 있는 문제 }
const passCard = (d, mk, back) => { const x = d.queue.shift(); if (back[mk]) d.queue.splice(back[mk], 0, x); d.ask = null; };
const wordFace = x => { const s = x.r ? x.w : toSurface(x.w), r = x.r || toReading(x.w); return `<b class="f-word">${escapeHTML(s)}${x.na ? `<small>(${x.na})</small>` : ''}</b>${r !== s ? `<span class="f-read">${escapeHTML(r)}</span>` : ''}`; };
// head(d, x) 카드 위쪽 줄, when(x, 표시, 처음 누르는지) 버튼의 작은 글씨 ("오늘의 단어")
// 일본어 → 뜻은 한자만 먼저 보임. read (배우는 카드): 누르면 발음, 한 번 더 누르면 뜻과 예문. hint (복습 카드): 누르면 예문, 한 번 더 누르면 발음과 뜻
// 뜻 → 일본어: 뜻과 예문 해석을 보고 말하기. 막히면 그 단어만 비운 일본어 예문이 힌트 (.s0 해석만 → .s1 빈칸 예문 → 정답)
// back: 다시 나오는 간격 { 표시: 몇 장 뒤 }. 없는 표시는 다시 나오지 않음. 새 단어를 외울 때는 ✕ 두 장 뒤, △ 다섯 장 뒤
function runDeck(box, d, opts) {
  const { onMark, onDone, head, when } = opts;
  const x = d.queue[0], a = d.dir === 'a', kanji = /[一-鿿]/.test(x ? toSurface(x.w) : ''), hint = opts.hint && a, read = opts.read && a && kanji, blank = !a && x?.jp && blankHTML(x);
  if (!x) return onDone(d);
  const both = (hint || read) && kanji, known = d.total - d.queue.length, mean = `<b class="f-mean">${escapeHTML(x.m)}</b>`;
  box.innerHTML = `<div class="deck-top">${head(d, x)}</div>
    <div class="progress"><div style="width:${known / d.total * 100}%"></div></div>
    <div class="card flash ${hint || read ? 'hint' : a ? '' : 's0'}"><button class="btn icon tiny f-say" aria-label="발음 듣기" ${a && !hint && !read ? '' : 'hidden'}>🔊</button>
      <div>${a ? wordFace(x) : mean}</div><p class="muted small f-tip">${a ? `${both ? '발음과 뜻' : '뜻'}을 떠올려 보세요` : '일본어를 소리 내어 말해 보세요'}</p>
      <div class="f-back" hidden>${a ? mean : wordFace(x)}</div>
      <div class="vex" ${a || !x.jp ? 'hidden' : ''}><button class="btn icon tiny vexplay" aria-label="예문 듣기">🔊</button><span class="jp">${hint ? exHideHTML(x.jp, x) : blank || toRubyHTML(x.jp)}</span><div class="ko small">${escapeHTML(x.ko)}</div></div></div>
    <div class="deck-btns">${blank ? '<button class="btn" id="dHint">💡 힌트 보기</button>' : ''}<button class="btn primary" id="flip">${hint && x.jp ? '예문 보기' : read ? '발음 보기' : both ? '발음과 뜻 보기' : a ? '뜻 보기' : '정답 보기'}</button></div>`;
  const sayWord = () => say(vocabSay(x));
  const open = () => {
    if ($('.f-back', box).hidden === false) return;
    if (hint && x.jp && $('.vex', box).hidden) {
      $('.vex', box).hidden = false; $('#flip').textContent = both ? '발음과 뜻 보기' : '뜻 보기';
      $('.f-tip', box).textContent = '예문을 보고 짐작해 보세요 (짐작했으면 △)'; return;
    }
    const said = read && !$('.flash.hint', box);
    if (read && !said) { // 한자 → 발음
      $('.flash', box).classList.remove('hint'); $('.f-say', box).hidden = false; $('#flip').textContent = '뜻 보기';
      $('.f-tip', box).textContent = '뜻은? (발음을 보고 떠올렸으면 △)'; return sayWord();
    }
    $('.flash', box).classList.remove('hint', 's0', 's1');
    $('.f-back', box).hidden = $('.f-say', box).hidden = false; $('.vex', box).hidden = !x.jp; $('.f-tip', box).hidden = true;
    $('.deck-btns', box).innerHTML = ['x', 't', 'o'].map(k => `<button class="btn mk-${k}" data-mk="${k}"><b>${VMARKS[k][0]}</b> ${VMARKS[k][1]}${when ? `<small>${when(x, k, !(x.w in d.first))}</small>` : ''}</button>`).join('');
    $$('.deck-btns [data-mk]', box).forEach(b => b.onclick = () => {
      const mk = b.dataset.mk, first = !(x.w in d.first);
      if (first) d.first[x.w] = mk;
      passCard(d, mk, opts.back || { x: 2, t: 5 });
      onMark(x, mk, first); runDeck(box, d, opts);
    });
    if (!said) sayWord();
  };
  const showHint = () => {
    $('.flash', box).classList.replace('s0', 's1'); $('#dHint').remove();
    $('.f-tip', box).textContent = '빈칸에 들어갈 말은? (힌트로 맞히면 △)';
  };
  $('.flash', box).onclick = () => blank && $('.flash.s0', box) ? showHint() : open(); $('#flip').onclick = open;
  if (blank) $('#dHint').onclick = showHint;
  $('.f-say', box).onclick = e => { e.stopPropagation(); sayWord(); };
  $('.vexplay', box).onclick = e => { e.stopPropagation(); say(x.jp); };
}
// 한 번에 ○가 아니었던 단어 (끝난 화면)
const missedWordsHTML = xs => xs.length ? `<div class="card"><b>다시 볼 단어 ${xs.length}개</b>${xs.map(([x, mk]) => `<div class="w-miss mk-${mk}"><b>${VMARKS[mk][0]}</b><span>${vocabWordHTML(x)}</span><span>${escapeHTML(x.m)}</span></div>`).join('')}</div>` : '';

// 익히기: 새 단어를 3~4개씩 묶어서(lessons-plus.js의 g 줄) 한자 → 발음 → 뜻과 예문으로 보고, 바로 쉬운 문제로 확인. 묶음에서는 그 묶음의 단어만 묻고, 세 묶음 뒤에 10개를 모아서 뜻 · 발음 · 단어 고르기 (50차)
// 문제(t): m 단어 → 뜻 · r 문장의 밑줄 친 단어 → 발음 · w 뜻 → 단어 · s 뜻 → 발음 (49차). r과 s는 한자가 있는 단어만
// 목록에서 ○를 누른 단어는 묶음에서 건너뜀(전체 10개에는 나옴). 방금 본 것을 맞힌 것이라 ○△✕는 바꾸지 않음
const learnKey = w => 'l:' + w;
const learned = (l, w) => statOf(l.id, learnKey(w)).ok >= 2; // 1 몇 문제 맞힘 · 2 묶음의 문제를 모두 맞힘
const knewWord = (l, x) => wmarkOf(x.w) === 'o' && !learned(l, x.w);
const groupCards = (l, g) => [...g.pair, ...g.rest].map(w => l.cards.find(c => c.w === w));
const groupDone = (l, g) => groupCards(l, g).every(x => learned(l, x.w) || (!lesn?.all && knewWord(l, x)));
const LAST = [['m', '뜻 고르기'], ['r', '발음 고르기'], ['w', '단어 고르기']]; // 전체 10개에서 차례로 푸는 것. 몇 개 끝냈는지는 stats의 l:all에
const lastParts = l => statOf(l.id, learnKey('all')).ok;
let lesn = null; // 하던 익히기 { id, all ○ 단어도 넣기, g 묶음(없으면 첫 화면, 3이면 전체 10개), part 전체 10개에서 푸는 것, xs 익힐 단어, pages 볼 카드, p, open 0 한자 · 1 발음 · 2 뜻, queue 문제, i, miss, opts, pick }
const easyWords = new Map(Object.values(WORDLISTS)[0].items.map(x => [x.w, x]));
function easyFor(l, x) {
  const k = KINDS[x.w], key = l.id === 'P1-01' || l.id === 'P1-02' ? '사람' : k === '5' || k === '1' ? 'v' : k;
  return shuffle(EASY[key].map(w => easyWords.get(w)).filter(Boolean));
}
// 보기 넷: 답 + 짝이 되는 단어 + 같은 묶음이나 이미 익힌 묶음의 단어 + 쉬운 N5 단어. 처음 묻는 문제(first)는 N5를 둘 넣어서 쉽게. 전체 10개에서는 모두 이 과의 단어로 (종류가 같은 말부터)
function learnOpts(l, x, first) {
  const g = l.groups.find(g => groupCards(l, g).includes(x)), mate = g.pair.includes(x.w) ? l.cards.find(c => c.w !== x.w && g.pair.includes(c.w)) : null;
  if (lesn.part != null) {
    const sort = c => ({ s: 'n', 5: 'v', 1: 'v' }[KINDS[c.w]] || KINDS[c.w]), rest = shuffle(l.cards.filter(c => c !== x && c !== mate && !sameMean(c.m, x.m)));
    return shuffle([x, ...[mate, ...rest.filter(c => sort(c) === sort(x)), ...rest.filter(c => sort(c) !== sort(x))].filter(Boolean).slice(0, 3)]);
  }
  const seen = shuffle(l.cards.filter(c => c !== x && c !== mate && (g.pair.includes(c.w) || g.rest.includes(c.w) || learned(l, c.w))));
  const near = [mate, ...seen].filter(Boolean).slice(0, first ? 1 : 2);
  return shuffle([x, ...near, ...easyFor(l, x).slice(0, 3 - near.length)]);
}
// 발음 보기 넷. 처음 묻는 문제는 다른 단어의 발음을 섞어서 쉽게, 그다음부터는 헷갈리기 쉬운 틀린 발음(readings.js). form: 문장에 나온 꼴(決[き]めました)에 맞춤
const readWords = new Map([...Object.values(WORDLISTS).flatMap(L => L.items), ...ALL.filter(l => l.words).flatMap(l => l.cards)].map(x => [toReading(x.w), x]).reverse()); // 발음 → 그렇게 읽는 단어 (고른 뒤에 알려 줌)
function readOpts(l, x, first, form = x.w) {
  const a = toReading(x.w), like = o => o !== x && /\[/.test(o.w) && (!'51'.includes(KINDS[x.w]) || KINDS[o.w] === KINDS[x.w]); // 동사는 활용이 같은 것만 (食べりました가 되지 않게)
  const others = first ? learnOpts(l, x, true).filter(like).map(o => toReading(o.w)).filter(r => r !== a && fitsShape(x.w, r)) : [];
  const wrong = [...new Set([...others, ...shuffle(READS.get(x.w).wrong)])].slice(0, 3);
  return shuffle([{ w: x.w, r: readAs(x.w, a, form), x }, ...wrong.map(r => ({ w: '', r: readAs(x.w, r, form), x: readWords.get(r) }))]);
}
// 섞되, 같은 단어가 가까이 붙지 않게
function spread(done, qs) {
  const cost = a => { const all = [...done.slice(-2), ...a]; return all.reduce((n, q, i) => n + (q.x === all[i - 1]?.x ? 3 : q.x === all[i - 2]?.x ? 1 : 0), 0); };
  let best = shuffle(qs);
  for (let i = 0; i < 100 && cost(best); i++) { const a = shuffle(qs); if (cost(a) < cost(best)) best = a; }
  return [...done, ...best];
}
const askAll = (xs, t, first) => xs.filter(x => 'mw'.includes(t) || READS.has(x.w)).map(x => ({ x, t, first }));
function startLast(l, part = lastParts(l) % LAST.length) { // 하다 만 것은 다음 것부터
  const queue = shuffle(askAll(l.cards, LAST[part][0]));
  Object.assign(lesn, { g: l.groups.length, part, xs: l.cards, pages: [], p: 0, i: 0, miss: [], opts: null, pick: null, queue, n: queue.length, open: null });
}
function startGroup(l, i) {
  if (i === l.groups.length) return startLast(l);
  const g = l.groups[i], xs = groupCards(l, g).filter(x => lesn.all || !knewWord(l, x)), pair = groupCards(l, g).slice(0, 2);
  const queue = [askAll(xs, 'm', true), askAll(xs, 'r', true), [...askAll(xs, 'w'), ...askAll(xs, 's')]].reduce(spread, []);
  Object.assign(lesn, { g: i, part: null, xs, p: 0, i: 0, miss: [], opts: null, pick: null, queue, n: queue.length,
    pages: [...(pair.some(x => xs.includes(x)) ? [pair] : []), ...xs.filter(x => !pair.includes(x)).map(x => [x])], open: null });
}
function learnStep(l) {
  const box = $('#wbox'), redraw = () => learnStep(l);
  if (lesn?.id !== l.id) lesn = { id: l.id, all: false, g: null };
  const s = lesn, known = l.cards.filter(x => knewWord(l, x)).length, end = l.groups.length, last = s.g === end, parts = lastParts(l);
  let next = l.groups.findIndex(g => !groupDone(l, g));
  if (next < 0 && parts < LAST.length && (s.all || known < l.cards.length)) next = end; // 모두 아는 단어면 전체 10개는 안 해도 됨
  const nameOf = i => (i < 0 ? `다음 단계: ${stepName(l, 2)}` : i < end ? `${i + 1}묶음` : `전체 ${l.cards.length}개`);
  if (s.g === null) { // 첫 화면: 묶음 고르기
    box.innerHTML = `<p class="guide">새 단어를 3~4개씩 익히고, 마지막에 ${l.cards.length}개를 모아서 풀어요. 나눠서 해도 돼요.${known && !s.all ? ` ○를 누른 ${known}개는 건너뛰어요.` : ''}</p>
      ${l.groups.map((g, i) => { const cs = groupCards(l, g), none = !s.all && cs.every(x => knewWord(l, x));
        return `<button class="card lg ${groupDone(l, g) ? 'done' : ''}" data-g="${i}" ${none ? 'disabled' : ''}><b>${i + 1}묶음</b><span class="lg-words">${cs.map(x => `<span class="${!s.all && knewWord(l, x) ? 'skip' : ''}">${toRubyHTML(x.w)}</span>`).join('')}</span><small>${none ? '아는 단어' : groupDone(l, g) ? '✓ 익혔어요' : '시작 ›'}</small></button>`; }).join('')}
      <button class="card lg ${parts >= LAST.length ? 'done' : ''}" data-g="${end}"><b>전체</b><span class="lg-all">${l.cards.length}개 모아서 풀기<small>${LAST.map(([, name], i) => `${i < parts ? '✓ ' : ''}${name.split(' ')[0]}`).join(' → ')}</small></span><small>${parts >= LAST.length ? '✓ 끝냈어요' : parts ? '이어서 ›' : '시작 ›'}</small></button>
      ${known || s.all ? `<button class="chip ${s.all ? 'on' : ''}" id="lgAll" aria-pressed="${s.all}">${s.all ? '✓ ' : ''}○를 누른 단어도 함께 익히기</button>` : ''}
      <button class="btn primary wide" id="lgGo">${nameOf(next)}${next < 0 ? '' : next === end && parts ? ' 이어서' : ' 시작'} →</button>`;
    $$('[data-g]', box).forEach(b => b.onclick = () => { startGroup(l, Number(b.dataset.g)); redraw(); });
    if ($('#lgAll')) $('#lgAll').onclick = () => { s.all = !s.all; redraw(); };
    $('#lgGo').onclick = () => { if (next < 0) return go(`lesson/${l.id}/2`); startGroup(l, next); redraw(); };
    return;
  }
  const leave = '<button class="btn ghost tiny" id="lgList">묶음 목록</button>', top = t => `<div class="deck-top"><span><b>${nameOf(s.g)}</b> · ${t}</span>${leave}</div>`;
  const bindTop = () => { $('#lgList').onclick = () => { s.g = null; redraw(); }; };
  if (s.p < s.pages.length) { // 보기: 짝은 나란히
    const xs = s.pages[s.p], pair = xs.length > 1, hasKanji = xs.some(x => /[一-鿿々]/.test(toSurface(x.w))), hear = () => say(xs.map(vocabSay).join('、'));
    s.open ??= hasKanji ? 0 : 1;
    box.innerHTML = `${top(`단어 보기 ${s.p + 1} / ${s.pages.length}`)}<div class="progress"><div style="width:${s.p / (s.pages.length + s.queue.length) * 100}%"></div></div>
      <div class="card lp o${s.open} ${pair ? 'pair' : ''}">${xs.map(x => `<div class="lp-one"><b class="f-word">${toRubyHTML(x.w)}</b><b class="f-mean">${escapeHTML(x.m)}</b></div>`).join('')}
        <div class="lp-more">${pair ? pairNote(l, xs[0]) : xs[0].note ? `<div class="w-note">📌 ${rubyInHTML(xs[0].note)}</div>` : ''}${xs.map((x, i) => `<div class="vex"><button class="btn icon tiny vexplay" data-i="${i}" aria-label="예문 듣기">🔊</button><span class="jp">${toRubyHTML(x.jp)}</span><div class="ko small">${escapeHTML(x.ko)}</div></div>`).join('')}</div></div>
      <div class="bq-foot"><button class="btn icon" id="lpSay" aria-label="발음 듣기" ${s.open ? '' : 'disabled'}>🔊</button><button class="btn primary" id="lpGo">${['발음 보기', '뜻 보기', s.p + 1 < s.pages.length ? '다음 단어 →' : '문제 풀기 →'][s.open]}</button></div>`;
    bindTop();
    const step = () => {
      if (s.open < 2) { const first = !s.open || !hasKanji; s.open++; redraw(); if (first) hear(); return; }
      s.p++; s.open = null; redraw(); scrollTo(0, 0);
    };
    $('#lpGo').onclick = step; $('#lpSay').onclick = hear;
    $('.lp', box).onclick = () => { if (s.open < 2) step(); };
    $$('.vexplay', box).forEach(b => b.onclick = e => { e.stopPropagation(); if (s.open === 2) say(xs[b.dataset.i].jp); });
    $('#lpGo').focus({ preventScroll: true });
    return $('#lpGo').scrollIntoView({ block: 'nearest' });
  }
  const q = s.queue[s.i];
  if (!q && last) { // 전체 10개에서 하나 끝
    const more = s.part + 1 < LAST.length, name = LAST[s.part][1];
    box.innerHTML = `${top('끝')}<div class="card center"><div class="big-emoji">${s.miss.length ? '👏' : '🎉'}</div><h2>${name} 끝!</h2><p class="muted">${s.n}개 중 ${s.n - s.miss.length}개를 한 번에 맞혔어요${more ? '' : '<br>이제 문장으로 연습해요'}</p>
      <div class="row center"><button class="btn primary" id="lgNext">${more ? LAST[s.part + 1][1] : nameOf(-1)} →</button><button class="btn" id="lgAgain">다시 풀기</button></div></div>${missedWordsHTML(s.miss.map(x => [x, 'x']))}`;
    bindTop();
    $('#lgNext').onclick = () => { if (!more) { s.g = null; return go(`lesson/${l.id}/2`); } startLast(l, s.part + 1); redraw(); scrollTo(0, 0); };
    $('#lgAgain').onclick = () => { startLast(l, s.part); redraw(); scrollTo(0, 0); };
    return;
  }
  if (!q) { // 한 묶음 끝: 다음 번호의 묶음으로(이미 익힌 묶음이어도), 마지막 묶음 뒤에는 안 익힌 묶음이나 전체 10개로 (51차)
    const todo = i => s.all || !groupCards(l, l.groups[i]).every(x => knewWord(l, x)), undone = l.groups.findIndex(g => !groupDone(l, g));
    const after = l.groups.findIndex((g, i) => i > s.g && todo(i)), to = after >= 0 ? after : undone >= 0 ? undone : end;
    box.innerHTML = `${top('끝')}<div class="card center"><div class="big-emoji">${s.miss.length ? '👏' : '🎉'}</div><h2>${s.g + 1}묶음 끝!</h2><p class="muted">단어 ${s.xs.length}개를 익혔어요<br>여기서 쉬었다가 다음에 이어서 해도 돼요</p>
      <div class="row center"><button class="btn primary" id="lgNext">${nameOf(to)} 풀기 →</button><button class="btn" id="lgAgain">이 묶음 다시</button></div></div>${missedWordsHTML(s.miss.map(x => [x, 'x']))}`;
    bindTop();
    $('#lgNext').onclick = () => { startGroup(l, to); redraw(); scrollTo(0, 0); };
    $('#lgAgain').onclick = () => { startGroup(l, s.g); redraw(); };
    return;
  }
  const x = q.x, mean = q.t === 'm', read = 'rs'.includes(q.t), sent = q.t === 'r' ? READS.get(x.w).sents[q.first ? 0 : 1] : null, opts = s.opts ??= (read ? readOpts : learnOpts)(l, x, q.first, sent?.jp.w), pick = s.pick, ok = pick?.w === x.w;
  const label = o => (read ? `<span class="jp">${o.r}</span>` : mean ? escapeHTML(o.m) : `<span class="jp">${toRubyHTML(o.w)}</span>`);
  const more = o => (read ? (o.x ? `${escapeHTML(toSurface(o.x.w))} ${escapeHTML(o.x.m)}` : '') : mean ? toRubyHTML(o.w) : escapeHTML(o.m)); // 고른 뒤 보기 아래에. 발음은 그렇게 읽는 단어가 있을 때만
  box.innerHTML = `${top(`${s.i >= s.n ? '틀린 문제 다시' : last ? LAST[s.part][1] : '문제'} ${s.i < s.n ? s.i + 1 : s.i - s.n + 1} / ${s.i < s.n ? s.n : s.queue.length - s.n}`)}<div class="progress"><div style="width:${(s.pages.length + s.i + (pick ? 1 : 0)) / (s.pages.length + s.queue.length) * 100}%"></div></div>
    <p class="guide">${{ m: '이 단어의 뜻을 고르세요.', r: '밑줄 친 말의 발음을 고르세요.', w: '이 뜻의 단어를 고르세요.', s: '이 뜻의 단어는 어떻게 읽나요?' }[q.t]}</p>
    <div class="card bq ${pick ? 'done' : ''}">${sent ? `<div class="jp">${toRubyHTML(sent.jp.a)}<span class="bq-word">${toRubyHTML(sent.jp.w)}</span>${toRubyHTML(sent.jp.b)}</div><div class="bq-ko lr-ko">${escapeHTML(sent.ko)}</div>`
        : `<div class="lq">${mean ? `<span class="jp">${toRubyHTML(x.w)}</span>` : escapeHTML(x.m)}</div>`}
      <div class="quiz-opts bq-opts ${read && opts.some(o => o.r.length > 6) ? 'long' : ''}">${opts.map((o, i) => `<button class="btn ${pick ? (o.w === x.w ? 'right' : o === pick ? 'wrong' : 'off') : ''}" data-o="${i}" ${pick ? 'disabled' : ''}>${label(o)}${pick ? `<small>${more(o)}</small>` : ''}</button>`).join('')}</div>
      ${pick && !ok && (!read || l.groups.some(g => g.pair.includes(x.w) && g.pair.includes(pick.x?.w))) ? pairNote(l, x) : ''}
      ${pick ? `<div class="bq-foot"><span class="grade ${ok ? 'ok' : 'ng'}" role="status">${ok ? '✅ 정답!' : '🔴 오답 <small>조금 뒤 다시</small>'}</span><button class="btn icon" id="bqSay" aria-label="발음 듣기">🔊</button><button class="btn primary" id="bqGo">다음 →</button></div>` : ''}</div>`;
  bindTop();
  const hear = () => say(sent ? `${toReading(sent.jp.w)}。${sent.jp.a + sent.jp.w + sent.jp.b}` : vocabSay(x)); // 문장 문제는 단어 먼저, 그다음 문장
  if (pick) {
    $('#bqSay').onclick = hear;
    $('#bqGo').onclick = () => { s.i++; s.opts = s.pick = null; redraw(); };
    $('#bqGo').focus({ preventScroll: true });
    return $('#bqGo').scrollIntoView({ block: 'nearest' });
  }
  $$('[data-o]', box).forEach(b => b.onclick = () => {
    s.pick = opts[b.dataset.o];
    const right = s.pick.w === x.w, e = (store.stats[l.id] ??= {})[learnKey(last ? 'all' : x.w)] ??= { n: 0, ok: 0 };
    if (!right) { s.queue.push({ x, t: q.t }); if (!s.miss.includes(x)) s.miss.push(x); }
    e.n++;
    if (right && !last) e.ok = Math.max(e.ok, s.queue.slice(s.i + 1).some(v => v.x === x) ? 1 : 2); // 이 단어의 남은 문제가 없으면 익힌 것
    if (right && last && s.i + 1 === s.queue.length) e.ok = Math.max(e.ok, s.part + 1);
    logDay(store.days, 'W-' + l.id, x.w, right ? 'ok' : 'ng'); save(); redraw(); hear();
  });
}
// 짝이 되는 두 단어가 어떻게 다른지. 짝이 아닌 단어면 ''
const pairNote = (l, x) => { const g = l.groups.find(g => g.pair.includes(x.w)); return g ? `<div class="lp-note">💡 ${rubyInHTML(g.note)}</div>` : ''; };

// 뜻 고르기(k: a, 일본어 문장의 밑줄 친 단어 → 한국어 빈칸) · 단어 고르기(k: b, 한국어 뜻 → 일본어 빈칸)
// 세트마다 단어 10개가 한 번씩 다른 문장으로 나옴 (blanks.js). 보기 넷은 같은 과의 단어를 같은 꼴로. 틀린 문제는 세트 끝에 다시
const blankSet = (l, k, set) => BLANKS[l.id].filter(x => x.set === set + (k === 'a' ? 0 : BLANK_SETS));
const blankKey = (k, set, w) => `${k}${set + 1}:${w}`;
const blankDone = (l, k, set) => l.cards.filter(x => statOf(l.id, blankKey(k, set, x.w)).ok > 0).length;
const SETS = [...Array(BLANK_SETS).keys()];
let blank = null; // 하던 문제 { id, k, set, queue, i, miss 처음에 틀린 단어, vague 맞혔지만 △를 누른 단어, before △를 누르기 전의 기록, opts 보기 넷, pick 고른 보기 }
function startBlank(l, k, set) { blank = { id: l.id, k, set, queue: shuffle(blankSet(l, k, set)), i: 0, miss: [], vague: [], opts: null, pick: null }; }
function blankStep(l, k) {
  const box = $('#wbox'), n = l.cards.length, step = k === 'a' ? 2 : 3;
  if (blank?.id !== l.id || blank.k !== k) startBlank(l, k, SETS.find(i => blankDone(l, k, i) < n) ?? 0); // 아직 다 못 맞힌 세트부터
  const q = blank, x = q.queue[q.i], redraw = () => blankStep(l, k);
  const sets = `<div class="bq-sets">${SETS.map(i => { const d = blankDone(l, k, i); return `<button class="chip ${i === q.set ? 'on' : ''}" data-set="${i}">${i + 1}세트 <small>${d === n ? '✓' : `${d}/${n}`}</small></button>`; }).join('')}</div>`;
  const bindSets = () => $$('[data-set]', box).forEach(b => b.onclick = () => { startBlank(l, k, Number(b.dataset.set)); redraw(); });
  if (!x) {
    const last = q.set === BLANK_SETS - 1, miss = l.cards.filter(c => q.miss.includes(c.w)), vague = l.cards.filter(c => q.vague.includes(c.w));
    box.innerHTML = `${sets}<div class="card center"><div class="big-emoji">${miss.length ? '👏' : '🎉'}</div><h2>${q.set + 1}세트 끝!</h2><p class="muted">${n}문제 중 ${n - miss.length}개를 한 번에 맞혔어요${vague.length ? `<br>그중 애매한 단어 ${vague.length}개` : ''}</p>
      <div class="row center"><button class="btn primary" id="bqNext">${last ? stepName(l, step + 1) : `${q.set + 2}세트`} →</button><button class="btn" id="bqAgain">이 세트 다시</button></div></div>${missedWordsHTML([...miss.map(c => [c, 'x']), ...vague.map(c => [c, 't'])])}`;
    bindSets();
    $('#bqNext').onclick = () => { if (last) return go(`lesson/${l.id}/${step + 1}`); startBlank(l, k, q.set + 1); redraw(); };
    $('#bqAgain').onclick = () => { startBlank(l, k, q.set); redraw(); };
    return;
  }
  const opts = q.opts ??= shuffle([x.ans, ...shuffle(x.opts).slice(0, 3)]), pick = q.pick, ok = pick?.w === x.w, again = q.i >= n, vague = q.vague.includes(x.w);
  const long = k === 'b' && opts.some(o => toSurface(o.jp).length > 7); // 두 칸으로 나누면 휴대폰에서 넘치는 보기
  const gap = (html, b) => { const [end] = b.match(/^[。、.,?!]*/); return `<span class="bq-keep"><span class="bq-gap">${pick ? html : ''}</span>${end}</span>`; }; // 바로 뒤의 마침표가 다음 줄로 떨어지지 않게
  const rest = b => b.replace(/^[。、.,?!]*/, '');
  const ja = `${toRubyHTML(x.jp.a)}${k === 'a' ? `<span class="bq-word">${toRubyHTML(x.jp.w)}</span>` : gap(toRubyHTML(x.jp.w), x.jp.b)}${toRubyHTML(k === 'a' ? x.jp.b : rest(x.jp.b))}`;
  const ko = `${escapeHTML(x.ko.a)}${k === 'a' ? gap(escapeHTML(x.ko.w), x.ko.b) : pick ? `<b>${escapeHTML(x.ko.w)}</b>` : escapeHTML(x.ko.w)}${escapeHTML(k === 'a' ? rest(x.ko.b) : x.ko.b)}`;
  box.innerHTML = `${sets}<div class="deck-top"><span>${again ? '틀린 문제 다시' : '문제'} <b>${again ? q.i - n + 1 : q.i + 1}</b> / ${again ? q.queue.length - n : n}</span><span>틀린 단어 <b>${q.miss.length}</b></span></div>
    <div class="progress"><div style="width:${(q.i + (pick ? 1 : 0)) / q.queue.length * 100}%"></div></div>
    <p class="guide">${k === 'a' ? '밑줄 친 말의 뜻을 고르세요.' : '빈칸에 들어갈 말을 고르세요.'}</p>
    <div class="card bq ${pick ? 'done' : ''}"><div class="jp">${ja}</div><div class="bq-ko">${ko}</div>
      <div class="quiz-opts bq-opts ${long ? 'long' : ''}">${opts.map((o, i) => `<button class="btn ${pick ? (o.w === x.w ? 'right' : o === pick ? 'wrong' : 'off') : ''}" data-o="${i}" ${pick ? 'disabled' : ''}>${k === 'a' ? escapeHTML(o.ko) : `<span class="jp">${toRubyHTML(o.jp)}</span>`}${pick ? `<small>${k === 'a' ? toRubyHTML(o.w) : escapeHTML(o.m)}</small>` : ''}</button>`).join('')}</div>
      ${pick ? `<div class="bq-foot"><span class="grade ${ok ? 'ok' : 'ng'}" role="status">${ok ? `✅ 정답!${vague ? ' <small>내일 복습</small>' : ''}` : '🔴 오답 <small>세트 끝에 다시 나와요</small>'}</span>${ok && !again ? `<button class="btn mk-t ${vague ? 'on' : ''}" id="bqVague" aria-pressed="${vague}"><b>△</b> 발음이나 뜻이 애매해요</button>` : ''}</div>
      <div class="bq-foot"><button class="btn icon" id="bqSay" aria-label="문장 듣기">🔊</button><button class="btn primary" id="bqGo">다음 →</button></div>` : ''}</div>`;
  bindSets();
  const hear = () => say(x.jp.a + x.jp.w + x.jp.b);
  if (pick) {
    $('#bqSay').onclick = hear;
    $('#bqGo').onclick = () => { q.i++; q.opts = q.pick = null; redraw(); };
    if ($('#bqVague')) $('#bqVague').onclick = () => { // 맞혔어도 △로 표시. 다시 누르면 누르기 전으로 (누른 때는 지금으로 해야 다른 기기에도 취소한 것이 남음)
      if (vague) { store.wmarks[x.w] = [q.before[0], Date.now(), ...q.before.slice(2)]; q.vague = q.vague.filter(w => w !== x.w); }
      else { q.before = store.wmarks[x.w]; setMark(x.w, 't'); q.vague.push(x.w); }
      save(); redraw();
    };
    $('#bqGo').focus({ preventScroll: true });
    return $('#bqGo').scrollIntoView({ block: 'nearest' });
  }
  $$('[data-o]', box).forEach(b => b.onclick = () => {
    q.pick = opts[b.dataset.o];
    const right = q.pick.w === x.w;
    if (!right) { q.queue.push(x); if (!q.miss.includes(x.w)) q.miss.push(x.w); }
    markBlank(l.id, blankKey(k, q.set, x.w), x.w, right, !again);
    redraw(); hear();
  });
}

// 말하기: 새 단어만 비워 둔 문장을 통째로 말하기
// 채점하지 않고 넘어간 문장은 틀린 것으로 세지 않고 끝에서 다시 말할 수 있음. 앞 문장으로 돌아갈 수도 있음 (51차)
let fill = null; // 하던 문장 { id, queue, i, res 문장 → 첫 시도의 결과 ok · ng (없으면 아직 안 말함) }
function fillStep(l) {
  const box = $('#wbox'), start = cards => { fill = { id: l.id, queue: shuffle(cards), i: 0, res: new Map() }; };
  if (fill?.id !== l.id || fill.i >= fill.queue.length) start(l.cards);
  const show = () => {
    const f = fill, x = f.queue[f.i], n = f.queue.length, of = k => f.queue.filter(c => f.res.get(c) === k), ok = of('ok').length;
    const back = () => { f.i--; show(); scrollTo(0, 0); };
    if (!x) {
      const missed = of('ng'), skipped = of(undefined);
      box.innerHTML = `<div class="card center"><div class="big-emoji">${ok < n ? '✨' : '🎉'}</div><h2>${n}문장 중 ${ok}개 OK</h2>
        ${skipped.length ? `<p class="muted">아직 말하지 않은 문장이 ${skipped.length}개 있어요</p>` : ''}
        <div class="row center">${skipped.length ? `<button class="btn primary" id="fillSkipped">건너뛴 ${skipped.length}개 말하기</button>` : ''}${missed.length ? `<button class="btn ${skipped.length ? '' : 'primary'}" id="retry">틀린 ${missed.length}개만 다시</button>` : ''}<button class="btn" id="again">처음부터 다시</button></div>
        <button class="btn ghost tiny" id="fillPrev">← 이전 문장</button></div>
        ${missedHTML(missed.map(m => m.fill), null)}`;
      bindMissed(missed.map(m => m.fill), () => l.id);
      if (skipped.length) $('#fillSkipped').onclick = () => { f.queue = [...f.queue.filter(c => f.res.has(c)), ...skipped]; f.i = n - skipped.length; show(); };
      if (missed.length) $('#retry').onclick = () => { start(missed); show(); };
      $('#again').onclick = () => { start(l.cards); show(); };
      $('#fillPrev').onclick = back;
      return;
    }
    const others = (x.fill.w || []).filter(([w]) => w !== x.w), was = f.res.get(x);
    box.innerHTML = `<div class="deck-top"><span>${f.i + 1} / ${n}</span><span>OK <b id="fillOk">${ok}</b></span></div>
      <p class="guide">빈칸에 새 단어를 넣어서 문장 전체를 말해 보세요.</p>
      ${sentenceCard(x.fill.jp, x.fill.ko, { gap: x.gap, kind: 'drill', practice: false })}
      <div id="revTip" class="muted small">${was ? `이미 말한 문장이에요 · ${was === 'ok' ? '✅ OK' : '🔴 다시 볼 문장'}` : ''}</div>
      ${others.length ? wordBank('그 밖의 단어', others) : ''}
      <div class="bq-foot fill-foot"><button class="btn" id="fillPrev" ${f.i ? '' : 'disabled'}>← 이전 문장</button><button class="btn" id="fillNext"></button></div>`;
    const button = () => { // 아직 안 말했으면 "건너뛰기"로 보여서, 잘못 눌러 지나가지 않게
      const b = $('#fillNext'), said = f.res.has(x);
      b.classList.toggle('primary', said); b.textContent = !said ? '건너뛰기 →' : f.i + 1 < n ? '다음 문장 →' : '결과 보기';
    };
    const grade = g => { if (!f.res.has(x)) f.res.set(x, g); $('#fillOk').textContent = of('ok').length; button(); }; // 첫 시도만 점수에
    button();
    if (was) revealCard($('.sentence', box));
    bindSentenceCards({ root: box, lid: l.id, onGraded: (card, r) => {
      if (!card.isConnected) { if (!f.res.has(x)) f.res.set(x, r.grade === 'ok' ? 'ok' : 'ng'); return; } // 말하던 중 다음 문장으로 감
      grade(r.grade === 'ok' ? 'ok' : 'ng');
      if (r.grade !== 'ok') { say(x.fill.jp); $('#revTip').textContent = '👂 정답을 듣고 한 번 따라 말해 보세요.'; }
      else $('#revTip').textContent = f.res.get(x) === 'ok' ? '' : '👍 이번엔 OK! (점수는 첫 시도 기준)';
    } });
    $('.reveal', box)?.addEventListener('click', () => grade('ng'));
    $$('.words [data-say]', box).forEach(b => b.onclick = () => say(b.dataset.say)); bindWordChips(box, l.id);
    $('#fillPrev').onclick = back;
    $('#fillNext').onclick = () => { f.i++; show(); scrollTo(0, 0); };
  };
  show();
}

// ---------- 레벨 종합: 대화 빈칸 · 역할 말하기 · 점검표 (51차) ----------
// 대화와 빈칸은 reviews.js. 빈칸과 말한 줄의 가장 최근 결과를 store.gmarks[열쇠] = [o x, 때]에 적고, 진도와 점검표는 모두 이것으로 정함
//   빈칸의 열쇠는 빈칸의 key, 말한 줄의 열쇠는 줄의 key + 's'. 한 번 도는 동안에는 첫 시도만 적음
const gmark = k => store.gmarks[k]?.[0] || '', sayKey = x => x.key + 's';
const setGmark = (l, k, ok) => { store.gmarks[k] = [ok ? 'o' : 'x', Date.now()]; save(); afterProgress(l.id); };
const gapsOf = x => x.parts.filter(p => p.key);
// 레벨의 과마다 구문 상태: 빈칸을 틀린 것이 있으면 ✕, 빈칸은 맞혔지만 그 줄을 말하지 못했으면 △, 새 대화의 빈칸을 다 맞혔으면 ○
function gramStates(l) {
  const { fresh, past } = REVIEWS[l.id];
  return courseOf(l).lessons.filter(x => x !== l).map(lesson => {
    const qs = [...fresh, ...past].flatMap(t => t.lines.flatMap(x => gapsOf(x).filter(b => b.lid === lesson.id).map(b => ({ t, x, b })))), own = qs.filter(q => fresh.includes(q.t));
    const lines = list => [...new Map(list.map(q => [q.x.key, q])).values()], is = mk => q => gmark(sayKey(q.x)) === mk, done = own.filter(q => gmark(q.b.key) === 'o').length;
    const miss = qs.filter(q => gmark(q.b.key) === 'x'), stuck = lines(qs.filter(is('x')));
    return { lesson, qs, miss, stuck, done, n: own.length, said: lines(own.filter(is('o'))).length, sayN: lines(own).length, mk: miss.length ? 'x' : stuck.length ? 't' : done === own.length ? 'o' : '' };
  });
}
const weakGrams = l => gramStates(l).filter(g => /[tx]/.test(g.mk));
const gramName = id => `${lessonNum(lessonOf(id))}과 ${escapeHTML(lessonOf(id).pattern)}`;

// 소리: 여러 줄을 차례로. 다른 소리를 내거나 화면을 떠나면 멈춤
let rvPlay = 0;
async function hearLines(t, lines) {
  const no = ++rvPlay;
  for (const x of lines) {
    if (no !== rvPlay || !$('.rv-chat')) return;
    markHeard(t.lid, x.jp); await say(x.jp);
  }
}
// 대화 한 줄. open: 아직 비어 있는 빈칸들, now: 지금 고르는 빈칸, miss: 이번에 틀린 빈칸들
function talkLine(x, { open = [], now = '', miss = [], tag = '' } = {}) {
  const jp = x.parts.map(p => (!p.key ? toRubyHTML(p) : open.includes(p.key) ? `<span class="bq-gap ${p.key === now ? '' : 'later'}"></span>` : `<b class="core ${miss.includes(p.key) ? 'ng' : ''}">${toRubyHTML(p.w)}</b>`)).join('');
  return `<div class="rv-b sp${x.sp}"><span class="sp sp-${x.sp}">${x.sp}</span><div><div class="jp">${jp}</div><div class="ko">${escapeHTML(x.ko)}${tag}</div></div>${open.length ? '' : `<button class="btn icon tiny rv-say" data-k="${x.key}" aria-label="듣기">🔊</button>`}</div>`;
}
const bindTalkSay = (box, t) => $$('.rv-say', box).forEach(b => b.onclick = () => hearLines(t, [t.lines.find(x => x.key === b.dataset.k)]));
// 빈칸 하나: 보기 넷과 고른 뒤의 줄. st = { pick, opts }
function blankBox(b, st) {
  const opts = st.opts ??= shuffle([b.w, ...b.wrong]), ok = st.pick === b.w, len = Math.max(...opts.map(o => toSurface(o).length));
  return `<div class="quiz-opts bq-opts ${len > 7 ? 'long' : ''}">${opts.map((o, i) => `<button class="btn ${st.pick ? (o === b.w ? 'right' : o === st.pick ? 'wrong' : 'off') : ''}" data-o="${i}" ${st.pick ? 'disabled' : ''}><span class="jp">${toRubyHTML(o)}</span></button>`).join('')}</div>
    ${st.pick ? `<div class="bq-foot"><span class="grade ${ok ? 'ok' : 'ng'}" role="status">${ok ? '✅ 정답!' : '🔴 오답'} <small>${gramName(b.lid)}</small></span><button class="btn primary" id="rvGo">다음 →</button></div>
      ${ok ? '' : '<button class="btn ghost tiny" id="rvWhy">🤔 왜 안 되는지 AI에게 묻기</button>'}` : ''}`;
}
function bindBlank(box, l, q, st, { onPick, next }) {
  $$('[data-o]', box).forEach(el => el.onclick = () => {
    st.pick = st.opts[el.dataset.o];
    const ok = st.pick === q.b.w;
    logDay(store.days, q.t.lid, q.x.jp, ok ? 'ok' : 'ng'); setGmark(l, q.b.key, ok); onPick(ok);
  });
  if (!st.pick) return;
  $('#rvGo').onclick = next;
  if ($('#rvWhy')) $('#rvWhy').onclick = () => koQuestionModal(lessonOf(q.b.lid), q.x.jp, `빈칸에 「${toSurface(st.pick)}」를 넣으면 왜 안 돼요? 정답 「${toSurface(q.b.w)}」와 뭐가 달라요?`);
  $('#rvGo').focus({ preventScroll: true }); $('#rvGo').scrollIntoView({ block: 'nearest' });
}
// 내 차례 한 줄: 한국어를 보고 말하기. res: 줄의 key → { ok 첫 시도의 결과, r 마지막 채점, tip }
function turnBox(x, got) {
  return `<div class="rv-b me now"><span class="sp sp-${x.sp}">${x.sp}</span><div><small class="rv-turn">내 차례</small><div class="rv-cue">${escapeHTML(x.ko)}</div>${got ? `<div class="jp">${talkJp(x)}</div>` : ''}<div class="result">${got?.r ? resultHTML(got.r) : ''}</div>${got?.tip ? `<div class="muted small">${got.tip}</div>` : ''}</div></div>
    <div class="bq-foot rv-mic"><button class="btn mic ${got ? '' : 'primary'}" id="rvMic">🎤 ${got ? '다시 말하기' : '말하기'}</button>${got ? '<button class="btn icon" id="rvSay" aria-label="정답 듣기">🔊</button>' : '<button class="btn" id="rvShow">정답 보기</button>'}</div>`;
}
const talkJp = x => coreHTML(x.jp, { toSurface, toRubyHTML }) || toRubyHTML(x.jp);
function bindTurn(box, l, q, res, redraw) {
  const { t, x } = q, got = res.get(x.key), mic = $('#rvMic');
  const first = ok => { if (!res.has(x.key)) { res.set(x.key, { ok }); setGmark(l, sayKey(x), ok); } return res.get(x.key); };
  const again = () => { redraw(); if ($('#rvMic')) $('#rvMic').dataset.doneAt = Date.now(); }; // 끝내기를 누르려던 손이 다시 녹음을 켜지 않게
  mic.onclick = async () => {
    rvPlay++; stopSpeaking();
    const r = await attempt(x.jp, mic, $('.result', box), { alts: true, ko: x.ko });
    if (!r || !mic.isConnected) return; // 말하던 중 다른 줄로 감
    record(t.lid, x.jp, r.grade);
    const had = res.has(x.key), e = first(r.grade === 'ok');
    e.r = r; e.tip = r.grade !== 'ok' ? '👂 정답을 듣고 다시 말해 보세요.' : had && !e.ok ? '👍 이번엔 OK! (결과는 첫 시도 기준)' : '';
    again(); if (r.grade !== 'ok') hearLines(t, [x]);
  };
  if ($('#rvShow')) $('#rvShow').onclick = () => { first(false).tip = '정답을 봤어요. 듣고 따라 말해 보세요.'; redraw(); hearLines(t, [x]); };
  if ($('#rvSay')) $('#rvSay').onclick = () => hearLines(t, [x]);
  const ask = $('.why-ask', box);
  if (ask) ask.onclick = () => koQuestionModal(lessonOf(t.lid), x.jp, `한국어 문제는 "${x.ko}"인데, 제 답은 「${got.r.heard}」예요. 제 답도 맞는 표현인가요? 정답과 뭐가 달라요?`);
}
const rvTop = (left, list = '목록') => `<div class="deck-top"><span>${left}</span><button class="btn ghost tiny" id="lgList">${list}</button></div>`;
const pastCard = (n, done, what) => `<div class="card rv-past"><b>📚 지난 과 대화로 더 하기</b><div class="muted small">이 레벨의 지난 과에 나온 짧은 대화 ${n}편이에요. ${what} ${done}/${n}</div><button class="btn wide" id="rvPast">${!done ? '시작' : done < n ? '이어서 하기' : '처음부터 다시'} →</button></div>`;

// ① 대화 빈칸: 한 줄씩 나오고, 빈칸이 있는 줄에서 골라야 다음 줄이 나옴
let rvb = null; // { id, queue 대화들, past 지난 과 대화인지, i, n 지금 줄, k 그 줄의 몇 번째 빈칸, pick, opts, miss 이번에 틀린 빈칸, all 이번에 푼 빈칸 수 }
function talkStep(l) {
  const box = $('#wbox'), { fresh, past } = REVIEWS[l.id], redraw = () => talkStep(l), ok = t => blanksOf(t).filter(b => gmark(b.key) === 'o').length, seen = t => blanksOf(t).every(b => gmark(b.key));
  if (rvb?.id !== l.id) rvb = { id: l.id, queue: null };
  const s = rvb;
  // 다음 빈칸이 있는 줄까지. 빈칸이 없는 줄은 소리로 들려주고 지나감
  const move = from => { const t = s.queue[s.i]; let n = from; while (n < t.lines.length && !gapsOf(t.lines[n]).length) n++; Object.assign(s, { n, k: 0, pick: null, opts: null }); redraw(); hearLines(t, t.lines.slice(from, n)); };
  const open = i => { s.i = i; if (i < s.queue.length) { s.miss = s.miss.filter(k => !blanksOf(s.queue[i]).some(b => b.key === k)); move(0); } else redraw(); scrollTo(0, 0); };
  const start = (queue, i, isPast) => { Object.assign(s, { queue, past: isPast, miss: [], from: i }); open(i); };
  const startPast = () => { const left = past.filter(t => ok(t) < blanksOf(t).length); start(left.length ? left : past, 0, true); };
  const toList = () => { rvPlay++; stopSpeaking(); s.queue = null; redraw(); scrollTo(0, 0); };
  if (!s.queue) {
    const next = fresh.findIndex(t => !seen(t)), done = fresh.filter(seen).length;
    box.innerHTML = `<p class="guide">대화를 한 줄씩 보면서 빈칸에 들어갈 말을 고르세요. 이 레벨의 모든 구문이 나와요.</p>
      ${fresh.map((t, i) => `<button class="card lg rv-item ${seen(t) ? 'done' : ''}" data-t="${i}"><b>${i + 1}</b><span>${escapeHTML(t.lines[0].ko)}</span><small>${seen(t) ? `✓ ${ok(t)}/${blanksOf(t).length}` : `빈칸 ${blanksOf(t).length}개 ›`}</small></button>`).join('')}
      <button class="btn primary wide" id="rvStart">${next < 0 ? `다음 단계: ${stepName(l, 2)}` : `대화 ${next + 1} ${done ? '이어서 하기' : '시작'}`} →</button>
      ${pastCard(past.length, past.filter(t => ok(t) === blanksOf(t).length).length, '맞힌 대화')}`;
    $$('[data-t]', box).forEach(b => b.onclick = () => start(fresh, Number(b.dataset.t), false));
    $('#rvStart').onclick = () => (next < 0 ? go(`lesson/${l.id}/2`) : start(fresh, next, false));
    $('#rvPast').onclick = startPast;
    return;
  }
  const t = s.queue[s.i], name = s.past ? '지난 과 대화' : '대화';
  if (!t) { // 모두 끝
    const all = s.queue.slice(s.from).flatMap(blanksOf), weak = [...new Set(all.filter(b => s.miss.includes(b.key)).map(b => b.lid))];
    box.innerHTML = `${rvTop('<b>끝</b>')}<div class="card center"><div class="big-emoji">${weak.length ? '👏' : '🎉'}</div><h2>${s.past ? '지난 과 대화' : '새 대화'} 끝!</h2><p class="muted">빈칸 ${all.length}개 중 ${all.length - s.miss.length}개를 맞혔어요</p>
      ${weak.length ? `<div class="rv-weak">${weak.map(id => `<span class="mk-x">✕ ${gramName(id)}</span>`).join('')}</div><p class="muted small">점검표에서 이 구문만 다시 풀 수 있어요.</p>` : ''}
      <div class="row center"><button class="btn primary" id="rvNext">다음 단계: ${stepName(l, 2)} →</button>${s.past ? '' : '<button class="btn" id="rvPast">지난 과 대화로 더 하기</button>'}</div></div>`;
    $('#lgList').onclick = toList; $('#rvNext').onclick = () => { s.queue = null; go(`lesson/${l.id}/2`); };
    if ($('#rvPast')) $('#rvPast').onclick = startPast;
    return;
  }
  const end = s.n >= t.lines.length, x = t.lines[s.n], gaps = end ? [] : gapsOf(x), b = gaps[s.k], mine = blanksOf(t), wrong = mine.filter(v => s.miss.includes(v.key)), steps = mine.length, doneN = mine.findIndex(v => v === b);
  const empty = gaps.slice(s.pick ? s.k + 1 : s.k).map(g => g.key);
  box.innerHTML = `${rvTop(`<b>${name} ${s.i + 1}</b> / ${s.queue.length}${s.past ? ` · ${gramName(t.lid)}` : ''}`)}<div class="progress"><div style="width:${(end ? steps : doneN + (s.pick ? 1 : 0)) / steps * 100}%"></div></div>
    <div class="rv-chat">${t.lines.slice(0, s.n + 1).map((y, i) => talkLine(y, { open: i === s.n ? empty : [], now: b?.key, miss: s.miss })).join('')}</div>
    ${end ? `<div class="card rv-end"><span class="grade ${wrong.length ? 'ng' : 'ok'}" role="status">${wrong.length ? `빈칸 ${steps}개 중 ${steps - wrong.length}개 정답` : '✅ 빈칸을 다 맞혔어요!'}</span>${wrong.length ? `<div class="rv-weak">${[...new Set(wrong.map(v => v.lid))].map(id => `<span class="mk-x">✕ ${gramName(id)}</span>`).join('')}</div>` : ''}
        <div class="bq-foot"><button class="btn" id="rvAll">🔊 전체 듣기</button><button class="btn" id="rvAgain">다시</button><button class="btn primary" id="rvNext">${s.i + 1 < s.queue.length ? '다음 대화' : '결과 보기'} →</button></div></div>`
      : `<div class="rv-ask">${blankBox(b, s)}</div>`}`;
  bindTalkSay(box, t); $('#lgList').onclick = toList;
  if (end) {
    $('#rvAll').onclick = () => hearLines(t, t.lines); $('#rvAgain').onclick = () => open(s.i); $('#rvNext').onclick = () => open(s.i + 1);
    return $('.rv-end', box).scrollIntoView({ block: 'nearest' });
  }
  bindBlank(box, l, { t, x, b }, s, {
    onPick: right => { if (!right) s.miss.push(b.key); redraw(); if (s.k + 1 >= gaps.length) hearLines(t, [x]); },
    next: () => { if (s.k + 1 < gaps.length) { Object.assign(s, { k: s.k + 1, pick: null, opts: null }); return redraw(); } move(s.n + 1); },
  });
  if (!s.pick) $('.rv-ask', box).scrollIntoView({ block: 'nearest' });
}

// ② 역할 말하기: 상대의 말은 소리로 나오고, 내 차례는 한국어만 보고 말함. 한 줄마다 채점
let rvs = null; // { id, queue [{ t, sp }], past, i, n 지금 내 줄, res 이번에 말한 줄 }
const rolesOf = ts => ts.flatMap(t => [...new Set(t.lines.map(x => x.sp))].sort().map(sp => ({ t, sp, lines: t.lines.filter(x => x.sp === sp) })));
function roleStep(l) {
  const box = $('#wbox'), R = REVIEWS[l.id], fresh = rolesOf(R.fresh), past = rolesOf(R.past), redraw = () => roleStep(l);
  const all = (r, f) => r.lines.every(x => f(gmark(sayKey(x)))), ok = r => all(r, m => m === 'o'), seen = r => all(r, Boolean);
  if (rvs?.id !== l.id) rvs = { id: l.id, queue: null };
  const s = rvs;
  // 내 줄 차례로. 그 사이의 상대 말은 소리로 들려줌
  const move = from => { const { t, sp } = s.queue[s.i]; let n = from; while (n < t.lines.length && t.lines[n].sp !== sp) n++; s.n = n; redraw(); hearLines(t, t.lines.slice(from, n)); };
  const open = i => { s.i = i; if (s.queue[i]) { s.queue[i].lines.forEach(x => s.res.delete(x.key)); move(0); } else redraw(); scrollTo(0, 0); };
  const start = (queue, i, isPast) => { Object.assign(s, { queue, past: isPast, res: new Map(), from: i }); open(i); };
  const startPast = () => { const left = past.filter(r => !ok(r)); start(left.length ? left : past, 0, true); };
  const toList = () => { rvPlay++; stopSpeaking(); stopListening(); s.queue = null; redraw(); scrollTo(0, 0); };
  if (!s.queue) {
    const next = fresh.findIndex(r => !seen(r));
    box.innerHTML = `<p class="guide">한 사람을 맡아서 대화해요. 상대의 말을 듣고, 내 차례에는 한국어를 보고 일본어로 말하세요.</p>
      ${R.fresh.map((t, i) => `<div class="card lg rv-item"><b>${i + 1}</b><span>${escapeHTML(t.lines[0].ko)}</span><span class="rv-roles">${fresh.map((r, k) => (r.t !== t ? '' : `<button class="btn ${ok(r) ? 'mk-o' : seen(r) ? 'mk-t' : ''}" data-r="${k}" aria-label="대화 ${i + 1} ${r.sp} 역할${ok(r) ? ', 모두 OK' : seen(r) ? ', 다시 볼 줄 있음' : ''}">${r.sp}${ok(r) ? ' ✓' : seen(r) ? ' △' : ''}</button>`)).join('')}</span></div>`).join('')}
      <button class="btn primary wide" id="rvStart">${next < 0 ? `다음 단계: ${stepName(l, 3)}` : `대화 ${R.fresh.indexOf(fresh[next].t) + 1} · ${fresh[next].sp} 역할 ${fresh.some(seen) ? '이어서 하기' : '시작'}`} →</button>
      ${pastCard(past.length / 2, R.past.filter(t => t.lines.every(x => gmark(sayKey(x)) === 'o')).length, '모두 말한 대화')}`;
    $$('[data-r]', box).forEach(b => b.onclick = () => start(fresh, Number(b.dataset.r), false));
    $('#rvStart').onclick = () => (next < 0 ? go(`lesson/${l.id}/3`) : start(fresh, next, false));
    $('#rvPast').onclick = startPast;
    return;
  }
  const cur = s.queue[s.i], count = list => list.filter(x => s.res.get(x.key)?.ok).length;
  if (!cur) { // 모두 끝
    const lines = s.queue.slice(s.from).flatMap(r => r.lines), left = lines.filter(x => !s.res.has(x.key)).length, n = count(lines);
    box.innerHTML = `${rvTop('<b>끝</b>')}<div class="card center"><div class="big-emoji">${n < lines.length ? '👏' : '🎉'}</div><h2>${s.past ? '지난 과 대화' : '역할 말하기'} 끝!</h2><p class="muted">${lines.length}줄 중 ${n}줄 OK${left ? ` · 건너뛴 줄 ${left}개` : ''}</p>
      <div class="row center"><button class="btn primary" id="rvNext">다음 단계: ${stepName(l, 3)} →</button>${s.past ? '' : '<button class="btn" id="rvPast">지난 과 대화로 더 하기</button>'}</div></div>`;
    $('#lgList').onclick = toList; $('#rvNext').onclick = () => { s.queue = null; go(`lesson/${l.id}/3`); };
    if ($('#rvPast')) $('#rvPast').onclick = startPast;
    return;
  }
  const { t, sp, lines } = cur, end = s.n >= t.lines.length, x = t.lines[s.n], got = end ? null : s.res.get(x.key), me = lines.indexOf(x), after = s.queue[s.i + 1];
  const state = y => { const g = s.res.get(y.key); return y.sp !== sp ? '' : ` <span class="rv-me ${g ? (g.ok ? 'mk-o' : 'mk-x') : ''}">${g ? (g.ok ? '✅ 내가 말함' : '🔴 다시 볼 줄') : '건너뜀'}</span>`; };
  const prevMine = t.lines.map((y, i) => (y.sp === sp && i < s.n ? i : -1)).filter(i => i >= 0).at(-1) ?? -1;
  const back = () => { rvPlay++; stopSpeaking(); stopListening(); s.n = prevMine; redraw(); };
  box.innerHTML = `${rvTop(`<b>${s.past ? '지난 과 대화' : '대화'} ${new Set(s.queue.slice(0, s.i + 1).map(r => r.t)).size}</b> / ${new Set(s.queue.map(r => r.t)).size} · ${sp} 역할`)}<div class="progress"><div style="width:${(end ? lines.length : me) / lines.length * 100}%"></div></div>
    <div class="rv-chat">${t.lines.slice(0, s.n).map(y => talkLine(y, { tag: state(y) })).join('')}${end ? '' : turnBox(x, got)}</div>
    ${end ? `<div class="card rv-end"><span class="grade ${count(lines) < lines.length ? 'close' : 'ok'}" role="status">${sp} 역할 ${lines.length}줄 중 ${count(lines)}줄 OK</span>
        <div class="bq-foot"><button class="btn" id="rvAll">🔊 전체 듣기</button><button class="btn" id="rvAgain">다시</button><button class="btn primary" id="rvNext">${!after ? '결과 보기' : after.t === t ? `역할 바꾸기 (${after.sp})` : '다음 대화'} →</button></div>
        <button class="btn ghost tiny" id="rvPrev">← 앞줄로</button></div>`
      : `<div class="bq-foot rv-move"><button class="btn" id="rvPrev" ${prevMine < 0 ? 'disabled' : ''}>← 앞줄로</button><button class="btn ${got ? 'primary' : ''}" id="rvNext">${got ? '다음' : '건너뛰기'} →</button></div>`}`;
  bindTalkSay(box, t); $('#lgList').onclick = toList; $('#rvPrev').onclick = back;
  if (end) { $('#rvAll').onclick = () => hearLines(t, t.lines); $('#rvAgain').onclick = () => open(s.i); $('#rvNext').onclick = () => open(s.i + 1); }
  else { bindTurn(box, l, { t, x }, s.res, redraw); $('#rvNext').onclick = () => { stopListening(); move(s.n + 1); }; }
  $(end ? '.rv-end' : '.rv-move', box).scrollIntoView({ block: 'nearest' });
}

// ③ 점검표: 레벨의 과마다 ○△✕. △·✕인 구문만 다시 풀기 = 틀린 빈칸 + 같은 구문의 다른 빈칸 하나, 그다음 말하지 못한 줄
let rvc = null; // { id, queue [{ t, x, b }] b가 없으면 말하기, i, pick, opts, res }
function weakQueue(l) {
  const ws = weakGrams(l), other = ws.filter(g => g.mk === 'x').flatMap(g => shuffle(g.qs.filter(q => !g.miss.includes(q))).sort((a, b) => Boolean(gmark(a.b.key)) - Boolean(gmark(b.b.key))).slice(0, 1));
  return [...shuffle([...ws.flatMap(g => g.miss), ...other]), ...new Map(ws.flatMap(g => g.stuck).map(({ t, x }) => [x.key, { t, x }])).values()];
}
function checkStep(l) {
  const box = $('#wbox'), redraw = () => checkStep(l), start = () => { rvc = { id: l.id, queue: weakQueue(l), i: 0, pick: null, opts: null, res: new Map(), ok: 0 }; redraw(); scrollTo(0, 0); hearCtx(); };
  const hearCtx = () => { const q = rvc.queue[rvc.i], y = q && q.t.lines[q.t.lines.indexOf(q.x) - 1]; if (y) hearLines(q.t, [y]); };
  const quit = () => { rvPlay++; stopSpeaking(); stopListening(); rvc = null; lessonScreen(l.id, 3); scrollTo(0, 0); };
  if (rvc?.id === l.id) {
    const s = rvc, q = s.queue[s.i], n = s.queue.length;
    if (!q) {
      const left = weakGrams(l).length, right = s.ok + [...s.res.values()].filter(v => v.ok).length;
      box.innerHTML = `${rvTop('<b>다시 풀기 끝</b>', '점검표')}<div class="card center"><div class="big-emoji">${left ? '👏' : '🎉'}</div><h2>${n}개 중 ${right}개 정답</h2><p class="muted">${left ? `아직 △·✕인 구문이 ${left}개 있어요` : '△·✕인 구문이 없어요!'}</p>
        <div class="row center"><button class="btn primary" id="rvNext">점검표 보기</button>${left ? '<button class="btn" id="rvAgain">남은 구문 다시 풀기</button>' : ''}</div></div>`;
      $('#lgList').onclick = $('#rvNext').onclick = quit; if (left) $('#rvAgain').onclick = start;
      return;
    }
    const { t, x, b } = q, before = t.lines[t.lines.indexOf(x) - 1], got = s.res.get(x.key), next = () => { stopListening(); Object.assign(s, { i: s.i + 1, pick: null, opts: null }); redraw(); scrollTo(0, 0); hearCtx(); };
    box.innerHTML = `${rvTop(`<b>${b ? '빈칸' : '말하기'}</b> ${s.i + 1} / ${n}`, '그만하기')}<div class="progress"><div style="width:${(s.i + (s.pick || got && !b ? 1 : 0)) / n * 100}%"></div></div>
      <div class="rv-chat">${before ? talkLine(before) : ''}${b ? talkLine(x, { open: s.pick ? [] : [b.key], now: b.key, miss: s.pick && s.pick !== b.w ? [b.key] : [] }) : turnBox(x, got)}</div>
      ${b ? `<div class="rv-ask">${blankBox(b, s)}</div>` : `<div class="bq-foot rv-move"><button class="btn ${got ? 'primary' : ''}" id="rvNext">${got ? '다음' : '건너뛰기'} →</button></div>`}`;
    bindTalkSay(box, t); $('#lgList').onclick = quit;
    if (b) bindBlank(box, l, q, s, { onPick: ok => { if (ok) s.ok++; redraw(); hearLines(t, [x]); }, next });
    else { bindTurn(box, l, q, s.res, redraw); $('#rvNext').onclick = next; }
    return;
  }
  const gs = gramStates(l), weak = gs.filter(g => /[tx]/.test(g.mk)), none = gs.every(g => !g.mk && !g.done), cnt = mk => gs.filter(g => g.mk === mk).length;
  const mark = { o: '○', t: '△', x: '✕', '': '–' };
  box.innerHTML = `<div class="v-count"><span class="mk-o">○ ${cnt('o')}</span> <span class="mk-t">△ ${cnt('t')}</span> <span class="mk-x">✕ ${cnt('x')}</span> <span class="muted">아직 ${cnt('')}</span></div>
    <p class="guide">이 레벨에서 배운 구문이에요. 빈칸에서 틀리면 <b class="mk-x">✕</b>, 빈칸은 맞혔지만 말하기에서 틀리면 <b class="mk-t">△</b>, 다 맞히면 <b class="mk-o">○</b>예요. 누르면 그 과로 가요.</p>
    ${weak.length ? `<button class="btn primary wide" id="rvWeak">△·✕ 구문만 다시 풀기 (${weak.length}개) →</button>` : none ? '<button class="btn primary wide" id="rvFirst">대화 빈칸부터 풀기 →</button>' : ''}
    <div class="rv-rows">${gs.map(g => { const bad = [...new Map([...g.miss, ...g.stuck].map(q => [q.x.key, q.x])).values()].slice(0, 2);
      return `<button class="card rv-row ${g.mk ? 'mk-' + g.mk : ''}" data-l="${g.lesson.id}"><span class="num">${lessonNum(g.lesson)}</span><span class="rv-g"><b>${escapeHTML(g.lesson.pattern)}</b><small>${escapeHTML(g.lesson.ko)}</small>${bad.map(x => `<span class="rv-bad jp">${talkLineJp(x, g.lesson.id)}</span>`).join('')}<small class="rv-n">빈칸 ${g.done}/${g.n} · 말하기 ${g.said}/${g.sayN}</small></span><b class="rv-mk" aria-label="${{ o: '잘함', t: '말하기에서 틀림', x: '빈칸에서 틀림', '': '아직' }[g.mk]}">${mark[g.mk]}</b></button>`; }).join('')}</div>`;
  if ($('#rvWeak')) $('#rvWeak').onclick = start;
  if ($('#rvFirst')) $('#rvFirst').onclick = () => go(`lesson/${l.id}/1`);
  $$('[data-l]', box).forEach(b => b.onclick = () => go(`lesson/${b.dataset.l}/0`));
}
const talkLineJp = (x, lid) => x.parts.map(p => (!p.key ? toRubyHTML(p) : p.lid === lid ? `<b>${toRubyHTML(p.w)}</b>` : toRubyHTML(p.w))).join('');

// ---------- 모은 문장 화면 ----------
let savedQuiz = true; // true: 한국어만 보고 일본어로 말하기 (기본)
function memoBox(x) {
  return `<div class="memo">
    <button class="btn ghost tiny memoBtn">📝 ${x.memo ? '메모 수정' : '메모'}</button>
    ${x.memo ? `<div class="memo-text">${escapeHTML(x.memo)}</div>` : ''}
    <textarea class="memo-in" rows="2" hidden placeholder="예: つ 발음이 약함, 끝을 올려 읽기">${escapeHTML(x.memo || '')}</textarea></div>`;
}
function savedScreen() {
  const list = store.saved;
  if (!list.length) {
    render(`<h1>⭐ 모은 문장</h1><div class="card center"><div class="big-emoji">⭐</div>
      <p>아직 모은 문장이 없어요.</p><p class="muted small">수업·복습 화면의 문장 카드에서 ☆를 누르면 여기에 모여요. 대화문은 💬 옆의 ☆로 A·B를 한 세트로 저장해요.</p></div>`);
    return;
  }
  const accOf = x => { const s = x.lid ? statOf(x.lid, x.jp) : null; return s && s.n ? `기록: OK ${s.ok}/${s.n}` : ''; };
  // 정렬·필터 (선택은 기억)
  const sort = store.ui.savedSort || 'new', filter = store.ui.savedFilter || 'all';
  const SORTS = { new: '최근 추가순', old: '오래된 순', lesson: '과 순서', ko: '가나다순' };
  const FILTERS = { all: '전체', sent: '문장', dialog: '대화', memo: '메모 있음', weak: '정확도 낮음' };
  const lessonIdx = x => { const i = ALL.findIndex(l => l.id === x.lid); return i < 0 ? 1e9 : i; };
  const koOf = x => x.dialog ? x.dialog[0][2] : x.ko || '';
  const weak = x => { const s = x.lid && !x.dialog ? statOf(x.lid, x.jp) : null; return s && s.n > 0 && s.ok / s.n < WRONG_AT - 1e-9; };
  const view = list.map((x, i) => ({ x, i }))
    .filter(({ x }) => filter === 'all' || (filter === 'sent' && !x.dialog) || (filter === 'dialog' && x.dialog) || (filter === 'memo' && x.memo) || (filter === 'weak' && weak(x)))
    .sort((a, b) => sort === 'old' ? (a.x.at || 0) - (b.x.at || 0)
      : sort === 'lesson' ? lessonIdx(a.x) - lessonIdx(b.x) || (a.x.at || 0) - (b.x.at || 0)
      : sort === 'ko' ? koOf(a.x).localeCompare(koOf(b.x), 'ko')
      : (b.x.at || 0) - (a.x.at || 0));
  render(`<h1>⭐ 모은 문장 <span class="muted small">${list.length}개</span></h1>
    <button class="btn primary wide" id="mTest">📝 복습 테스트 (무작위 10문제)</button>
    <div class="row"><button class="btn ${savedQuiz ? 'primary' : ''}" id="mQuiz">한→일로 말하기</button><button class="btn ${savedQuiz ? '' : 'primary'}" id="mView">보면서 따라 말하기</button></div>
    <div class="sortbar"><span class="small muted">정렬</span>${Object.entries(SORTS).map(([k, t]) => `<button class="chip ${k === sort ? 'on' : ''}" data-sort="${k}">${t}</button>`).join('')}</div>
    <div class="sortbar"><span class="small muted">보기</span>${Object.entries(FILTERS).map(([k, t]) => `<button class="chip ${k === filter ? 'on' : ''}" data-filter="${k}">${t}</button>`).join('')}</div>
    <p class="guide">${savedQuiz ? '한국어를 보고 일본어로 말해 보세요. 틀리면 정답을 들려줘요.' : '🔊로 듣고 🎤로 따라 말하세요.'} ★를 누르면 목록에서 지울 수 있어요.</p>
    ${view.length ? '' : `<div class="card center muted">"${FILTERS[filter]}"에 해당하는 문장이 없어요.</div>`}
    ${view.map(({ x, i }) => {
      const l = lessonOf(x.lid);
      const label = l ? lessonLabel(l) : '';
      if (x.dialog) return `<div class="saved-item" data-i="${i}">${dialogBlock(x.dialog, { idx: label ? label + ' · ' : '', koMode: 'show', hideJp: savedQuiz, extra: memoBox(x) })}</div>`;
      return `<div class="saved-item" data-i="${i}">${sentenceCard(x.jp, x.ko, { hideJp: savedQuiz, sp: x.sp, ctx: x.ctx, kind: x.kind, idx: label, acc: accOf(x), note: '' }).replace(/<\/div>\s*$/, memoBox(x) + '</div>')}</div>`;
    }).join('')}`);
  $('#mTest').onclick = () => go('savedtest');
  $('#mView').onclick = () => { savedQuiz = false; savedScreen(); };
  $('#mQuiz').onclick = () => { savedQuiz = true; savedScreen(); };
  $$('[data-sort]').forEach(b => b.onclick = () => { store.ui.savedSort = b.dataset.sort; save(); savedScreen(); });
  $$('[data-filter]').forEach(b => b.onclick = () => { store.ui.savedFilter = b.dataset.filter; save(); savedScreen(); });
  // 메모
  $$('.saved-item').forEach(box => {
    const x = list[box.dataset.i];
    const btn = $('.memoBtn', box), inp = $('.memo-in', box);
    btn.onclick = () => { inp.hidden = !inp.hidden; if (!inp.hidden) inp.focus(); };
    inp.oninput = () => { const now = store.saved.find(y => y.jp === x.jp) || x; now.memo = inp.value; now.memoAt = Date.now(); save(); }; // 동기화 뒤에는 항목이 새것으로 바뀌어 있음
    inp.onblur = () => savedScreenKeepScroll();
  });
  bindDialogStars(main, null, key => list.find(x => x.jp === key)?.dialog || []);
  bindSentenceCards({
    onGraded: (card, r) => {
      const x = list.find(i => i.jp === card.dataset.jp);
      const lid = x?.lid || list.find(i => i.dialog?.some(d => d[1] === card.dataset.jp))?.lid;
      if (lid) record(lid, card.dataset.jp, r.grade);
      const acc = $('.acc', card);
      if (x && acc) acc.textContent = accOf(x);
      if (savedQuiz && r.grade !== 'ok') { revealCard(card); say(card.dataset.jp); }
    },
  });
}
function savedScreenKeepScroll() { const y = window.scrollY; savedScreen(); window.scrollTo(0, y); }

// ---------- 모은 문장 복습 테스트 ----------
// 한국어 → 일본어로 말하기, 한 문장씩. 대화는 전체가 한 문제. 첫 시도만 점수로 기록.
const TEST_HINTS = 2; // 복습과 모은 문장 테스트 한 번(10문제)에 쓸 수 있는 단어 힌트 수
const TEST_LISTENS = 1; // 테스트·복습 한 번에 답하기 전 들을 수 있는 횟수 (듣고 따라 하면 맞아 버리므로)
function savedTestScreen() {
  const pool = store.saved.map(x => x.dialog ? { lines: x.dialog, lid: x.lid } : { jp: x.jp, ko: x.ko, sp: x.sp || '', ctx: x.ctx || '', lid: x.lid });
  if (!pool.length) { render(`<h1>📝 복습 테스트</h1><div class="card center"><div class="big-emoji">⭐</div><p>모은 문장이 없어요.</p></div>`); return; }
  speakTest({ queue: shuffle(pool).slice(0, 10), title: '모은 문장 복습', hints: TEST_HINTS, again: savedTestScreen, exitText: '모은 문장', exit: 'saved' });
}

// 결과 화면의 "다시 볼 문장": 듣고 말하며 바로 복습할 수 있는 문장 카드
// labels: 여러 과가 섞인 테스트에서는 문장마다 어느 과인지 적음
const fromHTML = lid => {
  const l = lessonOf(lid), f = !l && lid?.startsWith('F-') && FORMS.find(x => 'F-' + x.id === lid);
  return l ? `<div class="from"><b>${lessonLabel(l)}</b> ${escapeHTML(l.pattern)}</div>` : f ? `<div class="from"><b>활용 연습</b> ${escapeHTML(f.title)}</div>` : '';
};
const missedHTML = (list, lidOf = null) => list.length ? `<h2>다시 볼 문장 <span class="muted small">${list.length}개</span></h2>
  <p class="guide">🔊로 듣고 따라 말해 보세요. ☆를 누르면 모은 문장에 저장돼요.</p>
  ${list.map((c, i) => `<div class="missed" data-i="${i}">${lidOf ? fromHTML(lidOf(c)) : ''}${c.lines ? dialogBlock(c.lines, { koMode: 'show' }) : sentenceCard(c.jp, c.ko, { sp: c.sp, ctx: c.ctx, koRuby: c.koRuby })}</div>`).join('')}` : '';
const bindMissed = (list, lidOf) => $$('.missed').forEach(box => {
  const c = list[box.dataset.i];
  bindSentenceCards({ root: box, lid: lidOf(c) });
  if (c.lines) bindDialogStars(box, lidOf(c), () => c.lines);
});
// 테스트에서 답하기 전에는 듣기(🔊·🐢)를 합쳐서 max번만. 정답이 보인 뒤에는 마음껏 들을 수 있음
function limitListen(cards, label, { max, used, use }) {
  const hidden = card => $('.jp', card).classList.contains('hidden-jp');
  const draw = () => {
    const left = max - used();
    label.textContent = left > 0 ? `🔊 답하기 전 듣기: ${left}번 남음` : '🔊 듣기를 다 썼어요 (답한 뒤에는 들을 수 있어요)';
    cards.forEach(card => $$('.play, .slow', card).forEach(b => b.classList.toggle('spent', left <= 0 && hidden(card))));
  };
  cards.forEach(card => {
    $$('.play, .slow', card).forEach(b => {
      const play = b.onclick;
      b.onclick = () => {
        if (hidden(card)) {
          if (used() >= max) return toast(`답하기 전에는 테스트 한 번에 ${max}번만 들을 수 있어요`);
          use(); draw();
        }
        play();
      };
    });
    new MutationObserver(draw).observe($('.jp', card), { attributes: true, attributeFilter: ['class'] });
  });
  draw();
}

// ---------- 과 테스트: 예문·분석과 같은 유형의 새 문장 (tests.js) ----------
function lessonTestScreen(id) {
  const l = lessonOf(id);
  if (!l || !TESTS[id]) return go('');
  // 지난번에 끝낸 세트의 다음 세트 (예전 기록에는 set이 없음 = 1세트)
  const last = store.tests[id];
  const set = last ? ((last.set || 0) + 1) % TESTS[id].length : 0;
  const own = new Set((l.words || []).map(([w]) => toSurface(w))); // 단어 수업: 이 과에서 배운 단어는 "낯선 단어"로 미리 보여주지 않음
  speakTest({
    queue: shuffle(TESTS[id][set].map(x => ({ ...x, w: unfamiliar(linesOf(x).map(y => y[1]), id, x.w).filter(([w]) => !own.has(toSurface(w))), lid: id }))), hints: TEST_HINTS, labels: false, markLid: id, title: `${lessonLabel(l)} 테스트 ${set + 1}세트`, pattern: l.words || l.pattern.includes('종합') ? '' : l.pattern,
    again: () => lessonTestScreen(id), againText: '다른 세트 풀기',
    ...(fromLesson ? { exitText: '수업으로', exit: fromLesson.slice(1) } : { exitText: '수업 목록', exit: '' }),
    onFinish: (ok, n) => { store.tests[id] = { ok, n, at: Date.now(), set }; save(); },
  });
}

// ---------- 레벨 복습 테스트: 그 레벨에서 배운 과의 "바꿔 말하기" 문장과 예문 대화를 섞어서 ----------
const LEVEL_Q = 10, LEVEL_DIALOGS = 2; // 10문제 중 대화는 2개
const openedLessons = L => L.lessons.filter(l => l.id in store.lastStep || store.progress[l.id] || store.heard[l.id]);
const levelTestBtn = L => {
  const t = store.tests['LV' + L.id];
  return `<button class="btn wide level-test" data-lt="${L.id}">🎲 ${L.name} 복습 테스트 <small>${openedLessons(L).length ? '배운 과에서 ' : ''}랜덤 ${LEVEL_Q}문제${t ? ` · 지난번 ${t.ok}/${t.n}` : ''}</small></button>`;
};
const bindLevelTestBtn = () => $$('.level-test').forEach(b => b.onclick = () => go('leveltest/' + b.dataset.lt));
const levelAsked = new Set(); // 앱을 켠 뒤 이미 낸 문제: 다시 할 때 새 문제부터
// 과를 돌아가며 한 문제씩 뽑아서 한 과에 몰리지 않게
function mixQueue(from) {
  const pick = (itemsOf, count) => {
    const pools = shuffle(from).map(l => shuffle(itemsOf(l)));
    const all = [];
    for (let k = 0; pools.some(p => p[k]); k++) pools.forEach(p => p[k] && all.push(p[k]));
    const key = x => x.jp || dialogKey(x.lines);
    const got = all.sort((a, b) => levelAsked.has(key(a)) - levelAsked.has(key(b))).slice(0, count);
    got.forEach(x => levelAsked.add(key(x)));
    return got;
  };
  const dialogs = pick(l => l.examples.filter(e => e.lines).map(e => ({ lines: e.lines, lid: l.id })), LEVEL_DIALOGS);
  const drills = pick(l => l.drills.map(d => ({ jp: d.jp, ko: d.ko, lid: l.id })), LEVEL_Q - dialogs.length);
  return shuffle([...dialogs, ...drills]);
}
function levelTestScreen(n) {
  const L = COURSES.find(x => x.id === n);
  if (!L) return go('');
  const opened = openedLessons(L), from = opened.length ? opened : L.lessons;
  speakTest({
    queue: mixQueue(from), hints: TEST_HINTS,
    title: `${L.name} 복습 · ${from.length < L.lessons.length ? `배운 ${from.length}과` : `${from.length}과 전체`}에서`,
    again: () => levelTestScreen(n), againText: '다른 문제 풀기',
    ...(fromLesson ? { exitText: '수업으로', exit: fromLesson.slice(1) } : { exitText: '수업 목록', exit: '' }),
    onFinish: (ok, cnt) => { store.tests['LV' + L.id] = { ok, n: cnt, at: Date.now() }; save(); },
  });
}

// 어려운 수업으로 표시한 과만 섞어서 (lv: 0 모두, 2 "아직 안 돼요"만)
function markTestScreen(lv) {
  const from = markedLessons(lv);
  if (!from.length) return go('review');
  speakTest({
    queue: mixQueue(from), hints: TEST_HINTS, title: `어려운 수업 복습 · ${from.length}개 과에서`,
    again: () => markTestScreen(lv), againText: '다른 문제 풀기', exitText: '복습 화면', exit: 'review',
  });
}

// ---------- 단어 힌트: 한국어 문장에서 단어를 누르면 일본어 사전형을 보여줌 (hints.js) ----------
function bindHints(card, c, { max, used, use }) {
  const chunks = hintChunks(c.ko, c.jp);
  if (!chunks.some(x => x.word)) return;
  const ko = $('.ko', card);
  ko.classList.add('hintable');
  ko.innerHTML = chunks.map((x, i) => x.word ? `<button class="hw" data-i="${i}">${escapeHTML(x.t)}</button>` : escapeHTML(x.t)).join('');
  const box = document.createElement('div');
  box.className = 'hint-box';
  box.innerHTML = '<div class="small muted"></div><div class="chips"></div>';
  ko.after(box);
  const shown = () => !$('.jp', card).classList.contains('hidden-jp'); // 정답이 이미 보이면 힌트 수를 쓰지 않음
  const draw = () => {
    const left = max - used();
    box.firstChild.textContent = shown() ? '💡 단어를 누르면 일본어 사전형이 보여요' : left > 0 ? `💡 모르는 단어를 누르면 일본어가 보여요 · 남은 힌트 ${left}/${max}` : `💡 힌트 ${max}개를 다 썼어요`;
    ko.classList.toggle('used-up', left <= 0 && !shown());
  };
  draw();
  box.addEventListener('redraw', draw); // 대화 문제에서는 A·B가 힌트 수를 같이 씀
  new MutationObserver(draw).observe($('.jp', card), { attributes: true, attributeFilter: ['class'] });
  $$('.hw', ko).forEach(b => b.onclick = () => {
    if (b.classList.contains('on')) return;
    if (!shown()) {
      if (used() >= max) return toast(`힌트 ${max}개를 다 썼어요`);
      use();
    }
    const x = chunks[b.dataset.i];
    b.classList.add('on');
    const chip = document.createElement('button');
    chip.className = 'chip hint-word';
    chip.innerHTML = `<small>${escapeHTML(x.t)}</small> <b>${toRubyHTML(x.word)}</b> 🔊`;
    chip.onclick = () => { if (!$('.listening')) say(x.word.replace(' / ', '、').replace('〜', '')); };
    box.lastChild.appendChild(chip);
    $$('.hint-box').forEach(b => b.dispatchEvent(new Event('redraw')));
  });
}

// ---------- 말하기 테스트 공용 ----------
// 대화 한 문제. star: 대화 전체를 모은 문장에 저장하는 ☆
function dialogTestHTML(lines, star = false) {
  const key = dialogKey(lines), on = isSaved(key);
  return `<div class="card dialog" data-key="${escapeHTML(key)}"><span class="idx">💬 대화 · ${lines.length}줄을 모두 말하면 한 문제</span>${star ? `<button class="btn icon dstar ${on ? 'on' : ''}" title="대화 전체를 모은 문장에 저장">${on ? '★' : '☆'}</button>` : ''}
    ${lines.map(([sp, jp, ko]) => sentenceCard(jp, ko, { hideJp: true, sp, practice: false, noStar: true })).join('')}</div>`;
}
const skipOK = graded => !graded.some(g => g !== null) || !graded.includes(null) || confirm('아직 말하지 않은 줄이 있어요. 다음으로 넘어갈까요?\n(넘어가면 틀린 문제로 남아요)');
// queue: [{ jp, ko, sp, ctx, lid, w }] 또는 대화 { lines: [[sp, jp, ko], …], lid, w } = 한 문제, 모든 줄을 맞혀야 OK. onFinish는 처음 한 바퀴의 점수만 받음 ("틀린 것만 다시"는 제외). onItem(문제, 맞음)은 한 문제를 끝까지 답할 때마다
function speakTest({ queue, title, again, againText = '한 번 더', exitText, exit, onFinish = null, onItem = null, hints = 0, pattern = '', labels = true, markLid = '' }) {
  const missed = [];
  let hintsUsed = 0, listensUsed = 0;
  const pat = pattern ? `<div class="test-pat"><span class="small muted">핵심 구문</span> <b>${escapeHTML(pattern)}</b></div>` : '';
  let correct = 0;
  const show = i => {
    if (i >= queue.length) {
      if (onFinish) onFinish(correct, queue.length);
      render(`<div class="card center"><div class="big-emoji">${correct === queue.length ? '🎉' : '✨'}</div><div class="muted small">${escapeHTML(title)}</div>${pat}<h2>${queue.length}문제 중 ${correct}개 OK</h2>
        <div class="row center">${missed.length ? `<button class="btn primary" id="retry">틀린 ${missed.length}개만 다시</button>` : ''}<button class="btn ${missed.length ? '' : 'primary'}" id="again">${typeof againText === 'function' ? againText() : againText}</button><button class="btn" id="exit">${exitText}</button>${exit ? '<button class="btn" id="toList">수업 목록</button>' : ''}</div></div>
        ${markLid ? markBoxHTML(markLid) : ''}
        ${missedHTML(missed, labels ? c => c.lid : null)}`);
      bindMarkBox();
      bindMissed(missed, c => c.lid || null);
      if (missed.length) $('#retry').onclick = () => speakTest({ queue: shuffle(missed), title, again, againText, exitText, exit, onItem, hints, pattern, labels, markLid });
      $('#again').onclick = again; $('#exit').onclick = () => go(exit);
      if (exit) $('#toList').onclick = () => go('');
      return;
    }
    const c = queue[i];
    render(`<div class="muted small">${i + 1} / ${queue.length} · ${escapeHTML(title)} · 한국어 → 일본어로 말하기 · OK ${correct}</div>${pat}
      <div class="small muted" id="listenLeft"></div>
      ${c.w?.length ? wordBank('낯선 단어', c.w) : ''}
      ${c.lines ? dialogTestHTML(c.lines) : sentenceCard(c.jp, c.ko, { hideJp: true, sp: c.sp, ctx: c.ctx, koRuby: c.koRuby, practice: false, noStar: true })}
      <div id="revTip" class="muted small"></div>
      <div class="nav"><span></span><button class="btn primary" id="nextCard">다음 →</button></div>`);
    $$('.words [data-say]').forEach(b => b.onclick = () => say(b.dataset.say));
    bindWordChips(main, c.lid);
    const cards = $$('.sentence', main);
    if (hints && !c.koRuby) cards.forEach(card => bindHints(card, { jp: card.dataset.jp, ko: card.dataset.ko }, { max: hints, used: () => hintsUsed, use: () => { hintsUsed++; } }));
    const graded = cards.map(() => null); // 줄마다 첫 시도만
    const answered = () => { if (onItem && !graded.includes(null)) onItem(c, graded.every(g => g === 'ok')); }; // "다음"을 누르기 전에 창을 닫아도 남게
    bindSentenceCards({
      onGraded: (card, r) => {
        const k = cards.indexOf(card), jp = card.dataset.jp;
        if (graded[k] === null) { graded[k] = r.grade; if (c.lid) record(c.lid, jp, r.grade); answered(); }
        const rest = graded.filter(g => g === null).length;
        if (r.grade !== 'ok') { revealCard(card); say(jp); $('#revTip').textContent = '👂 정답을 듣고 한 번 따라 말해 보세요.'; }
        else $('#revTip').textContent = graded[k] !== 'ok' ? '👍 이번엔 OK! (점수는 첫 시도 기준)' : rest ? '👍 좋아요. 나머지 줄도 말해 보세요.' : '';
      },
    });
    limitListen(cards, $('#listenLeft'), { max: TEST_LISTENS, used: () => listensUsed, use: () => { listensUsed++; } });
    cards.forEach((card, k) => $('.reveal', card).addEventListener('click', () => { if (graded[k] === null) { graded[k] = 'ng'; answered(); } }));
    $('#nextCard').onclick = () => {
      if (!skipOK(graded)) return;
      if (onItem && graded.includes(null) && graded.some(g => g)) onItem(c, false); // 일부 줄만 답하고 넘어감
      if (graded.every(g => g === 'ok')) correct++; else missed.push(c);
      show(i + 1);
    };
  };
  show(0);
}

// ---------- 단어장 ----------
// 주소: vocab 첫 화면 / vocab/today 오늘의 단어 / vocab/test/n5 테스트 고르기 / vocab/test/n5/go 테스트 / vocab/pairs 헷갈리는 단어 / vocab/pairs/jita/1 세트 / vocab/pairs/again 다시 볼 쌍 / vocab/hard 자꾸 틀리는 말 / vocab/mine 내 단어장 / vocab/n5 전체 / vocab/n5/3 3묶음 / vocab/n5/hard △·✕만
function vocabRoute() {
  const [, k, sub, step] = location.hash.replace(/^#\/?/, '').split('/');
  if (WORDLISTS[k]) return sub ? wordGroupScreen(k, sub) : wordListScreen(k);
  return k === 'today' ? todayScreen() : k === 'test' ? (step ? testRun(sub) : testStart(sub)) : k === 'pairs' ? (sub ? pairScreen(sub, Number(step) || 1) : pairHome()) : k === 'hard' ? hardScreen() : k === 'mine' ? vocabScreen() : vocabHome();
}
const vocabTabs = on => `<div class="v-tabs">${[['mine', '내 단어장', store.vocab.length], ...Object.entries(WORDLISTS).map(([k, L]) => [k, L.name, L.items.length])]
  .map(([k, name, n]) => `<button class="${k === on ? 'on' : ''}" data-tab="${k}" aria-pressed="${k === on}">${name} <small>${n}</small></button>`).join('')}</div>`;
const bindVocabTabs = () => $$('[data-tab]').forEach(b => b.onclick = () => go('vocab/' + b.dataset.tab));
const markCount = marks => { const n = k => marks.filter(m => m === k).length; return `<span class="mk-o">○ ${n('o')}</span> <span class="mk-t">△ ${n('t')}</span> <span class="mk-x">✕ ${n('x')}</span> <span class="muted">표시 안 함 ${n('')}</span>`; };
const omxHTML = mk => `<div class="omx">${Object.entries(VMARKS).map(([k, [s, name]]) => `<button class="mk-${k} ${mk === k ? 'on' : ''}" data-mk="${k}" aria-label="${name}">${s}</button>`).join('')}</div>`;
let vocabHide = false; // true: 뜻을 가리고 한 줄씩 외우기
// 외우기 표시: o 외움 / t 애매 / x 모름
const VMARKS = { o: ['○', '외웠어요'], t: ['△', '애매해요'], x: ['✕', '몰라요'] };
const VSORTS = {
  at: { name: '추가한 순서', asc: '오래된 것부터', desc: '최근 것부터', first: 'desc' },
  lesson: { name: '과별', asc: '앞 과부터', desc: '뒤 과부터', first: 'asc' },
  mark: { name: '△ · ✕만', asc: '△부터', desc: '✕부터', first: 'desc' },
};
// 예문에서 그 단어의 한자만 발음을 가릴 수 있게 표시 (.r-hide). 四人의 人처럼 붙여 쓴 말은 그 덩어리를 가림
function exHideHTML(jp, x) {
  const html = toRubyHTML(jp), re = /<ruby>([^<]*)<rt>([^<]*)<\/rt>/g, ks = toSurface(x.w).match(/[一-鿿々]+/g) || [], read = readsOf(x.w, x.r)[0].replace('〜', '');
  const all = [...html.matchAll(re)], near = all.filter(([, k]) => ks.some(q => k.includes(q) || q.includes(k)));
  const pick = [all.filter(([, k]) => ks.includes(k)), near.filter(([, , r]) => r.includes(read)), near].find(m => m.length) || [];
  return html.replace(re, (m, k, r) => pick.some(p => p[1] === k && p[2] === r) ? `<ruby class="r-hide">${k}<rt>${r}</rt>` : m);
}
// 그 단어만 비운 예문. 정답을 보면 빈칸에 단어가 나옴. 못 찾으면 ''
function blankHTML(x) {
  const g = splitWord(x.jp, x.w, x.r); if (!g) return '';
  const word = `<span class="gap"><span>${toRubyHTML(g.word)}</span></span>`;
  return toRubyHTML(g.before) + (g.cut ? `<span class="g-cut">${g.cut[0]}<span class="gap"></span>${g.cut[1]}</span><span class="g-full">${word}</span>` : word) + toRubyHTML(g.after);
}
// 뜻 가리고 외우기: 한자만 → 누르면 예문(.hint) → 한 번 더 누르면 발음과 뜻 → 다시 가림
// sayRead: 단어 수업. 한자만 → 발음(.read, 소리도 남) → 뜻과 예문
function stepRow(card, sayRead = null) {
  const c = card.classList;
  if (!c.contains('hide')) c.add('hide');
  else if (sayRead) { if (!c.contains('read') && $('.w-read', card)) { c.add('read'); sayRead(); } else c.remove('hide', 'read'); }
  else if (!c.contains('hint') && $('.vex', card)) c.add('hint');
  else c.remove('hide', 'hint');
}
const READ_GUIDE = '한자만 보고 발음과 뜻을 떠올려 보세요. 줄을 누르면 발음이, 한 번 더 누르면 뜻과 예문이 보여요. 둘 다 떠올렸으면 ○, 발음을 보고 뜻이 떠올랐으면 △, 모르면 ✕를 누르세요.';
const HIDE_GUIDE = '한자만 보고 발음과 뜻을 떠올려 보세요. 줄을 누르면 예문이, 한 번 더 누르면 발음과 뜻이 보여요. 둘 다 떠올렸으면 ○, 예문을 보고 짐작했으면 △, 모르면 ✕를 누르세요.';
const vocabWordHTML = x => { const surf = toSurface(x.w), read = x.r || (surf !== x.w ? toReading(x.w) : ''); return `${escapeHTML(x.r ? x.w : surf)}${read ? ` <small class="muted w-read">${escapeHTML(read)}</small>` : ''}`; };
const vocabSay = x => (x.r ? x.r.split('/')[0] : toReading(x.w));
function vocabScreen() {
  const list = store.vocab.map(x => ({ ...x, k: wkey(x) })), mkOf = x => wmarkOf(x.k);
  if (!list.length) {
    render(`<h1>📒 단어장</h1>${vocabTabs('mine')}<div class="card center"><div class="big-emoji">📒</div>
      <p>아직 저장한 단어가 없어요.</p><p class="muted small">수업의 한자·단어 모음에서 단어 옆 ☆를 누르면, 그 단어가 쓰인 예문과 함께 여기에 저장돼요. 다른 과에서 같은 단어를 만나면 그 과의 예문도 아래에 더해져요.</p></div>`);
    bindVocabTabs();
    return;
  }
  const key = store.ui.vocabSort in VSORTS ? store.ui.vocabSort : 'at', dir = store.ui['vocabDir_' + key] || VSORTS[key].first;
  const sign = dir === 'asc' ? 1 : -1, idx = x => { const i = ALL.findIndex(l => l.id === x.lid); return i < 0 ? 1e9 : i; };
  const by = { at: x => x.at || 0, lesson: idx, mark: x => mkOf(x) === 'x' ? 1 : 0 }[key];
  const view = list.filter(x => key !== 'mark' || /[tx]/.test(mkOf(x))).sort((a, b) => sign * (by(a) - by(b)) || (b.at || 0) - (a.at || 0));
  const count = () => markCount(list.map(mkOf));
  const exHTMLs = (x, hide) => vocabExamples(x).map((e, j) => { const l = lessonOf(e.lid); return `<div class="vex"><button class="btn icon tiny vexplay" data-j="${j}">🔊</button><span class="jp">${hide && !j ? exHideHTML(e.jp, x) : toRubyHTML(e.jp)}</span>${l ? `<span class="src">${lessonLabel(l)}</span>` : ''}<div class="ko small">${escapeHTML(e.ko)}</div></div>`; });
  // 과별로 볼 때는 과가 바뀌는 곳에 과 이름
  const from = (x, i) => { if (key !== 'lesson' || (i && view[i - 1].lid === x.lid)) return ''; const l = lessonOf(x.lid); return `<div class="v-from"><b>${l ? lessonLabel(l) : '기타'}</b> ${l ? escapeHTML(l.pattern) : ''}</div>`; };
  render(`<h1>📒 단어장</h1>${vocabTabs('mine')}
    <button class="btn primary wide" id="vQuiz">📝 테스트하기</button>
    <div class="row"><button class="btn ${vocabHide ? 'primary' : ''}" id="vHide">🙈 뜻 가리고 외우기</button><button class="btn ${vocabHide ? '' : 'primary'}" id="vShow">뜻 보기</button></div>
    <div class="sortbar"><span class="small muted">정렬</span>${Object.entries(VSORTS).map(([k, s]) => `<button class="chip ${k === key ? 'on' : ''}" data-sort="${k}">${s.name}</button>`).join('')}</div>
    <div class="sortbar"><span class="small muted">순서</span>${['asc', 'desc'].map(d => `<button class="chip ${d === dir ? 'on' : ''}" data-dir="${d}">${d === 'asc' ? '↑ 오름차순' : '↓ 내림차순'} <small>${VSORTS[key][d]}</small></button>`).join('')}</div>
    <div class="v-count" id="vCount">${count()}</div>
    <p class="guide">${vocabHide ? HIDE_GUIDE + ' 같은 것을 다시 누르면 지워져요. 표시한 단어는 "오늘의 단어"에서 다시 나와요.' : '단어를 누르면 발음, 예문 🔊로 예문을 들어요.'}</p>
    ${view.length ? '' : '<div class="card center muted">△나 ✕로 표시한 단어가 없어요.</div>'}
    ${view.map((x, i) => vocabHide ? `${from(x, i)}<div class="card vocab vline hide mk-${mkOf(x) || 'n'}" data-i="${i}">
        <div class="vq"><button class="vword">${vocabWordHTML(x)}</button><span class="vmean">${escapeHTML(x.m)}</span></div>
        ${omxHTML(mkOf(x))}
        ${(([one = '', ...more]) => one + (more.length ? `<details><summary class="small muted">예문 더 보기 (${more.length})</summary>${more.join('')}</details>` : ''))(exHTMLs(x, true))}</div>`
      : `${from(x, i)}<div class="card vocab" data-i="${i}">
        <div class="vrow"><button class="vword">${vocabWordHTML(x)}</button>
          <span class="vmean">${escapeHTML(x.m)}</span>${mkOf(x) ? `<span class="mk-${mkOf(x)}" title="${VMARKS[mkOf(x)][1]}"><b>${VMARKS[mkOf(x)][0]}</b></span>` : ''}
          <button class="btn icon vdel on" title="단어장에서 빼기">★</button></div>
        ${exHTMLs(x).join('')}</div>`).join('')}`);
  bindVocabTabs();
  $('#vQuiz').onclick = () => go('vocab/test/mine');
  $('#vHide').onclick = () => { vocabHide = true; keepScroll(vocabScreen); };
  $('#vShow').onclick = () => { vocabHide = false; keepScroll(vocabScreen); };
  $$('[data-sort]').forEach(b => b.onclick = () => { store.ui.vocabSort = b.dataset.sort; save(); keepScroll(vocabScreen); });
  $$('[data-dir]').forEach(b => b.onclick = () => { store.ui['vocabDir_' + key] = b.dataset.dir; save(); keepScroll(vocabScreen); });
  $$('.vocab').forEach(card => {
    const x = view[card.dataset.i];
    const exs = vocabExamples(x);
    const hidden = () => card.classList.contains('hide');
    if (vocabHide) { card.onclick = () => stepRow(card); if ($('.vex', card)) $('.vex', card).onclick = e => { if (!hidden()) e.stopPropagation(); }; }
    $('.vword', card).onclick = e => { if (hidden()) return; e.stopPropagation(); say(vocabSay(x)); };
    $$('.vexplay', card).forEach(p => p.onclick = e => { e.stopPropagation(); say(exs[p.dataset.j].jp); });
    if ($('details', card)) $('details', card).onclick = e => e.stopPropagation();
    // 표시해도 목록 순서는 그대로 둠 (다음에 열거나 정렬을 누르면 바뀜)
    $$('[data-mk]', card).forEach(b => b.onclick = e => {
      e.stopPropagation();
      const mk = mkOf(x) === b.dataset.mk ? '' : b.dataset.mk;
      setMark(x.k, mk); save();
      card.className = `card vocab vline mk-${mk || 'n'}`;
      $$('[data-mk]', card).forEach(y => y.classList.toggle('on', y.dataset.mk === mk));
      $('#vCount').innerHTML = count();
    });
    if ($('.vdel', card)) $('.vdel', card).onclick = e => {
      e.stopPropagation();
      if (!confirm(`「${toSurface(x.w)}」(${x.m})를 단어장에서 지울까요?\n저장된 예문도 함께 지워져요.`)) return;
      removeVocab(x.w); toast('단어장에서 뺐어요');
      keepScroll(vocabScreen);
    };
  });
}

// ---------- 오늘의 단어 ----------
// 복습할 단어(날이 된 것) 테스트 → 새 단어 고르기(외울게요 / 이미 알아요) → 고른 단어 카드 → 끝
const WORD_GOALS = [5, 10, 15], WORD_MAX = 50; // 하루 새 단어 수, 복습이 이보다 많은 날에는 새 단어를 쉼
const wordGoal = () => WORD_GOALS.includes(store.ui.wordGoal) ? store.ui.wordGoal : 10;
// 열쇠 → 카드에 보일 단어. 단어 수업에만 있는 단어도 넣고, 나머지는 내 단어장에서 찾음
const WORD_BY = new Map([...ALL.flatMap(l => (l.cards || []).map(c => ({ ...c, from: lessonLabel(l) }))), ...Object.values(WORDLISTS).flatMap(L => L.items.map(x => ({ ...x, from: L.name })))].map(x => [x.w, x]));
function wordFinder() {
  const mine = new Map(store.vocab.map(x => [wkey(x), x]));
  return k => {
    const x = WORD_BY.get(k) || mine.get(k); if (!x) return null;
    return WORD_BY.has(k) ? { ...x, lv: '', k } : { w: x.w, r: x.r, m: x.m, ...(({ jp = '', ko = '' } = {}) => ({ jp, ko }))(vocabExamples(x)[0]), from: '내 단어장', k };
  };
}
const wordsWhere = test => { const find = wordFinder(); return Object.entries(store.wmarks).filter(([k, e]) => test(e, k)).map(([k]) => find(k)).filter(Boolean); };
const waiting = e => !e[0] && e[6] === dayStart(); // 오늘 골라 놓고 아직 카드로 외우지 않은 새 단어
const dueWords = () => wordsWhere((e, k) => (isDue(e) || testSeen(k)?.[1] === 0) && !waiting(e)); // 오늘 테스트에서 ✕를 누르고 아직 다시 못 맞힌 단어도
const hardWords = () => wordsWhere(isHard);
const newWords = () => Object.values(WORDLISTS).flatMap(L => L.items).filter(x => isNew(store.wmarks[x.w]));
const pickedToday = () => Object.values(store.wmarks).filter(e => e[6] === dayStart());
// 오늘 할 일: due 복습, left 더 고를 새 단어, fresh 새 단어 (골라 놓은 것까지), rest 복습이 많아서 새 단어를 쉬는 날 (그날 가장 많았던 복습 수로 정함)
function wordPlan() {
  const due = dueWords().length, day = dayKey(), load = store.ui.wordLoad?.day === day ? store.ui.wordLoad.n : 0;
  if (due > load) { store.ui.wordLoad = { day, n: due }; save(); }
  const rest = Math.max(due, load) > WORD_MAX;
  const left = rest ? 0 : Math.min(newWords().length, Math.max(0, wordGoal() - pickedToday().length));
  return { due, rest, left, fresh: left + pickedToday().filter(waiting).length };
}
// 막대는 ○△✕를 누른 단어 수의 비율 그대로. 남은 자리는 표시 안 한 단어 (47차)
const markBarHTML = marks => `<span class="wl-bar">${['o', 't', 'x'].map(k => `<i class="mk-${k}" style="width:${marks.filter(m => m === k).length / marks.length * 100}%"></i>`).join('')}</span>`;
const listMarks = k => WORDLISTS[k].items.map(x => wmarkOf(x.w));
function vocabHome() {
  const p = wordPlan(), hard = hardWords().length, on = run?.day === dayKey() && (run.stage === 'review' ? run.t.d.queue.length || p.fresh : run.stage !== 'end');
  render(`<h1>📒 단어장</h1>
    <div class="card"><h2 class="td-title">오늘의 단어</h2>
      <div class="td-nums"><span>복습할 단어<b>${p.due}</b></span><span>새 단어<b>${p.fresh}</b></span></div>
      ${p.due || p.fresh || on ? `<button class="btn primary wide" id="tdGo">${on ? '이어서 하기' : '시작하기'}</button>` : `<p class="center">오늘 단어는 다 했어요 👏</p>${newWords().length ? '<button class="btn wide" id="tdMore">새 단어 5개 더 하기</button>' : ''}`}
      ${p.rest ? `<p class="muted small">복습이 ${WORD_MAX}개를 넘어서 오늘은 새 단어를 쉬어요.</p>` : ''}</div>
    <div class="td-goal"><span class="small muted">하루 새 단어</span>${WORD_GOALS.map(n => `<button class="chip ${n === wordGoal() ? 'on' : ''}" data-goal="${n}" aria-pressed="${n === wordGoal()}">${n}개</button>`).join('')}</div>
    ${Object.keys(WORDLISTS).map(k => `<button class="card wb" data-to="vocab/${k}"><span class="wb-text"><b>${WORDLISTS[k].name} <small class="muted">${WORDLISTS[k].items.length}</small></b><small class="muted">전체 보기 ›</small></span>${markBarHTML(listMarks(k))}<span class="v-count">${markCount(listMarks(k))}</span></button>`).join('')}
    <div class="row td-links"><button class="btn" data-to="vocab/test">📝 단어 테스트</button><button class="btn" data-to="vocab/pairs">🔀 헷갈리는 단어</button></div>
    <div class="row td-links"><button class="btn" data-to="vocab/mine">⭐ 내 단어장 ${store.vocab.length}</button><button class="btn" data-to="vocab/hard">🔁 자꾸 틀리는 말 ${hard}</button></div>
    <p class="muted small">○△✕를 누른 단어는 모두 여기서 복습해요. 단어 수업과 내 단어장에서 누른 것도 들어와요. ○를 누를 때마다 1일, 3일, 7일, 14일, 30일 뒤로 늘어나요.</p>`);
  if ($('#tdGo')) $('#tdGo').onclick = () => go('vocab/today');
  if ($('#tdMore')) $('#tdMore').onclick = () => { moreWords(); go('vocab/today'); };
  $$('[data-goal]').forEach(b => b.onclick = () => { store.ui.wordGoal = Number(b.dataset.goal); save(); keepScroll(vocabHome); });
  $$('[data-to]').forEach(b => b.onclick = () => go(b.dataset.to));
}

// 하던 것. stage: review 복습 (t 테스트) · pick 새 단어 고르기 · learn 고른 단어 카드 · end 끝. picked 골라서 외울 단어 · extra "5개 더"로 고를 수, got 그중 고른 수
let run = null;
const wordDeck = xs => ({ dir: store.ui.wordDir === 'b' ? 'b' : 'a', queue: shuffle(xs), total: xs.length, first: {} });
const startWords = () => { run = { day: dayKey(), stage: 'review', t: newTest(dueWords()), d: null, picked: wordsWhere(waiting), extra: 0, got: 0, last: null }; };
const moreWords = () => { run = { day: dayKey(), stage: 'pick', d: null, picked: wordsWhere(waiting), extra: 5, got: 0, last: null }; };
// 다음에 나오는 날
const whenText = e => { const n = Math.round((e[3] - dayStart()) / DAY); return !e[3] ? '다 외웠어요' : n <= 1 ? '내일 다시' : `${n}일 뒤에`; };
function todayScreen() {
  if (run?.day !== dayKey() || run.stage === 'end') startWords();
  drawToday();
}
function drawToday() {
  const need = () => run.extra ? run.extra - run.got : wordPlan().left;
  if (run.stage === 'review' && !run.t.xs.length) run.stage = 'pick';
  if (run.stage === 'review') return drawTest(run.t, '오늘의 단어 · 복습', drawToday, miss => [
    [need() > 0 && newWords().length ? '새 단어 고르기 →' : run.picked.length ? '새 단어 외우기 →' : '끝내기 →', () => { run.stage = 'pick'; drawToday(); }],
    miss.length && [moreText(miss), () => { run.t = newTest(miss, true); drawToday(); }],
  ]);
  if (run.stage === 'pick' && (need() <= 0 || !newWords().length)) endPick();
  if (run.stage === 'learn' && !run.d.queue.length) run.stage = 'end';
  if (run.stage === 'end') return wordsDone();
  if (run.stage === 'pick') return pickWord();
  const d = run.d; // 고른 새 단어 외우기: 테스트가 아니라 처음 외우는 것이라, △도 조금 뒤에 다시 나옴
  render(`<div class="td-head"><b>새 단어 외우기</b><span class="sortbar">${dirChips(d.dir)}</span></div><div id="wbox"></div>`);
  $$('[data-dir]').forEach(b => b.onclick = () => { store.ui.wordDir = d.dir = b.dataset.dir; save(); drawToday(); }); // 남은 카드부터 바뀐 방향으로
  runDeck($('#wbox'), d, {
    read: true,
    head: (d, x) => `<span>새 단어 <b>${d.total - d.queue.length + 1}</b> / ${d.total}</span><span>${escapeHTML(x.from)}</span>`,
    when: (x, mk, first) => mk !== 'o' ? '조금 뒤 다시' : whenText(first ? nextMark(baseOf(x.k), mk) : store.wmarks[x.k]),
    onMark: (x, mk, first) => { if (first) setMark(x.k, mk); logDay(store.days, 'W-list', x.k, mk === 'o' ? 'ok' : 'ng'); save(); },
    onDone: drawToday,
  });
}
function endPick() { run.stage = run.picked.length ? 'learn' : 'end'; run.d = wordDeck(run.picked); }
function pickWord() {
  const x = wordFinder()(newWords()[0].w), goal = run.extra || wordGoal(), n = run.extra ? run.got : pickedToday().length;
  render(`<div class="td-head"><b>새 단어 고르기</b>${run.last ? '<button class="btn tiny" id="pUndo">↶ 방금 단어 되돌리기</button>' : ''}</div>
    <div class="deck-top"><span>새 단어 <b>${n + 1}</b> / ${goal}</span><span>${escapeHTML(x.from)}</span></div>
    <div class="progress"><div style="width:${n / goal * 100}%"></div></div>
    <div class="card flash"><button class="btn icon tiny f-say" aria-label="발음 듣기">🔊</button><div>${wordFace(x)}</div><div class="f-back"><b class="f-mean">${escapeHTML(x.m)}</b></div>
      <div class="vex"><button class="btn icon tiny vexplay" aria-label="예문 듣기">🔊</button><span class="jp">${toRubyHTML(x.jp)}</span><div class="ko small">${escapeHTML(x.ko)}</div></div></div>
    <div class="deck-btns"><button class="btn" id="pKnow">이미 알아요<small>30일 뒤에 한 번만 확인</small></button><button class="btn primary" id="pPick">외울게요<small>오늘 카드에 넣기</small></button></div>
    <button class="btn ghost wide" id="pStop">${run.picked.length ? `그만 고르고 ${run.picked.length}개 외우기` : '오늘은 새 단어 쉬기'}</button>`);
  const sayWord = () => say(vocabSay(x).replace('〜', ''));
  $('.flash').onclick = sayWord; $('.vexplay').onclick = e => { e.stopPropagation(); say(x.jp); }; $('.vex').onclick = e => e.stopPropagation();
  const choose = (e, picked) => { run.last = { k: x.k, picked }; if (picked) { run.picked.push(x); run.got++; } putMark(x.k, e); drawToday(); };
  $('#pKnow').onclick = () => choose(knowMark(), false);
  $('#pPick').onclick = () => choose(pickMark(), true);
  $('#pStop').onclick = () => { endPick(); drawToday(); };
  if ($('#pUndo')) $('#pUndo').onclick = () => { if (run.last.picked) { run.picked.pop(); run.got--; } putMark(run.last.k, nextMark(null, '')); run.last = null; drawToday(); };
}
function wordsDone() {
  const words = Object.keys(store.days[dayKey()]?.['W-list'] || {}).length, fresh = pickedToday().filter(e => !waiting(e)).length, hard = hardWords();
  const days = ['내일', '모레', '글피'].map((t, i) => [t, wordsWhere(e => e[3] >= dayStart(i ? i + 1 : 0) && e[3] < dayStart(i + 2)).length]), max = Math.max(1, ...days.map(x => x[1]));
  render(`<div class="card center"><div class="big-emoji">🎉</div><h2>오늘 단어 끝!</h2><p class="muted">복습 ${Math.max(0, words - fresh)}개 · 새 단어 ${fresh}개</p></div>
    <div class="card"><b>앞으로 복습할 단어</b>${days.map(([t, n]) => `<div class="td-day"><span>${t}</span><i><em style="width:${n / max * 100}%"></em></i><b>${n}개</b></div>`).join('')}</div>
    ${hard.length ? `<div class="card"><b>자꾸 틀리는 말</b>${hard.slice(0, 4).map(x => `<div class="w-miss mk-x"><b>✕</b><span>${vocabWordHTML(x)}</span><span>${escapeHTML(x.m)}</span></div>`).join('')}<button class="btn wide" id="tdHard">모두 보기 (${hard.length})</button></div>` : ''}
    <div class="row center">${newWords().length ? '<button class="btn" id="tdMore">새 단어 5개 더 하기</button>' : ''}<button class="btn primary" id="tdHome">단어장</button></div>`);
  if ($('#tdHard')) $('#tdHard').onclick = () => go('vocab/hard');
  if ($('#tdMore')) $('#tdMore').onclick = () => { moreWords(); drawToday(); };
  $('#tdHome').onclick = () => go('vocab');
}

// ---------- 단어 테스트 (47차) ----------
// "오늘의 단어"의 복습, 공부한 단어, N5·N4의 △·✕, 내 단어장이 모두 같은 화면과 규칙을 씀
// 규칙: ○ 통과 / △ 이번 테스트에서 빠지고 내일 다시 / ✕ 세 장 뒤에 다시. 표시는 처음 누른 것만 남김 (✕ 뒤에 ○를 눌러도 ✕ → 내일 다시)
// 푸는 방법: card 카드 (스스로 ○△✕) · pick 객관식 (맞으면 ○, 틀리면 ✕, 맞혀도 애매하면 △ 버튼). 마지막에 고른 것을 기억함
// 오늘 끝낸 단어는 store.rev[오늘]['w:단어'] = [때, 끝냈으면 1, 0]에 적어서, 나갔다 오거나 다른 기기에서 열어도 남은 단어부터 나옴
const TEST_NS = [10, 20, 0], TEST_BACK = { x: 3 }; // 한 번에 풀 개수 (0 모두)
const testSeen = k => store.rev[dayKey()]?.['w:' + k];
const weakIn = k => WORDLISTS[k].items.filter(x => /[tx]/.test(wmarkOf(x.w))).map(x => ({ ...x, k: x.w, from: WORDLISTS[k].name }));
const WORD_TESTS = {
  all: { name: '공부한 단어', home: 'vocab', words: () => wordsWhere(e => !waiting(e) && (isLearning(e) || isKnown(e))), none: '아직 공부한 단어가 없어요. "오늘의 단어"에서 먼저 외워 보세요.' },
  ...Object.fromEntries(Object.entries(WORDLISTS).map(([k, L]) => [k, { name: `${L.name} △ · ✕`, home: `vocab/${k}/hard`, words: () => weakIn(k), none: `${L.name} 단어장에 △나 ✕로 표시한 단어가 없어요.` }])),
  mine: { name: '내 단어장', home: 'vocab/mine', words: () => { const find = wordFinder(); return store.vocab.map(x => find(wkey(x))).filter(Boolean); }, none: '내 단어장에 저장한 단어가 없어요. 수업에서 단어 옆 ☆를 눌러 보세요.' },
};
const testWords = src => WORD_TESTS[src].words().filter(x => !isResting(store.wmarks[x.k]));
const testLeft = src => testWords(src).filter(x => !testSeen(x.k)?.[1]);
const testSize = n => Math.min(n, (TEST_NS.includes(store.ui.testN) ? store.ui.testN : 20) || n);
let wtest = null; // 하던 테스트 { src, xs, again, day, d }
// again: 다시 연습. 오늘 이미 표시한 단어라서 기록하지 않음
function newTest(xs, again = false) {
  const first = again ? {} : Object.fromEntries(xs.filter(x => testSeen(x.k)).map(x => [x.w, 'x'])); // ✕를 누르고 나갔던 단어
  return { xs, again, day: dayKey(), d: { ...wordDeck(xs), first } };
}
function startTest(src, again = false) {
  const xs = shuffle(again ? testWords(src) : testLeft(src)), miss = again ? [] : xs.filter(x => testSeen(x.k));
  wtest = { src, ...newTest([...miss, ...xs.filter(x => !miss.includes(x))].slice(0, testSize(xs.length)), again) }; // ✕를 누르고 나갔던 단어부터
}
const testOn = src => wtest?.src === src && wtest.day === dayKey() && wtest.d.queue.length > 0;
const moreText = miss => `△ · ✕ ${miss.length}개 더 연습`;
const chipsHTML = (name, on, xs) => xs.map(([v, t, n]) => `<button class="chip ${v === on ? 'on' : ''}" data-${name}="${v}" aria-pressed="${v === on}">${t}${n === undefined ? '' : ` <small>${n}</small>`}</button>`).join('');
const dirChips = dir => chipsHTML('dir', dir, [['a', '일본어 → 뜻'], ['b', '뜻 → 일본어']]);
const testWay = () => store.ui.testWay === 'pick' ? 'pick' : 'card', wayChips = () => chipsHTML('way', testWay(), [['card', '카드'], ['pick', '객관식']]);

// 시작 화면: 어떤 단어로, 어떻게, 몇 개
function testStart(s) {
  const src = WORD_TESTS[s] ? s : WORD_TESTS[store.ui.testSrc] ? store.ui.testSrc : 'all', T = WORD_TESTS[src], all = testWords(src).length, left = testLeft(src).length, on = testOn(src), way = testWay();
  const size = TEST_NS.includes(store.ui.testN) ? store.ui.testN : 20, set = (k, v) => { store.ui[k] = v; save(); keepScroll(() => testStart(src)); };
  render(`<h1>📝 단어 테스트</h1>
    <div class="card t-start">
      <div class="t-row"><b>어떤 단어로</b><div class="sortbar">${chipsHTML('src', src, Object.keys(WORD_TESTS).map(k => [k, WORD_TESTS[k].name, k === src ? left : testLeft(k).length]))}</div></div>
      <div class="t-row"><b>푸는 방법</b><div class="sortbar">${wayChips()}</div><small class="muted">${way === 'pick' ? '넷 중에서 골라요. 맞혀도 애매하면 △를 눌러요.' : '떠올려 보고, 맞았는지 스스로 ○△✕를 눌러요.'}</small></div>
      <div class="t-row"><b>방향</b><div class="sortbar">${dirChips(store.ui.wordDir === 'b' ? 'b' : 'a')}</div></div>
      <div class="t-row"><b>한 번에</b><div class="sortbar">${chipsHTML('n', size, TEST_NS.map(n => [n, n ? n + '개' : '모두']))}</div></div>
      ${on ? `<button class="btn primary wide" id="tOn">이어서 하기 (${wtest.d.queue.length}개 남음)</button>` : ''}
      ${left ? `<button class="btn ${on ? '' : 'primary'} wide" id="tGo">${on ? '새로 시작하기' : '시작하기'} (${testSize(left)}개)</button>`
        : all ? `<p class="center">오늘은 다 했어요 👏<br><small class="muted">△ · ✕는 내일 다시 나와요.</small></p><button class="btn wide" id="tAgain">한 번 더 연습하기 (${testSize(all)}개)</button><p class="muted small center">연습에서는 ○△✕ 표시가 바뀌지 않아요.</p>`
        : `<p class="center muted">${T.none}</p>`}
    </div>
    <p class="t-rule"><span class="mk-o"><b>○</b> 통과</span><span class="mk-t"><b>△</b> 내일 다시</span><span class="mk-x"><b>✕</b> 조금 뒤 다시</span></p>`);
  $$('[data-src]').forEach(b => b.onclick = () => { store.ui.testSrc = b.dataset.src; save(); history.replaceState(null, '', '#vocab/test/' + b.dataset.src); keepScroll(() => testStart(b.dataset.src)); });
  $$('[data-way]').forEach(b => b.onclick = () => set('testWay', b.dataset.way));
  $$('[data-dir]').forEach(b => b.onclick = () => { if (on) wtest.d.dir = b.dataset.dir; set('wordDir', b.dataset.dir); });
  $$('[data-n]').forEach(b => b.onclick = () => set('testN', Number(b.dataset.n)));
  const run = () => go(`vocab/test/${src}/go`);
  if ($('#tOn')) $('#tOn').onclick = run;
  if ($('#tGo')) $('#tGo').onclick = () => { startTest(src); run(); };
  if ($('#tAgain')) $('#tAgain').onclick = () => { startTest(src, true); run(); };
}
function testRun(src) {
  if (!testOn(src)) { src = WORD_TESTS[src] ? src : 'all'; history.replaceState(null, '', '#vocab/test/' + src); return testStart(src); } // 새로고침했거나 다 푼 뒤에 돌아온 경우
  drawTest(wtest, WORD_TESTS[src].name + (wtest.again ? ' · 연습' : ''), () => testRun(src), miss => {
    const left = testLeft(src).length;
    return [
      left && !wtest.again && [`다음 ${testSize(left)}개 (${left}개 남음)`, () => { startTest(src); testRun(src); }],
      miss.length && [moreText(miss), () => { wtest = { src, ...newTest(miss, true) }; testRun(src); }],
      ['끝내기', () => go(WORD_TESTS[src].home)],
    ];
  });
}
// 문제 화면과 결과 화면. t: newTest로 만든 것, redraw: 이 화면 다시 그리기, next(△·✕ 단어들): 결과 화면의 버튼 [[글자, 할 일]] (첫 버튼이 진하게)
function drawTest(t, title, redraw, next) {
  const { d, xs, again } = t, { ask } = d, answered = ask?.pick && ask.x === d.queue[0];
  if (!again) d.queue = d.queue.filter(x => (answered && x === ask.x) || !testSeen(x.k)?.[1]); // 다른 기기나 다른 테스트에서 먼저 끝낸 단어는 뺌
  render(`<div class="td-head"><b>📝 ${title}</b></div><div class="sortbar t-way">${wayChips()}<i></i>${dirChips(d.dir)}</div><div id="wbox"></div>`);
  const turn = f => { if (d.ask?.pick) passCard(d, d.ask.mk, TEST_BACK); f(); save(); redraw(); }; // 방법이나 방향을 바꾸면 다음 문제부터
  $$('[data-way]').forEach(b => b.onclick = () => turn(() => { store.ui.testWay = b.dataset.way; }));
  $$('[data-dir]').forEach(b => b.onclick = () => turn(() => { store.ui.wordDir = d.dir = b.dataset.dir; }));
  (testWay() === 'pick' ? runPick : runDeck)($('#wbox'), d, {
    hint: true, back: TEST_BACK,
    head: (d, x) => `<span>단어 <b>${d.total - d.queue.length + 1}</b> / ${d.total}</span><span>${escapeHTML(x.from)}</span>`,
    when: (x, mk, first) => mk === 'x' ? '조금 뒤 다시' : again ? '다음 단어로' : mk === 'o' && first ? passText(nextMark(baseOf(x.k), 'o')) : '내일 다시',
    onMark: (x, mk, first, fix) => {
      if (again) return;
      if (first) setMark(x.k, mk);
      (store.rev[dayKey()] ??= {})['w:' + x.k] = [Date.now(), mk === 'x' ? 0 : 1, 0];
      if (!fix) logDay(store.days, 'W-list', x.k, mk === 'o' ? 'ok' : 'ng');
      save();
    },
    onDone: () => {
      const n = mk => xs.filter(x => d.first[x.w] === mk).length, miss = xs.filter(x => /[tx]/.test(d.first[x.w] || '')), btns = next(miss).filter(Boolean);
      $('.t-way').remove();
      $('#wbox').innerHTML = `<div class="card center"><div class="big-emoji">${miss.length ? '✨' : '🎉'}</div><h2>${xs.length}개 중 ${n('o')}개 ○</h2><p class="muted">△ ${n('t')}개 · ✕ ${n('x')}개${miss.length && !again ? '<br>△ · ✕는 내일 다시 나와요' : ''}</p>
        <div class="t-end">${btns.map(([text], i) => `<button class="btn wide ${i ? '' : 'primary'}" data-i="${i}">${text}</button>`).join('')}</div></div>${missedWordsHTML(miss.map(x => [x, d.first[x.w]]))}`;
      $$('.t-end [data-i]').forEach(b => b.onclick = btns[b.dataset.i][1]);
    },
  });
}
const passText = e => { const n = Math.round((e[3] - dayStart()) / DAY); return !e[3] ? '다 외웠어요' : `통과 · ${n <= 1 ? '내일' : `${n}일 뒤`}`; };
// 객관식: 넷 중에 고르기. d와 opts는 runDeck과 같음. d.ask = { x, opts 보기 넷, first 이번에 처음 묻는 단어인지, pick 고른 보기, mk 남은 표시 }
const WORD_POOLS = Object.values(WORDLISTS).map(L => L.items);
function runPick(box, d, opts) {
  const x = d.queue[0], { onMark, onDone, head, when } = opts, a = d.dir === 'a', redraw = () => runPick(box, d, opts);
  if (!x) return onDone(d);
  if (d.ask?.x !== x) d.ask = { x, opts: choicesFor(x, WORD_POOLS, w => !!store.wmarks[w]), first: !(x.w in d.first) };
  const q = d.ask, { pick } = q, ok = pick === x, vague = q.mk === 't', word = o => o.r ? (pick ? vocabWordHTML(o) : escapeHTML(o.w)) : toRubyHTML(o.w);
  const long = q.opts.some(o => a ? o.m.length > 14 : toSurface(o.w).length > 7);
  box.innerHTML = `<div class="deck-top">${head(d, x)}</div>
    <div class="progress"><div style="width:${(d.total - d.queue.length) / d.total * 100}%"></div></div>
    <p class="guide">${a ? '이 단어의 뜻을 고르세요.' : '이 뜻의 단어를 고르세요.'}</p>
    <div class="card bq ${pick ? 'done' : ''}"><div class="lq">${a ? `<span class="jp">${word(x)}</span>` : escapeHTML(x.m)}</div>
      <div class="quiz-opts bq-opts ${long ? 'long' : ''}">${q.opts.map((o, i) => `<button class="btn ${pick ? (o === x ? 'right' : o === pick ? 'wrong' : 'off') : ''}" data-o="${i}" ${pick ? 'disabled' : ''}>${a ? escapeHTML(o.m) : `<span class="jp">${word(o)}</span>`}${pick ? `<small>${a ? word(o) : escapeHTML(o.m)}</small>` : ''}</button>`).join('')}</div>
      ${pick ? `<div class="bq-foot"><span class="grade ${ok ? 'ok' : 'ng'}" role="status">${ok ? '✅ 정답!' : '🔴 오답'} <small>${when(x, q.mk, q.first)}</small></span>${ok && q.first ? `<button class="btn mk-t ${vague ? 'on' : ''}" id="bqVague" aria-pressed="${vague}"><b>△</b> 발음이나 뜻이 애매해요</button>` : ''}</div>
      ${x.jp ? `<div class="vex"><button class="btn icon tiny vexplay" aria-label="예문 듣기">🔊</button><span class="jp">${toRubyHTML(x.jp)}</span><div class="ko small">${escapeHTML(x.ko)}</div></div>` : ''}
      <div class="bq-foot"><button class="btn icon" id="bqSay" aria-label="발음 듣기">🔊</button><button class="btn primary" id="bqGo">다음 →</button></div>` : ''}</div>`;
  const hear = () => say(vocabSay(x).replace('〜', ''));
  const mark = (mk, fix) => { q.mk = mk; if (q.first) d.first[x.w] = mk; onMark(x, mk, q.first, fix); redraw(); };
  if (!pick) {
    $$('[data-o]', box).forEach(b => b.onclick = () => { q.pick = q.opts[b.dataset.o]; mark(q.pick === x ? 'o' : 'x'); hear(); });
    return;
  }
  $('#bqSay').onclick = hear; if (x.jp) $('.vexplay', box).onclick = () => say(x.jp);
  if ($('#bqVague')) $('#bqVague').onclick = () => mark(vague ? 'o' : 't', true); // 맞혔어도 △로. 다시 누르면 ○로
  $('#bqGo').onclick = () => { passCard(d, q.mk, opts.back); redraw(); window.scrollTo(0, 0); };
  $('#bqGo').focus({ preventScroll: true });
  $('#bqGo').scrollIntoView({ block: 'nearest' });
}
// ---------- 헷갈리는 단어 쌍 (48차, pairs.js) ----------
// 종류를 골라 다섯 쌍씩: 두 단어를 나란히 보고 차이 읽기 → 문장 빈칸에 둘 중 고르기 (쌍마다 넷). 틀린 문제는 세 문제 뒤에 다시
// 쌍의 결과는 store.pmarks[쌍] = [o t x, 때, 다시 볼 날], 단어의 ○△✕와는 따로. 네 문제를 처음에 다 맞히면 ○, 맞혔지만 애매하다고 누른 것이 있으면 △, 틀린 것이 있으면 ✕. △·✕는 내일부터 "다시 볼 쌍"에 나옴
// 오늘 푼 문제는 store.rev[오늘]['p:문장'] = [때, 맞혔으면 1, 0 바로 맞힘 · 1 틀린 적 있음 · 2 애매함]에 적어서, 나갔다 오거나 다른 기기에서 열어도 남은 문제부터
const ALL_PAIRS = PAIR_KINDS.flatMap(K => K.pairs);
const pairSeen = q => store.rev[dayKey()]?.[q.key];
const pairMark = p => store.pmarks[p.key]?.[0] || '';
const pairsAgain = () => ALL_PAIRS.filter(p => /[tx]/.test(pairMark(p)));
const pairsReady = () => pairsAgain().filter(p => store.pmarks[p.key][2] <= dayStart());
const pairSets = K => Array.from({ length: Math.ceil(K.pairs.length / PAIR_SET) }, (_, i) => K.pairs.slice(i * PAIR_SET, (i + 1) * PAIR_SET));
const pairName = p => p.xs.map(x => toSurface(x.w)).join(' · ');
const pairGrade = hows => hows.includes(1) ? 'x' : hows.includes(2) ? 't' : 'o'; // 네 문제의 결과(0 바로 맞힘 · 1 틀린 적 있음 · 2 애매함) → 쌍의 결과
function gradePair(p) {
  const es = p.qs.map(pairSeen); if (!es.every(Boolean)) return;
  const mk = pairGrade(es.map(e => e[2]));
  store.pmarks[p.key] = [mk, Date.now(), mk === 'o' ? 0 : dayStart(1)];
}
function pairHome() {
  const again = pairsAgain(), ready = pairsReady(), last = store.ui.pairKind || PAIR_KINDS[0].id;
  render(`<h1>🔀 헷갈리는 단어</h1>
    <p class="guide">비슷한 두 단어를 비교해서 보고, 문장의 빈칸에 맞는 말을 골라요. 한 세트는 ${PAIR_SET}쌍이에요.</p>
    ${again.length ? `<div class="card"><b>다시 볼 쌍 ${again.length}</b><div class="w-list pr-again">${again.map(p => `<span class="mk-${pairMark(p)}">${pairName(p)}</span>`).join('')}</div>
      ${ready.length ? `<button class="btn primary wide" id="prAgain">다시 풀기 (${Math.min(ready.length, PAIR_SET)}쌍)</button>` : '<p class="muted small">내일 다시 나와요.</p>'}</div>` : ''}
    ${PAIR_KINDS.map(K => { const sets = pairSets(K), n = K.pairs.filter(p => pairMark(p) === 'o').length, next = sets.findIndex(s => s.some(p => !pairMark(p)));
      return `<details class="card pr-kind" ${K.id === last ? 'open' : ''}><summary><b>${K.name}</b> <span class="muted small">○ ${n} / ${K.pairs.length}쌍</span><small class="muted">${K.hint}</small></summary>
        ${sets.map((s, i) => `<button class="pr-set ${i === next ? 'next' : ''}" data-to="vocab/pairs/${K.id}/${i + 1}"><b>${i + 1}세트</b><span class="w-list">${s.map(p => `<span class="${({ o: 'w-ok', t: 'mk-t', x: 'mk-x' })[pairMark(p)] || ''}">${pairName(p)}</span>`).join('')}</span></button>`).join('')}</details>`; }).join('')}
    <p class="muted small">연한 회색은 아직 안 푼 쌍, 검은색은 모두 맞힌 쌍이에요. <span class="mk-t"><b>파란색</b></span>은 애매했던 쌍, <span class="mk-x"><b>빨간색</b></span>은 틀린 쌍이에요. 단어장의 ○△✕는 바뀌지 않아요.</p>`);
  $$('[data-to]').forEach(b => b.onclick = () => go(b.dataset.to));
  if ($('#prAgain')) $('#prAgain').onclick = () => go('vocab/pairs/again');
}
let pr = null; // 하던 연습 { id 종류/세트, day, pairs, more 더 연습(기록하지 않음), i 비교해서 보고 있는 쌍, queue 남은 문제(again: 틀려서 다시 나온 것), total, res { 문제: 결과 }, opts 보기 둘, pick 고른 보기, vague 애매하다고 눌렀는지 }
function startPairs(id, pairs, more = false) {
  const qs = pairs.flatMap(p => p.qs.map(q => ({ ...q, p, again: !more && pairSeen(q)?.[1] === 0 }))), left = more ? qs : qs.filter(q => !pairSeen(q)?.[1]);
  const queue = shuffle(left);
  for (let i = 1; i < queue.length; i++) if (queue[i].p === queue[i - 1].p) { const j = queue.findIndex((q, j) => j > i && q.p !== queue[i].p); if (j > 0) [queue[i], queue[j]] = [queue[j], queue[i]]; } // 같은 쌍이 이어지지 않게
  pr = { id, day: dayKey(), pairs, more, queue, total: qs.length, i: more || id === 'again' || left.length < qs.length ? pairs.length : 0, res: {}, opts: null, pick: null, vague: false };
}
function pairScreen(kind, n) {
  const K = PAIR_KINDS.find(x => x.id === kind), sets = K && pairSets(K), set = sets?.[n - 1], id = kind === 'again' ? 'again' : `${kind}/${n}`;
  if (!K && kind !== 'again' || K && !set) return location.replace('#vocab/pairs');
  if (pr?.id !== id || pr.day !== dayKey()) {
    const pairs = K ? set : pairsReady().slice(0, PAIR_SET);
    if (!pairs.length) return location.replace('#vocab/pairs');
    startPairs(id, pairs);
    if (K) { store.ui.pairKind = K.id; save(); }
  }
  if (!pr.more) pr.queue = pr.queue.filter((q, i) => (!i && pr.pick) || !pairSeen(q)?.[1]); // 다른 기기에서 먼저 푼 문제는 뺌
  const title = K ? `${K.name} ${n}세트` : '다시 볼 쌍';
  render(`<div class="td-head"><b>🔀 ${title}${pr.more ? ' · 연습' : ''}</b></div><div id="wbox"></div>`);
  drawPairs(K, sets, n);
}
// 두 단어를 나란히. 뜻과 차이
const pairCard = p => `<div class="pr-two">${p.xs.map(x => `<div><b class="jp">${toRubyHTML(x.w)}</b><span>${escapeHTML(x.m)}</span></div>`).join('')}</div><div class="lp-note">💡 ${rubyInHTML(p.note)}</div>`;
function drawPairs(K, sets, n) {
  const box = $('#wbox'), redraw = () => drawPairs(K, sets, n), { pairs } = pr;
  if (pr.i < pairs.length) { // 비교해서 보기
    const p = pairs[pr.i], last = pr.i === pairs.length - 1;
    box.innerHTML = `<div class="deck-top"><span>비교 <b>${pr.i + 1}</b> / ${pairs.length}</span><button class="btn ghost tiny" id="prSkip">${pr.queue.length ? '바로 문제 풀기' : '결과 보기'}</button></div>
      <div class="progress"><div style="width:${pr.i / pairs.length * 100}%"></div></div>
      <div class="card">${pairCard(p)}${p.xs.map((x, i) => `<div class="vex"><button class="btn icon tiny vexplay" data-i="${i}" aria-label="예문 듣기">🔊</button><span class="jp">${toRubyHTML(x.jp)}</span><div class="ko small">${escapeHTML(x.ko)}</div></div>`).join('')}</div>
      <div class="bq-foot">${pr.i ? '<button class="btn" id="prBack" aria-label="앞 쌍">←</button>' : ''}<button class="btn icon" id="prSay" aria-label="발음 듣기">🔊</button><button class="btn primary" id="lpGo">${!last ? '다음 쌍 →' : pr.queue.length ? '문제 풀기 →' : '결과 보기 →'}</button></div>`;
    const hear = () => say(p.xs.map(vocabSay).join('、'));
    $('#prSay').onclick = hear; $$('.vexplay', box).forEach(b => b.onclick = () => say(p.xs[b.dataset.i].jp));
    $('#lpGo').onclick = () => { pr.i++; redraw(); window.scrollTo(0, 0); };
    if (pr.i) $('#prBack').onclick = () => { pr.i--; redraw(); };
    $('#prSkip').onclick = () => { pr.i = pairs.length; redraw(); };
    return;
  }
  const q = pr.queue[0];
  if (!q) { // 끝
    const mk = p => pr.more ? pairGrade(p.qs.map(q => pr.res[q.key])) : pairMark(p) || 'o', bad = pairs.filter(p => mk(p) !== 'o'), next = K && sets[n] ? n + 1 : 0, more = !K && pairsReady().length;
    box.innerHTML = `<div class="card center"><div class="big-emoji">${bad.length ? '✨' : '🎉'}</div><h2>${pairs.length}쌍 중 ${pairs.length - bad.length}쌍 ○</h2><p class="muted">${bad.length ? (pr.more ? '' : '아래 쌍은 내일 "다시 볼 쌍"에 나와요') : '모두 구별했어요'}</p>
      <div class="t-end">${next ? `<button class="btn wide primary" id="prNext">${next}세트 →</button>` : more ? `<button class="btn wide primary" id="prNext">다음 ${Math.min(more, PAIR_SET)}쌍 →</button>` : ''}<button class="btn wide" id="prMore">${bad.length ? `△ · ✕ ${bad.length}쌍 더 연습` : '한 번 더 연습'}</button><button class="btn wide" id="prSee">비교 다시 보기</button><button class="btn wide ${next || more ? '' : 'primary'}" id="prList">목록</button></div>
      <p class="muted small">더 연습할 때는 결과가 바뀌지 않아요.</p></div>
      ${bad.map(p => `<div class="card"><b class="pr-mark mk-${mk(p)}">${mk(p) === 'x' ? '✕ 틀렸어요' : '△ 애매했어요'}</b>${pairCard(p)}</div>`).join('')}`;
    if ($('#prNext')) $('#prNext').onclick = () => { pr = null; if (next) go(`vocab/pairs/${K.id}/${next}`); else pairScreen('again', 1); };
    $('#prMore').onclick = () => { startPairs(pr.id, bad.length ? bad : pairs, true); pairScreen(K ? K.id : 'again', n); };
    $('#prSee').onclick = () => { pr.i = 0; redraw(); window.scrollTo(0, 0); };
    $('#prList').onclick = () => { pr = null; go('vocab/pairs'); };
    return;
  }
  const opts = pr.opts ??= shuffle([{ t: q.jp.w, i: q.i }, { t: q.no, i: 1 - q.i }]), pick = pr.pick, ok = pick?.i === q.i, first = !q.again, vague = pr.vague;
  const gap = (html, b) => { const [end] = b.match(/^[。、.,?!？]*/); return `<span class="bq-keep"><span class="bq-gap">${pick ? html : ''}</span>${end}</span>`; }; // 바로 뒤의 마침표가 다음 줄로 떨어지지 않게
  const long = opts.some(o => toSurface(o.t).length > 6), left = pr.queue.filter(x => !x.again).length;
  box.innerHTML = `<div class="deck-top"><span>${first ? `문제 <b>${pr.total - left + 1}</b> / ${pr.total}` : '틀린 문제 다시'}</span></div>
    <div class="progress"><div style="width:${(pr.total - left) / pr.total * 100}%"></div></div>
    <p class="guide">빈칸에 들어갈 말을 고르세요.</p>
    <div class="card bq ${pick ? 'done' : ''}"><div class="jp">${toRubyHTML(q.jp.a)}${gap(toRubyHTML(q.jp.w), q.jp.b)}${toRubyHTML(q.jp.b.replace(/^[。、.,?!？]*/, ''))}</div><div class="bq-ko">${escapeHTML(q.ko)}</div>
      <div class="quiz-opts bq-opts ${long ? 'long' : ''}">${opts.map((o, i) => `<button class="btn ${pick ? (o.i === q.i ? 'right' : o === pick ? 'wrong' : 'off') : ''}" data-o="${i}" ${pick ? 'disabled' : ''}><span class="jp">${toRubyHTML(o.t)}</span>${pick ? `<small>${escapeHTML(q.p.xs[o.i].m)}</small>` : ''}</button>`).join('')}</div>
      ${pick ? `<div class="bq-foot"><span class="grade ${ok ? 'ok' : 'ng'}" role="status">${ok ? '✅ 정답!' : '🔴 오답 <small>조금 뒤 다시</small>'}</span>${ok && first ? `<button class="btn mk-t ${vague ? 'on' : ''}" id="bqVague" aria-pressed="${vague}"><b>△</b> 애매해요</button>` : ''}</div>
      ${ok && !vague ? '' : pairCard(q.p)}
      <div class="bq-foot"><button class="btn icon" id="bqSay" aria-label="문장 듣기">🔊</button><button class="btn primary" id="bqGo">다음 →</button></div>` : ''}</div>`;
  const note = (right, how) => {
    pr.res[q.key] = how; if (pr.more) return;
    (store.rev[dayKey()] ??= {})[q.key] = [Date.now(), right ? 1 : 0, how];
    gradePair(q.p); save();
  };
  const hear = () => say(q.jp.a + q.jp.w + q.jp.b);
  if (!pick) {
    $$('[data-o]', box).forEach(b => b.onclick = () => {
      pr.pick = opts[b.dataset.o]; pr.vague = false;
      const right = pr.pick.i === q.i;
      if (!pr.more) logDay(store.days, 'W-pair', q.p.xs[q.i].w, right ? 'ok' : 'ng');
      note(right, right && first ? 0 : 1); // 틀렸다가 맞힌 문제는 틀린 것으로 남음
      redraw(); hear();
    });
    return;
  }
  $('#bqSay').onclick = hear;
  if ($('#bqVague')) $('#bqVague').onclick = () => { pr.vague = !vague; note(true, vague ? 0 : 2); redraw(); };
  $('#bqGo').onclick = () => { pr.queue.shift(); if (!ok) pr.queue.splice(3, 0, { ...q, again: true }); pr.pick = pr.opts = null; pr.vague = false; redraw(); window.scrollTo(0, 0); };
  $('#bqGo').focus({ preventScroll: true });
  $('#bqGo').scrollIntoView({ block: 'nearest' });
}

// 자꾸 틀리는 말: ✕를 세 번 이상 누른 단어. 헷갈리는 말과 함께 보고, 하나를 2주 동안 쉬게 할 수 있음
function hardScreen() {
  const list = hardWords(), pool = wordsWhere(e => isLearning(e) || isHard(e)), kanji = x => toSurface(x.w).match(/[一-鿿]/g) || [];
  const like = x => pool.filter(y => y.k !== x.k && (kanji(x).length ? kanji(x).some(c => kanji(y).includes(c)) : toReading(y.w).slice(0, 2) === toReading(x.w).slice(0, 2))).slice(0, 3);
  render(`<h1>🔁 자꾸 틀리는 말 <span class="muted small">${list.length}개</span></h1>
    <p class="guide">✕를 세 번 이상 누른 단어예요. 예문과 함께 보세요. 비슷해서 헷갈리면 하나를 2주 동안 쉬게 하세요. ○가 이어지면 여기서 빠져요.</p>
    ${list.length ? '' : '<div class="card center muted">아직 자꾸 틀리는 말이 없어요. 👏</div>'}
    ${list.map((x, i) => { const near = like(x), off = isResting(store.wmarks[x.k]), until = new Date(store.wmarks[x.k][3]);
      return `${wordRowHTML(x, i, false)}<div class="h-more">${near.length ? `<div class="small">비슷한 말: ${near.map(y => `<b>${vocabWordHTML(y)}</b> ${escapeHTML(y.m)}`).join(' · ')}</div>` : ''}
        <button class="btn tiny" data-rest="${i}">${off ? `▶ 다시 나오게 하기 (쉬는 중 · ${until.getMonth() + 1}월 ${until.getDate()}일에 다시 나와요)` : '💤 2주 동안 쉬게 하기'}</button></div>`; }).join('')}`);
  bindWordRows(list, false, () => {});
  $$('[data-rest]').forEach(b => b.onclick = () => { const k = list[b.dataset.rest].k, e = store.wmarks[k]; putMark(k, restMark(e, !isResting(e))); keepScroll(hardScreen); });
}

// ---------- N5·N4 단어장 (wordlists.js) ----------
let listHide = true; // 뜻 가리고 외우기가 기본
const groupsOf = L => Array.from({ length: Math.ceil(L.items.length / WL_SIZE) }, (_, i) => L.items.slice(i * WL_SIZE, (i + 1) * WL_SIZE));
function wordListScreen(k) {
  const L = WORDLISTS[k], groups = groupsOf(L), marks = listMarks(k), hard = marks.filter(m => m === 't' || m === 'x').length, test = testLeft(k).length, known = L.items.filter(x => isKnown(store.wmarks[x.w])).length;
  // 이어서 할 묶음: 마지막으로 표시한 묶음. 다 표시했으면 그 뒤에서 덜 끝난 묶음
  const open = i => groups[i].some(x => !wmarkOf(x.w)), last = Math.min((store.ui['wl_' + k] || 1) - 1, groups.length - 1), order = groups.map((_, i) => (last + i) % groups.length);
  const next = order.find(open) ?? last, started = marks.some(m => m);
  render(`<h1>📒 단어장</h1>${vocabTabs(k)}
    <div class="card wl-card"><b>${L.name} 단어 ${L.items.length}개</b> <span class="muted small">자주 쓰는 말부터 ${WL_SIZE}개씩 ${groups.length}묶음</span>
      ${markBarHTML(marks)}<div class="v-count">${markCount(marks)}</div>
      ${known ? `<p class="muted small">복습을 이어서 30일 간격까지 간 단어는 ${known}개예요.</p>` : ''}
      <button class="btn primary wide" id="wlGo">▶ ${next + 1}묶음 ${started ? '이어서 하기' : '시작하기'}</button>
      ${hard ? `<div class="row wl-weak"><button class="btn" id="wlHard">△ · ✕만 모아 보기 <b>${hard}</b></button><button class="btn" id="wlWeak">📝 △ · ✕ 테스트 <b>${test}</b></button></div>` : ''}
      <button class="btn wide" id="wlPairs">🔀 헷갈리는 단어 연습</button></div>
    <div class="wl-grid">${groups.map((g, i) => { const ms = g.map(x => wmarkOf(x.w)), n = m => ms.filter(y => y === m).length;
      return `<button class="wl-tile ${n('') ? '' : 'full'}" data-g="${i + 1}" aria-label="${i + 1}묶음, 외움 ${n('o')}, 애매 ${n('t')}, 모름 ${n('x')}"><b>${i + 1}</b><small>${i * WL_SIZE + 1}~${i * WL_SIZE + g.length}</small>${markBarHTML(ms)}</button>`; }).join('')}</div>
    <p class="muted small">JLPT에는 공식 단어 목록이 없어서, 널리 쓰는 비공식 목록을 바탕으로 골랐어요. 예문은 레벨 1~3에서 배운 문법만 써요.</p>`);
  bindVocabTabs();
  $('#wlGo').onclick = () => go(`vocab/${k}/${next + 1}`); $('#wlPairs').onclick = () => go('vocab/pairs');
  if ($('#wlHard')) { $('#wlHard').onclick = () => go(`vocab/${k}/hard`); $('#wlWeak').onclick = () => go('vocab/test/' + k); }
  $$('.wl-tile').forEach(b => b.onclick = () => go(`vocab/${k}/${b.dataset.g}`));
}
// 뜻을 가렸다가 눌러서 보는 단어 줄. N5·N4 단어장과 단어 수업의 단어 목록이 함께 씀 (수업에는 레벨·설명·☆가 더 있음)
const wordRowHTML = (x, i, hide) => `<div class="card vocab vline wline ${hide ? 'hide' : ''} mk-${wmarkOf(x.k || x.w) || 'n'}" data-i="${i}">
    <div class="vq"><button class="vword">${vocabWordHTML(x)}${x.lv ? ` <small class="lv lv-${x.lv.toLowerCase()}">${x.lv}</small>` : ''}</button><span class="vmean">${escapeHTML(x.m)}</span></div>
    ${omxHTML(wmarkOf(x.k || x.w))}
    <div class="vex"><button class="btn icon tiny vexplay" aria-label="예문 듣기">🔊</button><span class="jp">${hide ? exHideHTML(x.jp, x) : toRubyHTML(x.jp)}</span><div class="ko small">${escapeHTML(x.ko)}</div>
      ${x.note ? `<div class="w-note">📌 ${rubyInHTML(x.note)}</div>` : ''}${x.lv ? `<button class="btn tiny wstar ${vocabOf(x.w) ? 'on' : ''}">${starText(x.w)}</button>` : ''}</div></div>`;
const starText = w => vocabOf(w) ? '★ 내 단어장에 있어요' : '☆ 내 단어장에 저장';
function bindWordRows(list, hide, onMark, lid = '') {
  $$('.wline').forEach(card => {
    const x = list[card.dataset.i];
    if (hide) card.onclick = () => stepRow(card, lid && (() => say(vocabSay(x))));
    const hidden = () => card.classList.contains('hide'); // 가려져 있을 때는 어디를 눌러도 다음 단계로
    $('.vword', card).onclick = e => { if (hidden()) return; e.stopPropagation(); say(vocabSay(x).replace('〜', '')); };
    $('.vex', card).onclick = e => { if (!hidden()) e.stopPropagation(); };
    $('.vexplay', card).onclick = () => say(x.jp);
    const star = $('.wstar', card);
    if (star) star.onclick = () => { const on = toggleVocab(x.w, x.m, lid, ''); star.classList.toggle('on', on); star.textContent = starText(x.w); toast(on ? '📒 단어장에 저장했어요' : '단어장에서 뺐어요'); };
    $$('[data-mk]', card).forEach(b => b.onclick = e => {
      e.stopPropagation();
      const k = x.k || x.w, mk = wmarkOf(k) === b.dataset.mk ? '' : b.dataset.mk;
      setMark(k, mk); save();
      card.className = `card vocab vline wline mk-${mk || 'n'}`; // 표시하면 뜻도 보임
      $$('[data-mk]', card).forEach(y => y.classList.toggle('on', y.dataset.mk === mk));
      onMark();
    });
  });
}
function wordGroupScreen(k, sub) {
  const L = WORDLISTS[k], groups = groupsOf(L), hard = sub === 'hard', g = Math.min(Math.max(Number(sub) || 1, 1), groups.length);
  const all = hard ? L.items.filter(x => /[tx]/.test(wmarkOf(x.w))) : groups[g - 1], skip = !hard && store.ui.wlSkip;
  const list = skip ? all.filter(x => wmarkOf(x.w) !== 'o') : all; // 표시해도 이 화면을 다시 열 때까지는 줄이 그대로 있음
  const count = () => markCount(all.map(x => wmarkOf(x.w))), test = hard ? testLeft(k).length : 0;
  render(`<h1>${L.name} · ${hard ? '△ · ✕만' : g + '묶음'} <span class="muted small">${hard ? all.length + '개' : `${(g - 1) * WL_SIZE + 1}~${(g - 1) * WL_SIZE + all.length}번`}</span></h1>
    ${!hard || !all.length ? '' : test ? `<button class="btn primary wide" id="wTest">📝 테스트하기 (${test})</button>` : '<p class="muted small">오늘 테스트는 다 했어요. 아래 단어는 내일 테스트에 다시 나와요.</p>'}
    <div class="row"><button class="btn ${listHide ? 'primary' : ''}" id="wHide">🙈 뜻 가리고 외우기</button><button class="btn ${listHide ? '' : 'primary'}" id="wShow">뜻 보기</button></div>
    ${hard ? '' : `<div class="sortbar"><span class="small muted">보기</span><button class="chip ${skip ? '' : 'on'}" data-skip="">모두</button><button class="chip ${skip ? 'on' : ''}" data-skip="1">○는 빼고</button></div>`}
    <div class="v-count" id="vCount">${count()}</div>
    <p class="guide">${listHide ? HIDE_GUIDE : '단어를 누르면 발음, 🔊로 예문을 들어요. 외웠으면 ○, 애매하면 △, 모르면 ✕를 누르세요.'} 같은 것을 다시 누르면 지워져요. 표시한 단어는 "오늘의 단어"에서 다시 나와요.</p>
    ${list.length ? '' : `<div class="card center muted">${hard ? '△나 ✕로 표시한 단어가 없어요.' : '이 묶음은 모두 ○예요. 👏'}</div>`}
    ${list.map((x, i) => wordRowHTML(x, i, listHide)).join('')}
    <div class="nav">${hard || g === 1 ? '<span></span>' : `<button class="btn ghost" id="wPrev">← ${g - 1}묶음</button>`}${hard || g === groups.length ? `<button class="btn primary" id="wAll">${L.name} 전체 보기</button>` : `<button class="btn primary" id="wNext">${g + 1}묶음 →</button>`}</div>`);
  const redraw = () => keepScroll(() => wordGroupScreen(k, sub));
  $('#wHide').onclick = () => { listHide = true; redraw(); };
  $('#wShow').onclick = () => { listHide = false; redraw(); };
  $$('[data-skip]').forEach(b => b.onclick = () => { store.ui.wlSkip = !!b.dataset.skip; save(); redraw(); });
  if ($('#wTest')) $('#wTest').onclick = () => go('vocab/test/' + k);
  if ($('#wPrev')) $('#wPrev').onclick = () => go(`vocab/${k}/${g - 1}`);
  if ($('#wNext')) $('#wNext').onclick = () => go(`vocab/${k}/${g + 1}`);
  if ($('#wAll')) $('#wAll').onclick = () => go('vocab/' + k);
  bindWordRows(list, listHide, () => {
    if (!hard) store.ui['wl_' + k] = g; // "이어서 하기"는 마지막으로 표시한 묶음부터
    save(); $('#vCount').innerHTML = count();
  });
}

const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- 활용 연습 (て형·ない형·ます형·숫자) ----------
// 규칙 상자: [제목, [[조건, 결과, 예], …]] → 제목 아래에 규칙을 한 줄씩. 결과가 없으면 설명 한 줄
const rulesHTML = rules => rules.map(([h, rows]) => `<div class="rule"><div class="rule-h">${escapeHTML(h)}</div><table>${rows.map(([a, b, ex]) => b
  ? `<tr><td>${toRubyHTML(a)}</td><td class="to">→ <b>${toRubyHTML(b)}</b></td><td class="ex">${toRubyHTML(ex || '')}</td></tr>`
  : `<tr><td colspan="3">${toRubyHTML(a)}</td></tr>`).join('')}</table></div>`).join('');
// 수업의 "연습하기" 버튼으로 들어온 경우: 보던 수업으로 돌아가는 버튼
const lessonBackHTML = () => {
  const l = lessonOf(fromLesson.split('/')[1]);
  return l ? `<button class="btn wide lesson-back">← ${escapeHTML(lessonLabel(l))} 수업으로 돌아가기</button>` : '';
};
const bindLessonBack = () => $$('.lesson-back').forEach(b => b.onclick = () => go(fromLesson.slice(1)));
// 연습 고르기: 숫자·날짜 / 모양 바꾸기 두 묶음
const formTabsHTML = f => `<div class="form-cats">${FORM_CATS.map(c => `<div class="form-cat"><div class="form-cat-h">${c.title}</div>
    <div class="stepper wrap">${c.forms.map(x => `<button class="${x.id === f.id ? 'on' : ''}" data-f="${x.id}">${x.title}</button>`).join('')}</div></div>`).join('')}</div>`;
// 동사 그룹 구분 퀴즈 (3지선다): 활용 연습의 "그룹 구분" 탭
function groupQuiz(f) {
  const qs = shuffle(GROUP_VERBS).slice(0, 10);
  let score = 0;
  const missed = [];
  const head = `<h1>✏️ 활용 연습</h1>${lessonBackHTML()}${formTabsHTML(f)}`;
  const bindTabs = () => { bindLessonBack(); $$('.form-cats [data-f]').forEach(b => b.onclick = () => go('forms/' + b.dataset.f)); };
  const show = i => {
    if (i >= qs.length) {
      render(`${head}<div class="card center"><div class="big-emoji">${score === qs.length ? '🎉' : '📝'}</div><h2>${qs.length}문제 중 ${score}개 정답</h2>
        ${missed.length ? `<p class="muted small">헷갈린 동사</p><div class="chips" style="justify-content:center">${missed.map(v => `<span class="chip"><b>${toRubyHTML(v.d)}</b> <small>${v.grp}그룹</small></span>`).join('')}</div>` : ''}
        <div class="row center"><button class="btn primary" id="again">한 번 더</button></div></div>`);
      bindTabs(); $('#again').onclick = () => groupQuiz(f);
      return;
    }
    const v = qs[i];
    render(`${head}
      <div class="card rules"><h3>${f.title} <span class="muted small">${f.sub}</span></h3>
        ${rulesHTML(f.rules)}</div>
      <div class="muted small">${i + 1} / ${qs.length} · 정답 ${score}</div>
      <div class="card">
        <div class="quiz-q"><b>${toRubyHTML(v.d)}</b><small>${escapeHTML(v.ko)}</small></div>
        <div class="row center"><button class="btn icon" id="qSay">🔊</button></div>
        <div class="quiz-opts">${[1, 2, 3].map(g => `<button class="btn" data-g="${g}">${g}그룹</button>`).join('')}</div>
        <div id="qEx"></div>
      </div>
      <div class="nav"><span></span><button class="btn primary" id="qNext" hidden>다음 →</button></div>`);
    bindTabs();
    $('#qSay').onclick = () => say(v.d);
    let answered = false;
    $$('.quiz-opts .btn').forEach(b => b.onclick = () => {
      if (answered) return; answered = true;
      const ok = Number(b.dataset.g) === v.grp;
      if (ok) score++; else { b.classList.add('wrong'); missed.push(v); }
      $$('.quiz-opts .btn').forEach(x => { if (Number(x.dataset.g) === v.grp) x.classList.add('right'); });
      $('#qEx').innerHTML = `<div class="grade ${ok ? 'ok' : 'ng'}">${ok ? '✅ 정답!' : '🔴 오답'} · ${v.grp}그룹</div>
        <div class="why">${v.why.map(w => `<p>${escapeHTML(w)}</p>`).join('')}</div>
        <table class="conj">${v.conj.map(([name, form, how]) => `<tr><th>${name}</th><td class="form">${toRubyHTML(form)}</td><td class="how">${how}</td></tr>`).join('')}</table>`;
      say(v.d);
      $('#qNext').hidden = false;
    });
    $('#qNext').onclick = () => show(i + 1);
  };
  show(0);
}

const FORM_PAGE = 8;
// 시제 연습: 답한 뒤 네 모양을 표로 보여주고 정답 칸을 칠함
const famHTML = x => `<table class="fam"><tr><th></th><th>긍정</th><th>부정</th></tr>${[['지금·앞으로', 0], ['과거', 2]].map(([name, k]) =>
  `<tr><th>${name}</th>${[k, k + 1].map(i => `<td class="${i === x.at ? 'on' : ''}">${toRubyHTML(x.fam[i])}</td>`).join('')}</tr>`).join('')}</table>`;
function formsScreen(fid) {
  const f = FORMS.find(x => x.id === fid) || FORMS[0];
  store.ui.lastForm = f.id; save();
  if (f.id === 'group') return groupQuiz(f);
  const key = 'formPage_' + f.id;
  const pages = Math.ceil(f.items.length / FORM_PAGE);
  const page = (store.ui[key] || 0) % pages;
  // 섞인 순서는 고정: 세트를 다 돌면 모든 문제가 한 번씩 나옴
  const len = f.items.length, by = [7, 11, 13, 5].find(k => len % k) || 1; // 나누어떨어지면 같은 단어끼리 몰림
  const order = f.items.map((x, i) => i).sort((a, b) => (a * by) % len - (b * by) % len);
  const shown = order.slice(page * FORM_PAGE, page * FORM_PAGE + FORM_PAGE).map(i => f.items[i]);
  render(`<h1>✏️ 활용 연습</h1>${lessonBackHTML()}${formTabsHTML(f)}
    <div class="card rules rules-${f.id}"><h3>${f.head || f.title + ' 만들기'} <span class="muted small">${f.sub}</span></h3>
      ${rulesHTML(f.rules)}</div>
    <p class="guide">${f.guide || '회색 줄의 원래 형태를 보고 바꿔서 말해 보세요. 오른쪽 위는 그 단어에 쓰는 규칙이에요. 모르면 "정답 보기", 틀리면 정답을 들려줘요.'}</p>
    ${shown.map(x => sentenceCard(x.jp, `${x.cue} — ${x.ko}`, { hideJp: true, idx: x.g, kind: 'form', noStar: true, koRuby: true })).join('')}
    <button class="btn wide" id="moreForms">🔄 다른 ${FORM_PAGE}개 (${page + 1}/${pages}세트)</button>${lessonBackHTML()}`);
  bindLessonBack();
  $$('.form-cats [data-f]').forEach(b => b.onclick = () => go('forms/' + b.dataset.f));
  $('#moreForms').onclick = () => { store.ui[key] = page + 1; save(); formsScreen(f.id); };
  const showFam = card => { const x = shown.find(y => y.jp === card.dataset.jp); if (x.fam && !$('.fam', card)) $('.result', card).insertAdjacentHTML('afterend', famHTML(x)); };
  bindSentenceCards({
    lid: 'F-' + f.id,
    onGraded: (card, r) => { showFam(card); if (r.grade !== 'ok') { revealCard(card); say(card.dataset.jp); } },
  });
  $$('.sentence').forEach(card => $('.reveal', card).addEventListener('click', () => showFam(card)));
}

// ---------- 한국어 질문 ----------
// 한국어로 인식하면 일본어가 한글로 받아 적히는 문제 → 질문 대상 문장을 붙이고, 일본어 부분은 🇯🇵 버튼으로 따로 인식
function koQuestionModal(lesson, contextJp, prefill = '') {
  let context = contextJp;
  const examples = lesson ? lessonItems(lesson).ex.map(x => x.jp) : [];
  const wrap = document.createElement('div');
  wrap.className = 'modal';
  wrap.innerHTML = `<div class="sheet">
    <div class="sheet-head"><b>🇰🇷 질문하기</b><button class="btn icon" id="mClose">✕</button></div>
    <div id="ctxBox"></div>
    <p class="muted small">한국어는 <b>🇰🇷 버튼</b>, 질문 속 일본어는 <b>🇯🇵 버튼</b>으로 따로 말하면 정확해요. 말한 내용은 아래 칸에 이어 붙고, 직접 고칠 수도 있어요.</p>
    <textarea id="mText" rows="3" placeholder="예: 「が」 대신 「は」를 쓰면 안 돼?"></textarea>
    <div class="row">
      <button class="btn mic" id="mKo">🎤 🇰🇷 한국어</button>
      <button class="btn mic" id="mJa">🎤 🇯🇵 일본어</button>
    </div>
    <div class="row"><button class="btn primary wide" id="mSend">보내기</button></div>
    <div id="mOut"></div></div>`;
  document.body.appendChild(wrap);
  const q = s => wrap.querySelector(s);
  const out = q('#mOut'), text = q('#mText');
  text.value = prefill;
  const close = () => { stopListening(); stopSpeaking(); wrap.remove(); };
  q('#mClose').onclick = close;

  const drawCtx = () => {
    q('#ctxBox').innerHTML = context
      ? `<div class="ctx-box"><span class="small muted">질문할 문장</span><div class="jp">${toRubyHTML(context)}</div><button class="btn ghost tiny" id="ctxClear">✕ 빼기</button></div>`
      : examples.length ? `<details class="small"><summary>특정 문장에 대해 묻기 (선택)</summary><div class="chips">${examples.map((jp, i) => `<button class="chip" data-i="${i}">${toRubyHTML(jp)}</button>`).join('')}</div></details>` : '';
    const c = q('#ctxClear'); if (c) c.onclick = () => { context = null; drawCtx(); };
    wrap.querySelectorAll('#ctxBox [data-i]').forEach(b => b.onclick = () => { context = examples[b.dataset.i]; drawCtx(); });
  };
  drawCtx();

  const dictate = async (btn, lang) => {
    if (btn.classList.contains('listening')) return stopListening();
    const label = btn.textContent;
    btn.classList.add('listening'); btn.textContent = '● 듣는 중…';
    const before = text.value;
    const joinText = t => (before ? before + ' ' : '') + (lang === 'ja' ? `「${t}」` : t);
    try {
      const { alternatives } = await hear({ lang, onInterim: t => { text.value = joinText(t); } });
      text.value = alternatives.length ? joinText(alternatives[0]) : before;
    } catch (e) { out.innerHTML = `<div class="grade ng">${escapeHTML(e.message)}</div>`; text.value = before; }
    finally { btn.classList.remove('listening'); btn.textContent = label; }
  };
  q('#mKo').onclick = () => dictate(q('#mKo'), 'ko');
  q('#mJa').onclick = () => dictate(q('#mJa'), 'ja');

  q('#mSend').onclick = async () => {
    const question = text.value.trim();
    if (!question) return;
    out.innerHTML = `<div class="heard">질문: <b>${escapeHTML(question)}</b></div>`;
    if (!S().apiKey) { out.innerHTML += '<div class="grade close">설정에서 Claude API 키를 넣으면 AI가 답해줘요.</div>'; return; }
    if (!lesson) lesson = ALL[0];
    out.innerHTML += '<div class="muted">생각 중…</div>';
    try {
      const cost = { cost: 0, turns: 0 };
      const r = await askInLesson({ apiKey: S().apiKey, model: S().model, tag: cost, lesson, question, context: context ? toSurface(context) : '' });
      out.innerHTML = `<div class="heard">질문: <b>${escapeHTML(question)}</b></div>
        <div class="tag">${r.intent === 'translate' ? '🔁 일본어로 바꾸기' : '❓ 질문'}</div>
        ${r.intent === 'translate' && r.ja ? sentenceCard(r.ja, r.answer_ko, { practice: false }) : `<div class="card ai"><p>${toRubyHTML(r.answer_ko)}</p><button class="btn icon" id="mSay">🔊</button></div>`}
        <div class="muted small">이번 질문 비용 ${won(cost.cost)}</div>`;
      if (q('#mSay')) q('#mSay').onclick = () => sayMixed(r.answer_ko);
      bindSentenceCards({ root: out });
      if (r.intent === 'translate' && r.ja) say(r.ja);
      text.value = '';
    } catch (e) { out.innerHTML += `<div class="grade ng">${escapeHTML(e.message)}</div>`; }
  };
}

// ---------- 복습 (간격 반복) ----------
const DAY = 86400000;
// 복습은 "한국어 → 일본어로 말하기"가 기본. 틀리면 정답을 들려주고 따라 말하게 한다.
function addCards(lesson) {
  if (lesson.words) return fixWords(store); // 단어 수업의 단어는 "오늘의 단어"에서 복습
  const have = new Set(store.cards.map(c => c.id));
  const it = lessonItems(lesson);
  const add = (cid, s) => { if (!have.has(cid)) store.cards.push({ id: cid, jp: s.jp, ko: s.ko, sp: s.sp || '', ctx: s.ctx || '', box: 0, due: Date.now() + DAY }); };
  it.ex.forEach((s, i) => add(`${lesson.id}-x${i}`, s));
  if (lesson.review) return; // 따라 말하기·바꿔 말하기 탭이 없어졌으니 새로 등록하지 않음. 이미 있는 카드는 그대로 (51차)
  it.follow.forEach((s, i) => add(`${lesson.id}-f${i}`, s));
  it.drills.forEach((s, i) => add(`${lesson.id}-d${i}`, s));
}
ALL.filter(l => store.progress[l.id]?.done).forEach(addCards);
save();
// 복습 카드는 문법 구문 수업의 문장. 단어는 "오늘의 단어"에서 복습하고, 단어 수업의 예전 카드(32차까지)는 기록에만 남음
const cardKind = c => lessonOf(lessonIdOfCard(c.id))?.words ? '' : 'gram';
// 복습 한 문제 = 문장 하나 또는 대화 하나. 대화는 줄마다 카드가 있지만 한 줄이라도 볼 때가 되면 대화 전체를 한 번에 묻고, 상자와 날짜도 함께 움직임 (41차)
const cardDialogs = new Map(); // 카드 id → { lines, ids 그 대화의 카드들 }
ALL.forEach(l => { let k = 0; l.examples.forEach(e => { if (!e.lines) return k++; const d = { lines: e.lines, ids: e.lines.map(() => `${l.id}-x${k++}`) }; d.ids.forEach(id => cardDialogs.set(id, d)); }); });
function cardUnits(cards) {
  const units = new Map();
  for (const c of cards) {
    const d = cardDialogs.get(c.id), whole = d?.lines[d.ids.indexOf(c.id)][1] === c.jp, lid = lessonIdOfCard(c.id); // 예문이 바뀌기 전에 만든 카드는 문장 하나로
    if (whole) units.set(d.ids[0], { lines: d.lines, ids: d.ids, lid });
    else units.set(c.id, { jp: c.jp, ko: c.ko, sp: c.sp, ctx: c.ctx, ids: [c.id], lid });
  }
  return [...units.values()];
}
const dueCards = kind => cardUnits(store.cards.filter(c => c.due <= Date.now() && cardKind(c) === kind));

// 해시 → 문장. 날짜별 기록에는 해시만 있으므로 그 과(또는 활용 연습)의 문장에서 찾음
const byHash = new Map(); // 과 id → { one: 해시 → 문장 하나, talks: [{ q: 대화 { lines, lid }, hs: 줄마다의 해시 }] }
function sentencesOf(lid) {
  if (byHash.has(lid)) return byHash.get(lid);
  const l = lessonOf(lid), f = !l && FORMS.find(x => 'F-' + x.id === lid), one = new Map(), talks = [];
  const add = x => { const k = hashOf(x.jp); if (!one.has(k)) one.set(k, { ...x, lid }); };
  if (l) [...l.examples, ...l.follow, ...l.drills, ...(TESTS[lid] || []).flat()].forEach(x => x.lines ? talks.push({ q: { lines: x.lines, lid }, hs: x.lines.map(y => hashOf(y[1])) }) : add({ jp: x.jp, ko: x.ko }));
  else if (f) (f.items || []).forEach(x => add({ jp: x.jp, ko: `${x.cue} — ${x.ko}`, koRuby: true }));
  const r = { one, talks };
  byHash.set(lid, r);
  return r;
}
// 그날 공부한 문제들: 문장 하나 또는 대화 하나. 대화는 한 줄만 공부했어도 전체가 한 문제 (41차). wrongOnly: 그날 한 번이라도 틀린 것만
function dayItems(key, wrongOnly = false) {
  return Object.entries(store.days[key] || {}).flatMap(([lid, m]) => {
    const { one, talks } = sentencesOf(lid), got = [];
    const left = new Set(Object.keys(m).filter(h => !wrongOnly || m[h][1] < m[h][0]));
    // "はい、そうです。"처럼 여러 대화에 나오는 줄이 있어서, 그날 가장 많이 공부한 대화부터 고름
    const part = t => t.hs.filter(h => h in m).length / t.hs.length;
    for (const t of talks.filter(t => t.hs.some(h => left.has(h))).sort((a, b) => part(b) - part(a))) {
      if (!t.hs.some(h => left.has(h) && (part(t) === 1 || !one.has(h)))) continue;
      got.push(t.q); t.hs.forEach(h => left.delete(h));
    }
    left.forEach(h => one.has(h) && got.push(one.get(h)));
    return got;
  });
}

// 복습 첫 화면: 오늘 공부한 양, 복습 카드, 날짜별 기록(달력)
let daySel = '', monthOff = 0;
function reviewHome() {
  const today = dayKey(), t = dayStat(store.days[today]), words = dueWords().length, due = dueCards('gram').length + words;
  if (!daySel || !store.days[daySel]) daySel = today;
  const base = new Date(); base.setDate(1); base.setMonth(base.getMonth() + monthOff);
  const y = base.getFullYear(), mo = base.getMonth(), last = new Date(y, mo + 1, 0).getDate();
  const cells = [...Array(base.getDay()).fill(''), ...Array.from({ length: last }, (_, i) => dayKey(new Date(y, mo, i + 1)))];
  const month = cells.filter(k => store.days[k]), all = month.map(k => dayStat(store.days[k])), sum = all.reduce((a, x) => a + x.total, 0), sumW = all.reduce((a, x) => a + x.words, 0);
  const first = Object.keys(store.days).sort()[0], marked = markedLessons(), red = markedLessons(2).length;
  render(`<h1>🔁 복습</h1>
    <div class="card today"><div class="small muted">오늘 · ${dayLabel(today)}</div>
      <div class="nums"><span><b>${t.total}</b>공부한 문장</span><span><b>${t.said}</b>말한 문장</span><span><b>${t.said ? Math.round(t.clean / t.said * 100) + '%' : '–'}</b>한 번에 OK</span><span><b>${streakOf(store.days)}일</b>연속</span></div>
      ${t.words ? `<p class="small">📗 카드로 공부한 단어 <b>${t.words}개</b></p>` : ''}
      ${t.total ? runBtn(today, 'all', '오늘 공부한 문장 복습', 'primary wide') : '<p class="muted small">수업에서 예문을 듣거나 문장을 말하면 여기에 쌓여요.</p>'}</div>
    <div class="card"><b>🃏 복습 카드 ${due}개</b><div class="muted small">완료한 과의 문장과 ○△✕를 누른 단어가 잊을 때쯤 다시 나와요</div>
      ${Object.entries(CATS).map(([k, C]) => { const n = k === 'word' ? words : dueCards(k).length;
        return `<div class="cards-row"><span>${C.icon} ${C.name} 카드 <b>${n}개</b></span><button class="btn ${n ? 'primary' : ''}" data-go="review/cards/${k}">${n ? '시작' : '열기'}</button></div>`; }).join('')}</div>
    <div class="card"><b>🚩 어려운 수업 ${marked.length}개</b>
      ${marked.length ? `<div class="mark-list">${marked.map(l => `<button class="mark-row" data-go="lesson/${l.id}/0"><span>${lessonLabel(l)} <span class="muted small">${escapeHTML(l.pattern)}</span></span>${markTag(l.id)}</button>`).join('')}</div>
      <div class="row"><button class="btn primary" data-go="review/marks/0">🎲 섞어서 복습 (10문제)</button>${red && red < marked.length ? '<button class="btn" data-go="review/marks/2">🔴만 섞어서</button>' : ''}</div>`
      : '<div class="muted small">수업 맨 아래나 과 테스트 결과에서 "다시 복습" · "아직 안 돼요"를 누르면 여기에 모여요.</div>'}</div>
    <div class="card"><div class="cal-head"><button class="btn icon" id="calPrev" aria-label="지난달">‹</button>
        <div><b>${y}년 ${mo + 1}월</b><div class="muted small">${month.length}일 공부 · ${sum}문장${sumW ? ` · 단어 ${sumW}개` : ''}</div></div>
        <button class="btn icon" id="calNext" aria-label="다음 달" ${monthOff >= 0 ? 'disabled' : ''}>›</button></div>
      <div class="cal">${[...'일월화수목금토'].map(d => `<span class="dow">${d}</span>`).join('')}${cells.map(k => {
        if (!k) return '<span></span>';
        const s = store.days[k] && dayStat(store.days[k]);
        return `<button class="day ${s ? 'has' : ''} ${k === daySel ? 'on' : ''} ${k === today ? 'now' : ''}" data-day="${k}" ${s ? '' : 'disabled'} aria-label="${dayLabel(k)}${s ? ` ${s.total}문장${s.words ? ` 단어 ${s.words}개` : ''}${s.hard ? ', 어려웠던 날' : ''}` : ''}"><i>${dateOf(k).getDate()}</i><b>${s ? s.total + s.words : ''}</b>${s?.hard ? '<em></em>' : ''}</button>`;
      }).join('')}</div>
      <p class="muted small">숫자는 그날 공부한 문장과 단어 수예요. 날짜를 누르면 그날 문장을 복습할 수 있어요. <span class="hard-dot"></span> 많이 틀린 날 (한 번에 OK 70% 미만)</p>
      <div id="dayBox">${dayBoxHTML(daySel)}</div>
      ${!first || first === today ? '<p class="muted small">날짜별 기록은 이 기능이 생긴 뒤부터 쌓여요.</p>' : ''}</div>`);
  $$('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  $('#calPrev').onclick = () => { monthOff--; keepScroll(reviewHome); };
  $('#calNext').onclick = () => { monthOff++; keepScroll(reviewHome); };
  $$('[data-day]').forEach(b => b.onclick = () => { daySel = b.dataset.day; keepScroll(reviewHome); });
  $$('[data-run]').forEach(b => b.onclick = () => { if (b.dataset.redo) redoDay(...b.dataset.run.split('/')); go('review/' + b.dataset.run); });
}
function dayBoxHTML(key) {
  const day = store.days[key];
  if (!day) return '';
  const s = dayStat(day), t = store.tests['D' + key];
  const order = lid => { const i = ALL.findIndex(l => l.id === lid.replace(/^W-/, '')); return i < 0 ? 1e9 : i; };
  return `<div class="day-box"><b>${dayLabel(key)}</b>${s.hard ? ' <span class="wrong-badge">어려웠던 날</span>' : ''}
    <div class="small">공부한 문장 ${s.total} · 말한 문장 ${s.said}${s.said ? ` · 한 번에 OK ${s.clean}/${s.said}` : ''}${s.heard ? ` · 듣기만 ${s.heard}` : ''}${s.words ? ` · 단어 ${s.words}개` : ''}</div>
    <ul class="small">${Object.entries(day).sort((a, b) => order(a[0]) - order(b[0])).map(([lid, m]) => {
      if (isWordDay(lid)) { const l = lessonOf(lid.slice(2)), es = Object.values(m), ng = es.filter(([n, ok]) => ok < n).length; return `<li>${l ? `${lessonLabel(l)} <span class="muted">${escapeHTML(l.pattern)}</span>` : ({ 'W-list': '오늘의 단어', 'W-pair': '헷갈리는 단어' })[lid] || '단어 수업'} · 단어 ${es.length}개${ng ? ` <span class="ng-txt">(△✕ ${ng})</span>` : ''}</li>`; }
      const x = dayStat({ [lid]: m }), l = lessonOf(lid), f = FORMS.find(f => 'F-' + f.id === lid);
      return `<li>${l ? `${lessonLabel(l)} <span class="muted">${escapeHTML(l.pattern)}</span>` : f ? `활용 연습 <span class="muted">${escapeHTML(f.title)}</span>` : '기타'} · ${x.total}문장${x.wrong ? ` <span class="ng-txt">(틀림 ${x.wrong})</span>` : ''}</li>`;
    }).join('')}</ul>
    ${t ? `<div class="small muted">지난 복습: ${t.n}문제 중 ${t.ok}개 OK (${dayLabel(dayKey(new Date(t.at)))})</div>` : ''}
    <div class="row">${runBtn(key, 'all', '이날 문장 복습', 'primary')}${runBtn(key, 'wrong', '틀린 문장만')}</div></div>`;
}
// 날짜별 복습: 한 번에 10문제. 복습한 문제는 store.rev에 남겨서, 창을 닫거나 다른 화면에 다녀와도 아직 안 한 것만 나옴 (42차)
// all은 한 번 답하면 끝, wrong(틀린 문장만)은 복습에서 맞혀야 끝. 복습한 뒤에 그날 또 틀리면 wrong에 다시 나옴
const DAY_Q = 10;
const itemKey = x => `${x.lid}:${x.lines ? 'D' + hashOf(x.lines.map(y => y[1]).join('')) : hashOf(x.jp)}`;
const wrongsOf = (key, x) => linesOf(x).reduce((n, y) => { const e = store.days[key]?.[x.lid]?.[hashOf(y[1])]; return n + (e ? e[0] - e[1] : 0); }, 0);
const revOf = (key, mode, x) => { const m = store.rev[key] || {}, e = m[itemKey(x)]; return e && e[0] > (m['*' + mode]?.[0] || 0) ? e : null; };
const dayLeft = (key, mode) => dayItems(key, mode === 'wrong').filter(x => { const e = revOf(key, mode, x); return !e || (mode === 'wrong' && (!e[1] || wrongsOf(key, x) > e[2])); });
const redoDay = (key, mode) => { (store.rev[key] ??= {})['*' + mode] = [Date.now()]; save(); };
// 지난 날의 문장을 복습하면 오늘 공부한 문장에도 들어가므로, 오늘 것도 복습한 것으로 적음
function reviewed(key, x, ok) {
  for (const d of new Set([key, dayKey()])) (store.rev[d] ??= {})[itemKey(x)] = [Date.now(), ok ? 1 : 0, wrongsOf(d, x)];
  save();
}
function runBtn(key, mode, name, cls = '') {
  const n = dayItems(key, mode === 'wrong').length, left = dayLeft(key, mode).length;
  if (!n) return '';
  return `<button class="btn ${left ? cls : cls.replace('primary', '')}" data-run="${key}/${mode}" ${left ? '' : 'data-redo="1"'}>${!left ? (mode === 'all' ? '✅ 다 복습했어요 · 다시 하기' : '✅ 다 맞혔어요 · 다시 하기') : left < n ? `🔁 ${mode === 'all' ? '이어서 복습' : '틀린 문장 이어서'} (${n}문제 중 ${left}개 남음)` : `🔁 ${name} (${n}문제)`}</button>`;
}
function dayTestScreen(key, mode) {
  if (!dayItems(key, mode === 'wrong').length) return go('review');
  const left = () => dayLeft(key, mode), at = x => revOf(key, mode, x)?.[0] || 0, redo = () => { redoDay(key, mode); dayTestScreen(key, mode); };
  const queue = shuffle(left()).sort((a, b) => at(a) - at(b)).slice(0, DAY_Q), title = `${dayLabel(key)} ${mode === 'wrong' ? '틀린 문장' : '공부한 문장'} 복습`;
  if (!queue.length) {
    render(`<div class="card center"><div class="big-emoji">✅</div><div class="muted small">${title}</div><h2>다 복습했어요!</h2><div class="row center"><button class="btn primary" id="home">복습 화면</button><button class="btn" id="redo">처음부터 다시</button></div></div>`);
    $('#home').onclick = () => go('review'); $('#redo').onclick = redo;
    return;
  }
  speakTest({
    queue, hints: TEST_HINTS, title,
    again: () => left().length ? dayTestScreen(key, mode) : redo(), againText: () => left().length ? `이어서 복습 (남은 ${left().length}문제)` : '처음부터 다시',
    exitText: '복습 화면', exit: 'review',
    onItem: (x, ok) => reviewed(key, x, ok),
    onFinish: (ok, n) => { store.tests['D' + key] = { ok, n, at: Date.now() }; save(); },
  });
}

// 오늘 할 카드가 없을 때. extra: 그래도 연습하기를 누르면 무작위로 뽑은 카드로 부름
function noCards(name, mine, extra) {
  if (!mine.length) return render(`<div class="card center"><div class="big-emoji">📚</div><h2>${name} 카드가 없어요</h2><p class="muted">${name} 수업을 완료하면 카드가 생겨요.</p></div>`);
  render(`<div class="card center"><div class="big-emoji">☕</div><h2>오늘 ${name} 카드 끝!</h2>
      <p class="muted">다음 복습 예정: ${new Date(Math.min(...mine.map(c => c.due))).toLocaleDateString('ko-KR')}</p>
      <button class="btn" id="extra">그래도 연습할래요 (무작위 10개)</button></div>`);
  $('#extra').onclick = () => extra(shuffle(cardUnits(mine)).slice(0, 10));
}

function reviewScreen(kind) {
  if (kind === 'word') return todayScreen();
  const name = CATS[kind].name, mine = store.cards.filter(c => cardKind(c) === kind);
  let queue = dueCards(kind).sort(() => Math.random() - 0.5).slice(0, 10);
  let correct = 0, missed = [], hintsUsed = 0, listensUsed = 0;
  function showCard(i, practice = false) {
    if (i >= queue.length) {
      save();
      render(`<div class="card center"><div class="big-emoji">✨</div><h2>${queue.length}개 중 ${correct}개 OK</h2>
        <div class="row center">${missed.length ? `<button class="btn primary" id="retry">틀린 ${missed.length}개만 다시</button>` : ''}<button class="btn ${missed.length ? '' : 'primary'}" id="again">한 번 더</button><button class="btn" id="home">복습 화면</button></div></div>
        ${missedHTML(missed, c => c.lid)}`);
      bindMissed(missed, c => c.lid);
      if (missed.length) $('#retry').onclick = () => { queue = missed; missed = []; correct = 0; hintsUsed = 0; listensUsed = 0; showCard(0, true); };
      $('#again').onclick = () => reviewScreen(kind); $('#home').onclick = () => go('review');
      return;
    }
    const c = queue[i];
    render(`<div class="muted small">${i + 1} / ${queue.length} · ${name} 카드 · 한국어 → 일본어로 말하기</div>
      <div class="small muted" id="listenLeft"></div>
      ${c.lines ? dialogTestHTML(c.lines, true) : sentenceCard(c.jp, c.ko, { hideJp: true, sp: c.sp, ctx: c.ctx, practice: false })}
      <div id="revTip" class="muted small"></div>
      <div class="nav"><span></span><button class="btn primary" id="nextCard">다음 →</button></div>`);
    const cards = $$('.sentence', main);
    cards.forEach(card => bindHints(card, { jp: card.dataset.jp, ko: card.dataset.ko }, { max: TEST_HINTS, used: () => hintsUsed, use: () => { hintsUsed++; } }));
    const graded = cards.map(() => null); // 줄마다 첫 시도만 점수로 기록
    bindSentenceCards({
      lid: c.lid,
      onGraded: (card, r) => {
        const k = cards.indexOf(card);
        graded[k] ??= r.grade;
        if (r.grade !== 'ok') { revealCard(card); say(card.dataset.jp); $('#revTip').textContent = '👂 정답을 듣고 한 번 따라 말해 보세요.'; }
        else $('#revTip').textContent = graded[k] !== 'ok' ? '👍 이번엔 OK! (기록은 첫 시도 기준)' : graded.includes(null) ? '👍 좋아요. 나머지 줄도 말해 보세요.' : '';
      },
    });
    bindDialogStars(main, c.lid, () => c.lines);
    limitListen(cards, $('#listenLeft'), { max: TEST_LISTENS, used: () => listensUsed, use: () => { listensUsed++; } });
    cards.forEach((card, k) => $('.reveal', card).addEventListener('click', () => { graded[k] ??= 'ng'; }));
    $('#nextCard').onclick = () => {
      if (!skipOK(graded)) return;
      const ok = graded.every(g => g === 'ok');
      if (ok) correct++; else missed.push(c);
      if (!practice) {
        const cs = store.cards.filter(x => c.ids.includes(x.id)), box = ok ? Math.min(Math.min(...cs.map(x => x.box)) + 1, INTERVALS.length - 1) : 0, at = Date.now(); // 동기화로 카드 목록이 바뀌었을 수 있어서 id로 찾음
        cs.forEach(x => { x.box = box; x.at = at; x.due = at + Math.max(INTERVALS[box], ok ? 1 : 0) * DAY + (ok ? 0 : 10 * 60000); });
      }
      showCard(i + 1, practice);
    };
  }
  if (!queue.length) return noCards(name, mine, q => { queue = q; showCard(0, true); });
  showCard(0);
}

// ---------- 전화 회화 ----------
// 대화는 이 기기에만 저장(동기화 안 함). 저장 자체는 토큰을 쓰지 않고, AI에게는 최근 부분만 보내서 길어져도 비용이 일정함.
// store.calls: [{ id, topic, at, history: [{role, content}], log: [말풍선 데이터], cost, turns, mode, target, kind?, seed?, rp? }]
// rp(롤플레잉): { id, step: 지금 순서, done: {순서: [해낸 목표 번호]}, fin: {순서: true}, start: 첫마디를 아직 못 받음, tips: 표현·팁 화면을 보는 중 }
const TALKS = [
  { kind: 'free', icon: '💬', t: '자유 대화', d: '일상, 여행, 음식, 취미 등 무엇이든. ゆき의 첫 이야기는 매번 달라져요.' },
  { kind: 'news', icon: '📰', t: '요즘 이슈·뉴스', d: '최근 소식을 찾아서 쉬운 일본어로 들려주고 이야기해요.' },
];
const SEEDS = ['오늘 하루', '주말 계획', '좋아하는 음식', '최근에 먹은 맛있는 것', '가 보고 싶은 여행지', '기억에 남는 여행', '취미', '요즘 보는 드라마나 영화', '좋아하는 음악', '날씨와 계절', '일이나 공부', '운동과 건강', '가족이나 친구', '요즘 사고 싶은 것', '쉬는 날을 보내는 방법'];
const newCall = x => ({ id: Date.now().toString(36), at: Date.now(), history: [], log: [], cost: 0, turns: 0, mode: 'normal', target: '', ...x });
const NUMS = '①②③④⑤⑥';
const rpOf = c => c.rp && ROLEPLAYS.find(r => r.id === c.rp.id);
const rpDivider = (r, i) => ({ t: 'sys', html: `<b>${NUMS[i]} ${escapeHTML(r.steps[i].t)}</b><br>${escapeHTML(r.steps[i].scene)}<br>상대: ${escapeHTML(r.steps[i].who)}` });
// 홈 버튼에 보여줄 진도: 끝낸 순서는 ✅, 지금 하는 순서는 굵게
function rpProgress(r) {
  const c = store.rpCalls[r.id];
  if (!c || !c.turns) return `<small>${r.steps.map(s => escapeHTML(s.t)).join(' → ')}</small>`;
  const all = r.steps.every((_, i) => c.rp.fin[i]);
  return `<small>${r.steps.map((s, i) => c.rp.fin[i] ? `✅ ${escapeHTML(s.t)}` : i === c.rp.step ? `<b class="now">▶ ${escapeHTML(s.t)}</b>` : `${NUMS[i]} ${escapeHTML(s.t)}`).join('<br>')}</small>${all ? '' : '<span class="rp-go">이어서 하기</span>'}`;
}
const newRp = r => ({ rp: { id: r.id, step: 0, done: {}, fin: {}, start: true }, log: [rpDivider(r, 0)] });
const CALL_KEEP = 10;   // 저장해 두는 대화 수
const CALL_SEND = 20;   // AI에게 보내는 최근 메시지 수 (주고받기 10번)
const CALL_LOG = 200;   // 대화 하나에 남기는 말풍선 수
const callPending = new Map(); // 답을 기다리는 중인 대화: id → Promise (화면을 나갔다 와도 이어짐)
let callScreenNo = 0;          // 화면을 옮기면 바뀜 → 이전 통화 화면은 더 이상 말하거나 듣지 않음
const costNote = '<b>오차</b>: 달러 금액은 API가 알려준 실제 토큰 수 × 공식 단가(웹 검색은 1번에 $0.01 추가)라 거의 정확해요. 원화는 1달러 = 1,450원으로 고정 계산해서 환율만큼 차이가 나고, 세금·카드 수수료는 빠져 있어요. 정확한 청구액은 Console의 Usage에서 확인하세요.';

function callScreen(id) {
  if (!S().apiKey) {
    render(`<div class="card center"><div class="big-emoji">📞</div><h2>전화 회화</h2>
      <p>AI 친구 「ゆき」와 통화하듯 대화해요.<br>틀린 표현은 글로 고쳐 주고, 한국어로 말하면 일본어로 답하면서 그 말을 일본어로 어떻게 하는지도 글로 보여줘요.</p>
      <p class="muted">설정에서 Claude API 키를 먼저 넣어주세요.</p><button class="btn primary" id="toSet">설정으로</button></div>`);
    $('#toSet').onclick = () => go('settings'); return;
  }
  if (id) {
    const c = store.calls.find(x => x.id === id) || Object.values(store.rpCalls).find(x => x.id === id);
    return c ? callRoom(c) : go('call');
  }
  const cut = s => [...s].length > 16 ? [...s].slice(0, 16).join('') + '…' : s;
  const lastOf = c => { const x = [...c.log].reverse().find(y => y.t === 'ai' || y.t === 'me'); return !x ? '' : x.jp ? toSurface(x.jp) : x.text.replace(/《/g, '[').replace(/》/g, ']'); };
  const open = new Set(store.ui.callsOpen ? store.calls : store.calls.slice(0, 2)); // 평소에는 최근 2개만
  render(`<h1>📞 전화 회화</h1>
    ${store.calls.length ? `<h2>이어서 하기</h2><div class="calls">${store.calls.filter(c => open.has(c)).map(c => `<div class="call-item">
        <button class="call-open" data-id="${c.id}"><small>${new Date(c.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small>
          <span class="last">${escapeHTML(cut(lastOf(c)))}</span></button>
        <button class="btn icon call-del" data-id="${c.id}" title="이 대화 지우기">🗑</button></div>`).join('')}</div>
      ${store.calls.length > 2 ? `<button class="btn ghost tiny" id="moreCalls">${store.ui.callsOpen ? '접기 ▴' : `지난 대화 ${store.calls.length - 2}개 더 보기 ▾`}</button>` : ''}
      <p class="muted small">최근 대화 ${CALL_KEEP}개까지 이 기기에 저장돼요. 저장만으로는 비용이 들지 않아요. <button class="btn ghost tiny" id="delAll">모두 지우기</button></p>` : ''}
    <h2>🎭 롤플레잉</h2><p class="muted">일본 여행에서 겪는 상황을 순서대로 연습해요. 순서마다 할 말을 다 하면 다음 순서로 넘어가요. 하던 상황을 누르면 이어서 해요.</p>
    <div class="rps">${ROLEPLAYS.map(r => `<button class="btn rp" data-rp="${r.id}"><b>${r.icon} ${escapeHTML(r.title)}${store.rpDone[r.id] ? ' <span class="rp-ok">✓</span>' : ''}</b>${rpProgress(r)}</button>`).join('')}</div>
    <h2>💬 ゆき와 대화</h2><p class="muted">친구와 통화하듯 이야기해요. 궁금한 걸 물으면서 이어 가면 돼요. 질문을 받고 싶으면 "질문해 줘"라고 말해 보세요. 문장이 안 떠오르면 아는 단어만 말해도 짐작해서 받아 주고, 온전한 문장을 글로 보여줘요.</p>
    <div class="topics">${TALKS.map(t => `<button class="btn topic" data-kind="${t.kind}"><b>${t.icon} ${t.t}</b><small>${t.d}${t.kind === 'news' && !S().webSearch ? ' (설정에서 웹 검색을 켜야 소식을 찾아요)' : ''}</small></button>`).join('')}</div>
    <div class="card small cost-card"><b>💰 이번 달 AI 비용</b> ${won(monthUsage().cost)}<div class="muted tinytext">${costNote}</div></div>`);
  const start = c => { store.calls = [c, ...store.calls].slice(0, CALL_KEEP); save(); go('call/' + c.id); };
  $$('.topic').forEach(b => b.onclick = () => {
    const t = TALKS.find(x => x.kind === b.dataset.kind);
    start(newCall({ kind: t.kind, topic: t.t, seed: shuffle([...SEEDS])[0] }));
  });
  $$('.rp').forEach(b => b.onclick = () => {
    const r = ROLEPLAYS.find(x => x.id === b.dataset.rp);
    const c = store.rpCalls[r.id] ??= newCall({ topic: `${r.icon} ${r.title}`, ...newRp(r) }); // 하던 게 있으면 이어서
    save(); go('call/' + c.id);
  });
  if ($('#moreCalls')) $('#moreCalls').onclick = () => { store.ui.callsOpen = !store.ui.callsOpen; save(); keepScroll(() => callScreen()); };
  $$('.call-open').forEach(b => b.onclick = () => go('call/' + b.dataset.id));
  $$('.call-del').forEach(b => b.onclick = () => {
    if (!confirm('이 대화를 지울까요?')) return;
    store.calls = store.calls.filter(c => c.id !== b.dataset.id); save(); keepScroll(() => callScreen());
  });
  if ($('#delAll')) $('#delAll').onclick = () => { if (confirm('저장된 대화를 모두 지울까요?')) { store.calls = []; save(); callScreen(); } };
}

// ---------- 롤플레잉: 순서 막대, 할 일, 표현·팁 ----------
const rpStepBar = (r, rp) => `<div class="rp-steps">${[...r.steps.map(s => s.t), '표현·팁'].map((t, i) => `<button class="chip ${(i === r.steps.length ? rp.tips : !rp.tips && i === rp.step) ? 'on' : ''}" data-step="${i}">${rp.fin[i] ? '✅' : NUMS[i]} ${escapeHTML(t)}</button>`).join('')}</div>`;
const rpStepDone = (r, rp) => (rp.done[rp.step] || []).length >= r.steps[rp.step].goals.length;
// 순서 i를 처음부터 시작. 바로 다음 순서로 갈 때만 앞 대화를 기억함 (인원, 이름 등)
function rpStart(conv, r, i) {
  const rp = conv.rp;
  if (i === rp.step) { // 이 순서만 다시: 앞 순서의 대화와 기억은 그대로
    conv.history = [...(rp.base || [])];
    let k = conv.log.length - 1;
    while (k >= 0 && !(conv.log[k].t === 'sys' && conv.log[k].html?.startsWith(`<b>${NUMS[i]} `))) k--;
    if (k >= 0) conv.log.splice(k);
  } else conv.history = i === rp.step + 1 ? conv.history.slice(-10).map(m => ({ ...m, content: m.content.replace(/"goals_done":\[[^\]]*\]/, '"goals_done":[]') })) : [];
  rp.base = [...conv.history];
  conv.resetNo = (conv.resetNo || 0) + 1; callPending.delete(conv.id);
  Object.assign(rp, { step: i, start: true, tips: false }); rp.done[i] = [];
  Object.assign(conv, { mode: 'normal', target: '', at: Date.now() });
  conv.log.push(rpDivider(r, i));
  save(); callRoom(conv);
}
const RP_REDO = t => `「${t}」 순서만 처음부터 다시 할까요?\n(앞 순서의 대화는 그대로 있어요)`;
function bindRpSteps(conv, r) {
  const rp = conv.rp;
  $$('[data-step]').forEach(b => b.onclick = () => {
    const i = Number(b.dataset.step);
    if (i === r.steps.length) { if (!rp.tips) { rp.tips = true; save(); callRoom(conv); } return; }
    if (rp.tips && i === rp.step) { rp.tips = false; save(); return callRoom(conv); } // 하던 순서로 돌아가기
    if (i === rp.step) { if (confirm(RP_REDO(r.steps[i].t))) rpStart(conv, r, i); return; }
    if (!rpStepDone(r, rp) && !confirm(`지금 순서가 아직 안 끝났어요. 「${r.steps[i].t}」 순서로 옮길까요?`)) return;
    rpStart(conv, r, i);
  });
}
function rpTipsScreen(conv, r) {
  const rp = conv.rp, all = r.steps.every((_, i) => rp.fin[i]);
  render(`<div class="call-head"><b>${escapeHTML(conv.topic)}</b></div>${rpStepBar(r, rp)}
    ${all ? '<div class="card center"><div class="big-emoji">🎉</div><b>모든 순서를 끝냈어요!</b><div class="muted small">아래 표현과 팁까지 보면 완벽해요.</div></div>' : ''}
    <h2>🗣 자주 쓰는 말</h2><p class="guide">🔊로 듣고 따라 말해 보세요. ☆를 누르면 모은 문장에 저장돼요.</p>
    ${r.say.map(([jp, ko, note]) => sentenceCard(jp, ko, { note })).join('')}
    <h2>👂 자주 듣는 말</h2><div class="card rp-phrases">${rpPhrases(r.hear)}</div>
    <h2>💡 알아 두면 좋은 팁</h2><div class="card"><ul class="rp-tips">${r.tips.map(t => `<li>${rubyInHTML(escapeHTML(t))}</li>`).join('')}</ul></div>
    <div class="row center"><button class="btn" id="rpAgain">모든 순서를 처음부터</button><button class="btn primary" id="toList">목록으로</button></div>`);
  bindSentenceCards(); bindRpSteps(conv, r); bindRpPhrases();
  $('#rpAgain').onclick = () => { if (confirm('이 롤플레잉의 대화를 모두 지우고 첫 순서부터 다시 할까요?')) resetCall(conv); };
  $('#toList').onclick = () => go('call');
}
const rpPhrases = list => list.map(([jp, ko]) => `<button class="rp-ph" data-ph="${escapeHTML(jp)}"><span class="jp">${toRubyHTML(jp)}</span> 🔊<small>${escapeHTML(ko)}</small></button>`).join('');
const bindRpPhrases = () => $$('[data-ph]').forEach(b => b.onclick = () => { if (!$('.listening')) say(b.dataset.ph); });
function resetCall(conv) {
  const r = rpOf(conv);
  conv.resetNo = (conv.resetNo || 0) + 1;
  Object.assign(conv, { history: [], log: [], cost: 0, turns: 0, mode: 'normal', target: '', at: Date.now() }, conv.seed ? { seed: shuffle([...SEEDS])[0] } : {}, r ? newRp(r) : {});
  callPending.delete(conv.id); save(); callRoom(conv);
}

function callRoom(conv) {
  const R = rpOf(conv), rp = conv.rp;
  if (R && rp.tips) return rpTipsScreen(conv, R);
  const needStart = () => R ? rp.start : !conv.history.length;  // 상대의 첫마디를 아직 못 받음
  const who = R ? '상대가' : 'ゆき가';
  const learned = ALL.filter(l => store.progress[l.id]?.done);
  const patterns = (learned.length ? learned : ALL.slice(0, 4)).map(l => l.words ? `${l.pattern} 단어 (${l.words.map(([w]) => toSurface(w)).join('·')})` : `${l.pattern} (${l.title})`);
  const search = !R && S().webSearch;
  const news = conv.kind === 'news' || (!conv.kind && conv.topic === '요즘 이슈·뉴스');
  const system = () => R ? roleplaySystem({ rp: R, index: rp.step, patterns, done: rp.done[rp.step] })
    : conversationSystem({ topic: conv.seed || conv.topic, patterns, casual: learned.some(l => (l.level > 4 && !l.words) || l.id.startsWith('L3-')), search, news });
  let busy = false;
  let ended = false;

  render(`<div class="call-head"><div>${R ? `<b>${escapeHTML(conv.topic)}</b>` : `<b>ゆき</b> <span class="muted small">· ${escapeHTML(conv.topic)}</span>`}</div></div>
    ${R ? `${rpStepBar(R, rp)}<div class="rp-goals" id="rpGoals"></div>` : ''}
    <div class="call-sub"><span class="muted small" id="callCost"></span><button class="btn ghost tiny" id="cReset">🔄 ${R ? '이 순서만 다시' : '대화 초기화'}</button></div>
    <div id="log" class="log"></div>
    <div id="rpDone"></div>
    <div id="live" class="live muted"></div>
    <div class="call-bar">
      <div class="call-tools" id="cTools" hidden><button class="btn" id="cClear">🗑 지우고 다시</button><button class="btn" id="cPause">⏸ 잠깐 멈춤</button></div>
      <div class="cbtn"><button class="btn round ko" id="cKo">🇰🇷</button><small id="cKoCap">한국어</small></div>
      <div class="cbtn"><button class="btn round mic-big" id="cMic">🎤</button><small id="cMicCap">말하기</small></div>
      <div class="cbtn"><button class="btn round hang" id="cEnd">📵</button><small>끊기</small></div>
    </div>`);
  const myNo = callScreenNo;                       // render()가 바꿔 둔 번호
  const alive = () => myNo === callScreenNo && !ended;
  const log = $('#log'), live = $('#live'), costEl = $('#callCost');
  const setLive = t => { live.textContent = t; };
  const listening = () => !!$('#cMic')?.classList.contains('listening');
  let pauseTurn = () => false;                    // 말하는 중에 userTurn이 채움
  const showEnd = () => live.scrollIntoView({ behavior: 'smooth', block: 'end' }); // 받아쓰는 글자가 버튼 위에 보이게
  const drawCost = () => { costEl.textContent = `이번 대화 ${won(conv.cost)}`; };
  drawCost();
  // 롤플레잉: 이번 순서에서 할 일과, 다 해냈을 때의 "다음 순서" 카드
  function drawRp() {
    if (!R) return;
    const s = R.steps[rp.step], done = rp.done[rp.step] || [], box = $('#rpGoals');
    const open = $('details', box)?.open;
    box.innerHTML = `<div class="small"><b>🎯 할 일</b> ${done.length}/${s.goals.length}</div>
      <ul>${s.goals.map((g, i) => `<li class="${done.includes(i + 1) ? 'on' : ''}">${done.includes(i + 1) ? '✅' : '⬜'} ${escapeHTML(g)}</li>`).join('')}</ul>
      <details ${open ? 'open' : ''}><summary class="small">💡 쓸 수 있는 표현</summary><div class="rp-phrases">${rpPhrases(s.phrases)}</div></details>`;
    bindRpPhrases();
    if (!rpStepDone(R, rp)) return;
    const next = rp.step + 1, last = next === R.steps.length;
    $('#rpDone').innerHTML = `<div class="card center rp-done"><b>🎉 「${escapeHTML(s.t)}」 순서가 끝났어요!</b>
      <div class="row center"><button class="btn primary" id="rpNext">다음: ${NUMS[next]} ${last ? '자주 쓰는 표현·팁' : escapeHTML(R.steps[next].t)} →</button></div></div>`;
    $('#rpNext').onclick = () => { if (last) { rp.tips = true; save(); callRoom(conv); } else rpStart(conv, R, next); };
    $$('[data-step]').forEach((b, i) => { if (rp.fin[i]) b.textContent = `✅ ${R.steps[i].t}`; });
  }
  drawRp(); if (R) bindRpSteps(conv, R);

  const koPart = html => html.replace(/《([^》]*)》/g, '<b class="ko-part">[$1]</b>'); // 도중에 한국어로 말한 부분
  // AI가 한자에 읽기를 빠뜨렸으면 문장 전체를 히라가나로 아래에 적음
  const yomiHTML = x => x.yomi && /[一-鿿々]/.test(x.jp.replace(/[一-鿿々]+\[[^\]]+\]/g, '')) ? `<div class="yomi">${escapeHTML(x.yomi)}</div>` : '';
  // 말풍선 데이터 → 화면
  function draw(x, scroll = true) {
    const d = document.createElement('div');
    d.className = 'bubble ' + ({ 'ko-ans': 'ai ko-ans', 'me-ko': 'me ko' }[x.t] || x.t);
    if (x.t === 'ai' || x.t === 'suggest') d.innerHTML = `<div class="jp">${toRubyHTML(x.jp)}</div>${yomiHTML(x)}${!x.ko ? '' : x.t === 'ai' ? '<button class="ko ko-tap" aria-expanded="false">👆 눌러서 뜻 보기</button>' : `<div class="ko">${escapeHTML(x.ko)}</div>`}<button class="btn icon tiny">🔊</button>${x.hard ? '<div class="small muted">💡 전화 회화에서 다루기엔 어려운 주제예요. 더 쉬운 질문으로 바꿔 보세요.</div>' : ''}${x.src?.length ? `<div class="src-list small muted">🔎 찾아본 자료: ${x.src.map(s => `<a href="${escapeHTML(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(s.title)}</a>`).join(' · ')}</div>` : ''}`;
    else if (x.t === 'fix') d.innerHTML = `${x.guess ? `<div>🧩 <span class="small">이렇게 알아들었어요:</span> <b>${escapeHTML(x.guess)}</b></div>` : ''}<div>✍️ ${x.guess ? '<span class="small">문장으로 말하면:</span>' : x.ko ? '<span class="small">일본어로 말하면:</span>' : x.mix ? '<span class="small">전부 일본어로:</span>' : `<s>${escapeHTML(toSurface(x.wrong))}</s> →`} <b>${toRubyHTML(x.jp)}</b> <button class="btn icon tiny">🔊</button></div>${yomiHTML(x)}<div class="small">${toRubyHTML(x.text)}</div>`;
    else if (x.t === 'ko-ans') d.innerHTML = `💬 ${toRubyHTML(x.text)} <button class="btn icon tiny">🔊</button>`;
    else if (x.t === 'sys') d.innerHTML = x.html;
    else d.innerHTML = koPart(escapeHTML(x.text)) + (x.grade ? `<div class="small grade ${x.grade}">${{ ok: '✅ OK', close: '🟡 거의', ng: '🔴 아쉬워요' }[x.grade]} ${x.pct}%</div>` : '');
    const tap = d.querySelector('.ko-tap');         // AI 말의 한국어 뜻: 누르면 보이고, 다시 누르면 숨김
    if (tap) tap.onclick = () => { const on = tap.classList.toggle('on'); tap.setAttribute('aria-expanded', on); tap.textContent = on ? x.ko : '👆 눌러서 뜻 보기'; };
    const b = d.querySelector('.btn');
    if (b) b.onclick = () => { if (listening() && !paused && !pauseTurn()) return; x.t === 'ko-ans' ? sayMixed(x.text) : sayLong(x.jp); };
    log.appendChild(d);
    if (scroll) showEnd();
  }
  const sys = html => draw({ t: 'sys', html });
  // 저장하면서 그리기 (화면을 나간 뒤 도착한 답도 저장은 됨)
  function add(x) {
    conv.log.push(x); if (conv.log.length > CALL_LOG) conv.log.splice(0, conv.log.length - CALL_LOG);
    conv.at = Date.now(); save();
    if (alive()) draw(x);
  }

  async function send(content) {
    busy = true; setLive(`${who} 생각 중…`);
    const slow = setTimeout(() => { if (alive() && busy && search) setLive(`${who} 생각 중… (찾아보고 답할 때는 조금 더 걸려요)`); }, 5000);
    const user = { role: 'user', content };
    const resetNo = conv.resetNo || 0;
    const job = (async () => {
      const { raw, data, sources } = await conversationTurn({ apiKey: S().apiKey, model: S().model, system: system(), history: [...conv.history.slice(-CALL_SEND), user], tag: conv, search });
      if ((conv.resetNo || 0) !== resetNo) return null;   // 기다리는 사이에 초기화됨
      conv.history.push(user, { role: 'assistant', content: raw });
      conv.history = conv.history.slice(-CALL_SEND);
      if (R) {
        const n = R.steps[rp.step].goals.length, i = rp.step;
        if (!rp.start && Array.isArray(data.goals_done)) rp.done[i] = [...new Set([...(rp.done[i] || []), ...data.goals_done.map(Number).filter(g => g >= 1 && g <= n && Number.isInteger(g))])];
        rp.start = false;
        if (rpStepDone(R, rp)) { rp.fin[i] = true; if (R.steps.every((_, k) => rp.fin[k])) store.rpDone[R.id] = Date.now(); }
      }
      return record(data, { mix: content.startsWith('[mix]'), ko: content.startsWith('[ko]'), src: sources });
    })();
    callPending.set(conv.id, job);
    try {
      const next = await job;
      busy = false;
      if (alive()) { drawCost(); drawRp(); if (next) { if (R && rpStepDone(R, rp)) showEnd(); await perform(next); } }
    } catch (e) {
      if (alive()) { sys(`⚠️ ${escapeHTML(e.message)}`); setLive(needStart() ? '' : '🎤를 눌러 다시 말해 주세요'); if (needStart()) retryStart(); }
    } finally { clearTimeout(slow); busy = false; if (callPending.get(conv.id) === job) callPending.delete(conv.id); }
  }
  function retryStart() {
    sys('<button class="btn" id="cStart">다시 걸기</button>');
    $('#cStart').onclick = e => { e.target.closest('.bubble').remove(); send('[start]'); };
  }

  // AI 답을 말풍선으로 저장하고, 소리 내어 읽을 것만 돌려줌. 교정(fix)은 글로만 보여주고 읽지 않음
  function record(d, { mix = false, ko = false, src = [] } = {}) {
    conv.mode = 'normal'; conv.target = '';
    const speakList = [];
    if (d.ko_intent === 'translate' && d.suggest_ja) {
      conv.mode = 'repeat-suggest'; conv.target = d.suggest_ja;
      add({ t: 'suggest', jp: d.suggest_ja, yomi: d.suggest_yomi || '', ko: '이렇게 말해 보세요' });
      return { say: [() => say(d.suggest_ja)], live: '👆 따라 말해 보세요' };
    }
    if (d.ko_intent === 'question' && d.ko_answer) { add({ t: 'ko-ans', text: d.ko_answer }); speakList.push(() => sayMixed(d.ko_answer)); }
    if (d.reply_ja) { add({ t: 'ai', jp: d.reply_ja, ko: d.reply_ko || '', ...(src.length ? { src } : {}), ...(d.too_hard ? { hard: true } : {}) }); speakList.push(() => sayLong(d.reply_ja)); }
    if (d.correction && d.correction.right) add({ t: 'fix', wrong: d.correction.wrong || '', jp: d.correction.right, yomi: d.correction.yomi || '', text: d.correction.explain_ko || '', ...(d.correction.guess_ko ? { guess: d.correction.guess_ko } : {}), ...(mix ? { mix: true } : {}), ...(ko ? { ko: true } : {}) });
    save();
    return { say: speakList, live: R && rpStepDone(R, rp) ? '' : R ? '🎤를 눌러 대답하세요' : '🎤를 눌러 묻거나 이야기해 보세요' };
  }
  async function perform({ say: list, live: msg }) {
    setLive(msg);
    for (const f of list) { if (!alive() || listening()) return; await f(); } // 다 읽은 뒤에는 🎤를 누를 때까지 기다림
  }

  // 듣는 중 버튼 모양: 🎤는 "다 말했어요", 왼쪽 버튼은 지금과 다른 언어로 바꾸기
  let paused = false;
  function micUI(state) { // null(쉬는 중) | 'ja' | 'ko'
    const ko = $('#cKo'), mic = $('#cMic'); if (!ko || !mic) return;
    mic.classList.toggle('listening', !!state); mic.classList.toggle('ko-on', state === 'ko');
    if (!state) paused = false;
    mic.classList.toggle('paused', paused);
    $('#cTools').hidden = !state; $('#cPause').textContent = paused ? '▶️ 이어서 말하기' : '⏸ 잠깐 멈춤';
    ko.textContent = state === 'ko' ? '🇯🇵' : '🇰🇷'; ko.classList.toggle('switchable', !!state);
    $('#cKoCap').textContent = state === 'ja' ? '한국어로' : state === 'ko' ? '일본어로' : '한국어';
    $('#cMicCap').textContent = state ? '다 말했어요' : '말하기';
  }
  async function userTurn(lang) {
    if (busy || !alive() || !$('#cMic') || $('#cMic').classList.contains('listening')) return;
    let now = lang, soFar = '', clearing = false;
    paused = false;
    const name = { ja: '일본어', ko: '한국어' };
    const showLive = ready => {
      if (!alive()) return;
      const head = clearing ? '⏳ 지우는 중' : paused ? '⏸ 잠깐 멈춤' : ready ? `● ${name[now]}로 듣는 중` : `⏳ ${name[now]}로 바꾸는 중`;
      setLive(`${head}… ${soFar.replace(/《/g, '[').replace(/》/g, ']')}`);
    };
    pauseTurn = () => { if (!pauseListening()) return false; paused = true; micUI(now); showLive(true); return true; };
    $('#cPause').onclick = () => {
      if (!paused) return pauseTurn();
      stopSpeaking();
      if (resumeListening()) { paused = false; micUI(now); showLive(true); }
    };
    $('#cClear').onclick = () => {
      stopSpeaking(); clearing = true;
      if (!clearListening()) { clearing = false; return; }
      paused = false; soFar = ''; micUI(now); showLive(false);
    };
    micUI(now); showLive(true); showEnd();
    let alts = [], langs = [], segs = [];
    try {
      ({ alternatives: alts, langs, segs } = await hear({
        lang, silenceMs: S().callSilence * 1000, startTimeoutMs: 12000, maxMs: 90000,
        onInterim: t => { soFar = t; showLive(true); showEnd(); },
        onLang: (l, ready) => { if (!alive()) return; now = l; if (ready) clearing = false; paused = false; micUI(l); showLive(ready); },
      }));
    } catch (e) { if (alive()) sys(`⚠️ ${escapeHTML(e.message)}`); }
    finally { if (myNo === callScreenNo) micUI(null); }
    if (!alive() || busy) return;
    if (!alts.length) { setLive('잘 못 들었어요. 🎤를 눌러 다시 말해 주세요.'); return; }
    const heard = alts[0];
    if (langs.length > 1) { add({ t: 'me', text: heard }); return send(`[mix] ${heard}${hearNotes(segs)}`); }
    if (langs[0] === 'ko') { add({ t: 'me-ko', text: heard }); return send(`[ko] ${heard}`); }
    if (conv.mode === 'repeat-suggest' && conv.target) {
      const r = scoreAttempt(conv.target, alts, S().threshold);
      add({ t: 'me', text: heard, grade: r.grade, pct: Math.round(r.score * 100) });
    } else add({ t: 'me', text: heard });
    send(`[ja] ${heard}${hearNotes(segs)}`);
  }

  $('#cMic').onclick = () => { if (listening()) return stopListening(); userTurn('ja'); };
  $('#cKo').onclick = () => { if (listening()) { stopSpeaking(); return switchListening(); } userTurn('ko'); };
  $('#cReset').onclick = () => {
    if (R) { if (confirm(RP_REDO(R.steps[rp.step].t))) rpStart(conv, R, rp.step); }
    else if (confirm('이 대화를 지우고 처음부터 다시 할까요?')) resetCall(conv);
  };
  $('#cEnd').onclick = () => {
    ended = true; stopListening(); stopSpeaking(); setLive('');
    sys(`통화 종료. 수고했어요! 👋<br>${conv.turns}번 주고받음 · 비용 ${won(conv.cost)}<br>대화는 저장됐어요.`);
    $('#cReset').remove(); $('#rpDone').innerHTML = '';
    $('.call-bar').innerHTML = '<button class="btn" id="again">이어서 통화</button><button class="btn primary" id="toList">목록으로</button>';
    $('#again').onclick = () => callRoom(conv); $('#toList').onclick = () => go('call');
  };

  conv.log.forEach(x => draw(x, false));
  if (conv.log.length) setTimeout(() => { if (alive()) window.scrollTo(0, document.body.scrollHeight); }, 0);
  const pending = callPending.get(conv.id);
  if (pending) {           // 답을 기다리다 나갔던 대화: 도착하면 화면을 새로 그림
    busy = true; setLive(`${who} 생각 중…`);
    pending.catch(() => { }).then(() => { if (alive()) callRoom(conv); });
  } else if (needStart()) send('[start]');
  else {
    const last = conv.log[conv.log.length - 1];
    setLive(R && rpStepDone(R, rp) ? '' : last && last.t.startsWith('me') ? '마지막 말에 답을 못 받았어요. 🎤를 눌러 다시 말해 주세요' : conv.mode === 'repeat-suggest' ? '👆 따라 말해 보세요' : '🎤를 눌러 이어서 대답하세요');
  }
}

// ---------- 설정 ----------
// 화면에서 바꾼 값은 draft에만 담아 두고, "저장"을 눌러야 실제 설정(store.settings)에 적용
let settingsDraft = null;
const settingsDirty = () => !!settingsDraft && Object.keys(settingsDraft).some(k => settingsDraft[k] !== (store.settings[k] ?? ''));
function saveSettings() {
  Object.assign(store.settings, settingsDraft);
  save(true); applyFurigana();
}
// ---------- 기기 간 연동 (연동 코드) ----------
// 다른 설정과 달리 "저장"을 누르지 않아도 바로 적용. store.sync = { code, v, h, at }는 이 기기에만 저장
const syncText = () => syncStatus.error ? '⚠️ ' + escapeHTML(syncStatus.error) : store.sync?.at ? `✅ 마지막 연동: ${new Date(store.sync.at).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : '아직 연동 전이에요';
const syncBoxHTML = () => !SYNC_READY ? '<h3>📱💻 기기 간 연동</h3><p class="muted small">준비 중이에요.</p>' : `<h3>📱💻 기기 간 연동</h3>${syncOn() ? `
    <div class="muted small">내 연동 코드</div>
    <div class="sync-code" id="codeShow">${escapeHTML(store.sync.code)}</div>
    <div class="row"><button class="btn" id="codeCopy">📋 복사</button><button class="btn" id="syncGo">🔄 지금 연동</button><button class="btn ghost" id="codeOff">연결 끊기</button></div>
    <p class="small" id="syncInfo">${syncText()}</p>
    <p class="muted small">다른 기기에서도 설정을 열고 이 코드를 넣으세요. 앱을 열 때와 공부한 뒤에 자동으로 합쳐져요. <b>코드를 아는 사람은 내 기록을 볼 수 있으니</b> 다른 사람에게 알려 주지 마세요.</p>` : `
    <p class="muted small">노트북과 휴대폰에 같은 <b>연동 코드</b>를 넣으면 진도·복습·모은 문장·단어장이 합쳐져요. 한쪽 기록이 다른 쪽을 덮어쓰지 않아요.</p>
    <button class="btn primary wide" id="codeNew">🔗 새 연동 코드 만들기</button>
    <label>이미 코드가 있거나 직접 정하고 싶다면<input type="text" id="codeIn" placeholder="예: K7QM-3XPD-9RTA" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
    <div class="row"><button class="btn" id="codeJoin">연결</button></div>
    <p class="small" id="syncInfo"></p>`}
    <p class="muted tinytext">기록은 코드로 암호화해서 인터넷 저장소에 올려요. API 키, 설정, 전화 회화 내용은 올라가지 않고 기기마다 따로 있어요.</p>`;
function bindSyncBox() {
  if (!SYNC_READY) return;
  const info = t => { const el = $('#syncInfo'); if (el) el.innerHTML = t; };
  const redraw = () => { const box = $('#syncBox'); if (box) { box.innerHTML = syncBoxHTML(); bindSyncBox(); } };
  const connect = async code => {
    store.sync = { code, v: 0, h: '', at: 0 }; save(true); redraw(); info('연동 중…');
    const ok = await syncNow(); redraw();
    toast(ok ? '✅ 연결했어요. 다른 기기에도 같은 코드를 넣어 주세요.' : '⚠️ 아직 연동하지 못했어요');
  };
  if (syncOn()) {
    $('#codeCopy').onclick = async () => {
      try { await navigator.clipboard.writeText(store.sync.code); toast('📋 코드를 복사했어요'); }
      catch { getSelection().selectAllChildren($('#codeShow')); toast('코드를 길게 눌러 복사해 주세요'); }
    };
    $('#syncGo').onclick = async () => { info('연동 중…'); await syncNow(); info(syncText()); };
    $('#codeOff').onclick = () => {
      if (!confirm('이 기기의 연결을 끊을까요?\n이 기기의 기록은 그대로 남아요. 다시 연결하려면 코드가 필요하니 적어 두세요.')) return;
      delete store.sync; syncStatus.error = ''; save(true); redraw();
    };
    return;
  }
  $('#codeNew').onclick = () => connect(makeCode());
  $('#codeIn').onkeydown = e => { if (e.key === 'Enter') $('#codeJoin').click(); };
  $('#codeJoin').onclick = async () => {
    const code = $('#codeIn').value.trim(), btn = $('#codeJoin'), len = [...normCode(code)].length;
    if (len < CODE_MIN) return info(`⚠️ 코드는 ${CODE_MIN}글자 이상이어야 해요. 지금은 ${len}글자예요. (띄어쓰기와 -는 빼고 셈)`);
    btn.disabled = true; info('코드를 확인하는 중…');
    try {
      const had = await hasAccount(code);
      if (!btn.isConnected) return; // 확인하는 사이 다른 화면으로 감
      info('');
      if (had || confirm('이 코드로 저장된 기록이 아직 없어요.\n\n다른 기기의 코드를 넣은 거라면 [취소]를 누르고 오타가 없는지 확인해 주세요.\n처음 쓰는 코드라면 [확인]을 눌러 시작하세요.')) return connect(code);
    } catch (e) { info('⚠️ ' + escapeHTML(e.message)); }
    btn.disabled = false;
  };
}
// ---------- 백업과 복구 ----------
const timeText = t => new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const sizeText = b => b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))}KB` : `${(b / 1024 / 1024).toFixed(1)}MB`;
const countText = n => `완료 ${n.done}과 · 말한 문장 ${n.said} · 단어 ${n.words} · 모은 문장 ${n.saved}`;
async function drawBackup() {
  const box = $('#backupBox'); if (!box) return;
  let list = [], bad = backupStatus.error;
  try { list = await listBackups(); } catch { bad ||= '이 브라우저에서는 자동 저장을 쓸 수 없어요 (비공개 창인지 확인해 주세요)'; }
  if (!box.isConnected) return;
  const day = $('#bkDay', box)?.value, b = backupStatus;
  box.innerHTML = `<h3>💾 매일 자동 저장</h3>
    <p class="muted small">앱을 연 날마다 진행 상태를 한 벌씩 저장해요. 기록이 없어지면 날짜를 골라 되돌릴 수 있어요.</p>
    <p class="small">${bad ? '⚠️ ' + escapeHTML(bad) : list.length ? `✅ 마지막 저장: ${timeText(list[0].at)}<br><span class="muted">${list.length}일치 · 모두 ${sizeText(list.reduce((a, x) => a + x.size, 0))}</span>` : '아직 저장한 기록이 없어요. 공부를 시작하면 저장돼요.'}</p>
    ${list.length ? `<label>되돌릴 날짜<select id="bkDay">${list.map(x => `<option value="${x.day}" ${x.day === day ? 'selected' : ''}>${dayLabel(x.day)} · 말한 문장 ${x.n.said} · 단어 ${x.n.words}</option>`).join('')}</select></label>
      <div class="row"><button class="btn" id="bkRestore">↩️ 이날 기록 복구</button></div>` : ''}
    ${canFolder() ? `<div class="bk-part"><b>📁 노트북 폴더에도 저장</b>
      ${b.folder ? `<p class="small">${b.folderError ? '⚠️ ' + escapeHTML(b.folderError) : b.ask ? '⚠️ 폴더에 쓰려면 허용이 필요해요.' : `✅ 「${escapeHTML(b.folder)}」 폴더 · 마지막 저장 ${b.folderAt ? timeText(b.folderAt) : '전'}`}</p>
        <div class="row">${b.ask ? '<button class="btn primary" id="bkAllow">폴더에 저장 허용</button>' : ''}<button class="btn" id="bkFolder">폴더 바꾸기</button><button class="btn ghost" id="bkNoFolder">그만 저장</button></div>`
        : `<p class="muted small">위의 저장은 브라우저 안에 있어서, 인터넷 사용 기록을 지우면 함께 지워져요. 폴더를 한 번 정해 두면 날마다 파일로도 남아요.</p><div class="row"><button class="btn primary" id="bkFolder">📁 저장할 폴더 정하기</button></div>`}</div>` : ''}
    <div class="bk-part"><b>📄 파일로 저장하고 복구하기</b>
      <div class="row"><button class="btn" id="bkSave">⬇️ 지금 상태 저장</button><button class="btn" id="bkOpen">⬆️ 파일에서 복구</button><input type="file" id="bkFile" accept=".gz,.json,application/gzip,application/json" hidden></div></div>
    <p class="muted tinytext">복구하면 지금 기록과 합쳐요. 지금 있는 기록은 줄어들지 않아요. API 키와 연동 코드는 저장 파일에 들어가지 않아요.</p>`;
  const recover = async (get, name) => {
    try {
      const snap = await get(), n = countOf(snap.data);
      if (!confirm(`${name} 기록을 되돌릴까요?\n\n${countText(n)}\n\n지금 기록과 합쳐요. 그 뒤에 지운 단어와 모은 문장도 다시 생겨요.`)) return;
      restore(store, snap); fixSpelling(store); fixVocab(); fixWords(store); save();
      await backupNow(); syncNow();
      toast(`✅ 복구했어요 · ${countText(countOf(store))}`);
    } catch (e) { toast('⚠️ ' + e.message); }
  };
  const guard = fn => async () => { try { await fn(); } catch (e) { if (e?.name !== 'AbortError') toast('⚠️ 폴더에 저장하지 못했어요'); } drawBackup(); }; // AbortError: 폴더 고르기를 취소함
  if ($('#bkRestore')) $('#bkRestore').onclick = () => { const d = $('#bkDay').value; recover(() => loadBackup(d), dayLabel(d)); };
  if ($('#bkFolder')) $('#bkFolder').onclick = guard(chooseFolder);
  if ($('#bkAllow')) $('#bkAllow').onclick = guard(allowFolder);
  if ($('#bkNoFolder')) $('#bkNoFolder').onclick = guard(forgetFolder);
  $('#bkSave').onclick = async () => {
    const f = await backupFile(), a = document.createElement('a');
    a.href = URL.createObjectURL(f); a.download = f.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  $('#bkOpen').onclick = () => $('#bkFile').click();
  $('#bkFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) recover(() => readBackupFile(f), `「${f.name}」`); };
}
function settingsScreen() {
  const { apiKey, model, furigana, rate, voiceJa, threshold, silence, callSilence, webSearch } = S();
  const s = settingsDraft = { apiKey, model, furigana, rate, voiceJa, threshold, silence, callSilence, webSearch };
  const jaVoices = voicesFor('ja');
  render(`<h1>⚙️ 설정</h1>
    <div class="card">
      <h3>AI 튜터 (선택)</h3>
      <p class="muted small">Claude API 키를 넣으면 질문 답변과 전화 회화가 켜져요. 키는 <b>이 기기 브라우저에만</b> 저장돼요 (PC·휴대폰 각각 한 번씩 입력).</p>
      <details class="small"><summary>API 키 받는 법</summary>
        <ol>
          <li>platform.claude.com (Claude Console)에 로그인 — claude.ai 구독과는 <b>별개 결제</b>예요.</li>
          <li>Billing에서 크레딧 충전 (최소 금액부터 가능).</li>
          <li>API Keys → Create Key → 이름 예: "nihongo-phone". 키는 생성 직후 <b>한 번만</b> 보여요.</li>
          <li>복사해서 아래 칸에 붙여넣기. 기기마다 키를 따로 만들면 잃어버렸을 때 그 키만 끄면 돼요.</li>
        </ol></details>
      <label>API 키<input type="password" id="apiKey" value="${escapeHTML(s.apiKey)}" placeholder="sk-ant-..." autocomplete="off"></label>
      <label>모델<select id="model">
        <option value="claude-opus-5-5">Opus 5.5 · 가장 똑똑함 · 10분 통화 약 450원</option>
        <option value="claude-sonnet-5-5">Sonnet 5.5 · 균형 · 10분 통화 약 230원</option>
        <option value="claude-haiku-5-5">Haiku 5.5 · 가장 빠름 · 10분 통화 약 10원</option>
      </select></label>
      <label class="inline"><input type="checkbox" id="webS" ${s.webSearch ? 'checked' : ''}> 전화 회화에서 궁금한 것을 물으면 웹 검색하기</label>
      <p class="muted small">필요할 때만 AI가 검색해요. 검색 1번에 약 15원과 찾은 글을 읽는 비용이 더 들어요.</p>
      <p class="small"><b>💰 이번 달 비용</b> ${(m => m.calls ? `${won(m.cost)}<br><span class="muted">${m.calls}회 · 입력 ${m.input.toLocaleString()} / 출력 ${m.output.toLocaleString()} 토큰</span>` : '아직 없음')(monthUsage())}</p>
      <p class="muted tinytext">${costNote} 기기를 연동하면 기기별 사용량을 더해서 보여줘요.</p>
    </div>
    <div class="card">
      <h3>표시·음성</h3>
      <label class="inline"><input type="checkbox" id="furi" ${s.furigana ? 'checked' : ''}> 후리가나 표시</label>
      <label>읽기 속도 <span id="rateV">${s.rate}</span><input type="range" id="rate" min="0.5" max="1.2" step="0.05" value="${s.rate}"></label>
      <label>일본어 음성<select id="voice"><option value="">자동 선택</option>${jaVoices.map(v => `<option ${v.name === s.voiceJa ? 'selected' : ''}>${escapeHTML(v.name)}</option>`).join('')}</select></label>
      <button class="btn" id="testVoice">🔊 테스트: ビールを二つください</button>
      <label>OK 기준 <span id="thV">${Math.round(s.threshold * 100)}%</span><input type="range" id="th" min="0.6" max="1" step="0.05" value="${s.threshold}"></label>
      <p class="muted small">음성인식 결과와 목표 문장의 가나가 이 비율 이상 같으면 OK.</p>
      <label>말 끝 대기 시간 · 수업·복습 <span id="silV">${s.silence}초</span><input type="range" id="sil" min="0.5" max="4" step="0.5" value="${s.silence}"></label>
      <p class="muted small">이 시간 동안 조용하면 말이 끝난 걸로 보고 채점해요. 생각하며 천천히 말한다면 늘리세요. 다 말했으면 🎤 버튼을 다시 눌러 바로 채점할 수도 있어요.</p>
      <label>말 끝 대기 시간 · 전화 회화 <span id="csilV">${s.callSilence}초</span><input type="range" id="csil" min="1" max="8" step="0.5" value="${s.callSilence}"></label>
      <p class="muted small">전화 회화에서 이 시간 동안 조용하면 말이 끝난 걸로 봐요. 🎤를 다시 누르면 바로 보내요.</p>
    </div>
    <div class="card" id="syncBox">${syncBoxHTML()}</div>
    <div class="card" id="backupBox"><h3>💾 매일 자동 저장</h3></div>
    <div class="card"><h3>기록 지우기</h3><button class="btn danger" id="reset">진도·복습·오답 기록 초기화</button>
      <p class="muted small">모은 문장과 단어장은 지워지지 않아요. 기기를 연동 중이면 저장된 기록이 다시 합쳐지니, 먼저 모든 기기의 연결을 끊고 초기화하세요.</p></div>
    <div class="save-bar"><span class="small" id="dirtyMsg"></span><button class="btn primary" id="saveSet">저장</button></div>`);
  const changed = () => {
    const d = settingsDirty();
    $('#saveSet').disabled = !d; $('#dirtyMsg').textContent = d ? '저장하지 않은 변경이 있어요' : '저장을 눌러야 설정이 적용돼요';
  };
  changed();
  $('#saveSet').onclick = () => { saveSettings(); changed(); toast('✅ 설정을 저장했어요'); };
  $('#model').value = s.model;
  $('#apiKey').oninput = e => { s.apiKey = e.target.value.trim(); changed(); };
  $('#model').onchange = e => { s.model = e.target.value; changed(); };
  $('#webS').onchange = e => { s.webSearch = e.target.checked; changed(); };
  $('#furi').onchange = e => { s.furigana = e.target.checked; changed(); };
  $('#rate').oninput = e => { s.rate = Number(e.target.value); $('#rateV').textContent = s.rate; changed(); };
  $('#voice').onchange = e => { s.voiceJa = e.target.value; changed(); };
  $('#testVoice').onclick = () => speak('ビールを二つください。', { rate: s.rate, voiceName: s.voiceJa });
  $('#th').oninput = e => { s.threshold = Number(e.target.value); $('#thV').textContent = Math.round(s.threshold * 100) + '%'; changed(); };
  $('#sil').oninput = e => { s.silence = Number(e.target.value); $('#silV').textContent = s.silence + '초'; changed(); };
  $('#csil').oninput = e => { s.callSilence = Number(e.target.value); $('#csilV').textContent = s.callSilence + '초'; changed(); };
  bindSyncBox(); drawBackup();
  $('#reset').onclick = async () => {
    if (confirm('진도, 복습 카드, 오답 기록, 날짜별 기록, 어려운 수업 표시를 모두 지울까요?\n(지우기 전 상태는 "매일 자동 저장"에 남아요)')) {
      await backupNow();
      store.progress = {}; store.cards = []; store.stats = {}; store.heard = {}; store.drillPage = {}; store.tests = {}; store.days = {}; store.marks = {}; store.gmarks = {}; store.rev = {}; save(); go('');
    }
  };
}

// 연동: 앱을 열 때·화면을 떠나거나 돌아올 때·인터넷이 다시 연결될 때·공부한 뒤 15초 후
const syncWarn = () => syncOn() && syncStatus.error && !syncStatus.offline ? '<button class="banner sync-warn">⚠️ 기기 연동이 안 되고 있어요. 눌러서 확인하기</button>' : '';
const drawSyncWarn = () => { if (syncOn() && $('#syncInfo')) $('#syncInfo').innerHTML = syncText(); const el = $('#syncWarn'); if (el) { el.innerHTML = syncWarn(); $$('.sync-warn').forEach(b => b.onclick = () => go('settings')); } };
initSync({ store, save, fix: d => { fixSpelling(d); fixWords(d); }, onStatus: drawSyncWarn, onChanged: () => {
  fixVocab();
  // 통화·설정·복습·시험 중이거나 질문 창이 열려 있으면 화면을 다시 그리지 않음 (하던 일이 끊김)
  if (document.querySelector('.listening, .modal') || settingsDraft || /^#(call\/|review|savedtest|test|leveltest|forms|vocab\/(n\d\/|today|test|hard|pairs\/))/.test(location.hash) || (vocabHide && location.hash === '#vocab/mine')) return;
  keepScroll(route);
} });
// 매일 자동 저장: 앱을 열 때(연동으로 합치기 전), 공부한 뒤 20초 후, 화면을 떠날 때
const drawBackupAsk = () => {
  drawBackup();
  const el = $('#backupAsk'); if (!el) return;
  const b = backupStatus;
  el.innerHTML = b.ask ? '<button class="banner sync-warn">💾 오늘 기록을 노트북 폴더에 저장하려면 여기를 눌러 주세요</button>' : b.folderError ? `<button class="banner sync-warn">⚠️ ${escapeHTML(b.folderError)}</button>` : '';
  if (el.firstChild) el.firstChild.onclick = () => b.ask ? allowFolder().then(() => { if (!b.ask && !b.folderError) toast('💾 노트북 폴더에 저장했어요'); }) : go('settings');
};
initBackup(store, drawBackupAsk);
route();
backupNow();
syncNow();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') backupNow(); syncNow(); });
window.addEventListener('online', () => syncNow());
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js');
