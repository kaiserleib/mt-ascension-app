// Network first, cache as the fallback: guests always get today's menu when
// they have signal, and the last copy when they don't (the rooftop can be
// patchy). Bump VERSION to drop old caches.
const VERSION = "mag-v1";
const SHELL = ["./", "index.html", "css/app.css", "js/app.js", "manifest.webmanifest",
  "assets/img/logo.png", "assets/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
  event.respondWith(
    fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(VERSION).then((cache) => cache.put(request, copy));
      }
      return response;
    }).catch(() => caches.match(request, { ignoreSearch: true })
      .then((hit) => hit || caches.match("index.html")))
  );
});

// Phase 2: real pushes arrive here from the push service.
self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(self.registration.showNotification(data.title || "Mt Ascension Gastropub", {
    body: data.body || "", icon: "assets/icons/icon-192.png", data: { url: data.url || "#/deals" } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "#/deals", self.registration.scope).href;
  event.waitUntil(self.clients.matchAll({ type: "window" }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.registration.scope));
    return open ? open.navigate(target).then((c) => c.focus()) : self.clients.openWindow(target);
  }));
});
