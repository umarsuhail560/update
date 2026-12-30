import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Scan, Mail, Lock, User, ArrowRight, ShieldCheck, Check, Shield } from 'lucide-react';

interface AuthPageProps {
  adminOnly?: boolean;
  onClose?: () => void;
  onSuccess?: () => void;
  onOpenAdmin?: () => void;
  noticeMessage?: string | null;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  adminOnly = false,
  onClose,
  onSuccess,
  onOpenAdmin,
  noticeMessage,
}) => {
  const {
    loginWithEmail,
    registerWithEmail,
    signInWithGoogle,
    resetPassword,
    enableGuestMode,
  } = useAuth();
  const { t } = useTheme();

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const mismatch = tab === 'register' && confirmPassword.length > 0 && password !== confirmPassword;

  const formatAuthError = (err: any): string => {
    const code = err?.code || '';
    const message = err?.message || '';

    if (code === 'auth/operation-not-allowed') {
      return 'Email sign-in is unavailable. Continue as a guest or try again after the app administrator enables email sign-in.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'An account already exists with this email address. Please switch to Sign In.';
    }
    if (code === 'auth/invalid-email') {
      return 'Please enter a valid email address.';
    }
    if (code === 'auth/weak-password') {
      return 'Password is too weak. Please use at least 8 characters.';
    }
    if (code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
      return 'Invalid email or password. Please check your credentials and try again.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Google sign-in popup was closed before completing.';
    }
    if (code === 'auth/popup-blocked') {
      return 'Sign-in popup was blocked by your browser. Please allow popups for this site.';
    }
    if (code === 'auth/unauthorized-domain') {
      return `This domain (${window.location.hostname}) is not authorized for Google Sign-In yet.`;
    }
    return message || 'Authentication failed. Please check your credentials.';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      if (tab === 'login') {
        await loginWithEmail(email, password);
      } else {
        if (!displayName.trim()) {
          throw new Error('Please enter your full name');
        }
        if (password !== confirmPassword) {
          throw new Error(t.passwordsDoNotMatch);
        }
        await registerWithEmail(email, password, displayName);
        setTab('login'); setVisible(false);
        setPassword('');
        setConfirmPassword('');
        setSuccessMsg('Open the verification link in your email, then sign in.');
        return;
      }
      if (onSuccess) onSuccess();
      if (onClose) onClose();
    } catch (err: any) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSubmitting(true);
    try {
      setSuccessMsg(null);
      setVisible(false);
      await signInWithGoogle();
      if (onSuccess) onSuccess();
      if (onClose) onClose();
    } catch (err: any) {
      if (err.code === 'google/canceled' || err.code === 'auth/popup-closed-by-user') return;
      if (err.code === 'google/no-account') setError('Add a Google account in Android Settings, then try again.');
      else if (err.code === 'google/unavailable' || err.code === 'auth/operation-not-allowed')
        setError('Google sign-in is unavailable. Try signing in with email.');
      else setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!forgotEmail) return;
    try {
      await resetPassword(forgotEmail);
      setSuccessMsg('If this email is registered, check your inbox for a password reset link.');
      setShowForgotModal(false);
    } catch (err: any) {
      setError(formatAuthError(err)); setShowForgotModal(false);
    }
  };

  const handleGuestClick = () => {
    enableGuestMode();
    if (onSuccess) onSuccess();
    if (onClose) onClose();
  };

  return (
    <div className="relative min-h-screen bg-[#F7F8FA] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8 transition-colors">
      {onOpenAdmin && (
        <button
          type="button"
          onClick={onOpenAdmin}
          className="fixed top-4 left-4 z-50 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1.5 shadow-sm transition-colors"
          title={t.adminCornerLabel}
        >
          <Shield className="w-3.5 h-3.5" />
          <span>{t.adminCornerLabel}</span>
        </button>
      )}

      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center space-y-2.5">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-emerald-600 text-white shadow-sm mb-1">
          <Scan className="w-7 h-7" />
        </div>
        <h2 className="text-2xl sm:text-3xl font-extrabold font-['Outfit'] text-slate-900 dark:text-white tracking-tight">
          {adminOnly ? 'NutriScan AI Admin' : t.welcomeTitle}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">{adminOnly ? 'Sign in with your verified administrator account.' : t.welcomeSubtitle}</p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
          {/* Tab Switcher */}
          {!adminOnly && <div className="grid grid-cols-2 rounded-xl bg-slate-100 dark:bg-[#0D1320] p-1">
            <button
              type="button"
              onClick={() => {
                setTab('login'); setVisible(false);
                setConfirmPassword('');
                setError(null);
              }}
              className={`h-9 text-xs font-bold rounded-lg transition-colors ${
                tab === 'login'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.signIn}
            </button>
            {!adminOnly && (<button
              type="button"
              onClick={() => {
                setTab('register'); setVisible(false);
                setConfirmPassword('');
                setError(null);
              }}
              className={`h-9 text-xs font-bold rounded-lg transition-colors ${
                tab === 'register'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.createAccount}
            </button>)}
          </div>}

          {noticeMessage && (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 rounded-xl text-xs text-amber-800 dark:text-amber-300 font-medium">
              {noticeMessage}
            </div>
          )}

          {error && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 rounded-xl text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 rounded-xl text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={submitting}
            className="w-full h-11 bg-slate-50 hover:bg-slate-100 dark:bg-[#0D1320] dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 font-semibold text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>{t.googleAccount}</span>
          </button>
          <div className="relative my-3">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200 dark:border-slate-800" />
            </div>
            <div className="relative flex justify-center text-[11px] uppercase">
              <span className="bg-white dark:bg-[#111827] px-2 text-slate-500 font-medium">{t.orContinueWith}</span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {tab === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.fullName}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    placeholder={t.fullNamePlaceholder}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full h-11 pl-10 pr-3.5 bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl text-[15px] sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.emailAddress}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  placeholder={t.emailPlaceholder}
                  autoComplete="email" value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-11 pl-10 pr-3.5 bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl text-[15px] sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">{t.password}</label>
                {tab === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(email);
                      setShowForgotModal(true);
                    }}
                    className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    {t.forgotPassword}
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={visible ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false}
                  required
                  minLength={tab === 'register' ? 8 : 6}
                  placeholder="••••••••"
                  autoComplete={tab==='login'?'current-password':'new-password'}
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setError(null); }}
                  className="w-full h-11 pl-10 pr-3.5 bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl text-[15px] sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {tab === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.confirmPassword}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={visible ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false}
                    required
                    minLength={tab === 'register' ? 8 : 6}
                    placeholder="••••••••"
                    autoComplete="new-password" value={confirmPassword}
                    aria-invalid={mismatch}
                    aria-describedby="confirm-status"
                    onChange={(e) => { setConfirmPassword(e.target.value); setError(null); }}
                    className="w-full h-11 pl-10 pr-3.5 bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl text-[15px] sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <p id="confirm-status" role="status" className={mismatch ? 'mt-2 text-sm text-rose-600' : 'mt-2 text-sm text-emerald-600'}>
                  {confirmPassword && (mismatch ? t.passwordsDoNotMatch : 'Passwords match')}
                </p>
              </div>
            )}

            <button type="button" className="text-sm font-semibold text-emerald-600 min-h-11" aria-pressed={visible} onClick={()=>setVisible(!visible)}>{visible?'Hide':'Show'} password</button>
            <button
              type="submit"
              disabled={submitting || mismatch}
              className="w-full h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {submitting ? (
                <span>{t.processing}</span>
              ) : (
                <>
                  <span>{tab === 'login' ? t.signIn : t.createAccount}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>



          {!adminOnly && (
          <button
            type="button"
            onClick={handleGuestClick}
            className="w-full h-10 text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 font-semibold text-xs transition-colors"
          >
            {t.continueAsGuest}
          </button>
          )}

          <p className="text-[11px] text-slate-500 text-center flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>{t.encryptedSecureAuth}</span>
          </p>
        </div>
      </div>

      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 dark:bg-slate-950/80 sm:p-4 backdrop-blur-sm">
          <div className="w-full sm:max-w-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-5 pb-safe text-slate-900 dark:text-white space-y-4 shadow-2xl">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <h3 className="text-base font-bold font-['Outfit']">{t.resetPassword}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Enter your account email to receive a secure reset link.</p>
            <form onSubmit={handleForgotSubmit} className="space-y-3">
              <input
                type="email"
                required
                placeholder={t.emailPlaceholder}
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                className="w-full h-11 px-3 bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl text-[15px] sm:text-xs text-slate-900 dark:text-white"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  data-back-dismiss onClick={() => setShowForgotModal(false)}
                  className="flex-1 min-h-[44px] px-3.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold rounded-xl"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl"
                >
                  Send reset link
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
