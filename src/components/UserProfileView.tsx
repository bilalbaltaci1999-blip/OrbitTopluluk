import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Bell,
  BellOff,
  BellRing,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Flag,
  Forward,
  Heart,
  Info,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  MessageSquare,
  QrCode,
  Search,
  Send,
  Share,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  FollowRelation,
  GroupChat,
  PostItem,
  PublicProfile,
  StoryHighlight,
} from '../types';
import { mapFirestoreError } from '../lib/firestoreErrors';
import {
  loadBlockedMemberIds,
  loadMemberNotificationPrefs,
  saveMemberNotificationPrefs,
  setMemberBlocked,
  type MemberNotificationPrefs,
  type NotificationLevel,
} from '../lib/memberPrefs';
import { getProfileBannerPreset } from '../lib/profileBanners';
import { getStoryThemeClass } from '../lib/storyThemes';
import {
  fetchFollowerRelations,
  fetchFollowingRelations,
  fetchPublicMembers,
  fetchUserHighlights,
  fetchUserLikedPostIds,
  fetchUserPosts,
  followMember,
  getOrCreateDirectChat,
  recordProfileView,
  sendChatMessage,
  submitPostReport,
  togglePostLike,
  unfollowMember,
} from '../services/socialService';
import { Avatar } from './Avatar';
import { ProfileLinksList } from './ProfileLinks';
import { GroupChatView } from './GroupChatView';
import { PostCard } from './PostCard';
import { ProfileQrModal } from './ProfileQrModal';

type ProfileContentTab = 'posts' | 'highlights' | 'popular';
type PostSort = 'newest' | 'oldest' | 'likes';

interface UserProfileViewProps {
  currentUser: PublicProfile;
  targetUser: PublicProfile;
  members?: PublicProfile[];
  initialFollowing?: FollowRelation[];
  initialFollowers?: FollowRelation[];
  isFollowingOverride?: boolean;
  onFollowStateChanged?: (targetUid: string, nextFollowing: boolean) => void;
  onOpenFindPeople?: () => void;
  onClose: () => void;
}

const NOTIFICATION_LEVELS: Array<{ id: NotificationLevel; label: string }> = [
  { id: 'all', label: 'Tümü' },
  { id: 'personalized', label: 'Kişiselleştirilmiş' },
  { id: 'none', label: 'Yok' },
];

const REPORT_REASONS = [
  'Spam veya taklit hesap',
  'Taciz veya zorbalık',
  'Uygunsuz içerik veya davranış',
  'Dolandırıcılık şüphesi',
];

function formatCompactCount(num: number): string {
  const safe = Math.max(0, num);
  if (safe >= 1_000_000) {
    return `${(safe / 1_000_000).toFixed(1).replace('.', ',')} Mn`;
  }
  if (safe >= 1_000) {
    return `${(safe / 1_000).toFixed(1).replace('.', ',')} B`;
  }
  return safe.toLocaleString('tr-TR');
}

export function UserProfileView({
  currentUser,
  targetUser,
  members: initialMembers,
  initialFollowing,
  initialFollowers,
  isFollowingOverride,
  onFollowStateChanged,
  onOpenFindPeople,
  onClose,
}: UserProfileViewProps) {
  const isOwnProfile = currentUser.uid === targetUser.uid;
  const [activeUser, setActiveUser] = useState<PublicProfile>(targetUser);
  const [members, setMembers] = useState<PublicProfile[]>(() => initialMembers ?? []);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [highlights, setHighlights] = useState<StoryHighlight[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [followingIds, setFollowingIds] = useState<Set<string>>(
    () => new Set((initialFollowing ?? []).map((r) => r.followingId)),
  );
  const [followerIds, setFollowerIds] = useState<Set<string>>(
    () => new Set((initialFollowers ?? []).map((r) => r.followerId)),
  );
  const [followBusyUid, setFollowBusyUid] = useState<string | null>(null);
  const [startingChat, setStartingChat] = useState(false);
  const [activeChat, setActiveChat] = useState<GroupChat | null>(null);

  // Suggested strip & tabs
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [suggestionsInfoOpen, setSuggestionsInfoOpen] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<ProfileContentTab>('posts');
  const [postSort, setPostSort] = useState<PostSort>('newest');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [selectedPost, setSelectedPost] = useState<PostItem | null>(null);

  // Notification sheet (Screenshots 1 & 2)
  const [notifSheetOpen, setNotifSheetOpen] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState<MemberNotificationPrefs>(() =>
    loadMemberNotificationPrefs(currentUser.uid, targetUser.uid),
  );

  // Share sheet (Screenshot 5)
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [shareSearchOpen, setShareSearchOpen] = useState(false);
  const [shareSearch, setShareSearch] = useState('');
  const [sendingShareUid, setSendingShareUid] = useState<string | null>(null);
  const [sentShareUids, setSentShareUids] = useState<Set<string>>(new Set());
  const [reportOpen, setReportOpen] = useState(false);
  const [submittingReport, setSubmittingReport] = useState(false);

  // Block & QR
  const [blocked, setBlocked] = useState<boolean>(() =>
    loadBlockedMemberIds(currentUser.uid).has(targetUser.uid),
  );
  const [qrOpen, setQrOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setActiveUser(targetUser);
    setNotifPrefs(loadMemberNotificationPrefs(currentUser.uid, targetUser.uid));
    setBlocked(loadBlockedMemberIds(currentUser.uid).has(targetUser.uid));
    setSuggestionsOpen(false);
    setActiveTab('posts');
    setSelectedPost(null);
    setSentShareUids(new Set());
  }, [currentUser.uid, targetUser]);

  useEffect(() => {
    if (typeof isFollowingOverride === 'boolean') {
      setFollowingIds((prev) => {
        const next = new Set(prev);
        if (isFollowingOverride) next.add(activeUser.uid);
        else next.delete(activeUser.uid);
        return next;
      });
    }
  }, [isFollowingOverride, activeUser.uid]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (activeChat) return;
      if (qrOpen) {
        setQrOpen(false);
      } else if (selectedPost) {
        setSelectedPost(null);
      } else if (shareSheetOpen) {
        if (reportOpen) setReportOpen(false);
        else setShareSheetOpen(false);
      } else if (notifSheetOpen) {
        setNotifSheetOpen(false);
      } else if (sortMenuOpen) {
        setSortMenuOpen(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeChat, qrOpen, selectedPost, shareSheetOpen, reportOpen, notifSheetOpen, sortMenuOpen, onClose]);

  useEffect(() => {
    if (initialFollowing) {
      setFollowingIds(new Set(initialFollowing.map((r) => r.followingId)));
    }
  }, [initialFollowing]);

  useEffect(() => {
    if (initialFollowers) {
      setFollowerIds(new Set(initialFollowers.map((r) => r.followerId)));
    }
  }, [initialFollowers]);

  useEffect(() => {
    let active = true;
    const needFollowing = !initialFollowing;
    const needFollowers = !initialFollowers;
    if (!needFollowing && !needFollowers) return;

    const loadRelations = async () => {
      const [followingList, followerList] = await Promise.all([
        needFollowing
          ? fetchFollowingRelations(currentUser.uid).catch(() => null)
          : Promise.resolve(null),
        needFollowers
          ? fetchFollowerRelations(currentUser.uid).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (!active) return;
      if (followingList) {
        setFollowingIds(new Set(followingList.map((r) => r.followingId)));
      }
      if (followerList) {
        setFollowerIds(new Set(followerList.map((r) => r.followerId)));
      }
    };
    void loadRelations();
    return () => {
      active = false;
    };
  }, [currentUser.uid, initialFollowing, initialFollowers]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    if (!isOwnProfile) {
      void recordProfileView(currentUser, activeUser.uid);
    }

    const load = async () => {
      try {
        const [postList, highlightList, memberList] = await Promise.all([
          fetchUserPosts(activeUser.uid),
          fetchUserHighlights(activeUser.uid).catch(() => [] as StoryHighlight[]),
          initialMembers && initialMembers.length > 0
            ? Promise.resolve(initialMembers)
            : fetchPublicMembers().catch(() => [] as PublicProfile[]),
        ]);
        if (!active) return;
        setPosts(postList);
        setHighlights(highlightList);
        setMembers(memberList.filter((m) => m.uid !== currentUser.uid));
        if (postList.length > 0) {
          const liked = await fetchUserLikedPostIds(
            postList.map((p) => p.id),
            currentUser.uid,
          ).catch(() => new Set<string>());
          if (active) setLikedIds(liked);
        } else {
          setLikedIds(new Set());
        }
      } catch (err) {
        if (active) {
          setError(mapFirestoreError(err, 'Profil yüklenemedi. Lütfen tekrar deneyin.'));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [activeUser.uid, currentUser, isOwnProfile, initialMembers]);

  const isFollowingTarget = followingIds.has(activeUser.uid);
  const isTargetFollower = followerIds.has(activeUser.uid);
  const totalLikes = useMemo(
    () => posts.reduce((sum, p) => sum + Math.max(0, p.likesCount), 0),
    [posts],
  );

  const sortedPosts = useMemo(() => {
    const list = [...posts];
    if (postSort === 'oldest') {
      list.sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
    } else if (postSort === 'likes') {
      list.sort((a, b) => b.likesCount - a.likesCount);
    } else {
      list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
    }
    return list;
  }, [posts, postSort]);

  const popularPosts = useMemo(
    () => [...posts].sort((a, b) => b.likesCount - a.likesCount),
    [posts],
  );

  const suggestedAccounts = useMemo(() => {
    return members
      .filter((m) => m.uid !== activeUser.uid && !dismissedIds.has(m.uid))
      .sort((a, b) => {
        const aFol = followingIds.has(a.uid) ? 1 : 0;
        const bFol = followingIds.has(b.uid) ? 1 : 0;
        if (aFol !== bFol) return aFol - bFol;
        return b.postsCount - a.postsCount;
      })
      .slice(0, 12);
  }, [members, activeUser.uid, dismissedIds, followingIds]);

  const shareMembers = useMemo(() => {
    const q = shareSearch.trim().toLowerCase();
    const list = members.filter((m) => m.uid !== currentUser.uid);
    if (!q) return list.slice(0, 18);
    return list
      .filter(
        (m) =>
          m.displayName.toLowerCase().includes(q) ||
          m.username.toLowerCase().includes(q),
      )
      .slice(0, 18);
  }, [members, currentUser.uid, shareSearch]);

  const bannerPreset = getProfileBannerPreset(activeUser.bannerURL);
  const hasCustomBanner = Boolean(activeUser.bannerURL && !bannerPreset);

  const profileUrl =
    typeof window !== 'undefined' && window.location.origin
      ? `${window.location.origin}/@${activeUser.username}`
      : `https://orbit-topluluk.vercel.app/@${activeUser.username}`;
  const shareText = `${activeUser.displayName} (@${activeUser.username}) profiline göz at!\n${profileUrl}`;

  const notificationsActive =
    isFollowingTarget && (notifPrefs.posts !== 'none' || notifPrefs.live !== 'none');

  const handleToggleFollow = async (target: PublicProfile) => {
    if (followBusyUid || target.uid === currentUser.uid) return;
    setFollowBusyUid(target.uid);
    const currentlyFollowing = followingIds.has(target.uid);
    try {
      if (currentlyFollowing) {
        await unfollowMember(currentUser.uid, target.uid);
        setFollowingIds((prev) => {
          const next = new Set(prev);
          next.delete(target.uid);
          return next;
        });
        onFollowStateChanged?.(target.uid, false);
        setToast(`${target.displayName} takipten çıkarıldı.`);
      } else {
        await followMember(currentUser.uid, target.uid);
        setFollowingIds((prev) => {
          const next = new Set(prev);
          next.add(target.uid);
          return next;
        });
        onFollowStateChanged?.(target.uid, true);
        setToast(`${target.displayName} takip ediliyor.`);
      }
    } catch (err) {
      if (!currentlyFollowing) {
        try {
          const fresh = await fetchFollowingRelations(currentUser.uid);
          const freshSet = new Set(fresh.map((r) => r.followingId));
          setFollowingIds(freshSet);
          if (freshSet.has(target.uid)) {
            onFollowStateChanged?.(target.uid, true);
            setToast(`${target.displayName} zaten takip ediliyor.`);
            return;
          }
        } catch {
          // Fall through to mapped error toast
        }
      }
      setToast(mapFirestoreError(err, 'Takip işlemi tamamlanamadı.'));
    } finally {
      setFollowBusyUid(null);
    }
  };

  const handleStartMessage = async () => {
    if (startingChat || isOwnProfile) return;
    setStartingChat(true);
    try {
      const chat = await getOrCreateDirectChat(currentUser, activeUser);
      setActiveChat(chat);
    } catch {
      setToast('Sohbet başlatılamadı.');
    } finally {
      setStartingChat(false);
    }
  };

  const handleToggleLike = async (post: PostItem) => {
    const currentlyLiked = likedIds.has(post.id);
    const nextLiked = await togglePostLike({
      postId: post.id,
      uid: currentUser.uid,
      currentlyLiked,
    });
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (nextLiked) next.add(post.id);
      else next.delete(post.id);
      return next;
    });
    const updater = (item: PostItem) =>
      item.id === post.id
        ? { ...item, likesCount: Math.max(0, item.likesCount + (nextLiked ? 1 : -1)) }
        : item;
    setPosts((prev) => prev.map(updater));
    setSelectedPost((prev) => (prev ? updater(prev) : prev));
  };

  const handleUpdateNotifPref = (
    field: keyof MemberNotificationPrefs,
    value: NotificationLevel,
  ) => {
    const next = saveMemberNotificationPrefs(currentUser.uid, activeUser.uid, {
      [field]: value,
    });
    setNotifPrefs(next);
    setToast('Bildirim tercihi güncellendi.');
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(profileUrl);
      setToast('Profil bağlantısı kopyalandı.');
    } catch {
      setToast('Bağlantı kopyalanamadı.');
    }
    setShareSheetOpen(false);
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${activeUser.displayName} — Orbit Sohbet`,
          text: shareText,
          url: profileUrl,
        });
        setShareSheetOpen(false);
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyLink();
  };

  const handleSendProfileToMember = async (recipient: PublicProfile) => {
    if (sendingShareUid || sentShareUids.has(recipient.uid)) return;
    setSendingShareUid(recipient.uid);
    try {
      const chat = await getOrCreateDirectChat(currentUser, recipient);
      await sendChatMessage({
        chatId: chat.id,
        sender: currentUser,
        text: `Profil paylaştı: ${activeUser.displayName} (@${activeUser.username})\n${profileUrl}`,
      });
      setSentShareUids((prev) => {
        const next = new Set(prev);
        next.add(recipient.uid);
        return next;
      });
      setToast(`${recipient.displayName} kişisine gönderildi.`);
    } catch {
      setToast('Profil gönderilemedi.');
    } finally {
      setSendingShareUid(null);
    }
  };

  const handleToggleBlock = () => {
    const next = setMemberBlocked(currentUser.uid, activeUser.uid, !blocked);
    setBlocked(next);
    setShareSheetOpen(false);
    setToast(next ? `${activeUser.displayName} engellendi.` : 'Engel kaldırıldı.');
  };

  const handleSubmitProfileReport = async (reason: string) => {
    if (submittingReport) return;
    setSubmittingReport(true);
    try {
      if (posts.length > 0) {
        await submitPostReport({
          postId: posts[0].id,
          reporterId: currentUser.uid,
          reason: `Profil: ${reason}`,
        });
      }
      setReportOpen(false);
      setShareSheetOpen(false);
      setToast('Bildiriminiz alındı. Teşekkürler.');
    } catch {
      setToast('Bildirim gönderilemedi.');
    } finally {
      setSubmittingReport(false);
    }
  };

  if (activeChat) {
    return (
      <div className="fixed inset-0 z-[90] bg-white">
        <GroupChatView
          chat={activeChat}
          profile={currentUser}
          members={members}
          onBack={() => setActiveChat(null)}
          onChatUpdated={(updated) => setActiveChat(updated)}
        />
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${activeUser.displayName} profili`}
      className="fixed inset-0 z-[65] bg-white flex flex-col"
    >
      {toast && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[120] px-4 py-2 rounded-full bg-[#12101A] text-white text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}

      {/* Top Navigation Bar (matching Screenshot 4) */}
      <header className="shrink-0 bg-white border-b border-[#F3F3F7]">
        <div className="max-w-[960px] mx-auto h-14 px-2.5 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            aria-label="Geri"
            className="w-10 h-10 rounded-full hover:bg-[#F5F5F9] flex items-center justify-center text-[#12101A] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-6 h-6" strokeWidth={2} />
          </button>

          <div className="min-w-0 px-2 text-center">
            <p className="text-[14px] font-bold text-[#12101A] truncate opacity-0 sm:opacity-100">
              {activeUser.displayName}
            </p>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {!isOwnProfile && (
              <button
                type="button"
                onClick={() => setNotifSheetOpen(true)}
                aria-label="Bildirim ayarları"
                title="Bildirim ayarları"
                className="w-10 h-10 rounded-full hover:bg-[#F5F5F9] flex items-center justify-center text-[#12101A] transition-colors cursor-pointer"
              >
                {isFollowingTarget && notifPrefs.posts === 'none' && notifPrefs.live === 'none' ? (
                  <BellOff className="w-[21px] h-[21px] text-[#7B7891]" strokeWidth={2} />
                ) : notificationsActive ? (
                  <BellRing className="w-[21px] h-[21px] text-[#FE2C55]" strokeWidth={2} />
                ) : (
                  <Bell className="w-[21px] h-[21px]" strokeWidth={2} />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setReportOpen(false);
                setShareSheetOpen(true);
              }}
              aria-label="Profili paylaş"
              title="Profili paylaş"
              className="w-10 h-10 rounded-full hover:bg-[#F5F5F9] flex items-center justify-center text-[#12101A] transition-colors cursor-pointer"
            >
              <Forward className="w-[22px] h-[22px]" strokeWidth={2} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto pb-12">
        <div className="max-w-[960px] mx-auto">
          {/* Optional Subtle Banner Strip if user configured one */}
          {(hasCustomBanner || bannerPreset) && (
            <div className="relative h-28 sm:h-36 overflow-hidden">
              {hasCustomBanner ? (
                <img
                  src={activeUser.bannerURL}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className={`w-full h-full ${bannerPreset?.className ?? ''}`} />
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-black/5 to-white/25" />
            </div>
          )}

          {/* Profile Header Section */}
          <div className="px-4 flex flex-col items-center text-center">
            <div
              className={`rounded-full p-1 bg-white shadow-sm ${
                hasCustomBanner || bannerPreset ? '-mt-12 relative z-10' : 'mt-5'
              }`}
            >
              <Avatar name={activeUser.displayName} src={activeUser.photoURL} size="xl" />
            </div>

            <h1 className="mt-2.5 font-display text-[20px] font-bold text-[#12101A] tracking-tight leading-snug">
              {activeUser.displayName}
            </h1>
            <p className="text-[13.5px] font-mono text-[#7B7891] mt-0.5">
              @{activeUser.username}
            </p>

            {/* 3-Column Stats Strip */}
            <div className="mt-4 flex items-center justify-center divide-x divide-[#EAEAEF]">
              <div className="px-5 sm:px-7">
                <p className="font-display text-[18px] font-bold text-[#12101A] tabular-nums leading-tight">
                  {formatCompactCount(posts.length || activeUser.postsCount)}
                </p>
                <p className="text-[12px] text-[#7B7891] mt-0.5">Gönderi</p>
              </div>
              <div className="px-5 sm:px-7">
                <p className="font-display text-[18px] font-bold text-[#12101A] tabular-nums leading-tight">
                  {formatCompactCount(totalLikes)}
                </p>
                <p className="text-[12px] text-[#7B7891] mt-0.5">Beğeniler</p>
              </div>
              <div className="px-5 sm:px-7">
                <p className="font-display text-[18px] font-bold text-[#12101A] tabular-nums leading-tight">
                  {formatCompactCount(highlights.length)}
                </p>
                <p className="text-[12px] text-[#7B7891] mt-0.5">Öne Çıkan</p>
              </div>
            </div>

            {/* Action Buttons Row */}
            {!isOwnProfile && (
              <div className="mt-4 flex items-center justify-center gap-2">
                {blocked ? (
                  <button
                    type="button"
                    onClick={handleToggleBlock}
                    className="h-11 px-7 rounded-full bg-[#F1F1F4] hover:bg-[#E6E6EC] text-[14.5px] font-semibold text-[#12101A] cursor-pointer transition-colors"
                  >
                    Engeli kaldır
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={followBusyUid === activeUser.uid}
                      onClick={() => void handleToggleFollow(activeUser)}
                      className={`h-11 min-w-[146px] px-6 rounded-full text-[15px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                        isFollowingTarget
                          ? 'bg-[#F1F1F4] hover:bg-[#E5E5EB] text-[#12101A]'
                          : 'bg-[#FE2C55] hover:bg-[#E4254B] text-white'
                      }`}
                    >
                      {followBusyUid === activeUser.uid ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isFollowingTarget ? (
                        isTargetFollower ? (
                          'Arkadaşlar'
                        ) : (
                          'Takip ediliyor'
                        )
                      ) : isTargetFollower ? (
                        'Geri takip et'
                      ) : (
                        'Takip Et'
                      )}
                    </button>

                    {isFollowingTarget && (
                      <button
                        type="button"
                        disabled={startingChat}
                        onClick={() => void handleStartMessage()}
                        className="h-11 px-5 rounded-full bg-[#F1F1F4] hover:bg-[#E5E5EB] text-[14.5px] font-semibold text-[#12101A] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
                      >
                        {startingChat ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <MessageSquare className="w-4 h-4" />
                        )}
                        Mesaj
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSuggestionsOpen((prev) => !prev)}
                      aria-label="Önerilen hesapları göster"
                      className="w-11 h-11 rounded-full bg-[#F1F1F4] hover:bg-[#E5E5EB] flex items-center justify-center text-[#12101A] transition-colors cursor-pointer shrink-0"
                    >
                      {suggestionsOpen ? (
                        <ChevronUp className="w-5 h-5" />
                      ) : (
                        <ChevronDown className="w-5 h-5" />
                      )}
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Blocked Banner */}
            {blocked && (
              <p className="mt-3 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200/80 text-[12.5px] text-amber-800">
                Bu kullanıcıyı engellediniz. Tekrar etkileşime geçmek için engeli kaldırın.
              </p>
            )}

            {/* Bio */}
            {activeUser.bio && (
              <p className="mt-3.5 text-[14px] text-[#2F2B43] leading-relaxed max-w-[460px] break-words">
                {activeUser.bio}
              </p>
            )}
            <ProfileLinksList profile={activeUser} />
          </div>

          {/* Expandable Önerilen hesaplar Carousel (Screenshot 3) */}
          {suggestionsOpen && suggestedAccounts.length > 0 && (
            <section className="mt-6 px-3.5 sm:px-5">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-1.5">
                  <h2 className="text-[14px] font-bold text-[#12101A]">
                    Önerilen hesaplar
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSuggestionsInfoOpen((p) => !p)}
                    aria-label="Öneriler hakkında bilgi"
                    className="text-[#8A889E] hover:text-[#12101A] cursor-pointer"
                  >
                    <Info className="w-3.5 h-3.5" />
                  </button>
                </div>
                {onOpenFindPeople && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenFindPeople();
                    }}
                    className="inline-flex items-center gap-0.5 text-[13px] font-semibold text-[#5A576C] hover:text-[#12101A] cursor-pointer"
                  >
                    Tümünü görüntüle
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>

              {suggestionsInfoOpen && (
                <p className="mb-2.5 px-3 py-2 rounded-xl bg-[#F4F4F7] text-[12px] text-[#5A576C]">
                  Henüz takip etmediğiniz aktif topluluk üyeleri burada listelenir.
                </p>
              )}

              <div className="flex items-stretch gap-2.5 overflow-x-auto pb-2 no-scrollbar">
                {suggestedAccounts.map((m) => {
                  const isFol = followingIds.has(m.uid);
                  const isBusy = followBusyUid === m.uid;
                  return (
                    <div
                      key={m.uid}
                      className="relative w-[138px] shrink-0 bg-[#F7F7F9] border border-[#EEEEF4] rounded-xl p-3 flex flex-col items-center text-center"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setDismissedIds((prev) => {
                            const next = new Set(prev);
                            next.add(m.uid);
                            return next;
                          })
                        }
                        aria-label={`${m.displayName} önerisini gizle`}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full hover:bg-[#E7E7EE] flex items-center justify-center text-[#7B7891] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveUser(m)}
                        className="flex flex-col items-center w-full cursor-pointer mt-1"
                      >
                        <Avatar name={m.displayName} src={m.photoURL} size="lg" />
                        <p className="mt-2 text-[13px] font-bold text-[#12101A] truncate w-full">
                          {m.displayName}
                        </p>
                        <p className="text-[11.5px] text-[#7B7891] truncate w-full tabular-nums mt-0.5">
                          {followerIds.has(m.uid)
                            ? 'Sizi takip ediyor'
                            : `${Math.max(0, m.postsCount)} gönderi`}
                        </p>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleFollow(m)}
                        className={`mt-3 w-full h-8 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer disabled:opacity-60 inline-flex items-center justify-center ${
                          isFol
                            ? 'bg-[#E6E6EE] text-[#12101A]'
                            : 'bg-[#FE2C55] hover:bg-[#E4254B] text-white'
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isFol ? (
                          'Takipte'
                        ) : (
                          'Takip Et'
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Profile Content Tabs (Screenshot 4) */}
          <div className="mt-6 border-b border-[#EFEFF5] grid grid-cols-3">
            <div className="relative flex items-center justify-center">
              <button
                type="button"
                onClick={() => {
                  if (activeTab === 'posts') setSortMenuOpen((p) => !p);
                  else {
                    setActiveTab('posts');
                    setSortMenuOpen(false);
                  }
                }}
                aria-label="Gönderiler"
                className={`h-11 px-4 inline-flex items-center gap-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'posts'
                    ? 'border-[#12101A] text-[#12101A]'
                    : 'border-transparent text-[#8A889E] hover:text-[#12101A]'
                }`}
              >
                <SlidersHorizontal className="w-[19px] h-[19px]" strokeWidth={2.1} />
                {activeTab === 'posts' && <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {sortMenuOpen && activeTab === 'posts' && (
                <div className="absolute top-12 left-1/2 -translate-x-1/2 z-30 w-44 bg-white border border-[#E6E6EE] rounded-xl shadow-xl py-1.5">
                  {(
                    [
                      ['newest', 'En yeni'],
                      ['oldest', 'En eski'],
                      ['likes', 'En çok beğenilen'],
                    ] as Array<[PostSort, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setPostSort(id);
                        setSortMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-[13px] font-medium text-[#12101A] hover:bg-[#F5F5F9] flex items-center justify-between cursor-pointer"
                    >
                      <span>{label}</span>
                      {postSort === id && <Check className="w-3.5 h-3.5 text-[#FE2C55]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveTab('highlights');
                setSortMenuOpen(false);
              }}
              aria-label="Öne çıkanlar"
              className={`h-11 inline-flex items-center justify-center border-b-2 transition-colors cursor-pointer ${
                activeTab === 'highlights'
                  ? 'border-[#12101A] text-[#12101A]'
                  : 'border-transparent text-[#8A889E] hover:text-[#12101A]'
              }`}
            >
              <Bookmark className="w-[19px] h-[19px]" strokeWidth={2.1} />
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('popular');
                setSortMenuOpen(false);
              }}
              aria-label="En beğenilenler"
              className={`h-11 inline-flex items-center justify-center border-b-2 transition-colors cursor-pointer ${
                activeTab === 'popular'
                  ? 'border-[#12101A] text-[#12101A]'
                  : 'border-transparent text-[#8A889E] hover:text-[#12101A]'
              }`}
            >
              <Heart className="w-[19px] h-[19px]" strokeWidth={2.1} />
            </button>
          </div>

          {/* Content Area */}
          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#7B7891]">
              <Loader2 className="w-4 h-4 animate-spin text-[#34237A]" />
              <span>Yükleniyor...</span>
            </div>
          ) : error ? (
            <div className="mx-4 mt-6 p-5 rounded-2xl bg-red-50 border border-red-200/80 text-center space-y-2">
              <AlertCircle className="w-5 h-5 text-red-600 mx-auto" />
              <p className="text-[13px] text-red-800">{error}</p>
            </div>
          ) : activeTab === 'highlights' ? (
            highlights.length === 0 ? (
              <div className="py-16 text-center px-6">
                <Sparkles className="w-8 h-8 text-[#C5C3D4] mx-auto mb-2" />
                <p className="text-[14px] font-semibold text-[#12101A]">
                  Henüz öne çıkan hikâye yok
                </p>
                <p className="text-[12.5px] text-[#7B7891] mt-1">
                  {activeUser.displayName} henüz öne çıkan bir hikâye eklemedi.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-1 p-1">
                {highlights.map((item) => (
                  <div
                    key={item.id}
                    className={`relative aspect-[3/4] rounded-md overflow-hidden p-3 flex flex-col justify-end ${getStoryThemeClass(item.coverTheme)}`}
                  >
                    {item.coverImageURL && (
                      <img
                        src={item.coverImageURL}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />
                    <p className="relative z-10 text-[12px] font-semibold text-white truncate">
                      {item.title}
                    </p>
                  </div>
                ))}
              </div>
            )
          ) : (activeTab === 'posts' ? sortedPosts : popularPosts).length === 0 ? (
            <div className="py-16 text-center px-6">
              <p className="text-[14px] font-semibold text-[#12101A]">
                Henüz gönderi paylaşılmadı
              </p>
              <p className="text-[12.5px] text-[#7B7891] mt-1">
                {activeUser.displayName} yeni paylaşımlar yaptığında burada görünür.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-[2px] pt-[2px]">
              {(activeTab === 'posts' ? sortedPosts : popularPosts).map((post, idx) => (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => setSelectedPost(post)}
                  className="relative aspect-[3/4] bg-gradient-to-br from-[#F6F5FA] via-[#F0EEF7] to-[#E9E6F4] hover:from-[#EFECFB] hover:to-[#E2DBF8] p-2.5 sm:p-3 flex flex-col justify-between text-left cursor-pointer transition-colors overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-1">
                    {activeTab === 'popular' && idx === 0 && post.likesCount > 0 ? (
                      <span className="px-1.5 py-0.5 rounded bg-[#FE2C55] text-white text-[9.5px] font-bold leading-none">
                        Popüler
                      </span>
                    ) : (
                      <span className="text-[9.5px] font-semibold text-[#34237A]/80 uppercase tracking-wide truncate">
                        {post.category}
                      </span>
                    )}
                  </div>
                  <p className="text-[11.5px] sm:text-[12.5px] font-medium text-[#1E1B2E] line-clamp-4 leading-snug break-words">
                    {post.content}
                  </p>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5A576C] tabular-nums">
                    <Heart className="w-3 h-3" />
                    {formatCompactCount(post.likesCount)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Notification Sheet — Screenshots 1 & 2 */}
      {notifSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Bildirim ayarları"
          onClick={() => setNotifSheetOpen(false)}
          className="fixed inset-0 z-[80] bg-black/45 backdrop-blur-[1px] flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[600px] bg-[#F5F5F8] rounded-t-3xl px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl max-h-[85dvh] overflow-y-auto"
          >
            <div className="w-10 h-1 rounded-full bg-[#CFCFD9] mx-auto mb-3" />

            {!isFollowingTarget ? (
              /* Screenshot 1: Prompt to follow first */
              <div className="bg-white rounded-2xl px-5 pt-4 pb-5 border border-[#EAEAF1]">
                <div className="relative flex items-center justify-center mb-5">
                  <h2 className="text-[16px] font-bold text-[#12101A] truncate px-8">
                    {activeUser.displayName}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setNotifSheetOpen(false)}
                    aria-label="Kapat"
                    className="absolute right-0 w-8 h-8 rounded-full hover:bg-[#F5F5F9] flex items-center justify-center text-[#12101A] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex flex-col items-center text-center">
                  <Avatar name={activeUser.displayName} src={activeUser.photoURL} size="lg" />
                  <p className="mt-4 text-[14.5px] font-semibold text-[#12101A] leading-snug max-w-xs">
                    Bildirimleri ayarlamak için {activeUser.displayName} adlı kullanıcıyı takip edin
                  </p>
                  <button
                    type="button"
                    disabled={followBusyUid === activeUser.uid}
                    onClick={async () => {
                      await handleToggleFollow(activeUser);
                    }}
                    className="mt-5 w-full h-11 rounded-full bg-[#FE2C55] hover:bg-[#E4254B] text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
                  >
                    {followBusyUid === activeUser.uid && (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    )}
                    Takip Et
                  </button>
                </div>
              </div>
            ) : (
              /* Screenshot 2: Detailed Notification Settings */
              <div className="space-y-3">
                <div className="relative flex items-center justify-center px-8 pt-1">
                  <h2 className="text-[16.5px] font-bold text-[#12101A]">
                    Bildirim ayarları
                  </h2>
                  <button
                    type="button"
                    onClick={() => setNotifSheetOpen(false)}
                    aria-label="Kapat"
                    className="absolute right-0 w-8 h-8 rounded-full bg-white hover:bg-[#EBEBF2] flex items-center justify-center text-[#12101A] cursor-pointer shadow-xs"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-[12.5px] text-[#6B6880] leading-relaxed px-1">
                  Kişiselleştirilmiş gönderi ve CANLI Yayın bildirimleri, ilgi alanlarınıza ve diğer verilere dayalıdır.
                </p>

                {/* Group 1: Posts */}
                <div className="bg-white rounded-2xl border border-[#EAEAF1] overflow-hidden">
                  <p className="px-4 pt-3.5 pb-2 text-[14px] font-bold text-[#12101A]">
                    {activeUser.displayName} adlı kullanıcının gönderileri
                  </p>
                  <div className="divide-y divide-[#F2F2F6]">
                    {NOTIFICATION_LEVELS.map((opt) => {
                      const selected = notifPrefs.posts === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleUpdateNotifPref('posts', opt.id)}
                          className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
                        >
                          <span className="text-[14.5px] font-medium text-[#12101A]">
                            {opt.label}
                          </span>
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors ${
                              selected
                                ? 'bg-[#FE2C55]'
                                : 'border-[1.75px] border-[#CFCFD9] bg-white'
                            }`}
                          >
                            {selected && <span className="w-2 h-2 rounded-full bg-white" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Group 2: Live Streams */}
                <div className="bg-white rounded-2xl border border-[#EAEAF1] overflow-hidden">
                  <p className="px-4 pt-3.5 pb-2 text-[14px] font-bold text-[#12101A]">
                    {activeUser.displayName} adlı kullanıcının CANLI Yayınları
                  </p>
                  <div className="divide-y divide-[#F2F2F6]">
                    {NOTIFICATION_LEVELS.map((opt) => {
                      const selected = notifPrefs.live === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleUpdateNotifPref('live', opt.id)}
                          className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
                        >
                          <span className="text-[14.5px] font-medium text-[#12101A]">
                            {opt.label}
                          </span>
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors ${
                              selected
                                ? 'bg-[#FE2C55]'
                                : 'border-[1.75px] border-[#CFCFD9] bg-white'
                            }`}
                          >
                            {selected && <span className="w-2 h-2 rounded-full bg-white" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Share Profile Sheet — Screenshot 5 (Şuna gönder) */}
      {shareSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Şuna gönder"
          onClick={() => {
            setReportOpen(false);
            setShareSheetOpen(false);
          }}
          className="fixed inset-0 z-[80] bg-black/45 backdrop-blur-[1px] flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[600px] bg-white rounded-t-3xl pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl max-h-[85dvh] overflow-y-auto"
          >
            <div className="w-10 h-1 rounded-full bg-[#CFCFD9] mx-auto mb-2" />

            {/* Header */}
            <div className="relative h-11 px-4 flex items-center justify-center">
              <button
                type="button"
                onClick={() => {
                  setShareSearchOpen((p) => {
                    if (p) setShareSearch('');
                    return !p;
                  });
                }}
                aria-label="Kişi ara"
                className="absolute left-3 w-9 h-9 rounded-full hover:bg-[#F5F5F9] flex items-center justify-center text-[#12101A] cursor-pointer"
              >
                <Search className="w-5 h-5" strokeWidth={2.1} />
              </button>
              <h2 className="text-[16px] font-bold text-[#12101A]">
                {reportOpen ? 'Profili bildir' : 'Şuna gönder'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setReportOpen(false);
                  setShareSheetOpen(false);
                }}
                aria-label="Kapat"
                className="absolute right-3 w-9 h-9 rounded-full hover:bg-[#F5F5F9] flex items-center justify-center text-[#12101A] cursor-pointer"
              >
                <X className="w-5 h-5" strokeWidth={2.1} />
              </button>
            </div>

            {reportOpen ? (
              <div className="px-4 pt-2 pb-2 space-y-2">
                <p className="text-[12.5px] text-[#6B6880] mb-1">
                  {activeUser.displayName} için bildirme nedenini seçin
                </p>
                <div className="bg-[#F7F7FA] rounded-2xl divide-y divide-[#ECECF2] overflow-hidden">
                  {REPORT_REASONS.map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      disabled={submittingReport}
                      onClick={() => void handleSubmitProfileReport(reason)}
                      className="w-full px-4 py-3.5 text-left text-[14.5px] font-medium text-[#12101A] hover:bg-[#EFEFF4] flex items-center justify-between cursor-pointer disabled:opacity-50"
                    >
                      <span>{reason}</span>
                      <ChevronRight className="w-4 h-4 text-[#A5A3B5]" />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="w-full py-2.5 text-[13.5px] font-semibold text-[#6B6880] hover:text-[#12101A] cursor-pointer"
                >
                  Vazgeç
                </button>
              </div>
            ) : (
              <>
                {shareSearchOpen && (
                  <div className="px-4 pb-2">
                    <input
                      type="search"
                      value={shareSearch}
                      onChange={(e) => setShareSearch(e.target.value)}
                      placeholder="Üye ara..."
                      autoFocus
                      className="w-full h-9 px-3.5 rounded-xl bg-[#F4F4F6] text-[13.5px] text-[#12101A] placeholder:text-[#8A889E] outline-none"
                    />
                  </div>
                )}

                {/* Direct Send Members Strip */}
                <div className="px-4 py-3 flex items-start gap-4 overflow-x-auto no-scrollbar border-b border-[#F2F2F6]">
                  {shareMembers.length === 0 ? (
                    <p className="py-3 text-xs text-[#8A889E]">Gönderilecek üye bulunamadı.</p>
                  ) : (
                    shareMembers.map((member) => {
                      const isSending = sendingShareUid === member.uid;
                      const isSent = sentShareUids.has(member.uid);
                      return (
                        <button
                          key={member.uid}
                          type="button"
                          disabled={isSending || isSent}
                          onClick={() => void handleSendProfileToMember(member)}
                          className="flex flex-col items-center gap-1.5 w-16 shrink-0 cursor-pointer disabled:opacity-80 group"
                        >
                          <div className="relative">
                            <Avatar name={member.displayName} src={member.photoURL} size="md" />
                            {isSending && (
                              <span className="absolute inset-0 rounded-full bg-black/40 flex items-center justify-center">
                                <Loader2 className="w-4 h-4 text-white animate-spin" />
                              </span>
                            )}
                            {isSent && (
                              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#22C55E] ring-2 ring-white flex items-center justify-center">
                                <Check className="w-3 h-3 text-white" strokeWidth={3} />
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-medium text-[#12101A] line-clamp-2 leading-tight text-center w-full">
                            {member.displayName}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>

                {/* Row 1: Share Channels */}
                <div className="px-4 pt-4 pb-3 flex items-start gap-4 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => void handleCopyLink()}
                    className="flex flex-col items-center gap-1.5 w-16 shrink-0 cursor-pointer"
                  >
                    <span className="w-12 h-12 rounded-full bg-[#1877F2] text-white flex items-center justify-center">
                      <Link2 className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-medium text-[#12101A] text-center leading-tight">
                      Bağlantıyı Kopyala
                    </span>
                  </button>

                  <a
                    href={`mailto:?subject=${encodeURIComponent(`${activeUser.displayName} — Orbit Sohbet`)}&body=${encodeURIComponent(shareText)}`}
                    className="flex flex-col items-center gap-1.5 w-16 shrink-0 cursor-pointer"
                  >
                    <span className="w-12 h-12 rounded-full bg-[#25A7DF] text-white flex items-center justify-center">
                      <Mail className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-medium text-[#12101A] text-center leading-tight">
                      E-posta
                    </span>
                  </a>

                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center gap-1.5 w-16 shrink-0 cursor-pointer"
                  >
                    <span className="w-12 h-12 rounded-full bg-[#25D366] text-white flex items-center justify-center">
                      <MessageCircle className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-medium text-[#12101A] text-center leading-tight">
                      WhatsApp
                    </span>
                  </a>

                  <a
                    href={`https://t.me/share/url?url=${encodeURIComponent(profileUrl)}&text=${encodeURIComponent(shareText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center gap-1.5 w-16 shrink-0 cursor-pointer"
                  >
                    <span className="w-12 h-12 rounded-full bg-[#229ED9] text-white flex items-center justify-center">
                      <Send className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-medium text-[#12101A] text-center leading-tight">
                      Telegram
                    </span>
                  </a>

                  <a
                    href={`sms:?body=${encodeURIComponent(shareText)}`}
                    className="flex flex-col items-center gap-1.5 w-16 shrink-0 cursor-pointer"
                  >
                    <span className="w-12 h-12 rounded-full bg-[#34C759] text-white flex items-center justify-center">
                      <MessageSquare className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-medium text-[#12101A] text-center leading-tight">
                      SMS
                    </span>
                  </a>

                  <button
                    type="button"
                    onClick={() => void handleNativeShare()}
                    className="flex flex-col items-center gap-1.5 w-16 shrink-0 cursor-pointer"
                  >
                    <span className="w-12 h-12 rounded-full bg-[#3B82F6] text-white flex items-center justify-center">
                      <Share className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-medium text-[#12101A] text-center leading-tight">
                      Daha fazla
                    </span>
                  </button>
                </div>

                {/* Row 2: Utility Actions (Bildir, Engelle, QR Kodu) */}
                <div className="px-4 pt-2 pb-2 flex items-start gap-4 overflow-x-auto no-scrollbar">
                  {!isOwnProfile && (
                    <button
                      type="button"
                      onClick={() => setReportOpen(true)}
                      className="flex flex-col items-center gap-1.5 w-16 shrink-0 cursor-pointer"
                    >
                      <span className="w-12 h-12 rounded-full bg-[#F2F2F5] hover:bg-[#E7E7EC] text-[#12101A] flex items-center justify-center transition-colors">
                        <Flag className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-medium text-[#12101A] text-center leading-tight">
                        Bildir
                      </span>
                    </button>
                  )}

                  {!isOwnProfile && (
                    <button
                      type="button"
                      onClick={handleToggleBlock}
                      className="flex flex-col items-center gap-1.5 w-16 shrink-0 cursor-pointer"
                    >
                      <span
                        className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                          blocked
                            ? 'bg-red-50 text-red-600'
                            : 'bg-[#F2F2F5] hover:bg-[#E7E7EC] text-[#12101A]'
                        }`}
                      >
                        <Ban className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-medium text-[#12101A] text-center leading-tight">
                        {blocked ? 'Engeli kaldır' : 'Engelle'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShareSheetOpen(false);
                      setQrOpen(true);
                    }}
                    className="flex flex-col items-center gap-1.5 w-16 shrink-0 cursor-pointer"
                  >
                    <span className="w-12 h-12 rounded-full bg-[#F2F2F5] hover:bg-[#E7E7EC] text-[#12101A] flex items-center justify-center transition-colors">
                      <QrCode className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-medium text-[#12101A] text-center leading-tight">
                      QR Kodu
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Selected Post Detail Modal */}
      {selectedPost && (
        <div
          className="fixed inset-0 z-[85] bg-black/55 flex items-center justify-center p-4"
          onClick={() => setSelectedPost(null)}
        >
          <div
            className="w-full max-w-[520px] max-h-[85dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setSelectedPost(null)}
                aria-label="Kapat"
                className="w-9 h-9 rounded-full bg-white text-[#1E1B2E] flex items-center justify-center shadow cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <PostCard
              post={selectedPost}
              currentUserId={currentUser.uid}
              isLiked={likedIds.has(selectedPost.id)}
              onToggleLike={handleToggleLike}
              onEdit={async () => {}}
              onDelete={async () => {}}
            />
          </div>
        </div>
      )}

      {/* Target User QR Code Modal */}
      {qrOpen && (
        <ProfileQrModal profile={activeUser} onClose={() => setQrOpen(false)} />
      )}
    </div>
  );
}
