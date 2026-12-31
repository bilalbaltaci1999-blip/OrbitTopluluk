import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ImagePlus,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { compressProfileAvatar, compressProfileBanner } from '../lib/imagePicker';
import { LIMITS, validateDisplayName } from '../lib/validation';
import { updateUserProfile } from '../services/socialService';
import type { PublicProfile } from '../types';
import { Avatar } from './Avatar';
import { buildProfileShareUrl } from './InviteFriendsSheet';

type FieldSheet = null | 'displayName' | 'username' | 'bio';
type MediaKind = 'photoURL' | 'bannerURL';

interface EditProfileModalProps {
  profile: PublicProfile;
  onClose: () => void;
  onSaved: (next: PublicProfile) => void;
}

const DEFAULT_BANNER_PATH = '/src/assets/images/profile_banner_minimal_1798661966515.jpg';

export function EditProfileModal({
  profile,
  onClose,
  onSaved,
}: EditProfileModalProps) {
  const [activeField, setActiveField] = useState<FieldSheet>(null);
  const [mediaMenu, setMediaMenu] = useState<MediaKind | null>(null);
  const [draftValue, setDraftValue] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingMedia, setSavingMedia] = useState<MediaKind | null>(null);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const activeBannerSrc = profile.bannerURL?.trim() || DEFAULT_BANNER_PATH;
  const displayShareLink = `orbitsohbet.com/@${profile.username}`;
  const fullShareUrl = buildProfileShareUrl(profile.username);

  useEffect(() => {
    setBannerFailed(false);
  }, [activeBannerSrc]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const openField = (field: FieldSheet) => {
    setFieldError(null);
    if (field === 'displayName') setDraftValue(profile.displayName);
    else if (field === 'bio') setDraftValue(profile.bio);
    else setDraftValue(profile.username);
    setActiveField(field);
  };

  const triggerGalleryPicker = (kind: MediaKind) => {
    setMediaMenu(null);
    if (savingMedia) return;
    if (kind === 'photoURL') avatarInputRef.current?.click();
    else bannerInputRef.current?.click();
  };

  const handleMediaActionClick = (kind: MediaKind) => {
    if (savingMedia) return;
    const hasCustom =
      kind === 'photoURL' ? Boolean(profile.photoURL?.trim()) : Boolean(profile.bannerURL?.trim());
    if (hasCustom) {
      setMediaMenu(kind);
    } else {
      triggerGalleryPicker(kind);
    }
  };

  const handleGalleryFileChange = async (
    kind: MediaKind,
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || savingMedia) return;

    setSavingMedia(kind);
    try {
      const dataUrl =
        kind === 'photoURL'
          ? await compressProfileAvatar(file)
          : await compressProfileBanner(file);

      const saved = await updateUserProfile({
        uid: profile.uid,
        displayName: profile.displayName,
        bio: profile.bio,
        location: profile.location,
        photoURL: kind === 'photoURL' ? dataUrl : profile.photoURL,
        ...(kind === 'bannerURL' ? { bannerURL: dataUrl } : {}),
      });

      onSaved({
        ...profile,
        displayName: saved.displayName,
        bio: saved.bio,
        location: saved.location,
        photoURL: saved.photoURL,
        ...(typeof saved.bannerURL === 'string' ? { bannerURL: saved.bannerURL } : {}),
      });
      setToast(
        kind === 'bannerURL' ? 'Arka plan güncellendi' : 'Profil fotoğrafı güncellendi',
      );
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'Görsel kaydedilemedi. Lütfen tekrar deneyin.';
      setToast(message);
    } finally {
      setSavingMedia(null);
    }
  };

  const handleClearMediaField = async (kind: MediaKind) => {
    if (savingMedia) return;
    setMediaMenu(null);
    setSavingMedia(kind);
    try {
      const saved = await updateUserProfile({
        uid: profile.uid,
        displayName: profile.displayName,
        bio: profile.bio,
        location: profile.location,
        photoURL: kind === 'photoURL' ? '' : profile.photoURL,
        ...(kind === 'bannerURL' ? { bannerURL: '' } : {}),
      });
      onSaved({
        ...profile,
        displayName: saved.displayName,
        bio: saved.bio,
        location: saved.location,
        photoURL: saved.photoURL,
        ...(typeof saved.bannerURL === 'string' ? { bannerURL: saved.bannerURL } : {}),
      });
      setToast(
        kind === 'bannerURL'
          ? 'Varsayılan arka plan geri yüklendi'
          : 'Profil fotoğrafı kaldırıldı',
      );
    } catch {
      setToast('Görsel kaldırılamadı. Lütfen tekrar deneyin.');
    } finally {
      setSavingMedia(null);
    }
  };

  const handleCopyProfileLink = async () => {
    try {
      await navigator.clipboard.writeText(fullShareUrl);
    } catch {
      try {
        await navigator.clipboard.writeText(`@${profile.username}`);
      } catch {
        // Ignore clipboard errors in restricted contexts
      }
    }
    setCopiedLink(true);
    setToast('Bağlantı kopyalandı');
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleSaveField = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activeField || activeField === 'username' || saving) return;
    setFieldError(null);

    const nextDisplayName =
      activeField === 'displayName' ? draftValue.trim() : profile.displayName;
    const nextBio = activeField === 'bio' ? draftValue.trim() : profile.bio;

    if (activeField === 'displayName') {
      const err = validateDisplayName(nextDisplayName);
      if (err) {
        setFieldError(err);
        return;
      }
    }

    setSaving(true);
    try {
      const saved = await updateUserProfile({
        uid: profile.uid,
        displayName: nextDisplayName,
        bio: nextBio,
        location: profile.location,
        photoURL: profile.photoURL,
      });
      onSaved({
        ...profile,
        displayName: saved.displayName,
        bio: saved.bio,
        location: saved.location,
        photoURL: saved.photoURL,
      });
      setActiveField(null);
      setToast('Profil güncellendi');
    } catch {
      setFieldError('Değişiklik kaydedilemedi. Lütfen tekrar deneyin.');
    } finally {
      setSaving(false);
    }
  };

  const fieldMeta: Record<
    Exclude<FieldSheet, null>,
    { title: string; placeholder: string; maxLength?: number }
  > = {
    displayName: {
      title: 'Ad',
      placeholder: 'Adınız',
      maxLength: LIMITS.DISPLAY_NAME_MAX,
    },
    username: {
      title: 'Kullanıcı Adı',
      placeholder: profile.username,
    },
    bio: {
      title: 'Biyografi',
      placeholder: 'Kendinizden kısaca bahsedin...',
      maxLength: LIMITS.BIO_MAX,
    },
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Profili düzenle"
      className="fixed inset-0 z-50 bg-white sm:bg-black/45 flex items-center justify-center sm:p-4"
    >
      {/* Hidden Gallery Inputs */}
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleGalleryFileChange('photoURL', e)}
      />
      <input
        ref={bannerInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleGalleryFileChange('bannerURL', e)}
      />

      <div className="relative w-full h-full sm:h-[88vh] sm:max-w-[460px] bg-white sm:rounded-2xl sm:border sm:border-[#E6E6EE] sm:shadow-2xl flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto pb-[calc(2rem+env(safe-area-inset-bottom))]">
          {/* Cover Banner with Back + Arka planı değiştir */}
          <div className="relative h-44 w-full overflow-hidden bg-[#241957]">
            {!bannerFailed ? (
              <img
                src={activeBannerSrc}
                alt="Profil arka planı"
                referrerPolicy="no-referrer"
                onError={() => setBannerFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#1B1345] via-[#34237A] to-[#4A3898]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/20 to-black/30" />

            {savingMedia === 'bannerURL' && (
              <div className="absolute inset-0 bg-black/45 flex items-center justify-center z-20">
                <Loader2 className="w-7 h-7 text-white animate-spin" />
              </div>
            )}

            <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onClose}
                aria-label="Geri"
                className="w-10 h-10 rounded-full bg-black/35 hover:bg-black/55 text-white flex items-center justify-center backdrop-blur-xs transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-6 h-6" strokeWidth={2.2} />
              </button>

              <button
                type="button"
                disabled={savingMedia !== null}
                onClick={() => handleMediaActionClick('bannerURL')}
                className="h-9 px-3.5 rounded-full bg-black/40 hover:bg-black/60 text-white text-[14px] font-semibold backdrop-blur-xs transition-colors cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                <ImagePlus className="w-4 h-4" />
                Arka planı değiştir
              </button>
            </div>
          </div>

          {/* Rounded Sheet Surface Overlapping Banner */}
          <div className="relative -mt-6 bg-white rounded-t-3xl px-4 pt-1">
            {/* Overlapping Circular Avatar with Camera Overlay */}
            <div className="flex flex-col items-center -mt-14">
              <button
                type="button"
                disabled={savingMedia !== null}
                onClick={() => handleMediaActionClick('photoURL')}
                aria-label="Fotoğrafı Değiştir"
                className="relative rounded-full p-1 bg-white shadow-md cursor-pointer group disabled:opacity-80"
              >
                <div className="relative rounded-full overflow-hidden">
                  <Avatar
                    name={profile.displayName}
                    src={profile.photoURL}
                    size="xl"
                    className="w-24 h-24 text-2xl"
                  />
                  <div className="absolute inset-0 bg-black/30 group-hover:bg-black/45 transition-colors flex items-center justify-center">
                    {savingMedia === 'photoURL' ? (
                      <Loader2 className="w-7 h-7 text-white animate-spin" />
                    ) : (
                      <Camera className="w-8 h-8 text-white drop-shadow" strokeWidth={2} />
                    )}
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={savingMedia !== null}
                onClick={() => handleMediaActionClick('photoURL')}
                className="mt-2.5 text-[15px] font-semibold text-[#0E8D9B] hover:text-[#0A6F7B] transition-colors cursor-pointer disabled:opacity-60"
              >
                {savingMedia === 'photoURL' ? 'Kaydediliyor...' : 'Galeriden Fotoğraf Seç'}
              </button>
            </div>

            {/* Primary Info Card (Ad, Kullanıcı Adı, Share Link) */}
            <div className="mt-5 rounded-2xl bg-[#F7F7FA] divide-y divide-[#ECECF2] overflow-hidden">
              <button
                type="button"
                onClick={() => openField('displayName')}
                className="w-full px-4 py-4 flex items-center gap-3 text-left hover:bg-[#F0F0F5] transition-colors cursor-pointer"
              >
                <span className="w-28 shrink-0 text-[15px] font-medium text-[#7B7891]">
                  Ad
                </span>
                <span className="flex-1 min-w-0 text-[15px] font-bold text-[#12101A] truncate">
                  {profile.displayName}
                </span>
                <ChevronRight className="w-5 h-5 text-[#9E9CB0] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => openField('username')}
                className="w-full px-4 py-4 flex items-center gap-3 text-left hover:bg-[#F0F0F5] transition-colors cursor-pointer"
              >
                <span className="w-28 shrink-0 text-[15px] font-medium text-[#7B7891]">
                  Kullanıcı Adı
                </span>
                <span className="flex-1 min-w-0 text-[15px] font-bold text-[#12101A] truncate">
                  {profile.username}
                </span>
                <ChevronRight className="w-5 h-5 text-[#9E9CB0] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => void handleCopyProfileLink()}
                className="w-full px-4 py-4 flex items-center gap-3 text-left hover:bg-[#F0F0F5] transition-colors cursor-pointer"
              >
                <span className="w-28 shrink-0" aria-hidden="true" />
                <span className="flex-1 min-w-0 text-[15px] font-bold text-[#12101A] truncate">
                  {displayShareLink}
                </span>
                {copiedLink ? (
                  <Check className="w-4 h-4 text-[#0E8D9B] shrink-0" />
                ) : (
                  <Copy className="w-4 h-4 text-[#7B7891] shrink-0" />
                )}
              </button>
            </div>

            {/* Temel bilgiler Section (Bio only, no location prompt) */}
            <p className="mt-6 mb-2.5 px-2 text-[14px] font-semibold text-[#8A889E]">
              Temel bilgiler
            </p>

            <div className="rounded-2xl bg-[#F7F7FA] overflow-hidden">
              <button
                type="button"
                onClick={() => openField('bio')}
                className="w-full px-4 py-4 flex items-start gap-3 text-left hover:bg-[#F0F0F5] transition-colors cursor-pointer"
              >
                <span className="w-28 shrink-0 text-[15px] font-medium text-[#7B7891] pt-0.5">
                  Biyografi
                </span>
                <span
                  className={`flex-1 min-w-0 text-[15px] leading-snug break-words ${
                    profile.bio.trim()
                      ? 'font-bold text-[#12101A]'
                      : 'font-medium text-[#9E9CB0]'
                  }`}
                >
                  {profile.bio.trim() || 'Biyografi ekleyin'}
                </span>
                <ChevronRight className="w-5 h-5 text-[#9E9CB0] shrink-0 mt-0.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Toast Pill */}
        {toast && (
          <div
            role="status"
            className="fixed top-12 left-1/2 -translate-x-1/2 z-[80] max-w-[90vw] px-4 py-2 rounded-xl bg-[#12101A]/90 text-white text-xs font-semibold shadow-xl text-center"
          >
            {toast}
          </div>
        )}
      </div>

      {/* Gallery Media Action Sheet (only shown when a custom photo/banner already exists) */}
      {mediaMenu && (
        <div
          className="fixed inset-0 z-[70] bg-black/45 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setMediaMenu(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[380px] bg-white rounded-t-3xl sm:rounded-2xl p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl space-y-2"
          >
            <h2 className="text-center text-[15px] font-bold text-[#12101A] pb-1">
              {mediaMenu === 'bannerURL' ? 'Profil arka planı' : 'Profil fotoğrafı'}
            </h2>
            <button
              type="button"
              onClick={() => triggerGalleryPicker(mediaMenu)}
              className="w-full h-12 px-4 rounded-xl bg-[#F4F4F8] hover:bg-[#EAEAF2] text-[#12101A] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <ImagePlus className="w-4 h-4 text-[#0E8D9B]" />
              Galeriden yeni görsel seç
            </button>
            <button
              type="button"
              onClick={() => void handleClearMediaField(mediaMenu)}
              className="w-full h-12 px-4 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              {mediaMenu === 'bannerURL' ? 'Varsayılan arka plana dön' : 'Fotoğrafı kaldır'}
            </button>
            <button
              type="button"
              onClick={() => setMediaMenu(null)}
              className="w-full h-11 rounded-xl text-[#6B6880] hover:bg-[#F5F5F9] text-sm font-medium cursor-pointer transition-colors"
            >
              İptal
            </button>
          </div>
        </div>
      )}

      {/* Field Editor Sub-Sheet */}
      {activeField && (
        <div
          className="fixed inset-0 z-[70] bg-black/45 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => !saving && setActiveField(null)}
        >
          <form
            noValidate
            onSubmit={(e) => void handleSaveField(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[420px] bg-white rounded-t-3xl sm:rounded-2xl p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl space-y-4"
          >
            <div className="relative flex items-center justify-center">
              <h2 className="text-[16px] font-bold text-[#12101A]">
                {fieldMeta[activeField].title}
              </h2>
              <button
                type="button"
                disabled={saving}
                onClick={() => setActiveField(null)}
                aria-label="Kapat"
                className="w-8 h-8 rounded-full hover:bg-[#F5F5F9] flex items-center justify-center absolute right-0 cursor-pointer"
              >
                <X className="w-5 h-5 text-[#12101A]" />
              </button>
            </div>

            {activeField === 'username' ? (
              <div className="space-y-3 text-center py-2">
                <p className="text-lg font-mono font-bold text-[#12101A]">
                  @{profile.username}
                </p>
                <p className="text-xs text-[#6B6880] leading-relaxed">
                  Kullanıcı adınız profil bağlantınızda benzersiz olarak rezerve edilir ve
                  diğer kullanıcılarla çakışmaması için sabit tutulur.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    void handleCopyProfileLink();
                    setActiveField(null);
                  }}
                  className="w-full h-11 rounded-full bg-[#12101A] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  Profil bağlantısını kopyala
                </button>
              </div>
            ) : (
              <>
                {activeField === 'bio' ? (
                  <div>
                    <textarea
                      value={draftValue}
                      maxLength={LIMITS.BIO_MAX}
                      rows={4}
                      autoFocus
                      onChange={(e) => setDraftValue(e.target.value)}
                      placeholder={fieldMeta.bio.placeholder}
                      className="w-full p-3.5 text-sm bg-[#F4F4F8] focus:bg-white border border-transparent focus:border-[#0E8D9B] rounded-xl outline-none resize-none"
                    />
                    <p className="mt-1 text-right text-[11px] text-[#8A889E] tabular-nums">
                      {draftValue.length}/{LIMITS.BIO_MAX}
                    </p>
                  </div>
                ) : (
                  <input
                    type="text"
                    value={draftValue}
                    maxLength={fieldMeta[activeField].maxLength}
                    autoFocus
                    onChange={(e) => setDraftValue(e.target.value)}
                    placeholder={fieldMeta[activeField].placeholder}
                    className="w-full h-11 px-3.5 text-sm bg-[#F4F4F8] focus:bg-white border border-transparent focus:border-[#0E8D9B] rounded-xl outline-none"
                  />
                )}

                {fieldError && (
                  <p className="text-xs font-medium text-red-600">{fieldError}</p>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 h-11 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                    Kaydet
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
