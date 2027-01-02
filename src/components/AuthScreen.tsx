import { useEffect, useState, type FormEvent } from 'react';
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
  checkAuthRateLimit,
  getPasswordStrength,
  normalizeUsername,
  recordAuthAttempt,
  validateDisplayName,
  validateEmail,
  validateNewPassword,
  validateUsername,
} from '../lib/validation';
import authHeroImg from '../assets/images/auth_hero_community_1798661966442.jpg';

type AuthMode = 'login' | 'register' | 'reset';
type IntroPhase = 'show' | 'exit' | 'done';

function pendingProfileKey(uid: string): string {
  return `orbit_pending_onboarding_${uid}`;
}

function clearLegacyPendingOnboarding(): void {
  try {
    localStorage.removeItem('orbit_pending_onboarding');
    localStorage.removeItem('mecra_pending_onboarding');
  } catch {
    // Ignore storage errors
  }
}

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
  const [introPhase, setIntroPhase] = useState<IntroPhase>('show');
  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetCooldown, setResetCooldown] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [heroFailed, setHeroFailed] = useState(false);

  useEffect(() => {
    const exitTimer = window.setTimeout(() => setIntroPhase('exit'), 900);
    const doneTimer = window.setTimeout(() => setIntroPhase('done'), 1400);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  useEffect(() => {
    if (resetCooldown <= 0) return;
    const timer = window.setTimeout(() => setResetCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resetCooldown]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setSuccessMessage(null);
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSuccessMessage(null);
    setGoogleLoading(true);
    clearLegacyPendingOnboarding();
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(mapAuthError(err).message);
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleLogin = async () => {
    if (honeypot.trim()) {
      setError('İşlem güvenlik kontrolünden geçemedi. Lütfen tekrar deneyin.');
      return;
    }
    const rl = checkAuthRateLimit('login', 6, 60_000);
    if (!rl.allowed) {
      setError(`Çok fazla giriş denemesi yapıldı. Lütfen ${rl.retryAfterSec} saniye bekleyin.`);
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const emailErr = validateEmail(cleanEmail, { blockDisposable: false });
    if (emailErr) {
      setError(emailErr);
      return;
    }
    if (!password) {
      setError('Lütfen şifrenizi girin.');
      return;
    }

    setSubmitting(true);
    clearLegacyPendingOnboarding();
    try {
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err) {
      recordAuthAttempt('login', 60_000);
      setError(mapAuthError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async () => {
    if (honeypot.trim()) {
      setError('İşlem güvenlik kontrolünden geçemedi. Lütfen tekrar deneyin.');
      return;
    }
    const rl = checkAuthRateLimit('register', 4, 120_000);
    if (!rl.allowed) {
      setError(`Çok fazla kayıt denemesi yapıldı. Lütfen ${rl.retryAfterSec} saniye bekleyin.`);
      return;
    }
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
    const cleanEmail = email.trim().toLowerCase();
    const emailErr = validateEmail(cleanEmail, { blockDisposable: true });
    if (emailErr) {
      setError(emailErr);
      return;
    }
    const passwordErr = validateNewPassword(password, {
      email: cleanEmail,
      username: cleanUsername,
    });
    if (passwordErr) {
      setError(passwordErr);
      return;
    }

    setSubmitting(true);
    clearLegacyPendingOnboarding();
    recordAuthAttempt('register', 120_000);
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      try {
        localStorage.setItem(
          pendingProfileKey(cred.user.uid),
          JSON.stringify({
            uid: cred.user.uid,
            displayName: displayName.trim(),
            username: cleanUsername,
          }),
        );
      } catch {
        // Ignore storage quota errors
      }
      try {
        await updateProfile(cred.user, { displayName: displayName.trim() });
      } catch {
        // Never block verification email if profile displayName update fails
      }
      try {
        await sendEmailVerification(cred.user);
      } catch {
        // User can resend verification from VerifyEmailScreen
      }
    } catch (err) {
      setError(mapAuthError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async () => {
    if (honeypot.trim()) {
      setError('İşlem güvenlik kontrolünden geçemedi. Lütfen tekrar deneyin.');
      return;
    }
    if (resetCooldown > 0) {
      setError(`Yeni sıfırlama bağlantısı istemek için ${resetCooldown} saniye bekleyin.`);
      return;
    }
    const rl = checkAuthRateLimit('reset', 3, 120_000);
    if (!rl.allowed) {
      setError(`Çok fazla istek gönderildi. Lütfen ${rl.retryAfterSec} saniye bekleyin.`);
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const emailErr = validateEmail(cleanEmail, { blockDisposable: false });
    if (emailErr) {
      setError(emailErr);
      return;
    }

    setSubmitting(true);
    recordAuthAttempt('reset', 120_000);
    const neutralSuccess =
      'Bu e-posta adresine kayıtlı bir hesap varsa şifre sıfırlama bağlantısı gönderildi. Gelen kutunuzu ve spam klasörünüzü kontrol edin.';
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setResetCooldown(60);
      setSuccessMessage(neutralSuccess);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      // Avoid leaking whether an email address is registered
      if (code === 'auth/user-not-found') {
        setResetCooldown(60);
        setSuccessMessage(neutralSuccess);
      } else {
        setError(mapAuthError(err).message);
      }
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

  const passwordStrength = mode === 'register' ? getPasswordStrength(password) : null;
  const isBusy = submitting || googleLoading;

  return (
    <div className="relative min-h-screen w-full grid lg:grid-cols-2 items-stretch bg-[#F5F5F9] overflow-x-hidden">
      {/* Animated Opening Splash Curtain */}
      {introPhase !== 'done' && (
        <div
          aria-hidden="true"
          className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-gradient-to-br from-[#160F3A] via-[#26195E] to-[#34237A] overflow-hidden ${
            introPhase === 'exit' ? 'anim-intro-exit pointer-events-none' : ''
          }`}
        >
          {/* Ambient radial glow accents matching logo indigo & warm orange */}
          <div className="absolute w-[360px] h-[360px] rounded-full bg-[#E56B2E]/[0.07] blur-[100px] -top-16 -right-16 pointer-events-none" />
          <div className="absolute w-[400px] h-[400px] rounded-full bg-[#6E56CF]/[0.09] blur-[110px] -bottom-24 -left-20 pointer-events-none" />

          <div className="relative flex items-center justify-center">
            <span className="absolute w-24 h-24 rounded-3xl border-2 border-[#E56B2E]/35 anim-intro-ring" />
            <img
              src="/assets/aistudio/orbit-resmi-tilki-logo_fc5e8412.png"
              alt=""
              className="relative w-20 h-20 rounded-3xl object-cover shadow-[0_20px_50px_rgba(0,0,0,0.45)] ring-4 ring-white/10 anim-intro-logo"
            />
          </div>

          <span className="mt-5 font-display text-3xl font-bold text-white anim-intro-word">
            Orbit Sohbet
          </span>
        </div>
      )}

      {/* Left editorial photography column harmonized with logo indigo */}
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-[#140E33]">
        {!heroFailed ? (
          <img
            src={authHeroImg}
            alt="Topluluk üyeleri bir arada sohbet ediyor"
            referrerPolicy="no-referrer"
            onError={() => setHeroFailed(true)}
            className={`absolute inset-0 w-full h-full object-cover brightness-[0.82] saturate-[0.9] ${
              introPhase !== 'show' ? 'anim-hero-zoom' : 'scale-[1.09]'
            }`}
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#140E33] via-[#1F154D] to-[#2B1D63]" />
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#120D2E]/95 via-[#1B1345]/68 to-[#120D2E]/55" />
        <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-[#E56B2E]/[0.06] blur-[100px] pointer-events-none anim-ambient-drift" />

        <div
          className={`relative z-10 p-12 xl:p-14 ${
            introPhase !== 'show' ? 'anim-hero-text' : 'opacity-0'
          }`}
          style={{ animationDelay: '120ms' }}
        >
          <span className="font-display text-2xl font-bold tracking-tight text-white">
            Orbit Sohbet
          </span>
        </div>

        <div
          className={`relative z-10 p-12 xl:p-14 max-w-lg ${
            introPhase !== 'show' ? 'anim-hero-text' : 'opacity-0'
          }`}
          style={{ animationDelay: '240ms' }}
        >
          <h1
            className="font-display text-4xl xl:text-[2.6rem] font-semibold tracking-tight text-white leading-[1.14] mb-3"
            style={{ textWrap: 'balance' }}
          >
            Sade paylaşımlar, gerçek sohbetler.
          </h1>
          <p className="text-[15px] text-indigo-100/90 leading-relaxed">
            Gürültüden uzak bir alanda düşüncelerinizi paylaşın ve toplulukla buluşun.
          </p>
        </div>
      </div>

      {/* Right clean centered auth card with subtle ambient glow */}
      <div className="relative flex items-center justify-center min-h-screen px-5 py-10 sm:px-10 overflow-x-hidden">
        <div
          aria-hidden="true"
          className="absolute -top-24 -right-24 w-80 h-80 rounded-full bg-[#34237A]/[0.07] blur-[80px] pointer-events-none anim-ambient-drift"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-28 -left-24 w-72 h-72 rounded-full bg-[#E56B2E]/[0.07] blur-[80px] pointer-events-none"
        />

        <div
          className={`relative z-10 w-full max-w-[400px] bg-white/95 backdrop-blur-sm border border-[#E6E6EE] rounded-2xl p-8 sm:p-9 shadow-[0_24px_60px_-28px_rgba(27,19,69,0.22)] ${
            introPhase !== 'show' ? 'anim-auth-card' : 'opacity-0'
          }`}
          style={{ animationDelay: '100ms' }}
        >
          <div className="flex justify-center mb-7">
            <div className="relative group">
              <div className="absolute -inset-1 rounded-[20px] bg-gradient-to-tr from-[#34237A]/20 to-[#E56B2E]/20 blur-sm opacity-75 group-hover:opacity-100 transition-opacity" />
              <img
                src="/assets/aistudio/orbit-resmi-tilki-logo_fc5e8412.png"
                alt="Orbit Sohbet"
                className="relative w-16 h-16 rounded-2xl object-cover ring-4 ring-white shadow-md transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-2"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200/80 text-red-800 text-[13px] leading-snug anim-field-swap"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="mb-5 flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-[13px] leading-snug anim-field-swap"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{successMessage}</span>
            </div>
          )}

          <form
            key={mode}
            onSubmit={handleSubmit}
            noValidate
            className="space-y-3.5 anim-field-swap"
          >
            {/* Anti-bot honeypot field hidden from human users */}
            <div aria-hidden="true" className="absolute -left-[9999px] top-auto w-px h-px overflow-hidden">
              <label htmlFor="auth-company-website">Web sitesi</label>
              <input
                id="auth-company-website"
                name="company_website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>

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
                    className="w-full h-11 px-3.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl text-[#1E1B2E] placeholder:text-[#9896A8] focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 transition-all"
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
                      className="w-full h-11 pl-8 pr-3.5 text-sm font-mono bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl text-[#1E1B2E] placeholder:text-[#9896A8] focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 transition-all"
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
                className="w-full h-11 px-3.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl text-[#1E1B2E] placeholder:text-[#9896A8] focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 transition-all"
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
                  {mode === 'register' && passwordStrength && passwordStrength.score > 0 && (
                    <span
                      className={`text-[11px] font-medium ${
                        passwordStrength.score <= 1
                          ? 'text-red-600'
                          : passwordStrength.score === 2
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                      }`}
                    >
                      {passwordStrength.label}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    maxLength={LIMITS.PASSWORD_MAX}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'register'
                        ? `En az ${LIMITS.PASSWORD_REGISTER_MIN} karakter, harf ve rakam`
                        : 'Şifreniz'
                    }
                    className="w-full h-11 px-3.5 pr-11 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl text-[#1E1B2E] placeholder:text-[#9896A8] focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 transition-all"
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
                {mode === 'register' && passwordStrength && passwordStrength.score > 0 && (
                  <div className="mt-2 grid grid-cols-4 gap-1.5" aria-hidden="true">
                    {[1, 2, 3, 4].map((step) => (
                      <div
                        key={step}
                        className={`h-1 rounded-full transition-colors ${
                          passwordStrength.score >= step
                            ? passwordStrength.score <= 1
                              ? 'bg-red-500'
                              : passwordStrength.score === 2
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                            : 'bg-[#E6E6EE]'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={isBusy || (mode === 'reset' && resetCooldown > 0)}
              className="w-full h-11 mt-1 flex items-center justify-center bg-[#34237A] hover:bg-[#291A63] active:scale-[0.985] text-white text-sm font-medium rounded-xl shadow-[0_8px_20px_-10px_rgba(52,35,122,0.75)] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#34237A]"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : mode === 'login' ? (
                'Giriş Yap'
              ) : mode === 'register' ? (
                'Hesap Oluştur'
              ) : resetCooldown > 0 ? (
                `Tekrar gönder (${resetCooldown} sn)`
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
                className="w-full h-11 flex items-center justify-center gap-2.5 bg-white border border-[#E0E0EA] hover:border-[#C5C3D6] hover:bg-[#FAFAFC] active:scale-[0.985] text-[#1E1B2E] text-sm font-medium rounded-xl transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#34237A]"
              >
                {googleLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#6B6880]" />
                ) : (
                  <GoogleMark />
                )}
                <span>Google ile devam et</span>
              </button>

              <p className="mt-6 pt-5 border-t border-[#EBEBF2] text-center text-[13px] text-[#6B6880]">
                {mode === 'login' ? 'Hesabınız yok mu?' : 'Zaten hesabınız var mı?'}{' '}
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
