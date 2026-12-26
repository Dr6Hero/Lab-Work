import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Camera,
  ImageOff,
  ImagePlus,
  Loader2,
  Pencil,
  RotateCcw,
  ScanText,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  MAX_ATTACHMENTS,
  type LabAttachment,
  type LabResult,
} from '../types';
import {
  addAttachment,
  deleteAttachment,
  deleteLabResult,
  fetchAttachments,
} from '../services/labpassService';
import { extractFriendlyErrorMessage } from '../lib/firebase';
import {
  compressImageToJpegBase64,
  formatTestDate,
  formatTimestampDate,
  toImageDataUrl,
  type CompressedPhotoResult,
} from '../lib/utils';
import { getTranslations, type AppLang } from '../lib/i18n';
import { MetricFlagLabel, StatusInline } from './StatusIndicator';
import { PhotoViewerModal } from './PhotoViewerModal';
import { PaperScannerModal } from './PaperScannerModal';

interface LabResultDetailSheetProps {
  user: User;
  groupId: string;
  result: LabResult;
  isAdmin: boolean;
  lang?: AppLang;
  onClose: () => void;
  onEdit: (result: LabResult) => void;
  onDeleted: () => void;
  onAttachmentCountChanged?: (resultId: string, newCount: number) => void;
}

export function LabResultDetailSheet({
  user,
  groupId,
  result,
  isAdmin,
  lang = 'en',
  onClose,
  onEdit,
  onDeleted,
  onAttachmentCountChanged,
}: LabResultDetailSheetProps) {
  const effectiveLang: AppLang = isAdmin ? 'en' : lang;
  const t = getTranslations(effectiveLang);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const libraryInputRef = useRef<HTMLInputElement | null>(null);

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
  const [error, setError] = useState<string | null>(null);
  const [photoNote, setPhotoNote] = useState<string | null>(null);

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
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (attachments.length >= MAX_ATTACHMENTS) {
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
                <span dir="ltr" className="font-mono tabular-nums font-semibold text-[#112426]">
                  {result.fileNumber}
                </span>
                <span aria-hidden="true">·</span>
                <span>{result.category}</span>
                <span aria-hidden="true">·</span>
                <span dir="ltr">{formatTestDate(result.testDate)}</span>
              </div>
              <h2 className="mt-1 text-lg sm:text-xl font-bold text-[#112426] truncate">
                {result.patientName}
              </h2>
              <div className="mt-1 flex items-center gap-2.5 flex-wrap">
                <span className="text-sm text-[#526669]">{result.testName}</span>
                <span aria-hidden="true" className="text-[#C5D1D1]">·</span>
                <StatusInline status={result.status} lang={effectiveLang} />
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#526669] hover:bg-[#F4F7F7] cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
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

              {canAddMore && (
                <div className="mt-3 space-y-2.5">
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => void handleFileSelected(e)}
                    className="hidden"
                  />
                  <input
                    ref={libraryInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleFileSelected(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => setShowPaperScanner(true)}
                    className="w-full min-h-[46px] px-4 rounded-xl bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <ScanText className="w-4 h-4" />
                    Scan result paper
                  </button>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => cameraInputRef.current?.click()}
                      className="min-h-[44px] px-3 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      Take photo
                    </button>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => libraryInputRef.current?.click()}
                      className="min-h-[44px] px-3 rounded-xl bg-[#F4F7F7] text-[#112426] text-xs font-semibold hover:bg-[#E7EDED] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <ImagePlus className="w-4 h-4" />
                      Photo library
                    </button>
                  </div>
                </div>
              )}
            </section>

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
            <div className="px-5 py-3.5 pb-safe border-t border-[#E9EFEF] bg-white flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDeleteResult(true)}
                className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-[#B91C1C] hover:bg-[#FDECEC] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Delete
              </button>
              <button
                type="button"
                onClick={() => onEdit(result)}
                className="min-h-[44px] px-5 rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
                Edit result
              </button>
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
    </>
  );
}
