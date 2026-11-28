import { useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';

interface PullToRefreshProps {
  onRefresh: () => Promise<void> | void;
  children: React.ReactNode;
}

export function PullToRefresh({ onRefresh, children }: PullToRefreshProps) {
  const [pullDist, setPullDist] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startYRef = useRef<number>(0);
  const pullingRef = useRef<boolean>(false);

  useEffect(() => {
    const onTouchStart = (e: TouchEvent) => {
      if (window.scrollY <= 4 && e.touches.length === 1) {
        startYRef.current = e.touches[0].clientY;
        pullingRef.current = true;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!pullingRef.current || refreshing) return;
      const currentY = e.touches[0].clientY;
      const delta = currentY - startYRef.current;
      if (delta > 0 && window.scrollY <= 4) {
        // Dampen pull resistance
        setPullDist(Math.min(110, delta * 0.45));
        if (delta > 75) {
          // prevent native scroll jump while pulling down
          if (e.cancelable) e.preventDefault();
        }
      } else {
        setPullDist(0);
      }
    };

    const onTouchEnd = async () => {
      if (!pullingRef.current || refreshing) return;
      pullingRef.current = false;
      if (pullDist >= 72) {
        setRefreshing(true);
        setPullDist(64);
        try {
          await onRefresh();
        } catch {
          // ignore
        } finally {
          setTimeout(() => {
            setRefreshing(false);
            setPullDist(0);
          }, 450);
        }
      } else {
        setPullDist(0);
      }
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [pullDist, refreshing, onRefresh]);

  const indicatorOpacity = Math.min(1, pullDist / 60);

  return (
    <div className="relative min-h-screen">
      {/* Pull down indicator header */}
      <div
        style={{ height: `${pullDist}px` }}
        className="pointer-events-none flex items-center justify-center overflow-hidden transition-all duration-150 ease-out"
      >
        <div
          style={{ opacity: indicatorOpacity }}
          className="flex items-center gap-2 rounded-full border border-white/10 bg-[#13141A] px-4 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur-md"
        >
          {refreshing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin text-white" />
              <span>Actualisation…</span>
            </>
          ) : (
            <>
              <RefreshCw
                className={`h-4 w-4 transition-transform duration-200 ${
                  pullDist >= 72 ? 'rotate-180' : ''
                }`}
              />
              <span>
                {pullDist >= 72 ? 'Relâcher pour actualiser' : 'Tirer pour actualiser'}
              </span>
            </>
          )}
        </div>
      </div>

      {children}
    </div>
  );
}
