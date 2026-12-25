import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeCommonMusicTypos } from '../services/ai/junkMusicFilter';
import { artistsShareVerifiedPerson } from '../services/ai/songDetectorGuardrails';

describe('Playback stability, artist guardrails, and fake banner elimination', () => {
  it('normalizes common artist typos such as "iran Khan" -> "imran khan"', () => {
    const normalized = normalizeCommonMusicTypos('Bewafa by iran Khan');
    expect(normalized.toLowerCase()).toContain('imran khan');
    expect(normalizeCommonMusicTypos('iran khan amplifier').toLowerCase()).toContain('imran khan');
  });

  it('prevents common single-name collisions like "Imran, Kiddie Beats" from matching "Imran Khan"', () => {
    expect(artistsShareVerifiedPerson('Imran, Kiddie Beats', 'Imran Khan').matched).toBe(false);
    expect(artistsShareVerifiedPerson('Imran Khan', 'Imran, Kiddie Beats').matched).toBe(false);
    expect(artistsShareVerifiedPerson('A.R. Rahman', 'Rahman').matched).toBe(true);
    expect(artistsShareVerifiedPerson('Imran Khan', 'Imran Khan, Bohemia').matched).toBe(true);
  });

  it('uses single-flight seekable audio materialization, parallel Saavn lookup, and server artwork resolve', () => {
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    expect(serverSrc).toContain('audioMaterializeInFlight');
    expect(serverSrc).toContain("'/api/artwork/resolve'");
    expect(serverSrc).toContain('Promise.all(');
  });

  it('does not generate fake SVG banners in UI components, adapters, or resilient artwork hooks', () => {
    const checkedPaths = [
      'src/services/api/openMusicAdapter.ts',
      'src/hooks/useResilientArtwork.ts',
      'src/components/common/TrackArtworkImage.tsx',
      'src/components/views/PlaylistsView.tsx',
      'src/components/views/PlaylistDetailView.tsx',
      'src/components/layout/Sidebar.tsx',
      'src/components/views/VideosView.tsx',
    ];
    for (const rel of checkedPaths) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      expect(src, `${rel} should not call generateDistinctiveArtworkUrl`).not.toContain(
        'generateDistinctiveArtworkUrl('
      );
    }
  });
});
