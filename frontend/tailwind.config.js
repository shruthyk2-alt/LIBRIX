/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        navy: {
          50: '#EAF2FF',
          100: '#D6E6FF',
          200: '#B0CFFF',
          600: '#1D3E73',
          700: '#16325E',
          800: '#132C54',
          900: '#10264A',
          950: '#0A1933',
        },
        royal: {
          50: '#EAF2FF',
          100: '#D4E6FF',
          200: '#A9CCFF',
          500: '#4C88DF',
          600: '#3978D5',
          700: '#2B64BA',
          800: '#1F4E96',
        },
        surface: '#F6F8FC',
        ink: '#202B3C',
        brand: {
          navy: '#10264A',
          royal: '#3978D5',
          light: '#EAF2FF',
          bg: '#F6F8FC',
          text: '#202B3C',
          success: '#238653',
          warning: '#D99A32',
          danger: '#D9534F',
        },
      },
      boxShadow: {
        soft: '0 1px 3px rgba(16, 38, 74, 0.05), 0 4px 16px rgba(16, 38, 74, 0.04)',
        card: '0 2px 6px rgba(16, 38, 74, 0.06), 0 8px 24px rgba(16, 38, 74, 0.05)',
      },
    },
  },
  plugins: [],
};
