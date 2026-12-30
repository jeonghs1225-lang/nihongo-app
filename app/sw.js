// 네트워크 우선, 실패하면 캐시 (오프라인에서도 수업 화면은 열리도록)
const CACHE = 'nihongo-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
// GitHub Pages는 파일마다 "10분 동안 저장해 두고 쓰기"(max-age=600)를 붙임. 그대로 두면 새로 올린 뒤 새로고침해도 예전 화면이 나옴
// 그래서 ① 서버에 바뀌었는지 매번 묻고(no-cache, 안 바뀌었으면 내용은 다시 받지 않음) ② 브라우저가 메모리에 두고 다시 쓰지 않게 표시도 바꿈
const fresh = res => {
  if (res.type !== 'basic' || !res.ok) return res;
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', 'no-cache');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
};
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then(res => { const out = fresh(res), copy = out.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return out; })
      .catch(() => caches.match(e.request))
  );
});
