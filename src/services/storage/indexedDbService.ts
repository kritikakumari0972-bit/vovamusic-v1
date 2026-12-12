import { Track, Playlist, DownloadedItem, LyricsData } from '../../types/music';

const DB_NAME = 'NovaMusicDB';
const DB_VERSION = 2;

export interface LocalTrackRecord {
  id: string;
  track: Track;
  blob: Blob;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  addedAt: number;
  folderName: string;
  sha256?: string;
}

export interface AnalyticsListenEvent {
  id: string;
  trackId: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  timestamp: number;
  listenedSeconds: number;
  durationSeconds: number;
  completed: boolean;
  source?: string;
}

class IndexedDbService {
  private db: IDBDatabase | null = null;
  private isFallback = false;
  private initPromise: Promise<boolean> | null = null;

  // In-memory / localStorage fallback stores for sandboxed iframe environments
  private fallbackDownloads = new Map<string, DownloadedItem>();
  private fallbackPlaylists = new Map<string, Playlist>();
  private fallbackFavorites = new Map<string, Track>();
  private fallbackHistory: { id: string; track: Track; timestamp: number }[] = [];
  private fallbackLyrics = new Map<string, LyricsData>();
  private fallbackLocalTracks = new Map<string, LocalTrackRecord>();
  private fallbackAnalyticsEvents: AnalyticsListenEvent[] = [];
  private trackMetadataOverrides = new Map<string, Partial<Track>>();

  constructor() {
    this.hydrateFromLocalStorage();
  }

  private hydrateFromLocalStorage() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const storedPlaylists = localStorage.getItem('novamusic_playlists');
        if (storedPlaylists) {
          const list: Playlist[] = JSON.parse(storedPlaylists);
          list.forEach((p) => this.fallbackPlaylists.set(p.id, p));
        }

        const storedFavs = localStorage.getItem('novamusic_favorites');
        if (storedFavs) {
          const list: Track[] = JSON.parse(storedFavs);
          list.forEach((t) => this.fallbackFavorites.set(t.id, t));
        }

        const storedHistory = localStorage.getItem('novamusic_history');
        if (storedHistory) {
          this.fallbackHistory = JSON.parse(storedHistory);
        }

        const storedAnalytics = localStorage.getItem('novamusic_analytics_events');
        if (storedAnalytics) {
          const evs = JSON.parse(storedAnalytics);
          if (Array.isArray(evs)) {
            this.fallbackAnalyticsEvents = evs.slice(0, 1500);
          }
        }

        const storedOverrides = localStorage.getItem('novamusic_track_metadata_overrides');
        if (storedOverrides) {
          const obj = JSON.parse(storedOverrides) as Record<string, Partial<Track>>;
          Object.entries(obj).forEach(([k, v]) => {
            if (k && v) this.trackMetadataOverrides.set(k, v);
          });
        }
      }
    } catch {
      // Storage access blocked or restricted in sandbox
    }
  }

  private persistLocalStorage(key: string, data: any) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(key, JSON.stringify(data));
      }
    } catch {
      // Silent catch if localStorage is also blocked
    }
  }

  private emitEvent(eventName: string, detail?: any) {
    try {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(eventName, { detail }));
      }
    } catch {
      // Silent fallback in non-DOM test environments
    }
  }

  public async init(): Promise<boolean> {
    if (this.db) return true;
    if (this.isFallback) return false;
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise((resolve) => {
      try {
        if (typeof window === 'undefined' || !window.indexedDB) {
          this.isFallback = true;
          return resolve(false);
        }

        const request = window.indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
          const db = (event.target as IDBOpenDBRequest).result;

          // Downloads store (blobs, video files, track metadata)
          if (!db.objectStoreNames.contains('downloads')) {
            const store = db.createObjectStore('downloads', { keyPath: 'id' });
            store.createIndex('trackId', 'trackId', { unique: false });
            store.createIndex('downloadedAt', 'downloadedAt', { unique: false });
          }

          // Custom playlists store
          if (!db.objectStoreNames.contains('playlists')) {
            const store = db.createObjectStore('playlists', { keyPath: 'id' });
            store.createIndex('updatedAt', 'updatedAt', { unique: false });
          }

          // Favorites store
          if (!db.objectStoreNames.contains('favorites')) {
            db.createObjectStore('favorites', { keyPath: 'id' });
          }

          // History store
          if (!db.objectStoreNames.contains('history')) {
            const store = db.createObjectStore('history', { keyPath: 'id' });
            store.createIndex('timestamp', 'timestamp', { unique: false });
          }

          // Lyrics cache
          if (!db.objectStoreNames.contains('lyricsCache')) {
            db.createObjectStore('lyricsCache', { keyPath: 'trackId' });
          }

          // Local imported music files store (v2)
          if (!db.objectStoreNames.contains('localTracks')) {
            const store = db.createObjectStore('localTracks', { keyPath: 'id' });
            store.createIndex('addedAt', 'addedAt', { unique: false });
            store.createIndex('folderName', 'folderName', { unique: false });
          }

          // Personal listening analytics events (v2)
          if (!db.objectStoreNames.contains('analyticsEvents')) {
            const store = db.createObjectStore('analyticsEvents', { keyPath: 'id' });
            store.createIndex('timestamp', 'timestamp', { unique: false });
            store.createIndex('trackId', 'trackId', { unique: false });
          }
        };

        request.onsuccess = () => {
          this.db = request.result;
          this.isFallback = false;
          resolve(true);
        };

        request.onerror = (e) => {
          // Gracefully activate fallback if user/iframe sandbox denied DB access
          console.info('IndexedDB access unavailable, using persistent in-memory fallback store.');
          e.preventDefault?.();
          this.isFallback = true;
          this.db = null;
          resolve(false);
        };
      } catch (err) {
        console.info('IndexedDB initialization blocked, using persistent fallback store.');
        this.isFallback = true;
        this.db = null;
        resolve(false);
      }
    });

    return this.initPromise;
  }

  public async getDb(): Promise<IDBDatabase | null> {
    await this.init();
    return this.db;
  }

  // --- Downloads (Audio & Video Blobs) ---
  public async saveDownload(item: DownloadedItem): Promise<void> {
    this.fallbackDownloads.set(item.id, item);
    const db = await this.getDb();
    if (!db || this.isFallback) {
      this.emitEvent('novamusic:downloads-changed', item);
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('downloads', 'readwrite');
        const store = tx.objectStore('downloads');
        store.put(item);
        tx.oncomplete = () => {
          this.emitEvent('novamusic:downloads-changed', item);
          resolve();
        };
        tx.onerror = () => {
          this.fallbackDownloads.set(item.id, item);
          this.emitEvent('novamusic:downloads-changed', item);
          resolve();
        };
      } catch {
        this.fallbackDownloads.set(item.id, item);
        this.emitEvent('novamusic:downloads-changed', item);
        resolve();
      }
    });
  }

  public async getDownloads(): Promise<DownloadedItem[]> {
    const db = await this.getDb();
    if (!db || this.isFallback) {
      return Array.from(this.fallbackDownloads.values());
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('downloads', 'readonly');
        const store = tx.objectStore('downloads');
        const request = store.getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => resolve(Array.from(this.fallbackDownloads.values()));
      } catch {
        resolve(Array.from(this.fallbackDownloads.values()));
      }
    });
  }

  public async getDownloadByTrackId(trackId: string): Promise<DownloadedItem | undefined> {
    const db = await this.getDb();
    if (!db || this.isFallback) {
      return Array.from(this.fallbackDownloads.values()).find((d) => d.trackId === trackId);
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('downloads', 'readonly');
        const store = tx.objectStore('downloads');
        const index = store.index('trackId');
        const request = index.get(trackId);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(Array.from(this.fallbackDownloads.values()).find((d) => d.trackId === trackId));
      } catch {
        resolve(Array.from(this.fallbackDownloads.values()).find((d) => d.trackId === trackId));
      }
    });
  }

  public async deleteDownload(id: string): Promise<void> {
    this.fallbackDownloads.delete(id);
    const db = await this.getDb();
    if (!db || this.isFallback) {
      this.emitEvent('novamusic:downloads-changed', { deletedId: id });
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('downloads', 'readwrite');
        const store = tx.objectStore('downloads');
        store.delete(id);
        tx.oncomplete = () => {
          this.emitEvent('novamusic:downloads-changed', { deletedId: id });
          resolve();
        };
        tx.onerror = () => {
          this.emitEvent('novamusic:downloads-changed', { deletedId: id });
          resolve();
        };
      } catch {
        this.emitEvent('novamusic:downloads-changed', { deletedId: id });
        resolve();
      }
    });
  }

  // --- Playlists ---
  public async getPlaylists(): Promise<Playlist[]> {
    const db = await this.getDb();
    if (!db || this.isFallback) {
      return Array.from(this.fallbackPlaylists.values());
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('playlists', 'readonly');
        const store = tx.objectStore('playlists');
        const request = store.getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => resolve(Array.from(this.fallbackPlaylists.values()));
      } catch {
        resolve(Array.from(this.fallbackPlaylists.values()));
      }
    });
  }

  public async savePlaylist(playlist: Playlist): Promise<void> {
    this.fallbackPlaylists.set(playlist.id, playlist);
    this.persistLocalStorage('novamusic_playlists', Array.from(this.fallbackPlaylists.values()));

    const db = await this.getDb();
    if (!db || this.isFallback) {
      this.emitEvent('novamusic:playlists-changed', playlist);
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('playlists', 'readwrite');
        const store = tx.objectStore('playlists');
        store.put(playlist);
        tx.oncomplete = () => {
          this.emitEvent('novamusic:playlists-changed', playlist);
          resolve();
        };
        tx.onerror = () => {
          this.emitEvent('novamusic:playlists-changed', playlist);
          resolve();
        };
      } catch {
        this.emitEvent('novamusic:playlists-changed', playlist);
        resolve();
      }
    });
  }

  public async deletePlaylist(id: string): Promise<void> {
    this.fallbackPlaylists.delete(id);
    this.persistLocalStorage('novamusic_playlists', Array.from(this.fallbackPlaylists.values()));

    const db = await this.getDb();
    if (!db || this.isFallback) {
      this.emitEvent('novamusic:playlists-changed', { deletedId: id });
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('playlists', 'readwrite');
        const store = tx.objectStore('playlists');
        store.delete(id);
        tx.oncomplete = () => {
          this.emitEvent('novamusic:playlists-changed', { deletedId: id });
          resolve();
        };
        tx.onerror = () => {
          this.emitEvent('novamusic:playlists-changed', { deletedId: id });
          resolve();
        };
      } catch {
        this.emitEvent('novamusic:playlists-changed', { deletedId: id });
        resolve();
      }
    });
  }

  // --- Favorites ---
  public async getFavorites(): Promise<Track[]> {
    const db = await this.getDb();
    if (!db || this.isFallback) {
      return Array.from(this.fallbackFavorites.values());
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('favorites', 'readonly');
        const store = tx.objectStore('favorites');
        const request = store.getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => resolve(Array.from(this.fallbackFavorites.values()));
      } catch {
        resolve(Array.from(this.fallbackFavorites.values()));
      }
    });
  }

  public async isFavorite(trackId: string): Promise<boolean> {
    const db = await this.getDb();
    if (!db || this.isFallback) {
      return this.fallbackFavorites.has(trackId);
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('favorites', 'readonly');
        const store = tx.objectStore('favorites');
        const request = store.get(trackId);
        request.onsuccess = () => resolve(!!request.result);
        request.onerror = () => resolve(this.fallbackFavorites.has(trackId));
      } catch {
        resolve(this.fallbackFavorites.has(trackId));
      }
    });
  }

  public async toggleFavorite(track: Track): Promise<boolean> {
    const isFav = await this.isFavorite(track.id);
    const nextState = !isFav;

    if (nextState) {
      this.fallbackFavorites.set(track.id, track);
    } else {
      this.fallbackFavorites.delete(track.id);
    }
    this.persistLocalStorage('novamusic_favorites', Array.from(this.fallbackFavorites.values()));

    const db = await this.getDb();
    if (!db || this.isFallback) {
      this.emitEvent('novamusic:favorites-changed', { trackId: track.id, isFavorite: nextState, track });
      return nextState;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('favorites', 'readwrite');
        const store = tx.objectStore('favorites');
        if (isFav) {
          store.delete(track.id);
        } else {
          store.put(track);
        }
        tx.oncomplete = () => {
          this.emitEvent('novamusic:favorites-changed', { trackId: track.id, isFavorite: nextState, track });
          resolve(nextState);
        };
        tx.onerror = () => {
          this.emitEvent('novamusic:favorites-changed', { trackId: track.id, isFavorite: nextState, track });
          resolve(nextState);
        };
      } catch {
        this.emitEvent('novamusic:favorites-changed', { trackId: track.id, isFavorite: nextState, track });
        resolve(nextState);
      }
    });
  }

  // --- History ---
  public async addHistory(track: Track): Promise<void> {
    const item = {
      id: `${track.id}-${Date.now()}`,
      track,
      timestamp: Date.now(),
    };
    this.fallbackHistory.unshift(item);
    if (this.fallbackHistory.length > 100) this.fallbackHistory.pop();
    this.persistLocalStorage('novamusic_history', this.fallbackHistory);

    const db = await this.getDb();
    if (!db || this.isFallback) {
      this.emitEvent('novamusic:history-changed', item);
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('history', 'readwrite');
        const store = tx.objectStore('history');
        store.put(item);
        tx.oncomplete = () => {
          this.emitEvent('novamusic:history-changed', item);
          resolve();
        };
        tx.onerror = () => {
          this.emitEvent('novamusic:history-changed', item);
          resolve();
        };
      } catch {
        this.emitEvent('novamusic:history-changed', item);
        resolve();
      }
    });
  }

  public async getHistory(limit = 50): Promise<{ id: string; track: Track; timestamp: number }[]> {
    const db = await this.getDb();
    if (!db || this.isFallback) {
      return this.fallbackHistory.slice(0, limit);
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('history', 'readonly');
        const store = tx.objectStore('history');
        const request = store.getAll();
        request.onsuccess = () => {
          const results = (request.result || []).sort((a, b) => b.timestamp - a.timestamp).slice(0, limit);
          resolve(results.length > 0 ? results : this.fallbackHistory.slice(0, limit));
        };
        request.onerror = () => resolve(this.fallbackHistory.slice(0, limit));
      } catch {
        resolve(this.fallbackHistory.slice(0, limit));
      }
    });
  }

  public async clearHistory(): Promise<void> {
    this.fallbackHistory = [];
    this.persistLocalStorage('novamusic_history', []);

    const db = await this.getDb();
    if (!db || this.isFallback) {
      this.emitEvent('novamusic:history-changed', { cleared: true });
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('history', 'readwrite');
        const store = tx.objectStore('history');
        store.clear();
        tx.oncomplete = () => {
          this.emitEvent('novamusic:history-changed', { cleared: true });
          resolve();
        };
        tx.onerror = () => {
          this.emitEvent('novamusic:history-changed', { cleared: true });
          resolve();
        };
      } catch {
        this.emitEvent('novamusic:history-changed', { cleared: true });
        resolve();
      }
    });
  }

  // --- Cached Lyrics ---
  public async getCachedLyrics(trackId: string): Promise<LyricsData | null> {
    if (this.fallbackLyrics.has(trackId)) {
      return this.fallbackLyrics.get(trackId) || null;
    }

    const db = await this.getDb();
    if (!db || this.isFallback) return null;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('lyricsCache', 'readonly');
        const store = tx.objectStore('lyricsCache');
        const request = store.get(trackId);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  public async saveCachedLyrics(trackId: string, lyrics: LyricsData): Promise<void> {
    this.fallbackLyrics.set(trackId, lyrics);

    const db = await this.getDb();
    if (!db || this.isFallback) return;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('lyricsCache', 'readwrite');
        const store = tx.objectStore('lyricsCache');
        store.put({ ...lyrics, trackId });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  // --- Local Imported Tracks ---
  public async saveLocalTrack(record: LocalTrackRecord): Promise<void> {
    this.fallbackLocalTracks.set(record.id, record);
    const db = await this.getDb();
    if (!db || this.isFallback) {
      this.emitEvent('novamusic:local-tracks-changed', record);
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('localTracks', 'readwrite');
        tx.objectStore('localTracks').put(record);
        tx.oncomplete = () => {
          this.emitEvent('novamusic:local-tracks-changed', record);
          resolve();
        };
        tx.onerror = () => {
          this.emitEvent('novamusic:local-tracks-changed', record);
          resolve();
        };
      } catch {
        this.emitEvent('novamusic:local-tracks-changed', record);
        resolve();
      }
    });
  }

  public async getLocalTracks(): Promise<LocalTrackRecord[]> {
    const db = await this.getDb();
    if (!db || this.isFallback) {
      return Array.from(this.fallbackLocalTracks.values()).sort((a, b) => b.addedAt - a.addedAt);
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('localTracks', 'readonly');
        const req = tx.objectStore('localTracks').getAll();
        req.onsuccess = () => {
          const rows = (req.result || []) as LocalTrackRecord[];
          resolve(rows.sort((a, b) => b.addedAt - a.addedAt));
        };
        req.onerror = () => resolve(Array.from(this.fallbackLocalTracks.values()));
      } catch {
        resolve(Array.from(this.fallbackLocalTracks.values()));
      }
    });
  }

  public async getLocalTrackById(id: string): Promise<LocalTrackRecord | undefined> {
    const db = await this.getDb();
    if (!db || this.isFallback) {
      return this.fallbackLocalTracks.get(id);
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('localTracks', 'readonly');
        const req = tx.objectStore('localTracks').get(id);
        req.onsuccess = () => resolve(req.result || this.fallbackLocalTracks.get(id));
        req.onerror = () => resolve(this.fallbackLocalTracks.get(id));
      } catch {
        resolve(this.fallbackLocalTracks.get(id));
      }
    });
  }

  public async deleteLocalTrack(id: string): Promise<void> {
    this.fallbackLocalTracks.delete(id);
    const db = await this.getDb();
    if (!db || this.isFallback) {
      this.emitEvent('novamusic:local-tracks-changed', { deletedId: id });
      return;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('localTracks', 'readwrite');
        tx.objectStore('localTracks').delete(id);
        tx.oncomplete = () => {
          this.emitEvent('novamusic:local-tracks-changed', { deletedId: id });
          resolve();
        };
        tx.onerror = () => {
          this.emitEvent('novamusic:local-tracks-changed', { deletedId: id });
          resolve();
        };
      } catch {
        this.emitEvent('novamusic:local-tracks-changed', { deletedId: id });
        resolve();
      }
    });
  }

  // --- Metadata Overrides (Safe Non-Destructive Edits) ---
  public getTrackMetadataOverrides(): Record<string, Partial<Track>> {
    const out: Record<string, Partial<Track>> = {};
    this.trackMetadataOverrides.forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }

  public applyMetadataOverride(track: Track): Track {
    const ov = this.trackMetadataOverrides.get(track.id);
    if (!ov) return track;
    const sanitized = { ...ov };
    if (typeof sanitized.artworkUrl === 'string' && sanitized.artworkUrl.startsWith('data:image/svg')) {
      delete sanitized.artworkUrl;
    }
    if (typeof sanitized.highResArtworkUrl === 'string' && sanitized.highResArtworkUrl.startsWith('data:image/svg')) {
      delete sanitized.highResArtworkUrl;
    }
    if (typeof sanitized.customArtworkUrl === 'string' && sanitized.customArtworkUrl.startsWith('data:image/svg')) {
      delete sanitized.customArtworkUrl;
    }
    return { ...track, ...sanitized };
  }

  public async saveTrackMetadataOverride(trackId: string, patch: Partial<Track>): Promise<void> {
    const prev = this.trackMetadataOverrides.get(trackId) || {};
    const merged = { ...prev, ...patch };
    this.trackMetadataOverrides.set(trackId, merged);
    this.persistLocalStorage('novamusic_track_metadata_overrides', this.getTrackMetadataOverrides());

    // Propagate override cleanly into favorites, localTracks, and playlists
    if (this.fallbackFavorites.has(trackId)) {
      const f = this.fallbackFavorites.get(trackId)!;
      this.fallbackFavorites.set(trackId, { ...f, ...patch });
      this.persistLocalStorage('novamusic_favorites', Array.from(this.fallbackFavorites.values()));
    }

    const localRec = await this.getLocalTrackById(trackId);
    if (localRec) {
      localRec.track = { ...localRec.track, ...patch };
      await this.saveLocalTrack(localRec);
    }

    this.emitEvent('novamusic:metadata-changed', { trackId, patch: merged });
  }

  public exportMetadataOverridesJson(): string {
    return JSON.stringify(
      {
        version: 1,
        exportedAt: Date.now(),
        overrides: this.getTrackMetadataOverrides(),
      },
      null,
      2
    );
  }

  public importMetadataOverridesJson(rawJson: string): number {
    const parsed = JSON.parse(rawJson);
    const mapObj = (parsed?.overrides && typeof parsed.overrides === 'object'
      ? parsed.overrides
      : parsed) as Record<string, Partial<Track>>;
    let count = 0;
    Object.entries(mapObj).forEach(([k, v]) => {
      if (k && v && typeof v === 'object') {
        this.trackMetadataOverrides.set(k, v);
        count++;
      }
    });
    this.persistLocalStorage('novamusic_track_metadata_overrides', this.getTrackMetadataOverrides());
    this.emitEvent('novamusic:metadata-changed', { importedCount: count });
    return count;
  }

  // --- Analytics Listen Events ---
  public async addAnalyticsEvent(ev: AnalyticsListenEvent): Promise<void> {
    this.fallbackAnalyticsEvents.unshift(ev);
    if (this.fallbackAnalyticsEvents.length > 2000) {
      this.fallbackAnalyticsEvents.length = 2000;
    }
    this.persistLocalStorage('novamusic_analytics_events', this.fallbackAnalyticsEvents.slice(0, 600));

    const db = await this.getDb();
    if (!db || this.isFallback) {
      this.emitEvent('novamusic:analytics-changed', ev);
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('analyticsEvents', 'readwrite');
        tx.objectStore('analyticsEvents').put(ev);
        tx.oncomplete = () => {
          this.emitEvent('novamusic:analytics-changed', ev);
          resolve();
        };
        tx.onerror = () => {
          this.emitEvent('novamusic:analytics-changed', ev);
          resolve();
        };
      } catch {
        this.emitEvent('novamusic:analytics-changed', ev);
        resolve();
      }
    });
  }

  public async getAnalyticsEvents(limit = 2000): Promise<AnalyticsListenEvent[]> {
    const db = await this.getDb();
    if (!db || this.isFallback) {
      return this.fallbackAnalyticsEvents.slice(0, limit);
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction('analyticsEvents', 'readonly');
        const req = tx.objectStore('analyticsEvents').getAll();
        req.onsuccess = () => {
          const rows = ((req.result || []) as AnalyticsListenEvent[]).sort(
            (a, b) => b.timestamp - a.timestamp
          );
          resolve((rows.length > 0 ? rows : this.fallbackAnalyticsEvents).slice(0, limit));
        };
        req.onerror = () => resolve(this.fallbackAnalyticsEvents.slice(0, limit));
      } catch {
        resolve(this.fallbackAnalyticsEvents.slice(0, limit));
      }
    });
  }

  public async clearAnalyticsEvents(): Promise<void> {
    this.fallbackAnalyticsEvents = [];
    this.persistLocalStorage('novamusic_analytics_events', []);
    const db = await this.getDb();
    if (!db || this.isFallback) {
      this.emitEvent('novamusic:analytics-changed', { cleared: true });
      return;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('analyticsEvents', 'readwrite');
        tx.objectStore('analyticsEvents').clear();
        tx.oncomplete = () => {
          this.emitEvent('novamusic:analytics-changed', { cleared: true });
          resolve();
        };
        tx.onerror = () => {
          this.emitEvent('novamusic:analytics-changed', { cleared: true });
          resolve();
        };
      } catch {
        this.emitEvent('novamusic:analytics-changed', { cleared: true });
        resolve();
      }
    });
  }

  // --- Clear All Storage ---
  public async clearAll(): Promise<void> {
    this.fallbackDownloads.clear();
    this.fallbackPlaylists.clear();
    this.fallbackFavorites.clear();
    this.fallbackHistory = [];
    this.fallbackLyrics.clear();
    this.fallbackLocalTracks.clear();
    this.fallbackAnalyticsEvents = [];
    this.trackMetadataOverrides.clear();

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.removeItem('novamusic_playlists');
        localStorage.removeItem('novamusic_favorites');
        localStorage.removeItem('novamusic_history');
        localStorage.removeItem('novamusic_analytics_events');
        localStorage.removeItem('novamusic_track_metadata_overrides');
      }
    } catch {
      //
    }

    const db = await this.getDb();
    if (!db || this.isFallback) {
      this.emitEvent('novamusic:playlists-changed', { cleared: true });
      this.emitEvent('novamusic:favorites-changed', { cleared: true });
      this.emitEvent('novamusic:downloads-changed', { cleared: true });
      this.emitEvent('novamusic:history-changed', { cleared: true });
      this.emitEvent('novamusic:local-tracks-changed', { cleared: true });
      this.emitEvent('novamusic:analytics-changed', { cleared: true });
      return;
    }

    return new Promise((resolve) => {
      try {
        const storeNames = ['downloads', 'playlists', 'favorites', 'history', 'lyricsCache'];
        if (db.objectStoreNames.contains('localTracks')) storeNames.push('localTracks');
        if (db.objectStoreNames.contains('analyticsEvents')) storeNames.push('analyticsEvents');
        const tx = db.transaction(storeNames, 'readwrite');
        for (const s of storeNames) {
          tx.objectStore(s).clear();
        }
        tx.oncomplete = () => {
          this.emitEvent('novamusic:playlists-changed', { cleared: true });
          this.emitEvent('novamusic:favorites-changed', { cleared: true });
          this.emitEvent('novamusic:downloads-changed', { cleared: true });
          this.emitEvent('novamusic:history-changed', { cleared: true });
          this.emitEvent('novamusic:local-tracks-changed', { cleared: true });
          this.emitEvent('novamusic:analytics-changed', { cleared: true });
          resolve();
        };
        tx.onerror = () => {
          this.emitEvent('novamusic:playlists-changed', { cleared: true });
          this.emitEvent('novamusic:favorites-changed', { cleared: true });
          this.emitEvent('novamusic:downloads-changed', { cleared: true });
          this.emitEvent('novamusic:history-changed', { cleared: true });
          this.emitEvent('novamusic:local-tracks-changed', { cleared: true });
          this.emitEvent('novamusic:analytics-changed', { cleared: true });
          resolve();
        };
      } catch {
        this.emitEvent('novamusic:playlists-changed', { cleared: true });
        this.emitEvent('novamusic:favorites-changed', { cleared: true });
        this.emitEvent('novamusic:downloads-changed', { cleared: true });
        this.emitEvent('novamusic:history-changed', { cleared: true });
        this.emitEvent('novamusic:local-tracks-changed', { cleared: true });
        this.emitEvent('novamusic:analytics-changed', { cleared: true });
        resolve();
      }
    });
  }

  // --- Storage estimation ---
  public async getStorageEstimate(): Promise<{ usedBytes: number; quotaBytes: number }> {
    let fallbackBytes = 0;
    this.fallbackDownloads.forEach((item) => {
      fallbackBytes += item.fileSizeBytes || 0;
    });
    this.fallbackLocalTracks.forEach((item) => {
      fallbackBytes += item.fileSizeBytes || 0;
    });

    if (navigator.storage && navigator.storage.estimate) {
      try {
        const estimate = await navigator.storage.estimate();
        return {
          usedBytes: Math.max(estimate.usage || 0, fallbackBytes),
          quotaBytes: estimate.quota || 0,
        };
      } catch {
        return { usedBytes: fallbackBytes, quotaBytes: 0 };
      }
    }
    return { usedBytes: fallbackBytes, quotaBytes: 0 };
  }
}

export const dbService = new IndexedDbService();
