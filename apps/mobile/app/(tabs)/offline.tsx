import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useState } from "react";
import {Button, Pressable, ScrollView, Text, TextInput, View, StyleSheet} from "react-native";
import { enqueueOffline, readCachedEntities } from "../../src/offline/db";
import { synchronizeOfflineData } from "../../src/offline/sync";
import { capturePhotoUri, pickGalleryPhoto } from "../../src/native/fieldTools";
import { useSession } from "../../src/session/SessionContext";
import { useMobileTheme } from "../../src/theme/ThemeContext";

type CachedCustomer = { id: string; name: string };
type CachedProduct = { id: string; sku: string; name: string };
type CachedCategory = { id: string; code: string; name: string };

export default function OfflineOperationsScreen() {
  const { dark } = useMobileTheme();
  const { user } = useSession();
  const canBiop = !!user && ["SALES", "BRANCH_OWNER", "BRANCH_ADMIN"].includes(user.roleCode);
  const canReturn = !!user && ["SALES", "PARTNER", "WAREHOUSE"].includes(user.roleCode);
  const customers = readCachedEntities<CachedCustomer>("customer");
  const products = readCachedEntities<CachedProduct>("product");
  const categories = readCachedEntities<CachedCategory>("expense_category");
  const [section, setSection] = useState<"biop" | "return">(canBiop ? "biop" : "return");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [proofUri, setProofUri] = useState("");
  const [proofMime, setProofMime] = useState("image/jpeg");
  const [proofName, setProofName] = useState<string | undefined>();
  const [customerId, setCustomerId] = useState("");
  const [productId, setProductId] = useState("");
  const [exchangeProductId, setExchangeProductId] = useState("");
  const [returnQty, setReturnQty] = useState("1");
  const [exchangeQty, setExchangeQty] = useState("1");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function queueBiop() {
    const value = Number(amount);
    if (!categoryId || !Number.isSafeInteger(value) || value <= 0) {
      setError("Pilih kategori BIOP tersimpan dan isi jumlah rupiah yang valid.");
      return;
    }
    const key = `biop-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    enqueueOffline("biop", {
      categoryId,
      amountIdr: value,
      description: description.trim(),
      expenseDate: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()),
      ...(proofUri ? { photoUri: proofUri, photoMime: proofMime, photoName: proofName } : {}),
      queuedAt: new Date().toISOString(),
    }, key);
    setAmount(""); setDescription(""); setProofUri(""); setProofMime("image/jpeg"); setProofName(undefined); setError("");
    setMessage("BIOP tersimpan di perangkat. Saat tersinkron, statusnya mengikuti verifikasi normal.");
  }

  function queueReturn() {
    const qty = Number(returnQty); const exchange = Number(exchangeQty);
    if (!customerId || !productId || !exchangeProductId || !Number.isSafeInteger(qty) || qty <= 0 || !Number.isSafeInteger(exchange) || exchange <= 0) {
      setError("Pilih pelanggan, barang retur, barang pengganti, dan jumlah PCS yang valid.");
      return;
    }
    const key = `return-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    enqueueOffline("return", {
      customerId,
      items: [{ productId, qtyPcs: qty, exchangeProductId, exchangeQtyPcs: exchange }],
      queuedAt: new Date().toISOString(),
    }, key);
    setReturnQty("1"); setExchangeQty("1"); setError("");
    setMessage("Permintaan retur tersimpan di perangkat untuk alur verifikasi dan penukaran yang berlaku.");
  }

  return (
    <ScrollView contentContainerStyle={resolveMobileStyle(styles.page)}>
      <View style={resolveMobileStyle(styles.header)}><Text style={resolveMobileStyle(styles.eyebrow)}>OPERASI TANPA JARINGAN</Text><Text style={resolveMobileStyle(styles.title)}>BIOP & Retur</Text><Text style={resolveMobileStyle(styles.caption)}>Draft tersimpan lokal sampai perangkat tersambung. Kategori, pelanggan, dan produk harus sudah pernah disinkronkan.</Text></View>
      <View style={resolveMobileStyle(styles.switcher)}>
        {canBiop ? <Pressable onPress={() => { setSection("biop"); setError(""); setMessage(""); }} style={[resolveMobileStyle(styles.switch), section === "biop" && resolveMobileStyle(styles.switchOn)]}><Text style={[resolveMobileStyle(styles.switchText), section === "biop" && resolveMobileStyle(styles.switchTextOn)]}>Catat BIOP</Text></Pressable> : null}
        {canReturn ? <Pressable onPress={() => { setSection("return"); setError(""); setMessage(""); }} style={[resolveMobileStyle(styles.switch), section === "return" && resolveMobileStyle(styles.switchOn)]}><Text style={[resolveMobileStyle(styles.switchText), section === "return" && resolveMobileStyle(styles.switchTextOn)]}>Ajukan retur</Text></Pressable> : null}
      </View>
      {error ? <Text style={resolveMobileStyle(styles.error)}>{error}</Text> : null}
      {message ? <Text style={resolveMobileStyle(styles.message)}>{message}</Text> : null}

      {!canBiop && !canReturn ? <View style={resolveMobileStyle(styles.card)}><Text style={resolveMobileStyle(styles.heading)}>Tidak tersedia</Text><Text style={resolveMobileStyle(styles.note)}>Role ini tidak memiliki tindakan BIOP atau retur offline.</Text></View> : section === "biop" && canBiop ? <View style={resolveMobileStyle(styles.card)}>
        <Text style={resolveMobileStyle(styles.heading)}>Pengeluaran BIOP</Text><Text style={resolveMobileStyle(styles.note)}>BIOP offline akan disimpan berstatus pending agar proses verifikasi berjalan seperti biasa.</Text>
        <Text style={resolveMobileStyle(styles.label)}>Kategori</Text><View style={resolveMobileStyle(styles.chips)}>{categories.map((item) => <Pressable key={item.id} onPress={() => setCategoryId(item.id)} style={[resolveMobileStyle(styles.chip), categoryId === item.id && resolveMobileStyle(styles.chipOn)]}><Text style={categoryId === item.id ? resolveMobileStyle(styles.chipOnText) : resolveMobileStyle(styles.chipText)}>{item.name}</Text></Pressable>)}</View>
        {!categories.length ? <Text style={resolveMobileStyle(styles.empty)}>Kategori BIOP belum tersedia di cache. Sinkronkan saat online setelah Pusat mengaktifkan kategori.</Text> : null}
        <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} value={amount} onChangeText={setAmount} keyboardType="number-pad" style={resolveMobileStyle(styles.input)} placeholder="Jumlah (Rp)" />
        <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} value={description} onChangeText={setDescription} style={resolveMobileStyle(styles.input)} placeholder="Keterangan pengeluaran" />
        <View style={resolveMobileStyle(styles.row)}><Button title="Ambil foto bukti" onPress={() => void capturePhotoUri().then((uri) => { if (uri) { setProofUri(uri); setProofMime("image/jpeg"); setProofName(undefined); } }).catch((e) => setError(e instanceof Error ? e.message : "Kamera gagal"))} color="#b45309" /><Button title="Pilih galeri" onPress={() => void pickGalleryPhoto().then((photo) => { if (photo) { setProofUri(photo.uri); setProofMime(photo.mimeType); setProofName(photo.fileName); } }).catch((e) => setError(e instanceof Error ? e.message : "Galeri gagal"))} color="#047857" /></View>
        {proofUri ? <Text style={resolveMobileStyle(styles.note)}>Foto bukti terlampir dan akan diunggah saat sinkron.</Text> : null}
        <Pressable disabled={!categories.length || !categoryId || !Number(amount)} onPress={queueBiop} style={[resolveMobileStyle(styles.primary), (!categories.length || !categoryId || !Number(amount)) && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.primaryText)}>Simpan BIOP offline</Text></Pressable>
      </View> : <View style={resolveMobileStyle(styles.card)}>
        <Text style={resolveMobileStyle(styles.heading)}>Permintaan retur tukar</Text><Text style={resolveMobileStyle(styles.note)}>Retur tetap melalui verifikasi. Tidak ada refund atau pembatalan penjualan.</Text>
        <Text style={resolveMobileStyle(styles.label)}>Pelanggan</Text><View style={resolveMobileStyle(styles.chips)}>{customers.map((item) => <Pressable key={item.id} onPress={() => setCustomerId(item.id)} style={[resolveMobileStyle(styles.chip), customerId === item.id && resolveMobileStyle(styles.chipOn)]}><Text style={customerId === item.id ? resolveMobileStyle(styles.chipOnText) : resolveMobileStyle(styles.chipText)}>{item.name}</Text></Pressable>)}</View>
        <Text style={resolveMobileStyle(styles.label)}>Barang yang diretur</Text><View style={resolveMobileStyle(styles.chips)}>{products.map((item) => <Pressable key={item.id} onPress={() => setProductId(item.id)} style={[resolveMobileStyle(styles.chip), productId === item.id && resolveMobileStyle(styles.chipOn)]}><Text style={productId === item.id ? resolveMobileStyle(styles.chipOnText) : resolveMobileStyle(styles.chipText)}>{item.sku}</Text></Pressable>)}</View>
        <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} value={returnQty} onChangeText={setReturnQty} keyboardType="number-pad" style={resolveMobileStyle(styles.input)} placeholder="Jumlah retur (PCS)" />
        <Text style={resolveMobileStyle(styles.label)}>Barang pengganti</Text><View style={resolveMobileStyle(styles.chips)}>{products.map((item) => <Pressable key={item.id} onPress={() => setExchangeProductId(item.id)} style={[resolveMobileStyle(styles.chip), exchangeProductId === item.id && resolveMobileStyle(styles.chipOn)]}><Text style={exchangeProductId === item.id ? resolveMobileStyle(styles.chipOnText) : resolveMobileStyle(styles.chipText)}>{item.sku}</Text></Pressable>)}</View>
        <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} value={exchangeQty} onChangeText={setExchangeQty} keyboardType="number-pad" style={resolveMobileStyle(styles.input)} placeholder="Jumlah pengganti (PCS)" />
        {!customers.length || !products.length ? <Text style={resolveMobileStyle(styles.empty)}>Pelanggan atau produk belum tersedia di cache. Sinkronkan data saat online.</Text> : null}
        <Pressable disabled={!customers.length || !products.length || !customerId || !productId || !exchangeProductId} onPress={queueReturn} style={[resolveMobileStyle(styles.primary), (!customers.length || !products.length || !customerId || !productId || !exchangeProductId) && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.primaryText)}>Simpan permintaan retur offline</Text></Pressable>
      </View>}

      <Pressable onPress={() => void synchronizeOfflineData().then((result) => { setError(""); setMessage(`Sinkronisasi selesai: ${result.sent} terkirim, ${result.failed} gagal.`); }).catch((e) => setError(e instanceof Error ? e.message : "Sinkronisasi gagal"))} style={resolveMobileStyle(styles.sync)}><Text style={resolveMobileStyle(styles.syncText)}>Sinkronkan antrean</Text></Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, padding: 16, gap: 12, backgroundColor: "#edf5f0" },
  header: { backgroundColor: "#075b40", borderRadius: 18, padding: 17, gap: 6, borderBottomWidth: 3, borderBottomColor: "#d7a92e" },
  eyebrow: { color: "#e9c567", fontWeight: "800", fontSize: 10, letterSpacing: 1 },
  title: { color: "#fff", fontWeight: "800", fontSize: 22 },
  caption: { color: "#d4e8dc", lineHeight: 19, fontSize: 12 },
  switcher: { flexDirection: "row", backgroundColor: "#dceae1", borderRadius: 12, padding: 4 },
  switch: { flex: 1, alignItems: "center", padding: 11, borderRadius: 9 },
  switchOn: { backgroundColor: "#08784f" }, switchText: { color: "#315c49", fontWeight: "700" }, switchTextOn: { color: "#fff" },
  card: { backgroundColor: "#fff", borderRadius: 17, padding: 15, gap: 11, borderWidth: 1, borderColor: "#c9ddd1", elevation: 2 },
  heading: { color: "#12352a", fontSize: 17, fontWeight: "800" }, note: { color: "#587368", fontSize: 12, lineHeight: 18 }, label: { color: "#12352a", fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 }, chip: { backgroundColor: "#edf5f0", borderWidth: 1, borderColor: "#c9ddd1", borderRadius: 11, paddingHorizontal: 11, paddingVertical: 9 }, chipOn: { backgroundColor: "#08784f", borderColor: "#08784f" }, chipText: { color: "#244a39", fontWeight: "600" }, chipOnText: { color: "#fff", fontWeight: "700" },
  input: { backgroundColor: "#f8fbf9", borderRadius: 11, padding: 12, borderWidth: 1, borderColor: "#bcd5c7", color: "#12352a" }, row: { flexDirection: "row", justifyContent: "space-around" },
  primary: { backgroundColor: "#08784f", borderRadius: 12, padding: 13, alignItems: "center" }, disabled: { opacity: 0.45 }, primaryText: { color: "#fff", fontWeight: "800" },
  sync: { alignSelf: "center", padding: 13 }, syncText: { color: "#08784f", fontWeight: "800" }, empty: { color: "#825a05", backgroundColor: "#fff6dc", padding: 11, borderRadius: 10 }, error: { color: "#a5271d", backgroundColor: "#fdecea", padding: 11, borderRadius: 10 }, message: { color: "#08784f", backgroundColor: "#e3f4e8", padding: 11, borderRadius: 10 },
});
