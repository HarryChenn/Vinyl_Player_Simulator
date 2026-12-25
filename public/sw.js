// 带哈希的资源只取一次；页面本身先联网，断网时用缓存。外部数据库和图片不缓存。
// 搜索名单的碎片单独放，不和程序、字体、模型抢地方；两边都只留最近的
const C = 'vinyl-v1', FIND = 'vinyl-find';
const trim = async (n, max) => { const c = await caches.open(n), l = await c.keys(); await Promise.all(l.slice(0, Math.max(0, l.length - max)).map(k => c.delete(k))); };
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/discogs-img')) return;
  const n = u.pathname.includes('/find/') ? FIND : C, put = r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(n).then(c => c.put(e.request, k)).then(() => Math.random() < 0.05 ? trim(n, n === C ? 500 : 150) : undefined)); } return r; };
  if (u.pathname.includes('/assets/')) e.respondWith(caches.match(e.request).then(h => h || fetch(e.request).then(put)));
  else e.respondWith(fetch(e.request).then(put).catch(() => caches.match(e.request, { ignoreSearch: true }).then(h => h || Response.error())));
});
