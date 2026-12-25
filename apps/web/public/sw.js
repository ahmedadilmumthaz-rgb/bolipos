const CACHE_NAME = "ewity-pos-v2";
const SHELL_CACHE = "ewity-pos-shell-v2";
const API_CACHE = "ewity-pos-api-v2";

const API_PREFIXES = [
  "/api/", "/auth/", "/products", "/sales", "/customers", "/inventory",
  "/settings", "/expenses", "/invoices", "/quotes", "/purchase",
  "/register", "/accounts", "/journal", "/reports", "/notifications",
  "/users", "/tables", "/kitchen", "/orders", "/delivery", "/waiters",
  "/loyalty", "/modifiers", "/categories", "/brands", "/units", "/tax",
  "/ingredients", "/global", "/templates", "/uploads", "/public",
  "/platform", "/global-products", "/fixed-assets", "/purchase-requests",
  "/stock", "/ai-insights",
];

function isApiRequest(url) {
  return (
    url.port === "4000" ||
    url.pathname.startsWith("/api/") ||
    API_PREFIXES.some((p) => url.pathname.startsWith(p))
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      cache.addAll(["/offline", "/icons/icon-192.png", "/icons/icon-512.png"]).catch(() => {})
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== SHELL_CACHE && k !== API_CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const isApi = isApiRequest(url);

  // API requests: only cache reads (GET). Writes MUST pass through so a
  // genuine network failure (TypeError) reaches the app and it can queue.
  if (isApi && request.method === "GET") {
    event.respondWith(networkFirst(request, API_CACHE));
    return;
  }

  // Navigation: cache successful HTML responses so the app shell works offline
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, SHELL_CACHE));
    return;
  }

  // Static assets: cache first
  if (
    request.destination === "style" ||
    request.destination === "script" ||
    request.destination === "font" ||
    request.destination === "image"
  ) {
    event.respondWith(cacheFirst(request));
    return;
  }
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response("Offline", { status: 503 });
  }
}

async function networkFirst(request, cacheName) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    if (cacheName === SHELL_CACHE) {
      return caches.match("/offline").then((offline) =>
        offline || new Response("Offline", { status: 503 })
      );
    }
    return new Response(JSON.stringify({ offline: true }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
}