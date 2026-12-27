import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ImagePlus,
  Loader2,
  Plus,
  ScanText,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  MAX_ATTACHMENTS,
  MAX_METRICS,
  type LabAttachment,
  type LabMetric,
  type LabResult,
  type LabResultInput,
  type LabResultStatus,
  type PatientType,
} from '../types';
import {
  compressImageToJpegBase64,
  getTodayIsoDate,
  toImageDataUrl,
  type CompressedPhotoResult,
} from '../lib/utils';
import { PaperScannerModal } from './PaperScannerModal';
import { PhotoViewerModal } from './PhotoViewerModal';

export interface SaveLabResultOptions {
  convertPreviousToRegular?: boolean;
}

interface LabResultFormModalProps {
  existing?: LabResult | null;
  existingResults?: LabResult[];
  prefillPatient?: { fileNumber: string; patientName: string } | null;
  onClose: () => void;
  onSave: (
    input: LabResultInput,
    newPapers: CompressedPhotoResult[],
    options?: SaveLabResultOptions
  ) => Promise<void>;
}

const CATEGORIES = [
  'Hematology',
  'Biochemistry',
  'Endocrinology',
  'Microbiology',
  'Immunology',
  'Urinalysis',
  'Radiology',
  'General',
];

const STATUSES: { value: LabResultStatus; label: string }[] = [
  { value: 'NORMAL', label: 'Normal' },
  { value: 'ATTENTION', label: 'Attention' },
  { value: 'CRITICAL', label: 'Critical' },
  { value: 'PENDING', label: 'Pending' },
];

const FLAG_OPTIONS = ['', 'NORMAL', 'HIGH', 'LOW', 'CRITICAL'];

export function LabResultFormModal({
  existing,
  existingResults = [],
  prefillPatient = null,
  onClose,
  onSave,
}: LabResultFormModalProps) {
  const isNewVisit = !existing && Boolean(prefillPatient);
  const [fileNumber, setFileNumber] = useState(
    existing?.fileNumber || prefillPatient?.fileNumber || ''
  );
  const [patientName, setPatientName] = useState(
    existing?.patientName || prefillPatient?.patientName || ''
  );
  const prefillMatch =
    isNewVisit && prefillPatient
      ? existingResults.find(
          (r) =>
            (prefillPatient.fileNumber &&
              (r.fileNumberLower || r.fileNumber.trim().toLowerCase()) ===
                prefillPatient.fileNumber.trim().toLowerCase()) ||
            (prefillPatient.patientName &&
              (r.patientNameLower || r.patientName.trim().toLowerCase()) ===
                prefillPatient.patientName.trim().toLowerCase())
        )
      : undefined;
  const [patientType, setPatientType] = useState<PatientType>(
    existing?.patientType || prefillMatch?.patientType || 'REGULAR'
  );
  const [returnPrompt, setReturnPrompt] = useState<{
    match: LabResult;
    wasOutpatient: boolean;
  } | null>(null);
  const [testName, setTestName] = useState(existing?.testName || '');
  const [category, setCategory] = useState(existing?.category || 'Hematology');
  const [status, setStatus] = useState<LabResultStatus>(existing?.status || 'NORMAL');
  const [testDate, setTestDate] = useState(existing?.testDate || getTodayIsoDate());
  const [summary, setSummary] = useState(existing?.summary || '');
  const cameraInputId = useId();
  const libraryInputId = useId();

  const [metrics, setMetrics] = useState<LabMetric[]>(existing?.metrics || []);
  const [pendingPapers, setPendingPapers] = useState<CompressedPhotoResult[]>([]);
  const [showScanner, setShowScanner] = useState(false);
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeLookupField, setActiveLookupField] = useState<'file' | 'name' | null>(null);
  const lookupBlurTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (lookupBlurTimerRef.current !== null) {
        window.clearTimeout(lookupBlurTimerRef.current);
      }
    };
  }, []);

  const existingPhotoCount = existing?.attachmentCount || 0;
  const totalPhotoCount = existingPhotoCount + pendingPapers.length;
  const remainingPhotoSlots = Math.max(0, MAX_ATTACHMENTS - totalPhotoCount);

  const handlePhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file || remainingPhotoSlots <= 0) {
      inputEl.value = '';
      return;
    }
    setProcessingPhoto(true);
    setPhotoError(null);
    setError(null);
    try {
      const compressed = await compressImageToJpegBase64(file);
      setPendingPapers((prev) =>
        [...prev, compressed].slice(0, Math.max(0, MAX_ATTACHMENTS - existingPhotoCount))
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not prepare selected photo.';
      setPhotoError(msg);
      setError(msg);
    } finally {
      inputEl.value = '';
      setProcessingPhoto(false);
    }
  };

  const handlePaperScanned = (photo: CompressedPhotoResult) => {
    setPendingPapers((prev) => [...prev, photo].slice(0, Math.max(0, MAX_ATTACHMENTS - existingPhotoCount)));
    setShowScanner(false);
  };

  const addMetricRow = () => {
    if (metrics.length >= MAX_METRICS) return;
    setMetrics((prev) => [
      ...prev,
      { name: '', value: '', unit: '', referenceRange: '', flag: '' },
    ]);
  };

  const updateMetric = (idx: number, field: keyof LabMetric, val: string) => {
    setMetrics((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row))
    );
  };

  const removeMetric = (idx: number) => {
    setMetrics((prev) => prev.filter((_, i) => i !== idx));
  };

  const trimmedFileLower = fileNumber.trim().toLowerCase();
  const trimmedNameLower = patientName.trim().toLowerCase();
  const otherResults = useMemo(
    () => existingResults.filter((r) => r.id !== existing?.id),
    [existingResults, existing?.id]
  );

  // Deduplicated directory of existing patients for smart paired autocomplete
  const uniquePatients = useMemo(() => {
    interface PatientOption {
      key: string;
      fileNumber: string;
      patientName: string;
      patientType: PatientType;
      latestDate: string;
      visitCount: number;
    }
    const map = new Map<string, PatientOption>();
    for (const r of otherResults) {
      const fClean = r.fileNumber.trim();
      const nClean = r.patientName.trim();
      if (!fClean && !nClean) continue;
      const fKey = (r.fileNumberLower || fClean.toLowerCase()).trim();
      const nKey = (r.patientNameLower || nClean.toLowerCase()).trim();
      const key = fKey ? `f:${fKey}` : `n:${nKey}`;
      const rDate = r.testDate || '';
      const prev = map.get(key);
      if (!prev) {
        map.set(key, {
          key,
          fileNumber: fClean,
          patientName: nClean,
          patientType: r.patientType || 'REGULAR',
          latestDate: rDate,
          visitCount: 1,
        });
      } else {
        prev.visitCount += 1;
        if (!prev.fileNumber && fClean) prev.fileNumber = fClean;
        if (!prev.patientName && nClean) prev.patientName = nClean;
        if (rDate >= prev.latestDate) {
          prev.latestDate = rDate;
          if (r.patientType) prev.patientType = r.patientType;
        }
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      b.latestDate.localeCompare(a.latestDate)
    );
  }, [otherResults]);

  const getMatchingPatients = (rawQuery: string) => {
    const q = rawQuery.trim().toLowerCase();
    if (!q || isNewVisit || existing) return [];
    const scored = uniquePatients
      .map((p) => {
        const f = p.fileNumber.toLowerCase();
        const n = p.patientName.toLowerCase();
        const fileExact = f && f === q;
        const nameExact = n && n === q;
        const fileStarts = f && f.startsWith(q);
        const nameStarts = n && n.startsWith(q);
        const fileContains = f && f.includes(q);
        const nameContains = n && n.includes(q);
        if (!fileContains && !nameContains) return null;
        let score = 1;
        if (fileExact || nameExact) score = 4;
        else if (fileStarts || nameStarts) score = 3;
        else if (fileContains) score = 2;
        return { p, score };
      })
      .filter((x): x is { p: (typeof uniquePatients)[number]; score: number } => x !== null)
      .sort((a, b) => b.score - a.score || b.p.latestDate.localeCompare(a.p.latestDate));
    return scored.slice(0, 6).map((x) => x.p);
  };

  const fileSuggestions = useMemo(
    () => (activeLookupField === 'file' ? getMatchingPatients(fileNumber) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeLookupField, fileNumber, uniquePatients, isNewVisit, existing]
  );

  const nameSuggestions = useMemo(
    () => (activeLookupField === 'name' ? getMatchingPatients(patientName) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeLookupField, patientName, uniquePatients, isNewVisit, existing]
  );

  const handleLookupFocus = (field: 'file' | 'name') => {
    if (isNewVisit || existing) return;
    if (lookupBlurTimerRef.current !== null) {
      window.clearTimeout(lookupBlurTimerRef.current);
      lookupBlurTimerRef.current = null;
    }
    setActiveLookupField(field);
  };

  const handleLookupBlur = () => {
    lookupBlurTimerRef.current = window.setTimeout(() => {
      setActiveLookupField(null);
    }, 160);
  };

  const applySuggestedPatient = (p: (typeof uniquePatients)[number]) => {
    if (lookupBlurTimerRef.current !== null) {
      window.clearTimeout(lookupBlurTimerRef.current);
      lookupBlurTimerRef.current = null;
    }
    setFileNumber(p.fileNumber);
    setPatientName(p.patientName);
    setPatientType(p.patientType);
    setReturnPrompt(null);
    setError(null);
    setActiveLookupField(null);
  };

  const existingByFile =
    !isNewVisit && trimmedFileLower && !trimmedNameLower
      ? otherResults.find(
          (r) =>
            (r.fileNumberLower || r.fileNumber.trim().toLowerCase()) === trimmedFileLower &&
            Boolean(r.patientName.trim())
        )
      : undefined;
  const existingByName =
    !isNewVisit && trimmedNameLower && !trimmedFileLower
      ? otherResults.find(
          (r) =>
            (r.patientNameLower || r.patientName.trim().toLowerCase()) === trimmedNameLower &&
            Boolean(r.fileNumber.trim())
        )
      : undefined;

  const executeSave = async (
    overrideFile: string,
    overrideName: string,
    overrideType: PatientType,
    convertPreviousToRegular = false
  ) => {
    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          fileNumber: overrideFile,
          patientName: overrideName,
          testName: testName.trim(),
          category,
          status,
          summary,
          metrics,
          testDate,
          patientType: overrideType,
        },
        pendingPapers,
        convertPreviousToRegular ? { convertPreviousToRegular: true } : undefined
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save lab result.');
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanFile = fileNumber.trim();
    const cleanName = patientName.trim();
    const cleanTest = testName.trim();
    if ((!cleanFile && !cleanName) || !cleanTest) {
      setError('Enter at least a patient name or file number, plus the test name.');
      return;
    }

    const fileLower = cleanFile.toLowerCase();
    const nameLower = cleanName.toLowerCase();

    // Prevent mismatched duplicate file numbers or patient names when BOTH are entered
    if (cleanFile && cleanName) {
      const sameFileConflict = otherResults.find((r) => {
        const rf = (r.fileNumberLower || r.fileNumber.trim().toLowerCase()).trim();
        const rn = (r.patientNameLower || r.patientName.trim().toLowerCase()).trim();
        return Boolean(rf) && Boolean(rn) && rf === fileLower && rn !== nameLower;
      });
      if (sameFileConflict) {
        setError(
          `File number "${cleanFile}" already belongs to "${sameFileConflict.patientName}". Open that patient and click "Add New Visit" to keep records linked without duplicates.`
        );
        return;
      }
      const sameNameConflict = otherResults.find((r) => {
        const rf = (r.fileNumberLower || r.fileNumber.trim().toLowerCase()).trim();
        const rn = (r.patientNameLower || r.patientName.trim().toLowerCase()).trim();
        return Boolean(rf) && Boolean(rn) && rn === nameLower && rf !== fileLower;
      });
      if (sameNameConflict) {
        setError(
          `Patient "${cleanName}" is already registered under file number "${sameNameConflict.fileNumber}". Use that same file number or click "Add New Visit" on their existing record.`
        );
        return;
      }
    }

    // Returning patient check: strictly prevent silent duplicates & prompt on O.P returns
    if (!existing && !isNewVisit) {
      const exactMatch = otherResults.find((r) => {
        const rf = (r.fileNumberLower || r.fileNumber.trim().toLowerCase()).trim();
        const rn = (r.patientNameLower || r.patientName.trim().toLowerCase()).trim();
        return (fileLower && rf && rf === fileLower) || (nameLower && rn && rn === nameLower);
      });
      if (exactMatch) {
        setReturnPrompt({
          match: exactMatch,
          wasOutpatient: exactMatch.patientType === 'OUTPATIENT',
        });
        setError(null);
        return;
      }
    }

    // When adding a follow-up visit to an O.P patient via "Add New Visit", still prompt if type is O.P
    if (isNewVisit && prefillMatch?.patientType === 'OUTPATIENT' && !returnPrompt) {
      setReturnPrompt({
        match: prefillMatch,
        wasOutpatient: true,
      });
      setError(null);
      return;
    }

    await executeSave(cleanFile, cleanName, patientType, false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#112426]/50 backdrop-blur-sm p-0 sm:p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-[#DDE5E5] shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E9EFEF] flex items-center justify-between gap-3 shrink-0">
            <div>
              <h2 className="text-lg font-semibold text-[#112426]">
                {existing ? 'Edit lab result' : isNewVisit ? 'Add new visit' : 'Add lab result'}
              </h2>
              <p className="text-xs text-[#526669]">
                {isNewVisit
                  ? `Adding a follow-up visit to ${prefillPatient?.patientName || prefillPatient?.fileNumber}.`
                  : 'Enter the patient name, the file number, or both.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => !saving && onClose()}
              aria-label="Close"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#526669] hover:bg-[#F4F7F7] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable body */}
          <form
            id="lab-result-form"
            autoComplete="off"
            onSubmit={(e) => void handleSubmit(e)}
            className="flex-1 overflow-y-auto px-5 py-5 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="relative">
                <label htmlFor="res-file" className="block text-xs font-semibold text-[#112426] mb-1.5">
                  File number <span className="font-normal text-[#6E8285]">(optional if name entered)</span>
                </label>
                <input
                  id="res-file"
                  name="labpass_file_lookup"
                  type="text"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  data-form-type="other"
                  readOnly={isNewVisit}
                  maxLength={64}
                  value={fileNumber}
                  onFocus={() => handleLookupFocus('file')}
                  onBlur={handleLookupBlur}
                  onChange={(e) => {
                    setFileNumber(e.target.value);
                    if (!isNewVisit && !existing) setActiveLookupField('file');
                  }}
                  placeholder="e.g., LP-40291"
                  className={`w-full min-h-[46px] px-3.5 rounded-xl border border-[#DDE5E5] font-mono text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C] ${
                    isNewVisit ? 'bg-[#F4F7F7] text-[#526669]' : ''
                  }`}
                />
                {fileSuggestions.length > 0 && (
                  <div
                    role="listbox"
                    aria-label="Matching patients"
                    className="absolute z-30 start-0 end-0 mt-1 bg-white border border-[#DDE5E5] rounded-xl shadow-lg overflow-hidden max-h-60 overflow-y-auto divide-y divide-[#EEF3F3]"
                  >
                    {fileSuggestions.map((p) => (
                      <button
                        key={p.key}
                        type="button"
                        role="option"
                        aria-selected={false}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          applySuggestedPatient(p);
                        }}
                        className="w-full px-3.5 py-2.5 text-start hover:bg-[#E8F3F3] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#112426] truncate">
                            {p.patientName || p.fileNumber}
                          </div>
                          <div className="text-[11px] font-mono text-[#0B6A6C] truncate">
                            {p.fileNumber || 'No file #'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {p.patientType === 'OUTPATIENT' && (
                            <span className="px-1.5 py-0.5 rounded bg-[#FEF5E7] text-[#B45309] text-[10px] font-bold">
                              O.P
                            </span>
                          )}
                          <span className="text-[10px] font-medium text-[#6E8285] tabular-nums">
                            {p.visitCount} {p.visitCount === 1 ? 'visit' : 'visits'}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="res-date" className="block text-xs font-semibold text-[#112426] mb-1.5">
                  Test date
                </label>
                <input
                  id="res-date"
                  type="date"
                  value={testDate}
                  onChange={(e) => setTestDate(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#DDE5E5] text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
                />
              </div>
            </div>

            <div className="relative">
              <label htmlFor="res-patient" className="block text-xs font-semibold text-[#112426] mb-1.5">
                Patient name <span className="font-normal text-[#6E8285]">(optional if file # entered)</span>
              </label>
              <input
                id="res-patient"
                name="labpass_patient_lookup"
                type="text"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                data-form-type="other"
                readOnly={isNewVisit}
                maxLength={120}
                value={patientName}
                onFocus={() => handleLookupFocus('name')}
                onBlur={handleLookupBlur}
                onChange={(e) => {
                  setPatientName(e.target.value);
                  if (!isNewVisit && !existing) setActiveLookupField('name');
                }}
                placeholder="e.g., Nadia Haddad"
                className={`w-full min-h-[46px] px-3.5 rounded-xl border border-[#DDE5E5] text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C] ${
                  isNewVisit ? 'bg-[#F4F7F7] text-[#526669]' : ''
                }`}
              />
              {nameSuggestions.length > 0 && (
                <div
                  role="listbox"
                  aria-label="Matching patients"
                  className="absolute z-30 start-0 end-0 mt-1 bg-white border border-[#DDE5E5] rounded-xl shadow-lg overflow-hidden max-h-60 overflow-y-auto divide-y divide-[#EEF3F3]"
                >
                  {nameSuggestions.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      role="option"
                      aria-selected={false}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        applySuggestedPatient(p);
                      }}
                      className="w-full px-3.5 py-2.5 text-start hover:bg-[#E8F3F3] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#112426] truncate">
                          {p.patientName || p.fileNumber}
                        </div>
                        <div className="text-[11px] font-mono text-[#0B6A6C] truncate">
                          {p.fileNumber || 'No file #'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {p.patientType === 'OUTPATIENT' && (
                          <span className="px-1.5 py-0.5 rounded bg-[#FEF5E7] text-[#B45309] text-[10px] font-bold">
                            O.P
                          </span>
                        )}
                        <span className="text-[10px] font-medium text-[#6E8285] tabular-nums">
                          {p.visitCount} {p.visitCount === 1 ? 'visit' : 'visits'}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Patient type toggle: Regular vs Outpatient (O.P) */}
            <div>
              <p className="block text-xs font-semibold text-[#112426] mb-1.5">
                Patient type
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPatientType('REGULAR')}
                  className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    patientType === 'REGULAR'
                      ? 'bg-[#0B6A6C] text-white border-[#0B6A6C]'
                      : 'bg-white text-[#526669] border-[#DDE5E5] hover:bg-[#F4F7F7]'
                  }`}
                >
                  Regular Patient
                </button>
                <button
                  type="button"
                  onClick={() => setPatientType('OUTPATIENT')}
                  className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    patientType === 'OUTPATIENT'
                      ? 'bg-[#B45309] text-white border-[#B45309]'
                      : 'bg-white text-[#526669] border-[#DDE5E5] hover:bg-[#FEF5E7]'
                  }`}
                >
                  Outpatient (O.P)
                </button>
              </div>
              <p className="mt-1 text-[11px] text-[#6E8285]">
                Mark walk-in / external patients as <strong>O.P</strong>. If they return later, the system asks whether to keep them O.P or convert them to Regular.
              </p>
            </div>

            {returnPrompt && (
              <div className="p-4 rounded-2xl bg-[#FEF5E7] border border-[#B45309]/40 space-y-3">
                <div className="space-y-1">
                  <p className="text-xs font-bold text-[#92400E]">
                    {returnPrompt.wasOutpatient
                      ? 'Returning Outpatient (O.P) Detected'
                      : 'Existing Patient Found — Prevent Duplicate'}
                  </p>
                  <p className="text-xs text-[#112426] leading-relaxed">
                    <strong>{returnPrompt.match.patientName || fileNumber.trim()}</strong>
                    {(returnPrompt.match.fileNumber || fileNumber.trim()) && (
                      <>
                        {' '}
                        <span className="font-mono text-[#0B6A6C]">
                          ({returnPrompt.match.fileNumber || fileNumber.trim()})
                        </span>
                      </>
                    )}{' '}
                    {returnPrompt.wasOutpatient
                      ? 'was previously registered as OUTPATIENT (O.P). Are they still an outpatient or now a permanent Regular patient?'
                      : 'already exists in this group. Confirm to link this result as a new follow-up visit so records do not duplicate or mix.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {returnPrompt.wasOutpatient ? (
                    <>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          const linkedFile = returnPrompt.match.fileNumber || fileNumber.trim();
                          const linkedName = returnPrompt.match.patientName || patientName.trim();
                          setFileNumber(linkedFile);
                          setPatientName(linkedName);
                          setPatientType('OUTPATIENT');
                          setReturnPrompt(null);
                          void executeSave(linkedFile, linkedName, 'OUTPATIENT', false);
                        }}
                        className="flex-1 min-w-[140px] min-h-[40px] px-3 rounded-xl bg-white border border-[#B45309]/50 text-[#92400E] text-xs font-semibold hover:bg-[#FEF0D7] cursor-pointer"
                      >
                        Still Outpatient (O.P)
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          const linkedFile = returnPrompt.match.fileNumber || fileNumber.trim();
                          const linkedName = returnPrompt.match.patientName || patientName.trim();
                          setFileNumber(linkedFile);
                          setPatientName(linkedName);
                          setPatientType('REGULAR');
                          setReturnPrompt(null);
                          void executeSave(linkedFile, linkedName, 'REGULAR', true);
                        }}
                        className="flex-1 min-w-[160px] min-h-[40px] px-3 rounded-xl bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] cursor-pointer"
                      >
                        Convert to Regular Patient
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        const linkedFile = returnPrompt.match.fileNumber || fileNumber.trim();
                        const linkedName = returnPrompt.match.patientName || patientName.trim();
                        setFileNumber(linkedFile);
                        setPatientName(linkedName);
                        setPatientType('REGULAR');
                        setReturnPrompt(null);
                        void executeSave(linkedFile, linkedName, 'REGULAR', false);
                      }}
                      className="min-h-[40px] px-4 rounded-xl bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] cursor-pointer"
                    >
                      Link &amp; Add Follow-Up Visit
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setReturnPrompt(null)}
                    className="min-h-[40px] px-3 rounded-xl text-[#526669] text-xs font-semibold hover:bg-white/70 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {(existingByFile || existingByName) &&
              !returnPrompt &&
              fileSuggestions.length === 0 &&
              nameSuggestions.length === 0 && (
              <div className="p-3 rounded-xl bg-[#E8F3F3] border border-[#0B6A6C]/25 flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs text-[#112426]">
                  Existing record found:{' '}
                  <strong>{existingByFile?.patientName || existingByName?.patientName}</strong>{' '}
                  <span className="font-mono text-[#0B6A6C]">
                    ({existingByFile?.fileNumber || existingByName?.fileNumber})
                  </span>
                  {(existingByFile || existingByName)?.patientType === 'OUTPATIENT' && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#FEF5E7] text-[#B45309] text-[10px] font-bold">
                      O.P
                    </span>
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const match = existingByFile || existingByName;
                    if (!match) return;
                    if (match.fileNumber) setFileNumber(match.fileNumber);
                    if (match.patientName) setPatientName(match.patientName);
                    if (match.patientType) setPatientType(match.patientType);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] cursor-pointer"
                >
                  Link patient
                </button>
              </div>
            )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="res-test" className="block text-xs font-semibold text-[#112426] mb-1.5">
                Test panel name *
              </label>
              <input
                id="res-test"
                type="text"
                required
                maxLength={160}
                value={testName}
                onChange={(e) => setTestName(e.target.value)}
                placeholder="e.g., Complete Blood Count (CBC)"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#DDE5E5] text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
              />
            </div>

            <div>
              <label htmlFor="res-cat" className="block text-xs font-semibold text-[#112426] mb-1.5">
                Category
              </label>
              <select
                id="res-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#DDE5E5] bg-white text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#112426] mb-1.5">Result status</span>
            <div className="grid grid-cols-4 gap-1 p-1 bg-[#F4F7F7] rounded-xl">
              {STATUSES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => setStatus(s.value)}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    status === s.value
                      ? 'bg-white text-[#112426] shadow-xs'
                      : 'text-[#526669] hover:text-[#112426]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="res-summary" className="block text-xs font-semibold text-[#112426] mb-1.5">
              Clinical summary / notes
            </label>
            <textarea
              id="res-summary"
              rows={3}
              maxLength={1000}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Optional physician summary or follow-up instructions."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DDE5E5] text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C] resize-none"
            />
          </div>

          {/* Test Result Papers / Photos Section */}
          <div className="pt-2 border-t border-[#E9EFEF]">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="text-xs font-semibold text-[#112426]">
                  Test result papers ({totalPhotoCount}/{MAX_ATTACHMENTS})
                </h3>
                <p className="text-[11px] text-[#6E8285]">
                  Scan a printed lab sheet with the camera or attach a photo.
                </p>
              </div>
              {processingPhoto && (
                <Loader2 className="w-4 h-4 animate-spin text-[#0B6A6C] shrink-0" />
              )}
            </div>

            {pendingPapers.length > 0 && (
              <div className="mb-3 grid grid-cols-3 gap-2.5">
                {pendingPapers.map((p, idx) => (
                  <div key={`${p.fileName}-${idx}`} className="relative">
                    <button
                      type="button"
                      onClick={() => setPreviewIdx(idx)}
                      className="relative w-full aspect-square rounded-xl overflow-hidden border border-[#DDE5E5] bg-[#F4F7F7] block cursor-pointer"
                    >
                      <img
                        src={toImageDataUrl(p.base64Data, p.mimeType)}
                        alt={p.fileName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-md bg-black/55 text-white flex items-center justify-center">
                        <ZoomIn className="w-3 h-3" />
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingPapers((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remove ${p.fileName}`}
                      className="absolute top-1 right-1 min-h-[28px] min-w-[28px] rounded-md bg-black/65 text-white flex items-center justify-center hover:bg-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {photoError && (
              <p className="mb-2.5 text-xs text-[#B91C1C] bg-[#FDECEC] p-2.5 rounded-xl" role="alert">
                {photoError}
              </p>
            )}

            {remainingPhotoSlots > 0 ? (
              <div className="space-y-2">
                <input
                  id={cameraInputId}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={processingPhoto || saving}
                  onChange={(e) => void handlePhotoFile(e)}
                  className="sr-only"
                />
                <input
                  id={libraryInputId}
                  type="file"
                  accept="image/*"
                  disabled={processingPhoto || saving}
                  onChange={(e) => void handlePhotoFile(e)}
                  className="sr-only"
                />
                <button
                  type="button"
                  disabled={processingPhoto || saving}
                  onClick={() => {
                    setPhotoError(null);
                    setShowScanner(true);
                  }}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <ScanText className="w-4 h-4" />
                  Scan result paper
                </button>
                <div className="grid grid-cols-2 gap-2.5">
                  <label
                    htmlFor={cameraInputId}
                    className={`min-h-[42px] px-3 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] inline-flex items-center justify-center gap-1.5 transition-colors ${
                      processingPhoto || saving ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
                    }`}
                  >
                    <Camera className="w-4 h-4" />
                    Take photo
                  </label>
                  <label
                    htmlFor={libraryInputId}
                    className={`min-h-[42px] px-3 rounded-xl bg-[#F4F7F7] text-[#112426] text-xs font-semibold hover:bg-[#E7EDED] inline-flex items-center justify-center gap-1.5 transition-colors ${
                      processingPhoto || saving ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
                    }`}
                  >
                    <ImagePlus className="w-4 h-4" />
                    Photo library
                  </label>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[#6E8285]">
                Maximum of {MAX_ATTACHMENTS} attached papers reached.
              </p>
            )}
          </div>

          {/* Metrics Section */}
          <div className="pt-2 border-t border-[#E9EFEF]">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-xs font-semibold text-[#112426]">
                  Metrics ({metrics.length}/{MAX_METRICS})
                </h3>
                <p className="text-[11px] text-[#6E8285]">
                  Optional structured biomarkers and reference ranges.
                </p>
              </div>
              <button
                type="button"
                onClick={addMetricRow}
                disabled={metrics.length >= MAX_METRICS}
                className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add row
              </button>
            </div>

            {metrics.length > 0 && (
              <div className="space-y-3">
                {metrics.map((m, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-[#F8FAFA] border border-[#E4EBEB] space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Metric (e.g., Hemoglobin)"
                        value={m.name}
                        maxLength={80}
                        onChange={(e) => updateMetric(idx, 'name', e.target.value)}
                        className="flex-1 min-h-[40px] px-3 rounded-lg border border-[#DDE5E5] bg-white text-xs text-[#112426] focus:outline-none focus:border-[#0B6A6C]"
                      />
                      <button
                        type="button"
                        onClick={() => removeMetric(idx)}
                        aria-label="Remove metric row"
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#6E8285] hover:text-[#B91C1C] hover:bg-[#FDECEC] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        placeholder="Value"
                        value={m.value}
                        maxLength={48}
                        onChange={(e) => updateMetric(idx, 'value', e.target.value)}
                        className="min-h-[40px] px-3 rounded-lg border border-[#DDE5E5] bg-white font-mono text-xs text-[#112426] focus:outline-none focus:border-[#0B6A6C]"
                      />
                      <input
                        type="text"
                        placeholder="Unit (g/dL)"
                        value={m.unit}
                        maxLength={24}
                        onChange={(e) => updateMetric(idx, 'unit', e.target.value)}
                        className="min-h-[40px] px-3 rounded-lg border border-[#DDE5E5] bg-white text-xs text-[#112426] focus:outline-none focus:border-[#0B6A6C]"
                      />
                      <input
                        type="text"
                        placeholder="Ref (12-16)"
                        value={m.referenceRange}
                        maxLength={64}
                        onChange={(e) => updateMetric(idx, 'referenceRange', e.target.value)}
                        className="min-h-[40px] px-3 rounded-lg border border-[#DDE5E5] bg-white font-mono text-xs text-[#112426] focus:outline-none focus:border-[#0B6A6C]"
                      />
                      <select
                        value={m.flag}
                        onChange={(e) => updateMetric(idx, 'flag', e.target.value)}
                        className="min-h-[40px] px-2.5 rounded-lg border border-[#DDE5E5] bg-white text-xs text-[#112426] focus:outline-none focus:border-[#0B6A6C]"
                      >
                        {FLAG_OPTIONS.map((f) => (
                          <option key={f || 'none'} value={f}>
                            {f ? f.charAt(0) + f.slice(1).toLowerCase() : 'No flag'}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && (
            <p className="text-xs text-[#B91C1C]" role="alert">
              {error}
            </p>
          )}
        </form>

        {/* Footer CTA */}
        <div className="px-5 py-4 pb-safe border-t border-[#E9EFEF] bg-white flex items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="flex-1 min-h-[48px] rounded-xl bg-[#F4F7F7] text-[#112426] text-sm font-semibold hover:bg-[#E6ECEC] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="lab-result-form"
            disabled={saving || processingPhoto}
            className="flex-1 min-h-[48px] rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving
              ? pendingPapers.length > 0
                ? 'Saving & uploading...'
                : 'Saving...'
              : existing
              ? 'Save changes'
              : pendingPapers.length > 0
              ? `Save with ${pendingPapers.length} ${pendingPapers.length === 1 ? 'paper' : 'papers'}`
              : 'Save result'}
          </button>
        </div>
      </div>

      {showScanner && (
        <PaperScannerModal
          fileNamePrefix={fileNumber.trim() || 'lab-paper'}
          onClose={() => setShowScanner(false)}
          onScanComplete={handlePaperScanned}
        />
      )}

      {previewIdx !== null && pendingPapers.length > 0 && (
        <PhotoViewerModal
          attachments={pendingPapers.map<LabAttachment>((p, idx) => ({
            id: `pending-${idx}`,
            groupId: '',
            resultId: '',
            fileName: p.fileName,
            mimeType: p.mimeType,
            base64Data: p.base64Data,
            uploadedBy: '',
            createdAt: new Date(),
          }))}
          initialIndex={previewIdx}
          onClose={() => setPreviewIdx(null)}
        />
      )}
    </div>
  );
}
