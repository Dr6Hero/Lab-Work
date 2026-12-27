import { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  Loader2,
  Lock,
  Plus,
  Printer,
  Search,
  X,
} from 'lucide-react';
import type { LabResult, PatientGroup } from '../types';
import { searchLabResultsByDateRange, searchLabResultsByToken } from '../services/labpassService';
import { extractFriendlyErrorMessage } from '../lib/firebase';
import { formatTestDate, groupResultsByPatient } from '../lib/utils';
import { getTranslations, type AppLang } from '../lib/i18n';
import { StatusInline } from './StatusIndicator';

interface SearchResultsTabProps {
  groupId: string;
  lang?: AppLang;
  isLocked?: boolean;
  isAdmin?: boolean;
  isDoctor?: boolean;
  onSelectResult: (result: LabResult) => void;
  onAddVisit?: (fileNumber: string, patientName: string) => void;
  onPrintPatient?: (group: PatientGroup) => void;
}

export function SearchResultsTab({
  groupId,
  lang = 'en',
  isLocked = false,
  isAdmin = false,
  isDoctor = false,
  onSelectResult,
  onAddVisit,
  onPrintPatient,
}: SearchResultsTabProps) {
  const t = getTranslations(lang);
  const canDateSearch = isDoctor || isAdmin;
  const [queryText, setQueryText] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [results, setResults] = useState<LabResult[] | null>(null);
  const [expandedFiles, setExpandedFiles] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const groupedPatients = useMemo(
    () => (results ? groupResultsByPatient(results) : []),
    [results]
  );

  if (isLocked && !isAdmin) {
    return (
      <div className="max-w-lg mx-auto">
        <div className="bg-white border border-[#F2D3A0] rounded-2xl p-8 sm:p-10 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#FEF5E7] text-[#B45309] flex items-center justify-center mx-auto mb-4">
            <Lock className="w-6 h-6" />
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#FEF5E7] text-[#B45309] text-[11px] font-bold tracking-wide mb-3">
            <Lock className="w-3 h-3" />
            {t.lockedBadge}
          </span>
          <h3 className="text-base sm:text-lg font-bold text-[#112426]">
            {t.groupLockedTitle}
          </h3>
          <p className="mt-2 text-sm text-[#526669] leading-relaxed max-w-sm mx-auto">
            {t.groupLockedDesc}
          </p>
        </div>
      </div>
    );
  }

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = queryText.trim();
    const hasDates = canDateSearch && Boolean(dateFrom || dateTo);
    if (!cleaned && !hasDates) {
      setResults(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      let found: LabResult[];
      if (hasDates && !cleaned) {
        found = await searchLabResultsByDateRange(groupId, dateFrom, dateTo);
      } else {
        found = await searchLabResultsByToken(groupId, cleaned);
        if (hasDates) {
          found = found.filter((r) => {
            const d = (r.testDate || '').trim();
            if (!d) return false;
            if (dateFrom && d < dateFrom) return false;
            if (dateTo && d > dateTo) return false;
            return true;
          });
        }
      }
      setResults(found);
      setExpandedFiles({});
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, t.searchErrorFallback));
    } finally {
      setLoading(false);
    }
  };

  const handleClearAll = () => {
    setQueryText('');
    setDateFrom('');
    setDateTo('');
    setResults(null);
    setExpandedFiles({});
    setError(null);
  };

  const canSubmit = Boolean(queryText.trim()) || (canDateSearch && Boolean(dateFrom || dateTo));

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <form onSubmit={(e) => void handleSearch(e)} className="space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6E8285] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchLabel}
              className="w-full min-h-[48px] ps-10 pe-9 rounded-xl border border-[#DDE5E5] bg-white text-sm text-[#112426] placeholder:text-[#8E9FA2] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
            />
            {(queryText || dateFrom || dateTo) && (
              <button
                type="button"
                onClick={handleClearAll}
                aria-label={t.clear}
                className="absolute end-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center text-[#6E8285] hover:text-[#112426] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={loading || !canSubmit}
            className="min-h-[48px] px-5 rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] disabled:opacity-60 inline-flex items-center justify-center gap-2 shrink-0 transition-colors cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : t.searchButton}
          </button>
        </div>

        {canDateSearch && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white border border-[#DDE5E5] rounded-xl p-3">
            <label className="flex items-center gap-2 text-xs text-[#526669]">
              <Calendar className="w-3.5 h-3.5 text-[#0B6A6C] shrink-0" />
              <span className="font-medium shrink-0">From</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="flex-1 min-h-[36px] px-2 rounded-lg border border-[#DDE5E5] text-xs text-[#112426] focus:outline-none focus:border-[#0B6A6C]"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-[#526669]">
              <Calendar className="w-3.5 h-3.5 text-[#0B6A6C] shrink-0" />
              <span className="font-medium shrink-0">To</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="flex-1 min-h-[36px] px-2 rounded-lg border border-[#DDE5E5] text-xs text-[#112426] focus:outline-none focus:border-[#0B6A6C]"
              />
            </label>
          </div>
        )}
      </form>

      {error && (
        <div className="p-4 bg-[#FDECEC] border border-[#F5C6C6] rounded-xl text-sm text-[#B91C1C]" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-[#DDE5E5] rounded-2xl p-10 flex flex-col items-center justify-center gap-2 text-[#526669]">
          <Loader2 className="w-5 h-5 animate-spin text-[#0B6A6C]" />
          <span className="text-sm">{t.searching}</span>
        </div>
      ) : results === null ? (
        <div className="bg-white border border-[#DDE5E5] rounded-2xl p-8 sm:p-10 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#E8F3F3] text-[#0B6A6C] flex items-center justify-center mx-auto mb-3">
            <Search className="w-5 h-5" />
          </div>
          <h3 className="text-base font-semibold text-[#112426]">{t.searchPromptTitle}</h3>
          <p className="mt-1.5 text-sm text-[#526669] max-w-sm mx-auto leading-relaxed">
            {canDateSearch
              ? 'Search by patient name, file number, or select a date range to review visits newest to oldest.'
              : t.searchPromptSub}
          </p>
        </div>
      ) : groupedPatients.length === 0 ? (
        <div className="bg-white border border-[#DDE5E5] rounded-2xl p-8 text-center">
          <h3 className="text-base font-semibold text-[#112426]">{t.noMatchesTitle}</h3>
          <p className="mt-1 text-sm text-[#526669]">
            {queryText.trim()
              ? t.noMatchesSub(queryText.trim())
              : 'No lab results were found for the selected date range.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs font-medium text-[#6E8285] tabular-nums px-1">
            {t.resultsCount(results.length)}
            {groupedPatients.length !== results.length
              ? ` · ${groupedPatients.length} patients`
              : ''}
          </p>

          <div className="space-y-3">
            {groupedPatients.map((pg) => {
              const latest = pg.latest;
              const hasMultiple = pg.visits.length > 1;
              const expanded = Boolean(expandedFiles[pg.fileNumberLower]);

              return (
                <div
                  key={pg.fileNumberLower}
                  className="bg-white border border-[#DDE5E5] rounded-2xl overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => onSelectResult(latest)}
                    className="w-full p-4 flex items-center gap-3.5 text-start hover:bg-[#F8FAFA] active:bg-[#F1F6F6] transition-colors cursor-pointer min-h-[78px]"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-[#6E8285] flex-wrap">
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

                  {(hasMultiple || (isAdmin && onAddVisit) || onPrintPatient) && (
                    <div className="px-4 py-2.5 bg-[#F8FAFA] border-t border-[#EEF3F3] flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        {hasMultiple && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedFiles((prev) => ({
                                ...prev,
                                [pg.fileNumberLower]: !prev[pg.fileNumberLower],
                              }))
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
                      <div className="flex items-center gap-2">
                        {onPrintPatient && (
                          <button
                            type="button"
                            onClick={() => onPrintPatient(pg)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-white border border-[#DDE5E5] text-[#112426] text-[11px] font-semibold hover:bg-[#F4F7F7] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            {t.printReport}
                          </button>
                        )}
                        {isAdmin && onAddVisit && (
                          <button
                            type="button"
                            onClick={() => onAddVisit(pg.fileNumber, pg.patientName)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-[#E8F3F3] text-[#0B6A6C] text-[11px] font-semibold hover:bg-[#d7ebeb] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            Add Visit
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {hasMultiple && expanded && (
                    <div className="border-t border-[#EEF3F3] divide-y divide-[#EEF3F3]">
                      {pg.visits.map((visit, idx) => (
                        <button
                          key={visit.id}
                          type="button"
                          onClick={() => onSelectResult(visit)}
                          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-start hover:bg-[#F8FAFA] cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs">
                              <span dir="ltr" className="font-mono font-semibold text-[#112426]">
                                {formatTestDate(visit.testDate)}
                              </span>
                              {idx === 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#ECF7F2] text-[#0D7A56] text-[10px] font-bold">
                                  {t.latestVisit}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-[#526669] truncate">
                              {visit.testName} · {visit.category}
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
        </div>
      )}
    </div>
  );
}
