import { FormEvent, useMemo, useState } from 'react';
import { ArrowLeft, Check, ExternalLink, Heart, ListPlus, Play, Plus } from 'lucide-react';
import type { PlaylistItem } from '../hooks/useLibraryState';
import type { EpisodeItem, MediaCard, MediaDetail } from '../types';
import { MediaCardGrid } from './MediaCardGrid';
import { MediaImage } from './MediaImage';

interface MediaDetailViewProps {
  detail: MediaDetail;
  inWatchlist?: boolean;
  onToggleWatchlist?: () => void;
  playlists?: PlaylistItem[];
  onToggleInPlaylist?: (playlistId: string) => void;
  onCreatePlaylistWithItem?: (name: string) => void;
  onBack: () => void;
  onPlay: (title: string, subtitle: string | undefined, playRef: string) => void;
  onSelectRecommendation: (card: MediaCard) => void;
}

export function MediaDetailView({
  detail,
  inWatchlist = false,
  onToggleWatchlist,
  playlists = [],
  onToggleInPlaylist,
  onCreatePlaylistWithItem,
  onBack,
  onPlay,
  onSelectRecommendation,
}: MediaDetailViewProps) {
  const seasons = useMemo(() => {
    const set = new Set<number>();
    for (const ep of detail.episodes || []) set.add(ep.season);
    return [...set].sort((a, b) => a - b);
  }, [detail.episodes]);

  const [selectedSeason, setSelectedSeason] = useState<number>(() => seasons[0] || 1);
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const visibleEpisodes = useMemo(() => {
    return (detail.episodes || []).filter((ep) => ep.season === selectedSeason);
  }, [detail.episodes, selectedSeason]);

  const metaLine = [
    detail.year ? String(detail.year) : undefined,
    detail.duration ? `${detail.duration} min` : undefined,
    detail.score ? `${detail.score.toFixed(1)}/10` : undefined,
    detail.contentRating,
    detail.status,
  ]
    .filter(Boolean)
    .join(' · ');

  const handlePrimaryPlay = () => {
    if (detail.playRef) {
      onPlay(detail.title, metaLine || undefined, detail.playRef);
      return;
    }
    const firstEp = detail.episodes?.[0];
    if (firstEp) {
      onPlay(
        detail.title,
        `S${String(firstEp.season).padStart(2, '0')}E${String(firstEp.episode).padStart(2, '0')} · ${firstEp.title}`,
        firstEp.playRef
      );
    }
  };

  const handleEpisodePlay = (ep: EpisodeItem) => {
    onPlay(
      detail.title,
      `S${String(ep.season).padStart(2, '0')}E${String(ep.episode).padStart(2, '0')} · ${ep.title}`,
      ep.playRef
    );
  };

  const handleCreatePlaylist = (e: FormEvent) => {
    e.preventDefault();
    const name = newPlaylistName.trim();
    if (!name || !onCreatePlaylistWithItem) return;
    onCreatePlaylistWithItem(name);
    setNewPlaylistName('');
  };

  return (
    <div className="space-y-10 pb-12">
      {/* Back navigation */}
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/[0.1] bg-[#13141A] px-4 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Retour</span>
        </button>
      </div>

      {/* Hero Detail Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111217]">
        {detail.backdropUrl && (
          <div className="absolute inset-0">
            <MediaImage
              src={detail.backdropUrl}
              alt={detail.title}
              isLive={detail.type === 'live'}
              className="h-full w-full object-cover opacity-35"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#07070A] via-[#07070A]/90 to-[#07070A]/60" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#111217] via-transparent to-transparent" />
          </div>
        )}

        <div className="relative flex flex-col gap-8 p-6 md:flex-row md:items-start md:p-10">
          <div
            className={`shrink-0 overflow-hidden rounded-xl border border-white/[0.1] bg-[#07070A] shadow-xl ${
              detail.type === 'live' ? 'w-full md:w-80 aspect-video' : 'w-44 md:w-60 aspect-[2/3]'
            }`}
          >
            <MediaImage
              src={detail.posterUrl}
              alt={detail.title}
              isLive={detail.type === 'live'}
              fallbackTitle={detail.title}
              className="h-full w-full object-cover"
            />
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <h1 className="max-w-3xl font-display text-3xl font-bold tracking-tight text-white md:text-4xl [text-wrap:balance]">
              {detail.title}
            </h1>

            {metaLine && (
              <p className="font-mono-tabular text-sm text-slate-300">{metaLine}</p>
            )}

            {detail.genres.length > 0 && (
              <p className="text-xs font-medium text-slate-400">
                {detail.genres.join(' · ')}
              </p>
            )}

            {detail.plot && (
              <p className="max-w-2xl text-sm leading-relaxed text-slate-300 md:text-[15px]">
                {detail.plot}
              </p>
            )}

            <div className="relative flex flex-wrap items-center gap-3 pt-2">
              {(detail.playRef || (detail.episodes && detail.episodes.length > 0)) && (
                <button
                  type="button"
                  onClick={handlePrimaryPlay}
                  className="inline-flex min-h-[44px] items-center gap-2.5 rounded-xl bg-white px-6 py-2.5 text-sm font-semibold text-black transition-transform hover:bg-zinc-100 active:scale-[0.98] whitespace-nowrap shrink-0"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>
                    {detail.type === 'live'
                      ? 'Regarder le direct'
                      : detail.episodes && detail.episodes.length > 0
                        ? 'Lancer le premier épisode'
                        : 'Regarder'}
                  </span>
                </button>
              )}

              {onToggleWatchlist && (
                <button
                  type="button"
                  onClick={onToggleWatchlist}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    inWatchlist
                      ? 'border-white/30 bg-white/15 text-white'
                      : 'border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]'
                  }`}
                >
                  <Heart className={`h-4 w-4 ${inWatchlist ? 'fill-current text-red-500' : ''}`} />
                  <span>{inWatchlist ? 'Favori' : 'Favoris'}</span>
                </button>
              )}

              {onToggleInPlaylist && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setPlaylistMenuOpen((prev) => !prev)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12] whitespace-nowrap shrink-0"
                  >
                    <ListPlus className="h-4 w-4" />
                    <span>Playlist</span>
                  </button>

                  {playlistMenuOpen && (
                    <div className="absolute left-0 top-full z-30 mt-2 w-64 rounded-xl border border-white/[0.12] bg-[#13141A] p-3 shadow-2xl">
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Ajouter à une playlist
                      </p>

                      {playlists.length > 0 && (
                        <div className="mb-3 max-h-40 space-y-1 overflow-y-auto">
                          {playlists.map((pl) => {
                            const checked = pl.items.some((c) => c.id === detail.id);
                            return (
                              <button
                                key={pl.id}
                                type="button"
                                onClick={() => onToggleInPlaylist(pl.id)}
                                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-zinc-200 transition-colors hover:bg-white/[0.06]"
                              >
                                <span className="truncate">{pl.name}</span>
                                {checked && <Check className="h-3.5 w-3.5 shrink-0 text-white" />}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {onCreatePlaylistWithItem && (
                        <form onSubmit={handleCreatePlaylist} className="flex items-center gap-1.5 border-t border-white/[0.08] pt-2.5">
                          <input
                            type="text"
                            value={newPlaylistName}
                            onChange={(e) => setNewPlaylistName(e.target.value)}
                            placeholder="Nouvelle playlist…"
                            maxLength={40}
                            className="min-h-[34px] min-w-0 flex-1 rounded-lg border border-white/[0.1] bg-[#07070A] px-2.5 py-1 text-xs text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={!newPlaylistName.trim()}
                            aria-label="Créer et ajouter"
                            className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg bg-white text-black hover:bg-zinc-200 disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              )}

              {detail.trailerUrl && (
                <a
                  href={detail.trailerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.1] whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Bande-annonce</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Episodes Section */}
      {detail.episodes && detail.episodes.length > 0 && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
            <h2 className="font-display text-xl font-semibold text-white">Épisodes</h2>
            {seasons.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#121620] p-1 border border-white/[0.08]">
                {seasons.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSelectedSeason(s)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      selectedSeason === s
                        ? 'bg-white text-black'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Saison {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {visibleEpisodes.map((ep, idx) => (
              <button
                key={`${ep.id}-${idx}`}
                type="button"
                onClick={() => handleEpisodePlay(ep)}
                className="group flex items-start gap-4 rounded-xl border border-white/[0.08] bg-[#13141A] p-3 text-left transition-colors hover:border-white/25 hover:bg-[#191B22]"
              >
                <div className="relative aspect-video w-36 shrink-0 overflow-hidden rounded-lg bg-[#07070A]">
                  <MediaImage
                    src={ep.posterUrl}
                    alt={ep.title}
                    className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                    <Play className="h-5 w-5 fill-current text-white" />
                  </div>
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-xs font-semibold text-white">
                      S{String(ep.season).padStart(2, '0')}E{String(ep.episode).padStart(2, '0')}
                    </span>
                    {ep.runtime && (
                      <span className="font-mono-tabular text-xs text-slate-500">
                        {ep.runtime} min
                      </span>
                    )}
                  </div>
                  <h3 className="truncate text-sm font-semibold text-slate-100 group-hover:text-white">
                    {ep.title}
                  </h3>
                  {ep.overview && (
                    <p className="line-clamp-2 text-xs leading-relaxed text-slate-400">
                      {ep.overview}
                    </p>
                  )}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Cast Section */}
      {detail.cast.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-white">Distribution</h2>
          <div className="flex gap-4 overflow-x-auto pb-2">
            {detail.cast.slice(0, 14).map((actor, idx) => (
              <div
                key={`${actor.name}-${idx}`}
                className="w-28 shrink-0 space-y-2 text-left"
              >
                <div className="aspect-[3/4] w-full overflow-hidden rounded-lg border border-white/[0.08] bg-[#121620]">
                  <MediaImage
                    src={actor.profileUrl}
                    alt={actor.name}
                    fallbackTitle={actor.name}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div>
                  <p className="truncate text-xs font-semibold text-slate-200">{actor.name}</p>
                  {actor.character && (
                    <p className="truncate text-[11px] text-slate-500">{actor.character}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recommendations Section */}
      {detail.recommendations && detail.recommendations.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-white">Titres similaires</h2>
          <MediaCardGrid
            items={detail.recommendations}
            onSelect={onSelectRecommendation}
          />
        </section>
      )}
    </div>
  );
}
