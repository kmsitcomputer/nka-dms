import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View, Pressable } from "react-native";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch } from "../../src/api";
import { useSession } from "../../src/session/SessionContext";
import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useMobileTheme } from "../../src/theme/ThemeContext";
import { ThemedActivityIndicator } from "../../src/ui/ThemedActivityIndicator";

type Profile = { fullName: string; email: string | null; phone: string | null };
const emptyProfile: Profile = { fullName: "", email: "", phone: "" };

export default function AccountScreen() {
  const { dark } = useMobileTheme();
  const { user, refresh } = useSession();
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setProfile(await apiFetch<Profile>("/api/v1/auth/profile")); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Profil gagal dimuat."); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function saveProfile() {
    setSaving(true); setError(""); setMessage("");
    try {
      const updated = await apiFetch<Profile>("/api/v1/auth/profile", { method: "PATCH", body: JSON.stringify(profile) });
      setProfile(updated); await refresh(); setMessage("Profil berhasil diperbarui.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Profil gagal disimpan."); }
    finally { setSaving(false); }
  }

  async function changePassword() {
    setError(""); setMessage("");
    if (newPassword.length < 8) { setError("Password baru minimal 8 karakter."); return; }
    if (newPassword !== confirmation) { setError("Konfirmasi password baru belum sama."); return; }
    setSaving(true);
    try {
      await apiFetch("/api/v1/auth/password/change", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) });
      setCurrentPassword(""); setNewPassword(""); setConfirmation(""); setMessage("Password berhasil diubah.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Password gagal diubah."); }
    finally { setSaving(false); }
  }

  const input = [resolveMobileStyle(styles.input), dark && resolveMobileStyle(styles.inputDark)];
  const text = { color: dark ? "#f0fdf4" : "#12352a" };
  return <ScrollView contentContainerStyle={[resolveMobileStyle(styles.page), { backgroundColor: dark ? "#071811" : "#ecfdf5" }]} keyboardShouldPersistTaps="handled">
    <View style={resolveMobileStyle(styles.hero)}><Text style={resolveMobileStyle(styles.kicker)}>PENGATURAN AKUN</Text><Text style={resolveMobileStyle(styles.heroTitle)}>Profil & keamanan</Text><Text style={resolveMobileStyle(styles.heroCopy)}>{user?.username} · {user?.roleCode.replace(/_/g, " ")}{user?.branchCode ? ` · ${user.branchCode}` : ""}</Text></View>
    {message ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.success)}>{message}</Text> : null}
    {error ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.error)}>{error}</Text> : null}
    <View style={[resolveMobileStyle(styles.card), dark && resolveMobileStyle(styles.cardDark)]}>
      <View style={resolveMobileStyle(styles.cardHeading)}><View style={resolveMobileStyle(styles.icon)}><Ionicons name="person-outline" size={19} color="#fbbf24"/></View><View style={resolveMobileStyle(styles.headingCopy)}><Text style={[resolveMobileStyle(styles.title), text]}>Informasi profil</Text><Text style={resolveMobileStyle(styles.hint)}>Username dan role dikelola administrator.</Text></View></View>
      {loading ? <ThemedActivityIndicator color="#08784f"/> : <>
        <Text style={[resolveMobileStyle(styles.label), dark && resolveMobileStyle(styles.labelDark)]}>Nama lengkap</Text><TextInput accessibilityLabel="Nama lengkap" value={profile.fullName} onChangeText={(fullName) => setProfile({ ...profile, fullName })} maxLength={120} style={input} placeholderTextColor={dark ? "#9fb4a7" : "#80968a"}/>
        <Text style={[resolveMobileStyle(styles.label), dark && resolveMobileStyle(styles.labelDark)]}>Email</Text><TextInput accessibilityLabel="Email" keyboardType="email-address" autoCapitalize="none" value={profile.email ?? ""} onChangeText={(email) => setProfile({ ...profile, email })} maxLength={254} style={input} placeholder="nama@perusahaan.com" placeholderTextColor={dark ? "#9fb4a7" : "#80968a"}/>
        <Text style={[resolveMobileStyle(styles.label), dark && resolveMobileStyle(styles.labelDark)]}>Nomor telepon</Text><TextInput accessibilityLabel="Nomor telepon" keyboardType="phone-pad" value={profile.phone ?? ""} onChangeText={(phone) => setProfile({ ...profile, phone })} maxLength={32} style={input} placeholder="08…" placeholderTextColor={dark ? "#9fb4a7" : "#80968a"}/>
        <Pressable accessibilityRole="button" disabled={saving} onPress={() => void saveProfile()} style={[resolveMobileStyle(styles.primary), saving && { opacity: 0.6 }]}><Ionicons name="save-outline" size={18} color="#fff"/><Text style={resolveMobileStyle(styles.primaryText)}>{saving ? "Menyimpan…" : "Simpan profil"}</Text></Pressable>
      </>}
    </View>
    <View style={[resolveMobileStyle(styles.card), dark && resolveMobileStyle(styles.cardDark)]}>
      <View style={resolveMobileStyle(styles.cardHeading)}><View style={[resolveMobileStyle(styles.icon), { backgroundColor: dark ? "#4a3611" : "#fef3c7" }]}><Ionicons name="lock-closed-outline" size={19} color="#a56a05"/></View><View style={resolveMobileStyle(styles.headingCopy)}><Text style={[resolveMobileStyle(styles.title), text]}>Ubah password</Text><Text style={resolveMobileStyle(styles.hint)}>Gunakan minimal 8 karakter.</Text></View></View>
      <Text style={[resolveMobileStyle(styles.label), dark && resolveMobileStyle(styles.labelDark)]}>Password saat ini</Text><TextInput accessibilityLabel="Password saat ini" secureTextEntry autoComplete="current-password" value={currentPassword} onChangeText={setCurrentPassword} style={input}/>
      <Text style={[resolveMobileStyle(styles.label), dark && resolveMobileStyle(styles.labelDark)]}>Password baru</Text><TextInput accessibilityLabel="Password baru" secureTextEntry autoComplete="new-password" value={newPassword} onChangeText={setNewPassword} style={input}/>
      <Text style={[resolveMobileStyle(styles.label), dark && resolveMobileStyle(styles.labelDark)]}>Ulangi password baru</Text><TextInput accessibilityLabel="Ulangi password baru" secureTextEntry autoComplete="new-password" value={confirmation} onChangeText={setConfirmation} style={input}/>
      <Pressable accessibilityRole="button" disabled={saving} onPress={() => void changePassword()} style={[resolveMobileStyle(styles.secondary), saving && { opacity: 0.6 }]}><Ionicons name="key-outline" size={18} color={dark ? "#fbbf24" : "#8a5a00"}/><Text style={resolveMobileStyle(styles.secondaryText)}>{saving ? "Menyimpan…" : "Simpan password baru"}</Text></Pressable>
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { padding: 15, paddingBottom: 30, gap: 13 },
  hero: { backgroundColor: "#075b40", borderRadius: 20, padding: 18, gap: 5, borderBottomWidth: 3, borderBottomColor: "#d7a92e" },
  kicker: { color: "#edc65d", fontSize: 10, fontWeight: "900", letterSpacing: 1.1 },
  heroTitle: { color: "#fff", fontSize: 22, fontWeight: "900" },
  heroCopy: { color: "#d4e8dc", fontSize: 12, lineHeight: 18 },
  card: { backgroundColor: "#fff", borderRadius: 18, padding: 15, gap: 9, borderWidth: 1, borderColor: "#c9ddd1", elevation: 2 },
  cardDark: { backgroundColor: "#10231a", borderColor: "#28503c" },
  cardHeading: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 3 },
  headingCopy: { flex: 1, gap: 2 },
  icon: { width: 40, height: 40, borderRadius: 13, backgroundColor: "#075b40", alignItems: "center", justifyContent: "center" },
  title: { color: "#12352a", fontSize: 16, fontWeight: "900" },
  hint: { color: "#587368", fontSize: 11 },
  label: { color: "#31584a", fontSize: 12, fontWeight: "700", marginTop: 2 },
  labelDark: { color: "#c5d8ce" },
  input: { borderWidth: 1, borderColor: "#d5e4db", borderRadius: 11, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#fbfdfb", color: "#173b2c" },
  inputDark: { borderColor: "#355a46", backgroundColor: "#0a1711", color: "#f0fdf4" },
  primary: { marginTop: 6, backgroundColor: "#08784f", paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  primaryText: { color: "#fff", fontWeight: "800" },
  secondary: { marginTop: 6, backgroundColor: "#fef3c7", paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  secondaryText: { color: "#704b06", fontWeight: "800" },
  success: { backgroundColor: "#dcfce7", color: "#166534", padding: 11, borderRadius: 11, fontSize: 12, fontWeight: "700" },
  error: { backgroundColor: "#fee2e2", color: "#991b1b", padding: 11, borderRadius: 11, fontSize: 12 },
});
