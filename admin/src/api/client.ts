/**
 * Typed API client (openapi-fetch over the generated schema). Every call goes through
 * `unwrap`, which turns problem+json errors into `ApiError`s for React Query.
 */
import createClient, { type Middleware } from "openapi-fetch";
import { readSession, writeSession } from "@/auth/token";
import { ApiError, toProblem } from "./errors";
import type { paths } from "./schema";

export const API_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

const auth: Middleware = {
  onRequest({ request }) {
    const session = readSession();
    if (session) request.headers.set("Authorization", `Bearer ${session.token}`);
    return request;
  },
  onResponse({ request, response }) {
    // Expired or revoked token: drop the session so the app returns to the login page.
    if (response.status === 401 && !request.url.endsWith("/auth/login")) writeSession(null);
    return response;
  },
};

export const api = createClient<paths>({ baseUrl: API_URL });
api.use(auth);

interface FetchResult<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/** Resolve to the response data or throw an `ApiError`. */
export async function unwrap<T>(call: Promise<FetchResult<T>>): Promise<T> {
  let result: FetchResult<T>;
  try {
    result = await call;
  } catch (err) {
    throw new ApiError({ status: 0, title: "Network error", detail: `The API is unreachable (${String(err)})` });
  }
  if (result.error !== undefined || !result.response.ok) {
    throw new ApiError(toProblem(result.response.status, result.error));
  }
  return result.data as T;
}

/** Multipart uploads (images, theme assets) bypass openapi-fetch's JSON body handling. */
export async function upload<T>(path: string, form: FormData): Promise<T> {
  const session = readSession();
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: "POST",
      body: form,
      headers: session ? { Authorization: `Bearer ${session.token}` } : {},
    });
  } catch (err) {
    throw new ApiError({ status: 0, title: "Network error", detail: String(err) });
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.status === 401) writeSession(null);
  if (!response.ok) throw new ApiError(toProblem(response.status, body));
  return body as T;
}
