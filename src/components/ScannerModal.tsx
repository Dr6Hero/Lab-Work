import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { Camera, ImageUp, Keyboard, Loader2, X } from 'lucide-react';
import { parseLabPassPayload } from '../lib/utils';
import { getTranslations, type AppLang } from '../lib/i18n';
import type { MemberRole } from '../types';

interface ScannerModalProps {
  lang?: AppLang;
  onClose: () => void;
  onJoinCode: (code: string, mode: MemberRole) => Promise<void>;
  onSwitchToManual: (initialCode?: string, initialMode?: MemberRole) => void;
}

export function ScannerModal({
  lang = 'en',
  onClose,
  onJoinCode,
  onSwitchToManual,
}: ScannerModalProps) {
  const t = getTranslations(lang);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const handledRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fallbackMode, setFallbackMode] = useState<MemberRole>('visitor');
  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const stopCamera = () => {
    try {
      controlsRef.current?.stop();
    } catch {
      // ignore stop errors
    }
    controlsRef.current = null;
  };

  const handleDecoded = async (rawText: string) => {
    if (handledRef.current) return;
    handledRef.current = true;
    stopCamera();

    const parsed = parseLabPassPayload(rawText);
    if (!parsed.code) {
      handledRef.current = false;
      setErrorMsg(t.invalidCodeError);
      return;
    }

    const mode: MemberRole =
      parsed.type === 'admin'
        ? 'admin'
        : parsed.type === 'doctor'
        ? 'doctor'
        : parsed.type === 'workstation'
        ? 'workstation'
        : parsed.type === 'visitor'
        ? 'visitor'
        : fallbackMode;

    setProcessing(true);
    setErrorMsg(null);
    try {
      await onJoinCode(parsed.code, mode);
    } catch (err) {
      setProcessing(false);
      handledRef.current = false;
      setErrorMsg(err instanceof Error ? err.message : t.scanJoinFailed);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.QR_CODE,
      BarcodeFormat.CODE_128,
    ]);
    const reader = new BrowserMultiFormatReader(hints);

    const start = async () => {
      if (!videoRef.current) return;
      try {
        setCameraState('starting');
        setErrorMsg(null);
        const controls = await reader.decodeFromConstraints(
          {
            video: {
              facingMode: { ideal: 'environment' },
            },
          },
          videoRef.current,
          (result) => {
            if (result && !handledRef.current && !cancelled) {
              void handleDecoded(result.getText());
            }
          }
        );
        if (cancelled) {
          controls.stop();
          return;
        }
        controlsRef.current = controls;
        setCameraState('active');
      } catch {
        if (cancelled) return;
        setCameraState('error');
        setErrorMsg(t.cameraError);
      }
    };

    void start();
    return () => {
      cancelled = true;
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePhotoScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setProcessing(true);
    setErrorMsg(null);
    const objectUrl = URL.createObjectURL(file);
    try {
      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.QR_CODE,
        BarcodeFormat.CODE_128,
      ]);
      const reader = new BrowserMultiFormatReader(hints);
      const res = await reader.decodeFromImageUrl(objectUrl);
      await handleDecoded(res.getText());
    } catch {
      setProcessing(false);
      setErrorMsg(t.noBarcodeFoundInPhoto);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  return (
    <div
      dir={t.isAr ? 'rtl' : 'ltr'}
      lang={lang}
      className="fixed inset-0 z-50 bg-[#0A181A] flex flex-col pt-safe pb-safe"
    >
      {/* Top bar */}
      <div className="px-4 h-14 flex items-center justify-between text-white shrink-0">
        <div className="flex items-center gap-2">
          <Camera className="w-5 h-5 text-[#7DD3D4]" />
          <h2 className="text-base font-semibold">{t.scanPassTitle}</h2>
        </div>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          aria-label={t.close}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-white/80 hover:bg-white/10 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Camera Viewport */}
      <div className="relative flex-1 overflow-hidden flex items-center justify-center bg-black">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`w-full h-full object-cover ${cameraState === 'error' ? 'opacity-20' : 'opacity-100'}`}
        />

        {/* Clean Viewfinder Frame */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-8">
          <div dir="ltr" className="relative w-64 h-64 sm:w-72 sm:h-72">
            <span className="absolute top-0 left-0 w-9 h-9 border-t-4 border-l-4 border-[#7DD3D4] rounded-tl-2xl" />
            <span className="absolute top-0 right-0 w-9 h-9 border-t-4 border-r-4 border-[#7DD3D4] rounded-tr-2xl" />
            <span className="absolute bottom-0 left-0 w-9 h-9 border-b-4 border-l-4 border-[#7DD3D4] rounded-bl-2xl" />
            <span className="absolute bottom-0 right-0 w-9 h-9 border-b-4 border-r-4 border-[#7DD3D4] rounded-br-2xl" />
          </div>
          <p className="mt-5 text-center text-xs text-white/90 bg-black/50 backdrop-blur-sm px-3.5 py-2 rounded-xl max-w-xs">
            {t.scannerHint}
          </p>
        </div>

        {(cameraState === 'starting' || processing) && (
          <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center gap-3 text-white">
            <Loader2 className="w-7 h-7 animate-spin text-[#7DD3D4]" />
            <p className="text-sm font-medium">
              {processing ? t.joiningGroup : t.startingCamera}
            </p>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="bg-[#0F2426] text-white px-4 pt-4 pb-5 space-y-3 shrink-0 border-t border-white/10">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-[#B91C1C]/25 border border-[#F87171]/40 text-xs text-[#FECACA] leading-relaxed">
            {errorMsg}
          </div>
        )}

        {/* Fallback mode selector for plain Code-128 barcodes */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-white/70">{t.plainBarcodeAs}</span>
          <div className="inline-flex bg-white/10 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setFallbackMode('visitor')}
              className={`min-h-[34px] px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                fallbackMode === 'visitor'
                  ? 'bg-[#0B6A6C] text-white'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              {t.visitorRole}
            </button>
            <button
              type="button"
              onClick={() => setFallbackMode('admin')}
              className={`min-h-[34px] px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                fallbackMode === 'admin'
                  ? 'bg-[#0B6A6C] text-white'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              {t.adminRole}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handlePhotoScan(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={processing}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[48px] px-4 rounded-xl bg-white/12 text-white text-sm font-semibold hover:bg-white/20 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ImageUp className="w-4 h-4" />
            {t.scanPhoto}
          </button>
          <button
            type="button"
            disabled={processing}
            onClick={() => {
              stopCamera();
              onSwitchToManual('', fallbackMode);
            }}
            className="min-h-[48px] px-4 rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#0E7D80] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Keyboard className="w-4 h-4" />
            {t.enterCodeBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
