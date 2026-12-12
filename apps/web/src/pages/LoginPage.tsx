import { useState } from "react";
import { Link } from "react-router-dom";

import { login } from "../lib/api";
import { PasswordField } from "../components/ui/PasswordField";

export function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const identifier = String(data.get("username") ?? username).trim();
    const secret = String(data.get("password") ?? password);
    setLoading(true);
    setError(null);
    try {
      await login(identifier, secret);
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login gagal");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 nka-login-backdrop">
      <div className="w-full max-w-[420px] nka-login-glass p-8 md:p-10 shadow-glass border border-white/30 dark:border-emerald-800/50">
        <img
          src="/brand/NKA-Logo-Resmi.png"
          alt="Niaga Kita Abadi"
          className="mx-auto w-full max-h-[140px] object-contain drop-shadow-sm"
        />
        <form onSubmit={onSubmit} className="mt-8 space-y-5">
          <label className="block text-sm">
            <span className="text-slate-700 dark:text-emerald-100 font-medium">Username / Email / HP</span>
            <input
              name="username"
              id="login-username"
              type="text"
              inputMode="email"
              className="mt-1.5 w-full rounded-xl border border-emerald-200/60 dark:border-emerald-700/50 bg-white/90 dark:bg-emerald-950/70 text-slate-900 dark:text-white px-3 py-2.5"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-700 dark:text-emerald-100 font-medium">Password</span>
            <PasswordField value={password} onChange={setPassword} />
          </label>
          {error ? <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p> : null}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gradient-to-r from-emerald-800 via-emerald-600 to-emerald-500 text-white py-3 font-semibold shadow-lg shadow-emerald-900/20 disabled:opacity-60"
          >
            {loading ? "Memproses…" : "Masuk"}
          </button>
        </form>
        <p className="mt-6 text-center text-sm">
          <Link to="/forgot-password" className="text-amber-700 dark:text-amber-400 font-medium hover:underline">
            Lupa password
          </Link>
        </p>
        <p className="text-[11px] text-center text-slate-500 dark:text-emerald-200/70 mt-4">
          Login universal — role dan cabang ditentukan setelah autentikasi.
        </p>
      </div>
    </div>
  );
}