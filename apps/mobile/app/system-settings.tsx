import { ThemedActivityIndicator } from "../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../src/theme/resolveMobileStyle";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch } from "../src/api";
import { useSession } from "../src/session/SessionContext";
import { useMobileTheme } from "../src/theme/ThemeContext";

type Settings = { gps_validation_radius?: { radiusMeters?: number } };

export default function SystemSettingsScreen() {
  useMobileTheme();
  const { user } = useSession();
  const [radius, setRadius] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const settings = await apiFetch<Settings>("/api/v1/system/settings");
      const value = settings.gps_validation_radius?.radiusMeters;
      setRadius(typeof value === "number" && value > 0 ? String(value) : "");
    } catch (e) { setError(e instanceof Error ? e.message : "Konfigurasi tidak dapat dimuat."); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  useEffect(() => { setMessage(""); }, [radius]);
  async function save() {
    const value = Number(radius);
    if (!Number.isFinite(value) || value <= 0) { setError("Radius harus lebih besar dari 0 meter."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const result = await apiFetch<{ radiusMeters: number }>("/api/v1/system/settings/gps-validation-radius", { method: "PUT", body: JSON.stringify({ radiusMeters: value }) });
      setMessage(`Radius validasi GPS tersimpan: ${result.radiusMeters} meter.`);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Konfigurasi gagal disimpan."); }
    finally { setSaving(false); }
  }

  if (user?.roleCode !== "CENTRAL") return <View style={resolveMobileStyle(styles.page)}><Text style={resolveMobileStyle(styles.error)}>Pengaturan sistem hanya tersedia untuk Pusat.</Text></View>;
  return <ScrollView contentContainerStyle={resolveMobileStyle(styles.page)}>
    <View style={resolveMobileStyle(styles.hero)}><Text style={resolveMobileStyle(styles.eyebrow)}>ADMINISTRASI · PUSAT</Text><Text style={resolveMobileStyle(styles.title)}>Konfigurasi validasi GPS</Text><Text style={resolveMobileStyle(styles.subtitle)}>Tetapkan toleransi jarak check-in Sales dari koordinat warung pelanggan.</Text></View>
    <View style={resolveMobileStyle(styles.card)}>
      <View style={resolveMobileStyle(styles.heading)}><View style={resolveMobileStyle(styles.icon)}><Ionicons name="locate" size={23} color="#fff"/></View><View style={resolveMobileStyle(styles.headingCopy)}><Text style={resolveMobileStyle(styles.cardTitle)}>Radius kunjungan Sales</Text><Text style={resolveMobileStyle(styles.description)}>Satuan meter. Berlaku untuk check-in online dan sinkronisasi kunjungan offline.</Text></View></View>
      {loading ? <View style={resolveMobileStyle(styles.loading)}><ThemedActivityIndicator color="#08784f"/><Text style={resolveMobileStyle(styles.description)}>Memuat konfigurasi…</Text></View> : radius ? <Text style={resolveMobileStyle(styles.saved)}>Radius saat ini · {radius} meter</Text> : <Text style={resolveMobileStyle(styles.warning)}>Radius belum dikonfigurasi. Check-in belum dapat disinkronkan sampai Pusat menyimpan nilai yang ditetapkan.</Text>}
      <Text style={resolveMobileStyle(styles.label)}>Batas toleransi GPS (meter)</Text>
      <TextInput accessibilityLabel="Batas toleransi GPS dalam meter" value={radius} onChangeText={setRadius} keyboardType="decimal-pad" placeholder="Masukkan nilai radius" placeholderTextColor="#789086" style={resolveMobileStyle(styles.input)}/>
      <Text style={resolveMobileStyle(styles.hint)}>Masukkan angka lebih besar dari 0. Di luar radius sistem meminta alasan dan tetap mengizinkan pencatatan kunjungan.</Text>
      {error ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.error)}>{error}</Text> : null}
      {message ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.success)}>{message}</Text> : null}
      <Pressable accessibilityRole="button" disabled={loading || saving || !radius} onPress={() => void save()} style={({ pressed }) => [resolveMobileStyle(styles.button), (loading || saving || !radius) && resolveMobileStyle(styles.disabled), pressed && resolveMobileStyle(styles.pressed)]}><Ionicons name="save-outline" size={18} color="#fff"/><Text style={resolveMobileStyle(styles.buttonText)}>{saving ? "Menyimpan…" : "Simpan konfigurasi"}</Text></Pressable>
      {error ? <Pressable accessibilityRole="button" onPress={() => void refresh()} style={resolveMobileStyle(styles.retry)}><Text style={resolveMobileStyle(styles.retryText)}>Muat ulang</Text></Pressable> : null}
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, padding: 16, gap: 14, backgroundColor: "#edf5f0" },
  hero: { borderRadius: 18, backgroundColor: "#075b40", padding: 18, gap: 7, borderBottomWidth: 3, borderBottomColor: "#d7a92e", elevation: 2 },
  eyebrow: { color: "#e9c567", fontSize: 10, fontWeight: "800", letterSpacing: 1 }, title: { color: "#fff", fontSize: 21, fontWeight: "800" }, subtitle: { color: "#d4e8dc", fontSize: 13, lineHeight: 19 },
  card: { borderRadius: 17, padding: 17, backgroundColor: "#fff", borderWidth: 1, borderColor: "#c9ddd1", gap: 12, elevation: 1 },
  heading: { flexDirection: "row", alignItems: "center", gap: 12 }, icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: "#08784f" }, headingCopy: { flex: 1, gap: 3 }, cardTitle: { color: "#12352a", fontWeight: "800", fontSize: 16 }, description: { color: "#587368", fontSize: 12, lineHeight: 17 },
  saved: { backgroundColor: "#e8f6ee", padding: 11, borderRadius: 11, color: "#075b40", fontWeight: "700", overflow: "hidden" }, warning: { backgroundColor: "#fff7df", padding: 11, borderRadius: 11, color: "#7a4d00", fontSize: 12, lineHeight: 18, overflow: "hidden" }, loading: { flexDirection: "row", alignItems: "center", gap: 9 },
  label: { color: "#12352a", fontSize: 13, fontWeight: "700", marginTop: 3 }, input: { borderWidth: 1, borderColor: "#a9cbbb", borderRadius: 12, paddingHorizontal: 13, paddingVertical: 12, fontSize: 16, color: "#12352a", backgroundColor: "#fff" }, hint: { color: "#587368", fontSize: 11, lineHeight: 16 },
  button: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, borderRadius: 12, backgroundColor: "#08784f", paddingVertical: 13 }, buttonText: { color: "#fff", fontWeight: "800", fontSize: 14 }, disabled: { opacity: 0.5 }, pressed: { opacity: 0.8 }, retry: { alignSelf: "flex-start", paddingVertical: 4 }, retryText: { color: "#08784f", fontWeight: "700" }, error: { backgroundColor: "#fff0f0", color: "#a32222", borderRadius: 10, padding: 10, overflow: "hidden" }, success: { backgroundColor: "#e8f6ee", color: "#075b40", borderRadius: 10, padding: 10, overflow: "hidden" },
});
