import { useState } from 'react';
import { Loader2, Monitor, Shield, Stethoscope, Users, X } from 'lucide-react';
import { parseLabPassPayload } from '../lib/utils';
import { getTranslations, type AppLang } from '../lib/i18n';
import type { MemberRole } from '../types';

interface EnterCodeModalProps {
  initialCode?: string;
  initialMode?: MemberRole;
  lang?: AppLang;
  onClose: () => void;
  onSubmit: (code: string, mode: MemberRole) => Promise<void>;
}

export function EnterCodeModal({
  initialCode = '',
  initialMode = 'visitor',
  lang = 'en',
  onClose,
  onSubmit,
}: EnterCodeModalProps) {
  const t = getTranslations(lang);
  const [mode, setMode] = useState<MemberRole>(initialMode);
  const [codeInput, setCodeInput] = useState(initialCode);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleInputChange = (val: string) => {
    setCodeInput(val);
    setError(null);
    const parsed = parseLabPassPayload(val);
    if (parsed.type === 'admin') setMode('admin');
    else if (parsed.type === 'doctor') setMode('doctor');
    else if (parsed.type === 'workstation') setMode('workstation');
    else if (parsed.type === 'visitor') setMode('visitor');
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseLabPassPayload(codeInput);
    const effectiveMode: MemberRole =
      parsed.type === 'admin'
        ? 'admin'
        : parsed.type === 'doctor'
        ? 'doctor'
        : parsed.type === 'workstation'
        ? 'workstation'
        : parsed.type === 'visitor'
        ? 'visitor'
        : mode;

    if (parsed.code.length < 4) {
      setError(t.invalidCodeError);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(parsed.code, effectiveMode);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.joinFailedError);
      setSubmitting(false);
    }
  };

  return (
    <div
      dir={t.isAr ? 'rtl' : 'ltr'}
      lang={lang}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#112426]/50 backdrop-blur-sm p-0 sm:p-4"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 pb-safe border border-[#DDE5E5] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-[#DDE5E5] rounded-full mx-auto mb-4 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#112426]">{t.enterCodeModalTitle}</h2>
            <p className="mt-0.5 text-xs text-[#526669]">
              {t.enterCodeModalSubPrefix}{' '}
              <span dir="ltr" className="font-mono inline-block">V: / A: / D: / W:</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => !submitting && onClose()}
            aria-label={t.close}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#526669] hover:bg-[#F4F7F7] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Visitor vs Doctor vs Admin vs Workstation toggle */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-[#F4F7F7] rounded-xl">
          <button
            type="button"
            onClick={() => setMode('visitor')}
            className={`min-h-[40px] px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all whitespace-nowrap cursor-pointer ${
              mode === 'visitor'
                ? 'bg-white text-[#112426] shadow-xs'
                : 'text-[#526669] hover:text-[#112426]'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            {t.visitorPassToggle}
          </button>
          <button
            type="button"
            onClick={() => setMode('workstation')}
            className={`min-h-[40px] px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all whitespace-nowrap cursor-pointer ${
              mode === 'workstation'
                ? 'bg-white text-[#0B6A6C] shadow-xs'
                : 'text-[#526669] hover:text-[#112426]'
            }`}
          >
            <Monitor className="w-3.5 h-3.5 shrink-0" />
            {t.isAr ? 'لابتوب' : 'Laptop'}
          </button>
          <button
            type="button"
            onClick={() => setMode('doctor')}
            className={`min-h-[40px] px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all whitespace-nowrap cursor-pointer ${
              mode === 'doctor'
                ? 'bg-white text-[#0B6A6C] shadow-xs'
                : 'text-[#526669] hover:text-[#112426]'
            }`}
          >
            <Stethoscope className="w-3.5 h-3.5 shrink-0" />
            {t.doctorInviteToggle}
          </button>
          <button
            type="button"
            onClick={() => setMode('admin')}
            className={`min-h-[40px] px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all whitespace-nowrap cursor-pointer ${
              mode === 'admin'
                ? 'bg-white text-[#0B6A6C] shadow-xs'
                : 'text-[#526669] hover:text-[#112426]'
            }`}
          >
            <Shield className="w-3.5 h-3.5 shrink-0" />
            {t.adminInviteToggle}
          </button>
        </div>

        <form onSubmit={(e) => void handleFormSubmit(e)} className="mt-4 space-y-4">
          <div>
            <label htmlFor="manual-code" className="block text-xs font-semibold text-[#112426] mb-1.5">
              {mode === 'admin'
                ? t.codeLabelAdmin
                : mode === 'doctor'
                ? t.codeLabelDoctor
                : mode === 'workstation'
                ? t.isAr
                  ? 'رمز ربط لابتوب المختبر'
                  : 'Lab laptop workstation code'
                : t.codeLabelVisitor}
            </label>
            <input
              id="manual-code"
              type="text"
              dir="ltr"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              value={codeInput}
              onChange={(e) => handleInputChange(e.target.value)}
              placeholder={t.codePlaceholder}
              className="w-full min-h-[50px] px-4 rounded-xl border border-[#DDE5E5] bg-white font-mono text-base tracking-wider uppercase text-[#112426] placeholder:text-[#8E9FA2] placeholder:normal-case placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
            />
          </div>

          {error && (
            <p className="text-xs text-[#B91C1C] leading-snug" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="flex-1 min-h-[48px] rounded-xl bg-[#F4F7F7] text-[#112426] text-sm font-semibold hover:bg-[#E7EDED] transition-colors cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting || codeInput.trim().length < 4}
              className="flex-1 min-h-[48px] rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting
                ? t.joining
                : mode === 'admin'
                ? t.joinAsAdmin
                : mode === 'doctor'
                ? t.joinAsDoctor
                : mode === 'workstation'
                ? t.isAr
                  ? 'ربط لابتوب المختبر'
                  : 'Connect Lab Laptop'
                : t.joinAsVisitor}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
