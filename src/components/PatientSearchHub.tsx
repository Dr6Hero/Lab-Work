import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  KeyRound,
  LayoutGrid,
  Loader2,
  LogOut,
  Printer,
  QrCode,
  Search,
  X,
} from 'lucide-react';
import type { LabAttachment, LabResult, Membership, PatientGroup, PublicGroupEntry } from '../types';
import {
  fetchAttachments,
  searchLabResultsByToken,
  subscribePublicGroups,
} from '../services/labpassService';
import { extractFriendlyErrorMessage, isPermissionDeniedError } from '../lib/firebase';
import {
  formatTestDate,
  groupResultsByPatient,
} from '../lib/utils';
import { getTranslations, type AppLang } from '../lib/i18n';
import { StatusInline } from './StatusIndicator';
import { NotificationBellButton } from './NotificationBellButton';
import { LanguageToggleButton } from './LanguageToggleButton';
import { LabResultDetailSheet } from './LabResultDetailSheet';
import { PrintableReportModal } from './PrintableReportModal';
import { PWAInstallButton } from './PWAInstall';

interface PatientSearchHubProps {
  user: User;
  memberships: Membership[];
  loadingMemberships: boolean;
  unreadAnnouncements: number;
  lang: AppLang;
  onToggleLanguage: () => void;
  onOpenAnnouncements: () => void;
  onOpenGroupsList: () => void;
  onOpenScanner: () => void;
  onOpenEnterCode: () => void;
  onSignOut: () => void;
}

interface ScopedResult extends LabResult {
  groupName: string;
}

export function PatientSearchHub({
  user,
  memberships,
  loadingMemberships,
  unreadAnnouncements,
  lang,
  onToggleLanguage,
  onOpenAnnouncements,
  onOpenGroupsList,
  onOpenScanner,
  onOpenEnterCode,
  onSignOut,
}: PatientSearchHubProps) {
  const t = getTranslations(lang);
  const [publicGroups, setPublicGroups] = useState<PublicGroupEntry[]>([]);
  const [loadingPublicGroups, setLoadingPublicGroups] = useState(true);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('ALL');
  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<ScopedResult[]>([]);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [selectedResult, setSelectedResult] = useState<ScopedResult | null>(null);
  const [printingPatient, setPrintingPatient] = useState<{
    groupName: string;
    group: PatientGroup;
    attachments: LabAttachment[];
  } | null>(null);
  const [loadingPrintKey, setLoadingPrintKey] = useState<string | null>(null);

  // Subscribe to all lab groups in the public directory (unlocked groups are searchable immediately)
  useEffect(() => {
    setLoadingPublicGroups(true);
    const unsub = subscribePublicGroups(
      (items) => {
        setPublicGroups(items);
        setLoadingPublicGroups(false);
      },
      () => {
        setLoadingPublicGroups(false);
      }
    );
    return unsub;
  }, []);

  // Merge unlocked public groups + user memberships (deduped by groupId)
  const searchableGroups = useMemo(() => {
    const map = new Map<string, { groupId: string; groupName: string }>();
    for (const pg of publicGroups) {
      if (!pg.isLocked && pg.groupId && pg.name) {
        map.set(pg.groupId, { groupId: pg.groupId, groupName: pg.name });
      }
    }
    for (const m of memberships) {
      if (m.groupId && m.groupName && !map.has(m.groupId)) {
        map.set(m.groupId, { groupId: m.groupId, groupName: m.groupName });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.groupName.localeCompare(b.groupName));
  }, [publicGroups, memberships]);

  // If the selected group disappears, reset to ALL
  useEffect(() => {
    if (
      selectedGroupId !== 'ALL' &&
      !searchableGroups.some((g) => g.groupId === selectedGroupId)
    ) {
      setSelectedGroupId('ALL');
    }
  }, [searchableGroups, selectedGroupId]);

  const groupNameMap = useMemo(() => {
    const out: Record<string, string> = {};
    searchableGroups.forEach((g) => {
      out[g.groupId] = g.groupName;
    });
    return out;
  }, [searchableGroups]);

  const runSearch = async (e?: React.FormEvent, overrideGroupId?: string) => {
    if (e) e.preventDefault();
    const cleaned = queryText.trim();
    if (!cleaned) return;
    if (searchableGroups.length === 0) return;

    const scopeId = overrideGroupId ?? selectedGroupId;
    const targets =
      scopeId === 'ALL'
        ? searchableGroups
        : searchableGroups.filter((g) => g.groupId === scopeId);

    setSearching(true);
    setHasSearched(true);
    setError(null);
    try {
      const chunks = await Promise.all(
        targets.map(async (g) => {
          try {
            const list = await searchLabResultsByToken(g.groupId, cleaned);
            return list.map((r) => ({ ...r, groupName: g.groupName }));
          } catch (err) {
            if (isPermissionDeniedError(err)) return [] as ScopedResult[];
            throw err;
          }
        })
      );
      const flat = chunks.flat();
      setResults(flat);
    } catch (err) {
      setError(
        extractFriendlyErrorMessage(
          err,
          t.isAr ? 'تعذر إتمام البحث، حاول مرة أخرى.' : 'Search failed. Please try again.'
        )
      );
    } finally {
      setSearching(false);
    }
  };

  // Optional convenience: refresh search when switching group filter after searching
  const handleSelectGroupFilter = (nextId: string) => {
    setSelectedGroupId(nextId);
    if (hasSearched && queryText.trim()) {
      void runSearch(undefined, nextId);
    }
  };

  const handlePrintPatient = async (key: string, groupId: string, groupName: string, pg: PatientGroup) => {
    setLoadingPrintKey(key);
    let attachments: LabAttachment[] = [];
    try {
      if ((pg.latest.attachmentCount || 0) > 0) {
        attachments = await fetchAttachments(groupId, pg.latest.id);
      }
    } catch {
      attachments = [];
    } finally {
      setLoadingPrintKey(null);
    }
    setPrintingPatient({ groupName, group: pg, attachments });
  };

  // Build grouped results keeping groupId separated so visits from different labs don't collide
  const groupedPatients = useMemo(() => {
    const byGroup = new Map<string, ScopedResult[]>();
    for (const r of results) {
      const bucket = byGroup.get(r.groupId) || [];
      bucket.push(r);
      byGroup.set(r.groupId, bucket);
    }
    const items: { key: string; groupId: string; groupName: string; pg: PatientGroup }[] = [];
    for (const [gid, list] of byGroup.entries()) {
      const groups = groupResultsByPatient(list);
      for (const pg of groups) {
        items.push({
          key: `${gid}::${pg.fileNumberLower}`,
          groupId: gid,
          groupName: groupNameMap[gid] || list[0]?.groupName || '',
          pg,
        });
      }
    }
    return items.sort((a, b) =>
      (b.pg.latest.testDate || '').localeCompare(a.pg.latest.testDate || '')
    );
  }, [results, groupNameMap]);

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

  const clearSearch = () => {
    setQueryText('');
    setResults([]);
    setHasSearched(false);
    setError(null);
  };

  return (
    <div
      dir={t.isAr ? 'rtl' : 'ltr'}
      lang={lang}
      className="min-h-dvh bg-[#F4F7F7] flex flex-col pt-safe pb-safe"
    >
      {/* Compact Header */}
      <header className="sticky top-0 z-30 bg-white/92 backdrop-blur-md border-b border-[#DDE5E5]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-[#0B6A6C] flex items-center justify-center">
              <span className="text-white font-bold text-sm leading-none">+</span>
            </div>
            <span className="text-base font-bold tracking-tight text-[#112426] whitespace-nowrap">
              LabPass
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <LanguageToggleButton lang={lang} onToggle={onToggleLanguage} />
            <NotificationBellButton
              unreadCount={unreadAnnouncements}
              onClick={onOpenAnnouncements}
              lang={lang}
            />
            <PWAInstallButton lang={lang} />
            <button
              type="button"
              onClick={onOpenGroupsList}
              aria-label={t.isAr ? 'مجموعاتي' : 'My Groups'}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-lg text-xs font-semibold text-[#0B6A6C] bg-[#E8F3F3] hover:bg-[#d7ebeb] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.isAr ? 'مجموعاتي' : 'Groups'}</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label={t.signOut}
              className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-lg text-[#526669] hover:text-[#112426] hover:bg-[#F4F7F7] transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4 rtl:rotate-180" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
        {/* Heading */}
        <section>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#112426]">
            {t.isAr ? 'ابحث عن نتيجتك مباشرة' : 'Search your lab results'}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#526669]">
            {t.isAr
              ? 'اكتب اسمك أو رقم الملف فقط — يتم البحث تلقائياً في كل أقسام المختبر بدون الحاجة للانضمام لأي مجموعة.'
              : 'Just type your name or file number — we search every unlocked lab section automatically without requiring a group code.'}
          </p>
        </section>

        {loadingMemberships && loadingPublicGroups ? (
          <div className="bg-white border border-[#DDE5E5] rounded-2xl p-10 flex items-center justify-center gap-2 text-sm text-[#526669]">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B6A6C]" />
            {t.loading}
          </div>
        ) : searchableGroups.length === 0 ? (
          <section className="bg-white border border-[#DDE5E5] rounded-2xl p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#E8F3F3] text-[#0B6A6C] flex items-center justify-center mx-auto">
              <Search className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#112426]">
                {t.isAr ? 'البحث المباشر غير جاهز بعد' : 'Direct search is not ready yet'}
              </h2>
              <p className="mt-1 text-xs text-[#526669] max-w-sm mx-auto leading-relaxed">
                {t.isAr
                  ? 'لا توجد أقسام مفتوحة للبحث حالياً. يرجى المحاولة بعد قليل أو استخدام رمز الدعوة إن كان لديك.'
                  : 'No lab sections are open for direct search yet. Please check back shortly or enter an invite code if you have one.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenScanner}
                className="min-h-[44px] px-4 rounded-xl bg-[#F4F7F7] text-[#112426] text-xs font-semibold hover:bg-[#E7EDED] inline-flex items-center gap-2 cursor-pointer"
              >
                <QrCode className="w-4 h-4 text-[#0B6A6C]" />
                {t.scanQrTitle}
              </button>
              <button
                type="button"
                onClick={onOpenEnterCode}
                className="min-h-[44px] px-4 rounded-xl bg-[#F4F7F7] text-[#112426] text-xs font-semibold hover:bg-[#E7EDED] inline-flex items-center gap-2 cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-[#0B6A6C]" />
                {t.enterCodeTitle}
              </button>
            </div>
          </section>
        ) : (
          <>
            {/* Search Box + Optional Group Filter Chips */}
            <section className="bg-white border border-[#DDE5E5] rounded-2xl p-4 sm:p-5 space-y-4">
              <form onSubmit={(e) => void runSearch(e)} className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-[#6E8285] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={queryText}
                    onChange={(e) => setQueryText(e.target.value)}
                    placeholder={t.searchPlaceholder}
                    className="w-full min-h-[48px] ps-10 pe-9 rounded-xl border border-[#DDE5E5] text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
                  />
                  {queryText && (
                    <button
                      type="button"
                      onClick={clearSearch}
                      aria-label={t.clear}
                      className="absolute end-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-[#6E8285] hover:bg-[#F4F7F7] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={searching || !queryText.trim()}
                  className="min-h-[48px] px-5 rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] disabled:opacity-50 inline-flex items-center gap-2 shrink-0 cursor-pointer"
                >
                  {searching && <Loader2 className="w-4 h-4 animate-spin" />}
                  {t.searchButton}
                </button>
              </form>

              {/* Optional group filter buttons */}
              {searchableGroups.length > 1 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#6E8285]">
                    {t.isAr ? 'تصفية اختيارية حسب القسم:' : 'Optional filter by section:'}
                  </p>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    <button
                      type="button"
                      onClick={() => handleSelectGroupFilter('ALL')}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        selectedGroupId === 'ALL'
                          ? 'bg-[#0B6A6C] text-white'
                          : 'bg-[#F4F7F7] text-[#526669] hover:bg-[#E7EDED]'
                      }`}
                    >
                      {t.isAr ? 'الكل' : 'All sections'}
                    </button>
                    {searchableGroups.map((g) => (
                      <button
                        key={g.groupId}
                        type="button"
                        onClick={() => handleSelectGroupFilter(g.groupId)}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          selectedGroupId === g.groupId
                            ? 'bg-[#0B6A6C] text-white'
                            : 'bg-[#F4F7F7] text-[#526669] hover:bg-[#E7EDED]'
                        }`}
                      >
                        {g.groupName}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Quiet optional staff/invite links */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E8285]">
              <span>
                {t.isAr
                  ? 'هل لديك رمز دعوة للطاقم أو الطبيب أو اللابتوب؟'
                  : 'Have a staff, doctor, or laptop invite code?'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenScanner}
                  className="font-semibold text-[#0B6A6C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  {t.isAr ? 'مسح رمز' : 'Scan'}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenEnterCode}
                  className="font-semibold text-[#0B6A6C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {t.isAr ? 'إدخال رمز' : 'Enter code'}
                </button>
              </div>
            </div>

            {error && (
              <div className="p-3.5 rounded-xl bg-[#FDECEC] text-xs text-[#B91C1C]" role="alert">
                {error}
              </div>
            )}

            {/* Results */}
            {searching ? (
              <div className="bg-white border border-[#DDE5E5] rounded-2xl p-10 flex items-center justify-center gap-2 text-sm text-[#526669]">
                <Loader2 className="w-4 h-4 animate-spin text-[#0B6A6C]" />
                {t.searching}
              </div>
            ) : hasSearched && groupedPatients.length === 0 ? (
              <div className="bg-white border border-[#DDE5E5] rounded-2xl p-8 text-center">
                <p className="text-sm font-semibold text-[#112426]">{t.noMatchesTitle}</p>
                <p className="mt-1 text-xs text-[#526669]">
                  {t.isAr
                    ? 'تحقق من الاسم أو رقم الملف أو جرّب اختيار مجموعة أخرى.'
                    : 'Check the name or file number, or try selecting another group.'}
                </p>
              </div>
            ) : groupedPatients.length > 0 ? (
              <div className="space-y-3">
                {groupedPatients.map(({ key, groupName, pg }) => {
                  const latest = pg.latest as ScopedResult;
                  const hasMultiple = pg.visits.length > 1;
                  const expanded = Boolean(expandedKeys[key]);
                  return (
                    <div
                      key={key}
                      className="bg-white border border-[#DDE5E5] rounded-2xl overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedResult(latest)}
                        className="w-full p-4 flex items-center gap-3.5 text-start hover:bg-[#F8FAFA] active:bg-[#F1F6F6] transition-colors cursor-pointer min-h-[78px]"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 text-xs text-[#6E8285] flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-[#E8F3F3] text-[#0B6A6C] text-[10px] font-bold">
                              {groupName}
                            </span>
                            {pg.fileNumber && (
                              <>
                                <span dir="ltr" className="font-mono font-semibold text-[#112426] tabular-nums">
                                  {pg.fileNumber}
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            <span dir="ltr">{formatTestDate(latest.testDate)}</span>
                            {latest.patientType === 'OUTPATIENT' && (
                              <span className="px-1.5 py-0.5 rounded bg-[#FEF5E7] text-[#B45309] text-[10px] font-bold">
                                O.P
                              </span>
                            )}
                            {hasMultiple && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="px-1.5 py-0.5 rounded bg-[#E8F3F3] text-[#0B6A6C] text-[10px] font-bold">
                                  {t.visitsCount(pg.visits.length)}
                                </span>
                              </>
                            )}
                            {latest.attachmentCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 text-[#0B6A6C] font-medium">
                                  <ImageIcon className="w-3 h-3" />
                                  <span dir="ltr" className="tabular-nums">{latest.attachmentCount}</span>
                                </span>
                              </>
                            )}
                          </div>
                          <p className="mt-1 text-[15px] font-semibold text-[#112426] truncate">
                            {pg.patientName || pg.fileNumber || '—'}
                          </p>
                          <div className="mt-0.5 flex items-center gap-2 flex-wrap">
                            <span className="text-xs text-[#526669] truncate">{latest.testName}</span>
                            <span aria-hidden="true" className="text-[#C5D1D1]">·</span>
                            <StatusInline status={latest.status} lang={lang} />
                          </div>
                        </div>
                        <ChevronRight className="w-5 h-5 text-[#9AAAB0] shrink-0 rtl:rotate-180" />
                      </button>

                      <div className="px-4 py-2.5 bg-[#F8FAFA] border-t border-[#EEF3F3] flex items-center justify-between gap-2 flex-wrap">
                        <div>
                          {hasMultiple && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }))
                              }
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B6A6C] hover:underline cursor-pointer"
                            >
                              <ChevronDown
                                className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`}
                              />
                              {t.visitHistory}
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={loadingPrintKey === key}
                          onClick={() =>
                            void handlePrintPatient(key, latest.groupId, groupName, pg)
                          }
                          className="min-h-[32px] px-2.5 rounded-lg bg-white border border-[#DDE5E5] text-[#112426] text-[11px] font-semibold hover:bg-[#F4F7F7] disabled:opacity-60 inline-flex items-center gap-1 cursor-pointer"
                        >
                          {loadingPrintKey === key ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Printer className="w-3 h-3" />
                          )}
                          {t.printReport}
                        </button>
                      </div>

                      {hasMultiple && expanded && (
                        <div className="border-t border-[#EEF3F3] divide-y divide-[#EEF3F3]">
                          {pg.visits.map((visit) => (
                            <button
                              key={visit.id}
                              type="button"
                              onClick={() =>
                                setSelectedResult({ ...(visit as ScopedResult), groupName })
                              }
                              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-start hover:bg-[#F8FAFA] cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#112426] truncate">
                                  {visit.testName}
                                </p>
                                <p className="text-[11px] text-[#6E8285]" dir="ltr">
                                  {formatTestDate(visit.testDate)}
                                </p>
                              </div>
                              <StatusInline status={visit.status} lang={lang} />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </>
        )}
      </main>

      {selectedResult && (
        <LabResultDetailSheet
          user={user}
          groupId={selectedResult.groupId}
          groupName={selectedResult.groupName}
          result={selectedResult}
          isAdmin={false}
          role="visitor"
          isExclusiveOwner={false}
          lang={lang}
          patientHistory={selectedPatientHistory}
          onSelectVisit={(v) =>
            setSelectedResult({ ...(v as ScopedResult), groupName: selectedResult.groupName })
          }
          onClose={() => setSelectedResult(null)}
          onEdit={() => {}}
          onDeleted={() => setSelectedResult(null)}
        />
      )}

      {printingPatient && (
        <PrintableReportModal
          groupName={printingPatient.groupName}
          patientName={printingPatient.group.patientName}
          fileNumber={printingPatient.group.fileNumber}
          visits={printingPatient.group.visits}
          attachments={printingPatient.attachments}
          lang={lang}
          onClose={() => setPrintingPatient(null)}
        />
      )}
    </div>
  );
}
