import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  COLOR_PLATE_EVENT,
  ColorPlate,
  getColorPlateById,
  getStoredColorPlateId,
} from '../services/theme/colorPlates';

let bridgeInitialized = false;

export function syncNativeStatusBar(plate?: ColorPlate): void {
  if (typeof window === 'undefined') return;
  try {
    if (!Capacitor.isNativePlatform()) return;
  } catch {
    return;
  }

  const activePlate = plate || getColorPlateById(getStoredColorPlateId());
  const isLight = activePlate.mode === 'light';
  const bgColor = activePlate.surfaces?.bgBase || '#090a10';

  StatusBar.setStyle({ style: isLight ? Style.Light : Style.Dark }).catch(() => {});
  StatusBar.setBackgroundColor({ color: bgColor }).catch(() => {});
}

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
    syncNativeStatusBar();
  }

  const handlePlateChange = (ev: Event) => {
    const detailPlate = (ev as CustomEvent)?.detail?.plate as ColorPlate | undefined;
    syncNativeStatusBar(detailPlate);
  };
  window.addEventListener(COLOR_PLATE_EVENT, handlePlateChange);

  const backListenerPromise = CapApp.addListener('backButton', ({ canGoBack }) => {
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

  const stateListenerPromise = CapApp.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) {
      window.dispatchEvent(new CustomEvent('novamusic:flush-session'));
    }
  });

  return () => {
    window.removeEventListener(COLOR_PLATE_EVENT, handlePlateChange);
    backListenerPromise.then((handle) => handle.remove()).catch(() => {});
    stateListenerPromise.then((handle) => handle.remove()).catch(() => {});
  };
}
