import { useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Copy, Loader2, LogOut, RefreshCw, Share2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { LabGroup, MemberRole } from '../types';
import { formatVisitorPayload, copyToClipboard, shareText } from '../lib/utils';
import { regenerateJoinCode, leaveGroup } from '../services/labpassService';
import { extractFriendlyErrorMessage } from '../lib/firebase';
import { getTranslations, type AppLang } from '../lib/i18n';
import { Code128Barcode } from './Code128Barcode';

interface BarcodePassTabProps {
  user: User;
  group: LabGroup;
  role: MemberRole;
  lang?: AppLang;
  onLeftGroup: () => void;
}

export function BarcodePassTab({
  user,
  group,
  role,
  lang = 'en',
  onLeftGroup,
}: BarcodePassTabProps) {
  const isAdmin = role === 'admin';
  const effectiveLang: AppLang = isAdmin ? 'en' : lang;
  const t = getTranslations(effectiveLang);
  const isOwner = user.uid === group.ownerId;
  const qrPayload = formatVisitorPayload(group.joinCode);

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCopyCode = async () => {
    const ok = await copyToClipboard(group.joinCode);
    if (ok) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  const handleCopyPayload = async () => {
    const ok = await copyToClipboard(qrPayload);
    if (ok) {
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 1800);
    }
  };

  const handleShare = async () => {
    const text = t.isAr
      ? `انضم إلى ${group.name} عبر LabPass\nرمز انضمام الزائر: ${group.joinCode}\nرمز QR: ${qrPayload}`
      : `Join ${group.name} on LabPass\nVisitor Join Code: ${group.joinCode}\nQR Payload: ${qrPayload}`;
    const res = await shareText(`${group.name} — LabPass`, text);
    if (res === 'copied') {
      setFeedback(t.shareCopied);
      setTimeout(() => setFeedback(null), 2200);
    }
  };

  const handleRegenerate = async () => {
    setRegenerating(true);
    setError(null);
    setFeedback(null);
    try {
      await regenerateJoinCode(user, group);
      setConfirmRegen(false);
      setFeedback('New join code and barcode generated.');
      setTimeout(() => setFeedback(null), 2500);
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not regenerate join code.'));
    } finally {
      setRegenerating(false);
    }
  };

  const handleLeave = async () => {
    setLeaving(true);
    setError(null);
    try {
      await leaveGroup(user, group, role);
      onLeftGroup();
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, t.leaveFailed));
      setLeaving(false);
    }
  };

  const canLeave = !isOwner && !(isAdmin && group.adminCount <= 1);

  return (
    <div className="max-w-lg mx-auto space-y-5">
      <div className="bg-white border border-[#DDE5E5] rounded-3xl p-6 shadow-xs">
        <div className="text-center pb-5 border-b border-[#E9EFEF]">
          <p className="text-xs font-semibold text-[#0B6A6C]">
            {isAdmin ? 'Visitor Access Pass' : t.yourLabPass}
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#112426]">{group.name}</h2>
          {group.description ? (
            <p className="mt-1 text-xs text-[#526669] leading-relaxed">{group.description}</p>
          ) : !isAdmin ? (
            <p className="mt-1 text-xs text-[#526669] leading-relaxed">{t.sharePassHint}</p>
          ) : null}
        </div>

        {/* QR Code */}
        <div className="py-6 flex flex-col items-center">
          <div className="p-4 bg-white border border-[#E9EFEF] rounded-2xl">
            <QRCodeSVG
              value={qrPayload}
              size={200}
              level="M"
              fgColor="#112426"
              bgColor="#FFFFFF"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleCopyPayload()}
            className="mt-3 inline-flex items-center gap-1.5 text-xs text-[#526669] hover:text-[#0B6A6C] transition-colors cursor-pointer"
          >
            {copiedPayload ? <Check className="w-3.5 h-3.5 text-[#0D7A56]" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedPayload ? (
              <span>{t.payloadCopied}</span>
            ) : (
              <span dir="ltr" className="font-mono">{qrPayload}</span>
            )}
          </button>
        </div>

        {/* Code-128 Barcode */}
        <div className="py-4 border-t border-[#E9EFEF] text-center">
          <p className="text-[11px] font-medium text-[#6E8285] mb-2">{t.code128Label}</p>
          <div dir="ltr">
            <Code128Barcode value={group.joinCode} height={60} />
          </div>
        </div>

        {/* Join Code Highlight */}
        <div className="mt-3 p-3.5 bg-[#F4F7F7] rounded-2xl flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium text-[#6E8285]">{t.visitorJoinCodeLabel}</p>
            <p dir="ltr" className="font-mono text-xl font-bold tracking-wider text-[#112426] tabular-nums text-start">
              {group.joinCode}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="min-h-[44px] px-4 rounded-xl bg-white border border-[#DDE5E5] text-xs font-semibold text-[#112426] hover:border-[#0B6A6C] inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            {copiedCode ? <Check className="w-4 h-4 text-[#0D7A56]" /> : <Copy className="w-4 h-4" />}
            {copiedCode ? t.copied : t.copy}
          </button>
        </div>

        {/* Actions */}
        <div className={`mt-4 grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-2' : ''} gap-3`}>
          <button
            type="button"
            onClick={() => void handleShare()}
            className="min-h-[46px] px-4 rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            {t.sharePass}
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setConfirmRegen(true)}
              disabled={regenerating}
              className="min-h-[46px] px-4 rounded-xl bg-[#F4F7F7] text-[#112426] text-sm font-semibold hover:bg-[#E6ECEC] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${regenerating ? 'animate-spin' : ''}`} />
              Regenerate code
            </button>
          )}
        </div>

        {feedback && (
          <p className="mt-3 text-center text-xs font-medium text-[#0D7A56]">{feedback}</p>
        )}
        {error && (
          <p className="mt-3 text-center text-xs text-[#B91C1C]" role="alert">
            {error}
          </p>
        )}
      </div>

      {/* Confirm Regenerate (Admin only, locked to English LTR) */}
      {confirmRegen && isAdmin && (
        <div
          dir="ltr"
          lang="en"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#112426]/50 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => !regenerating && setConfirmRegen(false)}
        >
          <div
            className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl p-6 pb-safe border border-[#DDE5E5] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-[#112426]">Regenerate join code?</h3>
            <p className="mt-2 text-sm text-[#526669] leading-relaxed">
              A new visitor QR code and barcode will be created immediately. Existing members keep access, while the old code stops working for new joins.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                disabled={regenerating}
                onClick={() => setConfirmRegen(false)}
                className="flex-1 min-h-[46px] rounded-xl bg-[#F4F7F7] text-sm font-semibold text-[#112426] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={regenerating}
                onClick={() => void handleRegenerate()}
                className="flex-1 min-h-[46px] rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {regenerating && <Loader2 className="w-4 h-4 animate-spin" />}
                Regenerate
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Leave Group option (visitors & non-owner admins) */}
      {canLeave && (
        <div className="text-center pt-1">
          <button
            type="button"
            onClick={() => setConfirmLeave(true)}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl text-sm font-medium text-[#B91C1C] hover:bg-[#FDECEC] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 rtl:rotate-180" />
            {t.leaveGroup}
          </button>
        </div>
      )}

      {confirmLeave && (
        <div
          dir={t.isAr ? 'rtl' : 'ltr'}
          lang={effectiveLang}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#112426]/50 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => !leaving && setConfirmLeave(false)}
        >
          <div
            className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl p-6 pb-safe border border-[#DDE5E5] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-[#112426]">
              {isAdmin ? `Leave ${group.name}?` : t.leaveGroupTitle}
            </h3>
            <p className="mt-2 text-sm text-[#526669] leading-relaxed">
              {isAdmin
                ? 'You will need a current QR pass or join code to re-enter this lab group.'
                : t.leaveGroupDesc(group.name)}
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                disabled={leaving}
                onClick={() => setConfirmLeave(false)}
                className="flex-1 min-h-[46px] rounded-xl bg-[#F4F7F7] text-sm font-semibold text-[#112426] cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={leaving}
                onClick={() => void handleLeave()}
                className="flex-1 min-h-[46px] rounded-xl bg-[#B91C1C] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {leaving && <Loader2 className="w-4 h-4 animate-spin" />}
                {leaving ? t.leaving : isAdmin ? 'Leave group' : t.leaveConfirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
