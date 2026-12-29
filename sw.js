// 화면 파일만 넣어 둔다(대화 · 사진은 여기 넣지 않는다). 인터넷이 되면 늘 새 파일, 안 되면 넣어 둔 파일.
'use strict';
const CACHE = 'mumutori-talk-shell-v6';
const FILES = ['./', 'app.css', 'app.js', 'manifest.webmanifest', 'assets/dotori.webp', 'assets/jua-talk.woff', 'assets/icon-192.png',
  'vendor/firebase-app-compat.js', 'vendor/firebase-auth-compat.js', 'vendor/firebase-database-compat.js', 'vendor/google-login.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith('mumutori-talk-shell-') && n !== CACHE) await caches.delete(n);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), key = e.request.mode === 'navigate' ? new URL('./', self.registration.scope).href : url.origin + url.pathname;
    const kept = await cache.match(key);
    try {
      const wait = kept ? new Promise((_, no) => setTimeout(() => no(Error('slow')), 4000)) : new Promise(() => {});
      const got = await Promise.race([fetch(e.request.mode === 'navigate' ? key : e.request, {cache: 'no-cache'}), wait]);
      if (got.ok && got.type === 'basic') await cache.put(key, got.clone());
      return got.ok || !kept ? got : kept;
    } catch (_) { return kept || Response.error(); }
  })());
});
