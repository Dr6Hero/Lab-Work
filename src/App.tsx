/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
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
  joinGroupAsVisitor,
  subscribeAnnouncements,
  subscribeMemberships,
  upsertUserProfile,
} from './services/labpassService';
import type { Announcement, MemberRole, Membership } from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { GroupsHub } from './components/GroupsHub';
import { GroupWorkspace } from './components/GroupWorkspace';
import { ScannerModal } from './components/ScannerModal';
import { EnterCodeModal } from './components/EnterCodeModal';
import { AnnouncementsModal } from './components/AnnouncementsModal';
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

  const [activeGroup, setActiveGroup] = useState<ActiveGroupSelection | null>(null);
  const [activeGroupIsAdmin, setActiveGroupIsAdmin] = useState(false);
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
  const [lastSeenAnnouncementMs, setLastSeenAnnouncementMs] = useState(0);
  const [liveAlert, setLiveAlert] = useState<Announcement | null>(null);
  const initializedAnnouncementsRef = useRef(false);
  const prevTopAnnouncementIdRef = useRef<string | null>(null);
  const showAnnouncementsRef = useRef(false);
  showAnnouncementsRef.current = showAnnouncements;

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
      } else {
        setMemberships([]);
        setActiveGroup(null);
      }
    });

    return unsub;
  }, []);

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

  const unreadAnnouncements = useMemo(() => {
    if (!user || announcements.length === 0) return 0;
    return announcements.filter((a) => {
      const ts = getTimestampMillis(a.createdAt);
      // Treat freshly serverTimestamp-pending docs as unread until marked seen
      if (ts === 0) return true;
      return ts > lastSeenAnnouncementMs;
    }).length;
  }, [announcements, lastSeenAnnouncementMs, user]);

  const handleOpenAnnouncements = () => {
    setShowAnnouncements(true);
    setLiveAlert(null);
    if (!user) return;
    const newestMs = announcements.reduce(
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

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setActiveGroup(null);
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Could not sign out.'));
    }
  };

  const isOwner = user ? isVerifiedOwner(user) : false;
  const hasAdminMembership = memberships.some((m) => m.role === 'admin');
  const canToggleLangOnHub = Boolean(user) && !isOwner && !hasAdminMembership;
  const hubLang: AppLang = canToggleLangOnHub ? visitorLang : 'en';
  const effectiveGlobalLang: AppLang = activeGroup
    ? !activeGroupIsAdmin && !isOwner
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
          : await joinGroupAsVisitor(user, code);

      setShowScanner(false);
      setManualModal({ open: false, code: '', mode: 'visitor' });
      setActiveGroupIsAdmin(outcome.role === 'admin');
      setActiveGroup({
        groupId: outcome.groupId,
        role: outcome.role,
        groupName: outcome.groupName,
      });
      const langForJoin: AppLang =
        outcome.role === 'admin' || isOwner ? 'en' : effectiveGlobalLang;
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
          onToggleLanguage={handleToggleVisitorLanguage}
          onEffectiveRoleChange={(nextRole) =>
            setActiveGroupIsAdmin(nextRole === 'admin')
          }
          onOpenAnnouncements={handleOpenAnnouncements}
          onBack={() => {
            setActiveGroup(null);
            setActiveGroupIsAdmin(false);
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
      ) : (
        <GroupsHub
          user={user}
          memberships={memberships}
          loading={loadingMemberships}
          error={membershipsError}
          unreadAnnouncements={unreadAnnouncements}
          lang={hubLang}
          showLanguageToggle={canToggleLangOnHub}
          onToggleLanguage={handleToggleVisitorLanguage}
          onOpenAnnouncements={handleOpenAnnouncements}
          onSelectGroup={(groupId, role, groupName) => {
            setActiveGroupIsAdmin(role === 'admin');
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
          announcements={announcements}
          loading={loadingAnnouncements}
          error={announcementsError}
          lang={effectiveGlobalLang}
          onClose={() => setShowAnnouncements(false)}
        />
      )}

      {liveAlert && (
        <button
          type="button"
          dir={effectiveGlobalLang === 'ar' ? 'rtl' : 'ltr'}
          lang={effectiveGlobalLang}
          onClick={handleOpenAnnouncements}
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
