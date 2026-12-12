import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LngLatBounds, Map, Marker, NavigationControl, Popup, type GeoJSONSource } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "maplibre-gl/dist/maplibre-gl.css";
import { setWorkerUrl } from "maplibre-gl";

import { apiFetch } from "../lib/api";
import { useThemeStore } from "../stores/theme";
import { MAP_STYLE_DARK, MAP_STYLE_LIGHT } from "../lib/mapStyles";

setWorkerUrl(workerUrl);

type CustomerPin = { id: string; name: string; phone: string; latitude?: number; longitude?: number };
type Visit = { id: string; customerId: string; customerName: string; checkInAt: string | null; checkOutAt: string | null; gpsWarningReason?: string | null; noOrderReason?: string | null };
type DailyRoute = { id: string; routeDate: string; status: string };
type DailyRouteDetail = DailyRoute & { stops: Array<{ customerId: string; customerName: string; order: number }> };

type RouteGeo = { type: "Feature"; properties: Record<string, never>; geometry: { type: "LineString"; coordinates: [number, number][] } };

function decodePolyline(encoded: string): [number, number][] {
  const coords: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let b: number;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;
    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dlng;
    coords.push([lng / 1e5, lat / 1e5]);
  }
  return coords;
}

function formatRouteDistance(meters: number): string {
  if (meters < 1) return "<1 m";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatRouteDuration(seconds: number): string {
  return seconds < 60 ? "<1 menit" : `${Math.round(seconds / 60)} menit`;
}

function extractRouteGeometry(payload: unknown): [number, number][] | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.polyline === "string") return decodePolyline(p.polyline);
  const geom = p.geometry as { type?: string; coordinates?: [number, number][] } | undefined;
  if (geom?.coordinates?.length) return geom.coordinates;
  const routes = p.routes as Array<{ geometry?: { coordinates?: [number, number][] } }> | undefined;
  if (routes?.[0]?.geometry?.coordinates) return routes[0].geometry!.coordinates!;
  return null;
}

export function CustomerMapPage({ roleCode }: { roleCode?: string }) {
  const queryClient = useQueryClient();
  const theme = useThemeStore((s) => s.theme);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<Map | null>(null);
  const [myPos, setMyPos] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [profile, setProfile] = useState<"car" | "motorcycle">("motorcycle");
  const [routeCoords, setRouteCoords] = useState<[number, number][] | null>(null);
  const [routeMeta, setRouteMeta] = useState<string | null>(null);
  const [routingError, setRoutingError] = useState<string | null>(null);
  const [routingBusy, setRoutingBusy] = useState(false);
  const [visitCustomerId, setVisitCustomerId] = useState("");
  const [gpsWarningReason, setGpsWarningReason] = useState("");
  const [visitMessage, setVisitMessage] = useState("");
  const [noOrderReasons, setNoOrderReasons] = useState<Record<string, string>>({});

  const { data, isLoading } = useQuery({
    queryKey: ["customers-map"],
    queryFn: () => apiFetch<CustomerPin[]>("/api/v1/customers/map"),
  });

  const capsQuery = useQuery({
    queryKey: ["routing-caps"],
    queryFn: () => apiFetch<{ status: string; car?: boolean; motorcycle?: boolean }>("/api/v1/routing/capabilities"),
  });

  const visitsQuery = useQuery({
    queryKey: ["field-visits"],
    queryFn: () => apiFetch<Visit[]>("/api/v1/visits"),
    enabled: roleCode === "SALES",
  });
  const dailyRouteQuery = useQuery({
    queryKey: ["sales-daily-routes"],
    queryFn: async () => {
      const rows = await apiFetch<DailyRoute[]>("/api/v1/sales-routes");
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
      return rows.find((route) => route.routeDate.slice(0, 10) === today && route.status !== "completed") ?? null;
    },
    enabled: roleCode === "SALES",
  });
  const dailyRouteDetailQuery = useQuery({
    queryKey: ["sales-daily-route-detail", dailyRouteQuery.data?.id],
    queryFn: () => apiFetch<DailyRouteDetail>(`/api/v1/sales-routes/${dailyRouteQuery.data!.id}`),
    enabled: roleCode === "SALES" && !!dailyRouteQuery.data?.id,
  });
  const checkIn = useMutation({
    mutationFn: () => {
      if (!visitCustomerId) throw new Error("Pilih pelanggan kunjungan terlebih dahulu.");
      if (!myPos) throw new Error("Ambil lokasi sekarang terlebih dahulu.");
      return apiFetch<{ id: string; gpsWarning: boolean; distanceMeters: number; radiusMeters: number }>("/api/v1/visits/check-in", {
        method: "POST",
        body: JSON.stringify({ customerId: visitCustomerId, latitude: myPos.lat, longitude: myPos.lng, gpsWarningReason: gpsWarningReason.trim() || undefined }),
      });
    },
    onSuccess: async (result) => {
      setVisitMessage(result.gpsWarning ? `Kunjungan dicatat di luar radius (${Math.round(result.distanceMeters)} m dari pelanggan; batas ${Math.round(result.radiusMeters)} m).` : "Kunjungan berhasil dicatat dalam radius GPS.");
      setGpsWarningReason("");
      await queryClient.invalidateQueries({ queryKey: ["field-visits"] });
    },
  });
  const checkOut = useMutation({
    mutationFn: ({ visitId, reason }: { visitId: string; reason: string }) => apiFetch("/api/v1/visits/check-out", { method: "POST", body: JSON.stringify({ visitId, noOrderReason: reason.trim() || undefined }) }),
    onSuccess: async () => {
      setVisitMessage("Kunjungan selesai.");
      await queryClient.invalidateQueries({ queryKey: ["field-visits"] });
    },
  });

  useEffect(() => {
    if (!mapRef.current) return;
    const first = data?.find((c) => c.longitude && c.latitude);
    const map = new Map({
      container: mapRef.current,
      style: theme === "dark" ? MAP_STYLE_DARK : MAP_STYLE_LIGHT,
      center: [first?.longitude ?? 107.6, first?.latitude ?? -6.9],
      zoom: first ? 12 : 10,
    });
    map.addControl(new NavigationControl(), "top-right");
    mapInstance.current = map;
    return () => {
      map.remove();
      mapInstance.current = null;
    };
  }, [theme, data]);

  useEffect(() => {
    const map = mapInstance.current;
    if (!map || !data) return;
    const markers: Marker[] = [];
    for (const c of data) {
      if (c.longitude == null || c.latitude == null) continue;
      const el = document.createElement("button");
      el.type = "button";
      el.className = "text-xs px-1 rounded bg-emerald-700 text-white";
      el.textContent = selected.has(c.id) ? "✓" : "+";
      el.setAttribute("aria-label", `${selected.has(c.id) ? "Hapus" : "Pilih"} ${c.name} ${selected.has(c.id) ? "dari" : "untuk"} rute`);
      el.setAttribute("aria-pressed", String(selected.has(c.id)));
      el.onclick = (e) => {
        e.stopPropagation();
        setSelected((prev) => {
          const next = new Set(prev);
          if (next.has(c.id)) next.delete(c.id);
          else next.add(c.id);
          return next;
        });
      };
      const popupContent = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = c.name;
      const phone = document.createElement("div");
      phone.textContent = c.phone;
      popupContent.append(title, phone);
      const m = new Marker({ color: selected.has(c.id) ? "#d4af37" : "#047857", element: el })
        .setLngLat([c.longitude!, c.latitude!])
        .setPopup(new Popup().setDOMContent(popupContent))
        .addTo(map);
      // Keep the customer action above the blue GPS pin when the coordinates
      // overlap, so selecting a nearby customer remains reliable.
      m.getElement().style.zIndex = "2";
      markers.push(m);
    }
    let locationMarker: Marker | null = null;
    if (myPos) {
      locationMarker = new Marker({ color: "#3b82f6" }).setLngLat([myPos.lng, myPos.lat]).setPopup(new Popup().setText("Lokasi saya")).addTo(map);
      locationMarker.getElement().style.zIndex = "1";
    }
    const sourceId = "nka-route";
    const layerId = "nka-route-line";
    if (routeCoords && routeCoords.length > 1) {
      const feat: RouteGeo = { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: routeCoords } };
      if (map.getSource(sourceId)) {
        (map.getSource(sourceId) as GeoJSONSource).setData(feat);
      } else {
        map.addSource(sourceId, { type: "geojson", data: feat });
        map.addLayer({
          id: layerId,
          type: "line",
          source: sourceId,
          paint: { "line-color": "#f97316", "line-width": 5 },
        });
      }
      const bounds = routeCoords.reduce(
        (b, c) => b.extend(c),
        new LngLatBounds(routeCoords[0], routeCoords[0]),
      );
      map.fitBounds(bounds, { padding: 48, maxZoom: 14 });
    }
    return () => {
      markers.forEach((m) => m.remove());
      locationMarker?.remove();
      if (map.getLayer(layerId)) map.removeLayer(layerId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    };
  }, [data, selected, myPos, routeCoords]);

  function locateMe() {
    setGpsError(null);
    if (!navigator.geolocation) {
      setGpsError("Geolokasi tidak didukung.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        setMyPos(next);
        mapInstance.current?.flyTo({ center: [next.lng, next.lat], zoom: 15 });
      },
      (err) => setGpsError(err.message),
      { enableHighAccuracy: true, timeout: 20000 },
    );
  }

  async function planRoute(optimize: boolean) {
    setRoutingError(null);
    setRouteMeta(null);
    const pins = (data ?? []).filter((c) => selected.has(c.id) && c.latitude != null && c.longitude != null);
    if (!myPos) {
      setRoutingError("Ambil lokasi sekarang terlebih dahulu sebagai titik awal.");
      return;
    }
    if (pins.length === 0) {
      setRoutingError("Pilih minimal satu pelanggan pada peta (ketuk + pada marker).");
      return;
    }
    const coordinates = [
      { latitude: myPos.lat, longitude: myPos.lng },
      ...pins.map((p) => ({ latitude: p.latitude!, longitude: p.longitude! })),
    ];
    setRoutingBusy(true);
    try {
      const path = optimize ? "/api/v1/routing/optimize" : "/api/v1/routing/directions";
      const raw = await apiFetch<unknown>(path, {
        method: "POST",
        body: JSON.stringify({ profile, coordinates }),
      });
      const line = extractRouteGeometry(raw);
      if (!line?.length) {
        setRoutingError("Routing tidak mengembalikan geometry. Periksa konfigurasi KMSITRouting.");
        setRouteCoords(null);
        return;
      }
      setRouteCoords(line);
      const routeSummary = raw as { distanceMeters?: number; durationSeconds?: number; distance_m?: number; duration_s?: number };
      const dist = routeSummary.distanceMeters ?? routeSummary.distance_m;
      const dur = routeSummary.durationSeconds ?? routeSummary.duration_s;
      if (dist != null || dur != null) {
        const summary = [dist != null ? formatRouteDistance(dist) : "", dur != null ? formatRouteDuration(dur) : ""]
          .filter(Boolean)
          .join(" · ");
        setRouteMeta(`${summary}${dist != null && dist < 25 ? " · GPS hampir sama dengan titik pelanggan" : ""}`);
      } else {
        setRouteMeta(`${profile === "motorcycle" ? "Motor" : "Mobil"} · ${pins.length} perhentian`);
      }
    } catch (e) {
      setRoutingError(e instanceof Error ? e.message : "Routing gagal");
      setRouteCoords(null);
    } finally {
      setRoutingBusy(false);
    }
  }

  return (
    <div className="nka-gradient-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-emerald-900 dark:text-emerald-100">Peta Pelanggan & Rute</h2>
        <Link to="/customers/register" className="text-sm font-medium text-amber-700 dark:text-amber-400 underline">
          + Registrasi warung
        </Link>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={locateMe} className="rounded-xl bg-blue-600 text-white px-4 py-2 text-sm font-semibold">
          Lokasi Saya Sekarang
        </button>
        <select
          value={profile}
          onChange={(e) => setProfile(e.target.value as "car" | "motorcycle")}
          className="rounded-xl border px-3 py-2 text-sm dark:bg-slate-900/70"
        >
          <option value="motorcycle">Motor (OSRM)</option>
          <option value="car">Mobil (OSRM)</option>
        </select>
        <button type="button" disabled={routingBusy} onClick={() => void planRoute(false)} className="rounded-xl bg-emerald-700 text-white px-4 py-2 text-sm disabled:opacity-50">
          {routingBusy ? "Menghitung…" : "Rute berurutan"}
        </button>
        <button type="button" disabled={routingBusy} onClick={() => void planRoute(true)} className="rounded-xl bg-amber-600 text-white px-4 py-2 text-sm disabled:opacity-50">
          Optimasi multi-stop
        </button>
      </div>
      {gpsError ? <p className="text-sm text-red-600">{gpsError}</p> : null}
      {routingError ? <p className="text-sm text-red-600">{routingError}</p> : null}
      {routeMeta ? <p className="text-sm text-emerald-800 dark:text-emerald-200">{routeMeta}</p> : null}
      {capsQuery.data?.status && capsQuery.data.status !== "configured" ? (
        <p className="text-xs text-orange-700 dark:text-orange-300">
          Routing: {capsQuery.data.status} — periksa env KMSITRouting di API DEV.
        </p>
      ) : null}
      {isLoading ? <p>Memuat pelanggan…</p> : null}
      <div ref={mapRef} className="h-[480px] rounded-2xl overflow-hidden border border-emerald-500/20" />
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Marker hijau: pelanggan · emas: dipilih untuk rute · biru: posisi Anda. Rute via backend Niaga Kita → KMSITRouting/OSRM. © OpenStreetMap.
      </p>
      {roleCode === "SALES" ? <section className="nka-gradient-card space-y-3 p-4" aria-labelledby="field-visits-heading">
        <div className="rounded-xl border border-amber-500/30 bg-amber-50/70 p-3 dark:bg-amber-950/20"><h3 className="font-semibold text-emerald-900 dark:text-emerald-100">Rute kunjungan hari ini</h3>{dailyRouteQuery.isLoading ? <p className="mt-1 text-xs text-slate-500">Memuat rute harian…</p> : dailyRouteQuery.error ? <p role="alert" className="mt-1 text-xs text-red-700">{dailyRouteQuery.error instanceof Error ? dailyRouteQuery.error.message : "Rute harian gagal dimuat."}</p> : dailyRouteQuery.data ? dailyRouteDetailQuery.isLoading ? <p className="mt-1 text-xs text-slate-500">Memuat toko pada rute…</p> : <div className="mt-2 grid gap-2 sm:grid-cols-2">{dailyRouteDetailQuery.data?.stops.map((stop) => { const latestVisit = (visitsQuery.data ?? []).find((visit) => visit.customerId === stop.customerId); return <article key={stop.customerId} className="grid gap-2 rounded-lg border border-emerald-700/15 bg-white/70 p-3 dark:bg-slate-900/50 sm:grid-cols-[1fr_auto_auto] sm:items-center"><span className="min-w-0"><span className="block text-sm font-semibold">{stop.order}. {stop.customerName}</span><span className="block text-xs text-slate-500">{latestVisit?.checkOutAt ? latestVisit.noOrderReason ? `Selesai · tanpa pesanan: ${latestVisit.noOrderReason}` : "Selesai · pesanan tercatat" : latestVisit ? "Kunjungan berjalan" : "Belum dikunjungi"}</span></span><button type="button" onClick={() => { setVisitCustomerId(stop.customerId); setVisitMessage(`Pelanggan ${stop.customerName} dipilih. Ambil lokasi perangkat, lalu mulai kunjungan.`); }} className="rounded-lg border border-emerald-700/30 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200">Pilih kunjungan GPS</button><Link to={`/sales?customerId=${encodeURIComponent(stop.customerId)}`} className="shrink-0 rounded-lg bg-emerald-700 px-3 py-2 text-center text-xs font-semibold text-white">Buat pesanan</Link></article>; })}</div> : <p className="mt-1 text-xs text-slate-500">Tidak ada rute terjadwal untuk hari ini.</p>}</div>
        <div><h3 id="field-visits-heading" className="font-semibold text-emerald-900 dark:text-emerald-100">Catat kunjungan dengan GPS</h3><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Gunakan lokasi perangkat saat ini. Server memvalidasi jarak dan meminta alasan bila di luar radius yang telah dikonfigurasi.</p></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">Pelanggan
            <select value={visitCustomerId} onChange={(event) => setVisitCustomerId(event.target.value)} className="rounded-xl border border-emerald-700/20 bg-white/80 px-3 py-2 dark:bg-slate-900/70">
              <option value="">Pilih pelanggan berkoordinat</option>{(data ?? []).filter((item) => item.latitude != null && item.longitude != null).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">Alasan di luar radius (jika diminta)
            <input value={gpsWarningReason} onChange={(event) => setGpsWarningReason(event.target.value)} maxLength={500} className="rounded-xl border border-emerald-700/20 bg-white/80 px-3 py-2 dark:bg-slate-900/70" placeholder="Contoh: akses jalan ditutup" />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-slate-500">{myPos ? `Lokasi siap (${myPos.lat.toFixed(5)}, ${myPos.lng.toFixed(5)})` : "Lokasi perangkat belum diambil"}</span><button type="button" disabled={!visitCustomerId || !myPos || checkIn.isPending} onClick={() => { setVisitMessage(""); checkIn.mutate(); }} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{checkIn.isPending ? "Mencatat…" : "Mulai kunjungan"}</button></div>
        {checkIn.isError ? <p role="alert" className="text-sm text-red-700">{checkIn.error instanceof Error ? checkIn.error.message : "Check-in gagal."}</p> : null}
        {checkOut.isError ? <p role="alert" className="text-sm text-red-700">{checkOut.error instanceof Error ? checkOut.error.message : "Check-out gagal."}</p> : null}
        {visitMessage ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">{visitMessage}</p> : null}
        <div className="space-y-2">{visitsQuery.isLoading ? <p className="text-sm">Memuat riwayat kunjungan…</p> : visitsQuery.isError ? <p role="alert" className="text-sm text-red-700">{visitsQuery.error instanceof Error ? visitsQuery.error.message : "Riwayat kunjungan gagal dimuat."}</p> : (visitsQuery.data ?? []).slice(0, 12).map((visit) => <article key={visit.id} className="grid gap-2 rounded-xl border border-emerald-700/15 p-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><div><strong>{visit.customerName}</strong><p className="text-xs text-slate-500">{visit.checkInAt ? new Date(visit.checkInAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) : "Waktu tidak tersedia"}{visit.gpsWarningReason ? ` · GPS: ${visit.gpsWarningReason}` : ""}</p></div>{visit.checkOutAt ? <span className="text-xs text-slate-500">Selesai {new Date(visit.checkOutAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}{visit.noOrderReason ? ` · Tanpa pesanan: ${visit.noOrderReason}` : " · Pesanan tercatat"}</span> : null}</div>{!visit.checkOutAt ? <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-center"><Link to={`/sales?customerId=${encodeURIComponent(visit.customerId)}`} className="inline-flex min-h-10 items-center justify-center rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white">Buat pesanan untuk {visit.customerName}</Link><input aria-label={`Alasan tanpa pesanan untuk ${visit.customerName}`} maxLength={500} value={noOrderReasons[visit.id] ?? ""} onChange={(event) => setNoOrderReasons((old) => ({ ...old, [visit.id]: event.target.value }))} placeholder="Alasan jika tanpa pesanan" className="min-h-10 rounded-lg border border-emerald-700/20 bg-white px-3 text-xs dark:bg-slate-900"/><button type="button" disabled={checkOut.isPending} onClick={() => checkOut.mutate({ visitId: visit.id, reason: noOrderReasons[visit.id] ?? "" })} className="rounded-lg border border-emerald-700/30 px-3 py-2 text-xs font-semibold text-emerald-800 disabled:opacity-50 dark:text-emerald-200">Selesaikan</button></div> : null}</article>)}</div>
      </section> : null}
    </div>
  );
}
