import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        // ▼追加：Firebaseの認証システム通信をPWAの横取り（キャッシュ）から除外する
        navigateFallbackDenylist: [/^\/__/]
      }
    })
  ]
});