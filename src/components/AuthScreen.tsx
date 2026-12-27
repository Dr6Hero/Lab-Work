import { useState } from 'react';
import { Loader2, Mail, Monitor, QrCode, Search, ShieldCheck, Stethoscope } from 'lucide-react';
import { PWAInstallButton } from './PWAInstall';
import { WebsiteQrCard } from './WebsiteQrCard';

interface AuthScreenProps {
  loading: boolean;
  error: string | null;
  onSignIn: () => void;
  onEmailSignIn: (email: string, password: string, mode: 'login' | 'signup') => Promise<void>;
}

export function AuthScreen({ loading, error, onSignIn, onEmailSignIn }: AuthScreenProps) {
  const [authTab, setAuthTab] = useState<'google' | 'doctor' | 'workstation'>('google');
  const [doctorMode, setDoctorMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submittingEmail, setSubmittingEmail] = useState(false);

  const handleDoctorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!email.trim() || password.length < 6) {
      setLocalError('Enter a valid email and password (at least 6 characters).');
      return;
    }
    setSubmittingEmail(true);
    try {
      await onEmailSignIn(email.trim(), password, doctorMode);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmittingEmail(false);
    }
  };

  const displayError = localError || error;

  return (
    <div className="min-h-dvh bg-[#F4F7F7] flex flex-col pt-safe pb-safe">
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-[#0B6A6C] flex items-center justify-center">
            <span className="text-white font-bold text-sm leading-none">+</span>
          </div>
          <span className="text-lg font-bold tracking-tight text-[#112426] whitespace-nowrap">
            LabPass
          </span>
        </div>
        <PWAInstallButton />
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-8 lg:py-16 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left column: Clear value + Google & Doctor Email/Password Sign-In */}
          <div className="lg:col-span-6 max-w-xl">
            <h1 className="text-[clamp(2rem,4vw,3.1rem)] font-bold tracking-tight text-[#112426] leading-[1.12] [text-wrap:balance]">
              Clinical lab results, ready on any phone
            </h1>
            <p className="mt-4 text-[15px] sm:text-base text-[#526669] leading-relaxed">
              Scan a clinic QR pass or Code-128 barcode to view patient visit history, trend charts, attached report photos, and physician reports in real time.
            </p>

            {/* Sign-in method toggle */}
            <div className="mt-7 inline-grid grid-cols-3 gap-1 p-1 bg-white border border-[#DDE5E5] rounded-xl w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('google');
                  setLocalError(null);
                }}
                className={`min-h-[40px] px-3 sm:px-4 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  authTab === 'google'
                    ? 'bg-[#E8F3F3] text-[#0B6A6C]'
                    : 'text-[#526669] hover:text-[#112426]'
                }`}
              >
                Patients &amp; Staff
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('doctor');
                  setLocalError(null);
                }}
                className={`min-h-[40px] px-3 sm:px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  authTab === 'doctor'
                    ? 'bg-[#E8F3F3] text-[#0B6A6C]'
                    : 'text-[#526669] hover:text-[#112426]'
                }`}
              >
                <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                Doctor
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('workstation');
                  setLocalError(null);
                }}
                className={`min-h-[40px] px-3 sm:px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  authTab === 'workstation'
                    ? 'bg-[#E8F3F3] text-[#0B6A6C]'
                    : 'text-[#526669] hover:text-[#112426]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5 shrink-0" />
                Lab Laptop
              </button>
            </div>

            {authTab === 'google' ? (
              <div className="mt-5">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={loading}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-3 min-h-[52px] px-7 rounded-xl bg-[#0B6A6C] text-white text-[15px] font-semibold hover:bg-[#085456] active:scale-[0.99] disabled:opacity-65 disabled:cursor-not-allowed transition-all shadow-sm cursor-pointer"
                >
                  {loading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center shrink-0">
                      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09a6.6 6.6 0 0 1 0-4.18V7.07H2.18a11 11 0 0 0 0 9.86l3.66-2.84z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </svg>
                    </span>
                  )}
                  {loading ? 'Signing in...' : 'Continue with Google'}
                </button>
                <p className="mt-3 text-xs text-[#6E8285]">
                  Verified Google account required. Syncs seamlessly with LabPass Android.
                </p>
              </div>
            ) : (
              <form
                onSubmit={(e) => void handleDoctorSubmit(e)}
                className="mt-5 p-4 rounded-2xl bg-white border border-[#DDE5E5] space-y-3 max-w-md"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#112426] flex items-center gap-1.5">
                    {authTab === 'workstation' ? (
                      <Monitor className="w-3.5 h-3.5 text-[#0B6A6C]" />
                    ) : (
                      <Mail className="w-3.5 h-3.5 text-[#0B6A6C]" />
                    )}
                    {authTab === 'workstation'
                      ? doctorMode === 'login'
                        ? 'Lab Laptop Sign In'
                        : 'Set Up Lab Laptop Account'
                      : doctorMode === 'login'
                        ? 'Doctor Sign In'
                        : 'Create Doctor Account'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setDoctorMode((m) => (m === 'login' ? 'signup' : 'login'));
                      setLocalError(null);
                    }}
                    className="text-xs font-semibold text-[#0B6A6C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {authTab === 'workstation'
                      ? doctorMode === 'login'
                        ? 'First-time setup?'
                        : 'Already set up?'
                      : doctorMode === 'login'
                        ? 'New doctor?'
                        : 'Have an account?'}
                  </button>
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={
                    authTab === 'workstation'
                      ? 'Dedicated lab laptop email'
                      : 'Doctor email address'
                  }
                  autoComplete="email"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DDE5E5] text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min 6 characters)"
                  autoComplete={doctorMode === 'login' ? 'current-password' : 'new-password'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DDE5E5] text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C]"
                />
                <button
                  type="submit"
                  disabled={submittingEmail || loading}
                  className="w-full min-h-[46px] rounded-xl bg-[#0B6A6C] text-white text-sm font-semibold hover:bg-[#085456] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {submittingEmail && <Loader2 className="w-4 h-4 animate-spin" />}
                  {authTab === 'workstation'
                    ? doctorMode === 'login'
                      ? 'Open Lab Workstation'
                      : 'Create Laptop Account'
                    : doctorMode === 'login'
                      ? 'Sign In with Password'
                      : 'Register Doctor Account'}
                </button>
                <p className="text-[11px] text-[#6E8285] leading-relaxed">
                  {authTab === 'workstation'
                    ? 'Use a dedicated email and password owned by the lab (no employee phone needed). After signing in, enter your Workstation code (LABPASS:W:...) once per lab group for fast read-only search and printing.'
                    : 'Secured by Firebase Authentication. After signing in, scan your Doctor QR pass to join allowed lab sections.'}
                </p>
              </form>
            )}

            {displayError && (
              <p className="mt-3 text-sm text-[#B91C1C] leading-snug" role="alert">
                {displayError}
              </p>
            )}

            <div className="mt-10 pt-6 border-t border-[#DDE5E5] grid grid-cols-1 sm:grid-cols-3 gap-5">
              <div>
                <QrCode className="w-4 h-4 text-[#0B6A6C]" />
                <p className="mt-2 text-sm font-semibold text-[#112426]">Role QR Passes</p>
                <p className="mt-0.5 text-xs text-[#526669]">Separate QR codes for patients, admins, and doctors.</p>
              </div>
              <div>
                <Search className="w-4 h-4 text-[#0B6A6C]" />
                <p className="mt-2 text-sm font-semibold text-[#112426]">Visit History</p>
                <p className="mt-0.5 text-xs text-[#526669]">Track returning patients newest-to-oldest with trends.</p>
              </div>
              <div>
                <ShieldCheck className="w-4 h-4 text-[#0B6A6C]" />
                <p className="mt-2 text-sm font-semibold text-[#112426]">Owner Controlled</p>
                <p className="mt-0.5 text-xs text-[#526669]">Custom admin limits, audit log, and private doctor chat.</p>
              </div>
            </div>
          </div>

          {/* Right column: Real scannable website QR code for patients */}
          <div className="lg:col-span-6 flex justify-center lg:justify-end">
            <WebsiteQrCard />
          </div>
        </div>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-6 border-t border-[#DDE5E5] text-center sm:text-left">
        <p className="text-xs text-[#6E8285]">
          © 2026 Eon-Tech. All rights reserved.
        </p>
      </footer>
    </div>
  );
}
