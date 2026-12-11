import { Playlist, SmartPlaylistRule, Track } from '../../types/music';

export interface SmartPlaylistEvalContext {
  favoriteIds: Set<string>;
  playCounts: Map<string, number>;
}

export interface SmartPlaylistTemplate {
  id: string;
  title: string;
  description: string;
  match: 'all' | 'any';
  rules: SmartPlaylistRule[];
  limit: number;
}

export const SMART_PLAYLIST_TEMPLATES: SmartPlaylistTemplate[] = [
  {
    id: 'tpl-favorites',
    title: 'Hearted Highlights',
    description: 'All your favorite songs automatically synced',
    match: 'all',
    rules: [{ id: 'r1', field: 'favorite', operator: 'isTrue', value: 'true' }],
    limit: 60,
  },
  {
    id: 'tpl-most-played',
    title: 'Heavy Rotation',
    description: 'Tracks you have played 2 or more times',
    match: 'all',
    rules: [{ id: 'r1', field: 'playCount', operator: 'gt', value: '1' }],
    limit: 50,
  },
  {
    id: 'tpl-long-cuts',
    title: 'Deep Cuts (> 4 min)',
    description: 'Extended songs longer than 240 seconds',
    match: 'all',
    rules: [{ id: 'r1', field: 'durationSeconds', operator: 'gt', value: '240' }],
    limit: 50,
  },
  {
    id: 'tpl-unplayed',
    title: 'Unplayed Gems',
    description: 'Saved or imported tracks with 0 plays so far',
    match: 'all',
    rules: [{ id: 'r1', field: 'playCount', operator: 'lt', value: '1' }],
    limit: 50,
  },
];

function extractTrackYear(track: Track): number {
  const m = String(track.releaseDate || '').match(/\b(19|20)\d{2}\b/);
  return m ? Number(m[0]) : 0;
}

function getFieldValue(track: Track, field: SmartPlaylistRule['field'], ctx: SmartPlaylistEvalContext): string | number | boolean {
  switch (field) {
    case 'title':
      return track.title || '';
    case 'artist':
      return track.artist || '';
    case 'album':
      return track.album || '';
    case 'genre':
      return track.genre || '';
    case 'year':
      return extractTrackYear(track);
    case 'bpm':
      return track.bpm || 0;
    case 'durationSeconds':
      return track.durationSeconds || 0;
    case 'playCount':
      return ctx.playCounts.get(track.id) ?? track.playCount ?? 0;
    case 'favorite':
      return ctx.favoriteIds.has(track.id);
    case 'format':
      return track.audioSpecs?.format || track.availableSources?.[0]?.format || '';
    case 'rating':
      return track.rating || 0;
    default:
      return '';
  }
}

export function matchesSmartRule(
  track: Track,
  rule: SmartPlaylistRule,
  ctx: SmartPlaylistEvalContext
): boolean {
  const raw = getFieldValue(track, rule.field, ctx);
  const needle = String(rule.value || '').trim().toLowerCase();

  if (rule.operator === 'isTrue') return Boolean(raw);
  if (rule.operator === 'isFalse') return !raw;

  if (typeof raw === 'number') {
    const targetNum = Number(rule.value);
    if (!Number.isFinite(targetNum)) return false;
    if (rule.operator === 'gt') return raw > targetNum;
    if (rule.operator === 'lt') return raw < targetNum;
    if (rule.operator === 'equals') return raw === targetNum;
    return String(raw).includes(needle);
  }

  const hay = String(raw).toLowerCase();
  if (!needle) return true;
  if (rule.operator === 'equals') return hay === needle;
  if (rule.operator === 'startsWith') return hay.startsWith(needle);
  if (rule.operator === 'gt') return hay.length > Number(needle || 0);
  if (rule.operator === 'lt') return hay.length < Number(needle || 0);
  return hay.includes(needle);
}

export function evaluateSmartPlaylist(
  playlist: Playlist,
  libraryPool: Track[],
  ctx: SmartPlaylistEvalContext
): Track[] {
  const rules = playlist.smartRules || [];
  if (!playlist.isSmart || rules.length === 0) return [];

  const mode = playlist.smartMatch || 'all';
  const matched: Track[] = [];
  const seen = new Set<string>();

  for (const track of libraryPool) {
    if (!track || seen.has(track.id)) continue;
    const passes =
      mode === 'all'
        ? rules.every((r) => matchesSmartRule(track, r, ctx))
        : rules.some((r) => matchesSmartRule(track, r, ctx));
    if (passes) {
      seen.add(track.id);
      matched.push(track);
    }
  }

  const cap = playlist.smartLimit && playlist.smartLimit > 0 ? playlist.smartLimit : 100;
  return matched.slice(0, cap);
}
