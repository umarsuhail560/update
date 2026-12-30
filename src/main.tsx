import {Capacitor} from '@capacitor/core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register VitePWA Service Worker (works in both production & dev when devOptions.enabled=true)
if (!Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onNeedRefresh() { window.dispatchEvent(new Event('nutriscan-update')); },
    onOfflineReady() {
      console.info('[NutriScan AI] App shell and offline assets are ready for offline use.');
    },
    onRegisterError(err) {
      console.warn('SW registration failed:', err);
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
