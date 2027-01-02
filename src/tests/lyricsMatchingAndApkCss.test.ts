import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  sanitizeSyncedLrc,
  selectBestLyricsCandidate,
  type RawLyricsCandidate,
} from '../utils/lyricsMatcher';

const ROOT = process.cwd();

describe('Strict lyrics matching & enhanced LRC preservation', () => {
  it('preserves enhanced word timestamps <mm:ss.xx> while stripping metadata tags & watermarks', () => {
    const raw = [
      '[ti:Kesariya]',
      '[ar:Arijit Singh]',
      '[00:12.10]<00:12.10> Mujhko <00:12.55> itna <00:13.02> bataaye <00:13.60> koyi',
      '[00:14.00]Lyrics powered by www.azlyrics.com',
      '[00:15.20]<00:15.20> Kaise <00:15.70> tujhse <00:16.15> dil <00:16.45> na <00:16.80> lagaaye <00:17.40> koyi',
    ].join('\n');

    const cleaned = sanitizeSyncedLrc(raw, true);
    expect(cleaned).not.toContain('[ti:');
    expect(cleaned).not.toContain('azlyrics');
    expect(cleaned).toContain('<00:12.10>');
    expect(cleaned).toContain('<00:16.80>');

    const stripped = sanitizeSyncedLrc(raw, false);
    expect(stripped).not.toContain('<00:12.10>');
    expect(stripped).toContain('[00:12.10]');
  });

  it('matches multi-artist tracks like "Pritam, Arijit Singh" against single-artist LRCLIB records', () => {
    const candidates: RawLyricsCandidate[] = [
      {
        trackName: 'Kesariya (Slowed + Reverb)',
        artistName: 'Lofi Creator',
        duration: 310,
        syncedLyrics: '[00:10.00]Slowed line one\n[00:15.00]Slowed line two',
      },
      {
        trackName: 'Kesariya',
        artistName: 'Arijit Singh',
        duration: 268,
        syncedLyrics: '[00:18.00]Mujhko itna bataaye koyi\n[00:22.50]Kaise tujhse dil na lagaaye koyi',
      },
    ];

    const result = selectBestLyricsCandidate(candidates, 'Kesariya', 'Pritam, Arijit Singh', 268);
    expect(result.best).not.toBeNull();
    expect(result.best?.candidate.artistName).toBe('Arijit Singh');
    expect(result.best?.candidate.trackName).toBe('Kesariya');
  });

  it('enforces sequel number parity (80 Lakh vs 80 Lakh 2) and rejects unrequested remix/karaoke/cover variants', () => {
    const sequelCandidates: RawLyricsCandidate[] = [
      {
        trackName: '80 Lakh',
        artistName: 'D Naveen',
        duration: 185,
        syncedLyrics: '[00:05.00]First part line\n[00:10.00]Second line',
      },
      {
        trackName: '80 Lakh 2',
        artistName: 'D Naveen, Shiva Choudhary',
        duration: 196,
        syncedLyrics: '[00:05.00]Sequel part line\n[00:10.00]Sequel line two',
      },
    ];

    const sequelMatch = selectBestLyricsCandidate(
      sequelCandidates,
      '80 Lakh 2',
      'D Naveen, Kala Dighal',
      196
    );
    expect(sequelMatch.best?.candidate.trackName).toBe('80 Lakh 2');

    const pollutedVariantOnly: RawLyricsCandidate[] = [
      {
        trackName: 'Tum Hi Ho (Karaoke Version)',
        artistName: 'Karaoke Band',
        duration: 262,
        syncedLyrics: '[00:10.00]Hum tere bin\n[00:15.00]Ab reh nahi sakte',
      },
      {
        trackName: 'Tum Hi Ho - DJ Remix',
        artistName: 'DJ Mix',
        duration: 250,
        syncedLyrics: '[00:10.00]Remix beat\n[00:15.00]Tum hi ho',
      },
    ];

    const strictReject = selectBestLyricsCandidate(
      pollutedVariantOnly,
      'Tum Hi Ho',
      'Arijit Singh, Mithoon',
      262
    );
    expect(strictReject.best).toBeNull();
  });

  it('rejects candidates with large duration mismatch (>40s) or unrelated track titles', () => {
    const wrongMatches: RawLyricsCandidate[] = [
      {
        trackName: 'Totally Different Song',
        artistName: 'Arijit Singh',
        duration: 240,
        syncedLyrics: '[00:10.00]Wrong song line 1\n[00:15.00]Wrong song line 2',
      },
      {
        trackName: 'Apna Bana Le',
        artistName: 'Someone Else',
        duration: 420,
        syncedLyrics: '[00:10.00]Too long mashup\n[00:15.00]Line two',
      },
    ];

    const res = selectBestLyricsCandidate(
      wrongMatches,
      'Apna Bana Le',
      'Sachin-Jigar, Arijit Singh',
      261
    );
    expect(res.best).toBeNull();
  });
});

describe('Phone APK CSS blink & WebView glitch guards', () => {
  it('avoids color-mix() inside .lyrics-word-sweep and avoids permanent will-change in .nm-view-enter', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    const sweepBlock = css.slice(
      css.indexOf('.lyrics-word-sweep'),
      css.indexOf('.lyrics-word-sweep') + 600
    );
    expect(sweepBlock).not.toContain('color-mix(');
    expect(sweepBlock).toContain('rgba(var(--nm-ly-rgb');
    expect(css).toContain('rgba(var(--nm-accent-primary-rgb');

    const viewEnterBlock = css.slice(
      css.indexOf('.nm-view-enter {'),
      css.indexOf('.nm-view-enter {') + 300
    );
    expect(viewEnterBlock).not.toContain('will-change');

    expect(css).toContain('@media (hover: hover) and (pointer: fine)');
    expect(css).toContain('@media (hover: none), (pointer: coarse)');
    expect(css).toContain('html.nm-keyboard-open .nm-mobile-nav-bar');
  });

  it('configures Android WebView & theme dark background without ForceDark inversions', () => {
    const stylesXml = fs.readFileSync(
      path.join(ROOT, 'android/app/src/main/res/values/styles.xml'),
      'utf8'
    );
    const mainActivity = fs.readFileSync(
      path.join(ROOT, 'android/app/src/main/java/com/novamusic/app/MainActivity.java'),
      'utf8'
    );
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const miniPlayer = fs.readFileSync(
      path.join(ROOT, 'src/components/player/MiniPlayer.tsx'),
      'utf8'
    );

    expect(stylesXml).toContain('#070412');
    expect(mainActivity).toContain('setAlgorithmicDarkeningAllowed(false)');
    expect(mainActivity).toContain('FORCE_DARK_OFF');
    expect(mainActivity).toContain('#070412');
    expect(indexHtml).toContain('<meta name="color-scheme" content="dark"');
    expect(miniPlayer).toContain('nm-mini-player-dock');
    expect(miniPlayer).toContain('hasEntered');
  });

  it('keeps lyrics word-covering sweep refs, 56 lyric presets, and modal animations un-paused', () => {
    const lyricsModal = fs.readFileSync(
      path.join(ROOT, 'src/components/player/LyricsModal.tsx'),
      'utf8'
    );
    const appTsx = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');

    expect(lyricsModal).not.toContain('wordSpanRefs.current = []');
    expect(lyricsModal).toContain("el.style.setProperty('--ly-p'");
    expect(appTsx.indexOf('nm-app-occluded')).toBeLessThan(appTsx.indexOf('<LyricsModal'));
    expect(css).not.toContain('[class*="lyric-anim-"]');
    expect(css).not.toMatch(/@media\s*\(hover:\s*none\)[\s\S]*?\.nm-banner-neon-border-active::before/);
  });
});
