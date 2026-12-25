import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "sans-serif"],
      },
      colors: {
        sidebar: {
          DEFAULT: "#0f172a",
          foreground: "#ffffff",
        },
        sales: {
          DEFAULT: "#6366f1",
          light: "#eef2ff",
        },
        kitchen: {
          DEFAULT: "#f97316",
          light: "#fff7ed",
        },
        inventory: {
          DEFAULT: "#f59e0b",
          light: "#fffbeb",
        },
        success: {
          DEFAULT: "#22c55e",
          light: "#f0fdf4",
        },
        alert: {
          DEFAULT: "#ef4444",
          light: "#fef2f2",
        },
        pending: {
          DEFAULT: "#eab308",
          light: "#fefce8",
        },
      },
    },
  },
  plugins: [],
};

export default config;
