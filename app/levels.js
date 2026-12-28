// 레벨 구성: 어느 수업이 몇 레벨 몇 과인지 여기서 정함.
// 수업 데이터는 lessons-l1~l7.js에 그대로 있고, id로 골라 묶음 (id는 학습 기록의 열쇠라 바꾸지 않음).
// 레벨마다 8~15과, 마지막 과는 대화 종합.
import { LEVEL1 } from './lessons-l1.js';
import { LEVEL2 } from './lessons-l2.js';
import { LEVEL3 } from './lessons-l3.js';
import { LEVEL4 } from './lessons-l4.js';
import { LEVEL5 } from './lessons-l5.js';
import { LEVEL6 } from './lessons-l6.js';
import { LEVEL7 } from './lessons-l7.js';
import { PLUS_LESSONS } from './lessons-plus.js';

const ids = (p, a, b, skip = []) => Array.from({ length: b - a + 1 }, (_, i) => `${p}-${String(a + i).padStart(2, '0')}`).filter(id => !skip.includes(id));

export const PLAN = [
  { title: '정중체 ① 명사·동사', desc: 'です·ですか, これ·この, の, も·と, ください, ある·いる, どこ, ます·ました, 〜に行きます·で, 시간·요일',
    ids: ['L1-01', 'L1-02', 'L1-03', 'L1-04', 'L1-16', 'L1-05', 'L1-06', 'L1-07', 'L1-08', 'L1-09', 'L1-10', 'L1-15', 'L1-18'] },
  { title: '정중체 ② 형용사·비교·바람', desc: 'い·な형용사와 그 과거, 好き·上手, どちら·のほうが, 一番·より, 〜が欲しい, 〜たい, 〜ませんか·ましょう(か)',
    ids: ['L1-11', 'L2-10', 'L1-13', 'L2-11', 'L1-17', 'L4-01', 'L4-02', 'L1-12', 'L2-12', 'L4-09', 'L1-14'] },
  { title: '연결하기 (て형)', desc: LEVEL2.desc, ids: LEVEL2.lessons.map(l => l.id) },
  // 사전형·ない형·た형을 정중체 문장에서 먼저 익히고(1~6과), 그 모양 그대로 반말로 말함(7~12과)
  { title: '보통체와 반말', desc: '모양을 정중체로 먼저: 〜ないといけない, 〜つもり, 〜前に·あとで, 〜たことがある, 〜たり, 〜ほうがいい → 반말: 사전형·ない·た·なかった, 〜だ, い형용사',
    ids: ['L4-11', 'L4-12', 'L4-04', 'L4-05', 'L4-06', 'L4-10', ...ids('L3', 1, 6), 'L4-17'] },
  { title: 'N5 완성·회화 말투', desc: '〜てる, 〜よ·ね·かな, 〜と思う, 〜んだ, 〜けど, 〜って, 명사 꾸미기, 〜のが好き, 〜とき, もう·まだ, 〜なる, 〜すぎる, 〜ので, どのくらい',
    ids: [...ids('L3', 7, 13), 'L4-03', 'L4-07', 'L4-08', ...ids('L4', 13, 16), 'L3-14'] },
  { title: 'N4 ① 해 보기·가능·조건', desc: '〜てみる, 가능형, 〜よう(의지형), 〜ておく, 〜てしまう·ちゃう, 〜かもしれない, 〜たら·と·ば',
    ids: [...ids('L5', 1, 10), 'L5-15'] },
  { title: 'N4 ② 주고받기·추측', desc: '〜なら, 〜ても, 〜のに, あげる·くれる·もらう(+て), 〜てほしい, 〜そう·みたい·らしい',
    ids: [...ids('L5', 11, 13), ...ids('L6', 1, 7), 'L5-14'] },
  { title: 'N4 ③ 변화·수동·드라마 말투', desc: '〜はず, 〜し, 〜やすい, 〜かどうか, 〜ことにする, 〜ようになる, 〜たばかり, 〜てある, 〜しか, 〜てくる, 수동형, 명령형, 〜じゃん·っけ·もん',
    ids: [...ids('L6', 8, 14), ...ids('L7', 4, 7), 'L7-10', 'L7-13', 'L6-15'] },
  // 일상 회화와 드라마 맥락 파악에 꼭 필요하지는 않은 과를 모은 레벨
  { title: '더 배우기 (선택)', desc: '레벨 8까지가 기본 과정이에요. 여기는 필요할 때 골라서 배우면 돼요. 〜ために·ように, 〜までに·間に, 〜まま, 사역형, 사역수동형, 존경어·겸양어',
    ids: [...ids('L7', 1, 3), 'L7-08', 'L7-09', 'L7-11', 'L7-12', 'L7-14'] },
];

const BY = new Map([LEVEL1, LEVEL2, LEVEL3, LEVEL4, LEVEL5, LEVEL6, LEVEL7].flatMap(L => L.lessons.map(l => [l.id, l])));
export const LEVELS = PLAN.map((p, i) => ({
  id: i + 1, name: `레벨 ${i + 1}`, title: `레벨 ${i + 1} · ${p.title}`, desc: p.desc,
  lessons: p.ids.map(id => BY.get(id) || console.error('levels.js: 없는 수업', id)).filter(Boolean),
}));
const used = new Set(PLAN.flatMap(p => p.ids));
for (const id of BY.keys()) if (!used.has(id)) console.error('levels.js: 레벨에 안 들어간 수업', id);

// 심화: 레벨 1~3의 문법만 써서 새 단어(N4~N3)를 배우는 수업 (lessons-plus.js). 홈에서 레벨 3 바로 아래에 나옴.
// 골라서 듣는 수업이라 다른 레벨의 순서나 "낯선 단어" 계산에는 넣지 않음
export const PLUS = [1, 2, 3].map(g => ({
  id: 100 + g, name: `심화 ${g}`, title: `심화 ${g} · 사람·감정`, plus: true,
  desc: `레벨 ${g}${g > 1 ? '까지' : ''}의 문법만 써서 N4~N3 단어를 과마다 10개씩 배워요.`,
  lessons: PLUS_LESSONS.filter(l => l.gram === g),
}));
