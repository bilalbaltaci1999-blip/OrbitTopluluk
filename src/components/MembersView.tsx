import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  AlertCircle,
  Clock,
  Heart,
  MessageCircle,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import { mapFirestoreError } from '../lib/firestoreErrors';
import {
  fetchFollowerRelations,
  fetchFollowingRelations,
  fetchPublicMembers,
  fetchPublicPosts,
  followMember,
  getOrCreateDirectChat,
  unfollowMember,
} from '../services/socialService';
import {
  POST_CATEGORIES,
  type FollowRelation,
  type GroupChat,
  type PostCategory,
  type PostItem,
  type PublicProfile,
} from '../types';
import { Avatar } from './Avatar';
import { GroupChatView } from './GroupChatView';
import { UserProfileView } from './UserProfileView';

type MembersTab = 'top' | 'accounts' | 'posts' | 'following' | 'followers';

interface MembersViewProps {
  profile: PublicProfile;
  onChatOpenChange?: (isOpen: boolean) => void;
}

const MAX_RECENT_SEARCHES = 8;

function recentStorageKey(uid: string): string {
  return `orbit_recent_community_searches_${uid}`;
}

function loadRecentSearches(uid: string): string[] {
  try {
    const raw = window.localStorage.getItem(recentStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

function saveRecentSearches(uid: string, list: string[]): void {
  try {
    window.localStorage.setItem(
      recentStorageKey(uid),
      JSON.stringify(list.slice(0, MAX_RECENT_SEARCHES)),
    );
  } catch {
    // Ignore storage quota issues
  }
}

function normalizeQuery(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLocaleLowerCase('tr-TR');
}

function formatCompactCount(value: number): string {
  const safe = Math.max(0, value);
  if (safe >= 1000000) return `${(safe / 1000000).toFixed(1).replace('.', ',')} Mn`;
  if (safe >= 1000) return `${(safe / 1000).toFixed(1).replace('.', ',')} B`;
  return String(safe);
}

export function MembersView({ profile, onChatOpenChange }: MembersViewProps) {
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [following, setFollowing] = useState<FollowRelation[]>([]);
  const [followers, setFollowers] = useState<FollowRelation[]>([]);

  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<MembersTab>('top');
  const [selectedCategory, setSelectedCategory] = useState<PostCategory | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    loadRecentSearches(profile.uid),
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [chatBusyUid, setChatBusyUid] = useState<string | null>(null);
  const [selectedMember, setSelectedMember] = useState<PublicProfile | null>(null);
  const [selectedPost, setSelectedPost] = useState<PostItem | null>(null);
  const [activeChat, setActiveChat] = useState<GroupChat | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [memberList, postList, followingList, followerList] = await Promise.all([
        fetchPublicMembers(),
        fetchPublicPosts('Tümü').catch(() => [] as PostItem[]),
        fetchFollowingRelations(profile.uid).catch(() => [] as FollowRelation[]),
        fetchFollowerRelations(profile.uid).catch(() => [] as FollowRelation[]),
      ]);
      setMembers(memberList);
      setPosts(postList);
      setFollowing(followingList);
      setFollowers(followerList);
    } catch (err) {
      setError(
        mapFirestoreError(
          err,
          'Topluluk yüklenirken bir bağlantı sorunu oluştu. Lütfen tekrar deneyin.',
        ),
      );
    } finally {
      setLoading(false);
    }
  }, [profile.uid]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    onChatOpenChange?.(Boolean(activeChat || selectedMember));
    return () => {
      onChatOpenChange?.(false);
    };
  }, [activeChat, selectedMember, onChatOpenChange]);

  useEffect(() => {
    if (!selectedPost) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedPost(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedPost]);

  const followingIds = useMemo(
    () => new Set(following.map((r) => r.followingId)),
    [following],
  );
  const followerIds = useMemo(
    () => new Set(followers.map((r) => r.followerId)),
    [followers],
  );
  const otherMembers = useMemo(
    () => members.filter((m) => m.uid !== profile.uid),
    [members, profile.uid],
  );
  const membersByUid = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    for (const m of members) map.set(m.uid, m);
    return map;
  }, [members]);

  const normalizedSearch = normalizeQuery(search);
  const hasActiveQuery = normalizedSearch.length > 0 || selectedCategory !== null;

  const commitSearch = useCallback(
    (rawTerm: string) => {
      const cleaned = rawTerm.trim().slice(0, 60);
      if (!cleaned) return;
      setRecentSearches((prev) => {
        const next = [
          cleaned,
          ...prev.filter((item) => item.toLocaleLowerCase('tr-TR') !== cleaned.toLocaleLowerCase('tr-TR')),
        ].slice(0, MAX_RECENT_SEARCHES);
        saveRecentSearches(profile.uid, next);
        return next;
      });
    },
    [profile.uid],
  );

  const removeRecentSearch = (term: string) => {
    setRecentSearches((prev) => {
      const next = prev.filter((item) => item !== term);
      saveRecentSearches(profile.uid, next);
      return next;
    });
  };

  const clearRecentSearches = () => {
    setRecentSearches([]);
    saveRecentSearches(profile.uid, []);
  };

  // Ranked member matching (exact username > prefix > displayName > bio)
  const matchedMembers = useMemo(() => {
    let base = members;
    if (activeTab === 'following') {
      base = otherMembers.filter((m) => followingIds.has(m.uid));
    } else if (activeTab === 'followers') {
      base = otherMembers.filter((m) => followerIds.has(m.uid));
    } else if (!normalizedSearch) {
      // For discovery tabs, prioritize people you don't follow yet & followers who follow you
      base = [...otherMembers].sort((a, b) => {
        const aNotFol = followingIds.has(a.uid) ? 0 : 1;
        const bNotFol = followingIds.has(b.uid) ? 0 : 1;
        if (aNotFol !== bNotFol) return bNotFol - aNotFol;
        const aBack = followerIds.has(a.uid) ? 1 : 0;
        const bBack = followerIds.has(b.uid) ? 1 : 0;
        if (aBack !== bBack) return bBack - aBack;
        return b.postsCount - a.postsCount;
      });
    }

    if (!normalizedSearch) return base;

    const scored: Array<{ member: PublicProfile; score: number }> = [];
    for (const m of base) {
      const uname = m.username.toLocaleLowerCase('tr-TR');
      const dname = m.displayName.toLocaleLowerCase('tr-TR');
      const bio = m.bio.toLocaleLowerCase('tr-TR');
      let score = 0;
      if (uname === normalizedSearch) score = 100;
      else if (uname.startsWith(normalizedSearch)) score = 80;
      else if (dname.startsWith(normalizedSearch)) score = 70;
      else if (uname.includes(normalizedSearch)) score = 55;
      else if (dname.includes(normalizedSearch)) score = 45;
      else if (bio.includes(normalizedSearch)) score = 20;
      if (score > 0) {
        if (followerIds.has(m.uid)) score += 6;
        if (followingIds.has(m.uid)) score += 4;
        score += Math.min(10, m.postsCount);
        scored.push({ member: m, score });
      }
    }
    return scored.sort((a, b) => b.score - a.score).map((item) => item.member);
  }, [members, otherMembers, activeTab, followingIds, followerIds, normalizedSearch]);

  const matchedPosts = useMemo(() => {
    return posts.filter((p) => {
      if (selectedCategory && p.category !== selectedCategory) return false;
      if (!normalizedSearch) return true;
      return (
        p.content.toLocaleLowerCase('tr-TR').includes(normalizedSearch) ||
        p.authorUsername.toLocaleLowerCase('tr-TR').includes(normalizedSearch) ||
        p.authorName.toLocaleLowerCase('tr-TR').includes(normalizedSearch) ||
        p.category.toLocaleLowerCase('tr-TR').includes(normalizedSearch)
      );
    });
  }, [posts, selectedCategory, normalizedSearch]);

  // Topic counts from real fetched posts for clean discovery suggestions
  const topicCounts = useMemo(() => {
    const map = new Map<PostCategory, number>();
    for (const cat of POST_CATEGORIES) map.set(cat, 0);
    for (const p of posts) {
      map.set(p.category, (map.get(p.category) ?? 0) + 1);
    }
    return POST_CATEGORIES.map((category) => ({
      category,
      count: map.get(category) ?? 0,
    })).sort((a, b) => b.count - a.count);
  }, [posts]);

  const handleToggleFollow = async (target: PublicProfile) => {
    if (busyUid || target.uid === profile.uid) return;
    setBusyUid(target.uid);
    setError(null);
    const currentlyFollowing = followingIds.has(target.uid);
    try {
      if (currentlyFollowing) {
        await unfollowMember(profile.uid, target.uid);
        setFollowing((prev) => prev.filter((r) => r.followingId !== target.uid));
      } else {
        await followMember(profile.uid, target.uid);
        setFollowing((prev) => [
          {
            id: `${profile.uid}_${target.uid}`,
            followerId: profile.uid,
            followingId: target.uid,
            createdAt: Timestamp.now(),
          },
          ...prev.filter((r) => r.followingId !== target.uid),
        ]);
      }
    } catch (err) {
      if (!currentlyFollowing) {
        try {
          const fresh = await fetchFollowingRelations(profile.uid);
          setFollowing(fresh);
          if (fresh.some((r) => r.followingId === target.uid)) {
            return;
          }
        } catch {
          // Fall through to error banner
        }
      }
      setError(mapFirestoreError(err, 'Takip işlemi tamamlanamadı.'));
    } finally {
      setBusyUid(null);
    }
  };

  const handleOpenChat = async (target: PublicProfile) => {
    if (chatBusyUid || target.uid === profile.uid) return;
    setChatBusyUid(target.uid);
    setError(null);
    try {
      const chat = await getOrCreateDirectChat(profile, target);
      setActiveChat(chat);
    } catch (err) {
      setError(mapFirestoreError(err, 'Sohbet başlatılamadı.'));
    } finally {
      setChatBusyUid(null);
    }
  };

  const handleResetSearch = () => {
    setSearch('');
    setSelectedCategory(null);
    inputRef.current?.focus();
  };

  if (activeChat) {
    return (
      <GroupChatView
        chat={activeChat}
        profile={profile}
        members={otherMembers}
        onChatUpdated={setActiveChat}
        onBack={() => setActiveChat(null)}
      />
    );
  }

  const tabs: Array<{ id: MembersTab; label: string }> = [
    { id: 'top', label: 'Tümü' },
    { id: 'accounts', label: 'Kullanıcılar' },
    { id: 'posts', label: 'Gönderiler' },
    { id: 'following', label: 'Takipte' },
    { id: 'followers', label: 'Takipçiler' },
  ];

  const renderMemberRow = (member: PublicProfile) => {
    const isSelf = member.uid === profile.uid;
    const isFollowing = followingIds.has(member.uid);
    const isFollower = followerIds.has(member.uid);
    const isBusy = busyUid === member.uid;
    const isChatBusy = chatBusyUid === member.uid;

    return (
      <div
        key={member.uid}
        className="flex items-center gap-3 py-3 px-1 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] rounded-xl transition-colors"
      >
        <button
          type="button"
          onClick={() => !isSelf && setSelectedMember(member)}
          className={`flex items-center gap-3 flex-1 min-w-0 text-left ${isSelf ? 'cursor-default' : 'cursor-pointer'}`}
        >
          <Avatar name={member.displayName} src={member.photoURL} size="md" />
          <div className="min-w-0 flex-1">
            <p className="text-[14.5px] font-semibold text-[#161322] dark:text-[#F4F3F9] truncate leading-tight">
              {member.displayName}
              {isSelf && (
                <span className="ml-1.5 text-[12px] font-normal text-[#7B7891] dark:text-[#9D98B4]">
                  · Sen
                </span>
              )}
            </p>
            <p className="mt-0.5 text-[12.5px] text-[#7B7891] dark:text-[#9D98B4] truncate leading-tight">
              @{member.username}
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums">{formatCompactCount(member.postsCount)} gönderi</span>
              {!isSelf && isFollower && !isFollowing && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="text-[#FE2C55]">Seni takip ediyor</span>
                </>
              )}
            </p>
          </div>
        </button>

        {!isSelf && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleToggleFollow(member)}
              className={`h-8 min-w-[92px] px-3.5 rounded-lg text-[12.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                isFollowing
                  ? 'bg-[#EFEFF4] dark:bg-[#252136] hover:bg-[#E4E4EC] dark:hover:bg-[#302B45] text-[#161322] dark:text-[#F4F3F9]'
                  : 'bg-[#FE2C55] hover:bg-[#E62349] text-white'
              }`}
            >
              {isFollowing
                ? isFollower
                  ? 'Arkadaşlar'
                  : 'Takipte'
                : isFollower
                  ? 'Geri takip'
                  : 'Takip et'}
            </button>
            <button
              type="button"
              disabled={isChatBusy}
              onClick={() => void handleOpenChat(member)}
              aria-label={`${member.displayName} kişisine mesaj gönder`}
              className="w-8 h-8 rounded-lg bg-[#EFEFF4] dark:bg-[#252136] hover:bg-[#E4E4EC] dark:hover:bg-[#302B45] text-[#161322] dark:text-[#F4F3F9] flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-50"
            >
              <MessageCircle className="w-4 h-4" strokeWidth={2} />
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderPostGrid = (items: PostItem[]) => (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {items.map((post) => (
        <button
          key={post.id}
          type="button"
          onClick={() => setSelectedPost(post)}
          className="group aspect-[3/4] rounded-xl bg-white dark:bg-[#181523] border border-[#E8E8F0] dark:border-[#2A263B] hover:border-[#D0CEDD] dark:hover:border-[#3F3A56] p-3.5 flex flex-col justify-between text-left transition-colors cursor-pointer overflow-hidden"
        >
          <span className="text-[11px] font-medium text-[#7B7891] dark:text-[#9D98B4] truncate">
            {post.category}
          </span>
          <p className="text-[13px] font-medium text-[#161322] dark:text-[#F4F3F9] line-clamp-5 leading-snug break-words">
            {post.content}
          </p>
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F2F2F6] dark:border-[#252136]">
            <div className="flex items-center gap-1.5 min-w-0">
              <Avatar name={post.authorName} src={post.authorPhotoURL} size="xs" />
              <span className="text-[11px] text-[#6B6880] dark:text-[#A8A4BD] truncate">
                @{post.authorUsername}
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] text-[#6B6880] dark:text-[#A8A4BD] tabular-nums shrink-0">
              <Heart className="w-3 h-3" />
              {formatCompactCount(post.likesCount)}
            </span>
          </div>
        </button>
      ))}
    </div>
  );

  return (
    <div className="-mt-2 space-y-3">
      {/* TikTok-style Minimal Search Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          commitSearch(search);
          inputRef.current?.blur();
        }}
        className="flex items-center gap-2.5"
      >
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-[17px] h-[17px] text-[#7B7891] dark:text-[#9D98B4] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={2}
          />
          <input
            ref={inputRef}
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (e.target.value.trim() && (activeTab === 'following' || activeTab === 'followers')) {
                setActiveTab('top');
              }
            }}
            placeholder="Kişi veya gönderi ara"
            className="w-full h-11 pl-10 pr-9 rounded-full bg-[#EBEBF0] dark:bg-[#1D1A2B] text-[14.5px] text-[#161322] dark:text-[#F4F3F9] placeholder:text-[#7B7891] dark:placeholder:text-[#8E89A6] outline-none focus:ring-2 focus:ring-[#34237A]/20 dark:focus:ring-[#7C5CFF]/35 transition-shadow"
          />
          {hasActiveQuery && (
            <button
              type="button"
              onClick={handleResetSearch}
              aria-label="Aramayı temizle"
              className="w-6 h-6 rounded-full bg-[#CFCFD8] dark:bg-[#3A3552] text-white flex items-center justify-center absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer hover:opacity-90"
            >
              <X className="w-3.5 h-3.5" strokeWidth={2.5} />
            </button>
          )}
        </div>
        {search.trim() && (
          <button
            type="submit"
            className="h-11 px-1 text-[14.5px] font-semibold text-[#FE2C55] hover:opacity-80 cursor-pointer whitespace-nowrap shrink-0"
          >
            Ara
          </button>
        )}
      </form>

      {/* Clean Underline Tabs (No heavy pills) */}
      <div
        role="tablist"
        aria-label="Topluluk sekmeleri"
        className="flex items-center gap-5 border-b border-[#E6E6EE] dark:border-[#2A263B] overflow-x-auto no-scrollbar"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`relative py-2.5 text-[14px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'font-semibold text-[#161322] dark:text-[#F4F3F9]'
                  : 'font-medium text-[#7B7891] dark:text-[#9D98B4] hover:text-[#161322] dark:hover:text-[#F4F3F9]'
              }`}
            >
              {tab.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#161322] dark:bg-[#F4F3F9]"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Active Topic Filter Indicator */}
      {selectedCategory && (
        <div className="flex items-center justify-between gap-2 py-1 text-[13px] text-[#5E5B72] dark:text-[#A8A4BD]">
          <span>
            Konu: <strong className="text-[#161322] dark:text-[#F4F3F9] font-semibold">{selectedCategory}</strong>
          </span>
          <button
            type="button"
            onClick={() => setSelectedCategory(null)}
            className="text-[12.5px] font-medium text-[#34237A] dark:text-[#B4A3FF] hover:underline cursor-pointer whitespace-nowrap"
          >
            Filtreyi kaldır
          </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 rounded-xl p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[13px] text-red-800 dark:text-red-300 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="text-xs font-semibold text-red-700 dark:text-red-300 hover:underline shrink-0 cursor-pointer"
          >
            Tekrar dene
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3 py-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="flex items-center gap-3 py-2 animate-pulse">
              <div className="w-11 h-11 rounded-full bg-[#E6E6EE] dark:bg-[#221E31] shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-32 bg-[#E6E6EE] dark:bg-[#221E31] rounded" />
                <div className="h-3 w-44 bg-[#EFEFF4] dark:bg-[#1B1828] rounded" />
              </div>
              <div className="h-8 w-20 rounded-lg bg-[#E6E6EE] dark:bg-[#221E31] shrink-0" />
            </div>
          ))}
        </div>
      ) : activeTab === 'top' ? (
        <div className="space-y-6 pb-4">
          {/* Discovery Home (when not searching) */}
          {!hasActiveQuery && (
            <>
              {/* Recent Searches */}
              {recentSearches.length > 0 && (
                <section className="space-y-1">
                  <div className="flex items-center justify-between px-1 pb-1">
                    <h2 className="text-[13px] font-semibold text-[#5E5B72] dark:text-[#A8A4BD]">
                      Son aramalar
                    </h2>
                    <button
                      type="button"
                      onClick={clearRecentSearches}
                      className="text-[12px] text-[#7B7891] dark:text-[#9D98B4] hover:text-[#161322] dark:hover:text-[#F4F3F9] cursor-pointer"
                    >
                      Temizle
                    </button>
                  </div>
                  {recentSearches.map((term) => (
                    <div
                      key={term}
                      className="flex items-center justify-between gap-2 px-1 py-2 rounded-lg hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSearch(term);
                          commitSearch(term);
                        }}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <Clock className="w-4 h-4 text-[#8A889E] shrink-0" />
                        <span className="text-[14px] text-[#161322] dark:text-[#F4F3F9] truncate">
                          {term}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeRecentSearch(term)}
                        aria-label={`${term} aramasını sil`}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[#8A889E] hover:text-[#161322] dark:hover:text-[#F4F3F9] cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </section>
              )}

              {/* Suggested Topics (TikTok-style clean text lines) */}
              <section className="space-y-1">
                <h2 className="px-1 pb-1 text-[13px] font-semibold text-[#5E5B72] dark:text-[#A8A4BD]">
                  Popüler konular
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                  {topicCounts.map(({ category, count }) => (
                    <button
                      key={category}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(category);
                        setActiveTab('posts');
                      }}
                      className="flex items-center justify-between gap-3 px-1 py-2.5 rounded-lg hover:bg-black/[0.02] dark:hover:bg-white/[0.03] text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <TrendingUp className="w-4 h-4 text-[#FE2C55] shrink-0" strokeWidth={2.2} />
                        <span className="text-[14px] font-medium text-[#161322] dark:text-[#F4F3F9] truncate">
                          {category}
                        </span>
                      </span>
                      <span className="text-[12px] text-[#8A889E] tabular-nums shrink-0">
                        {formatCompactCount(count)}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            </>
          )}

          {/* Top Accounts */}
          {matchedMembers.length > 0 && (
            <section>
              <div className="flex items-center justify-between px-1 pb-1">
                <h2 className="text-[13px] font-semibold text-[#5E5B72] dark:text-[#A8A4BD]">
                  {normalizedSearch ? 'Kullanıcılar' : 'Önerilen hesaplar'}
                </h2>
                {matchedMembers.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('accounts')}
                    className="text-[12.5px] font-medium text-[#7B7891] dark:text-[#A8A4BD] hover:text-[#161322] dark:hover:text-[#F4F3F9] cursor-pointer"
                  >
                    Tümünü gör
                  </button>
                )}
              </div>
              <div className="divide-y divide-[#EFEFF4] dark:divide-[#242034]">
                {matchedMembers.slice(0, hasActiveQuery ? 4 : 6).map(renderMemberRow)}
              </div>
            </section>
          )}

          {/* Top Posts */}
          {matchedPosts.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-[13px] font-semibold text-[#5E5B72] dark:text-[#A8A4BD]">
                  {hasActiveQuery ? 'İlgili gönderiler' : 'Öne çıkan gönderiler'}
                </h2>
                {matchedPosts.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('posts')}
                    className="text-[12.5px] font-medium text-[#7B7891] dark:text-[#A8A4BD] hover:text-[#161322] dark:hover:text-[#F4F3F9] cursor-pointer"
                  >
                    Tümünü gör
                  </button>
                )}
              </div>
              {renderPostGrid(matchedPosts.slice(0, 6))}
            </section>
          )}

          {hasActiveQuery && matchedMembers.length === 0 && matchedPosts.length === 0 && (
            <div className="py-16 text-center space-y-2">
              <Search className="w-7 h-7 text-[#9D98B4] mx-auto" />
              <p className="text-[14.5px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                Sonuç bulunamadı
              </p>
              <p className="text-[13px] text-[#7B7891] dark:text-[#9D98B4]">
                Farklı bir isim, @kullanıcı veya kelime deneyin.
              </p>
            </div>
          )}
        </div>
      ) : activeTab === 'posts' ? (
        <div className="pb-4">
          {matchedPosts.length === 0 ? (
            <div className="py-16 text-center text-[13.5px] text-[#7B7891] dark:text-[#9D98B4]">
              Aramanızla eşleşen gönderi bulunamadı.
            </div>
          ) : (
            renderPostGrid(matchedPosts)
          )}
        </div>
      ) : (
        <div className="pb-4">
          {matchedMembers.length === 0 ? (
            <div className="py-16 text-center text-[13.5px] text-[#7B7891] dark:text-[#9D98B4]">
              {activeTab === 'following'
                ? 'Henüz takip ettiğiniz kimse yok.'
                : activeTab === 'followers'
                  ? 'Henüz takipçiniz yok.'
                  : 'Aramanızla eşleşen kullanıcı bulunamadı.'}
            </div>
          ) : (
            <div className="divide-y divide-[#EFEFF4] dark:divide-[#242034]">
              {matchedMembers.map(renderMemberRow)}
            </div>
          )}
        </div>
      )}

      {/* Post Preview Modal */}
      {selectedPost && (
        <div
          className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setSelectedPost(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-2xl p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  const author = membersByUid.get(selectedPost.authorId);
                  setSelectedPost(null);
                  if (author && author.uid !== profile.uid) {
                    setSelectedMember(author);
                  }
                }}
                className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
              >
                <Avatar
                  name={selectedPost.authorName}
                  src={selectedPost.authorPhotoURL}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-[#161322] dark:text-[#F4F3F9] truncate">
                    {selectedPost.authorName}
                  </p>
                  <p className="text-[12px] text-[#7B7891] dark:text-[#9D98B4] truncate">
                    @{selectedPost.authorUsername} · {selectedPost.category}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setSelectedPost(null)}
                aria-label="Kapat"
                className="w-8 h-8 rounded-full hover:bg-[#F5F5F9] dark:hover:bg-[#221E31] flex items-center justify-center text-[#5A576C] dark:text-[#A8A4BD] cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-[14.5px] text-[#161322] dark:text-[#F4F3F9] leading-relaxed whitespace-pre-wrap break-words">
              {selectedPost.content}
            </p>
            <div className="pt-2.5 border-t border-[#F0F0F5] dark:border-[#262236] flex items-center justify-between text-[12.5px] text-[#6B6880] dark:text-[#A8A4BD]">
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Heart className="w-4 h-4" />
                {formatCompactCount(selectedPost.likesCount)} beğeni
              </span>
              {selectedPost.authorId !== profile.uid && membersByUid.has(selectedPost.authorId) && (
                <button
                  type="button"
                  onClick={() => {
                    const author = membersByUid.get(selectedPost.authorId);
                    setSelectedPost(null);
                    if (author) setSelectedMember(author);
                  }}
                  className="font-semibold text-[#34237A] dark:text-[#B4A3FF] hover:underline cursor-pointer"
                >
                  Profile git
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {selectedMember && (
        <UserProfileView
          currentUser={profile}
          targetUser={selectedMember}
          members={otherMembers}
          initialFollowing={following}
          initialFollowers={followers}
          isFollowingOverride={followingIds.has(selectedMember.uid)}
          onFollowStateChanged={(targetUid, nextFol) => {
            setFollowing((prev) =>
              nextFol
                ? [
                    {
                      id: `${profile.uid}_${targetUid}`,
                      followerId: profile.uid,
                      followingId: targetUid,
                      createdAt: Timestamp.now(),
                    },
                    ...prev.filter((r) => r.followingId !== targetUid),
                  ]
                : prev.filter((r) => r.followingId !== targetUid),
            );
          }}
          onClose={() => setSelectedMember(null)}
        />
      )}
    </div>
  );
}
