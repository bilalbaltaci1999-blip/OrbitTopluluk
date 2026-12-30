import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { RefreshCw } from 'lucide-react';
import { auth } from './firebase';
import {
  deletePost,
  fetchPublicPosts,
  fetchUserLikedPostIds,
  fetchUserProfile,
  togglePostLike,
  updatePost,
} from './services/socialService';
import {
  POST_CATEGORIES,
  type AppView,
  type PostCategory,
  type PostItem,
  type PublicProfile,
} from './types';
import { AuthScreen } from './components/AuthScreen';
import { VerifyEmailScreen } from './components/VerifyEmailScreen';
import { OnboardingScreen } from './components/OnboardingScreen';
import { PostComposer } from './components/PostComposer';
import { PostCard } from './components/PostCard';
import { ProfileView } from './components/ProfileView';
import { MembersView } from './components/MembersView';
import { ActivityView } from './components/ActivityView';
import { Avatar } from './components/Avatar';
import { MobileBottomNav } from './components/MobileBottomNav';

const FILTER_OPTIONS: Array<PostCategory | 'Tümü'> = ['Tümü', ...POST_CATEGORIES];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [verificationTick, setVerificationTick] = useState(0);

  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileRetryTick, setProfileRetryTick] = useState(0);
  const [profile, setProfile] = useState<PublicProfile | null>(null);

  const [activeView, setActiveView] = useState<AppView>('feed');
  const [activeCategory, setActiveCategory] = useState<PostCategory | 'Tümü'>('Tümü');
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setProfileError(null);
        setPosts([]);
        setLikedIds(new Set());
        setActiveView('feed');
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;

    let cancelled = false;
    const loadProfile = async () => {
      setProfileLoading(true);
      setProfileError(null);
      try {
        const fetched = await fetchUserProfile(user.uid);
        if (!cancelled) setProfile(fetched);
      } catch {
        if (!cancelled) {
          setProfileError(
            'Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.',
          );
        }
      } finally {
        if (!cancelled) setProfileLoading(false);
      }
    };
    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, verificationTick, profileRetryTick]);

  const loadFeed = useCallback(async () => {
    if (!user || !profile) return;
    setFeedLoading(true);
    setFeedError(null);
    try {
      const list = await fetchPublicPosts(activeCategory);
      setPosts(list);
      const liked = await fetchUserLikedPostIds(
        list.map((p) => p.id),
        user.uid,
      );
      setLikedIds(liked);
    } catch {
      setFeedError('Akış yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.');
    } finally {
      setFeedLoading(false);
    }
  }, [user, profile, activeCategory]);

  useEffect(() => {
    if (!profile || activeView !== 'feed') return;
    void loadFeed();
  }, [profile, activeView, activeCategory, loadFeed]);

  const handleToggleLike = async (post: PostItem) => {
    if (!user) return;
    const currentlyLiked = likedIds.has(post.id);
    const nextLiked = await togglePostLike({ postId: post.id, uid: user.uid, currentlyLiked });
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

  const handleEditPost = async (post: PostItem, content: string, category: PostCategory) => {
    await updatePost({ postId: post.id, content, category });
    setPosts((prev) => {
      const next = prev.map((item) =>
        item.id === post.id ? { ...item, content, category } : item,
      );
      if (activeCategory !== 'Tümü' && category !== activeCategory) {
        return next.filter((item) => item.id !== post.id);
      }
      return next;
    });
  };

  const handleDeletePost = async (post: PostItem) => {
    if (!user) return;
    await deletePost(post.id, user.uid);
    setPosts((prev) => prev.filter((item) => item.id !== post.id));
    setProfile((prev) =>
      prev ? { ...prev, postsCount: Math.max(0, prev.postsCount - 1) } : prev,
    );
  };

  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#160F3A] via-[#26195E] to-[#34237A] flex flex-col items-center justify-center overflow-hidden">
        <div className="relative flex items-center justify-center">
          <span className="absolute w-24 h-24 rounded-3xl border-2 border-[#E56B2E]/50 anim-loader-ring" />
          <img
            src="/assets/aistudio/orbit-resmi-tilki-logo_fc5e8412.png"
            alt="Orbit Sohbet"
            className="relative w-16 h-16 rounded-2xl object-cover shadow-[0_20px_50px_rgba(0,0,0,0.4)] ring-4 ring-white/15 anim-intro-logo"
          />
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  if (!user.emailVerified) {
    return (
      <VerifyEmailScreen
        user={user}
        onVerified={() => {
          setUser(auth.currentUser);
          setVerificationTick((n) => n + 1);
        }}
      />
    );
  }

  if (profileError) {
    return (
      <div className="min-h-screen bg-[#F5F5F9] flex items-center justify-center p-5">
        <div className="max-w-sm w-full bg-white border border-[#E6E6EE] rounded-2xl p-8 text-center">
          <img
            src="/assets/aistudio/orbit-resmi-tilki-logo_fc5e8412.png"
            alt="Orbit Sohbet"
            className="w-14 h-14 rounded-2xl object-cover mx-auto mb-4 ring-4 ring-[#34237A]/10"
          />
          <h1 className="font-display text-xl font-semibold text-[#1E1B2E] mb-2">
            Bağlantı kurulamadı
          </h1>
          <p className="text-[13px] text-[#6B6880] leading-relaxed mb-6">
            {profileError}
          </p>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => setProfileRetryTick((n) => n + 1)}
              className="w-full h-11 flex items-center justify-center gap-2 bg-[#34237A] hover:bg-[#291A63] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Tekrar Dene
            </button>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="w-full h-10 text-xs font-medium text-[#6B6880] hover:text-[#1E1B2E] transition-colors cursor-pointer"
            >
              Çıkış yap
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <OnboardingScreen
        user={user}
        onComplete={(createdProfile) => setProfile(createdProfile)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F5F9] flex flex-col pb-24">
      {/* Main Content */}
      <main className="w-full max-w-[1120px] mx-auto px-4 sm:px-6 pt-7 flex-1">
        <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-7 items-start">
          {/* Left profile summary rail (desktop) */}
          <aside className="hidden lg:block sticky top-7">
            <div className="bg-white border border-[#E6E6EE] rounded-2xl p-6">
              <div className="flex items-center gap-3 mb-4">
                <Avatar name={profile.displayName} src={profile.photoURL} size="lg" />
                <div className="min-w-0">
                  <h2 className="font-display text-base font-semibold text-[#1E1B2E] truncate">
                    {profile.displayName}
                  </h2>
                  <p className="text-xs font-mono text-[#7B7891] truncate">
                    @{profile.username}
                  </p>
                </div>
              </div>
              {profile.bio && (
                <p className="text-[13px] text-[#4E4B63] leading-relaxed mb-4">{profile.bio}</p>
              )}
              <div className="pt-4 border-t border-[#EBEBF2] flex items-center justify-between text-xs text-[#6B6880]">
                <span>Paylaşım</span>
                <span className="font-semibold text-[#1E1B2E] tabular-nums">
                  {Math.max(0, profile.postsCount)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveView('profile')}
                className="w-full h-9 mt-4 px-3 text-xs font-medium text-[#34237A] bg-[#F3F1FA] hover:bg-[#E7E3F5] rounded-xl transition-colors cursor-pointer"
              >
                Profili Görüntüle
              </button>
            </div>
          </aside>

          {/* Center workspace column */}
          <div className="max-w-[680px] w-full space-y-5">
            {activeView === 'feed' && (
              <>
                <PostComposer
                  profile={profile}
                  onPostCreated={(newPost) => {
                    if (activeCategory === 'Tümü' || activeCategory === newPost.category) {
                      setPosts((prev) => [newPost, ...prev]);
                    } else {
                      setActiveCategory('Tümü');
                    }
                    setProfile((prev) =>
                      prev ? { ...prev, postsCount: prev.postsCount + 1 } : prev,
                    );
                  }}
                />

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1 p-1 bg-[#EBEBF2] rounded-xl overflow-x-auto">
                    {FILTER_OPTIONS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setActiveCategory(option)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          activeCategory === option
                            ? 'bg-white text-[#1E1B2E] shadow-xs'
                            : 'text-[#6B6880] hover:text-[#1E1B2E]'
                        }`}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadFeed()}
                    disabled={feedLoading}
                    aria-label="Akışı yenile"
                    className="h-9 w-9 flex items-center justify-center text-[#6B6880] hover:text-[#1E1B2E] bg-white border border-[#E6E6EE] rounded-xl transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${feedLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {feedError && (
                  <div className="bg-red-50 border border-red-200/80 rounded-2xl p-5 text-[13px] text-red-800">
                    {feedError}
                  </div>
                )}

                {feedLoading && posts.length === 0 ? (
                  <div className="space-y-4">
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="bg-white border border-[#E6E6EE] rounded-2xl p-6 animate-pulse"
                      >
                        <div className="flex items-center gap-3 mb-4">
                          <div className="w-10 h-10 rounded-full bg-[#EBEBF2]" />
                          <div className="space-y-2 flex-1">
                            <div className="h-3.5 w-32 bg-[#EBEBF2] rounded" />
                            <div className="h-3 w-24 bg-[#F5F5F9] rounded" />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <div className="h-3.5 w-full bg-[#F5F5F9] rounded" />
                          <div className="h-3.5 w-3/4 bg-[#F5F5F9] rounded" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : posts.length === 0 ? (
                  <div className="bg-white border border-[#E6E6EE] rounded-2xl p-10 text-center">
                    <h3 className="font-display text-lg font-semibold text-[#1E1B2E] mb-1">
                      Bu kategoride henüz paylaşım yok
                    </h3>
                    <p className="text-[13px] text-[#6B6880]">
                      İlk gönderiyi yukarıdaki alandan paylaşarak sohbeti başlat.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {posts.map((post) => (
                      <PostCard
                        key={post.id}
                        post={post}
                        currentUserId={profile.uid}
                        isLiked={likedIds.has(post.id)}
                        onToggleLike={handleToggleLike}
                        onEdit={handleEditPost}
                        onDelete={handleDeletePost}
                      />
                    ))}
                  </div>
                )}
              </>
            )}

            {activeView === 'members' && <MembersView currentUserId={profile.uid} />}

            {activeView === 'activity' && (
              <ActivityView
                profile={profile}
                onGoToFeed={() => setActiveView('feed')}
                onGoToMembers={() => setActiveView('members')}
                onGoToProfile={() => setActiveView('profile')}
                onChatOpenChange={setChatOpen}
              />
            )}

            {activeView === 'profile' && (
              <ProfileView
                profile={profile}
                userEmail={user.email}
                onProfileUpdated={(next) => setProfile(next)}
                onSignOut={() => void signOut(auth)}
                onPostsCountDelta={(delta) =>
                  setProfile((prev) =>
                    prev ? { ...prev, postsCount: Math.max(0, prev.postsCount + delta) } : prev,
                  )
                }
              />
            )}
          </div>
        </div>
      </main>

      {!chatOpen && (
        <MobileBottomNav
          activeView={activeView}
          profile={profile}
          onSelectView={setActiveView}
          onPostCreated={(newPost) => {
            if (activeCategory === 'Tümü' || activeCategory === newPost.category) {
              setPosts((prev) => [newPost, ...prev]);
            } else {
              setActiveCategory('Tümü');
            }
            setProfile((prev) =>
              prev ? { ...prev, postsCount: prev.postsCount + 1 } : prev,
            );
          }}
        />
      )}
    </div>
  );
}
