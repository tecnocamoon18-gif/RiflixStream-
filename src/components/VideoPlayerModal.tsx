import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertCircle,
  Loader2,
  Maximize,
  Maximize2,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { VerifiedStream } from '../types';

interface VideoPlayerModalProps {
  title: string;
  subtitle?: string;
  isLive?: boolean;
  streams: VerifiedStream[];
  loading: boolean;
  error?: string | null;
  onProgress?: (percent: number) => void;
  onRetry: () => void;
  onClose: () => void;
  onMinimizedChange?: (minimized: boolean) => void;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function VideoPlayerModal({
  title,
  subtitle,
  isLive = false,
  streams,
  loading,
  error,
  onProgress,
  onRetry,
  onClose,
  onMinimizedChange,
}: VideoPlayerModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const lastProgressSentRef = useRef<number>(0);

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Playback state for custom TV & touch controls
  const [isPlaying, setIsPlaying] = useState(false);
  const [isStopped, setIsStopped] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [clockStr, setClockStr] = useState<string>('');

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setClockStr(
        now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setSelectedIndex(0);
    setPlaybackError(null);
    setIsStopped(false);
    setCurrentTime(0);
    setDuration(0);
  }, [streams]);

  useEffect(() => {
    onMinimizedChange?.(isMinimized);
  }, [isMinimized, onMinimizedChange]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 3600);
  }, []);

  useEffect(() => {
    revealControls();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [revealControls]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const activeStream = streams[selectedIndex];

  // Attach HLS / MP4 source cleanly once (remains mounted across Preview <-> Full transitions!)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeStream) return;

    setPlaybackError(null);
    setIsStopped(false);
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    if (activeStream.isEmbed) return;

    const proxySrc = activeStream.playUrl;

    const tryNextOrFail = (msg: string) => {
      if (selectedIndex + 1 < streams.length) {
        setSelectedIndex((prev) => prev + 1);
      } else {
        setPlaybackError(msg);
      }
    };

    if (activeStream.isHls) {
      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: isLive,
          maxBufferLength: isLive ? 18 : 30,
        });
        hlsRef.current = hls;
        hls.loadSource(proxySrc);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          video.play().catch(() => {});
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) {
            hls.destroy();
            tryNextOrFail('Le flux HLS est temporairement inaccessible.');
          }
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = proxySrc;
        video.play().catch(() => {});
      } else {
        setPlaybackError('Votre navigateur ne supporte pas la lecture HLS.');
      }
    } else {
      video.src = proxySrc;
      video.play().catch(() => {});
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [activeStream, selectedIndex, streams.length, isLive]);

  const handlePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    revealControls();
    if (isStopped && activeStream) {
      setIsStopped(false);
      if (activeStream.isHls && hlsRef.current) {
        hlsRef.current.loadSource(activeStream.playUrl);
      }
      video.play().catch(() => {});
      return;
    }
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [activeStream, isStopped, revealControls]);

  const handleStop = useCallback(() => {
    const video = videoRef.current;
    revealControls();
    if (video) {
      video.pause();
      if (!isLive && Number.isFinite(video.currentTime)) {
        video.currentTime = 0;
        setCurrentTime(0);
      }
    }
    setIsPlaying(false);
    setIsStopped(true);
  }, [isLive, revealControls]);

  const handleSeekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video || isLive || !Number.isFinite(video.duration)) return;
      revealControls();
      const target = Math.max(0, Math.min(video.duration, video.currentTime + delta));
      video.currentTime = target;
      setCurrentTime(target);
    },
    [isLive, revealControls]
  );

  const handleToggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    revealControls();
    video.muted = !video.muted;
    setIsMuted(video.muted);
  }, [revealControls]);

  const handleNextSource = useCallback(() => {
    if (streams.length <= 1) return;
    revealControls();
    setSelectedIndex((prev) => (prev + 1) % streams.length);
  }, [streams.length, revealControls]);

  const handlePrevSource = useCallback(() => {
    if (streams.length <= 1) return;
    revealControls();
    setSelectedIndex((prev) => (prev - 1 + streams.length) % streams.length);
  }, [streams.length, revealControls]);

  const handleToggleFullscreen = useCallback(() => {
    revealControls();
    if (isMinimized) {
      setIsMinimized(false);
      return;
    }
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  }, [isMinimized, revealControls]);

  const handleToggleMinimize = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setIsMinimized((prev) => !prev);
    revealControls();
  }, [revealControls]);

  // Global TV remote media keys + player shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' && (e.target as HTMLInputElement).type !== 'range') return;

      if (!isMinimized) {
        revealControls();
      }

      if (e.key === 'MediaPlayPause' || (e.key === ' ' && !isMinimized && tag !== 'button')) {
        e.preventDefault();
        handlePlayPause();
      } else if (e.key === 'MediaPlay') {
        e.preventDefault();
        if (videoRef.current?.paused) handlePlayPause();
      } else if (e.key === 'MediaPause') {
        e.preventDefault();
        if (videoRef.current && !videoRef.current.paused) handlePlayPause();
      } else if (e.key === 'MediaStop') {
        e.preventDefault();
        handleStop();
      } else if (e.key === 'MediaTrackNext' || e.key === 'ChannelUp') {
        e.preventDefault();
        handleNextSource();
      } else if (e.key === 'MediaTrackPrevious' || e.key === 'ChannelDown') {
        e.preventDefault();
        handlePrevSource();
      } else if (!isMinimized && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        handleToggleFullscreen();
      } else if (!isMinimized && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        handleToggleMute();
      } else if (!isMinimized && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        handleToggleMinimize();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isMinimized,
    revealControls,
    handlePlayPause,
    handleStop,
    handleNextSource,
    handlePrevSource,
    handleToggleFullscreen,
    handleToggleMute,
    handleToggleMinimize,
  ]);

  const showOverlayBar = isMinimized || controlsVisible || !isPlaying || isStopped;
  const hasRealDuration = !isLive && Number.isFinite(duration) && duration > 0;
  const isEmbed = Boolean(activeStream?.isEmbed);

  return (
    <div
      ref={containerRef}
      role={isMinimized ? undefined : 'dialog'}
      aria-modal={isMinimized ? undefined : true}
      aria-label={isMinimized ? `Aperçu : ${title}` : title}
      onMouseMove={revealControls}
      onTouchStart={revealControls}
      className={
        isMinimized
          ? 'fixed bottom-20 right-3 z-[45] w-[280px] overflow-hidden rounded-2xl border border-white/20 bg-[#07070A] shadow-2xl sm:right-5 sm:w-[360px]'
          : 'fixed inset-0 z-50 flex flex-col bg-[#06080D]/98 backdrop-blur-sm'
      }
    >
      {/* Full Mode Top Header */}
      {!isMinimized && (
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              {isLive && (
                <span className="inline-flex items-center gap-1.5 rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                  <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                  Direct
                </span>
              )}
              <h2 className="truncate font-display text-base font-semibold text-white sm:text-lg">
                {title}
              </h2>
            </div>
            {subtitle && <p className="truncate text-xs text-zinc-400">{subtitle}</p>}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {clockStr && (
              <span className="hidden sm:inline-flex font-mono-tabular rounded-lg border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-white tracking-wider">
                {clockStr}
              </span>
            )}

            {!loading && streams.length > 0 && (
              <button
                type="button"
                onClick={handleToggleMinimize}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.12] hover:text-white whitespace-nowrap"
              >
                <PictureInPicture2 className="h-4 w-4" />
                <span className="hidden sm:inline">Preview</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.12] hover:text-white whitespace-nowrap"
            >
              <X className="h-4 w-4" />
              <span>Fermer</span>
            </button>
          </div>
        </div>
      )}

      {/* Video Viewport */}
      <div
        className={
          isMinimized
            ? 'relative aspect-video w-full bg-black'
            : 'relative flex flex-1 items-center justify-center bg-black p-2 sm:p-4 md:p-6'
        }
      >
        {loading ? (
          <div className="flex flex-col items-center gap-3 p-4 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-white" />
            {!isMinimized && (
              <>
                <p className="text-sm font-medium text-zinc-200">
                  Préparation du flux vidéo…
                </p>
                <p className="text-xs text-zinc-500">
                  Vérification de la qualité et de la disponibilité
                </p>
              </>
            )}
          </div>
        ) : error || streams.length === 0 ? (
          <div className="flex max-w-md flex-col items-center gap-4 rounded-xl border border-white/[0.08] bg-[#121620] p-6 text-center">
            <AlertCircle className="h-8 w-8 text-amber-500" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-white">Aucun flux disponible</p>
              <p className="text-xs text-zinc-400">
                {error || 'Ce contenu est momentanément indisponible.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="flex min-h-[42px] items-center gap-2 rounded-xl bg-white px-5 py-2 text-xs font-semibold text-black transition-colors hover:bg-zinc-200 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Réessayer</span>
            </button>
          </div>
        ) : isEmbed ? (
          <div
            className={
              isMinimized
                ? 'h-full w-full overflow-hidden bg-black'
                : 'relative h-[70vh] w-full max-w-6xl overflow-hidden rounded-lg border border-white/[0.08] bg-black shadow-2xl'
            }
          >
            <iframe
              key={activeStream.id}
              src={activeStream.playUrl}
              title={activeStream.name}
              sandbox="allow-scripts allow-same-origin"
              allow="autoplay; fullscreen; encrypted-media"
              referrerPolicy="origin"
              allowFullScreen
              className="h-full w-full border-0"
            />
          </div>
        ) : (
          <div
            className={
              isMinimized
                ? 'relative h-full w-full overflow-hidden bg-black'
                : 'relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-black'
            }
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              onClick={isMinimized ? undefined : handlePlayPause}
              onPlay={() => {
                setIsPlaying(true);
                setIsStopped(false);
              }}
              onPause={() => setIsPlaying(false)}
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d > 0) setDuration(d);
              }}
              onTimeUpdate={(e) => {
                const el = e.currentTarget;
                setCurrentTime(el.currentTime);
                if (Number.isFinite(el.duration) && el.duration > 0) {
                  setDuration(el.duration);
                  if (onProgress) {
                    const now = Date.now();
                    if (now - lastProgressSentRef.current >= 4000) {
                      lastProgressSentRef.current = now;
                      onProgress((el.currentTime / el.duration) * 100);
                    }
                  }
                }
              }}
              onError={() => {
                if (selectedIndex + 1 < streams.length) {
                  setSelectedIndex((prev) => prev + 1);
                } else {
                  setPlaybackError('Erreur de lecture sur ce flux.');
                }
              }}
              className={
                isMinimized
                  ? 'h-full w-full object-cover'
                  : 'h-full w-full cursor-pointer object-cover'
              }
            />

            {/* Stopped overlay */}
            {isStopped && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/75 backdrop-blur-xs">
                <button
                  type="button"
                  onClick={handlePlayPause}
                  aria-label="Reprendre la lecture"
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-black shadow-xl transition-transform hover:scale-105"
                >
                  <Play className="h-6 w-6 fill-current translate-x-[1px]" />
                </button>
                {!isMinimized && (
                  <p className="text-xs font-medium text-zinc-300">Lecture arrêtée</p>
                )}
              </div>
            )}

            {/* Full Player Custom Remote/Touch Control Bar */}
            {!isMinimized && (
              <div
                className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-4 pb-4 pt-10 transition-opacity duration-200 sm:px-6 ${
                  showOverlayBar ? 'opacity-100' : 'pointer-events-none opacity-0'
                }`}
              >
                {/* Seek Bar (VOD) or Live Badge */}
                <div className="mb-3 flex items-center gap-3">
                  {hasRealDuration ? (
                    <>
                      <span className="font-mono-tabular text-xs text-zinc-300">
                        {formatClock(currentTime)}
                      </span>
                      <input
                        type="range"
                        aria-label="Position de lecture"
                        min={0}
                        max={duration}
                        step={1}
                        value={Math.min(currentTime, duration)}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (videoRef.current) videoRef.current.currentTime = v;
                          setCurrentTime(v);
                        }}
                        className="h-1.5 flex-1 cursor-pointer accent-white"
                      />
                      <span className="font-mono-tabular text-xs text-zinc-400">
                        {formatClock(duration)}
                      </span>
                    </>
                  ) : (
                    <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                      <span className="h-2 w-2 rounded-full bg-red-600 animate-pulse" />
                      <span>{isLive ? 'Diffusion en direct' : 'Lecture en cours'}</span>
                    </div>
                  )}
                </div>

                {/* Action Buttons: Jouer/Pause, Stop, -10s/+10s, Mute, Flux suivant, Preview, Plein écran */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePlayPause}
                      aria-label={isPlaying ? 'Pause' : 'Jouer'}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black transition-colors hover:bg-zinc-200 whitespace-nowrap"
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="h-4 w-4 fill-current" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4 fill-current" />
                          <span>Jouer</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleStop}
                      aria-label="Stop"
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 whitespace-nowrap"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" />
                      <span>Stop</span>
                    </button>

                    {!isLive && hasRealDuration && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleSeekBy(-10)}
                          aria-label="Reculer de 10 secondes"
                          className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSeekBy(10)}
                          aria-label="Avancer de 10 secondes"
                          className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20"
                        >
                          <RotateCw className="h-4 w-4" />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={handleToggleMute}
                      aria-label={isMuted ? 'Activer le son' : 'Couper le son'}
                      className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white hover:bg-white/20"
                    >
                      {isMuted ? (
                        <VolumeX className="h-4 w-4 text-red-400" />
                      ) : (
                        <Volume2 className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    {streams.length > 1 && (
                      <button
                        type="button"
                        onClick={handleNextSource}
                        aria-label="Flux suivant"
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/20 whitespace-nowrap"
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Flux suivant</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleToggleMinimize}
                      aria-label="Réduire en mode preview"
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/20 whitespace-nowrap"
                    >
                      <PictureInPicture2 className="h-4 w-4" />
                      <span className="hidden md:inline">Preview</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleFullscreen}
                      aria-label={isFullscreen ? 'Quitter le plein écran' : 'Agrandir en plein écran'}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/20 whitespace-nowrap"
                    >
                      {isFullscreen ? (
                        <Minimize className="h-4 w-4" />
                      ) : (
                        <Maximize className="h-4 w-4" />
                      )}
                      <span className="hidden sm:inline">
                        {isFullscreen ? 'Réduire' : 'Agrandir'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {playbackError && !isMinimized && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-200">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{playbackError}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Floating Preview Mini-Player Control Strip */}
      {isMinimized && (
        <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] bg-[#111217] px-3 py-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              {isLive && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-600 animate-pulse" />}
              <p className="truncate text-xs font-semibold text-white">{title}</p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!isEmbed && (
              <button
                type="button"
                onClick={handlePlayPause}
                aria-label={isPlaying ? 'Pause' : 'Jouer'}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-black hover:bg-zinc-200"
              >
                {isPlaying ? (
                  <Pause className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleMinimize}
              aria-label="Agrandir le lecteur"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.15]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Stop et fermer le lecteur"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/25 bg-red-500/15 text-red-300 hover:bg-red-500/30 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Full Mode Source Switcher Footer */}
      {!isMinimized && !loading && streams.length > 0 && (
        <div className="border-t border-white/[0.08] bg-[#0B0E14] px-4 py-3 sm:px-6">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-zinc-400">
              Serveurs disponibles ({streams.length})
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {streams.map((stream, idx) => {
                const isActive = idx === selectedIndex;
                return (
                  <button
                    key={stream.id}
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    className={`flex min-h-[36px] items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'border-white bg-white text-black'
                        : 'border-white/[0.08] bg-[#13141A] text-zinc-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <span>{stream.name}</span>
                    <span className="font-mono-tabular opacity-80">{stream.qualityLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
