/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx}'],
  theme: {
    extend: {
      // Color de marca de la tienda (variables CSS que pone themeVars).
      colors: {
        brand: {
          DEFAULT: 'var(--brand)',
          strong: 'var(--brand-strong)',
          light: 'var(--brand-light)',
          ink: 'var(--brand-ink)',
          tint: 'var(--brand-tint)',
          text: 'var(--brand-text)',
        },
      },
    },
  },
  plugins: [],
}
