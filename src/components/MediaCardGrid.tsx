import { Play } from 'lucide-react';
import type { MediaCard } from '../types';
import { MediaImage } from './MediaImage';

interface MediaCardGridProps {
  items: MediaCard[];
  horizontal?: boolean;
  onSelect: (card: MediaCard) => void;
}

const TYPE_LABELS: Record<string, string> = {
  movie: 'Film',
  tv: 'Série',
  anime: 'Anime',
  anime_movie: 'Film Anime',
  live: 'Direct',
};

export function MediaCardGrid({
  items,
  horizontal = false,
  onSelect,
}: MediaCardGridProps) {
  const gridClass = horizontal
    ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5'
    : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5';

  const uniqueItems = items.filter(
    (item, idx, arr) => arr.findIndex((x) => x.id === item.id) === idx
  );

  return (
    <div className={gridClass}>
      {uniqueItems.map((item) => {
        const isLandscape = horizontal || item.type === 'live';
        const metaParts = [
          item.isLive && item.type === 'live' ? 'En direct' : TYPE_LABELS[item.type],
          item.year ? String(item.year) : undefined,
          item.quality,
          item.language,
          item.score ? `${item.score.toFixed(1)}/10` : undefined,
          item.competition,
          !item.isLive && item.dayLabel ? item.dayLabel : undefined,
        ].filter(Boolean);

        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item)}
            className="group flex flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-[#111217] text-left transition-transform duration-150 hover:-translate-y-0.5 hover:border-white/[0.2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <div
              className={`relative w-full overflow-hidden bg-[#0D0E12] ${
                isLandscape ? 'aspect-video' : 'aspect-[2/3]'
              }`}
            >
              <MediaImage
                src={item.posterUrl}
                alt={item.title}
                isLive={item.type === 'live'}
                fallbackTitle={item.title}
                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
              <div className="pointer-events-none absolute bottom-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-white text-black opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100">
                <Play className="h-4 w-4 fill-current translate-x-[0.5px]" />
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-1.5 p-3">
              <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-zinc-100 group-hover:text-white">
                {item.title}
              </h3>
              {metaParts.length > 0 && (
                <p className="font-mono-tabular line-clamp-1 text-xs text-zinc-400">
                  {metaParts.join(' · ')}
                </p>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
