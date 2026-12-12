import { ThemedActivityIndicator } from "../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../src/theme/resolveMobileStyle";
import { useCallback, useMemo, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiFetch } from "../src/api";
import { useSession } from "../src/session/SessionContext";
import { useMobileTheme } from "../src/theme/ThemeContext";

type SalesRemittance = { id: string; branchId: string; branchCode: string; branchName: string; salesName: string; remittanceDate: string; amountIdr: number; status: string; verifiedAt: string | null };
type BranchRemittance = { id: string; branchId: string; branchCode: string; branchName: string; amountIdr: number; status: string; remittedAt: string };
type Account = { id: string; branchId: string | null; accountType: string; name: string; isActive: boolean; balanceIdr: number };
const idr = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
const key = () => globalThis.crypto?.randomUUID?.() ?? `nka-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export default function RemittancesScreen() {
  useMobileTheme();
  const { user } = useSession();
  const role = user?.roleCode ?? "";
  const canSales = ["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN", "SALES", "SALES_RETAIL"].includes(role);
  const canBranch = ["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN"].includes(role);
  const canSubmitSales = role === "SALES" || role === "SALES_RETAIL";
  const canSubmitBranch = ["BRANCH_OWNER", "BRANCH_ADMIN"].includes(role);
  const canVerifySales = ["CENTRAL", "BRANCH_ADMIN"].includes(role);
  const canVerifyBranch = role === "CENTRAL";
  const [salesRows, setSalesRows] = useState<SalesRemittance[]>([]);
  const [branchRows, setBranchRows] = useState<BranchRemittance[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [selectedAccounts, setSelectedAccounts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const results = await Promise.all([
        canSales ? apiFetch<SalesRemittance[]>("/api/v1/sales-remittances") : Promise.resolve([]),
        canBranch ? apiFetch<BranchRemittance[]>("/api/v1/branch-remittances") : Promise.resolve([]),
        canVerifySales || canVerifyBranch ? apiFetch<Account[]>("/api/v1/financial/accounts") : Promise.resolve([]),
      ]);
      setSalesRows(results[0] ?? []); setBranchRows(results[1] ?? []); setAccounts(results[2] ?? []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Data setoran gagal dimuat."); }
    finally { setLoading(false); }
  }, [canSales, canBranch, canVerifySales, canVerifyBranch]);
  useFocusEffect(useCallback(() => { if (role) void refresh(); }, [role, refresh]));
  const pendingSales = useMemo(() => salesRows.filter((row) => row.status === "pending").length, [salesRows]);
  const pendingBranch = useMemo(() => branchRows.filter((row) => row.status === "pending").length, [branchRows]);

  async function submit() {
    const value = Number(amount.replace(/\D/g, ""));
    if (!Number.isSafeInteger(value) || value <= 0 || (canSubmitSales && !/^\d{4}-\d{2}-\d{2}$/.test(date))) { setError("Periksa nominal dan tanggal setoran."); return; }
    Alert.alert("Konfirmasi setoran", `Catat setoran ${idr(value)}${canSubmitSales ? ` tanggal ${date}` : " untuk cabang aktif"}?`, [{ text: "Kembali", style: "cancel" }, { text: "Simpan", onPress: () => void (async () => {
      setBusy("submit"); setError("");
      try {
        await apiFetch(canSubmitSales ? "/api/v1/sales-remittances" : "/api/v1/branch-remittances", { method: "POST", headers: { "Idempotency-Key": key() }, body: JSON.stringify(canSubmitSales ? { amountIdr: value, remittanceDate: date } : { amountIdr: value }) });
        setAmount(""); await refresh(); Alert.alert("Setoran tersimpan", "Setoran berhasil dicatat.");
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Setoran gagal disimpan."); }
      finally { setBusy(""); }
    })() }]);
  }

  function verify(kind: "sales" | "branch", row: SalesRemittance | BranchRemittance, accountId: string) {
    const account = accounts.find((item) => item.id === accountId);
    if (!account) { setError("Pilih rekening aktif untuk verifikasi setoran."); return; }
    Alert.alert("Verifikasi setoran?", `Konfirmasi pencatatan ${idr(row.amountIdr)} ke ${account.name}.`, [{ text: "Kembali", style: "cancel" }, { text: "Verifikasi", onPress: () => void (async () => {
      setBusy(row.id); setError("");
      try { await apiFetch(kind === "sales" ? `/api/v1/sales-remittances/${encodeURIComponent(row.id)}/verify` : `/api/v1/branch-remittances/${encodeURIComponent(row.id)}/verify`, { method: "POST", body: JSON.stringify({ accountId }) }); await refresh(); Alert.alert("Terverifikasi", "Setoran dan rekening telah diperbarui."); }
      catch (cause) { setError(cause instanceof Error ? cause.message : "Verifikasi setoran gagal."); }
      finally { setBusy(""); }
    })() }]);
  }

  if (!user || (!canSales && !canBranch)) return <View style={resolveMobileStyle(styles.page)}><Text style={resolveMobileStyle(styles.heading)}>Setoran</Text><Text style={resolveMobileStyle(styles.body)}>Halaman ini hanya tersedia bagi peran keuangan, cabang, dan Sales.</Text></View>;
  return <ScrollView contentContainerStyle={resolveMobileStyle(styles.page)}>
    <View style={resolveMobileStyle(styles.hero)}><Text style={resolveMobileStyle(styles.kicker)}>KAS & REKONSILIASI</Text><Text style={resolveMobileStyle(styles.heroTitle)}>Setoran</Text><Text style={resolveMobileStyle(styles.heroBody)}>Catat dan pantau setoran sesuai cakupan akun Anda.</Text><View style={resolveMobileStyle(styles.stats)}><Text style={resolveMobileStyle(styles.stat)}>Sales menunggu  {pendingSales}</Text>{canBranch ? <Text style={resolveMobileStyle(styles.stat)}>Cabang menunggu  {pendingBranch}</Text> : null}</View></View>
    {canSubmitSales || canSubmitBranch ? <View style={resolveMobileStyle(styles.card)}><Text style={resolveMobileStyle(styles.heading)}>{canSubmitSales ? "Catat setoran Sales" : "Catat setoran Cabang"}</Text><TextInput value={amount} onChangeText={setAmount} keyboardType="number-pad" placeholder="Nominal setoran (Rp)" placeholderTextColor="#718177" accessibilityLabel="Nominal setoran rupiah" style={resolveMobileStyle(styles.input)}/>{canSubmitSales ? <TextInput value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" placeholderTextColor="#718177" accessibilityLabel="Tanggal setoran" style={resolveMobileStyle(styles.input)}/> : <Text style={resolveMobileStyle(styles.body)}>Setoran dicatat untuk cabang aktif.</Text>}<Pressable disabled={!amount || busy === "submit"} accessibilityRole="button" onPress={() => void submit()} style={[resolveMobileStyle(styles.action), (!amount || busy === "submit") && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.actionText)}>{busy === "submit" ? "Menyimpan…" : "Simpan setoran"}</Text></Pressable></View> : null}
    <View style={resolveMobileStyle(styles.card)}><View style={resolveMobileStyle(styles.cardHead)}><Text style={resolveMobileStyle(styles.heading)}>Setoran Sales</Text><Pressable accessibilityRole="button" onPress={() => void refresh()} style={resolveMobileStyle(styles.refresh)}><Text style={resolveMobileStyle(styles.refreshText)}>Perbarui</Text></Pressable></View>{loading ? <ThemedActivityIndicator color="#08784f"/> : null}{canSales && !loading && !salesRows.length ? <Text style={resolveMobileStyle(styles.body)}>Belum ada setoran Sales pada cakupan ini.</Text> : null}{salesRows.map((row) => { const choices = accounts.filter((account) => account.isActive && account.branchId === row.branchId); return <View key={row.id} style={resolveMobileStyle(styles.row)}><View style={resolveMobileStyle(styles.rowCopy)}><Text style={resolveMobileStyle(styles.rowTitle)}>{row.salesName} · {idr(row.amountIdr)}</Text><Text style={resolveMobileStyle(styles.body)}>{row.branchCode} · {row.branchName} · {row.remittanceDate}</Text><Text style={resolveMobileStyle(styles.meta)}>Status: {row.status}</Text>{canVerifySales && row.status === "pending" ? <><Text style={resolveMobileStyle(styles.meta)}>Rekening cabang aktif</Text>{choices.map((account) => <Pressable key={account.id} accessibilityRole="radio" accessibilityState={{ checked: selectedAccounts[row.id] === account.id }} onPress={() => setSelectedAccounts((old) => ({ ...old, [row.id]: account.id }))} style={[resolveMobileStyle(styles.accountChoice), selectedAccounts[row.id] === account.id && resolveMobileStyle(styles.accountSelected)]}><Text style={resolveMobileStyle(styles.accountText)}>{account.accountType === "cash" ? "Kas" : "Bank"} · {account.name}</Text></Pressable>)}</> : null}</View>{canVerifySales && row.status === "pending" ? <Pressable disabled={!!busy || !selectedAccounts[row.id]} accessibilityRole="button" onPress={() => verify("sales", row, selectedAccounts[row.id])} style={[resolveMobileStyle(styles.action), (!!busy || !selectedAccounts[row.id]) && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.actionText)}>{busy === row.id ? "Memproses…" : "Verifikasi"}</Text></Pressable> : null}</View>; })}</View>
    {canBranch ? <View style={resolveMobileStyle(styles.card)}><Text style={resolveMobileStyle(styles.heading)}>Setoran Cabang</Text>{loading ? <ThemedActivityIndicator color="#08784f"/> : null}{!loading && !branchRows.length ? <Text style={resolveMobileStyle(styles.body)}>Belum ada setoran Cabang pada cakupan ini.</Text> : null}{branchRows.map((row) => { const choices = accounts.filter((account) => account.isActive && account.branchId === null); return <View key={row.id} style={resolveMobileStyle(styles.row)}><View style={resolveMobileStyle(styles.rowCopy)}><Text style={resolveMobileStyle(styles.rowTitle)}>{row.branchCode} · {idr(row.amountIdr)}</Text><Text style={resolveMobileStyle(styles.body)}>{row.branchName} · {new Date(row.remittedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}</Text><Text style={resolveMobileStyle(styles.meta)}>Status: {row.status}</Text>{canVerifyBranch && row.status === "pending" ? <>{choices.map((account) => <Pressable key={account.id} accessibilityRole="radio" accessibilityState={{ checked: selectedAccounts[row.id] === account.id }} onPress={() => setSelectedAccounts((old) => ({ ...old, [row.id]: account.id }))} style={[resolveMobileStyle(styles.accountChoice), selectedAccounts[row.id] === account.id && resolveMobileStyle(styles.accountSelected)]}><Text style={resolveMobileStyle(styles.accountText)}>{account.accountType === "cash" ? "Kas" : "Bank"} · {account.name}</Text></Pressable>)}</> : null}</View>{canVerifyBranch && row.status === "pending" ? <Pressable disabled={!!busy || !selectedAccounts[row.id]} accessibilityRole="button" onPress={() => verify("branch", row, selectedAccounts[row.id])} style={[resolveMobileStyle(styles.action), (!!busy || !selectedAccounts[row.id]) && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.actionText)}>{busy === row.id ? "Memproses…" : "Verifikasi"}</Text></Pressable> : null}</View>; })}</View> : null}
    {error ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.error)}>{error}</Text> : null}
  </ScrollView>;
}

const styles = StyleSheet.create({ page: { flexGrow: 1, padding: 16, gap: 13, backgroundColor: "#edf5f0" }, hero: { padding: 18, borderRadius: 18, backgroundColor: "#075b40", borderBottomWidth: 3, borderBottomColor: "#d7a92e", gap: 6 }, kicker: { color: "#e9c567", fontSize: 10, fontWeight: "800", letterSpacing: 1 }, heroTitle: { color: "#fff", fontSize: 22, fontWeight: "800" }, heroBody: { color: "#d4e8dc", fontSize: 12, lineHeight: 18 }, stats: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 }, stat: { color: "#eafff2", fontSize: 11, fontWeight: "700", paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: "#ffffff22" }, card: { padding: 16, gap: 12, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: "#c9ddd1" }, cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, heading: { color: "#12352a", fontSize: 16, fontWeight: "800" }, body: { color: "#587368", fontSize: 12, lineHeight: 18 }, input: { borderWidth: 1, borderColor: "#c9ddd1", borderRadius: 11, paddingHorizontal: 12, paddingVertical: 11, color: "#12352a", backgroundColor: "#fbfdfb" }, refresh: { padding: 8, borderRadius: 8, backgroundColor: "#edf5f0" }, refreshText: { color: "#08784f", fontWeight: "700", fontSize: 12 }, row: { flexDirection: "row", alignItems: "flex-start", gap: 10, borderTopWidth: 1, borderTopColor: "#e2eee7", paddingTop: 12 }, rowCopy: { flex: 1, gap: 5 }, rowTitle: { color: "#12352a", fontWeight: "800", fontSize: 13 }, meta: { color: "#73877d", fontSize: 10 }, accountChoice: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 9, borderWidth: 1, borderColor: "#c9ddd1", backgroundColor: "#fbfdfb" }, accountSelected: { borderColor: "#08784f", backgroundColor: "#e4f5eb" }, accountText: { color: "#12352a", fontSize: 11, fontWeight: "700" }, action: { alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: "#08784f" }, actionText: { color: "#fff", fontWeight: "800", fontSize: 11 }, disabled: { opacity: 0.5 }, error: { color: "#b42318", fontSize: 12, padding: 10, backgroundColor: "#fff1f0", borderRadius: 10 } });
