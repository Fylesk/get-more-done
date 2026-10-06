/** @type {import('tailwindcss').Config} */
const tokens = require('./design/tokens.json')

module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        ink: tokens.colors.ink,
        paper: tokens.colors.paper,
        signal: tokens.colors.signal,
        surface: tokens.colors.surface,
      },
      fontFamily: {
        sans: [`"${tokens.fonts.sans}"`, '"Segoe UI"', 'Inter', 'sans-serif'],
        mono: [`"${tokens.fonts.mono}"`, '"Cascadia Mono"', '"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        lg: `${tokens.radii.lg}px`,
        md: `${tokens.radii.md}px`,
        sm: `${tokens.radii.sm}px`,
      },
    },
  },
  plugins: [],
}
