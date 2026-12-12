import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { apiFetch } from "../../src/api";
import { useSession } from "../../src/session/SessionContext";
import { useMobileTheme } from "../../src/theme/ThemeContext";

type Branch = { id: string; code: string; name: string };
type Customer = { id: string; name: string; branchId: string };

export default function CustomerTransferScreen() {
  useMobileTheme();
  const { user } = useSession();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [toBranchId, setToBranchId] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useFocusEffect(useCallback(() => {
    if (user?.roleCode !== "CENTRAL") return;
    setLoading(true); setError("");
    Promise.all([apiFetch<Branch[]>("/api/v1/branches"), apiFetch<Customer[]>("/api/v1/customers")])
      .then(([branchRows, customerRows]) => { setBranches(branchRows); setCustomers(customerRows); })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Data transfer gagal dimuat."))
      .finally(() => setLoading(false));
  }, [user?.roleCode]));

  async function transfer() {
    if (!customerId || !toBranchId) { setError("Pilih pelanggan dan cabang tujuan."); return; }
    setSaving(true); setError("");
    try {
      await apiFetch("/api/v1/customer-reassignments", { method: "POST", body: JSON.stringify({ customerId, toBranchId }) });
      Alert.alert("Transfer berhasil", "Pelanggan telah dipindahkan. Histori pada cabang asal tetap tercatat.");
      setCustomerId(""); setToBranchId("");
      const rows = await apiFetch<Customer[]>("/api/v1/customers"); setCustomers(rows);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Transfer gagal."); }
    finally { setSaving(false); }
  }

  if (user?.roleCode !== "CENTRAL") return <View style={resolveMobileStyle(styles.page)}><Text style={resolveMobileStyle(styles.heading)}>Transfer pelanggan</Text><Text style={resolveMobileStyle(styles.body)}>Transfer pelanggan antar cabang hanya dapat dilakukan oleh Pusat.</Text></View>;
  const selectedCustomer = customers.find((row) => row.id === customerId);
  const destinations = branches.filter((branch) => branch.id !== selectedCustomer?.branchId);
  return <ScrollView contentContainerStyle={resolveMobileStyle(styles.page)}>
    <View style={resolveMobileStyle(styles.hero)}><Text style={resolveMobileStyle(styles.kicker)}>MASTER DATA</Text><Text style={resolveMobileStyle(styles.heroTitle)}>Transfer Pelanggan</Text><Text style={resolveMobileStyle(styles.heroBody)}>Identitas pelanggan dan akun Mitra tetap. Histori transaksi cabang asal tidak dipindahkan.</Text></View>
    <View style={resolveMobileStyle(styles.card)}><Text style={resolveMobileStyle(styles.notice)}>Transfer dengan pesanan Mitra aktif akan ditolak sesuai keputusan yang berlaku.</Text>
      <Text style={resolveMobileStyle(styles.label)}>Pelanggan</Text>{loading ? <Text style={resolveMobileStyle(styles.body)}>Memuat pelanggan…</Text> : customers.map((row) => <Choice key={row.id} label={row.name} selected={customerId === row.id} onPress={() => { setCustomerId(row.id); setToBranchId(""); }} />)}
      <Text style={resolveMobileStyle(styles.label)}>Cabang tujuan</Text>{destinations.map((branch) => <Choice key={branch.id} label={`${branch.code} — ${branch.name}`} selected={toBranchId === branch.id} onPress={() => setToBranchId(branch.id)} />)}
      {error ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.error)}>{error}</Text> : null}
      <Pressable accessibilityRole="button" disabled={saving || loading || !customerId || !toBranchId} onPress={() => void transfer()} style={[resolveMobileStyle(styles.action), (saving || loading || !customerId || !toBranchId) && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.actionText)}>{saving ? "Memproses…" : "Transfer pelanggan"}</Text></Pressable>
    </View>
  </ScrollView>;
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) { return <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress} style={[resolveMobileStyle(styles.choice), selected && resolveMobileStyle(styles.choiceSelected)]}><Text style={[resolveMobileStyle(styles.choiceText), selected && resolveMobileStyle(styles.choiceTextSelected)]}>{label}</Text></Pressable>; }
const styles = StyleSheet.create({ page: { flexGrow: 1, padding: 16, gap: 13, backgroundColor: "#edf5f0" }, hero: { padding: 18, borderRadius: 18, backgroundColor: "#075b40", borderBottomWidth: 3, borderBottomColor: "#d7a92e", gap: 5 }, kicker: { color: "#e9c567", fontSize: 10, fontWeight: "800", letterSpacing: 1 }, heroTitle: { color: "#fff", fontSize: 22, fontWeight: "800" }, heroBody: { color: "#d4e8dc", fontSize: 12, lineHeight: 18 }, card: { padding: 16, gap: 10, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: "#c9ddd1" }, heading: { fontSize: 20, fontWeight: "800", color: "#12352a" }, body: { color: "#587368", lineHeight: 20 }, notice: { color: "#604d19", backgroundColor: "#fff8df", borderRadius: 10, padding: 11, fontSize: 12, lineHeight: 18 }, label: { marginTop: 6, fontWeight: "800", color: "#12352a" }, choice: { padding: 12, borderRadius: 11, borderWidth: 1, borderColor: "#c9ddd1", backgroundColor: "#f7faf8" }, choiceSelected: { borderColor: "#08784f", backgroundColor: "#e5f3eb" }, choiceText: { color: "#31584a", fontSize: 13 }, choiceTextSelected: { color: "#075b40", fontWeight: "800" }, action: { alignItems: "center", padding: 13, borderRadius: 11, backgroundColor: "#08784f", marginTop: 5 }, actionText: { color: "#fff", fontWeight: "800" }, disabled: { opacity: 0.48 }, error: { color: "#b42318", fontSize: 12 } });
