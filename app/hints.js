// 한국어 문장의 단어를 누르면 일본어를 보여주는 힌트 (모은 문장 복습 테스트)
// 방법: 한국어 문장을 앞에서부터 읽으며, 아래 사전에서 "한국어 첫머리가 맞고 + 그 일본어가 정답 문장에 실제로 있는" 단어를 찾음.
//       그래서 같은 한국어라도 문장에 맞는 말이 나옴 (집에 가요 → 帰る, 학교에 가요 → 行く). 못 찾은 부분은 누를 수 없는 글자로 남음.
// 명사는 수업의 단어 목록(한자 칩, w)에서 자동으로 가져오고, 활용하는 말과 목록에 없는 말만 여기에 적음.
// 형식: 일본어 사전형 한국어첫머리 한국어첫머리 …   (첫머리 속 띄어쓰기는 _, 정답에서 찾을 글자를 따로 정하려면 사전형@글자,글자.
//       @帰!家 = 帰가 있고 家는 없을 때. 첫머리 끝의 $ = 그 낱말이 거기서 끝날 때만)
import { toSurface } from './speech.js';

const WORDS = `
行[い]く 가 갔 갈 간
帰[かえ]る@帰!家 집에_가 집에_갔 집에_갈
帰[かえ]る 가 갔 갈 간 돌아
来[く]る 오 와 왔 올 온
食[た]べる@食べ 먹 드세 드시 드셨
飲[の]む 마시 마셔 마셨 마실 마신 먹 드세
見[み]る@見 보 봐 봤 볼 본
見[み]せる@見せ 보여
読[よ]む 읽
書[か]く 쓰 써 썼 쓴 쓸
使[つか]う 쓰 써 썼 쓴 쓸 사용
聞[き]く 듣 들 묻 물어
話[はな]す 말해 말할 말하 말했 이야기
言[い]う 말해 말할 말하 말했 말한 했
会[あ]う@会わ,会い,会う,会っ,会え,会お 만나 만났 만날 만납 만난
買[か]う 사 샀 살 산
待[ま]つ 기다
座[すわ]る 앉
乗[の]る 타 탔
歩[ある]く 걸 걷
走[はし]る 뛰 달리 달려
寝[ね]る 자 잤 잘 잔 주무
起[お]きる 일어나 일어났 일어날
休[やす]み@休み 쉬는_날
休[やす]む 쉬 쉴 쉽 쉰
遊[あそ]ぶ 놀 노는
働[はたら]く 일하 일해 일할 일했
住[す]む 살 사는 사세
知[し]る 알 몰라 몰랐 모르 모른
わかる@わか,分か 알 몰라 몰랐 모르
着[き]る@着 입
撮[と]る 찍
吸[す]う 피우 피워
止[と]める@止め 세우 세워
開[あ]ける@開け 열
開[あ]く@開い,開き,開く 열
閉[し]める@閉め 닫
閉[し]まる@閉ま 닫
つける@つけ 켜 켰 켤
つく@ついて 켜
消[け]す 끄 꺼 껐 끌
洗[あら]う 씻
顔[かお]を洗[あら]う@顔を洗 세수
磨[みが]く 닦
歌[うた]う@歌い,歌っ,歌う,歌わ 노래하 노래해
踊[おど]る 춤
笑[わら]う 웃
泣[な]く 울 우는
手伝[てつだ]う 도와 도우
貸[か]す 빌려
借[か]りる@借り 빌리 빌려
教[おし]える 가르 알려
忘[わす]れる 잊
なくす@なくさ,なくし,なくす 잃
急[いそ]ぐ 서두 서둘
疲[つか]れる 피곤
始[はじ]める@始め 시작
始[はじ]まる@始ま 시작
終[お]わる 끝나 끝났 끝난
入[はい]る 들어가 들어갈 들어갔 들어오
出[で]る@出る,出な,出て,出ま,出た 나가 나갔 나오
作[つく]る 만드 만들 만든
送[おく]る 보내 보냈
遅[おそ]くなる@遅くな 늦어졌
遅[おく]れる@遅れ 늦
遅[おそ]い@遅い,遅く,遅か 늦
降[ふ]る 오 와 왔 올 온 내리 내려
吹[ふ]く 불 부
飛[と]ぶ 날
泊[と]まる 묵
やめる@やめ 그만
もらう@もら 받
できる@でき 못해 잘해 할_수 되 됐
つく@ついて,つか,つき 하면 하지
晴[は]れる@晴れ 맑
すく@すい,すき 고프 고파
お腹[なか]がすく@お腹がすい,お腹すい 배고
ひく@ひい,引い 걸렸
なる@なっ,なり,なる 됐 돼
ある@あり,ある,あっ,ないん,ない,なかった 있 없
いる@います,いる,いた,いませ,いない,いなか 있 없 계
する@しま,して,した,しな,する,しよ,しませ,しなが,してる 하 해 했 할 합
ください@をください,つください,とおください 주세요
おねがいします@おねがい,お願い 부탁
いい@いい,よく,よか 좋
好[す]き 좋
おいしい@おいし,美味し 맛있
まずい@まず 맛없
楽[たの]しい 즐거 즐겁 재미있
おもしろい@おもしろ,面白 재미
つまらない@つまら 재미없
難[むずか]しい@難し,むずかし 어려 어렵
暑[あつ]い 덥 더우 더워 더웠 더운
熱[あつ]い@熱い,熱く,熱か 뜨거
寒[さむ]い 춥 추우 추워 추웠 추운
涼[すず]しい 시원
からい@から,辛 맵 매워 매우 매웠 매운
甘[あま]い 달 단
重[おも]い@重 무거 무겁
強[つよ]い@強い,強く,強か 세 셀 강
遠[とお]い 멀 머니 먼
近[ちか]い 가까
広[ひろ]い 넓
高[たか]い@高い,高く,高か 비싸 비싼 높
安[やす]い@安い,安く,安か 싸 싼
大[おお]きい@大き 크 큰 커
小[ちい]さい 작
新[あたら]しい 새 새로
古[ふる]い 오래 낡
忙[いそが]しい 바빠 바쁘 바빴 바쁜
痛[いた]い 아프 아파 아팠
眠[ねむ]い 졸리 졸려 졸렸
危[あぶ]ない 위험
多[おお]い 많
明[あか]るい@明る 밝
冷[つめ]たい 차가
赤[あか]い 빨간 빨갛
大変[たいへん] 힘들
きれい@きれい 예쁘 예쁜 예뻐 깨끗
上手[じょうず] 잘
下手[へた] 못 서투 서툴
元気[げんき] 잘_지내 지내
すごい@すごい,すごか 대단
すごく 엄청 굉장
よく@よく 잘
一人[ひとり]で@一人で,ひとりで 혼자
大丈夫[だいじょうぶ] 괜찮
いい@いい,よく,よか,よさ 괜찮
ちょっと 잠깐 좀
少[すこ]し 좀 조금
もう 이제 벌써 이미
ゆっくり 푹 천천
一緒[いっしょ]に 같이 함께
今度[こんど] 다음에
授業中[じゅぎょうちゅう] 수업_중
下[した] 밑
テレビ TV
昨日[きのう]の夜[よる]@昨日の夜 어젯밤
彼[かれ]@彼 걔 그는$
田中[たなか] 다나카
キム 김$ 김입
さん 씨$ 씨는 씨가 씨를 씨의 씨도 씨랑
すみません 죄송 저기요
ごめん 미안
いいえ 아니요 아니에요$
7時[しちじ]@7時,七時 7시
おすし@すし,寿司 초밥
アニメ 애니
パーティー 파티
コート 코트
うそ 거짓말
メモする@メモし 메모
そうだね@そうだね 그러네
思[おも]う 생각
何[なに]か@何か 뭔가$
何[なに]も@何も 아무_말도
何[なに]@何 뭐 뭘 뭔가요
これ 이거 이건 이것 이걸
それ 그거 그건 그것 그걸
あれ 저거 저건 저것 저걸
この 이$
その 그$
あの 저$
私[わたし] 저는 저도 내가 제가 나는
私[わたし]の 제$ 내$
〜じゃない@じゃない 아니에 아닙니 아니야
一[ひと]つ 하나
けんかする@けんか 싸우
めがねをかける@めがねをかけ 안경을_쓰 안경을_쓴
借[か]りる@借り 써
出[で]かける@出かけ 나가
あと 끝나고
ソウル 서울
ジム 헬스
手[て]@手を 손
少[すこ]し 잠깐
出[で]る@出な 받
言[い]う 말$
おいしい@おいし 맛없
どうぞ 쓰세요 앉으세요
`;

const entries = [];      // { word, keys: 정답에서 찾을 글자들, ko: 한국어 첫머리 }
const stemOf = w => { const s = toSurface(w); return /[一-鿿々]/.test(s) ? s.replace(/[ぁ-ん]+$/, '') || s : s; };
const add = (word, keys, ko) => { if (ko && keys.every(Boolean)) entries.push({ word, keys: keys.map(k => k.split('!')), ko: ko.replace('$', ''), whole: ko.endsWith('$') }); };
for (const line of WORDS.split('\n')) {
  if (!line.trim()) continue;
  const [head, ...kos] = line.trim().split(/\s+/);
  const [word, keys] = head.split('@');
  const s = toSurface(word);
  const auto = /[一-鿿々]/.test(s) ? stemOf(word) : /[うくぐすつぬぶむるい]$/.test(s) && s.length > 2 ? s.slice(0, -1) : s;
  kos.forEach(k => add(word, keys ? keys.split(',') : [auto], k.replaceAll('_', ' ')));
}

// 수업 단어 목록 추가: [[단어(漢字[よみ]), 뜻], …]
export function addHintWords(list) {
  const seen = new Set(entries.map(e => e.word + '|' + e.ko));
  for (const [word, mean] of list) {
    if (/(ます|ません|ました|[きみ見]たい|[っしいん][てで]る)$/.test(toSurface(word))) continue; // 사전형이 아닌 것은 위 사전이 맡음
    for (const part of mean.replace(/\([^)]*\)/g, '').split(/[/,·]/)) {
      let ko = part.trim();
      if (/다$/.test(ko) && ko.length > 2) ko = ko.slice(0, -1);
      else if (/함$/.test(ko) && ko.length > 2) ko = ko.slice(0, -1);
      if (!ko || /[~]/.test(ko) || seen.has(word + '|' + ko)) continue;
      seen.add(word + '|' + ko);
      add(word, [stemOf(word)], ko);
    }
  }
}
// 漢字 + よみ → 漢字[よみ]
export function withRuby(w, r) {
  if (!r || /\[/.test(w) || !/[一-鿿々]/.test(w)) return w;
  r = r.split('/')[0];
  const tail = w.match(/[ぁ-ん]*$/)[0];
  const body = tail ? w.slice(0, -tail.length) : w;
  return r.endsWith(tail) && /^[一-鿿々]+$/.test(body) ? `${body}[${tail ? r.slice(0, -tail.length) : r}]${tail}` : w;
}

const AUX = /^ ((?:있|싶|않|나서|주세요|줘|마세요|마(?=[.!]|$)|돼|안 돼|안 했|안 해|못 해|못 했)[^\s.,!?…'"]*)/;
function joins(head, aux) {
  if (/^있/.test(aux)) return /[고아어여려혀져]$/.test(head);
  if (/^싶|^나서/.test(aux)) return /고$/.test(head);
  if (/^않|^마/.test(aux)) return /지(는|도)?$/.test(head);
  if (/^(주세요|줘)/.test(aux)) return /[아어여해와워려러줘써꺼봐가서]$/.test(head);
  if (/돼/.test(aux)) return /(도|면)$/.test(head);
  return !/[도은는을를이가에]$/.test(head); // 공부 안 했어
}
// 한국어 문장 → [{ t: 글자, word?: 일본어 사전형 }]
export function hintChunks(ko, jp) {
  const ans = toSurface(jp);
  const usable = entries.filter(e => e.keys.some(([yes, no]) => ans.includes(yes) && !(no && ans.includes(no))));
  const out = [];
  const push = (t, word) => { const p = out[out.length - 1]; if (!word && p && !p.word) p.t += t; else out.push(word ? { t, word } : { t }); };
  const wordEnd = /^(?=$|[\s.,!?…'"“”「」)])/;
  const find = rest => usable.filter(e => rest.startsWith(e.ko) && (!e.whole || wordEnd.test(rest.slice(e.ko.length)))).sort((a, b) => b.ko.length - a.ko.length)[0];
  let i = 0;
  while (i < ko.length) {
    const gap = ko.slice(i).match(/^[\s'"“”「」.,!?…]+/);
    if (gap) { push(gap[0]); i += gap[0].length; continue; }
    const rest = ko.slice(i);
    const neg = rest.match(/^(안|못) /);                 // "안 먹어요"는 한 덩어리
    let from = 0, hit = find(rest);
    if (!hit && neg) { from = neg[0].length; hit = find(rest.slice(from)); }
    const end = hit ? from + hit.ko.length : 0;
    let len = end + rest.slice(end).match(/^[^\s.,!?…'"“”「」]*/)[0].length;
    if (hit) { // 뒤에 붙는 보조 표현은 앞말과 한 덩어리 (먹고 있어요, 찍지 마세요, 가고 싶지 않아요, 전화 안 했어요)
      for (let m; (m = rest.slice(len).match(AUX)) && joins(rest.slice(0, len), m[1]);) len += m[0].length;
    }
    const both = hit && hit.word === '帰[かえ]る' && /^(집에 )?(안 )?[가갔갈간]/.test(rest) ? ' / 行[い]く' : '';
    push(rest.slice(0, len), hit && hit.word + both);
    i += len;
  }
  return out;
}
