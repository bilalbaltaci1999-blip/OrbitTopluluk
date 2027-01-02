import { useEffect, useMemo, useRef, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Search,
  UserMinus,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import type { FollowRelation, GroupChat, PostCategory, PostItem, PublicProfile } from '../types';
import { mapFirestoreError } from '../lib/firestoreErrors';
import {
  fetchFollowerRelations,
  fetchFollowingRelations,
  fetchPublicMembers,
  fetchPublicPosts,
  followMember,
  getOrCreateDirectChat,
  recordProfileView,
  removeFollower,
  unfollowMember,
} from '../services/socialService';
import { Avatar } from './Avatar';
import { GroupChatView } from './GroupChatView';
import { UserProfileView } from './UserProfileView';

export type ConnectionsTab = 'following' | 'followers' | 'friends' | 'suggested';
type SortOption = 'default' | 'newest' | 'name';

interface ConnectionsViewProps {
  profile: PublicProfile;
  initialTab: ConnectionsTab;
  members: PublicProfile[];
  initialFollowing: FollowRelation[];
  initialFollowers: FollowRelation[];
  activeStoryAuthorIds?: Set<string>;
  onClose: () => void;
  onOpenFindPeople?: () => void;
  onRelationsChanged: (nextFollowing: FollowRelation[], nextFollowers: FollowRelation[]) => void;
}

const SORT_LABELS: Record<SortOption, string> = {
  default: 'Varsayılana göre sırala',
  newest: 'En yeni',
  name: 'Ada göre (A-Z)',
};

export function ConnectionsView({
  profile,
  initialTab,
  members: initialMembers,
  initialFollowing,
  initialFollowers,
  activeStoryAuthorIds,
  onClose,
  onOpenFindPeople,
  onRelationsChanged,
}: ConnectionsViewProps) {
  const [activeTab, setActiveTab] = useState<ConnectionsTab>(initialTab);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);

  const [manageMode, setManageMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkWorking, setBulkWorking] = useState(false);

  const [members, setMembers] = useState<PublicProfile[]>(initialMembers);
  const [following, setFollowing] = useState<FollowRelation[]>(initialFollowing);
  const [followers, setFollowers] = useState<FollowRelation[]>(initialFollowers);
  const [publicPosts, setPublicPosts] = useState<PostItem[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [activeChat, setActiveChat] = useState<GroupChat | null>(null);
  const [openingChatUid, setOpeningChatUid] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [menuMember, setMenuMember] = useState<PublicProfile | null>(null);
  const [previewMember, setPreviewMember] = useState<PublicProfile | null>(null);

  const onRelationsChangedRef = useRef(onRelationsChanged);
  onRelationsChangedRef.current = onRelationsChanged;

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!previewMember || previewMember.uid === profile.uid) return;
    void recordProfileView(profile, previewMember.uid);
  }, [previewMember, profile]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (activeChat || previewMember) return;
      if (menuMember) {
        setMenuMember(null);
        return;
      }
      if (sortMenuOpen) {
        setSortMenuOpen(false);
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeChat, previewMember, menuMember, sortMenuOpen, onClose]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [memberList, followingList, followerList, postList] = await Promise.all([
          fetchPublicMembers(),
          fetchFollowingRelations(profile.uid),
          fetchFollowerRelations(profile.uid),
          fetchPublicPosts('Tümü').catch(() => [] as PostItem[]),
        ]);
        if (!active) return;
        const others = memberList.filter((m) => m.uid !== profile.uid);
        setMembers(others);
        setFollowing(followingList);
        setFollowers(followerList);
        setPublicPosts(postList);
        onRelationsChangedRef.current(followingList, followerList);
      } catch (err) {
        if (!active) return;
        setError(
          mapFirestoreError(
            err,
            'Takip listesi yüklenemedi. Lütfen tekrar deneyin.',
          ),
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [profile.uid]);

  const membersById = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    for (const m of members) map.set(m.uid, m);
    return map;
  }, [members]);

  const followingIds = useMemo(
    () => new Set(following.map((r) => r.followingId)),
    [following],
  );
  const followerIds = useMemo(
    () => new Set(followers.map((r) => r.followerId)),
    [followers],
  );

  const followingTimeMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of following) map.set(r.followingId, r.createdAt?.toMillis?.() ?? 0);
    return map;
  }, [following]);

  const followingProfiles = useMemo(
    () =>
      following
        .map((r) => membersById.get(r.followingId))
        .filter((m): m is PublicProfile => Boolean(m)),
    [following, membersById],
  );

  const followerProfiles = useMemo(
    () =>
      followers
        .map((r) => membersById.get(r.followerId))
        .filter((m): m is PublicProfile => Boolean(m)),
    [followers, membersById],
  );

  const friendProfiles = useMemo(
    () => followingProfiles.filter((m) => followerIds.has(m.uid)),
    [followingProfiles, followerIds],
  );

  const suggestedProfiles = useMemo(
    () => members.filter((m) => !followingIds.has(m.uid) && !dismissedIds.has(m.uid)),
    [members, followingIds, dismissedIds],
  );

  const postsByAuthor = useMemo(() => {
    const map = new Map<string, PostItem[]>();
    for (const post of publicPosts) {
      const existing = map.get(post.authorId) ?? [];
      if (existing.length < 4) existing.push(post);
      map.set(post.authorId, existing);
    }
    return map;
  }, [publicPosts]);

  const visibleList = useMemo(() => {
    let base: PublicProfile[];
    if (activeTab === 'following') base = followingProfiles;
    else if (activeTab === 'followers') base = followerProfiles;
    else if (activeTab === 'friends') base = friendProfiles;
    else base = suggestedProfiles;

    const q = search.trim().toLocaleLowerCase('tr-TR');
    const filtered = q
      ? base.filter(
          (m) =>
            m.displayName.toLocaleLowerCase('tr-TR').includes(q) ||
            m.username.toLocaleLowerCase('tr-TR').includes(q),
        )
      : base;

    if (activeTab !== 'following') return filtered;

    const copy = [...filtered];
    if (sortBy === 'newest') {
      copy.sort(
        (a, b) => (followingTimeMap.get(b.uid) ?? 0) - (followingTimeMap.get(a.uid) ?? 0),
      );
    } else if (sortBy === 'name') {
      copy.sort((a, b) =>
        a.displayName.localeCompare(b.displayName, 'tr-TR', { sensitivity: 'base' }),
      );
    }
    return copy;
  }, [
    activeTab,
    followingProfiles,
    followerProfiles,
    friendProfiles,
    suggestedProfiles,
    search,
    sortBy,
    followingTimeMap,
  ]);

  const handleFollow = async (target: PublicProfile) => {
    if (busyUid) return;
    setError(null);
    setBusyUid(target.uid);
    try {
      await followMember(profile.uid, target.uid);
      const nextFollowing: FollowRelation[] = [
        {
          id: `${profile.uid}_${target.uid}`,
          followerId: profile.uid,
          followingId: target.uid,
          createdAt: Timestamp.now(),
        },
        ...following.filter((r) => r.followingId !== target.uid),
      ];
      setFollowing(nextFollowing);
      onRelationsChanged(nextFollowing, followers);
      setToast(`${target.displayName} takip ediliyor.`);
    } catch (err) {
      setError(mapFirestoreError(err, 'Takip işlemi tamamlanamadı.'));
    } finally {
      setBusyUid(null);
    }
  };

  const handleUnfollow = async (target: PublicProfile) => {
    if (busyUid) return;
    setError(null);
    setBusyUid(target.uid);
    try {
      await unfollowMember(profile.uid, target.uid);
      const nextFollowing = following.filter((r) => r.followingId !== target.uid);
      setFollowing(nextFollowing);
      onRelationsChanged(nextFollowing, followers);
      setToast(`${target.displayName} takipten çıkarıldı.`);
    } catch (err) {
      setError(mapFirestoreError(err, 'Takipten çıkma işlemi tamamlanamadı.'));
    } finally {
      setBusyUid(null);
    }
  };

  const handleRemoveFollower = async (target: PublicProfile) => {
    if (busyUid) return;
    setError(null);
    setBusyUid(target.uid);
    try {
      await removeFollower(profile.uid, target.uid);
      const nextFollowers = followers.filter((r) => r.followerId !== target.uid);
      setFollowers(nextFollowers);
      onRelationsChanged(following, nextFollowers);
      setToast(`${target.displayName} takipçilerden kaldırıldı.`);
    } catch (err) {
      setError(mapFirestoreError(err, 'Takipçi kaldırılamadı.'));
    } finally {
      setBusyUid(null);
    }
  };

  const handleOpenDirectChat = async (target: PublicProfile) => {
    if (openingChatUid) return;
    setError(null);
    setOpeningChatUid(target.uid);
    try {
      const chat = await getOrCreateDirectChat(profile, target);
      setActiveChat(chat);
    } catch (err) {
      setError(mapFirestoreError(err, 'Sohbet başlatılamadı. Lütfen tekrar deneyin.'));
    } finally {
      setOpeningChatUid(null);
    }
  };

  const getCategoryTileGradient = (category: PostCategory): string => {
    switch (category) {
      case 'Tasarım':
        return 'from-[#312E81] via-[#6D28D9] to-[#BE185D]';
      case 'Teknoloji':
        return 'from-[#0F172A] via-[#1E3A8A] to-[#0891B2]';
      case 'Fotoğraf':
        return 'from-[#27272A] via-[#52525B] to-[#D97706]';
      case 'Günlük':
        return 'from-[#064E3B] via-[#0F766E] to-[#1D4ED8]';
      default:
        return 'from-[#1E1B4B] via-[#34237A] to-[#C2410C]';
    }
  };

  const toggleSelect = (uid: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const handleBulkUnfollow = async () => {
    if (selectedIds.size === 0 || bulkWorking) return;
    setError(null);
    setBulkWorking(true);
    try {
      const ids = Array.from(selectedIds);
      await Promise.all(ids.map((uid) => unfollowMember(profile.uid, uid)));
      const nextFollowing = following.filter((r) => !selectedIds.has(r.followingId));
      setFollowing(nextFollowing);
      onRelationsChanged(nextFollowing, followers);
      setToast(`${ids.length} kişi takipten çıkarıldı.`);
      setSelectedIds(new Set());
      setManageMode(false);
    } catch (err) {
      setError(mapFirestoreError(err, 'Toplu işlem tamamlanamadı.'));
    } finally {
      setBulkWorking(false);
    }
  };

  const switchTab = (tab: ConnectionsTab) => {
    setActiveTab(tab);
    setSortMenuOpen(false);
    if (tab !== 'following') {
      setManageMode(false);
      setSelectedIds(new Set());
    }
  };

  const tabs: Array<{ id: ConnectionsTab; label: string; count?: number }> = [
    { id: 'following', label: 'Takipte', count: followingProfiles.length },
    { id: 'followers', label: 'Takipçiler', count: followerProfiles.length },
    { id: 'friends', label: 'Arkadaşlar', count: friendProfiles.length },
    { id: 'suggested', label: 'Önerilen' },
  ];

  const renderActionButton = (member: PublicProfile) => {
    const isFollowing = followingIds.has(member.uid);
    const isFollower = followerIds.has(member.uid);
    const isBusy = busyUid === member.uid;

    if (activeTab === 'following') {
      return (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleUnfollow(member)}
          className="h-9 min-w-[108px] px-4 rounded-lg bg-[#F1F1F4] hover:bg-[#E6E6EC] text-[13.5px] font-semibold text-[#12101A] transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center"
        >
          {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Takip ediliyor'}
        </button>
      );
    }

    if (activeTab === 'followers') {
      if (isFollowing) {
        return (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleUnfollow(member)}
            className="h-9 min-w-[96px] px-4 rounded-lg bg-[#F1F1F4] hover:bg-[#E6E6EC] text-[13.5px] font-semibold text-[#12101A] transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center"
          >
            {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Arkadaşlar'}
          </button>
        );
      }
      return (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleFollow(member)}
          className="h-9 min-w-[96px] px-4 rounded-lg bg-[#FE2C55] hover:bg-[#E4254B] text-[13.5px] font-semibold text-white transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center"
        >
          {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Geri takip et'}
        </button>
      );
    }

    if (activeTab === 'friends') {
      const isChatLoading = openingChatUid === member.uid;
      return (
        <button
          type="button"
          disabled={isChatLoading}
          onClick={() => void handleOpenDirectChat(member)}
          className="h-9 min-w-[84px] px-4 rounded-lg bg-[#F1F1F4] hover:bg-[#E6E6EC] text-[13.5px] font-semibold text-[#12101A] transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center"
        >
          {isChatLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Mesaj'}
        </button>
      );
    }

    // suggested tab
    if (isFollowing) {
      return (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleUnfollow(member)}
          className="h-9 min-w-[100px] px-4 rounded-lg bg-[#F1F1F4] hover:bg-[#E6E6EC] text-[13.5px] font-semibold text-[#12101A] transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center"
        >
          {isBusy ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : isFollower ? (
            'Arkadaşlar'
          ) : (
            'Takip ediliyor'
          )}
        </button>
      );
    }
    return (
      <button
        type="button"
        disabled={isBusy}
        onClick={() => void handleFollow(member)}
        className="h-9 min-w-[100px] px-4 rounded-lg bg-[#FE2C55] hover:bg-[#E4254B] text-[13.5px] font-semibold text-white transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center"
      >
        {isBusy ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : isFollower ? (
          'Geri takip et'
        ) : (
          'Takip et'
        )}
      </button>
    );
  };

  const emptyMessage = search.trim()
    ? 'Aramanızla eşleşen kullanıcı bulunamadı.'
    : activeTab === 'following'
      ? 'Henüz kimseyi takip etmiyorsunuz.'
      : activeTab === 'followers'
        ? 'Henüz takipçiniz yok.'
        : activeTab === 'friends'
          ? 'Karşılıklı takipleştiğiniz arkadaşlar burada görünür.'
          : 'Şu an önerilecek yeni üye bulunmuyor.';

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-white flex flex-col"
    >
      {toast && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-[#12101A] text-white text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}

      {/* Top Header Bar */}
      <header className="shrink-0 bg-white border-b border-[#EFEFF5]">
        <div className="max-w-[960px] mx-auto h-14 px-3 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            aria-label="Geri"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#12101A] hover:bg-[#F5F5F9] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-6 h-6" strokeWidth={2} />
          </button>

          <h1 className="text-[17px] font-bold text-[#12101A] tracking-tight truncate px-2">
            {profile.username}
          </h1>

          <button
            type="button"
            onClick={() => (onOpenFindPeople ? onOpenFindPeople() : switchTab('suggested'))}
            aria-label="Kişileri bulun"
            title="Kişileri bulun"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#12101A] hover:bg-[#F5F5F9] transition-colors cursor-pointer"
          >
            <UserPlus className="w-[22px] h-[22px]" strokeWidth={1.9} />
          </button>
        </div>

        {/* 4-Tab Underline Bar */}
        <div className="max-w-[960px] mx-auto grid grid-cols-4 px-1">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTab(tab.id)}
                className={`relative h-11 px-1 flex items-center justify-center gap-1 text-[13.5px] sm:text-[14.5px] whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? 'font-bold text-[#12101A]'
                    : 'font-medium text-[#7B7891] hover:text-[#12101A]'
                }`}
              >
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span className="tabular-nums">{tab.count}</span>
                )}
                {isActive && (
                  <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-[#12101A] dark:bg-white rounded-full" />
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[960px] mx-auto px-3 sm:px-4 pt-3 pb-24">
          {/* Search Bar */}
          <div className="relative">
            <Search
              className="w-[18px] h-[18px] text-[#7B7891] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={2}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ara"
              className="w-full h-10 pl-10 pr-9 rounded-xl bg-[#F4F4F6] text-[14.5px] text-[#12101A] placeholder:text-[#7B7891] outline-none focus:bg-[#EFEFF3] transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Aramayı temizle"
                className="w-6 h-6 rounded-full bg-[#D8D8E2] text-white flex items-center justify-center absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" strokeWidth={2.5} />
              </button>
            )}
          </div>

          {/* Sort & Manage Row (Takipte tab) */}
          {activeTab === 'following' && (
            <div className="mt-3 mb-1 flex items-center justify-between gap-2 relative">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSortMenuOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 py-1 text-[13.5px] font-semibold text-[#12101A] hover:opacity-75 cursor-pointer"
                >
                  <span>{SORT_LABELS[sortBy]}</span>
                  <ChevronDown className="w-4 h-4" strokeWidth={2.2} />
                </button>

                {sortMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setSortMenuOpen(false)}
                    />
                    <div className="absolute left-0 top-full mt-1 z-20 min-w-[200px] bg-white border border-[#E6E6EE] rounded-xl shadow-lg py-1 overflow-hidden">
                      {(Object.keys(SORT_LABELS) as SortOption[]).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setSortBy(opt);
                            setSortMenuOpen(false);
                          }}
                          className={`w-full px-3.5 py-2.5 text-left text-[13.5px] flex items-center justify-between hover:bg-[#F5F5F9] cursor-pointer ${
                            sortBy === opt
                              ? 'font-semibold text-[#12101A]'
                              : 'text-[#5A576C]'
                          }`}
                        >
                          <span>{SORT_LABELS[opt]}</span>
                          {sortBy === opt && <Check className="w-4 h-4 text-[#FE2C55]" />}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {followingProfiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setManageMode((prev) => !prev);
                    setSelectedIds(new Set());
                  }}
                  className="py-1 text-[13.5px] font-semibold text-[#12101A] hover:opacity-75 cursor-pointer"
                >
                  {manageMode ? 'Bitti' : 'Yönet'}
                </button>
              )}
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="mt-3 flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200/80 text-red-800 text-[13px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {/* List Content */}
          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#7B7891]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Yükleniyor...</span>
            </div>
          ) : visibleList.length === 0 ? (
            <div className="py-16 px-4 text-center space-y-3">
              <p className="text-[14px] text-[#7B7891]">{emptyMessage}</p>
              {activeTab !== 'suggested' && !search.trim() && suggestedProfiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => switchTab('suggested')}
                  className="h-9 px-5 rounded-lg bg-[#FE2C55] hover:bg-[#E4254B] text-white text-[13px] font-semibold cursor-pointer"
                >
                  Önerilenleri gör
                </button>
              )}
            </div>
          ) : activeTab === 'suggested' ? (
            <div className="mt-3 space-y-5">
              {visibleList.map((member) => {
                const hasStory = activeStoryAuthorIds?.has(member.uid) ?? false;
                const authorPosts = postsByAuthor.get(member.uid) ?? [];
                const subtitle = member.bio || `@${member.username}`;
                const nowMs = Date.now();
                return (
                  <div key={member.uid} className="space-y-2.5">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setPreviewMember(member)}
                        className={`shrink-0 rounded-full cursor-pointer ${
                          hasStory
                            ? 'p-[2px] bg-gradient-to-tr from-[#FE2C55] via-[#E1306C] to-[#25F4EE]'
                            : ''
                        }`}
                      >
                        <div className={hasStory ? 'p-[2px] bg-white rounded-full' : ''}>
                          <Avatar name={member.displayName} src={member.photoURL} size="md" />
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPreviewMember(member)}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <p className="text-[15px] font-bold text-[#12101A] truncate leading-snug">
                          {member.displayName}
                        </p>
                        <p className="text-[12.5px] text-[#5A576C] truncate leading-snug">
                          {subtitle}
                        </p>
                        <p className="text-[12px] text-[#8A889E] truncate leading-snug">
                          {followerIds.has(member.uid)
                            ? 'Seni takip ediyor'
                            : 'Tanıyor olabileceğiniz kişiler'}
                        </p>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {renderActionButton(member)}
                        <button
                          type="button"
                          onClick={() =>
                            setDismissedIds((prev) => {
                              const next = new Set(prev);
                              next.add(member.uid);
                              return next;
                            })
                          }
                          aria-label={`${member.displayName} önerisini gizle`}
                          className="w-7 h-9 flex items-center justify-center text-[#8A889E] hover:text-[#12101A] cursor-pointer"
                        >
                          <X className="w-4 h-4" strokeWidth={2.1} />
                        </button>
                      </div>
                    </div>

                    {authorPosts.length > 0 && (
                      <div className="grid grid-cols-4 gap-1">
                        {authorPosts.slice(0, 4).map((post) => {
                          const createdMs = post.createdAt?.toMillis?.() ?? 0;
                          const isRecent = createdMs > 0 && nowMs - createdMs < 72 * 3600 * 1000;
                          return (
                            <button
                              key={post.id}
                              type="button"
                              onClick={() => setPreviewMember(member)}
                              className={`relative aspect-[3/4] rounded-md overflow-hidden bg-gradient-to-br ${getCategoryTileGradient(
                                post.category,
                              )} p-2 text-left flex flex-col justify-between cursor-pointer hover:brightness-105 transition`}
                            >
                              <p className="text-[10px] leading-snug font-medium text-white/95 line-clamp-4 break-words">
                                {post.content}
                              </p>
                              {isRecent && (
                                <span className="inline-block self-start px-1.5 py-0.5 rounded bg-black/55 text-[9.5px] font-semibold text-white">
                                  Yeni
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-2 divide-y divide-transparent">
              {visibleList.map((member) => {
                const hasStory = activeStoryAuthorIds?.has(member.uid) ?? false;
                const isSelected = selectedIds.has(member.uid);

                return (
                  <div
                    key={member.uid}
                    className="py-2.5 flex items-center gap-3"
                  >
                    {manageMode && activeTab === 'following' && (
                      <button
                        type="button"
                        onClick={() => toggleSelect(member.uid)}
                        aria-label={`${member.displayName} seç`}
                        className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#FE2C55] border-[#FE2C55] text-white'
                            : 'border-[#CFCFD9] bg-white'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                      </button>
                    )}

                    {/* Avatar */}
                    <button
                      type="button"
                      onClick={() =>
                        manageMode && activeTab === 'following'
                          ? toggleSelect(member.uid)
                          : setPreviewMember(member)
                      }
                      className={`shrink-0 rounded-full cursor-pointer ${
                        hasStory
                          ? 'p-[2px] bg-gradient-to-tr from-[#FE2C55] via-[#E1306C] to-[#25F4EE]'
                          : ''
                      }`}
                    >
                      <div className={hasStory ? 'p-[2px] bg-white rounded-full' : ''}>
                        <Avatar
                          name={member.displayName}
                          src={member.photoURL}
                          size="md"
                        />
                      </div>
                    </button>

                    {/* Identity */}
                    <button
                      type="button"
                      onClick={() =>
                        manageMode && activeTab === 'following'
                          ? toggleSelect(member.uid)
                          : setPreviewMember(member)
                      }
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <p className="text-[15px] font-semibold text-[#12101A] truncate leading-snug">
                        {member.displayName}
                      </p>
                      {(activeTab === 'following' || activeTab === 'friends') && member.postsCount > 0 ? (
                        <span className="mt-1 inline-flex items-center px-1.5 py-0.5 rounded bg-[#F1F1F4] text-[11.5px] font-medium text-[#6B6880] leading-none tabular-nums">
                          {member.postsCount} gönderi
                        </span>
                      ) : (
                        <p className="text-[13px] text-[#7B7891] truncate leading-snug mt-0.5">
                          @{member.username}
                        </p>
                      )}
                    </button>

                    {/* Actions */}
                    {!(manageMode && activeTab === 'following') && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {renderActionButton(member)}
                        <button
                          type="button"
                          onClick={() => setMenuMember(member)}
                          aria-label="Diğer seçenekler"
                          className="w-8 h-9 rounded-lg flex items-center justify-center text-[#5A576C] hover:bg-[#F4F4F6] cursor-pointer"
                        >
                          <MoreHorizontal className="w-5 h-5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bulk Action Bar in Manage Mode */}
      {manageMode && activeTab === 'following' && selectedIds.size > 0 && (
        <div className="shrink-0 bg-white border-t border-[#EFEFF5] px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="max-w-[960px] mx-auto flex items-center justify-between gap-3">
            <span className="text-[13.5px] font-medium text-[#5A576C] tabular-nums">
              {selectedIds.size} kişi seçildi
            </span>
            <button
              type="button"
              disabled={bulkWorking}
              onClick={() => void handleBulkUnfollow()}
              className="h-10 px-5 rounded-lg bg-[#FE2C55] hover:bg-[#E4254B] text-white text-[13.5px] font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {bulkWorking && <Loader2 className="w-4 h-4 animate-spin" />}
              Takibi bırak
            </button>
          </div>
        </div>
      )}

      {/* Three-Dot Action Sheet (Grouped List) */}
      {menuMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Bağlantı seçenekleri"
          className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setMenuMember(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] mx-auto bg-[#F4F4F7] rounded-t-3xl sm:rounded-3xl px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 shadow-2xl max-h-[85dvh] overflow-y-auto"
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-[#CFCFD9] mx-auto mb-3" />
            <div className="flex items-center justify-between gap-3 px-1 pb-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={menuMember.displayName} src={menuMember.photoURL} size="sm" />
                <div className="min-w-0">
                  <p className="text-[15px] font-bold text-[#12101A] truncate leading-tight">
                    {menuMember.displayName}
                  </p>
                  <p className="text-[12px] text-[#7B7891] font-mono truncate">
                    @{menuMember.username}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMenuMember(null)}
                aria-label="Kapat"
                className="w-8 h-8 rounded-full bg-white hover:bg-[#EBEBF2] flex items-center justify-center text-[#5A576C] cursor-pointer shadow-xs shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-[#E8E8F0] divide-y divide-[#F2F2F6] overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  const target = menuMember;
                  setMenuMember(null);
                  setPreviewMember(target);
                }}
                className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
              >
                <span className="w-9 h-9 rounded-xl bg-[#EFECFB] text-[#34237A] flex items-center justify-center shrink-0">
                  <UserPlus className="w-[17px] h-[17px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-semibold text-[#12101A] leading-snug">
                    Profili görüntüle
                  </p>
                  <p className="text-[12px] text-[#7B7891] truncate">
                    Gönderiler, öne çıkanlar ve ayarlar
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[#B5B3C4] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = menuMember;
                  setMenuMember(null);
                  void getOrCreateDirectChat(profile, target)
                    .then((chat) => setActiveChat(chat))
                    .catch(() => setToast('Sohbet başlatılamadı.'));
                }}
                className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
              >
                <span className="w-9 h-9 rounded-xl bg-[#E8F7F7] text-[#0E9FA5] flex items-center justify-center shrink-0">
                  <MessageSquare className="w-[17px] h-[17px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-semibold text-[#12101A] leading-snug">
                    Mesaj gönder
                  </p>
                  <p className="text-[12px] text-[#7B7891] truncate">
                    Özel sohbeti aç veya başlat
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[#B5B3C4] shrink-0" />
              </button>

              {followingIds.has(menuMember.uid) ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = menuMember;
                    setMenuMember(null);
                    void handleUnfollow(target);
                  }}
                  className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-red-50/70 transition-colors cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                    <UserMinus className="w-[17px] h-[17px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14.5px] font-semibold text-red-600 leading-snug">
                      Takibi bırak
                    </p>
                    <p className="text-[12px] text-red-500/80 truncate">
                      Bu kişiyi takip listenizden çıkarın
                    </p>
                  </div>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const target = menuMember;
                    setMenuMember(null);
                    void handleFollow(target);
                  }}
                  className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-rose-50/70 transition-colors cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#FFF0F3] text-[#FE2C55] flex items-center justify-center shrink-0">
                    <UserPlus className="w-[17px] h-[17px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14.5px] font-semibold text-[#FE2C55] leading-snug">
                      {followerIds.has(menuMember.uid) ? 'Geri takip et' : 'Takip et'}
                    </p>
                    <p className="text-[12px] text-[#7B7891] truncate">
                      Paylaşımlarını ve güncellemelerini gör
                    </p>
                  </div>
                </button>
              )}

              {followerIds.has(menuMember.uid) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = menuMember;
                    setMenuMember(null);
                    void handleRemoveFollower(target);
                  }}
                  className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-red-50/70 transition-colors cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                    <UserX className="w-[17px] h-[17px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14.5px] font-semibold text-red-600 leading-snug">
                      Bu takipçiyi kaldır
                    </p>
                    <p className="text-[12px] text-red-500/80 truncate">
                      Takipçi listenizden çıkarılır
                    </p>
                  </div>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full Public Profile Modal */}
      {previewMember && (
        <UserProfileView
          currentUser={profile}
          targetUser={previewMember}
          members={members}
          initialFollowing={following}
          initialFollowers={followers}
          isFollowingOverride={followingIds.has(previewMember.uid)}
          onFollowStateChanged={(targetUid, nextFol) => {
            const nextFollowing: FollowRelation[] = nextFol
              ? [
                  {
                    id: `${profile.uid}_${targetUid}`,
                    followerId: profile.uid,
                    followingId: targetUid,
                    createdAt: Timestamp.now(),
                  },
                  ...following.filter((r) => r.followingId !== targetUid),
                ]
              : following.filter((r) => r.followingId !== targetUid);
            setFollowing(nextFollowing);
            onRelationsChanged(nextFollowing, followers);
          }}
          onOpenFindPeople={onOpenFindPeople}
          onClose={() => setPreviewMember(null)}
        />
      )}

      {/* Direct Chat View */}
      {activeChat && (
        <div className="fixed inset-0 z-[70] bg-white">
          <GroupChatView
            chat={activeChat}
            profile={profile}
            members={members}
            onBack={() => setActiveChat(null)}
            onChatUpdated={(updated) => setActiveChat(updated)}
          />
        </div>
      )}
    </div>
  );
}
