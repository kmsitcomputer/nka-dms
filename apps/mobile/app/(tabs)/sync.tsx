import { ThemedActivityIndicator } from "../../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { Button, ScrollView, Text, TextInput, View, StyleSheet, Pressable } from "react-native";
import { listOutbox, readOutboxSummary, type OutboxEntry } from "../../src/offline/db";
import { synchronizeOfflineData } from "../../src/offline/sync";
import { apiFetch, getCachedCurrentUser, getCurrentUser, getSyncConflicts, logout, resolveSyncOutbox, type UserContext } from "../../src/api";
import { useSession } from "../../src/session/SessionContext";
import { useMobileTheme } from "../../src/theme/ThemeContext";

export default function SyncTab() {
  const { refresh: refreshSession } = useSession();
  const { dark, setMode } = useMobileTheme();
  const router = useRouter();
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [queue, setQueue] = useState<OutboxEntry[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [lateCorrectionReason, setLateCorrectionReason] = useState("");
  const [working, setWorking] = useState(false);
  const [conflicts, setConflicts] = useState<Array<{ id: string; outboxId: string | null; entityType: string; clientPayload: Record<string, unknown>; serverPayload: Record<string, unknown> }>>([]);
  const [user, setUser] = useState<UserContext | null>(null);

  const refresh = useCallback(() => {
    setSummary(readOutboxSummary());
    setQueue(listOutbox());
    void getCurrentUser().then(setUser).catch(async () => setUser(await getCachedCurrentUser()));
    void getSyncConflicts().then(setConflicts).catch(() => setConflicts([]));
  }, []);

  useFocusEffect(useCallback(() => {
    try {
      refresh();
      setError("");
    } catch {
      setError("Status penyimpanan lokal tidak dapat dibaca.");
    }
  }, [refresh]));

  async function syncNow() {
    if (working) return;
    setWorking(true);
    setError("");
    setMessage("");
    try {
      const result = await synchronizeOfflineData();
      setMessage(`${result.sent} data dikirim ke antrean server; ${result.failed} gagal. Cache ${result.productsCached} produk dan ${result.customersCached} pelanggan diperbarui. Konflik terbuka: ${result.conflicts}.`);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sinkronisasi gagal.");
      refresh();
    } finally {
      setWorking(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={[resolveMobileStyle(styles.box), { backgroundColor: dark ? "#0b1712" : "#ecfdf5" }]}>
      <Text style={[resolveMobileStyle(styles.title), { color: dark ? "#8ce2b5" : "#047857" }]}>Akun & Sinkronisasi</Text>
      {user ? <View style={[resolveMobileStyle(styles.card), dark && resolveMobileStyle(styles.detailDark)]}>
        <Text style={[resolveMobileStyle(styles.conflictHeading), dark && { color: "#f0fdf4" }]}>Profil akun</Text>
        <Text style={[resolveMobileStyle(styles.detailTitle), dark && { color: "#f0fdf4" }]}>{user.fullName}</Text>
        <Text style={[resolveMobileStyle(styles.note), dark && { color: "#b6c8bd" }]}>{user.username} · {user.roleCode.replace(/_/g, " ")}{user.branchCode ? ` · ${user.branchCode}` : ""}</Text>
        <Pressable accessibilityRole="button" onPress={() => router.push("/account")} style={[resolveMobileStyle(styles.themeToggle), { alignSelf: "flex-start", marginTop: 8 }]}><Text style={resolveMobileStyle(styles.themeToggleText)}>Kelola profil & password</Text></Pressable>
      </View> : null}
      <Text style={[resolveMobileStyle(styles.title), { color: dark ? "#8ce2b5" : "#047857" }]}>Status Sinkronisasi</Text>
      <View style={[resolveMobileStyle(styles.themeCard), { backgroundColor: dark ? "#13271e" : "#fff", borderColor: dark ? "#286448" : "#c9ddd1" }]}>
        <View style={resolveMobileStyle(styles.themeCopy)}>
          <Text style={[resolveMobileStyle(styles.themeTitle), { color: dark ? "#f0fdf4" : "#12352a" }]}>Tampilan aplikasi</Text>
          <Text style={[resolveMobileStyle(styles.themeHint), { color: dark ? "#a7c7b5" : "#587368" }]}>{dark ? "Mode gelap aktif" : "Mode terang aktif"}</Text>
        </View>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: dark }} accessibilityLabel={dark ? "Nonaktifkan mode gelap" : "Aktifkan mode gelap"} onPress={() => void setMode(dark ? "light" : "dark")} style={[resolveMobileStyle(styles.themeToggle), dark && resolveMobileStyle(styles.themeToggleOn)]}>
          <Text style={resolveMobileStyle(styles.themeToggleText)}>{dark ? "Gelap" : "Terang"}</Text>
        </Pressable>
      </View>
      {error ? <Text style={resolveMobileStyle(styles.error)}>{error}</Text> : null}
      {message ? <Text style={[resolveMobileStyle(styles.message), dark && { color: "#86efac" }]}>{message}</Text> : null}
      <Button title={working ? "Sinkronisasi…" : "Sinkronkan sekarang"} onPress={syncNow} disabled={working} color="#047857" />
      <Button title="Keluar" onPress={async () => { await logout(); await refreshSession(); router.replace("/login"); }} color="#b91c1c" />
      {working ? <ThemedActivityIndicator color="#047857" /> : null}
      <Status dark={dark} label="Menunggu" count={summary.pending ?? 0} />
      <Status dark={dark} label="Dalam antrean server" count={summary.queued ?? 0} />
      <Status dark={dark} label="Terlambat setelah closing" count={summary.late_after_closing ?? 0} />
      <Status dark={dark} label="Gagal" count={summary.failed ?? 0} />
      <Status dark={dark} label="Konflik" count={summary.conflict ?? 0} />
      <Text style={[resolveMobileStyle(styles.note), dark && { color: "#a7c7b5" }]}>Entri yang diterima server masih menunggu pemrosesan. Data terlambat setelah closing dan konflik dipertahankan untuk tindak lanjut Admin.</Text>
      {user && (user.roleCode === "CENTRAL" || user.roleCode === "BRANCH_ADMIN") ? <View style={resolveMobileStyle(styles.conflicts)}>
        <Text style={[resolveMobileStyle(styles.conflictHeading), dark && { color: "#fbbf24" }]}>Konflik untuk ditinjau Admin</Text>
        {conflicts.length === 0 ? <Text style={[resolveMobileStyle(styles.note), dark && { color: "#a7c7b5" }]}>Tidak ada konflik terbuka.</Text> : conflicts.map((conflict) => <View key={conflict.id} style={[resolveMobileStyle(styles.detail), dark && resolveMobileStyle(styles.detailDark)]}>
          <Text style={[resolveMobileStyle(styles.detailTitle), dark && { color: "#f0fdf4" }]}>{conflict.entityType} · {conflict.id}</Text>
          <Text style={[resolveMobileStyle(styles.detailBody), dark && { color: "#b6c8bd" }]}>{conflict.serverPayload.reason === "insufficient_stock" || conflict.serverPayload.reason === "concurrent_stock_change" ? "Konflik stok: bandingkan permintaan Sales dan stok Cabang saat sinkronisasi." : conflict.serverPayload.reason === "late_after_closing" ? "Data diterima setelah closing. Payload dipertahankan dan belum mengubah histori final." : "Tinjau payload transaksi dan kondisi data Cabang."}</Text>
          <PayloadSummary dark={dark} title="Perangkat" payload={conflict.clientPayload} />
          <PayloadSummary dark={dark} title="Server" payload={conflict.serverPayload} />
          {conflict.entityType === "sale" && ["insufficient_stock", "concurrent_stock_change"].includes(String(conflict.serverPayload.reason)) ? <>
            <StockConflictItems dark={dark} payload={conflict.serverPayload} />
            <Text style={[resolveMobileStyle(styles.warning), dark && resolveMobileStyle(styles.warningDark)]}>Transaksi lapangan tetap disimpan. Setelah stok ditangani Admin, terapkan penjualan ke alur verifikasi biasa; stok dan transaksi berubah atomik.</Text>
            <Button title="Terapkan penjualan ke verifikasi" onPress={() => void resolveSyncOutbox(conflict.id, "accept_client").then((result) => { setMessage(`Penjualan diterapkan dan menunggu verifikasi Admin (${result.status}).`); refresh(); }).catch((e) => setError(e instanceof Error ? e.message : "Penjualan belum dapat diterapkan"))} color="#047857" />
          </> : conflict.entityType === "sale" && conflict.serverPayload.reason === "late_after_closing" ? <>
            <Text style={[resolveMobileStyle(styles.warning), dark && resolveMobileStyle(styles.warningDark)]}>Transaksi tetap memakai waktu dan harga saat dibuat. Verifikasi Admin menerapkan penjualan ke histori tanggal asal, stok dan koreksi fee tanpa membuka kembali closing.</Text>
            <TextInput accessibilityLabel="Alasan verifikasi koreksi historis" value={lateCorrectionReason} onChangeText={setLateCorrectionReason} placeholder="Alasan verifikasi dan koreksi (wajib)" placeholderTextColor={dark ? "#94a3b8" : "#64748b"} style={[resolveMobileStyle(styles.input), dark && resolveMobileStyle(styles.inputDark)]} />
            <Button title="Verifikasi & koreksi historis" onPress={() => void resolveSyncOutbox(conflict.id, "accept_client", lateCorrectionReason.trim()).then((result) => { setMessage(`Transaksi terlambat diverifikasi dan dikoreksi (${result.status}).`); setLateCorrectionReason(""); refresh(); }).catch((e) => setError(e instanceof Error ? e.message : "Koreksi historis belum dapat diterapkan"))} disabled={!lateCorrectionReason.trim()} color="#b45309" />
          </> : <Text style={[resolveMobileStyle(styles.warning), dark && resolveMobileStyle(styles.warningDark)]}>Data tetap dipertahankan untuk review. Penyelesaian ini memerlukan mekanisme koreksi historis atau aturan canonical yang telah ditetapkan; pilihan payload tidak akan mengubah data secara diam-diam.</Text>}
        </View>)}
      </View> : null}
      {queue.map((item) => <View style={[resolveMobileStyle(styles.detail), dark && resolveMobileStyle(styles.detailDark)]} key={item.id}>
        <Text style={[resolveMobileStyle(styles.detailTitle), dark && { color: "#f0fdf4" }]}>{item.entity_type} · {item.status}</Text>
        <Text style={[resolveMobileStyle(styles.detailBody), dark && { color: "#b6c8bd" }]}>Percobaan {item.attempts}{item.server_status ? ` · server: ${item.server_status}` : ""}</Text>
        {item.last_error ? <Text style={resolveMobileStyle(styles.error)}>{item.last_error}</Text> : null}
      </View>)}
    </ScrollView>
  );
}

function Status({ label, count, dark }: { label: string; count: number; dark: boolean }) {
  return <View style={[resolveMobileStyle(styles.card), { backgroundColor: dark ? "#13271e" : "#fff" }]}><Text style={[resolveMobileStyle(styles.label), { color: dark ? "#d4e8dc" : "#334155" }]}>{label}</Text><Text style={resolveMobileStyle(styles.count)}>{count}</Text></View>;
}

function PayloadSummary({ title, payload, dark }: { title: string; payload: Record<string, unknown>; dark: boolean }) {
  const entries = Object.entries(payload).filter(([, value]) => value !== null && value !== undefined).slice(0, 5);
  return <View style={[resolveMobileStyle(styles.payload), dark && resolveMobileStyle(styles.payloadDark)]}>
    <Text style={[resolveMobileStyle(styles.payloadTitle), dark && { color: "#dcebe2" }]}>{title}</Text>
    {entries.length === 0 ? <Text style={[resolveMobileStyle(styles.detailBody), dark && { color: "#b6c8bd" }]}>Tidak ada rincian tersedia.</Text> : entries.map(([key, value]) =>
      <Text style={[resolveMobileStyle(styles.detailBody), dark && { color: "#b6c8bd" }]} key={key}>{humanize(key)}: {formatValue(value)}</Text>)}
  </View>;
}

function StockConflictItems({ payload, dark }: { payload: Record<string, unknown>; dark: boolean }) {
  const items = Array.isArray(payload.items) ? payload.items.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object") : [];
  if (!items.length) return null;
  return <View style={[resolveMobileStyle(styles.payload), dark && resolveMobileStyle(styles.payloadDark)]}>
    <Text style={[resolveMobileStyle(styles.payloadTitle), dark && { color: "#dcebe2" }]}>Kebutuhan dan stok tersedia</Text>
    {items.map((item, index) => <Text style={[resolveMobileStyle(styles.detailBody), dark && { color: "#b6c8bd" }]} key={`${String(item.productId)}-${index}`}>
      Produk {String(item.productId)} · diminta {String(item.requestedQtyPcs)} PCS · tersedia {String(item.availableQtyPcs)} PCS
    </Text>)}
  </View>;
}

function formatValue(value: unknown) {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return `${value.length} item`;
  return value && typeof value === "object" ? "Rincian terlampir" : "—";
}

function humanize(value: string) {
  return value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ").replace(/^./, (letter) => letter.toLocaleUpperCase("id-ID"));
}

const styles = StyleSheet.create({
  box: { flexGrow: 1, padding: 16, gap: 12, backgroundColor: "#ecfdf5" },
  title: { fontSize: 20, fontWeight: "700", color: "#047857", marginBottom: 8 },
  card: { borderRadius: 12, padding: 14, backgroundColor: "white", flexDirection: "row", justifyContent: "space-between" },
  input: { borderWidth: 1, borderColor: "#a7f3d0", borderRadius: 10, padding: 11, backgroundColor: "#fff", color: "#0f172a" },
  inputDark: { borderColor: "#286448", backgroundColor: "#0b1712", color: "#f0fdf4" },
  label: { color: "#334155" },
  count: { color: "#047857", fontWeight: "700" },
  error: { color: "#b91c1c" },
  message: { color: "#065f46", lineHeight: 20 },
  detail: { borderRadius: 12, padding: 12, backgroundColor: "#fff", gap: 4 },
  detailDark: { backgroundColor: "#13271e", borderWidth: 1, borderColor: "#286448" },
  detailTitle: { color: "#0f172a", fontWeight: "700" },
  detailBody: { color: "#64748b", fontSize: 12 },
  payload: { padding: 8, borderRadius: 8, backgroundColor: "#f8fafc", gap: 2 },
  payloadDark: { backgroundColor: "#0b1712" },
  payloadTitle: { color: "#334155", fontWeight: "700", fontSize: 12 },
  warning: { color: "#9a3412", fontSize: 12, lineHeight: 17, backgroundColor: "#fff7ed", padding: 8, borderRadius: 8 },
  note: { marginTop: 8, fontSize: 12, lineHeight: 18, color: "#64748b" },
  conflicts: { gap: 10, marginTop: 8 },
  conflictHeading: { fontSize: 16, fontWeight: "700", color: "#9a3412" },
  themeCard: { borderWidth: 1, borderRadius: 14, padding: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  themeCopy: { flex: 1, gap: 3 },
  themeTitle: { fontSize: 14, fontWeight: "800" },
  themeHint: { fontSize: 12 },
  themeToggle: { minWidth: 76, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, backgroundColor: "#08784f", alignItems: "center" },
  themeToggleOn: { backgroundColor: "#b77900" },
  themeToggleText: { color: "#fff", fontWeight: "800" },
  warningDark: { color: "#fed7aa", backgroundColor: "#3d2411" },
});
