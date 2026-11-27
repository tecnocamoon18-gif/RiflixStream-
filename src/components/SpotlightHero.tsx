import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Play, Plus } from 'lucide-react';
import type { MediaCard } from '../types';
import { MediaImage } from './MediaImage';

interface SpotlightHeroProps {
  items: MediaCard[];
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  onSelect: (card: MediaCard) => void;
  isInWatchlist: (cardId: string) => boolean;
  onToggleWatchlist: (card: MediaCard) => void;
}

const TYPE_LABELS: Record<string, string> = {
  movie: 'Film',
  tv: 'Série',
  anime: 'Anime',
  anime_movie: 'Film Anime',
  live: 'Direct',
};

export function SpotlightHero({
  items,
  activeIndex,
  onChangeIndex,
  onSelect,
  isInWatchlist,
  onToggleWatchlist,
}: SpotlightHeroProps) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (items.length <= 1 || paused) return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = setInterval(() => {
      onChangeIndex((activeIndex + 1) % items.length);
    }, 8000);
    return () => clearInterval(timer);
  }, [items.length, activeIndex, paused, onChangeIndex]);

  if (items.length === 0) return null;

  const current = items[activeIndex % items.length] || items[0];
  const saved = isInWatchlist(current.id);
  const metaParts = [
    TYPE_LABELS[current.type] || 'Titre',
    current.year ? String(current.year) : undefined,
    current.score ? `${current.score.toFixed(1)}/10` : undefined,
    current.quality,
  ].filter(Boolean);

  return (
    <section
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-label="À la une"
    >
      <div className="group relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111217]">
        {/* Widescreen Backdrop */}
        <div className="relative h-[380px] w-full sm:h-[430px] lg:h-[500px]">
          <MediaImage
            key={current.id}
            src={current.backdropUrl || current.posterUrl}
            alt={current.title}
            isLive
            fallbackTitle={current.title}
            className="h-full w-full object-cover object-center transition-opacity duration-300"
          />

          {/* Scrims for crisp WCAG AA legibility */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07070A] via-[#07070A]/55 to-black/20" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#07070A]/90 via-[#07070A]/45 to-transparent" />

          {/* Hero Content Overlay */}
          <div className="absolute inset-x-0 bottom-0 flex flex-col justify-end p-6 sm:p-9 lg:p-12">
            <div className="max-w-2xl space-y-3.5">
              {metaParts.length > 0 && (
                <p className="font-mono-tabular text-xs font-medium text-zinc-300">
                  {metaParts.join(' · ')}
                </p>
              )}

              <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl [text-wrap:balance]">
                {current.title}
              </h1>

              {current.overview && (
                <p className="line-clamp-2 max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-[15px]">
                  {current.overview}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onSelect(current)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-6 py-2.5 text-sm font-semibold text-black transition-transform hover:bg-zinc-100 active:scale-[0.98] whitespace-nowrap shrink-0"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Regarder</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleWatchlist(current)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-5 py-2.5 text-sm font-medium text-white backdrop-blur-md transition-colors hover:bg-white/20 whitespace-nowrap shrink-0"
                >
                  {saved ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  <span>{saved ? 'Dans ma liste' : 'Ma Liste'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Subtle Desktop Prev/Next Chevrons */}
          {items.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Diapositive précédente"
                onClick={() => onChangeIndex((activeIndex - 1 + items.length) % items.length)}
                className="absolute left-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white/85 backdrop-blur-sm transition-opacity hover:bg-black/75 hover:text-white md:flex md:opacity-0 md:group-hover:opacity-100"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label="Diapositive suivante"
                onClick={() => onChangeIndex((activeIndex + 1) % items.length)}
                className="absolute right-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white/85 backdrop-blur-sm transition-opacity hover:bg-black/75 hover:text-white md:flex md:opacity-0 md:group-hover:opacity-100"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Cinex-style Centered Carousel Indicators (— • • • • •) */}
      {items.length > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2" role="tablist" aria-label="Sélection à la une">
          {items.map((item, idx) => {
            const isActive = idx === activeIndex % items.length;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`Afficher ${item.title}`}
                onClick={() => onChangeIndex(idx)}
                className="flex h-6 items-center px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all duration-200 ${
                    isActive ? 'w-7 bg-white' : 'w-1.5 bg-white/30 hover:bg-white/60'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
