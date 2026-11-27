import { Heart, Trash2 } from 'lucide-react';
import type { MediaCard } from '../types';
import { MediaImage } from './MediaImage';

interface FavoritesViewProps {
  items: MediaCard[];
  onSelect: (card: MediaCard) => void;
  onRemove: (cardId: string) => void;
  onExplore: () => void;
}

export function FavoritesView({
  items,
  onSelect,
  onRemove,
  onExplore,
}: FavoritesViewProps) {
  return (
    <section className="space-y-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Favoris
          </h1>
          <p className="mt-1 font-mono-tabular text-xs text-zinc-400">
            {items.length} titre{items.length > 1 ? 's' : ''} enregistré{items.length > 1 ? 's' : ''}
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="mx-auto my-10 flex max-w-md flex-col items-center gap-4 rounded-2xl border border-white/[0.08] bg-[#111217] p-10 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-300">
            <Heart className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <p className="font-display text-base font-semibold text-white">
              Aucun favori pour le moment
            </p>
            <p className="text-xs leading-relaxed text-zinc-400">
              Ajoutez des films, séries, animes ou chaînes à votre liste pour les retrouver ici instantanément.
            </p>
          </div>
          <button
            type="button"
            onClick={onExplore}
            className="min-h-[42px] rounded-xl bg-white px-5 py-2 text-xs font-semibold text-black transition-colors hover:bg-zinc-200 whitespace-nowrap"
          >
            Découvrir le catalogue
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {items.map((item) => {
            const isLive = item.type === 'live';
            return (
              <div
                key={item.id}
                className="group relative flex flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-[#111217] transition-transform duration-150 hover:-translate-y-0.5 hover:border-white/20"
              >
                <button
                  type="button"
                  onClick={() => onSelect(item)}
                  className="flex flex-1 flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <div
                    className={`relative w-full overflow-hidden bg-[#0D0E12] ${
                      isLive ? 'aspect-video' : 'aspect-[2/3]'
                    }`}
                  >
                    <MediaImage
                      src={item.posterUrl}
                      alt={item.title}
                      isLive={isLive}
                      fallbackTitle={item.title}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="p-3">
                    <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-zinc-100 group-hover:text-white">
                      {item.title}
                    </h3>
                    {(item.year || item.quality || item.isLive) && (
                      <p className="mt-1 font-mono-tabular text-xs text-zinc-400 truncate">
                        {[item.isLive ? 'En direct' : item.year, item.quality]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  aria-label={`Retirer ${item.title} des favoris`}
                  onClick={() => onRemove(item.id)}
                  className="absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-zinc-200 backdrop-blur-sm transition-colors hover:bg-red-600 hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
