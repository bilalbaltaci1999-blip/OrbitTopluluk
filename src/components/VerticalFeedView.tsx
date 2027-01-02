import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Forward,
  Heart,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  POST_CATEGORIES,
  type PostCategory,
  type PostItem,
  type PublicProfile,
} from '../types';
import {
  SETTINGS_UPDATED_EVENT,
  addNotInterestedPost,
  contentMatchesMutedWords,
  loadAppSettings,
  triggerHaptic,
  type AppSettings,
} from '../lib/appSettings';
import { fetchPostCommentCounts } from '../services/socialService';
import { Avatar } from './Avatar';
import { CommentsSheet } from './CommentsSheet';
import { SharePostSheet } from './SharePostSheet';

export type FeedScope = 'community' | 'following' | 'foryou';

interface VerticalFeedViewProps {
  posts: PostItem[];
  currentUser: PublicProfile;
  likedIds: Set<string>;
  followingIds: Set<string>;
  feedScope: FeedScope;
  activeCategory: PostCategory | 'Tümü';
  searchQuery: string;
  loading: boolean;
  error: string | null;
  onChangeScope: (scope: FeedScope) => void;
  onChangeCategory: (category: PostCategory | 'Tümü') => void;
  onChangeSearch: (query: string) => void;
  onToggleLike: (post: PostItem) => Promise<void>;
  onToggleFollow: (targetUid: string) => Promise<void>;
  onDeletePost: (post: PostItem) => Promise<void>;
  onRefresh: () => void;
  onGoToMembers: () => void;
}

const CATEGORY_OPTIONS: Array<PostCategory | 'Tümü'> = ['Tümü', ...POST_CATEGORIES];

function getCategoryBackdrop(category: PostCategory): string {
  switch (category) {
    case 'Tasarım':
      return 'from-[#1F1147] via-[#4C1D95] to-[#9D174D]';
    case 'Teknoloji':
      return 'from-[#081326] via-[#172554] to-[#0E7490]';
    case 'Fotoğraf':
      return 'from-[#18181B] via-[#3F3F46] to-[#B45309]';
    case 'Günlük':
      return 'from-[#062C2B] via-[#0F766E] to-[#1E3A8A]';
    default:
      return 'from-[#160F3A] via-[#2B1F68] to-[#C2410C]';
  }
}

function formatRelativeTime(post: PostItem): string {
  const ms = post.createdAt?.toMillis?.();
  if (!ms) return 'Şimdi';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Şimdi';
  if (diffMin < 60) return `${diffMin} dk`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} sa`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay} g`;
  return new Date(ms).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

export function VerticalFeedView({
  posts,
  currentUser,
  likedIds,
  followingIds,
  feedScope,
  activeCategory,
  searchQuery,
  loading,
  error,
  onChangeScope,
  onChangeCategory,
  onChangeSearch,
  onToggleLike,
  onToggleFollow,
  onDeletePost,
  onRefresh,
  onGoToMembers,
}: VerticalFeedViewProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [expandedPostIds, setExpandedPostIds] = useState<Set<string>>(new Set());
  const [burstPostId, setBurstPostId] = useState<string | null>(null);
  const [busyLikeId, setBusyLikeId] = useState<string | null>(null);
  const [busyFollowId, setBusyFollowId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PostItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [activeCommentPost, setActiveCommentPost] = useState<PostItem | null>(null);
  const [activeSharePost, setActiveSharePost] = useState<PostItem | null>(null);
  const [appSettings, setAppSettings] = useState<AppSettings>(() =>
    loadAppSettings(currentUser.uid),
  );
  const [commentCounts, setCommentCounts] = useState<Map<string, number>>(new Map());
  const [toast, setToast] = useState<string | null>(null);
  const lastTapRef = useRef<{ id: string; time: number }>({ id: '', time: 0 });
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setAppSettings(loadAppSettings(currentUser.uid));
    const onSettingsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ uid?: string; settings?: AppSettings }>).detail;
      if (detail?.uid === currentUser.uid && detail.settings) {
        setAppSettings(detail.settings);
      }
    };
    window.addEventListener(SETTINGS_UPDATED_EVENT, onSettingsUpdated);
    return () => {
      window.removeEventListener(SETTINGS_UPDATED_EVENT, onSettingsUpdated);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, [currentUser.uid]);

  const hiddenPostIds = useMemo(
    () => new Set(appSettings.notInterestedPostIds),
    [appSettings.notInterestedPostIds],
  );

  const postIdsKey = useMemo(() => posts.map((p) => p.id).join(','), [posts]);

  useEffect(() => {
    if (!postIdsKey) return;
    let active = true;
    const ids = postIdsKey.split(',').filter(Boolean);
    void fetchPostCommentCounts(ids).then((counts) => {
      if (active) setCommentCounts(counts);
    });
    return () => {
      active = false;
    };
  }, [postIdsKey]);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2200);
  };

  const visiblePosts = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    return posts.filter((post) => {
      if (hiddenPostIds.has(post.id)) return false;
      if (
        post.authorId !== currentUser.uid &&
        contentMatchesMutedWords(post.content, appSettings.mutedWords)
      ) {
        return false;
      }
      if (feedScope === 'following') {
        if (!followingIds.has(post.authorId) && post.authorId !== currentUser.uid) {
          return false;
        }
      }
      if (q) {
        const hay = `${post.authorName} ${post.authorUsername} ${post.content} ${post.category}`.toLocaleLowerCase('tr-TR');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    posts,
    hiddenPostIds,
    appSettings.mutedWords,
    feedScope,
    followingIds,
    currentUser.uid,
    searchQuery,
  ]);

  const handleCardTap = (post: PostItem) => {
    const now = Date.now();
    if (lastTapRef.current.id === post.id && now - lastTapRef.current.time < 280) {
      setBurstPostId(post.id);
      window.setTimeout(() => setBurstPostId(null), 650);
      if (!likedIds.has(post.id) && busyLikeId !== post.id) {
        setBusyLikeId(post.id);
        void onToggleLike(post)
          .catch(() => showToast('Beğeni güncellenemedi.'))
          .finally(() => setBusyLikeId(null));
      }
      lastTapRef.current = { id: '', time: 0 };
      return;
    }
    lastTapRef.current = { id: post.id, time: now };
  };

  const handleLikeClick = async (post: PostItem) => {
    if (busyLikeId === post.id) return;
    triggerHaptic(appSettings.haptics, 10);
    setBusyLikeId(post.id);
    try {
      await onToggleLike(post);
    } catch {
      showToast('Beğeni güncellenemedi.');
    } finally {
      setBusyLikeId(null);
    }
  };

  const handleFollowClick = async (targetUid: string) => {
    if (busyFollowId === targetUid || targetUid === currentUser.uid) return;
    setBusyFollowId(targetUid);
    try {
      await onToggleFollow(targetUid);
    } catch {
      showToast('Takip durumu güncellenemedi.');
    } finally {
      setBusyFollowId(null);
    }
  };

  const handleSharePost = (post: PostItem) => {
    setActiveSharePost(post);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await onDeletePost(deleteTarget);
      setDeleteTarget(null);
      showToast('Gönderi silindi.');
    } catch {
      showToast('Gönderi silinemedi. Lütfen tekrar deneyin.');
    } finally {
      setDeleting(false);
    }
  };

  const toggleExpand = (postId: string) => {
    setExpandedPostIds((prev) => {
      const next = new Set(prev);
      if (next.has(postId)) next.delete(postId);
      else next.add(postId);
      return next;
    });
  };

  const tabs: Array<{ id: FeedScope; label: string }> = [
    { id: 'community', label: 'Topluluk' },
    { id: 'following', label: 'Takipte' },
    { id: 'foryou', label: 'Sizin İçin' },
  ];

  return (
    <div className="relative h-[calc(100dvh-58px-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-96px)] w-full bg-[#0F0B20] lg:rounded-3xl overflow-hidden lg:border lg:border-white/10 lg:shadow-2xl">
      {/* Floating Top Navigation Overlay */}
      <div className="absolute top-0 inset-x-0 z-30 pt-[calc(0.65rem+env(safe-area-inset-top))] px-3.5 pb-5 bg-gradient-to-b from-black/70 via-black/30 to-transparent pointer-events-none">
        <div className="flex items-center justify-between gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Akışı yenile"
            title="Akışı yenile"
            className="w-9 h-9 rounded-full flex items-center justify-center text-white/90 hover:bg-white/10 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-[19px] h-[19px] ${loading ? 'animate-spin' : ''}`} />
          </button>

          <div className="flex items-center gap-4 sm:gap-5 min-w-0">
            {tabs.map((tab) => {
              const isActive = feedScope === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeScope(tab.id)}
                  className={`relative py-1 text-[15px] font-bold tracking-tight whitespace-nowrap cursor-pointer transition-colors drop-shadow ${
                    isActive ? 'text-white' : 'text-white/65 hover:text-white/90'
                  }`}
                >
                  {tab.label}
                  {isActive && (
                    <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-6 h-[3px] rounded-full bg-white" />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              setSearchOpen((prev) => {
                if (prev) onChangeSearch('');
                return !prev;
              });
            }}
            aria-label="Akışta ara"
            className="w-9 h-9 rounded-full flex items-center justify-center text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            {searchOpen ? (
              <X className="w-5 h-5" strokeWidth={2.4} />
            ) : (
              <Search className="w-[21px] h-[21px]" strokeWidth={2.3} />
            )}
          </button>
        </div>

        {searchOpen && (
          <div className="mt-2.5 space-y-2 pointer-events-auto">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="Gönderi, kişi veya kategori ara..."
              autoFocus
              className="w-full h-10 px-4 text-sm bg-black/60 backdrop-blur-md border border-white/25 rounded-full text-white placeholder:text-white/60 outline-none focus:border-white/60"
            />
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {CATEGORY_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => onChangeCategory(option)}
                  className={`h-7 px-3 rounded-full text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    activeCategory === option
                      ? 'bg-white text-[#12101A]'
                      : 'bg-black/45 text-white/80 hover:bg-black/65 border border-white/15'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      {loading && posts.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center gap-3 text-white/80">
          <Loader2 className="w-7 h-7 animate-spin text-white/85" />
          <p className="text-xs font-medium tracking-wide">Akış yükleniyor...</p>
        </div>
      ) : error && posts.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center gap-3 px-6 text-center text-white">
          <p className="text-sm text-white/85 max-w-xs">{error}</p>
          <button
            type="button"
            data-keep-light="true"
            onClick={onRefresh}
            className="h-10 px-5 rounded-full bg-white text-[#12101A] text-xs font-bold cursor-pointer hover:opacity-90 transition-opacity"
          >
            Tekrar dene
          </button>
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center gap-3 px-6 text-center text-white">
          <p className="font-display text-xl font-bold tracking-tight">
            {feedScope === 'following'
              ? 'Takip ettiğin kişilerden henüz gönderi yok'
              : 'Bu görünümde henüz paylaşım yok'}
          </p>
          <p className="text-[13px] text-white/70 max-w-xs leading-relaxed">
            {feedScope === 'following'
              ? 'Yeni üyeleri keşfedip takip edebilir ya da Sizin İçin akışına geçebilirsin.'
              : 'Alt menüdeki + butonundan ilk gönderini paylaşabilir veya filtreleri temizleyebilirsin.'}
          </p>
          <div className="flex items-center gap-2 pt-1">
            {feedScope === 'following' ? (
              <>
                <button
                  type="button"
                  data-keep-light="true"
                  onClick={() => onChangeScope('foryou')}
                  className="h-9 px-4 rounded-full bg-white text-[#12101A] text-xs font-bold cursor-pointer"
                >
                  Sizin İçin&apos;e geç
                </button>
                <button
                  type="button"
                  onClick={onGoToMembers}
                  className="h-9 px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer border border-white/20"
                >
                  Üyeleri keşfet
                </button>
              </>
            ) : (activeCategory !== 'Tümü' || searchQuery.trim()) && (
              <button
                type="button"
                data-keep-light="true"
                onClick={() => {
                  onChangeCategory('Tümü');
                  onChangeSearch('');
                }}
                className="h-9 px-4 rounded-full bg-white text-[#12101A] text-xs font-bold cursor-pointer"
              >
                Filtreleri temizle
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="h-full w-full overflow-y-scroll snap-y snap-mandatory scroll-smooth">
          {visiblePosts.map((post) => {
            const isLiked = likedIds.has(post.id);
            const isFollowing = followingIds.has(post.authorId);
            const isMine = post.authorId === currentUser.uid;
            const isExpanded = expandedPostIds.has(post.id);
            const showExpandToggle = post.content.length > 150;
            const isBursting = burstPostId === post.id;

            return (
              <article
                key={post.id}
                onClick={() => handleCardTap(post)}
                className={`relative h-full w-full snap-start snap-always flex flex-col justify-center bg-gradient-to-br ${getCategoryBackdrop(
                  post.category,
                )} select-none overflow-hidden`}
              >
                {/* Soft radial ambient glow */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(255,255,255,0.16),transparent_48%),radial-gradient(circle_at_80%_75%,rgba(0,0,0,0.38),transparent_55%)]"
                />
                {/* Bottom readability gradient */}
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/80 via-black/35 to-transparent"
                />

                {/* Center Editorial Post Content */}
                <div className="relative z-10 px-6 pr-20 max-w-[92%]">
                  <span className="inline-block mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-white/75">
                    {post.category} · {formatRelativeTime(post)}
                  </span>
                  <p className="font-display text-[22px] sm:text-[26px] font-semibold text-white leading-[1.35] tracking-tight whitespace-pre-wrap break-words drop-shadow-sm line-clamp-[9]">
                    {post.content}
                  </p>
                </div>

                {/* Double-tap Heart Burst */}
                {isBursting && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
                  >
                    <Heart className="w-24 h-24 fill-[#FE2C55] text-[#FE2C55] drop-shadow-2xl animate-ping" />
                  </div>
                )}

                {/* Right-side Action Rail */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-3 bottom-6 z-20 flex flex-col items-center gap-5"
                >
                  {/* Author Avatar + Inline Follow '+' */}
                  <div className="relative mb-1">
                    <div className="rounded-full ring-2 ring-white/90 shadow-lg">
                      <Avatar
                        name={post.authorName}
                        src={post.authorPhotoURL}
                        size="md"
                      />
                    </div>
                    {!isMine && (
                      <button
                        type="button"
                        disabled={busyFollowId === post.authorId}
                        onClick={() => void handleFollowClick(post.authorId)}
                        aria-label={isFollowing ? 'Takibi bırak' : 'Takip et'}
                        title={isFollowing ? 'Takibi bırak' : 'Takip et'}
                        className={`absolute -bottom-2 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full flex items-center justify-center shadow-md cursor-pointer transition-colors disabled:opacity-60 ${
                          isFollowing
                            ? 'bg-white text-[#12101A]'
                            : 'bg-[#FE2C55] text-white'
                        }`}
                      >
                        {busyFollowId === post.authorId ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : isFollowing ? (
                          <Check className="w-3 h-3" strokeWidth={3} />
                        ) : (
                          <Plus className="w-3 h-3" strokeWidth={3} />
                        )}
                      </button>
                    )}
                  </div>

                  {/* Like */}
                  <button
                    type="button"
                    disabled={busyLikeId === post.id}
                    onClick={() => void handleLikeClick(post)}
                    aria-label={isLiked ? 'Beğeniyi kaldır' : 'Beğen'}
                    className="flex flex-col items-center gap-1 cursor-pointer active:scale-90 transition-transform disabled:opacity-70"
                  >
                    <Heart
                      className={`w-8 h-8 drop-shadow-lg transition-colors ${
                        isLiked
                          ? 'fill-[#FE2C55] text-[#FE2C55]'
                          : 'fill-white/15 text-white'
                      }`}
                      strokeWidth={2}
                    />
                    <span className="text-[12px] font-bold text-white drop-shadow tabular-nums">
                      {Math.max(0, post.likesCount)}
                    </span>
                  </button>

                  {/* Comments */}
                  <button
                    type="button"
                    onClick={() => setActiveCommentPost(post)}
                    aria-label="Yorumlar"
                    className="flex flex-col items-center gap-1 cursor-pointer active:scale-90 transition-transform"
                  >
                    <MessageCircle
                      className="w-8 h-8 fill-white/15 text-white drop-shadow-lg"
                      strokeWidth={2}
                    />
                    <span className="text-[12px] font-bold text-white drop-shadow tabular-nums">
                      {commentCounts.get(post.id) ?? 0}
                    </span>
                  </button>

                  {/* Share */}
                  <button
                    type="button"
                    onClick={() => handleSharePost(post)}
                    aria-label="Paylaş"
                    className="flex flex-col items-center gap-1 cursor-pointer active:scale-90 transition-transform"
                  >
                    <Forward className="w-8 h-8 text-white drop-shadow-lg" strokeWidth={2} />
                    <span className="text-[11px] font-semibold text-white/95 drop-shadow">
                      Paylaş
                    </span>
                  </button>

                  {/* Delete own post */}
                  {isMine && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(post)}
                      aria-label="Gönderiyi sil"
                      className="flex flex-col items-center gap-1 cursor-pointer active:scale-90 transition-transform"
                    >
                      <Trash2 className="w-6 h-6 text-white/90 hover:text-red-300 drop-shadow-lg" />
                    </button>
                  )}
                </div>

                {/* Bottom-Left Author Info & Caption */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute left-4 right-20 bottom-5 z-20 text-white"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[15px] font-bold tracking-tight drop-shadow">
                      @{post.authorUsername}
                    </span>
                    <span className="text-[12px] text-white/75 truncate">
                      {post.authorName}
                    </span>
                  </div>
                  <p
                    className={`text-[13.5px] leading-snug text-white/90 break-words drop-shadow ${
                      isExpanded ? '' : 'line-clamp-2'
                    }`}
                  >
                    {post.content}
                  </p>
                  {showExpandToggle && (
                    <button
                      type="button"
                      onClick={() => toggleExpand(post.id)}
                      className="mt-1 text-xs font-bold text-white/80 hover:text-white cursor-pointer"
                    >
                      {isExpanded ? 'daha az' : 'daha fazla'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* In-app Toast */}
      {toast && (
        <div
          role="status"
          className="absolute bottom-5 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-black/85 backdrop-blur-md text-white text-xs font-semibold shadow-xl whitespace-nowrap"
        >
          {toast}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[320px] bg-white rounded-2xl p-5 space-y-4 shadow-2xl text-center"
          >
            <h2 className="text-[16px] font-bold text-[#12101A]">Gönderiyi sil</h2>
            <p className="text-[13px] text-[#6B6880] leading-relaxed">
              Bu gönderi kalıcı olarak silinecek. Devam etmek istiyor musunuz?
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="flex-1 h-10 rounded-xl bg-[#F4F4F8] hover:bg-[#EAEAF2] text-sm font-semibold text-[#12101A] cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-sm font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                Sil
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Comments Bottom Sheet (matching IMG_2940) */}
      {activeCommentPost && (
        <CommentsSheet
          post={activeCommentPost}
          currentUser={currentUser}
          onClose={() => setActiveCommentPost(null)}
          onCountChange={(postId, count) => {
            setCommentCounts((prev) => {
              const next = new Map(prev);
              next.set(postId, count);
              return next;
            });
          }}
        />
      )}

      {/* Share Post Bottom Sheet (matching IMG_2941) */}
      {activeSharePost && (
        <SharePostSheet
          post={activeSharePost}
          currentUser={currentUser}
          onClose={() => setActiveSharePost(null)}
          onNotInterested={(postId) => {
            const next = addNotInterestedPost(currentUser.uid, postId);
            setAppSettings(next);
            triggerHaptic(next.haptics, 10);
            showToast('Bu gönderi gizlendi. Ayarlar > İlgilenmediklerin bölümünden geri alabilirsin.');
          }}
          onToast={showToast}
        />
      )}
    </div>
  );
}
