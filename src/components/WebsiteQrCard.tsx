import { useRef, useState } from 'react';
import { Check, Copy, Download, QrCode, Share2, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { copyToClipboard, shareText } from '../lib/utils';

export const PUBLIC_SITE_URL = 'https://lab-work-zeta.vercel.app';
export const PUBLIC_SITE_LABEL = 'lab-work-zeta.vercel.app';

interface WebsiteQrCardProps {
  title?: string;
  subtitle?: string;
  className?: string;
  onClose?: () => void;
}

export function WebsiteQrCard({
  title = 'One Wall QR for All Patients',
  subtitle = 'Scan once, sign in, and type name or file # — no group code needed',
  className = '',
  onClose,
}: WebsiteQrCardProps) {
  const qrContainerRef = useRef<HTMLDivElement | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCopyLink = async () => {
    const ok = await copyToClipboard(PUBLIC_SITE_URL);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const handleShareLink = async () => {
    const res = await shareText(
      'LabPass — Clinical Lab Results',
      `Open LabPass to search your lab results:\n${PUBLIC_SITE_URL}`
    );
    if (res === 'copied') {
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
      ctx.fillText('Scan to search your lab results', size / 2, 995);

      ctx.fillStyle = '#526669';
      ctx.font = '500 28px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(PUBLIC_SITE_LABEL, size / 2, 1055);

      URL.revokeObjectURL(url);

      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = 'LabPass-Patient-QR.png';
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
    <div
      dir="ltr"
      lang="en"
      className={`w-full max-w-sm bg-white border border-[#DDE5E5] rounded-3xl p-6 shadow-sm ${className}`}
    >
      <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#E9EFEF]">
        <div>
          <p className="text-xs font-semibold text-[#0B6A6C]">Universal Patient QR</p>
          <h2 className="mt-1 text-lg font-semibold text-[#112426]">{title}</h2>
          <p className="mt-0.5 text-xs text-[#526669]">{subtitle}</p>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[38px] min-w-[38px] -mt-1 -mr-1 flex items-center justify-center rounded-full bg-[#F4F7F7] text-[#526669] hover:text-[#112426] hover:bg-[#E7EDED] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <QrCode className="w-5 h-5 text-[#0B6A6C] shrink-0 mt-1" />
        )}
      </div>

      <div className="py-6 flex flex-col items-center">
        <div
          ref={qrContainerRef}
          className="p-3 bg-white border border-[#E9EFEF] rounded-2xl"
        >
          <QRCodeSVG
            value={PUBLIC_SITE_URL}
            size={184}
            level="M"
            fgColor="#112426"
            bgColor="#FFFFFF"
          />
        </div>
        <p className="mt-4 font-mono text-xs text-[#526669] tracking-wide">
          {PUBLIC_SITE_LABEL}
        </p>
      </div>

      <div className="pt-4 border-t border-[#E9EFEF] flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleDownloadQr}
          className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Download QR
        </button>
        <button
          type="button"
          onClick={() => void handleShareLink()}
          aria-label="Share website link"
          className="min-h-[42px] px-3 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="min-h-[42px] px-3 rounded-xl bg-[#F4F7F7] text-[#112426] text-xs font-semibold hover:bg-[#E7EDED] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          {copiedLink ? <Check className="w-3.5 h-3.5 text-[#0D7A56]" /> : <Copy className="w-3.5 h-3.5" />}
          {copiedLink ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}
