import { useEffect, useRef, useState } from 'react';

interface SplashLoaderProps {
  ready: boolean;
  onComplete: () => void;
}

export function SplashLoader({ ready, onComplete }: SplashLoaderProps) {
  const [progress, setProgress] = useState(0);
  const [fadingOut, setFadingOut] = useState(false);
  const startTimeRef = useRef<number>(Date.now());
  const finishedRef = useRef(false);

  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      const elapsed = Date.now() - startTimeRef.current;
      // Reach ~88% rapidly within ~1050ms; allow up to 2200ms max wait if backend is slow
      const forceReady = elapsed >= 2200;
      const canFinish = (ready && elapsed >= 950) || forceReady;

      setProgress((prev) => {
        if (canFinish) {
          const next = Math.min(100, prev + Math.max(2.5, (100 - prev) * 0.28));
          if (next >= 99.6 && !finishedRef.current) {
            finishedRef.current = true;
            setTimeout(() => {
              setFadingOut(true);
              setTimeout(onComplete, 320);
            }, 160);
            return 100;
          }
          return next;
        }

        // Fast smooth ramp up to 88% while home feed loads
        const target = Math.min(88, (elapsed / 1050) * 88);
        return Math.max(prev, target);
      });

      if (!finishedRef.current) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [ready, onComplete]);

  const displayPercent = Math.round(progress);

  return (
    <div
      aria-label="Chargement de RiflixStream Tv"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#07070A] px-6 transition-opacity duration-300 ${
        fadingOut ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Subtle OLED atmospheric spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-80 w-80 rounded-full bg-white/[0.04] blur-3xl"
      />

      <div className="relative flex w-full max-w-xs flex-col items-center gap-7 text-center sm:max-w-sm">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
            RiflixStream Tv
          </h1>
          <p className="text-xs font-medium tracking-wide text-zinc-400">
            Films · Séries · Animes · TV en direct
          </p>
        </div>

        <div className="w-full space-y-3">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.1]">
            <div
              className="h-full rounded-full bg-white transition-[width] duration-75 ease-out"
              style={{ width: `${displayPercent}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Initialisation</span>
            <span className="font-mono-tabular font-semibold text-white">
              {displayPercent} %
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
