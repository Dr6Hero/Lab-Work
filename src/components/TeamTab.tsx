import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Loader2,
  Lock,
  Monitor,
  QrCode,
  Share2,
  Shield,
  Stethoscope,
  Trash2,
  Unlock,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  DEFAULT_MAX_ADMINS,
  MAX_ALLOWED_ADMINS,
  type GroupMember,
  type LabGroup,
  type PublicProfile,
} from '../types';
import {
  createAdminInvite,
  createDoctorInvite,
  createWorkstationInvite,
  demoteAdminToVisitor,
  promoteMemberToAdmin,
  removeGroupMember,
  revokeAdminInvite,
  revokeDoctorInvite,
  revokeWorkstationInvite,
  subscribeGroupMembers,
  updateGroupSettings,
} from '../services/labpassService';
import { fetchPublicProfilesByIds, logAuditEvent } from '../services/collabService';
import { extractFriendlyErrorMessage } from '../lib/firebase';
import {
  copyToClipboard,
  formatAdminPayload,
  formatDoctorPayload,
  formatWorkstationPayload,
  getInitials,
  isVerifiedOwner,
  shareText,
  toImageDataUrl,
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
  const [profilesByUid, setProfilesByUid] = useState<Record<string, PublicProfile>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<GroupMember | null>(null);

  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [generatingInvite, setGeneratingInvite] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [revokingInvite, setRevokingInvite] = useState(false);

  const [doctorInviteCode, setDoctorInviteCode] = useState<string | null>(null);
  const [generatingDoctorInvite, setGeneratingDoctorInvite] = useState(false);
  const [copiedDoctorInvite, setCopiedDoctorInvite] = useState(false);
  const [revokingDoctorInvite, setRevokingDoctorInvite] = useState(false);

  const [workstationInviteCode, setWorkstationInviteCode] = useState<string | null>(null);
  const [generatingWorkstationInvite, setGeneratingWorkstationInvite] = useState(false);
  const [copiedWorkstationInvite, setCopiedWorkstationInvite] = useState(false);
  const [revokingWorkstationInvite, setRevokingWorkstationInvite] = useState(false);

  const [maxAdminsInput, setMaxAdminsInput] = useState(String(group.maxAdmins || DEFAULT_MAX_ADMINS));
  const [allowDoctorsInput, setAllowDoctorsInput] = useState(group.allowDoctors !== false);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setMaxAdminsInput(String(group.maxAdmins || DEFAULT_MAX_ADMINS));
    setAllowDoctorsInput(group.allowDoctors !== false);
  }, [group.id, group.maxAdmins, group.allowDoctors]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsub = subscribeGroupMembers(
      group.id,
      (list) => {
        setMembers(list);
        setLoading(false);
        const staffIds = list
          .filter((m) => m.role === 'admin' || m.role === 'doctor')
          .map((m) => m.userId);
        if (staffIds.length > 0) {
          void fetchPublicProfilesByIds(staffIds).then((map) => setProfilesByUid(map));
        }
      },
      (err) => {
        setError(extractFriendlyErrorMessage(err, 'Could not load team members.'));
        setLoading(false);
      }
    );
    return unsub;
  }, [group.id]);

  const maxAdmins = group.maxAdmins || DEFAULT_MAX_ADMINS;
  const allowDoctors = group.allowDoctors !== false;
  const adminCount = group.adminCount || group.adminUids.length || 1;
  const canAddAdmin = adminCount < maxAdmins;
  const fillPct = Math.min(100, Math.round((adminCount / Math.max(1, maxAdmins)) * 100));
  const invitePayload = inviteCode ? formatAdminPayload(inviteCode) : '';
  const doctorInvitePayload = doctorInviteCode ? formatDoctorPayload(doctorInviteCode) : '';
  const workstationInvitePayload = workstationInviteCode
    ? formatWorkstationPayload(workstationInviteCode)
    : '';

  const showTempMessage = (msg: string) => {
    setActionMsg(msg);
    setTimeout(() => setActionMsg(null), 2600);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isExclusiveOwner) return;
    const parsedMax = Math.round(Number(maxAdminsInput));
    if (!Number.isFinite(parsedMax) || parsedMax < 1 || parsedMax > MAX_ALLOWED_ADMINS) {
      setError(`Max admins must be between 1 and ${MAX_ALLOWED_ADMINS}.`);
      return;
    }
    if (parsedMax < adminCount) {
      setError(`Cannot set max admins below current admin count (${adminCount}).`);
      return;
    }
    setSavingSettings(true);
    setError(null);
    try {
      await updateGroupSettings(user, group.id, {
        maxAdmins: parsedMax,
        allowDoctors: allowDoctorsInput,
      });
      await logAuditEvent(
        user,
        group.id,
        group.name,
        'owner',
        'SETTINGS_UPDATED',
        `Set max admins to ${parsedMax} and doctor access to ${allowDoctorsInput ? 'enabled' : 'disabled'}.`
      );
      showTempMessage('Group settings saved.');
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not save group settings.'));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleGenerateInvite = async () => {
    if (!isExclusiveOwner) return;
    setGeneratingInvite(true);
    setError(null);
    try {
      const code = await createAdminInvite(user, group);
      setInviteCode(code);
      await logAuditEvent(
        user,
        group.id,
        group.name,
        'owner',
        'ADMIN_INVITE_CREATED',
        `Created admin invite code ${code}.`,
        code
      );
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not create admin invite.'));
    } finally {
      setGeneratingInvite(false);
    }
  };

  const handleGenerateDoctorInvite = async () => {
    if (!isExclusiveOwner) return;
    setGeneratingDoctorInvite(true);
    setError(null);
    try {
      const code = await createDoctorInvite(user, group);
      setDoctorInviteCode(code);
      await logAuditEvent(
        user,
        group.id,
        group.name,
        'owner',
        'DOCTOR_INVITE_CREATED',
        `Created doctor invite code ${code}.`,
        code
      );
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not create doctor invite.'));
    } finally {
      setGeneratingDoctorInvite(false);
    }
  };

  const handleRevokeDoctorInvite = async () => {
    if (!isExclusiveOwner || !doctorInviteCode) return;
    setRevokingDoctorInvite(true);
    setError(null);
    try {
      await revokeDoctorInvite(doctorInviteCode);
      await logAuditEvent(
        user,
        group.id,
        group.name,
        'owner',
        'DOCTOR_INVITE_REVOKED',
        `Revoked doctor invite code ${doctorInviteCode}.`,
        doctorInviteCode
      );
      setDoctorInviteCode(null);
      showTempMessage('Doctor invite revoked.');
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not revoke doctor invite.'));
    } finally {
      setRevokingDoctorInvite(false);
    }
  };

  const handleCopyDoctorInvite = async () => {
    if (!doctorInviteCode) return;
    const ok = await copyToClipboard(doctorInviteCode);
    if (ok) {
      setCopiedDoctorInvite(true);
      setTimeout(() => setCopiedDoctorInvite(false), 1800);
    }
  };

  const handleShareDoctorInvite = async () => {
    if (!doctorInviteCode) return;
    const text = `Join ${group.name} as a Doctor on LabPass\nDoctor Invite Code: ${doctorInviteCode}\nQR Payload: ${doctorInvitePayload}`;
    const res = await shareText(`${group.name} — Doctor Invite`, text);
    if (res === 'copied') {
      showTempMessage('Doctor invite details copied.');
    }
  };

  const handleGenerateWorkstationInvite = async () => {
    if (!isExclusiveOwner) return;
    setGeneratingWorkstationInvite(true);
    setError(null);
    try {
      const code = await createWorkstationInvite(user, group);
      setWorkstationInviteCode(code);
      await logAuditEvent(
        user,
        group.id,
        group.name,
        'owner',
        'WORKSTATION_INVITE_CREATED',
        `Created lab laptop workstation invite code ${code}.`,
        code
      );
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not create workstation invite.'));
    } finally {
      setGeneratingWorkstationInvite(false);
    }
  };

  const handleRevokeWorkstationInvite = async () => {
    if (!isExclusiveOwner || !workstationInviteCode) return;
    setRevokingWorkstationInvite(true);
    setError(null);
    try {
      await revokeWorkstationInvite(workstationInviteCode);
      await logAuditEvent(
        user,
        group.id,
        group.name,
        'owner',
        'WORKSTATION_INVITE_REVOKED',
        `Revoked lab laptop workstation invite code ${workstationInviteCode}.`,
        workstationInviteCode
      );
      setWorkstationInviteCode(null);
      showTempMessage('Lab laptop invite revoked.');
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not revoke workstation invite.'));
    } finally {
      setRevokingWorkstationInvite(false);
    }
  };

  const handleCopyWorkstationInvite = async () => {
    if (!workstationInviteCode) return;
    const ok = await copyToClipboard(workstationInviteCode);
    if (ok) {
      setCopiedWorkstationInvite(true);
      setTimeout(() => setCopiedWorkstationInvite(false), 1800);
    }
  };

  const handleShareWorkstationInvite = async () => {
    if (!workstationInviteCode) return;
    const text = `Connect the Lab Laptop to ${group.name} on LabPass\nWorkstation Code: ${workstationInviteCode}\nQR Payload: ${workstationInvitePayload}`;
    const res = await shareText(`${group.name} — Lab Laptop Code`, text);
    if (res === 'copied') {
      showTempMessage('Lab laptop invite details copied.');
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
              Up to {maxAdmins} {maxAdmins === 1 ? 'admin' : 'admins'} for this lab group. Visitors are unlimited.
            </p>
          </div>
          <span className="font-mono text-sm font-bold text-[#0B6A6C] tabular-nums shrink-0">
            {adminCount}/{maxAdmins}
          </span>
        </div>

        {/* Dynamic capacity bar */}
        <div
          className="mt-4 h-2.5 w-full rounded-full bg-[#E6ECEC] overflow-hidden"
          role="progressbar"
          aria-valuenow={adminCount}
          aria-valuemin={0}
          aria-valuemax={maxAdmins}
          aria-label={`${adminCount} of ${maxAdmins} admin slots filled`}
        >
          <div
            className="h-full bg-[#0B6A6C] rounded-full transition-all"
            style={{ width: `${fillPct}%` }}
          />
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
                All {maxAdmins} admin slots are in use. Increase limit below if needed.
              </span>
            )}
          </div>
        ) : (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-[#F4F7F7] border border-[#E4EBEB] px-3.5 py-3 text-xs text-[#526669]">
            <Shield className="w-4 h-4 text-[#0B6A6C] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Only the app owner can manage admins, doctors, and group limits.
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

      {/* Owner-Only: Doctor Invite QR Card */}
      {isExclusiveOwner && (
        <section className="bg-white border border-[#DDE5E5] rounded-2xl p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#112426] flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-[#0B6A6C]" />
                Doctor access &amp; QR invite
              </h2>
              <p className="mt-0.5 text-xs text-[#526669]">
                Doctors use a separate invite code ({`LABPASS:D:...`}) and sign in with their own email &amp; password.
              </p>
            </div>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide shrink-0 ${
                allowDoctors ? 'bg-[#E8F3F3] text-[#0B6A6C]' : 'bg-[#F4F7F7] text-[#6E8285]'
              }`}
            >
              {allowDoctors ? 'ENABLED' : 'OFF'}
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!allowDoctors || generatingDoctorInvite}
              onClick={() => void handleGenerateDoctorInvite()}
              className="min-h-[46px] px-5 rounded-xl bg-white border border-[#0B6A6C]/45 text-[#0B6A6C] text-sm font-semibold hover:bg-[#E8F3F3] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {generatingDoctorInvite ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Stethoscope className="w-4 h-4" />
              )}
              {doctorInviteCode ? 'New Doctor Invite' : 'Create Doctor Invite'}
            </button>
            {!allowDoctors && (
              <span className="text-xs text-[#6E8285]">
                Turn on Doctor access in Owner Controls below first.
              </span>
            )}
          </div>

          {doctorInviteCode && (
            <div className="mt-5 pt-5 border-t border-[#E9EFEF]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#0B6A6C]">Active doctor invite</p>
                  <p className="font-mono text-lg font-bold tracking-wider text-[#112426] mt-0.5 tabular-nums">
                    {doctorInviteCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDoctorInviteCode(null)}
                  aria-label="Hide doctor invite card"
                  className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#526669] hover:bg-[#F4F7F7] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-4 flex flex-col sm:flex-row items-center gap-5">
                <div className="p-3 bg-white border border-[#0B6A6C]/30 rounded-2xl shrink-0">
                  <QRCodeSVG
                    value={doctorInvitePayload}
                    size={148}
                    level="M"
                    fgColor="#0B6A6C"
                    bgColor="#FFFFFF"
                  />
                </div>
                <div className="flex-1 w-full space-y-2.5 text-center sm:text-left">
                  <p className="font-mono text-xs text-[#526669] break-all">
                    {doctorInvitePayload}
                  </p>
                  <p className="text-xs text-[#6E8285] leading-relaxed">
                    Doctors scan this pass to view patient histories by date, write patient-visible reports, and discuss privately using @username mentions.
                  </p>
                  <div className="flex flex-wrap gap-2 justify-center sm:justify-start pt-1">
                    <button
                      type="button"
                      onClick={() => void handleCopyDoctorInvite()}
                      className="min-h-[42px] px-3.5 rounded-xl bg-[#F4F7F7] text-[#112426] text-xs font-semibold hover:bg-[#E7EDED] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedDoctorInvite ? <Check className="w-3.5 h-3.5 text-[#0D7A56]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedDoctorInvite ? 'Copied' : 'Copy code'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareDoctorInvite()}
                      className="min-h-[42px] px-3.5 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      Share
                    </button>
                    <button
                      type="button"
                      disabled={revokingDoctorInvite}
                      onClick={() => void handleRevokeDoctorInvite()}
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
      )}

      {/* Owner-Only: Lab Laptop Workstation Invite Card */}
      {isExclusiveOwner && (
        <section className="bg-white border border-[#DDE5E5] rounded-2xl p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#112426] flex items-center gap-2">
                <Monitor className="w-4 h-4 text-[#0B6A6C]" />
                Lab laptop workstation
              </h2>
              <p className="mt-0.5 text-xs text-[#526669]">
                Give the dedicated lab laptop a read-only search &amp; print code ({`LABPASS:W:...`}). Works even when visitor access is locked, with zero edit/delete or private doctor notes access.
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={generatingWorkstationInvite}
              onClick={() => void handleGenerateWorkstationInvite()}
              className="min-h-[46px] px-5 rounded-xl bg-white border border-[#0B6A6C]/45 text-[#0B6A6C] text-sm font-semibold hover:bg-[#E8F3F3] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {generatingWorkstationInvite ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Monitor className="w-4 h-4" />
              )}
              {workstationInviteCode ? 'New Lab Laptop Code' : 'Create Lab Laptop Code'}
            </button>
          </div>

          {workstationInviteCode && (
            <div className="mt-5 pt-5 border-t border-[#E9EFEF]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#0B6A6C]">Active workstation code</p>
                  <p className="font-mono text-lg font-bold tracking-wider text-[#112426] mt-0.5 tabular-nums">
                    {workstationInviteCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWorkstationInviteCode(null)}
                  aria-label="Hide workstation invite card"
                  className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#526669] hover:bg-[#F4F7F7] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-4 flex flex-col sm:flex-row items-center gap-5">
                <div className="p-3 bg-white border border-[#0B6A6C]/30 rounded-2xl shrink-0">
                  <QRCodeSVG
                    value={workstationInvitePayload}
                    size={148}
                    level="M"
                    fgColor="#112426"
                    bgColor="#FFFFFF"
                  />
                </div>
                <div className="flex-1 w-full space-y-2.5 text-center sm:text-left">
                  <p className="font-mono text-xs text-[#526669] break-all">
                    {workstationInvitePayload}
                  </p>
                  <p className="text-xs text-[#6E8285] leading-relaxed">
                    Sign in on the lab laptop via the <strong>Lab Laptop</strong> tab, then enter this code once to connect this lab group. Remove the workstation from Members below to revoke access immediately.
                  </p>
                  <div className="flex flex-wrap gap-2 justify-center sm:justify-start pt-1">
                    <button
                      type="button"
                      onClick={() => void handleCopyWorkstationInvite()}
                      className="min-h-[42px] px-3.5 rounded-xl bg-[#F4F7F7] text-[#112426] text-xs font-semibold hover:bg-[#E7EDED] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedWorkstationInvite ? <Check className="w-3.5 h-3.5 text-[#0D7A56]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedWorkstationInvite ? 'Copied' : 'Copy code'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareWorkstationInvite()}
                      className="min-h-[42px] px-3.5 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      Share
                    </button>
                    <button
                      type="button"
                      disabled={revokingWorkstationInvite}
                      onClick={() => void handleRevokeWorkstationInvite()}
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
      )}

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
              const isDoctor = m.role === 'doctor';
              const isWorkstation = m.role === 'workstation';
              const isBusy = busyUid === m.userId;
              const profile = profilesByUid[m.userId];
              const displayName = profile?.displayName || m.displayName;
              const avatarSrc = profile?.photoBase64
                ? toImageDataUrl(profile.photoBase64, 'image/jpeg')
                : '';

              return (
                <div
                  key={m.userId}
                  className="p-4 flex items-center justify-between gap-3 flex-wrap sm:flex-nowrap"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 overflow-hidden ${
                        isAdmin
                          ? 'bg-[#0B6A6C] text-white'
                          : isDoctor
                          ? 'bg-white border-2 border-[#0B6A6C] text-[#0B6A6C]'
                          : isWorkstation
                          ? 'bg-[#112426] text-white'
                          : 'bg-[#E8F3F3] text-[#0B6A6C]'
                      }`}
                    >
                      {avatarSrc ? (
                        <img src={avatarSrc} alt={displayName} className="w-full h-full object-cover" />
                      ) : isWorkstation ? (
                        <Monitor className="w-4 h-4" />
                      ) : (
                        getInitials(displayName)
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#112426] truncate">
                        {displayName}
                        {isSelf ? ' (You)' : ''}
                      </p>
                      <p className="text-xs text-[#526669] flex items-center gap-1.5 flex-wrap">
                        {isAdmin ? (
                          <Shield className="w-3 h-3 text-[#0B6A6C] shrink-0" />
                        ) : isDoctor ? (
                          <Stethoscope className="w-3 h-3 text-[#0B6A6C] shrink-0" />
                        ) : isWorkstation ? (
                          <Monitor className="w-3 h-3 text-[#112426] shrink-0" />
                        ) : (
                          <Users className="w-3 h-3 text-[#6E8285] shrink-0" />
                        )}
                        <span className={isAdmin || isDoctor || isWorkstation ? 'text-[#0B6A6C] font-medium' : ''}>
                          {isOwner
                            ? 'Owner · Admin'
                            : isAdmin
                            ? 'Admin'
                            : isDoctor
                            ? 'Doctor'
                            : isWorkstation
                            ? 'Lab Workstation (Read-only)'
                            : 'Visitor'}
                        </span>
                        {profile?.jobTitle && (
                          <>
                            <span className="text-[#9AA8AA]">·</span>
                            <span className="text-[#112426] font-medium truncate">{profile.jobTitle}</span>
                          </>
                        )}
                        {isDoctor && profile?.specialty && (
                          <>
                            <span className="text-[#9AA8AA]">·</span>
                            <span className="truncate">{profile.specialty}</span>
                          </>
                        )}
                        {profile?.username && (
                          <span className="font-mono text-[11px] text-[#6E8285]">
                            @{profile.username}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {!isOwner && !isSelf && (isExclusiveOwner || (!isAdmin && !isDoctor && !isWorkstation)) && (
                    <div className="flex items-center gap-2 shrink-0 ml-auto">
                      {isExclusiveOwner && !isDoctor && !isWorkstation && (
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
        <section dir="ltr" lang="en" className="bg-white border border-[#DDE5E5] rounded-2xl p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#112426]">Owner Controls</h3>
              <p className="mt-0.5 text-xs text-[#526669]">
                Configure admin capacity, doctor access, visitor lock, or delete this group.
              </p>
            </div>
            {group.isLocked && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF5E7] text-[#B45309] text-[10px] font-bold tracking-wide shrink-0">
                <Lock className="w-3 h-3" />
                LOCKED
              </span>
            )}
          </div>

          <form
            onSubmit={(e) => void handleSaveSettings(e)}
            className="p-4 rounded-xl bg-[#F8FAFA] border border-[#E4EBEB] space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label htmlFor="team-max-admins" className="block text-xs font-semibold text-[#112426] mb-1">
                  Max admins (1–{MAX_ALLOWED_ADMINS})
                </label>
                <input
                  id="team-max-admins"
                  type="number"
                  min={Math.max(1, adminCount)}
                  max={MAX_ALLOWED_ADMINS}
                  value={maxAdminsInput}
                  onChange={(e) => setMaxAdminsInput(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#DDE5E5] bg-white font-mono text-sm text-[#112426] focus:outline-none focus:border-[#0B6A6C]"
                />
              </div>

              <label className="flex items-center gap-2.5 min-h-[42px] px-3 rounded-xl border border-[#DDE5E5] bg-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowDoctorsInput}
                  onChange={(e) => setAllowDoctorsInput(e.target.checked)}
                  className="w-4 h-4 accent-[#0B6A6C]"
                />
                <span className="text-xs font-semibold text-[#112426]">
                  Allow Doctors in this group
                </span>
              </label>
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="min-h-[40px] px-4 rounded-xl bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] disabled:opacity-55 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {savingSettings && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Group Settings
            </button>
          </form>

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
