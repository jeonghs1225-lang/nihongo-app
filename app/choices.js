// 객관식 단어 테스트의 보기 넷 고르기 (47차). 틀린 보기는 N5·N4 단어장에서, 답과 같은 종류의 말로 고름.
// 답이 둘이 되지 않게, 뜻이 겹치거나 거의 같은 말과 한자가 똑같은 말은 보기에 함께 넣지 않음
const surf = w => w.replace(/\[[^\]]*\]/g, '');
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// 뜻이 거의 같은 말 (띄어쓰기 없이). 한 줄에 있는 말끼리는 함께 나오지 않음
const SAME = `
하지만 그러나
정말 대단히 아주 꽤 상당히 특히 특별함
많이 가득
제일 가장
조금 잠깐 잠시 한동안
모두 전부 완전히
바로 곧장 똑바로 이제곧
먼저 우선 처음 처음으로
집 우리집 댁 가정
아이 자녀 아기 갓난아기
남자 남성
여자 여성 미인
근처 근방 이웃 주변 곁 옆
저 나
당신 너 자네 상대
가게 매장
기분 마음 기운 몸상태 상태
이유 원인 사정 형편
항상 자주 가끔
별로 그다지 그렇게 전혀 결코 조금도 좀처럼
점점 척척
불 빛 전기
문 대문 정문
자동차 차
겉옷 코트
양복 정장 옷
음식 요리 식사 밥
아침밥 조식 아침식사
욕실 목욕 샤워 온천
쉬는날 휴식 휴가
컵 잔 밥공기
부모님 부모
밤 저녁 저녁무렵
낮 낮동안 오후 점심
아침 오전 오늘아침
요전에 아까 요즘 최근
이야기 회화 말
일 볼일
장소 곳 자리
예정 계획 일정
흥미 관심 취미
간단함 쉬움
안전함 안심
걱정 불안함
꼭 반드시 분명히 확실함 또렷이
겨우 드디어 마침내 결국
아내 부인
남편 아저씨
아빠 아버지
엄마 어머니
딸 따님 아가씨
선물 축하
휴대전화 스마트폰
번화함 떠들썩함 활발함 성행함
대강 대체로 대개 보통 거의
그리고 그다음에 게다가
그래서 그러자 그럼
이제부터 앞으로 장래 나중
응 네
어떻게 어떠세요
실례 실수 실패
답 대답 답장
교외 시골
털 머리카락 수염
절반 반
하나 일
둘 이
셋 삼
넷 사
다섯 오
여섯 육
일곱 칠
여덟 팔
아홉 구
열 십
사이 관계
펜 볼펜 만년필
건물 빌딩
식당 레스토랑
싫음 싫어함
건강함 튼튼함
안 속 한가운데
구석 모퉁이
시간제근무 아르바이트
모양 모습 차림
수업 강의
때 시대 시절 시간
열심히 제대로 든든히 노력
길 거리 도로
값 비용 요금
확인 체크 조사
축제 파티
친척 가족
성격 마음
추억 기억
존경 감사
감사인사 감사
구경 관광
참가 출석 참석
얼굴 웃는얼굴
문제 질문
정도 쯤
번 회 째
들 등
말하다 이야기하다 말씀하시다 말씀드리다
듣다 묻다 들리다 질문하다
집다 잡다 들다 가지다 붙잡다
내리다 내려가다
주다 주시다 드리다 건네다
있다 계시다
오다 오시다
가다 가시다
먹다 드시다
하다 하시다 행하다 실시하다
보다 보시다 바라보다 조사하다
죽다 돌아가시다
찾아뵙다 방문하다 여쭙다 묻다 들르다
일하다 근무하다
지치다 피곤하다
닦다 씻다 빨다
찾다 찾아보다 찾아내다 발견하다 조사하다
옮기다 나르다 움직이다 옮다
부서지다 고장나다 깨지다 부러지다
부수다 고장내다 깨다 찢다
살다 묵다
돕다 도움이되다 구하다 힘이되어주다 떠받치다
그치다 멈추다 그만두다 포기하다
화내다 꾸짖다
기뻐하다 즐기다
지나다 지나가다
알려주다 알리다 전하다 전달하다 가르치다
잃어버리다 잊다 없어지다 잃다
생각하다 느끼다
곤란하다 고민하다 망설이다
놀라다 허둥대다
맡기다 부탁하다
의지하다 믿다
싸다 포장하다
걸다 매다
춥다 차갑다
덥다 뜨겁다
따뜻하다 미지근하다
시원하다 선선하다 차갑다
재미있다 즐겁다 기쁘다
굉장하다 멋지다 훌륭하다 좋다
가늘다 얇다
굵다 두껍다
상냥하다 다정하다 얌전하다
아름답다 귀엽다 예쁘다
쓸쓸하다 외롭다 슬프다
세다 강하다 엄하다
딱딱하다 단단하다
재미없다 지루하다
나쁘다 심하다
`.trim().split('\n').map(l => l.split(' '));
const groupsOf = new Map();
SAME.forEach((ws, i) => ws.forEach(w => groupsOf.set(w, [...(groupsOf.get(w) || []), i])));

// "(남의) 아버지 · 부친" → ['아버지', '부친']
const memo = new Map();
export const senses = m => memo.get(m) || memo.set(m, m.replace(/\([^)]*\)/g, '').split(/[·,/]/).map(s => s.replace(/[~\s!?]/g, '')).filter(Boolean)).get(m);
const close = (a, b) => a === b || (a.length > 1 && b.length > 1 && (a.includes(b) || b.includes(a))) || (groupsOf.get(a) || []).some(i => (groupsOf.get(b) || []).includes(i));
export const sameMean = (a, b) => senses(a).some(x => senses(b).some(y => close(x, y)));

// 말의 종류: c 앞뒤에 붙는 말 · i い형용사 · v 동사 · na "~함"으로 적은 말 · n 나머지
export function wordKind(x) {
  const s = surf(x.w), ms = senses(x.m);
  if (s.includes('〜')) return 'c';
  if (ms.length && ms.every(m => m.endsWith('다'))) { if (s.endsWith('い')) return 'i'; if (/[うくぐすつぬぶむる]$/.test(s)) return 'v'; }
  return /함$/.test(ms[0] || '') ? 'na' : 'n';
}

// lists: [N5 단어들, N4 단어들], seen(단어): 표시한 적 있는 단어인지
// 셋 중 하나는 한자가 겹치는 말, 하나는 목록에서 가까이 있는 말(요일·숫자처럼 한 벌인 말), 하나는 본 적 있는 말. 없으면 같은 종류에서 아무거나
export function choicesFor(x, lists, seen = () => false) {
  const kind = wordKind(x), s = surf(x.w), ks = s.match(/[一-鿿]/g) || [], own = lists.find(L => L.some(y => y.w === x.w));
  const pool = own && kind !== 'c' ? own : lists.flat(), at = own ? pool.findIndex(y => y.w === x.w) : -1;
  const ok = pool.filter(y => surf(y.w) !== s && !sameMean(x.m, y.m)), kin = ok.filter(y => wordKind(y) === kind), out = [];
  const take = (ys, n) => { for (const y of shuffle(ys)) { if (!n || out.length === 3) return; if (out.some(o => surf(o.w) === surf(y.w) || sameMean(o.m, y.m))) continue; out.push(y); n--; } };
  take(kin.filter(y => ks.some(c => surf(y.w).includes(c))), 1);
  if (at >= 0) take(kin.filter(y => Math.abs(pool.indexOf(y) - at) <= 8), 1);
  take(kin.filter(y => seen(y.w)), 1);
  take(kin, 3); take(ok, 3);
  return shuffle([x, ...out]);
}
