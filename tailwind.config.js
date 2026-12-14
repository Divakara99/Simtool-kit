/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        stk: {
          bg: '#f2f2f2',
          bar: '#e8e8e8',
          line: '#d6d6d6',
          text: '#1a1a1a',
          sub: '#666666',
          press: '#e0e0e0',
        },
        chat: {
          bg: '#efeae2',
          out: '#d9fdd3',
          in: '#ffffff',
          tick: '#667781',
          tickblue: '#53bdeb',
          header: '#075e54',
          accent: '#00a884',
          panel: '#008069',
        },
      },
      fontFamily: {
        sans: ['Roboto', 'Segoe UI', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
