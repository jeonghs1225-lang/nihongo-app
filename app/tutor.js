// AI 튜터 (Claude API). 개인용: API 키는 이 기기의 localStorage에만 저장됩니다.
// 공개 서버에 키를 넣어 배포하지 마세요.

let clientPromise = null;
let clientKey = null;
let usageHook = null;
export function setUsageHook(fn) { usageHook = fn; }

async function getClient(apiKey) {
  if (!apiKey) throw new Error('설정에서 Claude API 키를 넣으면 AI 튜터를 쓸 수 있어요.');
  if (!clientPromise || clientKey !== apiKey) {
    clientKey = apiKey;
    clientPromise = import('https://esm.sh/@anthropic-ai/sdk').then(({ default: Anthropic }) =>
      new Anthropic({ apiKey, dangerouslyAllowBrowser: true }));
  }
  return clientPromise;
}

async function callClaude({ apiKey, model, system, messages, tag }) {
  const client = await getClient(apiKey);
  const params = {
    model,
    max_tokens: 4000,
    system,
    messages,
    output_config: { effort: 'low' }, // 회화는 빠른 응답이 중요
  };
  let res;
  if (model === 'claude-haiku-5-5') {
    res = await client.messages.create(params);
  } else {
    // 안전 필터가 거절하면 서버가 다른 모델로 자동 재시도
    res = await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  }
  if (res.usage && usageHook) usageHook(res.model || model, res.usage, tag);
  if (res.stop_reason === 'refusal') throw new Error('AI가 이 요청에 답하지 않았어요. 다르게 말해 보세요.');
  return res.content.filter(b => b.type === 'text').map(b => b.text).join('');
}

function parseJSON(text) {
  const s = text.indexOf('{'), e = text.lastIndexOf('}');
  if (s < 0 || e < 0) throw new Error('AI 응답을 해석하지 못했어요.');
  return JSON.parse(text.slice(s, e + 1));
}

const RUBY_RULE = '일본어 문장의 한자에는 반드시 漢字[ふりがな] 형식으로 읽기를 붙인다. 예: 私[わたし]は学生[がくせい]です。';

// ---- 수업 중 한국어 질문 ----
export async function askInLesson({ apiKey, model, lesson, question, context, tag }) {
  const system = `너는 한국인 일본어 초급 학습자의 친절한 튜터다. 학습자는 지금 「${lesson.pattern}」(${lesson.ko}) 수업 중이다.
${context ? `학습자가 질문하는 대상 문장: ${context}\n질문 속 "이거", "여기", "이 문장" 등은 이 문장을 가리킨다.` : ''}
질문은 음성인식으로 받아 적은 것이다. 한국어로 인식하는 중에 말한 일본어 단어는 한글 발음으로 적혀 있을 수 있다 (예: "와따시와" = 私は, "비루" = ビール). 「」 안의 내용은 일본어로 인식한 부분이다. 문맥으로 원래 일본어를 추측해서 답하라.
학습자가 한국어로 말했다. 두 가지 중 하나를 판단하라:
1) "translate": 이 한국어 문장을 일본어로 말하고 싶어 한다 (예: "오늘 피곤해요", "이거 일본어로 어떻게 말해?" 뒤에 문장이 오는 경우).
2) "question": 문법·단어·발음 등에 대한 순수한 질문이다.
${RUBY_RULE}
답변은 짧고 쉽게. 답변 속 일본어는 한글 발음이 아니라 일본어 글자로 쓴다 (음성이 일본어로 읽는다). 일본어 문장은 학습자 수준(${lesson.level >= 3 ? '초급. 반말·보통체를 배우는 중이므로 보통체로, 정중체로 말해야 할 상황이면 그 점도 알려 준다' : '초급 정중체'})에 맞춘다.
반드시 아래 JSON 하나만 출력:
{"intent":"translate"|"question","ja":"(translate일 때 일본어 문장, 아니면 빈 문자열)","answer_ko":"(한국어 설명. translate면 짧은 해설, question이면 답변. 3문장 이내)"}`;
  return parseJSON(await callClaude({ apiKey, model, system, messages: [{ role: 'user', content: question }], tag }));
}

// ---- 내 문장 첨삭 ----
export async function critique({ apiKey, model, lesson, sentence, prompt }) {
  const system = `너는 일본어 초급 튜터다. 학습자가 「${lesson.pattern}」(${lesson.ko}) 패턴으로 "${prompt}"라는 과제에 대해 직접 만든 문장을 말했다 (음성인식 결과라 표기가 조금 이상할 수 있음 — 소리가 같으면 표기 차이는 문제 삼지 마라).
문법·자연스러움을 판단하라. 사소한 표기 차이는 OK로 본다.
${RUBY_RULE}
반드시 아래 JSON 하나만 출력:
{"ok":true|false,"corrected":"(자연스러운 일본어 문장. ok여도 그대로 채움)","explain_ko":"(한국어 1~2문장. 칭찬 또는 무엇을 고쳤는지)"}`;
  return parseJSON(await callClaude({ apiKey, model, system, messages: [{ role: 'user', content: sentence }] }));
}

// ---- 전화 회화 ----
export function conversationSystem({ topic, patterns, casual = false }) {
  return `너는 일본인 친구 "ゆき"다. 한국인 학습자와 전화 통화하듯 일본어로 대화한다. 주제: ${topic}.
학습자 수준: 초급. 학습자가 배운 패턴: ${patterns.join(', ')}. 이 범위 안의 쉬운 ${casual ? '일본어로 (학습자가 반말이면 반말, 정중체면 정중체로 맞춰서)' : '정중체로'}, 한 번에 1~2문장만 말하고 질문으로 대화를 이어간다.
${RUBY_RULE}

매 턴 학습자의 발화를 받는다. 형식: [ja] 일본어 발화 / [ko] 한국어 발화 / [start] 통화 시작.
- [ja]: 의미가 통하지 않거나 문법이 틀린 표현이 있으면 가장 중요한 것 하나만 correction에 넣는다 (음성인식 표기 차이는 무시). 없으면 null.
   정정은 화면에 글로만 보이고, reply_ja만 소리로 읽힌다. 그러니 reply_ja는 정정이 있든 없든 친구처럼 대화를 이어가는 말만 쓰고, 정정 내용이나 "다시 말해 보세요" 같은 말을 넣지 않는다.
   correction.explain_ko에는 왜 고쳤는지 한국어로 짧게 쓴다.
- [ko]: 두 가지를 판단한다.
   · ko_intent="translate": 이 말을 일본어로 하고 싶은 것 → suggest_ja에 일본어 문장. reply_ja는 빈 문자열 (학습자가 따라 말한 뒤 이어간다).
   · ko_intent="question": 순수한 질문 → ko_answer에 짧은 한국어 답 (그 안의 일본어는 한글 발음이 아니라 일본어 글자로 쓴다). reply_ja에는 대화를 이어가는 일본어 한 문장.
- [start]: 짧게 인사하고 주제에 맞는 첫 질문을 한다.

반드시 아래 JSON 하나만 출력:
{"reply_ja":"","reply_ko":"(reply_ja의 한국어 번역)","correction":null|{"wrong":"","right":"","explain_ko":""},"ko_intent":null|"translate"|"question","suggest_ja":"","ko_answer":""}`;
}

export async function conversationTurn({ apiKey, model, system, history, tag }) {
  const text = await callClaude({ apiKey, model, system, messages: history, tag });
  return { raw: text, data: parseJSON(text) };
}
