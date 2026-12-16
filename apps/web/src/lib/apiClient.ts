import { clearSession, getToken } from "@/lib/auth";
import { resolveApiErrorFields } from "@propninja/types/api";

let cachedApiUrl: string | undefined;
let refreshPromise: Promise<boolean> | null = null;

/** Strip trailing slashes and a mistaken `/api` suffix from the API base URL. */
export function normalizeApiBaseUrl(url: string): string {
  let base = url.trim().replace(/\/+$/, "");
  if (base.endsWith("/api")) {
    base = base.slice(0, -4);
  }
  return base;
}

function resolveApiUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL;

  if (process.env.NODE_ENV === "production") {
    if (!configured || configured.includes("localhost")) {
      throw new Error(
        "NEXT_PUBLIC_API_URL must be set to a non-localhost URL in production. Configure it in Vercel before building.",
      );
    }
    return normalizeApiBaseUrl(configured);
  }

  return configured ? normalizeApiBaseUrl(configured) : "http://localhost:3001";
}

function getApiUrl(): string {
  if (!cachedApiUrl) {
    cachedApiUrl = resolveApiUrl();
  }
  return cachedApiUrl;
}

/** Browser requests use the same-origin rewrite so the session cookie stays first-party. */
export function buildApiRequestUrl(path: string): string {
  const sameOrigin =
    process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_API_SAME_ORIGIN === "1";
  if (sameOrigin && typeof window !== "undefined") {
    return `/backend${path}`;
  }
  return `${getApiUrl()}${path}`;
}

export type ApiSuccess<T> = { ok: true; data: T };
export type ApiError = {
  ok: false;
  error: { code: string; message: string; details?: unknown };
};

export class ApiRequestError extends Error {
  constructor(
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

function throwApiFailure(json: unknown, response: Response): never {
  const error = resolveApiErrorFields(json, response);
  throw new ApiRequestError(error.code, error.message, error.details);
}

async function tryRefreshSession(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const response = await fetch(buildApiRequestUrl("/api/auth/refresh"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        cache: "no-store",
      });
      if (!response.ok) return false;
      const json = (await response.json()) as ApiSuccess<unknown> | ApiError;
      return json.ok;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const method = (init?.method ?? "GET").toUpperCase();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (MUTATING_METHODS.has(method)) {
    headers["X-Requested-With"] = "XMLHttpRequest";
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  async function executeRequest(): Promise<Response> {
    return fetch(buildApiRequestUrl(path), {
      credentials: "include",
      ...init,
      headers,
    });
  }

  let response: Response;
  try {
    response = await executeRequest();
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw new ApiRequestError(
      "NETWORK_ERROR",
      "Unable to reach the server. Check your connection and API URL.",
    );
  }

  if (
    response.status === 401 &&
    path !== "/api/auth/login" &&
    path !== "/api/auth/refresh" &&
    path !== "/api/auth/logout"
  ) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      try {
        response = await executeRequest();
      } catch (err) {
        if (isAbortError(err)) throw err;
        throw new ApiRequestError(
          "NETWORK_ERROR",
          "Unable to reach the server. Check your connection and API URL.",
        );
      }
    }
  }

  const raw = await response.text();
  let json: ApiSuccess<T> | ApiError;
  try {
    json = raw
      ? (JSON.parse(raw) as ApiSuccess<T> | ApiError)
      : {
          ok: false,
          error: { code: "HTTP_ERROR", message: response.statusText || "Request failed" },
        };
  } catch {
    throw new ApiRequestError(
      "PARSE_ERROR",
      response.ok ? "Invalid server response" : `Request failed (${response.status})`,
    );
  }

  if (!response.ok || !json.ok) {
    throwApiFailure(json, response);
  }

  return json.data;
}

const inflightGets = new Map<string, Promise<unknown>>();

export function apiGet<T>(path: string, init?: { signal?: AbortSignal }) {
  if (init?.signal) {
    return apiFetch<T>(path, { method: "GET", cache: "no-store", signal: init.signal });
  }
  const existing = inflightGets.get(path);
  if (existing) return existing as Promise<T>;
  const flight = apiFetch<T>(path, { method: "GET", cache: "no-store" }).finally(() => {
    inflightGets.delete(path);
  });
  inflightGets.set(path, flight);
  return flight;
}

export async function apiDownload(path: string, filename: string) {
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  async function executeDownload(): Promise<Response> {
    return fetch(buildApiRequestUrl(path), {
      method: "GET",
      credentials: "include",
      headers,
      cache: "no-store",
    });
  }

  let response: Response;
  try {
    response = await executeDownload();
  } catch {
    throw new ApiRequestError(
      "NETWORK_ERROR",
      "Unable to reach the server. Check your connection and API URL.",
    );
  }

  if (response.status === 401) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      try {
        response = await executeDownload();
      } catch {
        throw new ApiRequestError(
          "NETWORK_ERROR",
          "Unable to reach the server. Check your connection and API URL.",
        );
      }
    }
  }

  if (!response.ok) {
    const raw = await response.text();
    try {
      const json = JSON.parse(raw) as unknown;
      throwApiFailure(json, response);
    } catch (error) {
      if (error instanceof ApiRequestError) throw error;
      throw new ApiRequestError("HTTP_ERROR", `Download failed (${response.status})`);
    }
    throw new ApiRequestError("HTTP_ERROR", `Download failed (${response.status})`);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function apiPost<T>(path: string, body: unknown) {
  return apiFetch<T>(path, { method: "POST", body: JSON.stringify(body) });
}

export function apiPatch<T>(path: string, body: unknown) {
  return apiFetch<T>(path, { method: "PATCH", body: JSON.stringify(body) });
}

export function apiPut<T>(path: string, body: unknown) {
  return apiFetch<T>(path, { method: "PUT", body: JSON.stringify(body) });
}

export function apiDelete<T>(path: string, body?: unknown) {
  return apiFetch<T>(path, {
    method: "DELETE",
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function parseApiResponse<T>(response: Response): Promise<T> {
  const raw = await response.text();
  let json: ApiSuccess<T> | ApiError;
  try {
    json = raw
      ? (JSON.parse(raw) as ApiSuccess<T> | ApiError)
      : {
          ok: false,
          error: { code: "HTTP_ERROR", message: response.statusText || "Request failed" },
        };
  } catch {
    throw new ApiRequestError(
      "PARSE_ERROR",
      response.ok ? "Invalid server response" : `Request failed (${response.status})`,
    );
  }

  if (!response.ok || !json.ok) {
    throwApiFailure(json, response);
  }

  return json.data;
}

/** Multipart upload — uses same-origin `/backend` proxy and session cookies in production. */
export async function apiUpload<T>(path: string, formData: FormData): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "X-Requested-With": "XMLHttpRequest",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  async function executeUpload(): Promise<Response> {
    return fetch(buildApiRequestUrl(path), {
      method: "POST",
      credentials: "include",
      body: formData,
      headers,
    });
  }

  let response: Response;
  try {
    response = await executeUpload();
  } catch {
    throw new ApiRequestError(
      "NETWORK_ERROR",
      "Unable to reach the server. Check your connection and API URL.",
    );
  }

  if (response.status === 401 && path !== "/api/auth/login" && path !== "/api/auth/refresh") {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      try {
        response = await executeUpload();
      } catch {
        throw new ApiRequestError(
          "NETWORK_ERROR",
          "Unable to reach the server. Check your connection and API URL.",
        );
      }
    }
  }

  return parseApiResponse<T>(response);
}
