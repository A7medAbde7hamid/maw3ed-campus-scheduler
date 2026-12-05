const CACHE_NAME = "maw3ed-shell-v2";
const SHELL = ["/offline.html", "/maw3ed-icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then(async (keys) => {
    // Only the current shell survives; a new deployment gets a new CACHE_NAME.
    await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
    // Bound the cache: content-hashed assets accumulate for the life of one
    // version, so trim to the newest entries and never let it grow unchecked.
    const cache = await caches.open(CACHE_NAME);
    const entries = await cache.keys();
    if (entries.length > 80) await Promise.all(entries.slice(0, entries.length - 80).map((request) => cache.delete(request)));
  }));
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/") || url.pathname.startsWith("/_next/data/")) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => (await caches.match("/offline.html")) || Response.error()));
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/maw3ed-icon.svg") {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok) void caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
      return response;
    })));
  }
});

