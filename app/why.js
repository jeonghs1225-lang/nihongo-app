// 채점 이유: 정답과 말한 문장이 어디가 어떻게 다른지 한국어로 설명한다.
// 순서: 말투(반말/정중체) → 부정 → 시제 → 끝말(よ·ね·でしょ) → 조사 → 낱말. 많아도 3개까지만.
// meaning: 뜻이 바뀌는 차이(부정·과거·~고 있다, 아들 ↔ 딸 같은 낱말)가 있으면 true → 글자가 비슷해도 OK를 주지 않음
// polite: 말투(반말/정중체)가 다르면 true → OK가 아님
// form: 말투나 끝말이 다르면 true → "다른 표현도 정답"으로는 인정하지 않음
import { toSurface, toReading, normalize, escapeHTML } from './speech.js';

const q = s => `<b>${escapeHTML(s)}</b>`;

// ---------- 정답 문장을 낱말로 나누기 ----------
// { s: 표기, a·b: 가나 위치, type: kanji·kata·kana, stop: 바로 뒤에 쉼표·마침표 }
function unitsOf(target) {
  const out = [];
  let at = 0, last = 0;
  const add = (s, reading, type) => {
    const n = normalize(reading).length;
    if (n) { out.push({ s, a: at, b: at + n, type }); at += n; } else if (out.length) out[out.length - 1].stop = true;
  };
  const plain = t => { for (const [x] of t.matchAll(/[ァ-ヺー]+|./gu)) add(x, x, /[ァ-ヺ]/.test(x) ? 'kata' : 'kana'); };
  for (const m of target.matchAll(/([一-鿿々]+)\[([^\]]+)\]/g)) {
    plain(target.slice(last, m.index)); add(m[1], m[2], 'kanji'); last = m.index + m[0].length;
  }
  plain(target.slice(last));
  return out;
}

// ---------- 말투·부정·시제·끝말 ----------
export const POLITE = /です|ます|ません|でした|ました|ましょう|ください/;
const NEG = /ない|なかった|なく|ません|なきゃ|無/;
// 말한 소리에서는 정답에 없는 っ가 빠져서 なかた가 되기도 함
const isNeg = k => /ない|なかっ?た|ません|なきゃ/.test(k.replace(/すくない|きたない|あぶない|つまらない/g, ''));
const TAIL = /(だよね|だよな|よね|よな|でしょう?|だろう?|だよ|だね|だな|だっけ|っけ|じゃん|かな|だって|もん|なんだ|んだ|の|よ|ね|な|か|けど|だ)$/;
const PAST_NDA = /(?:[のよそしらろ]|やす|にす)んだ$/;      // 飲んだ·読んだ·休んだ (行くんだ의 んだ와 구별)
const tailOf = k => PAST_NDA.test(k) ? '' : (k.match(TAIL)?.[1] || '').replace(/^(でしょ|だろ)う$/, '$1');
// 〜ている·〜てる (捨てる·立てる는 빼고)
const PROG = /(?<!す|そだ|た|あ)(?:て|[んい]で)い?(?:る|ます|ました|ません|た(?![くい])|ない)/;
function isPast(k) {
  k = k.replace(/(?<=た|んだ)って$/, '');                // 来たって·飲んだって (~었대)
  if (/かっ?たです$/.test(k)) return true;
  k = k.replace(/んです$/, '');                         // 行ったんです
  for (let t; (t = tailOf(k)); ) k = k.slice(0, -(k.match(TAIL)[1].length));
  return /た$/.test(k) || PAST_NDA.test(k);
}
const noKind = k => { k = k.replace(/(?:んだ|です|[よねの])$/, ''); return /[てで]い?(?:ない|ません)$/.test(k) ? 'yet' : /(?:なかっ?た|ませんでした)$/.test(k) && !/[てで]い?(?:なかっ?た|ませんでした)$/.test(k) ? 'did' : ''; };
// 문장 중간의 시제: 来た(と思う) ↔ 来る(と思う). 정답과 말한 것이 둘 다 말의 끝 모양일 때만 비교
const LINK = /^(.+?[たいうくぐすつぬぶむるだ])(?:(?<=..)って|と|から|ので|ほう|まえ|あと|こと|つもり).*$/;
const PRED = /[うくぐすつぬぶむるい]$/;
function innerTense(want, got) {
  const a = want.replace(LINK, '$1'), b = got.replace(LINK, '$1'), pa = isPast(a), pb = isPast(b);
  const bare = k => { for (let t; (t = tailOf(k)); ) k = k.slice(0, -(k.match(TAIL)[1].length)); return k; };
  if (!(pa || PRED.test(bare(a))) || !(pb || PRED.test(bare(b)))) return '';
  if (isNeg(a) !== isNeg(b)) return isNeg(a) ? 'neg' : 'pos';
  return pa !== pb ? (pa ? 'past' : 'now') : '';
}
const INNER_KO = { neg: '부정이 빠졌어요.', pos: '부정이 들어갔어요.', past: '앞부분의 시제가 달라요. 과거로 말해야 해요.', now: '앞부분의 시제가 달라요. 여기는 과거가 아니에요.' };
const TAIL_KO = {
  'だよね': '~맞지? · 내 생각을 확인', 'よね': '~지? · 내 생각을 확인', 'だよな': '~맞지? · 확인', 'よな': '~지? · 확인',
  'でしょ': '~지? · 확신하고 동의를 구함', 'だろ': '~지? · 거친 말투', 'だよ': '~야 · 알려 줌', 'よ': '알려 주는 느낌', 'だね': '~네 · 공감', 'ね': '~네 · 공감',
  'だな': '~네 · 혼잣말', 'な': '혼잣말', 'かな': '~려나 · 혼잣말', 'の': '~거야 · 사정을 묻거나 설명', 'んだ': '~거든 · 사정 설명', 'なんだ': '~거든 · 사정 설명',
  'っけ': '~였지? · 기억을 더듬음', 'だっけ': '~였지? · 기억을 더듬음', 'じゃん': '~잖아', 'もん': '~란 말이야', 'だって': '~래 · 들은 말', 'けど': '~지만 · ~는데', 'か': '질문', 'だ': '~다 · ~야',
};

// ---------- 조사 ----------
const PART_KO = { は: '~은/는', が: '~이/가', を: '~을/를', に: '~에 · ~에게', で: '~에서 · ~(으)로', へ: '~(으)로', と: '~와/과', も: '~도', の: '~의', から: '~부터 · ~에서', まで: '~까지', より: '~보다' };
const NOUN_KANA = /(?:これ|それ|あれ|どれ|ここ|そこ|どこ|こちら|そちら|あちら|どちら|もの|こと|ところ|とき|ほう|の|いつ|さん|くん|ちゃん)$/;
const GA_WORDS = /好|嫌|欲|上手|下手|苦手|わか|でき|られ|[めけせてえべ](?:る|ます|ません|ない)/;
function particleTip(want, got, T) {
  const pair = [want, got].sort().join('');
  if (pair === 'でに') return 'に는 있는 곳·도착하는 곳(ある·行く·座る)과 시각, で는 행동하는 곳(食べる·会う)과 수단(バスで)이에요.';
  if (pair === 'がは') return 'は는 이야기의 주제, が는 콕 집어 말하는 주어예요. 뜻은 통해요.';
  if (want === 'が' && got === 'を' && GA_WORDS.test(T)) return '好き·上手·欲しい·わかる와 가능형 앞에는 が가 기본이에요.';
  if (want === 'に' && got === 'を' && /会|乗/.test(T)) return '会う·乗る는 を가 아니라 に와 써요.';
  return got ? `${want}는 ${PART_KO[want]}, ${got}는 ${PART_KO[got]}예요.` : '';
}

// ---------- 바꿔 말하면 뜻이 달라지는 낱말 ----------
// 소리가 비슷하거나 문장이 길면 점수만으로는 걸러지지 않음 (아들 ↔ 딸, 기쁘다 ↔ 슬프다).
// 한 묶음 안의 다른 낱말로 말했으면 OK를 주지 않음. 단어 수업은 과마다 새 단어 10개가 한 묶음 (app.js에서 더함)
const SWAPS = [];
const COMPOUNDS = ['大丈夫', '丈夫', '工夫', '夫婦', '兄弟', '姉妹', '父母', '両親', '母親', '父親', '親切', '親戚', '親友', '親子', '恋人', '恋愛', '彼女', '留守', '迷惑', '感謝', '夢中', '恐怖']; // 이 안의 한자는 그 낱말이 아님
const dropEnd = s => s.replace(/[うくぐすつぬぶむるい]$/, '');
// words: 사전형 ['息子[むすこ]', …]
export const addSwaps = words => SWAPS.push(words.map(w => ({ w: toSurface(w), s: dropEnd(normalize(toSurface(w))), r: dropEnd(normalize(toReading(w))) })).sort((a, b) => b.s.length - a.s.length));
addSwaps(['父[ちち]', '母[はは]', '兄[あに]', '姉[あね]', '弟[おとうと]', '妹[いもうと]', '祖父[そふ]', '祖母[そぼ]', '夫[おっと]', '妻[つま]', '息子[むすこ]', '娘[むすめ]']);
function swapOf(target, heard) {
  for (const set of SWAPS) {
    const inText = (text, kana) => {
      let t = normalize(text); const out = [];
      for (const c of COMPOUNDS) if (!set.some(x => x.s === c)) t = t.replaceAll(c, '_');
      for (const x of set) for (const k of kana && x.r.length > 2 ? [x.s, x.r] : [x.s]) if (t.includes(k)) { out.push(x); t = t.replaceAll(k, '_'); }
      return out;
    };
    const want = inText(target, false); if (!want.length) continue;
    const got = inText(heard, true), miss = want.find(x => !got.some(y => y.s === x.s)), extra = got.find(y => !want.some(x => x.s === y.s));
    if (miss && extra) return [miss, extra];
  }
  return null;
}

export function explain(target, r) {
  if (r.score >= 1 || !r.ops || !r.heard) return { reasons: [], meaning: false, form: false };
  if (r.score < 0.4) return { reasons: ['문장이 많이 달라요. 정답을 듣고 통째로 따라 말해 보세요.'], meaning: false, form: false };
  const units = unitsOf(target), T = toSurface(target), exp = r.expKana, got = r.gotKana;
  const unitText = (a, b) => units.filter(u => u.a >= a && u.b <= b).map(u => u.s).join('');
  const heardIn = (a, b) => {
    const os = r.ops.filter(o => o.a >= a && o.b <= b);
    return { kana: os.map(o => o.got).join(''), surf: os.map(o => o.surf).join('') };
  };
  // 다른 부분들
  const segs = [];
  let cur = null;
  for (const o of r.ops) {
    if (o.ok) { cur = null; continue; }
    if (!cur) segs.push(cur = { a: o.a, b: o.b, got: '', surf: '' });
    cur.b = o.b; cur.got += o.got; cur.surf += o.surf;
  }
  const out = [];
  let meaning = false, form = false, polite = false;
  const words = units.filter(u => u.type !== 'kana');
  const endFrom = words.length ? words[words.length - 1].b : Math.max(0, exp.length - 4); // 마지막 낱말 뒤 = 문장 끝 모양
  const atEnd = s => s.b > endFrom || s.a >= endFrom;
  const cover = () => segs.forEach(s => { if (atEnd(s)) s.done = true; });
  const touched = segs.some(atEnd);

  const pT = POLITE.test(exp), pH = POLITE.test(got);
  if (touched && pT !== pH) {
    out.push(pT ? '말투가 달라요. 정중체(です·ます) 문제인데 반말로 말했어요.' : '말투가 달라요. 반말 문제인데 정중체(です·ます)로 말했어요.');
    form = polite = true; cover();
  }
  // 소리만 이어 보면 魚買った(さかなかった)도 부정처럼 보이므로 표기에도 있어야 부정
  const nT = isNeg(exp) && NEG.test(T), nH = isNeg(got) && NEG.test(r.heard);
  if (nT !== nH) {
    out.push(nT ? '부정이 빠졌어요. "~지 않다 / 안 ~"으로 말해야 해요.' : '부정(ない·ません)이 들어갔어요. 이 문제는 부정이 아니에요.');
    meaning = true; cover();
  }
  // "아직 안 먹었어"(食べてない)와 "어제 안 먹었어"(食べなかった)는 한국어가 같아서 따로 설명
  const yT = noKind(exp), yH = noKind(got), notYet = !meaning && touched && yT && yH && yT !== yH;
  if (notYet) {
    out.push(yT === 'yet' ? '"아직 안 ~했어"는 <b>〜てない(ていません)</b>로 말해요. 〜なかった는 이미 끝난 일에 써요.' : '이미 끝난 일은 <b>〜なかった(ませんでした)</b>로 말해요. 〜てない는 "아직 안 ~했어"예요.');
    meaning = true; cover();
  }
  if (!notYet && touched && isPast(exp) !== isPast(got)) {
    out.push(isPast(exp) ? '시제가 달라요. "~었어 / ~했어"처럼 과거로 말해야 해요.' : '시제가 달라요. 이 문제는 과거가 아니에요.');
    meaning = true; cover();
  }
  const mT = exp.match(PROG), mH = got.match(PROG);
  if (!meaning && !mT !== !mH && segs.some(s => mT ? s.b >= mT.index && s.a <= mT.index + mT[0].length : /[てでい]/.test(s.got))) {
    out.push(mT ? '"~고 있다 / ~해 있다"는 〜ている(てる)로 말해야 해요.' : '〜ている(~고 있다)가 들어갔어요. 이 문제에는 필요 없어요.');
    meaning = true; cover();
  }
  const tT = tailOf(exp), tH = tailOf(got);
  if (!out.length && tT !== tH && segs.some(s => s.b > exp.length - tT.length || s.a === exp.length)) {
    out.push(tT === 'か' ? '질문이니까 끝에 <b>か</b>를 붙여야 해요.' : tT === '' && tH === 'か' ? '질문이 아니라서 끝의 <b>か</b>는 필요 없어요.'
      : `끝말이 달라요. 정답 ${tT ? `${q(tT)}(${TAIL_KO[tT]})` : '없음'} ↔ 말한 것 ${tH ? `${q(tH)}(${TAIL_KO[tH]})` : '없음'}`);
    form = true;
    segs.forEach(s => { if (s.b > exp.length - tT.length || s.a === exp.length) s.done = true; });
  }

  const swap = swapOf(T, r.heard);
  if (swap) {
    const [x, y] = swap;
    out.push(`단어가 달라요. 정답 ${q(x.w)} ↔ 말한 것 ${q(y.w)}`);
    meaning = true;
    segs.forEach(s => { const h = normalize(s.surf); if (h && (h.includes(y.s) || y.s.includes(h) || y.r.includes(s.got))) s.done = true; });
  }

  for (const s of segs) {
    if (s.done) continue;
    const want = exp.slice(s.a, s.b);
    const before = units.filter(u => u.b <= s.a), prev = before[before.length - 1];
    const noun = prev && (prev.type !== 'kana' || NOUN_KANA.test(before.map(u => u.s).join('')));
    const next = exp.slice(s.b, s.b + 1);
    const okuri = prev && prev.type === 'kanji' && ((want === 'が' && /[るっりら]/.test(next)) || (want === 'と' && /[すしさ]/.test(next)));
    // 조사가 다름·빠짐·더 들어감
    if (noun && !okuri && (PART_KO[want] || !want) && (PART_KO[s.got] || !s.got)) {
      const w = prev.type === 'kana' ? before.map(u => u.s).join('').match(NOUN_KANA)[0] : prev.s;
      if (want && s.got) out.push(`조사가 달라요. 정답 ${q(w + want)} ↔ 말한 것 ${q(w + s.got)}. ${particleTip(want, s.got, T)}`);
      else if (want) out.push(`빠진 조사: ${q(want)} (${PART_KO[want]}) → ${q(w + want)}`);
      else out.push(`더 들어간 조사: ${q(s.got)} (${PART_KO[s.got]})`);
      continue;
    }
    // 낱말이 통째로 더 들어감
    if (!want && (!prev || prev.stop || noun) && (s.surf.length > 1 || /[一-鿿]/.test(s.surf))) { out.push(`더 들어간 말: ${q(s.surf)}`); continue; }
    // 낱말 단위로 넓혀서 보여주기
    const hit = units.filter(u => u.b > s.a && u.a < s.b);
    let A = s.a, B = s.b, content = hit.length > 0 && hit.every(u => u.type !== 'kana');
    if (content) { A = hit[0].a; B = hit[hit.length - 1].b; }
    else {
      const inside = hit.find(u => u.type !== 'kana');
      if (inside && inside.a <= s.a) A = inside.a;
      else for (let i = before.length - 1; i >= 0 && s.a - before[i].a <= 6 && !before[i].stop; i--) {
        if (s.a - before[i].a <= 4) A = before[i].a;           // 앞에 한자가 없으면 네 글자까지
        if (before[i].type !== 'kana') { A = before[i].a; break; }
      }
      for (const u of units) { if (u.a < s.b) { if (u.b > B) B = u.b; if (u.b >= s.b && u.stop) break; continue; } if (u.type !== 'kana' || B - s.b >= 10) break; B = u.b; if (u.stop) break; }
    }
    for (const o of r.ops) { if (o.a < A && o.b > A) A = o.a; if (o.a < B && o.b > B) B = o.b; } // 인식된 낱말을 중간에서 자르지 않게
    for (const u of units) { if (u.a < A && u.b > A) A = u.a; if (u.a < B && u.b > B) B = u.b; }
    const h = heardIn(A, B), t = unitText(A, B);
    if (!t || t === h.surf) continue;
    if (!h.surf) { out.push(`빠진 말: ${q(t)}`); continue; }
    const kana = exp.slice(A, B);
    const same = [...kana].filter((c, i) => h.kana[i] === c || h.kana[i + h.kana.length - kana.length] === c).length / Math.max(kana.length, h.kana.length);
    const head = x => (x.match(/^[一-鿿々]+/) || [''])[0];
    const inner = !meaning && head(t) === head(h.surf) && innerTense(kana, h.kana);
    if (inner) { out.push(`${INNER_KO[inner]} 정답 ${q(t)} ↔ 말한 것 ${q(h.surf)}`); meaning = true; continue; }
    if (!content && head(t) && head(h.surf) && head(t) !== head(h.surf) && kana[0] !== h.kana[0]) { out.push(`단어가 달라요. 정답 ${q(t)} ↔ 말한 것 ${q(h.surf)}`); continue; }
    out.push(`${!content ? '이 부분이 달라요.' : same >= 0.5 ? '발음이 달라요.' : '단어가 달라요.'} 정답 ${q(t)} ↔ 말한 것 ${q(h.surf)}`);
  }
  return { reasons: [...new Set(out)].slice(0, 3), meaning, form, polite };
}
