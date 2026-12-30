import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ImagePlus,
  Loader2,
  Trash2,
} from 'lucide-react';
import type { PublicProfile } from '../types';
import { LIMITS, validateDisplayName, validatePhotoUrl } from '../lib/validation';
import { compressAvatarFile } from '../lib/imageUpload';
import { mapFirestoreError } from '../lib/firestoreErrors';
import { updateUserProfile } from '../services/socialService';
import { Avatar } from './Avatar';

type EditableField = null | 'name' | 'username' | 'bio' | 'photo';

interface EditProfileViewProps {
  profile: PublicProfile;
  onClose: () => void;
  onProfileUpdated: (next: PublicProfile) => void;
}

const BIO_PLACEHOLDER =
  'Kim olduğunuz veya hesabınızın neyle ilgili olduğu hakkında kısa bir açıklama yazın';

export function EditProfileView({
  profile,
  onClose,
  onProfileUpdated,
}: EditProfileViewProps) {
  const [activeField, setActiveField] = useState<EditableField>(null);
  const [draft, setDraft] = useState('');
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const profileHost =
    typeof window !== 'undefined' && window.location.host
      ? window.location.host
      : 'orbitsohbet.app';
  const profileDisplayUrl = `${profileHost}/@${profile.username}`;
  const profileCopyUrl =
    typeof window !== 'undefined' && window.location.origin
      ? `${window.location.origin}/@${profile.username}`
      : `https://orbitsohbet.app/@${profile.username}`;

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const openField = (field: Exclude<EditableField, null>) => {
    setError(null);
    if (field === 'name') setDraft(profile.displayName);
    else if (field === 'username') setDraft(profile.username);
    else if (field === 'bio') setDraft(profile.bio);
    else if (field === 'photo') setDraft(profile.photoURL);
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
  }) => {
    const hasDisplayName = patch.displayName !== undefined;
    const hasBio = patch.bio !== undefined;
    const hasPhotoURL = patch.photoURL !== undefined;

    const nextDisplayName = hasDisplayName
      ? patch.displayName!.trim()
      : profile.displayName;
    const nextBio = hasBio ? patch.bio!.trim() : profile.bio;
    const nextPhotoURL = hasPhotoURL
      ? patch.photoURL!.trim()
      : profile.photoURL;

    if (hasDisplayName) {
      const nameErr = validateDisplayName(nextDisplayName);
      if (nameErr) {
        setError(nameErr);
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

    setError(null);
    setSaving(true);
    try {
      await updateUserProfile({
        uid: profile.uid,
        ...(hasDisplayName ? { displayName: nextDisplayName } : {}),
        ...(hasBio ? { bio: nextBio } : {}),
        ...(hasPhotoURL ? { photoURL: nextPhotoURL } : {}),
      });
      onProfileUpdated({
        ...profile,
        displayName: nextDisplayName,
        bio: nextBio,
        photoURL: nextPhotoURL,
      });
      setActiveField(null);
      setToast('Profil güncellendi.');
    } catch (err) {
      setError(
        mapFirestoreError(err, 'Profil güncellenemedi. Lütfen tekrar deneyin.', {
          isMediaWrite:
            (hasPhotoURL && nextPhotoURL.startsWith('data:image/')) ||
            profile.photoURL.startsWith('data:image/'),
        }),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleFieldSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (activeField === 'name') {
      await savePatch({ displayName: draft });
    } else if (activeField === 'bio') {
      await savePatch({ bio: draft });
    } else if (activeField === 'photo') {
      await savePatch({ photoURL: draft });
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

  // --- Sub-editor view for a single field ---
  if (activeField !== null) {
    const fieldMeta: Record<
      Exclude<EditableField, null>,
      { title: string; readOnly?: boolean }
    > = {
      name: { title: 'Ad' },
      username: { title: 'Kullanıcı adı', readOnly: true },
      bio: { title: 'Profil' },
      photo: { title: 'Fotoğrafı Değiştir' },
    };
    const meta = fieldMeta[activeField];

    const isUnchanged =
      (activeField === 'name' && draft.trim() === profile.displayName) ||
      (activeField === 'bio' && draft.trim() === profile.bio) ||
      (activeField === 'photo' && draft.trim() === profile.photoURL);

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
                disabled={saving || isUnchanged}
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
                  onChange={(e) => setDraft(e.target.value)}
                  autoFocus
                  placeholder="Adınız"
                  className="w-full text-[15px] text-[#1E1B2E] placeholder:text-[#A8A6B8] outline-none bg-transparent"
                />
                <div className="mt-2 pt-2 border-t border-[#F2F2F6] flex justify-end text-xs text-[#8A889E] tabular-nums">
                  {draft.length}/{LIMITS.DISPLAY_NAME_MAX}
                </div>
              </div>
            )}

            {activeField === 'username' && (
              <div className="space-y-3">
                <div className="bg-white rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-[#8A889E] mb-0.5">
                      Kullanıcı adı
                    </p>
                    <p className="text-[15px] font-semibold text-[#1E1B2E] font-mono">
                      @{profile.username}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyProfileLink()}
                    className="h-9 px-3.5 rounded-full bg-[#F4F4F7] hover:bg-[#EAEAEE] text-xs font-semibold text-[#1E1B2E] inline-flex items-center gap-1.5 cursor-pointer"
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
                  Kullanıcı adınız topluluk içinde benzersiz olarak ayrılmıştır ve hesap oluşturulduktan sonra değiştirilemez.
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
          </div>
        </form>
      </div>
    );
  }

  // --- Main "Profili düzenle" overview screen ---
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

      <div className="max-w-[780px] w-full mx-auto flex flex-col flex-1 pb-10">
        {/* Top Bar */}
        <div className="sticky top-0 z-10 h-14 px-2 sm:px-3 bg-[#F7F7FA]/95 backdrop-blur-xs flex items-center justify-center shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Geri"
            className="absolute left-2 sm:left-3 w-10 h-10 rounded-full flex items-center justify-center text-[#1E1B2E] hover:bg-black/5 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" strokeWidth={2.1} />
          </button>
          <h1 className="text-[17px] font-bold text-[#1E1B2E] tracking-tight">
            Profili düzenle
          </h1>
        </div>

        {/* Centered Avatar + Camera Overlay + Fotoğrafı Değiştir */}
        <div className="pt-4 pb-6 flex flex-col items-center">
          <button
            type="button"
            onClick={() => openField('photo')}
            aria-label="Fotoğrafı Değiştir"
            className="relative rounded-full overflow-hidden cursor-pointer group focus:outline-none focus:ring-2 focus:ring-[#0E9FA5] focus:ring-offset-2"
          >
            <Avatar name={profile.displayName} src={profile.photoURL} size="xl" />
            <span className="absolute inset-0 bg-black/30 group-hover:bg-black/40 transition-colors flex items-center justify-center">
              <Camera className="w-7 h-7 text-white drop-shadow" strokeWidth={2} />
            </span>
          </button>

          <button
            type="button"
            onClick={() => openField('photo')}
            className="mt-3 text-[14px] font-semibold text-[#0E9FA5] hover:text-[#0B8287] transition-colors cursor-pointer"
          >
            Fotoğrafı Değiştir
          </button>
        </div>

        {/* Card 1: Identity Rows (Ad, Kullanıcı adı, Profile Link) */}
        <div className="mx-2.5 sm:mx-4 bg-white rounded-2xl overflow-hidden divide-y divide-[#F2F2F6]">
          <button
            type="button"
            onClick={() => openField('name')}
            className="w-full px-4 sm:px-5 py-4 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
          >
            <span className="w-24 sm:w-28 shrink-0 text-[14px] text-[#8A889E]">
              Ad
            </span>
            <span className="flex-1 min-w-0 text-[15px] font-semibold text-[#1E1B2E] truncate">
              {profile.displayName}
            </span>
            <ChevronRight className="w-4 h-4 text-[#A5A3B5] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => openField('username')}
            className="w-full px-4 sm:px-5 py-4 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
          >
            <span className="w-24 sm:w-28 shrink-0 text-[14px] text-[#8A889E]">
              Kullanıcı adı
            </span>
            <span className="flex-1 min-w-0 text-[15px] font-semibold text-[#1E1B2E] truncate">
              {profile.username}
            </span>
            <ChevronRight className="w-4 h-4 text-[#A5A3B5] shrink-0" />
          </button>

          <div className="w-full px-4 sm:px-5 py-4 flex items-center gap-3">
            <span className="w-24 sm:w-28 shrink-0" aria-hidden="true" />
            <span className="flex-1 min-w-0 text-[14px] font-medium text-[#1E1B2E] truncate">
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
        <h2 className="px-4 sm:px-6 pt-5 pb-2 text-[13px] font-medium text-[#8A889E]">
          Temel bilgiler
        </h2>
        <div className="mx-2.5 sm:mx-4 bg-white rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => openField('bio')}
            className="w-full px-4 sm:px-5 py-4 flex items-start gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
          >
            <span className="w-24 sm:w-28 shrink-0 text-[14px] text-[#8A889E] pt-0.5">
              Profil
            </span>
            <span
              className={`flex-1 min-w-0 text-[14.5px] leading-snug break-words ${
                profile.bio ? 'text-[#1E1B2E]' : 'text-[#A09EAF]'
              }`}
            >
              {profile.bio || BIO_PLACEHOLDER}
            </span>
            <ChevronRight className="w-4 h-4 text-[#A5A3B5] shrink-0 mt-1" />
          </button>
        </div>
      </div>
    </div>
  );
}
