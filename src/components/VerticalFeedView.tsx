import { useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronRight,
  Forward,
  Heart,
  MessageCircle,
  Music,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { parseStoryAudioURL } from '../lib/storyAudio';
import type {
  FeedScope,
  PostCategory,
  PostItem,
  PublicProfile,
} from '../types';
import { Avatar } from './Avatar';
import { LiveStreamsModal } from './LiveStreamsModal';

interface VerticalFeedViewProps {
  posts: PostItem[];
  currentUser: PublicProfile;
  likedIds: Set<string>;
  bookmarkedIds: Set<string>;
  followingIds: Set<string>;
  feedScope: FeedScope;
  searchQuery: string;
  loading: boolean;
  error?: string | null;
  onChangeScope: (scope: FeedScope) => void;
  onChangeSearch: (query: string) => void;
  onToggleLike: (post: PostItem) => Promise<void>;
  onToggleBookmark: (post: PostItem) => Promise<void>;
  onToggleFollow: (targetUid: string) => Promise<void>;
  onOpenComments: (post: PostItem) => void;
  onOpenShare: (post: PostItem) => void;
  onDeletePost: (post: PostItem) => Promise<void>;
  onRefresh?: () => void;
}

function getCategoryBackdrop(category: PostCategory): string {
  switch (category) {
    case 'Tasarım':
      return 'from-[#1F1147] via-[#4C1D95] to-[#BE185D]';
    case 'Teknoloji':
      return 'from-[#091326] via-[#172554] to-[#0E7490]';
    case 'Fotoğraf':
      return 'from-[#18181B] via-[#3F3F46] to-[#B45309]';
    case 'Günlük':
      return 'from-[#062C2B] via-[#0F766E] to-[#1E3A8A]';
    default:
      return 'from-[#160F3A] via-[#2B1F68] to-[#E56B2E]';
  }
}

export function VerticalFeedView({
  posts,
  currentUser,
  likedIds,
  bookmarkedIds,
  followingIds,
  feedScope,
  searchQuery,
  loading,
  error,
  onChangeScope,
  onChangeSearch,
  onToggleLike,
  onToggleBookmark,
  onToggleFollow,
  onOpenComments,
  onOpenShare,
  onDeletePost,
  onRefresh,
}: VerticalFeedViewProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [expandedPostIds, setExpandedPostIds] = useState<Set<string>>(new Set());
  const [burstPostId, setBurstPostId] = useState<string | null>(null);
  const [busyLikeId, setBusyLikeId] = useState<string | null>(null);
  const [busyBookmarkId, setBusyBookmarkId] = useState<string | null>(null);
  const [busyFollowId, setBusyFollowId] = useState<string | null>(null);
  const [soundEnabledPostId, setSoundEnabledPostId] = useState<string | null>(null);
  const [liveModalOpen, setLiveModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PostItem | null>(null);
  const lastTapRef = useRef<{ id: string; time: number }>({ id: '', time: 0 });

  const handleCardTap = (post: PostItem) => {
    const now = Date.now();
    if (lastTapRef.current.id === post.id && now - lastTapRef.current.time < 280) {
      setBurstPostId(post.id);
      window.setTimeout(() => setBurstPostId(null), 650);
      if (!likedIds.has(post.id)) {
        void onToggleLike(post);
      }
      lastTapRef.current = { id: '', time: 0 };
      return;
    }
    lastTapRef.current = { id: post.id, time: now };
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
    <div className="relative h-[calc(100dvh-58px-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-110px)] w-full bg-black lg:rounded-3xl overflow-hidden lg:border lg:border-white/10 lg:shadow-2xl">
      {/* Floating Top Navigation Overlay (matching IMG_2939) */}
      <div className="absolute top-0 inset-x-0 z-30 pt-[calc(0.65rem+env(safe-area-inset-top))] px-3.5 pb-6 bg-gradient-to-b from-black/65 via-black/30 to-transparent pointer-events-none">
        <div className="flex items-center justify-between gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => setLiveModalOpen(true)}
            aria-label="Canlı yayınlar"
            title="Canlı yayınlar"
            className="relative h-9 px-1.5 flex items-center justify-center text-white hover:opacity-85 transition-opacity cursor-pointer shrink-0"
          >
            <Tv className="w-6 h-6" strokeWidth={2.1} />
            <span className="absolute bottom-1 text-[7px] font-black tracking-tight bg-white text-black px-0.5 rounded-[2px] leading-none">
              LIVE
            </span>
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
              <Search className="w-[22px] h-[22px]" strokeWidth={2.4} />
            )}
          </button>
        </div>

        {searchOpen && (
          <div className="mt-2.5 pointer-events-auto">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="Gönderi, kişi veya kategori ara..."
              autoFocus
              className="w-full h-10 px-4 text-sm bg-black/55 backdrop-blur-md border border-white/25 rounded-full text-white placeholder:text-white/60 outline-none focus:border-white/60"
            />
          </div>
        )}
      </div>

      {/* Vertical Snap Scroll Feed */}
      {loading && posts.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center gap-3 text-white/80">
          <div className="w-9 h-9 border-2 border-white/25 border-t-white rounded-full animate-spin" />
          <span className="text-xs font-medium">Akış yükleniyor...</span>
        </div>
      ) : error && posts.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center px-8 text-center text-white">
          <p className="text-base font-bold mb-1">Akış yüklenemedi</p>
          <p className="text-sm text-white/65 max-w-xs mb-5">{error}</p>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="h-10 px-5 rounded-full bg-[#FE2C55] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Tekrar Dene
            </button>
          )}
        </div>
      ) : posts.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center px-8 text-center text-white">
          <p className="text-lg font-bold mb-1">
            {feedScope === 'following'
              ? 'Takip ettiğin kişilerden henüz gönderi yok'
              : 'Gösterilecek gönderi bulunamadı'}
          </p>
          <p className="text-sm text-white/65 max-w-xs mb-5">
            {feedScope === 'following'
              ? 'Keşfet veya Sizin İçin sekmesinden yeni kişiler takip edebilirsin.'
              : 'Arama filtresini temizleyebilir veya alt menüden yeni bir paylaşım oluşturabilirsin.'}
          </p>
          <div className="flex items-center gap-2">
            {feedScope !== 'foryou' && (
              <button
                type="button"
                onClick={() => onChangeScope('foryou')}
                className="h-10 px-5 rounded-full bg-[#FE2C55] text-white text-sm font-semibold cursor-pointer"
              >
                Sizin İçin akışına dön
              </button>
            )}
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="h-10 px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Yenile
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="h-full w-full overflow-y-auto snap-y snap-mandatory no-scrollbar">
          {posts.map((post) => {
            const isLiked = likedIds.has(post.id);
            const isBookmarked = bookmarkedIds.has(post.id);
            const isFollowing = followingIds.has(post.authorId);
            const isSelf = post.authorId === currentUser.uid;
            const isExpanded = expandedPostIds.has(post.id);
            const needsTrim = post.content.length > 96;
            const shownContent =
              isExpanded || !needsTrim
                ? post.content
                : `${post.content.slice(0, 96).trimEnd()}...`;
            const parsedAudio = parseStoryAudioURL(post.audioURL);
            const isAudioOn = soundEnabledPostId === post.id;

            return (
              <section
                key={post.id}
                onClick={() => handleCardTap(post)}
                className={`relative h-full w-full snap-start snap-always flex flex-col justify-end overflow-hidden select-none bg-gradient-to-br ${getCategoryBackdrop(
                  post.category,
                )}`}
              >
                {/* Full-bleed Photo Backdrop if available */}
                {post.imageURL ? (
                  <>
                    <img
                      src={post.imageURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/15 to-black/80" />
                  </>
                ) : (
                  <>
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.07]"
                    >
                      <span className="font-display text-[110px] sm:text-[140px] font-black tracking-tighter text-white rotate-[-10deg]">
                        {post.category.toUpperCase()}
                      </span>
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center px-8 pr-16 pointer-events-none">
                      <p className="font-display text-[24px] sm:text-[30px] font-bold text-white text-center leading-snug break-words drop-shadow-lg max-w-[20ch]">
                        {post.content}
                      </p>
                    </div>
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/35 pointer-events-none" />
                  </>
                )}

                {/* Double-Tap Heart Burst */}
                {burstPostId === post.id && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
                    <Heart className="w-28 h-28 text-[#FE2C55] fill-[#FE2C55] drop-shadow-2xl animate-ping" />
                  </div>
                )}

                {/* Embedded audio strip if post has music */}
                {parsedAudio && isAudioOn && parsedAudio.embedURL && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute top-20 left-3.5 z-30 w-[calc(100%-84px)] max-w-[300px] rounded-xl overflow-hidden bg-black/75 backdrop-blur-md border border-white/20 shadow-xl"
                  >
                    <iframe
                      src={parsedAudio.embedURL}
                      title={post.audioTitle || 'Gönderi müziği'}
                      allow="autoplay; encrypted-media; picture-in-picture"
                      className="w-full h-[80px] border-0 block"
                    />
                  </div>
                )}

                {/* Right Vertical Action Rail (matching IMG_2939) */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-2.5 bottom-4 z-30 flex flex-col items-center gap-4"
                >
                  {/* Author Avatar + Red '+' Follow Badge */}
                  <div className="relative mb-1.5">
                    <Avatar
                      name={post.authorName}
                      src={post.authorPhotoURL}
                      size="lg"
                      className="ring-2 ring-white shadow-md"
                    />
                    {!isSelf && (
                      <button
                        type="button"
                        disabled={busyFollowId === post.authorId}
                        onClick={() => {
                          setBusyFollowId(post.authorId);
                          void onToggleFollow(post.authorId).finally(() =>
                            setBusyFollowId(null),
                          );
                        }}
                        aria-label={isFollowing ? 'Takipten çık' : 'Takip et'}
                        className={`w-5 h-5 rounded-full flex items-center justify-center absolute -bottom-2 left-1/2 -translate-x-1/2 shadow cursor-pointer transition-colors ${
                          isFollowing
                            ? 'bg-white text-[#12101A]'
                            : 'bg-[#FE2C55] text-white'
                        }`}
                      >
                        {isFollowing ? (
                          <Check className="w-3 h-3" strokeWidth={3} />
                        ) : (
                          <Plus className="w-3.5 h-3.5" strokeWidth={3} />
                        )}
                      </button>
                    )}
                  </div>

                  {/* Like */}
                  <button
                    type="button"
                    disabled={busyLikeId === post.id}
                    onClick={() => {
                      setBusyLikeId(post.id);
                      void onToggleLike(post).finally(() => setBusyLikeId(null));
                    }}
                    aria-label={isLiked ? 'Beğeniyi kaldır' : 'Beğen'}
                    className="flex flex-col items-center gap-0.5 text-white cursor-pointer active:scale-90 transition-transform"
                  >
                    <Heart
                      className={`w-[32px] h-[32px] drop-shadow ${
                        isLiked ? 'text-[#FE2C55] fill-[#FE2C55]' : 'text-white fill-white/15'
                      }`}
                      strokeWidth={1.9}
                    />
                    <span className="text-[12px] font-bold drop-shadow tabular-nums">
                      {Math.max(0, post.likesCount)}
                    </span>
                  </button>

                  {/* Comments */}
                  <button
                    type="button"
                    onClick={() => onOpenComments(post)}
                    aria-label="Yorumları aç"
                    className="flex flex-col items-center gap-0.5 text-white cursor-pointer active:scale-90 transition-transform"
                  >
                    <MessageCircle
                      className="w-[30px] h-[30px] fill-white/95 text-white drop-shadow"
                      strokeWidth={1.8}
                    />
                    <span className="text-[12px] font-bold drop-shadow tabular-nums">
                      {Math.max(0, post.commentsCount ?? 0)}
                    </span>
                  </button>

                  {/* Bookmark */}
                  <button
                    type="button"
                    disabled={busyBookmarkId === post.id}
                    onClick={() => {
                      setBusyBookmarkId(post.id);
                      void onToggleBookmark(post).finally(() => setBusyBookmarkId(null));
                    }}
                    aria-label={isBookmarked ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
                    className="flex flex-col items-center gap-0.5 text-white cursor-pointer active:scale-90 transition-transform"
                  >
                    <Bookmark
                      className={`w-[29px] h-[29px] drop-shadow ${
                        isBookmarked
                          ? 'text-[#F59E0B] fill-[#F59E0B]'
                          : 'text-white fill-white/90'
                      }`}
                      strokeWidth={1.8}
                    />
                    <span className="text-[12px] font-bold drop-shadow tabular-nums">
                      {Math.max(0, post.bookmarksCount ?? 0)}
                    </span>
                  </button>

                  {/* Share */}
                  <button
                    type="button"
                    onClick={() => onOpenShare(post)}
                    aria-label="Gönderiyi paylaş"
                    className="flex flex-col items-center gap-0.5 text-white cursor-pointer active:scale-90 transition-transform"
                  >
                    <Forward
                      className="w-[30px] h-[30px] fill-white text-white drop-shadow"
                      strokeWidth={1.5}
                    />
                    <span className="text-[12px] font-bold drop-shadow tabular-nums">
                      {Math.max(0, post.sharesCount ?? 0)}
                    </span>
                  </button>

                  {/* Audio toggle / Spinning Disc */}
                  {parsedAudio ? (
                    <button
                      type="button"
                      onClick={() =>
                        setSoundEnabledPostId((prev) =>
                          prev === post.id ? null : post.id,
                        )
                      }
                      aria-label={isAudioOn ? 'Müziği kapat' : 'Müziği aç'}
                      className={`w-10 h-10 rounded-full ring-2 ring-white/40 bg-black/50 flex items-center justify-center text-white cursor-pointer ${
                        isAudioOn ? 'animate-spin' : ''
                      }`}
                    >
                      {isAudioOn ? (
                        <Volume2 className="w-4 h-4" />
                      ) : (
                        <VolumeX className="w-4 h-4" />
                      )}
                    </button>
                  ) : (
                    <div className="w-10 h-10 rounded-full p-[3px] bg-gradient-to-tr from-[#111] via-[#3B3750] to-[#111] shadow-lg">
                      <Avatar
                        name={post.authorName}
                        src={post.authorPhotoURL}
                        size="sm"
                        className="w-full h-full"
                      />
                    </div>
                  )}
                </div>

                {/* Bottom-Left Post Meta Overlay (matching IMG_2939) */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="relative z-20 px-4 pb-4 pr-20 text-white space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <h2 className="text-[16px] font-extrabold tracking-tight drop-shadow truncate">
                      {post.authorName}
                    </h2>
                    <span className="text-[12px] text-white/75 font-mono truncate">
                      @{post.authorUsername}
                    </span>
                  </div>

                  {post.imageURL && (
                    <p className="text-[14px] leading-snug text-white/95 drop-shadow break-words">
                      {shownContent}{' '}
                      {needsTrim && (
                        <button
                          type="button"
                          onClick={() => toggleExpand(post.id)}
                          className="font-bold text-white cursor-pointer"
                        >
                          {isExpanded ? 'daha az' : 'daha fazla'}
                        </button>
                      )}
                    </p>
                  )}

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white/20 backdrop-blur-xs text-white">
                      {post.category}
                    </span>
                    {parsedAudio && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-white/90">
                        <Music className="w-3 h-3" />
                        {post.audioTitle || `${parsedAudio.label} müziği`}
                      </span>
                    )}
                    {isSelf && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(post)}
                        aria-label="Gönderiyi sil"
                        className="inline-flex items-center gap-1 text-[11px] text-white/75 hover:text-red-300 cursor-pointer ml-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Sil
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenComments(post)}
                    className="w-full max-w-[290px] h-10 px-4 rounded-lg bg-[#FE2C55]/92 hover:bg-[#FE2C55] text-white text-[13px] font-bold flex items-center justify-between transition-colors shadow-lg cursor-pointer"
                  >
                    <span>Yorumları ve detayları gör</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Live Broadcasts Hub */}
      {liveModalOpen && (
        <LiveStreamsModal
          currentUser={currentUser}
          onClose={() => setLiveModalOpen(false)}
        />
      )}

      {/* Delete Own Post Confirm Sheet */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[340px] bg-white rounded-t-3xl sm:rounded-2xl p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl space-y-3 text-center"
          >
            <h2 className="text-base font-bold text-[#12101A]">Gönderiyi sil?</h2>
            <p className="text-xs text-[#7B7891]">Bu işlem geri alınamaz.</p>
            <button
              type="button"
              onClick={() => {
                const target = deleteTarget;
                setDeleteTarget(null);
                void onDeletePost(target);
              }}
              className="w-full h-11 rounded-full bg-[#FE2C55] text-white text-sm font-semibold cursor-pointer"
            >
              Sil
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="w-full h-11 rounded-full bg-[#F2F2F5] text-[#12101A] text-sm font-medium cursor-pointer"
            >
              Vazgeç
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
