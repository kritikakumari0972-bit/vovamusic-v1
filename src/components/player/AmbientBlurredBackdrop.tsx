import React, { useEffect, useRef, useState } from 'react';
import { ArtworkNeonPalette } from '../../utils/artworkPalette';
import { resolveApiUrl } from '../../utils/apiBase';

interface AmbientBlurredBackdropProps {
  artworkUrl?: string;
  palette: ArtworkNeonPalette;
  blurIntensity?: 'off' | 'subtle' | 'rich';
  isPlaying?: boolean;
  reduceAnimations?: boolean;
  variant?: 'player' | 'lyrics';
}

interface ZoneColor {
  r: number;
  g: number;
  b: number;
}

function boostZoneSaturation(r: number, g: number, b: number): ZoneColor {
  const avg = (r + g + b) / 3;
  const boost = 1.38;
  const nr = Math.min(255, Math.max(12, Math.round(avg + (r - avg) * boost)));
  const ng = Math.min(255, Math.max(12, Math.round(avg + (g - avg) * boost)));
  const nb = Math.min(255, Math.max(12, Math.round(avg + (b - avg) * boost)));
  // Clamp extreme white/bright wash so foreground controls retain deep contrast
  const lum = (nr * 0.299 + ng * 0.587 + nb * 0.114) / 255;
  if (lum > 0.72) {
    const scale = 0.68 / lum;
    return {
      r: Math.round(nr * scale),
      g: Math.round(ng * scale),
      b: Math.round(nb * scale),
    };
  }
  return { r: nr, g: ng, b: nb };
}

function sampleRegionAverage(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x0Frac: number,
  y0Frac: number,
  x1Frac: number,
  y1Frac: number
): ZoneColor | null {
  const xStart = Math.max(0, Math.floor(width * x0Frac));
  const xEnd = Math.min(width, Math.ceil(width * x1Frac));
  const yStart = Math.max(0, Math.floor(height * y0Frac));
  const yEnd = Math.min(height, Math.ceil(height * y1Frac));
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  for (let y = yStart; y < yEnd; y++) {
    for (let x = xStart; x < xEnd; x++) {
      const idx = (y * width + x) * 4;
      const a = data[idx + 3];
      if (a < 24) continue;
      rSum += data[idx];
      gSum += data[idx + 1];
      bSum += data[idx + 2];
      count++;
    }
  }
  if (!count) return null;
  return boostZoneSaturation(rSum / count, gSum / count, bSum / count);
}

/**
 * Deeply diffused liquid-bokeh ambient backdrop.
 * NEVER renders raw or recognizable artwork <img> pixels behind controls or lyrics,
 * and avoids full-screen CSS Gaussian blur shaders so desktop/TV/mobile compositors stay 100% flicker-free.
 */
export const AmbientBlurredBackdrop: React.FC<AmbientBlurredBackdropProps> = ({
  artworkUrl,
  palette,
  blurIntensity = 'subtle',
  isPlaying = false,
  reduceAnimations = false,
  variant = 'player',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoneWashReady, setZoneWashReady] = useState(false);

  const isOff = blurIntensity === 'off';
  const isRich = blurIntensity === 'rich';
  const animateMesh = !reduceAnimations && !isOff && (isRich || isPlaying);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Paint instant smooth palette gradient cloud first so transitions never flash black
    const paintFallbackMesh = () => {
      ctx.clearRect(0, 0, w, h);
      const blobs: Array<{ x: number; y: number; r: number; color: string; alpha: number }> = [
        { x: w * 0.2, y: h * 0.24, r: w * 0.72, color: palette.primary, alpha: isRich ? 0.56 : 0.42 },
        { x: w * 0.82, y: h * 0.72, r: w * 0.74, color: palette.secondary, alpha: isRich ? 0.5 : 0.36 },
        { x: w * 0.48, y: h * 0.54, r: w * 0.62, color: palette.tertiary, alpha: isRich ? 0.38 : 0.26 },
      ];
      for (const b of blobs) {
        const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
        g.addColorStop(0, b.color);
        g.addColorStop(0.5, b.color);
        g.addColorStop(1, 'rgba(5, 6, 13, 0)');
        ctx.save();
        ctx.globalAlpha = b.alpha;
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
    };

    paintFallbackMesh();

    if (isOff || !artworkUrl) {
      setZoneWashReady(true);
      return;
    }

    let cancelled = false;
    const src = /^https?:\/\//i.test(artworkUrl)
      ? resolveApiUrl(`/api/artwork/proxy?url=${encodeURIComponent(artworkUrl)}`)
      : artworkUrl;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    img.onload = () => {
      if (cancelled) return;
      try {
        // Sample down to tiny 8x8 offscreen buffer -> only broad chromatic regions survive (zero recognizable shape/text)
        const off = document.createElement('canvas');
        off.width = 8;
        off.height = 8;
        const octx = off.getContext('2d', { willReadFrequently: true });
        if (!octx) return;
        octx.drawImage(img, 0, 0, 8, 8);
        const px = octx.getImageData(0, 0, 8, 8).data;

        const tl = sampleRegionAverage(px, 8, 8, 0, 0, 0.55, 0.55);
        const tr = sampleRegionAverage(px, 8, 8, 0.45, 0, 1, 0.55);
        const bl = sampleRegionAverage(px, 8, 8, 0, 0.45, 0.55, 1);
        const br = sampleRegionAverage(px, 8, 8, 0.45, 0.45, 1, 1);
        const center = sampleRegionAverage(px, 8, 8, 0.25, 0.25, 0.75, 0.75);

        const zones = [
          { x: w * 0.16, y: h * 0.2, rad: w * 0.78, col: tl, a: isRich ? 0.68 : 0.52 },
          { x: w * 0.84, y: h * 0.22, rad: w * 0.72, col: tr, a: isRich ? 0.58 : 0.44 },
          { x: w * 0.22, y: h * 0.82, rad: w * 0.74, col: bl, a: isRich ? 0.6 : 0.45 },
          { x: w * 0.82, y: h * 0.78, rad: w * 0.78, col: br, a: isRich ? 0.66 : 0.5 },
          { x: w * 0.5, y: h * 0.48, rad: w * 0.68, col: center, a: isRich ? 0.46 : 0.34 },
        ];

        ctx.clearRect(0, 0, w, h);
        for (const z of zones) {
          if (!z.col) continue;
          const grad = ctx.createRadialGradient(z.x, z.y, 0, z.x, z.y, z.rad);
          grad.addColorStop(0, `rgba(${z.col.r}, ${z.col.g}, ${z.col.b}, ${z.a})`);
          grad.addColorStop(0.45, `rgba(${z.col.r}, ${z.col.g}, ${z.col.b}, ${(z.a * 0.45).toFixed(3)})`);
          grad.addColorStop(1, `rgba(${z.col.r}, ${z.col.g}, ${z.col.b}, 0)`);
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
        }
        setZoneWashReady(true);
      } catch {
        paintFallbackMesh();
        setZoneWashReady(true);
      }
    };

    img.onerror = () => {
      if (cancelled) return;
      paintFallbackMesh();
      setZoneWashReady(true);
    };

    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [artworkUrl, palette.primary, palette.secondary, palette.tertiary, isOff, isRich]);

  const orbLayerOpacity = isOff ? 'opacity-25' : isRich ? 'opacity-100' : 'opacity-82';
  const canvasOpacity = isOff ? 'opacity-0' : isRich ? 'opacity-90' : 'opacity-72';

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#05060d]"
      aria-hidden="true"
      data-testid="ambient-blurred-backdrop"
    >
      {/* Pure low-frequency color-cloud canvas (zero sharp cover image geometry exposed) */}
      <canvas
        ref={canvasRef}
        width={96}
        height={96}
        className={`absolute inset-0 w-full h-full object-cover scale-110 transition-opacity duration-700 [transform:translateZ(0)] ${
          zoneWashReady ? canvasOpacity : 'opacity-50'
        }`}
      />

      {/* Silky Multi-Orb Gaussian-Falloff Aurora Glows */}
      <div
        className={`absolute -inset-[12%] transition-opacity duration-700 [transform:translateZ(0)] ${orbLayerOpacity} ${
          animateMesh ? 'nm-ambient-drift' : ''
        }`}
        style={{
          background: [
            `radial-gradient(ellipse 62% 54% at 20% 24%, ${palette.glowStrong} 0%, ${palette.primary}38 34%, transparent 70%)`,
            `radial-gradient(ellipse 66% 56% at 80% 76%, ${palette.glowSoft} 0%, ${palette.secondary}34 38%, transparent 72%)`,
            `radial-gradient(ellipse 52% 48% at 54% 44%, ${palette.tertiary}32 0%, transparent 68%)`,
          ].join(', '),
        }}
      />

      {/* Secondary Counter-Glow Highlight for Deep Blurred Liquid Depth */}
      {!isOff && (
        <div
          className="absolute inset-0 opacity-65 transition-opacity duration-700 [transform:translateZ(0)]"
          style={{
            background: `radial-gradient(circle at 76% 18%, ${palette.secondary}2e 0%, transparent 52%), radial-gradient(circle at 24% 84%, ${palette.primary}2b 0%, transparent 54%)`,
          }}
        />
      )}

      {/* Velvet Frost Micro-Vignette & Contrast Scrim (guarantees crisp legibility on bright covers) */}
      <div
        className={
          variant === 'lyrics'
            ? 'absolute inset-0 bg-gradient-to-b from-[#06070f]/62 via-[#06070f]/42 to-[#05060b]/90'
            : 'absolute inset-0 bg-gradient-to-b from-[#05060d]/58 via-[#05060d]/36 to-[#05060d]/90'
        }
      />
      <div
        className="absolute inset-0"
        style={{
          background: 'radial-gradient(ellipse at 50% 44%, transparent 28%, rgba(4, 5, 11, 0.58) 100%)',
        }}
      />
    </div>
  );
};
