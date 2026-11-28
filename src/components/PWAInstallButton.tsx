import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSModal, setShowIOSModal] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black transition-colors hover:bg-zinc-200 whitespace-nowrap shrink-0 shadow-md"
      >
        <Download className="h-3.5 w-3.5" />
        <span>Installer l'app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSModal(true)}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.06] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-white/[0.12] whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Installer</span>
        </button>

        {showIOSModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <div className="relative w-full max-w-sm rounded-2xl border border-white/[0.12] bg-[#111217] p-6 shadow-2xl">
              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                className="absolute right-4 top-4 text-zinc-400 hover:text-white"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>

              <h3 className="font-display text-base font-bold text-white">
                Installer RiflixStream Tv sur iOS
              </h3>
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-zinc-300">
                <li>
                  1. Appuyez sur le bouton <strong>Partager</strong> (icône carré avec flèche) dans la barre Safari.
                </li>
                <li>
                  2. Faites défiler et appuyez sur <strong>Sur l'écran d'accueil</strong>.
                </li>
                <li>
                  3. Confirmez pour ajouter l'application sur votre iPhone ou iPad.
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                className="mt-5 w-full rounded-xl bg-white py-2.5 text-xs font-semibold text-black hover:bg-zinc-200"
              >
                Compris
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
