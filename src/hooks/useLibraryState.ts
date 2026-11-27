import { useCallback, useEffect, useState } from 'react';
import type { MediaCard } from '../types';

export interface HistoryEntry {
  card: MediaCard;
  progress: number; // 0 to 100
  episodeLabel?: string;
  playRef?: string;
  updatedAt: number;
}

export interface PlaylistItem {
  id: string;
  name: string;
  items: MediaCard[];
  createdAt: number;
}

export interface UserProfile {
  name: string;
}

const HISTORY_KEY = 'cloudstream_fr_history_v2';
const WATCHLIST_KEY = 'cloudstream_fr_watchlist_v2';
const PLAYLISTS_KEY = 'cloudstream_fr_playlists_v2';
const PROFILE_KEY = 'cloudstream_fr_profile_v2';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function useLibraryState() {
  const [history, setHistory] = useState<HistoryEntry[]>(() =>
    readStorage<HistoryEntry[]>(HISTORY_KEY, [])
  );
  const [watchlist, setWatchlist] = useState<MediaCard[]>(() =>
    readStorage<MediaCard[]>(WATCHLIST_KEY, [])
  );
  const [playlists, setPlaylists] = useState<PlaylistItem[]>(() =>
    readStorage<PlaylistItem[]>(PLAYLISTS_KEY, [])
  );
  const [profile, setProfile] = useState<UserProfile>(() =>
    readStorage<UserProfile>(PROFILE_KEY, { name: 'Mon Profil' })
  );

  useEffect(() => {
    writeStorage(HISTORY_KEY, history);
  }, [history]);

  useEffect(() => {
    writeStorage(WATCHLIST_KEY, watchlist);
  }, [watchlist]);

  useEffect(() => {
    writeStorage(PLAYLISTS_KEY, playlists);
  }, [playlists]);

  useEffect(() => {
    writeStorage(PROFILE_KEY, profile);
  }, [profile]);

  const recordWatch = useCallback(
    (card: MediaCard, opts?: { episodeLabel?: string; playRef?: string; progress?: number }) => {
      setHistory((prev) => {
        const existing = prev.find((e) => e.card.id === card.id);
        const initialProgress = opts?.progress ?? existing?.progress ?? 18;
        const nextEntry: HistoryEntry = {
          card,
          progress: Math.max(8, Math.min(100, initialProgress)),
          episodeLabel: opts?.episodeLabel ?? existing?.episodeLabel,
          playRef: opts?.playRef ?? existing?.playRef,
          updatedAt: Date.now(),
        };
        return [nextEntry, ...prev.filter((e) => e.card.id !== card.id)].slice(0, 24);
      });
    },
    []
  );

  const updateProgress = useCallback((cardId: string, percent: number) => {
    const clamped = Math.max(5, Math.min(100, Math.round(percent)));
    setHistory((prev) =>
      prev.map((entry) =>
        entry.card.id === cardId
          ? { ...entry, progress: clamped, updatedAt: Date.now() }
          : entry
      )
    );
  }, []);

  const removeFromHistory = useCallback((cardId: string) => {
    setHistory((prev) => prev.filter((e) => e.card.id !== cardId));
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
  }, []);

  const toggleWatchlist = useCallback((card: MediaCard) => {
    setWatchlist((prev) => {
      const exists = prev.some((c) => c.id === card.id);
      if (exists) return prev.filter((c) => c.id !== card.id);
      return [card, ...prev].slice(0, 60);
    });
  }, []);

  const removeFromWatchlist = useCallback((cardId: string) => {
    setWatchlist((prev) => prev.filter((c) => c.id !== cardId));
  }, []);

  const isInWatchlist = useCallback(
    (cardId: string) => watchlist.some((c) => c.id === cardId),
    [watchlist]
  );

  const createPlaylist = useCallback((name: string, initialCard?: MediaCard): PlaylistItem | null => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const created: PlaylistItem = {
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: trimmed,
      items: initialCard ? [initialCard] : [],
      createdAt: Date.now(),
    };
    setPlaylists((prev) => [created, ...prev]);
    return created;
  }, []);

  const renamePlaylist = useCallback((playlistId: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setPlaylists((prev) =>
      prev.map((pl) => (pl.id === playlistId ? { ...pl, name: trimmed } : pl))
    );
  }, []);

  const deletePlaylist = useCallback((playlistId: string) => {
    setPlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
  }, []);

  const toggleInPlaylist = useCallback((playlistId: string, card: MediaCard) => {
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const exists = pl.items.some((c) => c.id === card.id);
        return {
          ...pl,
          items: exists
            ? pl.items.filter((c) => c.id !== card.id)
            : [card, ...pl.items].slice(0, 100),
        };
      })
    );
  }, []);

  const removeFromPlaylist = useCallback((playlistId: string, cardId: string) => {
    setPlaylists((prev) =>
      prev.map((pl) =>
        pl.id === playlistId
          ? { ...pl, items: pl.items.filter((c) => c.id !== cardId) }
          : pl
      )
    );
  }, []);

  const isInPlaylist = useCallback(
    (playlistId: string, cardId: string) => {
      const pl = playlists.find((p) => p.id === playlistId);
      return Boolean(pl?.items.some((c) => c.id === cardId));
    },
    [playlists]
  );

  const updateProfileName = useCallback((name: string) => {
    const cleaned = name.trim() || 'Mon Profil';
    setProfile({ name: cleaned.slice(0, 32) });
  }, []);

  const resetAllData = useCallback(() => {
    setHistory([]);
    setWatchlist([]);
    setPlaylists([]);
  }, []);

  return {
    history,
    watchlist,
    playlists,
    profile,
    recordWatch,
    updateProgress,
    removeFromHistory,
    clearHistory,
    toggleWatchlist,
    removeFromWatchlist,
    isInWatchlist,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    toggleInPlaylist,
    removeFromPlaylist,
    isInPlaylist,
    updateProfileName,
    resetAllData,
  };
}
