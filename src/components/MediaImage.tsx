import { useState } from 'react';
import { Film, Tv } from 'lucide-react';

interface MediaImageProps {
  src?: string;
  alt: string;
  className?: string;
  isLive?: boolean;
  fallbackTitle?: string;
}

export function MediaImage({ src, alt, className = '', isLive, fallbackTitle }: MediaImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#161C29] to-[#0E121B] p-4 text-center text-slate-500 ${className}`}
      >
        {isLive ? <Tv className="h-7 w-7 text-slate-600" /> : <Film className="h-7 w-7 text-slate-600" />}
        {fallbackTitle && (
          <span className="line-clamp-2 text-xs font-medium text-slate-400">{fallbackTitle}</span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
