/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class", '[data-theme="dark"]'],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        emerald: { brand: "#047857", glow: "#10b981" },
        gold: { brand: "#b8860b", glow: "#d4af37" },
        orange: { brand: "#f97316" },
      },
      boxShadow: {
        glass: "0 8px 32px rgba(4, 120, 87, 0.12)",
      },
    },
  },
  plugins: [],
};