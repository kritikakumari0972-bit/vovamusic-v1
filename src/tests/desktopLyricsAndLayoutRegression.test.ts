import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Desktop Smart Board performance, lyrics visibility & layout regression guards', () => {
  const rootDir = process.cwd();

  it('removes RightSidebar completely from App.tsx and deletes RightSidebar.tsx', () => {
    const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.tsx'), 'utf8');
    expect(appSrc).not.toContain('RightSidebar');
    expect(fs.existsSync(path.join(rootDir, 'src/components/layout/RightSidebar.tsx'))).toBe(false);
  });

  it('gives LyricsModal Flow grid an explicit bounded row height so scrollRef never collapses to 0px', () => {
    const lyricsSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/player/LyricsModal.tsx'),
      'utf8'
    );
    expect(lyricsSrc).toContain('grid-rows-[minmax(0,1fr)]');
    expect(lyricsSrc).toContain('<section className="relative h-full min-h-0 min-w-0 overflow-hidden">');
    expect(lyricsSrc).toContain('LyricsService.getMemoryCached(meta.id)');
    expect(lyricsSrc).not.toContain("transform: 'scale(0.84) translateZ(0)'");
  });

  it('keeps CSS compositor bloat and mask-image clipping out of src/index.css', () => {
    const css = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');
    expect(css).not.toContain('MODAL_LYRICS_DESKTOP_ANTIFLICKER');
    expect(css).not.toMatch(/\.lyrics-scroll-mask\s*\{[^}]*mask-image/i);
    const layerBaseBlock = css.match(/@layer base\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(layerBaseBlock.length).toBeGreaterThan(0);
    expect(layerBaseBlock).not.toContain('translateZ(0)');
  });

  it('pauses FullPlayerModal background effects when occluded by LyricsModal and ignores mouse drag swipes', () => {
    const fpSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/player/FullPlayerModal.tsx'),
      'utf8'
    );
    expect(fpSrc).toContain('isOccluded');
    expect(fpSrc).toContain("if (e.pointerType === 'mouse' || isOccluded) return;");
    expect(fpSrc).toContain('paused={isOccluded}');
  });
});
