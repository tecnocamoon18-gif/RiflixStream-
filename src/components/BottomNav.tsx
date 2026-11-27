import { Heart, Home, ListVideo, User } from 'lucide-react';

export type BottomTabId = 'home' | 'favorites' | 'playlists' | 'profile';

interface BottomNavProps {
  activeTab: BottomTabId;
  onSelect: (tab: BottomTabId) => void;
}

const ITEMS: Array<{ id: BottomTabId; label: string; Icon: typeof Home }> = [
  { id: 'home', label: 'Accueil', Icon: Home },
  { id: 'favorites', label: 'Favoris', Icon: Heart },
  { id: 'playlists', label: 'Playlist', Icon: ListVideo },
  { id: 'profile', label: 'Profil', Icon: User },
];

export function BottomNav({ activeTab, onSelect }: BottomNavProps) {
  return (
    <nav
      aria-label="Barre de navigation inférieure"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/[0.08] bg-[#07070A]/92 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid h-16 max-w-2xl grid-cols-4">
        {ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-h-[44px] flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                isActive ? 'text-white' : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 h-0.5 w-8 rounded-b-full bg-white" />
              )}
              <Icon className={`h-5 w-5 ${isActive ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
              <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
