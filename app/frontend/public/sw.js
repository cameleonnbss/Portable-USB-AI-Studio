/*
 * Uncensored AI Studio — PWA shell
 *
 * The local server stays the source of truth. Only the interface shell (HTML,
 * JS, CSS, fonts, icons) is cached. Every /api/ request goes to the network and
 * is never served from this cache.
 */
const CACHE = "studio-shell-v1-1.75.0";
const SHELL = [
  "/",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/apple-touch-icon.png",
];

async function cacheShell() {
  const cache = await caches.open(CACHE);
  await Promise.all(SHELL.map((url) => cache.add(url).catch(() => {})));

  // Vite gives the JS and CSS hashed names. Read the built index and keep each
  // same-origin asset it names, so the first offline load is complete.
  try {
    const response = await fetch("/", { cache: "reload" });
    if (!response.ok) return;
    const html = await response.text();
    await cache.put("/", new Response(html, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }));
    const urls = new Set();
    for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const value = match[1];
      if (!value.startsWith("/") || value.startsWith("//")) continue;
      if (value.startsWith("/api/")) continue;
      urls.add(value);
    }
    await Promise.all([...urls].map((url) => cache.add(url).catch(() => {})));
  } catch (_) {
    // Offline during install: the icons and manifest are still cached.
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    await cacheShell();
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (/^\/(videos|music|outputs|images)\//.test(url.pathname)) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE);
          cache.put("/", response.clone());
        }
        return response;
      } catch (_) {
        const cached = await caches.match("/");
        if (cached) return cached;
        return new Response("The studio is not available offline yet. Open it once with the local server running.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE);
      cache.put(request, response.clone());
    }
    return response;
  })());
});
