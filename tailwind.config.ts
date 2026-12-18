import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  safelist: [
    "bg-brand",
    "bg-emerald-400", "bg-emerald-300", "bg-sky-400", "bg-sky-300",
    "bg-violet-400", "bg-violet-300", "bg-orange-400", "bg-orange-300",
    "bg-yellow-400", "bg-yellow-300", "bg-amber-400", "bg-rose-400",
    "bg-cyan-400", "bg-stone-400", "bg-stone-300", "bg-indigo-400",
    "bg-lime-400", "bg-fuchsia-400", "bg-pink-400", "bg-teal-400",
    "bg-blue-400", "bg-neutral-400", "bg-slate-400",
    "text-brand",
    "text-emerald-400", "text-emerald-300", "text-sky-400", "text-sky-300",
    "text-violet-400", "text-violet-300", "text-orange-400", "text-orange-300",
    "text-yellow-400", "text-yellow-300", "text-amber-400", "text-rose-400",
    "text-cyan-400", "text-stone-400", "text-stone-300", "text-indigo-400",
    "text-lime-400", "text-fuchsia-400", "text-pink-400", "text-teal-400",
    "text-blue-400", "text-neutral-400", "text-slate-400",
  ],
  theme: {
    extend: {
      colors: {
        brand: "#c5d100",
        navy: {
          700: "#232a3d",
          800: "#1a1f2e",
          900: "#111520",
        },
      },
    },
  },
  plugins: [],
};
export default config;
