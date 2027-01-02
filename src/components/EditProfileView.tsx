import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  AlertCircle,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ImagePlus,
  Loader2,
  Trash2,
} from 'lucide-react';
import type { PublicProfile } from '../types';
import {
  getIdentityChangeCooldown,
  IDENTITY_CHANGE_COOLDOWN_DAYS,
  LIMITS,
  normalizeUsername,
  validateDisplayName,
  validatePhotoUrl,
  validateUsername,
} from '../lib/validation';
import { compressAvatarFile, compressProfileBannerFile } from '../lib/imageUpload';
import {
  getProfileBannerPreset,
  isPresetBanner,
  PROFILE_BANNER_PRESETS,
} from '../lib/profileBanners';
import { mapFirestoreError } from '../lib/firestoreErrors';
import {
  changeUsername,
  isUsernameAvailable,
  updateUserProfile,
} from '../services/socialService';
import { Avatar } from './Avatar';
import { ProfileLinksEditor } from './ProfileLinks';

export type EditableField = null | 'name' | 'username' | 'bio' | 'photo' | 'banner';

interface EditProfileViewProps {
  profile: PublicProfile;
  initialField?: EditableField;
  onClose: () => void;
  onProfileUpdated: (next: PublicProfile) => void;
}

const BIO_PLACEHOLDER =
  'Kim olduğunuz veya hesabınızın neyle ilgili olduğu hakkında kısa bir açıklama yazın';

export function EditProfileView({
  profile,
  initialField = null,
  onClose,
  onProfileUpdated,
}: EditProfileViewProps) {
  const currentBanner = profile.bannerURL ?? '';
  const [activeField, setActiveField] = useState<EditableField>(initialField);
  const [draft, setDraft] = useState(() => {
    if (initialField === 'name') return profile.displayName;
    if (initialField === 'username') return profile.username;
    if (initialField === 'bio') return profile.bio;
    if (initialField === 'photo') return profile.photoURL;
    if (initialField === 'banner') return currentBanner;
    return '';
  });
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken'
  >('idle');
  const photoInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const nameCooldown = getIdentityChangeCooldown(profile.displayNameUpdatedAt);
  const usernameCooldown = getIdentityChangeCooldown(profile.usernameUpdatedAt);

  const formatUnlockDate = (date: Date | null) => {
    if (!date) return '';
    return date.toLocaleDateString('tr-TR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const profileHost =
    typeof window !== 'undefined' && window.location.host
      ? window.location.host
      : 'orbit-topluluk.vercel.app';
  const profileDisplayUrl = `${profileHost}/@${profile.username}`;
  const profileCopyUrl =
    typeof window !== 'undefined' && window.location.origin
      ? `${window.location.origin}/@${profile.username}`
      : `https://orbit-topluluk.vercel.app/@${profile.username}`;

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (activeField !== 'username' || !usernameCooldown.canChange) {
      setUsernameStatus('idle');
      return;
    }
    const clean = normalizeUsername(draft);
    if (clean === profile.username || validateUsername(clean)) {
      setUsernameStatus('idle');
      return;
    }
    let cancelled = false;
    setUsernameStatus('checking');
    const timer = window.setTimeout(async () => {
      try {
        const available = await isUsernameAvailable(clean);
        if (!cancelled) setUsernameStatus(available ? 'available' : 'taken');
      } catch {
        if (!cancelled) setUsernameStatus('idle');
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeField, draft, profile.username, usernameCooldown.canChange]);

  const openField = (field: Exclude<EditableField, null>) => {
    setError(null);
    setUsernameStatus('idle');
    if (field === 'name') setDraft(profile.displayName);
    else if (field === 'username') setDraft(profile.username);
    else if (field === 'bio') setDraft(profile.bio);
    else if (field === 'photo') setDraft(profile.photoURL);
    else if (field === 'banner') setDraft(profile.bannerURL ?? '');
    setActiveField(field);
  };

  const handleCopyProfileLink = async () => {
    try {
      await navigator.clipboard.writeText(profileCopyUrl);
      setCopiedLink(true);
      setToast('Profil bağlantısı kopyalandı.');
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setToast('Bağlantı kopyalanamadı.');
    }
  };

  const savePatch = async (patch: {
    displayName?: string;
    bio?: string;
    photoURL?: string;
    bannerURL?: string;
  }) => {
    const hasDisplayName = patch.displayName !== undefined;
    const hasBio = patch.bio !== undefined;
    const hasPhotoURL = patch.photoURL !== undefined;
    const hasBannerURL = patch.bannerURL !== undefined;

    const nextDisplayName = hasDisplayName
      ? patch.displayName!.trim()
      : profile.displayName;
    const nextBio = hasBio ? patch.bio!.trim() : profile.bio;
    const nextPhotoURL = hasPhotoURL
      ? patch.photoURL!.trim()
      : profile.photoURL;
    const nextBannerURL = hasBannerURL
      ? patch.bannerURL!.trim()
      : profile.bannerURL ?? '';

    const didChangeName = hasDisplayName && nextDisplayName !== profile.displayName;
    if (hasDisplayName) {
      const nameErr = validateDisplayName(nextDisplayName);
      if (nameErr) {
        setError(nameErr);
        return;
      }
      if (didChangeName && !nameCooldown.canChange) {
        setError(
          `Görünen ad ${IDENTITY_CHANGE_COOLDOWN_DAYS} günde yalnızca bir kez değiştirilebilir. ${nameCooldown.remainingLabel} sonra tekrar deneyebilirsiniz.`,
        );
        return;
      }
    }
    if (hasBio && nextBio.length > LIMITS.BIO_MAX) {
      setError(`Profil açıklaması en fazla ${LIMITS.BIO_MAX} karakter olabilir.`);
      return;
    }
    if (hasPhotoURL) {
      const urlErr = validatePhotoUrl(nextPhotoURL, LIMITS.AVATAR_DATA_MAX);
      if (urlErr) {
        setError(urlErr);
        return;
      }
    }
    if (hasBannerURL && nextBannerURL && !isPresetBanner(nextBannerURL)) {
      const bannerErr = validatePhotoUrl(nextBannerURL, LIMITS.IMAGE_DATA_MAX);
      if (bannerErr) {
        setError(bannerErr);
        return;
      }
    }

    setError(null);
    setSaving(true);
    try {
      const result = await updateUserProfile({
        uid: profile.uid,
        ...(hasDisplayName
          ? {
              displayName: nextDisplayName,
              previousDisplayName: profile.displayName,
              displayNameUpdatedAt: profile.displayNameUpdatedAt,
            }
          : {}),
        ...(hasBio ? { bio: nextBio } : {}),
        ...(hasPhotoURL ? { photoURL: nextPhotoURL } : {}),
        ...(hasBannerURL ? { bannerURL: nextBannerURL } : {}),
      });
      onProfileUpdated({
        ...profile,
        displayName: nextDisplayName,
        bio: nextBio,
        photoURL: nextPhotoURL,
        bannerURL: nextBannerURL,
        ...(didChangeName
          ? { displayNameUpdatedAt: result.displayNameUpdatedAt ?? Timestamp.now() }
          : {}),
      });
      setActiveField(null);
      setToast('Profil güncellendi.');
    } catch (err) {
      setError(
        mapFirestoreError(err, 'Profil güncellenemedi. Lütfen tekrar deneyin.', {
          isMediaWrite:
            (hasPhotoURL && nextPhotoURL.startsWith('data:image/')) ||
            (hasBannerURL && nextBannerURL.startsWith('data:image/')) ||
            profile.photoURL.startsWith('data:image/'),
        }),
      );
    } finally {
      setSaving(false);
    }
  };

  const saveUsernameChange = async () => {
    const cleanNext = normalizeUsername(draft);
    if (cleanNext === profile.username) return;
    if (!usernameCooldown.canChange) {
      setError(
        `Kullanıcı adı ${IDENTITY_CHANGE_COOLDOWN_DAYS} günde yalnızca bir kez değiştirilebilir. ${usernameCooldown.remainingLabel} sonra tekrar deneyebilirsiniz.`,
      );
      return;
    }
    const validationErr = validateUsername(cleanNext);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    if (usernameStatus === 'taken') {
      setError('Bu kullanıcı adı alınmış. Lütfen farklı bir kullanıcı adı seçin.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const result = await changeUsername({
        uid: profile.uid,
        currentUsername: profile.username,
        newUsername: cleanNext,
        usernameUpdatedAt: profile.usernameUpdatedAt,
      });
      onProfileUpdated({
        ...profile,
        username: result.username,
        usernameUpdatedAt: result.usernameUpdatedAt ?? Timestamp.now(),
      });
      setActiveField(null);
      setToast('Kullanıcı adı güncellendi.');
    } catch (err) {
      setError(
        err instanceof Error &&
          err.message.toLocaleLowerCase('tr-TR').includes('kullanıcı adı')
          ? err.message
          : mapFirestoreError(err, 'Kullanıcı adı güncellenemedi. Lütfen tekrar deneyin.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleFieldSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (activeField === 'name') {
      await savePatch({ displayName: draft });
    } else if (activeField === 'username') {
      await saveUsernameChange();
    } else if (activeField === 'bio') {
      await savePatch({ bio: draft });
    } else if (activeField === 'photo') {
      await savePatch({ photoURL: draft });
    } else if (activeField === 'banner') {
      await savePatch({ bannerURL: draft });
    }
  };

  const handleGalleryPhotoPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setProcessingPhoto(true);
    try {
      const dataUrl = await compressAvatarFile(file);
      setDraft(dataUrl);
      if (activeField !== 'photo') {
        await savePatch({ photoURL: dataUrl });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Fotoğraf yüklenirken bir sorun oluştu.',
      );
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleGalleryBannerPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setProcessingPhoto(true);
    try {
      const dataUrl = await compressProfileBannerFile(file);
      setDraft(dataUrl);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Arka plan fotoğrafı yüklenirken bir sorun oluştu.',
      );
    } finally {
      setProcessingPhoto(false);
    }
  };

  // --- Sub-editor view for a single field ---
  if (activeField !== null) {
    const fieldMeta: Record<
      Exclude<EditableField, null>,
      { title: string; readOnly?: boolean }
    > = {
      name: { title: 'Ad', readOnly: !nameCooldown.canChange },
      username: { title: 'Kullanıcı adı', readOnly: !usernameCooldown.canChange },
      bio: { title: 'Profil' },
      photo: { title: 'Fotoğrafı Değiştir' },
      banner: { title: 'Profil arka planı' },
    };
    const meta = fieldMeta[activeField];

    const normalizedDraftUsername = normalizeUsername(draft);
    const isUnchanged =
      (activeField === 'name' && draft.trim() === profile.displayName) ||
      (activeField === 'username' && normalizedDraftUsername === profile.username) ||
      (activeField === 'bio' && draft.trim() === profile.bio) ||
      (activeField === 'photo' && draft.trim() === profile.photoURL) ||
      (activeField === 'banner' && draft.trim() === (profile.bannerURL ?? ''));
    const isUsernameBlocked =
      activeField === 'username' &&
      (!usernameCooldown.canChange ||
        usernameStatus === 'checking' ||
        usernameStatus === 'taken' ||
        Boolean(validateUsername(normalizedDraftUsername)));

    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 bg-[#F7F7FA] flex flex-col"
      >
        <form
          onSubmit={(e) => void handleFieldSubmit(e)}
          className="flex flex-col flex-1 max-w-[680px] w-full mx-auto"
        >
          {/* Sub-view Top Bar */}
          <div className="h-14 px-3 flex items-center justify-between shrink-0 bg-[#F7F7FA]">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setError(null);
                setActiveField(null);
              }}
              className="h-9 px-2 text-[15px] text-[#1E1B2E] hover:opacity-70 cursor-pointer disabled:opacity-50"
            >
              {meta.readOnly ? (
                <ChevronLeft className="w-6 h-6" strokeWidth={2} />
              ) : (
                'İptal'
              )}
            </button>

            <h2 className="text-[16px] font-bold text-[#1E1B2E]">{meta.title}</h2>

            {meta.readOnly ? (
              <span className="w-12" aria-hidden="true" />
            ) : (
              <button
                type="submit"
                disabled={saving || processingPhoto || isUnchanged || isUsernameBlocked}
                className="h-9 px-2 text-[15px] font-semibold text-[#0E9FA5] hover:opacity-80 cursor-pointer disabled:text-[#A5A3B5] disabled:cursor-default inline-flex items-center gap-1"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Kaydet'}
              </button>
            )}
          </div>

          <div className="px-4 pt-4 flex-1 overflow-y-auto">
            {error && (
              <div className="mb-3 flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200/80 text-red-800 text-[13px]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {activeField === 'name' && (
              <div className="space-y-3">
                {!nameCooldown.canChange && (
                  <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-900 text-[13px] leading-snug">
                    <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <div>
                      <p className="font-semibold">
                        Adınızı {nameCooldown.remainingLabel} sonra değiştirebilirsiniz.
                      </p>
                      <p className="text-xs text-amber-800/80 mt-0.5">
                        Bir sonraki değişiklik tarihi: {formatUnlockDate(nameCooldown.nextAllowedAt)}
                      </p>
                    </div>
                  </div>
                )}
                <div className="bg-white rounded-2xl px-4 py-3.5">
                  <label
                    htmlFor="ep-name"
                    className="block text-xs font-medium text-[#8A889E] mb-1.5"
                  >
                    Ad
                  </label>
                  <input
                    id="ep-name"
                    type="text"
                    value={draft}
                    maxLength={LIMITS.DISPLAY_NAME_MAX}
                    disabled={!nameCooldown.canChange}
                    onChange={(e) => setDraft(e.target.value)}
                    autoFocus={nameCooldown.canChange}
                    placeholder="Adınız"
                    className="w-full text-[15px] text-[#1E1B2E] placeholder:text-[#A8A6B8] outline-none bg-transparent disabled:text-[#8A889E]"
                  />
                  <div className="mt-2 pt-2 border-t border-[#F2F2F6] flex justify-end text-xs text-[#8A889E] tabular-nums">
                    {draft.length}/{LIMITS.DISPLAY_NAME_MAX}
                  </div>
                </div>
                <p className="px-2 text-xs text-[#8A889E] leading-relaxed">
                  Görünen adınız {IDENTITY_CHANGE_COOLDOWN_DAYS} günde yalnızca bir kez değiştirilebilir.
                  {nameCooldown.canChange &&
                    ' Kaydettiğinizde yeni bir değişiklik için 7 gün beklemeniz gerekir.'}
                </p>
              </div>
            )}

            {activeField === 'username' && (
              <div className="space-y-3">
                {!usernameCooldown.canChange && (
                  <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-900 text-[13px] leading-snug">
                    <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <div>
                      <p className="font-semibold">
                        Kullanıcı adınızı {usernameCooldown.remainingLabel} sonra değiştirebilirsiniz.
                      </p>
                      <p className="text-xs text-amber-800/80 mt-0.5">
                        Bir sonraki değişiklik tarihi: {formatUnlockDate(usernameCooldown.nextAllowedAt)}
                      </p>
                    </div>
                  </div>
                )}
                <div className="bg-white rounded-2xl px-4 py-3.5">
                  <label
                    htmlFor="ep-username"
                    className="block text-xs font-medium text-[#8A889E] mb-1.5"
                  >
                    Kullanıcı adı
                  </label>
                  <div className="flex items-center gap-1">
                    <span className="text-[15px] font-semibold text-[#8A889E] font-mono">@</span>
                    <input
                      id="ep-username"
                      type="text"
                      value={draft}
                      maxLength={LIMITS.USERNAME_MAX}
                      disabled={!usernameCooldown.canChange}
                      onChange={(e) => {
                        setError(null);
                        setDraft(normalizeUsername(e.target.value));
                      }}
                      autoFocus={usernameCooldown.canChange}
                      placeholder="kullanici_adi"
                      className="flex-1 min-w-0 text-[15px] font-semibold text-[#1E1B2E] font-mono placeholder:text-[#A8A6B8] outline-none bg-transparent disabled:text-[#8A889E]"
                    />
                  </div>
                  <div className="mt-2 pt-2 border-t border-[#F2F2F6] flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#8A889E]">
                      {usernameCooldown.canChange && normalizedDraftUsername !== profile.username ? (
                        usernameStatus === 'checking' ? (
                          <span className="inline-flex items-center gap-1 text-[#6B6880]">
                            <Loader2 className="w-3 h-3 animate-spin" /> Kontrol ediliyor...
                          </span>
                        ) : usernameStatus === 'available' ? (
                          <span className="text-emerald-700 font-medium">Kullanılabilir</span>
                        ) : usernameStatus === 'taken' ? (
                          <span className="text-red-600 font-medium">Bu kullanıcı adı alınmış</span>
                        ) : (
                          validateUsername(normalizedDraftUsername) ?? ''
                        )
                      ) : (
                        'Küçük harf (a-z), rakam ve alt çizgi (_)'
                      )}
                    </span>
                    <span className="text-[#8A889E] tabular-nums shrink-0">
                      {draft.length}/{LIMITS.USERNAME_MAX}
                    </span>
                  </div>
                </div>
                <div className="bg-white rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
                  <span className="text-xs text-[#6B6880] truncate">{profileDisplayUrl}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyProfileLink()}
                    className="h-8 px-3 rounded-full bg-[#F4F4F7] hover:bg-[#EAEAEE] text-xs font-semibold text-[#1E1B2E] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#0E9FA5]" />
                        Kopyalandı
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Bağlantıyı kopyala
                      </>
                    )}
                  </button>
                </div>
                <p className="px-2 text-xs text-[#8A889E] leading-relaxed">
                  Kullanıcı adınız {IDENTITY_CHANGE_COOLDOWN_DAYS} günde yalnızca bir kez değiştirilebilir.
                  {usernameCooldown.canChange &&
                    ' Kaydettiğinizde yeni bir değişiklik için 7 gün beklemeniz gerekir.'}
                </p>
              </div>
            )}

            {activeField === 'bio' && (
              <div className="bg-white rounded-2xl px-4 py-3.5">
                <label
                  htmlFor="ep-bio"
                  className="block text-xs font-medium text-[#8A889E] mb-1.5"
                >
                  Profil açıklaması
                </label>
                <textarea
                  id="ep-bio"
                  rows={4}
                  value={draft}
                  maxLength={LIMITS.BIO_MAX}
                  onChange={(e) => setDraft(e.target.value)}
                  autoFocus
                  placeholder={BIO_PLACEHOLDER}
                  className="w-full text-[15px] text-[#1E1B2E] placeholder:text-[#A8A6B8] outline-none bg-transparent resize-none leading-relaxed"
                />
                <div className="mt-2 pt-2 border-t border-[#F2F2F6] flex justify-end text-xs text-[#8A889E] tabular-nums">
                  {draft.length}/{LIMITS.BIO_MAX}
                </div>
              </div>
            )}

            {activeField === 'photo' && (
              <div className="space-y-4">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleGalleryPhotoPick(e)}
                  className="hidden"
                />
                <div className="flex flex-col items-center py-4 gap-2">
                  <button
                    type="button"
                    disabled={processingPhoto || saving}
                    onClick={() => photoInputRef.current?.click()}
                    aria-label="Galeriden fotoğraf seç"
                    className="relative rounded-full overflow-hidden cursor-pointer group focus:outline-none focus:ring-2 focus:ring-[#0E9FA5] focus:ring-offset-2 disabled:opacity-60"
                  >
                    <Avatar
                      name={profile.displayName}
                      src={draft}
                      size="xl"
                    />
                    <span className="absolute inset-0 bg-black/30 group-hover:bg-black/40 transition-colors flex items-center justify-center">
                      {processingPhoto ? (
                        <Loader2 className="w-7 h-7 text-white animate-spin" />
                      ) : (
                        <Camera className="w-7 h-7 text-white drop-shadow" strokeWidth={2} />
                      )}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={processingPhoto || saving}
                  onClick={() => photoInputRef.current?.click()}
                  className="w-full bg-white hover:bg-[#FAFAFC] rounded-2xl px-4 py-3.5 text-sm font-semibold text-[#0E9FA5] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {processingPhoto ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ImagePlus className="w-4 h-4" />
                  )}
                  Galeriden fotoğraf seç
                </button>

                {(profile.photoURL || draft) && (
                  <button
                    type="button"
                    disabled={saving || processingPhoto}
                    onClick={() => void savePatch({ photoURL: '' })}
                    className="w-full bg-white hover:bg-red-50/70 rounded-2xl px-4 py-3.5 text-sm font-medium text-red-600 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                    Mevcut fotoğrafı kaldır
                  </button>
                )}
              </div>
            )}

            {activeField === 'banner' && (() => {
              const previewPreset = getProfileBannerPreset(draft);
              const isImageDraft = Boolean(draft && !previewPreset);
              return (
                <div className="space-y-4 pb-8">
                  <input
                    ref={bannerInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleGalleryBannerPick(e)}
                    className="hidden"
                  />

                  {/* Live Profile Header Preview */}
                  <div className="relative bg-white rounded-2xl overflow-hidden border border-[#ECECF2] shadow-xs">
                    <div
                      className={`relative h-36 w-full ${
                        previewPreset
                          ? previewPreset.className
                          : isImageDraft
                            ? 'bg-[#1E1B2E]'
                            : 'bg-white'
                      }`}
                    >
                      {isImageDraft && (
                        <img
                          src={draft}
                          alt="Profil arka plan önizlemesi"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      )}
                      {draft && (
                        <div className="absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-white" />
                      )}
                      {!draft && (
                        <div className="absolute inset-0 flex items-center justify-center text-xs text-[#A09EAF]">
                          Varsayılan beyaz arka plan
                        </div>
                      )}
                    </div>
                    <div className="relative -mt-12 pb-4 flex flex-col items-center text-center px-4">
                      <div className="p-[3px] bg-white rounded-full shadow-xs">
                        <Avatar
                          name={profile.displayName}
                          src={profile.photoURL}
                          size="lg"
                        />
                      </div>
                      <p className="mt-1.5 text-[15px] font-bold text-[#12101A]">
                        {profile.displayName}
                      </p>
                      <p className="text-xs text-[#7B7891]">@{profile.username}</p>
                    </div>
                  </div>

                  {/* Gallery Photo Picker */}
                  <button
                    type="button"
                    disabled={processingPhoto || saving}
                    onClick={() => bannerInputRef.current?.click()}
                    className="w-full bg-white hover:bg-[#FAFAFC] rounded-2xl px-4 py-3.5 text-sm font-semibold text-[#0E9FA5] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {processingPhoto ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ImagePlus className="w-4 h-4" />
                    )}
                    Galeriden arka plan fotoğrafı seç
                  </button>

                  {/* Preset Gradients */}
                  <div className="bg-white rounded-2xl p-4">
                    <p className="text-xs font-medium text-[#8A889E] mb-3">
                      Hazır arka plan temaları
                    </p>
                    <div className="grid grid-cols-4 gap-2.5">
                      {PROFILE_BANNER_PRESETS.map((preset) => {
                        const selected = draft === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setError(null);
                              setDraft(preset.id);
                            }}
                            aria-label={preset.label}
                            title={preset.label}
                            className={`relative h-14 rounded-xl overflow-hidden cursor-pointer transition-transform active:scale-95 ${preset.swatchClass} ${
                              selected
                                ? 'ring-2 ring-offset-2 ring-[#12101A]'
                                : 'hover:brightness-95'
                            }`}
                          >
                            {selected && (
                              <span className="absolute inset-0 bg-black/20 flex items-center justify-center">
                                <Check className="w-5 h-5 text-white drop-shadow" strokeWidth={3} />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {(currentBanner || draft) && (
                    <button
                      type="button"
                      disabled={saving || processingPhoto}
                      onClick={() => void savePatch({ bannerURL: '' })}
                      className="w-full bg-white hover:bg-red-50/70 rounded-2xl px-4 py-3.5 text-sm font-medium text-red-600 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                      Arka planı kaldır (beyaza dön)
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        </form>
      </div>
    );
  }

  // --- Main "Profili düzenle" overview screen ---
  const bannerPreset = getProfileBannerPreset(currentBanner);
  const hasImageBanner = Boolean(currentBanner && !bannerPreset);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-[#F7F7FA] flex flex-col overflow-y-auto"
    >
      {toast && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-full bg-[#1E1B2E] text-white text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}

      <div className="max-w-[780px] w-full mx-auto flex flex-col flex-1 pb-12">
        {/* Top Banner Hero */}
        <div className="relative h-44 sm:h-52 w-full shrink-0 overflow-hidden bg-gradient-to-br from-[#2B1F68] via-[#4C1D95] to-[#0E7490]">
          {bannerPreset ? (
            <div className={`w-full h-full ${bannerPreset.className}`} />
          ) : hasImageBanner ? (
            <img
              src={currentBanner}
              alt="Profil arka planı"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/15 to-black/35" />

          {/* Floating Header Actions Over Banner */}
          <div className="absolute top-0 inset-x-0 h-14 px-2 sm:px-3 pt-[env(safe-area-inset-top)] flex items-center justify-between z-10">
            <button
              type="button"
              onClick={onClose}
              aria-label="Geri"
              className="w-10 h-10 rounded-full flex items-center justify-center text-white bg-black/25 hover:bg-black/40 backdrop-blur-xs transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6" strokeWidth={2.2} />
            </button>

            <button
              type="button"
              onClick={() => openField('banner')}
              className="h-8 px-3.5 rounded-full bg-black/35 hover:bg-black/50 backdrop-blur-xs text-[13px] font-semibold text-white transition-colors cursor-pointer"
            >
              Arka planı değiştir
            </button>
          </div>
        </div>

        {/* Rounded Sheet Body Overlapping Banner */}
        <div className="relative -mt-8 bg-[#F7F7FA] rounded-t-[28px] flex-1 px-0 pt-0 pb-8">
          {/* Overlapping Avatar + Camera Overlay + Fotoğrafı Değiştir */}
          <div className="flex flex-col items-center -mt-12 pb-6">
            <button
              type="button"
              onClick={() => openField('photo')}
              aria-label="Fotoğrafı Değiştir"
              className="relative rounded-full p-1 bg-[#F7F7FA] cursor-pointer group focus:outline-none focus:ring-2 focus:ring-[#0E9FA5] focus:ring-offset-2"
            >
              <div className="relative rounded-full overflow-hidden">
                <Avatar name={profile.displayName} src={profile.photoURL} size="xl" />
                <span className="absolute inset-0 bg-black/30 group-hover:bg-black/40 transition-colors flex items-center justify-center">
                  <Camera className="w-7 h-7 text-white drop-shadow" strokeWidth={2} />
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openField('photo')}
              className="mt-2.5 text-[14.5px] font-semibold text-[#0E9FA5] hover:text-[#0B8287] transition-colors cursor-pointer"
            >
              Fotoğrafı Değiştir
            </button>
          </div>

          {/* Card 1: Identity Rows (Ad, Kullanıcı Adı, Profile Link) */}
          <div className="mx-3 sm:mx-4 bg-white rounded-2xl overflow-hidden divide-y divide-[#F2F2F6] shadow-[0_1px_3px_rgba(18,16,26,0.03)]">
            <button
              type="button"
              onClick={() => openField('name')}
              className="w-full px-4 sm:px-5 py-4 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
            >
              <span className="w-24 sm:w-28 shrink-0 text-[14px] text-[#8A889E]">
                Ad
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-semibold text-[#1E1B2E] truncate">
                  {profile.displayName}
                </span>
                {!nameCooldown.canChange && (
                  <span className="block text-[11.5px] text-amber-700 mt-0.5">
                    {nameCooldown.remainingLabel} sonra değiştirilebilir
                  </span>
                )}
              </span>
              <ChevronRight className="w-4 h-4 text-[#A5A3B5] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => openField('username')}
              className="w-full px-4 sm:px-5 py-4 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
            >
              <span className="w-24 sm:w-28 shrink-0 text-[14px] text-[#8A889E]">
                Kullanıcı Adı
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-semibold text-[#1E1B2E] truncate">
                  @{profile.username}
                </span>
                {!usernameCooldown.canChange && (
                  <span className="block text-[11.5px] text-amber-700 mt-0.5">
                    {usernameCooldown.remainingLabel} sonra değiştirilebilir
                  </span>
                )}
              </span>
              <ChevronRight className="w-4 h-4 text-[#A5A3B5] shrink-0" />
            </button>

            <div className="w-full px-4 sm:px-5 py-4 flex items-center gap-3">
              <span className="w-24 sm:w-28 shrink-0" aria-hidden="true" />
              <span className="flex-1 min-w-0 text-[14px] font-semibold text-[#1E1B2E] truncate">
                {profileDisplayUrl}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyProfileLink()}
                aria-label="Profil bağlantısını kopyala"
                title="Profil bağlantısını kopyala"
                className="w-8 h-8 -mr-1.5 rounded-full flex items-center justify-center text-[#5A576C] hover:bg-[#F4F4F7] hover:text-[#1E1B2E] transition-colors cursor-pointer shrink-0"
              >
                {copiedLink ? (
                  <Check className="w-4 h-4 text-[#0E9FA5]" strokeWidth={2.5} />
                ) : (
                  <Copy className="w-4 h-4" strokeWidth={1.9} />
                )}
              </button>
            </div>
          </div>

          {/* Section: Temel bilgiler */}
          <h2 className="px-5 sm:px-6 pt-5 pb-2 text-[13px] font-medium text-[#8A889E]">
            Temel bilgiler
          </h2>
          <div className="mx-3 sm:mx-4 bg-white rounded-2xl overflow-hidden divide-y divide-[#F2F2F6] shadow-[0_1px_3px_rgba(18,16,26,0.03)]">
            <button
              type="button"
              onClick={() => openField('bio')}
              className="w-full px-4 sm:px-5 py-4 flex items-start gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
            >
              <span className="w-24 sm:w-28 shrink-0 text-[14px] text-[#8A889E] pt-0.5">
                Biyografi
              </span>
              <span
                className={`flex-1 min-w-0 text-[14.5px] font-medium leading-snug break-words ${
                  profile.bio ? 'text-[#1E1B2E]' : 'text-[#A09EAF] font-normal'
                }`}
              >
                {profile.bio || BIO_PLACEHOLDER}
              </span>
              <ChevronRight className="w-4 h-4 text-[#A5A3B5] shrink-0 mt-1" />
            </button>
          </div>

          <ProfileLinksEditor profile={profile} onProfileUpdated={onProfileUpdated} />
        </div>
      </div>
    </div>
  );
}
