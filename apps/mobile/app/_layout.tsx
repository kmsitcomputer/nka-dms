import "../src/offline/backgroundSyncTask";
import { Stack, useRouter } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "react-native";
import * as SecureStore from "expo-secure-store";
import { synchronizeOfflineData } from "../src/offline/sync";
import { registerOfflineSyncTask } from "../src/offline/backgroundSyncTask";
import { SessionProvider, useSession } from "../src/session/SessionContext";
import { ThemeProvider, useMobileTheme } from "../src/theme/ThemeContext";
import { authenticateBiometricUnlock, isBiometricUnlockEnabled } from "../src/native/biometric";
import { clearCachedCurrentUser } from "../src/api";

const queryClient = new QueryClient();

function AppNavigation() {
  const { dark } = useMobileTheme();
  const { loading: sessionLoading, mustChangePassword } = useSession();
  const router = useRouter();
  const [biometricGate, setBiometricGate] = useState<"checking" | "ready" | "locked">("checking");
  const [unlocking, setUnlocking] = useState(false);
  const [unlockMessage, setUnlockMessage] = useState("");
  useEffect(() => {
    let active = true;
    void (async () => {
      if (sessionLoading) return;
      if (mustChangePassword) {
        if (active) setBiometricGate("ready");
        return;
      }
      try {
        const token = await SecureStore.getItemAsync("nka_token");
        const enabled = token ? await isBiometricUnlockEnabled() : false;
        if (enabled) {
          try {
            await authenticateBiometricUnlock();
          } catch {
            if (active) setBiometricGate("locked");
            return;
          }
        }
        if (active) setBiometricGate("ready");
      } catch {
        if (active) setBiometricGate("ready");
      }
    })();
    return () => { active = false; };
  }, [sessionLoading, mustChangePassword]);
  const unlock = async () => {
    if (unlocking) return;
    setUnlocking(true);
    setUnlockMessage("");
    try {
      await authenticateBiometricUnlock();
      setBiometricGate("ready");
    } catch (error) {
      setUnlockMessage(error instanceof Error ? error.message : "Autentikasi biometrik belum berhasil.");
    } finally {
      setUnlocking(false);
    }
  };
  const usePassword = async () => {
    await SecureStore.deleteItemAsync("nka_token");
    await clearCachedCurrentUser();
    setBiometricGate("ready");
    router.replace("/login");
  };
  useEffect(() => {
    if (biometricGate !== "ready" || sessionLoading || mustChangePassword) return;
    const syncIfAuthenticated = () => {
      void SecureStore.getItemAsync("nka_token").then((token) => {
        if (token) {
          void registerOfflineSyncTask().catch(() => undefined);
          void synchronizeOfflineData().catch(() => undefined);
        }
      }).catch(() => undefined);
    };
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      syncIfAuthenticated();
    });
    if (AppState.currentState === "active") syncIfAuthenticated();
    return () => sub.remove();
  }, [biometricGate, sessionLoading, mustChangePassword]);
  const gateScreen = biometricGate === "checking"
    ? <View style={[styles.gate, dark && styles.gateDark]}><ActivityIndicator color="#08784f"/><Text style={[styles.gateText, dark && styles.gateTextDark]}>Memeriksa sesi aman…</Text></View>
    : biometricGate === "locked"
      ? <View style={[styles.gate, dark && styles.gateDark]}>
      <Text style={[styles.gateTitle, dark && styles.gateTextDark]}>Buka Niaga Kita</Text>
      <Text style={[styles.gateText, dark && styles.gateTextDark]}>Gunakan biometrik perangkat atau masuk kembali dengan password.</Text>
      {unlockMessage ? <Text accessibilityRole="alert" style={styles.gateError}>{unlockMessage}</Text> : null}
      <Pressable disabled={unlocking} onPress={() => void unlock()} style={styles.gatePrimary}><Text style={styles.gatePrimaryText}>{unlocking ? "Memeriksa…" : "Coba biometrik lagi"}</Text></Pressable>
      <Pressable onPress={() => void usePassword()} style={styles.gateSecondary}><Text style={[styles.gateSecondaryText, dark && styles.gateTextDark]}>Masuk dengan password</Text></Pressable>
      </View>
      : null;
  const backgroundColor = dark ? "#071811" : "#ecfdf5";
  const headerBackgroundColor = dark ? "#063c2d" : "#f4fbf7";
  const headerTintColor = dark ? "#fef3c7" : "#047857";
  return <>
    <StatusBar barStyle={dark ? "light-content" : "dark-content"} backgroundColor={backgroundColor} />
    <Stack screenOptions={{ headerStyle: { backgroundColor: headerBackgroundColor }, headerTintColor, contentStyle: { backgroundColor } }}>
      <Stack.Screen name="index" options={{ headerShown: false, animation: "none" }} />
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="forgot-password" options={{ title: "Lupa password", headerBackTitle: "Masuk" }} />
      <Stack.Screen name="change-password" options={{ title: "Buat password baru", headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="remittances" options={{ title: "Setoran & Rekonsiliasi", headerStyle: { backgroundColor: "#064e3b" }, headerTintColor: "#fef3c7" }} />
      <Stack.Screen name="financial" options={{ title: "Kas & Arus Dana", headerStyle: { backgroundColor: "#064e3b" }, headerTintColor: "#fef3c7" }} />
      <Stack.Screen name="system-settings" options={{ title: "Konfigurasi GPS", headerStyle: { backgroundColor: "#064e3b" }, headerTintColor: "#fef3c7" }} />
      <Stack.Screen name="company" options={{ title: "Profil Perusahaan", headerStyle: { backgroundColor: "#064e3b" }, headerTintColor: "#fef3c7" }} />
      <Stack.Screen name="audit-backup" options={{ title: "Audit & Backup", headerStyle: { backgroundColor: "#064e3b" }, headerTintColor: "#fef3c7" }} />
      <Stack.Screen name="distribution" options={{ title: "Distribusi Stok", headerStyle: { backgroundColor: "#064e3b" }, headerTintColor: "#fef3c7" }} />
      <Stack.Screen name="suppliers" options={{ title: "Supplier & Penerimaan", headerStyle: { backgroundColor: "#064e3b" }, headerTintColor: "#fef3c7" }} />
    </Stack>
    {gateScreen ? <View style={styles.gateOverlay}>{gateScreen}</View> : null}
  </>;
}

const styles = StyleSheet.create({
  gate: { flex: 1, justifyContent: "center", alignItems: "stretch", gap: 16, padding: 28, backgroundColor: "#ecfdf5" },
  gateOverlay: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 999 },
  gateDark: { backgroundColor: "#071811" },
  gateTitle: { fontSize: 24, fontWeight: "800", color: "#064e3b", textAlign: "center" },
  gateText: { fontSize: 15, lineHeight: 22, color: "#36594b", textAlign: "center" },
  gateTextDark: { color: "#fef3c7" },
  gateError: { color: "#b42318", textAlign: "center" },
  gatePrimary: { backgroundColor: "#08784f", padding: 14, borderRadius: 12, alignItems: "center" },
  gatePrimaryText: { color: "#fff", fontWeight: "800" },
  gateSecondary: { padding: 12, alignItems: "center" },
  gateSecondaryText: { color: "#08784f", fontWeight: "700" },
});

export default function RootLayout() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <AppNavigation />
        </SessionProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
