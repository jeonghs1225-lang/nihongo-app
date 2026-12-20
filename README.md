# にほんご 회화 (개인용 PWA)

**앱 주소: https://jeonghs1225-lang.github.io/nihongo-app/**

빌드 없는 순수 HTML/JS 웹앱. 휴대폰 홈 화면에 앱처럼 설치할 수 있습니다.

## 파일
- `CURRICULUM.md` – 레벨 1~7 구조, 레벨 1 수업 목록, 발음 평가 전략
- `app/lessons-l1.js` – 레벨 1 수업 20과 데이터 (`漢字[よみ]` 표기 → 후리가나 자동)
- `app/lessons-l2.js` ~ `app/lessons-l7.js` – 레벨 2 (10과), 3 (14과), 4 (17과), 5 (14과), 6 (15과), 7 (14과) 수업 데이터
- `app/core.js` – 예문에서 굵게 보여줄 핵심 구문 위치
- `app/tests.js` – 과 테스트 문장 (과마다 새 문제 5~6개씩 2세트, 대화는 한 문제)
- `app/roleplays.js` – 전화 회화 롤플레잉 상황 (순서, 할 일, 표현, 팁)
- `app/hints.js` – 복습과 모은 문장 테스트의 단어 힌트 (한국어 단어 → 일본어 사전형)
- `app/forms.js` – 활용 연습 데이터와 규칙 표
- `app/speech.js` – 읽어주기(TTS), 음성인식(ja-JP 고정 / ko-KR 버튼), 발음 비교
- `app/tutor.js` – AI 튜터(Claude): 한국어 질문, 문장 첨삭, 전화 회화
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
