import type { Config } from 'tailwindcss';

const config: Config = {
  corePlugins: {
    preflight: false,
  },
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        carbon: {
          bg: '#0D0F0E',
          surface: '#171A18',
          elevated: '#1F2421',
          border: '#2A302C',
          muted: '#8C9690',
        },
        mint: {
          DEFAULT: '#34D399',
          dim: '#10B981',
          glow: 'rgba(52, 211, 153, 0.14)',
        },
        amber: {
          warn: '#F59E0B',
        },
        crimson: {
          alert: '#EF4444',
        },
        signal: {
          darkBg: '#0B0C10',
          darkSurface: '#15171F',
          cyan: '#21E0DC',
          pink: '#F0245C',
          lightBg: '#FFFFFF',
          lightSurface: '#F5F6F8',
          ink: '#14161C',
          muted: '#5B6270',
          hairline: '#E1E4EA',
          teal: '#0E8A86',
          crimson: '#C71048',
        },
      },
      fontFamily: {
        sans: ['Carlito', 'Calibri', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
