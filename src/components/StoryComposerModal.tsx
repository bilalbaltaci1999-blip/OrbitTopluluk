import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  Heart,
  ImagePlus,
  Layers,
  Loader2,
  Music,
  Save,
  Send,
  Trash2,
  Video,
  X,
  AlertCircle,
} from 'lucide-react';
import { createStory, deleteStory } from '../services/socialService';
import { formatRemainingTime, getStoryExpiresAtMs } from '../lib/expiration';
import { mapFirestoreError } from '../lib/firestoreErrors';
import { compressStoryImageFile } from '../lib/imageUpload';
import { validatePhotoUrl } from '../lib/validation';
import { parseStoryAudioURL, validateStoryAudioInput } from '../lib/storyAudio';
import { getStoryThemeClass, STORY_THEMES } from '../lib/storyThemes';
import type { PublicProfile, StoryDraft, StoryItem, StoryTheme } from '../types';

type PickerView = 'picker' | 'text' | 'drafts' | 'archive';
type MediaTab = 'all' | 'favorites' | 'photos' | 'videos';

interface LocalMediaItem {
  id: string;
  url: string;
  name: string;
  kind: 'photo' | 'video';
  favorite: boolean;
  file: File;
}

interface StoryComposerModalProps {
  profile: PublicProfile;
  myStories: StoryItem[];
  onClose: () => void;
  onStoryPublished: (story: StoryItem) => void;
  onStoryDeleted: (storyId: string) => void;
}

function getDraftsKey(uid: string): string {
  return `orbit_story_drafts_${uid}`;
}

function loadDrafts(uid: string): StoryDraft[] {
  try {
    const raw = localStorage.getItem(getDraftsKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as StoryDraft[]) : [];
  } catch {
    return [];
  }
}

function persistDrafts(uid: string, drafts: StoryDraft[]): void {
  try {
    localStorage.setItem(getDraftsKey(uid), JSON.stringify(drafts.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

export function StoryComposerModal({
  profile,
  myStories,
  onClose,
  onStoryPublished,
  onStoryDeleted,
}: StoryComposerModalProps) {
  const [view, setView] = useState<PickerView>('picker');
  const [mediaTab, setMediaTab] = useState<MediaTab>('all');
  const [multiSelect, setMultiSelect] = useState(false);
  const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([]);
  const [mediaItems, setMediaItems] = useState<LocalMediaItem[]>([]);

  const [drafts, setDrafts] = useState<StoryDraft[]>(() => loadDrafts(profile.uid));
  const [text, setText] = useState('');
  const [theme, setTheme] = useState<StoryTheme>('indigo');
  const [imageURL, setImageURL] = useState('');
  const [processingImage, setProcessingImage] = useState(false);
  const [audioURL, setAudioURL] = useState('');
  const [audioTitle, setAudioTitle] = useState('');
  const [showAudioField, setShowAudioField] = useState(false);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);

  const [publishing, setPublishing] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const storyImageInputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const filteredMedia = useMemo(() => {
    if (mediaTab === 'favorites') return mediaItems.filter((i) => i.favorite);
    if (mediaTab === 'photos') return mediaItems.filter((i) => i.kind === 'photo');
    if (mediaTab === 'videos') return mediaItems.filter((i) => i.kind === 'video');
    return mediaItems;
  }, [mediaItems, mediaTab]);

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: LocalMediaItem[] = Array.from(files).map((file, idx) => {
      const url = URL.createObjectURL(file);
      objectUrlsRef.current.push(url);
      return {
        id: `${Date.now()}_${idx}_${file.name}`,
        url,
        name: file.name,
        kind: file.type.startsWith('video/') ? 'video' : 'photo',
        favorite: false,
        file,
      };
    });
    setMediaItems((prev) => [...added, ...prev]);
    setNotice(null);
  };

  const applyGalleryFileToStory = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Hikâye paylaşımı için galeriden bir fotoğraf seçin.');
      return;
    }
    setError(null);
    setNotice(null);
    setProcessingImage(true);
    try {
      const dataUrl = await compressStoryImageFile(file);
      setImageURL(dataUrl);
      setView('text');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Fotoğraf hazırlanamadı. Lütfen tekrar deneyin.',
      );
    } finally {
      setProcessingImage(false);
    }
  };

  const toggleFavorite = (id: string) => {
    setMediaItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, favorite: !item.favorite } : item)),
    );
  };

  const toggleSelectMedia = (id: string) => {
    setSelectedMediaIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSaveDraft = () => {
    setError(null);
    const trimmedText = text.trim();
    const trimmedUrl = imageURL.trim();
    if (!trimmedText && !trimmedUrl) {
      setError('Taslak kaydetmek için bir metin yazın veya galeriden fotoğraf ekleyin.');
      return;
    }
    if (trimmedUrl) {
      const urlErr = validatePhotoUrl(trimmedUrl);
      if (urlErr) {
        setError(urlErr);
        return;
      }
    }

    const trimmedAudioUrl = audioURL.trim();
    if (trimmedAudioUrl) {
      const audioErr = validateStoryAudioInput(trimmedAudioUrl);
      if (audioErr) {
        setError(audioErr);
        return;
      }
    }

    const nextDraft: StoryDraft = {
      id: editingDraftId || `draft_${Date.now()}`,
      text: trimmedText.slice(0, 280),
      theme,
      imageURL: trimmedUrl,
      audioURL: trimmedAudioUrl.slice(0, 500),
      audioTitle: audioTitle.trim().slice(0, 80),
      savedAt: Date.now(),
    };
    const nextList = [
      nextDraft,
      ...drafts.filter((d) => d.id !== nextDraft.id),
    ];
    setDrafts(nextList);
    persistDrafts(profile.uid, nextList);
    setEditingDraftId(null);
    setNotice('Taslak kaydedildi.');
    setView('drafts');
  };

  const handleDeleteDraft = (draftId: string) => {
    const nextList = drafts.filter((d) => d.id !== draftId);
    setDrafts(nextList);
    persistDrafts(profile.uid, nextList);
  };

  const handlePublish = async () => {
    setError(null);
    const trimmedText = text.trim();
    const trimmedUrl = imageURL.trim();
    if (!trimmedText && !trimmedUrl) {
      setError('Hikâyenizi paylaşmak için bir metin yazın veya galeriden fotoğraf ekleyin.');
      return;
    }
    if (trimmedUrl) {
      const urlErr = validatePhotoUrl(trimmedUrl);
      if (urlErr) {
        setError(urlErr);
        return;
      }
    }

    const trimmedAudioUrl = audioURL.trim();
    if (trimmedAudioUrl) {
      const audioErr = validateStoryAudioInput(trimmedAudioUrl);
      if (audioErr) {
        setError(audioErr);
        return;
      }
    }

    setPublishing(true);
    try {
      const created = await createStory({
        profile,
        text: trimmedText,
        theme,
        imageURL: trimmedUrl,
        audioURL: trimmedAudioUrl,
        audioTitle: audioTitle.trim(),
      });
      if (editingDraftId) {
        handleDeleteDraft(editingDraftId);
        setEditingDraftId(null);
      }
      onStoryPublished(created);
      onClose();
    } catch (err) {
      setError(
        mapFirestoreError(
          err,
          'Hikâye paylaşılamadı. Lütfen bağlantınızı kontrol edip tekrar deneyin.',
          { isMediaWrite: trimmedUrl.startsWith('data:image/') },
        ),
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleDeletePublished = async (storyId: string) => {
    setDeletingId(storyId);
    try {
      await deleteStory(storyId);
      onStoryDeleted(storyId);
    } catch {
      setError('Hikâye silinemedi. Lütfen tekrar deneyin.');
    } finally {
      setDeletingId(null);
    }
  };

  const resetToTextComposer = (draft?: StoryDraft) => {
    setError(null);
    setNotice(null);
    if (draft) {
      setText(draft.text);
      setTheme(draft.theme);
      setImageURL(draft.imageURL);
      setAudioURL(draft.audioURL ?? '');
      setAudioTitle(draft.audioTitle ?? '');
      setShowAudioField(Boolean(draft.audioURL));
      setEditingDraftId(draft.id);
    } else {
      setText('');
      setTheme('indigo');
      setImageURL('');
      setAudioURL('');
      setAudioTitle('');
      setShowAudioField(false);
      setEditingDraftId(null);
    }
    setView('text');
  };

  const mediaTabs: Array<{ id: MediaTab; label: string }> = [
    { id: 'all', label: 'Tümü' },
    { id: 'favorites', label: 'Favoriler' },
    { id: 'photos', label: 'Fotoğraflar' },
    { id: 'videos', label: 'Videolar' },
  ];

  const validPreviewUrl =
    imageURL.trim() && !validatePhotoUrl(imageURL.trim()) ? imageURL.trim() : '';
  const parsedAudioPreview = parseStoryAudioURL(audioURL);
  const validAudioUrl = parsedAudioPreview ? parsedAudioPreview.sourceURL : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hikâyeye Ekle"
      className="fixed inset-0 z-50 bg-[#0B0A12] text-white flex flex-col overflow-hidden"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={storyImageInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          if (picked) void applyGalleryFileToStory(picked);
        }}
        className="hidden"
      />

      {/* Top Bar */}
      <div className="h-14 px-3 flex items-center justify-between gap-2 shrink-0 border-b border-white/8">
        <button
          type="button"
          onClick={() => (view === 'picker' ? onClose() : setView('picker'))}
          aria-label={view === 'picker' ? 'Kapat' : 'Geri dön'}
          className="w-10 h-10 flex items-center justify-center text-white/90 hover:bg-white/10 rounded-full transition-colors cursor-pointer shrink-0"
        >
          {view === 'picker' ? (
            <X className="w-6 h-6" strokeWidth={2} />
          ) : (
            <ChevronLeft className="w-6 h-6" strokeWidth={2} />
          )}
        </button>

        <h2 className="font-display text-[17px] font-bold tracking-tight truncate">
          {view === 'picker'
            ? 'Hikâyeye Ekle'
            : view === 'text'
              ? 'Metin Hikâyesi'
              : view === 'drafts'
                ? 'Taslaklar'
                : 'Arşiv'}
        </h2>

        <div className="w-10 shrink-0" aria-hidden="true" />
      </div>

      {/* Picker Main View matching IMG_2933 */}
      {view === 'picker' && (
        <div className="flex-1 flex flex-col overflow-y-auto">
          <div className="max-w-[520px] w-full mx-auto flex-1 flex flex-col">
            {/* 3 Quick Action Cards: Metin | Taslaklar | Arşiv */}
            <div className="px-3.5 pt-4 pb-3 grid grid-cols-3 gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => resetToTextComposer()}
                className="h-[92px] rounded-2xl bg-[#1D1B27] hover:bg-[#272436] transition-colors flex flex-col items-center justify-center gap-2 cursor-pointer"
              >
                <span className="font-display text-[22px] font-bold leading-none tracking-tight">
                  Aa
                </span>
                <span className="text-[13px] font-medium text-white/90">Metin</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setView('drafts');
                }}
                className="relative h-[92px] rounded-2xl bg-[#1D1B27] hover:bg-[#272436] transition-colors flex flex-col items-center justify-center gap-2 cursor-pointer"
              >
                <Layers className="w-[22px] h-[22px] text-white" strokeWidth={2} />
                <span className="text-[13px] font-medium text-white/90">Taslaklar</span>
                {drafts.length > 0 && (
                  <span className="absolute top-2.5 right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E56B2E] text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {drafts.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setView('archive');
                }}
                className="relative h-[92px] rounded-2xl bg-[#1D1B27] hover:bg-[#272436] transition-colors flex flex-col items-center justify-center gap-2 cursor-pointer"
              >
                <Calendar className="w-[22px] h-[22px] text-white" strokeWidth={2} />
                <span className="text-[13px] font-medium text-white/90">Arşiv</span>
                {myStories.length > 0 && (
                  <span className="absolute top-2.5 right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-white/15 text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {myStories.length}
                  </span>
                )}
              </button>
            </div>

            {/* Section Controls Row */}
            <div className="px-3.5 pt-2 pb-3 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-white hover:text-white/80 cursor-pointer"
              >
                <span>Son Kaydedilenler</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMultiSelect((prev) => {
                    if (prev) setSelectedMediaIds([]);
                    return !prev;
                  });
                }}
                className={`h-8 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  multiSelect
                    ? 'bg-white text-[#0B0A12]'
                    : 'bg-[#1D1B27] text-white/90 hover:bg-[#272436]'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                    multiSelect ? 'border-[#0B0A12] bg-[#0B0A12]' : 'border-white/70'
                  }`}
                >
                  {multiSelect && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
                </span>
                Birden çok seçin
              </button>
            </div>

            {/* Media Filter Tabs */}
            <div className="grid grid-cols-4 border-b border-white/10 shrink-0">
              {mediaTabs.map((tab) => {
                const isActive = mediaTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMediaTab(tab.id)}
                    className={`py-2.5 text-[13px] font-semibold transition-colors relative cursor-pointer ${
                      isActive ? 'text-white' : 'text-white/55 hover:text-white/80'
                    }`}
                  >
                    {tab.label}
                    {isActive && (
                      <span className="absolute inset-x-0 bottom-0 h-[2px] bg-white" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* 3-Column Camera + Selected Device Gallery Grid */}
            <div className="flex-1 grid grid-cols-3 auto-rows-min gap-[2px] bg-[#0B0A12] pt-[2px]">
              {/* Slot 1: Camera / Device Picker */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Cihazdan medya seç"
                className="aspect-[3/4] bg-[#1D1B27] hover:bg-[#272436] transition-colors flex flex-col items-center justify-center gap-2 cursor-pointer"
              >
                <Camera className="w-7 h-7 text-white" strokeWidth={1.8} />
                <span className="text-[11px] text-white/70">Medya Seç</span>
              </button>

              {filteredMedia.map((item) => {
                const selIndex = selectedMediaIds.indexOf(item.id);
                const isSelected = selIndex !== -1;
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      if (multiSelect) {
                        toggleSelectMedia(item.id);
                      } else {
                        void applyGalleryFileToStory(item.file);
                      }
                    }}
                    className="relative aspect-[3/4] bg-[#181622] overflow-hidden cursor-pointer group"
                  >
                    {item.kind === 'video' ? (
                      <video
                        src={item.url}
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={item.url}
                        alt={item.name}
                        className="w-full h-full object-cover"
                      />
                    )}
                    {item.kind === 'video' && (
                      <span className="absolute bottom-2 left-2 w-6 h-6 rounded-full bg-black/60 flex items-center justify-center">
                        <Video className="w-3 h-3 text-white" />
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavorite(item.id);
                      }}
                      aria-label="Favorilere ekle"
                      className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-black/50 flex items-center justify-center cursor-pointer"
                    >
                      <Heart
                        className={`w-3.5 h-3.5 ${
                          item.favorite ? 'text-rose-400 fill-rose-400' : 'text-white'
                        }`}
                      />
                    </button>
                    {multiSelect && (
                      <span
                        className={`absolute top-2 right-2 w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center border-2 ${
                          isSelected
                            ? 'bg-[#34237A] border-white text-white'
                            : 'bg-black/35 border-white/80 text-transparent'
                        }`}
                      >
                        {isSelected ? selIndex + 1 : ''}
                      </span>
                    )}
                  </div>
                );
              })}

              {/* Prompt tile when no device media selected yet */}
              {filteredMedia.length === 0 && (
                <button
                  type="button"
                  onClick={() => resetToTextComposer()}
                  className="col-span-2 aspect-[3/2] bg-[#151320] hover:bg-[#1D1B27] transition-colors flex flex-col items-center justify-center px-5 text-center gap-1.5 cursor-pointer"
                >
                  <span className="font-display text-sm font-semibold text-white/90">
                    {mediaTab === 'all'
                      ? 'Cihazınızdan fotoğraf/video seçin veya Metin hikâyesi oluşturun'
                      : 'Bu sekmede henüz medya yok'}
                  </span>
                  <span className="text-[11px] text-white/50">
                    {mediaTab === 'all'
                      ? 'Metin hikâyeleri anında tüm toplulukta görünür.'
                      : 'Cihazınızdan medya seçerek başlayabilirsiniz.'}
                  </span>
                </button>
              )}
            </div>

            {/* Bottom Multi-Select Action Bar */}
            {multiSelect && selectedMediaIds.length > 0 && (
              <div className="p-3.5 bg-[#12101C] border-t border-white/10 shrink-0">
                <button
                  type="button"
                  disabled={processingImage}
                  onClick={() => {
                    const first = mediaItems.find((i) => selectedMediaIds.includes(i.id));
                    if (first) void applyGalleryFileToStory(first.file);
                    else resetToTextComposer();
                  }}
                  className="w-full h-11 rounded-full bg-[#34237A] hover:bg-[#432E96] text-white text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60"
                >
                  Devam et ({selectedMediaIds.length} seçildi)
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Text / Image URL Story Composer View */}
      {view === 'text' && (
        <div className="flex-1 overflow-y-auto px-4 py-5 flex flex-col items-center">
          <div className="max-w-[380px] w-full space-y-4">
            {error && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/15 border border-red-400/30 text-red-100 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
                <span>{error}</span>
              </div>
            )}
            {notice && (
              <div className="p-3 rounded-xl bg-white/10 border border-white/15 text-white/85 text-xs leading-relaxed">
                {notice}
              </div>
            )}

            {/* Live 9:16 Preview Canvas */}
            <div
              className={`relative aspect-[9/14] max-h-[420px] w-full rounded-3xl overflow-hidden shadow-2xl flex items-center justify-center p-6 ${getStoryThemeClass(
                theme,
              )}`}
            >
              {validPreviewUrl && (
                <>
                  <img
                    src={validPreviewUrl}
                    alt="Hikâye arka plan önizlemesi"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/35" />
                </>
              )}
              <textarea
                value={text}
                maxLength={280}
                onChange={(e) => setText(e.target.value)}
                placeholder="Bir şeyler yaz..."
                rows={4}
                className="relative z-10 w-full bg-transparent text-center font-display text-2xl sm:text-[26px] font-bold text-white placeholder:text-white/55 outline-none resize-none leading-snug"
              />
              {parsedAudioPreview && (
                <div className="absolute top-3.5 left-3.5 z-10 max-w-[85%] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/50 backdrop-blur-sm text-white text-[11px] font-medium">
                  <Music className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {audioTitle.trim()
                      ? `${parsedAudioPreview.label} · ${audioTitle.trim()}`
                      : `${parsedAudioPreview.label} müziği`}
                  </span>
                </div>
              )}
              <span className="absolute bottom-3.5 right-4 z-10 text-[11px] text-white/65 tabular-nums">
                {text.length}/280
              </span>
            </div>

            {/* Theme Swatches & Optional Media / Song Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {STORY_THEMES.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTheme(opt.id)}
                    aria-label={opt.label}
                    title={opt.label}
                    className={`w-7 h-7 rounded-full ${opt.swatchClass} transition-transform cursor-pointer ${
                      theme === opt.id ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0B0A12] scale-110' : 'opacity-80 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowAudioField((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors ${
                    validAudioUrl || showAudioField
                      ? 'text-[#E56B2E]'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  <Music className="w-4 h-4" />
                  Şarkı
                </button>
                <button
                  type="button"
                  disabled={processingImage}
                  onClick={() => storyImageInputRef.current?.click()}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors disabled:opacity-60 ${
                    validPreviewUrl
                      ? 'text-[#E56B2E]'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  {processingImage ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ImagePlus className="w-4 h-4" />
                  )}
                  {validPreviewUrl ? 'Fotoğrafı değiştir' : 'Galeriden seç'}
                </button>
                {validPreviewUrl && (
                  <button
                    type="button"
                    onClick={() => setImageURL('')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-white/60 hover:text-red-300 cursor-pointer transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    Kaldır
                  </button>
                )}
              </div>
            </div>

            {showAudioField && (
              <div className="space-y-2">
                <div className="relative">
                  <input
                    type="url"
                    value={audioURL}
                    maxLength={500}
                    onChange={(e) => setAudioURL(e.target.value)}
                    placeholder="YouTube, Spotify, TikTok veya .mp3 bağlantısı"
                    className="w-full h-11 px-3.5 pr-20 rounded-xl bg-[#1D1B27] border border-white/15 text-sm text-white placeholder:text-white/40 outline-none focus:border-white/45"
                  />
                  {parsedAudioPreview && (
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-md bg-white/12 text-[10px] font-semibold text-white/90">
                      {parsedAudioPreview.label}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={audioTitle}
                  maxLength={80}
                  onChange={(e) => setAudioTitle(e.target.value)}
                  placeholder="Şarkı adı (isteğe bağlı)"
                  className="w-full h-10 px-3.5 rounded-xl bg-[#1D1B27] border border-white/15 text-xs text-white placeholder:text-white/40 outline-none focus:border-white/45"
                />
                <p className="text-[11px] text-white/45 px-1">
                  Örn: youtube.com/watch?v=..., open.spotify.com/track/..., tiktok.com/@.../video/...
                </p>
              </div>
            )}

            {/* Save Draft + Publish Actions */}
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={publishing}
                className="h-12 px-4 rounded-xl bg-[#1D1B27] hover:bg-[#272436] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                Taslak
              </button>
              <button
                type="button"
                onClick={() => void handlePublish()}
                disabled={publishing || (!text.trim() && !validPreviewUrl)}
                className="flex-1 h-12 rounded-xl bg-[#34237A] hover:bg-[#432E96] disabled:bg-white/15 disabled:text-white/40 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                {publishing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                Hikâyede paylaş
              </button>
            </div>
            <p className="text-center text-[11px] text-white/45 pt-1">
              Hikâyeler 24 saat boyunca görünür, ardından hesabınızdan otomatik olarak silinir.
            </p>
          </div>
        </div>
      )}

      {/* Saved Drafts View */}
      {view === 'drafts' && (
        <div className="flex-1 overflow-y-auto px-4 py-5 max-w-[520px] w-full mx-auto">
          {notice && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/25 text-emerald-100 text-xs">
              {notice}
            </div>
          )}
          {drafts.length === 0 ? (
            <div className="py-16 text-center">
              <Layers className="w-10 h-10 text-white/30 mx-auto mb-3" />
              <p className="text-sm font-semibold text-white/90">Henüz taslak yok</p>
              <p className="text-xs text-white/50 mt-1 mb-5">
                Metin hikâyelerinizi daha sonra paylaşmak için taslak olarak kaydedebilirsiniz.
              </p>
              <button
                type="button"
                onClick={() => resetToTextComposer()}
                className="h-9 px-5 rounded-full bg-[#34237A] hover:bg-[#432E96] text-xs font-semibold cursor-pointer"
              >
                Yeni metin hikâyesi
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {drafts.map((draft) => (
                <div
                  key={draft.id}
                  className={`relative aspect-[3/4] rounded-2xl overflow-hidden p-3 flex flex-col justify-between ${getStoryThemeClass(
                    draft.theme,
                  )}`}
                >
                  {draft.imageURL && (
                    <img
                      src={draft.imageURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-black/25" />
                  <button
                    type="button"
                    onClick={() => handleDeleteDraft(draft.id)}
                    aria-label="Taslağı sil"
                    className="relative z-10 self-end w-7 h-7 rounded-full bg-black/45 hover:bg-red-600/80 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-white" />
                  </button>
                  <button
                    type="button"
                    onClick={() => resetToTextComposer(draft)}
                    className="relative z-10 text-left cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-white line-clamp-3 leading-snug">
                      {draft.text || 'Görsel taslak'}
                    </p>
                    <p className="text-[10px] text-white/70 mt-1">Düzenlemek için dokun</p>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Published Story Archive View */}
      {view === 'archive' && (
        <div className="flex-1 overflow-y-auto px-4 py-5 max-w-[520px] w-full mx-auto">
          {error && (
            <div className="mb-4 flex items-center gap-2 p-3 rounded-xl bg-red-500/15 border border-red-400/30 text-red-100 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {myStories.length === 0 ? (
            <div className="py-16 text-center">
              <Calendar className="w-10 h-10 text-white/30 mx-auto mb-3" />
              <p className="text-sm font-semibold text-white/90">Arşiv boş</p>
              <p className="text-xs text-white/50 mt-1 mb-5">
                Paylaştığınız hikâyeler 24 saat boyunca burada görünür ve süre dolunca otomatik olarak silinir.
              </p>
              <button
                type="button"
                onClick={() => resetToTextComposer()}
                className="h-9 px-5 rounded-full bg-[#34237A] hover:bg-[#432E96] text-xs font-semibold cursor-pointer"
              >
                İlk hikâyenizi paylaşın
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {myStories.map((story) => (
                <div
                  key={story.id}
                  className={`relative aspect-[3/4] rounded-2xl overflow-hidden p-3 flex flex-col justify-between ${getStoryThemeClass(
                    story.theme,
                  )}`}
                >
                  {story.imageURL && (
                    <img
                      src={story.imageURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-black/25" />
                  <div className="relative z-10 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-white/90 font-medium bg-black/40 px-2 py-0.5 rounded-full">
                      {formatRemainingTime(getStoryExpiresAtMs(story))}
                    </span>
                    <button
                      type="button"
                      disabled={deletingId === story.id}
                      onClick={() => void handleDeletePublished(story.id)}
                      aria-label="Hikâyeyi sil"
                      className="w-7 h-7 rounded-full bg-black/45 hover:bg-red-600/80 flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50"
                    >
                      {deletingId === story.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5 text-white" />
                      )}
                    </button>
                  </div>
                  <p className="relative z-10 text-xs font-semibold text-white line-clamp-4 leading-snug">
                    {story.text}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
