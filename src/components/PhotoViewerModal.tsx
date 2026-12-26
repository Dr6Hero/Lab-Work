import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, Minus, Plus, RotateCcw, X } from 'lucide-react';
import type { LabAttachment } from '../types';
import { toImageDataUrl } from '../lib/utils';
import { getTranslations, type AppLang } from '../lib/i18n';

interface PhotoViewerModalProps {
  attachments: LabAttachment[];
  initialIndex: number;
  lang?: AppLang;
  onClose: () => void;
}

function getTouchDistance(t1: React.Touch, t2: React.Touch): number {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

export function PhotoViewerModal({
  attachments,
  initialIndex,
  lang = 'en',
  onClose,
}: PhotoViewerModalProps) {
  const t = getTranslations(lang);
  const [index, setIndex] = useState(
    Math.min(Math.max(initialIndex, 0), Math.max(attachments.length - 1, 0))
  );
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});

  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef(1);
  const panStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const lastTapRef = useRef<number>(0);

  const current = attachments[index];

  const resetZoom = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  useEffect(() => {
    resetZoom();
  }, [index]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && attachments.length > 1) {
        setIndex((i) => (i - 1 + attachments.length) % attachments.length);
      }
      if (e.key === 'ArrowRight' && attachments.length > 1) {
        setIndex((i) => (i + 1) % attachments.length);
      }
      if (e.key === '+' || e.key === '=') {
        setScale((s) => Math.min(4, Number((s + 0.5).toFixed(2))));
      }
      if (e.key === '-') {
        setScale((s) => {
          const next = Math.max(1, Number((s - 0.5).toFixed(2)));
          if (next === 1) setOffset({ x: 0, y: 0 });
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [attachments.length, onClose]);

  if (!current) return null;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      pinchStartDistRef.current = getTouchDistance(e.touches[0], e.touches[1]);
      pinchStartScaleRef.current = scale;
      panStartRef.current = null;
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        if (scale > 1.05) {
          resetZoom();
        } else {
          setScale(2.5);
        }
        lastTapRef.current = 0;
        return;
      }
      lastTapRef.current = now;
      if (scale > 1) {
        panStartRef.current = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          ox: offset.x,
          oy: offset.y,
        };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      const nextScale = Math.min(
        4,
        Math.max(1, pinchStartScaleRef.current * (dist / pinchStartDistRef.current))
      );
      setScale(nextScale);
      if (nextScale <= 1.02) {
        setOffset({ x: 0, y: 0 });
      }
    } else if (e.touches.length === 1 && panStartRef.current && scale > 1) {
      const dx = e.touches[0].clientX - panStartRef.current.x;
      const dy = e.touches[0].clientY - panStartRef.current.y;
      setOffset({
        x: panStartRef.current.ox + dx,
        y: panStartRef.current.oy + dy,
      });
    }
  };

  const handleTouchEnd = () => {
    pinchStartDistRef.current = null;
    panStartRef.current = null;
    if (scale < 1.05) {
      resetZoom();
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.3 : -0.3;
    setScale((s) => {
      const next = Math.min(4, Math.max(1, Number((s + delta).toFixed(2))));
      if (next === 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  return (
    <div
      dir={t.isAr ? 'rtl' : 'ltr'}
      lang={lang}
      className="fixed inset-0 z-[70] bg-black flex flex-col pt-safe pb-safe select-none"
      role="dialog"
      aria-modal="true"
      aria-label={t.reportPhotosHeading}
    >
      {/* Top toolbar */}
      <div className="px-4 h-14 flex items-center justify-between text-white shrink-0 bg-black/70 backdrop-blur-sm z-10">
        <div className="min-w-0 pe-3">
          <p className="text-sm font-medium truncate">{current.fileName}</p>
          <p className="text-[11px] text-white/60 tabular-nums">
            <span>{t.photoCounter(index + 1, attachments.length)}</span>
            {' · '}
            <span dir="ltr" className="font-mono">{Math.round(scale * 100)}%</span>
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-white/90 hover:bg-white/15 cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main pinch-to-zoom canvas */}
      <div
        dir="ltr"
        className="relative flex-1 overflow-hidden flex items-center justify-center touch-none"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onWheel={handleWheel}
        onDoubleClick={() => (scale > 1.05 ? resetZoom() : setScale(2.5))}
      >
        {(() => {
          const src = toImageDataUrl(current.base64Data, current.mimeType);
          const hasFailed = !src || Boolean(failedIds[current.id]);
          if (hasFailed) {
            return (
              <div
                dir={t.isAr ? 'rtl' : 'ltr'}
                className="px-6 py-8 rounded-2xl bg-white/10 text-white text-center max-w-xs mx-4 flex flex-col items-center gap-3"
              >
                <ImageOff className="w-8 h-8 text-white/75" />
                <p className="text-sm font-semibold">{t.photoRenderError}</p>
                <p className="text-xs text-white/60 break-all">{current.fileName}</p>
              </div>
            );
          }
          return (
            <img
              src={src}
              alt={current.fileName}
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() =>
                setFailedIds((prev) => ({
                  ...prev,
                  [current.id]: true,
                }))
              }
              className="max-w-full max-h-full object-contain transition-transform duration-100 ease-out"
              style={{
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              }}
            />
          );
        })()}

        {attachments.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => setIndex((i) => (i - 1 + attachments.length) % attachments.length)}
              aria-label={t.previousPhoto}
              className="absolute left-3 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/80 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setIndex((i) => (i + 1) % attachments.length)}
              aria-label={t.nextPhoto}
              className="absolute right-3 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/80 cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}
      </div>

      {/* Bottom zoom controls */}
      <div className="px-4 py-3 bg-black/80 flex items-center justify-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() =>
            setScale((s) => {
              const next = Math.max(1, Number((s - 0.5).toFixed(2)));
              if (next === 1) setOffset({ x: 0, y: 0 });
              return next;
            })
          }
          aria-label={t.zoomOut}
          className="min-h-[44px] min-w-[44px] rounded-xl bg-white/12 text-white flex items-center justify-center hover:bg-white/20 cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={resetZoom}
          className="min-h-[44px] px-4 rounded-xl bg-white/12 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-white/20 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {t.isAr ? 'إعادة الضبط' : 'Reset zoom'}
        </button>
        <button
          type="button"
          onClick={() => setScale((s) => Math.min(4, Number((s + 0.5).toFixed(2))))}
          aria-label={t.zoomIn}
          className="min-h-[44px] min-w-[44px] rounded-xl bg-white/12 text-white flex items-center justify-center hover:bg-white/20 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
