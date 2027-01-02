import { useEffect, useMemo, useRef, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  Forward,
  Heart,
  Info,
  Link2,
  Loader2,
  QrCode,
  Radio,
  ScanLine,
  Search,
  Users,
  X,
} from 'lucide-react';
import type { FollowRelation, PostItem, PublicProfile } from '../types';
import { mapFirestoreError } from '../lib/firestoreErrors';
import {
  fetchFollowerRelations,
  fetchFollowingRelations,
  fetchPublicMembers,
  fetchPublicPosts,
  followMember,
  unfollowMember,
} from '../services/socialService';
import { Avatar } from './Avatar';
import { ProfileQrModal } from './ProfileQrModal';
import { QrScannerView } from './QrScannerView';
import { UserProfileView } from './UserProfileView';

interface FindPeopleViewProps {
  profile: PublicProfile;
  members: PublicProfile[];
  initialFollowing: FollowRelation[];
  initialFollowers: FollowRelation[];
  onClose: () => void;
  onRelationsChanged: (nextFollowing: FollowRelation[], nextFollowers: FollowRelation[]) => void;
}

export function FindPeopleView({
  profile,
  members: initialMembers,
  initialFollowing,
  initialFollowers,
  onClose,
  onRelationsChanged,
}: FindPeopleViewProps) {
  const [members, setMembers] = useState<PublicProfile[]>(initialMembers);
  const [following, setFollowing] = useState<FollowRelation[]>(initialFollowing);
  const [followers, setFollowers] = useState<FollowRelation[]>(initialFollowers);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());

  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [selectedPost, setSelectedPost] = useState<PostItem | null>(null);
  const [selectedUser, setSelectedUser] = useState<PublicProfile | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const suggestedSectionRef = useRef<HTMLElement>(null);

  const profileShareUrl =
    typeof window !== 'undefined' && window.location.origin
      ? `${window.location.origin}/@${profile.username}`
      : `https://orbit-topluluk.vercel.app/@${profile.username}`;

  const onRelationsChangedRef = useRef(onRelationsChanged);
  onRelationsChangedRef.current = onRelationsChanged;
  const initialFollowingRef = useRef(initialFollowing);
  const initialFollowersRef = useRef(initialFollowers);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (selectedUser || qrOpen || scannerOpen) return;
      if (selectedPost) setSelectedPost(null);
      else onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedUser, qrOpen, scannerOpen, selectedPost, onClose]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [memberList, postList, followingList, followerList] = await Promise.all([
          fetchPublicMembers(),
          fetchPublicPosts('Tümü').catch(() => [] as PostItem[]),
          fetchFollowingRelations(profile.uid).catch(() => initialFollowingRef.current),
          fetchFollowerRelations(profile.uid).catch(() => initialFollowersRef.current),
        ]);
        if (!active) return;
        setMembers(memberList.filter((m) => m.uid !== profile.uid));
        setPosts(postList);
        setFollowing(followingList);
        setFollowers(followerList);
        onRelationsChangedRef.current(followingList, followerList);
      } catch (err) {
        if (!active) return;
        setError(mapFirestoreError(err, 'Üyeler yüklenemedi. Lütfen tekrar deneyin.'));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [profile.uid]);

  const followingIds = useMemo(
    () => new Set(following.map((r) => r.followingId)),
    [following],
  );
  const followerIds = useMemo(
    () => new Set(followers.map((r) => r.followerId)),
    [followers],
  );

  const postsByAuthor = useMemo(() => {
    const map = new Map<string, PostItem[]>();
    for (const post of posts) {
      const list = map.get(post.authorId) ?? [];
      if (list.length < 4) list.push(post);
      map.set(post.authorId, list);
    }
    return map;
  }, [posts]);

  const suggestedAccounts = useMemo(() => {
    const q = search.trim().replace(/^@+/, '').toLocaleLowerCase('tr-TR');
    const base = members.filter((m) => {
      if (dismissedIds.has(m.uid)) return false;
      if (q) {
        return (
          m.displayName.toLocaleLowerCase('tr-TR').includes(q) ||
          m.username.toLocaleLowerCase('tr-TR').includes(q) ||
          m.bio.toLocaleLowerCase('tr-TR').includes(q)
        );
      }
      return !followingIds.has(m.uid);
    });

    // Prioritize exact username matches when searching, then mutuals & activity
    return [...base].sort((a, b) => {
      if (q) {
        const aExact = a.username.toLocaleLowerCase('tr-TR') === q ? 1 : 0;
        const bExact = b.username.toLocaleLowerCase('tr-TR') === q ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
        const aStarts = a.username.toLocaleLowerCase('tr-TR').startsWith(q) ? 1 : 0;
        const bStarts = b.username.toLocaleLowerCase('tr-TR').startsWith(q) ? 1 : 0;
        if (aStarts !== bStarts) return bStarts - aStarts;
      }
      const aFollowsMe = followerIds.has(a.uid) ? 1 : 0;
      const bFollowsMe = followerIds.has(b.uid) ? 1 : 0;
      if (aFollowsMe !== bFollowsMe) return bFollowsMe - aFollowsMe;
      return b.postsCount - a.postsCount;
    });
  }, [members, dismissedIds, search, followingIds, followerIds]);

  const handleToggleFollow = async (target: PublicProfile) => {
    if (busyUid) return;
    setError(null);
    setBusyUid(target.uid);
    const isFollowing = followingIds.has(target.uid);
    try {
      if (isFollowing) {
        await unfollowMember(profile.uid, target.uid);
        const nextFollowing = following.filter((r) => r.followingId !== target.uid);
        setFollowing(nextFollowing);
        onRelationsChanged(nextFollowing, followers);
        setToast(`${target.displayName} takipten çıkarıldı.`);
      } else {
        await followMember(profile.uid, target.uid);
        const nextFollowing: FollowRelation[] = [
          {
            id: `${profile.uid}_${target.uid}`,
            followerId: profile.uid,
            followingId: target.uid,
            createdAt: Timestamp.now(),
          },
          ...following.filter((r) => r.followingId !== target.uid),
        ];
        setFollowing(nextFollowing);
        onRelationsChanged(nextFollowing, followers);
        setToast(`${target.displayName} takip ediliyor.`);
      }
    } catch (err) {
      setError(mapFirestoreError(err, 'Takip işlemi tamamlanamadı.'));
    } finally {
      setBusyUid(null);
    }
  };

  const handleCopyProfileLink = async (message = 'Profil bağlantısı kopyalandı.') => {
    try {
      await navigator.clipboard.writeText(profileShareUrl);
      setToast(message);
    } catch {
      setToast('Bağlantı kopyalanamadı.');
    }
  };

  const handleInviteShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${profile.displayName} — Orbit Sohbet`,
          text: `Orbit Sohbet'te beni @${profile.username} kullanıcı adıyla bul!`,
          url: profileShareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard if share cancelled or unsupported
      }
    }
    await handleCopyProfileLink('Davet bağlantısı kopyalandı.');
  };

  const scrollToSuggested = () => {
    suggestedSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const quickActions = [
    {
      id: 'discover',
      title: 'Yeni üyeleri keşfet',
      subtitle: 'Topluluktaki doğrulanmış profilleri görüntüleyin.',
      bg: 'bg-[#8B5CF6]',
      icon: Radio,
      onClick: scrollToSuggested,
    },
    {
      id: 'qr',
      title: 'QR kodu kullanın',
      subtitle: 'Kendi QR kodunuzu gösterin veya paylaşın.',
      bg: 'bg-[#EE5A36]',
      icon: QrCode,
      onClick: () => setQrOpen(true),
    },
    {
      id: 'invite',
      title: 'Arkadaşlarınızı davet edin',
      subtitle: 'Bağlanmak için profilinizi paylaşın.',
      bg: 'bg-[#F5B400]',
      icon: Forward,
      onClick: () => void handleInviteShare(),
    },
    {
      id: 'directory',
      title: 'Topluluk rehberi',
      subtitle: 'Üyeleri isim veya kullanıcı adıyla arayın.',
      bg: 'bg-[#22C55E]',
      icon: Users,
      onClick: () => searchInputRef.current?.focus(),
    },
    {
      id: 'copy',
      title: 'Profil bağlantısını kopyala',
      subtitle: 'Bağlantınızı başka uygulamalarda paylaşın.',
      bg: 'bg-[#1877F2]',
      icon: Link2,
      onClick: () => void handleCopyProfileLink(),
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-white dark:bg-[#0F0D16] flex flex-col"
    >
      {toast && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-[#12101A] dark:bg-[#F4F3F9] text-white dark:text-[#12101A] text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}

      {/* Top Header Bar */}
      <header className="shrink-0 bg-white dark:bg-[#0F0D16]">
        <div className="max-w-[720px] mx-auto h-14 px-3 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            aria-label="Geri"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#12101A] dark:text-[#F4F3F9] hover:bg-[#F5F5F9] dark:hover:bg-[#1D1A2B] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-6 h-6" strokeWidth={2} />
          </button>

          <h1 className="text-[16.5px] font-semibold text-[#12101A] dark:text-[#F4F3F9] tracking-tight">
            Kişileri bulun
          </h1>

          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            aria-label="QR tara"
            title="QR tara"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#12101A] dark:text-[#F4F3F9] hover:bg-[#F5F5F9] dark:hover:bg-[#1D1A2B] transition-colors cursor-pointer"
          >
            <ScanLine className="w-[21px] h-[21px]" strokeWidth={2} />
          </button>
        </div>
      </header>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[720px] mx-auto px-4 pt-1 pb-14">
          {/* TikTok-style Minimal Search Bar */}
          <div className="relative">
            <Search
              className="w-[17px] h-[17px] text-[#7B7891] dark:text-[#9D98B4] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={2}
            />
            <input
              ref={searchInputRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="İsim veya @kullanıcı adı ara"
              className="w-full h-11 pl-10 pr-9 rounded-full bg-[#F1F1F4] dark:bg-[#1D1A2B] text-[14.5px] text-[#12101A] dark:text-[#F4F3F9] placeholder:text-[#7B7891] dark:placeholder:text-[#8E89A6] outline-none focus:ring-2 focus:ring-[#34237A]/20 dark:focus:ring-[#7C5CFF]/35 transition-shadow"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Aramayı temizle"
                className="w-6 h-6 rounded-full bg-[#CFCFD8] dark:bg-[#3A3552] text-white flex items-center justify-center absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" strokeWidth={2.5} />
              </button>
            )}
          </div>

          {/* Compact Quick Action Strip */}
          {!search.trim() && (
            <div className="mt-4 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {quickActions.slice(0, 4).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onClick}
                    className="h-9 px-3.5 rounded-full bg-[#F4F4F7] dark:bg-[#1D1A2B] hover:bg-[#EAEAEF] dark:hover:bg-[#262238] text-[13px] font-medium text-[#161322] dark:text-[#F4F3F9] inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <Icon className="w-3.5 h-3.5 text-[#5E5B72] dark:text-[#B4A3FF]" strokeWidth={2} />
                    <span>{item.id === 'discover' ? 'Keşfet' : item.id === 'qr' ? 'QR kodum' : item.id === 'invite' ? 'Davet et' : 'Ara'}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => void handleCopyProfileLink()}
                className="h-9 px-3.5 rounded-full bg-[#F4F4F7] dark:bg-[#1D1A2B] hover:bg-[#EAEAEF] dark:hover:bg-[#262238] text-[13px] font-medium text-[#161322] dark:text-[#F4F3F9] inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Link2 className="w-3.5 h-3.5 text-[#5E5B72] dark:text-[#B4A3FF]" strokeWidth={2} />
                <span>Bağlantıyı kopyala</span>
              </button>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="mt-4 flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200/80 text-red-800 text-[13px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Suggested Accounts Section */}
          <section ref={suggestedSectionRef} className="mt-6">
            <div className="mb-3">
              <div className="flex items-center gap-1.5">
                <h2 className="text-[15px] font-bold text-[#12101A]">
                  {search.trim() ? 'Arama sonuçları' : 'Önerilen hesaplar'}
                </h2>
                <button
                  type="button"
                  onClick={() => setInfoOpen((prev) => !prev)}
                  aria-label="Öneriler hakkında bilgi"
                  className="text-[#8A889E] hover:text-[#12101A] cursor-pointer"
                >
                  <Info className="w-4 h-4" />
                </button>
              </div>
              {infoOpen && (
                <div className="mt-2 px-3 py-2 rounded-xl bg-[#F4F4F7] border border-[#E8E8F0] text-[#4E4B63] text-[12px] font-medium flex items-center justify-between gap-2">
                  <span>Henüz takip etmediğiniz doğrulanmış topluluk üyeleri listelenir.</span>
                  <button
                    type="button"
                    onClick={() => setInfoOpen(false)}
                    aria-label="Bilgiyi kapat"
                    className="text-[#8A889E] hover:text-[#12101A] cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {loading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#7B7891]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Yükleniyor...</span>
              </div>
            ) : suggestedAccounts.length === 0 ? (
              <p className="py-10 text-center text-[13.5px] text-[#7B7891]">
                {search.trim()
                  ? 'Aramanızla eşleşen üye bulunamadı.'
                  : 'Şu an önerilecek yeni hesap bulunmuyor.'}
              </p>
            ) : (
              <div className="space-y-6">
                {suggestedAccounts.map((member) => {
                  const isFollowing = followingIds.has(member.uid);
                  const isFollower = followerIds.has(member.uid);
                  const isBusy = busyUid === member.uid;
                  const memberPosts = postsByAuthor.get(member.uid) ?? [];

                  return (
                    <div key={member.uid} className="space-y-3">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedUser(member)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="shrink-0 p-[2px] rounded-full bg-gradient-to-tr from-[#25F4EE] to-[#0E9FA5]">
                            <div className="p-[2px] bg-white rounded-full">
                              <Avatar
                                name={member.displayName}
                                src={member.photoURL}
                                size="md"
                              />
                            </div>
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="text-[15px] font-semibold text-[#12101A] dark:text-[#F4F3F9] truncate leading-snug">
                              {member.displayName}
                            </p>
                            <p className="text-[12.5px] text-[#7B7891] dark:text-[#9D98B4] truncate leading-snug">
                              @{member.username}
                              {isFollower ? (
                                <span className="text-[#FE2C55]"> · Sizi takip ediyor</span>
                              ) : (
                                <span className="tabular-nums"> · {Math.max(0, member.postsCount)} gönderi</span>
                              )}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleFollow(member)}
                            className={`h-8 min-w-[92px] px-3.5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center whitespace-nowrap ${
                              isFollowing
                                ? 'bg-[#F1F1F4] dark:bg-[#252136] hover:bg-[#E6E6EC] dark:hover:bg-[#302B45] text-[#12101A] dark:text-[#F4F3F9]'
                                : 'bg-[#FE2C55] hover:bg-[#E4254B] text-white'
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : isFollowing ? (
                              isFollower ? (
                                'Arkadaşlar'
                              ) : (
                                'Takip ediliyor'
                              )
                            ) : isFollower ? (
                              'Geri takip et'
                            ) : (
                              'Takip et'
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setDismissedIds((prev) => {
                                const next = new Set(prev);
                                next.add(member.uid);
                                return next;
                              })
                            }
                            aria-label={`${member.displayName} önerisini gizle`}
                            className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A889E] hover:bg-[#F4F4F6] hover:text-[#12101A] cursor-pointer"
                          >
                            <X className="w-4 h-4" strokeWidth={2.2} />
                          </button>
                        </div>
                      </div>

                      {/* Real Recent Post Preview Strip (matching screenshot rhythm) */}
                      {memberPosts.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {memberPosts.map((post) => (
                            <button
                              key={post.id}
                              type="button"
                              onClick={() => setSelectedPost(post)}
                              className="aspect-[3/4] rounded-md bg-gradient-to-br from-[#F6F5FA] to-[#ECEAF4] hover:from-[#EFECFB] hover:to-[#E4DEF7] p-3 flex flex-col justify-between text-left transition-colors cursor-pointer overflow-hidden"
                            >
                              <span className="text-[10px] font-semibold text-[#34237A] uppercase tracking-wide truncate">
                                {post.category}
                              </span>
                              <p className="text-[12px] font-medium text-[#1E1B2E] line-clamp-5 leading-snug break-words">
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
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Full-Screen Glowing Profile QR Code Modal */}
      {qrOpen && (
        <ProfileQrModal profile={profile} onClose={() => setQrOpen(false)} />
      )}

      {/* Live QR Scanner View */}
      {scannerOpen && (
        <QrScannerView
          profile={profile}
          onClose={() => setScannerOpen(false)}
          onOpenMyQr={() => {
            setScannerOpen(false);
            setQrOpen(true);
          }}
        />
      )}

      {/* Public User Profile Modal */}
      {selectedUser && (
        <UserProfileView
          currentUser={profile}
          targetUser={selectedUser}
          members={members}
          initialFollowing={following}
          initialFollowers={followers}
          isFollowingOverride={followingIds.has(selectedUser.uid)}
          onFollowStateChanged={(targetUid, nextFol) => {
            const nextFollowing: FollowRelation[] = nextFol
              ? [
                  {
                    id: `${profile.uid}_${targetUid}`,
                    followerId: profile.uid,
                    followingId: targetUid,
                    createdAt: Timestamp.now(),
                  },
                  ...following.filter((r) => r.followingId !== targetUid),
                ]
              : following.filter((r) => r.followingId !== targetUid);
            setFollowing(nextFollowing);
            onRelationsChanged(nextFollowing, followers);
          }}
          onClose={() => setSelectedUser(null)}
        />
      )}

      {/* Post Preview Modal */}
      {selectedPost && (
        <div
          className="fixed inset-0 z-[60] bg-black/45 flex items-center justify-center p-4"
          onClick={() => setSelectedPost(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] bg-white rounded-2xl p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar
                  name={selectedPost.authorName}
                  src={selectedPost.authorPhotoURL}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#12101A] truncate">
                    {selectedPost.authorName}
                  </p>
                  <p className="text-xs text-[#7B7891] truncate">
                    @{selectedPost.authorUsername}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPost(null)}
                aria-label="Kapat"
                className="w-8 h-8 rounded-full hover:bg-[#F5F5F9] flex items-center justify-center text-[#5A576C] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <span className="inline-block text-[11px] font-semibold text-[#34237A] bg-[#F2EEFF] px-2.5 py-0.5 rounded-full">
              {selectedPost.category}
            </span>
            <p className="text-[14.5px] text-[#1E1B2E] leading-relaxed whitespace-pre-wrap break-words">
              {selectedPost.content}
            </p>
            <div className="pt-2 border-t border-[#F0F0F5] flex items-center gap-1.5 text-xs text-[#6B6880] tabular-nums">
              <Heart className="w-3.5 h-3.5" />
              <span>{Math.max(0, selectedPost.likesCount)} beğeni</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
