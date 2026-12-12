import { ThemedActivityIndicator } from "../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../src/theme/resolveMobileStyle";
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch } from "../src/api";
import { useSession } from "../src/session/SessionContext";
import { useMobileTheme } from "../src/theme/ThemeContext";

type ClosingPreview = { closingDate: string; draft: number; pendingVerification: number; verified: number; finalized: number; closingFinalized: boolean; issues: string[]; ready: boolean };
const todayJakarta = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

export default function DailyClosingScreen() {
  const { user } = useSession();
  const canClose = ["BRANCH_ADMIN", "BRANCH_OWNER"].includes(user?.roleCode ?? "");
  const { dark } = useMobileTheme();
  const [date, setDate] = useState(todayJakarta());
  const [preview, setPreview] = useState<ClosingPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const bg = dark ? "#071b16" : "#edf5f0";
  const surface = dark ? "#10271f" : "#fff";
  const ink = dark ? "#f8fafc" : "#12352a";
  const muted = dark ? "#b8c9c0" : "#587368";

  const refresh = useCallback(async () => {
    if (!canClose || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    setLoading(true); setError(""); setMessage("");
    try { setPreview(await apiFetch<ClosingPreview>("/api/v1/daily-closings/preview", { method: "POST", body: JSON.stringify({ closingDate: date }) })); }
    catch (cause) { setPreview(null); setError(cause instanceof Error ? cause.message : "Ringkasan closing tidak dapat dimuat."); }
    finally { setLoading(false); }
  }, [date, canClose]);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  function finalize() {
    if (!preview?.ready || preview.closingDate !== date || preview.closingFinalized || date > todayJakarta()) return;
    Alert.alert("Finalisasi closing?", `Closing tanggal ${date} akan menetapkan transaksi terverifikasi menjadi final dan tidak dapat diedit biasa.`, [
      { text: "Periksa lagi", style: "cancel" },
      { text: "Finalisasi", style: "destructive", onPress: () => void (async () => {
        setBusy(true); setError(""); setMessage("");
        try {
          await apiFetch("/api/v1/daily-closings/finalize", { method: "POST", body: JSON.stringify({ closingDate: date }) });
          setMessage(`Closing ${date} berhasil difinalisasi.`); await refresh();
        } catch (cause) { setError(cause instanceof Error ? cause.message : "Closing gagal difinalisasi."); await refresh(); }
        finally { setBusy(false); }
      })() },
    ]);
  }

  if (!canClose) return <View style={[resolveMobileStyle(styles.page), { backgroundColor: bg }]}><Text style={[resolveMobileStyle(styles.title), { color: ink }]}>Closing harian tidak tersedia untuk role ini.</Text></View>;
  return <ScrollView style={{ backgroundColor: bg }} contentContainerStyle={resolveMobileStyle(styles.page)} keyboardShouldPersistTaps="handled">
    <View style={resolveMobileStyle(styles.hero)}><Text style={resolveMobileStyle(styles.kicker)}>PENJUALAN · {user?.roleCode === "BRANCH_OWNER" ? "OWNER CABANG" : "ADMIN CABANG"}</Text><Text style={resolveMobileStyle(styles.title)}>Closing harian</Text><Text style={resolveMobileStyle(styles.subtitle)}>Tinjau transaksi tanggal bisnis Asia/Jakarta sebelum finalisasi.</Text></View>
    <View style={[resolveMobileStyle(styles.card), { backgroundColor: surface }]}>
      <Text style={[resolveMobileStyle(styles.label), { color: ink }]}>Tanggal closing</Text>
      <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} accessibilityLabel="Tanggal closing format YYYY-MM-DD" value={date} onChangeText={(value) => { setPreview(null); setDate(value); }} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" maxLength={10} style={[resolveMobileStyle(styles.input), { color: ink }]} />
      <Text style={[resolveMobileStyle(styles.hint), { color: muted }]}>Format YYYY-MM-DD. Tanggal setelah hari ini tidak dapat difinalisasi.</Text>
      <Action label={loading ? "Memuat ringkasan…" : "Perbarui ringkasan"} icon="refresh-outline" disabled={loading || date > todayJakarta()} onPress={() => void refresh()} />
    </View>
    {loading && !preview ? <View style={[resolveMobileStyle(styles.card), resolveMobileStyle(styles.center), { backgroundColor: surface }]}><ThemedActivityIndicator color="#08784f"/><Text style={[resolveMobileStyle(styles.hint), { color: muted }]}>Mengambil status transaksi…</Text></View> : null}
    {error ? <View accessibilityRole="alert" style={resolveMobileStyle(styles.error)}><Text style={resolveMobileStyle(styles.errorText)}>{error}</Text><Action label="Coba lagi" icon="refresh-outline" onPress={() => void refresh()}/></View> : null}
    {message ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.success)}>{message}</Text> : null}
    {preview ? <>
      <View style={resolveMobileStyle(styles.stats)}>
        <Metric label="Draft" value={preview.draft} color="#b77900" surface={surface} ink={ink}/>
        <Metric label="Menunggu verifikasi" value={preview.pendingVerification} color="#b42318" surface={surface} ink={ink}/>
        <Metric label="Terverifikasi" value={preview.verified} color="#08784f" surface={surface} ink={ink}/>
        <Metric label="Final" value={preview.finalized} color="#475569" surface={surface} ink={ink}/>
      </View>
      <View style={[resolveMobileStyle(styles.card), { backgroundColor: surface }]}>
        <View style={resolveMobileStyle(styles.cardHead)}><Ionicons name={preview.closingFinalized || preview.ready ? "checkmark-circle" : "alert-circle"} size={22} color={preview.closingFinalized || preview.ready ? "#08784f" : "#b42318"}/><Text style={[resolveMobileStyle(styles.cardTitle), { color: ink }]}>{preview.closingFinalized ? "Sudah final" : preview.ready ? "Siap ditinjau" : "Belum siap"}</Text></View>
        <Text style={[resolveMobileStyle(styles.date), { color: muted }]}>{preview.closingDate}</Text>
        {preview.issues.length ? preview.issues.map((item) => <Text key={item} style={resolveMobileStyle(styles.issue)}>• {item}</Text>) : <Text style={[resolveMobileStyle(styles.hint), { color: muted }]}>Tidak ada draft atau transaksi yang menunggu verifikasi.</Text>}
        {preview.closingFinalized ? <Text style={[resolveMobileStyle(styles.issue), { color: muted }]}>Tanggal ini sudah difinalisasi. Finalisasi ulang tidak tersedia.</Text> : null}
        <Text style={[resolveMobileStyle(styles.hint), { color: muted }]}>Setelah finalisasi, transaksi terverifikasi pada tanggal ini menjadi final. Periksa ringkasan cabang sebelum melanjutkan.</Text>
        <Action label={busy ? "Memfinalisasi…" : "Finalisasi closing"} icon="lock-closed-outline" disabled={!preview.ready || preview.closingFinalized || busy || loading || preview.closingDate !== date || date > todayJakarta()} onPress={finalize}/>
      </View>
    </> : null}
  </ScrollView>;
}

function Action({ label, icon, onPress, disabled = false }: { label: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[resolveMobileStyle(styles.button), disabled && resolveMobileStyle(styles.disabled)]}><Ionicons name={icon} size={17} color="#fff"/><Text style={resolveMobileStyle(styles.buttonText)}>{label}</Text></Pressable>;
}
function Metric({ label, value, color, surface, ink }: { label: string; value: number; color: string; surface: string; ink: string }) {
  return <View style={[resolveMobileStyle(styles.metric), { backgroundColor: surface, borderLeftColor: color }]}><Text style={[resolveMobileStyle(styles.metricLabel), { color: ink }]}>{label}</Text><Text style={[resolveMobileStyle(styles.metricValue), { color }]}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, gap: 12, padding: 15, paddingBottom: 30 },
  hero: { borderRadius: 18, backgroundColor: "#075b40", padding: 17, gap: 6, borderBottomWidth: 3, borderBottomColor: "#d7a92e" },
  kicker: { color: "#e9c567", fontSize: 10, fontWeight: "800", letterSpacing: 1 }, title: { color: "#fff", fontSize: 22, fontWeight: "900" }, subtitle: { color: "#d4e8dc", fontSize: 12, lineHeight: 18 },
  card: { borderRadius: 16, borderWidth: 1, borderColor: "#d7e7dc", padding: 14, gap: 10, elevation: 2 }, label: { fontSize: 12, fontWeight: "800" }, input: { minHeight: 46, borderWidth: 1, borderColor: "#b7d6c5", backgroundColor: "#fbfdfb", borderRadius: 11, paddingHorizontal: 12, fontSize: 14 }, hint: { fontSize: 11, lineHeight: 16 }, button: { minHeight: 44, paddingHorizontal: 14, borderRadius: 11, backgroundColor: "#08784f", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }, buttonText: { color: "#fff", fontSize: 12, fontWeight: "900" }, disabled: { opacity: 0.45 }, center: { alignItems: "center" },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 8 }, metric: { flexGrow: 1, flexBasis: "46%", minHeight: 82, borderRadius: 13, borderLeftWidth: 4, padding: 11, gap: 4 }, metricLabel: { fontSize: 10, fontWeight: "700" }, metricValue: { fontSize: 24, fontWeight: "900" }, cardHead: { flexDirection: "row", alignItems: "center", gap: 8 }, cardTitle: { fontSize: 16, fontWeight: "900" }, date: { fontSize: 12, fontWeight: "700" }, issue: { color: "#9a3412", backgroundColor: "#fff7ed", borderRadius: 9, padding: 9, fontSize: 12 }, error: { backgroundColor: "#fff1f0", borderRadius: 12, padding: 12, gap: 9 }, errorText: { color: "#a5271d", fontSize: 12 }, success: { color: "#08784f", backgroundColor: "#e3f4e8", borderRadius: 10, padding: 10, fontSize: 12, fontWeight: "700" },
});
