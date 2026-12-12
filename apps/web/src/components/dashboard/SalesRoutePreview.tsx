import { useQuery } from "@tanstack/react-query";
import { LngLatBounds, Map, Marker, NavigationControl, Popup } from "maplibre-gl";
import { useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import "maplibre-gl/dist/maplibre-gl.css";

import { apiFetch } from "../../lib/api";
import { useThemeStore } from "../../stores/theme";
import { MAP_STYLE_DARK, MAP_STYLE_LIGHT } from "../../lib/mapStyles";

type CustomerPin = { id: string; name: string; phone: string; latitude?: number; longitude?: number };

export function SalesRoutePreview() {
  const theme = useThemeStore((state) => state.theme);
  const mapElement = useRef<HTMLDivElement>(null);
  const customers = useQuery({
    queryKey: ["customers-map"],
    queryFn: () => apiFetch<CustomerPin[]>("/api/v1/customers/map"),
  });
  const pins = useMemo(
    () => (customers.data ?? []).filter((item) => Number.isFinite(item.latitude) && Number.isFinite(item.longitude)),
    [customers.data],
  );

  useEffect(() => {
    if (!mapElement.current || customers.isLoading || customers.isError) return;
    const center: [number, number] = pins.length
      ? [pins[0].longitude!, pins[0].latitude!]
      : [107.6098, -6.9147];
    const map = new Map({
      container: mapElement.current,
      style: theme === "dark" ? MAP_STYLE_DARK : MAP_STYLE_LIGHT,
      center,
      zoom: pins.length ? 11 : 10,
      attributionControl: { compact: true },
    });
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    const markers = pins.map((customer) => {
      const marker = document.createElement("button");
      marker.type = "button";
      marker.setAttribute("aria-label", `Lihat ${customer.name}`);
      marker.className = "grid h-8 w-8 place-items-center rounded-full border-2 border-white bg-emerald-700 text-xs font-extrabold text-white shadow-lg transition hover:scale-110";
      marker.textContent = "•";
      const content = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = customer.name;
      const phone = document.createElement("div");
      phone.textContent = customer.phone;
      content.append(name, phone);
      return new Marker({ element: marker })
        .setLngLat([customer.longitude!, customer.latitude!])
        .setPopup(new Popup({ offset: 18 }).setDOMContent(content))
        .addTo(map);
    });
    if (pins.length > 1) {
      const bounds = pins.reduce(
        (value, pin) => value.extend([pin.longitude!, pin.latitude!]),
        new LngLatBounds(center, center),
      );
      map.fitBounds(bounds, { padding: 48, maxZoom: 13 });
    }
    const resize = () => map.resize();
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      markers.forEach((marker) => marker.remove());
      map.remove();
    };
  }, [customers.isLoading, customers.isError, pins, theme]);

  return (
    <section className="overflow-hidden rounded-2xl border border-emerald-700/15 bg-white/80 shadow-sm dark:bg-slate-900/50" aria-labelledby="sales-route-preview-title">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
        <div>
          <h3 id="sales-route-preview-title" className="font-semibold text-emerald-950 dark:text-emerald-100">Peta pelanggan dan rute hari ini</h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{customers.isLoading ? "Memuat lokasi pelanggan…" : customers.isError ? "Lokasi pelanggan gagal dimuat." : `${pins.length} pelanggan memiliki titik lokasi tersimpan`}</p>
        </div>
        <Link to="/customers/map" className="rounded-lg px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 hover:underline dark:text-emerald-200 dark:hover:bg-emerald-950/50">Buka rute & kunjungan →</Link>
      </div>
      {customers.isError ? (
        <div className="m-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200" role="alert">Peta belum dapat mengambil data pelanggan. Buka halaman rute untuk mencoba kembali.</div>
      ) : (
        <div className="relative m-4 mt-3 overflow-hidden rounded-xl border border-emerald-700/15">
          <div ref={mapElement} className="h-64 w-full sm:h-72" aria-label="Peta interaktif pelanggan Sales" />
          {!customers.isLoading && pins.length === 0 ? <div className="pointer-events-none absolute bottom-3 left-3 right-24 rounded-lg bg-white/90 px-3 py-2 text-xs text-slate-600 shadow dark:bg-slate-950/90 dark:text-slate-300">Belum ada pelanggan dengan koordinat tersimpan. Peta menampilkan area Bandung sebagai konteks.</div> : null}
        </div>
      )}
    </section>
  );
}
