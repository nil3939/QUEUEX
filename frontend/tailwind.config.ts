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
        ivory: "#F6F3EC",
        card: "#FFFEFA",
        surface: "#F1EEE6",
        input: "#FAF8F2",
        "warm-border": "#E5DED1",
        "warm-divider": "#EEE8DE",
        charcoal: "#292D2B",
        "muted-ink": "#73766F",
        "subtle-ink": "#96958C",
        teal: {
          DEFAULT: "#147D72",
          hover: "#10685F",
          soft: "#E6F3EF",
          border: "#B9DCD3",
        },
        amberwarm: {
          DEFAULT: "#C98632",
          soft: "#FBF1DF",
          burnt: "#B96D2C",
          "burnt-soft": "#F8EBDD",
        },
        status: {
          success: "#23845B",
          "success-soft": "#E8F4EC",
          warning: "#B77A24",
          "warning-soft": "#FBF1DE",
          critical: "#B94D55",
          "critical-soft": "#F8E9E8",
          info: "#4C7897",
          "info-soft": "#EAF1F6",
        },
      },
      boxShadow: {
        warm: "0 2px 10px rgba(50, 43, 30, 0.05)",
        "warm-md": "0 6px 20px rgba(50, 43, 30, 0.07)",
      },
      borderRadius: {
        card: "14px",
        control: "9px",
      },
    },
  },
  plugins: [],
};

export default config;
