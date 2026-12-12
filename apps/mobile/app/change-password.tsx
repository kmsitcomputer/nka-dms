import { useState } from "react";
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { ApiError, apiFetch } from "../src/api";
import { useSession } from "../src/session/SessionContext";
import { useMobileTheme } from "../src/theme/ThemeContext";
import { resolveMobileStyle } from "../src/theme/resolveMobileStyle";
import { ThemedActivityIndicator } from "../src/ui/ThemedActivityIndicator";

export default function ChangePasswordScreen() {
  const router = useRouter();
  const { refresh } = useSession();
  const { dark } = useMobileTheme();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const bg = dark ? "#071811" : "#ecfdf5";
  const card = dark ? "#0f241c" : "#ffffff";
  const ink = dark ? "#f1f5f9" : "#064e3b";
  const muted = dark ? "#a7b9b0" : "#52665c";

  async function submit() {
    setError("");
    if (newPassword.length < 8) return setError("Password baru minimal 8 karakter.");
    if (newPassword !== confirmation) return setError("Konfirmasi password baru belum sama.");
    setSaving(true);
    try {
      await apiFetch("/api/v1/auth/password/change", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const session = await refresh();
      if (session !== "authenticated") throw new Error("Password berubah, tetapi sesi belum dapat dimuat. Silakan masuk kembali.");
      Alert.alert("Password diperbarui", "Password sementara telah diganti. Anda dapat melanjutkan ke dashboard.");
      router.replace("/(tabs)/home");
    } catch (cause) {
      const message = cause instanceof ApiError && cause.status === 403
        ? "Password saat ini tidak sesuai atau akun masih memerlukan perubahan password."
        : cause instanceof Error ? cause.message : "Password belum berhasil diperbarui.";
      setError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={[resolveMobileStyle(styles.page), { backgroundColor: bg }]} keyboardShouldPersistTaps="handled">
      <View style={[resolveMobileStyle(styles.card), { backgroundColor: card, borderColor: dark ? "#16624b" : "#a7f3d0" }]}>
        <Image source={require("../assets/NKA-Logo-Resmi.png")} style={resolveMobileStyle(styles.logo)} resizeMode="contain" accessibilityLabel="Niaga Kita Abadi" />
        <Text style={[resolveMobileStyle(styles.kicker), { color: dark ? "#fbbf24" : "#a16207" }]}>KEAMANAN AKUN</Text>
        <Text style={[resolveMobileStyle(styles.title), { color: ink }]}>Buat password baru</Text>
        <Text style={[resolveMobileStyle(styles.description), { color: muted }]}>Password sementara harus diganti sebelum Anda membuka dashboard Niaga Kita.</Text>
        <TextInput accessibilityLabel="Password saat ini" placeholder="Password saat ini" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry autoComplete="current-password" placeholderTextColor={muted} style={[resolveMobileStyle(styles.input), { color: ink, backgroundColor: dark ? "#071811" : "#f8fffb", borderColor: dark ? "#36564a" : "#cbded3" }]} />
        <TextInput accessibilityLabel="Password baru" placeholder="Password baru (min. 8 karakter)" value={newPassword} onChangeText={setNewPassword} secureTextEntry autoComplete="new-password" placeholderTextColor={muted} style={[resolveMobileStyle(styles.input), { color: ink, backgroundColor: dark ? "#071811" : "#f8fffb", borderColor: dark ? "#36564a" : "#cbded3" }]} />
        <TextInput accessibilityLabel="Ulangi password baru" placeholder="Ulangi password baru" value={confirmation} onChangeText={setConfirmation} secureTextEntry autoComplete="new-password" placeholderTextColor={muted} style={[resolveMobileStyle(styles.input), { color: ink, backgroundColor: dark ? "#071811" : "#f8fffb", borderColor: dark ? "#36564a" : "#cbded3" }]} />
        {error ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.error)}>{error}</Text> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Simpan password baru" disabled={saving || !currentPassword || !newPassword || !confirmation} onPress={() => void submit()} style={[resolveMobileStyle(styles.button), (saving || !currentPassword || !newPassword || !confirmation) && resolveMobileStyle(styles.disabled)]}>
          {saving ? <ThemedActivityIndicator color="#fff" /> : null}
          <Text style={resolveMobileStyle(styles.buttonText)}>{saving ? "Menyimpan…" : "Simpan password baru"}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: "center", padding: 18 },
  card: { width: "100%", maxWidth: 480, alignSelf: "center", borderRadius: 24, borderWidth: 1, padding: 22, gap: 14, shadowColor: "#064e3b", shadowOpacity: 0.12, shadowRadius: 22, elevation: 5 },
  logo: { width: "100%", height: 100, alignSelf: "center" },
  kicker: { fontSize: 11, fontWeight: "900", letterSpacing: 1.4 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: "900" },
  description: { fontSize: 14, lineHeight: 21 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 12, fontSize: 14 },
  error: { color: "#b42318", backgroundColor: "#fef2f2", padding: 10, borderRadius: 10, fontSize: 13 },
  button: { backgroundColor: "#08784f", borderRadius: 13, minHeight: 48, padding: 12, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 },
  disabled: { opacity: 0.5 },
  buttonText: { color: "#fff", fontSize: 14, fontWeight: "800" },
});
