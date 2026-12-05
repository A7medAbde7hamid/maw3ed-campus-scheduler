const CACHE = "maw3ed-student-shell-v2";
self.addEventListener("install", (event) => { event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(["/offline.html", "/icon.svg"]))); self.skipWaiting(); });
self.addEventListener("activate", (event) => { event.waitUntil(caches.keys().then(async (keys) => { await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))); const cache = await caches.open(CACHE); const entries = await cache.keys(); if (entries.length > 80) await Promise.all(entries.slice(0, entries.length - 80).map((request) => cache.delete(request))); })); self.clients.claim(); });
self.addEventListener("fetch", (event) => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/auth/") || url.pathname.startsWith("/functions/")) return;
  if (req.mode === "navigate") { event.respondWith(fetch(req).catch(async () => (await caches.match("/offline.html")) || Response.error())); return; }
  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/icon.svg") event.respondWith(caches.match(req).then((cached) => cached || fetch(req).then((response) => { if (response.ok) void caches.open(CACHE).then((cache) => cache.put(req, response.clone())); return response; })));
});
