// 예문에서 그 단어만 찾아 나눔 (한국어 → 일본어 카드의 빈칸 힌트)
// 활용한 말은 바뀌지 않는 앞부분까지 찾음: 忘[わす]れる → 傘[かさ]を 忘[わす]れ ました
const RUBY = /([一-鿿々ヶ]+)\[([^\]]*)\]/g, KANJI = /[一-鿿々ヶ]/;
const FORMS = { する: ['しました', 'しましょう', 'しません', 'します', 'して', 'した', 'しない'] }; // 앞부분이 통째로 바뀌는 말 (来る는 한자로 찾음)
// 한자의 읽기(대괄호 안)나 다른 한자어의 중간에 있는 것은 건너뜀
function find(jp, s) {
  for (let i = jp.indexOf(s); i >= 0; i = jp.indexOf(s, i + 1)) {
    if (jp.lastIndexOf('[', i) <= jp.lastIndexOf(']', i) && !(KANJI.test(s[0]) && KANJI.test(jp[i - 1] || ''))) return i;
  }
  return -1;
}
// 반환: { before, word, after, cut }. cut: 四人의 人처럼 붙여 쓴 말의 일부일 때 [앞 글자, 뒤 글자]. 못 찾으면 null
export function splitWord(jp, w, r = '') {
  const word = w.replace(/〜/g, ''), kanji = word.replace(/\[[^\]]*\]/g, '').match(/[一-鿿々ヶ]+/g);
  const at = (s, more = {}) => { const i = s ? find(jp, s) : -1; return i < 0 ? null : { before: jp.slice(0, i), word: s, after: jp.slice(i + s.length), ...more }; };
  for (const s of [word, ...(FORMS[word] || [word.replace(/する$/, ''), word.replace(/[うくぐすつぬぶむるい]$/, '')])]) { const hit = at(s); if (hit) return hit; }
  if (!kanji) return null;
  const read = r || word.replace(RUBY, '$2'), all = [...jp.matchAll(RUBY)], near = all.filter(([, k]) => kanji.some(q => k.includes(q)));
  const [m, k] = all.find(([, k]) => kanji.includes(k)) || near.find(([, , y]) => y.includes(read)) || near[0] || [];
  if (!m) return null;
  const q = kanji.find(q => k.includes(q)), i = k.indexOf(q);
  return at(m, k === q ? {} : { cut: [k.slice(0, i), k.slice(i + q.length)] });
}
