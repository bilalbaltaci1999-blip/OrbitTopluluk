import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AtSign,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Download,
  Forward,
  Globe,
  Loader2,
  Lock,
  MoreHorizontal,
  Music,
  Repeat2,
  Sparkles,
  Star,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  createPost,
  createStory,
  createStoryHighlight,
  deleteStory,
  fetchFollowerRelations,
  fetchFollowingRelations,
  updateStory,
} from '../services/socialService';
import { formatRemainingTime, getStoryExpiresAtMs } from '../lib/expiration';
import { mapFirestoreError } from '../lib/firestoreErrors';
import { getStoryThemeClass } from '../lib/storyThemes';
import { parseStoryAudioURL, validateStoryAudioInput } from '../lib/storyAudio';
import { StoryShareSheet } from './StoryShareSheet';
import type {
  FollowRelation,
  PublicProfile,
  StoryHighlight,
  StoryItem,
  StoryTheme,
  StoryVisibility,
} from '../types';
import { Avatar } from './Avatar';

type ViewerSheet =
  | null
  | 'share'
  | 'highlight'
  | 'more'
  | 'viewers'
  | 'mentions'
  | 'settings'
  | 'friends'
  | 'closeFriends'
  | 'song'
  | 'caption'
  | 'deleteConfirm';

interface StoryViewerModalProps {
  stories: StoryItem[];
  currentUser: PublicProfile;
  members: PublicProfile[];
  onClose: () => void;
  onStoryDeleted: (storyId: string) => void;
  onStoryUpdated: (story: StoryItem) => void;
  onStoryCreated?: (story: StoryItem) => void;
  onHighlightCreated?: (highlight: StoryHighlight) => void;
}

function formatStoryAge(story: StoryItem): string {
  const ms = story.createdAt?.toMillis?.();
  if (!ms) return 'Şimdi';
  const diffSec = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return `${diffSec}sn önce`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}dk önce`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}sa önce`;
  return new Date(ms).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

function getCanvasGradientColors(theme: StoryTheme): [string, string, string] {
  switch (theme) {
    case 'sunset':
      return ['#C2410C', '#E56B2E', '#F59E0B'];
    case 'midnight':
      return ['#0B0A12', '#1E1B2E', '#3B3750'];
    case 'emerald':
      return ['#064E3B', '#0F766E', '#10B981'];
    case 'rose':
      return ['#881337', '#BE123C', '#F43F5E'];
    default:
      return ['#1B1345', '#34237A', '#5B45B8'];
  }
}

function drawStoryOverlayAndText(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  story: StoryItem,
): void {
  // Author label at top
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '600 40px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`@${story.authorUsername}`, 72, 120);

  // Wrapped center text
  if (story.text) {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 68px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const maxWidth = 880;
    const words = story.text.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
    const lineHeight = 92;
    const startY = canvas.height / 2 - ((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, idx) => {
      ctx.fillText(line, canvas.width / 2, startY + idx * lineHeight);
    });
  }

  // Brand footer
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '600 32px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Orbit Sohbet', canvas.width / 2, canvas.height - 96);
}

function loadStoryImageForCanvas(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Görsel yüklenemedi.'));
    img.src = src;
  });
}

async function downloadStoryAsPng(story: StoryItem): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const paintGradient = () => {
    const [c1, c2, c3] = getCanvasGradientColors(story.theme);
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, c1);
    grad.addColorStop(0.5, c2);
    grad.addColorStop(1, c3);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  paintGradient();

  if (story.imageURL) {
    try {
      const img = await loadStoryImageForCanvas(story.imageURL);
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      if (iw > 0 && ih > 0) {
        const scale = Math.max(canvas.width / iw, canvas.height / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        const dx = (canvas.width - dw) / 2;
        const dy = (canvas.height - dh) / 2;
        ctx.drawImage(img, dx, dy, dw, dh);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    } catch {
      paintGradient();
    }
  }

  drawStoryOverlayAndText(ctx, canvas, story);

  let dataUrl: string;
  try {
    dataUrl = canvas.toDataURL('image/png');
  } catch {
    paintGradient();
    drawStoryOverlayAndText(ctx, canvas, story);
    dataUrl = canvas.toDataURL('image/png');
  }

  const link = document.createElement('a');
  link.download = `orbit-hikaye-${story.id.slice(0, 8)}.png`;
  link.href = dataUrl;
  link.click();
}

export function StoryViewerModal({
  stories,
  currentUser,
  members,
  onClose,
  onStoryDeleted,
  onStoryUpdated,
  onStoryCreated,
  onHighlightCreated,
}: StoryViewerModalProps) {
  const [index, setIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [embedOpen, setEmbedOpen] = useState(false);
  const [audioFailed, setAudioFailed] = useState(false);
  const [sheet, setSheet] = useState<ViewerSheet>(null);
  const [showHighlightTip, setShowHighlightTip] = useState(true);

  const [highlightTitle, setHighlightTitle] = useState('');
  const [captionDraft, setCaptionDraft] = useState('');
  const [audioUrlDraft, setAudioUrlDraft] = useState('');
  const [audioTitleDraft, setAudioTitleDraft] = useState('');
  const [closeFriendsDraft, setCloseFriendsDraft] = useState<string[]>([]);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [followerIds, setFollowerIds] = useState<Set<string>>(new Set());
  const [mentionQuery, setMentionQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const ytIframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchFollowingRelations(currentUser.uid).catch(() => [] as FollowRelation[]),
      fetchFollowerRelations(currentUser.uid).catch(() => [] as FollowRelation[]),
    ]).then(([followingList, followerList]) => {
      if (!active) return;
      setFollowingIds(new Set(followingList.map((r) => r.followingId)));
      setFollowerIds(new Set(followerList.map((r) => r.followerId)));
    });
    return () => {
      active = false;
    };
  }, [currentUser.uid]);

  const mutualFriends = useMemo(
    () => members.filter((m) => followingIds.has(m.uid) && followerIds.has(m.uid)),
    [members, followingIds, followerIds],
  );

  const safeIndex = Math.min(index, Math.max(0, stories.length - 1));
  const active = stories[safeIndex];
  const parsedAudio = parseStoryAudioURL(active?.audioURL);
  const activeAudioURL = parsedAudio?.sourceURL ?? '';
  const hasSong = parsedAudio !== null;
  const isDirectAudio = parsedAudio?.provider === 'direct';
  const isYouTubeAudio = parsedAudio?.provider === 'youtube';
  const isSpotifyAudio = parsedAudio?.provider === 'spotify';
  const isTikTokAudio = parsedAudio?.provider === 'tiktok';
  const canToggleSound = hasSong && (!isDirectAudio || !audioFailed);

  // Reset audio error/playback and embed state when switching stories
  useEffect(() => {
    setAudioFailed(false);
    setMuted(true);
    setEmbedOpen(parsedAudio?.provider === 'spotify');
    const el = audioRef.current;
    if (!el) return;
    if (!isDirectAudio) {
      el.pause();
      el.currentTime = 0;
      return;
    }
    el.muted = true;
    el.currentTime = 0;
    void el.play().catch(() => {
      // Autoplay may be blocked until user taps the unmute button
    });
  }, [active?.id, activeAudioURL, isDirectAudio, parsedAudio?.provider]);

  // Keep direct <audio> muted state synchronized with toggle button
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !isDirectAudio) return;
    el.muted = muted;
    if (!muted) {
      void el.play().catch(() => {
        setToast('Ses oynatılamadı. Tekrar deneyin.');
        setMuted(true);
      });
    }
  }, [muted, isDirectAudio]);

  // Keep YouTube iframe mute/unMute synchronized via official postMessage API
  useEffect(() => {
    if (!isYouTubeAudio) return;
    const win = ytIframeRef.current?.contentWindow;
    if (!win) return;
    const command = muted ? 'mute' : 'unMute';
    win.postMessage(
      JSON.stringify({ event: 'command', func: command, args: '' }),
      'https://www.youtube.com',
    );
    if (!muted) {
      win.postMessage(
        JSON.stringify({ event: 'command', func: 'playVideo', args: '' }),
        'https://www.youtube.com',
      );
    }
  }, [muted, isYouTubeAudio]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Auto-advance only when no bottom sheet or active audio player is open
  const isAudioListening =
    (isDirectAudio && !muted) ||
    (isYouTubeAudio && !muted) ||
    ((isSpotifyAudio || isTikTokAudio) && embedOpen);

  useEffect(() => {
    if (!active) {
      onClose();
      return;
    }
    if (sheet !== null || isAudioListening) return;
    const timer = window.setTimeout(() => {
      if (safeIndex + 1 < stories.length) {
        setIndex((i) => i + 1);
      } else {
        onClose();
      }
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [active, safeIndex, stories.length, sheet, isAudioListening, onClose]);

  if (!active) return null;

  const isMine = active.authorId === currentUser.uid;
  const currentVisibility: StoryVisibility = active.visibility;
  const isPublicStory = currentVisibility === 'public';
  const savedCloseFriendIds = active.allowedViewerIds ?? [];

  const openSettingsSheet = () => {
    setCloseFriendsDraft(active.allowedViewerIds ?? []);
    setSheet('settings');
  };

  const handleCreateHighlight = async () => {
    if (busy) return;
    if (active.visibility !== 'public') {
      setToast('Yalnızca herkese açık hikâyeler öne çıkarılabilir.');
      return;
    }
    setBusy(true);
    try {
      const created = await createStoryHighlight({
        authorId: currentUser.uid,
        title: highlightTitle.trim() || 'Öne Çıkan',
        story: active,
      });
      onHighlightCreated?.(created);
      setHighlightTitle('');
      setSheet(null);
      setShowHighlightTip(false);
      setToast('Öne Çıkan profiline eklendi.');
    } catch {
      setToast('Öne Çıkan oluşturulamadı.');
    } finally {
      setBusy(false);
    }
  };

  const handleConvertToPost = async () => {
    if (busy) return;
    if (active.visibility !== 'public') {
      setToast('Yalnızca herkese açık hikâyeler gönderiye dönüştürülebilir.');
      return;
    }
    const rawText = active.text.trim();
    const postContent = isMine
      ? rawText || 'Hikâyemden paylaşıldı.'
      : rawText
        ? `@${active.authorUsername} hikâyesinden:\n${rawText}`
        : `@${active.authorUsername} adlı üyenin hikâyesinden paylaşıldı.`;
    setBusy(true);
    try {
      await createPost({
        profile: currentUser,
        content: postContent.slice(0, 600),
        category: 'Günlük',
      });
      setSheet(null);
      setToast('Gönderi akışta paylaşıldı.');
    } catch (err) {
      setToast(mapFirestoreError(err, 'Gönderi oluşturulamadı.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRepostToStory = async () => {
    if (busy) return;
    if (active.visibility !== 'public') {
      setToast('Yalnızca herkese açık hikâyeler hikâyenizde paylaşılabilir.');
      return;
    }
    const rawText = active.text.trim();
    const repostText = isMine
      ? (rawText || 'Hikâyem yeniden paylaşıldı.').slice(0, 280)
      : (rawText
          ? `@${active.authorUsername}: ${rawText}`
          : `@${active.authorUsername} adlı üyenin hikâyesi`
        ).slice(0, 280);
    setBusy(true);
    try {
      const created = await createStory({
        profile: currentUser,
        text: repostText,
        theme: active.theme,
        imageURL: active.imageURL || '',
      });
      onStoryCreated?.(created);
      setSheet(null);
      setToast('Hikâyenizde paylaşıldı.');
    } catch (err) {
      setToast(mapFirestoreError(err, 'Hikâyenizde paylaşılamadı.'));
    } finally {
      setBusy(false);
    }
  };

  const visibilitySuccessMessage: Record<StoryVisibility, string> = {
    public: 'Hikâye herkese açık yapıldı.',
    friends: 'Hikâye artık yalnızca arkadaşlarınıza görünür.',
    close_friends: 'Hikâye artık yalnızca yakın arkadaşlarınıza görünür.',
    private: 'Hikâye artık yalnızca size görünür.',
  };

  const handleChangeVisibility = async (nextVisibility: StoryVisibility) => {
    if (busy || active.visibility === nextVisibility) return;
    setBusy(true);
    try {
      const nextAllowedViewerIds =
        nextVisibility === 'friends'
          ? mutualFriends.map((m) => m.uid).slice(0, 50)
          : nextVisibility === 'close_friends'
            ? active.allowedViewerIds ?? []
            : [];
      await updateStory({
        storyId: active.id,
        visibility: nextVisibility,
        allowedViewerIds: nextAllowedViewerIds,
      });
      onStoryUpdated({
        ...active,
        visibility: nextVisibility,
        allowedViewerIds: nextAllowedViewerIds,
      });
      setToast(visibilitySuccessMessage[nextVisibility]);
    } catch {
      setToast('Ayar güncellenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCloseFriends = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const uniqueIds = Array.from(new Set(closeFriendsDraft)).slice(0, 50);
      await updateStory({
        storyId: active.id,
        visibility: 'close_friends',
        allowedViewerIds: uniqueIds,
      });
      onStoryUpdated({
        ...active,
        visibility: 'close_friends',
        allowedViewerIds: uniqueIds,
      });
      setSheet('settings');
      setToast(`Yakın Arkadaşlar güncellendi (${uniqueIds.length} arkadaş).`);
    } catch {
      setToast('Yakın arkadaşlar kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCaption = async () => {
    if (busy) return;
    const nextText = captionDraft.trim();
    if (!nextText && !active.imageURL) {
      setToast('Metin hikâyesi boş bırakılamaz.');
      return;
    }
    setBusy(true);
    try {
      await updateStory({ storyId: active.id, text: nextText });
      onStoryUpdated({ ...active, text: nextText });
      setSheet(null);
      setToast('İçerik açıklaması güncellendi.');
    } catch {
      setToast('Açıklama kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSong = async () => {
    if (busy) return;
    const nextUrl = audioUrlDraft.trim();
    const nextTitle = audioTitleDraft.trim();
    if (nextUrl) {
      const audioErr = validateStoryAudioInput(nextUrl);
      if (audioErr) {
        setToast(audioErr);
        return;
      }
    }
    setBusy(true);
    try {
      await updateStory({
        storyId: active.id,
        audioURL: nextUrl,
        audioTitle: nextUrl ? nextTitle : '',
      });
      onStoryUpdated({
        ...active,
        audioURL: nextUrl,
        audioTitle: nextUrl ? nextTitle : '',
      });
      setAudioFailed(false);
      setMuted(true);
      setSheet(null);
      setToast(nextUrl ? 'Şarkı hikâyeye eklendi.' : 'Şarkı hikâyeden kaldırıldı.');
    } catch {
      setToast('Şarkı kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleAppendMention = async (member: PublicProfile) => {
    const tag = `@${member.username}`;
    const updatedText = active.text.includes(tag)
      ? active.text
      : `${active.text ? `${active.text} ` : ''}${tag}`.slice(0, 280);
    setBusy(true);
    try {
      await updateStory({ storyId: active.id, text: updatedText });
      onStoryUpdated({ ...active, text: updatedText });
      setSheet(null);
      setToast(`${tag} bahsedildi.`);
    } catch {
      setToast('Bahsetme eklenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await deleteStory(active.id);
      onStoryDeleted(active.id);
      setSheet(null);
      if (stories.length <= 1) onClose();
      else setIndex((i) => Math.max(0, i - 1));
    } catch {
      setToast('Hikâye silinemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async () => {
    try {
      await downloadStoryAsPng(active);
      setSheet(null);
      setToast('Hikâye indirildi.');
    } catch {
      setToast('Hikâye indirilemedi.');
    }
  };

  const filteredMentions = members.filter((m) => {
    const q = mentionQuery.trim().toLocaleLowerCase('tr-TR');
    if (!q) return true;
    return (
      m.displayName.toLocaleLowerCase('tr-TR').includes(q) ||
      m.username.toLocaleLowerCase('tr-TR').includes(q)
    );
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black flex flex-col justify-between overflow-hidden select-none"
    >
      {/* Real Direct Background Audio (only for .mp3 / .m4a / direct streams) */}
      {isDirectAudio && (
        <audio
          ref={audioRef}
          src={activeAudioURL}
          loop
          playsInline
          preload="auto"
          muted={muted}
          onError={() => setAudioFailed(true)}
          className="hidden"
        />
      )}

      {/* Top Edge-to-Edge Progress Bar */}
      <div className="relative z-30 pt-2.5 px-3 flex items-center gap-1 shrink-0">
        {stories.map((s, idx) => (
          <div
            key={s.id}
            className="flex-1 h-[2.5px] rounded-full bg-white/30 overflow-hidden"
          >
            <div
              className={`h-full bg-white rounded-full transition-all duration-300 ${
                idx <= safeIndex ? 'w-full' : 'w-0'
              }`}
            />
          </div>
        ))}
      </div>

      {/* Top Header Bar (matching Screenshot 1) */}
      <div className="relative z-30 px-3.5 pt-2.5 pb-2 flex items-start justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative shrink-0">
            <Avatar
              name={active.authorName}
              src={active.authorPhotoURL}
              size="sm"
              className="ring-1 ring-white/25"
            />
            {isMine && (
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-full bg-[#22C55E] ring-2 ring-black absolute -bottom-0.5 -right-0.5"
              />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-white truncate leading-tight">
              {active.authorName}{' '}
              <span className="font-normal text-white/65">
                · {formatStoryAge(active)}
              </span>
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <button
                type="button"
                onClick={() => {
                  if (!isMine) return;
                  openSettingsSheet();
                }}
                className={`inline-flex items-center gap-1 text-[11px] text-white/75 leading-none ${
                  isMine ? 'cursor-pointer hover:text-white' : ''
                }`}
              >
                {currentVisibility === 'private' ? (
                  <>
                    <Lock className="w-3 h-3" />
                    <span>Yalnızca siz</span>
                  </>
                ) : currentVisibility === 'friends' ? (
                  <>
                    <Users className="w-3 h-3" />
                    <span>Arkadaşlar</span>
                  </>
                ) : currentVisibility === 'close_friends' ? (
                  <>
                    <Star className="w-3 h-3 fill-[#22C55E] text-[#22C55E]" />
                    <span>Yakın Arkadaşlar</span>
                  </>
                ) : (
                  <>
                    <Globe className="w-3 h-3" />
                    <span>Herkes</span>
                  </>
                )}
              </button>
              <span className="text-[11px] text-white/65 leading-none">
                · {formatRemainingTime(getStoryExpiresAtMs(active))}
              </span>
              {hasSong && parsedAudio && (
                <button
                  type="button"
                  onClick={() => {
                    if (isSpotifyAudio || isTikTokAudio) {
                      setEmbedOpen((prev) => !prev);
                    } else if (canToggleSound) {
                      setMuted((prev) => !prev);
                    }
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-white/90 hover:text-white leading-none max-w-[200px] truncate cursor-pointer"
                >
                  <Music className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    {active.audioTitle?.trim()
                      ? `${parsedAudio.label} · ${active.audioTitle.trim()}`
                      : `${parsedAudio.label} müziği`}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={!canToggleSound}
            onClick={() => {
              if (!canToggleSound) return;
              if (isSpotifyAudio || isTikTokAudio) {
                setEmbedOpen((prev) => !prev);
                return;
              }
              const nextMuted = !muted;
              setMuted(nextMuted);
              if (isDirectAudio && !nextMuted && audioRef.current) {
                audioRef.current.muted = false;
                void audioRef.current.play().catch(() => {
                  setToast('Ses oynatılamadı. Tekrar deneyin.');
                  setMuted(true);
                });
              }
              if (isYouTubeAudio && ytIframeRef.current?.contentWindow) {
                const win = ytIframeRef.current.contentWindow;
                win.postMessage(
                  JSON.stringify({
                    event: 'command',
                    func: nextMuted ? 'mute' : 'unMute',
                    args: '',
                  }),
                  'https://www.youtube.com',
                );
                if (!nextMuted) {
                  win.postMessage(
                    JSON.stringify({
                      event: 'command',
                      func: 'playVideo',
                      args: '',
                    }),
                    'https://www.youtube.com',
                  );
                }
              }
            }}
            aria-label={
              !canToggleSound
                ? 'Bu hikâyede şarkı yok'
                : isSpotifyAudio || isTikTokAudio
                  ? embedOpen
                    ? 'Oynatıcıyı kapat'
                    : 'Oynatıcıyı aç'
                  : muted
                    ? 'Sesi aç'
                    : 'Sesi kapat'
            }
            title={
              !canToggleSound
                ? 'Bu hikâyede şarkı yok'
                : isSpotifyAudio || isTikTokAudio
                  ? embedOpen
                    ? 'Oynatıcıyı kapat'
                    : 'Oynatıcıyı aç'
                  : muted
                    ? 'Sesi aç'
                    : 'Sesi kapat'
            }
            className={`w-9 h-9 flex items-center justify-center rounded-full transition-colors ${
              canToggleSound
                ? 'text-white/95 hover:bg-white/15 cursor-pointer'
                : 'text-white/35 opacity-45 cursor-not-allowed'
            }`}
          >
            {!canToggleSound ||
            ((isDirectAudio || isYouTubeAudio) && muted) ||
            ((isSpotifyAudio || isTikTokAudio) && !embedOpen) ? (
              <VolumeX className="w-[21px] h-[21px]" />
            ) : (
              <Volume2 className="w-[21px] h-[21px]" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-9 h-9 flex items-center justify-center rounded-full text-white/95 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-6 h-6" strokeWidth={2} />
          </button>
        </div>
      </div>

      {/* Center Vertical Story Canvas */}
      <div className="relative flex-1 flex items-center justify-center overflow-hidden min-h-0">
        <div
          className={`relative h-full w-full max-w-[420px] flex items-center justify-center px-6 text-center overflow-hidden ${getStoryThemeClass(
            active.theme,
          )}`}
        >
          {active.imageURL && (
            <>
              <img
                src={active.imageURL}
                alt=""
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-black/25" />
            </>
          )}
          {active.text && (
            <p className="relative z-10 font-display text-2xl sm:text-[28px] font-bold text-white leading-snug break-words drop-shadow-md">
              {active.text}
            </p>
          )}
        </div>

        {/* Left / Right Tap Hotspots */}
        {sheet === null && (
          <div className="absolute inset-0 z-20 flex">
            <button
              type="button"
              aria-label="Önceki hikâye"
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              className="w-1/3 h-full cursor-pointer"
            />
            <button
              type="button"
              aria-label="Sonraki hikâye"
              onClick={() => {
                if (safeIndex + 1 < stories.length) setIndex((i) => i + 1);
                else onClose();
              }}
              className="w-2/3 h-full cursor-pointer"
            />
          </div>
        )}

        {/* Embedded YouTube Player (compact & interactive so mobile autoplay/API works reliably) */}
        {isYouTubeAudio && parsedAudio?.embedURL && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-24px)] max-w-[340px] flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-black/75 backdrop-blur-md border border-white/15 shadow-lg">
            <iframe
              ref={ytIframeRef}
              key={parsedAudio.mediaId}
              src={parsedAudio.embedURL}
              title={active.audioTitle?.trim() || 'YouTube müzik'}
              allow="autoplay; encrypted-media; picture-in-picture"
              className="w-[96px] h-[54px] rounded-lg shrink-0 border-0 bg-black"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-white truncate">
                {active.audioTitle?.trim() || 'YouTube müziği'}
              </p>
              <p className="text-[10px] text-white/60 mt-0.5">
                {muted ? 'Sesi açmak için üstteki ikona dokun' : 'Oynatılıyor · YouTube'}
              </p>
            </div>
          </div>
        )}

        {/* Embedded Spotify Player */}
        {isSpotifyAudio && embedOpen && parsedAudio?.embedURL && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-24px)] max-w-[380px] rounded-xl overflow-hidden shadow-2xl border border-white/10 bg-[#121212]">
            <iframe
              key={parsedAudio.mediaId}
              src={parsedAudio.embedURL}
              title={active.audioTitle?.trim() || 'Spotify müzik'}
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              loading="lazy"
              className="w-full h-[80px] border-0 block"
            />
          </div>
        )}

        {/* Embedded TikTok Player */}
        {isTikTokAudio && embedOpen && parsedAudio?.embedURL && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[290px] max-w-[calc(100%-24px)] h-[360px] rounded-2xl overflow-hidden shadow-2xl border border-white/15 bg-black">
            <iframe
              key={parsedAudio.mediaId}
              src={parsedAudio.embedURL}
              title={active.audioTitle?.trim() || 'TikTok ses'}
              allow="autoplay; encrypted-media; picture-in-picture"
              className="w-full h-full border-0 block"
            />
          </div>
        )}
      </div>

      {/* Subtle Toast Banner */}
      {toast && (
        <div
          data-keep-light="true"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-full bg-white text-[#1E1B2E] text-xs font-semibold shadow-lg"
        >
          {toast}
        </div>
      )}

      {/* Bottom Action Bar (matching Screenshot 1) */}
      <div className="relative z-30 px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] flex items-center justify-between gap-3 shrink-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent">
        {isMine ? (
          <button
            type="button"
            onClick={() => setSheet('viewers')}
            className="text-[14px] font-medium text-white/95 hover:text-white cursor-pointer"
          >
            İzleyiciler
          </button>
        ) : (
          <span className="text-[13px] text-white/65">@{active.authorUsername}</span>
        )}

        {isMine ? (
          <div className="relative flex items-center gap-2.5">
            {/* Floating Tooltip: Hikâye Öne Çıkanları oluşturun */}
            {isPublicStory && showHighlightTip && sheet === null && (
              <div className="absolute bottom-11 right-14 whitespace-nowrap bg-[#2C2C2E] text-white text-[12px] font-medium px-3.5 py-2 rounded-lg shadow-lg pointer-events-none">
                Hikâye Öne Çıkanları oluşturun
                <span
                  aria-hidden="true"
                  className="absolute -bottom-1.5 right-6 w-3 h-3 bg-[#2C2C2E] rotate-45"
                />
              </div>
            )}

            {isPublicStory && (
              <button
                type="button"
                onClick={() => {
                  setShowHighlightTip(false);
                  setHighlightTitle('');
                  setSheet('highlight');
                }}
                aria-label="Yeni Öne Çıkan oluştur"
                title="Öne Çıkan oluştur"
                className="w-8 h-8 rounded-full border-[1.8px] border-white/90 flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <Star className="w-4 h-4 fill-white" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setShowHighlightTip(false);
                setSheet('share');
              }}
              aria-label="Hikâyeyi paylaş"
              title="Paylaş"
              className="w-8 h-8 flex items-center justify-center text-white hover:bg-white/15 rounded-full transition-colors cursor-pointer"
            >
              <Forward className="w-[22px] h-[22px]" strokeWidth={2} />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowHighlightTip(false);
                setSheet('more');
              }}
              aria-label="Dahası"
              title="Dahası"
              className="w-8 h-8 flex items-center justify-center text-white hover:bg-white/15 rounded-full transition-colors cursor-pointer"
            >
              <MoreHorizontal className="w-6 h-6" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {isPublicStory && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRepostToStory()}
                aria-label="Hikâyemde paylaş"
                title="Hikâyemde paylaş"
                className="h-9 px-3 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                <Repeat2 className="w-4 h-4" strokeWidth={2.1} />
                <span>Hikâyemde paylaş</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSheet('share')}
              aria-label="Hikâyeyi paylaş"
              title="Paylaş"
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white backdrop-blur-sm transition-colors cursor-pointer"
            >
              <Forward className="w-5 h-5" strokeWidth={2} />
            </button>
          </div>
        )}
      </div>

      {/* Sheet Backdrop */}
      {sheet !== null && (
        <div
          className="fixed inset-0 z-40 bg-black/45 flex items-end"
          onClick={() => !busy && setSheet(null)}
        >
          {/* Sheet 0: Şuna gönder (Story Share Sheet) */}
          {sheet === 'share' && (
            <StoryShareSheet
              story={active}
              currentUser={currentUser}
              members={members}
              isMine={isMine}
              busy={busy}
              onClose={() => setSheet(null)}
              onToast={(msg) => setToast(msg)}
              onDownload={() => void handleDownload()}
              onRepostToStory={() => void handleRepostToStory()}
              onConvertToPost={() => void handleConvertToPost()}
              onOpenSettings={isMine ? openSettingsSheet : undefined}
              onOpenDelete={isMine ? () => setSheet('deleteConfirm') : undefined}
            />
          )}

          {/* Sheet 1: Yeni Öne Çıkan (matching Screenshot 2) */}
          {sheet === 'highlight' && (
            <div
              className="w-full bg-white text-[#1E1B2E] rounded-t-2xl px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative flex items-center justify-center mb-5">
                <h2 className="text-[16px] font-bold text-[#1E1B2E]">
                  Yeni Öne Çıkan
                </h2>
                <button
                  type="button"
                  onClick={() => setSheet(null)}
                  aria-label="Kapat"
                  className="absolute right-0 w-8 h-8 flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex flex-col items-center gap-3 mb-6">
                <div
                  className={`relative w-[84px] h-[84px] rounded-2xl overflow-hidden flex items-center justify-center p-2 shadow-sm ${getStoryThemeClass(
                    active.theme,
                  )}`}
                >
                  {active.imageURL && (
                    <img
                      src={active.imageURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                  <span className="relative z-10 text-[10px] font-semibold text-white text-center line-clamp-3 leading-tight drop-shadow">
                    {active.text}
                  </span>
                </div>

                <input
                  type="text"
                  value={highlightTitle}
                  maxLength={30}
                  onChange={(e) => setHighlightTitle(e.target.value)}
                  placeholder="Öne Çıkan"
                  autoFocus
                  className="w-full max-w-[260px] text-center text-[15px] font-medium text-[#1E1B2E] placeholder:text-[#9E9CB0] bg-transparent outline-none py-1.5 border-b border-transparent focus:border-[#E6E6EE]"
                />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCreateHighlight()}
                className="w-full h-12 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] disabled:opacity-60 text-white text-[15px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                Oluştur
              </button>
            </div>
          )}

          {/* Sheet 2: Dahası (matching Screenshot 3) */}
          {sheet === 'more' && (
            <div
              className="w-full bg-white text-[#1E1B2E] rounded-t-2xl px-4 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative flex items-center justify-center mb-5 px-1">
                <h2 className="text-[16px] font-bold text-[#1E1B2E]">Dahası</h2>
                <button
                  type="button"
                  onClick={() => setSheet(null)}
                  aria-label="Kapat"
                  className="absolute right-0 w-8 h-8 flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex items-start gap-4 overflow-x-auto pb-2 px-1">
                {/* 0. Paylaş (Şuna gönder) */}
                <button
                  type="button"
                  onClick={() => setSheet('share')}
                  className="flex flex-col items-center gap-2 w-[72px] shrink-0 cursor-pointer group"
                >
                  <span className="w-14 h-14 rounded-full bg-[#F1F1F3] group-hover:bg-[#E7E7EC] flex items-center justify-center transition-colors">
                    <Forward className="w-6 h-6 text-[#1E1B2E]" strokeWidth={2} />
                  </span>
                  <span className="text-[11px] leading-tight text-[#1E1B2E] text-center">
                    Paylaş
                  </span>
                </button>

                {/* 1. Bahsedilmeler */}
                <button
                  type="button"
                  onClick={() => {
                    setMentionQuery('');
                    setSheet('mentions');
                  }}
                  className="flex flex-col items-center gap-2 w-[82px] shrink-0 cursor-pointer group"
                >
                  <span className="relative w-14 h-14 rounded-full bg-[#F1F1F3] group-hover:bg-[#E7E7EC] flex items-center justify-center transition-colors">
                    <AtSign className="w-6 h-6 text-[#1E1B2E]" strokeWidth={2} />
                    <span className="w-2 h-2 rounded-full bg-[#FE2C55] absolute top-1 right-1" />
                  </span>
                  <span className="text-[11px] leading-tight text-[#1E1B2E] text-center">
                    Bahsedilmeler
                  </span>
                </button>

                {/* 2. Gönderi olarak oluştur (yalnızca herkese açık hikâyeler) */}
                {isPublicStory && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConvertToPost()}
                    className="flex flex-col items-center gap-2 w-[72px] shrink-0 cursor-pointer group disabled:opacity-50"
                  >
                    <span className="w-14 h-14 rounded-full bg-[#F1F1F3] group-hover:bg-[#E7E7EC] flex items-center justify-center transition-colors">
                      {busy ? (
                        <Loader2 className="w-5 h-5 animate-spin text-[#1E1B2E]" />
                      ) : (
                        <Sparkles className="w-6 h-6 text-[#1E1B2E]" strokeWidth={1.9} />
                      )}
                    </span>
                    <span className="text-[11px] leading-tight text-[#1E1B2E] text-center">
                      Gönderi olarak oluştur
                    </span>
                  </button>
                )}

                {/* 3. Ayarlar */}
                <button
                  type="button"
                  onClick={openSettingsSheet}
                  className="flex flex-col items-center gap-2 w-[72px] shrink-0 cursor-pointer group"
                >
                  <span className="w-14 h-14 rounded-full bg-[#F1F1F3] group-hover:bg-[#E7E7EC] flex items-center justify-center transition-colors">
                    <Lock className="w-6 h-6 text-[#1E1B2E]" strokeWidth={1.9} />
                  </span>
                  <span className="text-[11px] leading-tight text-[#1E1B2E] text-center">
                    Ayarlar
                  </span>
                </button>

                {/* 4. Şarkı */}
                <button
                  type="button"
                  onClick={() => {
                    setAudioUrlDraft(active.audioURL ?? '');
                    setAudioTitleDraft(active.audioTitle ?? '');
                    setSheet('song');
                  }}
                  className="flex flex-col items-center gap-2 w-[72px] shrink-0 cursor-pointer group"
                >
                  <span className="w-14 h-14 rounded-full bg-[#F1F1F3] group-hover:bg-[#E7E7EC] flex items-center justify-center transition-colors">
                    <Music className="w-6 h-6 text-[#1E1B2E]" strokeWidth={1.9} />
                  </span>
                  <span className="text-[11px] leading-tight text-[#1E1B2E] text-center">
                    Şarkı
                  </span>
                </button>

                {/* 5. İçerik açıklaması */}
                <button
                  type="button"
                  onClick={() => {
                    setCaptionDraft(active.text);
                    setSheet('caption');
                  }}
                  className="flex flex-col items-center gap-2 w-[72px] shrink-0 cursor-pointer group"
                >
                  <span className="w-14 h-14 rounded-full bg-[#F1F1F3] group-hover:bg-[#E7E7EC] flex items-center justify-center transition-colors">
                    <Clapperboard className="w-6 h-6 text-[#1E1B2E]" strokeWidth={1.9} />
                  </span>
                  <span className="text-[11px] leading-tight text-[#1E1B2E] text-center">
                    İçerik açıklaması
                  </span>
                </button>

                {/* 6. Sil */}
                <button
                  type="button"
                  onClick={() => setSheet('deleteConfirm')}
                  className="flex flex-col items-center gap-2 w-[72px] shrink-0 cursor-pointer group"
                >
                  <span className="w-14 h-14 rounded-full bg-[#F1F1F3] group-hover:bg-red-50 flex items-center justify-center transition-colors">
                    <Trash2 className="w-6 h-6 text-[#1E1B2E] group-hover:text-red-600" strokeWidth={1.9} />
                  </span>
                  <span className="text-[11px] leading-tight text-[#1E1B2E] text-center">
                    Sil
                  </span>
                </button>

                {/* 7. İndir */}
                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  className="flex flex-col items-center gap-2 w-[72px] shrink-0 cursor-pointer group"
                >
                  <span className="w-14 h-14 rounded-full bg-[#F1F1F3] group-hover:bg-[#E7E7EC] flex items-center justify-center transition-colors">
                    <Download className="w-6 h-6 text-[#1E1B2E]" strokeWidth={2} />
                  </span>
                  <span className="text-[11px] leading-tight text-[#1E1B2E] text-center">
                    İndir
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Sub-sheet: İzleyiciler */}
          {sheet === 'viewers' && (
            <div
              className="w-full bg-white text-[#1E1B2E] rounded-t-2xl px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative flex items-center justify-center mb-4">
                <h2 className="text-[16px] font-bold">İzleyiciler</h2>
                <button
                  type="button"
                  onClick={() => setSheet(null)}
                  aria-label="Kapat"
                  className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="py-8 text-center">
                <div className="w-12 h-12 rounded-full bg-[#F5F5F9] text-[#6B6880] flex items-center justify-center mx-auto mb-3">
                  <Users className="w-5 h-5" />
                </div>
                <p className="text-sm font-semibold text-[#1E1B2E]">
                  {currentVisibility === 'private'
                    ? 'Bu hikâye yalnızca size görünür'
                    : currentVisibility === 'friends'
                      ? 'Arkadaşlara açık hikâye'
                      : currentVisibility === 'close_friends'
                        ? `Yakın Arkadaşlara açık (${savedCloseFriendIds.length} arkadaş)`
                        : 'Herkese açık hikâye'}
                </p>
                <p className="text-xs text-[#6B6880] mt-1 max-w-xs mx-auto">
                  Görüntüleme listesi gizlilik ayarınıza göre burada gösterilir.
                </p>
              </div>
            </div>
          )}

          {/* Sub-sheet: Ayarlar (matching Screenshot exactly) */}
          {sheet === 'settings' && (
            <div
              className="w-full bg-white text-[#1E1B2E] rounded-t-2xl px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative flex items-center justify-center mb-5">
                <h2 className="text-[16px] font-bold text-[#1E1B2E]">Ayarlar</h2>
                <button
                  type="button"
                  onClick={() => setSheet(null)}
                  aria-label="Kapat"
                  className="absolute right-0 w-8 h-8 flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-[14px] font-semibold text-[#1E1B2E] mb-2">
                Bu gönderiyi kimler görüntüleyebilir
              </p>

              <div className="divide-y divide-transparent">
                {/* 1. Herkes */}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleChangeVisibility('public')}
                  className="w-full py-3.5 flex items-center justify-between gap-4 text-left cursor-pointer disabled:opacity-60"
                >
                  <span className="text-[15px] font-medium text-[#1E1B2E]">Herkes</span>
                  <span
                    className={`w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      currentVisibility === 'public'
                        ? 'bg-[#FE2C55]'
                        : 'border-[1.75px] border-[#D0D0D8] bg-white'
                    }`}
                  >
                    {currentVisibility === 'public' && (
                      <span className="w-[8px] h-[8px] rounded-full bg-white" />
                    )}
                  </span>
                </button>

                {/* 2. Arkadaşlar */}
                <div className="w-full py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleChangeVisibility('friends')}
                      className="block text-left text-[15px] font-medium text-[#1E1B2E] cursor-pointer disabled:opacity-60"
                    >
                      Arkadaşlar
                    </button>
                    <button
                      type="button"
                      onClick={() => setSheet('friends')}
                      className="mt-0.5 inline-flex items-center gap-0.5 text-[12px] text-[#737380] hover:text-[#1E1B2E] cursor-pointer"
                    >
                      <span>Geri takip ettiğiniz takipçiler · {mutualFriends.length} arkadaş</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleChangeVisibility('friends')}
                    aria-label="Arkadaşlar seç"
                    className={`w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-60 ${
                      currentVisibility === 'friends'
                        ? 'bg-[#FE2C55]'
                        : 'border-[1.75px] border-[#D0D0D8] bg-white'
                    }`}
                  >
                    {currentVisibility === 'friends' && (
                      <span className="w-[8px] h-[8px] rounded-full bg-white" />
                    )}
                  </button>
                </div>

                {/* 3. Yakın Arkadaşlar */}
                <div className="w-full py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleChangeVisibility('close_friends')}
                      className="block text-left text-[15px] font-medium text-[#1E1B2E] cursor-pointer disabled:opacity-60"
                    >
                      Yakın Arkadaşlar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCloseFriendsDraft(active.allowedViewerIds ?? []);
                        setSheet('closeFriends');
                      }}
                      className="mt-0.5 inline-flex items-center gap-0.5 text-[12px] text-[#737380] hover:text-[#1E1B2E] cursor-pointer"
                    >
                      <span>
                        Seçtiğiniz arkadaşlar · {savedCloseFriendIds.length} arkadaş
                      </span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleChangeVisibility('close_friends')}
                    aria-label="Yakın Arkadaşlar seç"
                    className={`w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-60 ${
                      currentVisibility === 'close_friends'
                        ? 'bg-[#FE2C55]'
                        : 'border-[1.75px] border-[#D0D0D8] bg-white'
                    }`}
                  >
                    {currentVisibility === 'close_friends' && (
                      <span className="w-[8px] h-[8px] rounded-full bg-white" />
                    )}
                  </button>
                </div>

                {/* 4. Yalnızca siz */}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleChangeVisibility('private')}
                  className="w-full py-3.5 flex items-center justify-between gap-4 text-left cursor-pointer disabled:opacity-60"
                >
                  <span className="text-[15px] font-medium text-[#1E1B2E]">
                    Yalnızca siz
                  </span>
                  <span
                    className={`w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      currentVisibility === 'private'
                        ? 'bg-[#FE2C55]'
                        : 'border-[1.75px] border-[#D0D0D8] bg-white'
                    }`}
                  >
                    {currentVisibility === 'private' && (
                      <span className="w-[8px] h-[8px] rounded-full bg-white" />
                    )}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Sub-sheet: Arkadaşlar listesi */}
          {sheet === 'friends' && (
            <div
              className="w-full bg-white text-[#1E1B2E] rounded-t-2xl px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-h-[65vh] flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative flex items-center justify-center mb-4 shrink-0">
                <button
                  type="button"
                  onClick={() => setSheet('settings')}
                  aria-label="Geri"
                  className="absolute left-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <h2 className="text-[16px] font-bold">Arkadaşlar</h2>
                <button
                  type="button"
                  onClick={() => setSheet(null)}
                  aria-label="Kapat"
                  className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="overflow-y-auto divide-y divide-[#F2F2F6]">
                {mutualFriends.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#6B6880]">
                    Henüz karşılıklı takipleştiğiniz arkadaş bulunmuyor.
                  </p>
                ) : (
                  mutualFriends.map((m) => (
                    <div
                      key={m.uid}
                      className="w-full py-2.5 flex items-center gap-3"
                    >
                      <Avatar name={m.displayName} src={m.photoURL} size="sm" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate">{m.displayName}</p>
                        <p className="text-xs font-mono text-[#7B7891] truncate">
                          @{m.username}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Sub-sheet: Yakın Arkadaşlar seçici */}
          {sheet === 'closeFriends' && (
            <div
              className="w-full bg-white text-[#1E1B2E] rounded-t-2xl px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-h-[68vh] flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative flex items-center justify-center mb-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setSheet('settings')}
                  aria-label="Geri"
                  className="absolute left-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <h2 className="text-[16px] font-bold">Yakın Arkadaşlar</h2>
                <button
                  type="button"
                  onClick={() => setSheet(null)}
                  aria-label="Kapat"
                  className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="overflow-y-auto divide-y divide-[#F2F2F6] flex-1">
                {members.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#6B6880]">
                    Seçilebilecek üye bulunmuyor.
                  </p>
                ) : (
                  members.map((m) => {
                    const checked = closeFriendsDraft.includes(m.uid);
                    return (
                      <button
                        key={m.uid}
                        type="button"
                        onClick={() =>
                          setCloseFriendsDraft((prev) => {
                            if (prev.includes(m.uid)) {
                              return prev.filter((id) => id !== m.uid);
                            }
                            if (prev.length >= 50) {
                              setToast('En fazla 50 yakın arkadaş seçebilirsiniz.');
                              return prev;
                            }
                            return [...prev, m.uid];
                          })
                        }
                        className="w-full py-2.5 flex items-center gap-3 text-left cursor-pointer hover:bg-[#FAFAFC]"
                      >
                        <Avatar name={m.displayName} src={m.photoURL} size="sm" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold truncate">{m.displayName}</p>
                          <p className="text-xs font-mono text-[#7B7891] truncate">
                            @{m.username}
                          </p>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                            checked
                              ? 'bg-[#FE2C55] text-white'
                              : 'border-[1.5px] border-[#D0D0D8] bg-white'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveCloseFriends()}
                className="w-full h-11 mt-4 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shrink-0"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                Kaydet ({closeFriendsDraft.length})
              </button>
            </div>
          )}

          {/* Sub-sheet: Hikâye şarkısı (opened from Dahası -> Şarkı) */}
          {sheet === 'song' && (
            <div
              className="w-full bg-white text-[#1E1B2E] rounded-t-2xl px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative flex items-center justify-center mb-4">
                <h2 className="text-[16px] font-bold">Hikâye şarkısı</h2>
                <button
                  type="button"
                  onClick={() => setSheet(null)}
                  aria-label="Kapat"
                  className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-2.5">
                <div className="relative">
                  <input
                    type="url"
                    value={audioUrlDraft}
                    maxLength={500}
                    onChange={(e) => setAudioUrlDraft(e.target.value)}
                    placeholder="YouTube, Spotify, TikTok veya .mp3 bağlantısı"
                    className="w-full h-11 px-3.5 pr-20 text-sm bg-[#F5F5F9] border border-[#E6E6EE] focus:border-[#34237A] focus:bg-white rounded-xl outline-none"
                  />
                  {parseStoryAudioURL(audioUrlDraft) && (
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-md bg-[#EFECFB] text-[#34237A] text-[10px] font-semibold">
                      {parseStoryAudioURL(audioUrlDraft)?.label}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={audioTitleDraft}
                  maxLength={80}
                  onChange={(e) => setAudioTitleDraft(e.target.value)}
                  placeholder="Şarkı adı (isteğe bağlı)"
                  className="w-full h-10 px-3.5 text-xs bg-[#F5F5F9] border border-[#E6E6EE] focus:border-[#34237A] focus:bg-white rounded-xl outline-none"
                />
                <p className="text-[11px] text-[#7B7891] px-0.5">
                  YouTube, Spotify, TikTok (tam video linki) veya doğrudan ses (.mp3/.m4a) bağlantısı yapıştırabilirsiniz.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveSong()}
                  className="w-full h-11 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  Kaydet
                </button>
              </div>
            </div>
          )}

          {/* Sub-sheet: Bahsedilmeler */}
          {sheet === 'mentions' && (
            <div
              className="w-full bg-white text-[#1E1B2E] rounded-t-2xl px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-h-[65vh] flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative flex items-center justify-center mb-3 shrink-0">
                <h2 className="text-[16px] font-bold">Bahsedilmeler</h2>
                <button
                  type="button"
                  onClick={() => setSheet(null)}
                  aria-label="Kapat"
                  className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <input
                type="text"
                value={mentionQuery}
                onChange={(e) => setMentionQuery(e.target.value)}
                placeholder="Bahsetmek için üye ara..."
                className="w-full h-10 px-3.5 text-sm bg-[#F4F4F7] rounded-xl outline-none mb-3 shrink-0"
              />
              <div className="overflow-y-auto divide-y divide-[#F2F2F6]">
                {filteredMentions.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#6B6880]">
                    Bahsedilecek üye bulunamadı.
                  </p>
                ) : (
                  filteredMentions.map((m) => (
                    <button
                      key={m.uid}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleAppendMention(m)}
                      className="w-full py-2.5 flex items-center gap-3 hover:bg-[#FAFAFC] text-left cursor-pointer"
                    >
                      <Avatar name={m.displayName} src={m.photoURL} size="sm" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate">{m.displayName}</p>
                        <p className="text-xs font-mono text-[#7B7891] truncate">
                          @{m.username}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-[#34237A]">Ekle</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Sub-sheet: İçerik açıklaması */}
          {sheet === 'caption' && (
            <div
              className="w-full bg-white text-[#1E1B2E] rounded-t-2xl px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative flex items-center justify-center mb-4">
                <h2 className="text-[16px] font-bold">İçerik açıklaması</h2>
                <button
                  type="button"
                  onClick={() => setSheet(null)}
                  aria-label="Kapat"
                  className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <textarea
                value={captionDraft}
                maxLength={280}
                rows={4}
                onChange={(e) => setCaptionDraft(e.target.value)}
                placeholder="Hikâye açıklamasını düzenle..."
                className="w-full p-3.5 text-sm bg-[#F5F5F9] border border-[#E6E6EE] focus:border-[#34237A] focus:bg-white rounded-xl outline-none resize-none"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveCaption()}
                className="w-full h-11 mt-3 rounded-full bg-[#34237A] hover:bg-[#291A63] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                Kaydet
              </button>
            </div>
          )}

          {/* Sub-sheet: Sil Confirmation */}
          {sheet === 'deleteConfirm' && (
            <div
              className="w-full bg-white text-[#1E1B2E] rounded-t-2xl px-5 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="text-[16px] font-bold text-center mb-1">
                Hikâyeyi sil?
              </h2>
              <p className="text-xs text-[#6B6880] text-center mb-5">
                Bu işlem geri alınamaz.
              </p>
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDelete()}
                  className="w-full h-11 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  Sil
                </button>
                <button
                  type="button"
                  onClick={() => setSheet(null)}
                  className="w-full h-11 rounded-full bg-[#F1F1F3] hover:bg-[#E6E6EA] text-[#1E1B2E] text-sm font-medium cursor-pointer"
                >
                  Vazgeç
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
