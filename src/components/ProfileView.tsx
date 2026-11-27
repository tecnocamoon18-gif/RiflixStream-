import { FormEvent, useState } from 'react';
import { Check, History, RotateCcw, Trash2, User } from 'lucide-react';

interface ProfileViewProps {
  profileName: string;
  historyCount: number;
  favoritesCount: number;
  playlistsCount: number;
  onUpdateName: (name: string) => void;
  onClearHistory: () => void;
  onResetAll: () => void;
}

export function ProfileView({
  profileName,
  historyCount,
  favoritesCount,
  playlistsCount,
  onUpdateName,
  onClearHistory,
  onResetAll,
}: ProfileViewProps) {
  const [draftName, setDraftName] = useState(profileName);
  const [savedToast, setSavedToast] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onUpdateName(draftName);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  };

  const initial = (profileName || 'P').trim().charAt(0).toUpperCase();

  return (
    <section className="mx-auto max-w-2xl space-y-8 pb-8">
      <div className="border-b border-white/[0.08] pb-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Profil
        </h1>
        <p className="mt-1 text-xs text-zinc-400">
          Personnalisez votre profil et gérez votre bibliothèque locale.
        </p>
      </div>

      {/* Identity Card */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111217] p-6 space-y-6">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10 font-display text-xl font-bold text-white">
            {initial || <User className="h-6 w-6" />}
          </div>
          <div className="min-w-0">
            <h2 className="truncate font-display text-lg font-semibold text-white">
              {profileName}
            </h2>
            <p className="text-xs text-zinc-400">
              Affiché sur « Reprendre avec {profileName} » à l’accueil
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <label htmlFor="profile-name-input" className="block text-xs font-medium text-zinc-300">
            Nom d’affichage
          </label>
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              id="profile-name-input"
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              maxLength={32}
              placeholder="Votre prénom ou pseudo"
              className="min-h-[42px] min-w-[200px] flex-1 rounded-xl border border-white/[0.1] bg-[#07070A] px-4 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-white/40 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-white px-5 py-2 text-xs font-semibold text-black transition-colors hover:bg-zinc-200 whitespace-nowrap shrink-0"
            >
              {savedToast && <Check className="h-3.5 w-3.5" />}
              <span>{savedToast ? 'Enregistré' : 'Enregistrer'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#111217] p-4 sm:p-5">
          <p className="font-mono-tabular text-2xl font-bold text-white sm:text-3xl">
            {historyCount}
          </p>
          <p className="mt-1 text-xs text-zinc-400">Titres vus</p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#111217] p-4 sm:p-5">
          <p className="font-mono-tabular text-2xl font-bold text-white sm:text-3xl">
            {favoritesCount}
          </p>
          <p className="mt-1 text-xs text-zinc-400">Favoris</p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#111217] p-4 sm:p-5">
          <p className="font-mono-tabular text-2xl font-bold text-white sm:text-3xl">
            {playlistsCount}
          </p>
          <p className="mt-1 text-xs text-zinc-400">Playlists</p>
        </div>
      </div>

      {/* Library Cleanup */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111217] p-6 space-y-4">
        <h3 className="font-display text-sm font-semibold text-white">
          Gestion de la bibliothèque
        </h3>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={historyCount === 0}
            onClick={onClearHistory}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.1] disabled:opacity-40 whitespace-nowrap"
          >
            <History className="h-4 w-4" />
            <span>Effacer l’historique</span>
          </button>

          <button
            type="button"
            disabled={historyCount === 0 && favoritesCount === 0 && playlistsCount === 0}
            onClick={onResetAll}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-2 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/20 disabled:opacity-40 whitespace-nowrap"
          >
            <Trash2 className="h-4 w-4" />
            <span>Tout réinitialiser</span>
            <RotateCcw className="h-3.5 w-3.5 opacity-70" />
          </button>
        </div>
      </div>
    </section>
  );
}
