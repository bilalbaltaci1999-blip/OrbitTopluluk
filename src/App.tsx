import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { RefreshCw } from 'lucide-react';
import { auth } from './firebase';
import { mapFirestoreError } from './lib/firestoreErrors';
import {
  deletePost,
  fetchFollowingRelations,
  fetchPublicPosts,
  fetchUserLikedPostIds,
  fetchUserProfile,
  followMember,
  togglePostLike,
  unfollowMember,
} from './services/socialService';
import type {
  AppView,
  PostCategory,
  PostItem,
  PublicProfile,
} from './types';
import { AuthScreen } from './components/AuthScreen';
import { VerifyEmailScreen } from './components/VerifyEmailScreen';
import { OnboardingScreen } from './components/OnboardingScreen';
import { ProfileView } from './components/ProfileView';
import { MembersView } from './components/MembersView';
import { ActivityView } from './components/ActivityView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Avatar } from './components/Avatar';
import { VerticalFeedView, type FeedScope } from './components/VerticalFeedView';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [verificationTick, setVerificationTick] = useState(0);

  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileRetryTick, setProfileRetryTick] = useState(0);
  const [profile, setProfile] = useState<PublicProfile | null>(null);

  const [activeView, setActiveView] = useState<AppView>('feed');
  const [feedScope, setFeedScope] = useState<FeedScope>('foryou');
  const [activeCategory, setActiveCategory] = useState<PostCategory | 'Tümü'>('Tümü');
  const [feedSearchQuery, setFeedSearchQuery] = useState('');
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);

  const feedRequestIdRef = useRef(0);
  const userUid = user?.uid ?? null;
  const userVerified = Boolean(user?.emailVerified);
  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setProfileError(null);
        setPosts([]);
        setLikedIds(new Set());
        setFollowingIds(new Set());
        setChatOpen(false);
        setActiveView('feed');
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !userUid || !userVerified) return;

    let cancelled = false;
    const loadProfile = async () => {
      setProfileLoading(true);
      setProfileError(null);
      try {
        const fetched = await fetchUserProfile(userUid);
        if (!cancelled) setProfile(fetched);
      } catch (err) {
        if (!cancelled) {
          setProfileError(
            mapFirestoreError(
              err,
              'Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.',
            ),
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
  }, [authReady, userUid, userVerified, verificationTick, profileRetryTick]);

  const loadFeed = useCallback(async () => {
    if (!userUid || !profileUid) return;
    const reqId = ++feedRequestIdRef.current;
    setFeedLoading(true);
    setFeedError(null);
    try {
      const [list, followingList] = await Promise.all([
        fetchPublicPosts(activeCategory),
        fetchFollowingRelations(userUid).catch(() => null),
      ]);
      if (reqId !== feedRequestIdRef.current) return;
      setPosts(list);
      if (followingList !== null) {
        setFollowingIds(new Set(followingList.map((r) => r.followingId)));
      }
      const liked = await fetchUserLikedPostIds(
        list.map((p) => p.id),
        userUid,
      ).catch(() => new Set<string>());
      if (reqId !== feedRequestIdRef.current) return;
      setLikedIds(liked);
    } catch (err) {
      if (reqId === feedRequestIdRef.current) {
        setFeedError(
          mapFirestoreError(err, 'Akış yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.'),
        );
      }
    } finally {
      if (reqId === feedRequestIdRef.current) {
        setFeedLoading(false);
      }
    }
  }, [userUid, profileUid, activeCategory]);

  useEffect(() => {
    if (!profileUid || activeView !== 'feed') return;
    void loadFeed();
  }, [profileUid, activeView, loadFeed]);

  const handleToggleLike = async (post: PostItem) => {
    if (!userUid) return;
    const currentlyLiked = likedIds.has(post.id);
    const nextLiked = await togglePostLike({
      postId: post.id,
      uid: userUid,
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
  };

  const handleToggleFollow = async (targetUid: string) => {
    if (!userUid || targetUid === userUid) return;
    const isCurrentlyFollowing = followingIds.has(targetUid);
    if (isCurrentlyFollowing) {
      await unfollowMember(userUid, targetUid);
      setFollowingIds((prev) => {
        const copy = new Set(prev);
        copy.delete(targetUid);
        return copy;
      });
    } else {
      await followMember(userUid, targetUid);
      setFollowingIds((prev) => {
        const copy = new Set(prev);
        copy.add(targetUid);
        return copy;
      });
    }
  };

  const handleDeletePost = async (post: PostItem) => {
    if (!userUid) return;
    await deletePost(post.id, userUid);
    setPosts((prev) => prev.filter((item) => item.id !== post.id));
    setProfile((prev) =>
      prev ? { ...prev, postsCount: Math.max(0, prev.postsCount - 1) } : prev,
    );
  };

  const isVerticalFeed = activeView === 'feed';

  const feedLikedIds = useMemo(() => likedIds, [likedIds]);
  const feedFollowingIds = useMemo(() => followingIds, [followingIds]);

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
    <div
      className={`min-h-screen flex flex-col ${
        isVerticalFeed
          ? 'bg-[#0F0B20] lg:bg-[#F5F5F9] pb-[calc(58px+env(safe-area-inset-bottom))] lg:pb-20'
          : activeView === 'profile'
            ? 'bg-white pb-[calc(64px+env(safe-area-inset-bottom))]'
            : 'bg-[#F5F5F9] pb-[calc(70px+env(safe-area-inset-bottom))]'
      }`}
    >
      {/* Main Content */}
      <main
        className={
          isVerticalFeed
            ? 'w-full max-w-[1120px] mx-auto flex-1 px-0 pt-0 lg:px-6 lg:pt-5'
            : activeView === 'profile'
              ? 'w-full flex-1'
              : 'w-full max-w-[720px] mx-auto px-4 sm:px-6 pt-6 flex-1'
        }
      >
        <div
          className={
            isVerticalFeed
              ? 'grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-7 items-start'
              : activeView === 'profile'
                ? 'w-full'
                : 'w-full space-y-5'
          }
        >
          {/* Desktop profile summary rail on home feed */}
          {isVerticalFeed && (
            <aside className="hidden lg:block sticky top-5">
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
                  <p className="text-[13px] text-[#4E4B63] leading-relaxed mb-4 break-words">
                    {profile.bio}
                  </p>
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
          )}

          {/* Center workspace column */}
          <div className={isVerticalFeed ? 'w-full lg:max-w-[500px] lg:mx-auto' : 'w-full'}>
            {activeView === 'feed' && (
              <VerticalFeedView
                posts={posts}
                currentUser={profile}
                likedIds={feedLikedIds}
                followingIds={feedFollowingIds}
                feedScope={feedScope}
                activeCategory={activeCategory}
                searchQuery={feedSearchQuery}
                loading={feedLoading}
                error={feedError}
                onChangeScope={setFeedScope}
                onChangeCategory={setActiveCategory}
                onChangeSearch={setFeedSearchQuery}
                onToggleLike={handleToggleLike}
                onToggleFollow={handleToggleFollow}
                onDeletePost={handleDeletePost}
                onRefresh={() => void loadFeed()}
                onGoToMembers={() => setActiveView('members')}
              />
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
                onProfileUpdated={(next) => {
                  setProfile(next);
                  setPosts((prev) =>
                    prev.map((item) =>
                      item.authorId === next.uid
                        ? {
                            ...item,
                            authorName: next.displayName,
                            authorUsername: next.username,
                            authorPhotoURL: next.photoURL,
                          }
                        : item,
                    ),
                  );
                }}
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
