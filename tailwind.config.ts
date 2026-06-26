import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#18212f",
        mist: "#f4f7fb",
        sea: "#0f766e",
        coral: "#dc5f57",
        amber: "#d97706",
      },
      boxShadow: {
        soft: "0 16px 50px rgba(18, 31, 46, 0.08)",
      },
    },
  },
  plugins: [],
};

export default config;
