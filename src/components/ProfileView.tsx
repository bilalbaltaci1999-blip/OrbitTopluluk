import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Bookmark,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  Heart,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Pencil,
  Plus,
  QrCode,
  Repeat2,
  Share2,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  FollowRelation,
  PostCategory,
  PostItem,
  PublicProfile,
  StoryDraft,
  StoryHighlight,
  StoryItem,
} from '../types';
import {
  clearExpiringProfileNote,
  formatRemainingTime,
  getNextExpiryDelayMs,
  getStoryExpiresAtMs,
  isStoryExpired,
  loadExpiringProfileNote,
  saveExpiringProfileNote,
  type ExpiringNote,
} from '../lib/expiration';
import { mapFirestoreError } from '../lib/firestoreErrors';
import { getProfileBannerPreset } from '../lib/profileBanners';
import { getStoryThemeClass, loadStoryDrafts } from '../lib/storyThemes';
import {
  cleanupExpiredStories,
  deletePost,
  deleteStoryHighlight,
  fetchFollowerRelations,
  fetchFollowingRelations,
  fetchMyStories,
  fetchPublicMembers,
  fetchPublicPosts,
  fetchUserHighlights,
  fetchUserLikedPostIds,
  fetchUserPosts,
  togglePostLike,
  updatePost,
} from '../services/socialService';
import { Avatar } from './Avatar';
import { ProfileLinksList } from './ProfileLinks';
import { ConnectionsView, type ConnectionsTab } from './ConnectionsView';
import { EditProfileView, type EditableField } from './EditProfileView';
import { FindPeopleView } from './FindPeopleView';
import { PostCard } from './PostCard';
import { ProfileQrModal } from './ProfileQrModal';
import { ProfileViewsView } from './ProfileViewsView';
import { StoryComposerModal } from './StoryComposerModal';
import { StoryViewerModal } from './StoryViewerModal';

type ProfileTab = 'posts' | 'private' | 'stories' | 'saved' | 'likes';
type PostSort = 'newest' | 'oldest' | 'likes';

interface ProfileViewProps {
  profile: PublicProfile;
  userEmail: string | null;
  onProfileUpdated: (next: PublicProfile) => void;
  onPostsCountDelta: (delta: number) => void;
  onSignOut: () => void;
}

export function ProfileView({
  profile,
  userEmail,
  onProfileUpdated,
  onPostsCountDelta,
  onSignOut,
}: ProfileViewProps) {
  const [activeTab, setActiveTab] = useState<ProfileTab>('posts');
  const [postSort, setPostSort] = useState<PostSort>('newest');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);

  // Edit profile view state
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editInitialField, setEditInitialField] = useState<EditableField>(null);

  // Quick sheets & modals
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [profileNote, setProfileNote] = useState<ExpiringNote | null>(() =>
    loadExpiringProfileNote(profile.uid),
  );
  const [noteDraft, setNoteDraft] = useState('');
  const [selectedPost, setSelectedPost] = useState<PostItem | null>(null);
  const [connectionsTab, setConnectionsTab] = useState<ConnectionsTab | null>(null);
  const [findPeopleOpen, setFindPeopleOpen] = useState(false);
  const [profileViewsOpen, setProfileViewsOpen] = useState(false);

  // Real Firestore data
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [publicPosts, setPublicPosts] = useState<PostItem[]>([]);
  const [highlights, setHighlights] = useState<StoryHighlight[]>([]);
  const [myStories, setMyStories] = useState<StoryItem[]>([]);
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [followingRelations, setFollowingRelations] = useState<FollowRelation[]>([]);
  const [followerRelations, setFollowerRelations] = useState<FollowRelation[]>([]);
  const [drafts, setDrafts] = useState<StoryDraft[]>(() => loadStoryDrafts(profile.uid));
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [loadTick, setLoadTick] = useState(0);
  const [deletingHighlightId, setDeletingHighlightId] = useState<string | null>(null);

  // Story modals
  const [storyComposerOpen, setStoryComposerOpen] = useState(false);
  const [storyViewerOpen, setStoryViewerOpen] = useState(false);
  const [storyViewerList, setStoryViewerList] = useState<StoryItem[]>([]);

  useEffect(() => {
    setProfileNote(loadExpiringProfileNote(profile.uid));
    setDrafts(loadStoryDrafts(profile.uid));
  }, [profile.uid]);

  // Automatically clear and remove status note once its 24-hour window ends
  useEffect(() => {
    if (!profileNote) return;
    const delay = profileNote.expiresAt - Date.now();
    if (delay <= 0) {
      clearExpiringProfileNote(profile.uid);
      setProfileNote(null);
      return;
    }
    const timer = window.setTimeout(() => {
      clearExpiringProfileNote(profile.uid);
      setProfileNote(null);
    }, Math.min(delay + 250, 24 * 60 * 60 * 1000));
    return () => window.clearTimeout(timer);
  }, [profileNote, profile.uid]);

  // Automatically hide and delete own stories from Firestore as soon as they reach 24 hours
  useEffect(() => {
    if (myStories.length === 0) return;
    const delay = getNextExpiryDelayMs(myStories.map((s) => getStoryExpiresAtMs(s)));
    if (delay === null) return;
    const timer = window.setTimeout(() => {
      const now = Date.now();
      const active: StoryItem[] = [];
      const expired: StoryItem[] = [];
      for (const story of myStories) {
        if (isStoryExpired(story, now)) expired.push(story);
        else active.push(story);
      }
      if (expired.length > 0) {
        setMyStories(active);
        setStoryViewerList((prev) => prev.filter((s) => !isStoryExpired(s, now)));
        void cleanupExpiredStories(expired, profile.uid);
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [myStories, profile.uid]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!menuOpen && !selectedPost && !noteOpen && !sortMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (menuOpen) {
        setMenuOpen(false);
        setConfirmSignOut(false);
      }
      if (selectedPost) setSelectedPost(null);
      if (noteOpen) setNoteOpen(false);
      if (sortMenuOpen) setSortMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, selectedPost, noteOpen, sortMenuOpen]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingPosts(true);
      setProfileError(null);
      try {
        let postsErr: unknown = null;
        const [
          list,
          publicList,
          highlightList,
          storyList,
          memberList,
          followingList,
          followerList,
        ] = await Promise.all([
          fetchUserPosts(profile.uid).catch((err) => {
            postsErr = err;
            return null as PostItem[] | null;
          }),
          fetchPublicPosts('Tümü').catch(() => null as PostItem[] | null),
          fetchUserHighlights(profile.uid).catch(() => null as StoryHighlight[] | null),
          fetchMyStories(profile.uid).catch(() => null as StoryItem[] | null),
          fetchPublicMembers().catch(() => null as PublicProfile[] | null),
          fetchFollowingRelations(profile.uid).catch(() => null as FollowRelation[] | null),
          fetchFollowerRelations(profile.uid).catch(() => null as FollowRelation[] | null),
        ]);
        if (!active) return;

        if (list !== null) setPosts(list);
        if (publicList !== null) setPublicPosts(publicList);
        if (highlightList !== null) setHighlights(highlightList);
        if (storyList !== null) setMyStories(storyList);
        if (memberList !== null) setMembers(memberList.filter((m) => m.uid !== profile.uid));
        if (followingList !== null) setFollowingRelations(followingList);
        if (followerList !== null) setFollowerRelations(followerList);

        if (postsErr) {
          setProfileError(
            mapFirestoreError(postsErr, 'Profil içerikleri yüklenirken bir bağlantı sorunu oluştu.'),
          );
        }

        const allIds = Array.from(
          new Set([
            ...(list ?? []).map((p) => p.id),
            ...(publicList ?? []).map((p) => p.id),
          ]),
        );
        if (allIds.length > 0) {
          const liked = await fetchUserLikedPostIds(allIds, profile.uid).catch(() => null);
          if (active && liked !== null) setLikedIds(liked);
        }
      } catch (err) {
        if (active) {
          setProfileError(
            mapFirestoreError(err, 'Profil içerikleri yüklenirken bir bağlantı sorunu oluştu.'),
          );
        }
      } finally {
        if (active) setLoadingPosts(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [profile.uid, loadTick]);

  const totalLikes = useMemo(
    () => posts.reduce((sum, p) => sum + Math.max(0, p.likesCount), 0),
    [posts],
  );
  const privateStories = useMemo(
    () => myStories.filter((s) => s.visibility === 'private'),
    [myStories],
  );
  const likedPosts = useMemo(() => {
    const merged = new Map<string, PostItem>();
    for (const p of posts) merged.set(p.id, p);
    for (const p of publicPosts) merged.set(p.id, p);
    return Array.from(merged.values())
      .filter((p) => likedIds.has(p.id))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  }, [posts, publicPosts, likedIds]);
  const sortedPosts = useMemo(() => {
    const copy = [...posts];
    if (postSort === 'oldest') {
      copy.sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
    } else if (postSort === 'likes') {
      copy.sort((a, b) => b.likesCount - a.likesCount);
    } else {
      copy.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
    }
    return copy;
  }, [posts, postSort]);

  const openEditProfile = () => {
    setMenuOpen(false);
    setEditInitialField(null);
    setEditModalOpen(true);
  };

  const openEditBanner = () => {
    setMenuOpen(false);
    setEditInitialField('banner');
    setEditModalOpen(true);
  };

  const openStoriesViewer = (list: StoryItem[]) => {
    if (list.length === 0) return;
    setStoryViewerList(list);
    setStoryViewerOpen(true);
  };

  const handleDeleteHighlight = async (highlightId: string) => {
    if (deletingHighlightId) return;
    setProfileError(null);
    setDeletingHighlightId(highlightId);
    try {
      await deleteStoryHighlight(highlightId);
      setHighlights((prev) => prev.filter((item) => item.id !== highlightId));
    } catch (err) {
      setProfileError(mapFirestoreError(err, 'Öne çıkan silinemedi. Lütfen tekrar deneyin.'));
    } finally {
      setDeletingHighlightId(null);
    }
  };

  const handleToggleLike = async (post: PostItem) => {
    const currentlyLiked = likedIds.has(post.id);
    const nextLiked = await togglePostLike({
      postId: post.id,
      uid: profile.uid,
      currentlyLiked,
    });
    setLikedIds((prev) => {
      const copy = new Set(prev);
      if (nextLiked) copy.add(post.id);
      else copy.delete(post.id);
      return copy;
    });
    setPosts((prev) =>
      prev.map((item) =>
        item.id === post.id
          ? { ...item, likesCount: Math.max(0, item.likesCount + (nextLiked ? 1 : -1)) }
          : item,
      ),
    );
    setPublicPosts((prev) =>
      prev.map((item) =>
        item.id === post.id
          ? { ...item, likesCount: Math.max(0, item.likesCount + (nextLiked ? 1 : -1)) }
          : item,
      ),
    );
    setSelectedPost((prev) =>
      prev && prev.id === post.id
        ? { ...prev, likesCount: Math.max(0, prev.likesCount + (nextLiked ? 1 : -1)) }
        : prev,
    );
  };

  const handleEditPost = async (
    post: PostItem,
    content: string,
    category: PostCategory,
  ) => {
    await updatePost({ postId: post.id, content, category });
    setPosts((prev) =>
      prev.map((item) => (item.id === post.id ? { ...item, content, category } : item)),
    );
    setSelectedPost((prev) =>
      prev && prev.id === post.id ? { ...prev, content, category } : prev,
    );
  };

  const handleDeletePost = async (post: PostItem) => {
    await deletePost(post.id, profile.uid);
    setPosts((prev) => prev.filter((item) => item.id !== post.id));
    setSelectedPost(null);
    onPostsCountDelta(-1);
  };

  const handleSaveNote = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const saved = saveExpiringProfileNote(profile.uid, noteDraft);
    setProfileNote(saved);
    setNoteOpen(false);
  };

  const handleShareProfile = async () => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://orbit-topluluk.vercel.app';
    try {
      await navigator.clipboard.writeText(`${origin}/@${profile.username}`);
      setToast('Profil bağlantısı kopyalandı.');
    } catch {
      setToast('Bağlantı kopyalanamadı.');
    }
  };

  const joinedLabel = profile.createdAt?.toDate
    ? profile.createdAt.toDate().toLocaleDateString('tr-TR', {
        month: 'long',
        year: 'numeric',
      })
    : 'Yeni üye';

  const latestDraft = drafts[0] ?? null;

  const tabs: Array<{ id: ProfileTab; label: string; icon: typeof SlidersHorizontal }> = [
    { id: 'posts', label: 'Gönderiler', icon: SlidersHorizontal },
    { id: 'private', label: 'Özel', icon: Lock },
    { id: 'stories', label: 'Hikâyeler', icon: Repeat2 },
    { id: 'saved', label: 'Öne Çıkanlar', icon: Bookmark },
    { id: 'likes', label: 'Beğeniler', icon: Heart },
  ];

  const bannerValue = profile.bannerURL ?? '';
  const bannerPreset = getProfileBannerPreset(bannerValue);
  const hasBanner = Boolean(bannerValue);
  const hasImageBanner = Boolean(bannerValue && !bannerPreset);
  const topIconClass = hasBanner
    ? 'bg-black/30 hover:bg-black/45 text-white backdrop-blur-xs'
    : 'text-[#12101A] hover:bg-[#F5F5F9]';

  return (
    <div className="bg-white min-h-[calc(100vh-88px)] flex flex-col">
      {toast && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-[#12101A] text-white text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}
      <div className="relative">
        {hasBanner && (
          <div
            aria-hidden="true"
            className="absolute top-0 inset-x-0 h-[185px] overflow-hidden pointer-events-none select-none"
          >
            {bannerPreset ? (
              <div className={`w-full h-full ${bannerPreset.className}`} />
            ) : hasImageBanner ? (
              <img
                src={bannerValue}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : null}
            <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-white" />
          </div>
        )}

        {/* Top Action Bar */}
        <header
          className={`relative z-20 h-14 px-3 sm:px-5 flex items-center justify-between shrink-0 ${
            hasBanner ? 'bg-transparent' : 'bg-white'
          }`}
        >
          <button
            type="button"
            onClick={() => setFindPeopleOpen(true)}
            aria-label="Kişileri bulun"
            title="Kişileri bulun"
            className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${topIconClass}`}
          >
            <UserPlus className="w-[22px] h-[22px]" strokeWidth={1.9} />
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setProfileViewsOpen(true)}
              aria-label="Profil görüntülemeleri"
              title="Profil görüntülemeleri"
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${topIconClass}`}
            >
              <Eye className="w-[21px] h-[21px]" strokeWidth={1.9} />
            </button>

            <button
              type="button"
              onClick={() => setQrOpen(true)}
              aria-label="Profil QR kodu"
              title="Profil QR kodu"
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${topIconClass}`}
            >
              <QrCode className="w-[21px] h-[21px]" strokeWidth={1.9} />
            </button>

            <button
              type="button"
              onClick={() => void handleShareProfile()}
              aria-label="Profili paylaş"
              title="Profil bağlantısını kopyala"
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${topIconClass}`}
            >
              <Share2 className="w-[21px] h-[21px]" strokeWidth={1.9} />
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Menü"
              title="Menü"
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${topIconClass}`}
            >
              <Menu className="w-[22px] h-[22px]" strokeWidth={2} />
            </button>
          </div>
        </header>

        {/* Centered Identity Stack */}
        <div
          className={`relative z-10 px-4 pb-5 flex flex-col items-center text-center ${
            hasBanner ? 'pt-3' : 'pt-1'
          }`}
        >
        {/* Thought-Bubble Note */}
        <button
          type="button"
          onClick={() => {
            setNoteDraft(profileNote?.text ?? '');
            setNoteOpen(true);
          }}
          className="relative mb-[-8px] z-20 max-w-[160px] px-3.5 py-1.5 rounded-2xl bg-white shadow-[0_2px_12px_rgba(18,16,26,0.10)] border border-[#F2F2F6] text-[12px] font-medium text-[#6B6880] leading-tight truncate cursor-pointer hover:bg-[#FAFAFC] transition-colors"
          title={
            profileNote
              ? `Durum notunu düzenle (${formatRemainingTime(profileNote.expiresAt)})`
              : 'Durum notu ekle (24 saat sonra otomatik silinir)'
          }
        >
          {profileNote?.text || 'Not ekle...'}
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full bg-white shadow-xs absolute -bottom-1 left-1/2 -translate-x-1/2"
          />
        </button>

        {/* Centered Avatar + Story Ring + Cyan '+' */}
        <div className="relative">
          <button
            type="button"
            onClick={() =>
              myStories.length > 0
                ? openStoriesViewer(myStories)
                : setStoryComposerOpen(true)
            }
            aria-label={myStories.length > 0 ? 'Hikâyeni görüntüle' : 'Hikâyeye ekle'}
            title={myStories.length > 0 ? 'Hikâyeni görüntüle' : 'Hikâye ekle'}
            className="block rounded-full cursor-pointer group"
          >
            <div
              className={`p-[3px] rounded-full transition-transform group-hover:scale-[1.02] ${
                myStories.length > 0
                  ? 'bg-gradient-to-tr from-[#FE2C55] via-[#E1306C] to-[#25F4EE]'
                  : 'bg-[#F0F0F5]'
              }`}
            >
              <div className="p-[2px] bg-white rounded-full">
                <Avatar
                  name={profile.displayName}
                  src={profile.photoURL}
                  size="xl"
                />
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStoryComposerOpen(true)}
            aria-label="Hikâyeye ekle"
            title="Hikâyeye ekle"
            className="absolute bottom-0.5 right-0.5 w-7 h-7 rounded-full bg-[#22C1F1] hover:bg-[#14AEDC] text-white ring-[3px] ring-white flex items-center justify-center cursor-pointer transition-colors shadow-xs"
          >
            <Plus className="w-4 h-4" strokeWidth={3} />
          </button>
        </div>

        {/* Display Name + Dropdown + Edit Pencil Pill */}
        <div className="mt-3 flex items-center justify-center gap-2 max-w-full">
          <button
            type="button"
            onClick={openEditProfile}
            className="inline-flex items-center gap-0.5 max-w-[260px] cursor-pointer group"
          >
            <h1 className="font-display text-[20px] sm:text-[22px] font-bold text-[#12101A] tracking-tight truncate leading-tight">
              {profile.displayName}
            </h1>
            <ChevronDown
              className="w-4 h-4 text-[#12101A] shrink-0 mt-0.5 group-hover:translate-y-0.5 transition-transform"
              strokeWidth={2.2}
            />
          </button>

          <button
            type="button"
            onClick={openEditProfile}
            aria-label="Profili düzenle"
            title="Profili düzenle"
            className="h-7 px-3 rounded-full bg-[#F1F1F4] hover:bg-[#E7E7EE] text-[#12101A] inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" strokeWidth={2} />
          </button>
        </div>

        {/* @username */}
        <p className="mt-0.5 text-[13.5px] font-normal text-[#7B7891]">
          @{profile.username}
        </p>

        {/* Centered 3-Column Stats Row */}
        <div className="mt-4 flex items-center justify-center gap-8 sm:gap-11">
          <button
            type="button"
            onClick={() => setConnectionsTab('following')}
            className="text-center cursor-pointer group"
          >
            <p className="text-[18px] font-bold text-[#12101A] leading-none tabular-nums group-hover:opacity-75">
              {followingRelations.length}
            </p>
            <p className="text-[12px] text-[#7B7891] mt-1.5">Takipte</p>
          </button>

          <button
            type="button"
            onClick={() => setConnectionsTab('followers')}
            className="text-center cursor-pointer group"
          >
            <p className="text-[18px] font-bold text-[#12101A] leading-none tabular-nums group-hover:opacity-75">
              {followerRelations.length}
            </p>
            <p className="text-[12px] text-[#7B7891] mt-1.5">Takipçi</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('likes')}
            className="text-center cursor-pointer group"
          >
            <p className="text-[18px] font-bold text-[#12101A] leading-none tabular-nums group-hover:opacity-75">
              {totalLikes}
            </p>
            <p className="text-[12px] text-[#7B7891] mt-1.5">Beğeniler</p>
          </button>
        </div>

        {/* Bio / + Biyografi ekle Pill */}
        <div className="mt-3.5 max-w-[46ch]">
          {profile.bio ? (
            <button
              type="button"
              onClick={openEditProfile}
              className="text-[13.5px] text-[#1E1B2E] leading-relaxed hover:opacity-75 cursor-pointer"
            >
              {profile.bio}
            </button>
          ) : (
            <button
              type="button"
              onClick={openEditProfile}
              className="h-8 px-3.5 rounded-lg bg-[#F4F4F6] hover:bg-[#EAEAEF] text-[13px] font-semibold text-[#12101A] inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2.4} />
              <span>Biyografi ekle</span>
            </button>
          )}
        </div>
        <ProfileLinksList profile={profile} />
      </div>
      </div>

      {/* 5-Icon Content Tab Bar */}
      <div className="relative grid grid-cols-5 border-b border-[#EFEFF5] shrink-0">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === 'posts' && activeTab === 'posts') {
                  setSortMenuOpen((prev) => !prev);
                } else {
                  setSortMenuOpen(false);
                  setActiveTab(tab.id);
                }
              }}
              aria-label={tab.label}
              title={tab.label}
              className={`relative h-11 flex items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                isActive ? 'text-[#12101A]' : 'text-[#8A889E] hover:text-[#1E1B2E]'
              }`}
            >
              <Icon
                className={`w-[20px] h-[20px] ${tab.id === 'posts' ? 'rotate-90' : ''}`}
                strokeWidth={isActive ? 2.2 : 1.7}
              />
              {tab.id === 'posts' && (
                <ChevronDown className="w-3 h-3 mt-0.5" strokeWidth={2.4} />
              )}
              {isActive && (
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-12 h-[2px] bg-[#12101A] rounded-full" />
              )}
            </button>
          );
        })}

        {sortMenuOpen && (
          <>
            <div
              className="fixed inset-0 z-10"
              onClick={() => setSortMenuOpen(false)}
            />
            <div className="absolute left-3 top-full mt-1 z-20 min-w-[170px] bg-white border border-[#E6E6EE] rounded-xl shadow-lg py-1 overflow-hidden">
              {(
                [
                  ['newest', 'En yeni'],
                  ['oldest', 'En eski'],
                  ['likes', 'En çok beğenilen'],
                ] as Array<[PostSort, string]>
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setPostSort(value);
                    setSortMenuOpen(false);
                  }}
                  className={`w-full px-3.5 py-2.5 text-left text-[13px] flex items-center justify-between hover:bg-[#F5F5F9] cursor-pointer ${
                    postSort === value
                      ? 'font-semibold text-[#12101A]'
                      : 'text-[#5A576C]'
                  }`}
                >
                  <span>{label}</span>
                  {postSort === value && <Check className="w-3.5 h-3.5 text-[#FE2C55]" />}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Responsive Tab Content Grid */}
      <div className="flex-1 bg-white">
        {profileError && (
          <div className="mx-4 mt-3 flex items-center justify-between gap-2 p-3 rounded-xl bg-red-50 border border-red-200/80 text-red-800 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span className="truncate">{profileError}</span>
            </div>
            <button
              type="button"
              onClick={() => setLoadTick((n) => n + 1)}
              className="font-semibold text-red-700 hover:underline shrink-0 cursor-pointer"
            >
              Tekrar dene
            </button>
          </div>
        )}
        {loadingPosts ? (
          <div className="py-12 text-center text-xs text-[#8A889E] flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Yükleniyor...</span>
          </div>
        ) : activeTab === 'posts' ? (
          <div>
            {!latestDraft && sortedPosts.length === 0 ? (
              <p className="py-14 text-center text-[13px] text-[#8A889E]">
                Henüz paylaşım yok
              </p>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-[2px] bg-white pt-[2px]">
                {/* Taslaklar Tile */}
                {latestDraft && (
                  <button
                    type="button"
                    onClick={() => setStoryComposerOpen(true)}
                    className={`relative aspect-[3/4] overflow-hidden p-2.5 flex flex-col justify-between text-left cursor-pointer ${getStoryThemeClass(
                      latestDraft.theme,
                    )}`}
                  >
                    {latestDraft.imageURL && (
                      <img
                        src={latestDraft.imageURL}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 bg-black/25" />
                    <span className="relative z-10 text-[12px] font-semibold text-white drop-shadow">
                      Taslaklar: {drafts.length}
                    </span>
                    <span className="relative z-10 text-[10px] font-medium text-white/95 inline-flex items-center gap-1 drop-shadow">
                      <Layers className="w-3 h-3" />
                      Devam et
                    </span>
                  </button>
                )}

                {sortedPosts.map((post) => (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => setSelectedPost(post)}
                    className="relative aspect-[3/4] bg-gradient-to-br from-[#F6F5FA] to-[#ECEAF4] hover:from-[#EFECFB] hover:to-[#E4DEF7] p-3 flex flex-col justify-between text-left cursor-pointer transition-colors"
                  >
                    <span className="text-[10px] font-semibold text-[#34237A] uppercase tracking-wide truncate">
                      {post.category}
                    </span>
                    <p className="text-[12px] font-medium text-[#1E1B2E] line-clamp-4 leading-snug break-words">
                      {post.content}
                    </p>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#6B6880] tabular-nums">
                      <Heart className="w-3 h-3" />
                      {Math.max(0, post.likesCount)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : activeTab === 'private' ? (
          privateStories.length === 0 ? (
            <p className="py-12 text-center text-[13px] text-[#8A889E]">
              Henüz özel hikâyeniz yok.
            </p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-[2px] pt-[2px]">
              {privateStories.map((story) => (
                <button
                  key={story.id}
                  type="button"
                  onClick={() => openStoriesViewer([story])}
                  className={`relative aspect-[3/4] overflow-hidden p-2.5 flex flex-col justify-between text-left cursor-pointer ${getStoryThemeClass(
                    story.theme,
                  )}`}
                >
                  {story.imageURL && (
                    <img
                      src={story.imageURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-black/25" />
                  <div className="relative z-10 flex items-center justify-between gap-1">
                    <Lock className="w-3.5 h-3.5 text-white/90 shrink-0" />
                    <span className="text-[10px] font-medium text-white/90 bg-black/40 px-1.5 py-0.5 rounded-full truncate">
                      {formatRemainingTime(getStoryExpiresAtMs(story))}
                    </span>
                  </div>
                  <p className="relative z-10 text-[11px] font-semibold text-white line-clamp-3 leading-snug">
                    {story.text}
                  </p>
                </button>
              ))}
            </div>
          )
        ) : activeTab === 'stories' ? (
          myStories.length === 0 ? (
            <p className="py-12 text-center text-[13px] text-[#8A889E]">
              Henüz hikâyeniz yok.
            </p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-[2px] pt-[2px]">
              {myStories.map((story) => (
                <button
                  key={story.id}
                  type="button"
                  onClick={() => openStoriesViewer(myStories)}
                  className={`relative aspect-[3/4] overflow-hidden p-2.5 flex flex-col justify-between text-left cursor-pointer ${getStoryThemeClass(
                    story.theme,
                  )}`}
                >
                  {story.imageURL && (
                    <img
                      src={story.imageURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-black/25" />
                  <span className="relative z-10 self-start text-[10px] font-medium text-white/90 bg-black/40 px-1.5 py-0.5 rounded-full">
                    {formatRemainingTime(getStoryExpiresAtMs(story))}
                  </span>
                  <p className="relative z-10 text-[11px] font-semibold text-white line-clamp-3 leading-snug">
                    {story.text}
                  </p>
                </button>
              ))}
            </div>
          )
        ) : activeTab === 'saved' ? (
          highlights.length === 0 ? (
            <p className="py-12 text-center text-[13px] text-[#8A889E]">
              Henüz öne çıkan hikâyeniz yok.
            </p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-[2px] pt-[2px]">
              {highlights.map((item) => (
                <div
                  key={item.id}
                  className={`relative aspect-[3/4] overflow-hidden p-2.5 flex flex-col justify-between ${getStoryThemeClass(
                    item.coverTheme,
                  )}`}
                >
                  {item.coverImageURL && (
                    <img
                      src={item.coverImageURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-black/25" />
                  <button
                    type="button"
                    disabled={deletingHighlightId === item.id}
                    onClick={() => void handleDeleteHighlight(item.id)}
                    aria-label="Sil"
                    className="relative z-10 self-end w-6 h-6 rounded-full bg-black/45 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                  <p className="relative z-10 text-[11px] font-semibold text-white truncate">
                    {item.title}
                  </p>
                </div>
              ))}
            </div>
          )
        ) : likedPosts.length === 0 ? (
          <p className="py-12 text-center text-[13px] text-[#8A889E]">
            Henüz beğendiğiniz gönderi yok.
          </p>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-[2px] pt-[2px]">
            {likedPosts.map((post) => (
              <button
                key={post.id}
                type="button"
                onClick={() => setSelectedPost(post)}
                className="relative aspect-[3/4] bg-[#FFF5F7] hover:bg-[#FFEBEF] p-3 flex flex-col justify-between text-left cursor-pointer transition-colors"
              >
                <Heart className="w-3.5 h-3.5 text-[#FE2C55] fill-[#FE2C55]" />
                <p className="text-[12px] font-medium text-[#1E1B2E] line-clamp-4 leading-snug">
                  {post.content}
                </p>
                <span className="text-[11px] text-[#6B6880] tabular-nums">
                  {Math.max(0, post.likesCount)} beğeni
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Selected Post Detail Modal */}
      {selectedPost && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setSelectedPost(null)}
        >
          <div
            className="w-full max-w-[540px] max-h-[85vh] overflow-y-auto"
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
              currentUserId={profile.uid}
              isLiked={likedIds.has(selectedPost.id)}
              onToggleLike={handleToggleLike}
              onEdit={handleEditPost}
              onDelete={handleDeletePost}
            />
          </div>
        </div>
      )}

      {/* Status Note Modal */}
      {noteOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setNoteOpen(false)}
        >
          <form
            onSubmit={handleSaveNote}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[360px] bg-white rounded-t-2xl sm:rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"
          >
            <div className="relative flex items-center justify-center mb-4">
              <h2 className="text-[16px] font-bold text-[#1E1B2E]">Durum notu</h2>
              <button
                type="button"
                onClick={() => setNoteOpen(false)}
                aria-label="Kapat"
                className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              value={noteDraft}
              maxLength={40}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="Örn. Mutlu Yıllar"
              autoFocus
              className="w-full h-11 px-3.5 text-sm bg-[#F5F5F9] border border-[#E6E6EE] focus:border-[#34237A] focus:bg-white rounded-xl outline-none"
            />
            <p className="mt-2 text-[11px] text-[#7B7891] leading-snug">
              Notlar 24 saat boyunca görünür, ardından otomatik olarak silinir.
              {profileNote ? ` (${formatRemainingTime(profileNote.expiresAt)})` : ''}
            </p>
            <div className="mt-4 flex items-center gap-2">
              {profileNote && (
                <button
                  type="button"
                  onClick={() => {
                    clearExpiringProfileNote(profile.uid);
                    setProfileNote(null);
                    setNoteOpen(false);
                  }}
                  className="h-11 px-4 rounded-full bg-[#F1F1F3] text-sm font-medium text-[#1E1B2E] cursor-pointer"
                >
                  Temizle
                </button>
              )}
              <button
                type="submit"
                className="flex-1 h-11 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-sm font-semibold cursor-pointer"
              >
                Kaydet
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full-Screen Glowing Profile QR Code Modal */}
      {qrOpen && (
        <ProfileQrModal profile={profile} onClose={() => setQrOpen(false)} />
      )}

      {/* Hamburger Menu Sheet (Grouped List with Sign-Out Confirmation) */}
      {menuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Profil menüsü"
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => {
            setMenuOpen(false);
            setConfirmSignOut(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] bg-[#F4F4F7] rounded-t-3xl sm:rounded-3xl px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 shadow-2xl max-h-[88dvh] overflow-y-auto"
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-[#CFCFD9] mx-auto mb-3" />

            {/* Account Header */}
            <div className="flex items-center justify-between gap-3 px-1 pb-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={profile.displayName} src={profile.photoURL} size="md" />
                <div className="min-w-0">
                  <p className="font-display text-[15.5px] font-bold text-[#12101A] truncate leading-tight">
                    {profile.displayName}
                  </p>
                  <p className="text-[12.5px] text-[#7B7891] font-mono truncate mt-0.5">
                    @{profile.username}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setConfirmSignOut(false);
                }}
                aria-label="Kapat"
                className="w-8 h-8 rounded-full bg-white hover:bg-[#EBEBF2] flex items-center justify-center text-[#5A576C] transition-colors cursor-pointer shrink-0 shadow-xs"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Group 1: Hesap ve Profil */}
              <div>
                <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#7B7891]">
                  Hesap ve profil
                </p>
                <div className="bg-white rounded-2xl border border-[#E8E8F0] divide-y divide-[#F2F2F6] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmSignOut(false);
                      openEditProfile();
                    }}
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#EFECFB] text-[#34237A] flex items-center justify-center shrink-0">
                      <Pencil className="w-[17px] h-[17px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-semibold text-[#12101A] leading-snug">
                        Profili düzenle
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate">
                        Ad, kullanıcı adı, biyografi ve fotoğraf
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#B5B3C4] shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmSignOut(false);
                      openEditBanner();
                    }}
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#FFF1EB] text-[#E56B2E] flex items-center justify-center shrink-0">
                      <ImagePlus className="w-[17px] h-[17px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-semibold text-[#12101A] leading-snug">
                        Arka planı değiştir
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate">
                        Galeriden görsel veya hazır tema seç
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#B5B3C4] shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmSignOut(false);
                      setQrOpen(true);
                    }}
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#F1F1F5] text-[#1E1B2E] flex items-center justify-center shrink-0">
                      <QrCode className="w-[17px] h-[17px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-semibold text-[#12101A] leading-snug">
                        QR kodum
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate">
                        Kodunu göster, indir veya başka kod tara
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#B5B3C4] shrink-0" />
                  </button>
                </div>
              </div>

              {/* Group 2: Bağlantılar ve Etkileşim */}
              <div>
                <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#7B7891]">
                  Bağlantılar ve etkileşim
                </p>
                <div className="bg-white rounded-2xl border border-[#E8E8F0] divide-y divide-[#F2F2F6] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmSignOut(false);
                      setConnectionsTab('following');
                    }}
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#E8F7F7] text-[#0E9FA5] flex items-center justify-center shrink-0">
                      <Users className="w-[17px] h-[17px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-semibold text-[#12101A] leading-snug">
                        Bağlantılar
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate tabular-nums">
                        {followingRelations.length} takip · {followerRelations.length} takipçi
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#B5B3C4] shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmSignOut(false);
                      setProfileViewsOpen(true);
                    }}
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#EEF2FF] text-[#3B5BDB] flex items-center justify-center shrink-0">
                      <Eye className="w-[17px] h-[17px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-semibold text-[#12101A] leading-snug">
                        Profil görüntülemeleri
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate">
                        Son 30 günün ziyaretçi geçmişi
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-semibold shrink-0 px-2 py-0.5 rounded-md ${
                        profile.profileViewsEnabled !== false
                          ? 'bg-[#E6F7F7] text-[#0E8388]'
                          : 'bg-[#F1F1F4] text-[#7B7891]'
                      }`}
                    >
                      {profile.profileViewsEnabled !== false ? 'Açık' : 'Kapalı'}
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#B5B3C4] shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmSignOut(false);
                      setFindPeopleOpen(true);
                    }}
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#FFF0F3] text-[#FE2C55] flex items-center justify-center shrink-0">
                      <UserPlus className="w-[17px] h-[17px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-semibold text-[#12101A] leading-snug">
                        Kişileri bulun
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate">
                        Topluluktaki yeni üyeleri keşfet
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#B5B3C4] shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmSignOut(false);
                      setStoryComposerOpen(true);
                    }}
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#FEF6E6] text-[#D97706] flex items-center justify-center shrink-0">
                      <Plus className="w-[18px] h-[18px]" strokeWidth={2.3} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-semibold text-[#12101A] leading-snug">
                        Hikâyeye ekle
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate tabular-nums">
                        {myStories.length > 0
                          ? `${myStories.length} aktif hikâye yayında`
                          : '24 saat görünür yeni hikâye paylaş'}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#B5B3C4] shrink-0" />
                  </button>
                </div>
              </div>

              {/* Group 3: Paylaşım ve Bilgi */}
              <div>
                <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#7B7891]">
                  Paylaşım ve bilgi
                </p>
                <div className="bg-white rounded-2xl border border-[#E8E8F0] divide-y divide-[#F2F2F6] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmSignOut(false);
                      void handleShareProfile();
                    }}
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#F3F3F7] text-[#3B3750] flex items-center justify-center shrink-0">
                      <Copy className="w-[17px] h-[17px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-semibold text-[#12101A] leading-snug">
                        Profil bağlantısını kopyala
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate">
                        @{profile.username} bağlantısını panoya al
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#B5B3C4] shrink-0" />
                  </button>

                  <div className="px-3.5 py-3 flex items-center gap-3">
                    <span className="w-9 h-9 rounded-xl bg-[#F7F7FA] text-[#7B7891] flex items-center justify-center shrink-0">
                      <Calendar className="w-[17px] h-[17px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold text-[#1E1B2E] leading-snug">
                        {joinedLabel}
                      </p>
                      {userEmail && (
                        <p className="text-[12px] text-[#7B7891] truncate mt-0.5">
                          {userEmail}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Group 4: Sign Out with inline confirmation */}
              <div className="bg-white rounded-2xl border border-[#E8E8F0] overflow-hidden">
                {confirmSignOut ? (
                  <div className="p-3.5 space-y-2.5">
                    <p className="text-[13.5px] font-semibold text-[#12101A] text-center">
                      Hesabınızdan çıkış yapılsın mı?
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmSignOut(false)}
                        className="h-10 rounded-xl bg-[#F2F2F6] hover:bg-[#E7E7EE] text-[13.5px] font-semibold text-[#1E1B2E] transition-colors cursor-pointer"
                      >
                        Vazgeç
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setConfirmSignOut(false);
                          onSignOut();
                        }}
                        className="h-10 rounded-xl bg-red-600 hover:bg-red-700 text-[13.5px] font-semibold text-white transition-colors cursor-pointer"
                      >
                        Çıkış yap
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmSignOut(true)}
                    className="w-full px-3.5 py-3.5 flex items-center justify-center gap-2 text-[14.5px] font-semibold text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Çıkış yap
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Connections Full-Screen View (Takipte / Takipçiler / Arkadaşlar / Önerilen) */}
      {connectionsTab && (
        <ConnectionsView
          profile={profile}
          initialTab={connectionsTab}
          members={members}
          initialFollowing={followingRelations}
          initialFollowers={followerRelations}
          onClose={() => setConnectionsTab(null)}
          onOpenFindPeople={() => {
            setConnectionsTab(null);
            setFindPeopleOpen(true);
          }}
          onRelationsChanged={(nextFollowing, nextFollowers) => {
            setFollowingRelations(nextFollowing);
            setFollowerRelations(nextFollowers);
          }}
        />
      )}

      {/* Find People Full-Screen View (Kişileri bulun) */}
      {findPeopleOpen && (
        <FindPeopleView
          profile={profile}
          members={members}
          initialFollowing={followingRelations}
          initialFollowers={followerRelations}
          onClose={() => setFindPeopleOpen(false)}
          onRelationsChanged={(nextFollowing, nextFollowers) => {
            setFollowingRelations(nextFollowing);
            setFollowerRelations(nextFollowers);
          }}
        />
      )}

      {/* Profile Views Full-Screen View (Profil görüntülemeleri) */}
      {profileViewsOpen && (
        <ProfileViewsView
          profile={profile}
          members={members}
          initialFollowing={followingRelations}
          initialFollowers={followerRelations}
          onClose={() => setProfileViewsOpen(false)}
          onProfileUpdated={onProfileUpdated}
          onRelationsChanged={(nextFollowing, nextFollowers) => {
            setFollowingRelations(nextFollowing);
            setFollowerRelations(nextFollowers);
          }}
        />
      )}

      {/* Edit Profile Full-Screen View */}
      {editModalOpen && (
        <EditProfileView
          profile={profile}
          initialField={editInitialField}
          onClose={() => {
            setEditModalOpen(false);
            setEditInitialField(null);
          }}
          onProfileUpdated={onProfileUpdated}
        />
      )}

      {/* Story Composer Modal */}
      {storyComposerOpen && (
        <StoryComposerModal
          profile={profile}
          myStories={myStories}
          onClose={() => {
            setStoryComposerOpen(false);
            setDrafts(loadStoryDrafts(profile.uid));
          }}
          onStoryPublished={(created) => {
            setMyStories((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
            setDrafts(loadStoryDrafts(profile.uid));
          }}
          onStoryDeleted={(storyId) => {
            setMyStories((prev) => prev.filter((s) => s.id !== storyId));
          }}
        />
      )}

      {/* Story Viewer Modal */}
      {storyViewerOpen && storyViewerList.length > 0 && (
        <StoryViewerModal
          stories={storyViewerList}
          currentUser={profile}
          members={members}
          onClose={() => setStoryViewerOpen(false)}
          onStoryDeleted={(storyId) => {
            setMyStories((prev) => prev.filter((s) => s.id !== storyId));
            setStoryViewerList((prev) => prev.filter((s) => s.id !== storyId));
          }}
          onStoryUpdated={(updated) => {
            setMyStories((prev) =>
              prev.map((s) => (s.id === updated.id ? updated : s)),
            );
            setStoryViewerList((prev) =>
              prev.map((s) => (s.id === updated.id ? updated : s)),
            );
          }}
          onStoryCreated={(created) => {
            setMyStories((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
          }}
          onHighlightCreated={(created) => {
            setHighlights((prev) => [created, ...prev.filter((h) => h.id !== created.id)]);
          }}
        />
      )}
    </div>
  );
}
