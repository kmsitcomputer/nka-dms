import { ThemedActivityIndicator } from "../../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useCallback, useEffect, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { Alert, FlatList, Image, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { ProductImage } from "../../src/ui/ProductImage";
import { useMobileTheme } from "../../src/theme/ThemeContext";

import { API_BASE, apiFetch, getToken, uploadProductPhotoFromUri } from "../../src/api";
import { useSession } from "../../src/session/SessionContext";

type CatalogItem = { id: string; sku: string; name: string; pricePcs: number; priceCarton: number; pcsPerCarton: number; photoFileId?: string | null; effectiveAt?: string };
type Product = CatalogItem & { isActive: boolean; brand: string | null; category: string | null; barcode: string | null };
type PriceVersion = { id: string; versionCode: string; effectiveAt: string; createdAt: string; pricePcs: number; priceCarton: number; pcsPerCarton: number };
type ProductForm = { sku: string; name: string; pcsPerCarton: string; pricePcs: string; priceCarton: string; photoUri: string; scheduledEffectiveAt: string };
type CatalogPalette = { page: string; surface: string; ink: string; muted: string; line: string; search?: string };
const emptyForm: ProductForm = { sku: "", name: "", pcsPerCarton: "1", pricePcs: "", priceCarton: "", photoUri: "", scheduledEffectiveAt: "" };
const unitPrice = (carton: number, pcsPerCarton: number) => {
  if (!Number.isSafeInteger(carton) || carton <= 0 || !Number.isSafeInteger(pcsPerCarton) || pcsPerCarton <= 0) return 0;
  const quotient = Math.floor(carton / pcsPerCarton);
  return quotient + (2 * (carton - quotient * pcsPerCarton) >= pcsPerCarton ? 1 : 0);
};

export default function CatalogTab() {
  const { user } = useSession();
  const { dark } = useMobileTheme();
  return user?.roleCode === "CENTRAL" ? <CentralProductManager dark={dark} /> : user?.roleCode === "PARTNER" ? <PartnerCatalog dark={dark} /> : <SalesCatalog dark={dark} />;
}

function PartnerCatalog({ dark }: { dark: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("Semua");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(() => {
    setLoading(true);
    return apiFetch<CatalogItem[]>("/api/v1/pricing/catalog").then((data) => { setItems(data); setError(""); }).catch((e: unknown) => setError(e instanceof Error ? e.message : "Katalog gagal dimuat")).finally(() => setLoading(false));
  }, []);
  useFocusEffect(useCallback(() => { void refresh(); return undefined; }, [refresh]));
  const brands = ["Semua", ...Array.from(new Set(items.map((item) => item.name.toLowerCase().includes("teh kotak") ? "Teh Kotak" : "Ultra Jaya")))];
  const visible = items.filter((item) => {
    const itemBrand = item.name.toLowerCase().includes("teh kotak") ? "Teh Kotak" : "Ultra Jaya";
    return (brand === "Semua" || brand === itemBrand) && `${item.sku} ${item.name}`.toLocaleLowerCase("id-ID").includes(query.trim().toLocaleLowerCase("id-ID"));
  });
  const colors = dark ? { page: "#071b16", surface: "#10271f", ink: "#f0fdf4", muted: "#a7c7b5", line: "#315445", search: "#0b1712" } : { page: "#edf5f0", surface: "#fff", ink: "#173b2c", muted: "#587368", line: "#d5e4db", search: "#fff" };
  return <View style={[resolveMobileStyle(styles.partnerCatalogPage), { backgroundColor: colors.page }]}>
    <FlatList data={visible} keyExtractor={(item) => item.id} contentContainerStyle={resolveMobileStyle(styles.partnerCatalogList)} ListHeaderComponent={<View style={resolveMobileStyle(styles.partnerCatalogHeader)}>
      <Text style={resolveMobileStyle(styles.partnerEyebrow)}>MITRA · KATALOG RESMI</Text><Text style={[resolveMobileStyle(styles.partnerTitle), { color: dark ? "#86efac" : "#075b40" }]}>Produk untuk toko Anda</Text><Text style={[resolveMobileStyle(styles.partnerIntro), { color: colors.muted }]}>Harga Pusat yang berlaku, kemasan lengkap, dan pesanan langsung ke cabang.</Text>
      <TextInput value={query} onChangeText={setQuery} placeholder="Cari produk, SKU, atau ukuran…" placeholderTextColor={dark ? "#94a3b8" : "#81948a"} accessibilityLabel="Cari katalog produk Mitra" style={[resolveMobileStyle(styles.partnerSearch), { color: colors.ink, backgroundColor: colors.search, borderColor: colors.line }]}/>
      <View style={resolveMobileStyle(styles.partnerFilters)}>{brands.map((item) => <Pressable key={item} onPress={() => setBrand(item)} style={[resolveMobileStyle(styles.partnerFilter), { backgroundColor: colors.surface, borderColor: colors.line }, brand === item && resolveMobileStyle(styles.partnerFilterActive)]}><Text style={[resolveMobileStyle(styles.partnerFilterText), { color: colors.ink }, brand === item && resolveMobileStyle(styles.partnerFilterTextActive)]}>{item}</Text></Pressable>)}</View>
      <View style={resolveMobileStyle(styles.partnerCountRow)}><Text style={[resolveMobileStyle(styles.partnerSectionTitle), { color: colors.ink }]}>Katalog produk</Text><Text style={resolveMobileStyle(styles.partnerCount)}>{items.length} SKU tersedia</Text></View>
      {error ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.error)}>{error}</Text> : null}
    </View>} ListEmptyComponent={loading ? <ThemedActivityIndicator color="#08784f"/> : <Text style={[resolveMobileStyle(styles.empty), { color: colors.muted }]}>{error ? "" : "Produk tidak ditemukan."}</Text>} renderItem={({ item }) => <View style={[resolveMobileStyle(styles.partnerProductCard), { backgroundColor: colors.surface, borderColor: colors.line }]}>
      <View style={[resolveMobileStyle(styles.partnerPhotoWrap), { backgroundColor: dark ? "#0b1712" : "#f8fafc" }]}><ProductPhoto fileId={item.photoFileId ?? null} name={item.name}/></View>
      <View style={resolveMobileStyle(styles.partnerProductCopy)}><Text style={resolveMobileStyle(styles.partnerSku)}>{item.sku}</Text><Text style={[resolveMobileStyle(styles.partnerProductName), { color: colors.ink }]}>{item.name}</Text><Text style={[resolveMobileStyle(styles.partnerProductMeta), { color: colors.muted }]}>{item.pcsPerCarton} PCS per karton</Text><View style={resolveMobileStyle(styles.partnerPriceLine)}><Text style={resolveMobileStyle(styles.partnerPcsPrice)}>{rupiah(item.pricePcs)} / PCS</Text><Text style={resolveMobileStyle(styles.partnerCartonPrice)}>{rupiah(item.priceCarton)} / karton</Text></View><Pressable accessibilityRole="button" accessibilityLabel={`Tambahkan ${item.name} ke keranjang pesanan`} onPress={() => router.push({ pathname: "/(tabs)/orders", params: { productId: item.id } } as never)} style={resolveMobileStyle(styles.partnerAdd)}><Ionicons name="add" size={17} color="#fff"/><Text style={resolveMobileStyle(styles.partnerAddText)}>Tambah ke keranjang</Text></Pressable></View>
    </View>} />
  </View>;
}

function SalesCatalog({ dark }: { dark: boolean }) {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(() => {
    setLoading(true);
    return apiFetch<CatalogItem[]>("/api/v1/pricing/catalog")
      .then((data) => { setItems(data); setError(""); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Katalog gagal dimuat"))
      .finally(() => setLoading(false));
  }, []);

  useFocusEffect(useCallback(() => { void refresh(); return undefined; }, [refresh]));

  const colors = dark ? { page: "#071b16", surface: "#10271f", ink: "#f0fdf4", muted: "#a7c7b5", line: "#315445" } : { page: "#ecfdf5", surface: "#fff", ink: "#0f172a", muted: "#64748b", line: "#e2e8f0" };
  return (
    <View style={[resolveMobileStyle(styles.box), { backgroundColor: colors.page }]}>
      <Text style={[resolveMobileStyle(styles.screenTitle), { color: dark ? "#86efac" : "#047857" }]}>Produk & Harga</Text>
      <Text style={[resolveMobileStyle(styles.intro), { color: colors.muted }]}>Katalog aktif dengan foto produk dan harga resmi Pusat.</Text>
      {loading ? <ThemedActivityIndicator color="#047857" /> : null}
      {error ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.error)}>{error}</Text> : null}
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={resolveMobileStyle(styles.listContent)}
        ListEmptyComponent={!loading && !error ? <Text style={[resolveMobileStyle(styles.empty), { color: colors.muted }]}>Belum ada produk aktif.</Text> : null}
        renderItem={({ item }) => <CatalogCard item={item} dark={dark} colors={colors} />}
      />
    </View>
  );
}

function CentralProductManager({ dark }: { dark: boolean }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [message, setMessage] = useState("");
  const [historyProductId, setHistoryProductId] = useState<string | null>(null);
  const [priceHistory, setPriceHistory] = useState<PriceVersion[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const colors: CatalogPalette = dark
    ? { page: "#071b16", surface: "#10271f", ink: "#f0fdf4", muted: "#a7c7b5", line: "#315445" }
    : { page: "#ecfdf5", surface: "#fff", ink: "#0f172a", muted: "#64748b", line: "#c8ddd1" };

  const refresh = useCallback(() => {
    setLoading(true);
    return apiFetch<Product[]>("/api/v1/products")
      .then((data) => { setProducts(data); setMessage(""); })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Master produk gagal dimuat"))
      .finally(() => setLoading(false));
  }, []);

  useFocusEffect(useCallback(() => { void refresh(); return undefined; }, [refresh]));

  function startCreate() {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
    setMessage("");
  }

  function startEdit(product: Product) {
    setEditing(product);
    setForm({ sku: product.sku, name: product.name, pcsPerCarton: String(product.pcsPerCarton), pricePcs: String(product.pricePcs), priceCarton: String(product.priceCarton), photoUri: "", scheduledEffectiveAt: "" });
    setFormOpen(true);
    setMessage("");
  }

  async function saveProduct() {
    const ppc = Number(form.pcsPerCarton), carton = Number(form.priceCarton), pcs = unitPrice(carton, ppc);
    if (!form.name.trim() || !Number.isSafeInteger(ppc) || ppc < 1 || !Number.isSafeInteger(pcs) || pcs < 1 || !Number.isSafeInteger(carton) || carton < 1 || (!editing && !form.sku.trim())) {
      setMessage("Lengkapi SKU, nama, isi karton, dan harga karton dengan nilai positif.");
      return;
    }
    setSaving(true);
    let photoError = "";
    try {
      let productId = editing?.id;
      if (!editing) {
        const created = await apiFetch<{ id: string }>("/api/v1/products", { method: "POST", body: JSON.stringify({ sku: form.sku.trim(), name: form.name.trim(), pcsPerCarton: ppc, pricePcs: pcs, priceCarton: carton, isActive: false }) });
        productId = created.id;
      } else {
        const priceChanged = pcs !== editing.pricePcs || carton !== editing.priceCarton;
        const scheduledInput = form.scheduledEffectiveAt.trim();
        const scheduledAt = scheduledInput ? new Date(scheduledInput.replace(" ", "T")) : null;
        if (scheduledInput && (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(scheduledInput) || !scheduledAt || Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now())) throw new Error("Jadwal harga harus berformat YYYY-MM-DD HH:mm dan menggunakan waktu yang masih akan datang.");
        if (scheduledAt && !priceChanged) throw new Error("Ubah harga terlebih dahulu sebelum membuat jadwal harga.");
        await apiFetch(`/api/v1/products/${editing.id}`, { method: "PATCH", body: JSON.stringify({ name: form.name.trim(), pcsPerCarton: ppc }) });
        if (priceChanged) {
          await apiFetch("/api/v1/pricing/versions", { method: "POST", body: JSON.stringify({ versionCode: `MOBILE-${Date.now()}`, effectiveAt: scheduledAt?.toISOString() ?? new Date().toISOString(), items: [{ productId: editing.id, pricePcs: pcs, priceCarton: carton }] }) });
        }
        setMessage("Perubahan produk dan harga tersimpan.");
      }
      if (form.photoUri && productId) {
        try { await uploadProductPhotoFromUri(productId, form.photoUri, "image/jpeg"); }
        catch (error) { photoError = error instanceof Error ? error.message : "unggah foto gagal"; }
      }
      setFormOpen(false);
      setEditing(null);
      setForm(emptyForm);
      await refresh();
      if (photoError) setMessage(`Data produk tersimpan, tetapi foto gagal diunggah (${photoError}). Gunakan tombol Tambah foto pada kartu produk untuk mencoba lagi.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Produk tidak dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function choosePhoto(product: Product) {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setMessage("Akses foto ditolak. Izinkan akses Pustaka Foto pada pengaturan perangkat, lalu coba lagi.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, quality: 0.9 });
    if (result.canceled || !result.assets[0]) return;
    try {
      setMessage(`Menyimpan foto ${product.sku}…`);
      await uploadProductPhotoFromUri(product.id, result.assets[0].uri, result.assets[0].mimeType ?? "image/jpeg");
      await refresh();
      setMessage(`Foto ${product.sku} tersimpan di katalog.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Foto produk gagal diunggah.");
    }
  }

  async function chooseFormPhoto() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setMessage("Akses foto ditolak. Izinkan akses Pustaka Foto pada pengaturan perangkat, lalu coba lagi.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, quality: 0.9 });
    if (!result.canceled && result.assets[0]) setForm((old) => ({ ...old, photoUri: result.assets[0].uri }));
  }

  async function fetchPriceHistory(productId: string) {
    setHistoryLoading(true);
    setHistoryError("");
    try {
      setPriceHistory(await apiFetch<PriceVersion[]>(`/api/v1/pricing/versions?productId=${encodeURIComponent(productId)}`));
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Riwayat harga gagal dimuat.");
    } finally {
      setHistoryLoading(false);
    }
  }

  async function openPriceHistory(product: Product) {
    if (historyProductId === product.id) { setHistoryProductId(null); return; }
    setHistoryProductId(product.id);
    await fetchPriceHistory(product.id);
  }

  function changeStatus(product: Product) {
    if (!product.isActive && !product.photoFileId) {
      setMessage("Unggah foto produk yang benar sebelum mengaktifkan SKU.");
      return;
    }
    Alert.alert(product.isActive ? "Nonaktifkan produk?" : "Aktifkan produk?", product.name, [
      { text: "Batal", style: "cancel" },
      { text: product.isActive ? "Nonaktifkan" : "Aktifkan", onPress: () => {
        void apiFetch(`/api/v1/products/${product.id}/${product.isActive ? "deactivate" : "activate"}`, { method: "POST" })
          .then(() => refresh())
          .catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Status produk tidak berubah."));
      } },
    ]);
  }

  return (
    <KeyboardAvoidingView style={[resolveMobileStyle(styles.box), { backgroundColor: colors.page }]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <FlatList
        data={products}
        keyExtractor={(product) => product.id}
        contentContainerStyle={resolveMobileStyle(styles.listContent)}
        ListHeaderComponent={
          <View style={resolveMobileStyle(styles.masterHeader)}>
            <View style={resolveMobileStyle(styles.titleRow)}><View style={{ flex: 1 }}><Text style={[resolveMobileStyle(styles.screenTitle), { color: dark ? "#86efac" : "#047857" }]}>Master Produk</Text><Text style={[resolveMobileStyle(styles.intro), { color: colors.muted }]}>{products.length} SKU · produk tanpa foto tidak dapat diaktifkan</Text></View><Ionicons name="cube" size={27} color="#d4a900" /></View>
            {message ? <Text accessibilityLiveRegion="polite" style={[resolveMobileStyle(styles.message), dark && { color: "#fef3c7", backgroundColor: "#3b2b0b", borderColor: "#8b6b1d" }]}>{message}</Text> : null}
            <Pressable accessibilityRole="button" onPress={startCreate} style={resolveMobileStyle(styles.primaryButton)}><Ionicons name="add-circle-outline" size={20} color="#fff"/><Text style={resolveMobileStyle(styles.primaryButtonText)}>Produk baru</Text></Pressable>
            {formOpen ? <View style={[resolveMobileStyle(styles.formCard), { backgroundColor: colors.surface, borderColor: colors.line }]}>
              <Text style={[resolveMobileStyle(styles.formTitle), { color: colors.ink }]}>{editing ? `Edit ${editing.sku}` : "Produk baru"}</Text>
              {!editing ? <Field dark={dark} label="SKU" value={form.sku} onChangeText={(sku) => setForm((old) => ({ ...old, sku }))} autoCapitalize="characters" placeholder="Contoh UJ-UM-200-VARIAN"/> : null}
              <Field dark={dark} label="Nama dan varian" value={form.name} onChangeText={(name) => setForm((old) => ({ ...old, name }))} placeholder="Nama, ukuran, varian"/>
              <Field dark={dark} label="PCS per karton" value={form.pcsPerCarton} onChangeText={(pcsPerCarton) => setForm((old) => ({ ...old, pcsPerCarton }))} keyboardType="number-pad"/>
              <View style={resolveMobileStyle(styles.priceFields)}><View style={[resolveMobileStyle(styles.computedPrice), dark && { backgroundColor: "#0b1712", borderColor: colors.line }]}><Text style={resolveMobileStyle(styles.computedLabel)}>HARGA PCS · OTOMATIS</Text><Text style={[resolveMobileStyle(styles.computedValue), dark && { color: "#86efac" }]}>{rupiah(pcsPrice(form))}</Text><Text style={[resolveMobileStyle(styles.computedHelp), { color: colors.muted }]}>Harga karton ÷ isi karton, dibulatkan ke rupiah terdekat.</Text></View><Field dark={dark} label="Harga karton" value={form.priceCarton} onChangeText={(priceCarton) => setForm((old) => ({ ...old, priceCarton }))} keyboardType="number-pad"/></View>
              {editing ? <View style={[resolveMobileStyle(styles.scheduleBox), dark && { backgroundColor: "#211b0d", borderColor: "#74591c" }]}><Field dark={dark} label="Jadwalkan harga (opsional)" value={form.scheduledEffectiveAt} onChangeText={(scheduledEffectiveAt) => setForm((old) => ({ ...old, scheduledEffectiveAt }))} placeholder="YYYY-MM-DD HH:mm" autoCapitalize="none"/><Text style={[resolveMobileStyle(styles.historySubtitle), { color: colors.muted }]}>Kosongkan agar harga berlaku segera. Waktu mengikuti zona lokal perangkat.</Text></View> : null}
              <View style={[resolveMobileStyle(styles.preview), dark && { backgroundColor: "#0b1712" }]}><Text style={resolveMobileStyle(styles.previewLabel)}>Konversi dan harga</Text><Text style={[resolveMobileStyle(styles.previewText), dark && { color: "#d1fae5" }]}>1 karton = {Number(form.pcsPerCarton) || 0} PCS · PCS {rupiah(pcsPrice(form))} · karton {rupiah(Number(form.priceCarton) || 0)}</Text></View>
              <Pressable accessibilityRole="button" onPress={() => void chooseFormPhoto()} style={[resolveMobileStyle(styles.photoPicker), dark && { backgroundColor: "#0b1712", borderColor: "#3d8a66" }]}>
                {form.photoUri ? <Image source={{ uri: form.photoUri }} resizeMode="contain" style={resolveMobileStyle(styles.formPhotoPreview)}/> : <Ionicons name="image-outline" size={25} color="#047857"/>}
                <View style={{ flex: 1 }}><Text style={[resolveMobileStyle(styles.photoPickerTitle), dark && { color: "#d1fae5" }]}>{form.photoUri ? "Ganti foto yang dipilih" : editing?.photoFileId ? "Tambah foto atau ganti foto utama" : "Pilih foto produk"}</Text><Text style={[resolveMobileStyle(styles.photoPickerHelp), { color: colors.muted }]}>JPEG, PNG, atau WebP · maksimal 10 MB</Text></View><Ionicons name="chevron-forward" size={18} color="#047857"/>
              </Pressable>
              <View style={resolveMobileStyle(styles.formActions)}><Pressable disabled={saving} onPress={() => void saveProduct()} style={[resolveMobileStyle(styles.primaryButton), saving && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.primaryButtonText)}>{saving ? "Menyimpan…" : "Simpan master"}</Text></Pressable><Pressable onPress={() => { setFormOpen(false); setEditing(null); }} style={resolveMobileStyle(styles.secondaryButton)}><Text style={resolveMobileStyle(styles.secondaryText)}>Batal</Text></Pressable></View>
            </View> : null}
            {loading ? <ThemedActivityIndicator color="#047857" style={{ marginVertical: 12 }} /> : null}
          </View>
        }
        ListEmptyComponent={!loading ? <Text style={resolveMobileStyle(styles.empty)}>Belum ada produk.</Text> : null}
        renderItem={({ item }) => <View style={[resolveMobileStyle(styles.masterCard), { backgroundColor: colors.surface, borderColor: dark ? colors.line : "#d4af37" }]}>
          <ProductPhoto fileId={item.photoFileId ?? null} name={item.name} />
          <View style={resolveMobileStyle(styles.productInfo)}>
            <View style={resolveMobileStyle(styles.titleRow)}><Text style={[resolveMobileStyle(styles.name), { color: colors.ink }]}>{item.name}</Text><Text style={[resolveMobileStyle(styles.statusTag), item.isActive ? resolveMobileStyle(styles.activeTag) : dark ? { backgroundColor: "#263746", color: "#cbd5e1" } : resolveMobileStyle(styles.inactiveTag)]}>{item.isActive ? "Aktif" : "Nonaktif"}</Text></View>
            <Text style={[resolveMobileStyle(styles.detail), { color: colors.muted }]}>{item.sku} · {item.pcsPerCarton} PCS/karton</Text>
            <Text style={resolveMobileStyle(styles.price)}>PCS {rupiah(item.pricePcs)} · Karton {rupiah(item.priceCarton)}</Text>
            <View style={resolveMobileStyle(styles.cardActions)}>
              <Pressable accessibilityRole="button" onPress={() => void choosePhoto(item)} style={resolveMobileStyle(styles.secondaryButton)}><Ionicons name="image-outline" size={17} color="#047857"/><Text style={resolveMobileStyle(styles.secondaryText)}>{item.photoFileId ? "Ganti / tambah foto" : "Tambah foto"}</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={() => void openPriceHistory(item)} style={resolveMobileStyle(styles.secondaryButton)}><Ionicons name="time-outline" size={17} color="#047857"/><Text style={resolveMobileStyle(styles.secondaryText)}>{historyProductId === item.id ? "Tutup riwayat" : "Riwayat harga"}</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={() => startEdit(item)} style={resolveMobileStyle(styles.secondaryButton)}><Ionicons name="create-outline" size={17} color="#047857"/><Text style={resolveMobileStyle(styles.secondaryText)}>Edit</Text></Pressable>
              <Pressable accessibilityRole="button" disabled={!item.isActive && !item.photoFileId} onPress={() => changeStatus(item)} style={[resolveMobileStyle(styles.secondaryButton), !item.isActive && !item.photoFileId && resolveMobileStyle(styles.disabled)]}><Ionicons name={item.isActive ? "pause-circle-outline" : "checkmark-circle-outline"} size={17} color="#a77300"/><Text style={resolveMobileStyle(styles.statusAction)}>{item.isActive ? "Nonaktifkan" : "Aktifkan"}</Text></Pressable>
            </View>
            {historyProductId === item.id ? <View style={[resolveMobileStyle(styles.priceHistoryPanel), dark && { backgroundColor: "#0b1712", borderColor: colors.line }]}><View style={resolveMobileStyle(styles.historyHeading)}><View><Text style={[resolveMobileStyle(styles.historyTitle), dark && { color: "#86efac" }]}>Versi harga</Text><Text style={[resolveMobileStyle(styles.historySubtitle), { color: colors.muted }]}>Efektif sekarang dan jadwal mendatang</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Muat ulang riwayat harga" disabled={historyLoading} onPress={() => void fetchPriceHistory(item.id)} style={resolveMobileStyle(styles.historyRefresh)}><Ionicons name="refresh" size={17} color="#08784f"/></Pressable></View>{historyLoading ? <ThemedActivityIndicator color="#08784f"/> : historyError ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.error)}>{historyError}</Text> : priceHistory.length ? priceHistory.map((version, index) => { const isFuture = new Date(version.effectiveAt).getTime() > Date.now(); const currentIndex = priceHistory.findIndex((row) => new Date(row.effectiveAt).getTime() <= Date.now()); const label = isFuture ? "Terjadwal" : index === currentIndex ? "Harga berlaku" : "Riwayat"; return <View key={version.id} style={[resolveMobileStyle(styles.historyRow), { backgroundColor: colors.surface, borderColor: colors.line }]}><View style={resolveMobileStyle(styles.historyRowTop)}><Text style={[resolveMobileStyle(styles.historyCode), { color: colors.muted }]}>{version.versionCode}</Text><Text style={[resolveMobileStyle(styles.historyBadge), isFuture ? resolveMobileStyle(styles.historyFuture) : index === currentIndex ? resolveMobileStyle(styles.historyCurrent) : resolveMobileStyle(styles.historyOld)]}>{label}</Text></View><Text style={[resolveMobileStyle(styles.historyPrice), { color: colors.ink }]}>{rupiah(version.pricePcs)} / PCS · {rupiah(version.priceCarton)} / karton</Text><Text style={[resolveMobileStyle(styles.historySubtitle), { color: colors.muted }]}>Berlaku {new Date(version.effectiveAt).toLocaleString("id-ID")} · {version.pcsPerCarton} PCS/karton</Text></View>; }) : <Text style={[resolveMobileStyle(styles.historySubtitle), { color: colors.muted }]}>Belum ada riwayat harga.</Text>}</View> : null}
          </View>
        </View>}
      />
    </KeyboardAvoidingView>
  );
}

function CatalogCard({ item, dark, colors }: { item: CatalogItem; dark: boolean; colors: CatalogPalette }) {
  return <View style={[resolveMobileStyle(styles.row), { backgroundColor: colors.surface, borderColor: dark ? colors.line : "#d4af37" }]}><ProductPhoto fileId={item.photoFileId ?? null} name={item.name}/><View style={resolveMobileStyle(styles.productInfo)}><Text style={[resolveMobileStyle(styles.name), { color: colors.ink }]}>{item.name}</Text><Text style={[resolveMobileStyle(styles.detail), { color: colors.muted }]}>{item.sku}</Text><Text style={[resolveMobileStyle(styles.price), { color: dark ? "#86efac" : "#047857" }]}>PCS {rupiah(item.pricePcs)} · Karton {rupiah(item.priceCarton)}</Text></View></View>;
}

function ProductPhoto({ fileId, name }: { fileId: string | null; name: string }) {
  return <ProductImage fileId={fileId} name={name} style={resolveMobileStyle(styles.image)} />;
}

function Field(props: React.ComponentProps<typeof TextInput> & { label: string; dark?: boolean }) {
  const { label, dark = false, ...inputProps } = props;
  return <View style={resolveMobileStyle(styles.fieldWrap)}><Text style={[resolveMobileStyle(styles.fieldLabel), dark && { color: "#d1fae5" }]}>{label}</Text><TextInput {...inputProps} style={[resolveMobileStyle(styles.input), dark && { borderColor: "#315445", color: "#f0fdf4", backgroundColor: "#0b1712" }]} placeholderTextColor={dark ? "#94a3b8" : "#94a3b8"} /></View>;
}

function rupiah(value: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
}

function pcsPrice(form: ProductForm) {
  return unitPrice(Number(form.priceCarton), Number(form.pcsPerCarton));
}

const styles = StyleSheet.create({
  partnerCatalogPage: { flex: 1, backgroundColor: "#edf5f0" }, partnerCatalogList: { padding: 13, paddingBottom: 26, gap: 10 }, partnerCatalogHeader: { gap: 8, marginBottom: 4 }, partnerEyebrow: { color: "#a56a05", fontSize: 9, fontWeight: "900", letterSpacing: 1.2 }, partnerTitle: { color: "#075b40", fontSize: 22, fontWeight: "900" }, partnerIntro: { color: "#587368", fontSize: 12, lineHeight: 17 }, partnerSearch: { minHeight: 44, backgroundColor: "#fff", borderWidth: 1, borderColor: "#c9ddd1", borderRadius: 12, paddingHorizontal: 12, color: "#173b2c", marginTop: 3 }, partnerFilters: { flexDirection: "row", gap: 7, marginVertical: 2 }, partnerFilter: { borderRadius: 20, paddingHorizontal: 13, paddingVertical: 8, borderWidth: 1, borderColor: "#c9ddd1", backgroundColor: "#fff" }, partnerFilterActive: { backgroundColor: "#08784f", borderColor: "#08784f" }, partnerFilterText: { color: "#244a39", fontSize: 10, fontWeight: "800" }, partnerFilterTextActive: { color: "#fff" }, partnerCountRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 5 }, partnerSectionTitle: { color: "#12352a", fontSize: 15, fontWeight: "900" }, partnerCount: { color: "#08784f", fontSize: 10, fontWeight: "800" }, partnerProductCard: { backgroundColor: "#fff", borderRadius: 15, borderWidth: 1, borderColor: "#d5e4db", padding: 10, flexDirection: "row", gap: 10, elevation: 1 }, partnerPhotoWrap: { width: 88, height: 118, borderRadius: 11, backgroundColor: "#f8fafc", alignItems: "center", justifyContent: "center" }, partnerProductCopy: { flex: 1, gap: 4 }, partnerSku: { color: "#a56a05", fontSize: 9, fontWeight: "900" }, partnerProductName: { color: "#173b2c", fontSize: 13, fontWeight: "900" }, partnerProductMeta: { color: "#587368", fontSize: 10 }, partnerPriceLine: { gap: 2, marginVertical: 2 }, partnerPcsPrice: { color: "#08784f", fontSize: 11, fontWeight: "900" }, partnerCartonPrice: { color: "#956300", fontSize: 10, fontWeight: "800" }, partnerAdd: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 10, backgroundColor: "#08784f", paddingHorizontal: 10, paddingVertical: 7 }, partnerAddText: { color: "#fff", fontSize: 10, fontWeight: "900" },
  box: { flex: 1, padding: 16, gap: 10, backgroundColor: "#ecfdf5" },
  screenTitle: { fontSize: 23, color: "#047857", fontWeight: "800" },
  intro: { color: "#64748b", fontSize: 12, marginTop: 3 },
  listContent: { gap: 10, paddingBottom: 20 },
  row: { padding: 13, borderRadius: 17, backgroundColor: "white", gap: 12, borderLeftWidth: 4, borderLeftColor: "#d4af37", flexDirection: "row", alignItems: "center" },
  image: { width: 82, height: 102, borderRadius: 11, backgroundColor: "#f8fafc" },
  imageFallback: { width: 82, height: 102, borderRadius: 11, backgroundColor: "#f1f5f9", alignItems: "center", justifyContent: "center" },
  fallbackText: { color: "#64748b", fontSize: 9, marginTop: 3 },
  productInfo: { flex: 1, gap: 5 },
  name: { fontSize: 16, fontWeight: "700", color: "#0f172a", flexShrink: 1 },
  detail: { color: "#64748b", fontSize: 11 },
  price: { color: "#047857", marginTop: 2, fontSize: 12, fontWeight: "600" },
  error: { color: "#b91c1c", padding: 10 },
  empty: { color: "#64748b", padding: 16, textAlign: "center" },
  masterHeader: { gap: 10, paddingBottom: 4 },
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  primaryButton: { minHeight: 44, paddingHorizontal: 14, borderRadius: 13, backgroundColor: "#047857", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  primaryButtonText: { color: "white", fontSize: 13, fontWeight: "800" },
  secondaryButton: { minHeight: 36, paddingHorizontal: 10, borderRadius: 11, borderWidth: 1, borderColor: "#c8ddd1", backgroundColor: "#fff", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  secondaryText: { color: "#047857", fontSize: 11, fontWeight: "700" },
  statusAction: { color: "#946700", fontSize: 11, fontWeight: "700" },
  disabled: { opacity: 0.45 },
  message: { color: "#064e3b", backgroundColor: "#fff8df", borderColor: "#e5be52", borderWidth: 1, borderRadius: 12, padding: 10, fontSize: 12 },
  masterCard: { padding: 12, borderRadius: 17, backgroundColor: "#fff", borderLeftWidth: 4, borderLeftColor: "#d4af37", flexDirection: "row", gap: 12, alignItems: "center" },
  statusTag: { overflow: "hidden", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 4, fontSize: 9, fontWeight: "800" },
  activeTag: { backgroundColor: "#dcfce7", color: "#166534" },
  inactiveTag: { backgroundColor: "#f1f5f9", color: "#64748b" },
  cardActions: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 5 },
  priceHistoryPanel: { gap: 8, marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: "#f3faf6", borderWidth: 1, borderColor: "#c9ddd1" },
  historyHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  historyTitle: { color: "#075b40", fontSize: 12, fontWeight: "900" },
  historySubtitle: { color: "#64748b", fontSize: 10, lineHeight: 14 },
  historyRefresh: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "#e4f3ea" },
  historyRow: { padding: 9, gap: 3, borderRadius: 10, backgroundColor: "#fff", borderWidth: 1, borderColor: "#e2eee6" },
  historyRowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  historyCode: { flex: 1, color: "#587368", fontSize: 9, fontWeight: "800" },
  historyBadge: { overflow: "hidden", borderRadius: 12, paddingHorizontal: 7, paddingVertical: 3, fontSize: 9, fontWeight: "800" },
  historyFuture: { color: "#8a5b00", backgroundColor: "#fef3c7" },
  historyCurrent: { color: "#166534", backgroundColor: "#dcfce7" },
  historyOld: { color: "#475569", backgroundColor: "#f1f5f9" },
  historyPrice: { color: "#173b2c", fontSize: 11, fontWeight: "800" },
  formCard: { padding: 14, gap: 9, borderWidth: 1, borderColor: "#c8ddd1", borderRadius: 17, backgroundColor: "#fff", elevation: 2 },
  photoPicker: { minHeight: 66, padding: 10, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: "#78bba0", backgroundColor: "#f0fdf4", flexDirection: "row", gap: 10, alignItems: "center" },
  formPhotoPreview: { width: 52, height: 52, borderRadius: 9, backgroundColor: "#fff" },
  photoPickerTitle: { color: "#064e3b", fontSize: 12, fontWeight: "800" },
  photoPickerHelp: { color: "#64748b", fontSize: 10, marginTop: 3 },
  formTitle: { color: "#064e3b", fontSize: 17, fontWeight: "800", marginBottom: 1 },
  fieldWrap: { flex: 1, gap: 4 },
  fieldLabel: { color: "#334155", fontSize: 11, fontWeight: "700" },
  input: { minHeight: 43, borderColor: "#cbd5e1", borderWidth: 1, borderRadius: 11, paddingHorizontal: 11, color: "#0f172a", backgroundColor: "#fff", fontSize: 14 },
  computedPrice: { flex: 1, minHeight: 58, justifyContent: "center", paddingHorizontal: 10, paddingVertical: 7, borderRadius: 11, borderWidth: 1, borderColor: "#c8ddd1", backgroundColor: "#ecfdf5" },
  computedLabel: { color: "#047857", fontSize: 9, fontWeight: "900", letterSpacing: 0.4 },
  computedValue: { color: "#064e3b", fontSize: 14, fontWeight: "900", marginTop: 3 },
  computedHelp: { color: "#64748b", fontSize: 8, marginTop: 2 },
  priceFields: { flexDirection: "row", gap: 8 },
  scheduleBox: { gap: 5, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: "#e5d39a", backgroundColor: "#fffbeb" },
  preview: { borderRadius: 11, backgroundColor: "#ecfdf5", padding: 10, gap: 3 },
  previewLabel: { color: "#047857", textTransform: "uppercase", letterSpacing: 0.6, fontSize: 9, fontWeight: "800" },
  previewText: { color: "#064e3b", fontSize: 12, fontWeight: "700" },
  formActions: { flexDirection: "row", gap: 8 },
});
