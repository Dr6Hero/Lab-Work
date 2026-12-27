import { useRef, useState } from 'react';
import { EmailAuthProvider, linkWithCredential, updatePassword, type User } from 'firebase/auth';
import { Camera, Loader2, Lock, Stethoscope, User as UserIcon, X } from 'lucide-react';
import type { PublicProfile } from '../types';
import { savePublicProfile } from '../services/collabService';
import { extractFriendlyErrorMessage } from '../lib/firebase';
import { cleanUsername, compressAvatarToBase64, getInitials, toImageDataUrl } from '../lib/utils';

interface ProfileOnboardingModalProps {
  user: User;
  role: 'owner' | 'admin' | 'doctor';
  existing?: PublicProfile | null;
  required?: boolean;
  onSaved: (profile: PublicProfile) => void;
  onClose?: () => void;
}

export function ProfileOnboardingModal({
  user,
  role,
  existing,
  required = false,
  onSaved,
  onClose,
}: ProfileOnboardingModalProps) {
  const isDoctor = role === 'doctor';
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState(
    existing?.displayName || user.displayName || ''
  );
  const [username, setUsername] = useState(existing?.username || '');
  const [jobTitle, setJobTitle] = useState(
    existing?.jobTitle || (role === 'owner' ? 'LabPass Owner' : '')
  );
  const [specialty, setSpecialty] = useState(existing?.specialty || '');
  const [graduationYear, setGraduationYear] = useState(existing?.graduationYear || '');
  const [university, setUniversity] = useState(existing?.university || '');
  const [photoBase64, setPhotoBase64] = useState(existing?.photoBase64 || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    try {
      const b64 = await compressAvatarToBase64(file);
      setPhotoBase64(b64);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process image.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanedUser = cleanUsername(username);
    if (cleanedUser.length < 3) {
      setError('Username must be at least 3 characters (letters, numbers, dot, underscore).');
      return;
    }
    if (!displayName.trim() || !jobTitle.trim()) {
      setError('Full name and job title are required.');
      return;
    }
    if (role === 'admin' && displayName.trim().split(/\s+/).filter(Boolean).length < 3) {
      setError('Please enter the full triple name (first, father, and grandfather name).');
      return;
    }
    if (isDoctor && (!specialty.trim() || !graduationYear.trim() || !university.trim())) {
      setError('Specialty, graduation year, and college/university are required for doctors.');
      return;
    }
    if (newPassword || confirmPassword) {
      if (newPassword.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSaving(true);
    try {
      // Optional secure Firebase Auth password setup/update (NEVER stored in Firestore!)
      if (newPassword && user.email) {
        try {
          if (hasPasswordProvider) {
            await updatePassword(user, newPassword);
          } else {
            const cred = EmailAuthProvider.credential(user.email, newPassword);
            await linkWithCredential(user, cred);
          }
        } catch (authErr) {
          const code = (authErr as { code?: string })?.code || '';
          if (code === 'auth/requires-recent-login') {
            throw new Error('For security, please sign out and sign in again before setting a password.');
          }
          if (code === 'auth/operation-not-allowed') {
            throw new Error('Enable Email/Password sign-in in Firebase Authentication Console to set a doctor password.');
          }
          throw authErr;
        }
      }

      const saved = await savePublicProfile(
        user,
        {
          displayName,
          username: cleanedUser,
          role,
          jobTitle,
          specialty: isDoctor ? specialty : undefined,
          graduationYear: isDoctor ? graduationYear : undefined,
          university: isDoctor ? university : undefined,
          photoBase64: photoBase64 || undefined,
        },
        existing?.usernameLower
      );
      onSaved(saved);
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not save profile.'));
    } finally {
      setSaving(false);
    }
  };

  const avatarSrc = photoBase64 ? toImageDataUrl(photoBase64, 'image/jpeg') : '';

  return (
    <div
      dir="ltr"
      lang="en"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#112426]/60 backdrop-blur-sm p-0 sm:p-4"
      onClick={() => !required && !saving && onClose?.()}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-[#DDE5E5] shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E9EFEF] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] flex items-center justify-center">
              {isDoctor ? <Stethoscope className="w-4 h-4" /> : <UserIcon className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-[#112426]">
                {existing
                  ? 'Edit Profile'
                  : isDoctor
                  ? 'Complete Doctor Profile'
                  : role === 'owner'
                  ? 'Set Owner Profile'
                  : 'Complete Admin Profile'}
              </h2>
              <p className="text-xs text-[#526669]">
                {isDoctor
                  ? 'Visible to patients when you write a report (your email stays hidden).'
                  : role === 'owner'
                  ? 'Shown as your @username across LabPass (your email stays hidden).'
                  : 'Required for co-admin identification inside your lab groups (your email stays hidden).'}
              </p>
            </div>
          </div>
          {!required && onClose && (
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Close"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#526669] hover:bg-[#F4F7F7] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form
          id="profile-onboarding-form"
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto px-5 py-5 space-y-4"
        >
          {/* Avatar Upload */}
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt="Profile preview"
                  className="w-16 h-16 rounded-full object-cover border border-[#DDE5E5]"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-[#E8F3F3] text-[#0B6A6C] text-lg font-bold flex items-center justify-center">
                  {getInitials(displayName || 'DR')}
                </div>
              )}
              {uploadingPhoto && (
                <div className="absolute inset-0 rounded-full bg-black/45 flex items-center justify-center">
                  <Loader2 className="w-4 h-4 text-white animate-spin" />
                </div>
              )}
            </div>
            <div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handlePhotoPick(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingPhoto || saving}
                onClick={() => fileRef.current?.click()}
                className="min-h-[40px] px-4 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                {avatarSrc ? 'Change photo (optional)' : 'Upload photo (optional)'}
              </button>
              <p className="mt-1 text-[11px] text-[#6E8285]">Optional — initials show if skipped.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-semibold text-[#112426] mb-1">
                {role === 'admin' ? 'Full triple name *' : 'Full name *'}
              </label>
              <input
                id="prof-name"
                type="text"
                required
                maxLength={120}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={isDoctor ? 'Dr. Ali Hassan' : 'e.g., Ali Hassan Mohammed'}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DDE5E5] text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
              />
              {role === 'admin' && (
                <p className="mt-1 text-[11px] text-[#6E8285]">First, father, and grandfather name.</p>
              )}
            </div>

            <div>
              <label htmlFor="prof-username" className="block text-xs font-semibold text-[#112426] mb-1">
                Username (@tag) *
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-[#6E8285]">
                  @
                </span>
                <input
                  id="prof-username"
                  type="text"
                  required
                  maxLength={32}
                  value={username}
                  onChange={(e) => setUsername(cleanUsername(e.target.value))}
                  placeholder="dr.alihassan"
                  className="w-full min-h-[44px] pl-7 pr-3.5 rounded-xl border border-[#DDE5E5] font-mono text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="prof-job" className="block text-xs font-semibold text-[#112426] mb-1">
              Job Title *
            </label>
            <input
              id="prof-job"
              type="text"
              required
              maxLength={100}
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder={isDoctor ? 'e.g., Senior Resident / Consultant' : 'e.g., Lab Technician'}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DDE5E5] text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
            />
          </div>

          {isDoctor && (
            <>
              <div>
                <label htmlFor="prof-spec" className="block text-xs font-semibold text-[#112426] mb-1">
                  Specialty *
                </label>
                <input
                  id="prof-spec"
                  type="text"
                  required
                  maxLength={100}
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  placeholder="e.g., Hematology / Internal Medicine"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DDE5E5] text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="prof-year" className="block text-xs font-semibold text-[#112426] mb-1">
                    Graduation Year *
                  </label>
                  <input
                    id="prof-year"
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={10}
                    value={graduationYear}
                    onChange={(e) => setGraduationYear(e.target.value)}
                    placeholder="e.g., 2019"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DDE5E5] font-mono text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
                  />
                </div>
                <div>
                  <label htmlFor="prof-uni" className="block text-xs font-semibold text-[#112426] mb-1">
                    College / University *
                  </label>
                  <input
                    id="prof-uni"
                    type="text"
                    required
                    maxLength={120}
                    value={university}
                    onChange={(e) => setUniversity(e.target.value)}
                    placeholder="e.g., College of Medicine"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DDE5E5] text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
                  />
                </div>
              </div>

              {/* Secure Password Section (Firebase Auth ONLY, never stored in Firestore) */}
              <div className="pt-3 border-t border-[#E9EFEF] space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#112426]">
                  <Lock className="w-3.5 h-3.5 text-[#0B6A6C]" />
                  <span>
                    {hasPasswordProvider ? 'Change login password (optional)' : 'Set login password (optional)'}
                  </span>
                </div>
                <p className="text-[11px] text-[#6E8285] leading-relaxed">
                  Stored securely in Firebase Authentication so you can also sign in directly with your email and password.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="password"
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (min 6)"
                    autoComplete="new-password"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DDE5E5] text-sm text-[#112426] focus:outline-none focus:border-[#0B6A6C]"
                  />
                  <input
                    type="password"
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm password"
                    autoComplete="new-password"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DDE5E5] text-sm text-[#112426] focus:outline-none focus:border-[#0B6A6C]"
                  />
                </div>
              </div>
            </>
          )}

          {error && (
            <p className="text-xs text-[#B91C1C] bg-[#FDECEC] p-3 rounded-xl" role="alert">
              {error}
            </p>
          )}
        </form>

        <div className="px-5 py-4 pb-safe border-t border-[#E9EFEF] bg-white flex items-center gap-3 shrink-0">
          {!required && onClose && (
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="flex-1 min-h-[46px] rounded-xl bg-[#F4F7F7] text-[#112426] text-sm font-semibold hover:bg-[#E7EDED] cursor-pointer"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            form="profile-onboarding-form"
            disabled={saving || uploadingPhoto}
            className="flex-1 min-h-[46px] rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Save Profile
          </button>
        </div>
      </div>
    </div>
  );
}
