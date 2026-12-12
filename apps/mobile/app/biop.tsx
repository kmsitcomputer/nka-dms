import { ThemedActivityIndicator } from "../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../src/theme/resolveMobileStyle";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { API_BASE, apiFetch, getToken, uploadImageFromUri } from "../src/api";
import { capturePhotoUri, pickGalleryPhoto } from "../src/native/fieldTools";
import { useSession } from "../src/session/SessionContext";
import { useMobileTheme } from "../src/theme/ThemeContext";

type Category = { id: string; code: string; name: string };
type Expense = {
  id: string; branchId: string; branchCode: string; branchName: string; categoryId: string; categoryCode: string; categoryName: string;
  description: string; photoFileId: string | null; amountIdr: number; status: string; expenseDate: string;
  settlementDisposition: string; salesLiabilityIdr: number; recordedBySales: boolean;
};
type Account = { id: string; branchId: string | null; accountType: string; name: string; isActive: boolean; balanceIdr: number };
const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
const dateLabel = (value: string) => new Date(value).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
const idempotencyKey = () => `nka-biop-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export default function BiopScreen() {
  const { user } = useSession();
  const role = user?.roleCode ?? "";
  const { dark } = useMobileTheme();
  const canRead = ["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN", "SALES"].includes(role);
  const canWrite = ["BRANCH_OWNER", "BRANCH_ADMIN", "SALES"].includes(role);
  const canVerify = ["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN"].includes(role);
  const canSettle = ["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN"].includes(role);
  const [rows, setRows] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categoryDraft, setCategoryDraft] = useState({ code: "", name: "" });
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [expenseDate, setExpenseDate] = useState(today());
  const [proof, setProof] = useState<{ uri: string; mime: string; name?: string } | null>(null);
  const [query, setQuery] = useState("");
  const [categoryPicker, setCategoryPicker] = useState(false);
  const [accountFor, setAccountFor] = useState("");
  const [accountChoice, setAccountChoice] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const bg = dark ? "#071b16" : "#edf5f0";
  const surface = dark ? "#10271f" : "#ffffff";
  const ink = dark ? "#f8fafc" : "#12352a";
  const muted = dark ? "#b8c9c0" : "#587368";

  const refresh = useCallback(async () => {
    if (!canRead) { setLoading(false); return; }
    setLoading(true); setError("");
    try {
      const [expenseRows, categoryRows, accountRows] = await Promise.all([
        apiFetch<Expense[]>("/api/v1/expenses"),
        apiFetch<Category[]>("/api/v1/expense-categories"),
        canSettle ? apiFetch<Account[]>("/api/v1/financial/accounts") : Promise.resolve([]),
      ]);
      setRows(expenseRows ?? []); setCategories(categoryRows ?? []); setAccounts(accountRows ?? []);
      setCategoryId((current) => current || categoryRows?.[0]?.id || "");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Data BIOP tidak dapat dimuat."); }
    finally { setLoading(false); }
  }, [canRead, canSettle]);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("id-ID");
    return term ? rows.filter((row) => `${row.branchCode} ${row.branchName} ${row.categoryCode} ${row.categoryName} ${row.description} ${row.status} ${row.settlementDisposition} ${row.expenseDate}`.toLocaleLowerCase("id-ID").includes(term)) : rows;
  }, [rows, query]);
  const pending = rows.filter((row) => row.status === "pending").length;
  const unsettled = rows.filter((row) => row.status === "verified" && row.settlementDisposition === "unsettled").reduce((sum, row) => sum + row.amountIdr, 0);
  const activeAccounts = accounts.filter((item) => item.isActive && item.branchId);
  const selectedCategory = categories.find((item) => item.id === categoryId);

  async function createExpense() {
    const value = Number(amount.replace(/\D/g, ""));
    if (!categoryId || !Number.isSafeInteger(value) || value <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) { setError("Pilih kategori, nominal rupiah, dan tanggal yang valid."); return; }
    setBusy("create"); setError(""); setMessage("");
    try {
      const photoFileId = proof ? (await uploadImageFromUri(proof.uri, proof.mime, proof.name)).id : undefined;
      await apiFetch("/api/v1/expenses", { method: "POST", body: JSON.stringify({ categoryId, amountIdr: value, description: description.trim(), expenseDate, ...(photoFileId ? { photoFileId } : {}) }) });
      setAmount(""); setDescription(""); setExpenseDate(today()); setProof(null); setMessage("BIOP tercatat dan menunggu verifikasi."); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "BIOP gagal disimpan."); }
    finally { setBusy(""); }
  }

  async function createCategory() {
    const code = categoryDraft.code.trim().toLocaleUpperCase("id-ID").replace(/\s+/g, "_");
    const name = categoryDraft.name.trim();
    if (!code || !name) { setError("Kode dan nama kategori harus diisi."); return; }
    setBusy("category"); setError(""); setMessage("");
    try { await apiFetch("/api/v1/expense-categories", { method: "POST", body: JSON.stringify({ code, name }) }); setCategoryDraft({ code: "", name: "" }); setMessage("Kategori BIOP berhasil ditambahkan."); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Kategori gagal ditambahkan."); }
    finally { setBusy(""); }
  }

  async function act(id: string, action: "verify" | "reimburse" | "sales-liability", accountId?: string) {
    setBusy(id); setError(""); setMessage("");
    try {
      await apiFetch(`/api/v1/expenses/${encodeURIComponent(id)}/${action}`, {
        method: "POST",
        ...(action === "reimburse" || action === "sales-liability" ? { headers: { "Idempotency-Key": idempotencyKey() } } : {}),
        ...(action === "reimburse" ? { body: JSON.stringify({ accountId }) } : {}),
      });
      setAccountFor(""); setMessage(action === "verify" ? "BIOP berhasil diverifikasi." : action === "reimburse" ? "Reimbursement sudah dicatat." : "Kewajiban kepada Sales sudah dicatat."); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Tindakan BIOP gagal."); }
    finally { setBusy(""); }
  }

  function confirmAction(row: Expense, action: "verify" | "reimburse" | "sales-liability", accountId?: string) {
    const verb = action === "verify" ? "Verifikasi" : action === "reimburse" ? "Reimburse" : "Catat kewajiban Sales";
    Alert.alert(`${verb} BIOP?`, `${verb} ${money(row.amountIdr)} untuk ${row.categoryName}?`, [
      { text: "Kembali", style: "cancel" },
      { text: verb, onPress: () => void act(row.id, action, accountId) },
    ]);
  }

  if (!canRead) return <View style={[resolveMobileStyle(styles.page), { backgroundColor: bg }]}><Text style={[resolveMobileStyle(styles.title), { color: ink }]}>BIOP tidak tersedia untuk role ini.</Text></View>;
  return <ScrollView contentContainerStyle={[resolveMobileStyle(styles.page), { backgroundColor: bg }]} keyboardShouldPersistTaps="handled">
    <View style={resolveMobileStyle(styles.hero)}><View style={resolveMobileStyle(styles.heroTop)}><View style={resolveMobileStyle(styles.icon)}><Ionicons name="wallet-outline" size={22} color="#fff"/></View><Text style={resolveMobileStyle(styles.kicker)}>KEUANGAN · BIOP</Text></View><Text style={resolveMobileStyle(styles.title)}>Biaya Operasional</Text><Text style={resolveMobileStyle(styles.subtitle)}>Catat, verifikasi, dan selesaikan BIOP sesuai kategori dan rekening cabang.</Text><View style={resolveMobileStyle(styles.stats)}><Text style={resolveMobileStyle(styles.stat)}>Menunggu {pending}</Text><Text style={resolveMobileStyle(styles.stat)}>Belum diselesaikan {money(unsettled)}</Text></View></View>
    {error ? <View style={resolveMobileStyle(styles.errorBox)}><Text accessibilityRole="alert" style={resolveMobileStyle(styles.errorText)}>{error}</Text><Pressable onPress={() => void refresh()} style={resolveMobileStyle(styles.retry)}><Text style={resolveMobileStyle(styles.retryText)}>Coba lagi</Text></Pressable></View> : null}
    {message ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.message)}>{message}</Text> : null}
    {role === "CENTRAL" ? <View style={[resolveMobileStyle(styles.card), { backgroundColor: surface }]}><Text style={[resolveMobileStyle(styles.cardTitle), { color: ink }]}>Kelola kategori BIOP · Pusat</Text><TextInput value={categoryDraft.code} onChangeText={(value) => setCategoryDraft((old) => ({ ...old, code: value.toUpperCase().replace(/\s+/g, "_") }))} autoCapitalize="characters" placeholder="Kode kategori" placeholderTextColor={muted} style={[resolveMobileStyle(styles.input), { color: ink, borderColor: dark ? "#315445" : "#c9ddd1" }]}/><TextInput value={categoryDraft.name} onChangeText={(name) => setCategoryDraft((old) => ({ ...old, name }))} placeholder="Nama kategori" placeholderTextColor={muted} style={[resolveMobileStyle(styles.input), { color: ink, borderColor: dark ? "#315445" : "#c9ddd1" }]}/><ActionButton label={busy === "category" ? "Menyimpan…" : "Tambah kategori"} disabled={busy !== "" || !categoryDraft.code.trim() || !categoryDraft.name.trim()} onPress={() => void createCategory()}/><Text style={[resolveMobileStyle(styles.note), { color: muted }]}>Kategori aktif dikelola Pusat; duplikasi ditolak oleh API.</Text></View> : null}
    {canWrite ? <View style={[resolveMobileStyle(styles.card), { backgroundColor: surface }]}><Text style={[resolveMobileStyle(styles.cardTitle), { color: ink }]}>Catat BIOP</Text><Text style={[resolveMobileStyle(styles.note), { color: muted }]}>Pengeluaran baru berstatus menunggu verifikasi. Bukti foto disimpan melalui media Niaga Kita.</Text>
      <FieldLabel label="Kategori" color={ink}/><Pressable accessibilityRole="button" onPress={() => setCategoryPicker(true)} style={[resolveMobileStyle(styles.select), { backgroundColor: bg, borderColor: dark ? "#315445" : "#c9ddd1" }]}><Text style={[resolveMobileStyle(styles.selectText), { color: selectedCategory ? ink : muted }]}>{selectedCategory ? `${selectedCategory.name} · ${selectedCategory.code}` : "Pilih kategori aktif"}</Text><Ionicons name="chevron-down" size={18} color="#08784f"/></Pressable>
      {!categories.length ? <Text style={[resolveMobileStyle(styles.note), { color: muted }]}>Belum ada kategori aktif di DEV. Pusat dapat menambah kategori pada panel di atas sebelum BIOP dicatat.</Text> : null}
      <FieldLabel label="Nominal pengeluaran (Rp)" color={ink}/><TextInput value={amount} onChangeText={(value) => setAmount(value.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="Contoh: 25000" placeholderTextColor={muted} style={[resolveMobileStyle(styles.input), { color: ink, borderColor: dark ? "#315445" : "#c9ddd1" }]}/>
      <FieldLabel label="Tanggal BIOP" color={ink}/><TextInput value={expenseDate} onChangeText={setExpenseDate} placeholder="YYYY-MM-DD" placeholderTextColor={muted} style={[resolveMobileStyle(styles.input), { color: ink, borderColor: dark ? "#315445" : "#c9ddd1" }]}/>
      <FieldLabel label="Uraian (opsional)" color={ink}/><TextInput value={description} onChangeText={setDescription} maxLength={500} multiline placeholder="Mis. biaya parkir kunjungan pelanggan" placeholderTextColor={muted} style={[resolveMobileStyle(styles.input), resolveMobileStyle(styles.multiline), { color: ink, borderColor: dark ? "#315445" : "#c9ddd1" }]}/>
      <FieldLabel label="Bukti foto (opsional)" color={ink}/><View style={resolveMobileStyle(styles.photoActions)}><SmallButton label="Ambil foto" icon="camera-outline" onPress={() => void capturePhotoUri().then((uri) => { if (uri) setProof({ uri, mime: "image/jpeg" }); }).catch((cause) => setError(cause instanceof Error ? cause.message : "Kamera gagal."))}/><SmallButton label="Pilih galeri" icon="images-outline" onPress={() => void pickGalleryPhoto().then((photo) => { if (photo) setProof({ uri: photo.uri, mime: photo.mimeType, name: photo.fileName }); }).catch((cause) => setError(cause instanceof Error ? cause.message : "Galeri gagal."))}/></View>{proof ? <View style={resolveMobileStyle(styles.proof)}><Image source={{ uri: proof.uri }} style={resolveMobileStyle(styles.proofImage)}/><Text numberOfLines={1} style={[resolveMobileStyle(styles.note), { color: muted, flex: 1 }]}>{proof.name ?? "Foto bukti siap diunggah"}</Text><Pressable accessibilityLabel="Hapus foto bukti" onPress={() => setProof(null)}><Ionicons name="close-circle" size={22} color="#b42318"/></Pressable></View> : null}
      <ActionButton label={busy === "create" ? "Mengunggah dan menyimpan…" : "Simpan BIOP"} disabled={busy !== "" || !categoryId || !Number(amount) || !/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)} onPress={() => void createExpense()}/>
    </View> : null}
    <View style={[resolveMobileStyle(styles.card), { backgroundColor: surface }]}><View style={resolveMobileStyle(styles.cardHead)}><View style={{ flex: 1 }}><Text style={[resolveMobileStyle(styles.cardTitle), { color: ink }]}>Riwayat dan tindakan</Text><Text style={[resolveMobileStyle(styles.note), { color: muted }]}>{filtered.length} dari {rows.length} pengeluaran dalam cakupan akun</Text></View><Pressable accessibilityLabel="Perbarui data BIOP" onPress={() => void refresh()} style={resolveMobileStyle(styles.refresh)}><Ionicons name="refresh" size={19} color="#08784f"/></Pressable></View><TextInput value={query} onChangeText={setQuery} placeholder="Cari cabang, kategori, tanggal, uraian…" placeholderTextColor={muted} style={[resolveMobileStyle(styles.input), { color: ink, borderColor: dark ? "#315445" : "#c9ddd1" }]}/>
      {loading ? <View style={resolveMobileStyle(styles.state)}><ThemedActivityIndicator color="#08784f"/><Text style={[resolveMobileStyle(styles.note), { color: muted }]}>Memuat data…</Text></View> : null}
      {!loading && !filtered.length ? <Text style={[resolveMobileStyle(styles.empty), { color: muted }]}>{query ? "Tidak ada BIOP yang cocok." : "Belum ada catatan BIOP."}</Text> : null}
      {!loading ? filtered.map((row) => {
        const isPending = row.status === "pending";
        const unresolved = row.status === "verified" && row.settlementDisposition === "unsettled";
        const sameDay = row.expenseDate.slice(0, 10) === today();
        const branchAccounts = activeAccounts.filter((account) => account.branchId === row.branchId);
        const selectedAccount = accountChoice[row.id] ?? branchAccounts[0]?.id ?? "";
        return <View key={row.id} style={[resolveMobileStyle(styles.row), { borderColor: dark ? "#315445" : "#dce9e0" }]}>
          <View style={resolveMobileStyle(styles.rowTop)}><View style={[resolveMobileStyle(styles.rowIcon), { backgroundColor: isPending ? "#b77900" : "#07834d" }]}><Ionicons name="receipt-outline" size={19} color="#fff"/></View><View style={resolveMobileStyle(styles.rowCopy)}><Text style={[resolveMobileStyle(styles.rowTitle), { color: ink }]}>{money(row.amountIdr)}</Text><Text style={[resolveMobileStyle(styles.note), { color: muted }]}>{row.categoryCode} · {row.categoryName} · {dateLabel(row.expenseDate)}</Text><Text style={[resolveMobileStyle(styles.note), { color: muted }]}>{row.branchCode} · {row.branchName}</Text></View><View style={[resolveMobileStyle(styles.badge), { backgroundColor: dark ? (isPending ? "#3b2d11" : "#10271f") : (isPending ? "#fff2cf" : "#ddf5e7") }]}><Text style={[resolveMobileStyle(styles.badgeText), { color: dark ? (isPending ? "#fcd34d" : "#86efac") : (isPending ? "#8b5b00" : "#086443") }]}>{isPending ? "Menunggu" : "Terverifikasi"}</Text></View></View>
          {row.description ? <Text style={[resolveMobileStyle(styles.description), { color: ink, backgroundColor: bg }]}>{row.description}</Text> : null}
          {row.photoFileId ? <BiopPhoto fileId={row.photoFileId} dark={dark}/>:null}
          {row.settlementDisposition !== "unsettled" ? <Text style={[resolveMobileStyle(styles.settled), { color: muted }]}>{row.settlementDisposition === "reimbursed" ? "Reimbursement tercatat" : `Kewajiban Sales · ${money(row.salesLiabilityIdr)}`}</Text> : null}
          <View style={resolveMobileStyle(styles.actions)}>
            {canVerify && isPending ? <SmallButton label={busy === row.id ? "Memproses…" : "Verifikasi"} icon="checkmark-circle-outline" disabled={busy !== ""} onPress={() => confirmAction(row, "verify")}/> : null}
            {canSettle && unresolved && sameDay ? <View style={resolveMobileStyle(styles.settleBox)}><FieldLabel label="Rekening aktif Cabang" color={ink}/><SelectButton label={branchAccounts.find((account) => account.id === selectedAccount)?.name ?? (branchAccounts.length ? "Pilih rekening" : "Belum ada rekening aktif")} onPress={() => setAccountFor(row.id)} disabled={!branchAccounts.length}/><ActionButton label="Reimburse" disabled={busy !== "" || !selectedAccount} onPress={() => confirmAction(row, "reimburse", selectedAccount)}/></View> : null}
            {canSettle && unresolved && !sameDay ? <Text style={[resolveMobileStyle(styles.note), { color: muted }]}>Reimbursement mengikuti aturan sistem dan hanya tersedia pada tanggal BIOP.</Text> : null}
            {role === "BRANCH_ADMIN" && unresolved && row.recordedBySales ? <SmallButton label="Catat kewajiban Sales" icon="arrow-forward-circle-outline" disabled={busy !== ""} onPress={() => confirmAction(row, "sales-liability")}/> : null}
          </View>
        </View>;
      }) : null}
    </View>
    <Modal visible={categoryPicker} transparent animationType="fade" onRequestClose={() => setCategoryPicker(false)}><View style={resolveMobileStyle(styles.modalBackdrop)}><View style={[resolveMobileStyle(styles.modalCard), { backgroundColor: surface }]}><Text style={[resolveMobileStyle(styles.cardTitle), { color: ink }]}>Pilih kategori BIOP</Text><ScrollView style={{ maxHeight: 340 }}>{categories.map((item) => <Pressable key={item.id} onPress={() => { setCategoryId(item.id); setCategoryPicker(false); }} style={resolveMobileStyle(styles.choice)}><Text style={[resolveMobileStyle(styles.choiceText), { color: ink }]}>{item.name}</Text><Text style={[resolveMobileStyle(styles.note), { color: muted }]}>{item.code}</Text></Pressable>)}</ScrollView><SmallButton label="Tutup" icon="close" onPress={() => setCategoryPicker(false)}/></View></View></Modal>
    <Modal visible={!!accountFor} transparent animationType="fade" onRequestClose={() => setAccountFor("")}><View style={resolveMobileStyle(styles.modalBackdrop)}><View style={[resolveMobileStyle(styles.modalCard), { backgroundColor: surface }]}><Text style={[resolveMobileStyle(styles.cardTitle), { color: ink }]}>Pilih rekening Cabang</Text><ScrollView style={{ maxHeight: 340 }}>{activeAccounts.filter((account) => account.branchId === rows.find((row) => row.id === accountFor)?.branchId).map((account) => <Pressable key={account.id} onPress={() => setAccountChoice((old) => ({ ...old, [accountFor]: account.id }))} style={[resolveMobileStyle(styles.choice), accountChoice[accountFor] === account.id && resolveMobileStyle(styles.choiceActive)]}><Text style={[resolveMobileStyle(styles.choiceText), { color: ink }]}>{account.name}</Text><Text style={[resolveMobileStyle(styles.note), { color: muted }]}>{account.accountType === "cash" ? "Kas" : "Bank"} · saldo {money(account.balanceIdr)}</Text></Pressable>)}</ScrollView><View style={resolveMobileStyle(styles.photoActions)}><SmallButton label="Batal" icon="close" onPress={() => setAccountFor("")}/><SmallButton label="Pilih" icon="checkmark" disabled={!accountChoice[accountFor]} onPress={() => setAccountFor("")}/></View></View></View></Modal>
  </ScrollView>;
}

function FieldLabel({ label, color }: { label: string; color: string }) { return <Text style={[resolveMobileStyle(styles.label), { color }]}>{label}</Text>; }
function ActionButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) { return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[resolveMobileStyle(styles.actionButton), disabled && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.actionText)}>{label}</Text></Pressable>; }
function SmallButton({ label, icon, onPress, disabled }: { label: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void; disabled?: boolean }) { return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[resolveMobileStyle(styles.smallButton), disabled && resolveMobileStyle(styles.disabled)]}><Ionicons name={icon} size={16} color="#08784f"/><Text style={resolveMobileStyle(styles.smallButtonText)}>{label}</Text></Pressable>; }
function SelectButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) { return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[resolveMobileStyle(styles.select), disabled && resolveMobileStyle(styles.disabled)]}><Text numberOfLines={1} style={resolveMobileStyle(styles.selectText)}>{label}</Text><Ionicons name="chevron-down" size={18} color="#08784f"/></Pressable>; }
function BiopPhoto({ fileId, dark }: { fileId: string; dark: boolean }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => { let live = true; void getToken().then((value) => { if (live) setToken(value); }); return () => { live = false; }; }, []);
  if (!token) return <Text style={[resolveMobileStyle(styles.note), { color: dark ? "#b8c9c0" : "#587368" }]}>Memuat foto bukti…</Text>;
  return <Image accessibilityLabel="Foto bukti BIOP" source={{ uri: `${API_BASE}/api/v1/files/${encodeURIComponent(fileId)}/download`, headers: { Authorization: `Bearer ${token}` } }} style={resolveMobileStyle(styles.proofImage)}/>
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, gap: 12, padding: 15, paddingBottom: 30 },
  hero: { borderRadius: 19, padding: 17, backgroundColor: "#075b40", borderBottomWidth: 3, borderBottomColor: "#d7a92e", gap: 6 }, heroTop: { flexDirection: "row", alignItems: "center", gap: 9 }, icon: { width: 38, height: 38, borderRadius: 12, backgroundColor: "#07834d", alignItems: "center", justifyContent: "center" }, kicker: { color: "#e9c567", fontSize: 10, fontWeight: "800", letterSpacing: 1 }, title: { color: "#fff", fontSize: 22, fontWeight: "900" }, subtitle: { color: "#d4e8dc", fontSize: 12, lineHeight: 18 }, stats: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 5 }, stat: { color: "#eafff2", fontSize: 10, fontWeight: "800", paddingHorizontal: 9, paddingVertical: 7, borderRadius: 10, backgroundColor: "#ffffff22" },
  card: { borderRadius: 17, padding: 14, gap: 10, borderWidth: 1, borderColor: "#d7e7dc", elevation: 2 }, cardHead: { flexDirection: "row", alignItems: "center", gap: 8 }, cardTitle: { fontSize: 16, fontWeight: "900" }, note: { fontSize: 11, lineHeight: 16 }, label: { fontSize: 12, fontWeight: "800", marginTop: 2 }, input: { minHeight: 44, borderWidth: 1, borderRadius: 11, paddingHorizontal: 11, paddingVertical: 10, fontSize: 13, backgroundColor: "#fbfdfb" }, multiline: { minHeight: 72, textAlignVertical: "top" }, select: { minHeight: 44, borderWidth: 1, borderRadius: 11, paddingHorizontal: 11, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, selectText: { color: "#12352a", fontSize: 12, fontWeight: "700", flex: 1 }, photoActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 }, proof: { flexDirection: "row", alignItems: "center", gap: 9 }, proofImage: { width: 70, height: 70, borderRadius: 12, backgroundColor: "#e5eee8" },
  actionButton: { minHeight: 44, borderRadius: 12, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#08784f" }, actionText: { color: "#fff", fontSize: 12, fontWeight: "900" }, smallButton: { minHeight: 38, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 10, borderWidth: 1, borderColor: "#b7d6c5", paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#eff8f2" }, smallButtonText: { color: "#08784f", fontSize: 11, fontWeight: "800" }, disabled: { opacity: 0.45 }, refresh: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: "#e8f5ed" },
  state: { alignItems: "center", gap: 7, padding: 18 }, empty: { textAlign: "center", paddingVertical: 20, fontSize: 12 }, row: { gap: 9, paddingVertical: 12, borderTopWidth: 1 }, rowTop: { flexDirection: "row", alignItems: "flex-start", gap: 9 }, rowIcon: { width: 37, height: 37, alignItems: "center", justifyContent: "center", borderRadius: 12 }, rowCopy: { flex: 1, gap: 3 }, rowTitle: { fontSize: 14, fontWeight: "900" }, badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 5 }, badgeText: { fontSize: 9, fontWeight: "900" }, description: { borderRadius: 9, padding: 9, fontSize: 11 }, settled: { fontSize: 10, fontWeight: "700" }, actions: { gap: 8, alignItems: "flex-start" }, settleBox: { width: "100%", gap: 7 }, errorBox: { padding: 11, borderRadius: 12, backgroundColor: "#fff1f0", gap: 7 }, errorText: { color: "#a5271d", fontSize: 12 }, retry: { alignSelf: "flex-start", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: "#08784f" }, retryText: { color: "#fff", fontWeight: "800", fontSize: 11 }, message: { color: "#08784f", backgroundColor: "#e3f4e8", padding: 10, borderRadius: 10, fontSize: 12 }, modalBackdrop: { flex: 1, justifyContent: "center", padding: 20, backgroundColor: "#0008" }, modalCard: { borderRadius: 18, padding: 16, gap: 10, elevation: 12 }, choice: { paddingVertical: 11, paddingHorizontal: 10, borderRadius: 10, borderBottomWidth: 1, borderColor: "#e0ece4" }, choiceActive: { backgroundColor: "#e4f5eb", borderColor: "#08784f" }, choiceText: { fontSize: 13, fontWeight: "800" },
});
