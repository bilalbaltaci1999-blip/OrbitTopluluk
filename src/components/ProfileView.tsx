import { useEffect, useState, type FormEvent } from 'react';
import {
  Calendar,
  MapPin,
  Pencil,
  Plus,
  Check,
  X,
  Loader2,
  AlertCircle,
  LogOut,
  Trash2,
} from 'lucide-react';
import type {
  PostCategory,
  PostItem,
  PublicProfile,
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
  const [bannerFailed, setBannerFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio);
  const [location, setLocation] = useState(profile.location);
  const [photoURL, setPhotoURL] = useState(profile.photoURL);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [posts, setPosts] = useState<PostItem[]>([]);
  const [highlights, setHighlights] = useState<StoryHighlight[]>([]);
  const [myStories, setMyStories] = useState<StoryItem[]>([]);
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [deletingHighlightId, setDeletingHighlightId] = useState<string | null>(null);
  const [storyComposerOpen, setStoryComposerOpen] = useState(false);
  const [storyViewerOpen, setStoryViewerOpen] = useState(false);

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

  const handleSave = async (e: FormEvent<HTMLFormElement>) => {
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
      setEditing(false);
    } catch {
      setError('Profil güncellenemedi. Lütfen tekrar deneyin.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLike = async (post: PostItem) => {
    const currentlyLiked = likedIds.has(post.id);
    const nextLiked = await togglePostLike({ postId: post.id, uid: profile.uid, currentlyLiked });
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
  };

  const handleEdit = async (post: PostItem, content: string, category: PostCategory) => {
    await updatePost({ postId: post.id, content, category });
    setPosts((prev) =>
      prev.map((item) => (item.id === post.id ? { ...item, content, category } : item)),
    );
  };

  const handleDelete = async (post: PostItem) => {
    await deletePost(post.id, profile.uid);
    setPosts((prev) => prev.filter((item) => item.id !== post.id));
    onPostsCountDelta(-1);
  };

  const joinedLabel = profile.createdAt?.toDate
    ? profile.createdAt.toDate().toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })
    : 'Yeni üye';

  return (
    <div className="space-y-6">
      <section className="bg-white border border-[#E6E6EE] rounded-2xl overflow-hidden">
        <div className="relative h-44 sm:h-48 bg-[#241957] overflow-hidden">
          {!bannerFailed ? (
            <img
              src="/src/assets/images/profile_banner_minimal_1798661966515.jpg"
              alt="Profil kapak görseli"
              referrerPolicy="no-referrer"
              onError={() => setBannerFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-r from-[#1B1345] via-[#2A1D66] to-[#34237A]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#1B1345]/45 via-[#34237A]/15 to-transparent" />
        </div>

        <div className="px-6 pb-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-14 mb-5 relative z-10">
            <div className="relative w-fit shrink-0">
              <button
                type="button"
                onClick={() =>
                  myStories.length > 0
                    ? setStoryViewerOpen(true)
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
                      : 'bg-white shadow-sm ring-1 ring-[#E6E6EE] group-hover:ring-[#34237A]/40'
                  }`}
                >
                  <div className="p-[3px] bg-white rounded-full">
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
                className="absolute bottom-1 right-1 w-7 h-7 rounded-full bg-[#34237A] hover:bg-[#291A63] text-white ring-[3px] ring-white flex items-center justify-center cursor-pointer transition-colors shadow-xs"
              >
                <Plus className="w-4 h-4" strokeWidth={2.75} />
              </button>
            </div>
            {!editing && (
              <div className="flex items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    setDisplayName(profile.displayName);
                    setBio(profile.bio);
                    setLocation(profile.location);
                    setPhotoURL(profile.photoURL);
                    setError(null);
                    setEditing(true);
                  }}
                  className="inline-flex items-center justify-center gap-2 h-9 px-4 text-xs font-medium text-[#1E1B2E] bg-white border border-[#E0E0EA] hover:border-[#C5C3D6] hover:bg-[#FAFAFC] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Profili Düzenle
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  aria-label="Çıkış yap"
                  title="Çıkış yap"
                  className="inline-flex items-center justify-center w-9 h-9 text-[#6B6880] hover:text-red-600 bg-white border border-[#E0E0EA] hover:border-red-200 hover:bg-red-50 rounded-xl transition-colors cursor-pointer shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {!editing ? (
            <div>
              <h1 className="font-display text-2xl font-semibold text-[#1E1B2E]">
                {profile.displayName}
              </h1>
              <p className="text-sm font-mono text-[#7B7891] mt-0.5">@{profile.username}</p>

              {profile.bio && (
                <p className="mt-3 text-[15px] text-[#3B3750] leading-relaxed max-w-[60ch]">
                  {profile.bio}
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#6B6880]">
                {profile.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {profile.location}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  {joinedLabel} tarihinde katıldı
                </span>
                {userEmail && <span>Hesap: {userEmail}</span>}
              </div>

              <div className="mt-5 pt-4 border-t border-[#EBEBF2] flex items-center gap-6 text-sm">
                <div>
                  <span className="font-semibold text-[#1E1B2E] tabular-nums">
                    {Math.max(0, profile.postsCount)}
                  </span>{' '}
                  <span className="text-[#6B6880]">Gönderi</span>
                </div>
                {highlights.length > 0 && (
                  <div>
                    <span className="font-semibold text-[#1E1B2E] tabular-nums">
                      {highlights.length}
                    </span>{' '}
                    <span className="text-[#6B6880]">Öne Çıkan</span>
                  </div>
                )}
              </div>

              {highlights.length > 0 && (
                <div className="mt-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7B7891] mb-3">
                    Öne Çıkanlar
                  </p>
                  <div className="flex items-start gap-3.5 overflow-x-auto pb-1">
                    {highlights.map((item) => (
                      <div
                        key={item.id}
                        className="group relative flex flex-col items-center gap-1.5 shrink-0 w-[72px]"
                      >
                        <div className="relative p-[2px] rounded-2xl border border-[#E0E0EA] bg-white">
                          <div
                            className={`relative w-[64px] h-[64px] rounded-[14px] overflow-hidden flex items-center justify-center p-1.5 ${getStoryThemeClass(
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
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-white border border-[#E0E0EA] text-[#6B6880] hover:text-red-600 hover:border-red-200 flex items-center justify-center shadow-xs cursor-pointer disabled:opacity-50"
                          >
                            {deletingHighlightId === item.id ? (
                              <Loader2 className="w-2.5 h-2.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-2.5 h-2.5" />
                            )}
                          </button>
                        </div>
                        <span className="text-[11px] font-medium text-[#1E1B2E] truncate w-full text-center">
                          {item.title}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              {error && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200/80 text-red-800 text-[13px]">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="edit-name" className="block text-[13px] font-medium text-[#1E1B2E] mb-1.5">
                    Ad Soyad
                  </label>
                  <input
                    id="edit-name"
                    type="text"
                    maxLength={LIMITS.DISPLAY_NAME_MAX}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full h-11 px-3.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12"
                  />
                </div>
                <div>
                  <label htmlFor="edit-location" className="block text-[13px] font-medium text-[#1E1B2E] mb-1.5">
                    Şehir
                  </label>
                  <input
                    id="edit-location"
                    type="text"
                    maxLength={LIMITS.LOCATION_MAX}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Örn. Ankara"
                    className="w-full h-11 px-3.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-photo" className="block text-[13px] font-medium text-[#1E1B2E] mb-1.5">
                  Profil Fotoğrafı URL <span className="font-normal text-[#8A889E]">(https:// ile başlamalı)</span>
                </label>
                <input
                  id="edit-photo"
                  type="url"
                  maxLength={LIMITS.PHOTO_URL_MAX}
                  value={photoURL}
                  onChange={(e) => setPhotoURL(e.target.value)}
                  placeholder="https://..."
                  className="w-full h-11 px-3.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="edit-bio" className="block text-[13px] font-medium text-[#1E1B2E]">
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
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 resize-none"
                />
              </div>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 h-10 px-5 text-sm font-medium text-white bg-[#34237A] hover:bg-[#291A63] rounded-xl cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  Kaydet
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 h-10 px-4 text-sm font-medium text-[#6B6880] hover:text-[#1E1B2E] rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <X className="w-4 h-4" />
                  Vazgeç
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      <div className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#1E1B2E] px-1">
          Paylaşımlarım
        </h2>
        {loadingPosts ? (
          <div className="bg-white border border-[#E6E6EE] rounded-2xl p-8 text-center text-[13px] text-[#6B6880]">
            Gönderiler yükleniyor...
          </div>
        ) : posts.length === 0 ? (
          <div className="bg-white border border-[#E6E6EE] rounded-2xl p-10 text-center">
            <p className="text-[13px] text-[#6B6880]">
              Henüz bir gönderi paylaşmadın. Akış sekmesinden ilk paylaşımını oluşturabilirsin.
            </p>
          </div>
        ) : (
          posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              currentUserId={profile.uid}
              isLiked={likedIds.has(post.id)}
              onToggleLike={handleToggleLike}
              onEdit={handleEdit}
              onDelete={handleDelete}
            />
          ))
        )}
      </div>

      {/* Story Composer Modal */}
      {storyComposerOpen && (
        <StoryComposerModal
          profile={profile}
          myStories={myStories}
          onClose={() => setStoryComposerOpen(false)}
          onStoryPublished={(created) => {
            setMyStories((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
          }}
          onStoryDeleted={(storyId) => {
            setMyStories((prev) => prev.filter((s) => s.id !== storyId));
          }}
        />
      )}

      {/* Story Viewer Modal */}
      {storyViewerOpen && myStories.length > 0 && (
        <StoryViewerModal
          stories={myStories}
          currentUser={profile}
          members={members}
          onClose={() => setStoryViewerOpen(false)}
          onStoryDeleted={(storyId) => {
            setMyStories((prev) => prev.filter((s) => s.id !== storyId));
          }}
          onStoryUpdated={(updated) => {
            setMyStories((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
          }}
          onHighlightCreated={(created) => {
            setHighlights((prev) => [created, ...prev.filter((h) => h.id !== created.id)]);
          }}
        />
      )}
    </div>
  );
}
