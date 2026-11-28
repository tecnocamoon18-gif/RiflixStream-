import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ChevronDown, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { BottomNav, type BottomTabId } from './components/BottomNav';
import { DigitalClock } from './components/DigitalClock';
import { FavoritesView } from './components/FavoritesView';
import { MediaCardGrid } from './components/MediaCardGrid';
import { MediaDetailView } from './components/MediaDetailView';
import { MediaRail } from './components/MediaRail';
import { PlaylistsView } from './components/PlaylistsView';
import { ProfileView } from './components/ProfileView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PWAInstallPrompt } from './components/PWAInstallPrompt';
import { PullToRefresh } from './components/PullToRefresh';
import { SplashLoader } from './components/SplashLoader';
import { SpotlightHero } from './components/SpotlightHero';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { useLibraryState } from './hooks/useLibraryState';
import { useTvRemoteNavigation } from './hooks/useTvRemoteNavigation';
import type {
  MediaCard,
  MediaDetail,
  SectionId,
  SectionInfo,
  VerifiedStream,
} from './types';

type NavTab = 'home' | SectionId;

interface HomeFeed {
  spotlight: MediaCard[];
  trending: MediaCard[];
  series: MediaCard[];
  cinema: MediaCard[];
  live: MediaCard[];
  animes: MediaCard[];
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'home', label: 'Accueil' },
  { id: 'films', label: 'Films' },
  { id: 'series', label: 'Séries' },
  { id: 'animes', label: 'Animes' },
  { id: 'live', label: 'TV & Sport' },
];

function dedupById(list: MediaCard[]): MediaCard[] {
  const seen = new Set<string>();
  const out: MediaCard[] = [];
  for (const item of list) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}

function detailToCard(detail: MediaDetail): MediaCard {
  return {
    id: detail.id,
    ref: detail.ref,
    title: detail.title,
    type: detail.type,
    posterUrl: detail.posterUrl,
    backdropUrl: detail.backdropUrl,
    overview: detail.plot,
    year: detail.year,
    score: detail.score,
    isLive: detail.type === 'live',
  };
}

async function fetchApiJson<T = any>(
  url: string,
  init?: RequestInit,
  retries = 2
): Promise<T> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, init);
      const raw = await res.text();
      let data: any = null;
      try {
        data = raw ? JSON.parse(raw) : null;
      } catch {
        // Upstream proxy / cold-start returned HTML or plain text (e.g. "The page could not...")
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 750 * (attempt + 1)));
          continue;
        }
        throw new Error('Le serveur démarre, veuillez réessayer dans un instant.');
      }

      if (!res.ok) {
        if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < retries) {
          await new Promise((r) => setTimeout(r, 750 * (attempt + 1)));
          continue;
        }
        throw new Error(data?.error || 'Erreur de communication avec le serveur.');
      }
      return data as T;
    } catch (err: any) {
      lastError = err instanceof Error ? err : new Error('Erreur réseau');
      if (attempt < retries && !lastError.message.includes('introuvable')) {
        await new Promise((r) => setTimeout(r, 750 * (attempt + 1)));
        continue;
      }
      throw lastError;
    }
  }
  throw lastError || new Error('Impossible de joindre le serveur.');
}

export default function App() {
  const [sections, setSections] = useState<SectionInfo[]>([]);
  const [bottomTab, setBottomTab] = useState<BottomTabId>('home');
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [activeCategory, setActiveCategory] = useState<string>('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<MediaCard[]>([]);
  const [hasNext, setHasNext] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Cinex-style curated Home state
  const [homeFeed, setHomeFeed] = useState<HomeFeed | null>(null);
  const [homeLoading, setHomeLoading] = useState(true);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [spotlightIndex, setSpotlightIndex] = useState(0);

  // Watch history, Favoris, Playlists & Profil persistence
  const {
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
    updateProfileName,
    resetAllData,
  } = useLibraryState();

  // Dynamic "Parce que vous avez regardé X" recommendations
  const [becauseAnchor, setBecauseAnchor] = useState<{ title: string; items: MediaCard[] } | null>(
    null
  );

  // Search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<'all' | SectionId>('all');
  const [searchResults, setSearchResults] = useState<MediaCard[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Detail state
  const [selectedDetail, setSelectedDetail] = useState<MediaDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Startup 0 -> 100% splash screen
  const [showSplash, setShowSplash] = useState(true);

  // Player state
  const [playerMinimized, setPlayerMinimized] = useState(false);
  const [playerState, setPlayerState] = useState<{
    open: boolean;
    card?: MediaCard;
    isLive?: boolean;
    title: string;
    subtitle?: string;
    playRef: string;
    streams: VerifiedStream[];
    loading: boolean;
    error: string | null;
  } | null>(null);

  const loadHomeFeed = useCallback(async () => {
    setHomeLoading(true);
    setHomeError(null);
    try {
      const data = await fetchApiJson<HomeFeed>('/api/home', undefined, 2);
      setHomeFeed(data);
    } catch (err: any) {
      setHomeError(err?.message || 'Impossible de joindre le serveur.');
    } finally {
      setHomeLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchApiJson<{ sections?: SectionInfo[] }>('/api/sections', undefined, 2)
      .then((data) => {
        setSections(data.sections || []);
      })
      .catch(() => {});

    loadHomeFeed();
  }, [loadHomeFeed]);

  // Fetch recommendations for the most recently watched item ("Parce que vous avez regardé X")
  const latestWatchedCard = history[0]?.card;
  useEffect(() => {
    if (!latestWatchedCard || latestWatchedCard.type === 'live' || !latestWatchedCard.ref) {
      setBecauseAnchor(null);
      return;
    }
    let cancelled = false;
    const qs = new URLSearchParams({ ref: latestWatchedCard.ref });
    fetchApiJson<{ detail?: MediaDetail }>(`/api/detail?${qs.toString()}`, undefined, 1)
      .then((data) => {
        if (cancelled) return;
        const recs: MediaCard[] = dedupById(data?.detail?.recommendations || []);
        if (recs.length > 0) {
          setBecauseAnchor({ title: latestWatchedCard.title, items: recs });
        } else {
          setBecauseAnchor(null);
        }
      })
      .catch(() => {
        if (!cancelled) setBecauseAnchor(null);
      });
    return () => {
      cancelled = true;
    };
  }, [latestWatchedCard?.id, latestWatchedCard?.ref, latestWatchedCard?.title, latestWatchedCard?.type]);

  const activeSectionId: SectionId | null = activeTab === 'home' ? null : activeTab;

  const currentSection = useMemo(
    () => (activeSectionId ? sections.find((s) => s.id === activeSectionId) : undefined),
    [sections, activeSectionId]
  );

  const currentCategoryObj = useMemo(
    () => currentSection?.categories.find((c) => c.id === activeCategory),
    [currentSection, activeCategory]
  );

  const loadCatalog = useCallback(
    async (sectionId: SectionId, categoryId: string, pageNum: number, append: boolean) => {
      if (!categoryId) return;
      if (append) setLoadingMore(true);
      else {
        setCatalogLoading(true);
        setCatalogError(null);
      }

      try {
        const qs = new URLSearchParams({
          section: sectionId,
          category: categoryId,
          page: String(pageNum),
        });
        const data = await fetchApiJson<{ items?: MediaCard[]; hasNext?: boolean }>(
          `/api/catalog?${qs.toString()}`,
          undefined,
          1
        );
        const incoming: MediaCard[] = data.items || [];
        setItems((prev) => (append ? dedupById([...prev, ...incoming]) : dedupById(incoming)));
        setHasNext(Boolean(data.hasNext));
        setPage(pageNum);
      } catch (err: any) {
        if (!append) {
          setCatalogError(err?.message || 'Catalogue temporairement indisponible.');
          setItems([]);
        }
      } finally {
        setCatalogLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    if (activeSectionId && activeCategory) {
      loadCatalog(activeSectionId, activeCategory, 1, false);
    }
  }, [activeSectionId, activeCategory, loadCatalog]);

  const handleSelectNav = (tab: NavTab, categoryOverride?: string) => {
    setSelectedDetail(null);
    setDetailError(null);
    setSearchResults(null);
    setSearchQuery('');
    setSearchOpen(false);
    setBottomTab('home');
    setActiveTab(tab);

    if (tab !== 'home') {
      const target = sections.find((s) => s.id === tab);
      if (categoryOverride) {
        setActiveCategory(categoryOverride);
      } else if (target && target.categories.length > 0) {
        setActiveCategory(target.categories[0].id);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectBottomTab = (tab: BottomTabId) => {
    setSelectedDetail(null);
    setDetailError(null);
    setSearchResults(null);
    setSearchOpen(false);
    setBottomTab(tab);
    if (tab === 'home') {
      setActiveTab('home');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCategory = (catId: string) => {
    setSelectedDetail(null);
    setSearchResults(null);
    setActiveCategory(catId);
  };

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSelectedDetail(null);
    setSearchLoading(true);
    try {
      const qs = new URLSearchParams({ q, scope: searchScope });
      const data = await fetchApiJson<{ items?: MediaCard[] }>(
        `/api/search?${qs.toString()}`,
        undefined,
        1
      );
      setSearchResults(dedupById(data.items || []));
    } catch {
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  };

  const clearSearch = () => {
    setSearchQuery('');
    setSearchResults(null);
    setSearchOpen(false);
  };

  const openDetail = async (card: MediaCard) => {
    if (!card.ref) return;
    setDetailLoading(true);
    setDetailError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      const qs = new URLSearchParams({ ref: card.ref });
      const data = await fetchApiJson<{ detail?: MediaDetail }>(
        `/api/detail?${qs.toString()}`,
        undefined,
        1
      );
      if (!data.detail) {
        throw new Error('Fiche introuvable');
      }
      setSelectedDetail(data.detail);
    } catch (err: any) {
      setDetailError(err?.message || 'Impossible de charger cette fiche.');
    } finally {
      setDetailLoading(false);
    }
  };

  const startPlayback = useCallback(
    async (
      title: string,
      subtitle: string | undefined,
      playRef: string,
      historyCard?: MediaCard
    ) => {
      if (historyCard) {
        recordWatch(historyCard, {
          episodeLabel: subtitle,
          playRef,
          progress: historyCard.type === 'live' ? 100 : undefined,
        });
      }

      setPlayerMinimized(false);
      setPlayerState({
        open: true,
        card: historyCard,
        isLive: historyCard?.type === 'live',
        title,
        subtitle,
        playRef,
        streams: [],
        loading: true,
        error: null,
      });

      try {
        const data = await fetchApiJson<{ streams?: VerifiedStream[] }>(
          '/api/links',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ playRef }),
          },
          1
        );
        setPlayerState((prev) =>
          prev
            ? {
                ...prev,
                streams: data.streams || [],
                loading: false,
                error:
                  (data.streams || []).length === 0
                    ? 'Aucun flux vidéo disponible pour ce contenu.'
                    : null,
              }
            : null
        );
      } catch (err: any) {
        setPlayerState((prev) =>
          prev
            ? {
                ...prev,
                loading: false,
                error: err?.message || 'Erreur lors de la lecture.',
              }
            : null
        );
      }
    },
    [recordWatch]
  );

  const handleResumeCard = (card: MediaCard) => {
    const entry = history.find((h) => h.card.id === card.id);
    if (entry?.playRef) {
      startPlayback(card.title, entry.episodeLabel, entry.playRef, card);
      return;
    }
    openDetail(card);
  };

  const isHorizontalGrid =
    activeSectionId === 'live' || Boolean(currentCategoryObj?.horizontal);

  const handleRemoteBack = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return true;
    }
    if (playerState?.open && !playerMinimized) {
      setPlayerState(null);
      return true;
    }
    if (searchOpen) {
      setSearchQuery('');
      setSearchResults(null);
      setSearchOpen(false);
      return true;
    }
    if (selectedDetail) {
      setSelectedDetail(null);
      return true;
    }
    if (bottomTab !== 'home' || activeTab !== 'home') {
      setBottomTab('home');
      setActiveTab('home');
      return true;
    }
    if (playerState?.open && playerMinimized) {
      setPlayerState(null);
      return true;
    }
    return false;
  }, [playerState, playerMinimized, searchOpen, selectedDetail, bottomTab, activeTab]);

  useTvRemoteNavigation({
    enabled: !showSplash,
    onBack: handleRemoteBack,
  });

  const activeSpotlight = homeFeed?.spotlight?.[spotlightIndex % (homeFeed?.spotlight?.length || 1)];
  const showAmbientGlow =
    bottomTab === 'home' &&
    activeTab === 'home' &&
    !selectedDetail &&
    searchResults === null &&
    activeSpotlight?.backdropUrl;

  return (
    <PullToRefresh
      onRefresh={async () => {
        await loadHomeFeed();
        if (activeSectionId && activeCategory) {
          await loadCatalog(activeSectionId, activeCategory, 1, false);
        }
      }}
    >
      <div className="relative min-h-screen overflow-x-hidden bg-[#07070A] text-zinc-100">
      {showSplash && (
        <SplashLoader
          ready={true}
          onComplete={() => setShowSplash(false)}
        />
      )}
      {/* Cinex-style Ambient Backdrop Glow */}
      {showAmbientGlow && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[620px] overflow-hidden"
        >
          <img
            src={activeSpotlight.backdropUrl || activeSpotlight.posterUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full scale-110 object-cover opacity-25 blur-3xl transition-opacity duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#07070A]/40 via-[#07070A]/75 to-[#07070A]" />
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#07070A]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-4 py-3 sm:px-6">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleSelectNav('home')}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded"
          >
            RiflixStream Tv
          </button>

          {/* Zone 2: Clean Single-Line Nav Links (Zero Source Names) */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Navigation principale">
            {NAV_ITEMS.map((nav) => {
              const isActive =
                bottomTab === 'home' &&
                activeTab === nav.id &&
                !selectedDetail &&
                searchResults === null;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => handleSelectNav(nav.id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {nav.label}
                  {isActive && (
                    <span className="absolute inset-x-0 -bottom-[13px] h-0.5 bg-white" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary Actions + Install PWA + Digital Clock */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:block">
              <DigitalClock />
            </div>
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => {
                setSearchOpen((prev) => {
                  const next = !prev;
                  if (next) setTimeout(() => searchInputRef.current?.focus(), 50);
                  return next;
                });
              }}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black transition-colors hover:bg-zinc-200 whitespace-nowrap shrink-0"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Rechercher</span>
            </button>
          </div>
        </div>
      </header>

      {/* Non-sticky Mobile Nav Switcher (visible when browsing Home/Categories) */}
      {bottomTab === 'home' && (
        <div className="relative z-10 flex items-center gap-5 overflow-x-auto border-b border-white/[0.06] px-4 py-2.5 md:hidden no-scrollbar">
          {NAV_ITEMS.map((nav) => {
            const isActive = activeTab === nav.id && !selectedDetail && searchResults === null;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => handleSelectNav(nav.id)}
                className={`min-h-[36px] text-xs font-medium whitespace-nowrap shrink-0 ${
                  isActive ? 'text-white font-semibold' : 'text-zinc-400'
                }`}
              >
                {nav.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Expandable Search Bar (Filtered purely by media type) */}
      {searchOpen && (
        <div className="relative z-20 border-b border-white/[0.08] bg-[#111217]/95 backdrop-blur-md">
          <form
            onSubmit={handleSearchSubmit}
            className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-3 px-4 py-4 sm:px-6"
          >
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher un film, une série, un anime, une chaîne ou un match…"
                className="w-full rounded-xl border border-white/[0.1] bg-[#07070A] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-white/40 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-white/[0.08] bg-[#07070A] p-1">
              {(
                [
                  { id: 'all', label: 'Tout' },
                  { id: 'films', label: 'Films' },
                  { id: 'series', label: 'Séries' },
                  { id: 'animes', label: 'Animes' },
                  { id: 'live', label: 'TV & Sport' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSearchScope(opt.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    searchScope === opt.id
                      ? 'bg-white text-black'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={searchLoading || !searchQuery.trim()}
              className="min-h-[40px] rounded-xl bg-white px-5 py-2 text-xs font-semibold text-black transition-colors hover:bg-zinc-200 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {searchLoading ? 'Recherche…' : 'Lancer'}
            </button>

            {searchResults !== null && (
              <button
                type="button"
                onClick={clearSearch}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.1] px-3 py-2 text-xs font-medium text-zinc-300 hover:text-white whitespace-nowrap shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                <span>Effacer</span>
              </button>
            )}
          </form>
        </div>
      )}

      {/* Main Content Container (padded bottom for fixed BottomNav) */}
      <main className="relative z-10 mx-auto max-w-[1440px] px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
        {detailLoading ? (
          <div className="flex min-h-[420px] flex-col items-center justify-center gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-white" />
            <p className="text-sm text-zinc-400">Chargement de la fiche et des épisodes…</p>
          </div>
        ) : detailError ? (
          <div className="mx-auto my-12 flex max-w-md flex-col items-center gap-4 rounded-2xl border border-white/[0.08] bg-[#111217] p-8 text-center">
            <AlertCircle className="h-8 w-8 text-amber-500" />
            <p className="text-sm font-medium text-white">{detailError}</p>
            <button
              type="button"
              onClick={() => setDetailError(null)}
              className="min-h-[40px] rounded-xl bg-white px-5 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
            >
              Retour
            </button>
          </div>
        ) : selectedDetail ? (
          <MediaDetailView
            key={selectedDetail.id}
            detail={selectedDetail}
            inWatchlist={isInWatchlist(selectedDetail.id)}
            onToggleWatchlist={() => toggleWatchlist(detailToCard(selectedDetail))}
            playlists={playlists}
            onToggleInPlaylist={(playlistId) =>
              toggleInPlaylist(playlistId, detailToCard(selectedDetail))
            }
            onCreatePlaylistWithItem={(name) =>
              createPlaylist(name, detailToCard(selectedDetail))
            }
            onBack={() => setSelectedDetail(null)}
            onPlay={(title, subtitle, playRef) =>
              startPlayback(title, subtitle, playRef, detailToCard(selectedDetail))
            }
            onSelectRecommendation={openDetail}
          />
        ) : searchResults !== null ? (
          <section className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  Résultats pour « {searchQuery} »
                </h1>
                <p className="font-mono-tabular text-xs text-zinc-400">
                  {searchResults.length} résultat{searchResults.length > 1 ? 's' : ''} trouvé
                  {searchResults.length > 1 ? 's' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={clearSearch}
                className="min-h-[40px] rounded-xl border border-white/[0.1] px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white"
              >
                Fermer la recherche
              </button>
            </div>

            {searchLoading ? (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div
                    key={i}
                    className="aspect-[2/3] animate-pulse rounded-xl bg-[#13141A]"
                  />
                ))}
              </div>
            ) : searchResults.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#111217] p-12 text-center">
                <p className="text-sm font-medium text-zinc-300">
                  Aucun titre ou chaîne trouvé pour cette recherche.
                </p>
              </div>
            ) : (
              <MediaCardGrid items={searchResults} onSelect={openDetail} />
            )}
          </section>
        ) : bottomTab === 'favorites' ? (
          <FavoritesView
            items={watchlist}
            onSelect={openDetail}
            onRemove={removeFromWatchlist}
            onExplore={() => handleSelectNav('home')}
          />
        ) : bottomTab === 'playlists' ? (
          <PlaylistsView
            playlists={playlists}
            onCreatePlaylist={(name) => createPlaylist(name)}
            onRenamePlaylist={renamePlaylist}
            onDeletePlaylist={deletePlaylist}
            onRemoveItem={removeFromPlaylist}
            onSelectCard={openDetail}
            onExplore={() => handleSelectNav('home')}
          />
        ) : bottomTab === 'profile' ? (
          <ProfileView
            profileName={profile.name}
            historyCount={history.length}
            favoritesCount={watchlist.length}
            playlistsCount={playlists.length}
            onUpdateName={updateProfileName}
            onClearHistory={clearHistory}
            onResetAll={resetAllData}
          />
        ) : activeTab === 'home' ? (
          /* Cinex-Style Curated Streaming Home View */
          homeLoading ? (
            <div className="space-y-10 pb-12">
              <div className="h-[380px] w-full animate-pulse rounded-2xl bg-[#13141A] sm:h-[430px] lg:h-[500px]" />
              {Array.from({ length: 3 }).map((_, row) => (
                <div key={row} className="space-y-4">
                  <div className="h-6 w-64 animate-pulse rounded bg-[#181922]" />
                  <div className="flex gap-4 overflow-hidden">
                    {Array.from({ length: 7 }).map((__, col) => (
                      <div
                        key={col}
                        className="aspect-[2/3] w-[144px] shrink-0 animate-pulse rounded-xl bg-[#13141A] sm:w-[168px] md:w-[186px]"
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : homeError || !homeFeed ? (
            <div className="mx-auto my-12 flex max-w-md flex-col items-center gap-4 rounded-2xl border border-white/[0.08] bg-[#111217] p-8 text-center">
              <AlertCircle className="h-8 w-8 text-amber-500" />
              <p className="text-sm text-zinc-300">
                {homeError || 'Impossible de charger la sélection.'}
              </p>
              <button
                type="button"
                onClick={loadHomeFeed}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-white px-5 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Réessayer</span>
              </button>
            </div>
          ) : (
            <div className="space-y-10 pb-8">
              {/* 1. Hero Spotlight Carousel */}
              <SpotlightHero
                items={homeFeed.spotlight}
                activeIndex={spotlightIndex}
                onChangeIndex={setSpotlightIndex}
                onSelect={openDetail}
                isInWatchlist={isInWatchlist}
                onToggleWatchlist={toggleWatchlist}
              />

              {/* 2. Weekly Top Rail */}
              <MediaRail
                title="Les plus regardés cette semaine"
                items={homeFeed.trending.map((card) => ({ card }))}
                actionLabel="Tout voir"
                onAction={() => handleSelectNav('films', 'films:trending')}
                onSelect={openDetail}
              />

              {/* 3. Dynamic "Parce que vous avez regardé X" Rail */}
              {becauseAnchor && (
                <MediaRail
                  title={`Parce que vous avez regardé ${becauseAnchor.title}`}
                  items={becauseAnchor.items.map((card) => ({ card }))}
                  onSelect={openDetail}
                />
              )}

              {/* 4. Reprendre avec {Pseudo} */}
              {history.length > 0 && (
                <MediaRail
                  title={`Reprendre avec ${profile.name}`}
                  items={history.map((entry) => ({
                    card: entry.card,
                    progress: entry.progress,
                    episodeLabel: entry.episodeLabel,
                  }))}
                  actionLabel="Tout effacer"
                  onAction={clearHistory}
                  onSelect={handleResumeCard}
                  onRemoveItem={removeFromHistory}
                />
              )}

              {/* 5. Ma Liste / Favoris */}
              {watchlist.length > 0 && (
                <MediaRail
                  title="Favoris"
                  items={watchlist.map((card) => ({ card }))}
                  actionLabel="Tout voir"
                  onAction={() => handleSelectBottomTab('favorites')}
                  onSelect={openDetail}
                />
              )}

              {/* 6. Nouveautés Cinéma */}
              <MediaRail
                title="Nouveautés Cinéma"
                items={homeFeed.cinema.map((card) => ({ card }))}
                actionLabel="Tout voir"
                onAction={() => handleSelectNav('films', 'films:recent')}
                onSelect={openDetail}
              />

              {/* 7. Sport & Chaînes en direct */}
              <MediaRail
                title="Sport & Chaînes en direct"
                horizontal
                items={homeFeed.live.map((card) => ({ card }))}
                actionLabel="Tout voir"
                onAction={() => handleSelectNav('live')}
                onSelect={openDetail}
              />

              {/* 8. Animes du moment */}
              <MediaRail
                title="Animes du moment"
                items={homeFeed.animes.map((card) => ({ card }))}
                actionLabel="Tout voir"
                onAction={() => handleSelectNav('animes')}
                onSelect={openDetail}
              />
            </div>
          )
        ) : (
          /* Clean Content Section Browser (Films / Séries / Animes / TV & Sport) */
          <section className="space-y-7 pb-12">
            {/* Section Toolbar: Clean Heading & Category Switcher (No source names/domains) */}
            <div className="space-y-4 border-b border-white/[0.08] pb-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {currentSection?.label || 'Catalogue'}
                </h1>

                {currentSection && currentSection.categories.length > 0 && (
                  <div className="relative">
                    <select
                      aria-label="Catégorie"
                      value={activeCategory}
                      onChange={(e) => handleSelectCategory(e.target.value)}
                      className="min-h-[40px] appearance-none rounded-xl border border-white/[0.1] bg-[#13141A] py-2 pl-4 pr-10 text-xs font-medium text-zinc-200 focus:border-white/40 focus:outline-none"
                    >
                      {currentSection.categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  </div>
                )}
              </div>

              {currentSection && (
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
                  {currentSection.categories.slice(0, 12).map((cat) => {
                    const isActive = cat.id === activeCategory;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleSelectCategory(cat.id)}
                        className={`min-h-[36px] rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'bg-white text-black'
                            : 'bg-[#13141A] text-zinc-400 hover:bg-[#1B1D26] hover:text-zinc-100'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Catalog Viewport */}
            {catalogLoading ? (
              <div
                className={
                  isHorizontalGrid
                    ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
                    : 'grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
                }
              >
                {Array.from({ length: isHorizontalGrid ? 8 : 18 }).map((_, i) => (
                  <div
                    key={i}
                    className={`animate-pulse rounded-xl bg-[#13141A] ${
                      isHorizontalGrid ? 'aspect-video' : 'aspect-[2/3]'
                    }`}
                  />
                ))}
              </div>
            ) : catalogError ? (
              <div className="mx-auto my-12 flex max-w-md flex-col items-center gap-4 rounded-2xl border border-white/[0.08] bg-[#111217] p-8 text-center">
                <AlertCircle className="h-8 w-8 text-amber-500" />
                <p className="text-sm text-zinc-300">{catalogError}</p>
                <button
                  type="button"
                  onClick={() =>
                    activeSectionId && loadCatalog(activeSectionId, activeCategory, 1, false)
                  }
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-white px-5 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Réessayer</span>
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#111217] p-12 text-center">
                <p className="text-sm text-zinc-400">
                  Aucun contenu disponible dans cette catégorie pour le moment.
                </p>
              </div>
            ) : (
              <>
                <MediaCardGrid
                  items={items}
                  horizontal={isHorizontalGrid}
                  onSelect={openDetail}
                />

                {hasNext && activeSectionId && (
                  <div className="flex justify-center pt-4">
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() =>
                        loadCatalog(activeSectionId, activeCategory, page + 1, true)
                      }
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.12] bg-[#13141A] px-6 py-2.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-white/30 hover:text-white disabled:opacity-50"
                    >
                      {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>{loadingMore ? 'Chargement…' : 'Charger plus'}</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </main>

      {/* Automatic PWA Install Proposal Banner */}
      <PWAInstallPrompt />

      {/* Fixed Bottom Navigation Bar */}
      <BottomNav activeTab={bottomTab} onSelect={handleSelectBottomTab} />

      {/* Video Player Overlay / Floating Preview */}
      {playerState?.open && (
        <VideoPlayerModal
          title={playerState.title}
          subtitle={playerState.subtitle}
          isLive={playerState.isLive}
          streams={playerState.streams}
          loading={playerState.loading}
          error={playerState.error}
          onMinimizedChange={setPlayerMinimized}
          onProgress={(percent) => {
            if (playerState.card?.id) {
              updateProgress(playerState.card.id, percent);
            }
          }}
          onRetry={() =>
            startPlayback(
              playerState.title,
              playerState.subtitle,
              playerState.playRef,
              playerState.card
            )
          }
          onClose={() => {
            setPlayerState(null);
            setPlayerMinimized(false);
          }}
        />
      )}
      </div>
    </PullToRefresh>
  );
}
