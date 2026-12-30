import { useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { Eye, EyeOff, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { mapAuthError } from '../lib/authErrors';
import {
  LIMITS,
  normalizeUsername,
  validateDisplayName,
  validateEmail,
  validateUsername,
} from '../lib/validation';

type AuthMode = 'login' | 'register' | 'reset';

const PENDING_PROFILE_KEY = 'mecra_pending_onboarding';

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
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
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [heroFailed, setHeroFailed] = useState(false);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setSuccessMessage(null);
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSuccessMessage(null);
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(mapAuthError(err).message);
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleLogin = async () => {
    const emailErr = validateEmail(email);
    if (emailErr) {
      setError(emailErr);
      return;
    }
    if (!password) {
      setError('Lütfen şifrenizi girin.');
      return;
    }

    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setError(mapAuthError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async () => {
    const nameErr = validateDisplayName(displayName);
    if (nameErr) {
      setError(nameErr);
      return;
    }
    const cleanUsername = normalizeUsername(username);
    const usernameErr = validateUsername(cleanUsername);
    if (usernameErr) {
      setError(usernameErr);
      return;
    }
    const emailErr = validateEmail(email);
    if (emailErr) {
      setError(emailErr);
      return;
    }
    if (password.length < LIMITS.PASSWORD_MIN) {
      setError(`Şifre en az ${LIMITS.PASSWORD_MIN} karakter olmalı.`);
      return;
    }

    setSubmitting(true);
    try {
      localStorage.setItem(
        PENDING_PROFILE_KEY,
        JSON.stringify({ displayName: displayName.trim(), username: cleanUsername }),
      );
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: displayName.trim() });
      await sendEmailVerification(cred.user);
    } catch (err) {
      setError(mapAuthError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async () => {
    const emailErr = validateEmail(email);
    if (emailErr) {
      setError(emailErr);
      return;
    }

    setSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setSuccessMessage(
        'Şifre sıfırlama bağlantısı e-posta adresinize gönderildi. Lütfen gelen kutunuzu kontrol edin.',
      );
    } catch (err) {
      setError(mapAuthError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    if (mode === 'login') void handleLogin();
    else if (mode === 'register') void handleRegister();
    else void handleReset();
  };

  const isBusy = submitting || googleLoading;

  return (
    <div className="min-h-screen w-full grid lg:grid-cols-2 items-stretch bg-[#F5F5F9]">
      {/* Left editorial photography column harmonized with logo indigo */}
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-[#1B1345]">
        {!heroFailed ? (
          <img
            src="/src/assets/images/auth_hero_community_1798661966442.jpg"
            alt="Topluluk üyeleri bir arada sohbet ediyor"
            referrerPolicy="no-referrer"
            onError={() => setHeroFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#1B1345] via-[#2A1D66] to-[#34237A]" />
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#1B1345]/92 via-[#241957]/55 to-[#1B1345]/35" />

        <div className="relative z-10 p-12 xl:p-14">
          <span className="font-display text-2xl font-bold tracking-tight text-white">
            Mecra
          </span>
        </div>

        <div className="relative z-10 p-12 xl:p-14 max-w-lg">
          <h1
            className="font-display text-4xl xl:text-[2.6rem] font-semibold tracking-tight text-white leading-[1.14] mb-3"
            style={{ textWrap: 'balance' }}
          >
            Sade paylaşımlar, gerçek sohbetler.
          </h1>
          <p className="text-[15px] text-indigo-100/90 leading-relaxed">
            Gürültüden uzak bir alanda düşüncelerini paylaş ve toplulukla buluş.
          </p>
        </div>
      </div>

      {/* Right clean centered auth card */}
      <div className="flex items-center justify-center min-h-screen px-5 py-10 sm:px-10">
        <div className="w-full max-w-[400px] bg-white border border-[#E6E6EE] rounded-2xl p-8 sm:p-9">
          <div className="flex justify-center mb-7">
            <img
              src="/assets/aistudio/orbit-resmi-tilki-logo_fc5e8412.png"
              alt="Logo"
              className="w-16 h-16 rounded-2xl object-cover ring-4 ring-[#34237A]/10"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200/80 text-red-800 text-[13px] leading-snug"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="mb-5 flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-[13px] leading-snug"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{successMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
            {mode === 'register' && (
              <>
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-[13px] font-medium text-[#1E1B2E] mb-1.5"
                  >
                    Ad Soyad
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    maxLength={LIMITS.DISPLAY_NAME_MAX}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Örn. Deniz Yılmaz"
                    className="w-full h-11 px-3.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl text-[#1E1B2E] placeholder:text-[#9896A8] focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 transition-colors"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="auth-username"
                      className="block text-[13px] font-medium text-[#1E1B2E]"
                    >
                      Kullanıcı Adı
                    </label>
                    {username.length > 0 && username.length < LIMITS.USERNAME_MIN && (
                      <span className="text-[11px] text-[#8A889E]">
                        En az {LIMITS.USERNAME_MIN} karakter
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[#7B7891] select-none font-mono">
                      @
                    </span>
                    <input
                      id="auth-username"
                      type="text"
                      autoComplete="username"
                      maxLength={LIMITS.USERNAME_MAX}
                      value={username}
                      onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                      placeholder="denizyilmaz"
                      className="w-full h-11 pl-8 pr-3.5 text-sm font-mono bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl text-[#1E1B2E] placeholder:text-[#9896A8] focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 transition-colors"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-[13px] font-medium text-[#1E1B2E] mb-1.5"
              >
                E-posta
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                maxLength={LIMITS.EMAIL_MAX}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ornek@alanadi.com"
                className="w-full h-11 px-3.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl text-[#1E1B2E] placeholder:text-[#9896A8] focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 transition-colors"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-[13px] font-medium text-[#1E1B2E]"
                  >
                    Şifre
                  </label>
                  {mode === 'register' && password.length > 0 && password.length < LIMITS.PASSWORD_MIN && (
                    <span className="text-[11px] text-[#8A889E]">
                      En az {LIMITS.PASSWORD_MIN} karakter
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'register' ? 'En az 6 karakter' : 'Şifreniz'}
                    className="w-full h-11 px-3.5 pr-11 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl text-[#1E1B2E] placeholder:text-[#9896A8] focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#7B7891] hover:text-[#1E1B2E] cursor-pointer rounded-lg transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="w-full h-11 mt-1 flex items-center justify-center bg-[#34237A] hover:bg-[#291A63] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#34237A]"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : mode === 'login' ? (
                'Giriş Yap'
              ) : mode === 'register' ? (
                'Hesap Oluştur'
              ) : (
                'Bağlantı Gönder'
              )}
            </button>

            {mode === 'login' && (
              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="text-[13px] font-medium text-[#34237A] hover:text-[#291A63] hover:underline underline-offset-4 transition-colors cursor-pointer"
                >
                  Şifremi unuttum
                </button>
              </div>
            )}

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full pt-1 text-[13px] font-medium text-[#6B6880] hover:text-[#1E1B2E] transition-colors cursor-pointer"
              >
                Giriş ekranına dön
              </button>
            )}
          </form>

          {mode !== 'reset' && (
            <>
              <div className="relative my-5 flex items-center">
                <div className="flex-grow border-t border-[#EBEBF2]" />
                <span className="px-3 text-xs text-[#8A889E] shrink-0">veya</span>
                <div className="flex-grow border-t border-[#EBEBF2]" />
              </div>

              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={isBusy}
                className="w-full h-11 flex items-center justify-center gap-2.5 bg-white border border-[#E0E0EA] hover:border-[#C5C3D6] hover:bg-[#FAFAFC] text-[#1E1B2E] text-sm font-medium rounded-xl transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#34237A]"
              >
                {googleLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#6B6880]" />
                ) : (
                  <GoogleMark />
                )}
                <span>Google ile devam et</span>
              </button>

              <p className="mt-6 pt-5 border-t border-[#EBEBF2] text-center text-[13px] text-[#6B6880]">
                {mode === 'login' ? 'Hesabın yok mu?' : 'Zaten hesabın var mı?'}{' '}
                <button
                  type="button"
                  onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                  className="font-medium text-[#34237A] hover:text-[#291A63] hover:underline underline-offset-4 transition-colors cursor-pointer"
                >
                  {mode === 'login' ? 'Kayıt ol' : 'Giriş yap'}
                </button>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
