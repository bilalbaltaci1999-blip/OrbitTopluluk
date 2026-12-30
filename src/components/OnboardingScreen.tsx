import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { signOut, type User } from 'firebase/auth';
import {
  Check,
  X,
  Loader2,
  LogOut,
  AlertCircle,
  MapPin,
  ImagePlus,
  Calendar,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  LIMITS,
  normalizeUsername,
  validateDisplayName,
  validatePhotoUrl,
  validateUsername,
} from '../lib/validation';
import { createAccountProfile, isUsernameAvailable } from '../services/socialService';
import type { AuthProviderKind, PublicProfile } from '../types';
import { Avatar } from './Avatar';

const PENDING_PROFILE_KEY = 'mecra_pending_onboarding';

const POPULAR_CITIES = [
  'İstanbul',
  'Ankara',
  'İzmir',
  'Bursa',
  'Antalya',
  'Eskişehir',
  'Konya',
  'Adana',
  'Gaziantep',
  'Trabzon',
];

interface OnboardingScreenProps {
  user: User;
  onComplete: (profile: PublicProfile) => void;
}

function getInitialDraft(user: User): { displayName: string; username: string } {
  try {
    const raw = localStorage.getItem(PENDING_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { displayName?: string; username?: string };
      return {
        displayName: parsed.displayName || user.displayName || '',
        username: parsed.username || '',
      };
    }
  } catch {
    // Ignore storage read errors
  }

  const emailPrefix = user.email ? user.email.split('@')[0] : '';
  return {
    displayName: user.displayName || '',
    username: normalizeUsername(emailPrefix).slice(0, LIMITS.USERNAME_MAX),
  };
}

function buildUsernameSuggestions(baseName: string, currentHandle: string): string[] {
  const fromName = normalizeUsername(baseName.replace(/\s+/g, '_')).slice(0, 16);
  const seed = fromName.length >= 3 ? fromName : currentHandle.slice(0, 16) || 'orbit';
  const candidates = [
    `${seed}_tr`,
    `${seed}1`,
    `${seed}_${new Date().getFullYear().toString().slice(-2)}`,
  ]
    .map((item) => item.slice(0, LIMITS.USERNAME_MAX))
    .filter((item) => item !== currentHandle && !validateUsername(item));

  return Array.from(new Set(candidates)).slice(0, 3);
}

export function OnboardingScreen({ user, onComplete }: OnboardingScreenProps) {
  const draft = useMemo(() => getInitialDraft(user), [user]);
  const [displayName, setDisplayName] = useState(draft.displayName);
  const [username, setUsername] = useState(draft.username);
  const [location, setLocation] = useState('');
  const [bio, setBio] = useState('');

  const initialPhoto =
    user.photoURL && user.photoURL.startsWith('https://') ? user.photoURL : '';
  const [photoURL, setPhotoURL] = useState(initialPhoto);
  const [showPhotoInput, setShowPhotoInput] = useState(false);

  const [checkingUsername, setCheckingUsername] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bannerFailed, setBannerFailed] = useState(false);

  useEffect(() => {
    const clean = normalizeUsername(username);
    if (!clean) {
      setUsernameStatus('idle');
      setCheckingUsername(false);
      return;
    }
    if (validateUsername(clean)) {
      setUsernameStatus('invalid');
      setCheckingUsername(false);
      return;
    }

    let cancelled = false;
    setCheckingUsername(true);
    const timer = window.setTimeout(async () => {
      try {
        const available = await isUsernameAvailable(clean);
        if (!cancelled) {
          setUsernameStatus(available ? 'available' : 'taken');
        }
      } catch {
        if (!cancelled) setUsernameStatus('idle');
      } finally {
        if (!cancelled) setCheckingUsername(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username]);

  const suggestions = useMemo(
    () => (usernameStatus === 'taken' ? buildUsernameSuggestions(displayName, username) : []),
    [usernameStatus, displayName, username],
  );

  const photoUrlError = photoURL.trim() ? validatePhotoUrl(photoURL) : null;
  const previewAvatarUrl = !photoUrlError && photoURL.trim() ? photoURL.trim() : undefined;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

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
    const urlErr = validatePhotoUrl(photoURL);
    if (urlErr) {
      setError(urlErr);
      return;
    }
    if (usernameStatus === 'taken') {
      setError('Bu kullanıcı adı alınmış. Aşağıdaki önerilerden birini seçebilir veya değiştirebilirsiniz.');
      return;
    }

    setSubmitting(true);
    try {
      const available = await isUsernameAvailable(cleanUsername);
      if (!available) {
        setUsernameStatus('taken');
        setError('Bu kullanıcı adı alınmış. Lütfen farklı bir kullanıcı adı seçin.');
        setSubmitting(false);
        return;
      }

      const providerId = user.providerData[0]?.providerId ?? 'password';
      const authProvider: AuthProviderKind = providerId === 'google.com' ? 'google' : 'password';

      const profile = await createAccountProfile({
        uid: user.uid,
        email: user.email || '',
        authProvider,
        username: cleanUsername,
        displayName: displayName.trim(),
        bio: bio.trim(),
        location: location.trim(),
        photoURL: photoURL.trim(),
      });

      try {
        localStorage.removeItem(PENDING_PROFILE_KEY);
      } catch {
        // Ignore storage errors
      }
      onComplete(profile);
    } catch {
      setError('Profil oluşturulurken bir sorun oluştu. Lütfen tekrar deneyin.');
    } finally {
      setSubmitting(false);
    }
  };

  const joinedMonthLabel = new Date().toLocaleDateString('tr-TR', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="min-h-screen bg-[#F5F5F9] flex flex-col">
      {/* Minimal top header */}
      <header className="w-full max-w-[960px] mx-auto px-5 sm:px-8 pt-6 pb-2 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img
            src="/assets/aistudio/orbit-resmi-tilki-logo_fc5e8412.png"
            alt="Logo"
            className="w-9 h-9 rounded-xl object-cover ring-2 ring-[#34237A]/10"
          />
          <span className="font-display text-lg font-bold tracking-tight text-[#1E1B2E]">
            Orbit Sohbet
          </span>
        </div>

        <button
          type="button"
          onClick={() => void signOut(auth)}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-[#6B6880] hover:text-[#1E1B2E] bg-white border border-[#E6E6EE] hover:border-[#C5C3D6] rounded-xl transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Çıkış yap
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 sm:px-8 py-8">
        <div className="w-full max-w-[960px] grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
          {/* Left form card */}
          <section className="bg-white border border-[#E6E6EE] rounded-2xl p-7 sm:p-9">
            <div className="mb-6">
              <h1
                className="font-display text-2xl sm:text-[1.7rem] font-semibold tracking-tight text-[#1E1B2E] mb-1.5"
                style={{ textWrap: 'balance' }}
              >
                Profilini tamamla
              </h1>
              <p className="text-[13px] text-[#6B6880] truncate">
                {user.email} hesabınla katılmaya hazırsın.
              </p>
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

            <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
              {/* Avatar + optional photo URL toggle */}
              <div className="flex items-center gap-4 pb-5 border-b border-[#EBEBF2]">
                <Avatar
                  name={displayName || user.email || 'Orbit Sohbet'}
                  src={previewAvatarUrl}
                  size="lg"
                  className="ring-2 ring-[#34237A]/10"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <button
                      type="button"
                      onClick={() => setShowPhotoInput((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#34237A] hover:text-[#291A63] transition-colors cursor-pointer"
                    >
                      <ImagePlus className="w-4 h-4" />
                      {photoURL.trim()
                        ? 'Fotoğraf bağlantısını düzenle'
                        : 'Profil fotoğrafı bağlantısı ekle'}
                    </button>
                    {photoURL.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoURL('');
                          setShowPhotoInput(false);
                        }}
                        className="text-xs text-[#8A889E] hover:text-red-600 transition-colors cursor-pointer"
                      >
                        Kaldır
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[#8A889E] mt-0.5">
                    İsteğe bağlı; boş bırakırsan baş harflerin görünür.
                  </p>
                </div>
              </div>

              {showPhotoInput && (
                <div>
                  <label
                    htmlFor="onboard-photo"
                    className="block text-[13px] font-medium text-[#1E1B2E] mb-1.5"
                  >
                    Fotoğraf URL <span className="font-normal text-[#8A889E]">(https://)</span>
                  </label>
                  <input
                    id="onboard-photo"
                    type="url"
                    maxLength={LIMITS.PHOTO_URL_MAX}
                    value={photoURL}
                    onChange={(e) => setPhotoURL(e.target.value)}
                    placeholder="https://ornek.com/fotograf.jpg"
                    className="w-full h-11 px-3.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl text-[#1E1B2E] placeholder:text-[#9896A8] focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 transition-colors"
                  />
                  {photoUrlError && (
                    <p className="mt-1.5 text-xs text-red-700">{photoUrlError}</p>
                  )}
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="onboard-name"
                    className="block text-[13px] font-medium text-[#1E1B2E] mb-1.5"
                  >
                    Ad Soyad
                  </label>
                  <input
                    id="onboard-name"
                    type="text"
                    autoComplete="name"
                    maxLength={LIMITS.DISPLAY_NAME_MAX}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Selin Kaya"
                    className="w-full h-11 px-3.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl text-[#1E1B2E] placeholder:text-[#9896A8] focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 transition-colors"
                  />
                </div>

                <div>
                  <label
                    htmlFor="onboard-location"
                    className="block text-[13px] font-medium text-[#1E1B2E] mb-1.5"
                  >
                    Şehir <span className="font-normal text-[#8A889E]">(opsiyonel)</span>
                  </label>
                  <input
                    id="onboard-location"
                    type="text"
                    list="mecra-cities"
                    maxLength={LIMITS.LOCATION_MAX}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="İstanbul"
                    className="w-full h-11 px-3.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl text-[#1E1B2E] placeholder:text-[#9896A8] focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 transition-colors"
                  />
                  <datalist id="mecra-cities">
                    {POPULAR_CITIES.map((city) => (
                      <option key={city} value={city} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="onboard-username"
                    className="block text-[13px] font-medium text-[#1E1B2E]"
                  >
                    Kullanıcı Adı
                  </label>
                  <span className="text-xs flex items-center gap-1">
                    {checkingUsername && (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6B6880]" />
                        <span className="text-[#6B6880]">Kontrol ediliyor</span>
                      </>
                    )}
                    {!checkingUsername && usernameStatus === 'available' && (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700 font-medium">Uygun</span>
                      </>
                    )}
                    {!checkingUsername && usernameStatus === 'taken' && (
                      <>
                        <X className="w-3.5 h-3.5 text-red-600" />
                        <span className="text-red-700 font-medium">Kullanımda</span>
                      </>
                    )}
                    {!checkingUsername && usernameStatus === 'invalid' && username.length > 0 && (
                      <span className="text-[#8A889E]">En az {LIMITS.USERNAME_MIN} karakter</span>
                    )}
                  </span>
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[#7B7891] font-mono select-none">
                    @
                  </span>
                  <input
                    id="onboard-username"
                    type="text"
                    autoComplete="username"
                    maxLength={LIMITS.USERNAME_MAX}
                    value={username}
                    onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                    placeholder="selinkaya"
                    className={`w-full h-11 pl-8 pr-3.5 text-sm font-mono bg-[#FAFAFC] border rounded-xl text-[#1E1B2E] placeholder:text-[#9896A8] focus:bg-white focus:outline-none focus:ring-3 transition-colors ${
                      usernameStatus === 'taken'
                        ? 'border-red-300 focus:border-red-500 focus:ring-red-500/12'
                        : usernameStatus === 'available'
                          ? 'border-emerald-300 focus:border-emerald-500 focus:ring-emerald-500/12'
                          : 'border-[#E0E0EA] focus:border-[#34237A] focus:ring-[#34237A]/12'
                    }`}
                  />
                </div>
                {suggestions.length > 0 ? (
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6B6880]">
                    <span>Öneriler:</span>
                    {suggestions.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setUsername(item)}
                        className="font-mono font-medium text-[#34237A] hover:underline underline-offset-4 cursor-pointer"
                      >
                        @{item}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1.5 text-xs text-[#8A889E]">
                    Küçük harf, rakam ve alt çizgi (_) kullanabilirsiniz.
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="onboard-bio"
                    className="block text-[13px] font-medium text-[#1E1B2E]"
                  >
                    Biyografi <span className="font-normal text-[#8A889E]">(opsiyonel)</span>
                  </label>
                  <span className="text-xs text-[#8A889E] tabular-nums">
                    {bio.length}/{LIMITS.BIO_MAX}
                  </span>
                </div>
                <textarea
                  id="onboard-bio"
                  rows={3}
                  maxLength={LIMITS.BIO_MAX}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="İlgi alanlarından veya neler paylaştığından kısaca bahset..."
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl text-[#1E1B2E] placeholder:text-[#9896A8] focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 resize-none transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || checkingUsername || usernameStatus === 'taken'}
                className="w-full h-11 mt-1 flex items-center justify-center bg-[#34237A] hover:bg-[#291A63] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#34237A]"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  'Profili Oluştur ve Başla'
                )}
              </button>
            </form>
          </section>

          {/* Right live profile preview card */}
          <aside className="hidden lg:block sticky top-8">
            <div className="bg-white border border-[#E6E6EE] rounded-2xl overflow-hidden">
              <div className="relative h-28 bg-[#241957] overflow-hidden">
                {!bannerFailed ? (
                  <img
                    src="/src/assets/images/profile_banner_minimal_1798661966515.jpg"
                    alt="Profil önizleme kapağı"
                    referrerPolicy="no-referrer"
                    onError={() => setBannerFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-r from-[#1B1345] via-[#2A1D66] to-[#34237A]" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#1B1345]/50 via-[#34237A]/20 to-transparent" />
              </div>

              <div className="px-6 pb-6">
                <div className="-mt-10 mb-3 relative z-10">
                  <Avatar
                    name={displayName || user.email || 'Orbit Sohbet'}
                    src={previewAvatarUrl}
                    size="xl"
                    className="w-20 h-20 text-xl ring-4 ring-white"
                  />
                </div>

                <h2 className="font-display text-xl font-semibold text-[#1E1B2E] truncate">
                  {displayName.trim() || 'Ad Soyad'}
                </h2>
                <p className="text-[13px] font-mono text-[#7B7891] truncate">
                  @{normalizeUsername(username) || 'kullaniciadi'}
                </p>

                <p className="mt-3 text-[13px] text-[#4E4B63] leading-relaxed min-h-[38px] break-words">
                  {bio.trim() || 'Biyografin burada görünecek.'}
                </p>

                <div className="mt-4 pt-4 border-t border-[#EBEBF2] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#8A889E]">
                  {location.trim() && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {location.trim()}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {joinedMonthLabel}
                  </span>
                </div>
              </div>
            </div>
            <p className="mt-3 text-center text-xs text-[#8A889E]">
              Canlı profil önizlemesi
            </p>
          </aside>
        </div>
      </main>
    </div>
  );
}
