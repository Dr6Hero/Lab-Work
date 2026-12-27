import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ChevronRight,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  LogOut,
  Monitor,
  Printer,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  LabAttachment,
  LabResult,
  LabResultStatus,
  Membership,
  PatientGroup,
  PatientType,
} from '../types';
import {
  fetchAttachments,
  fetchRecentLabResults,
  searchLabResultsByDateRange,
  searchLabResultsByToken,
} from '../services/labpassService';
import { extractFriendlyErrorMessage, isPermissionDeniedError } from '../lib/firebase';
import { formatTestDate, groupResultsByPatient } from '../lib/utils';
import { getTranslations, type AppLang } from '../lib/i18n';
import { StatusInline } from './StatusIndicator';
import { LanguageToggleButton } from './LanguageToggleButton';
import { LabResultDetailSheet } from './LabResultDetailSheet';
import { PrintableReportModal } from './PrintableReportModal';

interface WorkstationHubProps {
  user: User;
  memberships: Membership[];
  loadingMemberships: boolean;
  lang: AppLang;
  onToggleLanguage: () => void;
  onOpenConnectGroup: () => void;
  onSignOut: () => void;
}

interface ScopedResult extends LabResult {
  groupName: string;
}

type DatePreset = 'today' | '7d' | '30d' | 'all' | 'custom';
type TypeFilter = 'ALL' | PatientType;
type StatusFilter = 'ALL' | LabResultStatus;

function toIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getPresetRange(preset: DatePreset): { from: string; to: string } {
  const now = new Date();
  const today = toIsoDateLocal(now);
  if (preset === 'today') return { from: today, to: today };
  if (preset === '7d') {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { from: toIsoDateLocal(start), to: today };
  }
  if (preset === '30d') {
    const start = new Date(now);
    start.setDate(start.getDate() - 29);
    return { from: toIsoDateLocal(start), to: today };
  }
  return { from: '', to: '' };
}

export function WorkstationHub({
  user,
  memberships,
  loadingMemberships,
  lang,
  onToggleLanguage,
  onOpenConnectGroup,
  onSignOut,
}: WorkstationHubProps) {
  const t = getTranslations(lang);
  const isAr = t.isAr;
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const workstationGroups = useMemo(() => {
    const ws = memberships.filter((m) => m.role === 'workstation');
    return ws.length > 0 ? ws : memberships;
  }, [memberships]);

  const [selectedGroupId, setSelectedGroupId] = useState<string>('ALL');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [queryText, setQueryText] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [results, setResults] = useState<ScopedResult[]>([]);
  const [loadingResults, setLoadingResults] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedResult, setSelectedResult] = useState<ScopedResult | null>(null);
  const [printingState, setPrintingState] = useState<{
    groupName: string;
    group: PatientGroup;
    attachments: LabAttachment[];
  } | null>(null);
  const [loadingPrintKey, setLoadingPrintKey] = useState<string | null>(null);

  const groupNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    workstationGroups.forEach((m) => {
      map[m.groupId] = m.groupName;
    });
    return map;
  }, [workstationGroups]);

  // Keep selected group valid
  useEffect(() => {
    if (
      selectedGroupId !== 'ALL' &&
      !workstationGroups.some((m) => m.groupId === selectedGroupId)
    ) {
      setSelectedGroupId('ALL');
    }
  }, [workstationGroups, selectedGroupId]);

  const loadData = useCallback(
    async (opts?: {
      query?: string;
      groupId?: string;
      from?: string;
      to?: string;
    }) => {
      if (workstationGroups.length === 0) {
        setResults([]);
        return;
      }

      const q = (opts?.query ?? activeQuery).trim();
      const scopeId = opts?.groupId ?? selectedGroupId;
      const from = opts?.from ?? dateFrom;
      const to = opts?.to ?? dateTo;
      const targets =
        scopeId === 'ALL'
          ? workstationGroups
          : workstationGroups.filter((m) => m.groupId === scopeId);

      setLoadingResults(true);
      setError(null);
      try {
        const chunks = await Promise.all(
          targets.map(async (m) => {
            try {
              const list = q
                ? await searchLabResultsByToken(m.groupId, q)
                : from || to
                  ? await searchLabResultsByDateRange(m.groupId, from, to)
                  : await fetchRecentLabResults(m.groupId, 80);
              return list.map((r) => ({ ...r, groupName: m.groupName }));
            } catch (err) {
              if (isPermissionDeniedError(err)) return [] as ScopedResult[];
              throw err;
            }
          })
        );
        setResults(chunks.flat());
      } catch (err) {
        setError(
          extractFriendlyErrorMessage(
            err,
            isAr ? 'تعذر تحميل النتائج. حاول مرة أخرى.' : 'Could not load results. Please try again.'
          )
        );
      } finally {
        setLoadingResults(false);
      }
    },
    [workstationGroups, activeQuery, selectedGroupId, dateFrom, dateTo, isAr]
  );

  // Initial & scope/date load (shows recent results automatically without needing to type first)
  useEffect(() => {
    if (loadingMemberships) return;
    if (workstationGroups.length === 0) {
      setResults([]);
      return;
    }
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingMemberships, workstationGroups.length, selectedGroupId, dateFrom, dateTo]);

  // Auto-focus search bar on mount and keyboard shortcuts (/ or Ctrl+K to scan next patient)
  useEffect(() => {
    searchInputRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (selectedResult || printingState) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === '/' && !isTyping) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedResult, printingState]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = queryText.trim();
    setActiveQuery(cleaned);
    void loadData({ query: cleaned });
  };

  const handleClearSearch = () => {
    setQueryText('');
    setActiveQuery('');
    void loadData({ query: '' });
    searchInputRef.current?.focus();
  };

  const handleSelectPreset = (preset: DatePreset) => {
    setDatePreset(preset);
    if (preset === 'custom') return;
    const range = getPresetRange(preset);
    setDateFrom(range.from);
    setDateTo(range.to);
  };

  const handleResetAllFilters = () => {
    setSelectedGroupId('ALL');
    setDatePreset('all');
    setDateFrom('');
    setDateTo('');
    setTypeFilter('ALL');
    setStatusFilter('ALL');
    setQueryText('');
    setActiveQuery('');
    void loadData({ query: '', groupId: 'ALL', from: '', to: '' });
    searchInputRef.current?.focus();
  };

  // Client-side precision filtering (type, status, date when searching by keyword)
  const filteredResults = useMemo(() => {
    return results.filter((r) => {
      if (typeFilter !== 'ALL') {
        const pt: PatientType = r.patientType === 'OUTPATIENT' ? 'OUTPATIENT' : 'REGULAR';
        if (pt !== typeFilter) return false;
      }
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (activeQuery && (dateFrom || dateTo)) {
        const d = (r.testDate || '').trim();
        if (dateFrom && d < dateFrom) return false;
        if (dateTo && d > dateTo) return false;
      }
      return true;
    });
  }, [results, typeFilter, statusFilter, activeQuery, dateFrom, dateTo]);

  // Group visits per (groupId, patient) so records across different lab sections never collide
  const groupedPatients = useMemo(() => {
    const byGroup = new Map<string, ScopedResult[]>();
    for (const r of filteredResults) {
      const bucket = byGroup.get(r.groupId) || [];
      bucket.push(r);
      byGroup.set(r.groupId, bucket);
    }
    const items: { key: string; groupId: string; groupName: string; pg: PatientGroup }[] = [];
    for (const [gid, list] of byGroup.entries()) {
      const groups = groupResultsByPatient(list);
      for (const pg of groups) {
        items.push({
          key: `${gid}::${pg.fileNumberLower || pg.patientNameLower || pg.latest.id}`,
          groupId: gid,
          groupName: groupNameMap[gid] || list[0]?.groupName || '',
          pg,
        });
      }
    }
    return items.sort((a, b) =>
      (b.pg.latest.testDate || '').localeCompare(a.pg.latest.testDate || '')
    );
  }, [filteredResults, groupNameMap]);

  const selectedPatientHistory = useMemo(() => {
    if (!selectedResult) return undefined;
    const sameGroup = results.filter((r) => r.groupId === selectedResult.groupId);
    const fk = (selectedResult.fileNumberLower || selectedResult.fileNumber.trim().toLowerCase()).trim();
    const nk = (selectedResult.patientNameLower || selectedResult.patientName.trim().toLowerCase()).trim();
    const matches = sameGroup.filter((r) => {
      const rf = (r.fileNumberLower || r.fileNumber.trim().toLowerCase()).trim();
      const rn = (r.patientNameLower || r.patientName.trim().toLowerCase()).trim();
      if (fk && rf) return rf === fk;
      if (!fk && nk) return rn === nk;
      return r.id === selectedResult.id;
    });
    return matches.length > 0 ? matches : undefined;
  }, [selectedResult, results]);

  const handleQuickPrint = async (item: {
    key: string;
    groupId: string;
    groupName: string;
    pg: PatientGroup;
  }) => {
    setLoadingPrintKey(item.key);
    let attachments: LabAttachment[] = [];
    try {
      if ((item.pg.latest.attachmentCount || 0) > 0) {
        attachments = await fetchAttachments(item.groupId, item.pg.latest.id);
      }
    } catch {
      attachments = [];
    } finally {
      setLoadingPrintKey(null);
    }
    setPrintingState({
      groupName: item.groupName,
      group: item.pg,
      attachments,
    });
  };

  const activeScopeLabel =
    selectedGroupId === 'ALL'
      ? isAr
        ? 'كل مجموعات المختبر'
        : 'All Lab Groups'
      : groupNameMap[selectedGroupId] || '';

  const hasActiveFilters =
    selectedGroupId !== 'ALL' ||
    datePreset !== 'all' ||
    typeFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    Boolean(activeQuery);

  const sidebarContent = (
    <div className="space-y-6">
      {/* Lab Groups */}
      <div>
        <p className="text-xs font-semibold text-[#526669] mb-2">
          {isAr ? 'مجموعات المختبر' : 'Lab groups'}
        </p>
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setSelectedGroupId('ALL')}
            className={`w-full min-h-[40px] px-3 rounded-lg text-start text-xs font-semibold transition-colors flex items-center justify-between gap-2 whitespace-nowrap cursor-pointer ${
              selectedGroupId === 'ALL'
                ? 'bg-[#E8F3F3] text-[#0B6A6C]'
                : 'text-[#112426] hover:bg-[#F4F7F7]'
            }`}
          >
            <span className="truncate">{isAr ? 'كل المجموعات' : 'All lab groups'}</span>
            <span className="font-mono text-[11px] tabular-nums opacity-75">
              {workstationGroups.length}
            </span>
          </button>
          {workstationGroups.map((m) => (
            <button
              key={m.groupId}
              type="button"
              onClick={() => setSelectedGroupId(m.groupId)}
              className={`w-full min-h-[40px] px-3 rounded-lg text-start text-xs font-medium transition-colors truncate whitespace-nowrap cursor-pointer ${
                selectedGroupId === m.groupId
                  ? 'bg-[#E8F3F3] text-[#0B6A6C] font-semibold'
                  : 'text-[#112426] hover:bg-[#F4F7F7]'
              }`}
            >
              {m.groupName}
            </button>
          ))}
        </div>
      </div>

      {/* Date range */}
      <div className="pt-5 border-t border-[#E9EFEF]">
        <p className="text-xs font-semibold text-[#526669] mb-2">
          {isAr ? 'الفترة الزمنية' : 'Date range'}
        </p>
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#F4F7F7] rounded-lg">
          {(
            [
              { id: 'today', label: isAr ? 'اليوم' : 'Today' },
              { id: '7d', label: isAr ? '7 أيام' : '7 days' },
              { id: '30d', label: isAr ? '30 يوماً' : '30 days' },
              { id: 'all', label: isAr ? 'الأحدث' : 'Recent' },
            ] as { id: DatePreset; label: string }[]
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handleSelectPreset(p.id)}
              className={`min-h-[34px] px-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                datePreset === p.id
                  ? 'bg-white text-[#112426] shadow-xs'
                  : 'text-[#526669] hover:text-[#112426]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="mt-2.5 grid grid-cols-1 gap-2">
          <label className="block">
            <span className="text-[11px] text-[#6E8285]">{isAr ? 'من تاريخ' : 'From'}</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDatePreset('custom');
                setDateFrom(e.target.value);
              }}
              className="mt-0.5 w-full min-h-[38px] px-2.5 rounded-lg border border-[#DDE5E5] bg-white font-mono text-xs text-[#112426] focus:outline-none focus:border-[#0B6A6C]"
            />
          </label>
          <label className="block">
            <span className="text-[11px] text-[#6E8285]">{isAr ? 'إلى تاريخ' : 'To'}</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDatePreset('custom');
                setDateTo(e.target.value);
              }}
              className="mt-0.5 w-full min-h-[38px] px-2.5 rounded-lg border border-[#DDE5E5] bg-white font-mono text-xs text-[#112426] focus:outline-none focus:border-[#0B6A6C]"
            />
          </label>
        </div>
      </div>

      {/* Patient type */}
      <div className="pt-5 border-t border-[#E9EFEF]">
        <p className="text-xs font-semibold text-[#526669] mb-2">
          {isAr ? 'نوع المراجع' : 'Patient type'}
        </p>
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#F4F7F7] rounded-lg">
          {(
            [
              { id: 'ALL', label: isAr ? 'الكل' : 'All' },
              { id: 'REGULAR', label: isAr ? 'دائمي' : 'Regular' },
              { id: 'OUTPATIENT', label: 'O.P' },
            ] as { id: TypeFilter; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTypeFilter(item.id)}
              className={`min-h-[34px] px-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                typeFilter === item.id
                  ? 'bg-white text-[#0B6A6C] shadow-xs'
                  : 'text-[#526669] hover:text-[#112426]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Status */}
      <div className="pt-5 border-t border-[#E9EFEF]">
        <p className="text-xs font-semibold text-[#526669] mb-2">
          {isAr ? 'الحالة' : 'Status'}
        </p>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          aria-label={isAr ? 'تصفية حسب الحالة' : 'Filter by status'}
          className="w-full min-h-[40px] px-3 rounded-lg border border-[#DDE5E5] bg-white text-xs font-medium text-[#112426] focus:outline-none focus:border-[#0B6A6C]"
        >
          <option value="ALL">{isAr ? 'كل الحالات' : 'All statuses'}</option>
          <option value="NORMAL">{isAr ? 'طبيعي' : 'Normal'}</option>
          <option value="ATTENTION">{isAr ? 'يحتاج متابعة' : 'Attention'}</option>
          <option value="CRITICAL">{isAr ? 'حرج' : 'Critical'}</option>
          <option value="PENDING">{isAr ? 'قيد الانتظار' : 'Pending'}</option>
        </select>
      </div>

      {/* Connect another lab group */}
      <div className="pt-5 border-t border-[#E9EFEF]">
        <button
          type="button"
          onClick={onOpenConnectGroup}
          className="w-full min-h-[42px] px-3 rounded-lg border border-[#DDE5E5] bg-white text-xs font-semibold text-[#112426] hover:border-[#0B6A6C] hover:text-[#0B6A6C] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
        >
          <KeyRound className="w-3.5 h-3.5 shrink-0" />
          {isAr ? 'ربط مجموعة مختبر' : 'Connect lab group'}
        </button>
      </div>
    </div>
  );

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      lang={lang}
      className="min-h-dvh bg-[#F4F7F7] flex flex-col"
    >
      {/* Clean single-row top header */}
      <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#DDE5E5] px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-base font-bold tracking-tight text-[#112426] whitespace-nowrap shrink-0">
            LabPass
          </span>
          <span className="text-[#CBD5D5] hidden sm:inline" aria-hidden="true">/</span>
          <span className="hidden sm:inline text-sm text-[#526669] truncate">
            {isAr ? 'محطة المختبر' : 'Workstation'}
          </span>
          <span className="text-[#CBD5D5] hidden md:inline" aria-hidden="true">/</span>
          <span className="hidden md:inline text-sm font-semibold text-[#112426] truncate">
            {activeScopeLabel}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            className="lg:hidden min-h-[38px] px-2.5 rounded-lg border border-[#DDE5E5] bg-white text-xs font-semibold text-[#112426] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {isAr ? 'فلاتر' : 'Filters'}
          </button>
          <LanguageToggleButton lang={lang} onToggle={onToggleLanguage} />
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loadingResults || workstationGroups.length === 0}
            aria-label={isAr ? 'تحديث النتائج' : 'Refresh results'}
            className="min-h-[38px] px-3 rounded-lg border border-[#DDE5E5] bg-white text-xs font-semibold text-[#112426] hover:bg-[#F4F7F7] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingResults ? 'animate-spin text-[#0B6A6C]' : ''}`} />
            <span className="hidden sm:inline">{isAr ? 'تحديث' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-[#526669] hover:text-[#112426] hover:bg-[#F4F7F7] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 rtl:rotate-180 shrink-0" />
            <span className="hidden sm:inline">{t.signOut}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-w-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-[256px] shrink-0 bg-white border-e border-[#DDE5E5] p-5">
          {sidebarContent}
        </aside>

        {/* Mobile / Tablet collapsible filters */}
        {mobileFiltersOpen && (
          <div className="lg:hidden fixed inset-0 z-40 bg-[#112426]/40 flex" onClick={() => setMobileFiltersOpen(false)}>
            <div
              className="w-[280px] max-w-[85vw] h-full bg-white p-5 overflow-y-auto shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm font-semibold text-[#112426]">
                  {isAr ? 'خيارات البحث' : 'Search filters'}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen(false)}
                  aria-label={t.close}
                  className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[#526669] hover:bg-[#F4F7F7] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {sidebarContent}
            </div>
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-[1280px] mx-auto w-full space-y-5">
          {/* Search Toolbar (USB barcode scanner friendly) */}
          <section className="space-y-2">
            <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[#6E8285] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && (queryText || activeQuery)) {
                      e.preventDefault();
                      handleClearSearch();
                    }
                  }}
                  placeholder={
                    isAr
                      ? 'امسح الباركود أو اكتب اسم المريض أو رقم الملف...'
                      : 'Scan barcode or type patient name / file number...'
                  }
                  disabled={workstationGroups.length === 0}
                  className="w-full min-h-[48px] ps-10 pe-10 rounded-xl border border-[#DDE5E5] bg-white text-sm text-[#112426] placeholder:text-[#8E9FA2] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/20 focus:border-[#0B6A6C] disabled:opacity-60"
                />
                {queryText && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    aria-label={t.clear}
                    className="absolute top-1/2 -translate-y-1/2 end-2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#6E8285] hover:bg-[#F4F7F7] hover:text-[#112426] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={loadingResults || workstationGroups.length === 0}
                className="min-h-[48px] px-6 rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] disabled:opacity-55 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {loadingResults ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                {isAr ? 'بحث' : 'Search'}
              </button>
            </form>

            {/* Quiet metadata & keyboard hint line */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E8285]">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-[#526669]">
                  {isAr ? 'للقراءة والطباعة فقط' : 'Read-only workstation'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {isAr
                    ? `${groupedPatients.length} مريض (${filteredResults.length} زيارة)`
                    : `${groupedPatients.length} patients · ${filteredResults.length} visits`}
                </span>
                {activeQuery && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#0B6A6C] font-medium">
                      {isAr ? `البحث: "${activeQuery}"` : `Query: "${activeQuery}"`}
                    </span>
                  </>
                )}
              </div>
              <div className="hidden sm:flex items-center gap-3 text-[11px] text-[#6E8285]">
                <span>
                  {isAr ? 'اختصار البحث السريع:' : 'Focus search:'}{' '}
                  <kbd className="font-mono px-1.5 py-0.5 bg-white border border-[#DDE5E5] rounded text-[#112426]">/</kbd>
                </span>
                <span>
                  {isAr ? 'مسح:' : 'Clear:'}{' '}
                  <kbd className="font-mono px-1.5 py-0.5 bg-white border border-[#DDE5E5] rounded text-[#112426]">Esc</kbd>
                </span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetAllFilters}
                    className="text-[#0B6A6C] font-semibold hover:underline cursor-pointer"
                  >
                    {isAr ? 'إعادة ضبط الفلاتر' : 'Reset filters'}
                  </button>
                )}
              </div>
            </div>
          </section>

          {error && (
            <div className="p-3.5 rounded-xl bg-[#FDECEC] border border-[#F5C6C6] text-xs text-[#B91C1C]" role="alert">
              {error}
            </div>
          )}

          {/* States: No groups / Loading / Empty / High-density Table */}
          {loadingMemberships ? (
            <div className="bg-white border border-[#DDE5E5] rounded-xl p-12 flex items-center justify-center gap-2 text-sm text-[#526669]">
              <Loader2 className="w-4 h-4 animate-spin text-[#0B6A6C]" />
              {t.loading}
            </div>
          ) : workstationGroups.length === 0 ? (
            <div className="bg-white border border-[#DDE5E5] rounded-xl p-10 text-center max-w-xl mx-auto">
              <div className="w-12 h-12 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] mx-auto flex items-center justify-center">
                <Monitor className="w-6 h-6" />
              </div>
              <h1 className="mt-4 text-lg font-semibold text-[#112426]">
                {isAr ? 'ربط لابتوب المختبر' : 'Connect this lab laptop'}
              </h1>
              <p className="mt-1.5 text-sm text-[#526669] leading-relaxed">
                {isAr
                  ? 'أدخل رمز محطة العمل الذي أنشأه المالك للوصول إلى البحث السريع والطباعة وحفظ التقارير.'
                  : 'Enter the workstation invite code (LABPASS:W:...) created by the owner to enable fast read-only search and PDF printing.'}
              </p>
              <button
                type="button"
                onClick={onOpenConnectGroup}
                className="mt-5 min-h-[46px] px-5 rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                {isAr ? 'إدخال رمز محطة العمل' : 'Enter workstation code'}
              </button>
            </div>
          ) : (
            <div className="bg-white border border-[#DDE5E5] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-[#DDE5E5] bg-[#F8FAFA] text-xs font-semibold text-[#526669]">
                      <th className="py-3 px-4 text-start whitespace-nowrap">{isAr ? 'التاريخ' : 'Date'}</th>
                      <th className="py-3 px-4 text-start whitespace-nowrap">{isAr ? 'المريض' : 'Patient'}</th>
                      <th className="py-3 px-4 text-start whitespace-nowrap">{isAr ? 'رقم الملف' : 'File #'}</th>
                      <th className="py-3 px-4 text-start whitespace-nowrap hidden md:table-cell">{isAr ? 'المجموعة' : 'Group'}</th>
                      <th className="py-3 px-4 text-start whitespace-nowrap hidden sm:table-cell">{isAr ? 'النوع' : 'Type'}</th>
                      <th className="py-3 px-4 text-start whitespace-nowrap hidden lg:table-cell">{isAr ? 'التحليل / الزيارات' : 'Test / Visits'}</th>
                      <th className="py-3 px-4 text-start whitespace-nowrap">{isAr ? 'الحالة' : 'Status'}</th>
                      <th className="py-3 px-4 text-end whitespace-nowrap">{isAr ? 'إجراء' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF3F3]">
                    {loadingResults && groupedPatients.length === 0 ? (
                      Array.from({ length: 6 }).map((_, idx) => (
                        <tr key={idx} className="h-12">
                          <td colSpan={8} className="px-4 py-3">
                            <div className="h-4 bg-[#EEF3F3] rounded animate-pulse w-full max-w-2xl" />
                          </td>
                        </tr>
                      ))
                    ) : groupedPatients.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-14 px-6 text-center">
                          <p className="text-sm font-semibold text-[#112426]">
                            {isAr ? 'لا توجد نتائج مطابقة' : 'No matching results'}
                          </p>
                          <p className="mt-1 text-xs text-[#6E8285]">
                            {isAr
                              ? 'جرّب تغيير البحث أو إزالة الفلاتر لعرض أحدث النتائج.'
                              : 'Try another search term or clear active filters to view recent results.'}
                          </p>
                          {hasActiveFilters && (
                            <button
                              type="button"
                              onClick={handleResetAllFilters}
                              className="mt-4 min-h-[38px] px-4 rounded-lg bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] cursor-pointer"
                            >
                              {isAr ? 'عرض الكل' : 'Show recent results'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ) : (
                      groupedPatients.map((item) => {
                        const latest = item.pg.latest;
                        const isOp = latest.patientType === 'OUTPATIENT';
                        const isPrintingRow = loadingPrintKey === item.key;
                        return (
                          <tr
                            key={item.key}
                            onClick={() =>
                              setSelectedResult({
                                ...latest,
                                groupName: item.groupName,
                              })
                            }
                            className="hover:bg-[#F8FAFA] transition-colors cursor-pointer"
                          >
                            <td className="py-3 px-4 font-mono text-xs text-[#526669] tabular-nums whitespace-nowrap">
                              {formatTestDate(latest.testDate)}
                            </td>
                            <td className="py-3 px-4 font-semibold text-[#112426] max-w-[220px] truncate">
                              {latest.patientName || (isAr ? 'بدون اسم' : 'No name')}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-[#112426] tabular-nums whitespace-nowrap">
                              {latest.fileNumber || '—'}
                            </td>
                            <td className="py-3 px-4 text-xs text-[#526669] hidden md:table-cell max-w-[160px] truncate">
                              {item.groupName}
                            </td>
                            <td className="py-3 px-4 text-xs text-[#526669] hidden sm:table-cell whitespace-nowrap">
                              {isOp ? (
                                <span className="font-semibold text-[#B45309]">O.P</span>
                              ) : (
                                isAr ? 'دائمي' : 'Regular'
                              )}
                            </td>
                            <td className="py-3 px-4 text-xs text-[#526669] hidden lg:table-cell">
                              <div className="flex items-center gap-1.5 max-w-[240px]">
                                <span className="truncate text-[#112426]">{latest.testName}</span>
                                <span aria-hidden="true" className="text-[#CBD5D5]">·</span>
                                <span className="font-mono tabular-nums whitespace-nowrap text-[#6E8285]">
                                  {item.pg.visits.length} {isAr ? 'زيارة' : item.pg.visits.length === 1 ? 'visit' : 'visits'}
                                </span>
                                {(latest.attachmentCount || 0) > 0 && (
                                  <>
                                    <span aria-hidden="true" className="text-[#CBD5D5]">·</span>
                                    <ImageIcon className="w-3.5 h-3.5 text-[#0B6A6C] shrink-0" />
                                  </>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <StatusInline status={latest.status} lang={lang} />
                            </td>
                            <td className="py-2 px-4 text-end whitespace-nowrap">
                              <div
                                className="inline-flex items-center gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  disabled={isPrintingRow}
                                  onClick={() => void handleQuickPrint(item)}
                                  className="min-h-[34px] px-2.5 rounded-lg bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] disabled:opacity-60 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                >
                                  {isPrintingRow ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Printer className="w-3.5 h-3.5" />
                                  )}
                                  <span className="hidden sm:inline">{isAr ? 'طباعة' : 'Print'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedResult({
                                      ...latest,
                                      groupName: item.groupName,
                                    })
                                  }
                                  aria-label={isAr ? 'فتح التفاصيل' : 'Open details'}
                                  className="min-h-[34px] min-w-[34px] rounded-lg text-[#526669] hover:text-[#112426] hover:bg-[#EEF3F3] inline-flex items-center justify-center cursor-pointer"
                                >
                                  <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Strictly read-only detail sheet */}
      {selectedResult && (
        <LabResultDetailSheet
          user={user}
          groupId={selectedResult.groupId}
          groupName={selectedResult.groupName}
          result={selectedResult}
          isAdmin={false}
          role="workstation"
          isExclusiveOwner={false}
          patientHistory={selectedPatientHistory}
          lang={lang}
          onClose={() => setSelectedResult(null)}
          onEdit={() => {}}
          onDeleted={() => {}}
          onSelectVisit={(visit) =>
            setSelectedResult({ ...visit, groupName: selectedResult.groupName })
          }
        />
      )}

      {/* Print / Save as PDF Modal */}
      {printingState && (
        <PrintableReportModal
          groupName={printingState.groupName}
          patientName={printingState.group.patientName}
          fileNumber={printingState.group.fileNumber}
          visits={printingState.group.visits}
          attachments={printingState.attachments}
          lang={lang}
          onClose={() => setPrintingState(null)}
        />
      )}
    </div>
  );
}
