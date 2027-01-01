import React, { useState } from 'react';
import { Download, Share2, X, Check } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'default' | 'sidebar' | 'mobile';
  showInstalledBadge?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'default',
  showInstalledBadge = true,
}) => {
  const { canInstall, isInstalled, isIOS, isNative, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isNative) return null;

  if (isInstalled) {
    if (!showInstalledBadge) return null;
    return (
      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-xs font-medium text-emerald-400">
        <Check className="w-3.5 h-3.5" />
        <span>Installed</span>
      </div>
    );
  }

  if (canInstall) {
    if (variant === 'sidebar') {
      return (
        <button
          type="button"
          onClick={() => void promptInstall()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-gradient-to-r from-violet-600/90 to-indigo-600/90 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-md shadow-violet-950/30 transition-colors cursor-pointer"
          title="Install NovaMusic App"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Install App</span>
        </button>
      );
    }

    if (variant === 'mobile') {
      return (
        <button
          type="button"
          onClick={() => void promptInstall()}
          className="w-full min-h-[48px] flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-[13px] font-semibold shadow-md cursor-pointer"
          title="Install NovaMusic App"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Install NovaMusic App</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => void promptInstall()}
        className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-md shadow-violet-900/30 transition-[transform,opacity] hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
        title="Install NovaMusic App"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'sidebar'
              ? 'w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-neutral-200 transition cursor-pointer'
              : variant === 'mobile'
              ? 'w-full min-h-[48px] flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-white/[0.06] border border-white/10 text-[13px] font-semibold text-neutral-200 cursor-pointer'
              : 'flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-neutral-300 transition cursor-pointer'
          }
        >
          <Share2 className="w-3.5 h-3.5 text-violet-400" />
          <span>Install App</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#141522] border border-white/10 p-6 shadow-2xl relative">
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="absolute top-4 right-4 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-violet-600/20 flex items-center justify-center text-violet-400">
                  <Share2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">Install on iPhone / iPad</h3>
                  <p className="text-xs text-neutral-400">Enjoy NovaMusic in standalone mode</p>
                </div>
              </div>
              <ol className="text-xs text-neutral-300 space-y-3 leading-relaxed border-t border-white/5 pt-3">
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-white/10 text-center font-bold text-white text-[10px] flex items-center justify-center shrink-0">1</span>
                  <span>Tap the <strong>Share button</strong> (square with arrow up) at the bottom of Safari.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-white/10 text-center font-bold text-white text-[10px] flex items-center justify-center shrink-0">2</span>
                  <span>Scroll down and tap <strong>Add to Home Screen</strong>.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-white/10 text-center font-bold text-white text-[10px] flex items-center justify-center shrink-0">3</span>
                  <span>Tap <strong>Add</strong> in the top right to install.</span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-medium text-xs transition cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
