import { useEffect, useState } from 'react';
import { Award, Briefcase, GraduationCap, Loader2, ShieldCheck, Stethoscope, X } from 'lucide-react';
import type { PublicProfile } from '../types';
import { fetchPublicProfile } from '../services/collabService';
import { getInitials, toImageDataUrl } from '../lib/utils';
import { getTranslations, type AppLang } from '../lib/i18n';

interface PublicDoctorProfileModalProps {
  userId: string;
  fallbackName?: string;
  fallbackUsername?: string;
  fallbackJobTitle?: string;
  fallbackSpecialty?: string;
  fallbackPhotoBase64?: string;
  lang?: AppLang;
  onClose: () => void;
}

export function PublicDoctorProfileModal({
  userId,
  fallbackName,
  fallbackUsername,
  fallbackJobTitle,
  fallbackSpecialty,
  fallbackPhotoBase64,
  lang = 'en',
  onClose,
}: PublicDoctorProfileModalProps) {
  const t = getTranslations(lang);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      const fetched = await fetchPublicProfile(userId);
      if (active) {
        setProfile(fetched);
        setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [userId]);

  const name = profile?.displayName || fallbackName || (t.isAr ? 'طبيب' : 'Doctor');
  const username = profile?.username || fallbackUsername || '';
  const jobTitle = profile?.jobTitle || fallbackJobTitle || '';
  const specialty = profile?.specialty || fallbackSpecialty || '';
  const graduationYear = profile?.graduationYear || '';
  const university = profile?.university || '';
  const photoSrc = toImageDataUrl(profile?.photoBase64 || fallbackPhotoBase64 || '', 'image/jpeg');

  return (
    <div
      dir={t.isAr ? 'rtl' : 'ltr'}
      lang={lang}
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#112426]/55 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-[#DDE5E5] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E9EFEF] flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#112426] flex items-center gap-2">
            <Stethoscope className="w-4 h-4 text-[#0B6A6C]" />
            {t.doctorProfileTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#526669] hover:bg-[#F4F7F7] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 pb-safe space-y-5">
          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#526669]">
              <Loader2 className="w-4 h-4 animate-spin text-[#0B6A6C]" />
              {t.loading}
            </div>
          ) : (
            <>
              <div className="flex flex-col items-center text-center">
                {photoSrc ? (
                  <img
                    src={photoSrc}
                    alt={name}
                    className="w-24 h-24 rounded-full object-cover border-2 border-[#0B6A6C]/20 shadow-xs"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-[#E8F3F3] text-[#0B6A6C] text-2xl font-bold flex items-center justify-center border-2 border-[#0B6A6C]/15">
                    {getInitials(name)}
                  </div>
                )}
                <h3 className="mt-3 text-lg font-bold text-[#112426]">{name}</h3>
                {username && (
                  <p dir="ltr" className="mt-0.5 font-mono text-xs font-semibold text-[#0B6A6C]">
                    @{username}
                  </p>
                )}
              </div>

              <div className="bg-[#F8FAFA] border border-[#E4EBEB] rounded-2xl divide-y divide-[#E9EFEF]">
                {jobTitle && (
                  <div className="px-4 py-3 flex items-start gap-3">
                    <Briefcase className="w-4 h-4 text-[#0B6A6C] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[11px] font-medium text-[#6E8285]">{t.jobTitleLabel}</p>
                      <p className="text-sm font-semibold text-[#112426]">{jobTitle}</p>
                    </div>
                  </div>
                )}
                {specialty && (
                  <div className="px-4 py-3 flex items-start gap-3">
                    <Stethoscope className="w-4 h-4 text-[#0B6A6C] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[11px] font-medium text-[#6E8285]">{t.specialtyLabel}</p>
                      <p className="text-sm font-semibold text-[#112426]">{specialty}</p>
                    </div>
                  </div>
                )}
                {graduationYear && (
                  <div className="px-4 py-3 flex items-start gap-3">
                    <Award className="w-4 h-4 text-[#0B6A6C] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[11px] font-medium text-[#6E8285]">{t.graduationYearLabel}</p>
                      <p dir="ltr" className="text-sm font-mono font-semibold text-[#112426] text-start">
                        {graduationYear}
                      </p>
                    </div>
                  </div>
                )}
                {university && (
                  <div className="px-4 py-3 flex items-start gap-3">
                    <GraduationCap className="w-4 h-4 text-[#0B6A6C] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[11px] font-medium text-[#6E8285]">{t.universityLabel}</p>
                      <p className="text-sm font-semibold text-[#112426]">{university}</p>
                    </div>
                  </div>
                )}
                {!jobTitle && !specialty && !graduationYear && !university && (
                  <div className="px-4 py-5 text-center text-xs text-[#6E8285]">
                    {t.isAr ? 'لم يتم إضافة تفاصيل إضافية بعد.' : 'No additional details added yet.'}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 text-[11px] text-[#6E8285] justify-center">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0B6A6C]" />
                <span>{t.privacyNoteNoEmail}</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
