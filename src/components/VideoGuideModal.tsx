import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Captions,
  Check,
  CheckCircle2,
  CloudUpload,
  Download,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Image as ImageIcon,
  Pause,
  Play,
  Printer,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  TOTAL_VIDEO_DURATION_SEC,
  VIDEO_CHAPTERS,
  clampVideoTime,
  formatVideoTime,
  getActiveSubtitleChunk,
  getChapterForTime,
  getSceneProgress,
} from '../utils/videoGuideTimeline';
import { BarangaySeal } from './BarangaySeal';

interface VideoGuideModalProps {
  open: boolean;
  sealDataUrl: string;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  onClose: () => void;
  onGoToUploadForms: () => void;
}

export const VideoGuideModal: React.FC<VideoGuideModalProps> = ({
  open,
  sealDataUrl,
  audioRef,
  onClose,
  onGoToUploadForms,
}) => {
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(TOTAL_VIDEO_DURATION_SEC);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [showSubtitles, setShowSubtitles] = useState(true);

  const lastTickRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopAllPlayback = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    lastTickRef.current = null;
    const audio = audioRef.current;
    if (audio) {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // Ignore media reset exceptions if audio is not yet loaded
      }
    }
  }, [audioRef]);

  // Reset timeline on open and clean up strictly on close/unmount
  useEffect(() => {
    const audio = audioRef.current;
    if (open) {
      if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      } else {
        setDuration(TOTAL_VIDEO_DURATION_SEC);
      }
      setCurrentTime(audio && Number.isFinite(audio.currentTime) ? audio.currentTime : 0);
      setIsPlaying(true);
      setIsMuted(audio ? audio.muted : false);
      setShowSubtitles(true);
    } else {
      stopAllPlayback();
    }
    return () => {
      stopAllPlayback();
    };
  }, [open, audioRef, stopAllPlayback]);

  // Sync metadata, playback position, and natural completion from the real HTML5 <audio> element
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleDuration = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };

    const handleTimeUpdate = () => {
      if (!open) return;
      if (!audio.paused && Number.isFinite(audio.currentTime)) {
        setCurrentTime(audio.currentTime);
      }
    };

    const handleEnded = () => {
      if (!open) return;
      const finalDuration =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : TOTAL_VIDEO_DURATION_SEC;
      setDuration(finalDuration);
      setCurrentTime(finalDuration);
      setIsPlaying(false);
    };

    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      setDuration(audio.duration);
    }

    audio.addEventListener('loadedmetadata', handleDuration);
    audio.addEventListener('durationchange', handleDuration);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('loadedmetadata', handleDuration);
      audio.removeEventListener('durationchange', handleDuration);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
    };
  }, [open, audioRef]);

  // Escape key closes modal cleanly and stops audio immediately
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopAllPlayback();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, stopAllPlayback]);

  // Lightweight 120ms sync loop: tracks real audio.currentTime when playing, with silent fallback if autoplay is blocked
  useEffect(() => {
    if (!open || !isPlaying) {
      if (timerRef.current !== null) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      lastTickRef.current = null;
      return;
    }

    lastTickRef.current = performance.now();
    timerRef.current = setInterval(() => {
      const now = performance.now();
      const prevTick = lastTickRef.current ?? now;
      lastTickRef.current = now;
      const deltaSec = Math.min(0.4, (now - prevTick) / 1000);
      const audio = audioRef.current;

      if (audio && !audio.paused && !audio.ended && Number.isFinite(audio.currentTime)) {
        setCurrentTime(audio.currentTime);
        return;
      }

      setCurrentTime((prev) => {
        const next = prev + deltaSec;
        if (next >= duration) {
          setIsPlaying(false);
          return duration;
        }
        return next;
      });
    }, 120);

    return () => {
      if (timerRef.current !== null) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      lastTickRef.current = null;
    };
  }, [open, isPlaying, duration, audioRef]);

  const activeChapter = useMemo(
    () => getChapterForTime(currentTime, duration),
    [currentTime, duration]
  );
  const sceneProgress = useMemo(
    () => getSceneProgress(currentTime, activeChapter, duration),
    [currentTime, activeChapter, duration]
  );
  const activeSubtitle = useMemo(
    () => getActiveSubtitleChunk(currentTime, activeChapter),
    [currentTime, activeChapter]
  );

  const handleClose = () => {
    stopAllPlayback();
    onClose();
  };

  const handleGoToUpload = () => {
    stopAllPlayback();
    onClose();
    onGoToUploadForms();
  };

  const handleTogglePlay = () => {
    const audio = audioRef.current;
    if (isPlaying) {
      if (audio) {
        audio.pause();
      }
      setIsPlaying(false);
      return;
    }

    const restarting = currentTime >= duration - 0.15;
    const nextTime = restarting ? 0 : currentTime;
    setCurrentTime(nextTime);
    setIsPlaying(true);

    if (audio) {
      try {
        audio.currentTime = nextTime;
        audio.muted = isMuted;
        void audio.play().catch(() => {
          // Graceful visual fallback handled by the 120ms timer
        });
      } catch {
        // Ignore seek/play exceptions on unloaded media
      }
    }
  };

  const handleReplay = () => {
    const audio = audioRef.current;
    setCurrentTime(0);
    setIsPlaying(true);
    if (audio) {
      try {
        audio.currentTime = 0;
        audio.muted = isMuted;
        void audio.play().catch(() => {
          // Graceful visual fallback handled by the 120ms timer
        });
      } catch {
        // Ignore seek/play exceptions on unloaded media
      }
    }
  };

  const handleJumpToChapter = (chapterIndex: number) => {
    const ch = VIDEO_CHAPTERS[chapterIndex];
    if (!ch) return;
    const audio = audioRef.current;
    setCurrentTime(ch.startSec);
    setIsPlaying(true);
    if (audio) {
      try {
        audio.currentTime = ch.startSec;
        audio.muted = isMuted;
        void audio.play().catch(() => {
          // Graceful visual fallback handled by the 120ms timer
        });
      } catch {
        // Ignore seek/play exceptions on unloaded media
      }
    }
  };

  const handleSeek = (nextSec: number) => {
    const clamped = clampVideoTime(nextSec, duration);
    setCurrentTime(clamped);
    const audio = audioRef.current;
    if (audio) {
      try {
        audio.currentTime = clamped;
      } catch {
        // Ignore seek exceptions on unloaded media
      }
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    const audio = audioRef.current;
    if (audio) {
      audio.muted = nextMuted;
    }
  };

  if (!open) return null;

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const isFinalScene = activeChapter.index === VIDEO_CHAPTERS.length - 1;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#2D1A22]/70 p-2.5 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Panoorin ang Gabay — Video Walkthrough"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="card-rose flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#F0B8CD] bg-white shadow-2xl">
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between gap-3 border-b border-[#F0B8CD] bg-[#FBDCE8] px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <h2 className="truncate font-major-title text-[15px] sm:text-[18px] text-[#5E1230]">
              GABAY SA FTJS PORTAL
            </h2>
            <p className="truncate font-subtitle text-[13px] sm:text-[14px] text-[#7A4258]">
              Mabilis na gabay para kay Andrea · Barangay Batong Malake
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Isara ang gabay na video"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#F0B8CD] bg-white/80 text-[#6B1235] transition-colors hover:bg-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Player Body (prevents cutoff on short mobile screens) */}
        <div className="flex-1 overflow-y-auto">
          {/* Animated HTML5 Stage / Video Screen */}
          <div
            data-testid="video-guide-stage"
            className="relative flex min-h-[340px] sm:min-h-[410px] w-full flex-col justify-between overflow-hidden bg-gradient-to-br from-[#FFF4F8] via-[#FCE7EF] to-[#F7D1E1] px-4 py-4 sm:px-7 sm:py-5"
          >
            {/* Lightweight radial blush glow (zero GPU blur overhead) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(circle at 88% 12%, rgba(241, 154, 184, 0.28), transparent 44%), radial-gradient(circle at 10% 90%, rgba(194, 53, 104, 0.14), transparent 40%)',
              }}
            />

            {/* Stage Top Pill Header */}
            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F0B8CD] bg-white/90 px-3 py-1 font-ui text-[11px] font-bold uppercase tracking-[0.05em] text-[#851B42] shadow-2xs">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isPlaying ? 'bg-[#C23568] animate-pulse' : 'bg-[#7A4258]'
                  }`}
                />
                Bahagi {activeChapter.index + 1} ng {VIDEO_CHAPTERS.length} ·{' '}
                {activeChapter.chapterLabel.replace(/^\d+\.\s*/, '')}
              </span>
              <span className="hidden sm:inline font-subtitle text-[13px] text-[#7A4258]">
                RA 11261 · Barangay Batong Malake
              </span>
            </div>

            {/* Scene Visual Motion-Graphics Area */}
            <div className="relative z-10 my-3 flex flex-1 items-center justify-center">
              {activeChapter.id === 'intro' && (
                <SceneIntro sealDataUrl={sealDataUrl} progress={sceneProgress} />
              )}
              {activeChapter.id === 'upload-forms' && (
                <SceneUploadForms progress={sceneProgress} />
              )}
              {activeChapter.id === 'dashboard' && <SceneDashboard progress={sceneProgress} />}
              {activeChapter.id === 'monthly-report' && (
                <SceneMonthlyReport sealDataUrl={sealDataUrl} progress={sceneProgress} />
              )}
              {activeChapter.id === 'consolidated' && (
                <SceneConsolidated progress={sceneProgress} />
              )}
              {activeChapter.id === 'drive-settings' && (
                <SceneDriveAndSettings
                  sealDataUrl={sealDataUrl}
                  progress={sceneProgress}
                  onGoToUploadForms={handleGoToUpload}
                />
              )}
            </div>

            {/* Synchronized Tagalog Subtitles (Docked cleanly at bottom of video screen) */}
            {showSubtitles && (
              <div
                data-testid="video-guide-subtitles"
                aria-live="polite"
                className="relative z-10 mx-auto w-full max-w-2xl rounded-xl border border-[#F0B8CD]/40 bg-[#2D1A22]/92 px-4 py-2.5 text-center shadow-lg"
              >
                <p className="font-body text-[14.5px] sm:text-[16px] leading-[1.45] text-white">
                  {activeSubtitle}
                </p>
              </div>
            )}
          </div>

          {/* Real Video Controls Bar */}
          <div className="border-t border-[#851B42] bg-[#5E1230] px-4 py-3 text-white sm:px-6">
            {/* Scrubber Track with Chapter Dots */}
            <div className="relative flex items-center">
              <div className="pointer-events-none absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-white/25">
                <div
                  className="h-full rounded-full bg-[#F19AB8] transition-[width] duration-75"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {/* Chapter tick marks */}
              <div className="pointer-events-none absolute inset-x-0 flex items-center">
                {VIDEO_CHAPTERS.slice(1).map((ch) => (
                  <span
                    key={ch.id}
                    style={{ left: `${(ch.startSec / duration) * 100}%` }}
                    className="absolute h-2 w-0.5 -translate-x-1/2 rounded-full bg-white/60"
                  />
                ))}
              </div>
              <input
                type="range"
                aria-label="Timeline ng gabay na video"
                min={0}
                max={duration}
                step={0.1}
                value={Math.min(currentTime, duration)}
                onChange={(e) => handleSeek(Number(e.target.value))}
                className="vg-scrubber relative z-10 w-full"
              />
            </div>

            {/* Buttons Row */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  aria-label={isPlaying ? 'I-pause ang video' : 'I-play ang video'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#C23568] px-3.5 font-ui text-[12.5px] font-semibold text-white transition-colors hover:bg-[#A32453]"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      <span>Play</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleReplay}
                  aria-label="Ulitin mula sa simula"
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 font-ui text-[12px] font-semibold text-white transition-colors hover:bg-white/20"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Replay</span>
                </button>

                <span
                  data-testid="video-guide-timer"
                  className="ml-1 font-ui text-[12.5px] font-semibold text-[#FBDCE8] tabular-nums"
                >
                  {formatVideoTime(currentTime, duration)} / {formatVideoTime(duration, duration)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={isMuted ? 'Buksan ang tunog' : 'I-mute ang tunog'}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 font-ui text-[12px] font-semibold transition-colors ${
                    isMuted
                      ? 'border-[#F19AB8]/50 bg-white/5 text-[#FBDCE8]/80 hover:bg-white/15'
                      : 'border-white/25 bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  {isMuted ? (
                    <>
                      <VolumeX className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Muted</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Audio On</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setShowSubtitles((s) => !s)}
                  aria-label={showSubtitles ? 'Itago ang subtitles' : 'Ipakita ang subtitles'}
                  aria-pressed={showSubtitles}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 font-ui text-[12px] font-semibold transition-colors ${
                    showSubtitles
                      ? 'border-[#F19AB8] bg-[#C23568] text-white'
                      : 'border-white/20 bg-white/10 text-[#FBDCE8] hover:bg-white/20'
                  }`}
                >
                  <Captions className="h-3.5 w-3.5" />
                  <span>CC</span>
                </button>
              </div>
            </div>
          </div>

          {/* Clickable Chapter Pills Underneath */}
          <div className="border-t border-[#F0B8CD] bg-[#FFF7FA] px-4 py-3.5 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                Mga Kabanata ng Gabay
              </span>
              {isFinalScene && (
                <button
                  type="button"
                  onClick={handleGoToUpload}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#C23568] px-3.5 py-1.5 font-ui text-[12px] font-semibold text-white shadow-xs transition-colors hover:bg-[#A32453]"
                >
                  <span>Pumunta sa Upload Forms</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {VIDEO_CHAPTERS.map((ch) => {
                const isActive = ch.index === activeChapter.index;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleJumpToChapter(ch.index)}
                    className={`rounded-lg px-3 py-1.5 font-ui text-[12px] font-semibold transition-all ${
                      isActive
                        ? 'bg-[#C23568] text-white shadow-2xs'
                        : 'border border-[#F0B8CD] bg-[#F9D3E2]/80 text-[#7A173D] hover:bg-[#F4BBD1]'
                    }`}
                  >
                    {ch.chapterLabel}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   ANIMATED MOTION-GRAPHICS SCENES (100% HTML/SVG, ZERO EXTERNAL MP4)
   ============================================================================ */

const SceneIntro: React.FC<{ sealDataUrl: string; progress: number }> = ({
  sealDataUrl,
  progress,
}) => {
  return (
    <div className="vg-pop-in flex w-full max-w-xl flex-col items-center text-center">
      <div className="relative flex items-center justify-center">
        <div className="vg-float flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center rounded-full border-4 border-white bg-white p-1.5 shadow-[0_10px_28px_rgba(158,31,79,0.22)]">
          <BarangaySeal
            src={sealDataUrl}
            alt="Barangay Batong Malake Official Seal"
            className="h-full w-full rounded-full object-contain"
          />
        </div>
        <span
          aria-hidden="true"
          className="vg-wave absolute -right-3 -bottom-1 flex h-9 w-9 items-center justify-center rounded-full border-2 border-white bg-[#C23568] text-[18px] shadow-md"
        >
          👋
        </span>
      </div>

      <h3 className="mt-4 font-major-title text-[28px] sm:text-[36px] leading-tight text-[#5E1230]">
        HI ANDREA!
      </h3>
      <p className="mt-1 font-subtitle text-[15px] sm:text-[17px] text-[#7A4258]">
        Maligayang pagdating sa FTJS Portal ng Barangay Batong Malake
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-full border border-[#F0B8CD] bg-white/90 px-3.5 py-1.5 font-ui text-[12px] font-semibold text-[#6B1235] shadow-2xs transition-all duration-300"
          style={{
            opacity: progress > 0.2 ? 1 : 0.4,
            transform: progress > 0.2 ? 'translateY(0)' : 'translateY(6px)',
          }}
        >
          <CheckCircle2 className="h-3.5 w-3.5 text-[#2E7D62]" />
          Mabilis na Buwanang Ulat sa RA 11261
        </span>
        <span
          className="inline-flex items-center gap-1.5 rounded-full border border-[#F0B8CD] bg-white/90 px-3.5 py-1.5 font-ui text-[12px] font-semibold text-[#6B1235] shadow-2xs transition-all duration-300"
          style={{
            opacity: progress > 0.45 ? 1 : 0.4,
            transform: progress > 0.45 ? 'translateY(0)' : 'translateY(6px)',
          }}
        >
          <CheckCircle2 className="h-3.5 w-3.5 text-[#2E7D62]" />
          Eksaktong Bilang, Walang Mano-manong Pagta-type
        </span>
      </div>
    </div>
  );
};

const SceneUploadForms: React.FC<{ progress: number }> = ({ progress }) => {
  const dropPhase = Math.min(1, progress * 5.5);
  const rowsVisible = progress > 0.2;
  const thirdRowVisible = progress > 0.36;
  const activeMiniTab = progress >= 0.8 ? 2 : progress >= 0.7 ? 1 : 0;

  return (
    <div className="vg-pop-in w-full max-w-2xl space-y-3">
      {/* Mini 3-tab bar mirroring real Upload Forms & synced to voice cues */}
      <div className="mx-auto grid max-w-md grid-cols-3 gap-1 rounded-xl border border-[#F0B8CD] bg-[#FBDCE8] p-1 shadow-2xs">
        {['Upload Photos', 'Upload Files', 'RA 11261 Guide'].map((label, idx) => (
          <div
            key={label}
            className={`rounded-lg py-1 text-center font-ui text-[11px] font-semibold transition-colors ${
              activeMiniTab === idx ? 'bg-[#C23568] text-white' : 'text-[#6B1235]'
            }`}
          >
            {label}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 items-stretch">
        {/* Left: Animated Photo Dropzone */}
        <div className="sm:col-span-5 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#C23568] bg-white/95 p-3.5 text-center shadow-sm">
          <div className="relative flex items-center justify-center gap-1.5 h-14 w-full">
            {[0, 1, 2].map((idx) => {
              const offsetY = (1 - dropPhase) * (-18 - idx * 8);
              const rotate = (idx - 1) * 7 * (1 - dropPhase * 0.6);
              return (
                <div
                  key={idx}
                  style={{
                    transform: `translateY(${offsetY}px) rotate(${rotate}deg)`,
                    transition: 'transform 220ms ease-out',
                  }}
                  className="flex h-11 w-9 flex-col items-center justify-center rounded-md border border-[#F0B8CD] bg-[#FFF7FA] shadow-xs"
                >
                  <ImageIcon className="h-4 w-4 text-[#C23568]" />
                  <span className="mt-0.5 h-1 w-5 rounded bg-[#F0B8CD]" />
                </div>
              );
            })}
          </div>
          <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#F9D3E2] px-2.5 py-0.5 font-ui text-[10.5px] font-bold text-[#7A173D]">
            <Upload className="h-3 w-3 text-[#C23568]" />
            10, 20, o 50+ Litrato Sabay-sabay
          </div>
          <p className="mt-1 font-subtitle text-[12px] text-[#7A4258]">
            Info Data Sheet ng Aplikante
          </p>
        </div>

        {/* Right: Structured Output Rows with Ñ preserved */}
        <div className="sm:col-span-7 overflow-hidden rounded-xl border border-[#F0B8CD] bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-[#F0B8CD] bg-[#FBDCE8] px-3 py-1.5">
            <span className="font-ui text-[10.5px] font-bold uppercase tracking-[0.05em] text-[#6B1235]">
              Kusa nang Naitala · DECEMBER 2026
            </span>
            <span className="rounded bg-[#C23568] px-1.5 py-0.5 font-ui text-[10px] font-bold text-white">
              Ñ Preserved
            </span>
          </div>
          <div className="divide-y divide-[#F0B8CD]/60 p-2 font-body text-[13px]">
            {[
              {
                name: 'VEREÑA, JOHN MICHAEL',
                meta: 'MAY 21, 2005 · 21 · BS MECH ENG',
                visible: true,
              },
              {
                name: 'VELECINA, DANIELLE FANDIÑO',
                meta: 'DEC 9, 2002 · 24 · BS ECONOMICS',
                visible: rowsVisible,
              },
              {
                name: 'NAVARRO, JCKHIE CHRISTIAÑEL',
                meta: 'FEB 23, 2002 · 24 · BS COMM FLYING',
                visible: thirdRowVisible,
              },
            ].map((row) => (
              <div
                key={row.name}
                style={{
                  opacity: row.visible ? 1 : 0.2,
                  transform: row.visible ? 'translateX(0)' : 'translateX(10px)',
                  transition: 'all 300ms ease-out',
                }}
                className="flex items-center justify-between gap-2 py-1.5 px-1"
              >
                <div className="min-w-0">
                  <div className="truncate font-bold text-[#2D1A22]">{row.name}</div>
                  <div className="truncate text-[11.5px] text-[#7A4258]">{row.meta}</div>
                </div>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2E7D62]" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

const SceneDashboard: React.FC<{ progress: number }> = ({ progress }) => {
  const fill = Math.min(1, progress * 1.9);
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const maleLen = circumference * 0.77 * fill;
  const femaleLen = circumference * 0.23 * fill;

  return (
    <div className="vg-pop-in w-full max-w-2xl space-y-2.5">
      {/* Mini Charts Grid */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {/* Sex Donut Mockup */}
        <div className="overflow-hidden rounded-xl border border-[#F0B8CD] bg-white shadow-sm">
          <div className="border-b border-[#F0B8CD] bg-[#FBDCE8] px-3 py-1 font-title text-[12px] text-[#6B1235]">
            Sex Distribution
          </div>
          <div className="flex items-center justify-center gap-4 p-2.5">
            <svg viewBox="0 0 72 72" className="h-16 w-16 shrink-0" aria-hidden="true">
              <circle cx="36" cy="36" r={radius} fill="none" stroke="#F9D3E2" strokeWidth="10" />
              <circle
                cx="36"
                cy="36"
                r={radius}
                fill="none"
                stroke="#C23568"
                strokeWidth="10"
                strokeDasharray={`${maleLen} ${circumference}`}
                transform="rotate(-90 36 36)"
              />
              <circle
                cx="36"
                cy="36"
                r={radius}
                fill="none"
                stroke="#F19AB8"
                strokeWidth="10"
                strokeDasharray={`${femaleLen} ${circumference}`}
                strokeDashoffset={-maleLen}
                transform="rotate(-90 36 36)"
              />
              <text
                x="36"
                y="40"
                textAnchor="middle"
                fill="#5E1230"
                fontSize="13"
                fontWeight="700"
                fontFamily="Montserrat, sans-serif"
              >
                {Math.round(13 * fill)}
              </text>
            </svg>
            <div className="space-y-1 font-ui text-[11.5px]">
              <div className="flex items-center gap-1.5 text-[#2D1A22]">
                <span className="h-2.5 w-2.5 rounded-full bg-[#C23568]" />
                <span>Male (M):</span>
                <strong className="text-[#5E1230] tabular-nums">10 (77%)</strong>
              </div>
              <div className="flex items-center gap-1.5 text-[#2D1A22]">
                <span className="h-2.5 w-2.5 rounded-full bg-[#F19AB8]" />
                <span>Female (F):</span>
                <strong className="text-[#5E1230] tabular-nums">3 (23%)</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Education & Youth Bars Mockup */}
        <div className="overflow-hidden rounded-xl border border-[#F0B8CD] bg-white shadow-sm">
          <div className="border-b border-[#F0B8CD] bg-[#FBDCE8] px-3 py-1 font-title text-[12px] text-[#6B1235]">
            Education &amp; Youth Status
          </div>
          <div className="space-y-2 p-2.5 font-ui text-[11px]">
            {[
              { label: 'College', val: '13 (100%)', pct: 100 * fill, color: '#C23568' },
              { label: 'Elem / High School', val: '0 (0%)', pct: 8 * fill, color: '#E0638E' },
              { label: 'Out of School Youth', val: '0 (0%)', pct: 8 * fill, color: '#6E2448' },
            ].map((b) => (
              <div key={b.label}>
                <div className="flex justify-between text-[#2D1A22]">
                  <span>{b.label}</span>
                  <strong className="text-[#5E1230]">{b.val}</strong>
                </div>
                <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F9D3E2]">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{ width: `${b.pct}%`, backgroundColor: b.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Mini Search Bar + Verified Table Row Mockup */}
      <div className="rounded-xl border border-[#F0B8CD] bg-white p-2.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0B8CD]/70 pb-2">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0B8CD] bg-[#FFF7FA] px-2.5 py-1 font-body text-[12.5px] text-[#7A4258]">
            <Search className="h-3.5 w-3.5 text-[#C23568]" />
            <span>{progress > 0.4 ? 'VEREÑA' : 'Hanapin ang pangalan o kurso...'}</span>
          </div>
          <div className="flex items-center gap-1 font-ui text-[10px] font-semibold">
            <span className="rounded bg-[#C23568] px-2 py-0.5 text-white">All (13)</span>
            <span className="rounded bg-[#F9D3E2] px-2 py-0.5 text-[#7A173D]">Unverified (2)</span>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 font-body text-[12.5px]">
          <span className="truncate font-bold text-[#2D1A22]">
            1. VEREÑA, JOHN MICHAEL · 21 · BS MECHANICAL ENGINEERING
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <span
              className="inline-flex h-6 w-6 items-center justify-center rounded bg-[#2E7D62] text-white transition-transform duration-300"
              style={{ transform: progress > 0.55 ? 'scale(1.12)' : 'scale(1)' }}
            >
              <Check className="h-3.5 w-3.5" />
            </span>
            <span className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#F0B8CD] bg-[#FFF7FA] text-[#6B1235]">
              <Eye className="h-3.5 w-3.5" />
            </span>
            <span className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#F0B8CD] bg-[#FFF7FA] text-[#B91C3C]">
              <Trash2 className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

const SceneMonthlyReport: React.FC<{ sealDataUrl: string; progress: number }> = ({
  sealDataUrl,
  progress,
}) => {
  const slideDone = Math.min(1, progress * 4.5);
  const highlightActions = progress > 0.72;

  return (
    <div className="vg-pop-in w-full max-w-2xl space-y-3">
      {/* Official Isolated Blue/Peach Long Bond Landscape Sheet Mockup */}
      <div
        style={{
          transform: `translateY(${(1 - slideDone) * 14}px)`,
          opacity: 0.35 + slideDone * 0.65,
          fontFamily: 'Arial, Helvetica, sans-serif',
        }}
        className="mx-auto rounded-lg border-2 border-black bg-white p-3 text-black shadow-md"
      >
        <div className="flex items-center justify-center gap-3 pb-2">
          <div className="h-9 w-9 shrink-0">
            <BarangaySeal
              src={sealDataUrl}
              alt="Barangay Seal"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="text-center text-[10px] sm:text-[11px] font-bold leading-tight">
            <div>ROSTER OF BENEFICIARIES/AVAILEES (RA 11261)</div>
            <div>Barangay Batong Malake, Los Baños, Laguna · DECEMBER 2026</div>
          </div>
        </div>

        <div className="grid grid-cols-12 border border-black text-center text-[8.5px] sm:text-[9.5px] font-bold">
          <div className="col-span-4 border-r border-b border-black bg-[#DEEAF6] py-1">
            NAME OF BENEFICIARY
          </div>
          <div className="col-span-1 border-r border-b border-black bg-[#BDD6EE] py-1">AGE</div>
          <div className="col-span-3 border-r border-b border-black bg-[#DEEAF6] py-1">
            DATE OF BIRTH
          </div>
          <div className="col-span-1 border-r border-b border-black bg-[#DEEAF6] py-1">SEX</div>
          <div className="col-span-3 border-b border-black bg-[#DEEAF6] py-1">EDUCATIONAL LEVEL</div>

          <div className="col-span-4 border-r border-b border-black bg-[#FBE4D5] py-0.5">
            Last / First / Middle
          </div>
          <div className="col-span-1 border-r border-b border-black bg-[#BDD6EE] py-0.5">—</div>
          <div className="col-span-3 border-r border-b border-black bg-[#FBE4D5] py-0.5">
            Month / Date / Year
          </div>
          <div className="col-span-1 border-r border-b border-black bg-[#FBE4D5] py-0.5">M / F</div>
          <div className="col-span-3 border-b border-black bg-[#FBE4D5] py-0.5">Course &amp; OSY</div>

          <div className="col-span-4 border-r border-black py-1 font-normal truncate px-1">
            VEREÑA, JOHN MICHAEL P.
          </div>
          <div className="col-span-1 border-r border-black py-1 font-normal">21</div>
          <div className="col-span-3 border-r border-black py-1 font-normal">MAY 21, 2005</div>
          <div className="col-span-1 border-r border-black py-1 font-normal">/</div>
          <div className="col-span-3 py-1 truncate px-1">BS MECH ENG · NO</div>
        </div>
      </div>

      {/* Privacy + Highlighted Export Buttons */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2E7D62]/35 bg-[#EBF7F2] px-3 py-1 font-ui text-[11px] font-semibold text-[#2E7D62]">
          <ShieldCheck className="h-3.5 w-3.5" />
          Pribadong Tirahan &amp; Numero: Nakatago
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-lg bg-[#C23568] px-3 py-1.5 font-ui text-[11.5px] font-semibold text-white transition-transform duration-300 ${
            highlightActions ? 'scale-105 ring-2 ring-[#F0B8CD]' : ''
          }`}
        >
          <Printer className="h-3.5 w-3.5" />
          Print / Save PDF
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-lg border border-[#F0B8CD] bg-[#F9D3E2] px-3 py-1.5 font-ui text-[11.5px] font-semibold text-[#7A173D] transition-transform duration-300 ${
            highlightActions ? 'scale-105 ring-2 ring-[#C23568]/40' : ''
          }`}
        >
          <FileDown className="h-3.5 w-3.5" />
          Export .docx
          {highlightActions && <CheckCircle2 className="h-3.5 w-3.5 text-[#2E7D62]" />}
        </span>
      </div>
    </div>
  );
};

const SceneConsolidated: React.FC<{ progress: number }> = ({ progress }) => {
  const countFactor = Math.min(1, progress * 1.65);
  const totalVal = Math.round(13 * countFactor);
  const maleVal = Math.round(10 * countFactor);
  const femaleVal = Math.round(3 * countFactor);
  const showBadge = progress > 0.52;

  const sampleMonths = [
    { m: 'JAN', t: '', male: '', f: '' },
    { m: 'FEB – NOV', t: '', male: '', f: '' },
    { m: 'DEC', t: String(totalVal), male: String(maleVal), f: String(femaleVal) },
  ];

  return (
    <div className="vg-pop-in w-full max-w-lg space-y-3">
      <div
        style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
        className="overflow-hidden rounded-lg border-2 border-black bg-white text-black shadow-md"
      >
        <div className="grid grid-cols-6 border-b border-black bg-[#DEEAF6] text-center text-[10px] font-bold">
          <div className="border-r border-black py-1.5">MONTH</div>
          <div className="col-span-2 border-r border-black py-1.5">NO. OF AVAILEES</div>
          <div className="border-r border-black py-1.5">M</div>
          <div className="border-r border-black py-1.5">F</div>
          <div className="py-1.5">COLLEGE</div>
        </div>
        <div className="divide-y divide-black text-center text-[11px]">
          {sampleMonths.map((row) => (
            <div key={row.m} className="grid grid-cols-6">
              <div className="border-r border-black py-1.5 font-bold">{row.m}</div>
              <div className="col-span-2 border-r border-black py-1.5 font-bold tabular-nums">
                {row.t}
              </div>
              <div className="border-r border-black py-1.5 tabular-nums">{row.male}</div>
              <div className="border-r border-black py-1.5 tabular-nums">{row.f}</div>
              <div className="py-1.5 tabular-nums">{row.t}</div>
            </div>
          ))}
          <div className="grid grid-cols-6 bg-[#FBE4D5] font-bold">
            <div className="border-r border-black py-1.5">TOTAL</div>
            <div className="col-span-2 border-r border-black py-1.5 tabular-nums">{totalVal}</div>
            <div className="border-r border-black py-1.5 tabular-nums">{maleVal}</div>
            <div className="border-r border-black py-1.5 tabular-nums">{femaleVal}</div>
            <div className="py-1.5 tabular-nums">{totalVal}</div>
          </div>
        </div>
      </div>

      <div className="flex justify-center">
        <span
          style={{
            opacity: showBadge ? 1 : 0.25,
            transform: showBadge ? 'scale(1)' : 'scale(0.9)',
            transition: 'all 300ms ease-out',
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#2E7D62]/40 bg-[#2E7D62] px-4 py-1.5 font-ui text-[12.5px] font-bold text-white shadow-sm"
        >
          <CheckCircle2 className="h-4 w-4" />
          100% Tugma! Buwanang Ulat = Consolidated Report
        </span>
      </div>
    </div>
  );
};

const SceneDriveAndSettings: React.FC<{
  sealDataUrl: string;
  progress: number;
  onGoToUploadForms: () => void;
}> = ({ sealDataUrl, progress, onGoToUploadForms }) => {
  return (
    <div className="vg-pop-in w-full max-w-2xl space-y-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* Left: Google Drive Cloud Sync Card */}
        <div className="overflow-hidden rounded-xl border border-[#F0B8CD] bg-white shadow-sm">
          <div className="flex items-center gap-2 border-b border-[#F0B8CD] bg-[#FBDCE8] px-3.5 py-2">
            <HardDrive className="h-4 w-4 text-[#C23568]" />
            <span className="font-title text-[13px] text-[#6B1235]">Google Drive</span>
          </div>
          <div className="p-3.5 space-y-2">
            <div className="flex items-center gap-2.5 rounded-lg border border-[#F0B8CD]/80 bg-[#FFF7FA] p-2">
              <CloudUpload className="vg-float h-5 w-5 shrink-0 text-[#C23568]" />
              <div className="min-w-0">
                <div className="truncate font-ui text-[11.5px] font-bold text-[#2D1A22]">
                  FTJS_DECEMBER_2026_Monthly.docx
                </div>
                <div className="font-subtitle text-[11.5px] text-[#2E7D62]">
                  Ligtas na naka-save sa Cloud
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 font-body text-[12.5px] text-[#4A2B38]">
              <FileText className="h-3.5 w-3.5 text-[#C23568] shrink-0" />
              <span>Madaling balikan anumang oras sa kahit anong computer</span>
            </div>
          </div>
        </div>

        {/* Right: Barangay Settings Card */}
        <div className="overflow-hidden rounded-xl border border-[#F0B8CD] bg-white shadow-sm">
          <div className="flex items-center gap-2 border-b border-[#F0B8CD] bg-[#FBDCE8] px-3.5 py-2">
            <Settings className="h-4 w-4 text-[#C23568]" />
            <span className="font-title text-[13px] text-[#6B1235]">Barangay Settings</span>
          </div>
          <div className="p-3.5 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 shrink-0 rounded-full border border-[#F0B8CD] bg-white p-0.5">
                <BarangaySeal
                  src={sealDataUrl}
                  alt="Barangay Seal"
                  className="h-full w-full rounded-full object-contain"
                />
              </div>
              <div className="font-body text-[12.5px] leading-snug text-[#4A2B38]">
                Palitan ang selyo, pirma ng Punong Barangay, at mga opisyal
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-md border border-[#F0B8CD] bg-[#F9D3E2] px-2 py-1 font-ui text-[10.5px] font-semibold text-[#7A173D]">
                <FileSpreadsheet className="h-3 w-3 text-[#C23568]" />
                Download Excel Copy
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-[#F0B8CD] bg-[#FFF7FA] px-2 py-1 font-ui text-[10.5px] font-semibold text-[#6B1235]">
                <Download className="h-3 w-3 text-[#C23568]" />
                Save Backup File
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Final Berry-Pink CTA Button */}
      <div className="flex justify-center">
        <button
          type="button"
          onClick={onGoToUploadForms}
          style={{
            transform: progress > 0.74 ? 'scale(1.03)' : 'scale(1)',
            transition: 'transform 260ms ease',
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#C23568] px-5 py-2.5 font-ui text-[13.5px] font-bold text-white shadow-[0_6px_18px_rgba(194,53,104,0.35)] transition-colors hover:bg-[#A32453]"
        >
          <span>Pumunta sa Upload Forms</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
