import type { Config } from "tailwindcss";
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: { primary: "#5795BB", secondary: "#003F65", accent: "#3F8FBE" },
    },
  },
  plugins: [],
} satisfies Config;
