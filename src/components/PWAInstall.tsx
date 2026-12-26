import { useEffect, useState } from 'react';
import { Download, PlusSquare, Share, WifiOff, X } from 'lucide-react';
import { getTranslations, type AppLang } from '../lib/i18n';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(ua);
    setIsIOS(isIOSDevice);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function PWAInstallButton({ lang = 'en' }: { lang?: AppLang }) {
  const t = getTranslations(lang);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        {t.installApp}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <PlusSquare className="w-3.5 h-3.5" />
          {t.installApp}
        </button>

        {showIOSGuide && (
          <div
            dir={t.isAr ? 'rtl' : 'ltr'}
            lang={lang}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#112426]/50 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl p-6 pb-safe border border-[#DDE5E5] shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 bg-[#DDE5E5] rounded-full mx-auto mb-4 sm:hidden" />
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-base font-semibold text-[#112426]">
                    {t.installGuideTitle}
                  </h3>
                  <p className="mt-1 text-xs text-[#526669]">
                    {t.installGuideSubtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label={t.close}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#526669] hover:bg-[#F4F7F7] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="mt-5 space-y-3 text-sm text-[#112426]">
                <li className="flex items-center gap-3">
                  <span dir="ltr" className="w-7 h-7 rounded-lg bg-[#E8F3F3] text-[#0B6A6C] font-mono text-xs font-semibold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <Share className="w-4 h-4 text-[#0B6A6C] inline shrink-0" />
                    {t.installStep1}
                  </span>
                </li>
                <li className="flex items-center gap-3">
                  <span dir="ltr" className="w-7 h-7 rounded-lg bg-[#E8F3F3] text-[#0B6A6C] font-mono text-xs font-semibold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>{t.installStep2}</span>
                </li>
                <li className="flex items-center gap-3">
                  <span dir="ltr" className="w-7 h-7 rounded-lg bg-[#E8F3F3] text-[#0B6A6C] font-mono text-xs font-semibold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>{t.installStep3}</span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full min-h-[48px] rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] transition-colors cursor-pointer"
              >
                {t.gotIt}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator({ lang = 'en' }: { lang?: AppLang }) {
  const t = getTranslations(lang);
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      dir={t.isAr ? 'rtl' : 'ltr'}
      lang={lang}
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl bg-[#112426] text-white px-4 py-2.5 text-xs font-medium shadow-lg max-w-[calc(100%-2rem)] text-center"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
      <span>{t.offlineBanner}</span>
    </div>
  );
}
