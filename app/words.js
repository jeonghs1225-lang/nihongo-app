// 테스트의 "낯선 단어" 고르기.
// 기준: JLPT N5 단어가 아니고 + 이 과까지의 수업 문장(예문·따라 말하기·바꿔 말하기)에 FEW번 미만으로 나온 단어.
// 단어와 뜻은 수업·테스트·힌트의 단어 목록에서 자동으로 모으고(initWords), 목록에 없는 말만 MORE에 적는다.
// 새 문장을 써서 목록에 없는 말이 생기면 uncovered()로 찾을 수 있다.
import { toSurface } from './speech.js';

export const FEW = 3;

// N5 단어 (사전형, 한자로 쓰는 말은 앱에서 쓰는 표기)
const N5_LIST = `
会う 青 青い 赤 赤い 明るい 秋 開く 開ける 上げる 朝 朝ご飯 足 明日 遊ぶ 暖かい 温かい 頭 新しい 暑い 熱い 厚い 後 兄 姉 アパート 浴びる 危ない 甘い 雨 洗う 歩く
言う 家 行く 池 医者 椅子 忙しい 痛い 一日 一番 一緒 一度 一人 二人 一人で 犬 今 意味 妹 嫌 入口 要る 入れる 色 上 後ろ 薄い 歌 歌う 生まれる 海 売る 上着 絵 映画 映画館 英語 駅 円 鉛筆
多い 大きい 大勢 お母さん お金 起きる 置く 奥さん お酒 お皿 皿 酒 教える 押す 遅い お茶 お手洗い お父さん 弟 男 男の人 男の子 大人 お腹 同じ お兄さん お姉さん お風呂 お弁当 弁当 覚える 重い 面白い 泳ぐ 降りる 終わる 音楽 女 女の人 女の子
外国 外国人 会社 会社員 階段 買い物 買う 返す 帰る 鍵 書く 学生 大学生 傘 貸す 風 風邪 家族 方 学校 家庭 角 花瓶 紙 カメラ 火曜日 辛い 体 借りる 軽い カレー カレンダー 川 漢字 木 黄色 黄色い 消える 聞く 北 ギター 汚い 喫茶店 切手 切符 昨日 牛肉 牛乳 今日 教室 兄弟 去年 嫌い 切る 着る キロ 銀行 金曜日
薬 果物 口 靴 靴下 国 曇り 曇る 暗い クラス 来る 車 黒 黒い 警官 今朝 消す 結構 結婚 月曜日 玄関 元気 公園 交差点 声 コート コーヒー 午後 午前 答える 答え コップ カップ 今年 言葉 子供 ご飯 コピー 困る 今月 今週 今晩 今夜
財布 魚 先 咲く 作文 差す 雑誌 砂糖 お砂糖 寒い 散歩 塩 時間 仕事 辞書 静か 下 質問 自転車 自動車 死ぬ 自分 閉まる 閉める 写真 シャツ シャワー 授業 宿題 上手 丈夫 食堂 知る 白 白い 新聞 水曜日 吸う スカート 好き 大好き 少ない 少し 涼しい ストーブ スプーン スポーツ ズボン 住む スリッパ 座る
背 生徒 セーター 狭い ゼロ 先月 先週 先生 洗濯 全部 掃除 外 空 大学 大使館 大丈夫 大切 台所 大変 高い タクシー 出す 立つ 建物 楽しい 頼む 食べ物 食べる 卵 誰 誕生日 小さい 近い 違う 近く 地下鉄 地図 父 母 茶色 使う 疲れる 次 着く 机 作る 勤める 冷たい 強い 手 テーブル 出かける 手紙 出口 テスト デパート 出る テレビ 天気 電気 電車 電話 電話番号
ドア トイレ 動物 遠い 時々 時計 所 年 図書館 隣 飛ぶ 止まる 友達 土曜日 鳥 鳥肉 取る 撮る ナイフ 中 長い 鳴く 夏 夏休み 何 何か 何も 何人 名前 習う 並ぶ 並べる 賑やか 肉 西 日曜日 荷物 お荷物 ニュース 庭 脱ぐ ネクタイ 猫 寝る ノート 登る 飲み物 飲む 乗る
歯 パーティー 入る 葉書 箱 橋 箸 始まる 初め 初めて 走る バス バター 働く 花 鼻 話 話す 早い 早く 速い 春 貼る 晴れ 晴れる 半 晩 パン ハンカチ 番号 晩ご飯 半分 東 引く 低い 飛行機 左 人 暇 病院 病気 昼 昼ご飯 広い プール フォーク 吹く 服 豚肉 太い 冬 降る 古い ページ 下手 ベッド ペット 部屋 ペン 勉強 便利 帽子 ボールペン ポケット 欲しい ポスト 細い ボタン ホテル 本 本棚 本当
毎朝 毎月 毎週 毎日 毎年 毎晩 前 曲がる 町 待つ 窓 丸い 磨く 右 短い 水 店 見せる 道 緑 皆さん 南 耳 見る 向こう 難しい 目 眼鏡 木曜日 持つ 物 門 問題 野菜 易しい 安い 休み 休む 山 夕方 夕飯 郵便局 有名 雪 洋服 横 呼ぶ 読む 夜 弱い 来月 来週 来年 ラジオ 立派 留学生 両親 料理 旅行 冷蔵庫 レストラン 練習 廊下 若い 分かる 忘れる 私 渡す 渡る 悪い
日本 日本人 日本語 韓国 韓国人 韓国語 中国 中国人 中国語 アメリカ アメリカ人 日 月 誰か 誰も 二十歳 お水 お箸 朝ごはん 昼ごはん 晩ごはん 授業中 もう一度 お願い メートル グラム お菓子
`;
// 가나로만 쓰는 말과 목록에 없는 말: [표기, 뜻, 문장에서 찾을 글자들(활용하는 말)]
const MORE = [
  ['うどん', '우동'], ['りんご', '사과'], ['いちご', '딸기'], ['みかん', '귤'], ['おにぎり', '주먹밥'], ['けんか', '싸움'], ['ごみ', '쓰레기'], ['におい', '냄새'], ['おすすめ', '추천'], ['うそ', '거짓말'],
  ['そろそろ', '슬슬'], ['だいぶ', '꽤'], ['さっき', '아까'], ['ずっと', '계속'], ['どんどん', '점점·계속'], ['しっかり', '제대로·정신 차리고'], ['もうすぐ', '이제 곧'], ['だめ', '안 됨'],
  ['やめる', '그만두다', ['やめ']], ['ほめる', '칭찬하다', ['ほめ']], ['やせる', '살이 빠지다', ['やせ']], ['ためる', '모으다', ['ためて', 'ためた']], ['やむ', '그치다', ['やんだ', 'やんで', 'やみま']], ['ふる', '차다·거절하다', ['ふられ']],
  ['使[つか]い方[かた]', '사용법'], ['読[よ]み方[かた]', '읽는 법'], ['作[つく]り方[かた]', '만드는 법'], ['テニス', '테니스'], ['アニメ', '애니메이션'], ['イ', '이(성)'],
];

const K = /[一-鿿々]/, KATA = /[ァ-ヺー]/;
const NUM = /[一二三四五六七八九十百千万何]+(?:時間半?|時半?|週間|曜日|年間|か月|[つ人日月年分円回歳本枚個冊台匹杯階番度])?(?:前|後|間)?/y;
// 활용하는 말은 마지막 글자를 떼고 찾음 (選ぶ → 選, 嬉しい → 嬉し)
const stem = s => K.test(s) && /[うくぐすつぬぶむるい]$/.test(s) ? s.slice(0, -1) : s;

const dict = new Map();   // 첫 글자 → [{ key, n5, word, mean }] (긴 것부터)
const put = e => { const c = e.key[0]; if (!dict.has(c)) dict.set(c, []); const l = dict.get(c); if (!l.some(x => x.key === e.key && (x.n5 || !e.n5))) { l.push(e); l.sort((a, b) => b.key.length - a.key.length || (b.n5 || 0) - (a.n5 || 0)); } };
const N5 = new Set(N5_LIST.trim().split(/\s+/));
N5.forEach(w => put({ key: stem(w), n5: true }));

// 단어 목록에는 "友達に", "薬を飲む"처럼 여러 낱말을 묶은 것도 있음 → 낱말이 아니므로 뺌 (한 낱말처럼 쓰는 것은 KEEP)
const PHRASE = /[\]ぁ-んァ-ヺー][をがにの](?=[一-鿿]|かけ|つけ|つく|すく|いい|なる|こと|$)|[もで]$|たい$|\]ない$|[のこそあ]の人|ってる$|った$|けど$|くなる$/;
const KEEP = /^(気をつける|気がつく|間に合う|ご覧になる)$/;
// list: [[단어(루비), 뜻], …]
export function initWords(list) {
  for (const [w, m, keys] of [...MORE, ...list]) {
    let s = toSurface(w), word = w, mean = m;
    if (keys) { keys.forEach(key => put({ key, word, mean, id: s })); continue; }
    if (N5.has(s) || /[〜~、。？\s/]/.test(s) || (!(K.test(s) || KATA.test(s)) && !MORE.some(x => x[0] === w)) || /(ます|ません|ました)$/.test(s) || s.replace(new RegExp(NUM.source), '') === '') continue;
    if (!KEEP.test(s) && PHRASE.test(w.replace(/\[[^\]]*\]/g, ']'))) continue;
    if (/.する$/.test(s)) { word = w.slice(0, -2); s = s.slice(0, -2); mean = m.replace(/하다$/, ''); if (N5.has(s)) continue; }
    put({ key: stem(s), word, mean, id: s });
  }
}

// 문장을 앞에서부터 읽으며 가장 긴 단어를 찾음. 루비 한 덩어리나 가타카나 낱말을 중간에서 자르지 않음
export function wordsIn(jp) {
  let s = '';
  const inside = new Set();  // 이 위치에서 자르면 안 됨
  for (const [, k, one] of jp.matchAll(/([一-鿿々]+)\[[^\]]*\]|([^])/g)) {
    if (k) for (let i = 1; i < k.length; i++) inside.add(s.length + i);
    else if (KATA.test(one) && KATA.test(s.at(-1) || '')) inside.add(s.length);
    s += k || one;
  }
  const found = [], miss = [];
  const ok = (i, n) => n && !inside.has(i + n);
  for (let i = 0; i < s.length;) {
    if (inside.has(i)) { i++; continue; }
    const e = (dict.get(s[i]) || []).find(x => s.startsWith(x.key, i) && ok(i, x.key.length));
    NUM.lastIndex = i;
    const num = s.match(NUM)?.[0] || '';
    if (ok(i, num.length) && !(e && e.key.length >= num.length)) { i += num.length; continue; }
    if (e) { found.push(e); i += e.key.length; continue; }
    if (K.test(s[i]) || KATA.test(s[i])) { let n = 1; while (inside.has(i + n)) n++; miss.push(s.slice(i, i + n + 2)); i += n; continue; }
    i++;
  }
  return { found, miss };
}

// 수업 순서대로 문장을 받아 두고, 어떤 단어가 그 과까지 몇 문장에 나왔는지 셈
let order = [];
export const setLessons = list => { order = list; }; // [{ id, plus, jps: [문장, …] }, …]
const cache = new Map();
const idsOf = l => { if (!cache.has(l.id)) cache.set(l.id, l.jps.map(j => new Set(wordsIn(j).found.map(e => e.id)))); return cache.get(l.id); };
export function seenCount(id, lid) {
  let n = 0;
  const plus = order.find(l => l.id === lid)?.plus; // 단어 수업은 골라서 듣는 수업이라, 레벨의 과에서는 단어 수업에 나온 것을 세지 않음
  for (const l of order) { if (plus || !l.plus) n += idsOf(l).filter(s => s.has(id)).length; if (l.id === lid) break; }
  return n;
}
// 이 과 테스트 문장에서 보여줄 낯선 단어 [[단어, 뜻], …]. own: 그 문제에 적어 둔 단어 (뜻이 그 문장에 더 맞으므로 먼저 씀)
export function unfamiliar(jps, lid, own = []) {
  const out = new Map(), mean = new Map(own.map(([w, m]) => [toSurface(w), m]));
  for (const e of jps.flatMap(j => wordsIn(j).found)) if (!e.n5 && !out.has(e.id) && seenCount(e.id, lid) < FEW) out.set(e.id, [e.word, mean.get(e.id) || e.mean]);
  return [...out.values()];
}
