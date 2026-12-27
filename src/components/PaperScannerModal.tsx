import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Maximize2,
  RotateCcw,
  RotateCw,
  ScanText,
  X,
} from 'lucide-react';
import {
  compressCanvasToJpegBase64,
  DEFAULT_PAPER_CORNERS,
  FULL_IMAGE_CORNERS,
  loadFileToCanvas,
  rotateCanvas90CW,
  warpAndEnhancePaper,
  type Point2D,
  type QuadCorners,
  type ScanFilter,
} from '../lib/documentScanner';
import type { CompressedPhotoResult } from '../lib/utils';

type ScannerStep = 'camera' | 'crop' | 'enhance';

interface PaperScannerModalProps {
  onClose: () => void;
  onScanComplete: (photo: CompressedPhotoResult) => Promise<void> | void;
  fileNamePrefix?: string;
}

export function PaperScannerModal({
  onClose,
  onScanComplete,
  fileNamePrefix = 'lab-paper',
}: PaperScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cropBoxRef = useRef<HTMLDivElement | null>(null);
  const draggingIdxRef = useRef<number | null>(null);
  const libraryInputId = useId();
  const cameraInputId = useId();

  const [step, setStep] = useState<ScannerStep>('camera');
  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [sourceCanvas, setSourceCanvas] = useState<HTMLCanvasElement | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string>('');
  const [corners, setCorners] = useState<QuadCorners>(DEFAULT_PAPER_CORNERS);

  const [filter, setFilter] = useState<ScanFilter>('scan');
  const [enhancedCanvas, setEnhancedCanvas] = useState<HTMLCanvasElement | null>(null);
  const [enhancedPreviewUrl, setEnhancedPreviewUrl] = useState<string>('');
  const [approxKb, setApproxKb] = useState<number>(0);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    setCameraState('starting');
    setErrorMsg(null);
    stopCamera();
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('UNAVAILABLE');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        if (video.readyState < 1) {
          await new Promise<void>((resolve) => {
            const onReady = () => {
              video.removeEventListener('loadedmetadata', onReady);
              resolve();
            };
            video.addEventListener('loadedmetadata', onReady);
            window.setTimeout(onReady, 2000);
          });
        }
        await video.play();
      }
      setCameraState('active');
    } catch (err) {
      setCameraState('error');
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'UNAVAILABLE') {
        setErrorMsg('Live viewfinder unavailable. Tap "Use Camera" or "Photo Library" below to scan a paper.');
      } else if (msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('notallowed')) {
        setErrorMsg('Camera access denied. Allow camera in Safari settings, or pick a photo of the result paper.');
      } else {
        setErrorMsg('Could not open camera preview. Use the camera capture button or pick from Photo Library.');
      }
    }
  }, [stopCamera]);

  useEffect(() => {
    if (step === 'camera') {
      void startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [step, startCamera, stopCamera]);

  const setSourceFromCanvas = (canvas: HTMLCanvasElement, initialCorners: QuadCorners = DEFAULT_PAPER_CORNERS) => {
    setSourceCanvas(canvas);
    setSourcePreviewUrl(canvas.toDataURL('image/jpeg', 0.85));
    setCorners(initialCorners);
    setErrorMsg(null);
    setStep('crop');
  };

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setErrorMsg('Camera frame is still loading. Wait a moment or tap Native / Library below.');
      return;
    }
    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
    const w = Math.max(1, Math.round(video.videoWidth * scale));
    const h = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    stopCamera();
    setSourceFromCanvas(canvas, DEFAULT_PAPER_CORNERS);
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;
    setProcessing(true);
    setErrorMsg(null);
    try {
      const canvas = await loadFileToCanvas(file, 1600);
      stopCamera();
      setSourceFromCanvas(canvas, DEFAULT_PAPER_CORNERS);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not open selected image.');
    } finally {
      inputEl.value = '';
      setProcessing(false);
    }
  };

  const handleRotateSource = () => {
    if (!sourceCanvas) return;
    const rotated = rotateCanvas90CW(sourceCanvas);
    // Rotate corner coords 90deg CW: (x, y) -> (1 - y, x) and shift cyclic order
    const rotPt = (p: Point2D): Point2D => ({ x: 1 - p.y, y: p.x });
    const nextCorners: QuadCorners = [
      rotPt(corners[3]),
      rotPt(corners[0]),
      rotPt(corners[1]),
      rotPt(corners[2]),
    ];
    setSourceFromCanvas(rotated, nextCorners);
  };

  const generateEnhanced = useCallback(
    (src: HTMLCanvasElement, quad: QuadCorners, nextFilter: ScanFilter) => {
      setProcessing(true);
      setErrorMsg(null);
      // Defer slightly so loading indicator paints smoothly on iPhone
      window.setTimeout(() => {
        try {
          const warped = warpAndEnhancePaper(src, quad, nextFilter);
          setEnhancedCanvas(warped);
          const url = warped.toDataURL('image/jpeg', 0.8);
          setEnhancedPreviewUrl(url);
          const approx = Math.round(((url.length - 23) * 3) / 4 / 1024);
          setApproxKb(Math.max(1, approx));
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Could not process scan.');
        } finally {
          setProcessing(false);
        }
      }, 20);
    },
    []
  );

  const handleProceedToEnhance = () => {
    if (!sourceCanvas) return;
    setStep('enhance');
    generateEnhanced(sourceCanvas, corners, filter);
  };

  const handleFilterChange = (nextFilter: ScanFilter) => {
    if (nextFilter === filter) return;
    setFilter(nextFilter);
    if (sourceCanvas) {
      generateEnhanced(sourceCanvas, corners, nextFilter);
    }
  };

  const handleAttachScan = async () => {
    if (!enhancedCanvas) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const compressed = compressCanvasToJpegBase64(enhancedCanvas, `${fileNamePrefix}-${stamp}`);
      await onScanComplete(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save scanned paper.');
      setSaving(false);
    }
  };

  // Drag corner logic for Stage 2
  const updateCornerFromPointer = (clientX: number, clientY: number) => {
    const idx = draggingIdxRef.current;
    const box = cropBoxRef.current;
    if (idx === null || !box) return;
    const rect = box.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    setCorners((prev) => {
      const next = [...prev] as QuadCorners;
      next[idx] = { x: nx, y: ny };
      return next;
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingIdxRef.current === null) return;
    e.preventDefault();
    updateCornerFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = () => {
    draggingIdxRef.current = null;
  };

  const svgPoints = corners.map((p) => `${p.x * 100},${p.y * 100}`).join(' ');

  const modalEl = (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[90] bg-[#091517] flex flex-col pt-safe pb-safe text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Test result paper scanner"
    >
      {/* Visually hidden pickers triggered natively via <label htmlFor> */}
      <input
        id={libraryInputId}
        type="file"
        accept="image/*"
        onChange={(e) => void handleFilePicked(e)}
        className="sr-only"
      />
      <input
        id={cameraInputId}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleFilePicked(e)}
        className="sr-only"
      />

      {/* Top Header */}
      <div className="px-4 h-14 flex items-center justify-between shrink-0 bg-black/30 border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <ScanText className="w-5 h-5 text-[#7DD3D4] shrink-0" />
          <h2 className="text-base font-semibold truncate">
            {step === 'camera' && 'Scan result paper'}
            {step === 'crop' && 'Align paper corners'}
            {step === 'enhance' && 'Review scanned paper'}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          aria-label="Close scanner"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-white/85 hover:bg-white/10 cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Workspace */}
      {step === 'camera' && (
        <>
          <div className="relative flex-1 bg-black overflow-hidden flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover ${cameraState === 'active' ? 'opacity-100' : 'opacity-20'}`}
            />

            {/* Paper Alignment Guide */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6 sm:p-10">
              <div className="relative w-full max-w-xs aspect-[3/4] max-h-[68vh]">
                <span className="absolute top-0 left-0 w-9 h-9 border-t-[3px] border-l-[3px] border-[#7DD3D4] rounded-tl-xl" />
                <span className="absolute top-0 right-0 w-9 h-9 border-t-[3px] border-r-[3px] border-[#7DD3D4] rounded-tr-xl" />
                <span className="absolute bottom-0 left-0 w-9 h-9 border-b-[3px] border-l-[3px] border-[#7DD3D4] rounded-bl-xl" />
                <span className="absolute bottom-0 right-0 w-9 h-9 border-b-[3px] border-r-[3px] border-[#7DD3D4] rounded-br-xl" />
                <div className="absolute inset-0 border border-white/25 rounded-xl" />
              </div>
              <p className="mt-4 text-xs text-white/90 bg-black/55 backdrop-blur-sm px-3.5 py-1.5 rounded-lg text-center">
                Place the lab report paper flat inside the frame
              </p>
            </div>

            {cameraState === 'starting' && (
              <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center gap-2">
                <Loader2 className="w-7 h-7 animate-spin text-[#7DD3D4]" />
                <span className="text-sm text-white/90">Opening camera...</span>
              </div>
            )}

            {processing && (
              <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-2">
                <Loader2 className="w-7 h-7 animate-spin text-[#7DD3D4]" />
                <span className="text-sm text-white/90">Loading paper image...</span>
              </div>
            )}
          </div>

          <div className="px-4 py-5 bg-[#0C1D20] border-t border-white/10 shrink-0 space-y-3">
            {errorMsg && (
              <p className="text-xs text-[#FECACA] bg-[#B91C1C]/25 border border-[#F87171]/35 px-3 py-2 rounded-xl leading-relaxed">
                {errorMsg}
              </p>
            )}

            <div className="flex items-center justify-around gap-4 max-w-sm mx-auto">
              <label
                htmlFor={libraryInputId}
                className="min-h-[52px] min-w-[78px] px-3 rounded-xl bg-white/10 hover:bg-white/18 text-xs font-medium flex flex-col items-center justify-center gap-1 cursor-pointer"
              >
                <ImagePlus className="w-5 h-5" />
                Library
              </label>

              {cameraState === 'active' ? (
                <button
                  type="button"
                  onClick={handleCaptureFrame}
                  aria-label="Capture test result paper"
                  className="w-[72px] h-[72px] rounded-full border-4 border-white p-1.5 flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                >
                  <span className="w-full h-full rounded-full bg-white" />
                </button>
              ) : (
                <label
                  htmlFor={cameraInputId}
                  className="min-h-[52px] px-5 rounded-xl bg-[#0B6A6C] hover:bg-[#0E7D80] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Camera className="w-5 h-5" />
                  Use Camera
                </label>
              )}

              <label
                htmlFor={cameraInputId}
                className="min-h-[52px] min-w-[78px] px-3 rounded-xl bg-white/10 hover:bg-white/18 text-xs font-medium flex flex-col items-center justify-center gap-1 cursor-pointer"
              >
                <Camera className="w-5 h-5" />
                Native
              </label>
            </div>
          </div>
        </>
      )}

      {step === 'crop' && sourcePreviewUrl && (
        <>
          <div
            className="flex-1 overflow-hidden flex items-center justify-center p-5 bg-[#091517] touch-none"
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <div ref={cropBoxRef} className="relative inline-block max-w-full max-h-full">
              <img
                src={sourcePreviewUrl}
                alt="Captured paper to crop"
                draggable={false}
                className="block max-w-full max-h-[64dvh] w-auto h-auto rounded-lg select-none pointer-events-none"
              />

              {/* SVG Quad Overlay with Dimmed Outside Mask */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                <defs>
                  <mask id="paper-crop-mask">
                    <rect x="0" y="0" width="100" height="100" fill="white" />
                    <polygon points={svgPoints} fill="black" />
                  </mask>
                </defs>
                <rect
                  x="0"
                  y="0"
                  width="100"
                  height="100"
                  fill="rgba(9, 21, 23, 0.52)"
                  mask="url(#paper-crop-mask)"
                />
                <polygon
                  points={svgPoints}
                  fill="none"
                  stroke="#7DD3D4"
                  strokeWidth="0.65"
                />
              </svg>

              {/* 4 Draggable Corner Handles (48px touch hitbox) */}
              {corners.map((pt, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Drag corner ${idx + 1}`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    draggingIdxRef.current = idx;
                  }}
                  style={{
                    left: `${pt.x * 100}%`,
                    top: `${pt.y * 100}%`,
                  }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-12 h-12 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
                >
                  <span className="w-6 h-6 rounded-full bg-white border-[3px] border-[#0B6A6C] shadow-md" />
                </button>
              ))}
            </div>
          </div>

          <div className="px-4 py-4 bg-[#0C1D20] border-t border-white/10 shrink-0 space-y-3">
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleRotateSource}
                className="min-h-[42px] px-3.5 rounded-xl bg-white/10 hover:bg-white/18 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
                Rotate
              </button>
              <button
                type="button"
                onClick={() => setCorners(FULL_IMAGE_CORNERS)}
                className="min-h-[42px] px-3.5 rounded-xl bg-white/10 hover:bg-white/18 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
                Full page
              </button>
              <button
                type="button"
                onClick={() => setStep('camera')}
                className="min-h-[42px] px-3.5 rounded-xl bg-white/10 hover:bg-white/18 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Retake
              </button>
            </div>

            <button
              type="button"
              onClick={handleProceedToEnhance}
              className="w-full max-w-md mx-auto min-h-[48px] px-5 rounded-xl bg-[#0B6A6C] hover:bg-[#0E7D80] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              Straighten & preview
            </button>
          </div>
        </>
      )}

      {step === 'enhance' && (
        <>
          <div className="relative flex-1 overflow-hidden flex items-center justify-center p-5 bg-[#091517]">
            {processing ? (
              <div className="flex flex-col items-center gap-3 text-white">
                <Loader2 className="w-7 h-7 animate-spin text-[#7DD3D4]" />
                <span className="text-sm">Enhancing scanned paper...</span>
              </div>
            ) : enhancedPreviewUrl ? (
              <img
                src={enhancedPreviewUrl}
                alt="Enhanced scanned test result paper"
                className="max-w-full max-h-[64dvh] object-contain rounded-lg shadow-2xl bg-white"
              />
            ) : null}
          </div>

          <div className="px-4 py-4 bg-[#0C1D20] border-t border-white/10 shrink-0 space-y-3">
            {errorMsg && (
              <p className="text-xs text-[#FECACA] text-center" role="alert">
                {errorMsg}
              </p>
            )}

            {/* Scan filter switcher */}
            <div className="max-w-md mx-auto flex items-center justify-between gap-3">
              <div className="grid grid-cols-3 gap-1 p-1 bg-white/10 rounded-xl flex-1">
                {(
                  [
                    { id: 'scan', label: 'Scan Color' },
                    { id: 'bw', label: 'Clean B&W' },
                    { id: 'original', label: 'Original' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={processing || saving}
                    onClick={() => handleFilterChange(opt.id)}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      filter === opt.id
                        ? 'bg-[#0B6A6C] text-white'
                        : 'text-white/75 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {approxKb > 0 && !processing && (
                <span className="font-mono text-[11px] text-white/65 tabular-nums whitespace-nowrap shrink-0">
                  ~{approxKb} KB
                </span>
              )}
            </div>

            <div className="max-w-md mx-auto grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={processing || saving}
                onClick={() => setStep('crop')}
                className="min-h-[48px] px-4 rounded-xl bg-white/12 hover:bg-white/20 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                Adjust crop
              </button>
              <button
                type="button"
                disabled={processing || saving || !enhancedCanvas}
                onClick={() => void handleAttachScan()}
                className="min-h-[48px] px-4 rounded-xl bg-[#0B6A6C] hover:bg-[#0E7D80] disabled:opacity-55 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                {saving ? 'Adding...' : 'Attach paper'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalEl, document.body)
    : modalEl;
}
