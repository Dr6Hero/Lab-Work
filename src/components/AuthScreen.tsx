import { useRef, useState } from 'react';
import { Check, Copy, Download, Loader2, QrCode, Search, ShieldCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { PWAInstallButton } from './PWAInstall';
import { copyToClipboard } from '../lib/utils';

const PUBLIC_SITE_URL = 'https://lab-work-zeta.vercel.app';
const PUBLIC_SITE_LABEL = 'lab-work-zeta.vercel.app';

interface AuthScreenProps {
  loading: boolean;
  error: string | null;
  onSignIn: () => void;
}

export function AuthScreen({ loading, error, onSignIn }: AuthScreenProps) {
  const qrContainerRef = useRef<HTMLDivElement | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCopyLink = async () => {
    const ok = await copyToClipboard(PUBLIC_SITE_URL);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const handleDownloadQr = () => {
    const svg = qrContainerRef.current?.querySelector('svg');
    if (!svg) return;

    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svg);
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const size = 1024;
      const height = 1180;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        return;
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, height);

      ctx.fillStyle = '#0B6A6C';
      ctx.font = 'bold 56px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('LabPass', size / 2, 102);

      const qrSize = 760;
      const qrX = (size - qrSize) / 2;
      const qrY = 148;
      ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

      ctx.fillStyle = '#112426';
      ctx.font = '600 34px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('Scan to view your lab results', size / 2, 995);

      ctx.fillStyle = '#526669';
      ctx.font = '500 28px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(PUBLIC_SITE_LABEL, size / 2, 1055);

      URL.revokeObjectURL(url);

      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = 'LabPass-Website-QR.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  return (
    <div className="min-h-dvh bg-[#F4F7F7] flex flex-col pt-safe pb-safe">
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-[#0B6A6C] flex items-center justify-center">
            <span className="text-white font-bold text-sm leading-none">+</span>
          </div>
          <span className="text-lg font-bold tracking-tight text-[#112426] whitespace-nowrap">
            LabPass
          </span>
        </div>
        <PWAInstallButton />
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-8 lg:py-16 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left column: Clear value & Google Sign-In */}
          <div className="lg:col-span-6 max-w-xl">
            <h1 className="text-[clamp(2rem,4vw,3.1rem)] font-bold tracking-tight text-[#112426] leading-[1.12] [text-wrap:balance]">
              Clinical lab results, ready on any phone
            </h1>
            <p className="mt-4 text-[15px] sm:text-base text-[#526669] leading-relaxed">
              Scan a clinic QR pass or Code-128 barcode to search patient results, inspect attached report photos, and manage lab team access in real time.
            </p>

            <div className="mt-8">
              <button
                type="button"
                onClick={onSignIn}
                disabled={loading}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-3 min-h-[52px] px-7 rounded-xl bg-[#0B6A6C] text-white text-[15px] font-semibold hover:bg-[#085456] active:scale-[0.99] disabled:opacity-65 disabled:cursor-not-allowed transition-all shadow-sm cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center shrink-0">
                    <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09a6.6 6.6 0 0 1 0-4.18V7.07H2.18a11 11 0 0 0 0 9.86l3.66-2.84z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                  </span>
                )}
                {loading ? 'Signing in...' : 'Continue with Google'}
              </button>

              {error && (
                <p className="mt-3 text-sm text-[#B91C1C] leading-snug" role="alert">
                  {error}
                </p>
              )}

              <p className="mt-3 text-xs text-[#6E8285]">
                Verified Google account required. Syncs seamlessly with LabPass Android.
              </p>
            </div>

            <div className="mt-10 pt-6 border-t border-[#DDE5E5] grid grid-cols-1 sm:grid-cols-3 gap-5">
              <div>
                <QrCode className="w-4 h-4 text-[#0B6A6C]" />
                <p className="mt-2 text-sm font-semibold text-[#112426]">QR & Code-128</p>
                <p className="mt-0.5 text-xs text-[#526669]">Instant visitor and admin pass scanning.</p>
              </div>
              <div>
                <Search className="w-4 h-4 text-[#0B6A6C]" />
                <p className="mt-2 text-sm font-semibold text-[#112426]">Fast lookup</p>
                <p className="mt-0.5 text-xs text-[#526669]">Find reports by patient name or file number.</p>
              </div>
              <div>
                <ShieldCheck className="w-4 h-4 text-[#0B6A6C]" />
                <p className="mt-2 text-sm font-semibold text-[#112426]">Role locked</p>
                <p className="mt-0.5 text-xs text-[#526669]">Up to 5 admins per group, unlimited visitors.</p>
              </div>
            </div>
          </div>

          {/* Right column: Real scannable website QR code for patients */}
          <div className="lg:col-span-6 flex justify-center lg:justify-end">
            <div className="w-full max-w-sm bg-white border border-[#DDE5E5] rounded-3xl p-6 shadow-sm">
              <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#E9EFEF]">
                <div>
                  <p className="text-xs font-semibold text-[#0B6A6C]">Open on Phone</p>
                  <h2 className="mt-1 text-lg font-semibold text-[#112426]">
                    Scan to Open LabPass
                  </h2>
                  <p className="mt-0.5 text-xs text-[#526669]">
                    Point any phone camera at this QR code
                  </p>
                </div>
                <QrCode className="w-5 h-5 text-[#0B6A6C] shrink-0 mt-1" />
              </div>

              <div className="py-6 flex flex-col items-center">
                <div
                  ref={qrContainerRef}
                  className="p-3 bg-white border border-[#E9EFEF] rounded-2xl"
                >
                  <QRCodeSVG
                    value={PUBLIC_SITE_URL}
                    size={176}
                    level="M"
                    fgColor="#112426"
                    bgColor="#FFFFFF"
                  />
                </div>
                <p className="mt-4 font-mono text-xs text-[#526669] tracking-wide">
                  {PUBLIC_SITE_LABEL}
                </p>
              </div>

              <div className="pt-4 border-t border-[#E9EFEF] flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadQr}
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download QR
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedLink ? 'Copied' : 'Copy link'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-6 border-t border-[#DDE5E5] text-center sm:text-left">
        <p className="text-xs text-[#6E8285]">
          © 2026 Eon-Tech. All rights reserved.
        </p>
      </footer>
    </div>
  );
}
