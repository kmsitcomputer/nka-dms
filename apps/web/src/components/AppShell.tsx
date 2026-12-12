import type { AuthContext } from "@nka/shared-types";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Menu, Moon, Search, Sun, LogOut, Bell, PanelLeftClose, PanelLeftOpen, ArrowRight, UserRound } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { fetchRoleContexts, logout, setRoleContext } from "../lib/api";
import { useThemeStore } from "../stores/theme";
import { roleBranding } from "../config/roleBranding";
import { roleMenuGroups, roleMenuLabel } from "../config/roleMenusStructured";
import { menuIcon } from "../config/menuIcons";
import { RoleRibbon } from "./dashboard/DashboardPrimitives";

export function AppShell({ user, children }: { user: AuthContext; children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const toggleTheme = useThemeStore((s) => s.toggle);
  const groups = roleMenuGroups[user.roleCode] ?? roleMenuGroups.CENTRAL;
  const branding = roleBranding[user.roleCode] ?? roleBranding.CENTRAL;
  const contextsQuery = useQuery({ queryKey: ["role-contexts"], queryFn: fetchRoleContexts });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(groups.map((g) => [g.label, g.defaultOpen !== false])),
  );
  const [search, setSearch] = useState("");
  const [searchMessage, setSearchMessage] = useState("");

  const flatPaths = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  function onSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = search.trim().toLowerCase();
    if (!q) return;
    const hit = flatPaths.find((item) => item.label.toLowerCase().includes(q));
    if (!hit) {
      setSearchMessage(`Menu “${search.trim()}” tidak ditemukan untuk role ini.`);
      return;
    }
    setSearchMessage("");
    setSearch("");
    navigate(hit.path);
  }

  return (
    <div className="min-h-screen flex bg-[var(--nka-page-bg)]">
      {mobileOpen ? <button type="button" aria-label="Tutup" className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setMobileOpen(false)} /> : null}
      <aside
        className={`fixed lg:static z-50 flex flex-col nka-sidebar-dark h-full lg:h-auto lg:m-3 lg:rounded-2xl w-[280px] max-lg:rounded-none transition-transform ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"} ${collapsed ? "lg:w-[88px]" : "lg:w-[280px]"}`}
      >
        <div className="p-4 border-b border-emerald-800/60">
          <div className={`flex items-center ${collapsed ? "justify-center" : "justify-between gap-2"}`}>
            <img src="/brand/NKA-Logo-Resmi.png" alt="Niaga Kita Abadi" className={`object-contain ${collapsed ? "h-10" : "max-h-16 min-w-0"}`} />
            <button type="button" onClick={() => setCollapsed((value) => !value)} className="hidden lg:inline-flex shrink-0 rounded-lg p-2 text-emerald-100 hover:bg-emerald-800" aria-label={collapsed ? "Perluas navigasi" : "Ciutkan navigasi"} title={collapsed ? "Perluas navigasi" : "Ciutkan navigasi"}>
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          </div>
          {!collapsed ? (
            <div className="mt-3">
              <RoleRibbon roleLabel={roleMenuLabel[user.roleCode]} />
            </div>
          ) : null}
        </div>
        <nav className="flex-1 overflow-y-auto p-2 space-y-1">
          {groups.map((group) => {
            const open = openGroups[group.label] !== false;
            return (
              <div key={group.label}>
                {!collapsed ? (
                  <button
                    type="button"
                    className="w-full flex items-center justify-between px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-400/90"
                    onClick={() => setOpenGroups((s) => ({ ...s, [group.label]: !open }))}
                  >
                    {group.label}
                    {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                  </button>
                ) : null}
                {(collapsed || open) ? group.items.map((item) => {
                  const Icon = menuIcon(item.path);
                  const active = location.pathname === item.path;
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      title={item.label}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm mb-0.5 ${active ? "nka-nav-active" : "text-emerald-50/90 hover:bg-emerald-800/80"}`}
                    >
                      <Icon className="w-5 h-5 shrink-0" />
                      {!collapsed ? <span>{item.label}</span> : null}
                    </Link>
                  );
                }) : null}
              </div>
            );
          })}
        </nav>
        {!collapsed ? (
          <div className="p-3 border-t border-emerald-800 text-xs text-emerald-200/80">
            <p className="font-medium text-white">{user.fullName}</p>
            <p>{user.branchCode || "Pusat"}</p>
          </div>
        ) : null}
      </aside>

      <div className="flex-1 flex flex-col min-h-screen min-w-0">
        <header className="nka-glass m-3 mb-0 px-4 py-3 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <button type="button" className="lg:hidden p-2 rounded-lg" onClick={() => setMobileOpen(true)} aria-label="Menu">
                <Menu className="text-emerald-700" />
              </button>
              <div className="min-w-0">
                <h1 className="font-bold text-emerald-900 dark:text-emerald-50 truncate">{branding.workspaceTitle}</h1>
                <p className="text-xs text-slate-500 truncate">{branding.workspaceSubtitle}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link to="/notifications" className="p-2 rounded-lg hover:bg-emerald-500/10 relative" aria-label="Notifikasi">
                <Bell className="w-5 h-5 text-emerald-700 dark:text-emerald-300" />
              </Link>
              {contextsQuery.data && contextsQuery.data.length > 1 ? (
                <select
                  aria-label="Konteks"
                  className="max-w-40 text-xs rounded-lg border px-2 py-1.5 dark:bg-slate-900/70"
                  value={contextsQuery.data.findIndex((c) => c.isPrimary)}
                  onChange={async (e) => {
                    const ctx = contextsQuery.data?.[Number(e.target.value)];
                    if (!ctx) return;
                    await setRoleContext(ctx);
                    window.location.reload();
                  }}
                >
                  {contextsQuery.data.map((c, i) => (
                    <option key={i} value={i}>{c.roleName}</option>
                  ))}
                </select>
              ) : null}
              <Link to="/account" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-500/10 dark:text-emerald-100" aria-label="Profil dan keamanan akun" title="Profil dan keamanan akun">
                <UserRound className="h-5 w-5"/><span className="hidden sm:inline">Akun</span>
              </Link>
              <button type="button" onClick={toggleTheme} className="p-2 rounded-lg hover:bg-emerald-500/10" aria-label="Tema">
                <Sun className="dark:hidden w-5 h-5" />
                <Moon className="hidden dark:block w-5 h-5" />
              </button>
              <button type="button" className="p-2 text-red-600" onClick={() => void logout().then(() => { window.location.href = "/"; })} aria-label="Keluar">
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </div>
          <form onSubmit={onSearchSubmit} role="search" className="flex gap-2 max-w-xl" aria-label="Pencarian navigasi">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setSearchMessage(""); }}
                placeholder="Cari menu, pelanggan, produk…"
                aria-label="Cari menu, pelanggan, atau produk"
                className="w-full rounded-xl border border-emerald-200/50 bg-white/80 dark:bg-slate-900/50 pl-9 pr-3 py-2 text-sm"
              />
            </div>
            <button type="submit" aria-label="Cari" className="inline-flex items-center justify-center rounded-xl bg-emerald-700 px-3 text-white hover:bg-emerald-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
          {searchMessage ? <p role="status" className="max-w-xl text-xs text-amber-800 dark:text-amber-300">{searchMessage}</p> : null}
          <div className="nka-gold-rule" />
        </header>
        <main className="p-3 flex-1 max-w-[1680px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
