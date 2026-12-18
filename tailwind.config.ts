import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#f0fdf6",
          100: "#dcfce9",
          200: "#bbf7d4",
          300: "#86efb3",
          400: "#4ade8a",
          500: "#22c567",
          600: "#15994d",
          700: "#147940",
          800: "#156036",
          900: "#134f2e",
          950: "#052c17",
        },
      },
    },
  },
  plugins: [],
};

export default config;
