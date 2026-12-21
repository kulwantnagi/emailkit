import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        brand: {
          black: "#111111",
          dark: "#0B0B0B",
          offwhite: "#F7F7F2",
          lime: "#8BE600",
          limeHover: "#7cd300",
          limeLight: "#f4fde6",
          50: "#f6fde8",
          100: "#eafbc8",
          200: "#d6f795",
          300: "#b9f05a",
          400: "#9ee628",
          500: "#8BE600",
          600: "#7cd300",
          700: "#518a00",
          800: "#416d06",
          900: "#375b0a",
        },
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
    },
  },
  plugins: [],
};
export default config;
