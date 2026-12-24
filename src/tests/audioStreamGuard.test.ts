import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { isTributeOrImpostorArtist } from '../services/ai/songDetectorGuardrails';

describe('Full-length audio stream resolution guards', () => {
  it('never falsely flags official primary artist credits with commas as impostors', () => {
    const validPrimaryCredits = [
      'Imagine Dragons',
      'Imagine Dragons, Dan Reynolds',
      'Post Malone',
      'Post Malone, Blake Shelton',
      'The Weeknd',
      'Taylor Swift',
      'Dua Lipa',
      'Linkin Park',
      'Atif Aslam, Shreya Ghoshal',
      'Vishal & Shekhar, Atif Aslam',
    ];
    for (const credit of validPrimaryCredits) {
      expect(isTributeOrImpostorArtist(credit, ''), `Expected valid artist: ${credit}`).toBe(false);
    }
  });

  it('still rejects real impostor, tribute, and knockoff artist aliases', () => {
    const impostors = [
      'Imagine Dragons Tribute',
      'Post Malone Zombie',
      'Taylor Swift Band',
      'Sing King',
      'Originally Performed By Imagine Dragons',
      'Tribute to The Weeknd',
    ];
    for (const bad of impostors) {
      expect(isTributeOrImpostorArtist(bad, ''), `Expected impostor: ${bad}`).toBe(true);
    }
  });

  it('keeps space-flattened metadata out of scoreSaavnCandidate impostor checks', () => {
    // Regression guard: passing normalized "imagine dragons mercury acts 1 2" triggers false impostor match
    expect(isTributeOrImpostorArtist('imagine dragons mercury acts 1 2', '')).toBe(true);

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    expect(serverSrc).toContain('isArtistNameStuffedImpostor(candTitleRaw, impostorCheckArtistStr, plays, 0)');
    expect(serverSrc).not.toContain('isArtistNameStuffedImpostor(candTitleRaw, allArtistStr, plays, 0)');
    expect(serverSrc).toContain("'X-Forwarded-For': '49.36.0.1'");
    expect(serverSrc).toContain('/tmp/audio_cache/v12_');
    expect(serverSrc).toContain('expectedDurationSec');
    expect(serverSrc).toContain('skipSaavnForCrossoverOrEdit');
    expect(serverSrc).not.toContain('if (!item.preview) continue;');
    expect(serverSrc).not.toContain('if (!item.previewUrl) continue;');
  });

  it('keeps Indian region headers and multi-artist query fallbacks in apkStandaloneApi', () => {
    const apkSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/apkStandaloneApi.ts'), 'utf8');
    expect(apkSrc).toContain('SAAVN_REGION_HEADERS');
    expect(apkSrc).toContain("'X-Forwarded-For': '49.36.0.1'");
    expect(apkSrc).toContain('querySet.add(`${title} ${part}`)');
  });
});
