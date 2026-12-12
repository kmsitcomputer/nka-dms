import { ThemedActivityIndicator } from "../../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { API_BASE, apiFetch, getToken } from "../../src/api";
import { useSession } from "../../src/session/SessionContext";
import { useMobileTheme } from "../../src/theme/ThemeContext";

type SalesReport = { period: string; fromDate: string; toDate: string; transactionCount: number; subtotalIdr: number; products: Array<{ productId: string; sku: string; productName: string; qtyPcs: number; cartons: number; leftoverPcs: number; subtotalIdr: number }> };
type VisitReport = { results: Array<{ branchName: string; salesEmployeeName: string; targets: number; visitedTargets: number; visits: number; completedVisits: number; uniqueCustomers: number; averageVisitDurationSeconds: number }> };
const periods = ["day", "week", "month", "year", "custom"] as const;
const periodName: Record<string, string> = { day: "Harian", week: "Mingguan", month: "Bulanan", year: "Tahunan" };
const idr = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const validDate = (value: string) => { const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value); if (!match) return false; const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))); return date.getUTCFullYear() === Number(match[1]) && date.getUTCMonth() === Number(match[2]) - 1 && date.getUTCDate() === Number(match[3]); };

export default function ReportsTab() {
  const { dark } = useMobileTheme();
  const { user } = useSession();
  const [period, setPeriod] = useState<(typeof periods)[number]>("month");
  const [fromDate, setFromDate] = useState(`${today().slice(0, 7)}-01`);
  const [toDate, setToDate] = useState(today());
  const [sales, setSales] = useState<SalesReport | null>(null);
  const [visits, setVisits] = useState<VisitReport>({ results: [] });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const canVisit = !["PARTNER", "SALES_RETAIL"].includes(user?.roleCode ?? "");
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    if (period === "custom" && (!validDate(fromDate) || !validDate(toDate) || fromDate > toDate)) { setSales(null); setError("Masukkan tanggal yang valid; tanggal awal harus sebelum atau sama dengan tanggal akhir."); setLoading(false); return; }
    const from = `${today().slice(0, 7)}-01`;
    const [salesResult, visitResult] = await Promise.allSettled([
      apiFetch<SalesReport>(`/api/v1/reports/sales/summary?period=${period}${period === "custom" ? `&fromDate=${fromDate}&toDate=${toDate}` : ""}`),
      canVisit ? apiFetch<VisitReport>(`/api/v1/reports/visits?from=${from}&to=${today()}`) : Promise.resolve({ results: [] } as VisitReport),
    ]);
    if (salesResult.status === "fulfilled") setSales(salesResult.value);
    else { setSales(null); setError(salesResult.reason instanceof Error ? salesResult.reason.message : "Laporan penjualan gagal dimuat."); }
    if (visitResult.status === "fulfilled") setVisits(visitResult.value);
    else if (canVisit) setError((current) => current || (visitResult.reason instanceof Error ? visitResult.reason.message : "Laporan kunjungan gagal dimuat."));
    setLoading(false);
  }, [period, fromDate, toDate, canVisit]);
  const exportReport = async () => {
    try {
      const token = await getToken();
      const query = new URLSearchParams({ period, ...(period === "custom" ? { fromDate, toDate } : {}) }).toString();
      const response = await fetch(`${API_BASE}/api/v1/reports/exports/download?${query}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!response.ok) throw new Error(`Ekspor laporan gagal (HTTP ${response.status}).`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = ""; for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const uri = `${FileSystem.cacheDirectory}nka-sales-report.xlsx`;
      await FileSystem.writeAsStringAsync(uri, btoa(binary), { encoding: FileSystem.EncodingType.Base64 });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", dialogTitle: "Bagikan laporan penjualan" });
      else Alert.alert("Laporan tersimpan", uri);
    } catch (cause) { Alert.alert("Ekspor gagal", cause instanceof Error ? cause.message : "Laporan tidak dapat diekspor."); }
  };
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  return <ScrollView contentContainerStyle={resolveMobileStyle(styles.page)}>
    <View style={resolveMobileStyle(styles.hero)}><Text style={resolveMobileStyle(styles.kicker)}>ANALITIK & KINERJA</Text><Text style={resolveMobileStyle(styles.heroTitle)}>Laporan</Text><Text style={resolveMobileStyle(styles.heroBody)}>Angka transaksi final mengikuti cakupan akses akun.</Text></View>
    <View style={resolveMobileStyle(styles.card)}><Text style={resolveMobileStyle(styles.heading)}>Periode penjualan</Text><View style={resolveMobileStyle(styles.periods)}>{periods.map((item) => <Pressable accessibilityRole="button" key={item} onPress={() => setPeriod(item)} style={[resolveMobileStyle(styles.period), period === item && resolveMobileStyle(styles.periodActive)]}><Text style={[resolveMobileStyle(styles.periodText), period === item && resolveMobileStyle(styles.periodTextActive)]}>{item === "custom" ? "Rentang khusus" : periodName[item]}</Text></Pressable>)}</View>{period === "custom" ? <View style={resolveMobileStyle(styles.dateRow)}><TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} accessibilityLabel="Tanggal awal laporan (YYYY-MM-DD)" value={fromDate} onChangeText={setFromDate} placeholder="YYYY-MM-DD" style={resolveMobileStyle(styles.dateInput)}/><Text style={resolveMobileStyle(styles.muted)}>sampai</Text><TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} accessibilityLabel="Tanggal akhir laporan (YYYY-MM-DD)" value={toDate} onChangeText={setToDate} placeholder="YYYY-MM-DD" style={resolveMobileStyle(styles.dateInput)}/></View> : null}<Pressable accessibilityRole="button" onPress={() => void exportReport()} style={resolveMobileStyle(styles.export)}><Text style={resolveMobileStyle(styles.exportText)}>↓  Unduh / bagikan Excel</Text></Pressable>
      {loading ? <ThemedActivityIndicator color="#08784f" /> : error ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.error)}>{error}</Text> : sales ? <><View style={resolveMobileStyle(styles.metrics)}><Metric title="Periode" value={`${sales.fromDate} – ${sales.toDate}`} /><Metric title="Transaksi final" value={String(sales.transactionCount)} /><Metric title="Omzet" value={idr(sales.subtotalIdr)} /></View><Text style={resolveMobileStyle(styles.heading)}>Produk terjual</Text>{sales.products.length ? sales.products.map((item) => <View style={resolveMobileStyle(styles.row)} key={item.productId}><View style={{ flex: 1 }}><Text style={resolveMobileStyle(styles.rowTitle)}>{item.productName}</Text><Text style={resolveMobileStyle(styles.muted)}>{item.sku} · {item.cartons} karton + {item.leftoverPcs} PCS · {item.qtyPcs} PCS</Text></View><Text style={resolveMobileStyle(styles.amount)}>{idr(item.subtotalIdr)}</Text></View>) : <Text style={resolveMobileStyle(styles.muted)}>Belum ada transaksi final pada periode ini.</Text>}</> : null}
    </View>
    {canVisit ? <View style={resolveMobileStyle(styles.card)}><Text style={resolveMobileStyle(styles.heading)}>Kunjungan bulan ini</Text>{visits.results.length ? visits.results.map((item, index) => <View style={resolveMobileStyle(styles.row)} key={`${item.salesEmployeeName}-${index}`}><View style={{ flex: 1 }}><Text style={resolveMobileStyle(styles.rowTitle)}>{item.salesEmployeeName}</Text><Text style={resolveMobileStyle(styles.muted)}>{item.branchName} · target {item.visitedTargets}/{item.targets} · {item.completedVisits}/{item.visits} selesai</Text></View><Text style={resolveMobileStyle(styles.amount)}>{item.uniqueCustomers} pelanggan</Text></View>) : <Text style={resolveMobileStyle(styles.muted)}>Belum ada target atau kunjungan pada periode ini.</Text>}</View> : null}
  </ScrollView>;
}

function Metric({ title, value }: { title: string; value: string }) { return <View style={resolveMobileStyle(styles.metric)}><Text style={resolveMobileStyle(styles.muted)}>{title}</Text><Text style={resolveMobileStyle(styles.metricValue)}>{value}</Text></View>; }
const styles = StyleSheet.create({ page: { flexGrow: 1, gap: 12, padding: 16, paddingBottom: 32, backgroundColor: "#edf5f0" }, hero: { padding: 18, borderRadius: 18, backgroundColor: "#075b40", borderBottomWidth: 3, borderBottomColor: "#d7a92e", gap: 5 }, kicker: { color: "#e9c567", fontSize: 10, fontWeight: "800", letterSpacing: 1 }, heroTitle: { color: "#fff", fontSize: 24, fontWeight: "800" }, heroBody: { color: "#d4e8dc", fontSize: 13 }, card: { padding: 16, gap: 12, borderRadius: 17, backgroundColor: "#fff", borderColor: "#c9ddd1", borderWidth: 1 }, heading: { color: "#12352a", fontSize: 17, fontWeight: "800" }, periods: { flexDirection: "row", flexWrap: "wrap", gap: 7 }, period: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, borderWidth: 1, borderColor: "#c9ddd1" }, periodActive: { backgroundColor: "#08784f", borderColor: "#08784f" }, periodText: { color: "#31584a", fontSize: 12, fontWeight: "700" }, periodTextActive: { color: "#fff" }, dateRow: { flexDirection: "row", alignItems: "center", gap: 7 }, dateInput: { flex: 1, minWidth: 100, borderWidth: 1, borderColor: "#c9ddd1", borderRadius: 10, paddingHorizontal: 9, paddingVertical: 10, color: "#12352a" }, export: { backgroundColor: "#08784f", alignSelf: "flex-start", borderRadius: 10, paddingHorizontal: 13, paddingVertical: 10 }, exportText: { color: "#fff", fontWeight: "800", fontSize: 12 }, metrics: { gap: 8 }, metric: { padding: 12, borderRadius: 12, backgroundColor: "#edf5f0", gap: 4 }, metricValue: { color: "#12352a", fontSize: 15, fontWeight: "800" }, row: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#e2eee7", gap: 8 }, rowTitle: { color: "#12352a", fontWeight: "800" }, muted: { color: "#587368", fontSize: 12, lineHeight: 17 }, amount: { color: "#08784f", fontSize: 12, fontWeight: "800" }, error: { color: "#b42318" } });
