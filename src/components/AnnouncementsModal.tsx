import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Loader2,
  Megaphone,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_BODY_MIN,
  ANNOUNCEMENT_TITLE_MAX,
  ANNOUNCEMENT_TITLE_MIN,
  type Announcement,
  type AnnouncementAudience,
  type AnnouncementPriority,
  type Membership,
} from '../types';
import {
  createAnnouncement,
  deleteAnnouncement,
} from '../services/labpassService';
import { extractFriendlyErrorMessage } from '../lib/firebase';
import { formatTimestampDate, isVerifiedOwner } from '../lib/utils';
import { getTranslations, translatePriority, type AppLang } from '../lib/i18n';

interface AnnouncementsModalProps {
  user: User;
  announcements: Announcement[];
  loading: boolean;
  error: string | null;
  lang?: AppLang;
  activeGroupId?: string;
  activeGroupName?: string;
  availableGroups?: Membership[];
  onClose: () => void;
}

const PRIORITY_META: Record<
  AnnouncementPriority,
  {
    label: string;
    textClass: string;
    surfaceClass: string;
    Icon: typeof Bell;
  }
> = {
  NORMAL: {
    label: 'Normal',
    textClass: 'text-[#0B6A6C]',
    surfaceClass: 'bg-[#E8F3F3]',
    Icon: Bell,
  },
  IMPORTANT: {
    label: 'Important',
    textClass: 'text-[#B45309]',
    surfaceClass: 'bg-[#FEF5E7]',
    Icon: AlertTriangle,
  },
  URGENT: {
    label: 'Urgent',
    textClass: 'text-[#B91C1C]',
    surfaceClass: 'bg-[#FDECEC]',
    Icon: AlertCircle,
  },
};

const PRIORITIES: AnnouncementPriority[] = ['NORMAL', 'IMPORTANT', 'URGENT'];

const AUDIENCES: { value: AnnouncementAudience; label: string }[] = [
  { value: 'ALL', label: 'Everyone' },
  { value: 'PATIENTS', label: 'Patients' },
  { value: 'ADMINS', label: 'Admins' },
  { value: 'DOCTORS', label: 'Doctors' },
];

export function AnnouncementsModal({
  user,
  announcements,
  loading,
  error,
  lang = 'en',
  activeGroupId,
  activeGroupName,
  availableGroups = [],
  onClose,
}: AnnouncementsModalProps) {
  const isOwner = isVerifiedOwner(user);
  // Owner announcement composer and feed stay locked to English LTR
  const effectiveLang: AppLang = isOwner ? 'en' : lang;
  const t = getTranslations(effectiveLang);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<AnnouncementPriority>('NORMAL');
  const [audience, setAudience] = useState<AnnouncementAudience>('ALL');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>(
    activeGroupId ? [activeGroupId] : availableGroups.map((g) => g.groupId)
  );
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const allSelected =
    availableGroups.length > 0 && selectedGroupIds.length === availableGroups.length;

  const toggleGroupSelection = (gid: string) => {
    setSelectedGroupIds((prev) =>
      prev.includes(gid) ? prev.filter((id) => id !== gid) : [...prev, gid]
    );
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;

    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (cleanTitle.length < ANNOUNCEMENT_TITLE_MIN) {
      setFormError(`Title must be at least ${ANNOUNCEMENT_TITLE_MIN} characters.`);
      return;
    }
    if (cleanBody.length < ANNOUNCEMENT_BODY_MIN) {
      setFormError(`Message must be at least ${ANNOUNCEMENT_BODY_MIN} characters.`);
      return;
    }
    const targetGroupIds = activeGroupId
      ? [activeGroupId]
      : allSelected
      ? []
      : selectedGroupIds;
    if (!activeGroupId && availableGroups.length > 0 && selectedGroupIds.length === 0) {
      setFormError('Select at least one lab group (or Select All).');
      return;
    }

    setSending(true);
    setFormError(null);
    setSentNotice(null);
    try {
      await createAnnouncement(user, {
        title: cleanTitle,
        body: cleanBody,
        priority,
        targetAudience: audience,
        targetGroupIds: targetGroupIds.length > 0 ? targetGroupIds : undefined,
      });
      setTitle('');
      setBody('');
      setPriority('NORMAL');
      setSentNotice(
        audience === 'ALL'
          ? 'Notification sent.'
          : `Notification sent to ${audience.toLowerCase()}.`
      );
      setTimeout(() => setSentNotice(null), 2600);
    } catch (err) {
      setFormError(extractFriendlyErrorMessage(err, 'Could not send announcement.'));
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!isOwner) return;
    setDeletingId(id);
    setDeleteError(null);
    try {
      await deleteAnnouncement(user, id);
      setConfirmDeleteId(null);
    } catch (err) {
      setDeleteError(extractFriendlyErrorMessage(err, 'Could not delete announcement.'));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      dir={t.isAr ? 'rtl' : 'ltr'}
      lang={effectiveLang}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#112426]/50 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl max-h-[90dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-[#DDE5E5] shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={t.announcementsTitle}
      >
        <div className="w-10 h-1 bg-[#DDE5E5] rounded-full mx-auto mt-3 sm:hidden shrink-0" />

        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E9EFEF] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#E8F3F3] text-[#0B6A6C] flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#112426] truncate">
                {t.announcementsTitle}
              </h2>
              <p className="text-xs text-[#526669]">
                {isOwner
                  ? 'Broadcast updates for all LabPass users'
                  : t.announcementsSubtitleVisitor}
              </p>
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

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 pb-safe space-y-6">
          {/* Owner-Only Composer (strictly English LTR) */}
          {isOwner && (
            <section dir="ltr" lang="en" className="p-4 rounded-2xl bg-[#F8FAFA] border border-[#DDE5E5]">
              <h3 className="text-sm font-semibold text-[#112426] mb-3">
                {activeGroupName
                  ? `Send Notification in ${activeGroupName}`
                  : 'Send Targeted Notification'}
              </h3>

              <form onSubmit={(e) => void handleSend(e)} className="space-y-3">
                <div>
                  <span className="block text-[11px] font-semibold text-[#526669] mb-1.5">
                    Target Audience
                  </span>
                  <div className="grid grid-cols-4 gap-1 p-1 bg-white border border-[#DDE5E5] rounded-xl">
                    {AUDIENCES.map((a) => (
                      <button
                        key={a.value}
                        type="button"
                        onClick={() => setAudience(a.value)}
                        className={`min-h-[36px] px-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                          audience === a.value
                            ? 'bg-[#0B6A6C] text-white'
                            : 'text-[#526669] hover:text-[#112426]'
                        }`}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>

                {!activeGroupId && availableGroups.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-semibold text-[#526669]">
                        Target Groups ({selectedGroupIds.length}/{availableGroups.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedGroupIds(
                            allSelected ? [] : availableGroups.map((g) => g.groupId)
                          )
                        }
                        className="text-[11px] font-semibold text-[#0B6A6C] hover:underline cursor-pointer"
                      >
                        {allSelected ? 'Clear all' : 'Select all'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 bg-white border border-[#DDE5E5] rounded-xl">
                      {availableGroups.map((g) => {
                        const checked = selectedGroupIds.includes(g.groupId);
                        return (
                          <button
                            key={g.groupId}
                            type="button"
                            onClick={() => toggleGroupSelection(g.groupId)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                              checked
                                ? 'bg-[#E8F3F3] border-[#0B6A6C]/40 text-[#0B6A6C]'
                                : 'bg-[#F8FAFA] border-[#DDE5E5] text-[#526669]'
                            }`}
                          >
                            {g.groupName}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <span className="block text-[11px] font-semibold text-[#526669] mb-1.5">
                    Priority
                  </span>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-white border border-[#DDE5E5] rounded-xl">
                    {PRIORITIES.map((p) => {
                      const meta = PRIORITY_META[p];
                      const active = priority === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setPriority(p)}
                          className={`min-h-[38px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? `${meta.surfaceClass} ${meta.textClass}`
                              : 'text-[#526669] hover:text-[#112426]'
                          }`}
                        >
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="ann-title"
                      className="text-[11px] font-semibold text-[#526669]"
                    >
                      Title
                    </label>
                    <span className="font-mono text-[10px] text-[#6E8285] tabular-nums">
                      {title.length}/{ANNOUNCEMENT_TITLE_MAX}
                    </span>
                  </div>
                  <input
                    id="ann-title"
                    type="text"
                    required
                    minLength={ANNOUNCEMENT_TITLE_MIN}
                    maxLength={ANNOUNCEMENT_TITLE_MAX}
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="e.g., Holiday lab schedule update"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DDE5E5] bg-white text-sm text-[#112426] placeholder:text-[#8E9FA2] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="ann-body"
                      className="text-[11px] font-semibold text-[#526669]"
                    >
                      Message
                    </label>
                    <span className="font-mono text-[10px] text-[#6E8285] tabular-nums">
                      {body.length}/{ANNOUNCEMENT_BODY_MAX}
                    </span>
                  </div>
                  <textarea
                    id="ann-body"
                    rows={3}
                    required
                    minLength={ANNOUNCEMENT_BODY_MIN}
                    maxLength={ANNOUNCEMENT_BODY_MAX}
                    value={body}
                    onChange={(e) => {
                      setBody(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="Write the message every signed-in LabPass user will see..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#DDE5E5] bg-white text-sm text-[#112426] placeholder:text-[#8E9FA2] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C] resize-none"
                  />
                </div>

                {formError && (
                  <p className="text-xs text-[#B91C1C]" role="alert">
                    {formError}
                  </p>
                )}
                {sentNotice && (
                  <p className="text-xs font-medium text-[#0D7A56]">{sentNotice}</p>
                )}

                <button
                  type="submit"
                  disabled={sending || title.trim().length < ANNOUNCEMENT_TITLE_MIN || body.trim().length < ANNOUNCEMENT_BODY_MIN}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] disabled:opacity-55 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  {sending ? 'Sending...' : `Send to ${audience === 'ALL' ? 'Everyone' : audience.charAt(0) + audience.slice(1).toLowerCase()}`}
                </button>
              </form>
            </section>
          )}

          {/* Announcements Feed */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h3 className="text-xs font-semibold text-[#6E8285]">
                {t.isAr ? 'آخر الإعلانات' : 'Recent broadcasts'}
              </h3>
              {announcements.length > 0 && (
                <span dir="ltr" className="font-mono text-[11px] text-[#6E8285] tabular-nums">
                  {announcements.length}
                </span>
              )}
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-[#FDECEC] text-xs text-[#B91C1C]" role="alert">
                {error}
              </div>
            )}
            {deleteError && (
              <div className="p-3 rounded-xl bg-[#FDECEC] text-xs text-[#B91C1C]" role="alert">
                {deleteError}
              </div>
            )}

            {loading ? (
              <div className="p-8 flex items-center justify-center gap-2 text-sm text-[#526669]">
                <Loader2 className="w-4 h-4 animate-spin text-[#0B6A6C]" />
                {t.loadingAnnouncements}
              </div>
            ) : announcements.length === 0 ? (
              <div className="p-8 text-center border border-[#EEF3F3] rounded-2xl bg-[#F8FAFA]">
                <Bell className="w-6 h-6 text-[#8E9FA2] mx-auto mb-2" />
                <p className="text-sm font-medium text-[#112426]">{t.noAnnouncementsTitle}</p>
                <p className="mt-1 text-xs text-[#526669]">
                  {isOwner
                    ? 'Send a notification above to broadcast updates to all users.'
                    : t.noAnnouncementsSub}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#EEF3F3] border border-[#DDE5E5] rounded-2xl bg-white overflow-hidden">
                {announcements.map((item) => {
                  const meta = PRIORITY_META[item.priority] || PRIORITY_META.NORMAL;
                  const PriorityIcon = meta.Icon;
                  const confirming = confirmDeleteId === item.id;
                  const isDeleting = deletingId === item.id;

                  return (
                    <article key={item.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className={`inline-flex items-center gap-1.5 text-xs font-semibold flex-wrap ${meta.textClass}`}>
                            <PriorityIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>{translatePriority(item.priority, effectiveLang)}</span>
                            {item.type === 'CRITICAL_RESULT' && (
                              <span className="px-1.5 py-0.5 rounded bg-[#FDECEC] text-[#B91C1C] text-[10px] font-bold">
                                {t.criticalAlertBadge}
                              </span>
                            )}
                            {item.type === 'MENTION' && (
                              <span className="px-1.5 py-0.5 rounded bg-[#E8F3F3] text-[#0B6A6C] text-[10px] font-bold">
                                {t.mentionBadge}
                              </span>
                            )}
                            {item.targetAudience && item.targetAudience !== 'ALL' && isOwner && (
                              <span className="px-1.5 py-0.5 rounded bg-[#F4F7F7] text-[#526669] text-[10px] font-bold">
                                {item.targetAudience}
                              </span>
                            )}
                            <span aria-hidden="true" className="text-[#C5D1D1]">·</span>
                            <span dir="ltr" className="font-normal text-[#6E8285]">
                              {formatTimestampDate(item.createdAt)}
                            </span>
                          </div>
                          <h4 className="mt-1 text-[15px] font-semibold text-[#112426]">
                            {item.title}
                          </h4>
                        </div>

                        {isOwner && !confirming && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={`Delete ${item.title}`}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#6E8285] hover:text-[#B91C1C] hover:bg-[#FDECEC] transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <p className="text-sm text-[#394D50] leading-relaxed whitespace-pre-line">
                        {item.body}
                      </p>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[11px] text-[#6E8285]">
                          {t.fromSender(item.senderName || (t.isAr ? 'مالك LabPass' : 'LabPass Owner'))}
                        </span>

                        {isOwner && confirming && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[34px] px-3 rounded-lg bg-[#F4F7F7] text-xs font-semibold text-[#112426] cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => void handleDelete(item.id)}
                              className="min-h-[34px] px-3 rounded-lg bg-[#B91C1C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              {isDeleting && <Loader2 className="w-3 h-3 animate-spin" />}
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
