import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Bookmark,
  Calendar,
  Check,
  ChevronDown,
  Copy,
  Heart,
  Layers,
  Lock,
  LogOut,
  MapPin,
  Menu,
  Pencil,
  Plus,
  QrCode,
  Repeat2,
  Trash2,
  UserPlus,
  X,
  Loader2,
  LayoutGrid,
} from 'lucide-react';
import type {
  PostCategory,
  PostItem,
  PublicProfile,
  StoryDraft,
  StoryHighlight,
  StoryItem,
} from '../types';
import { LIMITS, validateDisplayName, validatePhotoUrl } from '../lib/validation';
import { getStoryThemeClass } from '../lib/storyThemes';
import {
  deletePost,
  deleteStoryHighlight,
  fetchMyStories,
  fetchPublicMembers,
  fetchUserHighlights,
  fetchUserLikedPostIds,
  fetchUserPosts,
  togglePostLike,
  updatePost,
  updateUserProfile,
} from '../services/socialService';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';
import { StoryComposerModal } from './StoryComposerModal';
import { StoryViewerModal } from './StoryViewerModal';

type ProfileTab = 'posts' | 'private' | 'stories' | 'saved' | 'likes';

interface ProfileViewProps {
  profile: PublicProfile;
  userEmail: string | null;
  onProfileUpdated: (next: PublicProfile) => void;
  onPostsCountDelta: (delta: number) => void;
  onSignOut: () => void;
}

function getProfileNoteKey(uid: string): string {
  return `orbit_profile_note_${uid}`;
}

function loadProfileNote(uid: string): string {
  try {
    return localStorage.getItem(getProfileNoteKey(uid)) ?? '';
  } catch {
    return '';
  }
}

function saveProfileNote(uid: string, note: string): void {
  try {
    localStorage.setItem(getProfileNoteKey(uid), note.trim().slice(0, 40));
  } catch {
    // Ignore storage quota errors
  }
}

function loadStoryDrafts(uid: string): StoryDraft[] {
  try {
    const raw = localStorage.getItem(`orbit_story_drafts_${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as StoryDraft[]) : [];
  } catch {
    return [];
  }
}

export function ProfileView({
  profile,
  userEmail,
  onProfileUpdated,
  onPostsCountDelta,
  onSignOut,
}: ProfileViewProps) {
  const [bannerFailed, setBannerFailed] = useState(false);
  const [activeTab, setActiveTab] = useState<ProfileTab>('posts');

  // Edit profile modal state
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio);
  const [location, setLocation] = useState(profile.location);
  const [photoURL, setPhotoURL] = useState(profile.photoURL);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Quick sheets & modals
  const [menuOpen, setMenuOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [profileNote, setProfileNote] = useState(() => loadProfileNote(profile.uid));
  const [noteDraft, setNoteDraft] = useState('');
  const [selectedPost, setSelectedPost] = useState<PostItem | null>(null);
  const [membersSheetOpen, setMembersSheetOpen] = useState(false);

  // Real Firestore data
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [highlights, setHighlights] = useState<StoryHighlight[]>([]);
  const [myStories, setMyStories] = useState<StoryItem[]>([]);
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [drafts, setDrafts] = useState<StoryDraft[]>(() => loadStoryDrafts(profile.uid));
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [deletingHighlightId, setDeletingHighlightId] = useState<string | null>(null);

  // Story modals
  const [storyComposerOpen, setStoryComposerOpen] = useState(false);
  const [storyViewerOpen, setStoryViewerOpen] = useState(false);
  const [storyViewerList, setStoryViewerList] = useState<StoryItem[]>([]);

  useEffect(() => {
    setProfileNote(loadProfileNote(profile.uid));
    setDrafts(loadStoryDrafts(profile.uid));
  }, [profile.uid]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingPosts(true);
      try {
        const [list, highlightList, storyList, memberList] = await Promise.all([
          fetchUserPosts(profile.uid),
          fetchUserHighlights(profile.uid).catch(() => [] as StoryHighlight[]),
          fetchMyStories(profile.uid).catch(() => [] as StoryItem[]),
          fetchPublicMembers().catch(() => [] as PublicProfile[]),
        ]);
        if (!active) return;
        setPosts(list);
        setHighlights(highlightList);
        setMyStories(storyList);
        setMembers(memberList.filter((m) => m.uid !== profile.uid));
        const liked = await fetchUserLikedPostIds(
          list.map((p) => p.id),
          profile.uid,
        );
        if (active) setLikedIds(liked);
      } finally {
        if (active) setLoadingPosts(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [profile.uid]);

  const totalLikes = useMemo(
    () => posts.reduce((sum, p) => sum + Math.max(0, p.likesCount), 0),
    [posts],
  );
  const privateStories = useMemo(
    () => myStories.filter((s) => s.visibility === 'private'),
    [myStories],
  );
  const likedPosts = useMemo(
    () => posts.filter((p) => likedIds.has(p.id)),
    [posts, likedIds],
  );

  const openEditProfile = () => {
    setDisplayName(profile.displayName);
    setBio(profile.bio);
    setLocation(profile.location);
    setPhotoURL(profile.photoURL);
    setError(null);
    setMenuOpen(false);
    setEditModalOpen(true);
  };

  const openStoriesViewer = (list: StoryItem[]) => {
    if (list.length === 0) return;
    setStoryViewerList(list);
    setStoryViewerOpen(true);
  };

  const handleDeleteHighlight = async (highlightId: string) => {
    if (deletingHighlightId) return;
    setDeletingHighlightId(highlightId);
    try {
      await deleteStoryHighlight(highlightId);
      setHighlights((prev) => prev.filter((item) => item.id !== highlightId));
    } finally {
      setDeletingHighlightId(null);
    }
  };

  const handleSaveProfile = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    const nameErr = validateDisplayName(displayName);
    if (nameErr) {
      setError(nameErr);
      return;
    }
    const urlErr = validatePhotoUrl(photoURL);
    if (urlErr) {
      setError(urlErr);
      return;
    }

    setSaving(true);
    try {
      await updateUserProfile({
        uid: profile.uid,
        displayName,
        bio,
        location,
        photoURL,
      });
      onProfileUpdated({
        ...profile,
        displayName: displayName.trim(),
        bio: bio.trim(),
        location: location.trim(),
        photoURL: photoURL.trim(),
      });
      setEditModalOpen(false);
    } catch {
      setError('Profil güncellenemedi. Lütfen tekrar deneyin.');
    } finally {
      setSaving(false);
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
    const trimmed = noteDraft.trim().slice(0, 40);
    setProfileNote(trimmed);
    saveProfileNote(profile.uid, trimmed);
    setNoteOpen(false);
  };

  const handleCopyHandle = async () => {
    try {
      await navigator.clipboard.writeText(`@${profile.username}`);
      setCopiedHandle(true);
      window.setTimeout(() => setCopiedHandle(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const joinedLabel = profile.createdAt?.toDate
    ? profile.createdAt.toDate().toLocaleDateString('tr-TR', {
        month: 'long',
        year: 'numeric',
      })
    : 'Yeni üye';

  const latestDraft = drafts[0] ?? null;

  const tabs: Array<{ id: ProfileTab; label: string; icon: typeof LayoutGrid }> = [
    { id: 'posts', label: 'Gönderiler', icon: LayoutGrid },
    { id: 'private', label: 'Özel', icon: Lock },
    { id: 'stories', label: 'Hikâyeler', icon: Repeat2 },
    { id: 'saved', label: 'Öne Çıkanlar', icon: Bookmark },
    { id: 'likes', label: 'Beğeniler', icon: Heart },
  ];

  return (
    <div className="bg-white border border-[#E6E6EE] rounded-2xl overflow-hidden min-h-[calc(100vh-140px)] flex flex-col">
      {/* Top Cover Banner with Smooth Fade into White (matching IMG_2937) */}
      <div className="relative">
        <div className="relative h-40 sm:h-48 w-full overflow-hidden bg-[#241957]">
          {!bannerFailed ? (
            <img
              src="/src/assets/images/profile_banner_minimal_1798661966515.jpg"
              alt="Profil kapak görseli"
              referrerPolicy="no-referrer"
              onError={() => setBannerFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#1B1345] via-[#34237A] to-[#4A3898]" />
          )}
          {/* Soft fade into white behind identity header */}
          <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-white/25 to-white" />
        </div>

        {/* Floating Top Action Buttons over Banner */}
        <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={openEditProfile}
            aria-label="Profili düzenle"
            title="Profili düzenle"
            className="w-9 h-9 rounded-full bg-black/55 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-xs transition-colors cursor-pointer"
          >
            <Pencil className="w-[17px] h-[17px]" strokeWidth={2} />
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMembersSheetOpen(true)}
              aria-label="Topluluk üyeleri"
              title="Topluluk üyeleri"
              className="relative w-9 h-9 rounded-full bg-black/55 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-xs transition-colors cursor-pointer"
            >
              <UserPlus className="w-[17px] h-[17px]" strokeWidth={2} />
              {members.length > 0 && (
                <span className="absolute -bottom-1 -left-1 min-w-[18px] h-[16px] px-1 rounded-full bg-white text-[#1E1B2E] text-[10px] font-bold flex items-center justify-center shadow-xs tabular-nums">
                  {members.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Menü"
              title="Menü"
              className="w-9 h-9 rounded-full bg-black/55 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-xs transition-colors cursor-pointer"
            >
              <Menu className="w-[18px] h-[18px]" strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* Identity Row overlapping bottom of banner (matching IMG_2937) */}
        <div className="relative z-10 px-4 -mt-14 sm:-mt-16 flex items-end justify-between gap-3">
          {/* Left: Name, @handle + QR, Stats Row */}
          <div className="min-w-0 flex-1 pb-1">
            <button
              type="button"
              onClick={openEditProfile}
              className="inline-flex items-center gap-1 max-w-full text-left cursor-pointer group"
            >
              <h1 className="font-display text-[23px] sm:text-[26px] font-extrabold text-[#12101A] tracking-tight truncate leading-tight">
                {profile.displayName}
              </h1>
              <ChevronDown className="w-4 h-4 text-[#12101A] shrink-0 mt-0.5 group-hover:translate-y-0.5 transition-transform" />
            </button>

            <div className="mt-0.5 flex items-center gap-1.5">
              <span className="text-[13px] font-medium text-[#5A576C] truncate">
                @{profile.username}
              </span>
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                aria-label="Profil QR kodu"
                title="Profil kodunu göster"
                className="text-[#5A576C] hover:text-[#12101A] cursor-pointer shrink-0"
              >
                <QrCode className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Real Stats Row */}
            <div className="mt-3.5 flex items-center gap-5 sm:gap-7">
              <button
                type="button"
                onClick={() => setActiveTab('posts')}
                className="text-left cursor-pointer"
              >
                <p className="text-[17px] font-bold text-[#12101A] leading-none tabular-nums">
                  {Math.max(0, profile.postsCount)}
                </p>
                <p className="text-[12px] text-[#7B7891] mt-1">Gönderi</p>
              </button>

              <button
                type="button"
                onClick={() => setMembersSheetOpen(true)}
                className="text-left cursor-pointer"
              >
                <p className="text-[17px] font-bold text-[#12101A] leading-none tabular-nums">
                  {members.length}
                </p>
                <p className="text-[12px] text-[#7B7891] mt-1">Üye</p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('likes')}
                className="text-left cursor-pointer"
              >
                <p className="text-[17px] font-bold text-[#12101A] leading-none tabular-nums">
                  {totalLikes}
                </p>
                <p className="text-[12px] text-[#7B7891] mt-1">Beğeniler</p>
              </button>
            </div>
          </div>

          {/* Right: Thought-Bubble Note + Avatar with Story Ring & Cyan '+' Badge */}
          <div className="relative flex flex-col items-center shrink-0 pt-6">
            <button
              type="button"
              onClick={() => {
                setNoteDraft(profileNote);
                setNoteOpen(true);
              }}
              className="relative mb-[-6px] z-20 max-w-[126px] px-3 py-1.5 rounded-2xl bg-white shadow-md border border-[#F0F0F5] text-[12px] font-medium text-[#1E1B2E] leading-tight truncate cursor-pointer hover:bg-[#FAFAFC] transition-colors"
              title="Durum notunu düzenle"
            >
              {profileNote || 'Not ekle...'}
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-full bg-white shadow-xs absolute -bottom-1 left-5"
              />
            </button>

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
                      ? 'bg-gradient-to-tr from-[#34237A] via-[#E56B2E] to-[#F59E0B]'
                      : 'bg-white shadow-sm ring-1 ring-[#ECECF2]'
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
          </div>
        </div>
      </div>

      {/* Bio */}
      <div className="px-4 pt-3.5 pb-2">
        {profile.bio ? (
          <p className="text-[14px] text-[#1E1B2E] leading-relaxed max-w-[60ch]">
            {profile.bio}
          </p>
        ) : (
          <button
            type="button"
            onClick={openEditProfile}
            className="text-[13px] text-[#8A889E] hover:text-[#34237A] cursor-pointer"
          >
            Biyografi ekle...
          </button>
        )}
      </div>

      {/* Squircle Highlights Row: + Yeni + Saved Highlights (matching IMG_2937) */}
      <div className="px-4 pt-3 pb-4 flex items-start gap-3.5 overflow-x-auto">
        <button
          type="button"
          onClick={() =>
            myStories.length > 0
              ? openStoriesViewer(myStories)
              : setStoryComposerOpen(true)
          }
          className="flex flex-col items-center gap-1.5 shrink-0 w-[70px] cursor-pointer group"
        >
          <span className="w-[68px] h-[68px] rounded-[22px] border border-[#E6E6EE] bg-white group-hover:bg-[#FAFAFC] flex items-center justify-center transition-colors">
            <Plus className="w-6 h-6 text-[#1E1B2E]" strokeWidth={1.8} />
          </span>
          <span className="text-[12px] font-medium text-[#1E1B2E]">Yeni</span>
        </button>

        {highlights.map((item) => (
          <div
            key={item.id}
            className="group relative flex flex-col items-center gap-1.5 shrink-0 w-[70px]"
          >
            <div className="relative p-[2px] rounded-[22px] border border-[#E2E2EC] bg-white">
              <div
                className={`relative w-[64px] h-[64px] rounded-[19px] overflow-hidden flex items-center justify-center p-1.5 ${getStoryThemeClass(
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
                {item.coverText && (
                  <span className="relative z-10 text-[9px] font-semibold text-white text-center line-clamp-3 leading-tight drop-shadow">
                    {item.coverText}
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={deletingHighlightId === item.id}
                onClick={() => void handleDeleteHighlight(item.id)}
                aria-label={`${item.title} öne çıkanını sil`}
                title="Öne çıkanı sil"
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-white border border-[#E0E0EA] text-[#6B6880] hover:text-red-600 flex items-center justify-center shadow-xs cursor-pointer disabled:opacity-50"
              >
                {deletingHighlightId === item.id ? (
                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                ) : (
                  <Trash2 className="w-2.5 h-2.5" />
                )}
              </button>
            </div>
            <span className="text-[12px] font-medium text-[#1E1B2E] truncate w-full text-center">
              {item.title}
            </span>
          </div>
        ))}
      </div>

      {/* 5-Icon Content Tab Bar (matching IMG_2937) */}
      <div className="grid grid-cols-5 border-b border-[#EFEFF5] shrink-0">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-label={tab.label}
              title={tab.label}
              className={`relative h-11 flex items-center justify-center transition-colors cursor-pointer ${
                isActive ? 'text-[#12101A]' : 'text-[#8A889E] hover:text-[#1E1B2E]'
              }`}
            >
              <Icon className="w-[21px] h-[21px]" strokeWidth={isActive ? 2.2 : 1.7} />
              {isActive && (
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-10 h-[2px] bg-[#12101A] rounded-full" />
              )}
            </button>
          );
        })}
      </div>

      {/* 3-Column Tab Content Grid */}
      <div className="flex-1 bg-white">
        {loadingPosts ? (
          <div className="py-12 text-center text-xs text-[#8A889E] flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Yükleniyor...</span>
          </div>
        ) : activeTab === 'posts' ? (
          <div>
            {(latestDraft || posts.length > 0) && (
              <div className="grid grid-cols-3 gap-[2px] bg-white pt-[2px]">
                {/* Taslaklar Tile (matching IMG_2937) */}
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
                    <div className="absolute inset-0 bg-black/35" />
                    <span className="relative z-10 text-[12px] font-semibold text-white">
                      Taslaklar: {drafts.length}
                    </span>
                    <span className="relative z-10 text-[10px] font-medium text-white/90 inline-flex items-center gap-1">
                      <Layers className="w-3 h-3" />
                      Devam et
                    </span>
                  </button>
                )}

                {posts.map((post) => (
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

            <p className="py-10 text-center text-[13px] text-[#8A889E]">
              Başka sonuç yok
            </p>
          </div>
        ) : activeTab === 'private' ? (
          privateStories.length === 0 ? (
            <p className="py-12 text-center text-[13px] text-[#8A889E]">
              Başka sonuç yok
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-[2px] pt-[2px]">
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
                  <Lock className="relative z-10 w-3.5 h-3.5 text-white/90" />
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
              Başka sonuç yok
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-[2px] pt-[2px]">
              {myStories.map((story) => (
                <button
                  key={story.id}
                  type="button"
                  onClick={() => openStoriesViewer(myStories)}
                  className={`relative aspect-[3/4] overflow-hidden p-2.5 flex flex-col justify-end text-left cursor-pointer ${getStoryThemeClass(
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
              Başka sonuç yok
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-[2px] pt-[2px]">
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
            Başka sonuç yok
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-[2px] pt-[2px]">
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
            <div className="mt-4 flex items-center gap-2">
              {profileNote && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileNote('');
                    saveProfileNote(profile.uid, '');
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

      {/* QR / Handle Modal */}
      {qrOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setQrOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[320px] bg-white rounded-2xl p-6 text-center shadow-2xl"
          >
            <div className="flex justify-center mb-3">
              <Avatar name={profile.displayName} src={profile.photoURL} size="lg" />
            </div>
            <h2 className="font-display text-lg font-bold text-[#1E1B2E]">
              {profile.displayName}
            </h2>
            <p className="text-sm font-mono text-[#7B7891] mt-0.5">
              @{profile.username}
            </p>
            <div className="mt-4 p-4 rounded-2xl bg-[#F5F5F9] flex items-center justify-center">
              <QrCode className="w-24 h-24 text-[#1E1B2E]" strokeWidth={1.5} />
            </div>
            <button
              type="button"
              onClick={() => void handleCopyHandle()}
              className="w-full h-10 mt-4 rounded-full bg-[#1E1B2E] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {copiedHandle ? (
                <>
                  <Check className="w-3.5 h-3.5" /> Kopyalandı
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Kullanıcı adını kopyala
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Hamburger Menu Sheet (includes Sign Out) */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-end"
          onClick={() => setMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-white rounded-t-2xl px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl space-y-1"
          >
            <div className="w-10 h-1 rounded-full bg-[#D9D9E3] mx-auto mb-3" />
            <button
              type="button"
              onClick={openEditProfile}
              className="w-full py-3 px-2.5 flex items-center gap-3 text-sm font-medium text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-xl cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
              Profili düzenle
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setStoryComposerOpen(true);
              }}
              className="w-full py-3 px-2.5 flex items-center gap-3 text-sm font-medium text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-xl cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Hikâyeye ekle
            </button>
            <div className="px-2.5 py-2 text-xs text-[#7B7891] space-y-1 border-t border-[#F0F0F5] mt-1 pt-3">
              {profile.location && (
                <p className="inline-flex items-center gap-1.5 mr-3">
                  <MapPin className="w-3.5 h-3.5" /> {profile.location}
                </p>
              )}
              <p className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" /> {joinedLabel}
              </p>
              {userEmail && <p className="truncate">{userEmail}</p>}
            </div>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onSignOut();
              }}
              className="w-full py-3 px-2.5 flex items-center gap-3 text-sm font-semibold text-red-600 hover:bg-red-50 rounded-xl cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Çıkış yap
            </button>
          </div>
        </div>
      )}

      {/* Community Members Sheet */}
      {membersSheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-end"
          onClick={() => setMembersSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-white rounded-t-2xl px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-h-[65vh] flex flex-col shadow-2xl"
          >
            <div className="relative flex items-center justify-center mb-3 shrink-0">
              <h2 className="text-[16px] font-bold text-[#1E1B2E]">
                Topluluk üyeleri ({members.length})
              </h2>
              <button
                type="button"
                onClick={() => setMembersSheetOpen(false)}
                aria-label="Kapat"
                className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto divide-y divide-[#F2F2F6]">
              {members.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#8A889E]">
                  Henüz başka üye bulunmuyor.
                </p>
              ) : (
                members.map((m) => (
                  <div key={m.uid} className="py-2.5 flex items-center gap-3">
                    <Avatar name={m.displayName} src={m.photoURL} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#1E1B2E] truncate">
                        {m.displayName}
                      </p>
                      <p className="text-xs font-mono text-[#7B7891] truncate">
                        @{m.username}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {editModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => !saving && setEditModalOpen(false)}
        >
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[440px] bg-white rounded-t-2xl sm:rounded-2xl p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto"
          >
            <div className="relative flex items-center justify-center">
              <h2 className="text-[16px] font-bold text-[#1E1B2E]">
                Profili Düzenle
              </h2>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                aria-label="Kapat"
                className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200/80 text-red-800 text-[13px]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="edit-name"
                  className="block text-[13px] font-medium text-[#1E1B2E] mb-1.5"
                >
                  Ad Soyad
                </label>
                <input
                  id="edit-name"
                  type="text"
                  maxLength={LIMITS.DISPLAY_NAME_MAX}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-11 px-3.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl focus:bg-white focus:outline-none focus:border-[#34237A]"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-location"
                  className="block text-[13px] font-medium text-[#1E1B2E] mb-1.5"
                >
                  Şehir
                </label>
                <input
                  id="edit-location"
                  type="text"
                  maxLength={LIMITS.LOCATION_MAX}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Örn. Ankara"
                  className="w-full h-11 px-3.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl focus:bg-white focus:outline-none focus:border-[#34237A]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-photo"
                className="block text-[13px] font-medium text-[#1E1B2E] mb-1.5"
              >
                Profil Fotoğrafı URL{' '}
                <span className="font-normal text-[#8A889E]">(https:// ile)</span>
              </label>
              <input
                id="edit-photo"
                type="url"
                maxLength={LIMITS.PHOTO_URL_MAX}
                value={photoURL}
                onChange={(e) => setPhotoURL(e.target.value)}
                placeholder="https://..."
                className="w-full h-11 px-3.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl focus:bg-white focus:outline-none focus:border-[#34237A]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="edit-bio"
                  className="block text-[13px] font-medium text-[#1E1B2E]"
                >
                  Biyografi
                </label>
                <span className="text-xs text-[#8A889E] tabular-nums">
                  {bio.length}/{LIMITS.BIO_MAX}
                </span>
              </div>
              <textarea
                id="edit-bio"
                rows={3}
                maxLength={LIMITS.BIO_MAX}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl focus:bg-white focus:outline-none focus:border-[#34237A] resize-none"
              />
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 h-11 rounded-full bg-[#34237A] hover:bg-[#291A63] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                Kaydet
              </button>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                disabled={saving}
                className="h-11 px-5 rounded-full bg-[#F1F1F3] text-[#1E1B2E] text-sm font-medium cursor-pointer"
              >
                Vazgeç
              </button>
            </div>
          </form>
        </div>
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
          onHighlightCreated={(created) => {
            setHighlights((prev) => [created, ...prev.filter((h) => h.id !== created.id)]);
          }}
        />
      )}
    </div>
  );
}
