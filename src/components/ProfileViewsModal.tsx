import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  Footprints,
  Loader2,
  Settings,
  X,
} from 'lucide-react';
import {
  createGroupChat,
  fetchFollowerIds,
  fetchFollowingIds,
  fetchProfileViews,
  fetchPublicMembers,
  fetchPublicPosts,
  fetchPublicStories,
  fetchUserChats,
  toggleFollowUser,
  updateProfileViewsEnabled,
} from '../services/socialService';
import type {
  GroupChat,
  PostItem,
  ProfileViewRecord,
  PublicProfile,
  StoryItem,
} from '../types';
import { Avatar } from './Avatar';
import { GroupChatView } from './GroupChatView';
import { StoryViewerModal } from './StoryViewerModal';

interface ProfileViewsModalProps {
  currentUser: PublicProfile;
  onClose: () => void;
  onProfileViewsEnabledChanged?: (enabled: boolean) => void;
  onFollowingChanged?: (followingIds: string[]) => void;
}

function formatViewedAgo(record: ProfileViewRecord): string {
  const ms = record.viewedAt?.toMillis?.();
  if (!ms) return 'Yeni';
  const diffSec = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return `${diffSec}sn önce`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}dk önce`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}sa önce`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}g önce`;
}

export function ProfileViewsModal({
  currentUser,
  onClose,
  onProfileViewsEnabledChanged,
  onFollowingChanged,
}: ProfileViewsModalProps) {
  const [enabled, setEnabled] = useState(currentUser.profileViewsEnabled !== false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savingSetting, setSavingSetting] = useState(false);

  const [views, setViews] = useState<ProfileViewRecord[]>([]);
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [followerIds, setFollowerIds] = useState<string[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [chats, setChats] = useState<GroupChat[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [busyFollowId, setBusyFollowId] = useState<string | null>(null);
  const [busyChatId, setBusyChatId] = useState<string | null>(null);
  const [activeChat, setActiveChat] = useState<GroupChat | null>(null);
  const [viewingStories, setViewingStories] = useState<StoryItem[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const onFollowingChangedRef = useRef(onFollowingChanged);
  onFollowingChangedRef.current = onFollowingChanged;

  useEffect(() => {
    setEnabled(currentUser.profileViewsEnabled !== false);
  }, [currentUser.profileViewsEnabled]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setLoadError(false);
      try {
        const [viewList, memberList, following, followers, storyList, postList, chatList] =
          await Promise.all([
            fetchProfileViews(currentUser.uid).catch(() => null),
            fetchPublicMembers().catch(() => [] as PublicProfile[]),
            fetchFollowingIds(currentUser.uid).catch(() => null),
            fetchFollowerIds(currentUser.uid).catch(() => [] as string[]),
            fetchPublicStories().catch(() => [] as StoryItem[]),
            fetchPublicPosts('Tümü').catch(() => [] as PostItem[]),
            fetchUserChats(currentUser.uid).catch(() => [] as GroupChat[]),
          ]);
        if (!active) return;
        if (viewList === null && following === null) {
          setLoadError(true);
          return;
        }
        const safeFollowing = following ?? [];
        setViews(viewList ?? []);
        setMembers(memberList.filter((m) => m.uid !== currentUser.uid));
        setFollowingIds(safeFollowing);
        setFollowerIds(followers);
        setStories(storyList);
        setPosts(postList);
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
  const membersById = useMemo(
    () => new Map(members.map((m) => [m.uid, m])),
    [members],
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

  const handleToggleSetting = async () => {
    if (savingSetting) return;
    const next = !enabled;
    setSavingSetting(true);
    setEnabled(next);
    try {
      await updateProfileViewsEnabled(currentUser.uid, next);
      onProfileViewsEnabledChanged?.(next);
      setToast(
        next
          ? 'Görüntüleyen geçmişi açıldı.'
          : 'Görüntüleyen geçmişi kapatıldı.',
      );
    } catch {
      setEnabled(!next);
      setToast('Ayar güncellenemedi. Lütfen tekrar deneyin.');
    } finally {
      setSavingSetting(false);
    }
  };

  const handleToggleFollow = async (targetUid: string, targetUsername: string) => {
    if (busyFollowId) return;
    const currentlyFollowing = followingSet.has(targetUid);
    setBusyFollowId(targetUid);
    try {
      const nextState = await toggleFollowUser({
        followerId: currentUser.uid,
        followingId: targetUid,
        currentlyFollowing,
      });
      setFollowingIds((prev) => {
        const next = nextState
          ? Array.from(new Set([...prev, targetUid]))
          : prev.filter((id) => id !== targetUid);
        onFollowingChanged?.(next);
        return next;
      });
      setToast(
        nextState
          ? `@${targetUsername} takip edilmeye başlandı.`
          : `@${targetUsername} takipten çıkıldı.`,
      );
    } catch {
      setToast('Takip durumu güncellenemedi.');
    } finally {
      setBusyFollowId(null);
    }
  };

  const handleOpenMessage = async (target: PublicProfile) => {
    if (busyChatId) return;
    setBusyChatId(target.uid);
    try {
      const existing = chats.find(
        (c) =>
          c.memberIds.length === 2 &&
          c.memberIds.includes(currentUser.uid) &&
          c.memberIds.includes(target.uid),
      );
      if (existing) {
        setActiveChat(existing);
        return;
      }
      const created = await createGroupChat({
        creator: currentUser,
        selectedMembers: [target],
        customName: '',
      });
      setChats((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
      setActiveChat(created);
    } catch {
      setToast('Sohbet başlatılamadı.');
    } finally {
      setBusyChatId(null);
    }
  };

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
      aria-label="Profil görüntülemeleri"
      className="fixed inset-0 z-50 bg-white sm:bg-black/45 flex items-center justify-center sm:p-4"
    >
      <div className="relative w-full h-full sm:h-[88vh] sm:max-w-[460px] bg-white sm:rounded-2xl sm:border sm:border-[#E6E6EE] sm:shadow-2xl flex flex-col overflow-hidden">
        {/* Header (matching IMG_2953) */}
        <div className="h-14 px-3 flex items-center justify-between shrink-0 bg-white border-b border-[#F2F2F6]">
          <button
            type="button"
            onClick={onClose}
            aria-label="Geri"
            className="w-10 h-10 flex items-center justify-center rounded-full text-[#12101A] hover:bg-[#F5F5F9] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" strokeWidth={2.2} />
          </button>

          <h1 className="text-[17px] font-bold text-[#12101A] tracking-tight">
            Profil görüntülemeleri
          </h1>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Görüntüleyenler ayarları"
            title="Ayarlar"
            className="w-10 h-10 flex items-center justify-center rounded-full text-[#12101A] hover:bg-[#F5F5F9] transition-colors cursor-pointer"
          >
            <Settings className="w-[22px] h-[22px]" strokeWidth={2} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          {loading ? (
            <div className="py-24 flex items-center justify-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#20C5D8] animate-pulse" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#FE2C55] animate-pulse [animation-delay:150ms]" />
            </div>
          ) : loadError ? (
            <div className="px-8 py-20 text-center flex flex-col items-center">
              <p className="text-[16px] font-bold text-[#12101A]">
                Görüntülemeler yüklenemedi
              </p>
              <p className="text-[13px] text-[#7B7891] mt-1.5 max-w-[260px]">
                Bağlantınızı kontrol edip tekrar deneyin.
              </p>
              <button
                type="button"
                onClick={() => setRetryTick((t) => t + 1)}
                className="mt-5 h-10 px-5 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-sm font-semibold cursor-pointer"
              >
                Tekrar dene
              </button>
            </div>
          ) : !enabled ? (
            <div className="px-8 py-20 text-center flex flex-col items-center">
              <div className="w-14 h-14 rounded-full bg-[#F4F4F8] text-[#7B7891] flex items-center justify-center mb-4">
                <Footprints className="w-6 h-6" />
              </div>
              <p className="text-[16px] font-bold text-[#12101A]">
                Görüntüleyen geçmişi kapalı
              </p>
              <p className="text-[13px] text-[#7B7891] mt-1.5 leading-relaxed max-w-[280px]">
                Profilinizi son 30 günde kimlerin görüntülediğini görmek için
                görüntüleyen geçmişini açabilirsiniz.
              </p>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="mt-5 h-10 px-5 rounded-full bg-[#20C5D8] hover:bg-[#19B1C3] text-white text-sm font-semibold cursor-pointer transition-colors"
              >
                Görüntüleyen geçmişini aç
              </button>
            </div>
          ) : views.length === 0 ? (
            <div className="px-8 py-20 text-center flex flex-col items-center">
              <div className="w-14 h-14 rounded-full bg-[#F4F4F8] text-[#7B7891] flex items-center justify-center mb-4">
                <Footprints className="w-6 h-6" />
              </div>
              <p className="text-[16px] font-bold text-[#12101A]">
                Henüz profil görüntülemesi yok
              </p>
              <p className="text-[13px] text-[#7B7891] mt-1.5 leading-relaxed max-w-[280px]">
                Son 30 gün içinde profilinizi ziyaret eden Orbit Sohbet üyeleri
                burada listelenir.
              </p>
            </div>
          ) : (
            <div className="px-4 py-2 space-y-1">
              {views.map((record) => {
                const liveMember = membersById.get(record.viewerId);
                const displayName = liveMember?.displayName || record.viewerName;
                const username = liveMember?.username || record.viewerUsername;
                const photoURL = liveMember?.photoURL ?? record.viewerPhotoURL;
                const isFollowing = followingSet.has(record.viewerId);
                const followsBack = followerSet.has(record.viewerId);
                const isBusyFollow = busyFollowId === record.viewerId;
                const isBusyChat = busyChatId === record.viewerId;
                const memberStories = storiesByAuthor.get(record.viewerId) ?? [];

                const targetProfile: PublicProfile | null = liveMember ?? null;

                return (
                  <div
                    key={record.viewerId}
                    className="py-2.5 flex items-center gap-3"
                  >
                    {/* Avatar with optional cyan-green story ring (matching IMG_2953) */}
                    <button
                      type="button"
                      onClick={() => {
                        if (memberStories.length > 0) setViewingStories(memberStories);
                      }}
                      className={`shrink-0 rounded-full ${
                        memberStories.length > 0
                          ? 'p-[2.5px] bg-gradient-to-tr from-[#22C1F1] via-[#20C5D8] to-[#10B981] cursor-pointer'
                          : 'cursor-default'
                      }`}
                    >
                      <div className="rounded-full bg-white p-[1.5px]">
                        <Avatar
                          name={displayName}
                          src={photoURL}
                          size="story"
                        />
                      </div>
                    </button>

                    <div className="flex-1 min-w-0">
                      <p className="text-[15px] font-bold text-[#12101A] truncate leading-snug">
                        {displayName}
                      </p>
                      <p className="text-[12px] text-[#8A889E] truncate leading-snug">
                        @{username} · {formatViewedAgo(record)}
                      </p>
                    </div>

                    {isFollowing && targetProfile ? (
                      <button
                        type="button"
                        disabled={isBusyChat}
                        onClick={() => void handleOpenMessage(targetProfile)}
                        className="h-9 min-w-[96px] px-4 rounded-full bg-[#F1F1F3] hover:bg-[#E5E5EA] text-[#12101A] text-[13px] font-semibold flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 shrink-0"
                      >
                        {isBusyChat ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          'Mesaj'
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusyFollow}
                        onClick={() => void handleToggleFollow(record.viewerId, username)}
                        className="h-9 min-w-[100px] px-4 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-[13px] font-semibold flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 shrink-0"
                      >
                        {isBusyFollow ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : followsBack ? (
                          'Geri takip et'
                        ) : (
                          'Takip Et'
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Toast Pill */}
        {toast && (
          <div
            role="status"
            className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[80] px-4 py-2 rounded-full bg-[#12101A] text-white text-xs font-semibold shadow-lg whitespace-nowrap"
          >
            {toast}
          </div>
        )}
      </div>

      {/* Görüntüleyenler Settings Bottom Sheet (matching IMG_2951) */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/45 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[420px] bg-white rounded-t-3xl sm:rounded-2xl px-5 pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))] shadow-2xl"
          >
            <div className="relative flex items-center justify-center mb-6">
              <h2 className="text-[17px] font-bold text-[#12101A]">
                Görüntüleyenler
              </h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Kapat"
                className="w-8 h-8 rounded-full hover:bg-[#F5F5F9] flex items-center justify-center absolute right-0 cursor-pointer"
              >
                <X className="w-5 h-5 text-[#12101A]" strokeWidth={2.2} />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-[16px] font-medium text-[#12101A]">
                Görüntüleyen geçmişi
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label="Görüntüleyen geçmişi"
                disabled={savingSetting}
                onClick={() => void handleToggleSetting()}
                className={`relative w-[52px] h-[30px] rounded-full transition-colors cursor-pointer disabled:opacity-60 shrink-0 ${
                  enabled ? 'bg-[#20C5D8]' : 'bg-[#D4D4DC]'
                }`}
              >
                <span
                  className={`absolute top-[3px] left-[3px] w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${
                    enabled ? 'translate-x-[22px]' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <p className="mt-3.5 text-[13px] text-[#7B7891] leading-relaxed">
              Profilinizi son 30 gün içinde kimlerin görüntülediğini ve
              gönderilerinizi gönderi tarihinden itibaren 7 gün içinde hangi
              takipçilerin görüntülediğini görün. Diğerleri bu ayarı
              etkinleştirmişse onlar da sizin profillerini veya gönderilerini
              görüntülediğinizi görecekler.
            </p>
          </div>
        </div>
      )}

      {/* Story Viewer */}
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
