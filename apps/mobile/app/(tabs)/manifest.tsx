import { ThemedActivityIndicator } from "../../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Alert, Button, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiFetch } from "../../src/api";
import { useSession } from "../../src/session/SessionContext";
import { useMobileTheme } from "../../src/theme/ThemeContext";
import { enqueueOffline, listOutbox, readCachedEntities } from "../../src/offline/db";

type ManifestRow = { id: string; manifestNumber: string; status: string; manifestDate: string };
type ManifestDetail = ManifestRow & { verifiedAt: string | null; items: Array<{ productId: string; sku: string; productName: string; carryQtyCartons: number; carryLooseQtyPcs: number; carryQtyPcs: number; additionQtyCartons: number; additionLooseQtyPcs: number; additionQtyPcs: number; soldQtyCartons: number; soldLooseQtyPcs: number; soldQtyPcs: number; remainingQtyCartons: number; remainingLooseQtyPcs: number; remainingQtyPcs: number; returnConfirmed: boolean; returnConfirmedAt?: string | null; returnQtyCartons?: number | null; returnLooseQtyPcs?: number | null; returnQtyPcs?: number | null; differenceQtyCartons?: number | null; differenceLooseQtyPcs?: number | null; differenceQtyPcs?: number | null }> };
type Product = { id: string; sku: string; name: string; pcsPerCarton: number; isActive?: boolean };
type QueuedManifest = { idempotency_key: string; status: string; payload: string };

function isNetworkFailure(error: unknown) {
  return error instanceof TypeError || (error instanceof Error && /network request failed|failed to fetch|network error/i.test(error.message));
}

export default function ManifestTab() {
  const { dark } = useMobileTheme();
  const { user } = useSession();
  const [rows, setRows] = useState<ManifestRow[]>([]);
  const [detail, setDetail] = useState<ManifestDetail | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [employees, setEmployees] = useState<Array<{ id: string; employeeCode: string; fullName: string; isActive: boolean; roleCodes: string[]; branchId?: string }>>([]);
  const [branches, setBranches] = useState<Array<{ id: string; code: string; name: string; isActive: boolean }>>([]);
  const [salesEmployeeId, setSalesEmployeeId] = useState("");
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [picker, setPicker] = useState<"sales" | "branch" | null>(null);
  const [selected, setSelected] = useState<Record<string, { cartons: string; pcs: string }>>({});
  const [returnDraft, setReturnDraft] = useState<Record<string, { cartons: string; pcs: string }>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [queuedManifests, setQueuedManifests] = useState<QueuedManifest[]>([]);

  function refreshQueued() {
    setQueuedManifests(listOutbox().filter((item) => item.entity_type === "manifest" && (item.status === "pending" || item.status === "failed")));
  }

  const refresh = useCallback(() => {
    setLoading(true); setError("");
    refreshQueued();
    Promise.all([
      apiFetch<ManifestRow[]>("/api/v1/sales-manifests"),
      apiFetch<Product[]>("/api/v1/products"),
      ...(["SALES", "SALES_RETAIL"].includes(user?.roleCode ?? "") ? [] : [apiFetch<typeof employees>("/api/v1/employees")]),
      ...(user?.roleCode === "CENTRAL" ? [apiFetch<typeof branches>("/api/v1/branches")] : []),
    ]).then((results) => { setRows(results[0] as ManifestRow[]); setProducts((results[1] as Product[]).filter((product) => product.isActive)); if (!["SALES", "SALES_RETAIL"].includes(user?.roleCode ?? "")) setEmployees(results[2] as typeof employees); if (user?.roleCode === "CENTRAL") setBranches(results[3] as typeof branches); })
      .catch((e: unknown) => {
        if (isNetworkFailure(e)) {
          try { setProducts(readCachedEntities<Product>("product").filter((product) => product.isActive !== false)); } catch { setProducts([]); }
          if (queuedManifests.length) setMessage("Offline: draft manifest tersimpan dan akan dikirim saat koneksi kembali.");
          setError("");
        } else setError(e instanceof Error ? e.message : "Manifest gagal dimuat");
      })
      .finally(() => setLoading(false));
  }, [queuedManifests.length, user?.roleCode]);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  async function open(id: string) {
    setError("");
    try { const next = await apiFetch<ManifestDetail>(`/api/v1/sales-manifests/${encodeURIComponent(id)}`); setDetail(next); setReturnDraft(Object.fromEntries(next.items.map((item) => [item.productId, { cartons: String(item.returnQtyCartons ?? 0), pcs: String(item.returnLooseQtyPcs ?? 0) }]))); }
    catch (e) { setError(e instanceof Error ? e.message : "Detail manifest gagal dimuat"); }
  }

  async function confirmReturns() {
    if (!detail) return;
    const items = detail.items.map((item) => { const value = returnDraft[item.productId] ?? { cartons: "0", pcs: "0" }; return { productId: item.productId, returnQtyCartons: Number(value.cartons), returnLooseQtyPcs: Number(value.pcs) }; });
    if (items.some((item) => !Number.isInteger(item.returnQtyCartons) || item.returnQtyCartons < 0 || !Number.isInteger(item.returnLooseQtyPcs) || item.returnLooseQtyPcs < 0)) { setError("Jumlah kembali harus berupa bilangan karton/PCS non-negatif."); return; }
    setBusy(true); setError("");
    try { await apiFetch(`/api/v1/sales-manifests/${detail.id}/confirm-return`, { method: "POST", body: JSON.stringify({ items }) }); setMessage("Pengembalian aktual dikonfirmasi Gudang."); await open(detail.id); }
    catch (e) { setError(e instanceof Error ? e.message : "Konfirmasi pengembalian gagal"); }
    finally { setBusy(false); }
  }

  async function create() {
    const items = Object.entries(selected).map(([productId, qty]) => ({ productId, carryQtyCartons: Number(qty.cartons || 0), carryQtyPcs: Number(qty.pcs || 0) }));
    if (!items.length || items.some((item) => !Number.isInteger(item.carryQtyCartons) || item.carryQtyCartons < 0 || !Number.isInteger(item.carryQtyPcs) || item.carryQtyPcs < 0 || (item.carryQtyCartons === 0 && item.carryQtyPcs === 0))) {
      setError("Pilih produk dan masukkan jumlah karton atau PCS yang valid."); return;
    }
    setBusy(true); setError("");
    try {
      const payload: Record<string, unknown> = { items };
      if (!sales) { if (!salesEmployeeId) throw new Error("Pilih Sales penerima manifest."); payload.salesEmployeeId = salesEmployeeId; }
      if (user?.roleCode === "CENTRAL") { if (!selectedBranchId) throw new Error("Pilih cabang untuk manifest."); payload.branchId = selectedBranchId; }
      const result = await apiFetch<{ id: string; manifestNumber: string }>("/api/v1/sales-manifests", { method: "POST", body: JSON.stringify(payload) });
      setMessage(`Manifest ${result.manifestNumber} dibuat.`); setSelected({}); refresh(); void open(result.id);
    } catch (e) {
      if (isNetworkFailure(e)) {
        const idempotencyKey = `manifest-${user?.userId ?? "sales"}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        enqueueOffline("manifest", { items }, idempotencyKey);
        setSelected({});
        setMessage("Koneksi terputus. Draft manifest tersimpan di perangkat dan akan dikirim saat sinkronisasi.");
        refreshQueued();
        setError("");
      } else setError(e instanceof Error ? e.message : "Manifest gagal dibuat");
    }
    finally { setBusy(false); }
  }

  async function updateItem(productId: string, group: "addition" | "return", cartonsValue: string, pcsValue: string) {
    const cartons = Number(cartonsValue || 0); const pcs = Number(pcsValue || 0);
    if (!Number.isInteger(cartons) || cartons < 0 || !Number.isInteger(pcs) || pcs < 0) { setError("Jumlah karton dan PCS harus berupa bilangan non-negatif."); return; }
    setBusy(true); setError("");
    try {
      await apiFetch(`/api/v1/sales-manifests/${detail!.id}/items/${productId}`, { method: "PATCH", body: JSON.stringify(group === "addition" ? { additionQtyCartons: cartons, additionLooseQtyPcs: pcs } : { returnQtyCartons: cartons, returnLooseQtyPcs: pcs }) });
      await open(detail!.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Perubahan manifest gagal"); }
    finally { setBusy(false); }
  }

  async function transition(action: "verify" | "close") {
    if (!detail) return;
    Alert.alert(action === "verify" ? "Verifikasi manifest" : "Tutup manifest", `${action === "verify" ? "Hitung ulang terjual, sisa dan selisih" : "Tutup manifest terverifikasi"} ${detail.manifestNumber}?`, [
      { text: "Batal", style: "cancel" },
      { text: action === "verify" ? "Verifikasi" : "Tutup", onPress: () => { void (async () => {
        setBusy(true); setError("");
        try { await apiFetch(`/api/v1/sales-manifests/${detail.id}/${action}`, { method: "POST", body: "{}" }); setMessage(`Manifest ${action === "verify" ? "terverifikasi" : "ditutup"}.`); await open(detail.id); refresh(); }
        catch (e) { setError(e instanceof Error ? e.message : "Status manifest gagal diperbarui"); }
        finally { setBusy(false); }
      })(); } },
    ]);
  }

  const sales = user?.roleCode === "SALES" || user?.roleCode === "SALES_RETAIL";
  const canVerify = ["CENTRAL", "BRANCH_ADMIN", "BRANCH_OWNER", "WAREHOUSE"].includes(user?.roleCode ?? "");

  return <ScrollView contentContainerStyle={resolveMobileStyle(styles.page)}>
    <Text style={resolveMobileStyle(styles.title)}>Manifest Sales</Text>
    <Text style={resolveMobileStyle(styles.note)}>Catatan barang bawaan, tambahan, penjualan dan pengembalian. Manifest tidak memutasi stok.</Text>
    {error ? <Text style={resolveMobileStyle(styles.error)} accessibilityRole="alert">{error}</Text> : null}
    {message ? <Text style={resolveMobileStyle(styles.success)} accessibilityLiveRegion="polite">{message}</Text> : null}
    {queuedManifests.length ? <View style={resolveMobileStyle(styles.queued)}>
      <Text style={resolveMobileStyle(styles.queuedTitle)}>Draft offline · {queuedManifests.length}</Text>
      {queuedManifests.map((item) => {
        let count = 0;
        try { count = (JSON.parse(item.payload) as { items?: unknown[] }).items?.length ?? 0; } catch { /* corrupt rows remain visible for recovery */ }
        return <Text key={item.idempotency_key} style={resolveMobileStyle(styles.meta)}>Manifest · {count} produk · {item.status === "failed" ? "perlu coba ulang" : "menunggu sinkronisasi"}</Text>;
      })}
    </View> : null}
    {sales ? <View style={resolveMobileStyle(styles.card)}>
      <Text style={resolveMobileStyle(styles.heading)}>Buat manifest hari ini</Text>
      {products.map((product) => <View key={product.id} style={resolveMobileStyle(styles.productRow)}>
        <Text style={resolveMobileStyle(styles.productName)}>{product.sku} · {product.name}</Text><Text style={resolveMobileStyle(styles.meta)}>{product.pcsPerCarton} PCS/karton · Total {Number(selected[product.id]?.cartons || 0) * product.pcsPerCarton + Number(selected[product.id]?.pcs || 0)} PCS</Text>
        <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} value={selected[product.id]?.cartons ?? ""} onChangeText={(value) => setSelected((old) => ({ ...old, [product.id]: { cartons: value, pcs: old[product.id]?.pcs ?? "" } }))} placeholder="Karton" keyboardType="number-pad" accessibilityLabel={`Jumlah bawaan karton ${product.name}`} style={[resolveMobileStyle(styles.input), resolveMobileStyle(styles.unitInput)]} /><Text style={resolveMobileStyle(styles.unitPlus)}>+</Text><TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} value={selected[product.id]?.pcs ?? ""} onChangeText={(value) => setSelected((old) => ({ ...old, [product.id]: { cartons: old[product.id]?.cartons ?? "", pcs: value } }))} placeholder="PCS lepas" keyboardType="number-pad" accessibilityLabel={`Jumlah bawaan PCS lepas ${product.name}`} style={[resolveMobileStyle(styles.input), resolveMobileStyle(styles.unitInput)]} />
      </View>)}
      <Button title={busy ? "Menyimpan…" : "Buat manifest"} onPress={() => void create()} disabled={busy || products.length === 0} color="#047857" />
    </View> : null}
    {!sales ? <View style={resolveMobileStyle(styles.card)}><Text style={resolveMobileStyle(styles.heading)}>Buat manifest Sales</Text>{user?.roleCode === "CENTRAL" ? <Pressable onPress={() => setPicker("branch")} style={resolveMobileStyle(styles.selectButton)}><Text style={resolveMobileStyle(styles.productName)}>{branches.find((b) => b.id === selectedBranchId)?.name ?? "Pilih cabang"}</Text></Pressable> : null}<Pressable onPress={() => setPicker("sales")} style={resolveMobileStyle(styles.selectButton)}><Text style={resolveMobileStyle(styles.productName)}>{employees.find((e) => e.id === salesEmployeeId)?.fullName ?? "Pilih Sales penerima"}</Text></Pressable>{products.map((product) => <View key={product.id} style={resolveMobileStyle(styles.productRow)}><Text style={resolveMobileStyle(styles.productName)}>{product.sku} · {product.name}</Text><Text style={resolveMobileStyle(styles.meta)}>{product.pcsPerCarton} PCS/karton · total {Number(selected[product.id]?.cartons || 0) * product.pcsPerCarton + Number(selected[product.id]?.pcs || 0)} PCS</Text><TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} value={selected[product.id]?.cartons ?? ""} onChangeText={(value) => setSelected((old) => ({ ...old, [product.id]: { cartons: value, pcs: old[product.id]?.pcs ?? "" } }))} placeholder="Karton" keyboardType="number-pad" accessibilityLabel={`Jumlah bawaan karton ${product.name}`} style={[resolveMobileStyle(styles.input), resolveMobileStyle(styles.unitInput)]} /><TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} value={selected[product.id]?.pcs ?? ""} onChangeText={(value) => setSelected((old) => ({ ...old, [product.id]: { cartons: old[product.id]?.cartons ?? "", pcs: value } }))} placeholder="PCS lepas" keyboardType="number-pad" accessibilityLabel={`Jumlah bawaan PCS lepas ${product.name}`} style={[resolveMobileStyle(styles.input), resolveMobileStyle(styles.unitInput)]} /></View>)}<Button title={busy ? "Menyimpan…" : "Buat manifest"} onPress={() => void create()} disabled={busy || products.length === 0 || !salesEmployeeId || (user?.roleCode === "CENTRAL" && !selectedBranchId)} color="#047857" /></View> : null}
    <Modal visible={picker !== null} transparent animationType="slide" onRequestClose={() => setPicker(null)}><View style={resolveMobileStyle(styles.pickerBackdrop)}><View style={resolveMobileStyle(styles.pickerSheet)}><View style={resolveMobileStyle(styles.detailHeading)}><Text style={resolveMobileStyle(styles.heading)}>{picker === "branch" ? "Pilih cabang" : "Pilih Sales"}</Text><Pressable onPress={() => setPicker(null)}><Text style={resolveMobileStyle(styles.link)}>Tutup</Text></Pressable></View><ScrollView>{(picker === "branch" ? branches.filter((b) => b.isActive).map((b) => ({ id: b.id, label: `${b.code} · ${b.name}` })) : employees.filter((e) => e.isActive && (e.roleCodes.includes("SALES") || e.roleCodes.includes("SALES_RETAIL")) && (user?.roleCode === "CENTRAL" || e.branchId === user?.branchId)).map((e) => ({ id: e.id, label: `${e.employeeCode} · ${e.fullName}` }))).map((entry) => <Pressable key={entry.id} onPress={() => { if (picker === "branch") setSelectedBranchId(entry.id); else setSalesEmployeeId(entry.id); setPicker(null); }} style={resolveMobileStyle(styles.pickerOption)}><Text style={resolveMobileStyle(styles.productName)}>{entry.label}</Text></Pressable>)}</ScrollView></View></View></Modal>
    {loading ? <ThemedActivityIndicator color="#047857" /> : null}
    <Text style={resolveMobileStyle(styles.heading)}>Riwayat manifest</Text>
    {detail ? <View style={resolveMobileStyle(styles.card)}>
      <View style={resolveMobileStyle(styles.detailHeading)}><Text style={resolveMobileStyle(styles.heading)}>{detail.manifestNumber}</Text><Pressable onPress={() => setDetail(null)} accessibilityRole="button"><Text style={resolveMobileStyle(styles.link)}>Kembali ke daftar</Text></Pressable></View>
      <Text style={resolveMobileStyle(styles.meta)}>{detail.status} · {new Date(detail.manifestDate).toLocaleDateString("id-ID")}</Text>
      {detail.items.map((item) => <View key={item.productId} style={resolveMobileStyle(styles.item)}>
        <Text style={resolveMobileStyle(styles.productName)}>{item.sku} · {item.productName}</Text>
        <Text style={resolveMobileStyle(styles.meta)}>Bawaan {item.carryQtyCartons} karton + {item.carryLooseQtyPcs} PCS · Total {item.carryQtyPcs} PCS</Text><Text style={resolveMobileStyle(styles.meta)}>Terjual {item.soldQtyCartons} karton + {item.soldLooseQtyPcs} PCS · Sisa sistem {item.remainingQtyCartons} karton + {item.remainingLooseQtyPcs} PCS</Text>
        <Text style={resolveMobileStyle(styles.meta)}>{item.returnConfirmed ? `Kembali aktual ${item.returnQtyCartons} karton + ${item.returnLooseQtyPcs} PCS · Selisih ${item.differenceQtyCartons} karton + ${item.differenceLooseQtyPcs} PCS` : "Kembali aktual belum dikonfirmasi Gudang"}</Text>
        {detail.status === "open" && sales ? <View style={resolveMobileStyle(styles.editGroup)}><Text style={resolveMobileStyle(styles.meta)}>Barang tambahan</Text><View style={resolveMobileStyle(styles.editRow)}><TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} defaultValue={String(item.additionQtyCartons)} keyboardType="number-pad" style={[resolveMobileStyle(styles.input), resolveMobileStyle(styles.unitInput)]} accessibilityLabel={`Tambahan karton ${item.productName}`} onEndEditing={(e) => { if (Number(e.nativeEvent.text) !== item.additionQtyCartons) void updateItem(item.productId, "addition", e.nativeEvent.text, String(item.additionLooseQtyPcs)); }} /><Text style={resolveMobileStyle(styles.unitPlus)}>karton +</Text><TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} defaultValue={String(item.additionLooseQtyPcs)} keyboardType="number-pad" style={[resolveMobileStyle(styles.input), resolveMobileStyle(styles.unitInput)]} accessibilityLabel={`Tambahan PCS ${item.productName}`} onEndEditing={(e) => { if (Number(e.nativeEvent.text) !== item.additionLooseQtyPcs) void updateItem(item.productId, "addition", String(item.additionQtyCartons), e.nativeEvent.text); }} /><Text style={resolveMobileStyle(styles.unitPlus)}>PCS</Text></View></View> : null}
        {user?.roleCode === "WAREHOUSE" && !item.returnConfirmed ? <View style={resolveMobileStyle(styles.editGroup)}><Text style={resolveMobileStyle(styles.meta)}>Barang kembali aktual · Gudang</Text><View style={resolveMobileStyle(styles.editRow)}><TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} value={returnDraft[item.productId]?.cartons ?? "0"} onChangeText={(value) => setReturnDraft((old) => ({ ...old, [item.productId]: { ...(old[item.productId] ?? { cartons: "0", pcs: "0" }), cartons: value } }))} keyboardType="number-pad" style={[resolveMobileStyle(styles.input), resolveMobileStyle(styles.unitInput)]} accessibilityLabel={`Barang kembali karton ${item.productName}`} /><Text style={resolveMobileStyle(styles.unitPlus)}>karton +</Text><TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} value={returnDraft[item.productId]?.pcs ?? "0"} onChangeText={(value) => setReturnDraft((old) => ({ ...old, [item.productId]: { ...(old[item.productId] ?? { cartons: "0", pcs: "0" }), pcs: value } }))} keyboardType="number-pad" style={[resolveMobileStyle(styles.input), resolveMobileStyle(styles.unitInput)]} accessibilityLabel={`Barang kembali PCS ${item.productName}`} /><Text style={resolveMobileStyle(styles.unitPlus)}>PCS</Text></View></View> : null}
      </View>)}
      {user?.roleCode === "WAREHOUSE" && detail.items.some((item) => !item.returnConfirmed) ? <Button title="Konfirmasi barang kembali" onPress={() => void confirmReturns()} disabled={busy} color="#047857" /> : null}
      {detail.status === "open" && canVerify ? <Button title="Verifikasi manifest" onPress={() => void transition("verify")} disabled={busy} color="#047857" /> : null}
      {detail.status === "open" && detail.verifiedAt && canVerify ? <Button title="Tutup manifest" onPress={() => void transition("close")} disabled={busy} color="#b45309" /> : null}
      {busy ? <ThemedActivityIndicator color="#047857" /> : null}
    </View> : <FlatList scrollEnabled={false} data={rows} keyExtractor={(row) => row.id} renderItem={({ item }) => <Pressable style={resolveMobileStyle(styles.row)} onPress={() => void open(item.id)} accessibilityRole="button" accessibilityLabel={`Buka manifest ${item.manifestNumber}`}>
      <Text style={resolveMobileStyle(styles.productName)}>{item.manifestNumber}</Text><Text style={resolveMobileStyle(styles.meta)}>{item.status} · {new Date(item.manifestDate).toLocaleDateString("id-ID")}</Text>
    </Pressable>} ListEmptyComponent={!loading ? <Text style={resolveMobileStyle(styles.note)}>Belum ada manifest pada cakupan ini.</Text> : null} />}
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, gap: 12, padding: 16, backgroundColor: "#ecfdf5" },
  title: { color: "#064e3b", fontWeight: "800", fontSize: 22 },
  heading: { color: "#064e3b", fontWeight: "700", fontSize: 16 },
  note: { color: "#64748b", lineHeight: 20 },
  card: { padding: 14, borderRadius: 14, backgroundColor: "#fff", gap: 10 },
  row: { padding: 13, marginBottom: 8, borderRadius: 12, borderLeftWidth: 4, borderLeftColor: "#d4af37", backgroundColor: "#fff" },
  item: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: "#e2e8f0", gap: 6 },
  productRow: { gap: 6, paddingVertical: 5 }, unitInput: { flex: 1, minWidth: 55 }, unitPlus: { color: "#587368", fontSize: 10, fontWeight: "700", alignSelf: "center" }, editGroup: { gap: 3 },
  productName: { color: "#0f172a", fontWeight: "700" },
  meta: { color: "#64748b", fontSize: 12, lineHeight: 18 },
  input: { minWidth: 95, borderWidth: 1, borderColor: "#a7f3d0", borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, color: "#0f172a", backgroundColor: "#fff" },
  editRow: { flexDirection: "row", gap: 8 },
  detailHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  link: { color: "#047857", fontWeight: "600" },
  error: { color: "#b91c1c" },
  success: { color: "#047857" },
  queued: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#d4af37", backgroundColor: "#fffbeb", gap: 5 },
  queuedTitle: { color: "#854d0e", fontWeight: "800" },
  selectButton: { minHeight: 46, borderWidth: 1, borderColor: "#a7f3d0", borderRadius: 10, justifyContent: "center", paddingHorizontal: 12, backgroundColor: "#f8fffb" },
  pickerBackdrop: { flex: 1, backgroundColor: "#0008", justifyContent: "center", padding: 18 },
  pickerSheet: { maxHeight: "78%", padding: 16, borderRadius: 18, gap: 10, backgroundColor: "#fff" },
  pickerOption: { minHeight: 48, justifyContent: "center", borderBottomWidth: 1, borderBottomColor: "#e2e8f0", paddingHorizontal: 8 },
});
