/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { Bell, Loader2 } from 'lucide-react';
import {
  auth,
  extractFriendlyErrorMessage,
  googleProvider,
  testConnection,
} from './lib/firebase';
import { getTimestampMillis, isVerifiedOwner } from './lib/utils';
import {
  getInitialVisitorLanguage,
  getTranslations,
  saveVisitorLanguage,
  translatePriority,
  translateRole,
  type AppLang,
} from './lib/i18n';
import {
  joinGroupAsAdmin,
  joinGroupAsDoctor,
  joinGroupAsVisitor,
  joinGroupAsWorkstation,
  subscribeAnnouncements,
  subscribeMemberships,
  syncPublicGroupsDirectory,
  upsertUserProfile,
} from './services/labpassService';
import {
  fetchPublicProfile,
  subscribeAllChangeRequests,
} from './services/collabService';
import type { Announcement, MemberRole, Membership, PublicProfile } from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { GroupsHub } from './components/GroupsHub';
import { PatientSearchHub } from './components/PatientSearchHub';
import { WorkstationHub } from './components/WorkstationHub';
import { GroupWorkspace } from './components/GroupWorkspace';
import { ScannerModal } from './components/ScannerModal';
import { EnterCodeModal } from './components/EnterCodeModal';
import { AnnouncementsModal } from './components/AnnouncementsModal';
import { AuditLogModal } from './components/AuditLogModal';
import { ChangeRequestsModal } from './components/ChangeRequestsModal';
import { ProfileOnboardingModal } from './components/ProfileOnboardingModal';
import { OfflineIndicator } from './components/PWAInstall';

function getLastSeenStorageKey(uid: string): string {
  return `labpass_last_seen_announcement_${uid}`;
}

function readLastSeenMs(uid: string): number {
  try {
    const raw = window.localStorage.getItem(getLastSeenStorageKey(uid));
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeLastSeenMs(uid: string, ms: number): void {
  try {
    window.localStorage.setItem(getLastSeenStorageKey(uid), String(ms));
  } catch {
    // ignore storage quota errors
  }
}

function isProfileComplete(
  profile: PublicProfile | null,
  role: 'owner' | 'admin' | 'doctor'
): boolean {
  if (!profile) return false;
  if (!profile.displayName || !profile.username || !profile.jobTitle) return false;
  if (role === 'admin' && profile.displayName.trim().split(/\s+/).filter(Boolean).length < 3) {
    return false;
  }
  if (role === 'doctor') {
    return Boolean(profile.specialty && profile.graduationYear && profile.university);
  }
  return true;
}

interface ActiveGroupSelection {
  groupId: string;
  role: MemberRole;
  groupName: string;
}

function LabPassApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [loadingMemberships, setLoadingMemberships] = useState(false);
  const [membershipsError, setMembershipsError] = useState<string | null>(null);

  const [currentProfile, setCurrentProfile] = useState<PublicProfile | null>(null);
  const [profileModal, setProfileModal] = useState<{
    open: boolean;
    role: 'owner' | 'admin' | 'doctor';
    required: boolean;
  }>({ open: false, role: 'doctor', required: false });

  const [activeGroup, setActiveGroup] = useState<ActiveGroupSelection | null>(null);
  const [activeGroupRole, setActiveGroupRole] = useState<MemberRole>('visitor');
  const [showGroupsForVisitor, setShowGroupsForVisitor] = useState(false);
  const [visitorLang, setVisitorLang] = useState<AppLang>(() => getInitialVisitorLanguage());

  const handleToggleVisitorLanguage = () => {
    setVisitorLang((prev) => {
      const next: AppLang = prev === 'ar' ? 'en' : 'ar';
      saveVisitorLanguage(next);
      return next;
    });
  };

  const [showScanner, setShowScanner] = useState(false);
  const [manualModal, setManualModal] = useState<{
    open: boolean;
    code: string;
    mode: MemberRole;
  }>({ open: false, code: '', mode: 'visitor' });

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loadingAnnouncements, setLoadingAnnouncements] = useState(false);
  const [announcementsError, setAnnouncementsError] = useState<string | null>(null);
  const [showAnnouncements, setShowAnnouncements] = useState(false);
  const [announcementScope, setAnnouncementScope] = useState<{
    groupId: string;
    groupName: string;
  } | null>(null);
  const [lastSeenAnnouncementMs, setLastSeenAnnouncementMs] = useState(0);
  const [liveAlert, setLiveAlert] = useState<Announcement | null>(null);
  const initializedAnnouncementsRef = useRef(false);
  const prevTopAnnouncementIdRef = useRef<string | null>(null);
  const showAnnouncementsRef = useRef(false);
  showAnnouncementsRef.current = showAnnouncements;

  // Owner Audit Log & Change Requests state
  const [openRequestsCount, setOpenRequestsCount] = useState(0);
  const [auditLogModal, setAuditLogModal] = useState<{
    open: boolean;
    groupId?: string;
    groupName?: string;
  }>({ open: false });
  const [changeRequestsModal, setChangeRequestsModal] = useState<{
    open: boolean;
    groupId?: string;
    groupName?: string;
  }>({ open: false });

  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const showLiveAnnouncementAlert = (item: Announcement) => {
    setLiveAlert(item);
    window.setTimeout(() => {
      setLiveAlert((current) => (current?.id === item.id ? null : current));
    }, 5000);
  };

  useEffect(() => {
    void testConnection();
    void getRedirectResult(auth).catch((err) => {
      const msg = extractFriendlyErrorMessage(err, 'Google sign-in redirect did not complete.');
      setAuthError(msg);
    });

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          await upsertUserProfile(nextUser);
        } catch (err) {
          console.error('Failed to sync user profile:', err);
        }
        const prof = await fetchPublicProfile(nextUser.uid);
        setCurrentProfile(prof);
      } else {
        setMemberships([]);
        setActiveGroup(null);
        setCurrentProfile(null);
        setProfileModal({ open: false, role: 'doctor', required: false });
      }
    });

    return unsub;
  }, []);

  const isOwner = user ? isVerifiedOwner(user) : false;

  // Check required profile onboarding for doctors and co-admins when entering a group
  useEffect(() => {
    if (!user || !activeGroup || isOwner) return;
    if (activeGroupRole !== 'doctor' && activeGroupRole !== 'admin') return;
    let active = true;
    void fetchPublicProfile(user.uid).then((prof) => {
      if (!active) return;
      setCurrentProfile(prof);
      if (!isProfileComplete(prof, activeGroupRole)) {
        setProfileModal({ open: true, role: activeGroupRole, required: true });
      }
    });
    return () => {
      active = false;
    };
  }, [user, activeGroup, activeGroupRole, isOwner]);

  // Owner badge count for open admin change requests
  useEffect(() => {
    if (!user || !isOwner) {
      setOpenRequestsCount(0);
      return;
    }
    const unsub = subscribeAllChangeRequests(
      (list) => setOpenRequestsCount(list.filter((r) => r.status === 'OPEN').length),
      () => setOpenRequestsCount(0)
    );
    return unsub;
  }, [user, isOwner]);

  // Keep public_groups directory synced for all existing owner groups so single wall QR search works immediately
  const syncedGroupsKeyRef = useRef('');
  useEffect(() => {
    if (!user || !isOwner || memberships.length === 0) return;
    const key = memberships
      .map((m) => `${m.groupId}:${m.groupName}`)
      .sort()
      .join('|');
    if (key === syncedGroupsKeyRef.current) return;
    syncedGroupsKeyRef.current = key;
    void syncPublicGroupsDirectory(user, memberships);
  }, [user, isOwner, memberships]);

  useEffect(() => {
    if (!authReady || !user) {
      setAnnouncements([]);
      setLastSeenAnnouncementMs(0);
      initializedAnnouncementsRef.current = false;
      prevTopAnnouncementIdRef.current = null;
      return;
    }

    const storedMs = readLastSeenMs(user.uid);
    setLastSeenAnnouncementMs(storedMs);
    setLoadingAnnouncements(true);
    setAnnouncementsError(null);
    initializedAnnouncementsRef.current = false;
    prevTopAnnouncementIdRef.current = null;

    const unsubMemberships = subscribeMemberships(
      user.uid,
      (items) => {
        setMemberships(items);
        setLoadingMemberships(false);
      },
      (err) => {
        setMembershipsError(extractFriendlyErrorMessage(err, 'Could not load joined groups.'));
        setLoadingMemberships(false);
      }
    );
    setLoadingMemberships(true);
    setMembershipsError(null);

    const unsubAnnouncements = subscribeAnnouncements(
      (items) => {
        setAnnouncements(items);
        setLoadingAnnouncements(false);
        setAnnouncementsError(null);

        const newest = items[0] || null;
        if (!initializedAnnouncementsRef.current) {
          initializedAnnouncementsRef.current = true;
          prevTopAnnouncementIdRef.current = newest?.id || null;
          return;
        }

        if (newest && newest.id !== prevTopAnnouncementIdRef.current) {
          prevTopAnnouncementIdRef.current = newest.id;
          if (showAnnouncementsRef.current) {
            const seenMs = Math.max(Date.now(), getTimestampMillis(newest.createdAt));
            setLastSeenAnnouncementMs(seenMs);
            writeLastSeenMs(user.uid, seenMs);
          } else {
            showLiveAnnouncementAlert(newest);
          }
        }
      },
      (err) => {
        setAnnouncementsError(
          extractFriendlyErrorMessage(err, 'Could not load announcements.')
        );
        setLoadingAnnouncements(false);
      }
    );

    return () => {
      unsubMemberships();
      unsubAnnouncements();
    };
  }, [authReady, user]);

  // Audience & group targeting filter (Owner sees everything)
  const visibleAnnouncements = useMemo(() => {
    if (!user) return [];
    if (isOwner) return announcements;
    return announcements.filter((a) => {
      if (a.type === 'MENTION') {
        return a.mentionedUserId === user.uid;
      }
      const groupScoped = Array.isArray(a.targetGroupIds) && a.targetGroupIds.length > 0;
      const relevantMemberships = groupScoped
        ? memberships.filter((m) => a.targetGroupIds!.includes(m.groupId))
        : memberships;

      if (groupScoped && relevantMemberships.length === 0) {
        return false;
      }

      const aud = a.targetAudience || 'ALL';
      if (aud === 'ALL') return true;
      if (aud === 'ADMINS') return relevantMemberships.some((m) => m.role === 'admin');
      if (aud === 'DOCTORS') return relevantMemberships.some((m) => m.role === 'doctor');
      if (aud === 'PATIENTS') return relevantMemberships.some((m) => m.role === 'visitor');
      return true;
    });
  }, [announcements, user, isOwner, memberships]);

  const unreadAnnouncements = useMemo(() => {
    if (!user || visibleAnnouncements.length === 0) return 0;
    return visibleAnnouncements.filter((a) => {
      const ts = getTimestampMillis(a.createdAt);
      if (ts === 0) return true;
      return ts > lastSeenAnnouncementMs;
    }).length;
  }, [visibleAnnouncements, lastSeenAnnouncementMs, user]);

  const handleOpenAnnouncements = (scope: { groupId: string; groupName: string } | null = null) => {
    setAnnouncementScope(scope);
    setShowAnnouncements(true);
    setLiveAlert(null);
    if (!user) return;
    const newestMs = visibleAnnouncements.reduce(
      (max, item) => Math.max(max, getTimestampMillis(item.createdAt)),
      0
    );
    const nextSeen = Math.max(Date.now(), newestMs);
    setLastSeenAnnouncementMs(nextSeen);
    writeLastSeenMs(user.uid, nextSeen);
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/web-storage-unsupported'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setAuthError(
            extractFriendlyErrorMessage(redirectErr, 'Unable to sign in with Google on this browser.')
          );
        }
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else {
        setAuthError(extractFriendlyErrorMessage(err, 'Google sign-in failed. Please try again.'));
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailSignIn = async (
    email: string,
    password: string,
    mode: 'login' | 'signup'
  ) => {
    setAuthError(null);
    try {
      if (mode === 'signup') {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        throw new Error(
          'Email/Password sign-in is not enabled yet. Enable it in Firebase Console → Authentication → Sign-in method.'
        );
      }
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        throw new Error('Incorrect email or password. Please try again or set up the account first.');
      }
      if (code === 'auth/email-already-in-use') {
        throw new Error('An account already exists with this email. Switch to Sign In instead.');
      }
      throw new Error(extractFriendlyErrorMessage(err, 'Email sign-in failed.'));
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setActiveGroup(null);
      setCurrentProfile(null);
      setShowGroupsForVisitor(false);
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Could not sign out.'));
    }
  };

  const hasAdminMembership = memberships.some((m) => m.role === 'admin');
  const hasDoctorMembership = memberships.some((m) => m.role === 'doctor');
  const hasWorkstationMembership = memberships.some((m) => m.role === 'workstation');
  const canToggleLangOnHub = Boolean(user) && !isOwner && !hasAdminMembership && !hasDoctorMembership;
  const hubLang: AppLang = canToggleLangOnHub ? visitorLang : 'en';
  const effectiveGlobalLang: AppLang = activeGroup
    ? (activeGroupRole === 'visitor' || activeGroupRole === 'workstation') && !isOwner
      ? visitorLang
      : 'en'
    : hubLang;
  const tGlobal = getTranslations(effectiveGlobalLang);

  const handleJoinWithCode = async (code: string, mode: MemberRole) => {
    if (!user) throw new Error('Please sign in first.');
    try {
      const outcome =
        mode === 'admin'
          ? await joinGroupAsAdmin(user, code)
          : mode === 'doctor'
          ? await joinGroupAsDoctor(user, code)
          : mode === 'workstation'
          ? await joinGroupAsWorkstation(user, code)
          : await joinGroupAsVisitor(user, code);

      setShowScanner(false);
      setManualModal({ open: false, code: '', mode: 'visitor' });
      if (outcome.role === 'workstation') {
        setActiveGroup(null);
        setActiveGroupRole('workstation');
        setShowGroupsForVisitor(false);
      } else {
        setActiveGroupRole(outcome.role);
        setActiveGroup({
          groupId: outcome.groupId,
          role: outcome.role,
          groupName: outcome.groupName,
        });
      }
      const langForJoin: AppLang =
        outcome.role === 'admin' || outcome.role === 'doctor' || isOwner
          ? 'en'
          : effectiveGlobalLang;
      showToast(
        langForJoin === 'ar'
          ? outcome.alreadyMember
            ? `تم فتح ${outcome.groupName}`
            : `تم الانضمام إلى ${outcome.groupName} بصلاحية ${translateRole(outcome.role, 'ar')}`
          : outcome.alreadyMember
            ? `Opened ${outcome.groupName}`
            : `Joined ${outcome.groupName} as ${outcome.role}`
      );
    } catch (err) {
      throw new Error(extractFriendlyErrorMessage(err, 'Could not join lab group with that code.'));
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-[#F4F7F7] flex flex-col items-center justify-center gap-3 text-[#526669]">
        <div className="w-11 h-11 rounded-2xl bg-[#0B6A6C] flex items-center justify-center">
          <span className="text-white font-bold text-xl leading-none">+</span>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B6A6C]" />
          Loading LabPass...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthScreen
          loading={signingIn}
          error={authError}
          onSignIn={() => void handleGoogleSignIn()}
          onEmailSignIn={handleEmailSignIn}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <>
      {activeGroup ? (
        <GroupWorkspace
          user={user}
          groupId={activeGroup.groupId}
          initialRole={activeGroup.role}
          initialGroupName={activeGroup.groupName}
          unreadAnnouncements={unreadAnnouncements}
          visitorLang={visitorLang}
          currentProfile={currentProfile}
          onToggleLanguage={handleToggleVisitorLanguage}
          onEffectiveRoleChange={(nextRole) => setActiveGroupRole(nextRole)}
          onOpenAnnouncements={() =>
            handleOpenAnnouncements({
              groupId: activeGroup.groupId,
              groupName: activeGroup.groupName,
            })
          }
          onOpenGroupAnnouncements={(gid, gname) =>
            handleOpenAnnouncements({ groupId: gid, groupName: gname })
          }
          onOpenChangeRequests={(gid, gname) =>
            setChangeRequestsModal({ open: true, groupId: gid, groupName: gname })
          }
          onOpenOwnerAuditLog={(gid, gname) =>
            setAuditLogModal({ open: true, groupId: gid, groupName: gname })
          }
          onOpenProfileEditor={(role) =>
            setProfileModal({ open: true, role, required: false })
          }
          onBack={() => {
            setActiveGroup(null);
            setActiveGroupRole('visitor');
          }}
          onRemovedFromList={(name) =>
            showToast(
              effectiveGlobalLang === 'ar'
                ? `تمت إزالة ${name} من قائمتك`
                : `Removed ${name} from your list`
            )
          }
          onGroupDeleted={(name) => showToast(`Permanently deleted ${name}`)}
        />
      ) : !isOwner && !hasAdminMembership && !hasDoctorMembership && hasWorkstationMembership ? (
        <WorkstationHub
          user={user}
          memberships={memberships}
          loadingMemberships={loadingMemberships}
          lang={hubLang}
          onToggleLanguage={handleToggleVisitorLanguage}
          onOpenConnectGroup={() =>
            setManualModal({ open: true, code: '', mode: 'workstation' })
          }
          onSignOut={() => void handleSignOut()}
        />
      ) : !isOwner && !hasAdminMembership && !hasDoctorMembership && !showGroupsForVisitor ? (
        <PatientSearchHub
          user={user}
          memberships={memberships}
          loadingMemberships={loadingMemberships}
          unreadAnnouncements={unreadAnnouncements}
          lang={hubLang}
          onToggleLanguage={handleToggleVisitorLanguage}
          onOpenAnnouncements={() => handleOpenAnnouncements(null)}
          onOpenGroupsList={() => setShowGroupsForVisitor(true)}
          onOpenScanner={() => setShowScanner(true)}
          onOpenEnterCode={() =>
            setManualModal({ open: true, code: '', mode: 'visitor' })
          }
          onSignOut={() => void handleSignOut()}
        />
      ) : (
        <GroupsHub
          user={user}
          currentProfile={currentProfile}
          memberships={memberships}
          loading={loadingMemberships}
          error={membershipsError}
          unreadAnnouncements={unreadAnnouncements}
          openRequestsCount={openRequestsCount}
          lang={hubLang}
          showLanguageToggle={canToggleLangOnHub}
          onToggleLanguage={handleToggleVisitorLanguage}
          onOpenAnnouncements={() => handleOpenAnnouncements(null)}
          onOpenAuditLog={() => setAuditLogModal({ open: true })}
          onOpenChangeRequests={() => setChangeRequestsModal({ open: true })}
          onBackToSearch={
            canToggleLangOnHub ? () => setShowGroupsForVisitor(false) : undefined
          }
          onOpenProfile={
            isOwner
              ? () => setProfileModal({ open: true, role: 'owner', required: false })
              : undefined
          }
          onSelectGroup={(groupId, role, groupName) => {
            setActiveGroupRole(role);
            setActiveGroup({ groupId, role, groupName });
          }}
          onOpenScanner={() => setShowScanner(true)}
          onOpenEnterCode={() =>
            setManualModal({ open: true, code: '', mode: 'visitor' })
          }
          onSignOut={() => void handleSignOut()}
        />
      )}

      {showScanner && (
        <ScannerModal
          lang={effectiveGlobalLang}
          onClose={() => setShowScanner(false)}
          onJoinCode={handleJoinWithCode}
          onSwitchToManual={(code = '', mode = 'visitor') => {
            setShowScanner(false);
            setManualModal({ open: true, code, mode });
          }}
        />
      )}

      {manualModal.open && (
        <EnterCodeModal
          initialCode={manualModal.code}
          initialMode={manualModal.mode}
          lang={effectiveGlobalLang}
          onClose={() => setManualModal({ open: false, code: '', mode: 'visitor' })}
          onSubmit={handleJoinWithCode}
        />
      )}

      {showAnnouncements && (
        <AnnouncementsModal
          user={user}
          announcements={visibleAnnouncements}
          loading={loadingAnnouncements}
          error={announcementsError}
          lang={effectiveGlobalLang}
          activeGroupId={announcementScope?.groupId}
          activeGroupName={announcementScope?.groupName}
          availableGroups={memberships}
          onClose={() => {
            setShowAnnouncements(false);
            setAnnouncementScope(null);
          }}
        />
      )}

      {auditLogModal.open && isOwner && (
        <AuditLogModal
          groupId={auditLogModal.groupId}
          groupName={auditLogModal.groupName}
          allGroupIds={memberships.map((m) => m.groupId)}
          onClose={() => setAuditLogModal({ open: false })}
        />
      )}

      {changeRequestsModal.open && (
        <ChangeRequestsModal
          user={user}
          isOwner={isOwner}
          groupId={changeRequestsModal.groupId}
          groupName={changeRequestsModal.groupName}
          profile={currentProfile}
          onClose={() => setChangeRequestsModal({ open: false })}
        />
      )}

      {profileModal.open && (
        <ProfileOnboardingModal
          user={user}
          role={profileModal.role}
          existing={currentProfile}
          required={profileModal.required}
          onSaved={(saved) => {
            setCurrentProfile(saved);
            setProfileModal({ open: false, role: profileModal.role, required: false });
            showToast('Profile saved.');
          }}
          onClose={
            profileModal.required
              ? undefined
              : () => setProfileModal({ open: false, role: profileModal.role, required: false })
          }
        />
      )}

      {liveAlert && (
        <button
          type="button"
          dir={effectiveGlobalLang === 'ar' ? 'rtl' : 'ltr'}
          lang={effectiveGlobalLang}
          onClick={() => handleOpenAnnouncements(null)}
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[85] w-[calc(100%-2rem)] max-w-sm bg-white border border-[#DDE5E5] rounded-2xl p-3.5 shadow-xl flex items-start gap-3 text-start cursor-pointer"
        >
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              liveAlert.priority === 'URGENT'
                ? 'bg-[#FDECEC] text-[#B91C1C]'
                : liveAlert.priority === 'IMPORTANT'
                ? 'bg-[#FEF5E7] text-[#B45309]'
                : 'bg-[#E8F3F3] text-[#0B6A6C]'
            }`}
          >
            <Bell className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-[#526669]">
              {tGlobal.newAnnouncement} · {translatePriority(liveAlert.priority, effectiveGlobalLang)}
            </p>
            <p className="text-sm font-semibold text-[#112426] truncate">
              {liveAlert.title}
            </p>
          </div>
        </button>
      )}

      {toast && !liveAlert && (
        <div
          dir={effectiveGlobalLang === 'ar' ? 'rtl' : 'ltr'}
          lang={effectiveGlobalLang}
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[80] bg-[#112426] text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg whitespace-nowrap pointer-events-none"
        >
          {toast}
        </div>
      )}

      <OfflineIndicator lang={effectiveGlobalLang} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LabPassApp />
    </ErrorBoundary>
  );
}
