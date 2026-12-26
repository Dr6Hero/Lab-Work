import { Bell } from 'lucide-react';
import { getTranslations, type AppLang } from '../lib/i18n';

interface NotificationBellButtonProps {
  unreadCount: number;
  onClick: () => void;
  lang?: AppLang;
}

export function NotificationBellButton({
  unreadCount,
  onClick,
  lang = 'en',
}: NotificationBellButtonProps) {
  const t = getTranslations(lang);
  const label = unreadCount > 9 ? '9+' : String(unreadCount);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t.announcementsAria(unreadCount)}
      className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#526669] hover:text-[#112426] hover:bg-[#F4F7F7] transition-colors shrink-0 cursor-pointer"
    >
      <Bell className="w-[18px] h-[18px]" />
      {unreadCount > 0 && (
        <span
          aria-hidden="true"
          dir="ltr"
          className="absolute top-1 end-1 min-w-[16px] h-4 px-1 rounded-full bg-[#B91C1C] text-white font-mono text-[10px] font-bold leading-none flex items-center justify-center tabular-nums"
        >
          {label}
        </span>
      )}
    </button>
  );
}
