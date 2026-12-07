/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // Solo el fondo: bg-white usa el color claro del sistema (--surface en
      // index.css). text-white, border-white, etc. siguen siendo blanco puro.
      backgroundColor: {
        white: 'rgb(var(--surface) / <alpha-value>)',
      },
      fontFamily: {
        serif: ['Marcellus', 'Georgia', 'serif'],
        sans: ['Marcellus', 'Georgia', 'serif'],
      },
      // La gama gray sale de variables CSS para poder cambiar de tono (src/theme/tones.ts).
      colors: {
        gray: {
          50: 'rgb(var(--gray-50) / <alpha-value>)',
          100: 'rgb(var(--gray-100) / <alpha-value>)',
          200: 'rgb(var(--gray-200) / <alpha-value>)',
          300: 'rgb(var(--gray-300) / <alpha-value>)',
          400: 'rgb(var(--gray-400) / <alpha-value>)',
          500: 'rgb(var(--gray-500) / <alpha-value>)',
          600: 'rgb(var(--gray-600) / <alpha-value>)',
          700: 'rgb(var(--gray-700) / <alpha-value>)',
          800: 'rgb(var(--gray-800) / <alpha-value>)',
          900: 'rgb(var(--gray-900) / <alpha-value>)',
          950: 'rgb(var(--gray-950) / <alpha-value>)',
        },
        primary: {
          50: '#fdf2f2',
          100: '#fce4e4',
          200: '#f9cccc',
          300: '#f4a3a3',
          400: '#ec6b6b',
          500: '#df3b3b',
          600: '#cc2222',
          700: '#ab1a1a',
          800: '#8b1818',
          900: '#751a1a',
          950: '#400808',
        },
      },
      animation: {
        'fade-in-up': 'fadeInUp 0.6s ease-out',
        'ken-burns': 'kenBurns 8s ease-in-out infinite',
      },
      keyframes: {
        kenBurns: {
          '0%': { transform: 'scale(1)' },
          '50%': { transform: 'scale(1.08)' },
          '100%': { transform: 'scale(1)' },
        },
      },
    },
  },
  plugins: [],
}
