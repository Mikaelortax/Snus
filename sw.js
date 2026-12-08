/* SnusKoll & Reflux – service worker
   - Gör att notiser kan visas (krävs på Android Chrome och iPhone)
   - Tryck på en notis öppnar/fokuserar appen
   - Sparar appen för offline-användning (nätverk först, cache som reserv) */
const CACHE = "snuskoll-v14";
const FILES = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png", "./icon-180.png",
  "./css/app.css", "./js/app.js", "./js/util.js", "./js/store.js", "./js/ui.js", "./js/logic.js", "./js/actions.js",
  "./js/views/home.js", "./js/views/snus.js", "./js/views/overview.js", "./js/views/sleep.js", "./js/views/diary.js", "./js/views/stats.js", "./js/views/report.js", "./js/views/settings.js"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    // Hämta alltid färsk version (förbi webbläsarens cache) – cache används bara offline
    fetch(new Request(e.request.url, { cache: "no-cache", credentials: "same-origin" }))
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(e.request).then(r => r || caches.match("./index.html")))
  );
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      for (const c of list) { if ("focus" in c) return c.focus(); }
      return self.clients.openWindow("./");
    })
  );
});
