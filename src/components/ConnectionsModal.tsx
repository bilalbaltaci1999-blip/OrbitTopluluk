import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  Heart,
  Info,
  Loader2,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Search,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import {
  createGroupChat,
  fetchFollowerIds,
  fetchFollowingIds,
  fetchPublicMembers,
  fetchPublicPosts,
  fetchPublicStories,
  fetchUserChats,
  toggleFollowUser,
} from '../services/socialService';
import { getStoryThemeClass } from '../lib/storyThemes';
import type { GroupChat, PostItem, PublicProfile, StoryItem } from '../types';
import { Avatar } from './Avatar';
import { GroupChatView } from './GroupChatView';
import { StoryViewerModal } from './StoryViewerModal';

export type ConnectionsTab = 'following' | 'followers' | 'friends' | 'suggested';
type SortOrder = 'default' | 'newest' | 'oldest' | 'alpha';

interface ConnectionsModalProps {
  currentUser: PublicProfile;
  initialTab: ConnectionsTab;
  initialSearch?: string;
  onClose: () => void;
  onFollowingChanged?: (followingIds: string[]) => void;
  onOpenFindPeople?: () => void;
}

type PreviewTile =
  | { kind: 'story'; id: string; story: StoryItem }
  | { kind: 'post'; id: string; post: PostItem };

const SORT_LABELS: Record<SortOrder, string> = {
  default: 'Varsayılan',
  newest: 'En yeni',
  oldest: 'En eski',
  alpha: 'Ada göre (A-Z)',
};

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

export function ConnectionsModal({
  currentUser,
  initialTab,
  initialSearch = '',
  onClose,
  onFollowingChanged,
  onOpenFindPeople,
}: ConnectionsModalProps) {
  const [activeTab, setActiveTab] = useState<ConnectionsTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [sortOrder, setSortOrder] = useState<SortOrder>('default');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [manageMode, setManageMode] = useState(false);
  const [selectedForUnfollow, setSelectedForUnfollow] = useState<Set<string>>(
    new Set(),
  );
  const [batchBusy, setBatchBusy] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [followerIds, setFollowerIds] = useState<string[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [chats, setChats] = useState<GroupChat[]>([]);
  const [dismissedSet, setDismissedSet] = useState<Set<string>>(() =>
    loadDismissedIds(currentUser.uid),
  );

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [busyFollowId, setBusyFollowId] = useState<string | null>(null);
  const [busyChatUserId, setBusyChatUserId] = useState<string | null>(null);
  const [actionTarget, setActionTarget] = useState<PublicProfile | null>(null);
  const [activeChat, setActiveChat] = useState<GroupChat | null>(null);
  const [viewingStories, setViewingStories] = useState<StoryItem[]>([]);
  const [previewPost, setPreviewPost] = useState<PostItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const onFollowingChangedRef = useRef(onFollowingChanged);
  onFollowingChangedRef.current = onFollowingChanged;

  useEffect(() => {
    setDismissedSet(loadDismissedIds(currentUser.uid));
  }, [currentUser.uid]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setLoadError(false);
      try {
        const [memberList, following, followers, postList, storyList, chatList] =
          await Promise.all([
            fetchPublicMembers().catch(() => null),
            fetchFollowingIds(currentUser.uid).catch(() => null),
            fetchFollowerIds(currentUser.uid).catch(() => null),
            fetchPublicPosts('Tümü').catch(() => [] as PostItem[]),
            fetchPublicStories().catch(() => [] as StoryItem[]),
            fetchUserChats(currentUser.uid).catch(() => [] as GroupChat[]),
          ]);
        if (!active) return;
        if (memberList === null && following === null && followers === null) {
          setLoadError(true);
          return;
        }
        const safeMembers = memberList ?? [];
        const safeFollowing = following ?? [];
        const safeFollowers = followers ?? [];
        setMembers(safeMembers.filter((m) => m.uid !== currentUser.uid));
        setFollowingIds(safeFollowing);
        setFollowerIds(safeFollowers);
        setPosts(postList);
        setStories(storyList);
        setChats(chatList);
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

  const followingSet = useMemo(() => new Set(followingIds), [followingIds]);
  const followerSet = useMemo(() => new Set(followerIds), [followerIds]);

  const storiesByAuthor = useMemo(() => {
    const map = new Map<string, StoryItem[]>();
    for (const story of stories) {
      const list = map.get(story.authorId) ?? [];
      list.push(story);
      map.set(story.authorId, list);
    }
    return map;
  }, [stories]);

  const recentPostCountByAuthor = useMemo(() => {
    const map = new Map<string, number>();
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    for (const post of posts) {
      const createdMs = post.createdAt?.toMillis?.() ?? 0;
      if (createdMs === 0 || createdMs >= sevenDaysAgo) {
        map.set(post.authorId, (map.get(post.authorId) ?? 0) + 1);
      }
    }
    return map;
  }, [posts]);

  const contentTilesByAuthor = useMemo(() => {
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

  const followingMembers = useMemo(
    () => members.filter((m) => followingSet.has(m.uid)),
    [members, followingSet],
  );

  const followerMembers = useMemo(
    () => members.filter((m) => followerSet.has(m.uid)),
    [members, followerSet],
  );

  const friendMembers = useMemo(
    () => members.filter((m) => followingSet.has(m.uid) && followerSet.has(m.uid)),
    [members, followingSet, followerSet],
  );

  const suggestedMembers = useMemo(() => {
    return members
      .filter((m) => !followingSet.has(m.uid) && !dismissedSet.has(m.uid))
      .sort((a, b) => {
        const aFollowsBack = followerSet.has(a.uid) ? 1 : 0;
        const bFollowsBack = followerSet.has(b.uid) ? 1 : 0;
        if (aFollowsBack !== bFollowsBack) return bFollowsBack - aFollowsBack;
        const aTiles = contentTilesByAuthor.get(a.uid)?.length ?? 0;
        const bTiles = contentTilesByAuthor.get(b.uid)?.length ?? 0;
        if (aTiles !== bTiles) return bTiles - aTiles;
        return b.postsCount - a.postsCount;
      });
  }, [members, followingSet, followerSet, dismissedSet, contentTilesByAuthor]);

  const filteredList = useMemo(() => {
    let base: PublicProfile[] = [];
    if (activeTab === 'following') base = followingMembers;
    else if (activeTab === 'followers') base = followerMembers;
    else if (activeTab === 'friends') base = friendMembers;
    else base = suggestedMembers;

    const q = searchQuery.trim().toLowerCase().replace(/^@+/, '');
    if (q) {
      base = base.filter(
        (m) =>
          m.displayName.toLowerCase().includes(q) ||
          m.username.toLowerCase().includes(q) ||
          m.bio.toLowerCase().includes(q),
      );
    }

    if (activeTab === 'following') {
      const sorted = [...base];
      if (sortOrder === 'alpha') {
        sorted.sort((a, b) => a.displayName.localeCompare(b.displayName, 'tr-TR'));
      } else if (sortOrder === 'newest') {
        sorted.sort(
          (a, b) =>
            (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
        );
      } else if (sortOrder === 'oldest') {
        sorted.sort(
          (a, b) =>
            (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0),
        );
      } else {
        // Default: users with active stories or recent posts float to top
        sorted.sort((a, b) => {
          const aStory = storiesByAuthor.has(a.uid) ? 1 : 0;
          const bStory = storiesByAuthor.has(b.uid) ? 1 : 0;
          if (aStory !== bStory) return bStory - aStory;
          const aRecent = recentPostCountByAuthor.get(a.uid) ?? 0;
          const bRecent = recentPostCountByAuthor.get(b.uid) ?? 0;
          if (aRecent !== bRecent) return bRecent - aRecent;
          return a.displayName.localeCompare(b.displayName, 'tr-TR');
        });
      }
      return sorted;
    }

    return base;
  }, [
    activeTab,
    followingMembers,
    followerMembers,
    friendMembers,
    suggestedMembers,
    searchQuery,
    sortOrder,
    storiesByAuthor,
    recentPostCountByAuthor,
  ]);

  const handleSwitchTab = (tab: ConnectionsTab) => {
    setActiveTab(tab);
    setSortMenuOpen(false);
    if (tab !== 'following') {
      setManageMode(false);
      setSelectedForUnfollow(new Set());
    }
  };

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
      setFollowingIds((prev) => {
        const next = nextState
          ? Array.from(new Set([...prev, target.uid]))
          : prev.filter((id) => id !== target.uid);
        onFollowingChanged?.(next);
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

  const handleBatchUnfollow = async () => {
    if (batchBusy || selectedForUnfollow.size === 0) return;
    setBatchBusy(true);
    const targets = Array.from(selectedForUnfollow);
    const succeeded: string[] = [];
    try {
      for (const uid of targets) {
        try {
          const next = await toggleFollowUser({
            followerId: currentUser.uid,
            followingId: uid,
            currentlyFollowing: true,
          });
          if (!next) succeeded.push(uid);
        } catch {
          // Continue remaining targets
        }
      }
      if (succeeded.length > 0) {
        const removed = new Set(succeeded);
        setFollowingIds((prev) => {
          const next = prev.filter((id) => !removed.has(id));
          onFollowingChanged?.(next);
          return next;
        });
        setToast(`${succeeded.length} kişinin takibi bırakıldı.`);
      } else {
        setToast('Takipten çıkma işlemi başarısız oldu.');
      }
      setSelectedForUnfollow(new Set());
      setManageMode(false);
    } finally {
      setBatchBusy(false);
    }
  };

  const handleOpenMessage = async (target: PublicProfile) => {
    if (busyChatUserId) return;
    setBusyChatUserId(target.uid);
    try {
      const existing = chats.find(
        (c) =>
          c.memberIds.length === 2 &&
          c.memberIds.includes(currentUser.uid) &&
          c.memberIds.includes(target.uid),
      );
      if (existing) {
        setActionTarget(null);
        setActiveChat(existing);
        return;
      }
      const created = await createGroupChat({
        creator: currentUser,
        selectedMembers: [target],
        customName: '',
      });
      setChats((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
      setActionTarget(null);
      setActiveChat(created);
    } catch {
      setToast('Sohbet başlatılamadı. Lütfen tekrar deneyin.');
    } finally {
      setBusyChatUserId(null);
    }
  };

  const handleCopyUsername = async (username: string) => {
    try {
      await navigator.clipboard.writeText(`@${username}`);
      setToast(`@${username} kopyalandı.`);
    } catch {
      setToast(`@${username}`);
    }
    setActionTarget(null);
  };

  const handleDismissSuggestion = (uid: string) => {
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
    setSearchQuery('');
  };

  const toggleSelectForUnfollow = (uid: string) => {
    setSelectedForUnfollow((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const userCityLower = currentUser.location.trim().toLowerCase();

  // If a real DM chat was launched from "Mesaj", show GroupChatView full screen
  if (activeChat) {
    return (
      <div className="fixed inset-0 z-[65] bg-[#F5F5F9] flex flex-col">
        <div className="flex-1 w-full max-w-[680px] mx-auto bg-white sm:my-4 sm:rounded-2xl sm:border sm:border-[#E6E6EE] sm:shadow-xl overflow-hidden flex flex-col">
          <GroupChatView
            chat={activeChat}
            profile={currentUser}
            members={[currentUser, ...members]}
            publicPosts={posts}
            onBack={() => setActiveChat(null)}
            onChatUpdated={(updated) => {
              setActiveChat(updated);
              setChats((prev) =>
                prev.map((c) => (c.id === updated.id ? updated : c)),
              );
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bağlantılar"
      className="fixed inset-0 z-50 bg-white sm:bg-black/45 flex items-center justify-center sm:p-4"
    >
      <div className="relative w-full h-full sm:h-[88vh] sm:max-w-[460px] bg-white sm:rounded-2xl sm:border sm:border-[#E6E6EE] sm:shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar (matching IMG_2942–2945) */}
        <div className="h-14 px-3 flex items-center justify-between shrink-0 bg-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="Geri"
            className="w-10 h-10 flex items-center justify-center rounded-full text-[#12101A] hover:bg-[#F5F5F9] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" strokeWidth={2.2} />
          </button>

          <h1 className="text-[17px] font-bold text-[#12101A] tracking-tight truncate max-w-[240px]">
            {currentUser.username}
          </h1>

          {onOpenFindPeople ? (
            <button
              type="button"
              onClick={onOpenFindPeople}
              aria-label="Kişileri bulun"
              title="Kişileri bulun"
              className="w-10 h-10 flex items-center justify-center rounded-full text-[#12101A] hover:bg-[#F5F5F9] transition-colors cursor-pointer"
            >
              <UserPlus className="w-[21px] h-[21px]" strokeWidth={2} />
            </button>
          ) : (
            <span className="w-10 h-10" aria-hidden="true" />
          )}
        </div>

        {/* 4 Tabs Strip (matching IMG_2942–2945) */}
        <div className="border-b border-[#EFEFF4] shrink-0 overflow-x-auto no-scrollbar">
          <div className="flex items-center min-w-max px-2">
            {(
              [
                {
                  id: 'following',
                  label: `${followingIds.length} Takip Ediliyor`,
                },
                {
                  id: 'followers',
                  label: `Takipçiler ${followerIds.length}`,
                },
                {
                  id: 'friends',
                  label: `Arkadaşlar ${friendMembers.length}`,
                },
                {
                  id: 'suggested',
                  label: 'Önerilen',
                },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSwitchTab(tab.id)}
                  className={`relative h-11 px-3.5 text-[14px] whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? 'font-bold text-[#12101A]'
                      : 'font-semibold text-[#8A889E] hover:text-[#4E4B63]'
                  }`}
                >
                  {tab.label}
                  {isActive && (
                    <span className="absolute left-3 right-3 bottom-0 h-[2px] rounded-full bg-[#12101A]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Search Input */}
        <div className="px-4 pt-3 pb-2.5 shrink-0 bg-white">
          <div className="relative">
            <Search className="w-[17px] h-[17px] text-[#8A889E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Kullanıcı Ara"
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

        {/* Following Sort & Manage Toolbar (matching IMG_2942) */}
        {activeTab === 'following' && (
          <div className="relative px-4 pb-2 flex items-center justify-between shrink-0 bg-white">
            <div className="relative">
              <button
                type="button"
                onClick={() => setSortMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 py-1 text-[13px] font-semibold text-[#12101A] cursor-pointer"
              >
                <span>Sırala: {SORT_LABELS[sortOrder]}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${
                    sortMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {sortMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-10"
                    onClick={() => setSortMenuOpen(false)}
                  />
                  <div className="absolute left-0 top-full mt-1 z-20 w-44 rounded-xl bg-white border border-[#E6E6EE] shadow-xl py-1 overflow-hidden">
                    {(['default', 'newest', 'oldest', 'alpha'] as const).map(
                      (option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() => {
                            setSortOrder(option);
                            setSortMenuOpen(false);
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between text-[13px] font-medium text-[#12101A] hover:bg-[#F5F5F9] cursor-pointer"
                        >
                          <span>{SORT_LABELS[option]}</span>
                          {sortOrder === option && (
                            <Check className="w-4 h-4 text-[#FE2C55]" />
                          )}
                        </button>
                      ),
                    )}
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setManageMode((prev) => !prev);
                setSelectedForUnfollow(new Set());
              }}
              className={`text-[13px] font-semibold cursor-pointer px-2 py-1 rounded-lg transition-colors ${
                manageMode
                  ? 'text-[#FE2C55] bg-[#FFF1F3]'
                  : 'text-[#12101A] hover:bg-[#F5F5F9]'
              }`}
            >
              {manageMode ? 'Bitti' : 'Yönet'}
            </button>
          </div>
        )}

        {/* Suggested Tab Header (matching IMG_2945) */}
        {activeTab === 'suggested' && (
          <div className="px-4 pt-1 pb-2 shrink-0 bg-white">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <h2 className="text-[14px] font-bold text-[#12101A]">
                  Önerilen hesaplar
                </h2>
                <button
                  type="button"
                  onClick={() => setInfoOpen((prev) => !prev)}
                  aria-label="Öneri bilgisi"
                  className="w-5 h-5 flex items-center justify-center text-[#8A889E] hover:text-[#12101A] rounded-full cursor-pointer"
                >
                  <Info className="w-4 h-4" />
                </button>
              </div>
              {dismissedSet.size > 0 && (
                <button
                  type="button"
                  onClick={handleResetDismissed}
                  className="text-xs font-semibold text-[#FE2C55] hover:underline cursor-pointer"
                >
                  Tümünü göster
                </button>
              )}
            </div>
            {infoOpen && (
              <div className="mt-2 p-2.5 rounded-xl bg-[#F5F5F9] border border-[#E6E6EE] text-[12px] text-[#4E4B63] leading-relaxed">
                Takip etmediğiniz aktif topluluk üyeleri ortak etkileşim ve paylaşımlara göre
                burada önerilir.
              </div>
            )}
          </div>
        )}

        {/* List Body */}
        <div
          className={`flex-1 overflow-y-auto ${
            manageMode && selectedForUnfollow.size > 0
              ? 'pb-24'
              : 'pb-[calc(1.5rem+env(safe-area-inset-bottom))]'
          }`}
        >
          {loading ? (
            <div className="px-4 py-16 flex items-center justify-center gap-2 text-xs text-[#8A889E]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Yükleniyor...</span>
            </div>
          ) : loadError ? (
            <div className="px-6 py-16 text-center">
              <p className="text-[15px] font-bold text-[#12101A]">
                Veriler yüklenemedi
              </p>
              <p className="text-[13px] text-[#7B7891] mt-1.5">
                Bağlantınızı kontrol edip tekrar deneyin.
              </p>
              <button
                type="button"
                onClick={() => setRetryTick((t) => t + 1)}
                className="mt-4 h-9 px-5 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-xs font-semibold cursor-pointer"
              >
                Tekrar dene
              </button>
            </div>
          ) : filteredList.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <p className="text-[15px] font-bold text-[#12101A]">
                {searchQuery
                  ? 'Sonuç bulunamadı'
                  : activeTab === 'following'
                    ? 'Henüz kimseyi takip etmiyorsunuz'
                    : activeTab === 'followers'
                      ? 'Henüz takipçiniz yok'
                      : activeTab === 'friends'
                        ? 'Henüz karşılıklı arkadaşınız yok'
                        : 'Gösterilecek yeni öneri yok'}
              </p>
              <p className="text-[13px] text-[#7B7891] mt-1.5 max-w-[260px] mx-auto">
                {searchQuery
                  ? 'Farklı bir ad veya kullanıcı adı deneyin.'
                  : activeTab === 'friends'
                    ? 'Birbirinizi takip ettiğiniz üyeler burada arkadaşlarınız olarak listelenir.'
                    : 'Topluluktan yeni kişiler keşfederek bağlantılarınızı büyütebilirsiniz.'}
              </p>
              {activeTab === 'suggested' && dismissedSet.size > 0 ? (
                <button
                  type="button"
                  onClick={handleResetDismissed}
                  className="mt-4 h-9 px-4 rounded-full bg-[#F1F1F3] hover:bg-[#E5E5EA] text-xs font-semibold text-[#12101A] cursor-pointer"
                >
                  Gizlenenleri geri getir
                </button>
              ) : (
                activeTab !== 'suggested' && (
                  <button
                    type="button"
                    onClick={() => handleSwitchTab('suggested')}
                    className="mt-4 h-9 px-5 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-xs font-semibold cursor-pointer"
                  >
                    Önerilenleri keşfet
                  </button>
                )
              )}
            </div>
          ) : activeTab === 'suggested' ? (
            /* Önerilen Tab Layout (matching IMG_2945) */
            <div className="divide-y divide-[#F4F4F8]">
              {filteredList.map((member) => {
                const isBusy = busyFollowId === member.uid;
                const followsBack = followerSet.has(member.uid);
                const memberStories = storiesByAuthor.get(member.uid) ?? [];
                const tiles = contentTilesByAuthor.get(member.uid) ?? [];
                const sameCity =
                  Boolean(userCityLower) &&
                  member.location.trim().toLowerCase().includes(userCityLower);

                return (
                  <div key={member.uid} className="px-4 py-3.5">
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (memberStories.length > 0) setViewingStories(memberStories);
                        }}
                        className={`shrink-0 rounded-full ${
                          memberStories.length > 0
                            ? 'p-[2.5px] bg-gradient-to-tr from-[#22C1F1] via-[#3B82F6] to-[#FE2C55] cursor-pointer'
                            : 'cursor-default'
                        }`}
                      >
                        <div className="rounded-full bg-white p-[1.5px]">
                          <Avatar
                            name={member.displayName}
                            src={member.photoURL}
                            size="story"
                          />
                        </div>
                      </button>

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
                              ? `Yakınınızda · ${member.location}`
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
                          className="h-8 min-w-[92px] px-3.5 rounded-md bg-[#FE2C55] hover:bg-[#E0244A] text-white text-[13px] font-semibold flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : followsBack ? (
                            'Geri takip et'
                          ) : (
                            'Takip Et'
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDismissSuggestion(member.uid)}
                          aria-label={`${member.displayName} önerisini gizle`}
                          className="w-7 h-8 flex items-center justify-center text-[#8A889E] hover:text-[#12101A] rounded-full cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {tiles.length > 0 && (
                      <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                        {tiles.map((tile) =>
                          tile.kind === 'story' ? (
                            <button
                              key={tile.id}
                              type="button"
                              onClick={() => setViewingStories(memberStories)}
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
          ) : (
            /* Following / Followers / Friends Row List (matching IMG_2942–2944) */
            <div className="px-4 divide-y divide-transparent space-y-1">
              {filteredList.map((member) => {
                const isFollowing = followingSet.has(member.uid);
                const isFollower = followerSet.has(member.uid);
                const isMutual = isFollowing && isFollower;
                const isBusy = busyFollowId === member.uid;
                const isChatBusy = busyChatUserId === member.uid;
                const isSelected = selectedForUnfollow.has(member.uid);
                const memberStories = storiesByAuthor.get(member.uid) ?? [];
                const recentCount = recentPostCountByAuthor.get(member.uid) ?? 0;

                return (
                  <div
                    key={member.uid}
                    onClick={() => {
                      if (manageMode && activeTab === 'following') {
                        toggleSelectForUnfollow(member.uid);
                      }
                    }}
                    className={`py-2.5 flex items-center gap-3 rounded-xl transition-colors ${
                      manageMode && activeTab === 'following'
                        ? 'cursor-pointer px-1.5 hover:bg-[#FAFAFC]'
                        : ''
                    }`}
                  >
                    {/* Batch Select Checkbox */}
                    {manageMode && activeTab === 'following' && (
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-[#FE2C55] text-white'
                            : 'border-[1.8px] border-[#D0D0DB] bg-white'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" strokeWidth={3} />}
                      </span>
                    )}

                    {/* Avatar with optional active story ring */}
                    <button
                      type="button"
                      onClick={(e) => {
                        if (manageMode && activeTab === 'following') return;
                        if (memberStories.length > 0) {
                          e.stopPropagation();
                          setViewingStories(memberStories);
                        }
                      }}
                      className={`shrink-0 rounded-full ${
                        memberStories.length > 0
                          ? 'p-[2.5px] bg-gradient-to-tr from-[#22C1F1] via-[#3B82F6] to-[#10B981] cursor-pointer'
                          : 'cursor-default'
                      }`}
                    >
                      <div className="rounded-full bg-white p-[1.5px]">
                        <Avatar
                          name={member.displayName}
                          src={member.photoURL}
                          size="md"
                        />
                      </div>
                    </button>

                    {/* Identity & Status Subtitle */}
                    <div className="flex-1 min-w-0">
                      <p className="text-[15px] font-bold text-[#12101A] truncate leading-tight">
                        {member.displayName}
                      </p>

                      {activeTab === 'following' && recentCount > 0 ? (
                        <span className="mt-1 inline-block px-1.5 py-0.5 rounded bg-[#F1F1F4] text-[11px] font-medium text-[#5A576C]">
                          {recentCount > 10 ? '10+' : recentCount} yeni gönderi
                        </span>
                      ) : (
                        <p className="mt-0.5 text-[13px] text-[#7B7891] truncate leading-tight">
                          @{member.username}
                        </p>
                      )}
                    </div>

                    {/* Right Primary Action Button */}
                    {!(manageMode && activeTab === 'following') && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {activeTab === 'friends' ? (
                          <button
                            type="button"
                            disabled={isChatBusy}
                            onClick={() => void handleOpenMessage(member)}
                            className="h-8 min-w-[88px] px-4 rounded-lg bg-[#F1F1F3] hover:bg-[#E5E5EA] text-[#12101A] text-[13px] font-semibold flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60"
                          >
                            {isChatBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              'Mesaj'
                            )}
                          </button>
                        ) : activeTab === 'followers' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleFollow(member)}
                            className={`h-8 min-w-[100px] px-3.5 rounded-lg text-[13px] font-semibold flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 ${
                              isMutual
                                ? 'bg-[#F1F1F3] hover:bg-[#E5E5EA] text-[#12101A]'
                                : 'bg-[#FE2C55] hover:bg-[#E0244A] text-white'
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isMutual ? (
                              'Arkadaşlar'
                            ) : (
                              'Geri takip et'
                            )}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleFollow(member)}
                            className={`h-8 min-w-[104px] px-3.5 rounded-lg text-[13px] font-semibold flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 ${
                              isMutual
                                ? 'bg-[#F1F1F3] hover:bg-[#E5E5EA] text-[#12101A]'
                                : 'bg-[#F1F1F3] hover:bg-[#E5E5EA] text-[#12101A]'
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isMutual ? (
                              'Arkadaşlar'
                            ) : (
                              'Takip ediliyor'
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setActionTarget(member)}
                          aria-label={`${member.displayName} seçenekleri`}
                          className="w-8 h-8 flex items-center justify-center rounded-full text-[#7B7891] hover:text-[#12101A] hover:bg-[#F5F5F9] cursor-pointer"
                        >
                          <MoreHorizontal className="w-[18px] h-[18px]" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky Batch Unfollow Bar */}
        {manageMode && activeTab === 'following' && (
          <div className="px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] bg-white border-t border-[#EFEFF4] flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setManageMode(false);
                setSelectedForUnfollow(new Set());
              }}
              disabled={batchBusy}
              className="h-10 px-4 rounded-xl bg-[#F1F1F3] text-[#12101A] text-sm font-semibold cursor-pointer"
            >
              İptal
            </button>
            <button
              type="button"
              disabled={batchBusy || selectedForUnfollow.size === 0}
              onClick={() => void handleBatchUnfollow()}
              className="flex-1 h-10 rounded-xl bg-[#FE2C55] hover:bg-[#E0244A] disabled:opacity-45 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              {batchBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                Takipten çık
                {selectedForUnfollow.size > 0
                  ? ` (${selectedForUnfollow.size})`
                  : ''}
              </span>
            </button>
          </div>
        )}

        {/* Toast Banner */}
        {toast && (
          <div
            role="status"
            className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[80] px-4 py-2 rounded-full bg-[#12101A] text-white text-xs font-semibold shadow-lg whitespace-nowrap"
          >
            {toast}
          </div>
        )}
      </div>

      {/* ••• Action Sheet */}
      {actionTarget && (
        <div
          className="fixed inset-0 z-[70] bg-black/45 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setActionTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[380px] bg-white rounded-t-2xl sm:rounded-2xl px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl space-y-1"
          >
            <div className="w-10 h-1 rounded-full bg-[#D9D9E3] mx-auto mb-3 sm:hidden" />
            <div className="px-2 pb-2.5 mb-1 border-b border-[#F2F2F6] flex items-center gap-3">
              <Avatar
                name={actionTarget.displayName}
                src={actionTarget.photoURL}
                size="sm"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#12101A] truncate">
                  {actionTarget.displayName}
                </p>
                <p className="text-xs text-[#7B7891] truncate">
                  @{actionTarget.username}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={busyChatUserId === actionTarget.uid}
              onClick={() => void handleOpenMessage(actionTarget)}
              className="w-full py-3 px-2.5 flex items-center gap-3 text-sm font-medium text-[#12101A] hover:bg-[#F5F5F9] rounded-xl cursor-pointer disabled:opacity-60"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Mesaj gönder</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyUsername(actionTarget.username)}
              className="w-full py-3 px-2.5 flex items-center gap-3 text-sm font-medium text-[#12101A] hover:bg-[#F5F5F9] rounded-xl cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              <span>Kullanıcı adını kopyala</span>
            </button>

            <button
              type="button"
              disabled={busyFollowId === actionTarget.uid}
              onClick={() => {
                const target = actionTarget;
                setActionTarget(null);
                void handleToggleFollow(target);
              }}
              className={`w-full py-3 px-2.5 flex items-center gap-3 text-sm font-semibold rounded-xl cursor-pointer disabled:opacity-60 ${
                followingSet.has(actionTarget.uid)
                  ? 'text-red-600 hover:bg-red-50'
                  : 'text-[#FE2C55] hover:bg-[#FFF1F3]'
              }`}
            >
              {followingSet.has(actionTarget.uid) ? (
                <>
                  <UserMinus className="w-4 h-4" />
                  <span>Takibi bırak</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>
                    {followerSet.has(actionTarget.uid)
                      ? 'Geri takip et'
                      : 'Takip Et'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Post Preview Sheet */}
      {previewPost && (
        <div
          className="fixed inset-0 z-[70] bg-black/50 flex items-end sm:items-center justify-center sm:p-4"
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
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3" /> Orbit Sohbet
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Story Viewer Modal */}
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
            setStories((prev) =>
              prev.map((s) => (s.id === updated.id ? updated : s)),
            );
            setViewingStories((prev) =>
              prev.map((s) => (s.id === updated.id ? updated : s)),
            );
          }}
        />
      )}
    </div>
  );
}
