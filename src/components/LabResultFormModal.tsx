import { useRef, useState } from 'react';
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
} from '../types';
import {
  compressImageToJpegBase64,
  getTodayIsoDate,
  toImageDataUrl,
  type CompressedPhotoResult,
} from '../lib/utils';
import { PaperScannerModal } from './PaperScannerModal';
import { PhotoViewerModal } from './PhotoViewerModal';

interface LabResultFormModalProps {
  existing?: LabResult | null;
  existingResults?: LabResult[];
  prefillPatient?: { fileNumber: string; patientName: string } | null;
  onClose: () => void;
  onSave: (input: LabResultInput, newPapers: CompressedPhotoResult[]) => Promise<void>;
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
  const [testName, setTestName] = useState(existing?.testName || '');
  const [category, setCategory] = useState(existing?.category || 'Hematology');
  const [status, setStatus] = useState<LabResultStatus>(existing?.status || 'NORMAL');
  const [testDate, setTestDate] = useState(existing?.testDate || getTodayIsoDate());
  const [summary, setSummary] = useState(existing?.summary || '');
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const libraryInputRef = useRef<HTMLInputElement | null>(null);

  const [metrics, setMetrics] = useState<LabMetric[]>(existing?.metrics || []);
  const [pendingPapers, setPendingPapers] = useState<CompressedPhotoResult[]>([]);
  const [showScanner, setShowScanner] = useState(false);
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const existingPhotoCount = existing?.attachmentCount || 0;
  const totalPhotoCount = existingPhotoCount + pendingPapers.length;
  const remainingPhotoSlots = Math.max(0, MAX_ATTACHMENTS - totalPhotoCount);

  const handlePhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || remainingPhotoSlots <= 0) return;
    setProcessingPhoto(true);
    setError(null);
    try {
      const compressed = await compressImageToJpegBase64(file);
      setPendingPapers((prev) => [...prev, compressed].slice(0, Math.max(0, MAX_ATTACHMENTS - existingPhotoCount)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not prepare selected photo.');
    } finally {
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanFile = fileNumber.trim();
    const cleanName = patientName.trim();
    const cleanTest = testName.trim();
    if (!cleanFile || !cleanName || !cleanTest) {
      setError('File number, patient name, and test name are required.');
      return;
    }

    // Prevent mismatched duplicate file numbers or patient names within the group
    const fileLower = cleanFile.toLowerCase();
    const nameLower = cleanName.toLowerCase();
    const others = existingResults.filter((r) => r.id !== existing?.id);
    const sameFileConflict = others.find(
      (r) =>
        (r.fileNumberLower || r.fileNumber.trim().toLowerCase()) === fileLower &&
        (r.patientNameLower || r.patientName.trim().toLowerCase()) !== nameLower
    );
    if (sameFileConflict) {
      setError(
        `File number "${cleanFile}" already belongs to "${sameFileConflict.patientName}". Open that patient and click "Add New Visit" to keep records linked without duplicates.`
      );
      return;
    }
    const sameNameConflict = others.find(
      (r) =>
        (r.patientNameLower || r.patientName.trim().toLowerCase()) === nameLower &&
        (r.fileNumberLower || r.fileNumber.trim().toLowerCase()) !== fileLower
    );
    if (sameNameConflict) {
      setError(
        `Patient "${cleanName}" is already registered under file number "${sameNameConflict.fileNumber}". Use that same file number or click "Add New Visit" on their existing record.`
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          fileNumber: cleanFile,
          patientName: cleanName,
          testName: cleanTest,
          category,
          status,
          summary,
          metrics,
          testDate,
        },
        pendingPapers
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save lab result.');
      setSaving(false);
    }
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
                ? `Adding a follow-up visit to ${prefillPatient?.patientName} (${prefillPatient?.fileNumber}).`
                : 'Unique file numbers and names prevent duplicate patient files.'}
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
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto px-5 py-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="res-file" className="block text-xs font-semibold text-[#112426] mb-1.5">
                File number *
              </label>
              <input
                id="res-file"
                type="text"
                required
                readOnly={isNewVisit}
                maxLength={64}
                value={fileNumber}
                onChange={(e) => setFileNumber(e.target.value)}
                placeholder="e.g., LP-40291"
                className={`w-full min-h-[46px] px-3.5 rounded-xl border border-[#DDE5E5] font-mono text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C] ${
                  isNewVisit ? 'bg-[#F4F7F7] text-[#526669]' : ''
                }`}
              />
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

          <div>
            <label htmlFor="res-patient" className="block text-xs font-semibold text-[#112426] mb-1.5">
              Patient name *
            </label>
            <input
              id="res-patient"
              type="text"
              required
              readOnly={isNewVisit}
              maxLength={120}
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              placeholder="e.g., Nadia Haddad"
              className={`w-full min-h-[46px] px-3.5 rounded-xl border border-[#DDE5E5] text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C] ${
                isNewVisit ? 'bg-[#F4F7F7] text-[#526669]' : ''
              }`}
            />
          </div>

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

            {remainingPhotoSlots > 0 ? (
              <div className="space-y-2">
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handlePhotoFile(e)}
                  className="hidden"
                />
                <input
                  ref={libraryInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handlePhotoFile(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={processingPhoto || saving}
                  onClick={() => setShowScanner(true)}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <ScanText className="w-4 h-4" />
                  Scan result paper
                </button>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={processingPhoto || saving}
                    onClick={() => cameraInputRef.current?.click()}
                    className="min-h-[42px] px-3 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] disabled:opacity-50 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    Take photo
                  </button>
                  <button
                    type="button"
                    disabled={processingPhoto || saving}
                    onClick={() => libraryInputRef.current?.click()}
                    className="min-h-[42px] px-3 rounded-xl bg-[#F4F7F7] text-[#112426] text-xs font-semibold hover:bg-[#E7EDED] disabled:opacity-50 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4" />
                    Photo library
                  </button>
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
