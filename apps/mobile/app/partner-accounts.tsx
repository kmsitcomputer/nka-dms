import { resolveMobileStyle } from "../src/theme/resolveMobileStyle";
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import {Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from "react-native";
import { apiFetch } from "../src/api";
import { useSession } from "../src/session/SessionContext";
import { useMobileTheme } from "../src/theme/ThemeContext";

type Customer = { id: string; name: string; phone?: string };
type Account = { id: string; customerId: string; customerName: string; username: string; activatedAt: string };
export default function PartnerAccountsScreen() {
  const { dark } = useMobileTheme();
  const { user } = useSession();
  const [customers, setCustomers] = useState<Customer[]>([]); const [accounts, setAccounts] = useState<Account[]>([]);
  const [customerId, setCustomerId] = useState(""); const [username, setUsername] = useState(""); const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false); const [saving, setSaving] = useState(false); const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try { const [customerRows, accountRows] = await Promise.all([apiFetch<Customer[]>("/api/v1/customers"), apiFetch<Account[]>("/api/v1/partner-accounts")]); setCustomers(customerRows); setAccounts(accountRows); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Data akun Mitra gagal dimuat."); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { if (user?.roleCode === "CENTRAL") void refresh(); }, [user?.roleCode, refresh]));
  async function activate() {
    if (!customerId || !username.trim() || password.length < 8) { setError("Pilih pelanggan, isi username, dan gunakan password sementara minimal 8 karakter."); return; }
    setSaving(true); setError("");
    try {
      await apiFetch("/api/v1/partner-accounts", { method: "POST", body: JSON.stringify({ customerId, username: username.trim(), email: email.trim() || undefined, temporaryPassword: password }) });
      setCustomerId(""); setUsername(""); setEmail(""); setPassword(""); await refresh();
      Alert.alert("Akun Mitra aktif", "Pengguna wajib mengganti password sementara saat login pertama.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Akun Mitra tidak dapat diaktifkan."); }
    finally { setSaving(false); }
  }
  if (user?.roleCode !== "CENTRAL") return <View style={resolveMobileStyle(styles.page)}><Text style={resolveMobileStyle(styles.title)}>Akun Mitra</Text><Text style={resolveMobileStyle(styles.body)}>Pengelolaan akun Mitra hanya tersedia untuk Pusat.</Text></View>;
  const linked = new Set(accounts.map((account) => account.customerId));
  return <ScrollView contentContainerStyle={resolveMobileStyle(styles.page)}>
    <View style={resolveMobileStyle(styles.hero)}><Text style={resolveMobileStyle(styles.kicker)}>MASTER DATA</Text><Text style={resolveMobileStyle(styles.heroTitle)}>Akun Mitra</Text><Text style={resolveMobileStyle(styles.heroBody)}>Tautkan akun ke pelanggan terdaftar. Password sementara harus diganti saat login pertama.</Text></View>
    <View style={resolveMobileStyle(styles.card)}><Text style={resolveMobileStyle(styles.title)}>Aktifkan akun</Text>
      <Text style={resolveMobileStyle(styles.label)}>Pelanggan terdaftar</Text>{loading ? <Text style={resolveMobileStyle(styles.body)}>Memuat pelanggan…</Text> : customers.filter((customer) => !linked.has(customer.id)).map((customer) => <Choice key={customer.id} label={`${customer.name}${customer.phone ? ` · ${customer.phone}` : ""}`} selected={customerId === customer.id} onPress={() => setCustomerId(customer.id)} />)}
      <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} accessibilityLabel="Username Mitra" autoCapitalize="none" autoComplete="username" value={username} onChangeText={setUsername} placeholder="Username" style={resolveMobileStyle(styles.input)}/>
      <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} accessibilityLabel="Email opsional" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} placeholder="Email (opsional)" style={resolveMobileStyle(styles.input)}/>
      <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} accessibilityLabel="Password sementara minimal 8 karakter" autoCapitalize="none" autoComplete="new-password" secureTextEntry value={password} onChangeText={setPassword} placeholder="Password sementara (min. 8 karakter)" style={resolveMobileStyle(styles.input)}/>
      {error ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.error)}>{error}</Text> : null}
      <Pressable accessibilityRole="button" disabled={saving || loading} onPress={() => void activate()} style={[resolveMobileStyle(styles.button), (saving || loading) && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.buttonText)}>{saving ? "Mengaktifkan…" : "Aktifkan akun"}</Text></Pressable>
    </View>
    <View style={resolveMobileStyle(styles.card)}><Text style={resolveMobileStyle(styles.title)}>Akun Mitra aktif</Text>{loading ? <Text style={resolveMobileStyle(styles.body)}>Memuat akun…</Text> : accounts.length ? accounts.map((account) => <View key={account.id} style={resolveMobileStyle(styles.account)}><Text style={resolveMobileStyle(styles.accountName)}>{account.customerName}</Text><Text style={resolveMobileStyle(styles.body)}>{account.username}</Text><Text style={resolveMobileStyle(styles.meta)}>Aktif sejak {new Date(account.activatedAt).toLocaleString("id-ID")}</Text></View>) : <Text style={resolveMobileStyle(styles.body)}>Belum ada akun Mitra pada cakupan ini.</Text>}</View>
  </ScrollView>;
}
function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) { return <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress} style={[resolveMobileStyle(styles.choice), selected && resolveMobileStyle(styles.selected)]}><Text style={resolveMobileStyle(styles.body)}>{label}</Text></Pressable>; }
const styles = StyleSheet.create({ page: { flexGrow: 1, padding: 16, gap: 13, backgroundColor: "#edf5f0" }, hero: { padding: 18, borderRadius: 18, backgroundColor: "#075b40", borderBottomWidth: 3, borderBottomColor: "#d7a92e", gap: 5 }, kicker: { color: "#e9c567", fontSize: 10, fontWeight: "800", letterSpacing: 1 }, heroTitle: { color: "#fff", fontSize: 22, fontWeight: "800" }, heroBody: { color: "#d4e8dc", fontSize: 12, lineHeight: 18 }, card: { padding: 16, gap: 11, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: "#c9ddd1" }, title: { color: "#12352a", fontSize: 17, fontWeight: "800" }, label: { color: "#12352a", fontWeight: "800" }, body: { color: "#587368", fontSize: 12, lineHeight: 18 }, choice: { padding: 12, borderRadius: 10, borderWidth: 1, borderColor: "#c9ddd1" }, selected: { borderColor: "#08784f", backgroundColor: "#e5f3eb" }, input: { borderWidth: 1, borderColor: "#c9ddd1", borderRadius: 11, paddingHorizontal: 12, paddingVertical: 11, color: "#12352a" }, button: { alignItems: "center", backgroundColor: "#08784f", padding: 13, borderRadius: 11 }, buttonText: { color: "#fff", fontWeight: "800" }, disabled: { opacity: 0.5 }, error: { color: "#b42318", fontSize: 12 }, account: { borderWidth: 1, borderColor: "#e2eee7", borderRadius: 11, padding: 12, gap: 3 }, accountName: { color: "#12352a", fontWeight: "800" }, meta: { color: "#73877d", fontSize: 10 } });
