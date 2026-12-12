import { resolveMobileStyle } from "../theme/resolveMobileStyle";
import { useEffect, useState } from "react";
import { Image, Platform, ScrollView, Text, TextInput, View, StyleSheet, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Camera, CircleLayer, MapView, ShapeSource, SymbolLayer } from "@maplibre/maplibre-react-native";
import { API_BASE, apiFetch, getToken, type UserContext } from "../api";
import { ProductImage } from "../ui/ProductImage";
import { useMobileTheme } from "../theme/ThemeContext";
import { MAP_STYLE_DARK, MAP_STYLE_LIGHT } from "../maps/styles";

const fmt = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);
const num = (n: number) => new Intl.NumberFormat("id-ID").format(n);

type BranchShare = { code: string; name: string; salesIdr: number };
type BranchOption = { code: string; name: string };
type RecentActivity = { action: string; entityType: string; at: string };
type MonthlyPoint = { period: string; salesIdr: number; salesPCS: number };
type CategoryPoint = { name: string; salesIdr: number };
type BranchLocation = { code: string; name: string; latitude: number; longitude: number };
type BranchTopProduct = { id: string; sku: string; name: string; qtyPCS: number; salesIdr: number };
type StockMovementPoint = { day: string; inboundPCS: number; outboundPCS: number };
type StockMovement = { id: string; sku: string; name: string; qtyPCS: number; movementType: string; createdAt: string };
type CustomerPin = { id: string; name: string; phone: string; latitude?: number; longitude?: number };
type FieldVisit = { id: string; customerName: string; checkInAt: string | null; checkOutAt: string | null; gpsWarningReason?: string | null };
type SalesDailyPoint = { day: string; salesIdr: number; salesPCS: number; transactionCount: number };
type PartnerOrder = { id: string; orderNumber: string; status: string; submittedAt: string };

export function MobileDashboard({ user, metrics }: { user: UserContext; metrics: Record<string, unknown> }) {
  const router = useRouter();
  const { dark } = useMobileTheme();
  const role = user.roleCode;
  const [centralMetrics, setCentralMetrics] = useState<Record<string, unknown> | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState(jakartaMonth());
  const [periodInput, setPeriodInput] = useState(jakartaMonth());
  const [selectedBranchCode, setSelectedBranchCode] = useState("");
  const [centralFilterLoading, setCentralFilterLoading] = useState(false);
  const [centralFilterError, setCentralFilterError] = useState("");
  const dashboardMetrics = role === "CENTRAL" && centralMetrics ? centralMetrics : metrics;
  const metric = (key: string) => typeof dashboardMetrics[key] === "number" ? dashboardMetrics[key] as number : 0;
  const branchShare = Array.isArray(dashboardMetrics.branchShare) ? dashboardMetrics.branchShare.filter(isBranchShare) : [];
  const recentActivity = Array.isArray(dashboardMetrics.recentActivity) ? dashboardMetrics.recentActivity.filter(isRecentActivity) : [];
  const monthlyTrend = Array.isArray(dashboardMetrics.monthlyTrend) ? dashboardMetrics.monthlyTrend.filter(isMonthlyPoint) : [];
  const categorySales = Array.isArray(dashboardMetrics.categorySales) ? dashboardMetrics.categorySales.filter(isCategoryPoint) : [];
  const branchLocations = Array.isArray(dashboardMetrics.branchLocations) ? dashboardMetrics.branchLocations.filter(isBranchLocation) : [];
  const branchTopProducts = Array.isArray(metrics.topProducts) ? metrics.topProducts.filter(isBranchTopProduct) : [];
  const movementTrend = Array.isArray(metrics.movementTrend) ? metrics.movementTrend.filter(isStockMovementPoint) : [];
  const recentMovements = Array.isArray(metrics.recentMovements) ? metrics.recentMovements.filter(isStockMovement) : [];
  const customerPins = Array.isArray(metrics.customerPins) ? metrics.customerPins.filter(isCustomerPin) : [];
  const fieldVisits = Array.isArray(metrics.fieldVisits) ? metrics.fieldVisits.filter(isFieldVisit) : [];
  const salesDailyTrend = Array.isArray(metrics.dailyTrend) ? metrics.dailyTrend.filter(isSalesDailyPoint) : [];
  const partnerCatalog = Array.isArray(metrics.partnerCatalog) ? metrics.partnerCatalog.filter(isPartnerCatalogItem) : [];
  const partnerCatalogError = typeof metrics.partnerCatalogError === "string" ? metrics.partnerCatalogError : "";
  const partnerLatestOrder = isPartnerOrder(metrics.partnerLatestOrder) ? metrics.partnerLatestOrder : null;
  const partnerOrdersError = typeof metrics.partnerOrdersError === "string" ? metrics.partnerOrdersError : "";

  useEffect(() => {
    if (role !== "CENTRAL") return;
    let active = true;
    const params = new URLSearchParams({ period: selectedPeriod });
    if (selectedBranchCode) params.set("branchCode", selectedBranchCode);
    setCentralFilterLoading(true);
    setCentralFilterError("");
    void apiFetch<Record<string, unknown>>(`/api/v1/dashboard/central?${params.toString()}`)
      .then((data) => { if (active) setCentralMetrics(data); })
      .catch((error: unknown) => { if (active) setCentralFilterError(error instanceof Error ? error.message : "Ringkasan filter tidak dapat dimuat."); })
      .finally(() => { if (active) setCentralFilterLoading(false); });
    return () => { active = false; };
  }, [role, selectedPeriod, selectedBranchCode]);

  const centralBranchOptions = Array.isArray(dashboardMetrics.branchOptions)
    ? dashboardMetrics.branchOptions.filter(isBranchOption)
    : [];

  const title =
    role === "CENTRAL" ? "Executive Command Center" :
    role === "BRANCH_OWNER" ? "Business Performance" :
    role === "BRANCH_ADMIN" ? "Financial Operations" :
    role === "WAREHOUSE" ? "Smart Inventory" :
    role === "SALES" ? "Sales Toko" : role === "SALES_RETAIL" ? "Sales Retail" : "Premium B2B";

  const kpis: Array<{ label: string; value: number; money?: boolean; pcs?: boolean; icon: keyof typeof Ionicons.glyphMap; tone: string }> =
    role === "CENTRAL" ? [
      { label: "Omzet Distribusi", value: metric("salesIdr"), money: true, icon: "cash-outline", tone: "#07834d" },
      { label: "Total Penjualan", value: metric("salesPCS"), pcs: true, icon: "cart-outline", tone: "#e98213" },
      { label: "Jumlah Cabang", value: metric("branches"), icon: "business-outline", tone: "#d9a900" },
      { label: "Total Sales Aktif", value: metric("activeSales"), icon: "people-outline", tone: "#07834d" },
    ] : role === "BRANCH_OWNER" ? [
      { label: "Omzet cabang", value: metric("salesIdr"), money: true, icon: "cash-outline", tone: "#07834d" },
      { label: "Transaksi final", value: metric("transactionCount"), icon: "receipt-outline", tone: "#e98213" },
      { label: "Pelanggan", value: metric("customers"), icon: "people-outline", tone: "#d9a900" },
      { label: "Produk aktif", value: metric("activeProducts"), icon: "cube-outline", tone: "#07834d" },
    ] : role === "BRANCH_ADMIN" ? [
      { label: "Verifikasi", value: metric("pendingVerifications"), icon: "checkmark-done-outline", tone: "#07834d" },
      { label: "BIOP menunggu", value: metric("pendingBiop"), icon: "wallet-outline", tone: "#e98213" },
      { label: "Setoran Sales", value: metric("pendingSalesRemittances"), icon: "card-outline", tone: "#d9a900" },
      { label: "Final hari ini", value: metric("todayFinalizedTransactions"), icon: "receipt-outline", tone: "#07834d" },
    ] : role === "WAREHOUSE" ? [
      { label: "SKU tersedia", value: metric("stockedProducts"), icon: "cube-outline", tone: "#07834d" },
      { label: "Stok (PCS)", value: metric("stockPCS"), icon: "layers-outline", tone: "#e98213" },
    ] : role === "SALES" || role === "SALES_RETAIL" ? [
      { label: "Penjualan hari ini", value: metric("todaySubtotalIdr"), money: true, icon: "cart-outline", tone: "#07834d" },
      ...(role === "SALES" ? [{ label: "Kunjungan", value: metric("visitsToday"), icon: "people-outline" as const, tone: "#d9a900" }, { label: "Order mitra", value: metric("pendingPartnerOrders"), icon: "cube-outline" as const, tone: "#e98213" }] : [{ label: "Transaksi final", value: metric("transactionCount"), icon: "receipt-outline" as const, tone: "#d9a900" }]),
      { label: "Total omzet", value: metric("subtotalIdr"), money: true, icon: "trending-up-outline", tone: "#07834d" },
    ] : [
      { label: "Pesanan", value: metric("orders"), icon: "receipt-outline", tone: "#07834d" },
      { label: "Pesanan berjalan", value: metric("pendingOrders"), icon: "time-outline", tone: "#e98213" },
    ];

  const quickActions: Array<{ label: string; icon: keyof typeof Ionicons.glyphMap; path: string; tone: string }> = role === "SALES" ? [
    { label: "Peta & rute", icon: "map-outline" as const, path: "field", tone: "#07834d" },
    { label: "Pelanggan", icon: "people-outline" as const, path: "customers", tone: "#e98213" },
    { label: "Buat pesanan", icon: "cart-outline" as const, path: "sales", tone: "#d9a900" },
    { label: "Manifest", icon: "clipboard-outline" as const, path: "manifest", tone: "#07834d" },
    { label: "Setoran Sales", icon: "cash-outline" as const, path: "/remittances", tone: "#d9a900" },
  ] : role === "SALES_RETAIL" ? [
    { label: "Katalog produk", icon: "cube-outline" as const, path: "catalog", tone: "#07834d" },
    { label: "Buat penjualan", icon: "cart-outline" as const, path: "sales", tone: "#e98213" },
    { label: "Manifest", icon: "clipboard-outline" as const, path: "manifest", tone: "#d9a900" },
    { label: "Setoran", icon: "cash-outline" as const, path: "/remittances", tone: "#07834d" },
  ] : role === "PARTNER" ? [
    { label: "Katalog produk", icon: "storefront-outline" as const, path: "catalog", tone: "#07834d" },
    { label: "Pesanan saya", icon: "receipt-outline" as const, path: "orders", tone: "#e98213" },
  ] : role === "CENTRAL" ? [
    { label: "Produk & katalog", icon: "cube-outline" as const, path: "catalog", tone: "#07834d" },
    { label: "Persediaan", icon: "layers-outline" as const, path: "inventory", tone: "#d9a900" },
    { label: "BIOP", icon: "wallet-outline" as const, path: "/biop", tone: "#e98213" },
    { label: "Akun & sinkronisasi", icon: "sync-outline" as const, path: "sync", tone: "#e98213" },
    { label: "Setoran & rekonsiliasi", icon: "cash-outline" as const, path: "/remittances", tone: "#d9a900" },
  ] : role === "BRANCH_OWNER" ? [
    { label: "Penjualan", icon: "receipt-outline" as const, path: "sales", tone: "#07834d" },
    { label: "Persediaan cabang", icon: "layers-outline" as const, path: "inventory", tone: "#d9a900" },
    { label: "Pelanggan", icon: "people-outline" as const, path: "customers", tone: "#e98213" },
    { label: "Manifest", icon: "clipboard-outline" as const, path: "manifest", tone: "#d9a900" },
    { label: "Setoran cabang", icon: "cash-outline" as const, path: "/remittances", tone: "#07834d" },
  ] : role === "BRANCH_ADMIN" ? [
    { label: "Penjualan", icon: "receipt-outline" as const, path: "sales", tone: "#07834d" },
    { label: "Persediaan cabang", icon: "layers-outline" as const, path: "inventory", tone: "#d9a900" },
    { label: "Akun & sinkronisasi", icon: "sync-outline" as const, path: "sync", tone: "#e98213" },
    { label: "Manifest", icon: "clipboard-outline" as const, path: "manifest", tone: "#d9a900" },
    { label: "Setoran & rekonsiliasi", icon: "cash-outline" as const, path: "/remittances", tone: "#07834d" },
  ] : role === "WAREHOUSE" ? [
    { label: "Persediaan", icon: "layers-outline" as const, path: "inventory", tone: "#07834d" },
    { label: "Produk & katalog", icon: "cube-outline" as const, path: "catalog", tone: "#e98213" },
    { label: "Manifest", icon: "clipboard-outline" as const, path: "manifest", tone: "#e98213" },
    { label: "Akun & sinkronisasi", icon: "sync-outline" as const, path: "sync", tone: "#e98213" },
  ] : [
    { label: "Pelanggan", icon: "people-outline" as const, path: "customers", tone: "#07834d" },
    { label: "Status sinkronisasi", icon: "sync-outline" as const, path: "sync", tone: "#e98213" },
  ];
  if (role !== "SALES_RETAIL") quickActions.push({ label: "Retur", icon: "swap-horizontal-outline", path: "returns", tone: "#d9a900" });

  return (
    <SafeAreaView style={{ flex: 1 }} edges={Platform.OS === "ios" ? ["top"] : []}>
      <ScrollView contentContainerStyle={[resolveMobileStyle(styles.scroll), { backgroundColor: dark ? "#071b16" : "#f2f7f4" }]}>
      <View style={[resolveMobileStyle(styles.topbar), { backgroundColor: dark ? "#063c2d" : "#fff" }]}>
        <Image source={require("../../assets/NKA-Logo-Resmi.png")} style={resolveMobileStyle(styles.logo)} resizeMode="contain" accessibilityLabel="Niaga Kita Abadi" />
        <View style={resolveMobileStyle(styles.topbarUser)}><Text numberOfLines={1} style={[resolveMobileStyle(styles.userName), { color: dark ? "#f8fafc" : "#0f172a" }]}>{user.fullName}</Text><Text style={resolveMobileStyle(styles.sub)}>{role.replace("_", " ")} · {user.branchCode || "Pusat"}</Text></View>
      </View>
      <View style={resolveMobileStyle(styles.hero)}><Text style={resolveMobileStyle(styles.title)}>{title}</Text><Text style={resolveMobileStyle(styles.greeting)}>Selamat datang kembali</Text></View>
      {metrics.connectionStatus === "offline" ? <View style={resolveMobileStyle(styles.offlineNotice)}><Ionicons name="cloud-offline-outline" size={17} color="#92400e" /><Text style={resolveMobileStyle(styles.offlineText)}>Offline · ringkasan memakai cache terakhir; data baru tersimpan di perangkat.</Text></View> : null}
      {role === "CENTRAL" ? <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
        <Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Filter dashboard</Text>
        <Text style={resolveMobileStyle(styles.widgetSubtitle)}>Pilih periode dan cabang untuk memperbarui omzet, stok, fee, kunjungan tertunda, dan grafik.</Text>
        <Text style={[resolveMobileStyle(styles.filterLabel), { color: dark ? "#cbd5e1" : "#475569" }]}>Periode laporan (YYYY-MM)</Text>
        <View style={resolveMobileStyle(styles.filterRow)}>
          <TextInput accessibilityLabel="Periode dashboard Pusat" value={periodInput} onChangeText={setPeriodInput} placeholder="YYYY-MM" maxLength={7} keyboardType="numbers-and-punctuation" style={[resolveMobileStyle(styles.filterInput), { color: dark ? "#f8fafc" : "#0f172a", borderColor: dark ? "#315445" : "#cfe4d9" }]} />
          <Pressable accessibilityRole="button" onPress={() => { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(periodInput)) setSelectedPeriod(periodInput); else setCentralFilterError("Periode harus berformat YYYY-MM."); }} style={resolveMobileStyle(styles.filterApply)}><Text style={resolveMobileStyle(styles.filterApplyText)}>Terapkan</Text></Pressable>
        </View>
        <Text style={[resolveMobileStyle(styles.filterLabel), { color: dark ? "#cbd5e1" : "#475569" }]}>Cabang</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={resolveMobileStyle(styles.filterChips)}>
          {[{ code: "", name: "Seluruh cabang" }, ...centralBranchOptions].map((branch) => <Pressable key={branch.code || "all"} accessibilityRole="button" accessibilityState={{ selected: selectedBranchCode === branch.code }} onPress={() => setSelectedBranchCode(branch.code)} style={[resolveMobileStyle(styles.filterChip), { backgroundColor: selectedBranchCode === branch.code ? "#07834d" : dark ? "#17382c" : "#f1f8f4", borderColor: selectedBranchCode === branch.code ? "#07834d" : dark ? "#315445" : "#cfe4d9" }]}><Text style={[resolveMobileStyle(styles.filterChipText), { color: selectedBranchCode === branch.code ? "#fff" : dark ? "#e2e8f0" : "#164e39" }]}>{branch.name}</Text></Pressable>)}
        </ScrollView>
        {centralFilterLoading ? <Text style={resolveMobileStyle(styles.widgetSubtitle)}>Memperbarui dashboard…</Text> : null}
        {centralFilterError ? <Text accessibilityRole="alert" style={{ color: dark ? "#fca5a5" : "#b91c1c", fontSize: 12 }}>{centralFilterError}</Text> : null}
      </View> : null}
      <Text style={[resolveMobileStyle(styles.sectionTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Ringkasan hari ini</Text>
      <View style={resolveMobileStyle(styles.grid)}>
        {kpis.map((item) => (
          <View key={item.label} style={[resolveMobileStyle(styles.card), { backgroundColor: role === "CENTRAL" ? item.tone : dark ? "#10271f" : "#fff", borderColor: item.tone }]}>
            <View style={[resolveMobileStyle(styles.iconBox), { backgroundColor: role === "CENTRAL" ? "rgba(255,255,255,0.18)" : item.tone }]}><Ionicons name={item.icon} color="#fff" size={18} /></View>
            <Text style={[resolveMobileStyle(styles.cardLabel), { color: role === "CENTRAL" ? "#fff" : dark ? "#cbd5e1" : "#64748b" }]}>{item.label}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[resolveMobileStyle(styles.cardValue), { color: role === "CENTRAL" ? "#fff" : dark ? "#f8fafc" : "#0f172a" }]}>{item.money ? compactIdr(item.value) : item.pcs ? `${num(item.value)} PCS` : num(item.value)}</Text>
          </View>
        ))}
      </View>
      {role === "SALES" ? <>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <View style={resolveMobileStyle(styles.widgetHeading)}><View><Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Peta pelanggan dan rute hari ini</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>{metrics.customerPinsError ? "Data pelanggan tidak dapat dimuat" : `${customerPins.filter((pin) => pin.latitude != null && pin.longitude != null).length} pelanggan berkoordinat`}</Text></View><Ionicons name="map-outline" size={20} color="#07834d" /></View>
          <MobileCustomerMap pins={customerPins} dark={dark} />
          {metrics.customerPinsError ? <Text style={resolveMobileStyle(styles.widgetEmpty)}>{String(metrics.customerPinsError)}</Text> : customerPins.every((pin) => pin.latitude == null || pin.longitude == null) ? <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada pelanggan dengan koordinat tersimpan. Peta menampilkan area Bandung sebagai konteks.</Text> : null}
          <Pressable accessibilityRole="button" onPress={() => router.push("/(tabs)/field" as never)} style={({ pressed }) => [resolveMobileStyle(styles.mapAction), { opacity: pressed ? 0.75 : 1 }]}><Ionicons name="navigate-outline" color="#fff" size={17} /><Text style={resolveMobileStyle(styles.mapActionText)}>Buka peta, rute & kunjungan</Text><Ionicons name="arrow-forward" color="#fff" size={16} /></Pressable>
        </View>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <View style={resolveMobileStyle(styles.widgetHeading)}><View><Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Performa penjualan · 7 hari</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>Omzet dan jumlah PCS dari transaksi final</Text></View><Ionicons name="trending-up-outline" size={20} color="#07834d" /></View>
          {salesDailyTrend.some((point) => point.salesIdr || point.salesPCS) ? <View style={resolveMobileStyle(styles.chart)} accessibilityLabel="Grafik omzet dan penjualan Sales selama tujuh hari">
            {salesDailyTrend.map((point) => { const max = Math.max(...salesDailyTrend.map((row) => row.salesIdr), 1); const height = Math.max(point.salesIdr ? 3 : 0, Math.round(point.salesIdr / max * 88)); return <View key={point.day} style={resolveMobileStyle(styles.chartColumn)}><View style={resolveMobileStyle(styles.chartBarArea)}><View style={[resolveMobileStyle(styles.chartBar), { height }]} /></View><Text style={resolveMobileStyle(styles.chartLabel)}>{point.day.slice(5)}</Text><Text style={resolveMobileStyle(styles.chartValue)}>{compactIdr(point.salesIdr)}</Text></View>; })}
          </View> : <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada transaksi final dalam tujuh hari terakhir.</Text>}
        </View>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <View style={resolveMobileStyle(styles.widgetHeading)}><Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Kunjungan terakhir</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>{metrics.fieldVisitsError ? "Data gagal dimuat" : `${num(fieldVisits.length)} tercatat`}</Text></View>
          {metrics.fieldVisitsError ? <Text style={resolveMobileStyle(styles.widgetEmpty)}>{String(metrics.fieldVisitsError)}</Text> : fieldVisits.length ? fieldVisits.slice(0, 4).map((visit) => <Pressable key={visit.id} accessibilityRole="button" onPress={() => router.push("/(tabs)/field" as never)} style={resolveMobileStyle(styles.activityRow)}><View style={[resolveMobileStyle(styles.activityDot), { backgroundColor: visit.checkOutAt ? "#07834d" : "#e98213" }]} /><View style={resolveMobileStyle(styles.activityText)}><Text numberOfLines={1} style={[resolveMobileStyle(styles.activityLabel), { color: dark ? "#f8fafc" : "#0f172a" }]}>{visit.customerName}</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>{visit.checkInAt ? formatDate(visit.checkInAt) : "Waktu tidak tersedia"}{visit.gpsWarningReason ? ` · ${visit.gpsWarningReason}` : ""}</Text></View><Ionicons name="chevron-forward" size={16} color="#94a3b8" /></Pressable>) : <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada kunjungan yang tercatat.</Text>}
        </View>
      </> : role === "SALES_RETAIL" ? <>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <View style={resolveMobileStyle(styles.widgetHeading)}><View><Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Penjualan Retail · 7 hari</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>Transaksi akun ini · harga katalog resmi</Text></View><Ionicons name="trending-up-outline" size={20} color="#07834d" /></View>
          {salesDailyTrend.some((point) => point.salesIdr || point.salesPCS) ? <View style={resolveMobileStyle(styles.chart)} accessibilityLabel="Grafik penjualan Retail selama tujuh hari">
            {salesDailyTrend.map((point) => { const max = Math.max(...salesDailyTrend.map((row) => row.salesIdr), 1); const height = Math.max(point.salesIdr ? 3 : 0, Math.round(point.salesIdr / max * 88)); return <View key={point.day} style={resolveMobileStyle(styles.chartColumn)}><View style={resolveMobileStyle(styles.chartBarArea)}><View style={[resolveMobileStyle(styles.chartBar), { height }]} /></View><Text style={resolveMobileStyle(styles.chartLabel)}>{point.day.slice(5)}</Text><Text style={resolveMobileStyle(styles.chartValue)}>{compactIdr(point.salesIdr)}</Text></View>; })}
          </View> : <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada transaksi final dalam tujuh hari terakhir.</Text>}
        </View>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}><Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Transaksi langsung ke cabang</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>Nama toko dan data konsumen tidak dicatat. Harga memakai katalog NKA. Gunakan Manifest untuk melihat barang dibawa dan rekonsiliasi Gudang.</Text></View>
      </> : role === "CENTRAL" ? <>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <View style={resolveMobileStyle(styles.widgetHeading)}><View><Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Tren distribusi</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>Omzet dan penjualan · 12 bulan</Text></View><Ionicons name="trending-up-outline" size={20} color="#07834d" /></View>
          {monthlyTrend.some((point) => point.salesIdr > 0 || point.salesPCS > 0) ? <View style={resolveMobileStyle(styles.chart)} accessibilityLabel="Grafik tren omzet dan penjualan 12 bulan">
            {monthlyTrend.map((point) => {
              const max = Math.max(...monthlyTrend.map((item) => item.salesIdr), 1);
              const height = Math.max(3, Math.round((point.salesIdr / max) * 92));
              return <View key={point.period} style={resolveMobileStyle(styles.chartColumn)}>
                <View style={resolveMobileStyle(styles.chartBarArea)}><View style={[resolveMobileStyle(styles.chartBar), { height }]} /><View style={[resolveMobileStyle(styles.chartDot), { bottom: Math.max(2, Math.round((point.salesPCS / Math.max(...monthlyTrend.map((item) => item.salesPCS), 1)) * 72)) }]} /></View>
                <Text style={resolveMobileStyle(styles.chartLabel)}>{point.period.slice(5)}</Text>
              </View>;
            })}
          </View> : <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada transaksi final dalam 12 bulan terakhir.</Text>}
          <View style={resolveMobileStyle(styles.legend)}><View style={resolveMobileStyle(styles.legendItem)}><View style={resolveMobileStyle(styles.legendBar)} /><Text style={resolveMobileStyle(styles.legendText)}>Omzet</Text></View><View style={resolveMobileStyle(styles.legendItem)}><View style={resolveMobileStyle(styles.legendDot)} /><Text style={resolveMobileStyle(styles.legendText)}>Penjualan (PCS)</Text></View></View>
        </View>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Top cabang berdasarkan omzet</Text>
          {branchShare.length === 0 ? <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada data omzet cabang.</Text> : branchShare.slice(0, 3).map((branch, index) => {
            const maxSales = Math.max(...branchShare.map((item) => item.salesIdr), 0);
            const share = maxSales > 0 ? Math.max(4, Math.round((branch.salesIdr / maxSales) * 100)) : 0;
            return <View key={branch.code} style={resolveMobileStyle(styles.branchRow)}>
              <View style={resolveMobileStyle(styles.branchLabel)}><Text style={resolveMobileStyle(styles.branchRank)}>{index + 1}</Text><Text numberOfLines={1} style={[resolveMobileStyle(styles.branchName), { color: dark ? "#f8fafc" : "#0f172a" }]}>{branch.name}</Text><Text style={resolveMobileStyle(styles.branchAmount)}>{compactIdr(branch.salesIdr)}</Text></View>
              <View style={[resolveMobileStyle(styles.barTrack), { backgroundColor: dark ? "#243b32" : "#e2e8f0" }]}><View style={[resolveMobileStyle(styles.barFill), { width: `${share}%` }]} /></View>
            </View>;
          })}
        </View>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <View style={resolveMobileStyle(styles.widgetHeading)}><View><Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Peta distribusi cabang</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>{branchLocations.length} lokasi cabang tersimpan</Text></View><Ionicons name="map-outline" size={20} color="#07834d" /></View>
          <BranchMap locations={branchLocations} dark={dark} />
          {!branchLocations.length ? <Text style={resolveMobileStyle(styles.widgetEmpty)}>Peta menampilkan area Bandung sebagai konteks. Tambahkan titik cabang pada profil untuk menampilkan lokasi distribusi.</Text> : null}
        </View>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Omzet final per kategori produk</Text>
          {categorySales.length ? categorySales.map((item) => {
            const max = Math.max(...categorySales.map((row) => row.salesIdr), 1);
            const width = item.salesIdr > 0 ? Math.max(3, Math.round(item.salesIdr / max * 100)) : 0;
            return <View key={item.name} style={resolveMobileStyle(styles.categoryRow)}>
              <View style={resolveMobileStyle(styles.categoryHeading)}><Text numberOfLines={1} style={[resolveMobileStyle(styles.categoryName), { color: dark ? "#f8fafc" : "#0f172a" }]}>{item.name}</Text><Text style={resolveMobileStyle(styles.branchAmount)}>{compactIdr(item.salesIdr)}</Text></View>
              <View style={[resolveMobileStyle(styles.barTrack), { backgroundColor: dark ? "#243b32" : "#e2e8f0" }]}><View style={[resolveMobileStyle(styles.barFill), { width: `${width}%` }]} /></View>
            </View>;
          }) : <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada penjualan final berkategori.</Text>}
        </View>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <View style={resolveMobileStyle(styles.widgetHeading)}><Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Aktivitas terkini</Text><Ionicons name="pulse-outline" size={20} color="#e98213" /></View>
          {recentActivity.length ? recentActivity.slice(0, 6).map((activity, index) => <View key={`${activity.at}-${index}`} style={resolveMobileStyle(styles.activityRow)}>
            <View style={resolveMobileStyle(styles.activityDot)} /><View style={resolveMobileStyle(styles.activityText)}><Text style={[resolveMobileStyle(styles.activityLabel), { color: dark ? "#f8fafc" : "#0f172a" }]}>{humanize(activity.action)} · {humanize(activity.entityType)}</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>{formatDate(activity.at)}</Text></View>
          </View>) : <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada aktivitas tercatat.</Text>}
        </View>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <View style={resolveMobileStyle(styles.widgetHeading)}><Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Notifikasi & alert operasional</Text><Ionicons name="notifications-outline" size={20} color="#e98213" /></View>
          <AlertMetric label="BIOP menunggu" value={metric("pendingBiop")} dark={dark} onPress={() => router.push("/biop" as never)} />
          <AlertMetric label="Setoran Sales menunggu" value={metric("pendingSalesRemittances")} dark={dark} onPress={() => router.push("/remittances" as never)} />
          {metric("pendingBiop") === 0 && metric("pendingSalesRemittances") === 0 ? <Text style={resolveMobileStyle(styles.widgetEmpty)}>Tidak ada alert pada kategori ini.</Text> : null}
        </View>
      </> : role === "BRANCH_OWNER" ? <>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <View style={resolveMobileStyle(styles.widgetHeading)}><View><Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Tren omzet & penjualan</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>Data transaksi final · 12 bulan</Text></View><Ionicons name="trending-up-outline" size={20} color="#07834d" /></View>
          {monthlyTrend.some((point) => point.salesIdr > 0 || point.salesPCS > 0) ? <View style={resolveMobileStyle(styles.chart)} accessibilityLabel="Tren omzet dan penjualan cabang 12 bulan">
            {monthlyTrend.map((point) => { const max = Math.max(...monthlyTrend.map((row) => row.salesIdr), 1); const height = Math.max(3, Math.round(point.salesIdr / max * 92)); return <View key={point.period} style={resolveMobileStyle(styles.chartColumn)}><View style={resolveMobileStyle(styles.chartBarArea)}><View style={[resolveMobileStyle(styles.chartBar), { height }]} /><View style={[resolveMobileStyle(styles.chartDot), { bottom: Math.max(2, Math.round(point.salesPCS / Math.max(...monthlyTrend.map((row) => row.salesPCS), 1) * 72)) }]} /></View><Text style={resolveMobileStyle(styles.chartLabel)}>{point.period.slice(5)}</Text></View>; })}
          </View> : <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada transaksi final dalam 12 bulan terakhir.</Text>}
          <View style={resolveMobileStyle(styles.legend)}><View style={resolveMobileStyle(styles.legendItem)}><View style={resolveMobileStyle(styles.legendBar)} /><Text style={resolveMobileStyle(styles.legendText)}>Omzet</Text></View><View style={resolveMobileStyle(styles.legendItem)}><View style={resolveMobileStyle(styles.legendDot)} /><Text style={resolveMobileStyle(styles.legendText)}>Penjualan (PCS)</Text></View></View>
        </View>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Komposisi omzet per kategori</Text>
          {categorySales.length ? categorySales.map((item) => { const max = Math.max(...categorySales.map((row) => row.salesIdr), 1); const width = item.salesIdr > 0 ? Math.max(3, Math.round(item.salesIdr / max * 100)) : 0; return <View key={item.name} style={resolveMobileStyle(styles.categoryRow)}><View style={resolveMobileStyle(styles.categoryHeading)}><Text numberOfLines={1} style={[resolveMobileStyle(styles.categoryName), { color: dark ? "#f8fafc" : "#0f172a" }]}>{item.name}</Text><Text style={resolveMobileStyle(styles.branchAmount)}>{compactIdr(item.salesIdr)}</Text></View><View style={[resolveMobileStyle(styles.barTrack), { backgroundColor: dark ? "#243b32" : "#e2e8f0" }]}><View style={[resolveMobileStyle(styles.barFill), { width: `${width}%` }]} /></View></View>; }) : <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada penjualan final berkategori.</Text>}
        </View>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Produk terlaris · transaksi final</Text>
          {branchTopProducts.length ? branchTopProducts.map((product, index) => <View key={product.id} style={resolveMobileStyle(styles.activityRow)}><Text style={resolveMobileStyle(styles.branchRank)}>{index + 1}</Text><View style={resolveMobileStyle(styles.activityText)}><Text numberOfLines={1} style={[resolveMobileStyle(styles.activityLabel), { color: dark ? "#f8fafc" : "#0f172a" }]}>{product.name}</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>{product.sku} · {num(product.qtyPCS)} PCS · {compactIdr(product.salesIdr)}</Text></View></View>) : <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada produk pada transaksi final.</Text>}
        </View>
      </> : role === "WAREHOUSE" ? <>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <View style={resolveMobileStyle(styles.widgetHeading)}><View><Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Pergerakan stok · 7 hari</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>Jumlah pergerakan tercatat dalam PCS</Text></View><Ionicons name="bar-chart-outline" size={20} color="#07834d" /></View>
          {movementTrend.some((point) => point.inboundPCS || point.outboundPCS) ? <View style={resolveMobileStyle(styles.chart)} accessibilityLabel="Grafik pergerakan barang masuk dan keluar tujuh hari">
            {movementTrend.map((point) => { const max = Math.max(...movementTrend.map((row) => Math.max(row.inboundPCS, row.outboundPCS)), 1); const inboundHeight = Math.max(point.inboundPCS ? 3 : 0, Math.round(point.inboundPCS / max * 88)); const outboundHeight = Math.max(point.outboundPCS ? 3 : 0, Math.round(point.outboundPCS / max * 88)); return <View key={point.day} style={resolveMobileStyle(styles.chartColumn)}><View style={resolveMobileStyle(styles.movementBarArea)}><View style={[resolveMobileStyle(styles.movementBar), { height: inboundHeight, backgroundColor: "#07834d" }]} /><View style={[resolveMobileStyle(styles.movementBar), { height: outboundHeight, backgroundColor: "#f28c1b" }]} /></View><Text style={resolveMobileStyle(styles.chartLabel)}>{point.day.slice(5)}</Text></View>; })}
          </View> : <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada pergerakan stok dalam 7 hari terakhir.</Text>}
          <View style={resolveMobileStyle(styles.legend)}><View style={resolveMobileStyle(styles.legendItem)}><View style={resolveMobileStyle(styles.legendBar)} /><Text style={resolveMobileStyle(styles.legendText)}>Masuk</Text></View><View style={resolveMobileStyle(styles.legendItem)}><View style={[resolveMobileStyle(styles.legendDot), { backgroundColor: "#f28c1b" }]} /><Text style={resolveMobileStyle(styles.legendText)}>Keluar</Text></View></View>
        </View>
        <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
          <Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Aktivitas persediaan terkini</Text>
          {recentMovements.length ? recentMovements.map((movement) => <View key={movement.id} style={resolveMobileStyle(styles.activityRow)}><View style={[resolveMobileStyle(styles.activityDot), { backgroundColor: movement.qtyPCS >= 0 ? "#07834d" : "#f28c1b" }]} /><View style={resolveMobileStyle(styles.activityText)}><Text numberOfLines={1} style={[resolveMobileStyle(styles.activityLabel), { color: dark ? "#f8fafc" : "#0f172a" }]}>{movement.name}</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>{movement.sku} · {humanize(movement.movementType)} · {movement.qtyPCS > 0 ? "+" : ""}{num(movement.qtyPCS)} PCS</Text></View><Text style={resolveMobileStyle(styles.widgetSubtitle)}>{formatDate(movement.createdAt)}</Text></View>) : <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada pergerakan stok tercatat.</Text>}
        </View>
      </> : null}
      {role === "PARTNER" ? <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
        <View style={resolveMobileStyle(styles.widgetHeading)}><View><Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Katalog & harga resmi</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>{partnerCatalog.length} produk aktif dengan harga berlaku</Text></View><Ionicons name="storefront-outline" size={20} color="#07834d" /></View>
        {partnerCatalogError ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.widgetEmpty)}>Katalog belum dapat dimuat. Buka Katalog Produk untuk mencoba kembali.</Text> : partnerCatalog.length ? partnerCatalog.slice(0, 4).map((product) => <Pressable key={product.id} accessibilityRole="button" accessibilityLabel={`Buka katalog ${product.name}`} onPress={() => router.push("/(tabs)/catalog" as never)} style={[resolveMobileStyle(styles.partnerProduct), { borderColor: dark ? "#315445" : "#d6e7dc" }]}>
          <PartnerProductThumb fileId={product.photoFileId ?? null} name={product.name}/><View style={{ flex: 1, gap: 4 }}><Text numberOfLines={2} style={[resolveMobileStyle(styles.activityLabel), { color: dark ? "#f8fafc" : "#0f172a" }]}>{product.name}</Text>
          <Text style={resolveMobileStyle(styles.widgetSubtitle)}>{product.sku} · {num(product.pcsPerCarton)} PCS/karton</Text>
          <Text style={resolveMobileStyle(styles.partnerPrice)}>{fmt(product.pricePcs)} / PCS · {fmt(product.priceCarton)} / karton</Text></View>
        </Pressable>) : <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada produk aktif dengan harga efektif pada katalog.</Text>}
        <Pressable accessibilityRole="button" onPress={() => router.push("/(tabs)/catalog" as never)} style={resolveMobileStyle(styles.mapAction)}><Ionicons name="bag-handle-outline" color="#fff" size={18}/><Text style={resolveMobileStyle(styles.mapActionText)}>Buka katalog produk</Text><Ionicons name="arrow-forward" color="#fff" size={18}/></Pressable>
      </View> : null}
      {role === "PARTNER" ? <View style={[resolveMobileStyle(styles.widget), { backgroundColor: dark ? "#10271f" : "#fff" }]}>
        <View style={resolveMobileStyle(styles.widgetHeading)}><View><Text style={[resolveMobileStyle(styles.widgetTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Status pesanan terakhir</Text><Text style={resolveMobileStyle(styles.widgetSubtitle)}>Perkembangan dari pesanan toko Anda</Text></View><Ionicons name="receipt-outline" size={20} color="#e98213" /></View>
        {partnerOrdersError ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.widgetEmpty)}>Status pesanan tidak dapat dimuat. Buka Pesanan Saya untuk mencoba kembali.</Text> : partnerLatestOrder ? <Pressable accessibilityRole="button" accessibilityLabel={`Lacak pesanan ${partnerLatestOrder.orderNumber}, status ${partnerOrderStage(partnerLatestOrder.status).label}`} onPress={() => router.push("/(tabs)/orders" as never)} style={[resolveMobileStyle(styles.partnerOrderCard), { borderColor: dark ? "#315445" : "#d6e7dc" }]}>
          <View style={resolveMobileStyle(styles.widgetHeading)}><Text style={[resolveMobileStyle(styles.activityLabel), { color: dark ? "#f8fafc" : "#0f172a" }]}>{partnerLatestOrder.orderNumber}</Text><Text style={resolveMobileStyle(styles.partnerOrderBadge)}>{partnerOrderStage(partnerLatestOrder.status).label}</Text></View>
          <View style={resolveMobileStyle(styles.partnerProgress)}>{["Dibuat", "Ditugaskan", "Diproses", "Selesai"].map((stage, index) => { const active = index <= partnerOrderStage(partnerLatestOrder.status).step; return <View key={stage} style={resolveMobileStyle(styles.partnerProgressStep)}><View style={[resolveMobileStyle(styles.partnerProgressDot), { backgroundColor: active ? "#07834d" : dark ? "#38574b" : "#d7e2dc" }]} />{index < 3 ? <View style={[resolveMobileStyle(styles.partnerProgressLine), { backgroundColor: index < partnerOrderStage(partnerLatestOrder.status).step ? "#07834d" : dark ? "#38574b" : "#d7e2dc" }]} /> : null}<Text style={[resolveMobileStyle(styles.partnerProgressLabel), { color: dark ? "#cbd5e1" : "#64748b" }]}>{stage}</Text></View>; })}</View>
          <View style={resolveMobileStyle(styles.widgetHeading)}><Text style={resolveMobileStyle(styles.widgetSubtitle)}>{formatDate(partnerLatestOrder.submittedAt)}</Text><Text style={resolveMobileStyle(styles.partnerTrackLink)}>Lihat detail <Ionicons name="arrow-forward" size={13} color="#08784f" /></Text></View>
        </Pressable> : <Text style={resolveMobileStyle(styles.widgetEmpty)}>Belum ada pesanan. Pilih produk dari katalog untuk mulai berbelanja.</Text>}
        <Pressable accessibilityRole="button" onPress={() => router.push("/(tabs)/orders" as never)} style={resolveMobileStyle(styles.mapAction)}><Ionicons name="receipt-outline" color="#fff" size={18}/><Text style={resolveMobileStyle(styles.mapActionText)}>Pesanan saya</Text><Ionicons name="arrow-forward" color="#fff" size={18}/></Pressable>
      </View> : null}
      <View style={resolveMobileStyle(styles.actionsHeader)}><Text style={[resolveMobileStyle(styles.sectionTitle), { color: dark ? "#f8fafc" : "#0f172a" }]}>Menu cepat</Text><Text style={resolveMobileStyle(styles.actionHint)}>Akses fitur harian</Text></View>
      <View style={resolveMobileStyle(styles.actions)}>
        {quickActions.map((action) => <Action key={action.label} label={action.label} icon={action.icon} tone={action.tone} dark={dark} onPress={() => router.push((action.path.startsWith("/") ? action.path : `/(tabs)/${action.path}`) as never)} />)}
      </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Action({ label, icon, tone, dark, onPress }: { label: string; icon: keyof typeof Ionicons.glyphMap; tone: string; dark: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [resolveMobileStyle(styles.actionBtn), { backgroundColor: dark ? "#10271f" : "#fff", borderColor: dark ? "#315445" : "#d6e7dc", opacity: pressed ? 0.78 : 1 }]} onPress={onPress}>
      <View style={[resolveMobileStyle(styles.actionIcon), { backgroundColor: tone }]}><Ionicons name={icon} size={22} color="#fff" /></View>
      <Text numberOfLines={2} style={[resolveMobileStyle(styles.actionText), { color: dark ? "#f8fafc" : "#0f172a" }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 14, gap: 14, flexGrow: 1 },
  topbar: { borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 2, borderBottomColor: "#d4af37", elevation: 2 },
  logo: { width: 120, height: 52 },
  topbarUser: { flex: 1, alignItems: "flex-end" },
  userName: { fontSize: 14, fontWeight: "700" },
  hero: { backgroundColor: "#064e3b", borderRadius: 18, padding: 18, borderWidth: 1, borderColor: "#d4af37" },
  offlineNotice: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 14, backgroundColor: "#fef3c7", borderWidth: 1, borderColor: "#f59e0b" },
  offlineText: { flex: 1, color: "#78350f", fontSize: 13, fontWeight: "600" },
  title: { color: "#fff", fontSize: 19, fontWeight: "800" },
  greeting: { color: "#d1fae5", marginTop: 6, fontSize: 13 },
  sub: { color: "#64748b", marginTop: 4, fontSize: 11 },
  sectionTitle: { fontSize: 16, fontWeight: "800" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  card: { width: "48%", minHeight: 90, borderRadius: 14, padding: 9, borderTopWidth: 3, elevation: 2 },
  iconBox: { width: 28, height: 28, borderRadius: 9, alignItems: "center", justifyContent: "center", marginBottom: 5 },
  cardLabel: { fontSize: 10 },
  cardValue: { fontSize: 15, fontWeight: "800", marginTop: 3 },
  actionsHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 },
  actionHint: { color: "#64748b", fontSize: 11 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  actionBtn: { width: "23%", minHeight: 82, paddingVertical: 10, paddingHorizontal: 5, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center", gap: 7, elevation: 2 },
  actionIcon: { width: 38, height: 38, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  actionText: { fontSize: 10, fontWeight: "700", textAlign: "center", minHeight: 26 },
  widget: { padding: 14, borderRadius: 16, gap: 12, elevation: 2 },
  filterLabel: { fontSize: 12, fontWeight: "700", marginBottom: -7 },
  filterRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  filterInput: { flex: 1, minHeight: 42, borderWidth: 1, borderRadius: 11, paddingHorizontal: 11, fontSize: 14, backgroundColor: "transparent" },
  filterApply: { minHeight: 42, justifyContent: "center", paddingHorizontal: 15, borderRadius: 11, backgroundColor: "#07834d" },
  filterApplyText: { color: "#fff", fontSize: 13, fontWeight: "800" },
  filterChips: { flexDirection: "row", gap: 8, paddingVertical: 2 },
  filterChip: { borderWidth: 1, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12 },
  filterChipText: { fontSize: 12, fontWeight: "700" },
  widgetTitle: { fontSize: 16, fontWeight: "800" },
  widgetHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  widgetSubtitle: { color: "#64748b", fontSize: 11, marginTop: 3 },
  widgetEmpty: { color: "#64748b", fontSize: 13 },
  chart: { height: 124, flexDirection: "row", alignItems: "flex-end", gap: 4, paddingTop: 8 },
  chartColumn: { flex: 1, alignItems: "center", gap: 5 },
  chartBarArea: { height: 100, width: "100%", alignItems: "center", justifyContent: "flex-end", position: "relative" },
  chartBar: { width: "58%", minHeight: 3, borderRadius: 4, backgroundColor: "#07834d" },
  chartDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#e98213", position: "absolute" },
  movementBarArea: { height: 100, width: "100%", alignItems: "flex-end", justifyContent: "flex-end", flexDirection: "row", gap: 2 },
  movementBar: { width: "38%", minHeight: 0, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  chartLabel: { color: "#64748b", fontSize: 9 },
  legend: { flexDirection: "row", justifyContent: "center", gap: 20 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendBar: { width: 9, height: 9, borderRadius: 2, backgroundColor: "#07834d" },
  legendDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#e98213" },
  legendText: { color: "#64748b", fontSize: 11 },
  branchRow: { gap: 7 },
  branchLabel: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  branchName: { fontSize: 13, fontWeight: "700", flexShrink: 1 },
  branchRank: { color: "#d9a900", width: 18, fontSize: 12, fontWeight: "800" },
  branchAmount: { color: "#64748b", fontSize: 12 },
  barTrack: { height: 8, borderRadius: 6, overflow: "hidden" },
  barFill: { height: 8, borderRadius: 6, backgroundColor: "#07834d" },
  activityRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 5 },
  activityDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#e98213" },
  activityText: { flex: 1, gap: 3 },
  activityLabel: { fontSize: 12, fontWeight: "700" },
  categoryRow: { gap: 6 },
  categoryHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  categoryName: { flex: 1, fontSize: 12, fontWeight: "700" },
  alertMetric: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 5 },
  alertLabel: { fontSize: 12, fontWeight: "600" },
  alertValue: { minWidth: 28, textAlign: "center", borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, overflow: "hidden", fontSize: 12, fontWeight: "800" },
  map: { height: 220, borderRadius: 12, overflow: "hidden", position: "relative" },
  mapEmptyOverlay: { position: "absolute", top: 12, left: 12, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.92)", borderWidth: 1, borderColor: "#d5e4db" },
  mapEmptyTitle: { color: "#075b40", fontSize: 12, fontWeight: "900" },
  mapEmptyText: { color: "#587368", fontSize: 10, marginTop: 2 },
  salesMap: { height: 220, borderRadius: 12, overflow: "hidden" },
  mapAction: { minHeight: 44, paddingHorizontal: 13, borderRadius: 12, backgroundColor: "#07834d", alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 },
  mapActionText: { color: "#fff", fontSize: 13, fontWeight: "800", flex: 1 },
  partnerProduct: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 10, flexDirection: "row", alignItems: "center" }, partnerThumb: { width: 62, height: 76, borderRadius: 10, backgroundColor: "#fff" }, partnerThumbFallback: { alignItems: "center", justifyContent: "center" },
  partnerPrice: { color: "#08784f", fontSize: 12, fontWeight: "800" },
  partnerOrderCard: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 12 },
  partnerOrderBadge: { color: "#075b40", backgroundColor: "#dcfce7", borderRadius: 20, paddingHorizontal: 9, paddingVertical: 4, fontSize: 10, fontWeight: "800", overflow: "hidden" },
  partnerProgress: { flexDirection: "row", alignItems: "flex-start" },
  partnerProgressStep: { flex: 1, alignItems: "center", position: "relative" },
  partnerProgressDot: { width: 12, height: 12, borderRadius: 6, zIndex: 1 },
  partnerProgressLine: { position: "absolute", height: 2, left: "55%", right: "-45%", top: 5 },
  partnerProgressLabel: { marginTop: 5, fontSize: 9, textAlign: "center" },
  partnerTrackLink: { color: "#08784f", fontSize: 11, fontWeight: "800" },
  chartValue: { color: "#64748b", fontSize: 8, textAlign: "center" },
});

function MobileCustomerMap({ pins, dark }: { pins: CustomerPin[]; dark: boolean }) {
  const validPins = pins.filter((pin) => pin.latitude != null && pin.longitude != null);
  const center: [number, number] = validPins.length
    ? [validPins.reduce((sum, pin) => sum + pin.longitude!, 0) / validPins.length, validPins.reduce((sum, pin) => sum + pin.latitude!, 0) / validPins.length]
    : [107.6098, -6.9147];
  const featureCollection: GeoJSON.FeatureCollection<GeoJSON.Point> = {
    type: "FeatureCollection",
    features: validPins.map((pin) => ({
      type: "Feature",
      id: pin.id,
      properties: { name: pin.name },
      geometry: { type: "Point", coordinates: [pin.longitude!, pin.latitude!] },
    })),
  };
  return <View style={resolveMobileStyle(styles.salesMap)}><MapView style={StyleSheet.absoluteFill} mapStyle={dark ? MAP_STYLE_DARK : MAP_STYLE_LIGHT} logoEnabled attributionEnabled localizeLabels>
    <Camera centerCoordinate={center} zoomLevel={validPins.length > 1 ? 11 : 10} animationDuration={0} />
    {validPins.length ? <ShapeSource id="sales-dashboard-customer-pins" shape={featureCollection} cluster clusterRadius={42} clusterMaxZoomLevel={13}>
      <CircleLayer id="sales-dashboard-customer-points" filter={["!", ["has", "point_count"]]} style={{ circleRadius: 7, circleColor: "#07834d", circleStrokeColor: dark ? "#ffffff" : "#ffffff", circleStrokeWidth: 2 }} />
      <SymbolLayer id="sales-dashboard-customer-labels" filter={["!", ["has", "point_count"]]} style={{ textField: ["get", "name"], textSize: 10, textFont: ["Noto Sans Bold"], textColor: dark ? "#ffffff" : "#075b40", textHaloColor: dark ? "#064e3b" : "#ffffff", textHaloWidth: 1.5, textOffset: [0, 1.2], textAllowOverlap: false }} />
      <CircleLayer id="sales-dashboard-customer-clusters" filter={["has", "point_count"]} style={{ circleRadius: ["step", ["get", "point_count"], 14, 10, 18, 30, 23], circleColor: "#e98213", circleStrokeColor: "#ffffff", circleStrokeWidth: 2 }} />
      <SymbolLayer id="sales-dashboard-customer-cluster-count" filter={["has", "point_count"]} style={{ textField: ["get", "point_count_abbreviated"], textSize: 11, textColor: "#ffffff", textFont: ["Noto Sans Bold"] }} />
    </ShapeSource> : null}
  </MapView></View>;
}

function BranchMap({ locations, dark }: { locations: BranchLocation[]; dark: boolean }) {
  const center: [number, number] = locations.length ? locations.reduce<[number, number]>((point, row) => [point[0] + row.longitude / locations.length, point[1] + row.latitude / locations.length], [0, 0]) : [107.6098, -6.9147];
  const featureCollection: GeoJSON.FeatureCollection<GeoJSON.Point> = {
    type: "FeatureCollection",
    features: locations.map((location) => ({
      type: "Feature",
      id: location.code,
      properties: { code: location.code, name: location.name },
      geometry: { type: "Point", coordinates: [location.longitude, location.latitude] },
    })),
  };
  return <View style={resolveMobileStyle(styles.map)}><MapView style={StyleSheet.absoluteFill} mapStyle={dark ? MAP_STYLE_DARK : MAP_STYLE_LIGHT} logoEnabled attributionEnabled localizeLabels>
    <Camera centerCoordinate={center} zoomLevel={locations.length > 1 ? 5 : 9} animationDuration={0} />
    {locations.length ? <ShapeSource id="central-branch-locations" shape={featureCollection}>
      <CircleLayer id="central-branch-points" style={{ circleRadius: 7, circleColor: "#e98213", circleStrokeColor: dark ? "#ffffff" : "#075b40", circleStrokeWidth: 2 }} />
      <SymbolLayer id="central-branch-labels" style={{ textField: ["get", "code"], textSize: 11, textFont: ["Noto Sans Bold"], textColor: dark ? "#ffffff" : "#075b40", textHaloColor: dark ? "#064e3b" : "#ffffff", textHaloWidth: 1.5, textOffset: [0, 1.2], textAllowOverlap: true }} />
    </ShapeSource> : null}
  </MapView>{!locations.length ? <View pointerEvents="none" style={resolveMobileStyle(styles.mapEmptyOverlay)}><Text style={resolveMobileStyle(styles.mapEmptyTitle)}>Area Bandung</Text><Text style={resolveMobileStyle(styles.mapEmptyText)}>Titik cabang belum tersedia</Text></View> : null}</View>;
}

function AlertMetric({ label, value, dark, onPress }: { label: string; value: number; dark: boolean; onPress: () => void }) {
  const tone = value ? { color: dark ? "#fcd34d" : "#92400e", backgroundColor: dark ? "#3b2d11" : "#fef3c7" } : { color: dark ? "#86efac" : "#166534", backgroundColor: dark ? "#10271f" : "#dcfce7" };
  return <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${num(value)}. Buka detail`} onPress={onPress} style={({ pressed }) => [resolveMobileStyle(styles.alertMetric), { opacity: pressed ? 0.72 : 1 }]}><Text style={[resolveMobileStyle(styles.alertLabel), { color: dark ? "#e2e8f0" : "#334155" }]}>{label}</Text><Text style={[resolveMobileStyle(styles.alertValue), tone]}>{num(value)}</Text><Ionicons name="chevron-forward" size={16} color={dark ? "#9fb6aa" : "#587368"}/></Pressable>;
}

function isBranchShare(value: unknown): value is BranchShare {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.code === "string" && typeof row.name === "string" && typeof row.salesIdr === "number";
}

function isBranchOption(value: unknown): value is BranchOption {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.code === "string" && typeof row.name === "string";
}

function isRecentActivity(value: unknown): value is RecentActivity {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.action === "string" && typeof row.entityType === "string" && typeof row.at === "string";
}

function isMonthlyPoint(value: unknown): value is MonthlyPoint {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.period === "string" && typeof row.salesIdr === "number" && typeof row.salesPCS === "number";
}

function isCategoryPoint(value: unknown): value is CategoryPoint {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.name === "string" && typeof row.salesIdr === "number";
}

function isBranchLocation(value: unknown): value is BranchLocation {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.code === "string" && typeof row.name === "string" && Number.isFinite(row.latitude) && Number.isFinite(row.longitude);
}

function isBranchTopProduct(value: unknown): value is BranchTopProduct {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && typeof row.sku === "string" && typeof row.name === "string" && typeof row.qtyPCS === "number" && typeof row.salesIdr === "number";
}

function isStockMovementPoint(value: unknown): value is StockMovementPoint {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.day === "string" && typeof row.inboundPCS === "number" && typeof row.outboundPCS === "number";
}

function isStockMovement(value: unknown): value is StockMovement {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && typeof row.sku === "string" && typeof row.name === "string" && typeof row.qtyPCS === "number" && typeof row.movementType === "string" && typeof row.createdAt === "string";
}

function isCustomerPin(value: unknown): value is CustomerPin {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && typeof row.name === "string" && typeof row.phone === "string" && (row.latitude == null || typeof row.latitude === "number") && (row.longitude == null || typeof row.longitude === "number");
}

function isFieldVisit(value: unknown): value is FieldVisit {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && typeof row.customerName === "string" && (row.checkInAt == null || typeof row.checkInAt === "string") && (row.checkOutAt == null || typeof row.checkOutAt === "string");
}

function isSalesDailyPoint(value: unknown): value is SalesDailyPoint {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.day === "string" && typeof row.salesIdr === "number" && typeof row.salesPCS === "number" && typeof row.transactionCount === "number";
}

type PartnerCatalogItem = { id: string; sku: string; name: string; pcsPerCarton: number; pricePcs: number; priceCarton: number; photoFileId?: string | null };
function isPartnerCatalogItem(value: unknown): value is PartnerCatalogItem {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && typeof row.sku === "string" && typeof row.name === "string" && typeof row.pcsPerCarton === "number" && typeof row.pricePcs === "number" && typeof row.priceCarton === "number";
}

function isPartnerOrder(value: unknown): value is PartnerOrder {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && typeof row.orderNumber === "string" && typeof row.status === "string" && typeof row.submittedAt === "string";
}

function partnerOrderStage(status: string): { step: number; label: string } {
  switch (status) {
    case "submitted": return { step: 0, label: "Menunggu ditugaskan" };
    case "assigned": return { step: 1, label: "Ditugaskan ke Sales" };
    case "claimed": return { step: 2, label: "Sedang diproses" };
    case "realized": return { step: 3, label: "Selesai" };
    default: return { step: -1, label: humanize(status) };
  }
}

function PartnerProductThumb({ fileId, name }: { fileId: string | null; name: string }) {
  return <ProductImage fileId={fileId} name={name} style={resolveMobileStyle(styles.partnerThumb)} />;
}

function humanize(value: string) {
  return value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[._-]/g, " ").replace(/^./, (letter) => letter.toLocaleUpperCase("id-ID"));
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Waktu tidak tersedia" : new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function compactIdr(value: number) {
  const abs = Math.abs(value);
  const divisor = abs >= 1_000_000_000 ? 1_000_000_000 : abs >= 1_000_000 ? 1_000_000 : 1;
  const suffix = divisor === 1_000_000_000 ? " M" : divisor === 1_000_000 ? " jt" : "";
  const amount = divisor === 1 ? fmt(value) : `Rp ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(value / divisor)}${suffix}`;
  return amount;
}

function jakartaMonth() {
  const parts = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "2-digit", timeZone: "Asia/Jakarta" }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value ?? "2026"}-${parts.find((part) => part.type === "month")?.value ?? "01"}`;
}
