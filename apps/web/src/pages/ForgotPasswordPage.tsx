import { Link } from "react-router-dom";

/** FS-UI-001: lupa password — reset dikelola internal (Admin/Pusat), tidak ada registrasi publik. */
export function ForgotPasswordPage() {
  return (
    <div className="min-h-screen flex items-center justify-center p-4 nka-login-backdrop">
      <div className="w-full max-w-md nka-login-glass p-8 space-y-4">
        <h1 className="text-lg font-semibold text-emerald-900 dark:text-emerald-50">Lupa password</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Akun Niaga Kita dikelola oleh administrator cabang atau pusat. Hubungi Admin cabang Anda atau tim IT Pusat untuk
          reset password. Setelah direset, gunakan kredensial baru pada halaman masuk.
        </p>
        <Link to="/" className="inline-block text-amber-700 dark:text-amber-400 font-medium hover:underline">
          Kembali ke login
        </Link>
      </div>
    </div>
  );
}