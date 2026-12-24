import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('LoadingScreen & PWA boot reliability', () => {
  const rootDir = process.cwd();

  it('locks skipSplash once on mount and keeps hideTimer cleanup unmount-only so re-renders never freeze the splash screen', () => {
    const src = fs.readFileSync(
      path.join(rootDir, 'src/components/layout/LoadingScreen.tsx'),
      'utf8'
    );

    // Must be initialized once via useState, never recomputed inline every render
    expect(src).toContain('const [skipSplash] = useState<boolean>(() =>');
    // onComplete must be read through a ref so parent re-renders cannot cancel timers
    expect(src).toContain('const onCompleteRef = useRef(onComplete);');
    // Safety timer fallback must remain present for throttled WebViews
    expect(src).toContain('const safetyTimer = setTimeout(dismiss,');
    // Main boot effect must NOT clear hideTimerRef on re-render cleanup
    const mainEffectMatch = src.match(/const safetyTimer = setTimeout[\s\S]*?\}, \[[^\]]+\]\);/);
    expect(mainEffectMatch).not.toBeNull();
    expect(mainEffectMatch![0]).not.toContain('clearTimeout(hideTimerRef.current)');
    // Boot duration stays fast (<1200ms default)
    expect(src).toMatch(/minDurationMs\s*=\s*(?:[4-9]\d{2}|10\d{2}|11\d{2})\b/);
  });

  it('avoids forced client.navigate reload loops in public/sw.js and configures Workbox precaching cleanly in vite.config.ts', () => {
    const fallbackSw = fs.readFileSync(path.join(rootDir, 'public/sw.js'), 'utf8');
    expect(fallbackSw).not.toContain('client.navigate');

    const viteCfg = fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf8');
    expect(viteCfg).toContain('VitePWA(');
    expect(viteCfg).toContain('injectRegister: false');
    expect(viteCfg).toContain("handler: 'NetworkOnly'");
    expect(viteCfg).toContain('cleanupOutdatedCaches: true');

    const mainTsx = fs.readFileSync(path.join(rootDir, 'src/main.tsx'), 'utf8');
    expect(mainTsx).toContain('registerSW(');
    expect(mainTsx).toContain('isNativeMobileRuntime()');
    expect(mainTsx).toContain('vite:preloadError');
    expect(mainTsx).not.toContain('caches.delete');
  });

  it('lazy-loads FullPlayerModal and eliminates flickering animated conic-gradient mask border', () => {
    const appTsx = fs.readFileSync(path.join(rootDir, 'src/App.tsx'), 'utf8');
    expect(appTsx).toMatch(/const FullPlayerModal = lazy\(/);
    expect(appTsx).toContain('useAnimatedPresence(showFullPlayer');
    expect(appTsx).toContain('{fullPlayerPresence.mounted && (');

    const css = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');
    expect(css).not.toContain('@property --nm-neon-angle');
    expect(css).not.toContain('songBannerNeonOrbit');

    const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
    expect(html).toContain('background-color: #090a10');
    expect(html).toContain('media="print"');
  });
});
