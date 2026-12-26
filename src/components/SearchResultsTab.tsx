import { useState } from 'react';
import { ChevronRight, Image as ImageIcon, Loader2, Lock, Search, X } from 'lucide-react';
import type { LabResult } from '../types';
import { searchLabResultsByToken } from '../services/labpassService';
import { extractFriendlyErrorMessage } from '../lib/firebase';
import { formatTestDate } from '../lib/utils';
import { getTranslations, type AppLang } from '../lib/i18n';
import { StatusInline } from './StatusIndicator';

interface SearchResultsTabProps {
  groupId: string;
  lang?: AppLang;
  isLocked?: boolean;
  isAdmin?: boolean;
  onSelectResult: (result: LabResult) => void;
}

export function SearchResultsTab({
  groupId,
  lang = 'en',
  isLocked = false,
  isAdmin = false,
  onSelectResult,
}: SearchResultsTabProps) {
  const t = getTranslations(lang);
  const [queryText, setQueryText] = useState('');
  const [results, setResults] = useState<LabResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    if (!cleaned) {
      setResults(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const found = await searchLabResultsByToken(groupId, cleaned);
      setResults(found);
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, t.searchErrorFallback));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <form onSubmit={(e) => void handleSearch(e)} className="flex items-center gap-2.5">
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
          {queryText && (
            <button
              type="button"
              onClick={() => {
                setQueryText('');
                setResults(null);
                setError(null);
              }}
              aria-label={t.clear}
              className="absolute end-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center text-[#6E8285] hover:text-[#112426] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={loading || !queryText.trim()}
          className="min-h-[48px] px-5 rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] disabled:opacity-60 inline-flex items-center justify-center gap-2 shrink-0 transition-colors cursor-pointer"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : t.searchButton}
        </button>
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
            {t.searchPromptSub}
          </p>
        </div>
      ) : results.length === 0 ? (
        <div className="bg-white border border-[#DDE5E5] rounded-2xl p-8 text-center">
          <h3 className="text-base font-semibold text-[#112426]">{t.noMatchesTitle}</h3>
          <p className="mt-1 text-sm text-[#526669]">
            {t.noMatchesSub(queryText.trim())}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#6E8285] tabular-nums px-1">
            {t.resultsCount(results.length)}
          </p>
          <div className="bg-white border border-[#DDE5E5] rounded-2xl divide-y divide-[#EEF3F3] overflow-hidden">
            {results.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onSelectResult(r)}
                className="w-full p-4 flex items-center gap-3.5 text-start hover:bg-[#F8FAFA] active:bg-[#F1F6F6] transition-colors cursor-pointer min-h-[76px]"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs text-[#6E8285] flex-wrap">
                    <span dir="ltr" className="font-mono font-semibold text-[#112426] tabular-nums">
                      {r.fileNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span dir="ltr">{formatTestDate(r.testDate)}</span>
                    {r.attachmentCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-[#0B6A6C] font-medium">
                          <ImageIcon className="w-3 h-3" />
                          <span dir="ltr" className="tabular-nums">{r.attachmentCount}</span>
                        </span>
                      </>
                    )}
                  </div>
                  <p className="mt-1 text-[15px] font-semibold text-[#112426] truncate">
                    {r.patientName}
                  </p>
                  <div className="mt-0.5 flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-[#526669] truncate">{r.testName}</span>
                    <span aria-hidden="true" className="text-[#C5D1D1]">·</span>
                    <StatusInline status={r.status} lang={lang} />
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-[#9AAAB0] shrink-0 rtl:rotate-180" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
