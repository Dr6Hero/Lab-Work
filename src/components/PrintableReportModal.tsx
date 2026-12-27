import { Printer, X } from 'lucide-react';
import type { LabResult, PatientComment } from '../types';
import { formatTestDate } from '../lib/utils';
import { getTranslations, translateStatus, type AppLang } from '../lib/i18n';

interface PrintableReportModalProps {
  groupName: string;
  patientName: string;
  fileNumber: string;
  visits: LabResult[];
  comments?: PatientComment[];
  lang?: AppLang;
  onClose: () => void;
}

export function PrintableReportModal({
  groupName,
  patientName,
  fileNumber,
  visits,
  comments = [],
  lang = 'en',
  onClose,
}: PrintableReportModalProps) {
  const t = getTranslations(lang);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      dir={t.isAr ? 'rtl' : 'ltr'}
      lang={lang}
      className="fixed inset-0 z-[80] bg-[#112426]/65 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-0 sm:p-6 print:static print:bg-white print:p-0"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-3xl bg-white sm:rounded-2xl shadow-2xl overflow-hidden my-0 sm:my-4 print:shadow-none print:rounded-none print:max-w-none print:my-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Non-print toolbar */}
        <div className="px-5 py-3.5 border-b border-[#E9EFEF] flex items-center justify-between gap-3 bg-[#F8FAFA] print:hidden">
          <h2 className="text-sm font-bold text-[#112426]">{t.printReport}</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[40px] px-4 rounded-xl bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {t.isAr ? 'طباعة أو حفظ PDF' : 'Print / Save PDF'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="min-h-[40px] min-w-[40px] rounded-xl text-[#526669] hover:bg-[#E7EDED] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Sheet */}
        <div className="p-6 sm:p-8 space-y-6 bg-white text-[#112426]">
          <header className="flex items-start justify-between gap-4 pb-5 border-b-2 border-[#0B6A6C]">
            <div>
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#0B6A6C] text-white font-bold text-sm flex items-center justify-center">
                  +
                </div>
                <span className="text-lg font-bold tracking-tight">LabPass</span>
              </div>
              <p className="mt-1 text-xs text-[#526669]">{groupName}</p>
            </div>
            <div className="text-end">
              <p className="text-xs font-semibold text-[#6E8285]">{t.fileNumberLabel}</p>
              <p dir="ltr" className="font-mono text-base font-bold text-[#112426]">
                {fileNumber || '—'}
              </p>
            </div>
          </header>

          <section className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F8FAFA] border border-[#E4EBEB] rounded-xl p-4 text-sm">
            <div>
              <p className="text-[11px] font-medium text-[#6E8285]">
                {t.isAr ? 'اسم المريض' : 'Patient Name'}
              </p>
              <p className="font-bold text-[#112426] flex items-center gap-2 flex-wrap">
                <span>{patientName || fileNumber || '—'}</span>
                {visits[0]?.patientType === 'OUTPATIENT' && (
                  <span className="px-1.5 py-0.5 rounded bg-[#FEF5E7] text-[#B45309] text-[10px] font-bold">
                    O.P
                  </span>
                )}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#6E8285]">
                {t.isAr ? 'عدد الزيارات المشمولة' : 'Visits Included'}
              </p>
              <p className="font-bold text-[#112426]">{visits.length}</p>
            </div>
          </section>

          <div className="space-y-6">
            {visits.map((v) => (
              <section key={v.id} className="border border-[#DDE5E5] rounded-xl overflow-hidden break-inside-avoid">
                <div className="px-4 py-3 bg-[#F8FAFA] border-b border-[#E4EBEB] flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h3 className="text-sm font-bold text-[#112426]">{v.testName}</h3>
                    <p className="text-xs text-[#526669]">
                      {v.category} · <span dir="ltr">{formatTestDate(v.testDate)}</span>
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-white border border-[#DDE5E5] text-xs font-bold text-[#0B6A6C]">
                    {translateStatus(v.status, lang)}
                  </span>
                </div>
                <div className="p-4 space-y-3">
                  {v.summary && (
                    <p className="text-xs text-[#112426] leading-relaxed whitespace-pre-line">
                      {v.summary}
                    </p>
                  )}
                  {v.metrics && v.metrics.length > 0 && (
                    <table className="w-full text-start border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[#E4EBEB] text-[#6E8285]">
                          <th className="py-2 text-start">{t.metricCol}</th>
                          <th className="py-2 text-end">{t.valueCol}</th>
                          <th className="py-2 text-start px-3">{t.referenceCol}</th>
                          <th className="py-2 text-end">{t.flagCol}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EEF3F3]">
                        {v.metrics.map((m, i) => (
                          <tr key={i}>
                            <td className="py-2 font-medium">{m.name || '—'}</td>
                            <td dir="ltr" className="py-2 text-end font-mono">
                              {m.value || '—'} {m.unit || ''}
                            </td>
                            <td dir="ltr" className="py-2 text-start px-3 font-mono text-[#6E8285]">
                              {m.referenceRange || '—'}
                            </td>
                            <td className="py-2 text-end font-semibold">{m.flag || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </section>
            ))}
          </div>

          {comments.length > 0 && (
            <section className="space-y-2.5 break-inside-avoid">
              <h3 className="text-xs font-bold text-[#0B6A6C] uppercase tracking-wide">
                {t.doctorReportHeading}
              </h3>
              <div className="space-y-2">
                {comments.map((c) => (
                  <div key={c.id} className="p-3.5 rounded-xl bg-[#F8FAFA] border border-[#E4EBEB]">
                    <p className="text-xs font-bold text-[#112426]">
                      {c.authorName}
                      {c.authorSpecialty ? ` · ${c.authorSpecialty}` : ''}
                    </p>
                    <p className="mt-1 text-xs text-[#112426] leading-relaxed whitespace-pre-line">
                      {c.body}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <footer className="pt-4 border-t border-[#E4EBEB] flex items-center justify-between text-[11px] text-[#6E8285]">
            <span>{t.copyright}</span>
            <span dir="ltr">{new Date().toLocaleDateString()}</span>
          </footer>
        </div>
      </div>
    </div>
  );
}
