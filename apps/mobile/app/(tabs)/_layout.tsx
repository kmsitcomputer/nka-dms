import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSession } from "../../src/session/SessionContext";
import { AppLoading } from "../../src/ui/AppLoading";
import { useMobileTheme } from "../../src/theme/ThemeContext";

export default function TabsLayout() {
  const { user, loading } = useSession();
  const { dark } = useMobileTheme();
  const partner = user?.roleCode === "PARTNER";
  const retail = user?.roleCode === "SALES_RETAIL";
  if (loading) {
    return <AppLoading label="Memuat akun…" />;
  }

  return (
    <Tabs
      screenOptions={{
        sceneStyle: { backgroundColor: dark ? "#071811" : "#ecfdf5" },
        headerTintColor: "#fef3c7",
        headerStyle: { backgroundColor: "#064e3b" },
        tabBarStyle: { backgroundColor: "#022c22", borderTopColor: "#d4af37", height: 66, paddingTop: 5, paddingBottom: 5 },
        tabBarActiveTintColor: "#fbbf24",
        tabBarInactiveTintColor: "#94a3b8",
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
      }}
    >
      <Tabs.Screen name="home" options={{ title: "Beranda", tabBarLabel: "Beranda", headerShown: false, tabBarAccessibilityLabel: "Beranda", tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "home" : "home-outline"} size={22} color={color} /> }} />
      <Tabs.Screen name="catalog" options={{ title: user?.roleCode === "PARTNER" ? "Katalog" : "Produk", tabBarLabel: user?.roleCode === "PARTNER" ? "Katalog" : "Produk", tabBarAccessibilityLabel: user?.roleCode === "PARTNER" ? "Katalog produk" : "Produk", tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "cube" : "cube-outline"} size={22} color={color} /> }} />
      <Tabs.Screen name="orders" options={{ href: partner ? undefined : null, title: partner ? "Pesanan saya" : "Pesanan Mitra", tabBarLabel: "Pesanan", tabBarAccessibilityLabel: partner ? "Pesanan saya" : "Pesanan Mitra", tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "receipt" : "receipt-outline"} size={22} color={color} /> }} />
      <Tabs.Screen name="returns" options={{ href: retail ? null : undefined, title: "Retur", tabBarLabel: "Retur", tabBarAccessibilityLabel: "Retur dan penukaran", tabBarIcon: ({ color }) => <Ionicons name="swap-horizontal-outline" size={22} color={color} /> }} />
      <Tabs.Screen name="more" options={{ href: partner ? null : undefined, title: "Menu", tabBarLabel: "Menu", tabBarAccessibilityLabel: "Menu semua fitur", tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "grid" : "grid-outline"} size={22} color={color} /> }} />
      <Tabs.Screen name="sync" options={{ title: "Akun & Sinkronisasi", tabBarLabel: partner ? "Profil" : "Akun", tabBarAccessibilityLabel: "Akun dan sinkronisasi", tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "person-circle" : "person-circle-outline"} size={22} color={color} /> }} />
      <Tabs.Screen name="account" options={{ href: null, title: "Profil & keamanan" }} />
      <Tabs.Screen name="customers" options={{ href: null, title: "Pelanggan" }} />
      <Tabs.Screen name="sales" options={{ href: null, title: "Penjualan", headerShown: false }} />
      <Tabs.Screen name="field" options={{ href: null, title: "Peta & kunjungan" }} />
      <Tabs.Screen name="route-plan" options={{ href: null, title: "Rencana rute" }} />
      <Tabs.Screen name="manifest" options={{ href: null, title: "Manifest" }} />
      <Tabs.Screen name="inventory" options={{ href: null, title: "Persediaan" }} />
      <Tabs.Screen name="notifications" options={{ href: null, title: "Notifikasi" }} />
      <Tabs.Screen name="offline" options={{ href: null, title: "BIOP & Retur" }} />
      <Tabs.Screen name="reports" options={{ href: null, title: "Laporan" }} />
    </Tabs>
  );
}
