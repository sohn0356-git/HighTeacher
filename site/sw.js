const prefix = "highteacher-";
const cacheName = prefix + "local";
const shell = [
  "./", "./style.css", "./app.js?v=2", "./roster.js", "./manitto.js", "./config.js", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png",
  "./icons/maskable-512.png", "./icons/apple-touch-icon.png"
];
const assets = new Set(shell.slice(1).map((path) => new URL(path, self.location).href));

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(shell)));
});
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith(prefix) && key !== cacheName)
      .map((key) => caches.delete(key))
  )).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    const home = new URL("./", self.location);
    const url = new URL(request.url);
    if (url.href === home.href || url.href === new URL("index.html", home).href) {
      event.respondWith(caches.open(cacheName).then(async (cache) =>
        (await cache.match("./")) || fetch(request)
      ));
      return;
    }
    // OAuth callback query strings must never be stored in the offline cache.
    event.respondWith(fetch(request).catch(() =>
      caches.open(cacheName).then((cache) => cache.match("./"))
    ));
  } else if (assets.has(request.url)) {
    event.respondWith(caches.open(cacheName).then(async (cache) =>
      (await cache.match(request)) || fetch(request)
    ));
  }
});
