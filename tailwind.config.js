/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // ZenoxExam's primary scale: keep semantic status colors independent.
        indigo: {
          50: '#eaf0ff', 100: '#d8e6ff', 200: '#bacfff', 300: '#90b3f1',
          400: '#6192e3', 500: '#3772da', 600: '#2459ce', 700: '#1645b1',
          800: '#153c91', 900: '#17346f', 950: '#11254d',
        },
      },
    },
  },
  plugins: [],
};
