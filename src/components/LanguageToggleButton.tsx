import { Globe } from 'lucide-react';
import { AppLang } from '../lib/i18n';

interface LanguageToggleButtonProps {
  lang: AppLang;
  onToggle: () => void;
  className?: string;
}

export function LanguageToggleButton({
  lang,
  onToggle,
  className = '',
}: LanguageToggleButtonProps) {
  const isAr = lang === 'ar';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isAr ? 'Switch language to English' : 'التبديل إلى اللغة العربية'}
      title={isAr ? 'Switch to English' : 'التبديل إلى العربية'}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-full border border-[#0B6A6C]/40 bg-[#E8F3F3] text-xs font-bold text-[#0B6A6C] shadow-xs hover:bg-[#0B6A6C] hover:text-white active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer ${className}`}
      dir={isAr ? 'ltr' : 'rtl'}
    >
      <Globe className="w-3.5 h-3.5 shrink-0" />
      <span>{isAr ? 'EN' : 'عربي'}</span>
    </button>
  );
}
