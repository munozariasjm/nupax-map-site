/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./src/**/*.{astro,html,js,jsx,md,mdx,ts,tsx}'],
  theme: {
    extend: {
      // Theme tokens are CSS variables defined in global.css.
      // Format is space-separated RGB triples so Tailwind's <alpha-value>
      // mechanism keeps working (e.g. bg-bg/80).
      colors: {
        bg: {
          DEFAULT: 'rgb(var(--c-bg) / <alpha-value>)',
          raised: 'rgb(var(--c-bg-raised) / <alpha-value>)',
          inset: 'rgb(var(--c-bg-inset) / <alpha-value>)',
          border: 'rgb(var(--c-bg-border) / <alpha-value>)',
        },
        ink: {
          DEFAULT: 'rgb(var(--c-ink) / <alpha-value>)',
          muted: 'rgb(var(--c-ink-muted) / <alpha-value>)',
          dim: 'rgb(var(--c-ink-dim) / <alpha-value>)',
        },
        // Brand / module accents stay fixed across themes.
        accent: {
          theory: '#60a5fa',
          nuclear: '#fb923c',
          detectors: '#34d399',
          bsm: '#a78bfa',
          applications: '#fbbf24',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        serif: ['"Source Serif 4"', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
