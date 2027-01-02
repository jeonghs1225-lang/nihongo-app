# にほんご 회화 (개인용 PWA)

**앱 주소: https://jeonghs1225-lang.github.io/nihongo-app/**

빌드 없는 순수 HTML/JS 웹앱. 휴대폰 홈 화면에 앱처럼 설치할 수 있습니다.

## 파일
- `CURRICULUM.md` – 레벨 1~9와 단어 수업의 구조, 수업 목록, 발음 평가 전략
- `app/levels.js` – 레벨 구성 (어느 수업이 몇 레벨 몇 과인지)
- `app/lessons-l1.js` – 정중체 수업 데이터 (`漢字[よみ]` 표기 → 후리가나 자동)
- `app/lessons-l2.js` ~ `app/lessons-l7.js` – て형, 반말, N5 완성, N4 수업 데이터 (파일 이름은 처음 만들 때의 레벨, 지금 레벨은 levels.js)
- `app/lessons-plus.js` – 주제별 단어 수업 (레벨 1~3 문법 + N4~N3 단어). 테스트와 핵심 정리 예문도 함께 있음
- `app/blanks.js` – 단어 수업의 빈칸 문제 예문 (뜻 고르기·단어 고르기)과 보기를 만드는 활용·조사 규칙
- `app/wordlists.js` – N5·N4 단어장 (단어, 뜻, 예문)
- `app/gap.js` – 예문에서 단어를 찾아 빈칸으로 만들기
- `app/wordmarks.js` – 단어의 ○△✕ 표시와 다음에 볼 날 ("오늘의 단어")
- `app/choices.js` – 객관식 단어 테스트의 보기 고르기
- `app/pairs.js` – 헷갈리는 단어 쌍과 빈칸 문장
- `app/readings.js` – 단어 수업 "익히기"의 발음 문제 (틀린 발음과 문장)
- `app/reviews.js` – 레벨 종합의 대화 빈칸 (빈칸 자리와 틀린 보기)
- `app/core.js` – 예문에서 굵게 보여줄 핵심 구문 위치
- `app/points-ex.js` – 핵심 정리 항목마다 붙는 짧은 예문
- `app/tests.js` – 과 테스트 문장 (과마다 새 문제 5~6개씩 2세트, 대화는 한 문제)
- `app/roleplays.js` – 전화 회화 롤플레잉 상황 (순서, 할 일, 표현, 팁)
- `app/hints.js` – 복습과 모은 문장 테스트의 단어 힌트 (한국어 단어 → 일본어 사전형)
- `app/forms.js` – 활용 연습 데이터와 규칙 표
- `app/tense.js` – 시제 연습 문제 (지금·과거·부정)
- `app/answers.js` – 채점, 정답으로 인정하는 다른 표현과 차이 설명
- `app/why.js` – 틀린 이유 설명 (말투·시제·조사·끝말·단어)
- `app/polite.js` – 반말 문장의 정중체 모양 만들기 (말투만 다른 답 알아보기)
- `app/words.js` – 테스트의 낯선 단어 고르기 (N5 목록과 기준)
- `app/days.js` – 날짜별 공부 기록
- `app/speech.js` – 읽어주기(TTS), 음성인식(ja-JP 고정 / ko-KR 버튼), 발음 비교
- `app/yomi.js` – 채점용 읽기 표 (한자마다 가능한 읽기, 12月·20日·3人 같은 숫자 읽기)
- `app/tutor.js` – AI 튜터(Claude): 한국어 질문, 문장 첨삭, 전화 회화
- `app/sync.js` – 기기 간 연동 (연동 코드, 암호화, 기록 합치기)
- `app/backup.js` – 매일 자동 저장과 복구
- `firebase-rules.json` – 연동 저장소(Firebase Realtime Database)의 보안 규칙
- `app/app.js` – 화면 (홈·수업·복습·전화 회화·설정)

## PC에서 실행
```
python -m http.server 8765 --directory app
```
→ Chrome에서 http://localhost:8765

## 휴대폰에서 쓰기
마이크는 **HTTPS**에서만 동작합니다. `app` 폴더를 GitHub Pages나 Netlify(폴더 드래그 앤 드롭)에 올리고,
휴대폰 브라우저로 접속 → "홈 화면에 추가".
- Android: Chrome 권장 (음성인식 가장 안정적)
- iPhone: Safari에서 사용. 홈 화면 앱 모드에서는 음성인식이 안 될 수 있어 Safari 탭에서 쓰는 걸 권장.

## AI 튜터
설정 → Claude API 키 입력 (이 기기 브라우저에만 저장). 키를 코드에 넣어서 배포하지 마세요.
