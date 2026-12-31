import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  ChevronRight,
  Heart,
  Inbox,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  Pin,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { loadAllChatPrefs } from '../lib/chatPrefs';
import {
  getNextExpiryDelayMs,
  getStoryExpiresAtMs,
  isStoryExpired,
} from '../lib/expiration';
import {
  cleanupExpiredStories,
  createGroupChat,
  fetchCloseFriendsStories,
  fetchFollowerRelations,
  fetchFollowingRelations,
  fetchFriendsStories,
  fetchMyStories,
  fetchPublicMembers,
  fetchPublicPosts,
  fetchPublicStories,
  fetchUserChats,
  fetchUserPosts,
} from '../services/socialService';
import type { FollowRelation, GroupChat, PostItem, PublicProfile, StoryItem } from '../types';
import { Avatar } from './Avatar';
import { CreateGroupChatView } from './CreateGroupChatView';
import { GroupChatView } from './GroupChatView';
import { StoryComposerModal } from './StoryComposerModal';
import { StoryViewerModal } from './StoryViewerModal';

type InboxFilter = 'all' | 'groups' | 'likes' | 'members' | 'updates';

interface ActivityViewProps {
  profile: PublicProfile;
  onGoToFeed: () => void;
  onGoToMembers: () => void;
  onGoToProfile: () => void;
  onChatOpenChange?: (isOpen: boolean) => void;
}

function formatRelativeTime(ms?: number): string {
  if (!ms) return '';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Şimdi';
  if (diffMin < 60) return `${diffMin} dk`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} sa`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay} g`;
  return new Date(ms).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

function formatJoinedDate(member: PublicProfile): string {
  if (!member.createdAt?.toDate) return 'Yeni üye';
  return member.createdAt.toDate().toLocaleDateString('tr-TR', {
    month: 'long',
    year: 'numeric',
  });
}

function SectionHeading({
  title,
  count,
  actionLabel,
  onAction,
}: {
  title: string;
  count?: number;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="px-4 pt-4 pb-2 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#7B7891]">
          {title}
        </h2>
        {typeof count === 'number' && count > 0 && (
          <span className="text-[11px] font-medium text-[#9896A8] tabular-nums">
            {count}
          </span>
        )}
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="text-xs font-medium text-[#34237A] hover:underline underline-offset-4 cursor-pointer shrink-0"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ActivityView({
  profile,
  onGoToFeed,
  onGoToMembers,
  onGoToProfile,
  onChatOpenChange,
}: ActivityViewProps) {
  const [myPosts, setMyPosts] = useState<PostItem[]>([]);
  const [publicPosts, setPublicPosts] = useState<PostItem[]>([]);
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [chats, setChats] = useState<GroupChat[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeFilter, setActiveFilter] = useState<InboxFilter>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [creatingGroup, setCreatingGroup] = useState(false);
  const [selectedChat, setSelectedChat] = useState<GroupChat | null>(null);
  const [prefsRevision, setPrefsRevision] = useState(0);
  const [selectedMember, setSelectedMember] = useState<PublicProfile | null>(null);
  const [startingDirectChat, setStartingDirectChat] = useState(false);
  const [storyComposerOpen, setStoryComposerOpen] = useState(false);
  const [viewingAuthorId, setViewingAuthorId] = useState<string | null>(null);

  const requestIdRef = useRef(0);

  const loadAll = useCallback(
    async (isRefresh = false) => {
      const requestId = ++requestIdRef.current;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      try {
        const [
          userList,
          memberList,
          allPosts,
          chatList,
          publicStories,
          friendsStories,
          closeFriendsStories,
          ownStories,
          followingList,
          followerList,
        ] = await Promise.all([
          fetchUserPosts(profile.uid).catch(() => null),
          fetchPublicMembers().catch(() => null),
          fetchPublicPosts('Tümü').catch(() => null),
          fetchUserChats(profile.uid).catch(() => null),
          fetchPublicStories().catch(() => null),
          fetchFriendsStories(profile.uid).catch(() => [] as StoryItem[]),
          fetchCloseFriendsStories(profile.uid).catch(() => [] as StoryItem[]),
          fetchMyStories(profile.uid).catch(() => null),
          fetchFollowingRelations(profile.uid).catch(() => [] as FollowRelation[]),
          fetchFollowerRelations(profile.uid).catch(() => [] as FollowRelation[]),
        ]);
        if (requestId !== requestIdRef.current) return;

        if (
          userList === null &&
          memberList === null &&
          allPosts === null &&
          chatList === null
        ) {
          setLoadError('Gelen kutusu yüklenirken bir bağlantı sorunu oluştu.');
          return;
        }

        const followingSet = new Set(followingList.map((r) => r.followingId));
        const mutualUidSet = new Set(
          followerList
            .map((r) => r.followerId)
            .filter((uid) => followingSet.has(uid)),
        );
        if (publicStories !== null || ownStories !== null) {
          const mergedStoriesMap = new Map<string, StoryItem>();
          for (const item of publicStories ?? []) mergedStoriesMap.set(item.id, item);
          for (const item of friendsStories) {
            if (item.authorId === profile.uid || mutualUidSet.has(item.authorId)) {
              mergedStoriesMap.set(item.id, item);
            }
          }
          for (const item of closeFriendsStories) mergedStoriesMap.set(item.id, item);
          for (const item of ownStories ?? []) mergedStoriesMap.set(item.id, item);
          const mergedStories = Array.from(mergedStoriesMap.values()).sort(
            (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
          );
          setStories(mergedStories);
        }

        if (userList !== null) setMyPosts(userList);
        if (memberList !== null) setMembers(memberList.filter((m) => m.uid !== profile.uid));
        if (allPosts !== null) setPublicPosts(allPosts.filter((p) => p.authorId !== profile.uid));
        if (chatList !== null) setChats(chatList);
      } catch {
        if (requestId === requestIdRef.current) {
          setLoadError('Gelen kutusu yüklenirken bir bağlantı sorunu oluştu.');
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [profile.uid],
  );

  useEffect(() => {
    void loadAll(false);
    return () => {
      requestIdRef.current += 1;
    };
  }, [loadAll]);

  // Remove stories from inbox strip and delete own expired ones right at 24 hours
  useEffect(() => {
    if (stories.length === 0) return;
    const delay = getNextExpiryDelayMs(stories.map((s) => getStoryExpiresAtMs(s)));
    if (delay === null) return;
    const timer = window.setTimeout(() => {
      const now = Date.now();
      const active: StoryItem[] = [];
      const expiredMine: StoryItem[] = [];
      for (const story of stories) {
        if (isStoryExpired(story, now)) {
          if (story.authorId === profile.uid) expiredMine.push(story);
        } else {
          active.push(story);
        }
      }
      if (active.length !== stories.length) {
        setStories(active);
      }
      if (expiredMine.length > 0) {
        void cleanupExpiredStories(expiredMine, profile.uid);
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [stories, profile.uid]);

  useEffect(() => {
    onChatOpenChange?.(Boolean(selectedChat || creatingGroup));
    return () => {
      onChatOpenChange?.(false);
    };
  }, [selectedChat, creatingGroup, onChatOpenChange]);

  const likedPosts = useMemo(
    () => myPosts.filter((p) => p.likesCount > 0),
    [myPosts],
  );
  const totalLikes = useMemo(
    () => myPosts.reduce((sum, p) => sum + Math.max(0, p.likesCount), 0),
    [myPosts],
  );

  const myStories = useMemo(
    () => stories.filter((s) => s.authorId === profile.uid),
    [stories, profile.uid],
  );

  const storiesByAuthor = useMemo(() => {
    const map = new Map<string, StoryItem[]>();
    for (const story of stories) {
      const list = map.get(story.authorId) ?? [];
      list.push(story);
      map.set(story.authorId, list);
    }
    return map;
  }, [stories]);

  const viewingStories = viewingAuthorId ? storiesByAuthor.get(viewingAuthorId) ?? [] : [];

  const normalizedQuery = searchQuery.trim().toLocaleLowerCase('tr-TR');

  const chatPrefsMap = useMemo(
    () => loadAllChatPrefs(profile.uid),
    [profile.uid, prefsRevision, chats.length],
  );

  const filteredChats = useMemo(() => {
    const base = !normalizedQuery
      ? chats
      : chats.filter((c) => {
          if (c.name.toLocaleLowerCase('tr-TR').includes(normalizedQuery)) return true;
          if (chatPrefsMap[c.id]?.blocked) return false;
          return c.lastMessageText.toLocaleLowerCase('tr-TR').includes(normalizedQuery);
        });
    return [...base].sort((a, b) => {
      const aPinned = chatPrefsMap[a.id]?.pinned ? 1 : 0;
      const bPinned = chatPrefsMap[b.id]?.pinned ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      return (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0);
    });
  }, [chats, normalizedQuery, chatPrefsMap]);

  const filteredLikes = useMemo(() => {
    if (!normalizedQuery) return likedPosts;
    return likedPosts.filter(
      (p) =>
        p.content.toLocaleLowerCase('tr-TR').includes(normalizedQuery) ||
        p.category.toLocaleLowerCase('tr-TR').includes(normalizedQuery),
    );
  }, [likedPosts, normalizedQuery]);

  const filteredMembers = useMemo(() => {
    if (!normalizedQuery) return members;
    return members.filter(
      (m) =>
        m.displayName.toLocaleLowerCase('tr-TR').includes(normalizedQuery) ||
        m.username.toLocaleLowerCase('tr-TR').includes(normalizedQuery) ||
        m.bio.toLocaleLowerCase('tr-TR').includes(normalizedQuery),
    );
  }, [members, normalizedQuery]);

  const filteredUpdates = useMemo(() => {
    if (!normalizedQuery) return publicPosts;
    return publicPosts.filter(
      (p) =>
        p.authorName.toLocaleLowerCase('tr-TR').includes(normalizedQuery) ||
        p.authorUsername.toLocaleLowerCase('tr-TR').includes(normalizedQuery) ||
        p.content.toLocaleLowerCase('tr-TR').includes(normalizedQuery) ||
        p.category.toLocaleLowerCase('tr-TR').includes(normalizedQuery),
    );
  }, [publicPosts, normalizedQuery]);

  const totalSearchMatches =
    filteredChats.length +
    filteredLikes.length +
    filteredMembers.length +
    filteredUpdates.length;

  const handleStartDirectChat = async (member: PublicProfile) => {
    if (startingDirectChat) return;
    const existing = chats.find(
      (c) =>
        c.memberIds.length === 2 &&
        c.memberIds.includes(profile.uid) &&
        c.memberIds.includes(member.uid),
    );
    if (existing) {
      setSelectedMember(null);
      setSelectedChat(existing);
      return;
    }

    setStartingDirectChat(true);
    try {
      const created = await createGroupChat({
        creator: profile,
        selectedMembers: [member],
        customName: member.displayName,
      });
      setChats((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
      setSelectedMember(null);
      setSelectedChat(created);
    } catch {
      setLoadError('Sohbet başlatılamadı. Lütfen tekrar deneyin.');
      setSelectedMember(null);
    } finally {
      setStartingDirectChat(false);
    }
  };

  if (selectedChat) {
    return (
      <GroupChatView
        chat={selectedChat}
        profile={profile}
        members={members}
        publicPosts={publicPosts}
        allChats={chats}
        storyMedia={stories.filter((s) => s.visibility === 'public')}
        onChatUpdated={(updated) => {
          setSelectedChat(updated);
          setChats((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        }}
        onBack={() => {
          setSelectedChat(null);
          setPrefsRevision((n) => n + 1);
          void fetchUserChats(profile.uid)
            .then(setChats)
            .catch(() => undefined);
        }}
      />
    );
  }

  if (creatingGroup) {
    return (
      <CreateGroupChatView
        creator={profile}
        members={members}
        onBack={() => setCreatingGroup(false)}
        onChatCreated={(created) => {
          setChats((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
          setCreatingGroup(false);
          setSelectedChat(created);
        }}
      />
    );
  }

  const filterTabs: Array<{ id: InboxFilter; label: string; count?: number }> = [
    { id: 'all', label: 'Ana' },
    { id: 'groups', label: 'Gruplar', count: chats.length },
    { id: 'likes', label: 'Beğeniler', count: likedPosts.length },
    { id: 'members', label: 'Üyeler', count: members.length },
    { id: 'updates', label: 'Paylaşımlar', count: publicPosts.length },
  ];

  const latestPublicPost = publicPosts[0] ?? null;

  const hasFilteredRows =
    activeFilter === 'all'
      ? !normalizedQuery || totalSearchMatches > 0
      : activeFilter === 'groups'
        ? filteredChats.length > 0
        : activeFilter === 'likes'
          ? filteredLikes.length > 0
          : activeFilter === 'members'
            ? filteredMembers.length > 0
            : filteredUpdates.length > 0;

  const renderChatRow = (chat: GroupChat) => {
    const isLastMine = chat.lastMessageSenderId === profile.uid;
    return (
      <button
        key={`chat-${chat.id}`}
        type="button"
        onClick={() => setSelectedChat(chat)}
        className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-[#FAFAFC] transition-colors text-left cursor-pointer"
      >
        <div className="relative shrink-0">
          <div className="w-12 h-12 rounded-full bg-[#EFECFB] text-[#34237A] flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <span className="absolute -bottom-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-white border border-[#E6E6EE] text-[10px] font-semibold text-[#34237A] flex items-center justify-center tabular-nums">
            {chat.memberIds.length}
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[14px] font-semibold text-[#1E1B2E] truncate flex items-center gap-1.5">
              <span className="truncate">{chat.name}</span>
              {chatPrefsMap[chat.id]?.pinned && (
                <Pin className="w-3 h-3 text-[#7C5CFF] shrink-0" />
              )}
            </p>
            <span className="text-[11px] text-[#8A889E] shrink-0 tabular-nums">
              {formatRelativeTime(chat.updatedAt?.toMillis?.())}
            </span>
          </div>
          <p className="text-[13px] text-[#6B6880] truncate mt-0.5">
            {chatPrefsMap[chat.id]?.blocked
              ? 'Engellenmiş sohbet'
              : chat.lastMessageText
                ? `${isLastMine ? 'Sen: ' : ''}${
                    chat.lastMessageText.startsWith('[IMG]')
                      ? 'Fotoğraf'
                      : chat.lastMessageText
                  }`
                : `${chat.memberIds.length} üye · Sohbeti başlat`}
          </p>
        </div>
        <ChevronRight className="w-4 h-4 text-[#C2C0D0] shrink-0" />
      </button>
    );
  };

  const renderLikeRow = (post: PostItem) => (
    <button
      key={`like-${post.id}`}
      type="button"
      onClick={onGoToProfile}
      className="w-full px-4 py-3 flex items-start gap-3.5 hover:bg-[#FAFAFC] transition-colors text-left cursor-pointer"
    >
      <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center shrink-0 mt-0.5">
        <Heart className="w-5 h-5 fill-rose-500" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[14px] font-semibold text-[#1E1B2E] truncate">
            Gönderin <span className="tabular-nums text-rose-600">{post.likesCount}</span> beğeni aldı
          </p>
          <span className="text-[11px] text-[#8A889E] shrink-0 tabular-nums">
            {formatRelativeTime(post.createdAt?.toMillis?.())}
          </span>
        </div>
        <p className="text-[13px] text-[#4E4B63] line-clamp-2 mt-0.5 leading-snug">
          {post.content}
        </p>
        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[#8A889E]">
          <span className="font-medium text-[#34237A]">{post.category}</span>
          <span>·</span>
          <span>Profilinde görüntüle</span>
        </div>
      </div>
    </button>
  );

  const renderMemberRow = (member: PublicProfile) => (
    <button
      key={`member-${member.uid}`}
      type="button"
      onClick={() => setSelectedMember(member)}
      className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-[#FAFAFC] transition-colors text-left cursor-pointer"
    >
      <Avatar name={member.displayName} src={member.photoURL} size="lg" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <p className="text-[14px] font-semibold text-[#1E1B2E] truncate">
            {member.displayName}
          </p>
          <span className="text-[12px] font-mono text-[#8A889E] truncate">
            @{member.username}
          </span>
        </div>
        <p className="text-[13px] text-[#6B6880] truncate mt-0.5">
          {member.bio || 'Orbit Sohbet üyesi'}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#8A889E]">
          <span className="tabular-nums">{Math.max(0, member.postsCount)} gönderi</span>
        </div>
      </div>
      <ChevronRight className="w-4 h-4 text-[#C2C0D0] shrink-0" />
    </button>
  );

  const renderUpdateRow = (post: PostItem) => (
    <button
      key={`post-${post.id}`}
      type="button"
      onClick={onGoToFeed}
      className="w-full px-4 py-3 flex items-start gap-3.5 hover:bg-[#FAFAFC] transition-colors text-left cursor-pointer"
    >
      <Avatar name={post.authorName} src={post.authorPhotoURL} size="lg" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <p className="text-[14px] font-semibold text-[#1E1B2E] truncate">
              {post.authorName}
            </p>
            <span className="text-[12px] font-mono text-[#8A889E] truncate hidden sm:inline">
              @{post.authorUsername}
            </span>
          </div>
          <span className="text-[11px] text-[#8A889E] shrink-0 tabular-nums">
            {formatRelativeTime(post.createdAt?.toMillis?.())}
          </span>
        </div>
        <p className="text-[13px] text-[#4E4B63] line-clamp-2 mt-0.5 leading-snug">
          {post.content}
        </p>
        <div className="mt-1.5 flex items-center gap-3 text-[11px] text-[#8A889E]">
          <span className="font-medium text-[#34237A]">{post.category}</span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Heart className="w-3 h-3" />
            {Math.max(0, post.likesCount)}
          </span>
        </div>
      </div>
    </button>
  );

  return (
    <div className="relative bg-white border border-[#E6E6EE] rounded-2xl overflow-hidden">
      {/* Top Inbox Header */}
      <div className="px-4 h-14 border-b border-[#F2F2F6] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setCreatingGroup(true)}
          aria-label="Grup sohbeti oluştur"
          title="Grup sohbeti oluştur"
          className="w-9 h-9 flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-full transition-colors cursor-pointer shrink-0"
        >
          <UserPlus className="w-[21px] h-[21px]" strokeWidth={1.9} />
        </button>

        <h1 className="font-display text-[17px] font-bold text-[#1E1B2E] tracking-tight truncate">
          Gelen kutusu
        </h1>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void loadAll(true)}
            disabled={loading || refreshing}
            aria-label="Yenile"
            title="Yenile"
            className="w-9 h-9 flex items-center justify-center text-[#6B6880] hover:text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-full transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-[18px] h-[18px] ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchOpen((prev) => {
                if (prev) setSearchQuery('');
                return !prev;
              });
            }}
            aria-label="Gelen kutusunda ara"
            title="Ara"
            className="w-9 h-9 flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-full transition-colors cursor-pointer"
          >
            {searchOpen ? (
              <X className="w-[20px] h-[20px]" strokeWidth={2} />
            ) : (
              <Search className="w-[20px] h-[20px]" strokeWidth={1.9} />
            )}
          </button>
        </div>
      </div>

      {/* Expandable Inline Search */}
      {searchOpen && (
        <div className="px-4 py-3 border-b border-[#F2F2F6] bg-[#FAFAFC]">
          <div className="relative">
            <Search className="w-4 h-4 text-[#8A889E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Grup, üye veya paylaşım ara..."
              autoFocus
              className="w-full h-10 pl-10 pr-9 text-sm bg-white border border-[#E0E0EA] focus:border-[#34237A] focus:ring-2 focus:ring-[#34237A]/15 rounded-xl outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Aramayı temizle"
                className="w-7 h-7 absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center text-[#8A889E] hover:text-[#1E1B2E] rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {normalizedQuery && (
            <p className="mt-2 text-[11px] text-[#6B6880] tabular-nums">
              &ldquo;{searchQuery.trim()}&rdquo; için {totalSearchMatches} sonuç bulundu
            </p>
          )}
        </div>
      )}

      {/* Load Error Banner */}
      {loadError && (
        <div className="mx-4 mt-3 flex items-center justify-between gap-2 p-3 rounded-xl bg-red-50 border border-red-200/80 text-red-800 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
            <span className="truncate">{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadAll(true)}
            className="font-semibold text-red-700 hover:underline shrink-0 cursor-pointer"
          >
            Yenile
          </button>
        </div>
      )}

      {/* Horizontal Avatar Strip (Your Story + Real Community Members) */}
      <div className="px-4 pt-3.5 pb-3 flex items-start gap-3.5 overflow-x-auto">
        <div className="flex flex-col items-center gap-1.5 shrink-0 w-[68px]">
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                myStories.length > 0
                  ? setViewingAuthorId(profile.uid)
                  : setStoryComposerOpen(true)
              }
              aria-label={myStories.length > 0 ? 'Hikâyeni görüntüle' : 'Hikâyeye ekle'}
              className="block rounded-full cursor-pointer group"
            >
              <div
                className={`p-[2.5px] rounded-full transition-colors ${
                  myStories.length > 0
                    ? 'bg-gradient-to-tr from-[#34237A] via-[#E56B2E] to-[#F59E0B]'
                    : 'bg-[#E6E6EE] group-hover:bg-[#34237A]/40'
                }`}
              >
                <div className="p-[2px] bg-white rounded-full">
                  <Avatar name={profile.displayName} src={profile.photoURL} size="story" />
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setStoryComposerOpen(true)}
              aria-label="Hikâyeye ekle"
              title="Hikâyeye ekle"
              className="absolute bottom-0 right-0 w-[22px] h-[22px] rounded-full bg-[#34237A] hover:bg-[#291A63] text-white ring-2 ring-white flex items-center justify-center text-sm font-bold leading-none cursor-pointer transition-colors"
            >
              +
            </button>
          </div>
          <span className="text-[11px] font-medium text-[#1E1B2E] truncate w-full text-center">
            {myStories.length > 0 ? 'Hikâyen' : 'Hikâye ekle'}
          </span>
        </div>

        {members.slice(0, 14).map((member) => {
          const memberHasStory = (storiesByAuthor.get(member.uid)?.length ?? 0) > 0;
          return (
            <button
              key={member.uid}
              type="button"
              onClick={() =>
                memberHasStory
                  ? setViewingAuthorId(member.uid)
                  : setSelectedMember(member)
              }
              className="flex flex-col items-center gap-1.5 shrink-0 w-[68px] cursor-pointer group"
            >
              <div
                className={`p-[2.5px] rounded-full transition-colors ${
                  memberHasStory
                    ? 'bg-gradient-to-tr from-[#34237A] via-[#E56B2E] to-[#F59E0B]'
                    : 'bg-[#E6E6EE] group-hover:bg-[#34237A]/40'
                }`}
              >
                <div className="p-[2px] bg-white rounded-full">
                  <Avatar name={member.displayName} src={member.photoURL} size="story" />
                </div>
              </div>
              <span className="text-[11px] text-[#3B3750] truncate w-full text-center">
                {member.displayName}
              </span>
            </button>
          );
        })}
      </div>

      {/* Compact Real-Data Summary Strip */}
      {!loading && (
        <div className="px-4 pb-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setActiveFilter('groups')}
            className="bg-[#FAFAFC] hover:bg-[#F3F1FA] border border-[#ECECF2] rounded-xl py-2.5 px-2 text-center transition-colors cursor-pointer"
          >
            <p className="font-display text-lg font-bold text-[#1E1B2E] tabular-nums leading-none">
              {chats.length}
            </p>
            <p className="text-[11px] text-[#6B6880] mt-1">Grup</p>
          </button>
          <button
            type="button"
            onClick={() => setActiveFilter('likes')}
            className="bg-[#FAFAFC] hover:bg-rose-50/70 border border-[#ECECF2] rounded-xl py-2.5 px-2 text-center transition-colors cursor-pointer"
          >
            <p className="font-display text-lg font-bold text-[#1E1B2E] tabular-nums leading-none">
              {totalLikes}
            </p>
            <p className="text-[11px] text-[#6B6880] mt-1">Beğeni</p>
          </button>
          <button
            type="button"
            onClick={() => setActiveFilter('members')}
            className="bg-[#FAFAFC] hover:bg-[#F3F1FA] border border-[#ECECF2] rounded-xl py-2.5 px-2 text-center transition-colors cursor-pointer"
          >
            <p className="font-display text-lg font-bold text-[#1E1B2E] tabular-nums leading-none">
              {members.length}
            </p>
            <p className="text-[11px] text-[#6B6880] mt-1">Üye</p>
          </button>
        </div>
      )}

      {/* Horizontal Filter Tabs with Real Counts */}
      <div className="px-4 pb-3 border-b border-[#F2F2F6] flex items-center gap-2 overflow-x-auto">
        {filterTabs.map((tab) => {
          const isActive = activeFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveFilter(tab.id)}
              className={`h-8 px-3.5 rounded-lg text-[13px] font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#EFECFB] text-[#34237A]'
                  : 'bg-[#F5F5F9] text-[#1E1B2E] hover:bg-[#EBEBF2]'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && tab.count > 0 && (
                <span
                  className={`text-[11px] tabular-nums ${
                    isActive ? 'text-[#34237A]/80' : 'text-[#8A889E]'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Main Inbox Content */}
      {loading ? (
        <div className="px-4 py-6 space-y-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="flex items-center gap-3.5 animate-pulse">
              <div className="w-12 h-12 rounded-full bg-[#EBEBF2] shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-36 bg-[#EBEBF2] rounded" />
                <div className="h-3 w-52 bg-[#F5F5F9] rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : !hasFilteredRows ? (
        <div className="px-6 py-12 text-center">
          <div className="w-12 h-12 rounded-full bg-[#F5F5F9] text-[#6B6880] flex items-center justify-center mx-auto mb-3">
            {activeFilter === 'groups' ? (
              <Users className="w-5 h-5" />
            ) : (
              <MessageSquare className="w-5 h-5" />
            )}
          </div>
          <p className="text-sm font-semibold text-[#1E1B2E] mb-1">
            {normalizedQuery
              ? 'Sonuç bulunamadı'
              : activeFilter === 'groups'
                ? 'Henüz grup sohbeti yok'
                : 'Henüz kayıt yok'}
          </p>
          <p className="text-xs text-[#6B6880] mb-4 max-w-xs mx-auto">
            {normalizedQuery
              ? 'Farklı bir anahtar kelimeyle tekrar deneyebilirsiniz.'
              : activeFilter === 'groups'
                ? 'Topluluk üyeleriyle hemen yeni bir grup sohbeti başlatın.'
                : 'Bu bölümde yeni hareketler oluştuğunda burada listelenir.'}
          </p>
          {activeFilter === 'groups' && !normalizedQuery ? (
            <button
              type="button"
              onClick={() => setCreatingGroup(true)}
              className="h-9 px-5 text-xs font-semibold text-white bg-[#34237A] hover:bg-[#291A63] rounded-full transition-colors cursor-pointer"
            >
              Grup sohbeti oluştur
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveFilter('all');
              }}
              className="h-8 px-4 text-xs font-medium text-[#34237A] bg-[#EFECFB] hover:bg-[#E4DEF7] rounded-lg transition-colors cursor-pointer"
            >
              Tümünü göster
            </button>
          )}
        </div>
      ) : activeFilter === 'all' ? (
        <div className="pb-3">
          {/* Pinned Overview Section */}
          {!normalizedQuery && (
            <div>
              <SectionHeading title="Özet" />
              <div className="divide-y divide-[#F4F4F8]">
                <button
                  type="button"
                  onClick={() => setActiveFilter('likes')}
                  className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-[#FAFAFC] transition-colors text-left cursor-pointer"
                >
                  <div className="w-12 h-12 rounded-full bg-[#F43F5E] text-white flex items-center justify-center shrink-0">
                    <Zap className="w-5 h-5 fill-white" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] font-semibold text-[#1E1B2E] truncate">
                      Aktivite ve etkileşimler
                    </p>
                    <p className="text-[13px] text-[#6B6880] truncate mt-0.5">
                      {totalLikes > 0
                        ? `Toplam ${totalLikes} beğeni · ${likedPosts.length} gönderi`
                        : 'Paylaşımların beğeni aldığında burada görünür'}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#C2C0D0] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveFilter('updates')}
                  className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-[#FAFAFC] transition-colors text-left cursor-pointer"
                >
                  <div className="w-12 h-12 rounded-full bg-[#1B1345] text-white flex items-center justify-center shrink-0">
                    <Inbox className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[14px] font-semibold text-[#1E1B2E] truncate">
                        Topluluk paylaşımları
                      </p>
                      {latestPublicPost && (
                        <span className="text-[11px] text-[#8A889E] shrink-0 tabular-nums">
                          {formatRelativeTime(latestPublicPost.createdAt?.toMillis?.())}
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] text-[#6B6880] truncate mt-0.5">
                      {latestPublicPost
                        ? `${latestPublicPost.authorName}: ${latestPublicPost.content}`
                        : 'Topluluktan son paylaşımlar'}
                    </p>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Chats Section */}
          {(filteredChats.length > 0 || !normalizedQuery) && (
            <div>
              <SectionHeading
                title="Sohbetlerim"
                count={filteredChats.length}
                actionLabel={filteredChats.length > 3 ? 'Tümü' : 'Yeni grup'}
                onAction={() =>
                  filteredChats.length > 3 ? setActiveFilter('groups') : setCreatingGroup(true)
                }
              />
              {filteredChats.length > 0 ? (
                <div className="divide-y divide-[#F4F4F8]">
                  {filteredChats.slice(0, 4).map(renderChatRow)}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setCreatingGroup(true)}
                  className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-[#FAFAFC] transition-colors text-left cursor-pointer"
                >
                  <div className="w-12 h-12 rounded-full bg-[#F3F1FA] text-[#34237A] flex items-center justify-center shrink-0">
                    <MessageSquarePlus className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] font-semibold text-[#1E1B2E]">
                      İlk grup sohbetini oluştur
                    </p>
                    <p className="text-[13px] text-[#6B6880] truncate mt-0.5">
                      Üyeleri seçerek anlık mesajlaşmaya başla
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#C2C0D0] shrink-0" />
                </button>
              )}
            </div>
          )}

          {/* Recent Likes Section */}
          {filteredLikes.length > 0 && (
            <div>
              <SectionHeading
                title="Son beğeniler"
                count={filteredLikes.length}
                actionLabel={filteredLikes.length > 3 ? 'Tümü' : undefined}
                onAction={() => setActiveFilter('likes')}
              />
              <div className="divide-y divide-[#F4F4F8]">
                {filteredLikes.slice(0, 3).map(renderLikeRow)}
              </div>
            </div>
          )}

          {/* Recent Community Posts Section */}
          {filteredUpdates.length > 0 && (
            <div>
              <SectionHeading
                title="Topluluktan yeni"
                count={filteredUpdates.length}
                actionLabel={filteredUpdates.length > 3 ? 'Tümü' : undefined}
                onAction={() => setActiveFilter('updates')}
              />
              <div className="divide-y divide-[#F4F4F8]">
                {filteredUpdates.slice(0, 3).map(renderUpdateRow)}
              </div>
            </div>
          )}

          {/* Members Section */}
          {filteredMembers.length > 0 && (
            <div>
              <SectionHeading
                title="Üyeler"
                count={filteredMembers.length}
                actionLabel={filteredMembers.length > 4 ? 'Tümü' : 'Keşfet'}
                onAction={() =>
                  filteredMembers.length > 4 ? setActiveFilter('members') : onGoToMembers()
                }
              />
              <div className="divide-y divide-[#F4F4F8]">
                {filteredMembers.slice(0, 4).map(renderMemberRow)}
              </div>
            </div>
          )}
        </div>
      ) : activeFilter === 'groups' ? (
        <div className="pb-2">
          <div className="px-4 py-3 border-b border-[#F4F4F8] flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B6880] tabular-nums">
              {filteredChats.length} grup sohbeti
            </span>
            <button
              type="button"
              onClick={() => setCreatingGroup(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#34237A] hover:underline underline-offset-4 cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              Yeni grup
            </button>
          </div>
          <div className="divide-y divide-[#F4F4F8]">{filteredChats.map(renderChatRow)}</div>
        </div>
      ) : activeFilter === 'likes' ? (
        <div className="divide-y divide-[#F4F4F8] pb-2">
          {filteredLikes.map(renderLikeRow)}
        </div>
      ) : activeFilter === 'members' ? (
        <div className="divide-y divide-[#F4F4F8] pb-2">
          {filteredMembers.map(renderMemberRow)}
        </div>
      ) : (
        <div className="divide-y divide-[#F4F4F8] pb-2">
          {filteredUpdates.map(renderUpdateRow)}
        </div>
      )}

      {/* Member Quick Detail Sheet / Modal */}
      {selectedMember && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1B1345]/45 backdrop-blur-[2px]"
          onClick={() => !startingDirectChat && setSelectedMember(null)}
        >
          <div
            className="w-full sm:max-w-[380px] bg-white rounded-t-2xl sm:rounded-2xl p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6 shadow-xl border-t sm:border border-[#E6E6EE]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1 bg-[#D4D3E3] rounded-full mx-auto mb-4" />
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <Avatar
                  name={selectedMember.displayName}
                  src={selectedMember.photoURL}
                  size="lg"
                />
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-semibold text-[#1E1B2E] truncate">
                    {selectedMember.displayName}
                  </h3>
                  <p className="text-xs font-mono text-[#7B7891] truncate">
                    @{selectedMember.username}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMember(null)}
                aria-label="Kapat"
                className="w-8 h-8 flex items-center justify-center text-[#6B6880] hover:text-[#1E1B2E] rounded-lg cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedMember.bio && (
              <p className="text-[13px] text-[#4E4B63] leading-relaxed mb-4">
                {selectedMember.bio}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#6B6880] pb-5 border-b border-[#F0F0F5]">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                {formatJoinedDate(selectedMember)}
              </span>
              <span className="tabular-nums font-medium text-[#1E1B2E]">
                {Math.max(0, selectedMember.postsCount)} gönderi
              </span>
            </div>

            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleStartDirectChat(selectedMember)}
                disabled={startingDirectChat}
                className="flex-1 h-11 rounded-xl bg-[#34237A] hover:bg-[#291A63] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {startingDirectChat ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <MessageSquare className="w-4 h-4" />
                )}
                Sohbet başlat
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedMember(null);
                  onGoToMembers();
                }}
                className="h-11 px-4 rounded-xl bg-[#F5F5F9] hover:bg-[#EBEBF2] text-[#1E1B2E] text-sm font-medium transition-colors cursor-pointer"
              >
                Keşfet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Story Composer Modal (Hikâyeye Ekle) */}
      {storyComposerOpen && (
        <StoryComposerModal
          profile={profile}
          myStories={myStories}
          onClose={() => setStoryComposerOpen(false)}
          onStoryPublished={(created) => {
            setStories((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
          }}
          onStoryDeleted={(storyId) => {
            setStories((prev) => prev.filter((s) => s.id !== storyId));
          }}
        />
      )}

      {/* Story Viewer Modal */}
      {viewingAuthorId && viewingStories.length > 0 && (
        <StoryViewerModal
          stories={viewingStories}
          currentUser={profile}
          members={members}
          onClose={() => setViewingAuthorId(null)}
          onStoryDeleted={(storyId) => {
            setStories((prev) => prev.filter((s) => s.id !== storyId));
          }}
          onStoryUpdated={(updated) => {
            setStories((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
          }}
          onStoryCreated={(created) => {
            setStories((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
          }}
        />
      )}
    </div>
  );
}
