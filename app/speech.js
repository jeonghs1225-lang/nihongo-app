// 음성 엔진: TTS(읽어주기) + 음성인식 + 발음 비교
// 일본어(ja-JP)가 항상 기본. 한국어(ko-KR)는 명시적으로 요청할 때만.

// ---------- 루비 표기 처리 ----------
const RUBY_RE = /([一-鿿々]+)\[([^\]]+)\]/g;

export function toSurface(src) { return src.replace(RUBY_RE, '$1'); }
export function toReading(src) { return src.replace(RUBY_RE, '$2'); }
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
const DIGIT_COUNTERS = { '1つ': 'ひとつ', '2つ': 'ふたつ', '3つ': 'みっつ', '4つ': 'よっつ', '5つ': 'いつつ', '一つ': 'ひとつ', '二つ': 'ふたつ', '三つ': 'みっつ', '四つ': 'よっつ', '五つ': 'いつつ' };

// 수업 데이터의 漢字[よみ]를 모두 사전에 등록
export function registerReadings(texts) {
  for (const t of texts) {
    for (const m of t.matchAll(RUBY_RE)) {
      const [, k, r] = m;
      if (!DICT.has(k) || k.length > 1) DICT.set(k, r);
    }
  }
}

function kanjiToKana(text) {
  for (const [k, v] of Object.entries(DIGIT_COUNTERS)) text = text.split(k).join(v);
  const keys = [...DICT.keys()].sort((a, b) => b.length - a.length);
  let out = '';
  let i = 0;
  outer: while (i < text.length) {
    for (const k of keys) {
      if (text.startsWith(k, i)) { out += DICT.get(k); i += k.length; continue outer; }
    }
    out += text[i++];
  }
  return out;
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

// target: 루비 표기 원문, alternatives: 인식 후보 문자열 배열
export function scoreAttempt(target, alternatives, threshold = 0.85) {
  const expKana = normalize(toReading(target));
  const expSurf = normalize(toSurface(target));
  let best = { score: -1, heard: '', gotKana: '' };
  for (const alt of alternatives) {
    const rawN = normalize(alt);
    const gotKana = normalize(kanjiToKana(alt));
    const s = Math.max(similarity(expKana, gotKana), similarity(expSurf, rawN));
    if (s > best.score) best = { score: s, heard: alt, gotKana };
  }
  const marks = diffMarks(expKana, best.gotKana);
  let grade = best.score >= threshold ? 'ok' : best.score >= threshold - 0.25 ? 'close' : 'ng';
  // 장음(ー)·촉음(っ)·발음(ん)·요음은 한 글자 차이로 뜻이 바뀌므로(ビール↔ビル) 틀리면 OK를 주지 않음
  const SPECIAL = /[ーっんゃゅょぁぃぅぇぉ]/;
  const count = (s, re) => (s.match(re) || []).length;
  const specialMiss = best.score < 1 && (
    marks.some((m, i) => m === 'miss' && SPECIAL.test(expKana[i])) ||
    count(expKana, /ー/g) !== count(best.gotKana, /ー/g) ||
    count(expKana, /っ/g) !== count(best.gotKana, /っ/g));
  if (specialMiss && grade === 'ok') grade = 'close';
  return { ...best, expKana, marks, grade, specialMiss };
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
    u.rate = rate;
    u.onend = u.onerror = () => resolve();
    speechSynthesis.speak(u);
  });
}
export function stopSpeaking() { if ('speechSynthesis' in window) speechSynthesis.cancel(); }

// ---------- 음성인식 ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const recognitionSupported = !!SR;
let current = null;

// 말 중간에 쉬어도 끝내지 않음: silenceMs 동안 새 소리가 없을 때만 종료.
// 브라우저가 중간에 인식을 끊으면(안드로이드에서 흔함) 자동으로 다시 켜서 이어 붙임.
// onInterim(text): 중간 결과 표시용. 반환: { alternatives: string[] } (빈 배열이면 못 알아들음)
let session = null;

export function listen({ lang = 'ja', onInterim, silenceMs = 2000, startTimeoutMs = 8000, maxMs = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!SR) return reject(new Error('이 브라우저는 음성인식을 지원하지 않아요. (Chrome 또는 Safari 권장)'));
    stopListening();
    stopSpeaking();
    const segments = [];        // 확정된 구간들: 각 구간은 후보 배열
    let segInterim = '';        // 현재 구간의 중간 결과
    let segFinals = [];         // 현재 인식기 세션에서 확정된 구간들
    let heardAt = 0;            // 마지막으로 소리를 들은 시각
    const startedAt = Date.now();
    let done = false;
    let timer = null;
    const me = { stop: () => finish() };
    session = me;

    const text = () => [...segments, ...segFinals].map(a => a[0]).join('') + segInterim;
    function finish() {
      if (done) return;
      done = true; clearInterval(timer);
      if (session === me) session = null;
      try { current && current.stop(); } catch { }
      current = null;
      const all = [...segments, ...segFinals];
      if (segInterim) all.push([segInterim]);
      if (!all.length) return resolve({ alternatives: [] });
      // 앞 구간은 1순위로 고정하고 마지막 구간의 후보만 바꿔 여러 후보를 만든다
      const head = all.slice(0, -1).map(a => a[0]).join('');
      resolve({ alternatives: all[all.length - 1].map(alt => head + alt) });
    }

    function startOne() {
      const r = new SR();
      current = r;
      r.lang = lang === 'ko' ? 'ko-KR' : 'ja-JP';
      r.interimResults = true;
      r.maxAlternatives = 5;
      r.continuous = true;
      segFinals = []; segInterim = '';
      r.onresult = e => {
        heardAt = Date.now();
        const finals = [], interims = [];
        for (const res of e.results) {
          if (res.isFinal) finals.push(Array.from(res).map(a => a.transcript));
          else interims.push(res[0].transcript);
        }
        segFinals = finals;
        segInterim = interims.join('');
        onInterim && onInterim(text());
      };
      r.onerror = e => {
        if (e.error === 'no-speech' || e.error === 'aborted') return; // onend에서 처리
        done = true; clearInterval(timer); current = null; session = null;
        if (e.error === 'not-allowed') reject(new Error('마이크 권한이 필요해요. 브라우저 설정에서 허용해 주세요.'));
        else reject(new Error('음성인식 오류: ' + e.error));
      };
      r.onend = () => {
        if (current === r) current = null;
        if (done) return;
        segments.push(...segFinals);
        if (segInterim) segments.push([segInterim]);
        segFinals = []; segInterim = '';
        // 아직 침묵 시간이 덜 지났으면 다시 듣기
        const now = Date.now();
        const waiting = heardAt ? now - heardAt < silenceMs : now - startedAt < startTimeoutMs;
        if (waiting && now - startedAt < maxMs) { try { startOne(); } catch { finish(); } }
        else finish();
      };
      r.start();
    }

    timer = setInterval(() => {
      const now = Date.now();
      if (heardAt && now - heardAt >= silenceMs) finish();
      else if (!heardAt && now - startedAt >= startTimeoutMs) finish();
      else if (now - startedAt >= maxMs) finish();
    }, 200);
    startOne();
  });
}
export function stopListening() {
  if (session) session.stop();
  else if (current) { try { current.stop(); } catch { } current = null; }
}
