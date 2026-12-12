import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { apiFetch } from "./api";

const PUSH_TOKEN_KEY = "nka_push_token_registered";

export async function registerPushTokenIfPossible(getDevicePushToken: () => Promise<string | null>) {
  const token = await getDevicePushToken();
  if (!token) return { ok: false, reason: "no_token" as const };
  const platform = Platform.OS === "ios" ? "apns" : "fcm";
  const prior = await SecureStore.getItemAsync(PUSH_TOKEN_KEY);
  if (prior === token) return { ok: true, reason: "unchanged" as const };
  await apiFetch<void>("/api/v1/notifications/devices", {
    method: "POST",
    body: JSON.stringify({ platform, token }),
  });
  await SecureStore.setItemAsync(PUSH_TOKEN_KEY, token);
  return { ok: true, reason: "registered" as const };
}

export async function unregisterPushToken(getDevicePushToken: () => Promise<string | null>) {
  const token = await getDevicePushToken();
  if (!token) return;
  const platform = Platform.OS === "ios" ? "apns" : "fcm";
  try {
    await apiFetch<void>("/api/v1/notifications/devices", {
      method: "DELETE",
      body: JSON.stringify({ platform, token }),
    });
  } finally {
    await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
  }
}