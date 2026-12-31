// Cache only the app shell. Audio and credentials never enter Cache Storage.
const shell = new URL("./", self.location).href;
const cacheName = shell + "v1";
self.addEventListener("install", (e) =>
  e.waitUntil(caches.open(cacheName).then((c) => c.add(shell))),
);
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (
    r.method !== "GET" ||
    !r.url.startsWith(shell) ||
    !["document", "style", "script", "image"].includes(r.destination)
  )
    return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      try {
        const res = await fetch(r);
        if (res.ok && res.type === "basic") await cache.put(r, res.clone());
        return res;
      } catch (err) {
        const saved = await cache.match(r);
        if (saved) return saved;
        if (r.mode === "navigate") return cache.match(shell);
        throw err;
      }
    })(),
  );
});
