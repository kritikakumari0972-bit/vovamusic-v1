const RECENT_SEARCHES_KEY = 'novamusic_recent_searches_v1';
const MAX_RECENT_SEARCHES = 12;

export function loadRecentSearches(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim().slice(0, 140))
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function saveRecentSearch(query: string): string[] {
  const cleaned = String(query || '').trim().slice(0, 140);
  if (cleaned.length < 2) return loadRecentSearches();
  if (/^https?:\/\/\S{90,}$/i.test(cleaned)) return loadRecentSearches();
  const prev = loadRecentSearches();
  const next = [cleaned, ...prev.filter((q) => q.toLowerCase() !== cleaned.toLowerCase())].slice(
    0,
    MAX_RECENT_SEARCHES
  );
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function removeRecentSearch(query: string): string[] {
  const prev = loadRecentSearches();
  const next = prev.filter((q) => q.toLowerCase() !== query.trim().toLowerCase());
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function clearRecentSearches(): string[] {
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {}
  return [];
}
