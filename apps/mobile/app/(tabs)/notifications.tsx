import { ThemedActivityIndicator } from "../../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Button, FlatList, Linking, Pressable, Text, View, StyleSheet } from "react-native";
import { apiFetch } from "../../src/api";
import { useMobileTheme } from "../../src/theme/ThemeContext";

type Notification = { id: string; title: string; body: string; deepLink?: string | null; readAt: string | null; createdAt: string };

export default function NotificationsTab() {
  useMobileTheme();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [workingId, setWorkingId] = useState("");

  const refresh = useCallback(() => {
    setLoading(true);
    apiFetch<Notification[]>("/api/v1/notifications?limit=50")
      .then((data) => { setItems(data); setError(""); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Gagal"))
      .finally(() => setLoading(false));
  }, []);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  async function readAll() {
    setWorkingId("all");
    setError("");
    try {
      await apiFetch("/api/v1/notifications/read-all", { method: "POST", body: "{}" });
      refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Gagal memperbarui notifikasi."); }
    finally { setWorkingId(""); }
  }

  async function openNotification(item: Notification) {
    setWorkingId(item.id);
    setError("");
    try {
      if (!item.readAt) await apiFetch(`/api/v1/notifications/${encodeURIComponent(item.id)}/read`, { method: "POST", body: "{}" });
      setItems((old) => old.map((row) => row.id === item.id ? { ...row, readAt: row.readAt ?? new Date().toISOString() } : row));
      if (item.deepLink) {
        const path = item.deepLink.startsWith("/") ? item.deepLink : `/${item.deepLink}`;
        if (path.startsWith("/(tabs)/") || path.startsWith("/customers/")) await Linking.openURL(`nka-dms://${path.replace(/^\//, "")}`);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Notifikasi tidak dapat dibuka."); }
    finally { setWorkingId(""); }
  }

  return (
    <View style={resolveMobileStyle(styles.box)}>
      <Text style={resolveMobileStyle(styles.title)}>Notifikasi</Text>
      <Button title={workingId === "all" ? "Memperbarui…" : "Tandai semua dibaca"} onPress={() => void readAll()} disabled={workingId !== ""} color="#047857" />
      {loading ? <ThemedActivityIndicator color="#047857" /> : null}
      {error ? <Text style={resolveMobileStyle(styles.error)}>{error}</Text> : null}
      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        renderItem={({ item }) => (
          <Pressable onPress={() => void openNotification(item)} disabled={workingId !== ""} accessibilityRole="button" accessibilityLabel={`Buka notifikasi ${item.title}`} style={[resolveMobileStyle(styles.row), !item.readAt && resolveMobileStyle(styles.unread)]}>
            <Text style={resolveMobileStyle(styles.name)}>{item.title}</Text>
            <Text style={resolveMobileStyle(styles.body)}>{item.body}</Text>
            {workingId === item.id ? <ThemedActivityIndicator color="#047857" /> : null}
          </Pressable>
        )}
        ListEmptyComponent={!loading ? <Text style={resolveMobileStyle(styles.body)}>Tidak ada notifikasi.</Text> : null}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, padding: 16, backgroundColor: "#ecfdf5", gap: 8 },
  title: { fontSize: 20, fontWeight: "700", color: "#047857" },
  row: { backgroundColor: "#fff", borderRadius: 12, padding: 12, marginBottom: 8 },
  unread: { borderLeftWidth: 4, borderLeftColor: "#f97316" },
  name: { fontWeight: "700", color: "#0f172a" },
  body: { fontSize: 13, color: "#64748b", marginTop: 4 },
  empty: { color: "#64748b", fontSize: 13 },
  error: { color: "#b91c1c" },
});
