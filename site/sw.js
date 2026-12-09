const prefix = "highteacher-";
const revision = "local";
const cacheName = prefix + revision;
const shell = [
  "./", "./style.css?v=local", "./app.js?v=local", "./roster.js?v=local", "./avatars.js?v=local", "./workspace.js?v=local", "./notices.js?v=local", "./bulletin.js?v=local", "./manitto.js?v=local", "./config.js?v=local", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png",
  "./icons/maskable-512.png", "./icons/apple-touch-icon.png"
];
const assets = new Set(shell.slice(1).map((path) => new URL(path, self.location).href));

async function cacheRelease() {
  const root = new URL("./", self.location);
  const files = await Promise.all(shell.map(async (path) => {
    const canonical = new URL(path, root);
    const fresh = new URL(canonical);
    fresh.searchParams.set("ht-release", revision);
    const response = await fetch(fresh, { cache: "reload" });
    if (!response.ok) throw new Error("Unable to fetch " + path);
    if (path === "./") {
      const html = await response.clone().text();
      if (!html.includes('name="highteacher-release" content="' + revision + '"')) {
        throw new Error("The new release is not ready on the server.");
      }
    }
    return [canonical, response];
  }));
  const cache = await caches.open(cacheName);
  await Promise.all(files.map(([url, response]) => cache.put(url, response)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(cacheRelease());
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

self.addEventListener("notificationclick",event=>{event.notification.close();event.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(list=>{const target=list.find(c=>c.url.startsWith(self.registration.scope));return target?target.focus():clients.openWindow(self.registration.scope);}));});
