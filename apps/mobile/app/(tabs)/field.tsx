import { ThemedActivityIndicator } from "../../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Alert, Button, Linking, Modal, Platform, Pressable, ScrollView, Text, TextInput, View, StyleSheet } from "react-native";
import { Camera as ExpoCamera, CameraView } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { Camera, CircleLayer, LineLayer, MapView, ShapeSource, UserLocation } from "@maplibre/maplibre-react-native";
import { apiFetch } from "../../src/api";
import { useMobileTheme } from "../../src/theme/ThemeContext";
import {
  authenticateBiometric,
  capturePhotoUri,
  pickGalleryUri,
  persistPhotoUri,
  readCurrentPosition,
  readPermissionSnapshot,
  requestFieldPermissions,
  type PermissionSnapshot,
} from "../../src/native/fieldTools";
import { enqueueOffline, getSyncMeta, readCachedEntities } from "../../src/offline/db";
import { MAP_STYLE_DARK, MAP_STYLE_LIGHT } from "../../src/maps/styles";

type CachedCustomer = { id: string; name: string; address?: string; latitude?: number; longitude?: number; phone?: string };
type RouteResponse = { geometry?: { type?: string; coordinates?: [number, number][] }; routes?: Array<{ geometry?: { coordinates?: [number, number][] } }>; polyline?: string; distanceMeters?: number; durationSeconds?: number; distance_m?: number; duration_s?: number };
type PlannedRoute = { id: string; routeDate: string; status: string };
type PlannedRouteDetail = PlannedRoute & { stops: Array<{ customerId: string; customerName: string; order: number }> };
type OpenVisit = { id: string; customerId: string; customerName: string; checkInAt: string | null; checkOutAt: string | null; noOrderReason?: string | null };

function routeCoordinates(response: RouteResponse): [number, number][] {
  if (response.geometry?.coordinates?.length) return response.geometry.coordinates;
  if (response.routes?.[0]?.geometry?.coordinates?.length) return response.routes[0].geometry.coordinates;
  if (!response.polyline) return [];
  const coordinates: [number, number][] = [];
  let index = 0;
  let latitude = 0;
  let longitude = 0;
  while (index < response.polyline.length) {
    let result = 0;
    let shift = 0;
    let byte: number;
    do { byte = response.polyline.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20);
    latitude += result & 1 ? ~(result >> 1) : result >> 1;
    result = 0;
    shift = 0;
    do { byte = response.polyline.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20);
    longitude += result & 1 ? ~(result >> 1) : result >> 1;
    coordinates.push([longitude / 1e5, latitude / 1e5]);
  }
  return coordinates;
}

function formatRouteDistance(meters: number): string {
  if (meters < 1) return "<1 m";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatRouteDuration(seconds: number): string {
  return seconds < 60 ? "<1 menit" : `${Math.round(seconds / 60)} menit`;
}

function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function FieldTab() {
  const router = useRouter();
  const { dark } = useMobileTheme();
  const [perms, setPerms] = useState<PermissionSnapshot | null>(null);
  const [customers, setCustomers] = useState<CachedCustomer[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [gpsWarnReason, setGpsWarnReason] = useState("");
  const [profile, setProfile] = useState<"motorcycle" | "car">("motorcycle");
  const [position, setPosition] = useState<{ latitude: number; longitude: number; accuracy?: number } | null>(null);
  const [route, setRoute] = useState<[number, number][]>([]);
  const [routeSummary, setRouteSummary] = useState("");
  const [routeLoading, setRouteLoading] = useState(false);
  const [todayPlan, setTodayPlan] = useState<PlannedRoute | null>(null);
  const [todayStops, setTodayStops] = useState<PlannedRouteDetail["stops"]>([]);
  const [visitHistory, setVisitHistory] = useState<OpenVisit[]>([]);
  const openVisits = useMemo(() => visitHistory.filter((visit) => !visit.checkOutAt), [visitHistory]);
  const [noOrderReasons, setNoOrderReasons] = useState<Record<string, string>>({});
  const [locationLoading, setLocationLoading] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);
  const [mapAttempt, setMapAttempt] = useState(0);
  const [log, setLog] = useState("");
  const [error, setError] = useState("");
  const cameraRef = useRef<CameraView>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraMountError, setCameraMountError] = useState("");

  const customerFeatures = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(() => ({
    type: "FeatureCollection",
    features: customers.filter((customer) => Number.isFinite(customer.latitude) && Number.isFinite(customer.longitude)).map((customer) => ({
      type: "Feature",
      id: customer.id,
      properties: { id: customer.id, name: customer.name, selected: selectedIds.includes(customer.id) },
      geometry: { type: "Point", coordinates: [customer.longitude!, customer.latitude!] },
    })),
  }), [customers, selectedIds]);
  const visitCustomers = useMemo(
    () => customers.filter((customer) => Number.isFinite(customer.latitude) && Number.isFinite(customer.longitude)),
    [customers],
  );
  useEffect(() => {
    if (customerId && !visitCustomers.some((customer) => customer.id === customerId)) setCustomerId("");
  }, [customerId, visitCustomers]);
  const routeFeature = useMemo<GeoJSON.Feature<GeoJSON.LineString> | null>(() => route.length > 1 ? ({
    type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: route },
  }) : null, [route]);
  const defaultCenter: [number, number] = useMemo(() => {
    const first = customers.find((customer) => customer.longitude != null && customer.latitude != null);
    return first ? [first.longitude!, first.latitude!] : [107.6098, -6.9147];
  }, [customers]);

  const refresh = useCallback(() => {
    void readPermissionSnapshot().then(setPerms).catch(() => setPerms(null));
    try { setCustomers(readCachedEntities<CachedCustomer>("customer")); } catch { setCustomers([]); }
    void apiFetch<CachedCustomer[]>("/api/v1/customers/map").then((rows) => {
      setCustomers(rows.filter((row) => Number.isFinite(row.latitude) && Number.isFinite(row.longitude)));
    }).catch(() => undefined);
    void apiFetch<PlannedRoute[]>("/api/v1/sales-routes").then(async (rows) => {
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
      const plan = rows.find((row) => row.routeDate.slice(0, 10) === today && row.status !== "completed") ?? null;
      setTodayPlan(plan);
      if (!plan) { setTodayStops([]); return; }
      const detail = await apiFetch<PlannedRouteDetail>(`/api/v1/sales-routes/${plan.id}`);
      setTodayStops(detail.stops);
      setSelectedIds(detail.stops.map((stop) => stop.customerId));
    }).catch(() => { setTodayPlan(null); setTodayStops([]); });
    void apiFetch<OpenVisit[]>("/api/v1/visits").then(setVisitHistory).catch(() => undefined);
  }, []);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  // MapLibre only reports a fully loaded style after its dependent resources finish.
  // Keep the map interactive when a remote tile/font host is slow or unavailable.
  useEffect(() => {
    setMapReady(false);
    setMapFailed(false);
    const timer = setTimeout(() => {
      setMapReady((ready) => {
        if (!ready) setMapFailed(true);
        return ready;
      });
    }, 12000);
    return () => clearTimeout(timer);
  }, [mapAttempt, dark]);

  // Some iOS camera-session failures never reach expo-camera's mount error
  // callback. Do not leave the user on an endless "preparing" screen.
  useEffect(() => {
    if (!cameraOpen || cameraReady || cameraMountError) return;
    const timer = setTimeout(() => {
      setCameraReady((ready) => {
        if (!ready) setCameraMountError("Kamera perangkat tidak merespons. Tutup aplikasi lain yang memakai kamera, lalu coba kamera perangkat.");
        return ready;
      });
    }, 10000);
    return () => clearTimeout(timer);
  }, [cameraOpen, cameraReady, cameraMountError]);

  function retryMap() {
    setMapReady(false);
    setMapFailed(false);
    setMapAttempt((attempt) => attempt + 1);
  }

  async function run(action: () => Promise<void>) {
    setError("");
    try { await action(); refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Operasi gagal"); }
  }

  async function beginCameraCapture() {
    // iOS devices have reported CameraView sessions that never become ready.
    // Use Apple's native camera picker on iPhone; it returns through the same
    // persistent local-photo/outbox path as the embedded Android camera.
    if (Platform.OS === "ios") {
      let permission = await ImagePicker.getCameraPermissionsAsync();
      if (permission.status !== "granted" && permission.canAskAgain) {
        permission = await ImagePicker.requestCameraPermissionsAsync();
      }
      setPerms(await readPermissionSnapshot());
      if (permission.status !== "granted") {
        if (!permission.canAskAgain) {
          Alert.alert("Izin kamera belum aktif", "Aktifkan akses Kamera untuk Niaga Kita di Pengaturan iPhone, lalu coba lagi.", [
            { text: "Nanti", style: "cancel" },
            { text: "Buka Pengaturan", onPress: () => { void Linking.openSettings(); } },
          ]);
          return;
        }
        throw new Error("Izin kamera belum diberikan. Izinkan Kamera untuk Niaga Kita lalu coba lagi.");
      }
      try {
        const uri = await capturePhotoUri();
        if (uri) queuePhoto(uri);
      } catch (captureError) {
        // Keep a second native camera path available on iPhone. The system
        // picker and CameraView use different native presentation/session
        // paths, so a picker failure must not strand the user at a dead end.
        const reason = captureError instanceof Error ? captureError.message : "Kamera iPhone tidak dapat dibuka.";
        Alert.alert(
          "Kamera iPhone tidak terdeteksi",
          `${reason}\n\nCoba kamera dalam aplikasi. Jika tetap gagal, pastikan izin Kamera aktif dan tidak ada aplikasi lain yang sedang menggunakan kamera.`,
          [
            { text: "Batal", style: "cancel" },
            { text: "Buka Pengaturan", onPress: () => { void Linking.openSettings(); } },
            { text: "Coba kamera aplikasi", onPress: () => {
              setCameraReady(false);
              setCameraMountError("");
              setCameraOpen(true);
            } },
          ],
        );
      }
      return;
    }
    let permission = await ImagePicker.getCameraPermissionsAsync();
    if (permission.status !== "granted" && permission.canAskAgain) permission = await ImagePicker.requestCameraPermissionsAsync();
    setPerms(await readPermissionSnapshot());
    if (permission.status !== "granted") {
      if (!permission.canAskAgain) {
        Alert.alert("Izin kamera belum aktif", "Aktifkan akses Kamera untuk Niaga Kita di Pengaturan iPhone, lalu coba lagi.", [
          { text: "Nanti", style: "cancel" },
          { text: "Buka Pengaturan", onPress: () => { void Linking.openSettings(); } },
        ]);
        return;
      }
      throw new Error("Izin kamera ditolak. Izinkan Kamera untuk Niaga Kita lalu coba lagi.");
    }
    setCameraReady(false);
    setCameraMountError("");
    setCameraOpen(true);
  }

  function queuePhoto(uri: string, photoName = "kunjungan.jpg") {
    const key = `photo-${Date.now()}`;
    enqueueOffline("photo", { uri, capturedAt: new Date().toISOString(), photoMime: "image/jpeg", photoName }, key);
    setLog("Foto tersimpan di perangkat dan masuk antrean sinkronisasi.");
  }

  async function useDeviceCameraFallback() {
    setCameraOpen(false);
    setCameraReady(false);
    await new Promise((resolve) => setTimeout(resolve, 350));
    const uri = await capturePhotoUri();
    if (uri) queuePhoto(uri);
  }

  async function saveCameraCapture() {
    if (!cameraReady) throw new Error("Kamera sedang disiapkan. Tunggu pratinjau lalu ambil foto.");
    setCameraBusy(true);
    try {
      const picture = await cameraRef.current?.takePictureAsync({ quality: 0.7, skipProcessing: false });
      if (!picture?.uri) throw new Error("Kamera tidak menghasilkan foto.");
      const uri = await persistPhotoUri(picture.uri);
      queuePhoto(uri);
      setCameraOpen(false);
    } finally {
      setCameraBusy(false);
    }
  }

  async function locate() {
    setLocationLoading(true);
    try {
      const next = await readCurrentPosition();
      setPosition(next);
      setLog(next.accuracy == null
        ? "Titik awal GPS diperbarui."
        : `Titik awal GPS diperbarui · akurasi ±${Math.round(next.accuracy)} m.`);
    } finally {
      setLocationLoading(false);
    }
  }

  async function planRoute(optimize: boolean) {
    if (!position) throw new Error("Ambil lokasi sekarang terlebih dahulu sebagai titik awal rute.");
    const stops = customers.filter((customer) => selectedIds.includes(customer.id) && customer.latitude != null && customer.longitude != null);
    if (!stops.length) throw new Error("Pilih pelanggan berlokasi pada peta atau daftar pelanggan.");
    setRouteLoading(true);
    setError("");
    try {
      const endpoint = optimize ? "/api/v1/routing/optimize" : "/api/v1/routing/directions";
      const response = await apiFetch<RouteResponse>(endpoint, {
        method: "POST",
        body: JSON.stringify({ profile, coordinates: [{ latitude: position.latitude, longitude: position.longitude }, ...stops.map((stop) => ({ latitude: stop.latitude, longitude: stop.longitude }))] }),
      });
      const coordinates = routeCoordinates(response);
      if (coordinates.length < 2) throw new Error("Layanan routing belum mengembalikan garis rute.");
      setRoute(coordinates);
      const distanceMeters = response.distanceMeters ?? response.distance_m;
      const durationSeconds = response.durationSeconds ?? response.duration_s;
      const distance = distanceMeters == null ? "" : formatRouteDistance(distanceMeters);
      const duration = durationSeconds == null ? "" : formatRouteDuration(durationSeconds);
      const method = optimize ? "Optimasi multi-stop" : "Rute berurutan";
      const details = [distance, duration].filter(Boolean).join(" · ") || `${stops.length} tujuan · ${profile === "motorcycle" ? "Motor" : "Mobil"}`;
      setRouteSummary(`${method} · ${details}${distanceMeters != null && distanceMeters < 25 ? " · GPS hampir sama dengan titik pelanggan" : ""}`);
    } finally { setRouteLoading(false); }
  }

  async function loadTodayPlan() {
    if (!todayPlan) return;
    const planned = await apiFetch<PlannedRouteDetail>(`/api/v1/sales-routes/${todayPlan.id}`);
    setTodayStops(planned.stops);
    setSelectedIds(planned.stops.map((stop) => stop.customerId));
    setRoute([]);
    setRouteSummary(`${planned.stops.length} tujuan dari rute terjadwal`);
    setLog(`Rute harian dimuat · ${planned.stops.length} pelanggan sesuai urutan rencana.`);
  }

  async function completeVisit(visit: OpenVisit) {
    const reason = (noOrderReasons[visit.id] ?? "").trim();
    await apiFetch("/api/v1/visits/check-out", { method: "POST", body: JSON.stringify({ visitId: visit.id, noOrderReason: reason || undefined }) });
    setLog("Kunjungan " + visit.customerName + " selesai" + (reason ? " tanpa pesanan; alasan tersimpan." : " dengan pesanan."));
    refresh();
  }

  const text = dark ? "#f8fafc" : "#12352a";
  const muted = dark ? "#b6c8c0" : "#587368";
  const card = dark ? "#10271f" : "#ffffff";
  const surface = dark ? "#071b16" : "#edf5f0";
  const outline = dark ? "#31584a" : "#c9ddd1";

  return (
    <>
    <ScrollView contentContainerStyle={[resolveMobileStyle(styles.page), { backgroundColor: surface }]}>
        <View style={[resolveMobileStyle(styles.header), { backgroundColor: dark ? "#063c2d" : "#075b40" }]}>
        <View style={resolveMobileStyle(styles.headerTitle)}><View style={resolveMobileStyle(styles.headerIcon)}><Ionicons name="navigate" size={22} color="#f5c453" /></View><View style={{ flex: 1 }}><Text style={resolveMobileStyle(styles.eyebrow)}>OPERASIONAL LAPANGAN</Text><Text style={resolveMobileStyle(styles.title)}>Peta & Kunjungan</Text></View><View style={resolveMobileStyle(styles.liveBadge)}><View style={resolveMobileStyle(styles.liveDot)} /><Text style={resolveMobileStyle(styles.liveText)}>{mapReady ? "PETA AKTIF" : "MEMUAT PETA"}</Text></View></View>
        <Text style={resolveMobileStyle(styles.headerCaption)}>Pilih pelanggan, susun rute, lalu catat kunjungan dengan lokasi GPS.</Text>
      </View>

      {error ? <View style={resolveMobileStyle(styles.errorBox)}><Ionicons name="alert-circle" size={18} color="#b42318" /><Text style={resolveMobileStyle(styles.error)}>{error}</Text></View> : null}
      {log ? <View style={resolveMobileStyle(styles.successBox)}><Ionicons name="checkmark-circle" size={18} color="#08784f" /><Text style={resolveMobileStyle(styles.success)}>{log}</Text></View> : null}

      <View style={[resolveMobileStyle(styles.mapCard), { backgroundColor: card, borderColor: outline }]}>
        <View style={resolveMobileStyle(styles.cardHeading)}><View><Text style={[resolveMobileStyle(styles.cardTitle), { color: text }]}>Peta pelanggan</Text><Text style={[resolveMobileStyle(styles.cardCaption), { color: muted }]}>{customerFeatures.features.length} lokasi tersedia · ketuk pin untuk memilih</Text></View><Pressable disabled={locationLoading} accessibilityRole="button" accessibilityLabel="Gunakan GPS sebagai titik awal" style={[resolveMobileStyle(styles.locateButton), locationLoading && resolveMobileStyle(styles.disabledButton)]} onPress={() => void run(locate)}>{locationLoading ? <ThemedActivityIndicator size="small" color="#fff" /> : <Ionicons name="locate" size={19} color="#fff" />}<Text style={resolveMobileStyle(styles.locateText)}>{locationLoading ? "Mencari GPS…" : "Gunakan GPS"}</Text></Pressable></View>
        <View style={[resolveMobileStyle(styles.mapFrame), { borderColor: dark ? "#567366" : "#8eaa9a" }]}>
          <MapView
            key={`field-map-${mapAttempt}-${dark ? "dark" : "light"}`}
            style={resolveMobileStyle(styles.map)}
            mapStyle={dark ? MAP_STYLE_DARK : MAP_STYLE_LIGHT}
            localizeLabels
            logoEnabled
            attributionEnabled
            compassEnabled
            onDidFinishLoadingMap={() => { setMapReady(true); setMapFailed(false); }}
            onDidFailLoadingMap={() => { setMapReady(false); setMapFailed(true); }}
          >
            <Camera centerCoordinate={defaultCenter} zoomLevel={customerFeatures.features.length ? 12 : 11} animationDuration={0} />
            {perms?.location === "granted" ? <UserLocation visible showsUserHeadingIndicator androidRenderMode="gps" /> : null}
            {customerFeatures.features.length ? <ShapeSource id="nka-customer-pins" shape={customerFeatures} onPress={(event) => {
              const id = event.features[0]?.properties?.id;
              if (typeof id === "string") setSelectedIds((previous) => previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]);
            }}><CircleLayer id="nka-customer-pin-halo" style={{ circleColor: "#ffffff", circleRadius: 13, circleStrokeWidth: 1, circleStrokeColor: "#ffffff" }} /><CircleLayer id="nka-customer-pins-layer" style={{ circleColor: ["case", ["get", "selected"], "#d7a92e", "#08784f"], circleRadius: 9, circleStrokeWidth: 2, circleStrokeColor: "#ffffff" }} /></ShapeSource> : null}
            {routeFeature ? <ShapeSource id="nka-optimized-route" shape={routeFeature}><LineLayer id="nka-route-halo" style={{ lineColor: "#ffffff", lineWidth: 8, lineOpacity: 0.9, lineCap: "round", lineJoin: "round" }} /><LineLayer id="nka-route-line" style={{ lineColor: "#e67e22", lineWidth: 4, lineCap: "round", lineJoin: "round" }} /></ShapeSource> : null}
          </MapView>
          {!mapReady ? <View pointerEvents={mapFailed ? "box-none" : "none"} style={[resolveMobileStyle(styles.mapStatus), { backgroundColor: dark ? (mapFailed ? "#3b1f1fee" : "#13271eee") : (mapFailed ? "#fdeceaeb" : "#edf5f0e8") }]}><Ionicons name={mapFailed ? "cloud-offline-outline" : "map-outline"} size={20} color={mapFailed ? (dark ? "#fca5a5" : "#b42318") : (dark ? "#86efac" : "#08784f")} /><Text style={[resolveMobileStyle(styles.mapStatusText), mapFailed && { color: dark ? "#fecaca" : "#8f241b" }]}>{mapFailed ? "Peta belum selesai dimuat. Anda tetap dapat menggeser peta atau mencoba lagi." : "Memuat peta dan tile…"}</Text>{mapFailed ? <Pressable onPress={retryMap} accessibilityRole="button" style={resolveMobileStyle(styles.retryMap)}><Ionicons name="refresh" size={15} color="#fff"/><Text style={resolveMobileStyle(styles.retryMapText)}>Coba lagi</Text></Pressable> : null}</View> : null}
          {mapReady && customerFeatures.features.length === 0 ? <View style={resolveMobileStyle(styles.emptyMap)}><Ionicons name="location-outline" size={17} color="#075b40" /><View style={{ flex: 1 }}><Text style={resolveMobileStyle(styles.emptyMapTitle)}>Area Bandung</Text><Text style={resolveMobileStyle(styles.emptyMapText)}>Belum ada pelanggan berkoordinat. Peta tetap siap untuk lokasi dan kunjungan.</Text></View></View> : null}
        </View>
        <View style={resolveMobileStyle(styles.legend)}><View style={resolveMobileStyle(styles.legendItem)}><View style={[resolveMobileStyle(styles.legendDot), { backgroundColor: "#08784f" }]} /><Text style={[resolveMobileStyle(styles.legendText), { color: muted }]}>Pelanggan</Text></View><View style={resolveMobileStyle(styles.legendItem)}><View style={[resolveMobileStyle(styles.legendDot), { backgroundColor: "#d7a92e" }]} /><Text style={[resolveMobileStyle(styles.legendText), { color: muted }]}>Tujuan rute</Text></View><View style={resolveMobileStyle(styles.legendItem)}><View style={[resolveMobileStyle(styles.legendDot), { backgroundColor: "#3685dc" }]} /><Text style={[resolveMobileStyle(styles.legendText), { color: muted }]}>Posisi Anda</Text></View></View>
        <Text style={resolveMobileStyle(styles.attribution)}>© OpenStreetMap · © OpenMapTiles · OpenFreeMap · MapLibre</Text>
      </View>

      <View style={[resolveMobileStyle(styles.card), { backgroundColor: card, borderColor: outline }]}>
        <View style={resolveMobileStyle(styles.cardHeading)}><View><Text style={[resolveMobileStyle(styles.cardTitle), { color: text }]}>Rencana perjalanan</Text><Text style={[resolveMobileStyle(styles.cardCaption), { color: muted }]}>{selectedIds.length ? `${selectedIds.length} tujuan dipilih` : "Pilih tujuan dari peta atau daftar"}</Text></View><Ionicons name="git-branch-outline" size={21} color="#c28a15" /></View>
        {todayPlan ? <Pressable accessibilityRole="button" onPress={() => void run(loadTodayPlan)} style={resolveMobileStyle(styles.secondaryButton)}><Ionicons name="calendar-outline" size={17} color="#08784f" /><Text style={resolveMobileStyle(styles.secondaryButtonText)}>Muat rute terjadwal hari ini · {todayPlan.status}</Text></Pressable> : <Text style={[resolveMobileStyle(styles.cardCaption), { color: muted }]}>Tidak ada rute terjadwal untuk hari ini.</Text>}
        {todayStops.map((stop, index) => { const visit = visitHistory.find((item) => item.customerId === stop.customerId); return <View key={stop.customerId} style={[resolveMobileStyle(styles.customer), { backgroundColor: card, borderColor: outline, flexWrap: "wrap" }]}><View style={{ flex: 1, minWidth: 160 }}><Text style={[resolveMobileStyle(styles.customerName), { color: text }]}>{index + 1}. {stop.customerName}</Text><Text style={[resolveMobileStyle(styles.cardCaption), { color: muted }]}>{visit?.checkOutAt ? visit.noOrderReason ? `Selesai · tanpa pesanan: ${visit.noOrderReason}` : "Selesai · pesanan tercatat" : visit ? "Kunjungan berjalan" : "Toko dalam rute hari ini · belum dikunjungi"}</Text></View>{!visit?.checkOutAt ? <Pressable accessibilityRole="button" onPress={() => { setCustomerId(stop.customerId); setLog(`${stop.customerName} dipilih. Ambil lokasi GPS lalu catat kunjungan.`); }} style={resolveMobileStyle(styles.secondaryButton)}><Text style={resolveMobileStyle(styles.secondaryButtonText)}>Pilih kunjungan GPS</Text></Pressable> : null}<Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/(tabs)/sales", params: { customerId: stop.customerId } } as never)} style={resolveMobileStyle(styles.primaryButton)}><Text style={resolveMobileStyle(styles.primaryButtonText)}>Buat pesanan</Text></Pressable></View>; })}
        <View style={resolveMobileStyle(styles.segmented)}>{(["motorcycle", "car"] as const).map((kind) => <Pressable key={kind} onPress={() => setProfile(kind)} style={[resolveMobileStyle(styles.segment), profile === kind && resolveMobileStyle(styles.segmentActive)]}><Ionicons name={kind === "car" ? "car-outline" : "bicycle-outline"} size={17} color={profile === kind ? "#fff" : text} /><Text style={[resolveMobileStyle(styles.segmentText), { color: profile === kind ? "#fff" : text }]}>{kind === "car" ? "Mobil" : "Motor"}</Text></Pressable>)}</View>
        <View style={resolveMobileStyle(styles.customerList)}>{customers.filter((customer) => customer.latitude != null && customer.longitude != null).slice(0, 30).map((customer) => {
          const selected = selectedIds.includes(customer.id);
          return <Pressable key={customer.id} onPress={() => setSelectedIds((previous) => selected ? previous.filter((id) => id !== customer.id) : [...previous, customer.id])} style={[resolveMobileStyle(styles.customer), { backgroundColor: selected ? (dark ? "#2d4d37" : "#fff8df") : surface, borderColor: selected ? "#d7a92e" : outline }]}><Ionicons name={selected ? "checkmark-circle" : "storefront-outline"} size={17} color={selected ? "#b17e0b" : "#08784f"} /><View style={{ flex: 1 }}><Text numberOfLines={1} style={[resolveMobileStyle(styles.customerName), { color: text }]}>{customer.name}</Text><Text numberOfLines={1} style={[resolveMobileStyle(styles.customerAddress), { color: muted }]}>{customer.address || "Alamat belum tersedia"}</Text></View></Pressable>;
        })}</View>
        {!customers.length ? <Text style={[resolveMobileStyle(styles.cardCaption), { color: muted, marginTop: 10 }]}>Sinkronkan data saat online untuk memuat pelanggan ke peta.</Text> : null}
        {routeSummary ? <View style={resolveMobileStyle(styles.routeSummary)}><Ionicons name="checkmark-circle" size={18} color="#08784f" /><Text style={resolveMobileStyle(styles.routeSummaryText)}>Rute terhitung: {routeSummary}</Text></View> : null}
        <View style={resolveMobileStyle(styles.routeActions)}>
          <Pressable disabled={routeLoading || !selectedIds.length} accessibilityRole="button" onPress={() => void run(() => planRoute(false))} style={[resolveMobileStyle(styles.secondaryButton), resolveMobileStyle(styles.routeAction), (!selectedIds.length || routeLoading) && resolveMobileStyle(styles.disabledButton)]}><Ionicons name="navigate-outline" size={17} color="#08784f" /><Text style={resolveMobileStyle(styles.secondaryButtonText)}>{routeLoading ? "Menghitung…" : "Rute berurutan"}</Text></Pressable>
          <Pressable disabled={routeLoading || !selectedIds.length} accessibilityRole="button" onPress={() => void run(() => planRoute(true))} style={[resolveMobileStyle(styles.primaryButton), resolveMobileStyle(styles.routeAction), (!selectedIds.length || routeLoading) && resolveMobileStyle(styles.disabledButton)]}><Ionicons name="git-branch" size={17} color="#fff" /><Text style={resolveMobileStyle(styles.primaryButtonText)}>{routeLoading ? "Menghitung…" : "Optimasi multi-stop"}</Text></Pressable>
        </View>
      </View>

      <View style={[resolveMobileStyle(styles.card), { backgroundColor: card, borderColor: outline }]}>
        <View style={resolveMobileStyle(styles.cardHeading)}><View><Text style={[resolveMobileStyle(styles.cardTitle), { color: text }]}>Catat kunjungan</Text><Text style={[resolveMobileStyle(styles.cardCaption), { color: muted }]}>GPS tersimpan di antrean dan dikirim saat sinkron.</Text></View><Ionicons name="location" size={21} color="#08784f" /></View>
        {openVisits.length ? <View style={{ gap: 8 }}><Text style={[resolveMobileStyle(styles.label), { color: text }]}>Kunjungan berjalan · buat pesanan untuk toko atau isi alasan bila tanpa pesanan</Text>{openVisits.map((visit) => <View key={visit.id} style={[resolveMobileStyle(styles.customer), { backgroundColor: surface, borderColor: outline, flexWrap: "wrap" }]}><View style={{ flex: 1, minWidth: 150 }}><Text style={[resolveMobileStyle(styles.customerName), { color: text }]}>{visit.customerName}</Text><Text style={[resolveMobileStyle(styles.cardCaption), { color: muted }]}>{visit.checkInAt ? new Date(visit.checkInAt).toLocaleString("id-ID") : "Kunjungan GPS"}</Text></View><Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/(tabs)/sales", params: { customerId: visit.customerId } } as never)} style={resolveMobileStyle(styles.primaryButton)}><Text style={resolveMobileStyle(styles.primaryButtonText)}>Buat pesanan</Text></Pressable><TextInput accessibilityLabel={"Alasan tanpa pesanan " + visit.customerName} value={noOrderReasons[visit.id] ?? ""} onChangeText={(value) => setNoOrderReasons((old) => ({ ...old, [visit.id]: value }))} maxLength={500} placeholder="Alasan jika tanpa pesanan" placeholderTextColor={muted} style={[resolveMobileStyle(styles.input), { color: text, backgroundColor: card, borderColor: outline, flexBasis: "100%" }]} /><Pressable accessibilityRole="button" onPress={() => void run(() => completeVisit(visit))} style={resolveMobileStyle(styles.secondaryButton)}><Text style={resolveMobileStyle(styles.secondaryButtonText)}>Selesaikan kunjungan</Text></Pressable></View>)}</View> : null}
        {visitHistory.some((visit) => !!visit.checkOutAt) ? <View style={{ gap: 7 }}><Text style={[resolveMobileStyle(styles.label), { color: text }]}>Riwayat kunjungan</Text>{visitHistory.filter((visit) => !!visit.checkOutAt).slice(0, 8).map((visit) => <View key={visit.id} style={[resolveMobileStyle(styles.customer), { backgroundColor: card, borderColor: outline }]}><View style={{ flex: 1 }}><Text style={[resolveMobileStyle(styles.customerName), { color: text }]}>{visit.customerName}</Text><Text style={[resolveMobileStyle(styles.cardCaption), { color: muted }]}>{visit.checkOutAt ? new Date(visit.checkOutAt).toLocaleString("id-ID") : ""}</Text></View><Text style={[resolveMobileStyle(styles.cardCaption), { color: dark ? (visit.noOrderReason ? "#fcd34d" : "#86efac") : (visit.noOrderReason ? "#b45309" : "#08784f"), flex: 1 }]}>{visit.noOrderReason ? "Tanpa pesanan: " + visit.noOrderReason : "Pesanan tercatat"}</Text></View>)}</View> : null}
        {perms ? <View style={resolveMobileStyle(styles.permissionRow)}><Text style={[resolveMobileStyle(styles.permissionText), { color: muted }]}>Kamera {perms.camera} · Lokasi {perms.location} · Galeri {perms.media}</Text><Text style={[resolveMobileStyle(styles.permissionText), { color: muted }]}>Biometrik {perms.biometric.available ? (perms.biometric.enrolled ? "aktif" : "belum aktif") : "tidak tersedia"}</Text></View> : null}
        <Pressable onPress={() => void run(async () => { await requestFieldPermissions(); setPerms(await readPermissionSnapshot()); retryMap(); })} style={resolveMobileStyle(styles.secondaryButton)}><Ionicons name="shield-checkmark-outline" size={18} color="#08784f" /><Text style={resolveMobileStyle(styles.secondaryButtonText)}>Periksa izin perangkat</Text></Pressable>
        <Text style={[resolveMobileStyle(styles.label), { color: text }]}>Pelanggan kunjungan</Text>
        <View style={resolveMobileStyle(styles.customerList)}>{visitCustomers.map((customer) => <Pressable key={customer.id} accessibilityRole="radio" accessibilityLabel={`Pilih pelanggan ${customer.name}`} accessibilityState={{ selected: customerId === customer.id }} onPress={() => setCustomerId(customer.id)} style={[resolveMobileStyle(styles.customer), { backgroundColor: customerId === customer.id ? (dark ? "#2d4d37" : "#fff8df") : surface, borderColor: customerId === customer.id ? "#d7a92e" : outline }]}><Ionicons name={customerId === customer.id ? "radio-button-on" : "radio-button-off"} size={17} color={customerId === customer.id ? "#b17e0b" : muted} /><Text numberOfLines={1} style={[resolveMobileStyle(styles.customerName), { color: text, flex: 1 }]}>{customer.name}</Text></Pressable>)}</View>
        {!visitCustomers.length ? <Text style={[resolveMobileStyle(styles.cardCaption), { color: muted }]}>Belum ada pelanggan aktif dengan titik GPS. Sinkronkan data pelanggan berlokasi untuk mencatat kunjungan.</Text> : null}
        <TextInput accessibilityLabel="Alasan bila posisi di luar radius" value={gpsWarnReason} onChangeText={setGpsWarnReason} placeholder="Alasan bila posisi di luar radius" placeholderTextColor={muted} style={[resolveMobileStyle(styles.input), { color: text, backgroundColor: surface, borderColor: outline }]} />
        <Pressable accessibilityRole="button" accessibilityLabel="Catat kunjungan dengan GPS" testID="field-record-visit" disabled={!customerId || !visitCustomers.length} onPress={() => void run(async () => {
          if (!customerId) throw new Error("Pilih pelanggan kunjungan terlebih dahulu.");
          const pos = await readCurrentPosition();
          const customer = visitCustomers.find((item) => item.id === customerId);
          const radiusMeters = Number(getSyncMeta("gps_validation_radius_meters"));
          if (customer && Number.isFinite(radiusMeters) && radiusMeters > 0 && customer.latitude != null && customer.longitude != null) {
            const distance = distanceMeters(pos.latitude, pos.longitude, customer.latitude, customer.longitude);
            if (distance > radiusMeters && !gpsWarnReason.trim()) {
              throw new Error(`Lokasi sekitar ${Math.round(distance)} m dari pelanggan, di luar radius ${Math.round(radiusMeters)} m. Isi alasan agar kunjungan dapat dicatat.`);
            }
          }
          const key = `visit-${Date.now()}`;
          enqueueOffline("visit", { customerId, latitude: pos.latitude, longitude: pos.longitude, accuracy: pos.accuracy, gpsWarningReason: gpsWarnReason.trim() || undefined, visitedAt: pos.capturedAt }, key);
          setLog(`Kunjungan ${customers.find((customer) => customer.id === customerId)?.name ?? "pelanggan"} tersimpan untuk sinkronisasi.`);
        })} style={[resolveMobileStyle(styles.primaryButton), (!customerId || !visitCustomers.length) && resolveMobileStyle(styles.disabledButton)]}><Ionicons name="navigate" size={18} color="#fff" /><Text style={resolveMobileStyle(styles.primaryButtonText)}>Catat kunjungan dengan GPS</Text></Pressable>
        <View style={resolveMobileStyle(styles.utilityActions)}><Button title="Ambil foto" onPress={() => void run(beginCameraCapture)} color="#08784f" /><Button title="Pilih galeri" onPress={() => void run(async () => { const uri = await pickGalleryUri(); if (!uri) return; const key = `photo-${Date.now()}`; enqueueOffline("photo", { uri, capturedAt: new Date().toISOString(), photoMime: "image/jpeg", photoName: "galeri.jpg" }, key); setLog("Foto galeri disimpan di perangkat dan masuk antrean sinkronisasi."); })} color="#08784f" /><Button title="Uji biometrik" onPress={() => void run(async () => { await authenticateBiometric(); setLog("Biometrik berhasil."); })} color="#08784f" /></View>
      </View>
    </ScrollView>
    <Modal visible={cameraOpen} animationType="slide" onRequestClose={() => setCameraOpen(false)}>
      <View style={resolveMobileStyle(styles.cameraScreen)}>
        <CameraView ref={cameraRef} style={resolveMobileStyle(styles.cameraPreview)} facing="back" mode="picture" active={cameraOpen} onCameraReady={() => { setCameraMountError(""); setCameraReady(true); }} onMountError={(event) => { setCameraReady(false); setCameraMountError(event.message || "Kamera perangkat tidak dapat dimulai."); }} />
        <View style={resolveMobileStyle(styles.cameraTopBar)}><Text style={resolveMobileStyle(styles.cameraTitle)}>Foto kunjungan</Text><Pressable accessibilityRole="button" accessibilityLabel="Tutup kamera" onPress={() => setCameraOpen(false)} style={resolveMobileStyle(styles.cameraClose)}><Ionicons name="close" size={24} color="#fff" /></Pressable></View>
        {cameraMountError ? <View style={resolveMobileStyle(styles.cameraErrorCard)} accessibilityRole="alert">
          <Text style={resolveMobileStyle(styles.cameraErrorTitle)}>Kamera iPhone tidak dapat dibuka</Text>
          <Text style={resolveMobileStyle(styles.cameraErrorText)}>{cameraMountError}</Text>
          <Text style={resolveMobileStyle(styles.cameraErrorText)}>Pastikan izin kamera aktif dan kamera tidak sedang dipakai aplikasi lain.</Text>
          <Button title="Coba kamera perangkat" onPress={() => void run(useDeviceCameraFallback)} color="#08784f" />
          <Button title="Buka pengaturan izin" onPress={() => void Linking.openSettings()} color="#b45309" />
        </View> : <View style={resolveMobileStyle(styles.cameraBottomBar)}><Text style={resolveMobileStyle(styles.cameraHint)}>{cameraReady ? "Arahkan kamera ke bukti kunjungan lalu ambil foto." : "Menyiapkan kamera…"}</Text><Pressable disabled={!cameraReady || cameraBusy} accessibilityRole="button" accessibilityLabel="Ambil dan simpan foto" onPress={() => void run(saveCameraCapture)} style={[resolveMobileStyle(styles.cameraShutter), (!cameraReady || cameraBusy) && resolveMobileStyle(styles.disabledButton)]}><Ionicons name={cameraBusy ? "hourglass-outline" : "camera"} size={25} color="#064e3b" /></Pressable></View>}
      </View>
    </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, padding: 14, gap: 13, paddingBottom: 28 },
  cameraScreen: { flex: 1, backgroundColor: "#020617" },
  cameraPreview: { ...StyleSheet.absoluteFillObject },
  cameraTopBar: { position: "absolute", top: 48, left: 18, right: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cameraTitle: { color: "#fff", fontSize: 17, fontWeight: "800", backgroundColor: "#0008", paddingVertical: 9, paddingHorizontal: 13, borderRadius: 12 },
  cameraClose: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#0009", alignItems: "center", justifyContent: "center" },
  cameraBottomBar: { position: "absolute", left: 0, right: 0, bottom: 0, minHeight: 150, paddingHorizontal: 22, paddingTop: 20, paddingBottom: 34, alignItems: "center", gap: 14, backgroundColor: "#020617dd" },
  cameraHint: { color: "#e2e8f0", fontSize: 13, textAlign: "center" },
  cameraErrorCard: { position: "absolute", left: 22, right: 22, bottom: 34, borderRadius: 18, padding: 18, gap: 12, backgroundColor: "#fff", elevation: 8 },
  cameraErrorTitle: { color: "#7f1d1d", fontSize: 16, fontWeight: "800" },
  cameraErrorText: { color: "#334155", fontSize: 13, lineHeight: 19 },
  cameraShutter: { width: 66, height: 66, borderRadius: 33, borderWidth: 5, borderColor: "#d7a92e", backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  header: { borderRadius: 20, padding: 18, gap: 9, borderBottomWidth: 3, borderBottomColor: "#d7a92e", elevation: 3 },
  headerTitle: { flexDirection: "row", alignItems: "center", gap: 11 },
  headerIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: "#ffffff1f", alignItems: "center", justifyContent: "center" },
  eyebrow: { color: "#e9c567", fontWeight: "800", fontSize: 9, letterSpacing: 1.1 },
  title: { color: "#fff", fontSize: 21, fontWeight: "800", marginTop: 2 },
  headerCaption: { color: "#d4e8dc", fontSize: 12, lineHeight: 18, paddingLeft: 53 },
  liveBadge: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: "#ffffff18" },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#f5c453" },
  liveText: { color: "#fef3c7", fontSize: 8, fontWeight: "800" },
  card: { borderWidth: 1, borderRadius: 18, padding: 15, gap: 12, elevation: 2 },
  mapCard: { borderWidth: 1, borderRadius: 18, padding: 12, gap: 10, elevation: 3 },
  cardHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: "800" },
  cardCaption: { fontSize: 11, lineHeight: 16, marginTop: 2 },
  locateButton: { flexDirection: "row", gap: 5, alignItems: "center", backgroundColor: "#08784f", borderRadius: 11, paddingVertical: 9, paddingHorizontal: 11 },
  locateText: { color: "#fff", fontWeight: "700", fontSize: 11 },
  mapFrame: { height: 340, overflow: "hidden", borderRadius: 13, borderWidth: 1, backgroundColor: "#dfece3", position: "relative" },
  map: { flex: 1 },
  mapStatus: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", gap: 7, padding: 16 },
  mapStatusText: { color: "#075c3f", fontSize: 12, fontWeight: "700", textAlign: "center" },
  retryMap: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3, borderRadius: 10, backgroundColor: "#08784f", paddingHorizontal: 13, paddingVertical: 9, elevation: 3 },
  retryMapText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  emptyMap: { position: "absolute", left: 12, right: 12, bottom: 12, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#ffffffef", borderRadius: 12, borderWidth: 1, borderColor: "#c9ddd1", elevation: 2 },
  emptyMapTitle: { color: "#075b40", fontSize: 11, fontWeight: "800" },
  emptyMapText: { color: "#405c50", fontSize: 10, lineHeight: 14 },
  legend: { flexDirection: "row", justifyContent: "space-around", paddingTop: 2 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 1, borderColor: "#fff" },
  legendText: { fontSize: 10, fontWeight: "600" },
  attribution: { color: "#73877d", fontSize: 9, textAlign: "right" },
  segmented: { flexDirection: "row", borderRadius: 12, padding: 3, backgroundColor: "#eaf2ec", gap: 4 },
  segment: { flex: 1, minHeight: 39, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 9 },
  segmentActive: { backgroundColor: "#08784f" },
  segmentText: { fontWeight: "700", fontSize: 12 },
  customerList: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  customer: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 9, minWidth: "47%", flexGrow: 1 },
  customerName: { fontSize: 11, fontWeight: "700" },
  customerAddress: { fontSize: 9, marginTop: 2 },
  routeSummary: { flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#e7f5ec", padding: 10, borderRadius: 10 },
  routeSummaryText: { color: "#075c3f", fontSize: 12, fontWeight: "700", flex: 1 },
  routeActions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  routeAction: { flex: 1, minWidth: 145, paddingHorizontal: 8 },
  primaryButton: { minHeight: 46, borderRadius: 12, backgroundColor: "#08784f", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, padding: 11 },
  primaryButtonText: { color: "#fff", fontSize: 13, fontWeight: "800" },
  disabledButton: { opacity: 0.48 },
  permissionRow: { borderRadius: 11, padding: 10, backgroundColor: "#f0f6f1", gap: 4 },
  permissionText: { fontSize: 10 },
  secondaryButton: { minHeight: 40, borderRadius: 11, borderWidth: 1, borderColor: "#97c4a9", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  secondaryButtonText: { color: "#08784f", fontWeight: "700", fontSize: 12 },
  label: { fontSize: 12, fontWeight: "800" },
  input: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 10, fontSize: 12 },
  utilityActions: { flexDirection: "row", justifyContent: "space-around", flexWrap: "wrap", gap: 4 },
  errorBox: { flexDirection: "row", alignItems: "center", gap: 7, padding: 11, borderRadius: 11, backgroundColor: "#fef0ef" },
  error: { color: "#b42318", flex: 1, fontSize: 12 },
  successBox: { flexDirection: "row", alignItems: "center", gap: 7, padding: 11, borderRadius: 11, backgroundColor: "#e7f5ec" },
  success: { color: "#075c3f", flex: 1, fontSize: 12 },
});
