export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

/** Upload a file with the current tenant auth token (multipart/form-data). */
export async function uploadFile<T = any>(endpoint: string, file: File, fieldName = "file"): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  const outletId = typeof window !== "undefined" ? localStorage.getItem("currentOutletId") : null;
  const fd = new FormData();
  fd.append(fieldName, file);
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method: "POST",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(outletId ? { "X-Outlet-Id": outletId } : {}),
    },
    body: fd,
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = data?.message || data?.error || res.statusText || `HTTP ${res.status}`;
    throw new Error(Array.isArray(msg) ? msg[0] : msg);
  }
  return data as T;
}

/** Fetch an authenticated file and return an object URL (for private slips/files). */
export async function fetchAuthorizedBlobUrl(endpoint: string): Promise<string> {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  const res = await fetch(`${API_BASE}${endpoint}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Unable to download file");
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

/**
 * Resolve an asset path returned by the API (e.g. "/uploads/logos/x.png")
 * against the API origin. Data URLs and absolute URLs pass through untouched.
 */
export function assetUrl(path?: string | null): string {
  if (!path) return "";
  if (path.startsWith("data:") || path.startsWith("http")) return path;
  return `${API_BASE}${path.startsWith("/") ? "" : "/"}${path}`;
}

async function fetchAPI<T>(
  endpoint: string,
  options?: RequestInit
): Promise<T> {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("token") : null;
  const outletId =
    typeof window !== "undefined" ? localStorage.getItem("currentOutletId") : null;

  const res = await fetch(`${API_BASE}${endpoint}`, {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(outletId ? { "X-Outlet-Id": outletId } : {}),
      ...options?.headers,
    },
    ...options,
  });

  // Read the body as text and parse defensively: a reverse proxy / misconfigured
  // NEXT_PUBLIC_API_URL can return an HTML page instead of JSON — give a clear
  // error instead of a cryptic "Unexpected token '<'".
  const text = await res.text();
  let data: any = null;
  let isJson = true;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    isJson = false;
  }

  if (!res.ok) {
    if (isJson && data) {
      const msg = data.message || data.error || res.statusText || `HTTP ${res.status}`;
      throw new Error(Array.isArray(msg) ? msg[0] : msg);
    }
    if (!isJson) {
      throw new Error(
        `API responded with HTTP ${res.status} and an HTML page instead of JSON. ` +
        `The API is not reachable at ${API_BASE} — check NEXT_PUBLIC_API_URL and the reverse-proxy /api route.`
      );
    }
    throw new Error(res.statusText || `HTTP ${res.status}`);
  }

  if (!isJson) {
    throw new Error(
      `The server returned an HTML page instead of JSON from ${API_BASE}${endpoint}. ` +
      `Check that NEXT_PUBLIC_API_URL points to the API (…/api) and that the API is running.`
    );
  }

  return data as T;
}

/**
 * After any write, drop cached GETs under the same first path segment
 * (e.g. PUT /settings/logo also invalidates the cached /settings).
 */
function invalidateForWrite(endpoint: string) {
  const first = "/" + endpoint.replace(/^\//, "").split(/[/?]/)[0];
  for (const key of [...bootstrapCache.keys()]) {
    if (key.startsWith(first)) bootstrapCache.delete(key);
  }
}

export const api = {
  get: <T>(endpoint: string) => fetchAPI<T>(endpoint),
  post: <T>(endpoint: string, data: unknown) => {
    invalidateForWrite(endpoint);
    return fetchAPI<T>(endpoint, { method: "POST", body: JSON.stringify(data) });
  },
  put: <T>(endpoint: string, data: unknown) => {
    invalidateForWrite(endpoint);
    return fetchAPI<T>(endpoint, { method: "PUT", body: JSON.stringify(data) });
  },
  delete: <T>(endpoint: string) => {
    invalidateForWrite(endpoint);
    return fetchAPI<T>(endpoint, { method: "DELETE" });
  },
};

/**
 * Short-lived client cache for bootstrap endpoints that every page fetches on
 * mount (auth/me, settings, billing, onboarding, outlets…). Collapses
 * duplicate in-flight requests and serves a fresh-enough value within the TTL
 * so navigating between pages doesn't re-hit the API. Always call
 * `invalidateCache(path)` after a write that changes the resource.
 */
const BOOTSTRAP_TTL_MS = 15_000;
const bootstrapCache = new Map<string, { at: number; promise: Promise<unknown> }>();

export function cachedGet<T>(endpoint: string, ttlMs = BOOTSTRAP_TTL_MS): Promise<T> {
  const hit = bootstrapCache.get(endpoint);
  if (hit && Date.now() - hit.at < ttlMs) return hit.promise as Promise<T>;
  const promise = api
    .get<T>(endpoint)
    .catch((err) => {
      bootstrapCache.delete(endpoint);
      throw err;
    });
  bootstrapCache.set(endpoint, { at: Date.now(), promise });
  return promise;
}

/** Drop one endpoint from the bootstrap cache (or everything if no path given). */
export function invalidateCache(endpoint?: string) {
  if (endpoint) bootstrapCache.delete(endpoint);
  else bootstrapCache.clear();
}

/** Seed the bootstrap cache with a value you already fetched (e.g. from the sync engine). */
export function primeCache<T>(endpoint: string, value: T) {
  bootstrapCache.set(endpoint, { at: Date.now(), promise: Promise.resolve(value) });
}
