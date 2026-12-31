import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookUser,
  ChevronLeft,
  ChevronRight,
  Heart,
  Info,
  Link2,
  Loader2,
  MapPin,
  QrCode,
  Radio,
  ScanLine,
  Search,
  Share2,
  X,
} from 'lucide-react';
import {
  fetchFollowerIds,
  fetchFollowingIds,
  fetchPublicMembers,
  fetchPublicPosts,
  fetchPublicStories,
  toggleFollowUser,
} from '../services/socialService';
import { getStoryThemeClass } from '../lib/storyThemes';
import type { PostItem, PublicProfile, StoryItem } from '../types';
import { Avatar } from './Avatar';
import { InviteFriendsSheet } from './InviteFriendsSheet';
import { QrCodeModal } from './QrCodeModal';
import { QrScannerModal } from './QrScannerModal';
import { StoryViewerModal } from './StoryViewerModal';

interface FindPeopleModalProps {
  currentUser: PublicProfile;
  initialSearch?: string;
  onClose: () => void;
  onFollowingChanged?: (followingIds: string[]) => void;
}

type DiscoveryMode = 'suggested' | 'nearby' | 'directory';

function getDismissedStorageKey(uid: string): string {
  return `orbit_dismissed_suggestions_${uid}`;
}

function loadDismissedIds(uid: string): Set<string> {
  try {
    const raw = localStorage.getItem(getDismissedStorageKey(uid));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function saveDismissedIds(uid: string, ids: Set<string>): void {
  try {
    localStorage.setItem(getDismissedStorageKey(uid), JSON.stringify(Array.from(ids)));
  } catch {
    // Ignore storage quota errors
  }
}

type PreviewTile =
  | { kind: 'story'; id: string; story: StoryItem }
  | { kind: 'post'; id: string; post: PostItem };

export function FindPeopleModal({
  currentUser,
  initialSearch = '',
  onClose,
  onFollowingChanged,
}: FindPeopleModalProps) {
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [followingSet, setFollowingSet] = useState<Set<string>>(new Set());
  const [followerSet, setFollowerSet] = useState<Set<string>>(new Set());
  const [dismissedSet, setDismissedSet] = useState<Set<string>>(() =>
    loadDismissedIds(currentUser.uid),
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [busyFollowId, setBusyFollowId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [mode, setMode] = useState<DiscoveryMode>('suggested');
  const [infoOpen, setInfoOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [previewPost, setPreviewPost] = useState<PostItem | null>(null);
  const [viewingStories, setViewingStories] = useState<StoryItem[]>([]);

  const onFollowingChangedRef = useRef(onFollowingChanged);
  onFollowingChangedRef.current = onFollowingChanged;

  useEffect(() => {
    setDismissedSet(loadDismissedIds(currentUser.uid));
  }, [currentUser.uid]);

  useEffect(() => {
    setSearchQuery(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setLoadError(false);
      try {
        const [memberList, postList, storyList, followingIds, followerIds] =
          await Promise.all([
            fetchPublicMembers().catch(() => null),
            fetchPublicPosts('Tümü').catch(() => [] as PostItem[]),
            fetchPublicStories().catch(() => [] as StoryItem[]),
            fetchFollowingIds(currentUser.uid).catch(() => null),
            fetchFollowerIds(currentUser.uid).catch(() => [] as string[]),
          ]);
        if (!active) return;
        if (memberList === null && followingIds === null) {
          setLoadError(true);
          return;
        }
        const safeFollowing = followingIds ?? [];
        setMembers((memberList ?? []).filter((m) => m.uid !== currentUser.uid));
        setPosts(postList);
        setStories(storyList);
        setFollowingSet(new Set(safeFollowing));
        setFollowerSet(new Set(followerIds));
        onFollowingChangedRef.current?.(safeFollowing);
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [currentUser.uid, retryTick]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const contentByAuthor = useMemo(() => {
    const map = new Map<string, PreviewTile[]>();
    for (const story of stories) {
      const list = map.get(story.authorId) ?? [];
      if (list.length < 4) {
        list.push({ kind: 'story', id: `s_${story.id}`, story });
        map.set(story.authorId, list);
      }
    }
    for (const post of posts) {
      const list = map.get(post.authorId) ?? [];
      if (list.length < 4) {
        list.push({ kind: 'post', id: `p_${post.id}`, post });
        map.set(post.authorId, list);
      }
    }
    return map;
  }, [stories, posts]);

  const userCityLower = currentUser.location.trim().toLowerCase();

  const visibleMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = members.filter((m) => !dismissedSet.has(m.uid));

    if (mode === 'nearby') {
      if (userCityLower) {
        const sameCity = list.filter((m) =>
          m.location.trim().toLowerCase().includes(userCityLower),
        );
        list = sameCity.length > 0 ? sameCity : list.filter((m) => Boolean(m.location.trim()));
      } else {
        list = list.filter((m) => Boolean(m.location.trim()));
      }
    }

    if (q) {
      list = list.filter(
        (m) =>
          m.displayName.toLowerCase().includes(q) ||
          m.username.toLowerCase().includes(q) ||
          m.bio.toLowerCase().includes(q) ||
          m.location.toLowerCase().includes(q),
      );
    }

    if (mode === 'directory') {
      return [...list].sort((a, b) =>
        a.displayName.localeCompare(b.displayName, 'tr-TR'),
      );
    }

    // Prioritize unfollowed members & members with content in suggested mode
    return [...list].sort((a, b) => {
      const aFollowed = followingSet.has(a.uid) ? 1 : 0;
      const bFollowed = followingSet.has(b.uid) ? 1 : 0;
      if (aFollowed !== bFollowed) return aFollowed - bFollowed;
      const aTiles = contentByAuthor.get(a.uid)?.length ?? 0;
      const bTiles = contentByAuthor.get(b.uid)?.length ?? 0;
      if (aTiles !== bTiles) return bTiles - aTiles;
      return b.postsCount - a.postsCount;
    });
  }, [members, dismissedSet, mode, userCityLower, searchQuery, followingSet, contentByAuthor]);

  const handleToggleFollow = async (target: PublicProfile) => {
    if (busyFollowId) return;
    const currentlyFollowing = followingSet.has(target.uid);
    setBusyFollowId(target.uid);
    try {
      const nextState = await toggleFollowUser({
        followerId: currentUser.uid,
        followingId: target.uid,
        currentlyFollowing,
      });
      setFollowingSet((prev) => {
        const next = new Set(prev);
        if (nextState) next.add(target.uid);
        else next.delete(target.uid);
        onFollowingChanged?.(Array.from(next));
        return next;
      });
      setToast(
        nextState
          ? `@${target.username} takip edilmeye başlandı.`
          : `@${target.username} takipten çıkıldı.`,
      );
    } catch {
      setToast('Takip durumu güncellenemedi.');
    } finally {
      setBusyFollowId(null);
    }
  };

  const handleDismiss = (uid: string) => {
    setDismissedSet((prev) => {
      const next = new Set(prev);
      next.add(uid);
      saveDismissedIds(currentUser.uid, next);
      return next;
    });
  };

  const handleResetDismissed = () => {
    const empty = new Set<string>();
    setDismissedSet(empty);
    saveDismissedIds(currentUser.uid, empty);
    setMode('suggested');
    setSearchQuery('');
  };

  const handleUsernameScanned = (username: string) => {
    const cleaned = username.trim().replace(/^@+/, '').toLowerCase();
    setScannerOpen(false);
    if (!cleaned) return;
    if (cleaned === currentUser.username.toLowerCase()) {
      setToast('Bu sizin kendi profil QR kodunuz.');
      return;
    }
    const found = members.find((m) => m.username.toLowerCase() === cleaned);
    if (found && dismissedSet.has(found.uid)) {
      const next = new Set(dismissedSet);
      next.delete(found.uid);
      setDismissedSet(next);
      saveDismissedIds(currentUser.uid, next);
    }
    setMode('suggested');
    setSearchQuery(cleaned);
    setToast(
      found
        ? `@${found.username} bulundu.`
        : `@${cleaned} için arama yapıldı.`,
    );
  };

  const sectionLabel =
    mode === 'nearby'
      ? 'Civardaki hesaplar'
      : mode === 'directory'
        ? 'Tüm kişiler'
        : 'Önerilen hesaplar';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kişileri bulun"
      className="fixed inset-0 z-50 bg-white sm:bg-black/45 flex items-center justify-center sm:p-4"
    >
      <div className="w-full h-full sm:h-[88vh] sm:max-w-[460px] bg-white sm:rounded-2xl sm:border sm:border-[#E6E6EE] sm:shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar (matching IMG_2938) */}
        <div className="h-14 px-3 flex items-center justify-between shrink-0 bg-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="Geri"
            className="w-10 h-10 flex items-center justify-center rounded-full text-[#12101A] hover:bg-[#F5F5F9] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" strokeWidth={2.2} />
          </button>

          <h1 className="text-[17px] font-bold text-[#12101A] tracking-tight">
            Kişileri bulun
          </h1>

          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            aria-label="QR kodu tara"
            title="QR kodu tara"
            className="w-10 h-10 flex items-center justify-center rounded-full text-[#12101A] hover:bg-[#F5F5F9] transition-colors cursor-pointer"
          >
            <ScanLine className="w-[21px] h-[21px]" strokeWidth={2} />
          </button>
        </div>

        {/* Search Input */}
        <div className="px-4 pb-3 shrink-0">
          <div className="relative">
            <Search className="w-[18px] h-[18px] text-[#8A889E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ada veya kullanıcı adına göre arayın"
              className="w-full h-10 pl-10 pr-9 text-[14px] bg-[#F2F2F5] focus:bg-[#ECECF2] rounded-xl text-[#12101A] placeholder:text-[#8A889E] outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Aramayı temizle"
                className="w-7 h-7 absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center text-[#8A889E] hover:text-[#12101A] rounded-full cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          {/* 5 Discovery Action Rows (matching IMG_2938 colors & structure) */}
          <div className="divide-y divide-transparent">
            {/* 1. Connect Now */}
            <button
              type="button"
              onClick={() =>
                setMode((prev) => (prev === 'nearby' ? 'suggested' : 'nearby'))
              }
              className={`w-full px-4 py-2.5 flex items-center gap-3.5 text-left transition-colors cursor-pointer ${
                mode === 'nearby' ? 'bg-[#F5F2FF]' : 'hover:bg-[#FAFAFC]'
              }`}
            >
              <span className="w-12 h-12 rounded-full bg-[#8B4CF6] text-white flex items-center justify-center shrink-0">
                <Radio className="w-6 h-6" strokeWidth={2.1} />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-semibold text-[#12101A] leading-tight">
                  Connect Now
                </p>
                <p className="text-[13px] text-[#7B7891] truncate mt-0.5">
                  Civardaki arkadaşlarınızı bulun.
                </p>
              </div>
              <ChevronRight className="w-5 h-5 text-[#9E9CB0] shrink-0" />
            </button>

            {/* 2. QR kodu kullanın */}
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="w-full px-4 py-2.5 flex items-center gap-3.5 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
            >
              <span className="w-12 h-12 rounded-full bg-[#E97236] text-white flex items-center justify-center shrink-0">
                <QrCode className="w-6 h-6" strokeWidth={2.1} />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-semibold text-[#12101A] leading-tight">
                  QR kodu kullanın
                </p>
                <p className="text-[13px] text-[#7B7891] truncate mt-0.5">
                  Birbirinizin QR kodlarını gösterin veya tarayın.
                </p>
              </div>
              <ChevronRight className="w-5 h-5 text-[#9E9CB0] shrink-0" />
            </button>

            {/* 3. Arkadaşlarınızı davet edin */}
            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              className="w-full px-4 py-2.5 flex items-center gap-3.5 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
            >
              <span className="w-12 h-12 rounded-full bg-[#EAB934] text-white flex items-center justify-center shrink-0">
                <Share2 className="w-5 h-5" strokeWidth={2.2} />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-semibold text-[#12101A] leading-tight">
                  Arkadaşlarınızı davet edin
                </p>
                <p className="text-[13px] text-[#7B7891] truncate mt-0.5">
                  Bağlanmak için profilinizi paylaşın.
                </p>
              </div>
              <ChevronRight className="w-5 h-5 text-[#9E9CB0] shrink-0" />
            </button>

            {/* 4. Kişiler */}
            <button
              type="button"
              onClick={() =>
                setMode((prev) => (prev === 'directory' ? 'suggested' : 'directory'))
              }
              className={`w-full px-4 py-2.5 flex items-center gap-3.5 text-left transition-colors cursor-pointer ${
                mode === 'directory' ? 'bg-[#F0FDF4]' : 'hover:bg-[#FAFAFC]'
              }`}
            >
              <span className="w-12 h-12 rounded-full bg-[#39B54A] text-white flex items-center justify-center shrink-0">
                <BookUser className="w-6 h-6" strokeWidth={2} />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-semibold text-[#12101A] leading-tight">
                  Kişiler
                </p>
                <p className="text-[13px] text-[#7B7891] truncate mt-0.5">
                  Kişilerinizi senkronize edin veya bulun.
                </p>
              </div>
              <ChevronRight className="w-5 h-5 text-[#9E9CB0] shrink-0" />
            </button>

            {/* 5. Profil bağlantısı ve sosyal paylaşım */}
            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              className="w-full px-4 py-2.5 flex items-center gap-3.5 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
            >
              <span className="w-12 h-12 rounded-full bg-[#2D7FF9] text-white flex items-center justify-center shrink-0">
                <Link2 className="w-6 h-6 -rotate-45" strokeWidth={2.2} />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-semibold text-[#12101A] leading-tight">
                  Bağlantıyı paylaş
                </p>
                <p className="text-[13px] text-[#7B7891] truncate mt-0.5">
                  WhatsApp, SMS ve e-posta ile profilinizi gönderin.
                </p>
              </div>
              <ChevronRight className="w-5 h-5 text-[#9E9CB0] shrink-0" />
            </button>
          </div>

          {/* Section Title: Önerilen hesaplar (i) */}
          <div className="px-4 pt-5 pb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h2 className="text-[15px] font-bold text-[#12101A]">{sectionLabel}</h2>
              <button
                type="button"
                onClick={() => setInfoOpen((prev) => !prev)}
                aria-label="Öneri bilgisi"
                className="w-5 h-5 rounded-full flex items-center justify-center text-[#8A889E] hover:text-[#12101A] cursor-pointer"
              >
                <Info className="w-4 h-4" />
              </button>
            </div>
            {(mode !== 'suggested' || dismissedSet.size > 0) && (
              <button
                type="button"
                onClick={handleResetDismissed}
                className="text-xs font-medium text-[#FE2C55] hover:underline cursor-pointer"
              >
                Tümünü göster
              </button>
            )}
          </div>

          {infoOpen && (
            <div className="mx-4 mb-3 p-3 rounded-xl bg-[#F5F5F9] border border-[#E6E6EE] text-xs text-[#4E4B63] leading-relaxed">
              Önerilen hesaplar paylaşımlar, konum bilgileri ve ortak topluluk bağlantıları
              temel alınarak gerçek üyeler arasından sıralanır.
            </div>
          )}

          {/* Suggested Members List */}
          {loading ? (
            <div className="px-4 py-10 flex items-center justify-center gap-2 text-xs text-[#8A889E]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Hesaplar yükleniyor...</span>
            </div>
          ) : loadError ? (
            <div className="px-6 py-10 text-center">
              <p className="text-sm font-semibold text-[#12101A]">
                Hesaplar yüklenemedi
              </p>
              <p className="text-xs text-[#7B7891] mt-1">
                Bağlantınızı kontrol edip tekrar deneyin.
              </p>
              <button
                type="button"
                onClick={() => setRetryTick((t) => t + 1)}
                className="mt-4 h-9 px-4 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-xs font-semibold cursor-pointer"
              >
                Tekrar dene
              </button>
            </div>
          ) : visibleMembers.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-sm font-semibold text-[#12101A]">
                Gösterilecek hesap bulunamadı
              </p>
              <p className="text-xs text-[#7B7891] mt-1">
                Aramayı veya filtreyi temizleyerek diğer topluluk üyelerini görebilirsiniz.
              </p>
              {(mode !== 'suggested' || searchQuery || dismissedSet.size > 0) && (
                <button
                  type="button"
                  onClick={handleResetDismissed}
                  className="mt-4 h-9 px-4 rounded-full bg-[#F1F1F3] hover:bg-[#E5E5EA] text-xs font-semibold text-[#12101A] cursor-pointer"
                >
                  Önerileri yenile
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#F4F4F8]">
              {visibleMembers.map((member) => {
                const isFollowing = followingSet.has(member.uid);
                const followsBack = followerSet.has(member.uid);
                const isBusy = busyFollowId === member.uid;
                const tiles = contentByAuthor.get(member.uid) ?? [];
                const sameCity =
                  Boolean(userCityLower) &&
                  member.location.trim().toLowerCase().includes(userCityLower);

                return (
                  <div key={member.uid} className="px-4 py-3.5">
                    <div className="flex items-start gap-3">
                      <Avatar
                        name={member.displayName}
                        src={member.photoURL}
                        size="story"
                      />

                      <div className="flex-1 min-w-0 pt-0.5">
                        <p className="text-[15px] font-bold text-[#12101A] truncate leading-snug">
                          {member.displayName}
                        </p>
                        <p className="text-[13px] text-[#4E4B63] truncate leading-snug">
                          @{member.username}
                          {member.bio ? ` · ${member.bio}` : ''}
                        </p>
                        <p className="text-[12px] text-[#8A889E] mt-0.5 leading-snug">
                          {followsBack
                            ? 'Sizi takip ediyor'
                            : sameCity
                              ? `Yakınınızdaki üye · ${member.location}`
                              : member.location
                                ? `Tanıyor olabileceğiniz kişiler · ${member.location}`
                                : 'Tanıyor olabileceğiniz kişiler'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 pt-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleFollow(member)}
                          className={`h-8 min-w-[96px] px-3.5 rounded-md text-[13px] font-semibold flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 ${
                            isFollowing
                              ? 'bg-[#F1F1F3] hover:bg-[#E5E5EA] text-[#12101A]'
                              : 'bg-[#FE2C55] hover:bg-[#E0244A] text-white'
                          }`}
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isFollowing ? (
                            followsBack ? 'Arkadaşlar' : 'Takipte'
                          ) : followsBack ? (
                            'Geri takip et'
                          ) : (
                            'Takip Et'
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDismiss(member.uid)}
                          aria-label={`${member.displayName} önerisini gizle`}
                          className="w-7 h-8 flex items-center justify-center text-[#8A889E] hover:text-[#12101A] rounded-full cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Preview Thumbnails Strip (real posts/stories from this user) */}
                    {tiles.length > 0 && (
                      <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5">
                        {tiles.map((tile) =>
                          tile.kind === 'story' ? (
                            <button
                              key={tile.id}
                              type="button"
                              onClick={() =>
                                setViewingStories(
                                  stories.filter((s) => s.authorId === member.uid),
                                )
                              }
                              className={`relative w-[96px] h-[126px] rounded-xl overflow-hidden shrink-0 flex items-center justify-center p-2 text-center cursor-pointer ${getStoryThemeClass(
                                tile.story.theme,
                              )}`}
                            >
                              {tile.story.imageURL && (
                                <img
                                  src={tile.story.imageURL}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="absolute inset-0 w-full h-full object-cover"
                                />
                              )}
                              <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />
                              {tile.story.text && (
                                <span className="relative z-10 text-[10px] font-semibold text-white line-clamp-3 leading-tight drop-shadow">
                                  {tile.story.text}
                                </span>
                              )}
                              <span className="absolute bottom-1.5 left-2 z-10 text-[10px] font-semibold text-white drop-shadow">
                                Yeni
                              </span>
                            </button>
                          ) : (
                            <button
                              key={tile.id}
                              type="button"
                              onClick={() => setPreviewPost(tile.post)}
                              className="relative w-[96px] h-[126px] rounded-xl overflow-hidden shrink-0 bg-gradient-to-br from-[#1B1345] via-[#34237A] to-[#4A3898] p-2.5 flex flex-col justify-between text-left cursor-pointer"
                            >
                              <span className="text-[9px] font-semibold uppercase tracking-wide text-white/75 truncate">
                                {tile.post.category}
                              </span>
                              <p className="text-[10px] font-medium text-white line-clamp-4 leading-snug">
                                {tile.post.content}
                              </p>
                              <span className="text-[10px] font-semibold text-white/95">
                                Yeni
                              </span>
                            </button>
                          ),
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Toast Banner */}
        {toast && (
          <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-[#12101A] text-white text-xs font-semibold shadow-lg">
            {toast}
          </div>
        )}
      </div>

      {/* Full-screen Scannable QR Code Card (IMG_2947) */}
      {qrModalOpen && (
        <QrCodeModal
          profile={currentUser}
          onClose={() => setQrModalOpen(false)}
          onOpenScanner={() => {
            setQrModalOpen(false);
            setScannerOpen(true);
          }}
        />
      )}

      {/* Full-screen Camera / Gallery QR Scanner (IMG_2949) */}
      {scannerOpen && (
        <QrScannerModal
          onClose={() => setScannerOpen(false)}
          onOpenMyQr={() => {
            setScannerOpen(false);
            setQrModalOpen(true);
          }}
          onUsernameScanned={handleUsernameScanned}
        />
      )}

      {/* Invite Friends Bottom Sheet (IMG_2948) */}
      {inviteOpen && (
        <InviteFriendsSheet
          currentUser={currentUser}
          onClose={() => setInviteOpen(false)}
          onCopied={(msg) => setToast(msg)}
        />
      )}

      {/* Preview Post Sheet */}
      {previewPost && (
        <div
          className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setPreviewPost(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[400px] bg-white rounded-t-2xl sm:rounded-2xl p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar
                  name={previewPost.authorName}
                  src={previewPost.authorPhotoURL}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#12101A] truncate">
                    {previewPost.authorName}
                  </p>
                  <p className="text-xs font-mono text-[#7B7891] truncate">
                    @{previewPost.authorUsername}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPost(null)}
                aria-label="Kapat"
                className="w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <span className="inline-block text-[11px] font-semibold text-[#34237A] mb-1.5">
              {previewPost.category}
            </span>
            <p className="text-sm text-[#1E1B2E] leading-relaxed whitespace-pre-wrap">
              {previewPost.content}
            </p>
            <div className="mt-4 pt-3 border-t border-[#F0F0F5] flex items-center justify-between text-xs text-[#7B7891]">
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Heart className="w-3.5 h-3.5 text-[#FE2C55]" />
                {Math.max(0, previewPost.likesCount)} beğeni
              </span>
              {currentUser.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> Orbit Sohbet
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Preview Stories Modal */}
      {viewingStories.length > 0 && (
        <StoryViewerModal
          stories={viewingStories}
          currentUser={currentUser}
          members={members}
          onClose={() => setViewingStories([])}
          onStoryDeleted={(storyId) => {
            setStories((prev) => prev.filter((s) => s.id !== storyId));
            setViewingStories((prev) => prev.filter((s) => s.id !== storyId));
          }}
          onStoryUpdated={(updated) => {
            setStories((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
            setViewingStories((prev) =>
              prev.map((s) => (s.id === updated.id ? updated : s)),
            );
          }}
        />
      )}
    </div>
  );
}
