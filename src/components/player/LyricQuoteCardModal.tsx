import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { ArtworkNeonPalette } from '../../utils/artworkPalette';
import {
  LyricsFontStyle,
  QuoteCardAspect,
  QuoteCardTheme,
  renderLyricQuoteCardCanvas,
} from '../../utils/lyricsEngine';
import { resolveApiUrl } from '../../utils/apiBase';
import { saveBlobToDevice } from '../../utils/nativeSaveFile';

interface LyricQuoteCardModalProps {
  lines: string[];
  title: string;
  artist: string;
  artworkUrl: string;
  palette: ArtworkNeonPalette;
  initialFontStyle: LyricsFontStyle;
  onClose: () => void;
}

const THEME_OPTIONS: Array<{ id: QuoteCardTheme; label: string; swatchClass: string }> = [
  { id: 'vibrant', label: 'Vibrant', swatchClass: 'bg-gradient-to-br from-white/70 via-white/25 to-black/80' },
  { id: 'noir', label: 'Noir', swatchClass: 'bg-[#0b0c12]' },
  { id: 'paper', label: 'Paper', swatchClass: 'bg-[#efe8dc]' },
];

function loadCorsImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    let settled = false;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(null), 3500);
    if (/^https?:/i.test(url)) {
      img.crossOrigin = 'anonymous';
    }
    img.referrerPolicy = 'no-referrer';
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = url;
  });
}

export const LyricQuoteCardModal: React.FC<LyricQuoteCardModalProps> = ({
  lines,
  title,
  artist,
  artworkUrl,
  palette,
  initialFontStyle,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [theme, setTheme] = useState<QuoteCardTheme>('vibrant');
  const [aspect, setAspect] = useState<QuoteCardAspect>('portrait');
  const [fontStyle, setFontStyle] = useState<LyricsFontStyle>(initialFontStyle);
  const [loadedArt, setLoadedArt] = useState<HTMLImageElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  // Load a CORS-safe copy of the artwork so canvas.toBlob exports cleanly without tainting
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      let img: HTMLImageElement | null = null;
      if (/^https?:/i.test(artworkUrl)) {
        const proxied = resolveApiUrl(`/api/artwork/proxy?url=${encodeURIComponent(artworkUrl)}`);
        img = await loadCorsImage(proxied);
      } else if (artworkUrl.startsWith('data:image/') || artworkUrl.startsWith('blob:') || artworkUrl.startsWith('/')) {
        img = await loadCorsImage(artworkUrl);
      }
      if (!cancelled) setLoadedArt(img);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [artworkUrl]);

  // Render poster preview and repaint once display webfonts finish loading
  useEffect(() => {
    const draw = () => {
      if (!canvasRef.current) return;
      renderLyricQuoteCardCanvas(canvasRef.current, {
        lines,
        title,
        artist,
        artworkImage: loadedArt,
        palette,
        theme,
        aspect,
        fontStyle,
      });
    };
    draw();
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) draw();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [lines, title, artist, loadedArt, palette, theme, aspect, fontStyle]);

  const handleSaveImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas || saving) return;
    setSaving(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) => {
        try {
          canvas.toBlob((b) => resolve(b), 'image/png', 0.98);
        } catch {
          resolve(null);
        }
      });
      if (blob) {
        const safeTitle = (title || 'lyric-card').replace(/[/\\?%*:|"<>]/g, '_').trim();
        await saveBlobToDevice(blob, `${safeTitle} - quote.png`, 'image/png');
        setSaved(true);
        window.setTimeout(() => setSaved(false), 2200);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCopyQuote = async () => {
    const quote = `“${lines.join('\n')}”\n— ${title}${artist ? `, ${artist}` : ''}`;
    try {
      await navigator.clipboard.writeText(quote);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Share lyric card"
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/78 backdrop-blur-md p-4 sm:p-6 full-player-reveal"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-3xl bg-[#0c0c0f]/92 backdrop-blur-2xl border border-white/[0.14] shadow-2xl p-5 sm:p-6 flex flex-col gap-5 max-h-[92dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-bold text-white tracking-tight">Lyric card</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lyric card"
            className="w-10 h-10 rounded-xl nm-btn-ghost flex items-center justify-center text-white/75 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_220px] gap-6 items-center">
          {/* Live Poster Preview */}
          <div className="flex items-center justify-center">
            <canvas
              ref={canvasRef}
              aria-label={`Lyric quote card for ${title}`}
              className={`rounded-2xl shadow-2xl border border-white/12 bg-black ${
                aspect === 'portrait'
                  ? 'w-full max-w-[300px] sm:max-w-[320px] aspect-[4/5]'
                  : 'w-full max-w-[320px] sm:max-w-[350px] aspect-square'
              }`}
            />
          </div>

          {/* Card Controls */}
          <div className="flex flex-col gap-5">
            <div className="space-y-2">
              <p className="text-xs font-medium text-white/60">Finish</p>
              <div className="grid grid-cols-3 gap-1.5">
                {THEME_OPTIONS.map((opt) => {
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTheme(opt.id)}
                      className={`flex flex-col items-center gap-1.5 py-2 px-1.5 rounded-xl border text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-white/14 border-white/55 text-white'
                          : 'bg-white/[0.04] border-white/10 text-white/65 hover:text-white hover:bg-white/[0.08]'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full border border-white/25 ${opt.swatchClass}`}
                        style={
                          opt.id === 'vibrant'
                            ? { background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }
                            : undefined
                        }
                      />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-white/60">Format</p>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10">
                {([
                  ['portrait', '4:5'],
                  ['square', '1:1'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAspect(id)}
                    className={`h-9 rounded-lg text-xs font-semibold tabular-nums transition cursor-pointer whitespace-nowrap ${
                      aspect === id ? 'bg-white text-black shadow-sm' : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-white/60">Typeface</p>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10">
                {([
                  ['sans', 'Sans'],
                  ['serif', 'Editorial'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFontStyle(id)}
                    className={`h-9 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                      fontStyle === id ? 'bg-white text-black shadow-sm' : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={handleSaveImage}
                disabled={saving}
                className="nm-btn-cta w-full h-11 rounded-xl text-black text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                {saved ? <Check className="w-4 h-4 text-emerald-700" /> : <Download className="w-4 h-4" />}
                <span>{saved ? 'Saved' : saving ? 'Saving…' : 'Save image'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyQuote}
                className="nm-btn-glass w-full h-11 rounded-xl border border-white/14 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied' : 'Copy quote'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
