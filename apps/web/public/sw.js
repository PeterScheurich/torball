// Service worker: lets the app START without a connection. Tournament data is not cached here - it
// lives in the local PouchDB. Only the app itself (HTML, scripts, styles) is kept.
//  - Page loads: network first (so a new version arrives at once), the stored page when offline.
//  - /assets/*: file names contain a hash and never change, so cache first.
//  - /api and /db are never touched.
const CACHE = "tt-app-v2";
// Some servers answer a missing file with the start page and "200 OK". Stored, it would break the app for good.
const isFile = (res) => res.ok && !(res.headers.get("content-type") ?? "").includes("text/html");

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/db/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(CACHE).then((c) => c.put("/index.html", copy));
          }
          return res;
        })
        .catch(() => caches.match("/index.html").then((r) => r ?? Response.error())),
    );
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ??
          fetch(req).then((res) => {
            if (isFile(res)) {
              const copy = res.clone();
              void caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
