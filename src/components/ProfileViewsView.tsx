import { useEffect, useMemo, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  AlertCircle,
  ChevronLeft,
  EyeOff,
  Loader2,
  Settings,
  X,
} from 'lucide-react';
import type {
  FollowRelation,
  GroupChat,
  ProfileViewRecord,
  PublicProfile,
} from '../types';
import { mapFirestoreError } from '../lib/firestoreErrors';
import {
  fetchFollowerRelations,
  fetchFollowingRelations,
  fetchProfileViews,
  fetchPublicMembers,
  followMember,
  getOrCreateDirectChat,
  unfollowMember,
  updateUserProfile,
} from '../services/socialService';
import { Avatar } from './Avatar';
import { GroupChatView } from './GroupChatView';

interface ProfileViewsViewProps {
  profile: PublicProfile;
  members: PublicProfile[];
  initialFollowing: FollowRelation[];
  initialFollowers: FollowRelation[];
  activeStoryAuthorIds?: Set<string>;
  onClose: () => void;
  onProfileUpdated: (next: PublicProfile) => void;
  onRelationsChanged: (
    nextFollowing: FollowRelation[],
    nextFollowers: FollowRelation[],
  ) => void;
}

export function ProfileViewsView({
  profile,
  members: initialMembers,
  initialFollowing,
  initialFollowers,
  activeStoryAuthorIds,
  onClose,
  onProfileUpdated,
  onRelationsChanged,
}: ProfileViewsViewProps) {
  const [views, setViews] = useState<ProfileViewRecord[]>([]);
  const [members, setMembers] = useState<PublicProfile[]>(initialMembers);
  const [following, setFollowing] = useState<FollowRelation[]>(initialFollowing);
  const [followers, setFollowers] = useState<FollowRelation[]>(initialFollowers);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [openingChatUid, setOpeningChatUid] = useState<string | null>(null);
  const [activeChat, setActiveChat] = useState<GroupChat | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savingSetting, setSavingSetting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const historyEnabled = profile.profileViewsEnabled !== false;

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [viewList, memberList, followingList, followerList] = await Promise.all([
          fetchProfileViews(profile.uid),
          fetchPublicMembers().catch(() => null),
          fetchFollowingRelations(profile.uid).catch(() => null),
          fetchFollowerRelations(profile.uid).catch(() => null),
        ]);
        if (!active) return;
        const cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
        const recentViews = viewList.filter((item) => {
          const ms = item.viewedAt?.toMillis?.();
          return !ms || ms >= cutoffMs;
        });
        setViews(recentViews);
        if (memberList !== null) {
          setMembers(memberList.filter((m) => m.uid !== profile.uid));
        }
        if (followingList !== null) setFollowing(followingList);
        if (followerList !== null) setFollowers(followerList);
      } catch (err) {
        if (active) {
          setError(
            mapFirestoreError(
              err,
              'Profil görüntülemeleri yüklenirken bir sorun oluştu.',
            ),
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [profile.uid]);

  const membersById = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    for (const m of members) map.set(m.uid, m);
    return map;
  }, [members]);

  const followingIds = useMemo(
    () => new Set(following.map((r) => r.followingId)),
    [following],
  );
  const followerIds = useMemo(
    () => new Set(followers.map((r) => r.followerId)),
    [followers],
  );

  const handleToggleFollow = async (targetUid: string, displayName: string) => {
    if (busyUid) return;
    setBusyUid(targetUid);
    setError(null);
    try {
      if (followingIds.has(targetUid)) {
        await unfollowMember(profile.uid, targetUid);
        const nextFollowing = following.filter((r) => r.followingId !== targetUid);
        setFollowing(nextFollowing);
        onRelationsChanged(nextFollowing, followers);
        setToast(`${displayName} takipten çıkarıldı.`);
      } else {
        await followMember(profile.uid, targetUid);
        const nextFollowing: FollowRelation[] = [
          {
            id: `${profile.uid}_${targetUid}`,
            followerId: profile.uid,
            followingId: targetUid,
            createdAt: Timestamp.now(),
          },
          ...following.filter((r) => r.followingId !== targetUid),
        ];
        setFollowing(nextFollowing);
        onRelationsChanged(nextFollowing, followers);
        setToast(`${displayName} takip ediliyor.`);
      }
    } catch (err) {
      setError(mapFirestoreError(err, 'İşlem tamamlanamadı.'));
    } finally {
      setBusyUid(null);
    }
  };

  const handleMessage = async (targetUid: string, view: ProfileViewRecord) => {
    if (openingChatUid) return;
    setOpeningChatUid(targetUid);
    setError(null);
    try {
      const targetProfile: PublicProfile = membersById.get(targetUid) ?? {
        uid: targetUid,
        username: view.viewerUsername,
        displayName: view.viewerName,
        bio: '',
        location: '',
        photoURL: view.viewerPhotoURL,
        visibility: 'public',
        postsCount: 0,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      };
      const chat = await getOrCreateDirectChat(profile, targetProfile);
      setActiveChat(chat);
    } catch (err) {
      setError(mapFirestoreError(err, 'Sohbet başlatılamadı.'));
    } finally {
      setOpeningChatUid(null);
    }
  };

  const handleToggleHistorySetting = async () => {
    if (savingSetting) return;
    const nextValue = !historyEnabled;
    setSavingSetting(true);
    setError(null);
    try {
      await updateUserProfile({
        uid: profile.uid,
        profileViewsEnabled: nextValue,
      });
      onProfileUpdated({ ...profile, profileViewsEnabled: nextValue });
      setToast(
        nextValue
          ? 'Görüntüleyen geçmişi açıldı.'
          : 'Görüntüleyen geçmişi kapatıldı.',
      );
    } catch (err) {
      setError(mapFirestoreError(err, 'Ayar güncellenemedi.'));
    } finally {
      setSavingSetting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-white flex flex-col"
    >
      {toast && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[80] px-4 py-2 rounded-full bg-[#12101A] text-white text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}

      {/* Header */}
      <header className="shrink-0 bg-white border-b border-[#EFEFF5]">
        <div className="max-w-[780px] mx-auto h-14 px-2 sm:px-3 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            aria-label="Geri"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#12101A] hover:bg-[#F5F5F9] cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" strokeWidth={2.1} />
          </button>

          <h1 className="text-[17px] font-bold text-[#12101A] tracking-tight">
            Profil görüntülemeleri
          </h1>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Görüntüleyen ayarları"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#12101A] hover:bg-[#F5F5F9] cursor-pointer"
          >
            <Settings className="w-[21px] h-[21px]" strokeWidth={1.9} />
          </button>
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[780px] mx-auto px-4 pt-3 pb-20">
          {error && (
            <div className="mb-3 flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200/80 text-red-800 text-[13px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {!historyEnabled ? (
            <div className="py-20 px-6 flex flex-col items-center text-center gap-3">
              <div className="w-14 h-14 rounded-full bg-[#F4F4F6] flex items-center justify-center text-[#7B7891]">
                <EyeOff className="w-6 h-6" />
              </div>
              <h2 className="text-[16px] font-bold text-[#12101A]">
                Görüntüleyen geçmişi kapalı
              </h2>
              <p className="text-[13px] text-[#7B7891] max-w-xs leading-relaxed">
                Profilinizi son 30 gün içinde kimlerin görüntülediğini görmek için
                görüntüleyen geçmişini açabilirsiniz.
              </p>
              <button
                type="button"
                disabled={savingSetting}
                onClick={() => void handleToggleHistorySetting()}
                className="mt-2 h-10 px-6 rounded-lg bg-[#FE2C55] hover:bg-[#E4254B] text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                Geçmişi aç
              </button>
            </div>
          ) : loading ? (
            <div className="py-20 flex items-center justify-center gap-2 text-xs text-[#7B7891]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Yükleniyor...</span>
            </div>
          ) : views.length === 0 ? (
            <div className="py-20 px-6 text-center space-y-2">
              <p className="text-[15px] font-semibold text-[#12101A]">
                Henüz profil görüntülemesi yok
              </p>
              <p className="text-[13px] text-[#7B7891] max-w-xs mx-auto leading-relaxed">
                Son 30 gün içinde profilinizi ziyaret eden kişiler burada listelenir.
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {views.map((view) => {
                const live = membersById.get(view.viewerId);
                const displayName = live?.displayName ?? view.viewerName;
                const photoURL = live?.photoURL ?? view.viewerPhotoURL;
                const isFollowing = followingIds.has(view.viewerId);
                const isFollower = followerIds.has(view.viewerId);
                const isMutual = isFollowing && isFollower;
                const hasStory = activeStoryAuthorIds?.has(view.viewerId) ?? false;
                const isBusy = busyUid === view.viewerId;
                const isChatLoading = openingChatUid === view.viewerId;

                return (
                  <div
                    key={view.id}
                    className="py-2.5 flex items-center gap-3"
                  >
                    <div
                      className={`shrink-0 rounded-full ${
                        hasStory
                          ? 'p-[2px] bg-gradient-to-tr from-[#FE2C55] via-[#E1306C] to-[#25F4EE]'
                          : ''
                      }`}
                    >
                      <div className={hasStory ? 'p-[2px] bg-white rounded-full' : ''}>
                        <Avatar name={displayName} src={photoURL} size="md" />
                      </div>
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold text-[#12101A] truncate">
                        {displayName}
                      </p>
                    </div>

                    {isMutual ? (
                      <button
                        type="button"
                        disabled={isChatLoading}
                        onClick={() => void handleMessage(view.viewerId, view)}
                        className="h-9 min-w-[96px] px-4 rounded-lg bg-[#F1F1F4] hover:bg-[#E6E6EC] text-[13.5px] font-semibold text-[#12101A] transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center shrink-0"
                      >
                        {isChatLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          'Mesaj'
                        )}
                      </button>
                    ) : isFollowing ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleFollow(view.viewerId, displayName)}
                        className="h-9 min-w-[104px] px-4 rounded-lg bg-[#F1F1F4] hover:bg-[#E6E6EC] text-[13.5px] font-semibold text-[#12101A] transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center shrink-0"
                      >
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          'Takip ediliyor'
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleFollow(view.viewerId, displayName)}
                        className="h-9 min-w-[104px] px-4 rounded-lg bg-[#FE2C55] hover:bg-[#E4254B] text-[13.5px] font-semibold text-white transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center shrink-0"
                      >
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : isFollower ? (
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
      </div>

      {/* Settings Bottom Sheet (matching IMG_2951) */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-[60] bg-black/45 flex items-end"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[600px] mx-auto bg-white rounded-t-[24px] px-5 pt-4 pb-[calc(1.75rem+env(safe-area-inset-bottom))] shadow-2xl"
          >
            <div className="relative flex items-center justify-center pb-4">
              <h2 className="text-[17px] font-bold text-[#12101A]">
                Görüntüleyenler
              </h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Kapat"
                className="absolute right-0 w-8 h-8 rounded-full hover:bg-[#F5F5F9] flex items-center justify-center text-[#12101A] cursor-pointer"
              >
                <X className="w-5 h-5" strokeWidth={2.2} />
              </button>
            </div>

            <div className="pt-2 flex items-center justify-between gap-4">
              <span className="text-[15.5px] font-semibold text-[#12101A]">
                Görüntüleyen geçmişi
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={historyEnabled}
                disabled={savingSetting}
                onClick={() => void handleToggleHistorySetting()}
                className={`relative w-[52px] h-[30px] rounded-full transition-colors cursor-pointer shrink-0 disabled:opacity-60 ${
                  historyEnabled ? 'bg-[#19C4CF]' : 'bg-[#D6D6DF]'
                }`}
              >
                <span
                  className={`absolute top-[3px] left-[3px] w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${
                    historyEnabled ? 'translate-x-[22px]' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <p className="mt-3 text-[13.5px] text-[#7B7891] leading-relaxed">
              Profilinizi son 30 gün içinde kimlerin görüntülediğini ve
              gönderilerinizi gönderi tarihinden itibaren 7 gün içinde hangi
              takipçilerin görüntülediğini görün. Diğerleri bu ayarı
              etkinleştirmişse onlar da sizin profillerini veya gönderilerini
              görüntülediğinizi görecekler.
            </p>
          </div>
        </div>
      )}

      {/* Direct Chat View */}
      {activeChat && (
        <div className="fixed inset-0 z-[70] bg-white">
          <GroupChatView
            chat={activeChat}
            profile={profile}
            members={members}
            onBack={() => setActiveChat(null)}
            onChatUpdated={(updated) => setActiveChat(updated)}
          />
        </div>
      )}
    </div>
  );
}
