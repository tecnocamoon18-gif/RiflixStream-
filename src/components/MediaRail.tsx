import { useRef } from 'react';
import { ChevronLeft, ChevronRight, Play, Trash2 } from 'lucide-react';
import type { MediaCard } from '../types';
import { MediaImage } from './MediaImage';

export interface RailItem {
  card: MediaCard;
  progress?: number;
  episodeLabel?: string;
}

interface MediaRailProps {
  title: string;
  items: RailItem[];
  horizontal?: boolean;
  actionLabel?: string;
  onAction?: () => void;
  onSelect: (card: MediaCard) => void;
  onRemoveItem?: (cardId: string) => void;
}

export function MediaRail({
  title,
  items,
  horizontal = false,
  actionLabel,
  onAction,
  onSelect,
  onRemoveItem,
}: MediaRailProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const uniqueItems = items.filter(
    (entry, idx, arr) => arr.findIndex((x) => x.card.id === entry.card.id) === idx
  );

  if (uniqueItems.length === 0) return null;

  const scrollByAmount = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const distance = Math.max(320, Math.round(el.clientWidth * 0.78));
    el.scrollBy({ left: dir * distance, behavior: 'smooth' });
  };

  return (
    <section className="space-y-4">
      {/* Cinex Section Header Row */}
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-display text-lg font-bold tracking-tight text-white sm:text-xl md:text-2xl">
          {title}
        </h2>

        <div className="flex items-center gap-3 shrink-0">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="text-xs font-medium text-zinc-400 transition-colors hover:text-white whitespace-nowrap"
            >
              {actionLabel}
            </button>
          )}

          <div className="hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              aria-label={`Défiler ${title} vers la gauche`}
              onClick={() => scrollByAmount(-1)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-[#14151B] text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label={`Défiler ${title} vers la droite`}
              onClick={() => scrollByAmount(1)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-[#14151B] text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Snapping Rail — clean edge-to-edge Cinex posters */}
      <div
        ref={scrollerRef}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3.5 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:gap-4 sm:px-6"
      >
        {uniqueItems.map(({ card, progress, episodeLabel }) => {
          const isLandscape = horizontal || card.type === 'live';
          const showProgress = typeof progress === 'number';

          return (
            <div
              key={card.id}
              className={`group relative shrink-0 snap-start ${
                isLandscape
                  ? 'w-[248px] sm:w-[276px] md:w-[300px]'
                  : 'w-[144px] sm:w-[168px] md:w-[186px] lg:w-[196px]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelect(card)}
                className="relative block w-full overflow-hidden rounded-xl bg-[#13141A] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <div
                  className={`relative w-full overflow-hidden ${
                    isLandscape ? 'aspect-video' : 'aspect-[2/3]'
                  }`}
                >
                  <MediaImage
                    src={card.posterUrl}
                    alt={card.title}
                    isLive={card.type === 'live'}
                    fallbackTitle={card.title}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
                  />

                  {/* Subtle bottom hover gradient + title reveal for portrait posters */}
                  {!isLandscape && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/20 to-transparent p-3 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                      <p className="line-clamp-2 text-xs font-semibold leading-snug text-white">
                        {card.title}
                      </p>
                      {(episodeLabel || card.year || card.quality) && (
                        <p className="mt-0.5 font-mono-tabular text-[11px] text-zinc-300 truncate">
                          {episodeLabel || [card.year, card.quality].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Center subtle play affordance on hover */}
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-black shadow-lg">
                      <Play className="h-4 w-4 fill-current translate-x-[1px]" />
                    </div>
                  </div>

                  {/* Cinex-style Red Playback Progress Bar at bottom edge of poster */}
                  {showProgress && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/25">
                      <div
                        className="h-full bg-red-600"
                        style={{ width: `${Math.max(6, Math.min(100, progress))}%` }}
                      />
                    </div>
                  )}
                </div>
              </button>

              {/* Top-right circular Trash button for "Reprendre la lecture" (matches Cinex screenshot 2) */}
              {onRemoveItem && (
                <button
                  type="button"
                  aria-label={`Retirer ${card.title} de l'historique`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveItem(card.id);
                  }}
                  className="absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-zinc-200 backdrop-blur-sm transition-colors hover:bg-red-600 hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}

              {/* Clean unboxed caption strictly for landscape TV/Sport tiles where poster text isn't embedded */}
              {isLandscape && (
                <div className="mt-2 px-0.5">
                  <p className="line-clamp-1 text-sm font-semibold text-zinc-100 group-hover:text-white">
                    {card.title}
                  </p>
                  {(card.competition || card.isLive || card.dayLabel) && (
                    <p className="mt-0.5 font-mono-tabular line-clamp-1 text-xs text-zinc-400">
                      {[
                        card.isLive ? 'En direct' : undefined,
                        card.competition,
                        !card.isLive ? card.dayLabel : undefined,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
