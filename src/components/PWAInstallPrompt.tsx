import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallPrompt() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(true);
  const [showIOSModal, setShowIOSModal] = useState(false);

  useEffect(() => {
    // If already installed as a standalone PWA, never show the prompt
    if (isInstalled) {
      setDismissed(true);
      return;
    }

    // Check if dismissed in this session
    const wasDismissed = sessionStorage.getItem('riflix_install_prompt_dismissed');
    if (wasDismissed) {
      setDismissed(true);
      return;
    }

    // Automatically propose installation after 1.2s
    const timer = setTimeout(() => {
      setDismissed(false);
    }, 1200);

    return () => clearTimeout(timer);
  }, [isInstalled]);

  const handleDismiss = () => {
    setDismissed(true);
    sessionStorage.setItem('riflix_install_prompt_dismissed', 'true');
  };

  const handleInstallClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome) {
        setDismissed(true);
      }
    } else if (isIOS) {
      setShowIOSModal(true);
    } else {
      // Browser where beforeinstallprompt hasn't fired or manual install needed
      setShowIOSModal(true);
    }
  };

  if (isInstalled || dismissed) {
    return (
      <>
        {showIOSModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md">
            <div className="relative w-full max-w-sm rounded-2xl border border-white/[0.12] bg-[#111217] p-6 shadow-2xl">
              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                className="absolute right-4 top-4 text-zinc-400 hover:text-white"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.08] text-white">
                  <Download className="h-5 w-5" />
                </div>
                <h3 className="font-display text-base font-bold text-white">
                  Installer RiflixStream Tv
                </h3>
              </div>

              {isIOS ? (
                <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-zinc-300">
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-white">1.</span>
                    <span>
                      Appuyez sur le bouton <strong>Partager</strong> <Share className="inline h-3.5 w-3.5 mx-0.5 text-blue-400" /> dans la barre de votre navigateur.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-white">2.</span>
                    <span>
                      Faites défiler vers le bas et sélectionnez <strong>Sur l'écran d'accueil</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-white">3.</span>
                    <span>
                      Appuyez sur <strong>Ajouter</strong> en haut à droite pour terminer.
                    </span>
                  </li>
                </ol>
              ) : (
                <p className="mt-4 text-xs leading-relaxed text-zinc-300">
                  Pour installer l'application sur votre appareil, cliquez sur les trois petits points (menu) de votre navigateur puis sur <strong>« Installer l'application »</strong> ou <strong>« Ajouter à l'écran d'accueil »</strong>.
                </p>
              )}

              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                className="mt-6 w-full rounded-xl bg-white py-2.5 text-xs font-semibold text-black transition-colors hover:bg-zinc-200"
              >
                J'ai compris
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      {/* Bottom Floating Cinex-Style Installation Proposal Card */}
      <div className="fixed bottom-20 left-4 right-4 z-40 mx-auto max-w-md md:bottom-6 md:left-auto md:right-6">
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.14] bg-[#121319]/95 p-5 shadow-2xl backdrop-blur-xl">
          {/* Close button X top right */}
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Fermer la proposition"
            className="absolute right-3.5 top-3.5 flex h-7 w-7 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-start gap-3.5 pr-6">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.06] text-white">
              <Download className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display text-base font-bold text-white">
                Installer l'application
              </h3>
              <p className="text-xs leading-relaxed text-zinc-300">
                Ajoutez l'application sur votre appareil pour un accès plus rapide et une meilleure expérience.
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={handleDismiss}
              className="min-h-[40px] rounded-xl border border-white/10 bg-white/[0.05] px-5 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/[0.1] hover:text-white"
            >
              Plus tard
            </button>
            <button
              type="button"
              onClick={handleInstallClick}
              className="min-h-[40px] rounded-xl bg-white px-6 py-2 text-xs font-semibold text-black shadow-md transition-colors hover:bg-zinc-200"
            >
              Installer
            </button>
          </div>
        </div>
      </div>

      {showIOSModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md">
          <div className="relative w-full max-w-sm rounded-2xl border border-white/[0.12] bg-[#111217] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              className="absolute right-4 top-4 text-zinc-400 hover:text-white"
              aria-label="Fermer"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.08] text-white">
                <Download className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base font-bold text-white">
                Installer RiflixStream Tv
              </h3>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-zinc-300">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-white">1.</span>
                  <span>
                    Appuyez sur le bouton <strong>Partager</strong> <Share className="inline h-3.5 w-3.5 mx-0.5 text-blue-400" /> dans la barre de votre navigateur.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-white">2.</span>
                  <span>
                    Faites défiler vers le bas et sélectionnez <strong>Sur l'écran d'accueil</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-white">3.</span>
                  <span>
                    Appuyez sur <strong>Ajouter</strong> en haut à droite pour terminer.
                  </span>
                </li>
              </ol>
            ) : (
              <p className="mt-4 text-xs leading-relaxed text-zinc-300">
                Pour installer l'application sur votre appareil, cliquez sur le menu de votre navigateur puis sur <strong>« Installer l'application »</strong> ou <strong>« Ajouter à l'écran d'accueil »</strong>.
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              className="mt-6 w-full rounded-xl bg-white py-2.5 text-xs font-semibold text-black transition-colors hover:bg-zinc-200"
            >
              J'ai compris
            </button>
          </div>
        </div>
      )}
    </>
  );
}
