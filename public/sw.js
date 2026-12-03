// Paisa service worker: offline app shell. Data itself lives in IndexedDB, so the UI works offline.
const VERSION = "paisa-v3";
const SHELL = ["/", "/activity", "/plan", "/wealth", "/settings", "/accounts", "/share", "/review", "/icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return; // never touch Supabase calls
  if (url.pathname.startsWith("/api/")) return;

  // Hashed build assets: cache-first (immutable).
  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(req, copy));
        return res;
      })),
    );
    return;
  }

  // Pages & RSC payloads: network-first, fall back to cache when offline.
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then(
          (hit) =>
            hit ||
            // Offline: /accounts?id=… and /share?text=… are one static page each; any cached copy will do.
            (req.mode === "navigate"
              ? caches.match(req, { ignoreSearch: true }).then((page) => page || caches.match("/"))
              : Response.error()),
        ),
      ),
  );
});
