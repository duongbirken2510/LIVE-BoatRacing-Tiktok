import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    allowedHosts: ['lvh.me', '.lvh.me', 'localhost', '127.0.0.1'],
    watch: {
      ignored: [
        '**/data/**',
        '**/release/**',
        '**/Release_Windows/**',
        '**/dist/**',
        '**/runtime/**',
        '**/android/**',
        '**/settings.json',
        '**/*.exe',
        '**/*.apk',
        '**/*.bat',
      ],
    },
  },
});
