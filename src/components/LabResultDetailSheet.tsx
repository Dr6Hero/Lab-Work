import { useEffect, useId, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Camera,
  ImageOff,
  ImagePlus,
  Loader2,
  Lock,
  MessageSquareText,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  ScanText,
  Send,
  Stethoscope,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  MAX_ATTACHMENTS,
  type DoctorNote,
  type LabAttachment,
  type LabResult,
  type MemberRole,
  type PatientComment,
  type PublicProfile,
} from '../types';
import {
  addAttachment,
  deleteAttachment,
  deleteLabResult,
  fetchAttachments,
  fetchPatientHistoryByFileNumber,
} from '../services/labpassService';
import {
  addDoctorNote,
  addPatientComment,
  deleteDoctorNote,
  deletePatientComment,
  subscribeAllPublicDoctors,
  subscribeDoctorNotes,
  subscribePatientComments,
} from '../services/collabService';
import { extractFriendlyErrorMessage } from '../lib/firebase';
import {
  compressImageToJpegBase64,
  formatTestDate,
  formatTimestampDate,
  getInitials,
  sortResultsNewestFirst,
  toImageDataUrl,
  type CompressedPhotoResult,
} from '../lib/utils';
import { getTranslations, type AppLang } from '../lib/i18n';
import { MetricFlagLabel, StatusInline } from './StatusIndicator';
import { PhotoViewerModal } from './PhotoViewerModal';
import { PaperScannerModal } from './PaperScannerModal';
import { MetricTrendChart } from './MetricTrendChart';
import { PrintableReportModal } from './PrintableReportModal';
import { PublicDoctorProfileModal } from './PublicDoctorProfileModal';

interface LabResultDetailSheetProps {
  user: User;
  groupId: string;
  groupName?: string;
  result: LabResult;
  isAdmin: boolean;
  role?: MemberRole;
  isExclusiveOwner?: boolean;
  userProfile?: PublicProfile | null;
  patientHistory?: LabResult[];
  lang?: AppLang;
  onClose: () => void;
  onEdit: (result: LabResult) => void;
  onDeleted: () => void;
  onAddVisit?: (fileNumber: string, patientName: string) => void;
  onSelectVisit?: (visit: LabResult) => void;
  onAttachmentCountChanged?: (resultId: string, newCount: number) => void;
}

export function LabResultDetailSheet({
  user,
  groupId,
  groupName = 'LabPass Lab',
  result,
  isAdmin,
  role = isAdmin ? 'admin' : 'visitor',
  isExclusiveOwner = false,
  userProfile = null,
  patientHistory,
  lang = 'en',
  onClose,
  onEdit,
  onDeleted,
  onAddVisit,
  onSelectVisit,
  onAttachmentCountChanged,
}: LabResultDetailSheetProps) {
  const isDoctor = role === 'doctor';
  const canAccessDoctorFeatures = isDoctor || isExclusiveOwner;
  const effectiveLang: AppLang = isAdmin || isDoctor || isExclusiveOwner ? 'en' : lang;
  const t = getTranslations(effectiveLang);
  const cameraInputId = useId();
  const libraryInputId = useId();

  const [attachments, setAttachments] = useState<LabAttachment[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(true);
  const [photoLoadError, setPhotoLoadError] = useState<string | null>(null);
  const [failedPhotoIds, setFailedPhotoIds] = useState<Record<string, boolean>>({});
  const [retryToken, setRetryToken] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [confirmDeleteResult, setConfirmDeleteResult] = useState(false);
  const [deletingResult, setDeletingResult] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [showPaperScanner, setShowPaperScanner] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoNote, setPhotoNote] = useState<string | null>(null);

  // Patient history (for visit timeline & metric trend chart)
  const [fetchedHistory, setFetchedHistory] = useState<LabResult[]>([]);
  useEffect(() => {
    if (patientHistory && patientHistory.length > 0) return;
    if (!result.fileNumber || !result.fileNumber.trim()) return;
    let active = true;
    void fetchPatientHistoryByFileNumber(groupId, result.fileNumber).then((list) => {
      if (active) setFetchedHistory(list);
    });
    return () => {
      active = false;
    };
  }, [groupId, result.fileNumber, patientHistory]);

  const visitsHistory = useMemo(() => {
    const source = patientHistory && patientHistory.length > 0 ? patientHistory : fetchedHistory;
    const merged = source.some((v) => v.id === result.id) ? source : [result, ...source];
    return sortResultsNewestFirst(merged);
  }, [patientHistory, fetchedHistory, result]);

  // Patient-visible doctor report comments
  const [patientComments, setPatientComments] = useState<PatientComment[]>([]);
  const [reportDraft, setReportDraft] = useState('');
  const [savingReport, setSavingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [profileToView, setProfileToView] = useState<PatientComment | null>(null);

  useEffect(() => {
    const unsub = subscribePatientComments(
      groupId,
      result.id,
      (list) => setPatientComments(list),
      () => setPatientComments([])
    );
    return unsub;
  }, [groupId, result.id]);

  // Strictly private doctor-to-doctor notes (NEVER fetched or rendered for visitors or co-admins)
  const [doctorNotes, setDoctorNotes] = useState<DoctorNote[]>([]);
  const [doctorDirectory, setDoctorDirectory] = useState<PublicProfile[]>([]);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  useEffect(() => {
    if (!canAccessDoctorFeatures) {
      setDoctorNotes([]);
      setDoctorDirectory([]);
      return;
    }
    const unsubNotes = subscribeDoctorNotes(
      groupId,
      result.id,
      (list) => setDoctorNotes(list),
      () => setDoctorNotes([])
    );
    const unsubDocs = subscribeAllPublicDoctors((list) => setDoctorDirectory(list));
    return () => {
      unsubNotes();
      unsubDocs();
    };
  }, [canAccessDoctorFeatures, groupId, result.id]);

  const mentionMatch = useMemo(() => {
    const m = noteDraft.match(/(?:^|\s)@([a-zA-Z0-9._-]{0,24})$/);
    if (!m) return null;
    return m[1].toLowerCase();
  }, [noteDraft]);

  const mentionSuggestions = useMemo(() => {
    if (mentionMatch === null) return [];
    return doctorDirectory
      .filter(
        (d) =>
          d.userId !== user.uid &&
          d.username &&
          (d.usernameLower.includes(mentionMatch) ||
            d.displayName.toLowerCase().includes(mentionMatch))
      )
      .slice(0, 5);
  }, [mentionMatch, doctorDirectory, user.uid]);

  const handleInsertMention = (username: string) => {
    setNoteDraft((prev) => prev.replace(/@[a-zA-Z0-9._-]{0,24}$/, `@${username} `));
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAccessDoctorFeatures || !reportDraft.trim()) return;
    setSavingReport(true);
    setReportError(null);
    try {
      await addPatientComment(
        user,
        groupId,
        result.id,
        userProfile,
        isExclusiveOwner ? 'owner' : 'doctor',
        reportDraft
      );
      setReportDraft('');
    } catch (err) {
      setReportError(extractFriendlyErrorMessage(err, 'Could not post doctor report note.'));
    } finally {
      setSavingReport(false);
    }
  };

  const handleSubmitDoctorNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAccessDoctorFeatures || !noteDraft.trim()) return;
    setSavingNote(true);
    setNoteError(null);
    try {
      await addDoctorNote(
        user,
        groupId,
        groupName,
        result.id,
        `${result.patientName} (${result.fileNumber})`,
        userProfile,
        noteDraft
      );
      setNoteDraft('');
    } catch (err) {
      setNoteError(extractFriendlyErrorMessage(err, 'Could not send private doctor note.'));
    } finally {
      setSavingNote(false);
    }
  };

  useEffect(() => {
    let active = true;
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (active && !settled) {
        settled = true;
        setLoadingPhotos(false);
        setPhotoLoadError(t.photoLoadError);
      }
    }, 15000);

    const load = async () => {
      setLoadingPhotos(true);
      setPhotoLoadError(null);
      setFailedPhotoIds({});
      try {
        const list = await fetchAttachments(groupId, result.id);
        if (active && !settled) {
          settled = true;
          setAttachments(list);
        }
      } catch (err) {
        if (active && !settled) {
          settled = true;
          setPhotoLoadError(
            effectiveLang === 'ar'
              ? t.photoLoadError
              : extractFriendlyErrorMessage(err, t.photoLoadError)
          );
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (active) setLoadingPhotos(false);
      }
    };
    void load();
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, result.id, retryToken]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;

    if (attachments.length >= MAX_ATTACHMENTS) {
      inputEl.value = '';
      setError(`Maximum of ${MAX_ATTACHMENTS} photos per lab result.`);
      return;
    }

    setUploading(true);
    setError(null);
    setPhotoNote('Compressing photo...');
    try {
      const compressed = await compressImageToJpegBase64(file);
      const kb = Math.max(1, Math.round(compressed.approxBytes / 1024));
      setPhotoNote(`Uploading (${kb} KB JPEG)...`);
      const saved = await addAttachment(user, groupId, result.id, attachments.length, {
        fileName: compressed.fileName,
        base64Data: compressed.base64Data,
      });
      const next = [...attachments, saved];
      setAttachments(next);
      onAttachmentCountChanged?.(result.id, next.length);
      setPhotoNote(null);
    } catch (err) {
      setPhotoNote(null);
      setError(extractFriendlyErrorMessage(err, 'Failed to attach photo.'));
    } finally {
      inputEl.value = '';
      setUploading(false);
    }
  };

  const handleScannedPaper = async (compressed: CompressedPhotoResult) => {
    if (attachments.length >= MAX_ATTACHMENTS) {
      throw new Error(`Maximum of ${MAX_ATTACHMENTS} photos per lab result.`);
    }
    setUploading(true);
    setError(null);
    const kb = Math.max(1, Math.round(compressed.approxBytes / 1024));
    setPhotoNote(`Saving scanned paper (${kb} KB)...`);
    try {
      const saved = await addAttachment(user, groupId, result.id, attachments.length, {
        fileName: compressed.fileName,
        base64Data: compressed.base64Data,
      });
      const next = [...attachments, saved];
      setAttachments(next);
      onAttachmentCountChanged?.(result.id, next.length);
      setPhotoNote(null);
      setShowPaperScanner(false);
    } catch (err) {
      setPhotoNote(null);
      const msg = extractFriendlyErrorMessage(err, 'Failed to save scanned paper.');
      setError(msg);
      throw new Error(msg);
    } finally {
      setUploading(false);
    }
  };

  const handleDeletePhoto = async (attId: string) => {
    setDeletingPhotoId(attId);
    setError(null);
    try {
      await deleteAttachment(groupId, result.id, attId);
      const next = attachments.filter((a) => a.id !== attId);
      setAttachments(next);
      onAttachmentCountChanged?.(result.id, next.length);
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not remove photo.'));
    } finally {
      setDeletingPhotoId(null);
    }
  };

  const handleDeleteResult = async () => {
    setDeletingResult(true);
    setError(null);
    try {
      await deleteLabResult(groupId, result.id);
      onDeleted();
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not delete lab result.'));
      setDeletingResult(false);
    }
  };

  const canAddMore = isAdmin && attachments.length < MAX_ATTACHMENTS;

  return (
    <>
      <div
        dir={t.isAr ? 'rtl' : 'ltr'}
        lang={effectiveLang}
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#112426]/50 backdrop-blur-sm p-0 sm:p-4"
        onClick={onClose}
      >
        <div
          className="w-full sm:max-w-2xl max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-[#DDE5E5] shadow-xl flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="w-10 h-1 bg-[#DDE5E5] rounded-full mx-auto mt-3 sm:hidden shrink-0" />

          {/* Header */}
          <div className="px-5 py-4 border-b border-[#E9EFEF] flex items-start justify-between gap-4 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-[#526669] flex-wrap">
                {result.fileNumber && (
                  <>
                    <span dir="ltr" className="font-mono tabular-nums font-semibold text-[#112426]">
                      {result.fileNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>{result.category}</span>
                <span aria-hidden="true">·</span>
                <span dir="ltr">{formatTestDate(result.testDate)}</span>
                {result.patientType === 'OUTPATIENT' && (
                  <span className="px-1.5 py-0.5 rounded bg-[#FEF5E7] text-[#B45309] text-[10px] font-bold">
                    O.P · Outpatient
                  </span>
                )}
              </div>
              <h2 className="mt-1 text-lg sm:text-xl font-bold text-[#112426] truncate">
                {result.patientName || result.fileNumber || '—'}
              </h2>
              <div className="mt-1 flex items-center gap-2.5 flex-wrap">
                <span className="text-sm text-[#526669]">{result.testName}</span>
                <span aria-hidden="true" className="text-[#C5D1D1]">·</span>
                <StatusInline status={result.status} lang={effectiveLang} />
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowPrintModal(true)}
                aria-label={t.printReport}
                className="min-h-[38px] px-3 rounded-lg bg-[#F4F7F7] text-[#112426] hover:bg-[#E7EDED] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.printReport}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={t.close}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#526669] hover:bg-[#F4F7F7] cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Scrollable Details */}
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
            {result.summary && (
              <section>
                <h3 className="text-xs font-semibold text-[#6E8285] mb-1.5">{t.summaryHeading}</h3>
                <p className="text-sm text-[#112426] leading-relaxed whitespace-pre-line">
                  {result.summary}
                </p>
              </section>
            )}

            {/* Metrics Table */}
            {result.metrics && result.metrics.length > 0 && (
              <section>
                <h3 className="text-xs font-semibold text-[#6E8285] mb-2">
                  {t.measuredValuesHeading}
                </h3>
                <div className="border border-[#E4EBEB] rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-start border-collapse">
                      <thead>
                        <tr className="bg-[#F8FAFA] border-b border-[#E4EBEB] text-[11px] font-semibold text-[#6E8285]">
                          <th className="py-2.5 px-3.5 text-start">{t.metricCol}</th>
                          <th className="py-2.5 px-3 text-end">{t.valueCol}</th>
                          <th className="py-2.5 px-3 text-start">{t.referenceCol}</th>
                          <th className="py-2.5 px-3.5 text-end">{t.flagCol}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EEF3F3] text-xs">
                        {result.metrics.map((m, idx) => (
                          <tr key={idx}>
                            <td className="py-3 px-3.5 font-medium text-[#112426]">
                              {m.name || '—'}
                            </td>
                            <td dir="ltr" className="py-3 px-3 text-end font-mono tabular-nums text-[#112426] whitespace-nowrap">
                              {m.value || '—'}
                              {m.unit ? ` ${m.unit}` : ''}
                            </td>
                            <td dir="ltr" className="py-3 px-3 text-start font-mono tabular-nums text-[#6E8285] whitespace-nowrap">
                              {m.referenceRange || '—'}
                            </td>
                            <td className="py-3 px-3.5 text-end">
                              <MetricFlagLabel flag={m.flag} lang={effectiveLang} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {/* Lab Report Photos */}
            <section>
              <div className="flex items-center justify-between gap-3 mb-2.5">
                <h3 className="text-xs font-semibold text-[#6E8285]">
                  {t.reportPhotosHeading}{' '}
                  <span dir="ltr" className="font-mono tabular-nums">
                    ({attachments.length}/{MAX_ATTACHMENTS})
                  </span>
                </h3>
                {photoNote && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#0B6A6C]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {photoNote}
                  </span>
                )}
              </div>

              {loadingPhotos ? (
                <div className="p-6 rounded-2xl bg-[#F8FAFA] border border-[#E4EBEB] flex items-center justify-center gap-2 text-xs text-[#526669]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0B6A6C]" />
                  {t.loadingAttachments}
                </div>
              ) : photoLoadError ? (
                <div
                  role="alert"
                  className="p-4 rounded-2xl bg-[#FDECEC] border border-[#F5C6C6] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 text-xs text-[#B91C1C]">
                    <ImageOff className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{photoLoadError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRetryToken((n) => n + 1)}
                    className="min-h-[40px] px-4 rounded-xl bg-white border border-[#F5C6C6] text-xs font-semibold text-[#B91C1C] hover:bg-[#FFF5F5] inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {t.retry}
                  </button>
                </div>
              ) : attachments.length > 0 ? (
                <div className="grid grid-cols-3 gap-3">
                  {attachments.map((att, idx) => {
                    const imgSrc = toImageDataUrl(att.base64Data, att.mimeType);
                    const hasFailed = !imgSrc || Boolean(failedPhotoIds[att.id]);
                    return (
                      <div key={att.id} className="relative group">
                        <button
                          type="button"
                          onClick={() => setViewerIndex(idx)}
                          className="relative w-full aspect-square rounded-2xl overflow-hidden border border-[#DDE5E5] bg-[#F4F7F7] block cursor-pointer"
                        >
                          {hasFailed ? (
                            <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-2 text-center text-[#6E8285]">
                              <ImageOff className="w-5 h-5" />
                              <span className="text-[10px] leading-tight font-medium">
                                {t.photoRenderError}
                              </span>
                            </div>
                          ) : (
                            <>
                              <img
                                src={imgSrc}
                                alt={att.fileName}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedPhotoIds((prev) => ({
                                    ...prev,
                                    [att.id]: true,
                                  }))
                                }
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute bottom-1.5 end-1.5 w-7 h-7 rounded-lg bg-black/55 text-white flex items-center justify-center">
                                <ZoomIn className="w-3.5 h-3.5" />
                              </span>
                            </>
                          )}
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            disabled={deletingPhotoId === att.id}
                            onClick={() => void handleDeletePhoto(att.id)}
                            aria-label={`Delete ${att.fileName}`}
                            className="absolute top-1.5 right-1.5 min-h-[32px] min-w-[32px] rounded-lg bg-black/65 text-white flex items-center justify-center hover:bg-[#B91C1C] transition-colors cursor-pointer"
                          >
                            {deletingPhotoId === att.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[#6E8285] py-3">
                  {t.noPhotosYet}
                </p>
              )}

              {error && isAdmin && (
                <p className="mt-3 text-xs text-[#B91C1C] bg-[#FDECEC] p-3 rounded-xl" role="alert">
                  {error}
                </p>
              )}

              {canAddMore && (
                <div className="mt-3 space-y-2.5">
                  <input
                    id={cameraInputId}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={uploading}
                    onChange={(e) => void handleFileSelected(e)}
                    className="sr-only"
                  />
                  <input
                    id={libraryInputId}
                    type="file"
                    accept="image/*"
                    disabled={uploading}
                    onChange={(e) => void handleFileSelected(e)}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => {
                      setError(null);
                      setShowPaperScanner(true);
                    }}
                    className="w-full min-h-[46px] px-4 rounded-xl bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <ScanText className="w-4 h-4" />
                    Scan result paper
                  </button>
                  <div className="grid grid-cols-2 gap-3">
                    <label
                      htmlFor={cameraInputId}
                      className={`min-h-[44px] px-3 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] inline-flex items-center justify-center gap-2 transition-colors ${
                        uploading ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
                      }`}
                    >
                      <Camera className="w-4 h-4" />
                      Take photo
                    </label>
                    <label
                      htmlFor={libraryInputId}
                      className={`min-h-[44px] px-3 rounded-xl bg-[#F4F7F7] text-[#112426] text-xs font-semibold hover:bg-[#E7EDED] inline-flex items-center justify-center gap-2 transition-colors ${
                        uploading ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
                      }`}
                    >
                      <ImagePlus className="w-4 h-4" />
                      Photo library
                    </label>
                  </div>
                </div>
              )}
            </section>

            {/* Visit History & Trend Chart (when returning patient has 2+ visits) */}
            {visitsHistory.length >= 2 && (
              <section className="space-y-3 pt-2 border-t border-[#E9EFEF]">
                <MetricTrendChart visits={visitsHistory} lang={effectiveLang} />
                <div>
                  <h3 className="text-xs font-semibold text-[#6E8285] mb-2">
                    {t.visitHistory}
                  </h3>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {visitsHistory.map((v, idx) => {
                      const isCurrent = v.id === result.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => onSelectVisit?.(v)}
                          className={`px-3 py-2 rounded-xl border text-start shrink-0 transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-[#E8F3F3] border-[#0B6A6C]/45 text-[#0B6A6C]'
                              : 'bg-white border-[#DDE5E5] text-[#112426] hover:bg-[#F8FAFA]'
                          }`}
                        >
                          <p dir="ltr" className="font-mono text-[11px] font-bold">
                            {formatTestDate(v.testDate)}
                            {idx === 0 ? ' · Latest' : ''}
                          </p>
                          <p className="text-[11px] text-[#526669] truncate max-w-[140px]">
                            {v.testName}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}

            {/* Patient-Visible Doctor Report & Notes */}
            <section className="pt-4 border-t border-[#E9EFEF] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[#0B6A6C] flex items-center gap-1.5">
                  <Stethoscope className="w-3.5 h-3.5" />
                  {t.doctorReportHeading}
                </h3>
                <span className="text-[10px] font-medium text-[#6E8285]">
                  {effectiveLang === 'ar' ? 'مرئي للمريض' : 'Visible to patient'}
                </span>
              </div>

              {patientComments.length === 0 ? (
                <p className="text-xs text-[#6E8285] bg-[#F8FAFA] border border-[#E9EFEF] rounded-xl px-4 py-3">
                  {t.noDoctorNotesYet}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {patientComments.map((c) => {
                    const avatarSrc = c.authorPhotoBase64
                      ? toImageDataUrl(c.authorPhotoBase64, 'image/jpeg')
                      : '';
                    return (
                      <div
                        key={c.id}
                        className="p-3.5 rounded-2xl bg-[#F8FAFA] border border-[#E4EBEB] space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setProfileToView(c)}
                            className="flex items-center gap-2.5 text-start group cursor-pointer"
                            title={t.viewDoctorProfile}
                          >
                            {avatarSrc ? (
                              <img
                                src={avatarSrc}
                                alt={c.authorName}
                                className="w-9 h-9 rounded-full object-cover border border-[#0B6A6C]/25 shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-full bg-[#E8F3F3] text-[#0B6A6C] text-xs font-bold flex items-center justify-center shrink-0">
                                {getInitials(c.authorName)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#0B6A6C] group-hover:underline truncate">
                                {c.authorName}
                              </p>
                              <p className="text-[11px] text-[#6E8285] truncate">
                                {c.authorSpecialty || c.authorJobTitle || t.viewDoctorProfile}
                              </p>
                            </div>
                          </button>

                          {(isExclusiveOwner || c.authorUid === user.uid) && (
                            <button
                              type="button"
                              onClick={() => void deletePatientComment(groupId, result.id, c.id)}
                              aria-label="Delete report comment"
                              className="p-1.5 rounded-lg text-[#6E8285] hover:text-[#B91C1C] hover:bg-[#FDECEC] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <p className="text-sm text-[#112426] leading-relaxed whitespace-pre-line">
                          {c.body}
                        </p>
                        <p dir="ltr" className="text-[10px] font-mono text-[#6E8285]">
                          {formatTimestampDate(c.createdAt)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              {canAccessDoctorFeatures && (
                <form onSubmit={(e) => void handleSubmitReport(e)} className="space-y-2 pt-1">
                  <textarea
                    rows={2}
                    maxLength={1500}
                    value={reportDraft}
                    onChange={(e) => setReportDraft(e.target.value)}
                    placeholder="Write a medical report or explanation visible to the patient..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#DDE5E5] bg-white text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C] resize-none"
                  />
                  {reportError && (
                    <p className="text-xs text-[#B91C1C]" role="alert">{reportError}</p>
                  )}
                  <button
                    type="submit"
                    disabled={savingReport || !reportDraft.trim()}
                    className="min-h-[40px] px-4 rounded-xl bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] disabled:opacity-55 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {savingReport ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Post Patient Report
                  </button>
                </form>
              )}
            </section>

            {/* STRICTLY PRIVATE Doctor-to-Doctor Discussion (hidden from patients AND co-admins) */}
            {canAccessDoctorFeatures && (
              <section className="pt-4 border-t border-[#E9EFEF] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-[#112426] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#B45309]" />
                    <MessageSquareText className="w-3.5 h-3.5 text-[#0B6A6C]" />
                    Private Doctor Discussion
                  </h3>
                  <span className="px-2 py-0.5 rounded bg-[#FEF5E7] text-[#B45309] text-[10px] font-bold">
                    DOCTORS ONLY
                  </span>
                </div>
                <p className="text-[11px] text-[#6E8285]">
                  Hidden from patients and co-admins. Type <span className="font-mono font-semibold">@username</span> to tag and notify another doctor.
                </p>

                {doctorNotes.length === 0 ? (
                  <p className="text-xs text-[#6E8285] bg-[#F8FAFA] border border-[#E9EFEF] rounded-xl px-4 py-3">
                    No internal doctor notes yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {doctorNotes.map((n) => (
                      <div key={n.id} className="p-3 rounded-xl bg-[#FEFBF3] border border-[#F2D3A0]/70 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[#112426]">
                            {n.authorName}
                            {n.authorUsername && (
                              <span className="ml-1 font-mono text-[11px] font-medium text-[#0B6A6C]">
                                @{n.authorUsername}
                              </span>
                            )}
                          </p>
                          {(isExclusiveOwner || n.authorUid === user.uid) && (
                            <button
                              type="button"
                              onClick={() => void deleteDoctorNote(groupId, result.id, n.id)}
                              aria-label="Delete doctor note"
                              className="p-1 rounded text-[#6E8285] hover:text-[#B91C1C] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-[#112426] leading-relaxed whitespace-pre-line">
                          {n.body}
                        </p>
                        <p className="text-[10px] font-mono text-[#6E8285]">
                          {formatTimestampDate(n.createdAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={(e) => void handleSubmitDoctorNote(e)} className="relative space-y-2">
                  {mentionSuggestions.length > 0 && (
                    <div className="bg-white border border-[#DDE5E5] rounded-xl shadow-md divide-y divide-[#EEF3F3] overflow-hidden">
                      {mentionSuggestions.map((docProf) => (
                        <button
                          key={docProf.userId}
                          type="button"
                          onClick={() => handleInsertMention(docProf.username)}
                          className="w-full px-3 py-2 flex items-center justify-between text-start hover:bg-[#E8F3F3] text-xs cursor-pointer"
                        >
                          <span className="font-semibold text-[#112426]">{docProf.displayName}</span>
                          <span className="font-mono text-[#0B6A6C]">@{docProf.username}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <textarea
                    rows={2}
                    maxLength={1500}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Private note between doctors (use @username to tag)..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#F2D3A0] bg-white text-xs text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#B45309]/20 focus:border-[#B45309] resize-none"
                  />
                  {noteError && (
                    <p className="text-xs text-[#B91C1C]" role="alert">{noteError}</p>
                  )}
                  <button
                    type="submit"
                    disabled={savingNote || !noteDraft.trim()}
                    className="min-h-[38px] px-4 rounded-xl bg-[#112426] text-white text-xs font-semibold hover:bg-[#1e3538] disabled:opacity-55 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {savingNote ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Send Private Note
                  </button>
                </form>
              </section>
            )}

            {/* Record Attribution */}
            <section className="pt-4 border-t border-[#E9EFEF] text-xs text-[#6E8285] flex items-center justify-between gap-3 flex-wrap">
              <span>{t.uploadedBy(result.uploadedByName || (t.isAr ? 'مشرف المختبر' : 'Lab Admin'))}</span>
              <span dir="ltr" className="font-mono tabular-nums">
                {formatTimestampDate(result.updatedAt || result.createdAt)}
              </span>
            </section>

            {error && (
              <p className="text-xs text-[#B91C1C]" role="alert">
                {error}
              </p>
            )}
          </div>

          {/* Admin Actions Footer */}
          {isAdmin && (
            <div className="px-5 py-3.5 pb-safe border-t border-[#E9EFEF] bg-white flex items-center justify-between gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDeleteResult(true)}
                className="min-h-[42px] px-3.5 rounded-xl text-xs font-semibold text-[#B91C1C] hover:bg-[#FDECEC] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Delete
              </button>
              <div className="flex items-center gap-2">
                {onAddVisit && (
                  <button
                    type="button"
                    onClick={() => onAddVisit(result.fileNumber, result.patientName)}
                    className="min-h-[42px] px-3.5 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Add New Visit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onEdit(result)}
                  className="min-h-[42px] px-4 rounded-xl bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                  Edit result
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Confirm delete result (Admin only, locked to English LTR) */}
      {confirmDeleteResult && isAdmin && (
        <div
          dir="ltr"
          lang="en"
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#112426]/60 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => !deletingResult && setConfirmDeleteResult(false)}
        >
          <div
            className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl p-6 pb-safe border border-[#DDE5E5] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-[#112426]">Delete lab result?</h3>
            <p className="mt-2 text-sm text-[#526669]">
              This permanently removes <strong>{result.patientName}</strong> ({result.fileNumber}) and any attached photos.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                disabled={deletingResult}
                onClick={() => setConfirmDeleteResult(false)}
                className="flex-1 min-h-[46px] rounded-xl bg-[#F4F7F7] text-sm font-semibold text-[#112426] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingResult}
                onClick={() => void handleDeleteResult()}
                className="flex-1 min-h-[46px] rounded-xl bg-[#B91C1C] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {deletingResult && <Loader2 className="w-4 h-4 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-screen Pinch-to-Zoom Photo Viewer */}
      {viewerIndex !== null && attachments.length > 0 && (
        <PhotoViewerModal
          attachments={attachments}
          initialIndex={viewerIndex}
          lang={effectiveLang}
          onClose={() => setViewerIndex(null)}
        />
      )}

      {/* Test Result Paper Scanner (Admin only, locked to English LTR) */}
      {showPaperScanner && isAdmin && (
        <PaperScannerModal
          fileNamePrefix={result.fileNumber || 'lab-paper'}
          onClose={() => setShowPaperScanner(false)}
          onScanComplete={handleScannedPaper}
        />
      )}

      {/* Printable Report / PDF Modal */}
      {showPrintModal && (
        <PrintableReportModal
          groupName={groupName}
          patientName={result.patientName}
          fileNumber={result.fileNumber}
          visits={visitsHistory}
          comments={patientComments}
          attachments={attachments}
          lang={effectiveLang}
          onClose={() => setShowPrintModal(false)}
        />
      )}

      {/* Public Doctor Profile Modal (STRICTLY NO EMAIL) */}
      {profileToView && (
        <PublicDoctorProfileModal
          userId={profileToView.authorUid}
          fallbackName={profileToView.authorName}
          fallbackUsername={profileToView.authorUsername}
          fallbackJobTitle={profileToView.authorJobTitle}
          fallbackSpecialty={profileToView.authorSpecialty}
          fallbackPhotoBase64={profileToView.authorPhotoBase64}
          lang={effectiveLang}
          onClose={() => setProfileToView(null)}
        />
      )}
    </>
  );
}
