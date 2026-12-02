import { Track, Playlist, DownloadedItem, LyricsData } from '../../types/music';

const DB_NAME = 'NovaMusicDB';
const DB_VERSION = 1;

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

  // --- Clear All Storage ---
  public async clearAll(): Promise<void> {
    this.fallbackDownloads.clear();
    this.fallbackPlaylists.clear();
    this.fallbackFavorites.clear();
    this.fallbackHistory = [];
    this.fallbackLyrics.clear();

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.removeItem('novamusic_playlists');
        localStorage.removeItem('novamusic_favorites');
        localStorage.removeItem('novamusic_history');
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
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(['downloads', 'playlists', 'favorites', 'history', 'lyricsCache'], 'readwrite');
        tx.objectStore('downloads').clear();
        tx.objectStore('playlists').clear();
        tx.objectStore('favorites').clear();
        tx.objectStore('history').clear();
        tx.objectStore('lyricsCache').clear();
        tx.oncomplete = () => {
          this.emitEvent('novamusic:playlists-changed', { cleared: true });
          this.emitEvent('novamusic:favorites-changed', { cleared: true });
          this.emitEvent('novamusic:downloads-changed', { cleared: true });
          this.emitEvent('novamusic:history-changed', { cleared: true });
          resolve();
        };
        tx.onerror = () => {
          this.emitEvent('novamusic:playlists-changed', { cleared: true });
          this.emitEvent('novamusic:favorites-changed', { cleared: true });
          this.emitEvent('novamusic:downloads-changed', { cleared: true });
          this.emitEvent('novamusic:history-changed', { cleared: true });
          resolve();
        };
      } catch {
        this.emitEvent('novamusic:playlists-changed', { cleared: true });
        this.emitEvent('novamusic:favorites-changed', { cleared: true });
        this.emitEvent('novamusic:downloads-changed', { cleared: true });
        this.emitEvent('novamusic:history-changed', { cleared: true });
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
