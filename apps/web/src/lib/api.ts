import type { ApiEnvelope, AuthContext } from "@nka/shared-types";

export const API_BASE = import.meta.env.VITE_API_URL ?? "";

export function getToken(): string | null {
  return localStorage.getItem("nka_token");
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "ApiError";
  }
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem("nka_token", token);
  else localStorage.removeItem("nka_token");
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  // Successful no-content operations (for example session revocation) must not
  // be parsed as JSON. The mobile API client already handles this contract.
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!res.ok || !body || body.error) {
    const contentType = res.headers.get("content-type") ?? "";
    const fallback = contentType.includes("text/html")
      ? `Server mengembalikan halaman HTML (HTTP ${res.status}). Periksa koneksi API atau muat ulang halaman.`
      : `Respons server tidak valid (HTTP ${res.status}). Coba muat ulang halaman.`;
    throw new ApiError(body?.error?.message ?? fallback, res.status, body?.error?.code);
  }
  return body.data as T;
}

export async function login(username: string, password: string) {
  const data = await apiFetch<{ accessToken: string }>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  setToken(data.accessToken);
}

export async function fetchMe(): Promise<AuthContext> {
  return apiFetch<AuthContext>("/api/v1/auth/me");
}

export async function uploadImage(file: File): Promise<{ id: string }> {
  const form = new FormData();
  form.append("file", file);
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${API_BASE}/api/v1/files/upload`, { method: "POST", headers, body: form });
  const body = (await res.json()) as ApiEnvelope<{ id: string }>;
  if (!res.ok || body.error) throw new Error(body.error?.message ?? `HTTP ${res.status}`);
  return body.data as { id: string };
}

export async function uploadProductPhoto(productId: string, file: File): Promise<{ id: string; fileId: string }> {
  const form = new FormData();
  form.append("file", file);
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${API_BASE}/api/v1/products/${productId}/photos`, { method: "POST", headers, body: form });
  const body = (await res.json().catch(() => null)) as ApiEnvelope<{ id: string; fileId: string }> | null;
  if (!res.ok || body?.error || !body?.data) {
    const limitMessage = res.status === 413 ? "Ukuran foto melebihi batas unggah 10 MB." : null;
    throw new Error(body?.error?.message ?? limitMessage ?? `Foto tidak dapat diunggah (HTTP ${res.status}). Coba lagi setelah memeriksa koneksi.`);
  }
  return body.data as { id: string; fileId: string };
}

export type AuthRoleContext = {
  roleCode: AuthContext["roleCode"];
  roleName: string;
  branchId: string | null;
  branchCode: string;
  branchName: string;
  isPrimary: boolean;
};

export async function fetchRoleContexts() {
  return apiFetch<AuthRoleContext[]>("/api/v1/auth/contexts");
}

export async function setRoleContext(context: AuthRoleContext) {
  await apiFetch("/api/v1/auth/context", {
    method: "POST",
    body: JSON.stringify({ roleCode: context.roleCode, branchId: context.branchId }),
  });
}

export async function logout() {
  try {
    await apiFetch<void>("/api/v1/auth/logout", { method: "POST" });
  } finally {
    setToken(null);
  }
}
