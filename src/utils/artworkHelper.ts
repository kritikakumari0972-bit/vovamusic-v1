/**
 * Dynamic artwork & portrait helper: guarantees every track, album, and artist
 * renders crisp high-resolution imagery without cross-contamination or UI card mocks.
 */

const EDITORIAL_PALETTES = [
  ['#1e1b4b', '#4338ca', '#06b6d4'],
  ['#3b0764', '#7e22ce', '#ec4899'],
  ['#0f172a', '#0369a1', '#22d3ee'],
  ['#450a0a', '#be123c', '#fb923c'],
  ['#064e3b', '#0f766e', '#38bdf8'],
  ['#311042', '#9333ea', '#6366f1'],
  ['#1c1917', '#b45309', '#f59e0b'],
  ['#172554', '#2563eb', '#a855f7'],
];

const ARTIST_PALETTES = [
  ['#311042', '#7c3aed', '#c084fc'],
  ['#0f172a', '#0284c7', '#38bdf8'],
  ['#3b0764', '#be185d', '#f472b6'],
  ['#064e3b', '#059669', '#34d399'],
  ['#1e1b4b', '#4f46e5', '#818cf8'],
  ['#451a03', '#d97706', '#fbbf24'],
];

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

export function normalizeArtworkUrl(rawUrl?: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  // Reject generic placeholders, cropped UI mock screenshots, and stock URLs
  if (
    trimmed.includes('icon.svg') ||
    trimmed.includes('default-track') ||
    trimmed.includes('now_playing_cover') ||
    trimmed.includes('/assets/ui/') ||
    trimmed.includes('images.unsplash.com')
  ) {
    return '';
  }

  // Allow non-UI local bundled assets if any (e.g. /assets/images/*)
  if (trimmed.startsWith('/assets/')) {
    return trimmed;
  }

  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    return '';
  }

  // Upgrade http -> https and low-res thumbnails -> 500/600px masters
  let normalized = trimmed
    .replace(/^http:\/\//i, 'https://')
    .replace(/\b(?:30x30bb|60x60bb|100x100bb|170x170bb)\b/gi, '600x600bb')
    .replace(/(?:_|\b)(?:50x50|150x150|250x250)(?=\.|_|$)/gi, (m) =>
      m.startsWith('_') ? '_500x500' : '500x500'
    )
    .replace(/150x150/g, '500x500')
    .replace(/50x50/g, '500x500')
    .replace(/250x250/g, '500x500');

  // Avoid fragile unverified maxresdefault YouTube boxes
  if (/^https?:\/\/i\.ytimg\.com\/vi\/[^/]+\/maxresdefault\.jpg/i.test(normalized)) {
    normalized = normalized.replace(/\/maxresdefault\.jpg/i, '/hqdefault.jpg');
  }

  return normalized;
}

export function generateDistinctiveArtworkUrl(title: string, artist = ''): string {
  const hash = hashString(`${title}_${artist}`);
  const [c1, c2, c3] = EDITORIAL_PALETTES[hash % EDITORIAL_PALETTES.length];
  const angle = (hash % 4) * 45;

  const monogram = (title || 'M')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'M';

  const cleanTitle = (title || 'Audio Track').slice(0, 22).replace(/[<>&"']/g, '');
  const cleanArtist = (artist || 'Master').slice(0, 22).replace(/[<>&"']/g, '');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%" gradientTransform="rotate(${angle} .5 .5)">
        <stop offset="0%" stop-color="${c1}" />
        <stop offset="55%" stop-color="${c2}" />
        <stop offset="100%" stop-color="${c3}" />
      </linearGradient>
      <linearGradient id="vignette" x1="0%" y1="100%" x2="0%" y2="0%">
        <stop offset="0%" stop-color="#05060f" stop-opacity="0.88" />
        <stop offset="55%" stop-color="#05060f" stop-opacity="0.18" />
        <stop offset="100%" stop-color="#05060f" stop-opacity="0.25" />
      </linearGradient>
    </defs>
    <rect width="600" height="600" fill="url(#bg)" />
    <circle cx="300" cy="245" r="158" fill="#000000" fill-opacity="0.22" stroke="#ffffff" stroke-opacity="0.14" stroke-width="2" />
    <circle cx="300" cy="245" r="112" fill="none" stroke="#ffffff" stroke-opacity="0.10" stroke-width="1.5" />
    <circle cx="300" cy="245" r="64" fill="#ffffff" fill-opacity="0.12" />
    <circle cx="300" cy="245" r="16" fill="#05060f" fill-opacity="0.7" />
    <rect width="600" height="600" fill="url(#vignette)" />
    <text x="42" y="84" font-family="system-ui, -apple-system, sans-serif" font-size="38" font-weight="800" fill="#ffffff" fill-opacity="0.6" letter-spacing="3">${monogram}</text>
    <text x="42" y="515" font-family="system-ui, -apple-system, sans-serif" font-size="34" font-weight="800" fill="#ffffff" letter-spacing="-0.5">${cleanTitle}</text>
    <text x="42" y="554" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="500" fill="#cbd5e1" fill-opacity="0.9">${cleanArtist}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Generates a dedicated editorial monogram portrait SVG when an artist's verified photo is unavailable.
 * Never displays song titles, album covers, or generic vinyl graphics.
 */
export function generateArtistAvatarUrl(artistName: string): string {
  const cleanName = (artistName || 'Artist').trim();
  const hash = hashString(cleanName.toLowerCase());
  const [c1, c2, c3] = ARTIST_PALETTES[hash % ARTIST_PALETTES.length];
  const words = cleanName
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(' ')
    .filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : (cleanName.slice(0, 2) || 'AR').toUpperCase();

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500" viewBox="0 0 500 500">
    <defs>
      <radialGradient id="g" cx="35%" cy="28%" r="75%">
        <stop offset="0%" stop-color="${c3}" stop-opacity="0.9" />
        <stop offset="48%" stop-color="${c2}" />
        <stop offset="100%" stop-color="${c1}" />
      </radialGradient>
    </defs>
    <rect width="500" height="500" fill="url(#g)" />
    <circle cx="250" cy="250" r="196" fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-width="2" />
    <circle cx="250" cy="250" r="142" fill="#05060f" fill-opacity="0.22" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1.5" />
    <text x="250" y="276" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="136" font-weight="800" fill="#ffffff" fill-opacity="0.95" letter-spacing="4">${initials}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function getArtistAvatarUrl(artistName: string, imageUrl?: string): string {
  const normalized = normalizeArtworkUrl(imageUrl);
  if (normalized) {
    return normalized;
  }
  return generateArtistAvatarUrl(artistName);
}

export function getTrackArtwork(track?: {
  title?: string;
  artist?: string;
  artworkUrl?: string;
  highResArtworkUrl?: string;
}): string {
  if (!track) return generateDistinctiveArtworkUrl('Nova Music', 'Studio');

  const normalized =
    normalizeArtworkUrl(track.highResArtworkUrl) || normalizeArtworkUrl(track.artworkUrl);

  if (normalized) {
    return normalized;
  }

  return generateDistinctiveArtworkUrl(track.title || 'Track', track.artist || 'Artist');
}
