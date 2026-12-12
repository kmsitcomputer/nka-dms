import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, LoaderCircle, RefreshCw, TriangleAlert } from "lucide-react";
import { GradientSurface, GlassSurface } from "../ui/Surface";

export function DashboardLoadState({
  loading,
  title,
  description,
  onRetry,
  retrying = false,
}: {
  loading: boolean;
  title: string;
  description: string;
  onRetry?: () => unknown;
  retrying?: boolean;
}) {
  return (
    <GlassSurface
      role={loading ? "status" : "alert"}
      aria-live={loading ? "polite" : "assertive"}
      className="mx-auto flex min-h-64 max-w-2xl flex-col items-center justify-center border border-emerald-100 px-6 py-10 text-center dark:border-slate-700"
    >
      <span className={`grid h-14 w-14 place-items-center rounded-2xl ${loading ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200" : "bg-orange-100 text-orange-800 dark:bg-orange-400/15 dark:text-orange-200"}`}>
        {loading ? <LoaderCircle size={26} className="animate-spin" /> : <TriangleAlert size={25} />}
      </span>
      <h2 className="mt-4 text-lg font-bold text-emerald-950 dark:text-white">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-slate-600 dark:text-slate-300">{description}</p>
      {!loading && onRetry ? (
        <button type="button" onClick={() => void onRetry()} disabled={retrying} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">
          <RefreshCw size={16} className={retrying ? "animate-spin" : ""} />
          {retrying ? "Memuat ulang…" : "Coba lagi"}
        </button>
      ) : null}
    </GlassSurface>
  );
}

export function RoleRibbon({ roleLabel }: { roleLabel: string }) {
  return (
    <div className="rounded-lg bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 text-emerald-950 text-xs font-extrabold tracking-widest px-3 py-1.5 text-center shadow-glass">
      ROLE : {roleLabel}
    </div>
  );
}

export function KpiStrip({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 grid-cols-2 md:grid-cols-3 2xl:grid-cols-5">{children}</div>;
}

export function DashboardIntro({ eyebrow, title, subtitle, children }: { eyebrow: string; title: string; subtitle: string; children?: ReactNode }) {
  return (
    <section className="nka-glass flex flex-wrap items-center justify-between gap-3 border-t-4 border-t-amber-400 p-4 md:px-5">
      <div className="min-w-0">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-300">{eyebrow}</p>
        <h2 className="mt-1 text-xl font-extrabold text-emerald-950 dark:text-white md:text-2xl">{title}</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{subtitle}</p>
      </div>
      {children ? <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div> : null}
    </section>
  );
}

export function ActionLink({ to, title, detail, icon, tone = "emerald" }: { to: string; title: string; detail: string; icon: ReactNode; tone?: "emerald" | "gold" | "orange" }) {
  const toneClass = tone === "gold" ? "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200" : tone === "orange" ? "bg-orange-100 text-orange-800 dark:bg-orange-400/15 dark:text-orange-200" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200";
  return (
    <Link to={to} className="group flex min-w-0 items-center gap-3 rounded-xl border border-emerald-100 bg-white/80 p-3 transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md dark:border-emerald-900 dark:bg-slate-900/50">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${toneClass}`}>{icon}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-slate-900 dark:text-white">{title}</span><span className="mt-0.5 block truncate text-xs text-slate-500 dark:text-slate-400">{detail}</span></span>
      <span aria-hidden="true" className="text-lg text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-700">›</span>
    </Link>
  );
}

export function KpiCard({
  title,
  value,
  sub,
  accent = "emerald",
  icon,
  to,
}: {
  title: string;
  value: string;
  sub?: string;
  accent?: "emerald" | "gold" | "orange";
  icon?: ReactNode;
  to: string;
}) {
  const tone = accent === "gold"
    ? { border: "border-amber-400/70", icon: "bg-amber-100 text-amber-800 dark:bg-amber-400/20 dark:text-amber-100", value: "text-amber-950 dark:text-amber-100" }
    : accent === "orange"
      ? { border: "border-orange-400/70", icon: "bg-orange-100 text-orange-800 dark:bg-orange-400/20 dark:text-orange-100", value: "text-orange-950 dark:text-orange-100" }
      : { border: "border-emerald-500/50", icon: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-100", value: "text-emerald-950 dark:text-emerald-100" };
  return (
    <Link to={to} aria-label={`${title}: ${value}. Buka halaman terkait.`} className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950">
      <GradientSurface className={`relative min-h-full overflow-hidden p-4 pr-12 border-l-4 transition duration-200 group-hover:-translate-y-0.5 group-hover:shadow-lg ${tone.border}`}>
        <span aria-hidden="true" className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-lg bg-white/70 text-emerald-700 transition group-hover:bg-emerald-700 group-hover:text-white dark:bg-slate-800 dark:text-emerald-200"><ArrowUpRight size={15} /></span>
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
          {icon ? <span aria-hidden="true" className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl shadow-sm ${tone.icon}`}>{icon}</span> : null}
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{title}</p>
            <p className={`mt-1 break-words text-xl font-extrabold tabular-nums md:text-2xl ${tone.value}`}>{value}</p>
            {sub ? <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">{sub}</p> : null}
          </div>
        </div>
      </GradientSurface>
    </Link>
  );
}

export function Panel({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return (
    <GlassSurface className={`p-4 ${className}`}>
      <h3 className="text-sm font-semibold text-emerald-900 dark:text-emerald-100 mb-3">{title}</h3>
      {children}
    </GlassSurface>
  );
}

export function fmtIdr(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);
}

export function fmtNum(n: number) {
  return new Intl.NumberFormat("id-ID").format(n);
}
