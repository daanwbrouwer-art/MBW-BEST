import typography from "@tailwindcss/typography";
import containerQueries from "@tailwindcss/container-queries";
import animate from "tailwindcss-animate";

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["index.html", "src/**/*.{js,ts,jsx,tsx,html,css}"],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        border: "oklch(var(--border))",
        input: "oklch(var(--input))",
        ring: "oklch(var(--ring) / <alpha-value>)",
        background: "oklch(var(--background))",
        foreground: "oklch(var(--foreground))",
        // White in the dark theme, near-black in the bright one.
        ink: "oklch(var(--ink) / <alpha-value>)",
        primary: {
          DEFAULT: "oklch(var(--primary) / <alpha-value>)",
          foreground: "oklch(var(--primary-foreground))",
        },
        // Four-colour deck (src/theme/palettes.ts): primary ♠, energy ♥,
        // prestige ♦, pulse ♣. All four carry dark text on top.
        energy: {
          DEFAULT: "oklch(var(--energy) / <alpha-value>)",
          foreground: "oklch(var(--on-brand))",
        },
        prestige: {
          DEFAULT: "oklch(var(--prestige) / <alpha-value>)",
          foreground: "oklch(var(--on-brand))",
        },
        pulse: {
          DEFAULT: "oklch(var(--pulse) / <alpha-value>)",
          foreground: "oklch(var(--on-brand))",
        },
        // Completed / goal met — fixed across themes (index.css).
        success: {
          DEFAULT: "oklch(var(--success) / <alpha-value>)",
          foreground: "oklch(var(--on-brand))",
        },
        // Fifth accent, outside the suits: "Recommended", unseen dots, etc.
        highlight: {
          DEFAULT: "oklch(var(--highlight) / <alpha-value>)",
          foreground: "oklch(var(--on-brand))",
        },
        secondary: {
          DEFAULT: "oklch(var(--secondary) / <alpha-value>)",
          foreground: "oklch(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "oklch(var(--destructive) / <alpha-value>)",
          foreground: "oklch(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "oklch(var(--muted) / <alpha-value>)",
          foreground: "oklch(var(--muted-foreground) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "oklch(var(--accent) / <alpha-value>)",
          foreground: "oklch(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "oklch(var(--popover))",
          foreground: "oklch(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "oklch(var(--card))",
          foreground: "oklch(var(--card-foreground))",
        },
        chart: {
          1: "oklch(var(--chart-1))",
          2: "oklch(var(--chart-2))",
          3: "oklch(var(--chart-3))",
          4: "oklch(var(--chart-4))",
          5: "oklch(var(--chart-5))",
        },
        sidebar: {
          DEFAULT: "oklch(var(--sidebar))",
          foreground: "oklch(var(--sidebar-foreground))",
          primary: "oklch(var(--sidebar-primary))",
          "primary-foreground": "oklch(var(--sidebar-primary-foreground))",
          accent: "oklch(var(--sidebar-accent))",
          "accent-foreground": "oklch(var(--sidebar-accent-foreground))",
          border: "oklch(var(--sidebar-border))",
          ring: "oklch(var(--sidebar-ring))",
        },
      },
      // Fills keep the vivid brand colour in the bright theme; text, borders
      // and icons use the deep one (index.css).
      backgroundColor: Object.fromEntries(
        ["primary", "energy", "prestige", "pulse", "highlight"].map((role) => [
          role,
          {
            DEFAULT: `oklch(var(--${role}-fill) / <alpha-value>)`,
            foreground: "oklch(var(--on-brand))",
          },
        ]),
      ),
      textColor: {
        ink: "oklch(var(--ink) / calc(<alpha-value> + var(--ink-text)))",
      },
      fontFamily: {
        display: ["var(--font-display)", "serif"],
        body: ["var(--font-body)", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      boxShadow: {
        xs: "0 1px 2px 0 rgba(0,0,0,0.05)",
        sm: "0 2px 4px 0 rgba(0,0,0,0.1)",
        md: "0 4px 8px 0 rgba(0,0,0,0.15)",
        elevated: "0 8px 16px 0 rgba(0,0,0,0.2)",
        card: "0 4px 12px 0 rgba(0,0,0,0.15)",
        glow: "0 0 30px 0 rgba(104, 211, 217, 0.3)",
        joker: "0 0 40px 0 rgba(104, 211, 217, 0.5)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "card-shuffle": {
          "0%": { opacity: "0", transform: "translateX(-20px) rotate(-5deg)" },
          "50%": { opacity: "1" },
          "100%": { opacity: "1", transform: "translateX(0) rotate(0)" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(20px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "joker-reveal": {
          "0%": { opacity: "0", transform: "scale(0.8) rotate(-180deg)" },
          "50%": { transform: "scale(1.05) rotate(10deg)" },
          "100%": { opacity: "1", transform: "scale(1) rotate(0deg)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "card-shuffle": "card-shuffle 0.8s cubic-bezier(0.4, 0, 0.2, 1)",
        "fade-in": "fade-in 0.4s ease-out",
        "slide-up": "slide-up 0.5s cubic-bezier(0.4, 0, 0.2, 1)",
        "joker-reveal": "joker-reveal 0.8s cubic-bezier(0.34, 1.56, 0.64, 1)",
      },
    },
  },
  plugins: [typography, containerQueries, animate],
};
