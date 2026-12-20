import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { initColorPlate } from './services/theme/colorPlates';
import { installNativeApiBridge, isNativeMobileRuntime } from './utils/apiBase';

if (typeof window !== 'undefined') {
  installNativeApiBridge();
  initColorPlate();

  // Recover seamlessly once if a lazy-loaded chunk hash changed after a deployment
  window.addEventListener('vite:preloadError', (event) => {
    try {
      const key = 'novamusic_preload_retried';
      if (window.sessionStorage?.getItem(key) === '1') return;
      window.sessionStorage?.setItem(key, '1');
      event.preventDefault();
      window.location.reload();
    } catch {}
  });

  try {
    const isNative = isNativeMobileRuntime();
    if (import.meta.env.PROD && !isNative) {
      registerSW({
        immediate: true,
        onRegisteredSW() {
          try {
            window.sessionStorage?.removeItem('novamusic_preload_retried');
          } catch {}
        },
        onRegisterError() {
          // Silently ignore SW registration errors in restricted browsers/iframes
        },
      });
    } else if ('serviceWorker' in navigator) {
      // Keep native Capacitor APK (local bundled assets) and dev mode free of SW interception
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          regs.forEach((reg) => {
            reg.unregister().catch(() => {});
          });
        })
        .catch(() => {});
    }
  } catch {}
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error('App render boundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[var(--nm-bg-base)] text-[var(--nm-text-primary)] flex items-center justify-center p-6 font-['Plus_Jakarta_Sans']">
          <div className="max-w-md w-full rounded-2xl bg-[var(--nm-surface-modal)] border border-[var(--nm-border-strong)] p-6 text-center space-y-4 shadow-2xl">
            <h2 className="text-lg font-bold text-white">Something went wrong</h2>
            <p className="text-xs text-neutral-400 leading-relaxed">
              An unexpected display issue interrupted playback. Reloading restores your library and queue cleanly.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="nm-keep-white px-5 py-2.5 rounded-xl bg-violet-500 hover:bg-violet-400 text-white text-xs font-bold transition cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
