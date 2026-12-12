import { ThemedActivityIndicator } from "../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../src/theme/resolveMobileStyle";
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { apiFetch } from "../src/api";
import { useSession } from "../src/session/SessionContext";
import { useMobileTheme } from "../src/theme/ThemeContext";

type Pending = { id: string; transactionNumber: string; subtotal: number; transactionAt: string };
const idr = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
export default function VerificationsScreen() {
  useMobileTheme();
  const { user } = useSession(); const [rows, setRows] = useState<Pending[]>([]); const [loading, setLoading] = useState(false); const [busyId, setBusyId] = useState(""); const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try { const result = await apiFetch<Pending[]>("/api/v1/sales-verifications/pending"); setRows(result ?? []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Antrean verifikasi gagal dimuat."); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { if (["CENTRAL", "BRANCH_ADMIN"].includes(user?.roleCode ?? "")) void refresh(); }, [user?.roleCode, refresh]));
  async function verify(id: string) {
    setBusyId(id); setError("");
    try { await apiFetch(`/api/v1/sales-transactions/${encodeURIComponent(id)}/verify`, { method: "POST" }); await refresh(); Alert.alert("Terverifikasi", "Transaksi berhasil diverifikasi."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Verifikasi transaksi gagal."); }
    finally { setBusyId(""); }
  }
  if (!user || !["CENTRAL", "BRANCH_ADMIN"].includes(user.roleCode)) return <View style={resolveMobileStyle(styles.page)}><Text style={resolveMobileStyle(styles.heading)}>Verifikasi penjualan</Text><Text style={resolveMobileStyle(styles.body)}>Antrean verifikasi hanya tersedia untuk Pusat dan Admin Cabang.</Text></View>;
  return <ScrollView contentContainerStyle={resolveMobileStyle(styles.page)}>
    <View style={resolveMobileStyle(styles.hero)}><Text style={resolveMobileStyle(styles.kicker)}>OPERASI PENJUALAN</Text><Text style={resolveMobileStyle(styles.heroTitle)}>Verifikasi Penjualan</Text><Text style={resolveMobileStyle(styles.heroBody)}>Tinjau transaksi yang menunggu verifikasi dalam cakupan akses akun.</Text></View>
    <View style={resolveMobileStyle(styles.card)}><View style={resolveMobileStyle(styles.cardHead)}><Text style={resolveMobileStyle(styles.heading)}>Antrean verifikasi</Text><Pressable accessibilityRole="button" onPress={() => void refresh()} style={resolveMobileStyle(styles.refresh)}><Text style={resolveMobileStyle(styles.refreshText)}>Muat ulang</Text></Pressable></View>
      {loading ? <ThemedActivityIndicator color="#08784f" /> : null}{error ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.error)}>{error}</Text> : null}
      {!loading && !error && rows.length === 0 ? <Text style={resolveMobileStyle(styles.body)}>Tidak ada transaksi yang menunggu verifikasi.</Text> : null}
      {rows.map((row) => <View key={row.id} style={resolveMobileStyle(styles.row)}><View style={{ flex: 1, gap: 4 }}><Text style={resolveMobileStyle(styles.rowTitle)}>{row.transactionNumber}</Text><Text style={resolveMobileStyle(styles.body)}>{idr(row.subtotal)}</Text><Text style={resolveMobileStyle(styles.meta)}>{new Date(row.transactionAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}</Text></View><Pressable accessibilityRole="button" disabled={busyId === row.id} onPress={() => Alert.alert("Verifikasi transaksi?", `Pastikan rincian ${row.transactionNumber} telah diperiksa.`, [{ text: "Kembali", style: "cancel" }, { text: "Verifikasi", onPress: () => void verify(row.id) }])} style={[resolveMobileStyle(styles.action), busyId === row.id && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.actionText)}>{busyId === row.id ? "Memproses…" : "Verifikasi"}</Text></Pressable></View>)}
    </View>
  </ScrollView>;
}
const styles = StyleSheet.create({ page: { flexGrow: 1, padding: 16, gap: 13, backgroundColor: "#edf5f0" }, hero: { padding: 18, borderRadius: 18, backgroundColor: "#075b40", borderBottomWidth: 3, borderBottomColor: "#d7a92e", gap: 5 }, kicker: { color: "#e9c567", fontSize: 10, fontWeight: "800", letterSpacing: 1 }, heroTitle: { color: "#fff", fontSize: 22, fontWeight: "800" }, heroBody: { color: "#d4e8dc", fontSize: 12, lineHeight: 18 }, card: { padding: 16, gap: 12, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: "#c9ddd1" }, cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, heading: { color: "#12352a", fontSize: 17, fontWeight: "800" }, refresh: { padding: 8, borderRadius: 8, backgroundColor: "#edf5f0" }, refreshText: { color: "#08784f", fontWeight: "700", fontSize: 12 }, row: { flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, borderTopColor: "#e2eee7", paddingTop: 12 }, rowTitle: { color: "#12352a", fontWeight: "800" }, body: { color: "#587368", fontSize: 12, lineHeight: 18 }, meta: { color: "#73877d", fontSize: 10 }, action: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: "#08784f" }, actionText: { color: "#fff", fontWeight: "800", fontSize: 11 }, disabled: { opacity: 0.5 }, error: { color: "#b42318", fontSize: 12 } });
