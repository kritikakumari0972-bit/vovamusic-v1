import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';

let bridgeInitialized = false;

export function initCapacitorNativeBridge(onAndroidBack: () => boolean): () => void {
  if (typeof window === 'undefined') return () => {};

  let isNative = false;
  try {
    isNative = Capacitor.isNativePlatform();
  } catch {
    isNative = false;
  }

  if (!isNative) return () => {};

  if (!bridgeInitialized) {
    bridgeInitialized = true;
    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    StatusBar.setBackgroundColor({ color: '#090a10' }).catch(() => {});
  }

  const listenerPromise = CapApp.addListener('backButton', ({ canGoBack }) => {
    const handled = onAndroidBack();
    if (handled) return;
    if (canGoBack) {
      window.history.back();
    } else {
      CapApp.minimizeApp().catch(() => {
        CapApp.exitApp().catch(() => {});
      });
    }
  });

  return () => {
    listenerPromise.then((handle) => handle.remove()).catch(() => {});
  };
}
