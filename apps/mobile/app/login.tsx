import { ThemedActivityIndicator } from "../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../src/theme/resolveMobileStyle";
import { useState } from "react";
import { useRouter } from "expo-router";
import { Alert, Image, Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import { API_BASE } from "../src/api";
import { registerOfflineSyncTask } from "../src/offline/backgroundSyncTask";
import { synchronizeOfflineData } from "../src/offline/sync";
import { useSession } from "../src/session/SessionContext";
import { useMobileTheme } from "../src/theme/ThemeContext";
import { offerBiometricUnlockSetup } from "../src/native/biometric";

export default function LoginScreen() {
  const { refresh } = useSession();
  const { dark } = useMobileTheme();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const router = useRouter();

  async function submit() {
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Login gagal");
      await SecureStore.setItemAsync("nka_token", body.data.accessToken);
      const session = await refresh();
      if (session === "password-change-required") {
        router.replace("/change-password");
        return;
      }
      if (session !== "authenticated") throw new Error("Sesi masuk tidak dapat diverifikasi.");
      await offerBiometricUnlockSetup();
      void registerOfflineSyncTask().catch(() => undefined);
      void synchronizeOfflineData().catch(() => undefined);
      router.replace("/(tabs)/home");
    } catch (e) {
      Alert.alert("Error", e instanceof Error ? e.message : "Login gagal");
    } finally {
      setSubmitting(false);
    }
  }

  const bg = dark ? "#0f172a" : "#ecfdf5";
  const card = dark ? "rgba(15,23,42,0.92)" : "rgba(255,255,255,0.88)";
  return (
    <View style={[resolveMobileStyle(styles.box), { backgroundColor: bg }]}>
      <View style={[resolveMobileStyle(styles.card), { backgroundColor: card, borderColor: dark ? "#047857" : "#a7f3d0" }]}>
        <Image source={require("../assets/NKA-Logo-Resmi.png")} style={resolveMobileStyle(styles.logo)} resizeMode="contain" accessibilityLabel="Niaga Kita Abadi" />
        <TextInput
          placeholder="Username / Email / HP"
          accessibilityLabel="Username atau email"
          testID="login-username"
          placeholderTextColor={dark ? "#94a3b8" : "#64748b"}
          value={username}
          onChangeText={setUsername}
          style={[resolveMobileStyle(styles.input), dark && resolveMobileStyle(styles.inputDark)]}
          inputMode="email"
          autoCapitalize="none"
          autoComplete="username"
        />
        <View style={resolveMobileStyle(styles.passwordRow)}>
          <TextInput
            placeholder="Password"
            accessibilityLabel="Password"
            testID="login-password"
            placeholderTextColor={dark ? "#94a3b8" : "#64748b"}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            style={[resolveMobileStyle(styles.input), resolveMobileStyle(styles.passwordInput), dark && resolveMobileStyle(styles.inputDark)]}
          />
          <Pressable
            onPress={() => setShowPassword((v) => !v)}
            style={resolveMobileStyle(styles.eye)}
            accessibilityLabel={showPassword ? "Sembunyikan password" : "Tampilkan password"}
          >
            <Ionicons name={showPassword ? "eye-off" : "eye"} size={22} color="#047857" />
          </Pressable>
        </View>
        <Pressable
          onPress={() => void submit()}
          accessibilityRole="button"
          accessibilityLabel="Masuk"
          testID="login-submit"
          disabled={submitting || !username.trim() || !password}
          style={[resolveMobileStyle(styles.button), (submitting || !username.trim() || !password) && resolveMobileStyle(styles.buttonDisabled)]}
        >
          {submitting ? <ThemedActivityIndicator color="#fff" /> : null}
          <Text style={resolveMobileStyle(styles.buttonText)}>{submitting ? "Memeriksa…" : "Masuk"}</Text>
        </Pressable>
        <Pressable onPress={() => router.push("/forgot-password")} accessibilityRole="link" style={resolveMobileStyle(styles.forgot)}>
          <Text style={[resolveMobileStyle(styles.forgotText), { color: dark ? "#fbbf24" : "#92400e" }]}>Lupa password?</Text>
        </Pressable>
        <Text style={[resolveMobileStyle(styles.hint), { color: dark ? "#94a3b8" : "#64748b" }]}>Login universal — role ditentukan setelah autentikasi.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, padding: 20, justifyContent: "center" },
  card: { borderRadius: 24, padding: 24, borderWidth: 1, gap: 12 },
  logo: { width: "100%", height: 120, alignSelf: "center", marginBottom: 8 },
  input: { borderWidth: 1, borderColor: "#94a3b8", borderRadius: 12, padding: 12, backgroundColor: "#fff" },
  inputDark: { backgroundColor: "#020617", borderColor: "#334155", color: "#f8fafc" },
  passwordRow: { position: "relative" },
  passwordInput: { paddingRight: 44 },
  eye: { position: "absolute", right: 10, top: 12, padding: 4 },
  button: { backgroundColor: "#047857", borderRadius: 12, paddingVertical: 14, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  forgot: { alignSelf: "center", paddingVertical: 4 },
  forgotText: { fontWeight: "600", fontSize: 13 },
  hint: { fontSize: 11, textAlign: "center", marginTop: 4 },
});
