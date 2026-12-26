import { AlertCircle, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import type { LabResultStatus, MetricFlag } from '../types';
import { translateMetricFlag, translateStatus, type AppLang } from '../lib/i18n';

export const STATUS_META: Record<
  LabResultStatus,
  {
    label: string;
    textClass: string;
    surfaceClass: string;
    dotColor: string;
    Icon: typeof CheckCircle2;
  }
> = {
  NORMAL: {
    label: 'Normal',
    textClass: 'text-[#0D7A56]',
    surfaceClass: 'bg-[#ECF7F2]',
    dotColor: '#0D7A56',
    Icon: CheckCircle2,
  },
  ATTENTION: {
    label: 'Attention',
    textClass: 'text-[#B45309]',
    surfaceClass: 'bg-[#FEF5E7]',
    dotColor: '#B45309',
    Icon: AlertTriangle,
  },
  CRITICAL: {
    label: 'Critical',
    textClass: 'text-[#B91C1C]',
    surfaceClass: 'bg-[#FDECEC]',
    dotColor: '#B91C1C',
    Icon: AlertCircle,
  },
  PENDING: {
    label: 'Pending',
    textClass: 'text-[#475569]',
    surfaceClass: 'bg-[#F1F5F9]',
    dotColor: '#475569',
    Icon: Clock,
  },
};

export function StatusInline({
  status,
  lang = 'en',
}: {
  status: LabResultStatus;
  lang?: AppLang;
}) {
  const meta = STATUS_META[status] || STATUS_META.PENDING;
  const Icon = meta.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${meta.textClass} whitespace-nowrap`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      {translateStatus(status, lang)}
    </span>
  );
}

export function MetricFlagLabel({
  flag,
  lang = 'en',
}: {
  flag: string;
  lang?: AppLang;
}) {
  const upper = flag.trim().toUpperCase();
  if (!upper) return null;
  let color = 'text-[#526669]';
  if (upper === 'NORMAL') color = 'text-[#0D7A56]';
  if (upper === 'HIGH' || upper === 'LOW' || upper === 'ATTENTION') color = 'text-[#B45309]';
  if (upper === 'CRITICAL') color = 'text-[#B91C1C]';
  const label =
    upper === 'NORMAL' || upper === 'HIGH' || upper === 'LOW' || upper === 'CRITICAL'
      ? translateMetricFlag(upper as MetricFlag, lang)
      : lang === 'ar' && upper === 'ATTENTION'
        ? 'يحتاج متابعة'
        : upper.charAt(0) + upper.slice(1).toLowerCase();
  return (
    <span className={`text-[11px] font-semibold ${color} whitespace-nowrap`}>
      {label}
    </span>
  );
}
