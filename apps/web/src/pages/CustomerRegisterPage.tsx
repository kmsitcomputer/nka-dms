import { Map, Marker, NavigationControl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import "maplibre-gl/dist/maplibre-gl.css";
import { setWorkerUrl } from "maplibre-gl";

import { apiFetch, uploadImage } from "../lib/api";
import { useThemeStore } from "../stores/theme";
import { MAP_STYLE_DARK, MAP_STYLE_LIGHT } from "../lib/mapStyles";

setWorkerUrl(workerUrl);

export function CustomerRegisterPage() {
  const theme = useThemeStore((s) => s.theme);
  const navigate = useNavigate();
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<Map | null>(null);
  const markerRef = useRef<Marker | null>(null);

  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function placeMarker(map: Map, latitude: number, longitude: number) {
    markerRef.current?.remove();
    const m = new Marker({ color: "#d4af37", draggable: true })
      .setLngLat([longitude, latitude])
      .addTo(map);
    m.on("dragend", () => {
      const ll = m.getLngLat();
      setLng(ll.lng);
      setLat(ll.lat);
    });
    markerRef.current = m;
    map.flyTo({ center: [longitude, latitude], zoom: 16 });
  }

  useEffect(() => {
    if (!mapRef.current) return;
    const map = new Map({
      container: mapRef.current,
      style: theme === "dark" ? MAP_STYLE_DARK : MAP_STYLE_LIGHT,
      center: [107.6191, -6.9175],
      zoom: 11,
    });
    map.addControl(new NavigationControl(), "top-right");
    map.on("click", (e) => {
      setLng(e.lngLat.lng);
      setLat(e.lngLat.lat);
      placeMarker(map, e.lngLat.lat, e.lngLat.lng);
    });
    mapInstance.current = map;
    return () => {
      markerRef.current?.remove();
      map.remove();
      mapInstance.current = null;
    };
  }, [theme]);

  useEffect(() => {
    if (lat != null && lng != null && mapInstance.current) {
      placeMarker(mapInstance.current, lat, lng);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only sync when coords change from GPS/form
  }, [lat, lng]);

  function useMyLocation() {
    setGpsError(null);
    if (!navigator.geolocation) {
      setGpsError("Peramban tidak mendukung geolokasi.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude);
        setLng(pos.coords.longitude);
        setAccuracy(pos.coords.accuracy);
      },
      (err) => setGpsError(err.message || "Gagal mengambil lokasi"),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (lat == null || lng == null || !photo) {
      setSubmitError("Lokasi GPS dan foto warung wajib.");
      return;
    }
    setLoading(true);
    setSubmitError(null);
    try {
      const { id: photoFileId } = await uploadImage(photo);
      await apiFetch("/api/v1/customers", {
        method: "POST",
        body: JSON.stringify({
          name,
          address,
          phone,
          latitude: lat,
          longitude: lng,
          photoFileId,
        }),
      });
      navigate("/customers/map");
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Gagal menyimpan pelanggan");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="nka-gradient-card p-4 md:p-6 space-y-4 max-w-4xl">
      <h2 className="text-lg font-semibold text-emerald-900 dark:text-emerald-50">Registrasi Warung / Pelanggan</h2>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Gunakan GPS perangkat, sesuaikan marker pada peta, lalu unggah foto warung. Koordinat disimpan ke PostGIS (EPSG:4326).
      </p>
      <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <label className="block text-sm">
            <span className="font-medium">Nama warung / pelanggan</span>
            <input className="mt-1 w-full rounded-xl border px-3 py-2 dark:bg-slate-900/60" value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Alamat lengkap</span>
            <textarea className="mt-1 w-full rounded-xl border px-3 py-2 dark:bg-slate-900/60" rows={3} value={address} onChange={(e) => setAddress(e.target.value)} required />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Nomor HP</span>
            <input className="mt-1 w-full rounded-xl border px-3 py-2 dark:bg-slate-900/60" value={phone} onChange={(e) => setPhone(e.target.value)} required />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Foto warung</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="mt-1 block w-full text-sm"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setPhoto(f);
                setPreview(f ? URL.createObjectURL(f) : null);
              }}
              required
            />
            {preview ? <img src={preview} alt="Pratinjau" className="mt-2 rounded-xl max-h-40 object-cover" /> : null}
          </label>
          <MotionCoords lat={lat} lng={lng} accuracy={accuracy} setLat={setLat} setLng={setLng} />
        </div>
        <div className="space-y-2">
          <button type="button" onClick={useMyLocation} className="w-full rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 text-white py-2.5 font-semibold">
            Gunakan Lokasi Saya Sekarang
          </button>
          {gpsError ? <p className="text-sm text-red-600">{gpsError}</p> : null}
          <div ref={mapRef} className="h-[320px] rounded-2xl overflow-hidden border border-emerald-500/30" />
        </div>
        {submitError ? <p className="text-sm text-red-600 md:col-span-2">{submitError}</p> : null}
        <button
          type="submit"
          disabled={loading}
          className="md:col-span-2 rounded-xl bg-emerald-700 text-white py-3 font-semibold disabled:opacity-60"
        >
          {loading ? "Menyimpan…" : "Simpan pelanggan"}
        </button>
      </form>
    </div>
  );
}

function MotionCoords({
  lat,
  lng,
  accuracy,
  setLat,
  setLng,
}: {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  setLat: (v: number | null) => void;
  setLng: (v: number | null) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 text-sm">
      <label>
        Latitude
        <input
          type="number"
          step="any"
          className="mt-1 w-full rounded-lg border px-2 py-1 dark:bg-slate-900/60"
          value={lat ?? ""}
          onChange={(e) => setLat(e.target.value === "" ? null : Number(e.target.value))}
        />
      </label>
      <label>
        Longitude
        <input
          type="number"
          step="any"
          className="mt-1 w-full rounded-lg border px-2 py-1 dark:bg-slate-900/60"
          value={lng ?? ""}
          onChange={(e) => setLng(e.target.value === "" ? null : Number(e.target.value))}
        />
      </label>
      {accuracy != null ? <p className="col-span-2 text-xs text-slate-500">Akurasi GPS ±{Math.round(accuracy)} m</p> : null}
    </div>
  );
}
