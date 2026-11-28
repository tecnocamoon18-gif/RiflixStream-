import { useEffect, useState } from 'react';

export function DigitalClock() {
  const [timeStr, setTimeStr] = useState<string>('');

  useEffect(() => {
    const update = () => {
      const now = new Date();
      setTimeStr(
        now.toLocaleTimeString('fr-FR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
      );
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, []);

  if (!timeStr) return null;

  return (
    <div
      aria-label={`Heure actuelle : ${timeStr}`}
      className="font-mono-tabular inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-[#13141A]/90 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-md"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
      <span>{timeStr}</span>
    </div>
  );
}
