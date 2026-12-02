import { Track, Artist, SearchIntent } from '../../types/music';
import { SearchOrchestrator, ComprehensiveSearchResults, AiDetectionResult } from './searchOrchestrator';

export type { ComprehensiveSearchResults, AiDetectionResult };

export class SearchEngine {
  public static parseIntent(rawQuery: string): SearchIntent {
    return SearchOrchestrator.parseIntent(rawQuery);
  }

  public static async searchComprehensive(
    rawQuery: string,
    signal?: AbortSignal,
    options?: { skipAiDetect?: boolean }
  ): Promise<ComprehensiveSearchResults> {
    return SearchOrchestrator.searchComprehensive(rawQuery, signal, options);
  }

  public static async search(rawQuery: string, signal?: AbortSignal): Promise<{ intent: SearchIntent; tracks: Track[] }> {
    const results = await this.searchComprehensive(rawQuery, signal);
    return {
      intent: results.intent,
      tracks: results.tracks,
    };
  }

  public static async detectWithAi(rawQuery: string, signal?: AbortSignal): Promise<AiDetectionResult | null> {
    return SearchOrchestrator.detectWithAi(rawQuery, signal);
  }

  public static detectAndMergeArtists(
    existingArtists: Artist[],
    tracks: Track[],
    rawQuery: string,
    aiArtistNames: string[] = []
  ): { artists: Artist[]; primaryArtist: Artist | null; isArtistQuery: boolean } {
    return SearchOrchestrator.detectAndMergeArtists(existingArtists, tracks, rawQuery, aiArtistNames);
  }
}
