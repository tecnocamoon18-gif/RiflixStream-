import { FormEvent, useEffect, useState } from 'react';
import { Check, ListVideo, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { PlaylistItem } from '../hooks/useLibraryState';
import type { MediaCard } from '../types';
import { MediaImage } from './MediaImage';

interface PlaylistsViewProps {
  playlists: PlaylistItem[];
  onCreatePlaylist: (name: string) => PlaylistItem | null;
  onRenamePlaylist: (id: string, name: string) => void;
  onDeletePlaylist: (id: string) => void;
  onRemoveItem: (playlistId: string, cardId: string) => void;
  onSelectCard: (card: MediaCard) => void;
  onExplore: () => void;
}

export function PlaylistsView({
  playlists,
  onCreatePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onRemoveItem,
  onSelectCard,
  onExplore,
}: PlaylistsViewProps) {
  const [newName, setNewName] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(() => playlists[0]?.id ?? null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  useEffect(() => {
    if (playlists.length === 0) {
      setSelectedId(null);
    } else if (!selectedId || !playlists.some((p) => p.id === selectedId)) {
      setSelectedId(playlists[0].id);
    }
  }, [playlists, selectedId]);

  const activePlaylist = playlists.find((p) => p.id === selectedId) || null;

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    const created = onCreatePlaylist(newName);
    if (created) {
      setNewName('');
      setSelectedId(created.id);
    }
  };

  const commitRename = (id: string) => {
    if (editValue.trim()) {
      onRenamePlaylist(id, editValue);
    }
    setEditingId(null);
  };

  return (
    <section className="space-y-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Playlists
          </h1>
          <p className="mt-1 font-mono-tabular text-xs text-zinc-400">
            {playlists.length} playlist{playlists.length > 1 ? 's' : ''} personnalisée
            {playlists.length > 1 ? 's' : ''}
          </p>
        </div>

        <form onSubmit={handleCreate} className="flex w-full max-w-sm items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nouvelle playlist…"
            maxLength={40}
            className="min-h-[40px] flex-1 rounded-xl border border-white/[0.1] bg-[#111217] px-3.5 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white/40 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black transition-colors hover:bg-zinc-200 disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Créer</span>
          </button>
        </form>
      </div>

      {playlists.length === 0 ? (
        <div className="mx-auto my-10 flex max-w-md flex-col items-center gap-4 rounded-2xl border border-white/[0.08] bg-[#111217] p-10 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-300">
            <ListVideo className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <p className="font-display text-base font-semibold text-white">
              Aucune playlist créée
            </p>
            <p className="text-xs leading-relaxed text-zinc-400">
              Créez des playlists thématiques (Soirée Ciné, Animes à voir, Chaînes TV) puis ajoutez des titres depuis leur fiche.
            </p>
          </div>
          <button
            type="button"
            onClick={onExplore}
            className="min-h-[42px] rounded-xl bg-white px-5 py-2 text-xs font-semibold text-black transition-colors hover:bg-zinc-200 whitespace-nowrap"
          >
            Parcourir le catalogue
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Playlist Selector Strip */}
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
            {playlists.map((pl) => {
              const isSelected = pl.id === activePlaylist?.id;
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => setSelectedId(pl.id)}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-white text-black font-semibold'
                      : 'border border-white/[0.08] bg-[#111217] text-zinc-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <span>{pl.name}</span>
                  <span
                    className={`font-mono-tabular text-[11px] ${
                      isSelected ? 'text-black/70' : 'text-zinc-500'
                    }`}
                  >
                    {pl.items.length}
                  </span>
                </button>
              );
            })}
          </div>

          {activePlaylist && (
            <div className="space-y-5">
              {/* Active Playlist Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#111217] px-4 py-3">
                {editingId === activePlaylist.id ? (
                  <div className="flex flex-1 items-center gap-2">
                    <input
                      type="text"
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename(activePlaylist.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      autoFocus
                      maxLength={40}
                      className="min-h-[36px] flex-1 max-w-xs rounded-lg border border-white/20 bg-[#07070A] px-3 py-1.5 text-sm text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => commitRename(activePlaylist.id)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-black hover:bg-zinc-200"
                      aria-label="Valider le nom"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-zinc-300 hover:text-white"
                      aria-label="Annuler"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <h2 className="font-display text-lg font-semibold text-white">
                      {activePlaylist.name}
                    </h2>
                    <span className="font-mono-tabular text-xs text-zinc-400">
                      {activePlaylist.items.length} élément
                      {activePlaylist.items.length > 1 ? 's' : ''}
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(activePlaylist.id);
                      setEditValue(activePlaylist.name);
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.1] whitespace-nowrap"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Renommer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeletePlaylist(activePlaylist.id)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/20 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Supprimer</span>
                  </button>
                </div>
              </div>

              {activePlaylist.items.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#111217] p-10 text-center">
                  <p className="text-sm text-zinc-400">
                    Cette playlist est vide. Ouvrez n’importe quel titre et cliquez sur « + Playlist » pour l’ajouter ici.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                  {activePlaylist.items.map((item) => {
                    const isLive = item.type === 'live';
                    return (
                      <div
                        key={item.id}
                        className="group relative flex flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-[#111217] transition-transform duration-150 hover:-translate-y-0.5 hover:border-white/20"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectCard(item)}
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
                          aria-label={`Retirer ${item.title} de ${activePlaylist.name}`}
                          onClick={() => onRemoveItem(activePlaylist.id, item.id)}
                          className="absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-zinc-200 backdrop-blur-sm transition-colors hover:bg-red-600 hover:text-white"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
