import { ThemedActivityIndicator } from "../../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Link, useRouter } from "expo-router";
import { FlatList, Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import { apiFetch } from "../../src/api";
import { useSession } from "../../src/session/SessionContext";
import { useMobileTheme } from "../../src/theme/ThemeContext";

type Customer = { id: string; name: string; phone?: string; address?: string; latitude?: number | null; longitude?: number | null };

export default function CustomersTab() {
  const { dark } = useMobileTheme();
  const { user } = useSession();
  const router = useRouter();
  const [items, setItems] = useState<Customer[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useFocusEffect(useCallback(() => {
    if (user?.roleCode === "PARTNER") return;
    let active = true;
    setLoading(true);
    apiFetch<Customer[]>("/api/v1/customers")
      .then((data) => { if (active) { setItems(data); setError(""); } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Gagal"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user?.roleCode]));

  if (user?.roleCode === "PARTNER") {
    return <View style={resolveMobileStyle(styles.box)}><Text style={resolveMobileStyle(styles.title)}>Pelanggan</Text><Text style={resolveMobileStyle(styles.body)}>Pesanan Mitra memakai akun toko terikat — buka tab Katalog/Pesanan.</Text></View>;
  }

  const filtered = items.filter((c) =>
    [c.name, c.phone, c.address].some((v) => v?.toLowerCase().includes(query.toLowerCase())),
  );

  return (
    <View style={resolveMobileStyle(styles.box)}>
      <Text style={resolveMobileStyle(styles.title)}>Pelanggan</Text>
      <Link href="/customers/register" asChild>
        <Pressable style={resolveMobileStyle(styles.registerBtn)}><Text style={resolveMobileStyle(styles.registerText)}>+ Registrasi warung (GPS)</Text></Pressable>
      </Link>
      <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} placeholder="Cari nama / telepon" value={query} onChangeText={setQuery} style={resolveMobileStyle(styles.input)} />
      {loading ? <ThemedActivityIndicator color="#047857" /> : null}
      {error ? <Text style={resolveMobileStyle(styles.error)}>{error}</Text> : null}
      <FlatList
        data={filtered}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => (
          <View style={resolveMobileStyle(styles.row)}>
            <Text style={resolveMobileStyle(styles.name)}>{item.name}</Text>
            <Text style={resolveMobileStyle(styles.meta)}>{item.phone ?? "—"}</Text>
            {item.address ? <Text style={resolveMobileStyle(styles.meta)}>{item.address}</Text> : null}
            {user?.roleCode !== "WAREHOUSE" ? <View style={resolveMobileStyle(styles.customerActions)}><Text style={resolveMobileStyle(styles.locationStatus)}>{item.latitude != null && item.longitude != null ? "Lokasi tersimpan" : "Lokasi belum diatur"}</Text><Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/customers/edit", params: { customerId: item.id } })} style={resolveMobileStyle(styles.editButton)}><Text style={resolveMobileStyle(styles.editButtonText)}>Edit data & lokasi</Text></Pressable></View> : null}
          </View>
        )}
        ListEmptyComponent={!loading ? <Text style={resolveMobileStyle(styles.body)}>Belum ada pelanggan dalam scope cabang.</Text> : null}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, padding: 16, backgroundColor: "#ecfdf5", gap: 8 },
  title: { fontSize: 20, fontWeight: "700", color: "#047857" },
  body: { color: "#334155", fontSize: 13 },
  input: { backgroundColor: "#fff", color: "#173b2c", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#a7f3d0" },
  row: { backgroundColor: "#fff", borderRadius: 12, padding: 14, marginBottom: 8, borderLeftWidth: 4, borderLeftColor: "#047857" },
  customerActions: { marginTop: 9, paddingTop: 9, borderTopWidth: 1, borderColor: "#edf2ef", flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  locationStatus: { fontSize: 10, color: "#587368", flex: 1 },
  editButton: { backgroundColor: "#08784f", borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8 },
  editButtonText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  name: { fontWeight: "700", color: "#0f172a" },
  meta: { fontSize: 12, color: "#64748b", marginTop: 2 },
  error: { color: "#b91c1c" },
  registerBtn: { backgroundColor: "#b45309", borderRadius: 12, padding: 12, alignItems: "center" },
  registerText: { color: "#fff", fontWeight: "700" },
});
