// 반말 문장의 끝을 정중체로 바꾼 후보들. 채점에서 "뜻은 맞는데 말투만 다른 답"인지 알아볼 때만 씀.
// 동사 종류를 따로 적지 않고 가능한 모양을 모두 만든다 (買った → 買いました·買ちました·買りました). 없는 말이 섞여도 들린 문장과 맞을 일이 없어서 괜찮음.
// 일본어는 루비(行[い]く)가 있어도, 음성인식 글자(行く)여도 된다.
const I_ROW = { う: 'い', く: 'き', ぐ: 'ぎ', す: 'し', つ: 'ち', ぬ: 'に', ぶ: 'び', む: 'み', る: 'り', わ: 'い', か: 'き', が: 'ぎ', さ: 'し', た: 'ち', な: 'に', ば: 'び', ま: 'み', ら: 'り', お: 'い', こ: 'き', ご: 'ぎ', そ: 'し', と: 'ち', の: 'に', ぼ: 'び', も: 'み', ろ: 'り' };
const kuru = s => s.replace(/来\[[くこ]\]$/, '来[き]');

// 문장 끝 하나 (뒤의 よ·ね·けど 등과 구두점은 뗀 것) → 정중체 후보
function ends(b) {
  const out = [], add = (n, ...xs) => xs.forEach(x => out.push(kuru(b.slice(0, -n || undefined)) + x));
  const last = b.at(-1), at = n => b.at(-n);
  if (/だった$/.test(b)) { add(3, 'でした'); return out; }
  if (/(じゃ|では)なかった$/.test(b)) { add(4, 'なかったです', 'ありませんでした'); return out; }
  if (/(じゃ|では)ない$/.test(b)) { add(2, 'ないです', 'ありません'); return out; }
  if (/くなかった$/.test(b)) add(4, 'なかったです', 'ありませんでした');
  if (/くない$/.test(b)) add(2, 'ないです', 'ありません');
  if (/なかった$/.test(b)) { // 行かなかった → 行きませんでした
    add(0, 'です'); add(4, 'ませんでした', 'ありませんでした');
    if (I_ROW[at(5)]) add(5, I_ROW[at(5)] + 'ませんでした');
    return out;
  }
  if (/ない$/.test(b)) {
    add(0, 'です'); add(2, 'ません', 'ありません');
    if (I_ROW[at(3)]) add(3, I_ROW[at(3)] + 'ません');
    return out;
  }
  if (/[しくぎ]?よう$/.test(b)) { add(2, 'ましょう'); return out; }
  if (/そう$/.test(b)) { add(0, 'です'); return out; }              // 降りそう·よさそう
  if (/[おこごそとのぼもろ]う$/.test(b)) { add(2, I_ROW[at(2)] + 'ましょう'); return out; }
  if (/(て|で)$/.test(b)) { add(0, 'ください', 'くださいますか'); return out; }
  if (/(なの|んなの)$/.test(b)) add(2, 'なんですか', 'ですか');
  if (/の$/.test(b)) { add(1, 'んですか', 'のですか'); ends(b.slice(0, -1)).forEach(x => out.push(x)); }
  if (/んだ$/.test(b)) add(1, 'です');
  if (/だ$/.test(b) && !/んだ$/.test(b)) add(1, 'です');
  if (/でしょ$/.test(b)) add(3, 'でしょう', 'ですよね');
  if (/かな$/.test(b)) add(2, 'でしょうか', 'ですかね');
  if (/い$/.test(b) || /かった$/.test(b)) add(0, 'です');
  if (/した$/.test(b)) add(1, 'ました');
  if (/いた$/.test(b)) add(2, 'きました', 'いました'); if (/いだ$/.test(b)) add(2, 'ぎました');
  if (/った$/.test(b)) add(2, 'いました', 'ちました', 'りました', 'きました');
  if (/んだ$/.test(b)) add(2, 'みました', 'びました', 'にました');
  if (/た$/.test(b)) add(1, 'ました');
  if (/る$/.test(b)) add(1, 'ます', 'ります');
  if (/する$/.test(b)) add(2, 'します'); if (/くる$/.test(b)) add(2, 'きます');
  if (/[うくぐすつぬぶむ]$/.test(b)) add(1, I_ROW[last] + 'ます');
  if (!/[るた]$/.test(b)) add(0, 'です');
  return out;
}

export function politeOf(jp) {
  const m = jp.match(/^([^]*?)(か)?(よね|よ|ね|な|けど|から|し)?([。？！!?…]*)$/);
  const bodies = [[m[1] + (m[2] || ''), m[3] || '']];
  if (m[3]) bodies.push([m[1] + (m[2] || '') + m[3], '']);   // 끝 글자가 낱말의 일부일 때 (お金·だから 등)
  const out = new Set();
  for (const [b, tail] of bodies) {
    const head = b.replace(/^.*[。？！]/, ''), pre = b.slice(0, b.length - head.length);
    if (!head) continue;
    for (let e of ends(head)) {
      e = e.replace(/何\[なに\](?=です)/, '何[なん]');
      out.add(pre + e + tail);
      if (/？/.test(m[4]) && !/か$/.test(e) && !tail) out.add(pre + e + 'か');
    }
  }
  // 앞 절도 정중체로: 雨だから、行きません → 雨ですから、行きません
  for (const x of [...out]) { const y = x.replace(/だ(から|けど)(?=、)/g, 'です$1').replace(/(\]|[ァ-ヺーかい])だ(?=[。])/g, '$1です'); out.add(y); }
  return [...out];
}
