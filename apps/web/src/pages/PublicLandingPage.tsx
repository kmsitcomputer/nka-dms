import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowRight, Building2, Clock3, MapPin, Menu, Moon, PackageCheck, Phone, Search, ShieldCheck, Sun, Truck, X } from "lucide-react";
import "maplibre-gl/dist/maplibre-gl.css";
import "./public-landing.css";

type Product = { id: string; sku: string; name: string; pcsPerCarton: number; brand: string; category: string; priceCarton: number; photoUrl?: string };
type Branch = { name: string; displayName: string; address?: string | null; phone?: string | null; latitude?: number | null; longitude?: number | null };
type Company = { legalName: string; tradeName: string; tagline: string; motto: string; address?: string | null; phone?: string | null };
const API_BASE = import.meta.env.VITE_API_URL ?? "";
const ROOT = "/landing-products/";
// Production still has prototype artwork attached to these four canonical SKU
// records. Prefer the manifest-verified master images for the public landing
// until the production media records are reconciled through product management.
const verifiedPhotoFallback: Record<string, string> = {
  "UJ-SKH-250": "official-master/UJ-SKH-250.png",
  "UJ-UM-125-FULL-CREAM": "official-master/UJ-UM-125-FULL-CREAM.jpg",
  "UJ-UM-1000-FULL-CREAM": "official-master/UJ-UM-1000-FULL-CREAM.jpg",
  "UJ-UM-250-FULL-CREAM": "official-master/UJ-UM-250-FULL-CREAM.jpg",
};
const fallbackArt: Record<string, string> = {
  "UJ-UM-1000-FULL-CREAM": "UJ-UM-1000-FULL-CREAM.png", "UJ-UM-1000-COKLAT": "UJ-UM-1000-COKLAT.png",
  "UJ-UM-250-FULL-CREAM": "UJ-UM-250-FULL-CREAM.png", "UJ-UM-250-COKLAT": "UJ-UM-250-COKLAT.png", "UJ-UM-250-STROBERI": "UJ-UM-250-STROBERI.png",
  "UJ-UM-200-FULL-CREAM": "UJ-UM-200-FULL-CREAM.png", "UJ-UM-200-COKLAT": "UJ-UM-200-COKLAT.png", "UJ-UM-200-STROBERI": "UJ-UM-200-STROBERI.png",
  "UJ-UM-200-CARAMEL": "UJ-UM-200-CARAMEL.png", "UJ-UM-200-TARO": "UJ-UM-200-TARO.png", "UJ-UM-200-BLUEBERRY": "UJ-UM-200-BLUEBERRY.png", "UJ-UM-200-BUTTERSCOTCH": "UJ-UM-200-BUTTERSCOTCH.png",
  "UJ-UM-125-FULL-CREAM": "UJ-UM-125-FULL-CREAM.png", "UJ-UM-125-COKLAT": "UJ-UM-125-COKLAT.png", "UJ-UM-125-STROBERI": "UJ-UM-125-STROBERI.png",
  "UJ-MIMI-125-FULL-CREAM": "UJ-MIMI-125-FULL-CREAM.png", "UJ-MIMI-125-COKLAT": "UJ-MIMI-125-COKLAT.png", "UJ-MIMI-125-STROBERI": "UJ-MIMI-125-STROBERI.png",
  "UJ-TK-300-JASMINE": "teh-jasmine.png", "UJ-TK-300-LECI": "teh-kotak-300ml-leci.png", "UJ-TK-300-MANGGA": "teh-kotak-300ml-mangga.png", "UJ-TK-300-LEMON": "teh-kotak-300ml-lemon.png", "UJ-TK-300-APEL": "teh-kotak-300ml-apel.png", "UJ-TK-300-BLACKCURRANT": "teh-kotak-300ml-blackcurrant.png",
  "UJ-SKH-250": "UJ-SKH-250.png", "UJ-SAJ-250": "UJ-SAJ-250.png",
};
const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
async function publicGet<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, { headers: { Accept: "application/json" }, credentials: "omit" });
  const body = await response.json();
  if (!response.ok || body.error) throw new Error(body.error?.message ?? "Data belum dapat dimuat");
  return body.data as T;
}
function Meta() {
  useEffect(() => {
    const priorTitle = document.title;
    const tags: [string, string, string][] = [
      ["name", "description", "Niaga Kita Abadi — distribusi dan perdagangan dengan katalog produk, informasi cabang, dan layanan untuk mitra usaha."],
      ["name", "robots", "index,follow"], ["property", "og:title", "Niaga Kita Abadi | Distribusi & Perdagangan"],
      ["property", "og:description", "Dari Kita, Oleh Kita dan Untuk Kita. Lihat katalog produk dan informasi cabang Niaga Kita Abadi."],
      ["property", "og:type", "website"], ["property", "og:url", "https://niagakitaabadi.com/"],
      ["property", "og:image", "https://niagakitaabadi.com/brand/NKA-Logo-Resmi.png"],
      ["name", "twitter:card", "summary_large_image"],
    ];
    document.title = "Niaga Kita Abadi | Distribusi & Perdagangan";
    const created: HTMLMetaElement[] = [];
    const priorContents = new Map<HTMLMetaElement, string>();
    for (const [key, value, content] of tags) {
      let tag = document.head.querySelector<HTMLMetaElement>(`meta[${key}="${value}"]`);
      if (!tag) { tag = document.createElement("meta"); tag.setAttribute(key, value); document.head.appendChild(tag); created.push(tag); }
      else priorContents.set(tag, tag.content);
      tag.content = content;
    }
    const canonical = document.createElement("link");
    canonical.rel = "canonical";
    canonical.href = "https://niagakitaabadi.com/";
    document.head.appendChild(canonical);
    return () => { document.title = priorTitle; created.forEach((tag) => tag.remove()); priorContents.forEach((content, tag) => { tag.content = content; }); canonical.remove(); };
  }, []);
  return null;
}
function ProductCard({ product }: { product: Product }) {
  const [imageFailed, setImageFailed] = useState(false);
  const illustration = fallbackArt[product.sku];
  const verifiedFallback = verifiedPhotoFallback[product.sku];
  const image = verifiedFallback ? `${ROOT}${verifiedFallback}` : !imageFailed && product.photoUrl ? `${API_BASE}${product.photoUrl}` : illustration ? `${ROOT}${illustration}` : "/brand/NKA-Logo-Resmi.png";
  const isIllustration = image.startsWith(ROOT);
  const isVerifiedPhoto = image.includes("/official-master/");
  return <article className="lp-product-card">
    <div className="lp-photo"><img src={image} alt={`${product.name} ${product.sku}`} loading="lazy" onError={() => { if (product.photoUrl && !imageFailed) setImageFailed(true); }} />{isIllustration && <span className="lp-art-note">{isVerifiedPhoto ? "Foto master terverifikasi" : "Ilustrasi kemasan"}</span>}</div>
    <div className="lp-product-info"><p className="lp-product-brand">{product.brand || "Niaga Kita Abadi"} <span>·</span> {product.category || "Produk pilihan"}</p><h3>{product.name}</h3><p className="lp-sku">{product.sku}</p>
      <div className="lp-price-row"><span>Harga per karton</span><strong>{money(product.priceCarton)}</strong></div>
      <div className="lp-pack"><PackageCheck size={17} /> {product.pcsPerCarton} PCS per karton</div>
    </div>
    <a className="lp-card-link" href="#kontak">Hubungi kami <ArrowRight size={16} /></a>
  </article>;
}
function BranchMap({ branches }: { branches: Branch[] }) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const points = branches.filter((b) => Number.isFinite(b.latitude) && Number.isFinite(b.longitude)) as (Branch & { latitude: number; longitude: number })[];
    if (!element.current || !points.length) return;
    let map: import("maplibre-gl").Map | undefined;
    let cancelled = false;
    void import("maplibre-gl").then((maplibre) => {
      if (cancelled || !element.current) return;
      const currentMap = new maplibre.Map({ container: element.current, style: "https://tiles.openfreemap.org/styles/bright", center: [points[0].longitude, points[0].latitude], zoom: points.length === 1 ? 12 : 5 });
      map = currentMap;
      const bounds = new maplibre.LngLatBounds();
      points.forEach((branch) => { new maplibre.Marker({ color: "#b98a22" }).setLngLat([branch.longitude, branch.latitude]).setPopup(new maplibre.Popup({ offset: 22 }).setText(branch.displayName)).addTo(currentMap); bounds.extend([branch.longitude, branch.latitude]); });
      if (points.length > 1) currentMap.fitBounds(bounds, { padding: 52, maxZoom: 11 });
    });
    return () => { cancelled = true; map?.remove(); };
  }, [branches]);
  const hasCoords = branches.some((branch) => Number.isFinite(branch.latitude) && Number.isFinite(branch.longitude));
  return hasCoords ? <div ref={element} className="lp-map" aria-label="Peta lokasi cabang aktif" /> : <div className="lp-map-empty"><MapPin size={30} /><strong>Peta cabang menunggu koordinat terverifikasi</strong><span>Informasi alamat cabang tetap ditampilkan dari data yang tersedia.</span></div>;
}
export function PublicLandingPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [company, setCompany] = useState<Company | null>(null);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("Semua produk");
  const [dark, setDark] = useState(() => localStorage.getItem("nka_landing_theme") === "dark");
  const [mobileNav, setMobileNav] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.all([publicGet<Product[]>("/api/v1/public/catalog"), publicGet<Branch[]>("/api/v1/public/branches"), publicGet<Company>("/api/v1/public/profile")])
      .then(([catalog, branchList, profile]) => { if (live) { setProducts(catalog); setBranches(branchList); setCompany(profile); } })
      .catch((error: Error) => { if (live) setLoadError(error.message); });
    return () => { live = false; };
  }, []);
  const categories = useMemo(() => ["Semua produk", ...Array.from(new Set(products.map((p) => p.category).filter(Boolean))).sort()], [products]);
  const filtered = useMemo(() => products.filter((product) => (category === "Semua produk" || product.category === category) && `${product.name} ${product.sku} ${product.brand} ${product.category}`.toLowerCase().includes(search.toLowerCase())), [products, category, search]);
  const address = company?.address?.trim() || "Jl. Santosa Asih I No. 18";
  const phone = company?.phone?.trim() || "082113571217";
  const waNumber = phone.replace(/\D/g, "").replace(/^0/, "62");
  const addressSearch = `https://www.openstreetmap.org/search?query=${encodeURIComponent(address)}`;
  return <div className={`landing-page ${dark ? "lp-dark" : ""}`}>
    <Meta />
    <header className="lp-header"><a href="#beranda" aria-label="Niaga Kita Abadi beranda" className="lp-logo"><img src="/brand/NKA-Logo-Resmi.png" alt="Niaga Kita Abadi" /></a>
      <button className="lp-mobile-menu" onClick={() => setMobileNav((v) => !v)} aria-expanded={mobileNav} aria-label="Buka navigasi">{mobileNav ? <X /> : <Menu />}</button>
      <nav className={mobileNav ? "lp-nav lp-nav-open" : "lp-nav"} aria-label="Navigasi utama"><a onClick={() => setMobileNav(false)} href="#beranda">Beranda</a><a onClick={() => setMobileNav(false)} href="#produk">Produk</a><a onClick={() => setMobileNav(false)} href="#cabang">Cabang</a><a onClick={() => setMobileNav(false)} href="#tentang">Tentang</a><a onClick={() => setMobileNav(false)} href="#kontak">Kontak</a><a className="lp-login" href="/login">Masuk aplikasi <ArrowRight size={16} /></a></nav>
      <button className="lp-theme" onClick={() => setDark((v) => { localStorage.setItem("nka_landing_theme", v ? "light" : "dark"); return !v; })} aria-label={dark ? "Aktifkan mode terang" : "Aktifkan mode gelap"}>{dark ? <Sun /> : <Moon />}</button>
    </header>
    <main>
      <section className="lp-hero" id="beranda"><div className="lp-hero-glow" /><div className="lp-hero-copy"><p className="lp-eyebrow"><span /> DISTRIBUSI & PERDAGANGAN</p><h1>Dari Kita,<br /><em>Oleh Kita</em><br />Untuk Kita.</h1><p className="lp-hero-desc">Bersama mendistribusikan produk pilihan untuk usaha dan keluarga Indonesia.</p><div className="lp-hero-actions"><a className="lp-button lp-button-gold" href="#produk">Jelajahi produk <ArrowRight size={18} /></a><a className="lp-text-link" href="#tentang">Kenali kami <ArrowDown size={16} /></a></div><div className="lp-promise"><Truck size={18} /><span><b>Gratis Ongkir Kirim ke Tempat Mu</b><small>Informasi dan ketentuan dapat ditanyakan kepada tim kami.</small></span></div></div>
        <div className="lp-hero-art" aria-label="Ilustrasi produk pilihan"><div className="lp-art-orbit" /><img className="lp-hero-pack lp-pack-one" src={`${ROOT}UJ-UM-1000-FULL-CREAM.png`} alt="Ilustrasi Ultra Milk 1 Liter" /><img className="lp-hero-pack lp-pack-two" src={`${ROOT}teh-kotak-300ml-leci.png`} alt="Ilustrasi Teh Kotak 300 ml" /><img className="lp-hero-pack lp-pack-three" src={`${ROOT}UJ-MIMI-125-FULL-CREAM.png`} alt="Ilustrasi Ultra Mimi 125 ml" /><span className="lp-floating-tag"><ShieldCheck size={17} /> Mitra usaha Indonesia</span><small className="lp-hero-image-note">Ilustrasi kemasan dari prototipe</small></div>
      </section>
      <section className="lp-proof" aria-label="Keunggulan layanan"><div><span className="lp-proof-icon"><PackageCheck /></span><b>Katalog produk</b><small>Harga karton dari master data</small></div><div><span className="lp-proof-icon"><Building2 /></span><b>Jaringan cabang</b><small>Informasi cabang aktif</small></div><div><span className="lp-proof-icon"><Truck /></span><b>Layanan distribusi</b><small>Untuk mitra dan pelanggan</small></div><div><span className="lp-proof-icon"><Clock3 /></span><b>Hubungi tim kami</b><small>Kami siap membantu kebutuhan Anda</small></div></section>
      <section className="lp-section lp-products" id="produk"><div className="lp-section-head"><div><p className="lp-eyebrow lp-eyebrow-green">KATALOG PRODUK</p><h2>Temukan pilihan<br /><em>yang tepat.</em></h2><p>Harga ditampilkan per karton sesuai katalog Pusat.</p></div><div className="lp-catalog-count"><strong>{products.length || "—"}</strong><span>produk aktif</span></div></div>
        <div className="lp-filters"><label className="lp-search"><Search size={18} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama produk atau SKU" aria-label="Cari produk" /></label><div className="lp-category-scroll">{categories.map((item) => <button key={item} onClick={() => setCategory(item)} className={category === item ? "lp-filter active" : "lp-filter"}>{item}</button>)}</div></div>
        {loadError && <div className="lp-state lp-error" role="status">Katalog belum dapat dimuat. {loadError}</div>}
        {!loadError && !products.length && <div className="lp-state"><span className="lp-spinner" />Mengambil katalog produk…</div>}
        {!!products.length && filtered.length === 0 && <div className="lp-state">Tidak ada produk yang cocok dengan pencarian.</div>}
        <div className="lp-product-grid">{filtered.map((product) => <ProductCard key={product.id} product={product} />)}</div>
      </section>
      <section className="lp-about" id="tentang"><div className="lp-about-mark"><img src="/brand/NKA-Logo-Resmi.png" alt="" /><span>EST. NIAGA KITA ABADI</span></div><div className="lp-about-copy"><p className="lp-eyebrow">TENTANG KAMI</p><h2>Niaga Kita Abadi</h2><p className="lp-about-tagline">{company?.tagline || "Distribusi & Perdagangan"}</p><p>Membangun kemitraan melalui layanan distribusi dan perdagangan yang dekat dengan kebutuhan usaha.</p><blockquote>“{company?.motto || "Dari Kita, Oleh Kita dan Untuk Kita"}”</blockquote><a className="lp-button lp-button-gold" href="/login">Masuk ke Niaga Kita <ArrowRight size={17} /></a></div></section>
      <section className="lp-section lp-branches" id="cabang"><div className="lp-section-head"><div><p className="lp-eyebrow lp-eyebrow-green">JARINGAN KAMI</p><h2>Hadir lebih dekat<br /><em>dengan mitra.</em></h2><p>Informasi lokasi ditampilkan berdasarkan data cabang aktif.</p></div></div>
        {branches.length ? <div className="lp-branch-layout"><BranchMap branches={branches} /><div className="lp-branch-list">{branches.map((branch, index) => <article className="lp-branch-card" key={`${branch.displayName}-${index}`}><div className="lp-branch-heading"><span>{String(index + 1).padStart(2, "0")}</span><h3>{branch.displayName}</h3></div>{branch.address && <p><MapPin size={16} />{branch.address}</p>}{branch.phone && <a href={`tel:${branch.phone.replace(/[^+\d]/g, "")}`}><Phone size={16} />{branch.phone}</a>}{branch.latitude != null && branch.longitude != null && <a target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${branch.latitude}&mlon=${branch.longitude}#map=16/${branch.latitude}/${branch.longitude}`}>Buka peta <ArrowRight size={15} /></a>}</article>)}</div></div> : <div className="lp-branch-empty"><Building2 size={27} /><b>Informasi cabang sedang disiapkan</b><span>Daftar akan muncul setelah data cabang aktif tersedia.</span></div>}
      </section>
      <section className="lp-contact" id="kontak"><div><p className="lp-eyebrow">HUBUNGI KAMI</p><h2>Mari tumbuh<br /><em>bersama.</em></h2><p>Tim kami siap membantu informasi produk dan kemitraan.</p><a href={`https://wa.me/${waNumber}`} target="_blank" rel="noreferrer" className="lp-button lp-button-gold"><Phone size={18} /> WhatsApp {phone}</a></div><div className="lp-contact-card"><h3><MapPin size={20} /> Kantor Niaga Kita Abadi</h3><p>{address}</p><p className="lp-coordinate-note">Peta dibuka berdasarkan pencarian alamat. Titik koordinat kantor belum ditampilkan sebelum diverifikasi.</p><a href={addressSearch} target="_blank" rel="noreferrer">Cari alamat di OpenStreetMap <ArrowRight size={16} /></a></div></section>
    </main>
    <footer className="lp-footer"><div className="lp-footer-top"><a href="#beranda" className="lp-footer-logo"><img src="/brand/NKA-Logo-Resmi.png" alt="Niaga Kita Abadi" /></a><p>{company?.motto || "Dari Kita, Oleh Kita dan Untuk Kita"}</p><a href="#produk">Lihat katalog <ArrowRight size={16} /></a></div><div className="lp-footer-bottom"><span>© {new Date().getFullYear()} Niaga Kita Abadi</span><span>{company?.legalName || "Niaga Kita Abadi"} · {company?.tagline || "Distribusi & Perdagangan"}</span><a href="/login">Akses aplikasi internal</a></div></footer>
  </div>;
}
