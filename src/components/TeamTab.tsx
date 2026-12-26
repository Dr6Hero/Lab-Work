import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Loader2,
  Lock,
  QrCode,
  Share2,
  Shield,
  Trash2,
  Unlock,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { MAX_ADMINS, type GroupMember, type LabGroup } from '../types';
import {
  createAdminInvite,
  demoteAdminToVisitor,
  promoteMemberToAdmin,
  removeGroupMember,
  revokeAdminInvite,
  subscribeGroupMembers,
} from '../services/labpassService';
import { extractFriendlyErrorMessage } from '../lib/firebase';
import {
  copyToClipboard,
  formatAdminPayload,
  getInitials,
  isVerifiedOwner,
  shareText,
} from '../lib/utils';

interface TeamTabProps {
  user: User;
  group: LabGroup;
  onRequestLockToggle?: () => void;
  onRequestDeleteGroup?: () => void;
}

export function TeamTab({
  user,
  group,
  onRequestLockToggle,
  onRequestDeleteGroup,
}: TeamTabProps) {
  const isExclusiveOwner = isVerifiedOwner(user);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<GroupMember | null>(null);

  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [generatingInvite, setGeneratingInvite] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [revokingInvite, setRevokingInvite] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsub = subscribeGroupMembers(
      group.id,
      (list) => {
        setMembers(list);
        setLoading(false);
      },
      (err) => {
        setError(extractFriendlyErrorMessage(err, 'Could not load team members.'));
        setLoading(false);
      }
    );
    return unsub;
  }, [group.id]);

  const adminCount = Math.min(group.adminCount || group.adminUids.length || 1, MAX_ADMINS);
  const canAddAdmin = adminCount < MAX_ADMINS;
  const invitePayload = inviteCode ? formatAdminPayload(inviteCode) : '';

  const showTempMessage = (msg: string) => {
    setActionMsg(msg);
    setTimeout(() => setActionMsg(null), 2600);
  };

  const handleGenerateInvite = async () => {
    if (!isExclusiveOwner) return;
    setGeneratingInvite(true);
    setError(null);
    try {
      const code = await createAdminInvite(user, group);
      setInviteCode(code);
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not create admin invite.'));
    } finally {
      setGeneratingInvite(false);
    }
  };

  const handleRevokeInvite = async () => {
    if (!isExclusiveOwner || !inviteCode) return;
    setRevokingInvite(true);
    setError(null);
    try {
      await revokeAdminInvite(inviteCode);
      setInviteCode(null);
      showTempMessage('Admin invite revoked.');
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not revoke admin invite.'));
    } finally {
      setRevokingInvite(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!inviteCode) return;
    const ok = await copyToClipboard(inviteCode);
    if (ok) {
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 1800);
    }
  };

  const handleShareInvite = async () => {
    if (!inviteCode) return;
    const text = `Join ${group.name} as an Admin on LabPass\nAdmin Invite Code: ${inviteCode}\nQR Payload: ${invitePayload}`;
    const res = await shareText(`${group.name} — Admin Invite`, text);
    if (res === 'copied') {
      showTempMessage('Invite details copied.');
    }
  };

  const handlePromote = async (member: GroupMember) => {
    if (!isExclusiveOwner) return;
    setBusyUid(member.userId);
    setError(null);
    try {
      await promoteMemberToAdmin(group, member);
      showTempMessage(`${member.displayName} promoted to admin.`);
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not promote member.'));
    } finally {
      setBusyUid(null);
    }
  };

  const handleDemote = async (member: GroupMember) => {
    if (!isExclusiveOwner) return;
    setBusyUid(member.userId);
    setError(null);
    try {
      await demoteAdminToVisitor(group, member);
      showTempMessage(`${member.displayName} moved to visitor.`);
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not demote admin.'));
    } finally {
      setBusyUid(null);
    }
  };

  const handleConfirmRemove = async () => {
    if (!confirmRemove) return;
    if (confirmRemove.role === 'admin' && !isExclusiveOwner) {
      setConfirmRemove(null);
      return;
    }
    setBusyUid(confirmRemove.userId);
    setError(null);
    try {
      await removeGroupMember(group, confirmRemove);
      showTempMessage(`${confirmRemove.displayName} removed from group.`);
      setConfirmRemove(null);
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not remove member.'));
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      {/* Admin Slots Overview & Invite Generator */}
      <section className="bg-white border border-[#DDE5E5] rounded-2xl p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#112426]">Admin capacity</h2>
            <p className="mt-0.5 text-xs text-[#526669]">
              Up to {MAX_ADMINS} admins per lab group. Visitors are unlimited.
            </p>
          </div>
          <span className="font-mono text-sm font-bold text-[#0B6A6C] tabular-nums shrink-0">
            {adminCount}/{MAX_ADMINS}
          </span>
        </div>

        {/* 5-segment slot bar */}
        <div className="mt-4 grid grid-cols-5 gap-2" aria-label={`${adminCount} of ${MAX_ADMINS} admin slots filled`}>
          {Array.from({ length: MAX_ADMINS }).map((_, idx) => (
            <div
              key={idx}
              className={`h-2.5 rounded-full transition-colors ${
                idx < adminCount ? 'bg-[#0B6A6C]' : 'bg-[#E6ECEC]'
              }`}
            />
          ))}
        </div>

        {isExclusiveOwner ? (
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!canAddAdmin || generatingInvite}
              onClick={() => void handleGenerateInvite()}
              className="min-h-[46px] px-5 rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {generatingInvite ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <QrCode className="w-4 h-4" />
              )}
              {inviteCode ? 'New Admin Invite' : 'Create Admin Invite'}
            </button>
            {!canAddAdmin && (
              <span className="text-xs text-[#B45309] font-medium">
                All {MAX_ADMINS} admin slots are in use.
              </span>
            )}
          </div>
        ) : (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-[#F4F7F7] border border-[#E4EBEB] px-3.5 py-3 text-xs text-[#526669]">
            <Shield className="w-4 h-4 text-[#0B6A6C] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Only the app owner can manage admins (creating admin invites, promoting visitors to admin, moving admins to visitor, or removing other admins).
            </p>
          </div>
        )}

        {/* Generated Admin Invite QR Card (Exclusive Owner only) */}
        {isExclusiveOwner && inviteCode && (
          <div className="mt-5 pt-5 border-t border-[#E9EFEF]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#0B6A6C]">Active admin invite</p>
                <p className="font-mono text-lg font-bold tracking-wider text-[#112426] mt-0.5 tabular-nums">
                  {inviteCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInviteCode(null)}
                aria-label="Hide invite card"
                className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#526669] hover:bg-[#F4F7F7] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-col sm:flex-row items-center gap-5">
              <div className="p-3 bg-white border border-[#E4EBEB] rounded-2xl shrink-0">
                <QRCodeSVG
                  value={invitePayload}
                  size={148}
                  level="M"
                  fgColor="#112426"
                  bgColor="#FFFFFF"
                />
              </div>

              <div className="flex-1 w-full space-y-2.5 text-center sm:text-left">
                <p className="font-mono text-xs text-[#526669] break-all">
                  {invitePayload}
                </p>
                <p className="text-xs text-[#6E8285] leading-relaxed">
                  Have the incoming teammate scan this QR code on LabPass iPhone or Android to join as an admin.
                </p>
                <div className="flex flex-wrap gap-2 justify-center sm:justify-start pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyInvite()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-[#F4F7F7] text-[#112426] text-xs font-semibold hover:bg-[#E7EDED] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedInvite ? <Check className="w-3.5 h-3.5 text-[#0D7A56]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedInvite ? 'Copied' : 'Copy code'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareInvite()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Share
                  </button>
                  <button
                    type="button"
                    disabled={revokingInvite}
                    onClick={() => void handleRevokeInvite()}
                    className="min-h-[42px] px-3.5 rounded-xl text-[#B91C1C] text-xs font-semibold hover:bg-[#FDECEC] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Revoke
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {actionMsg && (
        <div className="p-3 rounded-xl bg-[#ECF7F2] text-xs font-medium text-[#0D7A56]">
          {actionMsg}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-[#FDECEC] text-xs text-[#B91C1C]" role="alert">
          {error}
        </div>
      )}

      {/* Members Directory */}
      <section>
        <div className="flex items-baseline justify-between mb-2.5 px-1">
          <h3 className="text-sm font-semibold text-[#112426]">Members</h3>
          <span className="text-xs font-mono text-[#6E8285] tabular-nums">
            {members.length || group.memberCount} total
          </span>
        </div>

        {loading ? (
          <div className="bg-white border border-[#DDE5E5] rounded-2xl p-8 flex items-center justify-center gap-2 text-sm text-[#526669]">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B6A6C]" />
            Loading team...
          </div>
        ) : (
          <div className="bg-white border border-[#DDE5E5] rounded-2xl divide-y divide-[#EEF3F3] overflow-hidden">
            {members.map((m) => {
              const isOwner = m.userId === group.ownerId;
              const isSelf = m.userId === user.uid;
              const isAdmin = m.role === 'admin';
              const isBusy = busyUid === m.userId;

              return (
                <div
                  key={m.userId}
                  className="p-4 flex items-center justify-between gap-3 flex-wrap sm:flex-nowrap"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${
                        isAdmin ? 'bg-[#0B6A6C] text-white' : 'bg-[#E8F3F3] text-[#0B6A6C]'
                      }`}
                    >
                      {getInitials(m.displayName)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#112426] truncate">
                        {m.displayName}
                        {isSelf ? ' (You)' : ''}
                      </p>
                      <p className="text-xs text-[#526669] flex items-center gap-1.5">
                        {isAdmin ? (
                          <Shield className="w-3 h-3 text-[#0B6A6C]" />
                        ) : (
                          <Users className="w-3 h-3 text-[#6E8285]" />
                        )}
                        <span className={isAdmin ? 'text-[#0B6A6C] font-medium' : ''}>
                          {isOwner ? 'Owner · Admin' : isAdmin ? 'Admin' : 'Visitor'}
                        </span>
                      </p>
                    </div>
                  </div>

                  {!isOwner && !isSelf && (isExclusiveOwner || !isAdmin) && (
                    <div className="flex items-center gap-2 shrink-0 ml-auto">
                      {isExclusiveOwner && (
                        isAdmin ? (
                          <button
                            type="button"
                            disabled={isBusy || adminCount <= 1}
                            onClick={() => void handleDemote(m)}
                            className="min-h-[38px] px-3 rounded-lg bg-[#F4F7F7] text-[#112426] text-xs font-semibold hover:bg-[#E7EDED] disabled:opacity-45 inline-flex items-center gap-1 cursor-pointer"
                          >
                            {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowDown className="w-3.5 h-3.5" />}
                            Move to Visitor
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy || !canAddAdmin}
                            onClick={() => void handlePromote(m)}
                            className="min-h-[38px] px-3 rounded-lg bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] disabled:opacity-45 inline-flex items-center gap-1 cursor-pointer"
                          >
                            {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUp className="w-3.5 h-3.5" />}
                            Make Admin
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmRemove(m)}
                        aria-label={`Remove ${m.displayName}`}
                        className="min-h-[38px] min-w-[38px] rounded-lg text-[#6E8285] hover:text-[#B91C1C] hover:bg-[#FDECEC] flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <UserMinus className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Exclusive Owner Controls (hopehayder0@gmail.com ONLY) */}
      {isExclusiveOwner && (
        <section dir="ltr" lang="en" className="bg-white border border-[#DDE5E5] rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#112426]">Owner Controls</h3>
              <p className="mt-0.5 text-xs text-[#526669]">
                Temporarily lock visitor access or permanently delete this lab group.
              </p>
            </div>
            {group.isLocked && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF5E7] text-[#B45309] text-[10px] font-bold tracking-wide shrink-0">
                <Lock className="w-3 h-3" />
                LOCKED
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={onRequestLockToggle}
              className={`min-h-[46px] px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                group.isLocked
                  ? 'bg-[#0B6A6C] text-white hover:bg-[#085456]'
                  : 'bg-[#FEF5E7] text-[#B45309] border border-[#F2D3A0] hover:bg-[#FDEBC8]'
              }`}
            >
              {group.isLocked ? (
                <>
                  <Unlock className="w-4 h-4" />
                  Unlock Group
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  Lock Group
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onRequestDeleteGroup}
              className="min-h-[46px] px-4 rounded-xl bg-[#FDECEC] text-[#B91C1C] border border-[#F5C6C6] text-sm font-semibold hover:bg-[#FBD7D7] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              Delete Group Permanently
            </button>
          </div>
        </section>
      )}

      {/* Confirm Remove Member */}
      {confirmRemove && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#112426]/50 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => !busyUid && setConfirmRemove(null)}
        >
          <div
            className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl p-6 pb-safe border border-[#DDE5E5] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-[#112426]">Remove member?</h3>
            <p className="mt-2 text-sm text-[#526669]">
              <strong>{confirmRemove.displayName}</strong> will immediately lose access to {group.name}.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                disabled={Boolean(busyUid)}
                onClick={() => setConfirmRemove(null)}
                className="flex-1 min-h-[46px] rounded-xl bg-[#F4F7F7] text-sm font-semibold text-[#112426] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(busyUid)}
                onClick={() => void handleConfirmRemove()}
                className="flex-1 min-h-[46px] rounded-xl bg-[#B91C1C] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {busyUid && <Loader2 className="w-4 h-4 animate-spin" />}
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
