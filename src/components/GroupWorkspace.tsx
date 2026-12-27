import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  History,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageSquare,
  MoreVertical,
  Plus,
  QrCode,
  Search,
  ShieldOff,
  Stethoscope,
  Trash2,
  Unlock,
  UserCircle2,
  Users,
} from 'lucide-react';
import {
  DEFAULT_MAX_ADMINS,
  type LabGroup,
  type LabResult,
  type LabResultInput,
  type LabResultStatus,
  type MemberRole,
  type PatientGroup,
  type PublicProfile,
} from '../types';
import {
  addAttachment,
  createCriticalResultAlert,
  createLabResult,
  deleteLabGroupPermanently,
  deleteMembershipBookmark,
  subscribeCurrentMember,
  subscribeGroup,
  subscribeLabResults,
  syncOwnMembershipSummary,
  toggleGroupLock,
  updateLabResult,
  updatePatientTypeForMatches,
} from '../services/labpassService';
import { logAuditEvent } from '../services/collabService';
import { extractFriendlyErrorMessage, isPermissionDeniedError } from '../lib/firebase';
import {
  formatTestDate,
  isVerifiedOwner,
  sortResultsNewestFirst,
  type CompressedPhotoResult,
} from '../lib/utils';
import { getTranslations, type AppLang } from '../lib/i18n';
import { StatusInline } from './StatusIndicator';
import { SearchResultsTab } from './SearchResultsTab';
import { BarcodePassTab } from './BarcodePassTab';
import { TeamTab } from './TeamTab';
import { LabResultFormModal, type SaveLabResultOptions } from './LabResultFormModal';
import { LabResultDetailSheet } from './LabResultDetailSheet';
import { PrintableReportModal } from './PrintableReportModal';
import { NotificationBellButton } from './NotificationBellButton';
import { LanguageToggleButton } from './LanguageToggleButton';

type AdminTab = 'results' | 'search' | 'barcode' | 'team';
type VisitorTab = 'search' | 'barcode';
type StatusFilter = 'ALL' | LabResultStatus;

interface GroupWorkspaceProps {
  user: User;
  groupId: string;
  initialRole: MemberRole;
  initialGroupName: string;
  unreadAnnouncements: number;
  visitorLang: AppLang;
  currentProfile?: PublicProfile | null;
  onToggleLanguage: () => void;
  onEffectiveRoleChange?: (role: MemberRole) => void;
  onOpenAnnouncements: () => void;
  onOpenGroupAnnouncements?: (groupId: string, groupName: string) => void;
  onOpenChangeRequests?: (groupId: string, groupName: string) => void;
  onOpenOwnerAuditLog?: (groupId: string, groupName: string) => void;
  onOpenProfileEditor?: (role: 'owner' | 'admin' | 'doctor') => void;
  onBack: () => void;
  onRemovedFromList?: (groupName: string) => void;
  onGroupDeleted?: (groupName: string) => void;
}

export function GroupWorkspace({
  user,
  groupId,
  initialRole,
  initialGroupName,
  unreadAnnouncements,
  visitorLang,
  currentProfile = null,
  onToggleLanguage,
  onEffectiveRoleChange,
  onOpenAnnouncements,
  onOpenGroupAnnouncements,
  onOpenChangeRequests,
  onOpenOwnerAuditLog,
  onOpenProfileEditor,
  onBack,
  onRemovedFromList,
  onGroupDeleted,
}: GroupWorkspaceProps) {
  const isExclusiveOwner = isVerifiedOwner(user);
  const [group, setGroup] = useState<LabGroup | null>(null);
  const [role, setRole] = useState<MemberRole>(initialRole);
  const [loadingGroup, setLoadingGroup] = useState(true);
  const [groupError, setGroupError] = useState<string | null>(null);
  const [accessRemoved, setAccessRemoved] = useState(false);
  const [removingBookmark, setRemovingBookmark] = useState(false);
  const [bookmarkError, setBookmarkError] = useState<string | null>(null);

  // Exclusive Owner controls state
  const [showOwnerMenu, setShowOwnerMenu] = useState(false);
  const [showLockConfirm, setShowLockConfirm] = useState(false);
  const [togglingLock, setTogglingLock] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);
  const [showDeleteGroupConfirm, setShowDeleteGroupConfirm] = useState(false);
  const [deletingGroup, setDeletingGroup] = useState(false);
  const [deleteProgress, setDeleteProgress] = useState<string | null>(null);
  const [deleteGroupError, setDeleteGroupError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab | VisitorTab>(
    initialRole === 'admin' ? 'results' : 'search'
  );

  // Notify parent when authoritative role changes so global modals follow strict visitor-only scoping
  useEffect(() => {
    onEffectiveRoleChange?.(role);
  }, [role, onEffectiveRoleChange]);

  // Admin results state
  const [results, setResults] = useState<LabResult[]>([]);
  const [loadingResults, setLoadingResults] = useState(initialRole === 'admin');
  const [resultsError, setResultsError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  // Modals
  const [showForm, setShowForm] = useState(false);
  const [editingResult, setEditingResult] = useState<LabResult | null>(null);
  const [prefillPatient, setPrefillPatient] = useState<{
    fileNumber: string;
    patientName: string;
  } | null>(null);
  const [selectedResult, setSelectedResult] = useState<LabResult | null>(null);
  const [printingPatient, setPrintingPatient] = useState<PatientGroup | null>(null);

  // Subscribe to group doc
  useEffect(() => {
    setLoadingGroup(true);
    setGroupError(null);
    setAccessRemoved(false);
    const unsub = subscribeGroup(
      groupId,
      (g) => {
        setGroup(g);
        setLoadingGroup(false);
      },
      (err) => {
        if (isPermissionDeniedError(err)) {
          setAccessRemoved(true);
          setLoadingGroup(false);
          return;
        }
        setGroupError(extractFriendlyErrorMessage(err, 'Could not load lab group.'));
        setLoadingGroup(false);
      }
    );
    return unsub;
  }, [groupId]);

  // Subscribe to current member doc (authoritative role source)
  useEffect(() => {
    const unsub = subscribeCurrentMember(
      groupId,
      user.uid,
      (member) => {
        if (!member) {
          setAccessRemoved(true);
          setLoadingGroup(false);
          return;
        }
        setAccessRemoved(false);
        setRole(member.role);
        if ((member.role === 'visitor' || member.role === 'workstation') && (tab === 'results' || tab === 'team')) {
          setTab('search');
        } else if (member.role === 'doctor' && (tab === 'results' || tab === 'team')) {
          setTab('search');
        } else if (member.role === 'admin' && !isExclusiveOwner && tab === 'team') {
          setTab('results');
        }
      },
      (err) => {
        if (isPermissionDeniedError(err)) {
          setAccessRemoved(true);
          setLoadingGroup(false);
        }
      }
    );
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, user.uid]);

  // Keep user's membership summary aligned when group name / role / joinCode changes
  useEffect(() => {
    if (!group || accessRemoved) return;
    void syncOwnMembershipSummary(user.uid, group.id, {
      groupName: group.name,
      role,
      joinCode: group.joinCode,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group?.id, group?.name, group?.joinCode, role, user.uid, accessRemoved]);

  // Subscribe to lab results for admins
  useEffect(() => {
    if (role !== 'admin' || accessRemoved) {
      setLoadingResults(false);
      return;
    }
    setLoadingResults(true);
    setResultsError(null);
    const unsub = subscribeLabResults(
      groupId,
      (list) => {
        setResults(list);
        setLoadingResults(false);
        setSelectedResult((prev) =>
          prev ? list.find((item) => item.id === prev.id) || prev : null
        );
      },
      (err) => {
        if (isPermissionDeniedError(err)) {
          setAccessRemoved(true);
          setLoadingResults(false);
          return;
        }
        setResultsError(extractFriendlyErrorMessage(err, 'Could not load lab results.'));
        setLoadingResults(false);
      }
    );
    return unsub;
  }, [groupId, role, accessRemoved]);

  const handleRemoveBookmark = async () => {
    setRemovingBookmark(true);
    setBookmarkError(null);
    try {
      await deleteMembershipBookmark(user.uid, groupId);
      onRemovedFromList?.(group?.name || initialGroupName);
      onBack();
    } catch (err) {
      setBookmarkError(
        extractFriendlyErrorMessage(err, 'Could not remove this lab group from your list.')
      );
      setRemovingBookmark(false);
    }
  };

  const handleConfirmToggleLock = async () => {
    if (!isExclusiveOwner || !group) return;
    setTogglingLock(true);
    setLockError(null);
    try {
      const nextLocked = !group.isLocked;
      await toggleGroupLock(user, group.id, nextLocked);
      await logAuditEvent(
        user,
        group.id,
        group.name,
        'owner',
        nextLocked ? 'GROUP_LOCKED' : 'GROUP_UNLOCKED',
        `${nextLocked ? 'Locked' : 'Unlocked'} visitor access for ${group.name}.`
      );
      setShowLockConfirm(false);
    } catch (err) {
      setLockError(extractFriendlyErrorMessage(err, 'Could not update group lock state.'));
    } finally {
      setTogglingLock(false);
    }
  };

  const handleConfirmDeleteGroup = async () => {
    if (!isExclusiveOwner || !group) return;
    setDeletingGroup(true);
    setDeleteGroupError(null);
    setDeleteProgress('Preparing deletion...');
    try {
      const deletedName = group.name;
      await deleteLabGroupPermanently(user, group, (status) => setDeleteProgress(status));
      setShowDeleteGroupConfirm(false);
      onGroupDeleted?.(deletedName);
      onBack();
    } catch (err) {
      setDeleteGroupError(
        extractFriendlyErrorMessage(err, 'Could not permanently delete this lab group.')
      );
      setDeletingGroup(false);
      setDeleteProgress(null);
    }
  };

  const isAdmin = role === 'admin';
  const isDoctor = role === 'doctor';
  const effectiveLang: AppLang = !isAdmin && !isDoctor && !isExclusiveOwner ? visitorLang : 'en';
  const t = getTranslations(effectiveLang);
  const isLocked = Boolean(group?.isLocked);
  const maxAdmins = group?.maxAdmins || DEFAULT_MAX_ADMINS;
  const doctorBlocked = isDoctor && group?.allowDoctors === false && !isExclusiveOwner;

  const stats = useMemo(() => {
    const counts = {
      ALL: results.length,
      NORMAL: 0,
      ATTENTION: 0,
      CRITICAL: 0,
      PENDING: 0,
    };
    for (const r of results) {
      if (r.status in counts) {
        counts[r.status] += 1;
      }
    }
    return counts;
  }, [results]);

  const filteredResults = useMemo(() => {
    const base = statusFilter === 'ALL' ? results : results.filter((r) => r.status === statusFilter);
    return sortResultsNewestFirst(base);
  }, [results, statusFilter]);

  const selectedPatientHistory = useMemo(() => {
    if (!selectedResult || results.length === 0) return undefined;
    const fileKey = (selectedResult.fileNumberLower || selectedResult.fileNumber.trim().toLowerCase()).trim();
    const nameKey = (selectedResult.patientNameLower || selectedResult.patientName.trim().toLowerCase()).trim();
    const matches = results.filter((r) => {
      const rf = (r.fileNumberLower || r.fileNumber.trim().toLowerCase()).trim();
      const rn = (r.patientNameLower || r.patientName.trim().toLowerCase()).trim();
      if (fileKey && rf) return rf === fileKey;
      if (!fileKey && nameKey) return rn === nameKey;
      return r.id === selectedResult.id;
    });
    return matches.length > 0 ? sortResultsNewestFirst(matches) : undefined;
  }, [selectedResult, results]);

  const handleSaveResult = async (
    input: LabResultInput,
    newPapers: CompressedPhotoResult[],
    options?: SaveLabResultOptions
  ) => {
    let targetResultId: string;
    let currentAttachmentCount = 0;
    const groupDisplayName = group?.name || initialGroupName;
    const patientLabel = [input.patientName.trim(), input.fileNumber.trim() ? `(${input.fileNumber.trim()})` : '']
      .filter(Boolean)
      .join(' ');

    if (options?.convertPreviousToRegular) {
      await updatePatientTypeForMatches(
        groupId,
        input.fileNumber,
        input.patientName,
        'REGULAR'
      );
    }

    if (editingResult) {
      await updateLabResult(groupId, editingResult.id, input);
      targetResultId = editingResult.id;
      currentAttachmentCount = editingResult.attachmentCount || 0;
      void logAuditEvent(
        user,
        groupId,
        groupDisplayName,
        isExclusiveOwner ? 'owner' : 'admin',
        'RESULT_UPDATED',
        `Updated result for ${patientLabel || 'patient'} — ${input.testName}.`,
        targetResultId
      );
    } else {
      targetResultId = await createLabResult(
        user,
        groupId,
        input,
        currentProfile?.displayName
      );
      void logAuditEvent(
        user,
        groupId,
        groupDisplayName,
        isExclusiveOwner ? 'owner' : 'admin',
        'RESULT_CREATED',
        options?.convertPreviousToRegular
          ? `Converted O.P to Regular & added visit for ${patientLabel || 'patient'} — ${input.testName}.`
          : `Added result for ${patientLabel || 'patient'} — ${input.testName}.`,
        targetResultId
      );
    }

    for (const paper of newPapers) {
      await addAttachment(user, groupId, targetResultId, currentAttachmentCount, {
        fileName: paper.fileName,
        base64Data: paper.base64Data,
      });
      currentAttachmentCount += 1;
    }

    if (input.status === 'CRITICAL') {
      void createCriticalResultAlert(
        user,
        groupId,
        groupDisplayName,
        targetResultId,
        input.patientName,
        input.fileNumber,
        input.testName
      );
    }

    setEditingResult(null);
    setPrefillPatient(null);
  };

  const handleAddVisit = (fileNumber: string, patientName: string) => {
    setSelectedResult(null);
    setEditingResult(null);
    setPrefillPatient({ fileNumber, patientName });
    setShowForm(true);
  };

  const tabs: { id: AdminTab | VisitorTab; label: string; Icon: typeof ClipboardList }[] =
    isAdmin && isExclusiveOwner
      ? [
          { id: 'results', label: 'Results', Icon: ClipboardList },
          { id: 'search', label: 'Search', Icon: Search },
          { id: 'barcode', label: 'Barcode', Icon: QrCode },
          { id: 'team', label: 'Team', Icon: Users },
        ]
      : isAdmin
      ? [
          { id: 'results', label: 'Results', Icon: ClipboardList },
          { id: 'search', label: 'Search', Icon: Search },
          { id: 'barcode', label: 'Barcode', Icon: QrCode },
        ]
      : isDoctor
      ? [
          { id: 'search', label: 'Patients', Icon: Search },
          { id: 'barcode', label: 'Lab Pass', Icon: QrCode },
        ]
      : [
          { id: 'search', label: t.tabSearch, Icon: Search },
          { id: 'barcode', label: t.tabLabPass, Icon: QrCode },
        ];

  return (
    <div
      dir={t.isAr ? 'rtl' : 'ltr'}
      lang={effectiveLang}
      className="min-h-dvh bg-[#F4F7F7] flex flex-col pt-safe"
    >
      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#DDE5E5]">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label={t.backToGroups}
              className="min-h-[44px] min-w-[40px] -ms-1 flex items-center justify-center rounded-xl text-[#112426] hover:bg-[#F4F7F7] shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5 rtl:rotate-180" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-[15px] sm:text-base font-bold text-[#112426] truncate leading-tight">
                  {group?.name || initialGroupName}
                </h1>
                {isLocked && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FEF5E7] text-[#B45309] text-[10px] font-bold tracking-wide shrink-0 leading-none">
                    <Lock className="w-2.5 h-2.5" />
                    {t.lockedBadge}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#526669] truncate">
                {isAdmin
                  ? isExclusiveOwner
                    ? `Owner · ${group?.adminCount ?? 1}/${maxAdmins} admins`
                    : 'Co-Admin · Results only'
                  : isDoctor
                  ? 'Doctor access'
                  : t.visitorAccess}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isAdmin && !isDoctor && !isExclusiveOwner && (
              <LanguageToggleButton lang={effectiveLang} onToggle={onToggleLanguage} />
            )}
            {(isDoctor || (isAdmin && !isExclusiveOwner)) && onOpenProfileEditor && !accessRemoved && (
              <button
                type="button"
                onClick={() => onOpenProfileEditor(isDoctor ? 'doctor' : 'admin')}
                aria-label="Edit profile"
                title={currentProfile?.username ? `@${currentProfile.username}` : 'Profile'}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#526669] hover:text-[#0B6A6C] hover:bg-[#F4F7F7] transition-colors cursor-pointer"
              >
                <UserCircle2 className="w-5 h-5" />
              </button>
            )}
            {isAdmin && !isExclusiveOwner && onOpenChangeRequests && !accessRemoved && (
              <button
                type="button"
                onClick={() => onOpenChangeRequests(groupId, group?.name || initialGroupName)}
                aria-label="Message owner"
                title="Message Owner"
                className="min-h-[40px] px-2.5 rounded-lg bg-[#F4F7F7] text-[#112426] hover:bg-[#E7EDED] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#0B6A6C]" />
                <span className="hidden sm:inline">Owner</span>
              </button>
            )}
            <NotificationBellButton
              unreadCount={unreadAnnouncements}
              onClick={() =>
                onOpenGroupAnnouncements
                  ? onOpenGroupAnnouncements(groupId, group?.name || initialGroupName)
                  : onOpenAnnouncements()
              }
              lang={effectiveLang}
            />
            {isAdmin && !accessRemoved && tab === 'results' && (
              <button
                type="button"
                onClick={() => {
                  setEditingResult(null);
                  setPrefillPatient(null);
                  setShowForm(true);
                }}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Add result</span>
                <span className="sm:hidden">Add</span>
              </button>
            )}
            {isExclusiveOwner && group && !accessRemoved && (
              <div className="relative" dir="ltr" lang="en">
                <button
                  type="button"
                  onClick={() => setShowOwnerMenu((prev) => !prev)}
                  aria-label="Owner group actions"
                  aria-expanded={showOwnerMenu}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#526669] hover:text-[#112426] hover:bg-[#F4F7F7] transition-colors cursor-pointer"
                >
                  <MoreVertical className="w-5 h-5" />
                </button>
                {showOwnerMenu && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setShowOwnerMenu(false)}
                    />
                    <div className="absolute right-0 mt-1.5 w-56 bg-white border border-[#DDE5E5] rounded-xl shadow-lg py-1.5 z-50">
                      {onOpenOwnerAuditLog && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowOwnerMenu(false);
                            onOpenOwnerAuditLog(group.id, group.name);
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#112426] hover:bg-[#F4F7F7] flex items-center gap-2.5 cursor-pointer"
                        >
                          <History className="w-4 h-4 text-[#0B6A6C]" />
                          Audit Log
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setShowOwnerMenu(false);
                          setLockError(null);
                          setShowLockConfirm(true);
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#112426] hover:bg-[#F4F7F7] flex items-center gap-2.5 cursor-pointer"
                      >
                        {isLocked ? (
                          <>
                            <Unlock className="w-4 h-4 text-[#0B6A6C]" />
                            Unlock Group
                          </>
                        ) : (
                          <>
                            <Lock className="w-4 h-4 text-[#B45309]" />
                            Lock Group
                          </>
                        )}
                      </button>
                      <div className="my-1 border-t border-[#EEF3F3]" />
                      <button
                        type="button"
                        onClick={() => {
                          setShowOwnerMenu(false);
                          setDeleteGroupError(null);
                          setShowDeleteGroupConfirm(true);
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#B91C1C] hover:bg-[#FDECEC] flex items-center gap-2.5 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete Group Permanently
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Desktop inline segmented navigation */}
        <div className="hidden md:block border-t border-[#EEF3F3] bg-white">
          <div className="max-w-5xl mx-auto px-6 flex items-center gap-6">
            {tabs.map((tabItem) => {
              const Icon = tabItem.Icon;
              const active = tab === tabItem.id;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setTab(tabItem.id)}
                  className={`relative min-h-[44px] px-1 inline-flex items-center gap-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active ? 'text-[#0B6A6C] font-semibold' : 'text-[#526669] hover:text-[#112426]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tabItem.label}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#0B6A6C] rounded-full" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-10">
        {accessRemoved ? (
          <div className="max-w-md mx-auto bg-white border border-[#DDE5E5] rounded-2xl p-8 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#FDECEC] text-[#B91C1C] flex items-center justify-center mx-auto mb-4">
              <ShieldOff className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-[#112426]">{t.accessRemovedTitle}</h2>
            <p className="mt-2 text-sm text-[#526669] leading-relaxed">
              {t.isAr ? (
                <>
                  لم تعد عضواً في <strong>{group?.name || initialGroupName}</strong>. إذا كان لديك رمز انضمام أو دعوة جديدة، قم بإزالة هذا الاختصار من قائمتك أولاً ثم انضم مجدداً.
                </>
              ) : (
                <>
                  Your access to <strong>{group?.name || initialGroupName}</strong> has been revoked or removed by an administrator. Remove this stale bookmark from your list so you can rejoin cleanly with a new code.
                </>
              )}
            </p>
            {bookmarkError && (
              <p className="mt-3 text-xs text-[#B91C1C]" role="alert">
                {bookmarkError}
              </p>
            )}
            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                disabled={removingBookmark}
                onClick={onBack}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#F4F7F7] text-[#112426] text-sm font-semibold hover:bg-[#E7EDED] transition-colors cursor-pointer"
              >
                {t.backToGroups}
              </button>
              <button
                type="button"
                disabled={removingBookmark}
                onClick={() => void handleRemoveBookmark()}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#B91C1C] text-white text-sm font-semibold hover:bg-[#991B1B] disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {removingBookmark ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                {removingBookmark ? t.removing : t.removeFromList}
              </button>
            </div>
          </div>
        ) : loadingGroup && !group ? (
          <div className="bg-white border border-[#DDE5E5] rounded-2xl p-12 flex flex-col items-center justify-center gap-3 text-[#526669]">
            <Loader2 className="w-6 h-6 animate-spin text-[#0B6A6C]" />
            <span className="text-sm">{t.loadingGroup}</span>
          </div>
        ) : groupError && !group ? (
          <div className="bg-white border border-[#DDE5E5] rounded-2xl p-8 text-center">
            <p className="text-sm text-[#B91C1C]">{groupError}</p>
            <button
              type="button"
              onClick={onBack}
              className="mt-4 min-h-[44px] px-5 rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold cursor-pointer"
            >
              {t.backToGroups}
            </button>
          </div>
        ) : !group ? (
          <div className="bg-white border border-[#DDE5E5] rounded-2xl p-8 text-center">
            <p className="text-sm text-[#526669]">{t.unableToLoadGroup}</p>
            <button
              type="button"
              onClick={onBack}
              className="mt-4 min-h-[44px] px-5 rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold cursor-pointer"
            >
              {t.backToGroups}
            </button>
          </div>
        ) : (
          <>
            {tab === 'results' && isAdmin && (
              <div className="space-y-4">
                {/* Interactive KPI Status Filter Strip */}
                <div className="grid grid-cols-4 gap-2 sm:gap-3">
                  {(
                    [
                      { key: 'ALL', label: 'All', color: 'text-[#112426]' },
                      { key: 'NORMAL', label: 'Normal', color: 'text-[#0D7A56]' },
                      { key: 'ATTENTION', label: 'Attention', color: 'text-[#B45309]' },
                      { key: 'CRITICAL', label: 'Critical', color: 'text-[#B91C1C]' },
                    ] as const
                  ).map((item) => {
                    const active = statusFilter === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setStatusFilter(item.key)}
                        className={`p-3 sm:p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-white border-[#0B6A6C] ring-1 ring-[#0B6A6C]/20'
                            : 'bg-white border-[#DDE5E5] hover:border-[#0B6A6C]/40'
                        }`}
                      >
                        <p className={`font-mono text-xl sm:text-2xl font-bold tabular-nums leading-none ${item.color}`}>
                          {stats[item.key]}
                        </p>
                        <p className="mt-1.5 text-[11px] sm:text-xs font-medium text-[#526669] truncate">
                          {item.label}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Pending filter link when pending items exist */}
                {stats.PENDING > 0 && (
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setStatusFilter(statusFilter === 'PENDING' ? 'ALL' : 'PENDING')
                      }
                      className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                        statusFilter === 'PENDING'
                          ? 'bg-[#112426] text-white'
                          : 'text-[#475569] hover:bg-[#E8EEEE]'
                      }`}
                    >
                      Pending ({stats.PENDING})
                    </button>
                  </div>
                )}

                {resultsError && (
                  <div className="p-4 bg-[#FDECEC] border border-[#F5C6C6] rounded-xl text-sm text-[#B91C1C]" role="alert">
                    {resultsError}
                  </div>
                )}

                {loadingResults ? (
                  <div className="bg-white border border-[#DDE5E5] rounded-2xl p-10 flex flex-col items-center justify-center gap-2 text-[#526669]">
                    <Loader2 className="w-5 h-5 animate-spin text-[#0B6A6C]" />
                    <span className="text-sm">Loading lab results...</span>
                  </div>
                ) : filteredResults.length === 0 ? (
                  <div className="bg-white border border-[#DDE5E5] rounded-2xl p-10 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-[#E8F3F3] text-[#0B6A6C] flex items-center justify-center mx-auto mb-3">
                      <ClipboardList className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-semibold text-[#112426]">
                      {statusFilter === 'ALL' ? 'No lab results yet' : `No ${statusFilter.toLowerCase()} results`}
                    </h3>
                    <p className="mt-1.5 text-sm text-[#526669] max-w-sm mx-auto">
                      {statusFilter === 'ALL'
                        ? 'Upload your first patient result to make it searchable for lab visitors.'
                        : 'Select another filter to view remaining lab results.'}
                    </p>
                    {statusFilter === 'ALL' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingResult(null);
                          setShowForm(true);
                        }}
                        className="mt-5 inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Add lab result
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="bg-white border border-[#DDE5E5] rounded-2xl divide-y divide-[#EEF3F3] overflow-hidden">
                    {filteredResults.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setSelectedResult(r)}
                        className="w-full p-4 flex items-center gap-3.5 text-left hover:bg-[#F8FAFA] active:bg-[#F1F6F6] transition-colors cursor-pointer min-h-[78px]"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 text-xs text-[#6E8285] flex-wrap">
                            {r.fileNumber && (
                              <>
                                <span className="font-mono font-semibold text-[#112426] tabular-nums">
                                  {r.fileNumber}
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            <span>{r.category}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatTestDate(r.testDate)}</span>
                            {r.patientType === 'OUTPATIENT' && (
                              <span className="px-1.5 py-0.5 rounded bg-[#FEF5E7] text-[#B45309] text-[10px] font-bold">
                                O.P
                              </span>
                            )}
                            {r.attachmentCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 text-[#0B6A6C] font-medium">
                                  <ImageIcon className="w-3 h-3" />
                                  {r.attachmentCount}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="mt-1 text-[15px] font-semibold text-[#112426] truncate">
                            {r.patientName || r.fileNumber || '—'}
                          </p>
                          <div className="mt-0.5 flex items-center gap-2 flex-wrap">
                            <span className="text-xs text-[#526669] truncate">{r.testName}</span>
                            <span aria-hidden="true" className="text-[#C5D1D1]">·</span>
                            <StatusInline status={r.status} />
                          </div>
                        </div>
                        <ChevronRight className="w-5 h-5 text-[#9AAAB0] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'search' && (
              doctorBlocked ? (
                <div className="max-w-lg mx-auto bg-white border border-[#DDE5E5] rounded-2xl p-8 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-[#F4F7F7] text-[#6E8285] flex items-center justify-center mx-auto mb-3">
                    <Stethoscope className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-bold text-[#112426]">Doctor access paused</h3>
                  <p className="mt-1.5 text-sm text-[#526669]">
                    The owner has temporarily disabled doctor access for {group.name}.
                  </p>
                </div>
              ) : (
                <SearchResultsTab
                  groupId={group.id}
                  lang={effectiveLang}
                  isLocked={isLocked && role !== 'workstation'}
                  isAdmin={isAdmin}
                  isDoctor={isDoctor}
                  onSelectResult={(r) => setSelectedResult(r)}
                  onAddVisit={isAdmin ? handleAddVisit : undefined}
                  onPrintPatient={(pg) => setPrintingPatient(pg)}
                />
              )
            )}

            {tab === 'barcode' && (
              <BarcodePassTab
                user={user}
                group={group}
                role={role}
                lang={effectiveLang}
                onLeftGroup={onBack}
              />
            )}

            {tab === 'team' && isAdmin && isExclusiveOwner && (
              <TeamTab
                user={user}
                group={group}
                onRequestLockToggle={() => {
                  setLockError(null);
                  setShowLockConfirm(true);
                }}
                onRequestDeleteGroup={() => {
                  setDeleteGroupError(null);
                  setShowDeleteGroupConfirm(true);
                }}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Workspace navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#DDE5E5] pb-safe"
      >
        <div
          className={`grid h-16 items-center ${
            tabs.length === 4 ? 'grid-cols-4' : tabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          {tabs.map((tabItem) => {
            const Icon = tabItem.Icon;
            const active = tab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setTab(tabItem.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active ? 'text-[#0B6A6C]' : 'text-[#6E8285]'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 1.9} />
                <span className={`text-[11px] leading-none ${active ? 'font-semibold' : 'font-medium'}`}>
                  {tabItem.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Add / Edit Lab Result Modal (Admin only, strictly English LTR) */}
      {showForm && isAdmin && (
        <LabResultFormModal
          existing={editingResult}
          existingResults={results}
          prefillPatient={prefillPatient}
          onClose={() => {
            setShowForm(false);
            setEditingResult(null);
            setPrefillPatient(null);
          }}
          onSave={handleSaveResult}
        />
      )}

      {/* Lab Result Detail Sheet */}
      {selectedResult && (
        <LabResultDetailSheet
          user={user}
          groupId={groupId}
          groupName={group?.name || initialGroupName}
          result={selectedResult}
          isAdmin={isAdmin}
          role={role}
          isExclusiveOwner={isExclusiveOwner}
          userProfile={currentProfile}
          patientHistory={selectedPatientHistory}
          lang={effectiveLang}
          onClose={() => setSelectedResult(null)}
          onEdit={(r) => {
            setSelectedResult(null);
            setPrefillPatient(null);
            setEditingResult(r);
            setShowForm(true);
          }}
          onAddVisit={isAdmin ? handleAddVisit : undefined}
          onSelectVisit={(visit) => setSelectedResult(visit)}
          onDeleted={() => {
            void logAuditEvent(
              user,
              groupId,
              group?.name || initialGroupName,
              isExclusiveOwner ? 'owner' : 'admin',
              'RESULT_DELETED',
              `Deleted result for ${selectedResult.patientName} (${selectedResult.fileNumber}).`,
              selectedResult.id
            );
            setSelectedResult(null);
          }}
          onAttachmentCountChanged={(rid, nextCount) => {
            setSelectedResult((prev) =>
              prev && prev.id === rid ? { ...prev, attachmentCount: nextCount } : prev
            );
            setResults((prev) =>
              prev.map((item) =>
                item.id === rid ? { ...item, attachmentCount: nextCount } : item
              )
            );
          }}
        />
      )}

      {/* Print patient timeline modal from SearchResultsTab */}
      {printingPatient && (
        <PrintableReportModal
          groupName={group?.name || initialGroupName}
          patientName={printingPatient.patientName}
          fileNumber={printingPatient.fileNumber}
          visits={printingPatient.visits}
          lang={effectiveLang}
          onClose={() => setPrintingPatient(null)}
        />
      )}

      {/* Exclusive Owner: Confirm Lock / Unlock Group */}
      {showLockConfirm && isExclusiveOwner && group && (
        <div
          dir="ltr"
          lang="en"
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#112426]/55 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => !togglingLock && setShowLockConfirm(false)}
        >
          <div
            className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl p-6 pb-safe border border-[#DDE5E5] shadow-xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={isLocked ? 'Unlock Group' : 'Lock Group'}
          >
            <div className={`w-11 h-11 rounded-2xl flex items-center justify-center mb-4 ${isLocked ? 'bg-[#E8F3F3] text-[#0B6A6C]' : 'bg-[#FEF5E7] text-[#B45309]'}`}>
              {isLocked ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <h3 className="text-base font-bold text-[#112426]">
              {isLocked ? 'Unlock this group?' : 'Lock this group?'}
            </h3>
            <p className="mt-2 text-sm text-[#526669] leading-relaxed">
              {isLocked
                ? `Visitors will regain search access and new joins will be enabled again for "${group.name}".`
                : `Visitors will see a "Group Temporarily Locked" screen and won't be able to search results or join "${group.name}" until you unlock it.`}
            </p>
            {lockError && (
              <p className="mt-3 text-xs text-[#B91C1C]" role="alert">
                {lockError}
              </p>
            )}
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                disabled={togglingLock}
                onClick={() => setShowLockConfirm(false)}
                className="flex-1 min-h-[46px] rounded-xl bg-[#F4F7F7] text-sm font-semibold text-[#112426] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={togglingLock}
                onClick={() => void handleConfirmToggleLock()}
                className={`flex-1 min-h-[46px] rounded-xl text-white text-sm font-semibold disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer ${
                  isLocked ? 'bg-[#0B6A6C] hover:bg-[#085456]' : 'bg-[#B45309] hover:bg-[#92400E]'
                }`}
              >
                {togglingLock && <Loader2 className="w-4 h-4 animate-spin" />}
                {isLocked ? 'Unlock Group' : 'Lock Group'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exclusive Owner: Confirm Delete Group Permanently */}
      {showDeleteGroupConfirm && isExclusiveOwner && group && (
        <div
          dir="ltr"
          lang="en"
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#112426]/60 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => !deletingGroup && setShowDeleteGroupConfirm(false)}
        >
          <div
            className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl p-6 pb-safe border border-[#DDE5E5] shadow-xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Delete Group Permanently"
          >
            <div className="w-11 h-11 rounded-2xl bg-[#FDECEC] text-[#B91C1C] flex items-center justify-center mb-4">
              <Trash2 className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-[#112426]">Delete Group Permanently?</h3>
            <p className="mt-2 text-sm text-[#526669] leading-relaxed">
              This will permanently delete <strong>{group.name}</strong>, all lab results, report photos, members, and its join code. This cannot be undone.
            </p>
            {deletingGroup && deleteProgress && (
              <div className="mt-3 p-3 rounded-xl bg-[#F8FAFA] border border-[#E4EBEB] flex items-center gap-2 text-xs text-[#526669]">
                <Loader2 className="w-4 h-4 animate-spin text-[#B91C1C] shrink-0" />
                <span>{deleteProgress}</span>
              </div>
            )}
            {deleteGroupError && (
              <p className="mt-3 text-xs text-[#B91C1C]" role="alert">
                {deleteGroupError}
              </p>
            )}
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                disabled={deletingGroup}
                onClick={() => setShowDeleteGroupConfirm(false)}
                className="flex-1 min-h-[46px] rounded-xl bg-[#F4F7F7] text-sm font-semibold text-[#112426] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingGroup}
                onClick={() => void handleConfirmDeleteGroup()}
                className="flex-1 min-h-[46px] rounded-xl bg-[#B91C1C] text-white text-sm font-semibold hover:bg-[#991B1B] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {deletingGroup && <Loader2 className="w-4 h-4 animate-spin" />}
                {deletingGroup ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
