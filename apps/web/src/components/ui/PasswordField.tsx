import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

export function PasswordField({
  name = "password",
  id = "login-password",
  value,
  onChange,
  autoComplete = "current-password",
  required = true,
  className = "",
}: {
  name?: string;
  id?: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  required?: boolean;
  className?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={`relative ${className}`}>
      <input
        name={name}
        id={id}
        type={visible ? "text" : "password"}
        className="mt-1 w-full rounded-xl border border-emerald-200/60 dark:border-emerald-700/40 bg-white/80 dark:bg-emerald-950/60 text-slate-900 dark:text-emerald-50 px-3 py-2 pr-11"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        required={required}
      />
      <button
        type="button"
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-emerald-700 dark:text-amber-300 hover:bg-emerald-500/10"
        aria-label={visible ? "Sembunyikan password" : "Tampilkan password"}
        onClick={() => setVisible((v) => !v)}
      >
        {visible ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
      </button>
    </div>
  );
}