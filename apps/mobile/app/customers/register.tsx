import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useCallback, useState } from "react";
import { Stack, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {Alert, Image, Pressable, ScrollView, Text, TextInput, View, StyleSheet} from "react-native";
import { Camera, CircleLayer, MapView, ShapeSource } from "@maplibre/maplibre-react-native";
import { readCurrentPosition, capturePhotoUri, pickGalleryPhoto } from "../../src/native/fieldTools";
import { createCustomer, uploadImageFromUri } from "../../src/api";
import { enqueueOffline } from "../../src/offline/db";
import { isNetworkFailure } from "../../src/offline/network";
import { MAP_STYLE_DARK, MAP_STYLE_LIGHT } from "../../src/maps/styles";
import { useMobileTheme } from "../../src/theme/ThemeContext";

type Point = GeoJSON.Feature<GeoJSON.Point, Record<string, never>>;
const pointFeature = (lng: number, lat: number): Point => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [lng, lat] } });

export default function CustomerRegisterScreen() {
  const router = useRouter();
  const { dark } = useMobileTheme();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoMime, setPhotoMime] = useState("image/jpeg");
  const [photoName, setPhotoName] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [gpsMessage, setGpsMessage] = useState("");

  const useGps = useCallback(async () => {
    const pos = await readCurrentPosition();
    setLat(pos.latitude);
    setLng(pos.longitude);
    setAccuracy(pos.accuracy ?? null);
    setGpsMessage(`Lokasi tersimpan: ${pos.latitude.toFixed(5)}, ${pos.longitude.toFixed(5)}${pos.accuracy != null ? ` (akurasi ±${Math.round(pos.accuracy)} m)` : ""}`);
  }, []);

  const onGallery = useCallback(async () => {
    try {
      const photo = await pickGalleryPhoto();
      if (photo) { setPhotoUri(photo.uri); setPhotoMime(photo.mimeType); setPhotoName(photo.fileName); }
    } catch (error) {
      Alert.alert("Galeri", error instanceof Error ? error.message : "Foto tidak dapat dipilih.");
    }
  }, []);

  const onCamera = useCallback(async () => {
    try {
      const uri = await capturePhotoUri();
      if (uri) { setPhotoUri(uri); setPhotoMime("image/jpeg"); setPhotoName(undefined); }
    } catch (error) {
      Alert.alert("Kamera", error instanceof Error ? error.message : "Kamera tidak dapat dibuka.");
    }
  }, []);

  async function save() {
    if (!name || !address || !phone || lat == null || lng == null || !photoUri) {
      Alert.alert("Validasi", "Nama, alamat, HP, foto, dan lokasi GPS wajib.");
      return;
    }
    setBusy(true);
    let uploadedPhotoFileId: string | undefined;
    try {
      const { id } = await uploadImageFromUri(photoUri, photoMime, photoName);
      uploadedPhotoFileId = id;
      await createCustomer({ name, address, phone, latitude: lat, longitude: lng, photoFileId: id });
      Alert.alert("Berhasil", "Pelanggan tersimpan.");
      router.back();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal";
      if (isNetworkFailure(e)) {
        const key = `customer-${Date.now()}`;
        enqueueOffline("customer", { name, address, phone, latitude: lat, longitude: lng, photoFileId: uploadedPhotoFileId, photoUri, photoMime, photoName, queuedAt: new Date().toISOString() }, key);
        Alert.alert("Offline", "Disimpan ke outbox lokal — akan disinkronkan saat online.");
        router.back();
        return;
      }
      Alert.alert("Error", msg);
    } finally {
      setBusy(false);
    }
  }

  return (
  <>
    <Stack.Screen options={{ title: "Registrasi Warung" }} />
    <ScrollView
      contentContainerStyle={resolveMobileStyle(styles.box)}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      <Text style={resolveMobileStyle(styles.title)}>Registrasi warung</Text>
      <Pressable accessibilityRole="button" onPress={() => void useGps().catch((err) => { const message = err instanceof Error ? err.message : "Lokasi tidak tersedia."; setGpsMessage(message); Alert.alert("GPS", message); })} style={resolveMobileStyle(styles.gpsButton)}><Ionicons name="locate-outline" size={18} color="#fff"/><Text style={resolveMobileStyle(styles.buttonText)}>Gunakan Lokasi Saya Sekarang</Text></Pressable>
      {lat != null && lng != null ? (
        <Text style={resolveMobileStyle(styles.coords)}>Lat {lat.toFixed(5)}, Lng {lng.toFixed(5)}{accuracy != null ? ` (±${Math.round(accuracy)}m)` : ""}</Text>
      ) : gpsMessage ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.gpsError)}>{gpsMessage}</Text> : null}
      <Text style={resolveMobileStyle(styles.sectionTitle)}>Titik lokasi warung</Text>
      <Text style={resolveMobileStyle(styles.mapHelp)}>Ketuk peta untuk memilih titik, atau gunakan GPS perangkat untuk mengisi posisi saat ini.</Text>
      <View style={resolveMobileStyle(styles.mapFrame)}><MapView style={StyleSheet.absoluteFill} mapStyle={dark ? MAP_STYLE_DARK : MAP_STYLE_LIGHT} logoEnabled attributionEnabled localizeLabels onPress={(feature) => { if (feature.geometry.type !== "Point") return; const [longitude, latitude] = feature.geometry.coordinates; if (typeof longitude === "number" && typeof latitude === "number") { setLng(longitude); setLat(latitude); setAccuracy(null); setGpsMessage(""); } }}><Camera centerCoordinate={lng != null && lat != null ? [lng, lat] : [107.6191, -6.9175]} zoomLevel={lng != null && lat != null ? 16 : 11} animationDuration={250}/>{lng != null && lat != null ? <ShapeSource id="customer-register-pin" shape={pointFeature(lng, lat)}><CircleLayer id="customer-register-halo" style={{ circleColor: "#fff", circleRadius: 14, circleStrokeWidth: 2, circleStrokeColor: "#d7a92e" }}/><CircleLayer id="customer-register-dot" style={{ circleColor: "#08784f", circleRadius: 8, circleStrokeColor: "#fff", circleStrokeWidth: 2 }}/></ShapeSource> : null}</MapView></View>
      <Text style={resolveMobileStyle(styles.attribution)}>© OpenStreetMap · OpenFreeMap · MapLibre</Text>
      <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} placeholder="Nama warung" value={name} onChangeText={setName} style={resolveMobileStyle(styles.input)} />
      <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} placeholder="Alamat lengkap" value={address} onChangeText={setAddress} style={[resolveMobileStyle(styles.input), { minHeight: 72 }]} multiline />
      <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} placeholder="Nomor HP" value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={resolveMobileStyle(styles.input)} />
      <View style={resolveMobileStyle(styles.row)}>
        <Pressable accessibilityRole="button" onPress={() => void onCamera()} style={resolveMobileStyle(styles.secondaryButton)}><Ionicons name="camera-outline" size={18} color={dark ? "#a7f3d0" : "#08784f"}/><Text style={resolveMobileStyle(styles.secondaryButtonText)}>Kamera</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => void onGallery()} style={resolveMobileStyle(styles.secondaryButton)}><Ionicons name="images-outline" size={18} color={dark ? "#a7f3d0" : "#08784f"}/><Text style={resolveMobileStyle(styles.secondaryButtonText)}>Galeri</Text></Pressable>
      </View>
      {photoUri ? <Image source={{ uri: photoUri }} style={resolveMobileStyle(styles.preview)} /> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void save()} style={[resolveMobileStyle(styles.saveButton), busy && { opacity: 0.5 }]}><Ionicons name="checkmark-circle-outline" size={19} color="#fff"/><Text style={resolveMobileStyle(styles.buttonText)}>{busy ? "Menyimpan…" : "Simpan pelanggan"}</Text></Pressable>
    </ScrollView>
  </>
  );
}

const styles = StyleSheet.create({
  box: { padding: 16, gap: 10, backgroundColor: "#ecfdf5" },
  title: { fontSize: 20, fontWeight: "700", color: "#047857" },
  input: { backgroundColor: "#fff", color: "#173b2c", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#a7f3d0" },
  coords: { fontSize: 12, color: "#065f46" },
  sectionTitle: { marginTop: 4, fontSize: 15, fontWeight: "800", color: "#12352a" },
  mapHelp: { fontSize: 12, color: "#587368", lineHeight: 18 },
  mapFrame: { height: 260, overflow: "hidden", borderRadius: 14, borderWidth: 1, borderColor: "#b9d1c3" },
  attribution: { fontSize: 10, color: "#647b70" },
  gpsError: { fontSize: 13, color: "#b91c1c", fontWeight: "600" },
  row: { flexDirection: "row", justifyContent: "space-around" },
  preview: { width: "100%", height: 160, borderRadius: 12 },
  gpsButton: { minHeight: 48, borderRadius: 12, backgroundColor: "#b45309", flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, paddingHorizontal: 14 },
  secondaryButton: { minHeight: 46, minWidth: 120, borderRadius: 12, borderWidth: 1, borderColor: "#78bba0", backgroundColor: "#e5f3eb", flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 7, paddingHorizontal: 16 },
  secondaryButtonText: { color: "#08784f", fontSize: 13, fontWeight: "800" },
  saveButton: { minHeight: 49, borderRadius: 12, backgroundColor: "#08784f", flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, paddingHorizontal: 14 },
  buttonText: { color: "#fff", fontSize: 13, fontWeight: "900" },
});
