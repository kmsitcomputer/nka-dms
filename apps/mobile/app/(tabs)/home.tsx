import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { Button, View, StyleSheet, Text } from "react-native";
import { apiFetch, cacheCurrentUser, getCachedCurrentUser, getCurrentUser, type UserContext } from "../../src/api";
import { MobileDashboard } from "../../src/dashboard/MobileDashboard";
import { synchronizeOfflineData } from "../../src/offline/sync";
import { AppLoading } from "../../src/ui/AppLoading";
import { useMobileTheme } from "../../src/theme/ThemeContext";

export default function HomeTab() {
  useMobileTheme();
  const [user, setUser] = useState<UserContext | null>(null);
  const [metrics, setMetrics] = useState<Record<string, unknown>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void (async () => {
      try {
        let me: UserContext;
        try {
          me = await getCurrentUser();
          await cacheCurrentUser(me);
        } catch (error) {
          const cached = await getCachedCurrentUser();
          if (!cached) throw error;
          me = cached;
          if (active) {
            setUser(me);
            setMetrics({ connectionStatus: "offline" });
          }
          return;
        }
        if (!active) return;
        setUser(me);
        void synchronizeOfflineData().catch(() => undefined);
        const dash =
          me.roleCode === "CENTRAL" ? "central" :
          me.roleCode === "BRANCH_ADMIN" ? "admin" :
          me.roleCode === "BRANCH_OWNER" ? "branch" :
          me.roleCode === "WAREHOUSE" ? "warehouse" :
          ["SALES", "SALES_RETAIL"].includes(me.roleCode) ? "sales" : "partner";
        const data = await apiFetch<Record<string, unknown>>(`/api/v1/dashboard/${dash}`);
        if (me.roleCode === "SALES") {
          const [customerResult, visitResult] = await Promise.all([
            apiFetch<Array<Record<string, unknown>>>("/api/v1/customers/map").then((value) => ({ value, error: "" })).catch((e: unknown) => ({ value: [], error: e instanceof Error ? e.message : "Pelanggan tidak dapat dimuat." })),
            apiFetch<Array<Record<string, unknown>>>("/api/v1/visits").then((value) => ({ value, error: "" })).catch((e: unknown) => ({ value: [], error: e instanceof Error ? e.message : "Kunjungan tidak dapat dimuat." })),
          ]);
          data.customerPins = customerResult.value;
          data.customerPinsError = customerResult.error;
          data.fieldVisits = visitResult.value;
          data.fieldVisitsError = visitResult.error;
        }
        if (me.roleCode === "PARTNER") {
          const [catalogResult, orderResult] = await Promise.all([
            apiFetch<Array<Record<string, unknown>>>("/api/v1/pricing/catalog")
              .then((value) => ({ value, error: "" }))
              .catch((e: unknown) => ({ value: [], error: e instanceof Error ? e.message : "Katalog harga tidak dapat dimuat." })),
            apiFetch<Array<Record<string, unknown>>>("/api/v1/partner-orders")
              .then((value) => ({ value, error: "" }))
              .catch((e: unknown) => ({ value: [], error: e instanceof Error ? e.message : "Status pesanan tidak dapat dimuat." })),
          ]);
          data.partnerCatalog = catalogResult.value;
          data.partnerCatalogError = catalogResult.error;
          data.partnerOrdersError = orderResult.error;
          data.partnerLatestOrder = orderResult.value
            .filter((item) => typeof item.submittedAt === "string")
            .sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)))[0] ?? null;
        }
        if (active) setMetrics(data);
      } catch (e: unknown) {
        const cached = await getCachedCurrentUser().catch(() => null);
        if (active && cached) {
          setUser(cached);
          setMetrics({ connectionStatus: "offline" });
          setError("");
        } else if (active) setError(e instanceof Error ? e.message : "Sesi tidak valid");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []));

  if (loading) return <AppLoading label="Memuat ringkasan…" />;
  if (error || !user) return <View style={resolveMobileStyle(styles.box)}><Text style={resolveMobileStyle(styles.error)}>{error || "Sesi tidak tersedia"}</Text><Button title="Masuk" onPress={() => router.replace("/login")} /></View>;

  return (
    <View style={{ flex: 1 }}>
      <MobileDashboard user={user} metrics={metrics} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#ecfdf5" },
  error: { color: "#b91c1c", marginBottom: 12 },
});
