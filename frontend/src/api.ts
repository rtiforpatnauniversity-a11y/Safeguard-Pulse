import { uploadForm, type LocalFile } from "@/src/utils/upload";

export const API_URL = (process.env.EXPO_PUBLIC_BACKEND_URL ?? "").replace(/\/$/, "");

type Options = { method?: string; body?: unknown; token?: string | null; retries?: number };

/** JSON API call with retry for weak internet (network errors only, not HTTP errors). */
export async function api<T>(path: string, { method = "GET", body, token, retries = 2 }: Options = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(`${API_URL}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        const detail = typeof data.detail === "string" ? data.detail : Array.isArray(data.detail) ? data.detail.map((d: { msg?: string }) => d.msg).join(", ") : `Request failed (${response.status})`;
        const error = new Error(detail) as Error & { status?: number };
        error.status = response.status;
        throw error;
      }
      return (await response.json()) as T;
    } catch (error) {
      if ((error as { status?: number }).status) throw error;
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
    }
  }
  throw new Error(lastError instanceof Error && lastError.message ? "No internet connection. Retrying failed." : "Network error");
}

export async function upload<T>(path: string, file: LocalFile, { token, fields }: { token?: string | null; fields?: Record<string, string> } = {}): Promise<T> {
  const response = await uploadForm(`${API_URL}/api${path}`, { files: { file }, fields, headers: token ? { Authorization: `Bearer ${token}` } : undefined });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || "Upload failed");
  return data as T;
}

export const fileUrl = (path: string, token: string) => `${API_URL}/api/admin/files/${path}?token=${encodeURIComponent(token)}`;
