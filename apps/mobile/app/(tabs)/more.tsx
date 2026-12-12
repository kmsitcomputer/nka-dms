import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { ScrollView, StyleSheet, Text, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSession } from "../../src/session/SessionContext";
import { useMobileTheme } from "../../src/theme/ThemeContext";

type Entry = { title: string; detail: string; icon: keyof typeof Ionicons.glyphMap; route: string; tone: string };

const menus: Record<string, Entry[]> = {
  CENTRAL: [
    { title: "Laporan", detail: "Ringkasan penjualan dan kinerja", icon: "stats-chart-outline", route: "/(tabs)/reports", tone: "#08784f" },
    { title: "Produk", detail: "Katalog produk", icon: "cube-outline", route: "/(tabs)/catalog", tone: "#08784f" },
    { title: "Kelola master produk", detail: "CRUD katalog dan harga resmi", icon: "create-outline", route: "/product-management", tone: "#b77900" },
    { title: "Fee & Insentif", detail: "Kebijakan, perhitungan, finalisasi dan payout", icon: "cash-outline", route: "/fees", tone: "#b77900" },
    { title: "Kelola cabang", detail: "Buat, edit, aktifkan dan nonaktifkan cabang", icon: "business-outline", route: "/branches", tone: "#08784f" },
    { title: "Kelola akun karyawan", detail: "Buat dan kelola akun lintas cabang", icon: "people-circle-outline", route: "/employees", tone: "#b77900" },
    { title: "Profil Perusahaan", detail: "Kelola identitas legal dan kontak", icon: "business-outline", route: "/company", tone: "#08784f" },
    { title: "Audit & Backup", detail: "Tinjau jejak audit, kesehatan dan metadata backup", icon: "shield-checkmark-outline", route: "/audit-backup", tone: "#b77900" },
    { title: "Konfigurasi radius GPS", detail: "Atur toleransi check-in kunjungan Sales", icon: "locate-outline", route: "/system-settings", tone: "#08784f" },
    { title: "BIOP", detail: "Pantau pengeluaran dan penyelesaian biaya", icon: "wallet-outline", route: "/biop", tone: "#b77900" },
    { title: "Persediaan", detail: "Saldo stok produk dalam cakupan pusat", icon: "layers-outline", route: "/(tabs)/inventory", tone: "#b77900" },
    { title: "Distribusi stok", detail: "Pantau permintaan, pengiriman dan penerimaan", icon: "git-network-outline", route: "/distribution", tone: "#08784f" },
    { title: "Supplier & penerimaan", detail: "Kelola supplier dan kuantitas barang masuk", icon: "cube-outline", route: "/suppliers", tone: "#b77900" },
    { title: "Pelanggan", detail: "Cari pelanggan dalam cakupan akses", icon: "people-outline", route: "/(tabs)/customers", tone: "#08784f" },
    { title: "Transfer pelanggan", detail: "Pindahkan pelanggan ke cabang lain", icon: "git-branch-outline", route: "/customers/transfer", tone: "#08784f" },
    { title: "Akun Mitra", detail: "Aktifkan dan tinjau akun pelanggan Mitra", icon: "person-circle-outline", route: "/partner-accounts", tone: "#b77900" },
    { title: "Penjualan", detail: "Catat transaksi dan koreksi sesuai akses", icon: "cart-outline", route: "/(tabs)/sales", tone: "#08784f" },
    { title: "Verifikasi penjualan", detail: "Tinjau antrean transaksi dalam cakupan akses", icon: "checkmark-done-outline", route: "/verifications", tone: "#08784f" },
    { title: "Setoran & rekonsiliasi", detail: "Tinjau setoran Sales dan Cabang, verifikasi ke rekening", icon: "cash-outline", route: "/remittances", tone: "#b77900" },
    { title: "Kas, Bank & Arus Dana", detail: "Saldo ledger, rekening, mutasi dan laporan kas", icon: "wallet-outline", route: "/financial", tone: "#08784f" },
    { title: "Pesanan Mitra", detail: "Pantau penugasan dan realisasi pesanan", icon: "receipt-outline", route: "/(tabs)/orders", tone: "#b77900" },
    { title: "Notifikasi", detail: "Pengumuman dan pemberitahuan", icon: "notifications-outline", route: "/(tabs)/notifications", tone: "#b77900" },
    { title: "Status sinkronisasi", detail: "Antrean offline, konflik, dan keluar akun", icon: "cloud-upload-outline", route: "/(tabs)/sync", tone: "#08784f" },
    { title: "Manifest", detail: "Pantau manifest dan proses operasional", icon: "clipboard-outline", route: "/(tabs)/manifest", tone: "#08784f" },
    { title: "Retur & penukaran", detail: "Verifikasi dan selesaikan permintaan retur", icon: "swap-horizontal-outline", route: "/(tabs)/returns", tone: "#b77900" },
  ],
  BRANCH_OWNER: [
    { title: "Dashboard Cabang", detail: "Ringkasan kinerja cabang", icon: "grid-outline", route: "/(tabs)/home", tone: "#08784f" },
    { title: "Closing harian", detail: "Tinjau transaksi dan finalisasi tanggal cabang", icon: "calendar-outline", route: "/daily-closing", tone: "#b77900" },
    { title: "Kelola tim cabang", detail: "Admin Cabang, Admin Gudang, dan Sales", icon: "people-circle-outline", route: "/employees", tone: "#b77900" },
    { title: "Laporan", detail: "Ringkasan penjualan dan kinerja cabang", icon: "stats-chart-outline", route: "/(tabs)/reports", tone: "#08784f" },
    { title: "Riwayat BIOP", detail: "Lihat pengeluaran dan status biaya cabang", icon: "wallet-outline", route: "/biop", tone: "#b77900" },
    { title: "Pelanggan", detail: "Lihat pelanggan dalam cakupan cabang", icon: "people-outline", route: "/(tabs)/customers", tone: "#08784f" },
    { title: "Persediaan cabang", detail: "Saldo stok produk pada cabang ini", icon: "layers-outline", route: "/(tabs)/inventory", tone: "#b77900" },
    { title: "Distribusi stok", detail: "Ajukan dan terima pengiriman dari Pusat", icon: "git-network-outline", route: "/distribution", tone: "#08784f" },
    { title: "Supplier & penerimaan", detail: "Catat supplier dan penerimaan barang", icon: "cube-outline", route: "/suppliers", tone: "#b77900" },
    { title: "Penjualan", detail: "Lihat dan kelola transaksi sesuai akses", icon: "cart-outline", route: "/(tabs)/sales", tone: "#b77900" },
    { title: "Pesanan Mitra", detail: "Tinjau dan tugaskan pesanan toko", icon: "receipt-outline", route: "/(tabs)/orders", tone: "#08784f" },
    { title: "BIOP", detail: "Catat dan tinjau biaya operasional", icon: "wallet-outline", route: "/biop", tone: "#b77900" },
    { title: "Setoran Cabang", detail: "Catat setoran Cabang dan pantau setoran Sales", icon: "cash-outline", route: "/remittances", tone: "#08784f" },
    { title: "Kas & Arus Dana", detail: "Lihat saldo, mutasi dan arus kas cabang", icon: "wallet-outline", route: "/financial", tone: "#08784f" },
    { title: "Fee & Insentif", detail: "Kelola tarif dan proses fee cabang", icon: "cash-outline", route: "/fees", tone: "#b77900" },
    { title: "Retur", detail: "Lihat permintaan retur sesuai akses", icon: "swap-horizontal-outline", route: "/(tabs)/returns", tone: "#08784f" },
    { title: "Notifikasi", detail: "Pengumuman dan pemberitahuan", icon: "notifications-outline", route: "/(tabs)/notifications", tone: "#b77900" },
    { title: "Status sinkronisasi", detail: "Antrean offline, konflik, dan keluar akun", icon: "cloud-upload-outline", route: "/(tabs)/sync", tone: "#b77900" },
  ],
  BRANCH_ADMIN: [
    { title: "Dashboard Admin", detail: "Ringkasan operasi dan keuangan", icon: "grid-outline", route: "/(tabs)/home", tone: "#08784f" },
    { title: "Closing harian", detail: "Tinjau transaksi dan finalisasi tanggal cabang", icon: "calendar-outline", route: "/daily-closing", tone: "#b77900" },
    { title: "Kelola Gudang & Sales", detail: "Buat dan kelola akun dalam cabang", icon: "people-circle-outline", route: "/employees", tone: "#b77900" },
    { title: "Laporan", detail: "Ringkasan penjualan dan kinerja cabang", icon: "stats-chart-outline", route: "/(tabs)/reports", tone: "#08784f" },
    { title: "Verifikasi penjualan", detail: "Tinjau dan verifikasi transaksi cabang", icon: "checkmark-done-outline", route: "/verifications", tone: "#08784f" },
    { title: "Riwayat BIOP", detail: "Tinjau pengeluaran dan status cabang", icon: "wallet-outline", route: "/biop", tone: "#b77900" },
    { title: "Persediaan cabang", detail: "Saldo stok produk pada cabang ini", icon: "layers-outline", route: "/(tabs)/inventory", tone: "#b77900" },
    { title: "Distribusi stok", detail: "Ajukan dan terima pengiriman dari Pusat", icon: "git-network-outline", route: "/distribution", tone: "#08784f" },
    { title: "Supplier & penerimaan", detail: "Catat supplier dan penerimaan barang", icon: "cube-outline", route: "/suppliers", tone: "#b77900" },
    { title: "Penjualan", detail: "Tinjau riwayat dan koreksi transaksi", icon: "cart-outline", route: "/(tabs)/sales", tone: "#b77900" },
    { title: "Pesanan Mitra", detail: "Tinjau dan tugaskan pesanan toko", icon: "receipt-outline", route: "/(tabs)/orders", tone: "#08784f" },
    { title: "BIOP", detail: "Tinjau biaya operasional cabang", icon: "wallet-outline", route: "/biop", tone: "#b77900" },
    { title: "Setoran & rekonsiliasi", detail: "Catat setoran Cabang dan verifikasi setoran Sales", icon: "cash-outline", route: "/remittances", tone: "#08784f" },
    { title: "Kas & Arus Dana", detail: "Lihat saldo, mutasi dan arus kas cabang", icon: "wallet-outline", route: "/financial", tone: "#08784f" },
    { title: "Fee & Insentif", detail: "Hitung, finalkan dan bayar fee sesuai akses", icon: "cash-outline", route: "/fees", tone: "#b77900" },
    { title: "Manifest", detail: "Tinjau dan tutup manifest", icon: "clipboard-outline", route: "/(tabs)/manifest", tone: "#08784f" },
    { title: "Retur", detail: "Proses permintaan retur pada cakupan cabang", icon: "swap-horizontal-outline", route: "/(tabs)/returns", tone: "#b77900" },
    { title: "Notifikasi", detail: "Pengumuman dan pemberitahuan", icon: "notifications-outline", route: "/(tabs)/notifications", tone: "#08784f" },
    { title: "Status sinkronisasi", detail: "Antrean offline, konflik, dan keluar akun", icon: "cloud-upload-outline", route: "/(tabs)/sync", tone: "#08784f" },
  ],
  WAREHOUSE: [
    { title: "Dashboard Gudang", detail: "Ringkasan persediaan", icon: "grid-outline", route: "/(tabs)/home", tone: "#08784f" },
    { title: "Laporan", detail: "Ringkasan operasional gudang", icon: "stats-chart-outline", route: "/(tabs)/reports", tone: "#08784f" },
    { title: "Produk", detail: "Lihat katalog dan barang gudang", icon: "cube-outline", route: "/(tabs)/catalog", tone: "#b77900" },
    { title: "Persediaan", detail: "Saldo stok dan jumlah kemasan", icon: "layers-outline", route: "/(tabs)/inventory", tone: "#08784f" },
    { title: "Distribusi stok", detail: "Pantau permintaan dan pengiriman stok", icon: "git-network-outline", route: "/distribution", tone: "#08784f" },
    { title: "Supplier & penerimaan", detail: "Catat barang masuk dan konfirmasi stok", icon: "cube-outline", route: "/suppliers", tone: "#b77900" },
    { title: "Manifest", detail: "Tinjau barang bawaan Sales", icon: "clipboard-outline", route: "/(tabs)/manifest", tone: "#b77900" },
    { title: "Retur & penukaran", detail: "Tinjau permintaan retur dalam cakupan akses", icon: "swap-horizontal-outline", route: "/(tabs)/returns", tone: "#b77900" },
    { title: "Status sinkronisasi", detail: "Antrean offline dan keluar akun", icon: "cloud-upload-outline", route: "/(tabs)/sync", tone: "#08784f" },
  ],
  SALES: [
    { title: "Rencana rute mingguan", detail: "Atur kunjungan Senin sampai Minggu dan buat rute harian", icon: "calendar-outline", route: "/(tabs)/route-plan", tone: "#b77900" },
    { title: "Peta & kunjungan", detail: "Lihat pelanggan dan catat kunjungan lapangan", icon: "map-outline", route: "/(tabs)/field", tone: "#08784f" },
    { title: "Pelanggan", detail: "Pilih dan kelola data pelanggan", icon: "people-outline", route: "/(tabs)/customers", tone: "#b77900" },
    { title: "Registrasi warung", detail: "Daftarkan pelanggan dengan foto dan lokasi", icon: "person-add-outline", route: "/customers/register", tone: "#08784f" },
    { title: "Penjualan", detail: "Catat transaksi dan lihat riwayat", icon: "cart-outline", route: "/(tabs)/sales", tone: "#08784f" },
    { title: "Pesanan mitra", detail: "Pantau dan klaim pesanan toko", icon: "receipt-outline", route: "/(tabs)/orders", tone: "#b77900" },
    { title: "Manifest", detail: "Catat barang bawaan dan tambahan; Gudang mengonfirmasi barang kembali", icon: "clipboard-outline", route: "/(tabs)/manifest", tone: "#08784f" },
    { title: "BIOP & draft offline", detail: "Catat biaya atau simpan transaksi saat offline", icon: "cloud-upload-outline", route: "/(tabs)/offline", tone: "#b77900" },
    { title: "Riwayat BIOP", detail: "Lihat status biaya dalam cakupan akun", icon: "wallet-outline", route: "/biop", tone: "#08784f" },
    { title: "Notifikasi", detail: "Pengumuman dan pemberitahuan", icon: "notifications-outline", route: "/(tabs)/notifications", tone: "#08784f" },
    { title: "Laporan", detail: "Ringkasan kunjungan dan penjualan", icon: "stats-chart-outline", route: "/(tabs)/reports", tone: "#08784f" },
    { title: "Sinkronisasi offline", detail: "Perbarui cache, tinjau antrean dan status data", icon: "cloud-upload-outline", route: "/(tabs)/sync", tone: "#b77900" },
    { title: "Setoran Sales", detail: "Kirim setoran dan lihat riwayat dalam cakupan akun", icon: "cash-outline", route: "/remittances", tone: "#08784f" },
    { title: "Fee saya", detail: "Lihat rincian fee dan koreksi historis", icon: "cash-outline", route: "/fees", tone: "#b77900" },
  ],
  SALES_RETAIL: [
    { title: "Dashboard Retail", detail: "Ringkasan penjualan langsung ke cabang", icon: "grid-outline", route: "/(tabs)/home", tone: "#08784f" },
    { title: "Katalog produk", detail: "Produk, foto dan harga resmi", icon: "cube-outline", route: "/(tabs)/catalog", tone: "#b77900" },
    { title: "Penjualan Retail", detail: "Transaksi PCS, karton atau kombinasi", icon: "cart-outline", route: "/(tabs)/sales", tone: "#08784f" },
    { title: "Manifest", detail: "Barang dibawa, terjual dan rekonsiliasi", icon: "clipboard-outline", route: "/(tabs)/manifest", tone: "#b77900" },
    { title: "Setoran", detail: "Kirim setoran dan lihat statusnya", icon: "cash-outline", route: "/remittances", tone: "#08784f" },
    { title: "Laporan saya", detail: "Ringkasan transaksi akun Retail", icon: "stats-chart-outline", route: "/(tabs)/reports", tone: "#b77900" },
    { title: "Notifikasi", detail: "Pengumuman dan pemberitahuan", icon: "notifications-outline", route: "/(tabs)/notifications", tone: "#08784f" },
    { title: "Sinkronisasi", detail: "Status data tersimpan dan antrean offline", icon: "cloud-upload-outline", route: "/(tabs)/sync", tone: "#b77900" },
  ],
  PARTNER: [
    { title: "Pesanan saya", detail: "Buat pesanan dan lihat statusnya", icon: "receipt-outline", route: "/(tabs)/orders", tone: "#08784f" },
    { title: "Retur & penukaran", detail: "Ajukan tukar barang dan pantau status", icon: "swap-horizontal-outline", route: "/(tabs)/returns", tone: "#b77900" },
    { title: "Draft retur offline", detail: "Simpan permintaan retur tanpa jaringan", icon: "cloud-upload-outline", route: "/(tabs)/offline", tone: "#08784f" },
    { title: "Notifikasi", detail: "Pengumuman dan pemberitahuan", icon: "notifications-outline", route: "/(tabs)/notifications", tone: "#08784f" },
    { title: "Profil & keluar", detail: "Status sesi dan akhiri akses aplikasi", icon: "person-circle-outline", route: "/(tabs)/sync", tone: "#b77900" },
  ],
};

export default function MoreTab() {
  useMobileTheme();
  const { user } = useSession();
  const router = useRouter();
  const entries = menus[user?.roleCode ?? ""] ?? [];

  return <ScrollView contentContainerStyle={resolveMobileStyle(styles.page)}>
    <View style={resolveMobileStyle(styles.hero)}>
      <Text style={resolveMobileStyle(styles.eyebrow)}>AKSES FITUR</Text>
      <Text style={resolveMobileStyle(styles.title)}>Menu lainnya</Text>
      <Text style={resolveMobileStyle(styles.subtitle)}>Pilih fitur sesuai peran dan akses akun Anda.</Text>
    </View>
    {entries.map((entry) => <Pressable key={entry.title} accessibilityRole="button" accessibilityLabel={`${entry.title}. ${entry.detail}`} onPress={() => router.push(entry.route as never)} style={({ pressed }) => [resolveMobileStyle(styles.card), pressed && resolveMobileStyle(styles.pressed)]}>
      <View style={[resolveMobileStyle(styles.icon), { backgroundColor: entry.tone }]}><Ionicons name={entry.icon} size={21} color="#fff" /></View>
      <View style={resolveMobileStyle(styles.copy)}><Text style={resolveMobileStyle(styles.cardTitle)}>{entry.title}</Text><Text style={resolveMobileStyle(styles.detail)}>{entry.detail}</Text></View>
      <Ionicons name="chevron-forward" size={20} color="#647b70" />
    </Pressable>)}
    {entries.length === 0 ? <Text style={resolveMobileStyle(styles.empty)}>Menu belum tersedia untuk sesi ini.</Text> : null}
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, backgroundColor: "#edf5f0", padding: 16, paddingBottom: 30, gap: 11 },
  hero: { borderRadius: 18, backgroundColor: "#075b40", padding: 18, gap: 6, borderBottomWidth: 3, borderBottomColor: "#d7a92e", marginBottom: 4 },
  eyebrow: { color: "#e9c567", fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  title: { color: "#fff", fontSize: 22, fontWeight: "800" }, subtitle: { color: "#d4e8dc", fontSize: 13, lineHeight: 19 },
  card: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#fff", borderRadius: 15, padding: 13, borderWidth: 1, borderColor: "#c9ddd1", elevation: 1 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.99 }] }, icon: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" }, copy: { flex: 1, gap: 3 }, cardTitle: { color: "#12352a", fontSize: 14, fontWeight: "800" }, detail: { color: "#587368", fontSize: 11, lineHeight: 15 }, empty: { backgroundColor: "#fff", borderRadius: 14, padding: 15, color: "#587368" },
});
