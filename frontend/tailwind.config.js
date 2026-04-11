/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        glass: '0 8px 32px rgba(0, 0, 0, 0.06)',
        'glass-lg': '0 16px 48px rgba(0, 0, 0, 0.08)',
        'glass-sm': '0 2px 16px rgba(0, 0, 0, 0.04)',
        'glass-inset': 'inset 0 1px 1px rgba(255, 255, 255, 0.6)',
      },
    },
  },
  plugins: [],
}
