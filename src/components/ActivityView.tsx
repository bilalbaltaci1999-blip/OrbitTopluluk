import { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  Heart,
  Inbox,
  Search,
  UserPlus,
  Users,
  X,
  Zap,
  MessageSquare,
} from 'lucide-react';
import {
  fetchPublicMembers,
  fetchPublicPosts,
  fetchUserChats,
  fetchUserPosts,
} from '../services/socialService';
import type { GroupChat, PostItem, PublicProfile } from '../types';
import { Avatar } from './Avatar';
import { CreateGroupChatView } from './CreateGroupChatView';
import { GroupChatView } from './GroupChatView';

type InboxFilter = 'all' | 'groups' | 'likes' | 'members' | 'updates';

interface ActivityViewProps {
  profile: PublicProfile;
  onGoToFeed: () => void;
  onGoToMembers: () => void;
  onGoToProfile: () => void;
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

const FILTER_TABS: Array<{ id: InboxFilter; label: string }> = [
  { id: 'all', label: 'Ana' },
  { id: 'groups', label: 'Gruplar' },
  { id: 'likes', label: 'Beğeniler' },
  { id: 'members', label: 'Üyeler' },
  { id: 'updates', label: 'Paylaşımlar' },
];

export function ActivityView({
  profile,
  onGoToFeed,
  onGoToMembers,
  onGoToProfile,
}: ActivityViewProps) {
  const [myPosts, setMyPosts] = useState<PostItem[]>([]);
  const [publicPosts, setPublicPosts] = useState<PostItem[]>([]);
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [chats, setChats] = useState<GroupChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<InboxFilter>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [creatingGroup, setCreatingGroup] = useState(false);
  const [selectedChat, setSelectedChat] = useState<GroupChat | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [userList, memberList, allPosts, chatList] = await Promise.all([
          fetchUserPosts(profile.uid),
          fetchPublicMembers(),
          fetchPublicPosts('Tümü'),
          fetchUserChats(profile.uid).catch(() => [] as GroupChat[]),
        ]);
        if (!active) return;
        setMyPosts(userList);
        setMembers(memberList.filter((m) => m.uid !== profile.uid));
        setPublicPosts(allPosts.filter((p) => p.authorId !== profile.uid));
        setChats(chatList);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [profile.uid]);

  const likedPosts = useMemo(
    () => myPosts.filter((p) => p.likesCount > 0),
    [myPosts],
  );
  const totalLikes = useMemo(
    () => myPosts.reduce((sum, p) => sum + Math.max(0, p.likesCount), 0),
    [myPosts],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredChats = useMemo(() => {
    if (!normalizedQuery) return chats;
    return chats.filter(
      (c) =>
        c.name.toLowerCase().includes(normalizedQuery) ||
        c.lastMessageText.toLowerCase().includes(normalizedQuery),
    );
  }, [chats, normalizedQuery]);

  const filteredLikes = useMemo(() => {
    if (!normalizedQuery) return likedPosts;
    return likedPosts.filter(
      (p) =>
        p.content.toLowerCase().includes(normalizedQuery) ||
        p.category.toLowerCase().includes(normalizedQuery),
    );
  }, [likedPosts, normalizedQuery]);

  const filteredMembers = useMemo(() => {
    if (!normalizedQuery) return members;
    return members.filter(
      (m) =>
        m.displayName.toLowerCase().includes(normalizedQuery) ||
        m.username.toLowerCase().includes(normalizedQuery) ||
        m.location.toLowerCase().includes(normalizedQuery),
    );
  }, [members, normalizedQuery]);

  const filteredUpdates = useMemo(() => {
    if (!normalizedQuery) return publicPosts;
    return publicPosts.filter(
      (p) =>
        p.authorName.toLowerCase().includes(normalizedQuery) ||
        p.authorUsername.toLowerCase().includes(normalizedQuery) ||
        p.content.toLowerCase().includes(normalizedQuery) ||
        p.category.toLowerCase().includes(normalizedQuery),
    );
  }, [publicPosts, normalizedQuery]);

  if (selectedChat) {
    return (
      <GroupChatView
        chat={selectedChat}
        profile={profile}
        onBack={() => {
          setSelectedChat(null);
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

  const latestPublicPost = publicPosts[0] ?? null;

  const hasVisibleRows =
    activeFilter === 'all'
      ? true
      : activeFilter === 'groups'
        ? filteredChats.length > 0
        : activeFilter === 'likes'
          ? filteredLikes.length > 0
          : activeFilter === 'members'
            ? filteredMembers.length > 0
            : filteredUpdates.length > 0;

  return (
    <div className="bg-white border border-[#E6E6EE] rounded-2xl overflow-hidden">
      {/* Top Inbox Header (Create Group | Gelen kutusu | Search) */}
      <div className="px-4 h-14 flex items-center justify-between gap-2">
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
          className="w-9 h-9 flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-full transition-colors cursor-pointer shrink-0"
        >
          {searchOpen ? (
            <X className="w-[20px] h-[20px]" strokeWidth={2} />
          ) : (
            <Search className="w-[21px] h-[21px]" strokeWidth={1.9} />
          )}
        </button>
      </div>

      {/* Expandable Inline Search */}
      {searchOpen && (
        <div className="px-4 pb-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#8A889E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Grup, üye veya paylaşım ara..."
              autoFocus
              className="w-full h-10 pl-10 pr-3.5 text-sm bg-[#F5F5F9] border border-transparent focus:border-[#34237A] focus:bg-white rounded-xl outline-none transition-colors"
            />
          </div>
        </div>
      )}

      {/* Horizontal Avatar Strip (Your Profile + Real Community Members) */}
      <div className="px-4 pt-2 pb-4 flex items-start gap-3.5 overflow-x-auto">
        <button
          type="button"
          onClick={onGoToProfile}
          className="flex flex-col items-center gap-1.5 shrink-0 w-[68px] cursor-pointer group"
        >
          <div className="relative">
            <div className="p-[2px] rounded-full ring-1 ring-[#E6E6EE] group-hover:ring-[#34237A]/50 transition-colors">
              <Avatar
                name={profile.displayName}
                src={profile.photoURL}
                size="story"
              />
            </div>
            <span
              aria-hidden="true"
              className="absolute bottom-0 right-0 w-[22px] h-[22px] rounded-full bg-[#34237A] text-white ring-2 ring-white flex items-center justify-center text-sm font-bold leading-none"
            >
              +
            </span>
          </div>
          <span className="text-[11px] font-medium text-[#1E1B2E] truncate w-full text-center">
            Profilin
          </span>
        </button>

        {members.slice(0, 12).map((member) => (
          <button
            key={member.uid}
            type="button"
            onClick={onGoToMembers}
            className="flex flex-col items-center gap-1.5 shrink-0 w-[68px] cursor-pointer group"
          >
            <div className="p-[2px] rounded-full ring-1 ring-[#E6E6EE] group-hover:ring-[#34237A]/50 transition-colors">
              <Avatar
                name={member.displayName}
                src={member.photoURL}
                size="story"
              />
            </div>
            <span className="text-[11px] text-[#3B3750] truncate w-full text-center">
              {member.displayName}
            </span>
          </button>
        ))}
      </div>

      {/* Horizontal Filter Tabs */}
      <div className="px-4 pb-3 flex items-center gap-2 overflow-x-auto">
        {FILTER_TABS.map((tab) => {
          const isActive = activeFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveFilter(tab.id)}
              className={`h-8 px-4 rounded-lg text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#EFECFB] text-[#34237A]'
                  : 'bg-[#F5F5F9] text-[#1E1B2E] hover:bg-[#EBEBF2]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Inbox List Rows */}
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
      ) : !hasVisibleRows ? (
        <div className="px-6 py-12 text-center">
          <div className="w-12 h-12 rounded-full bg-[#F5F5F9] text-[#6B6880] flex items-center justify-center mx-auto mb-3">
            {activeFilter === 'groups' ? (
              <Users className="w-5 h-5" />
            ) : (
              <MessageSquare className="w-5 h-5" />
            )}
          </div>
          <p className="text-sm font-semibold text-[#1E1B2E] mb-1">
            {activeFilter === 'groups'
              ? 'Henüz grup sohbeti yok'
              : 'Gösterilecek kayıt yok'}
          </p>
          <p className="text-xs text-[#6B6880] mb-4">
            {normalizedQuery
              ? 'Aramana uygun bir sonuç bulunamadı.'
              : activeFilter === 'groups'
                ? 'Topluluk üyeleriyle yeni bir grup sohbeti başlat.'
                : 'Bu bölümde henüz bir hareket oluşmadı.'}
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
      ) : (
        <div className="divide-y divide-[#F2F2F6] pb-2">
          {/* Pinned Summary Row 1: Activity / Likes */}
          {activeFilter === 'all' && !normalizedQuery && (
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
              <ChevronRight className="w-4 h-4 text-[#A19FB2] shrink-0" />
            </button>
          )}

          {/* Pinned Summary Row 2: Community / Updates */}
          {activeFilter === 'all' && !normalizedQuery && (
            <button
              type="button"
              onClick={() => setActiveFilter('updates')}
              className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-[#FAFAFC] transition-colors text-left cursor-pointer"
            >
              <div className="w-12 h-12 rounded-full bg-[#1B1345] text-white flex items-center justify-center shrink-0">
                <Inbox className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[14px] font-semibold text-[#1E1B2E] truncate">
                  Topluluk bildirimleri
                </p>
                <p className="text-[13px] text-[#6B6880] truncate mt-0.5">
                  {latestPublicPost
                    ? `${latestPublicPost.authorName}: ${latestPublicPost.content}`
                    : 'Topluluktan son paylaşımlar'}
                </p>
              </div>
              {latestPublicPost && (
                <span className="text-[11px] text-[#8A889E] shrink-0 tabular-nums">
                  {formatRelativeTime(latestPublicPost.createdAt?.toMillis?.())}
                </span>
              )}
            </button>
          )}

          {/* Group Chat Rows */}
          {(activeFilter === 'all' || activeFilter === 'groups') &&
            filteredChats.map((chat) => (
              <button
                key={`chat-${chat.id}`}
                type="button"
                onClick={() => setSelectedChat(chat)}
                className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-[#FAFAFC] transition-colors text-left cursor-pointer"
              >
                <div className="w-12 h-12 rounded-full bg-[#EFECFB] text-[#34237A] flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] font-semibold text-[#1E1B2E] truncate">
                    {chat.name}
                  </p>
                  <p className="text-[13px] text-[#6B6880] truncate mt-0.5">
                    {chat.lastMessageText || `${chat.memberIds.length} üye · Sohbeti başlat`}
                  </p>
                </div>
                <span className="text-[11px] text-[#8A889E] shrink-0 tabular-nums">
                  {formatRelativeTime(chat.updatedAt?.toMillis?.())}
                </span>
              </button>
            ))}

          {/* Liked Posts Rows */}
          {(activeFilter === 'all' || activeFilter === 'likes') &&
            filteredLikes.map((post) => (
              <button
                key={`like-${post.id}`}
                type="button"
                onClick={onGoToProfile}
                className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-[#FAFAFC] transition-colors text-left cursor-pointer"
              >
                <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center shrink-0">
                  <Heart className="w-5 h-5 fill-rose-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] font-semibold text-[#1E1B2E] truncate">
                    Gönderin <span className="tabular-nums">{post.likesCount}</span> beğeni aldı
                  </p>
                  <p className="text-[13px] text-[#6B6880] truncate mt-0.5">
                    {post.content}
                  </p>
                </div>
                <span className="text-[11px] text-[#8A889E] shrink-0">
                  {formatRelativeTime(post.createdAt?.toMillis?.())}
                </span>
              </button>
            ))}

          {/* Community Members Rows */}
          {(activeFilter === 'all' || activeFilter === 'members') &&
            filteredMembers.map((member) => (
              <button
                key={`member-${member.uid}`}
                type="button"
                onClick={onGoToMembers}
                className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-[#FAFAFC] transition-colors text-left cursor-pointer"
              >
                <Avatar
                  name={member.displayName}
                  src={member.photoURL}
                  size="lg"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] font-semibold text-[#1E1B2E] truncate">
                    {member.displayName}
                  </p>
                  <p className="text-[13px] text-[#6B6880] truncate mt-0.5">
                    @{member.username}
                    {member.location ? ` · ${member.location}` : ''}
                  </p>
                </div>
                <span className="text-[11px] text-[#8A889E] shrink-0 tabular-nums">
                  {Math.max(0, member.postsCount)} gönderi
                </span>
              </button>
            ))}

          {/* Recent Public Posts Rows */}
          {activeFilter === 'updates' &&
            filteredUpdates.map((post) => (
              <button
                key={`post-${post.id}`}
                type="button"
                onClick={onGoToFeed}
                className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-[#FAFAFC] transition-colors text-left cursor-pointer"
              >
                <Avatar
                  name={post.authorName}
                  src={post.authorPhotoURL}
                  size="lg"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] font-semibold text-[#1E1B2E] truncate">
                    {post.authorName}
                  </p>
                  <p className="text-[13px] text-[#6B6880] truncate mt-0.5">
                    {post.content}
                  </p>
                </div>
                <span className="text-[11px] text-[#8A889E] shrink-0">
                  {formatRelativeTime(post.createdAt?.toMillis?.())}
                </span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
