// 음성 엔진: TTS(읽어주기) + 음성인식 + 발음 비교
// 일본어(ja-JP)가 항상 기본. 한국어(ko-KR)는 명시적으로 요청할 때만.
import { YOMI, numberAt } from './yomi.js';

// ---------- 루비 표기 처리 ----------
const RUBY_RE = /([一-鿿々]+)\[([^\]]+)\]/g;
const KANJI = /[一-鿿々]/;

export function toSurface(src) { return src.replace(RUBY_RE, '$1'); }
export function toReading(src) { return src.replace(RUBY_RE, '$2'); }
// 읽어주기용: 음성 엔진이 한자를 다른 음으로 읽는 경우(十→じゅう, 歯→し, 明日→あす)는 가나로 바꿔서 읽힘
const TTS_KANA = {
  '十[とお]': 'とお', '二十歳[はたち]': 'はたち', '明日[あした]': 'あした', '何[なん]': 'なん', '何時[なんじ]': 'なんじ', '四時[よじ]': 'よじ', '七時[しちじ]': 'しちじ', '七時半[しちじはん]': 'しちじはん', '九時[くじ]': 'くじ', '何[なに]': 'なに',
  '歯[は]': 'ハ', '手[て]': 'テ', '人[ひと]': 'ひと', '一人[ひとり]': 'ひとり', '来[こ]': 'こ', '後[うし]': 'うし', '上[うえ]': 'うえ', '下[した]': 'した',
  '辛[から]': 'から', '方[ほう]': 'ほう', '何月[なんがつ]': 'なんがつ', '何日[なんにち]': 'なんにち', '通[とお]': 'とお',
  '正直[しょうじき]': 'しょうじき', '昨夜[ゆうべ]': 'ゆうべ', '一昨日[おととい]': 'おととい', '明後日[あさって]': 'あさって', '他[ほか]': 'ほか', '後[あと]': 'あと', '角[かど]': 'かど', '描[か]': 'か',
  '開[あ]': 'あ', '開[ひら]': 'ひら', '降[ふ]': 'ふ', '降[お]': 'お', '空[あ]': 'あ', '空[す]': 'す', '止[と]': 'と', '止[や]': 'や',
};
// 숫자로 시작하는 날짜·시각·개수는 모두 가나로 읽힘 (음성 엔진이 十二月을 じゅうにつき로 읽음)
const NUM_WORD = /^[一二三四五六七八九十]+(月|日|日間|時|時半|時間|分|分前|人|回|冊|枚|月.+|時.+分)$/;
export function toSpeech(src) {
  return toSurface(src.replace(RUBY_RE, (m, k, r) => TTS_KANA[m] ?? (NUM_WORD.test(k) ? r : m)));
}
export function toRubyHTML(src) {
  return escapeHTML(src).replace(RUBY_RE, '<ruby>$1<rt>$2</rt></ruby>');
}
// 이미 HTML인 설명문(우리가 쓴 데이터)에 루비만 입힐 때
export function rubyInHTML(html) { return html.replace(RUBY_RE, '<ruby>$1<rt>$2</rt></ruby>'); }
export function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- 한자 → 가나 사전 (인식 결과 정규화용) ----------
const DICT = new Map(Object.entries({
  お願い: 'おねがい', 願い: 'ねがい', 私: 'わたし', 僕: 'ぼく', 今日: 'きょう', 明日: 'あした', 昨日: 'きのう',
  大丈夫: 'だいじょうぶ', 一緒: 'いっしょ', 本当: 'ほんとう', 日本: 'にほん', 日本語: 'にほんご', 韓国: 'かんこく',
  何: 'なに', 誰: 'だれ', 時間: 'じかん', 美味しい: 'おいしい', 美味: 'おい', 難しい: 'むずかしい', 面白い: 'おもしろい',
  可愛い: 'かわいい', 机: 'つくえ', 椅子: 'いす', 鞄: 'かばん', 隣: 'となり', 御: 'お', 下さい: 'ください', 有難う: 'ありがとう',
  済みません: 'すみません', 初めまして: 'はじめまして', 宜しく: 'よろしく', 其れ: 'それ', 此れ: 'これ',
  一: 'いち', 二: 'に', 三: 'さん', 四: 'よん', 五: 'ご', 十: 'じゅう', 円: 'えん', 中: 'なか', 後ろ: 'うしろ',
}));

// 한 한자에 읽기가 여러 개일 수 있음 (何 = なに/なん, 方 = ほう/かた). 나머지 읽기는 yomi.js
const READINGS = new Map([...DICT].map(([k, v]) => [k, [v]]));
function addReading(k, r) {
  const list = READINGS.get(k) || [];
  if (!list.includes(r)) READINGS.set(k, [...list, r]);
}
for (const [k, list] of YOMI) list.forEach(r => addReading(k, r));

// 수업 데이터의 漢字[よみ]를 모두 사전에 등록
export function registerReadings(texts) {
  for (const t of texts) {
    for (const m of t.matchAll(RUBY_RE)) {
      const [, k, r] = m;
      addReading(k, r);
    }
  }
}
// 문장에 나온 숫자(12月 → 月:12)와 요일(火). 다른 숫자나 요일로 말했는지 확인할 때 씀
function numbersIn(s) {
  s = s.normalize('NFKC');
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const x = numberAt(s, i);
    if (x) { if (x.unit) out.push([x.unit, x.n]); i += x.len - 1; }
    else if (/^[月火水木金土日]曜/.test(s.slice(i))) out.push(['曜', s[i]]);
  }
  return out;
}
const numberDiffers = (want, got) => want.some(([u, n]) => got.some(x => x[0] === u) && !got.some(x => x[0] === u && x[1] === n));
let sortedKeys = null;
// 인식 문장 → 토큰: {c: 가나 한 글자} / {r: [읽기 후보]} (아는 한자) / {k: 글자 수} (모르는 한자 덩어리)
function tokenize(text) {
  text = text.normalize('NFKC');
  if (!sortedKeys || sortedKeys.length !== READINGS.size) sortedKeys = [...READINGS.keys()].sort((a, b) => b.length - a.length);
  const t = [];
  let i = 0;
  while (i < text.length) {
    const num = numberAt(text, i), key = sortedKeys.find(k => text.startsWith(k, i));
    // 숫자 표현(12月, 十二月)과 사전의 낱말 중 긴 쪽. 길이가 같으면 읽기를 합침 (一日 = いちにち/ついたち)
    if (num && (!key || num.len >= key.length)) {
      const same = key && key.length === num.len ? READINGS.get(key) : [];
      t.push({ r: [...new Set([...same, ...num.readings])].map(normalize), s: text.slice(i, i + num.len) }); i += num.len; continue;
    }
    if (key) { t.push({ r: READINGS.get(key).map(normalize), s: key }); i += key.length; continue; }
    if (KANJI.test(text[i])) {
      const p = t[t.length - 1];
      if (p && p.k) { p.k++; p.s += text[i]; } else t.push({ k: 1, s: text[i] });
      i++; continue;
    }
    const s = text[i++];
    [...normalize(s)].forEach((c, n) => t.push({ c, s: n ? '' : s }));
  }
  return t;
}
function kanjiToKana(text) {
  return tokenize(text).map(x => x.c ?? (x.r ? x.r[0] : '')).join('');
}

// 가타카나→히라가나, 문장부호·공백 제거, 장음은 유지
export function normalize(s) {
  return s
    .normalize('NFKC')
    .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s、。！？!?,.・「」『』（）()〜~…:：;；"'“”]/g, '')
    .toLowerCase();
}

// ---------- 비교 ----------
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d;
}
function similarity(a, b) {
  if (!a.length && !b.length) return 1;
  const d = levenshtein(a, b);
  return 1 - d[a.length][b.length] / Math.max(a.length, b.length);
}

// 목표 가나 기준으로 어떤 글자가 틀렸는지 표시 (ok / miss)
function diffMarks(exp, got) {
  const d = levenshtein(exp, got);
  let i = exp.length, j = got.length;
  const marks = Array(exp.length).fill('ok');
  while (i > 0 && j > 0) {
    const cost = exp[i - 1] === got[j - 1] ? 0 : 1;
    if (d[i][j] === d[i - 1][j - 1] + cost) { if (cost) marks[i - 1] = 'miss'; i--; j--; }
    else if (d[i][j] === d[i - 1][j] + 1) { marks[i - 1] = 'miss'; i--; }
    else j--;
  }
  while (i > 0) marks[--i] = 'miss';
  return marks;
}

// 사전에 없는 한자 덩어리는 목표 가나 몇 글자(1자당 1~3, 가타카나 자리 제외)와 대응한다고 보고
// 발음 부분만 비교한다. (예: 寿司 ↔ すし, 難しく ↔ むずかしく)
// 목표 가나 각 글자가 원문에서 가타카나였는지 (외래어 자리는 한자가 대신할 수 없음)
function katakanaMask(target) {
  const mask = [];
  let last = 0;
  const push = (txt, kata) => { for (const c of txt) if (normalize(c)) mask.push(kata && /[ァ-ヶー]/.test(c)); };
  for (const m of target.matchAll(RUBY_RE)) { push(target.slice(last, m.index), true); push(m[2], false); last = m.index + m[0].length; }
  push(target.slice(last), true);
  return mask;
}
// 쉼표·마침표 자리(가나 위치). 여기서 쉬면 음성인식이 앞소리를 길게 적기도 함: 彼、来る → カレー来る
function pausesOf(target) {
  const at = new Set();
  let n = 0;
  for (const c of toReading(target)) { const k = normalize(c).length; if (!k && n) at.add(n); n += k; }
  return at.add(n);
}
const VOWEL = {};
['あかがさざただなはばぱまやらわゃぁ', 'いきぎしじちぢにひびぴみりぃ', 'うくぐすずつづぬふぶぷむゆるゅぅ', 'えけげせぜてでねへべぺめれぇ', 'おこごそぞとどのほぼぽもよろをょぉ']
  .forEach((row, i) => [...row].forEach(c => VOWEL[c] = ['あ', 'い', 'う', 'えい', 'おう'][i]));
const stretches = (prev, c) => c === 'ー' || c === 'っ' || !!VOWEL[prev]?.includes(c);
function alignKana(exp, tok, kata = [], pauses = new Set()) {
  const n = exp.length, m = tok.length, INF = 1e9;
  const d = Array.from({ length: n + 1 }, () => Array(m + 1).fill(INF));
  const from = Array.from({ length: n + 1 }, () => Array(m + 1).fill(null));
  d[0][0] = 0;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const cur = d[i][j]; if (cur === INF) continue;
    const relax = (a, b, v, f) => { if (v < d[a][b]) { d[a][b] = v; from[a][b] = f; } };
    if (i < n) relax(i + 1, j, cur + 1, ['del', i, j]);                 // 목표 글자 빠짐
    if (j < m) {
      const t = tok[j];
      if (t.c !== undefined) {
        if (i && pauses.has(i) && stretches(exp[i - 1], t.c)) relax(i, j + 1, cur, ['rest', i, j]); // 쉬면서 길어진 소리
        relax(i, j + 1, cur + 1, ['ins', i, j]);                          // 군더더기 글자
        if (i < n) relax(i + 1, j + 1, cur + (exp[i] === t.c ? 0 : 1), ['sub', i, j]);
      } else if (t.r) {                                                   // 아는 한자: 읽기 후보 중 하나와 비교
        relax(i, j + 1, cur + t.r[0].length, ['ins', i, j]);
        t.r.forEach((rd, ri) => {
          if (i + rd.length > n) return;
          let miss = 0; for (let x = 0; x < rd.length; x++) if (exp[i + x] !== rd[x]) miss++;
          relax(i + rd.length, j + 1, cur + miss, ['rd', i, j, ri]);
        });
      } else {
        relax(i, j + 1, cur + t.k, ['ins', i, j]);
        for (let k = 1; k <= 3 * t.k && i + k <= n && !kata[i + k - 1]; k++) relax(i + k, j + 1, cur + Math.max(0, t.k - k), ['kan', i, j]);
      }
    }
  }
  // 되짚어서 표시(marks)와 "들린 가나"를 만든다 (한자 덩어리 자리는 목표 가나로 채움)
  const marks = Array(n).fill('ok');
  let gotKana = '';
  const ops = [];                    // 채점 이유(why.js)에 씀: 목표 a~b 자리에 무엇이 들렸는지
  let i = n, j = m;
  while (i > 0 || j > 0) {
    const f = from[i][j]; if (!f) break;
    const [op, pi, pj, ri] = f;
    const t = op === 'del' ? null : tok[pj];
    if (op !== 'rest') ops.unshift({ a: pi, b: i, ok: d[i][j] === d[pi][pj], got: !t ? '' : t.c ?? (op === 'rd' ? t.r[ri] : op === 'kan' ? exp.slice(pi, i) : t.r ? t.r[0] : ''), surf: t ? t.s : '' });
    if (op === 'del') marks[pi] = 'miss';
    else if (op === 'rest') { /* 쉬면서 길어진 소리는 세지 않음 */ }
    else if (op === 'rd') { const rd = tok[pj].r[ri]; for (let x = 0; x < rd.length; x++) if (exp[pi + x] !== rd[x]) marks[pi + x] = 'miss'; gotKana = rd + gotKana; }
    else if (op === 'sub') { if (exp[pi] !== tok[pj].c) marks[pi] = 'miss'; gotKana = tok[pj].c + gotKana; }
    else if (op === 'kan') gotKana = exp.slice(pi, i) + gotKana;
    else if (tok[pj].c !== undefined) gotKana = tok[pj].c + gotKana;
    else if (tok[pj].r) gotKana = tok[pj].r[0] + gotKana;
    i = pi; j = pj;
  }
  const cost = d[n][m];
  return { score: 1 - cost / Math.max(n, gotKana.length, 1), marks, gotKana, ops };
}

// target: 루비 표기 원문, alternatives: 인식 후보 문자열 배열
// 표기(히라가나·가타카나·한자)와 상관없이 발음(가나)만 비교한다.
// ううん(아니)은 음성인식이 거의 항상 うーん·う〜ん·ううーん으로 적음 → 목표에 ううん이 있으면 같은 말로 봄
const UUN = /[うウ][うウぅゥー〜~～]+[んン]/g;
export function scoreAttempt(target, alternatives, threshold = 0.85) {
  const fixUun = target.includes('ううん') ? s => s.replace(UUN, 'ううん') : s => s;
  const expKana = normalize(toReading(target));
  const kata = katakanaMask(target), pauses = pausesOf(target);
  let best = { score: -1, heard: '', gotKana: '', marks: [] };
  for (const alt of alternatives) {
    const r = alignKana(expKana, tokenize(fixUun(alt)), kata.length === expKana.length ? kata : [], pauses);
    if (r.score > best.score) best = { ...r, heard: alt };
  }
  const marks = best.marks;
  let grade = best.score >= threshold ? 'ok' : best.score >= threshold - 0.25 ? 'close' : 'ng';
  // 장음(ー)·촉음(っ)·발음(ん)·요음은 한 글자 차이로 뜻이 바뀌므로(ビール↔ビル) 틀리면 OK를 주지 않음
  const SPECIAL = /[ーっんゃゅょぁぃぅぇぉ]/;
  const count = (s, re) => (s.match(re) || []).length;
  const specialMiss = best.score < 1 && (
    marks.some((m, i) => m === 'miss' && SPECIAL.test(expKana[i])) ||
    count(expKana, /ー/g) !== count(best.gotKana, /ー/g) ||
    count(expKana, /っ/g) !== count(best.gotKana, /っ/g));
  if (specialMiss && grade === 'ok') grade = 'close';
  // 숫자나 요일을 다르게 말하면(7시→8시, 화요일→목요일) 글자는 비슷해도 OK를 주지 않음
  const hourMiss = numberDiffers(numbersIn(toSurface(target)), numbersIn(best.heard));
  if (hourMiss && grade === 'ok') grade = 'close';
  return { score: best.score, heard: best.heard, gotKana: best.gotKana, expKana, marks, ops: best.ops, grade, specialMiss, hourMiss };
}

// 패턴(must 그룹) 포함 여부 검사
export function checkPattern(text, must) {
  const variants = [text, kanjiToKana(text), normalize(kanjiToKana(text))];
  const missing = must.filter(group => !group.some(g => variants.some(v => v.includes(g))));
  return { ok: missing.length === 0, missing };
}

// ---------- TTS ----------
let voices = [];
function loadVoices() { voices = speechSynthesis.getVoices(); }
if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }

// 읽어주는 소리 크기 (0~1). 휴대폰 자체 볼륨보다 크게는 못 함
let volume = 1;
export function setVolume(v) { volume = v; }

export function voicesFor(lang) { return voices.filter(v => v.lang.replace('_', '-').startsWith(lang)); }

function pickVoice(lang, preferredName) {
  const list = voicesFor(lang);
  if (preferredName) { const v = list.find(v => v.name === preferredName); if (v) return v; }
  const rank = v => (/google|natural|neural|online/i.test(v.name) ? 0 : /kyoko|nanami|o-ren|haruka|ayumi|yuna|sunhi/i.test(v.name) ? 1 : 2);
  return list.sort((a, b) => rank(a) - rank(b))[0];
}

export function speak(text, { lang = 'ja', rate = 0.9, voiceName } = {}) {
  return new Promise(resolve => {
    if (!('speechSynthesis' in window)) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'ko' ? 'ko-KR' : 'ja-JP';
    const v = pickVoice(lang, voiceName);
    if (v) u.voice = v;
    u.rate = rate; u.volume = volume;
    u.onend = u.onerror = () => resolve();
    speechSynthesis.speak(u);
  });
}
// 한국어 문장 속 일본어를 일본어 음성으로 바꿔 읽기: 글자 종류로 나눠서 차례로 재생
const JA_RUN = /[ぁ-ゖァ-ヺー一-鿿々](?:[ぁ-ゖァ-ヺー一-鿿々、。？！・〜\d]|\s(?=[ぁ-ゖァ-ヺー一-鿿々]))*/g;
const PARTICLE = { は: 'わ', へ: 'え' }; // 조사만 따로 말할 때의 발음
export function splitMixed(text) {
  const t = toSpeech(text).replace(/[「」『』"“”]/g, '');
  const out = [];
  const push = (lang, s) => {
    if (/[\p{L}\p{N}]/u.test(s)) out.push({ lang, text: s.trim() });
  };
  let last = 0;
  for (const m of t.matchAll(JA_RUN)) {
    push('ko', t.slice(last, m.index));
    push('ja', PARTICLE[m[0]] || m[0]);
    last = m.index + m[0].length;
  }
  push('ko', t.slice(last));
  return out;
}
export const speakMixed = (text, opts) => playParts(splitMixed(text), opts);
// 긴 일본어는 문장마다 나눠서 재생 (크롬은 한 번에 길게 읽으면 중간에 끊김)
export const speakLong = (text, opts) => playParts((text.match(/[^。！？!?]+[。！？!?」]*/g) || []).map(t => ({ lang: 'ja', text: t })), opts);
function playParts(parts, { rate = 1, voiceName } = {}) {
  return new Promise(resolve => {
    if (!('speechSynthesis' in window) || !parts.length) return resolve();
    speechSynthesis.cancel();
    parts.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p.text);
      u.lang = p.lang === 'ko' ? 'ko-KR' : 'ja-JP';
      const v = pickVoice(p.lang, p.lang === 'ja' ? voiceName : undefined);
      if (v) u.voice = v;
      u.rate = p.lang === 'ja' ? rate : 1; u.volume = volume;
      u.onerror = () => resolve();              // 중간에 멈추면(cancel) 여기로 옴
      if (i === parts.length - 1) u.onend = () => resolve();
      speechSynthesis.speak(u);
    });
  });
}
export function stopSpeaking() { if ('speechSynthesis' in window) speechSynthesis.cancel(); }

// ---------- 음성인식 ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const recognitionSupported = !!SR;
let current = null;

// 말 중간에 쉬어도 끝내지 않음: silenceMs 동안 새 소리가 없을 때만 종료.
// 브라우저가 중간에 인식을 끊으면(안드로이드에서 흔함) 자동으로 다시 켜서 이어 붙임.
// 말하는 도중 switchListening()으로 일본어↔한국어 인식을 바꿀 수 있음 (앞에서 말한 내용은 그대로 이어 붙음)
// pauseListening()/resumeListening()으로 잠깐 멈췄다 이어 말하고, clearListening()으로 지금까지 한 말을 지우고 다시 말할 수 있음
// onInterim(text): 중간 결과 표시용, 바꿔 말한 한국어는 《수학》처럼 표시. onLang(lang, ready): 인식 언어가 바뀔 때
// 반환: { alternatives: string[], langs: 실제로 말한 언어들 } (빈 배열이면 못 알아들음)
let session = null;

export function listen({ lang = 'ja', onInterim, onLang, silenceMs = 2000, startTimeoutMs = 8000, maxMs = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!SR) return reject(new Error('이 브라우저는 음성인식을 지원하지 않아요. (Chrome 또는 Safari 권장)'));
    stopListening();
    stopSpeaking();
    const segments = [];        // 확정된 구간들: { lang, alts: 후보 배열 }
    let segInterim = '';        // 현재 구간의 중간 결과
    let segFinals = [];         // 현재 인식기 세션에서 확정된 구간들
    let heardAt = 0;            // 마지막으로 소리를 들은 시각
    let startedAt = Date.now();
    let waitFrom = startedAt, waitMs = startTimeoutMs; // 아직 소리가 없을 때 언제부터 얼마나 기다릴지
    let switching = false;      // 인식기를 잠시 세우는 중 (언어 바꾸기·지우기·멈추기)
    let dropping = false;       // 지금까지 한 말을 버리는 중
    let pausedAt = 0;           // 멈춘 시각 (0이면 듣는 중)
    let done = false;
    let timer = null;
    const me = { stop: () => finish(), switchLang, clear, pause, resume };
    session = me;

    const collect = () => [...segments, ...segFinals.map(alts => ({ lang, alts })), ...(segInterim ? [{ lang, alts: [segInterim] }] : [])].filter(s => s.alts[0].trim());
    // 구간을 이어 붙임. 언어가 섞였으면 한국어 부분을 《》로 감쌈
    const join = list => {
      const mixed = new Set(list.map(s => s.lang)).size > 1;
      let out = '';
      list.forEach((s, i) => {
        const ko = mixed && s.lang === 'ko';
        if (ko && list[i - 1]?.lang !== 'ko') out += '《';
        out += ko ? (out.endsWith('《') ? '' : ' ') + s.alts[0].trim() : s.alts[0];
        if (ko && list[i + 1]?.lang !== 'ko') out += '》';
      });
      return out;
    };
    const text = () => join(collect());
    function commit() {
      segments.push(...collect().slice(segments.length));
      segFinals = []; segInterim = '';
    }
    function drop() { if (dropping) { segments.length = 0; segFinals = []; segInterim = ''; dropping = false; } }
    // 지금 인식기를 멈춰 마지막 말을 확정한 뒤 then 실행. 받아들일 수 없는 때면 false
    function halt(then) {
      if (done || stopping || switching) return false;
      switching = true;
      const r = current;
      let moved = false;
      const go = () => {
        if (moved || done) return;
        moved = true; clearTimeout(wait);
        commit(); drop();
        if (r) { r.onstart = r.onresult = r.onend = r.onerror = null; try { r.abort(); } catch { } }
        current = null; switching = false;
        if (stopping) return finalize();
        then();
      };
      const wait = setTimeout(go, 900);
      if (!r) { go(); return true; }
      r.onend = go;
      try { r.stop(); } catch { go(); }
      return true;
    }
    function restart(wait) {
      if (pausedAt) { startedAt += Date.now() - pausedAt; pausedAt = 0; } // 멈춰 있던 시간은 최대 시간에서 뺌
      heardAt = 0; waitFrom = Date.now(); waitMs = wait;
      try { startOne(); } catch { finish(); }
    }
    // 인식 언어 바꾸기: 바로 다른 언어로 다시 켬 (멈춰 있었으면 이어서 듣기 시작)
    function switchLang() {
      const next = lang === 'ko' ? 'ja' : 'ko';
      const ok = halt(() => { lang = next; restart(Math.max(silenceMs, 6000)); });
      if (ok) onLang && onLang(next, false);
      return ok;
    }
    function clear() {
      const ok = halt(() => restart(startTimeoutMs));
      if (ok) dropping = switching;            // 인식기가 이미 꺼져 있었으면 halt가 벌써 끝남 → 아래에서 바로 지움
      if (ok && !dropping) { segments.length = 0; }
      return ok;
    }
    function pause() { return !pausedAt && halt(() => { pausedAt = Date.now(); onInterim && onInterim(text()); }); }
    function resume() {
      if (!pausedAt || done || stopping || switching) return false;
      restart(startTimeoutMs);
      return true;
    }
    // 끝낼 때: 인식기를 멈추고, 멈춘 직후 도착하는 최종 결과를 잠깐(최대 0.8초) 기다렸다가 확정.
    // 확정 후 도착하는 결과는 무시 (예전엔 이게 채점 화면을 덮어써서 결과가 순식간에 사라졌음)
    let stopping = false, graceTimer = null;
    function finish() {
      if (done || stopping) return;
      stopping = true; clearInterval(timer);
      if (current) {
        try { current.stop(); } catch { finalize(); return; }
        graceTimer = setTimeout(finalize, 800);
      } else finalize();
    }
    function finalize() {
      if (done) return;
      drop();
      done = true; clearTimeout(graceTimer);
      if (session === me) session = null;
      if (current) { current.onresult = current.onend = current.onerror = null; try { current.abort(); } catch { } }
      current = null;
      const all = collect();
      if (!all.length) return resolve({ alternatives: [], langs: [], segs: [] });
      const langs = [...new Set(all.map(s => s.lang))];
      // 앞 구간은 1순위로 고정하고 마지막 구간의 후보만 바꿔 여러 후보를 만든다
      const last = all[all.length - 1];
      // segs: 쉬어 가며 말한 구간별 후보 (전화 회화에서 단어만 띄엄띄엄 말했을 때 AI가 짐작하는 데 씀)
      resolve({ langs, segs: all.map(s => ({ lang: s.lang, alts: s.alts })), alternatives: last.alts.map(alt => join([...all.slice(0, -1), { lang: last.lang, alts: [alt] }])) });
    }

    function startOne() {
      const r = new SR();
      current = r;
      r.lang = lang === 'ko' ? 'ko-KR' : 'ja-JP';
      r.interimResults = true;
      r.maxAlternatives = 5;
      r.continuous = true;
      segFinals = []; segInterim = '';
      r.onstart = () => { if (!done && current === r) onLang && onLang(lang, true); };
      r.onresult = e => {
        if (done) return;
        heardAt = Date.now();
        const finals = [], interims = [];
        for (const res of e.results) {
          if (res.isFinal) finals.push(Array.from(res).map(a => a.transcript));
          else interims.push(res[0].transcript);
        }
        segFinals = finals;
        segInterim = interims.join('');
        if (!stopping && !dropping) onInterim && onInterim(text());
      };
      r.onerror = e => {
        if (done) return;
        if (e.error === 'no-speech' || e.error === 'aborted') return; // onend에서 처리
        if (stopping) return finalize();
        done = true; clearInterval(timer); current = null; session = null;
        if (e.error === 'not-allowed') reject(new Error('마이크 권한이 필요해요. 브라우저 설정에서 허용해 주세요.'));
        else reject(new Error('음성인식 오류: ' + e.error));
      };
      r.onend = () => {
        if (done) return;
        if (current === r) current = null;
        if (stopping) return finalize();   // segFinals/segInterim은 finalize에서 합침
        commit();
        // 아직 침묵 시간이 덜 지났으면 다시 듣기
        const now = Date.now();
        const waiting = heardAt ? now - heardAt < silenceMs : now - waitFrom < waitMs;
        if (waiting && now - startedAt < maxMs) { try { startOne(); } catch { finish(); } }
        else finish();
      };
      r.start();
    }

    timer = setInterval(() => {
      if (switching || pausedAt) return;
      const now = Date.now();
      if (heardAt && now - heardAt >= silenceMs) finish();
      else if (!heardAt && now - waitFrom >= waitMs) finish();
      else if (now - startedAt >= maxMs) finish();
    }, 200);
    startOne();
  });
}
export const switchListening = () => !!session && session.switchLang();
export const clearListening = () => !!session && session.clear();
export const pauseListening = () => !!session && session.pause();
export const resumeListening = () => !!session && session.resume();
export function stopListening() {
  if (session) session.stop();
  else if (current) { try { current.stop(); } catch { } current = null; }
}
