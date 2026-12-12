import { Platform } from "react-native";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";

function defaultApiBase() {
  if (Platform.OS === "android") return "http://10.0.2.2:19080";
  // Match the iOS Simulator's explicit ATS localhost exception. The numeric
  // loopback literal does not match the `localhost` exception domain.
  return "http://localhost:19080";
}

/** Set `EXPO_PUBLIC_API_URL` (e.g. https://nkadms.kmsit.localhost) saat build release / perangkat fisik. */
const configuredApiBase = Constants.expoConfig?.extra?.apiUrl;
export const API_BASE = process.env.EXPO_PUBLIC_API_URL
  ?? (typeof configuredApiBase === "string" && configuredApiBase.trim() ? configuredApiBase.trim() : undefined)
  ?? defaultApiBase();

export type UserContext = {
  userId: string;
  username: string;
  fullName: string;
  roleCode: "CENTRAL" | "BRANCH_OWNER" | "BRANCH_ADMIN" | "WAREHOUSE" | "SALES" | "SALES_RETAIL" | "PARTNER";
  branchCode: string;
  branchId?: string;
  permissions: Record<string, boolean>;
};

const USER_CONTEXT_KEY = "nka_user_context";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function cacheCurrentUser(user: UserContext) {
  await SecureStore.setItemAsync(USER_CONTEXT_KEY, JSON.stringify(user));
}

export async function getCachedCurrentUser(): Promise<UserContext | null> {
  const raw = await SecureStore.getItemAsync(USER_CONTEXT_KEY);
  if (!raw) return null;
  try {
    const user = JSON.parse(raw) as Partial<UserContext>;
    if (typeof user.userId !== "string" || typeof user.fullName !== "string" ||
      typeof user.roleCode !== "string" || typeof user.branchCode !== "string") return null;
    return user as UserContext;
  } catch {
    return null;
  }
}

export async function clearCachedCurrentUser() {
  await SecureStore.deleteItemAsync(USER_CONTEXT_KEY);
}

export async function getToken() {
  return SecureStore.getItemAsync("nka_token");
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const token = await getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (response.status === 204) return undefined as T;
  const envelope = (await response.json()) as { data?: T; error?: { code?: string; message?: string } };
  if (!response.ok || envelope.error) throw new ApiError(envelope.error?.message ?? `HTTP ${response.status}`, response.status, envelope.error?.code);
  return envelope.data as T;
}

export async function getCurrentUser() {
  return apiFetch<UserContext>("/api/v1/auth/me");
}

export async function logout() {
  try {
    await apiFetch<void>("/api/v1/auth/logout", { method: "POST" });
  } finally {
    await SecureStore.deleteItemAsync("nka_token");
    await clearCachedCurrentUser();
  }
}

export async function registerSyncDevice(forceNew = false, signal?: AbortSignal) {
  const existing = forceNew ? null : await SecureStore.getItemAsync("nka_sync_device_id");
  if (existing) return existing;
  if (forceNew) await SecureStore.deleteItemAsync("nka_sync_device_id");
  const deviceKey = `nka-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const result = await apiFetch<{ deviceId: string }>("/api/v1/sync/devices/register", {
    method: "POST",
    body: JSON.stringify({ deviceKey }),
    signal,
  });
  await SecureStore.setItemAsync("nka_sync_device_id", result.deviceId);
  return result.deviceId;
}

export async function getSyncBootstrap(signal?: AbortSignal) {
	return apiFetch<{ products: Array<Record<string, unknown>>; customers: Array<Record<string, unknown>>; expenseCategories: Array<Record<string, unknown>>; gpsValidationRadius?: { radiusMeters?: number } | null; serverTime: string }>(
    "/api/v1/sync/bootstrap",
    { signal },
  );
}

export async function pushSyncRecord(record: { deviceId: string; entityType: string; payload: object; idempotencyKey: string }, signal?: AbortSignal) {
  return apiFetch<{ status: string }>("/api/v1/sync/push", {
    method: "POST",
    body: JSON.stringify({
      deviceId: record.deviceId,
      entityType: record.entityType,
      payload: record.payload,
      idempotencyKey: record.idempotencyKey,
    }),
    signal,
  });
}

export async function getSyncChanges(since?: string, signal?: AbortSignal) {
  const suffix = since ? `?since=${encodeURIComponent(since)}` : "";
  return apiFetch<{ changes: Array<{ id: string; entityType: string; idempotencyKey: string; payload: object; status: string; createdAt: string; updatedAt: string }>; serverTime: string }>(
    `/api/v1/sync/changes${suffix}`,
    { signal },
  );
}

export async function resolveSyncConflict(conflictId: string, resolution: "accept_server" | "accept_client", reason?: string) {
  return apiFetch<{ status: string; syncStatus?: string; result?: Record<string, unknown> }>(`/api/v1/sync/conflicts/${encodeURIComponent(conflictId)}/resolve`, {
    method: "POST",
    body: JSON.stringify({ resolution, ...(reason ? { reason } : {}) }),
  });
}

/** @deprecated use resolveSyncConflict — conflicts are resolved by conflict id, not outbox id */
export const resolveSyncOutbox = resolveSyncConflict;

export async function getSyncConflicts(signal?: AbortSignal) {
  return apiFetch<Array<{ id: string; outboxId: string | null; entityType: string; clientPayload: Record<string, unknown>; serverPayload: Record<string, unknown>; status: string }>>(
    "/api/v1/sync/conflicts",
    { signal },
  );
}

export async function uploadImageFromUri(uri: string, mime = "image/jpeg", fileName?: string, signal?: AbortSignal): Promise<{ id: string }> {
  const token = await getToken();
  const form = new FormData();
  const extension = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  form.append("file", { uri, name: fileName ?? `warung-${Date.now()}.${extension}`, type: mime } as unknown as Blob);
  const headers = new Headers({ Accept: "application/json" });
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${API_BASE}/api/v1/files/upload`, { method: "POST", headers, body: form, signal });
  const envelope = (await response.json()) as { data?: { id: string }; error?: { message?: string } };
  if (!response.ok || envelope.error) throw new Error(envelope.error?.message ?? `HTTP ${response.status}`);
  return { id: envelope.data!.id };
}

export async function uploadProductPhotoFromUri(productId: string, uri: string, mime = "image/jpeg"): Promise<{ id: string; fileId: string }> {
  const token = await getToken();
  const form = new FormData();
  const extension = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  form.append("file", { uri, name: `produk-${Date.now()}.${extension}`, type: mime } as unknown as Blob);
  const headers = new Headers({ Accept: "application/json" });
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${API_BASE}/api/v1/products/${productId}/photos`, { method: "POST", headers, body: form });
  const envelope = (await response.json().catch(() => ({}))) as { data?: { id: string; fileId: string }; error?: { message?: string } };
  if (!response.ok || envelope.error || !envelope.data) throw new Error(envelope.error?.message ?? `Unggah foto gagal (HTTP ${response.status}). Periksa koneksi dan izin produk, lalu coba lagi.`);
  return envelope.data!;
}

export async function createCustomer(payload: {
  name: string;
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  photoFileId: string;
}) {
  return apiFetch<{ id: string }>("/api/v1/customers", { method: "POST", body: JSON.stringify(payload) });
}
