import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { RefreshCw, X } from 'lucide-react';
import { auth } from './firebase';
import {
  SETTINGS_UPDATED_EVENT,
  applyAppSettingsToDocument,
  bootstrapThemeFromLastSession,
  loadAppSettings,
  type AppSettings,
} from './lib/appSettings';
import { mapFirestoreError } from './lib/firestoreErrors';
import {
  resetRuntimeSafetyConfig,
  setRuntimeSafetyConfig,
} from './lib/contentSafety';
import {
  fetchSystemConfig,
  resolveAdminAccess,
  type AdminAccessStatus,
} from './services/adminService';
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
  SystemConfigRecord,
} from './types';
import { AuthScreen } from './components/AuthScreen';
import { VerifyEmailScreen } from './components/VerifyEmailScreen';
import { OnboardingScreen } from './components/OnboardingScreen';
import { ProfileView } from './components/ProfileView';
import { MembersView } from './components/MembersView';
import { ActivityView } from './components/ActivityView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { VerticalFeedView, type FeedScope } from './components/VerticalFeedView';
import { AdminPanelView } from './components/admin/AdminPanelView';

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
  const [adminAccess, setAdminAccess] = useState<AdminAccessStatus>({
    isAdmin: false,
    isOwner: false,
    role: null,
  });
  const [adminOpen, setAdminOpen] = useState(() =>
    typeof window !== 'undefined' && window.location.hash === '#admin',
  );
  const [systemConfig, setSystemConfig] = useState<SystemConfigRecord | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const feedRequestIdRef = useRef(0);
  const userUid = user?.uid ?? null;
  const userVerified = Boolean(user?.emailVerified);
  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    bootstrapThemeFromLastSession();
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
        setAdminAccess({ isAdmin: false, isOwner: false, role: null });
        setAdminOpen(false);
        setSystemConfig(null);
        resetRuntimeSafetyConfig();
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const syncHash = () => {
      if (window.location.hash === '#admin') {
        setAdminOpen(true);
      }
    };
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  useEffect(() => {
    if (!profileUid) return;
    const syncSettings = () => applyAppSettingsToDocument(loadAppSettings(profileUid));
    syncSettings();

    const onSettingsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ uid?: string; settings?: AppSettings }>).detail;
      if (detail?.uid === profileUid && detail.settings) {
        applyAppSettingsToDocument(detail.settings);
      }
    };

    const mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    const onSystemThemeChange = () => {
      const current = loadAppSettings(profileUid);
      if (current.appearance === 'system') {
        applyAppSettingsToDocument(current);
      }
    };

    window.addEventListener(SETTINGS_UPDATED_EVENT, onSettingsUpdated);
    mediaQuery?.addEventListener?.('change', onSystemThemeChange);
    return () => {
      window.removeEventListener(SETTINGS_UPDATED_EVENT, onSettingsUpdated);
      mediaQuery?.removeEventListener?.('change', onSystemThemeChange);
    };
  }, [profileUid]);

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

  useEffect(() => {
    if (!authReady || !user || !userVerified) return;
    let cancelled = false;
    const loadAccessAndConfig = async () => {
      const [access, config] = await Promise.all([
        resolveAdminAccess(user),
        fetchSystemConfig(),
      ]);
      if (!cancelled) {
        setAdminAccess(access);
        setSystemConfig(config);
      }
    };
    void loadAccessAndConfig();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, userVerified, verificationTick]);

  useEffect(() => {
    setRuntimeSafetyConfig({
      postingOpen: systemConfig?.postingOpen !== false,
      messagingOpen: systemConfig?.messagingOpen !== false,
      slowModeSeconds: Number(systemConfig?.slowModeSeconds ?? 0),
      isAdmin: adminAccess.isAdmin,
      isMuted: Boolean(profile?.isMuted),
    });
  }, [systemConfig, adminAccess.isAdmin, profile?.isMuted]);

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
    if (systemConfig && !systemConfig.registrationOpen && !adminAccess.isAdmin) {
      return (
        <div className="min-h-screen bg-[#F5F5F9] dark:bg-[#0F0D16] flex items-center justify-center p-5">
          <div className="max-w-sm w-full bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-2xl p-8 text-center">
            <img
              src="/assets/aistudio/orbit-resmi-tilki-logo_fc5e8412.png"
              alt="Orbit Sohbet"
              className="w-14 h-14 rounded-2xl object-cover mx-auto mb-4"
            />
            <h1 className="font-display text-xl font-semibold text-[#1E1B2E] dark:text-[#F4F3F9] mb-2">
              Yeni kayıtlar geçici olarak kapalı
            </h1>
            <p className="text-[13px] text-[#6B6880] dark:text-[#A8A4BD] leading-relaxed mb-6">
              Orbit Sohbet şu anda yeni üye kabul etmiyor. Lütfen daha sonra tekrar deneyin.
            </p>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="w-full h-10 text-xs font-medium text-[#6B6880] hover:text-[#1E1B2E] dark:hover:text-[#F4F3F9] transition-colors cursor-pointer"
            >
              Çıkış yap
            </button>
          </div>
        </div>
      );
    }
    return (
      <OnboardingScreen
        user={user}
        onComplete={(createdProfile) => setProfile(createdProfile)}
      />
    );
  }

  if (systemConfig?.maintenanceMode && !adminAccess.isAdmin) {
    return (
      <div className="min-h-screen bg-[#F5F5F9] dark:bg-[#0F0D16] flex items-center justify-center p-5">
        <div className="max-w-sm w-full bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-2xl p-8 text-center">
          <img
            src="/assets/aistudio/orbit-resmi-tilki-logo_fc5e8412.png"
            alt="Orbit Sohbet"
            className="w-14 h-14 rounded-2xl object-cover mx-auto mb-4"
          />
          <h1 className="font-display text-xl font-semibold text-[#1E1B2E] dark:text-[#F4F3F9] mb-2">
            Bakım çalışması sürüyor
          </h1>
          <p className="text-[13px] text-[#6B6880] dark:text-[#A8A4BD] leading-relaxed mb-6">
            {systemConfig.announcementBody ||
              'Orbit Sohbet daha iyi bir deneyim için güncelleniyor. Kısa süre içinde yeniden yayında olacağız.'}
          </p>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => void fetchSystemConfig().then(setSystemConfig)}
              className="w-full h-11 flex items-center justify-center gap-2 bg-[#34237A] hover:bg-[#291A63] dark:bg-[#7C5CFF] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Durumu yenile
            </button>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="w-full h-10 text-xs font-medium text-[#6B6880] hover:text-[#1E1B2E] dark:hover:text-[#F4F3F9] transition-colors cursor-pointer"
            >
              Çıkış yap
            </button>
          </div>
        </div>
      </div>
    );
  }

  const openAdminPanel = () => {
    setAdminOpen(true);
    if (typeof window !== 'undefined' && window.location.hash !== '#admin') {
      window.history.replaceState(null, '', '#admin');
    }
  };

  const closeAdminPanel = () => {
    setAdminOpen(false);
    if (typeof window !== 'undefined' && window.location.hash === '#admin') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  const showAnnouncementBanner =
    Boolean(systemConfig?.announcementEnabled) &&
    !bannerDismissed &&
    Boolean(systemConfig?.announcementTitle?.trim() || systemConfig?.announcementBody?.trim());

  return (
    <div
      className={`min-h-screen flex flex-col ${
        isVerticalFeed
          ? 'bg-[#0F0B20] lg:bg-[#F5F5F9] dark:lg:bg-[#0F0D16] pb-[calc(58px+env(safe-area-inset-bottom))] lg:pb-20'
          : activeView === 'profile'
            ? 'bg-white dark:bg-[#0F0D16] pb-[calc(64px+env(safe-area-inset-bottom))]'
            : 'bg-[#F5F5F9] dark:bg-[#0F0D16] pb-[calc(70px+env(safe-area-inset-bottom))]'
      }`}
    >
      {showAnnouncementBanner && systemConfig && (
        <div
          role="region"
          aria-label="Platform duyurusu"
          className={`w-full px-4 py-2.5 text-[12.5px] border-b flex items-center justify-between gap-3 ${
            systemConfig.announcementTone === 'maintenance'
              ? 'bg-red-50 dark:bg-red-500/20 border-red-200/80 dark:border-red-500/30 text-[#991B1B] dark:text-red-100'
              : systemConfig.announcementTone === 'warning'
                ? 'bg-amber-50 dark:bg-amber-500/20 border-amber-200/80 dark:border-amber-500/30 text-amber-900 dark:text-amber-100'
                : 'bg-[#EFECFB] dark:bg-[#7C5CFF]/20 border-[#DFD8F5] dark:border-[#7C5CFF]/30 text-[#291A63] dark:text-[#E5DFFF]'
          }`}
        >
          <div className="min-w-0 flex-1 max-w-[720px] mx-auto">
            {systemConfig.announcementTitle && (
              <span className="font-semibold mr-1.5">{systemConfig.announcementTitle}</span>
            )}
            {systemConfig.announcementBody && (
              <span className="opacity-90">{systemConfig.announcementBody}</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label="Duyuruyu kapat"
            className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {profile.isMuted && !adminAccess.isAdmin && (
        <div
          role="alert"
          className="w-full px-4 py-2.5 text-[12.5px] bg-amber-50 dark:bg-amber-500/20 border-b border-amber-200/80 dark:border-amber-500/30 text-amber-900 dark:text-amber-100 text-center"
        >
          Hesabınız moderasyon tarafından geçici olarak salt okunur moda alındı. Paylaşım ve mesaj gönderemezsiniz.
        </div>
      )}

      {/* Main Content */}
      <main
        className={
          isVerticalFeed
            ? 'w-full max-w-[540px] mx-auto flex-1 px-0 pt-0 lg:px-4 lg:pt-5'
            : activeView === 'profile'
              ? 'w-full flex-1'
              : 'w-full max-w-[720px] mx-auto px-4 sm:px-6 pt-6 flex-1'
        }
      >
        <div
          className={
            isVerticalFeed || activeView === 'profile'
              ? 'w-full'
              : 'w-full space-y-5'
          }
        >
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

            {activeView === 'members' && (
              <MembersView profile={profile} onChatOpenChange={setChatOpen} />
            )}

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
                isAdmin={adminAccess.isAdmin}
                onOpenAdminPanel={openAdminPanel}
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

      {adminOpen && (
        <AdminPanelView
          user={user}
          profile={profile}
          access={adminAccess}
          onClose={closeAdminPanel}
          onSystemConfigUpdated={(nextConfig) => {
            setSystemConfig(nextConfig);
            setBannerDismissed(false);
          }}
        />
      )}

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
