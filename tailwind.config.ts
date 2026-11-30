import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: "#0b0b10",
        card: "#14141b",
        card2: "#1a1a24",
        border: "#262636",
        text: "#f5f5f7",
        muted: "#a1a1b3",
        accent: "#7c5cff",
        accent2: "#a78bfa",
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(124,92,255,.25), 0 12px 40px rgba(124,92,255,.15)",
      },
    },
  },
  plugins: [],
};
export default config;
