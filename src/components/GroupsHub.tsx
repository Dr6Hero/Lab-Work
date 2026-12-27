import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ChevronRight,
  History,
  KeyRound,
  Loader2,
  LogOut,
  MessageSquare,
  Monitor,
  Plus,
  QrCode,
  Search,
  Shield,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_MAX_ADMINS,
  MAX_ALLOWED_ADMINS,
  type MemberRole,
  type Membership,
  type PublicProfile,
} from '../types';
import { createLabGroup } from '../services/labpassService';
import { extractFriendlyErrorMessage } from '../lib/firebase';
import { getInitials, isVerifiedOwner, toImageDataUrl } from '../lib/utils';
import { getTranslations, translateRole, type AppLang } from '../lib/i18n';
import { PWAInstallButton } from './PWAInstall';
import { NotificationBellButton } from './NotificationBellButton';
import { LanguageToggleButton } from './LanguageToggleButton';
import { WebsiteQrCard } from './WebsiteQrCard';

interface GroupsHubProps {
  user: User;
  currentProfile?: PublicProfile | null;
  memberships: Membership[];
  loading: boolean;
  error: string | null;
  unreadAnnouncements: number;
  openRequestsCount?: number;
  lang: AppLang;
  showLanguageToggle: boolean;
  onToggleLanguage: () => void;
  onOpenAnnouncements: () => void;
  onOpenAuditLog?: () => void;
  onOpenChangeRequests?: () => void;
  onBackToSearch?: () => void;
  onOpenProfile?: () => void;
  onSelectGroup: (groupId: string, roleHint: MemberRole, nameHint: string) => void;
  onOpenScanner: () => void;
  onOpenEnterCode: () => void;
  onSignOut: () => void;
}

export function GroupsHub({
  user,
  currentProfile,
  memberships,
  loading,
  error,
  unreadAnnouncements,
  openRequestsCount = 0,
  lang,
  showLanguageToggle,
  onToggleLanguage,
  onOpenAnnouncements,
  onOpenAuditLog,
  onOpenChangeRequests,
  onBackToSearch,
  onOpenProfile,
  onSelectGroup,
  onOpenScanner,
  onOpenEnterCode,
  onSignOut,
}: GroupsHubProps) {
  const canCreateGroup = isVerifiedOwner(user);
  const displayLabel = (currentProfile?.displayName || user.displayName || '').trim();
  const avatarSrc = currentProfile?.photoBase64
    ? toImageDataUrl(currentProfile.photoBase64, 'image/jpeg')
    : '';
  const effectiveLang: AppLang = showLanguageToggle ? lang : 'en';
  const t = getTranslations(effectiveLang);

  const [showCreate, setShowCreate] = useState(false);
  const [showWebsiteQr, setShowWebsiteQr] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [maxAdmins, setMaxAdmins] = useState(String(DEFAULT_MAX_ADMINS));
  const [allowDoctors, setAllowDoctors] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreateGroup) return;
    const parsedMax = Math.round(Number(maxAdmins));
    if (!Number.isFinite(parsedMax) || parsedMax < 1 || parsedMax > MAX_ALLOWED_ADMINS) {
      setCreateError(`Max admins must be between 1 and ${MAX_ALLOWED_ADMINS}.`);
      return;
    }
    setCreateError(null);
    setCreating(true);
    try {
      const created = await createLabGroup(user, groupName, groupDesc, {
        maxAdmins: parsedMax,
        allowDoctors,
      });
      setGroupName('');
      setGroupDesc('');
      setMaxAdmins(String(DEFAULT_MAX_ADMINS));
      setAllowDoctors(true);
      setShowCreate(false);
      onSelectGroup(created.id, 'admin', created.name);
    } catch (err) {
      setCreateError(extractFriendlyErrorMessage(err, 'Could not create lab group.'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      dir={t.isAr ? 'rtl' : 'ltr'}
      lang={effectiveLang}
      className="min-h-dvh bg-[#F4F7F7] flex flex-col pt-safe pb-safe"
    >
      {/* Compact single-row header */}
      <header className="sticky top-0 z-30 bg-white/92 backdrop-blur-md border-b border-[#DDE5E5]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-[#0B6A6C] flex items-center justify-center">
              <span className="text-white font-bold text-sm leading-none">+</span>
            </div>
            <span className="text-base font-bold tracking-tight text-[#112426] whitespace-nowrap">
              LabPass
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onBackToSearch && (
              <button
                type="button"
                onClick={onBackToSearch}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg text-xs font-semibold text-[#0B6A6C] bg-[#E8F3F3] hover:bg-[#d7ebeb] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{t.isAr ? 'البحث' : 'Search'}</span>
              </button>
            )}
            {showLanguageToggle && (
              <LanguageToggleButton lang={effectiveLang} onToggle={onToggleLanguage} />
            )}
            <NotificationBellButton
              unreadCount={unreadAnnouncements}
              onClick={onOpenAnnouncements}
              lang={effectiveLang}
            />
            <PWAInstallButton lang={effectiveLang} />
            <button
              type="button"
              onClick={onSignOut}
              aria-label={t.signOut}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-xs font-medium text-[#526669] hover:text-[#112426] hover:bg-[#F4F7F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4 rtl:rotate-180" />
              <span className="hidden sm:inline">{t.signOut}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* Account greeting */}
        <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-full bg-[#E8F3F3] text-[#0B6A6C] font-semibold text-sm flex items-center justify-center shrink-0 overflow-hidden border border-[#DDE5E5]">
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={displayLabel || 'Profile'}
                  className="w-full h-full object-cover"
                />
              ) : (
                getInitials(displayLabel || 'LP')
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#112426] truncate">
                {t.isAr
                  ? t.hubGreeting(displayLabel || 'بك')
                  : 'Your lab groups'}
              </h1>
              <div className="text-xs sm:text-sm text-[#526669] truncate flex items-center gap-1.5 flex-wrap">
                {currentProfile?.username ? (
                  <span dir="ltr" className="font-medium text-[#112426]">
                    @{currentProfile.username}
                  </span>
                ) : (
                  <span>{displayLabel || (t.isAr ? 'مستخدم مسجل' : 'LabPass User')}</span>
                )}
                {canCreateGroup && (
                  <>
                    <span>·</span>
                    <span className="text-[#0B6A6C] font-semibold">Owner</span>
                  </>
                )}
                {canCreateGroup && onOpenProfile && (
                  <>
                    <span>·</span>
                    <button
                      type="button"
                      onClick={onOpenProfile}
                      className="text-xs font-medium text-[#0B6A6C] hover:underline cursor-pointer"
                    >
                      {currentProfile?.username ? 'Edit profile' : 'Set @username'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {canCreateGroup && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenChangeRequests && (
                <button
                  type="button"
                  onClick={onOpenChangeRequests}
                  className="relative inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-white border border-[#DDE5E5] text-[#112426] text-xs font-semibold hover:bg-[#F8FAFA] transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4 text-[#0B6A6C]" />
                  Requests
                  {openRequestsCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#B45309] text-white text-[10px] font-bold flex items-center justify-center">
                      {openRequestsCount}
                    </span>
                  )}
                </button>
              )}
              {onOpenAuditLog && (
                <button
                  type="button"
                  onClick={onOpenAuditLog}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-white border border-[#DDE5E5] text-[#112426] text-xs font-semibold hover:bg-[#F8FAFA] transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <History className="w-4 h-4 text-[#0B6A6C]" />
                  Audit Log
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowWebsiteQr(true)}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 rounded-xl bg-white border border-[#0B6A6C]/35 text-[#0B6A6C] text-xs font-semibold hover:bg-[#E8F3F3] active:scale-[0.99] transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                Website QR
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateError(null);
                  setShowCreate(true);
                }}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0B6A6C] text-white text-xs sm:text-sm font-semibold hover:bg-[#085456] active:scale-[0.99] transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Create Lab Group
              </button>
            </div>
          )}
        </section>

        {/* Primary Join Actions */}
        <section className="mt-6 grid grid-cols-2 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={onOpenScanner}
            className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4 p-4 sm:p-5 bg-white border border-[#DDE5E5] rounded-2xl text-start hover:border-[#0B6A6C]/40 active:scale-[0.99] transition-all cursor-pointer min-h-[84px]"
          >
            <div className="w-10 h-10 rounded-xl bg-[#0B6A6C] text-white flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="block text-sm font-semibold text-[#112426]">
                {t.scanQrTitle}
              </span>
              <span className="block mt-0.5 text-xs text-[#526669]">
                {t.scanQrSub}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenEnterCode}
            className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4 p-4 sm:p-5 bg-white border border-[#DDE5E5] rounded-2xl text-start hover:border-[#0B6A6C]/40 active:scale-[0.99] transition-all cursor-pointer min-h-[84px]"
          >
            <div className="w-10 h-10 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="block text-sm font-semibold text-[#112426]">
                {t.enterCodeTitle}
              </span>
              <span className="block mt-0.5 text-xs text-[#526669]">
                {t.enterCodeSub}
              </span>
            </div>
          </button>
        </section>

        {/* Groups List */}
        <section className="mt-8">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#112426]">
              {t.joinedGroupsHeading}
            </h2>
            {!loading && memberships.length > 0 && (
              <span className="text-xs font-medium text-[#6E8285] tabular-nums">
                {t.groupCount(memberships.length)}
              </span>
            )}
          </div>

          {error && (
            <div className="mb-4 p-4 bg-[#FDECEC] border border-[#F5C6C6] rounded-xl text-sm text-[#B91C1C]" role="alert">
              {error}
            </div>
          )}

          {loading ? (
            <div className="bg-white border border-[#DDE5E5] rounded-2xl p-10 flex flex-col items-center justify-center gap-3 text-[#526669]">
              <Loader2 className="w-5 h-5 animate-spin text-[#0B6A6C]" />
              <span className="text-sm">{t.loadingGroups}</span>
            </div>
          ) : memberships.length === 0 ? (
            <div className="bg-white border border-[#DDE5E5] rounded-2xl p-8 sm:p-10 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#E8F3F3] text-[#0B6A6C] flex items-center justify-center mx-auto mb-3">
                <Users className="w-6 h-6" />
              </div>
              <h3 className="text-base font-semibold text-[#112426]">
                {t.noGroupsTitle}
              </h3>
              <p className="mt-1.5 text-sm text-[#526669] max-w-sm mx-auto leading-relaxed">
                {canCreateGroup
                  ? 'Scan a pass, enter a code, or create your first lab group to begin uploading results.'
                  : t.noGroupsSub}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onOpenScanner}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] transition-colors cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                  {t.scanQrTitle}
                </button>
                <button
                  type="button"
                  onClick={onOpenEnterCode}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#F4F7F7] text-[#112426] text-sm font-semibold hover:bg-[#E8EEEE] transition-colors cursor-pointer"
                >
                  {t.enterCodeTitle}
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {memberships.map((m) => {
                const isAdmin = m.role === 'admin';
                const isDoctor = m.role === 'doctor';
                const isWorkstation = m.role === 'workstation';
                return (
                  <button
                    key={m.groupId}
                    type="button"
                    onClick={() => onSelectGroup(m.groupId, m.role, m.groupName)}
                    className="group flex items-center gap-4 p-4 bg-white border border-[#DDE5E5] rounded-2xl text-start hover:border-[#0B6A6C]/50 active:scale-[0.995] transition-all cursor-pointer min-h-[76px]"
                  >
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                        isAdmin
                          ? 'bg-[#0B6A6C] text-white'
                          : isDoctor
                          ? 'bg-white border-2 border-[#0B6A6C] text-[#0B6A6C]'
                          : isWorkstation
                          ? 'bg-[#112426] text-white'
                          : 'bg-[#E8F3F3] text-[#0B6A6C]'
                      }`}
                    >
                      {isAdmin ? (
                        <Shield className="w-5 h-5" />
                      ) : isDoctor ? (
                        <Stethoscope className="w-5 h-5" />
                      ) : isWorkstation ? (
                        <Monitor className="w-5 h-5" />
                      ) : (
                        <Users className="w-5 h-5" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="text-[15px] font-semibold text-[#112426] truncate">
                        {m.groupName}
                      </p>
                      <p className="mt-0.5 text-xs text-[#526669] flex items-center gap-1.5 flex-wrap">
                        <span className={isAdmin || isDoctor || isWorkstation ? 'text-[#0B6A6C] font-semibold' : ''}>
                          {translateRole(m.role, effectiveLang)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span dir="ltr" className="font-mono tabular-nums">{m.joinCode}</span>
                      </p>
                    </div>

                    <ChevronRight className="w-5 h-5 text-[#9AAAB0] group-hover:text-[#0B6A6C] transition-colors shrink-0 rtl:rotate-180" />
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <footer className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 border-t border-[#DDE5E5] mt-8">
        <p className="text-xs text-[#6E8285] text-center sm:text-start">
          {t.copyright}
        </p>
      </footer>

      {/* Create Lab Group Sheet (Exclusive Owner ONLY, locked to English LTR) */}
      {showCreate && canCreateGroup && (
        <div
          dir="ltr"
          lang="en"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#112426]/50 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => !creating && setShowCreate(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 pb-safe border border-[#DDE5E5] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-[#DDE5E5] rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-[#112426]">Create Lab Group</h2>
                <p className="mt-0.5 text-xs text-[#526669]">
                  A unique visitor QR pass and Code-128 barcode will be generated.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !creating && setShowCreate(false)}
                aria-label="Close modal"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#526669] hover:bg-[#F4F7F7] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreate(e)} className="mt-5 space-y-4">
              <div>
                <label htmlFor="group-name" className="block text-xs font-semibold text-[#112426] mb-1.5">
                  Lab group name
                </label>
                <input
                  id="group-name"
                  type="text"
                  required
                  maxLength={120}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="e.g., Meridian Hematology Lab"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#DDE5E5] bg-white text-sm text-[#112426] placeholder:text-[#8E9FA2] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
                />
              </div>

              <div>
                <label htmlFor="group-desc" className="block text-xs font-semibold text-[#112426] mb-1.5">
                  Description (optional)
                </label>
                <textarea
                  id="group-desc"
                  rows={2}
                  maxLength={500}
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  placeholder="Branch location, hours, or instructions for visitors."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DDE5E5] bg-white text-sm text-[#112426] placeholder:text-[#8E9FA2] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C] resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label htmlFor="group-max-admins" className="block text-xs font-semibold text-[#112426] mb-1.5">
                    Max admins (1–{MAX_ALLOWED_ADMINS})
                  </label>
                  <input
                    id="group-max-admins"
                    type="number"
                    min={1}
                    max={MAX_ALLOWED_ADMINS}
                    required
                    value={maxAdmins}
                    onChange={(e) => setMaxAdmins(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DDE5E5] bg-white font-mono text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
                  />
                </div>
                <label className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl border border-[#DDE5E5] bg-[#F8FAFA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowDoctors}
                    onChange={(e) => setAllowDoctors(e.target.checked)}
                    className="w-4 h-4 accent-[#0B6A6C]"
                  />
                  <span className="text-xs font-semibold text-[#112426]">
                    Allow Doctors
                  </span>
                </label>
              </div>

              {createError && (
                <p className="text-xs text-[#B91C1C]" role="alert">
                  {createError}
                </p>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  disabled={creating}
                  className="flex-1 min-h-[48px] rounded-xl bg-[#F4F7F7] text-[#112426] text-sm font-semibold hover:bg-[#E7EDED] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || !groupName.trim()}
                  className="flex-1 min-h-[48px] rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {creating && <Loader2 className="w-4 h-4 animate-spin" />}
                  Create group
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Exclusive Owner: Main Website QR Modal */}
      {canCreateGroup && showWebsiteQr && (
        <div
          dir="ltr"
          lang="en"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#112426]/50 backdrop-blur-sm p-4"
          onClick={() => setShowWebsiteQr(false)}
        >
          <div className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <WebsiteQrCard
              title="LabPass Website QR"
              subtitle="Opens the main site so anyone can join any lab section"
              onClose={() => setShowWebsiteQr(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
