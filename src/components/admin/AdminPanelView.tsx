import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  type User,
} from 'firebase/auth';
import { googleProvider } from '../../firebase';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Download,
  FileText,
  Flag,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  Lock,
  Menu,
  MessageSquare,
  RefreshCw,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_SYSTEM_CONFIG,
  OWNER_ADMIN_EMAIL,
  adminDeleteComment,
  adminDeletePost,
  adminDeleteReport,
  adminDeleteStory,
  adminFetchPostComments,
  adminModerateProfile,
  adminUpdateReportStatus,
  downloadTextFile,
  escapeCsvCell,
  fetchAdminAuditLogs,
  fetchAdminOverviewCounts,
  fetchAdminPosts,
  fetchAdminPrivateUsers,
  fetchAdminProfiles,
  fetchAdminReports,
  fetchAdminRoles,
  fetchAdminStories,
  fetchSystemConfig,
  ownerGrantAdminRole,
  ownerRevokeAdminRole,
  saveSystemConfig,
  type AdminAccessStatus,
  type AdminActor,
  type AdminOverviewCounts,
} from '../../services/adminService';
import { mapFirestoreError } from '../../lib/firestoreErrors';
import { isStoryExpired } from '../../lib/expiration';
import {
  POST_CATEGORIES,
  type AdminAuditAction,
  type AdminAuditLogRecord,
  type AdminRoleKind,
  type AdminRoleRecord,
  type AnnouncementTone,
  type PostCategory,
  type PostComment,
  type PostItem,
  type PostReport,
  type PostReportStatus,
  type PrivateUserRecord,
  type PublicProfile,
  type StoryItem,
  type SystemConfigRecord,
} from '../../types';
import { Avatar } from '../Avatar';
import { AdminConfirmDialog } from './AdminConfirmDialog';

type AdminTab =
  | 'overview'
  | 'reports'
  | 'posts'
  | 'stories'
  | 'users'
  | 'roles'
  | 'config'
  | 'audit';

interface AdminPanelViewProps {
  user: User;
  profile: PublicProfile;
  access: AdminAccessStatus;
  onClose: () => void;
  onSystemConfigUpdated?: (config: SystemConfigRecord) => void;
}

const NAV_ITEMS: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Genel Bakış', icon: LayoutDashboard },
  { id: 'reports', label: 'Şikâyetler', icon: Flag },
  { id: 'posts', label: 'Gönderiler', icon: FileText },
  { id: 'stories', label: 'Hikâyeler', icon: ImageIcon },
  { id: 'users', label: 'Kullanıcılar', icon: Users },
  { id: 'roles', label: 'Yöneticiler', icon: ShieldCheck },
  { id: 'config', label: 'Sistem ve Duyuru', icon: Settings2 },
  { id: 'audit', label: 'İşlem Günlüğü', icon: History },
];

const ACTION_LABELS: Record<AdminAuditAction, string> = {
  delete_post: 'Gönderi silindi',
  delete_story: 'Hikâye silindi',
  delete_comment: 'Yorum silindi',
  delete_highlight: 'Öne çıkan silindi',
  update_profile: 'Profil düzenlendi',
  resolve_report: 'Şikâyet çözüldü',
  dismiss_report: 'Şikâyet reddedildi',
  delete_report: 'Şikâyet kaydı silindi',
  update_config: 'Sistem ayarı değişti',
  grant_admin: 'Yetki verildi',
  revoke_admin: 'Yetki kaldırıldı',
};

const VISIBILITY_LABELS: Record<StoryItem['visibility'], string> = {
  public: 'Herkes',
  friends: 'Arkadaşlar',
  close_friends: 'Yakın Arkadaşlar',
  private: 'Yalnızca sahibi',
};

const REPORT_STATUS_META: Record<
  PostReportStatus,
  { label: string; className: string }
> = {
  open: { label: 'Açık', className: 'text-[#D97706] dark:text-amber-400' },
  resolved: { label: 'Çözüldü', className: 'text-[#16A34A] dark:text-emerald-400' },
  dismissed: { label: 'Reddedildi', className: 'text-[#6B6880] dark:text-[#A8A4BD]' },
};

function formatDateTime(ts: { toMillis?: () => number } | null | undefined): string {
  const ms = ts?.toMillis?.();
  if (!ms) return '—';
  return new Intl.DateTimeFormat('tr-TR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

function formatShortDate(ts: { toMillis?: () => number } | null | undefined): string {
  const ms = ts?.toMillis?.();
  if (!ms) return '—';
  return new Intl.DateTimeFormat('tr-TR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(ms));
}

export function AdminPanelView({
  user,
  profile,
  access,
  onClose,
  onSystemConfigUpdated,
}: AdminPanelViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  const [counts, setCounts] = useState<AdminOverviewCounts>({
    usersCount: 0,
    postsCount: 0,
    storiesCount: 0,
    reportsCount: 0,
    adminsCount: 1,
  });
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [privateUsers, setPrivateUsers] = useState<Map<string, PrivateUserRecord>>(new Map());
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [reports, setReports] = useState<PostReport[]>([]);
  const [roles, setRoles] = useState<AdminRoleRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);

  // Filters & search
  const [reportFilter, setReportFilter] = useState<'all' | PostReportStatus>('open');
  const [reportSearch, setReportSearch] = useState('');
  const [postSearch, setPostSearch] = useState('');
  const [postCategory, setPostCategory] = useState<'Tümü' | PostCategory>('Tümü');
  const [postSort, setPostSort] = useState<'newest' | 'likes'>('newest');
  const [storySearch, setStorySearch] = useState('');
  const [storyFilter, setStoryFilter] = useState<'all' | 'active' | 'expired'>('all');
  const [userSearch, setUserSearch] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState<'all' | AdminAuditAction>('all');

  // Config editor state
  const [configDraft, setConfigDraft] = useState({
    announcementEnabled: DEFAULT_SYSTEM_CONFIG.announcementEnabled,
    announcementTitle: DEFAULT_SYSTEM_CONFIG.announcementTitle,
    announcementBody: DEFAULT_SYSTEM_CONFIG.announcementBody,
    announcementTone: DEFAULT_SYSTEM_CONFIG.announcementTone as AnnouncementTone,
    maintenanceMode: DEFAULT_SYSTEM_CONFIG.maintenanceMode,
    registrationOpen: DEFAULT_SYSTEM_CONFIG.registrationOpen,
    postingOpen: DEFAULT_SYSTEM_CONFIG.postingOpen !== false,
    messagingOpen: DEFAULT_SYSTEM_CONFIG.messagingOpen !== false,
    slowModeSeconds: Number(DEFAULT_SYSTEM_CONFIG.slowModeSeconds ?? 0),
  });
  const [configUpdatedMeta, setConfigUpdatedMeta] = useState<string>('');
  const [savingConfig, setSavingConfig] = useState(false);

  // Admin panel idle auto-lock (session hygiene)
  const [panelLocked, setPanelLocked] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const lastActivityRef = useRef<number>(Date.now());

  // Add role state (owner only)
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminLabel, setNewAdminLabel] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<AdminRoleKind>('moderator');
  const [grantingRole, setGrantingRole] = useState(false);

  // Drawers / inspection modals
  const [inspectPost, setInspectPost] = useState<PostItem | null>(null);
  const [postComments, setPostComments] = useState<PostComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);

  const [editUser, setEditUser] = useState<PublicProfile | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserBio, setEditUserBio] = useState('');
  const [editClearPhoto, setEditClearPhoto] = useState(false);
  const [editClearBanner, setEditClearBanner] = useState(false);
  const [editUserMuted, setEditUserMuted] = useState(false);
  const [savingUserEdit, setSavingUserEdit] = useState(false);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Confirmation dialog state
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'danger' | 'primary';
    noteLabel?: string;
    notePlaceholder?: string;
    run: (note: string) => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const actor: AdminActor = useMemo(
    () => ({
      uid: user.uid,
      label: user.email || profile.username || profile.displayName,
    }),
    [user.uid, user.email, profile.username, profile.displayName],
  );

  const showToast = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const loadAll = useCallback(
    async (isManual = false) => {
      if (!access.isAdmin) {
        setLoading(false);
        return;
      }
      if (isManual) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [
          nextCounts,
          nextProfiles,
          nextPrivate,
          nextPosts,
          nextStories,
          nextReports,
          nextRoles,
          nextLogs,
          nextConfig,
        ] = await Promise.all([
          fetchAdminOverviewCounts(),
          fetchAdminProfiles(200),
          fetchAdminPrivateUsers(200).catch(() => new Map<string, PrivateUserRecord>()),
          fetchAdminPosts(200),
          fetchAdminStories(150),
          fetchAdminReports(200),
          fetchAdminRoles(),
          fetchAdminAuditLogs(150),
          fetchSystemConfig(),
        ]);

        setCounts(nextCounts);
        setProfiles(nextProfiles);
        setPrivateUsers(nextPrivate);
        setPosts(nextPosts);
        setStories(nextStories);
        setReports(nextReports);
        setRoles(nextRoles);
        setAuditLogs(nextLogs);

        if (nextConfig) {
          setConfigDraft({
            announcementEnabled: nextConfig.announcementEnabled,
            announcementTitle: nextConfig.announcementTitle,
            announcementBody: nextConfig.announcementBody,
            announcementTone: nextConfig.announcementTone,
            maintenanceMode: nextConfig.maintenanceMode,
            registrationOpen: nextConfig.registrationOpen,
            postingOpen: nextConfig.postingOpen !== false,
            messagingOpen: nextConfig.messagingOpen !== false,
            slowModeSeconds: Number(nextConfig.slowModeSeconds ?? 0),
          });
          setConfigUpdatedMeta(
            `${formatDateTime(nextConfig.updatedAt)} · ${nextConfig.updatedBy.slice(0, 10)}`,
          );
        }
      } catch (err) {
        setError(mapFirestoreError(err, 'Yönetim verileri yüklenemedi. Yetkinizi kontrol edin.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [access.isAdmin],
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    if (panelLocked || !access.isAdmin) return;
    const IDLE_LOCK_MS = 15 * 60 * 1000;
    lastActivityRef.current = Date.now();
    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
    for (const ev of events) {
      window.addEventListener(ev, bump, { passive: true });
    }
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= IDLE_LOCK_MS) {
        setPanelLocked(true);
        setUnlockError(null);
        setUnlockPassword('');
      }
    }, 30_000);
    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, bump);
      }
      window.clearInterval(timer);
    };
  }, [panelLocked, access.isAdmin]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmState && !inspectPost && !editUser && !panelLocked) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, confirmState, inspectPost, editUser, panelLocked]);

  const copyText = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    });
  };

  const postsById = useMemo(() => {
    const map = new Map<string, PostItem>();
    for (const p of posts) map.set(p.id, p);
    return map;
  }, [posts]);

  const profilesByUid = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    for (const p of profiles) map.set(p.uid, p);
    return map;
  }, [profiles]);

  const openReportsCount = useMemo(
    () => reports.filter((r) => (r.status ?? 'open') === 'open').length,
    [reports],
  );

  const categoryStats = useMemo(() => {
    const countsMap = new Map<PostCategory, number>();
    for (const cat of POST_CATEGORIES) countsMap.set(cat, 0);
    for (const p of posts) {
      countsMap.set(p.category, (countsMap.get(p.category) ?? 0) + 1);
    }
    const max = Math.max(1, ...Array.from(countsMap.values()));
    return POST_CATEGORIES.map((category) => ({
      category,
      count: countsMap.get(category) ?? 0,
      pct: Math.round(((countsMap.get(category) ?? 0) / max) * 100),
    }));
  }, [posts]);

  const filteredReports = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    return reports.filter((r) => {
      const status: PostReportStatus = r.status ?? 'open';
      if (reportFilter !== 'all' && status !== reportFilter) return false;
      if (!q) return true;
      const post = postsById.get(r.postId);
      const reporter = profilesByUid.get(r.reporterId);
      return (
        r.reason.toLowerCase().includes(q) ||
        r.postId.toLowerCase().includes(q) ||
        (post?.content.toLowerCase().includes(q) ?? false) ||
        (post?.authorUsername.toLowerCase().includes(q) ?? false) ||
        (reporter?.username.toLowerCase().includes(q) ?? false)
      );
    });
  }, [reports, reportFilter, reportSearch, postsById, profilesByUid]);

  const filteredPosts = useMemo(() => {
    const q = postSearch.trim().toLowerCase();
    const list = posts.filter((p) => {
      if (postCategory !== 'Tümü' && p.category !== postCategory) return false;
      if (!q) return true;
      return (
        p.content.toLowerCase().includes(q) ||
        p.authorUsername.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (postSort === 'likes') return b.likesCount - a.likesCount;
      return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
    });
  }, [posts, postCategory, postSearch, postSort]);

  const filteredStories = useMemo(() => {
    const q = storySearch.trim().toLowerCase();
    const now = Date.now();
    return stories.filter((s) => {
      const expired = isStoryExpired(s, now);
      if (storyFilter === 'active' && expired) return false;
      if (storyFilter === 'expired' && !expired) return false;
      if (!q) return true;
      return (
        s.text.toLowerCase().includes(q) ||
        s.authorUsername.toLowerCase().includes(q) ||
        s.authorName.toLowerCase().includes(q)
      );
    });
  }, [stories, storySearch, storyFilter]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => {
      const priv = privateUsers.get(p.uid);
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.username.toLowerCase().includes(q) ||
        p.uid.toLowerCase().includes(q) ||
        (priv?.email.toLowerCase().includes(q) ?? false)
      );
    });
  }, [profiles, privateUsers, userSearch]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditActionFilter !== 'all' && log.action !== auditActionFilter) return false;
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.actorLabel.toLowerCase().includes(q) ||
        log.targetId.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditSearch, auditActionFilter]);

  const openPostInspect = async (post: PostItem) => {
    setInspectPost(post);
    setPostComments([]);
    setCommentsLoading(true);
    try {
      const list = await adminFetchPostComments(post.id);
      setPostComments(list);
    } catch {
      showToast('Yorumlar yüklenemedi.', 'err');
    } finally {
      setCommentsLoading(false);
    }
  };

  const openUserModeration = (p: PublicProfile) => {
    setEditUser(p);
    setEditUserName(p.displayName);
    setEditUserBio(p.bio);
    setEditClearPhoto(false);
    setEditClearBanner(false);
    setEditUserMuted(Boolean(p.isMuted));
  };

  const handleSaveUserModeration = async () => {
    if (!editUser) return;
    setSavingUserEdit(true);
    try {
      await adminModerateProfile({
        actor,
        profile: editUser,
        displayName: editUserName,
        bio: editUserBio,
        clearPhoto: editClearPhoto,
        clearBanner: editClearBanner,
        isMuted: editUserMuted,
      });
      setProfiles((prev) =>
        prev.map((item) =>
          item.uid === editUser.uid
            ? {
                ...item,
                displayName: editUserName.trim() || item.displayName,
                bio: editUserBio.trim(),
                photoURL: editClearPhoto ? '' : item.photoURL,
                bannerURL: editClearBanner ? '' : item.bannerURL,
                isMuted: editUserMuted,
              }
            : item,
        ),
      );
      setEditUser(null);
      showToast('Kullanıcı profili güncellendi.');
      void fetchAdminAuditLogs(150).then(setAuditLogs).catch(() => {});
    } catch (err) {
      showToast(mapFirestoreError(err, 'Profil güncellenemedi.'), 'err');
    } finally {
      setSavingUserEdit(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const saved = await saveSystemConfig({
        actor,
        ...configDraft,
      });
      setConfigUpdatedMeta(
        `${formatDateTime(saved.updatedAt)} · ${saved.updatedBy.slice(0, 10)}`,
      );
      onSystemConfigUpdated?.(saved);
      showToast('Sistem ayarları ve duyuru kaydedildi.');
      void fetchAdminAuditLogs(150).then(setAuditLogs).catch(() => {});
    } catch (err) {
      showToast(mapFirestoreError(err, 'Sistem ayarları kaydedilemedi.'), 'err');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleGrantRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!access.isOwner) return;
    setGrantingRole(true);
    try {
      const created = await ownerGrantAdminRole({
        actor,
        targetUid: newAdminUid,
        role: newAdminRole,
        label: newAdminLabel,
      });
      setRoles((prev) => [created, ...prev.filter((r) => r.uid !== created.uid)]);
      setNewAdminUid('');
      setNewAdminLabel('');
      showToast('Yönetici yetkisi tanımlandı.');
      void fetchAdminAuditLogs(150).then(setAuditLogs).catch(() => {});
    } catch (err) {
      showToast(mapFirestoreError(err, 'Yetki tanımlanamadı.'), 'err');
    } finally {
      setGrantingRole(false);
    }
  };

  const exportUsersCsv = () => {
    const header = ['UID', 'KullaniciAdi', 'GorunenAd', 'Eposta', 'Saglayici', 'GonderiSayisi', 'Katilim'];
    const rows = filteredUsers.map((p) => {
      const priv = privateUsers.get(p.uid);
      return [
        p.uid,
        `@${p.username}`,
        p.displayName,
        priv?.email ?? '',
        priv?.authProvider ?? '',
        p.postsCount,
        formatShortDate(p.createdAt),
      ]
        .map(escapeCsvCell)
        .join(',');
    });
    downloadTextFile(
      `orbit-kullanicilar-${new Date().toISOString().slice(0, 10)}.csv`,
      '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows].join('\n'),
      'text/csv;charset=utf-8;',
    );
    showToast('Kullanıcı listesi CSV olarak indirildi.');
  };

  const exportAuditCsv = () => {
    const header = ['Tarih', 'Yonetici', 'Islem', 'HedefTur', 'HedefID', 'Ozet'];
    const rows = filteredAuditLogs.map((l) =>
      [
        formatDateTime(l.createdAt),
        l.actorLabel,
        ACTION_LABELS[l.action] ?? l.action,
        l.targetType,
        l.targetId,
        l.summary,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    downloadTextFile(
      `orbit-islem-gunlugu-${new Date().toISOString().slice(0, 10)}.csv`,
      '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows].join('\n'),
      'text/csv;charset=utf-8;',
    );
    showToast('İşlem günlüğü CSV olarak indirildi.');
  };

  const exportAuditJson = () => {
    const data = filteredAuditLogs.map((l) => ({
      id: l.id,
      actorUid: l.actorUid,
      actorLabel: l.actorLabel,
      action: l.action,
      targetType: l.targetType,
      targetId: l.targetId,
      summary: l.summary,
      createdAt: l.createdAt?.toMillis?.()
        ? new Date(l.createdAt.toMillis()).toISOString()
        : null,
    }));
    downloadTextFile(
      `orbit-islem-gunlugu-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(data, null, 2),
      'application/json;charset=utf-8;',
    );
    showToast('İşlem günlüğü JSON olarak indirildi.');
  };

  const runConfirm = async (note: string) => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.run(note);
      setConfirmState(null);
      void fetchAdminAuditLogs(150).then(setAuditLogs).catch(() => {});
    } catch (err) {
      showToast(mapFirestoreError(err, 'İşlem tamamlanamadı.'), 'err');
    } finally {
      setConfirmBusy(false);
    }
  };

  // Defense-in-depth guard inside component
  if (!access.isAdmin) {
    return (
      <div className="fixed inset-0 z-[70] bg-[#F5F5F9] dark:bg-[#0F0D16] flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl p-8 text-center">
          <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-500/15 text-[#DC2626] dark:text-red-400 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="font-display text-xl font-semibold text-[#161322] dark:text-[#F4F3F9] mb-2">
            Erişim reddedildi
          </h1>
          <p className="text-[13.5px] text-[#6B6880] dark:text-[#A8A4BD] leading-relaxed mb-6">
            Bu yönetim alanı yalnızca doğrulanmış Orbit Sohbet yöneticilerine açıktır.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full h-11 rounded-lg bg-[#34237A] hover:bg-[#291A63] dark:bg-[#7C5CFF] dark:hover:bg-[#6A4AF0] text-white text-sm font-medium transition-colors cursor-pointer"
          >
            Uygulamaya dön
          </button>
        </div>
      </div>
    );
  }

  const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');

  const handleUnlockPanel = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setUnlockBusy(true);
    setUnlockError(null);
    try {
      if (hasPasswordProvider) {
        if (!user.email || !unlockPassword) {
          setUnlockError('Lütfen hesap şifrenizi girin.');
          setUnlockBusy(false);
          return;
        }
        const credential = EmailAuthProvider.credential(user.email, unlockPassword);
        await reauthenticateWithCredential(user, credential);
      } else {
        await reauthenticateWithPopup(user, googleProvider);
      }
      lastActivityRef.current = Date.now();
      setUnlockPassword('');
      setPanelLocked(false);
    } catch {
      setUnlockError(
        hasPasswordProvider
          ? 'Şifre doğrulanamadı. Lütfen kontrol edip tekrar deneyin.'
          : 'Kimlik doğrulama tamamlanamadı. Lütfen tekrar deneyin.',
      );
    } finally {
      setUnlockBusy(false);
    }
  };

  if (panelLocked) {
    return (
      <div className="fixed inset-0 z-[70] bg-[#F5F5F9] dark:bg-[#0F0D16] flex items-center justify-center p-6">
        <form
          onSubmit={(e) => void handleUnlockPanel(e)}
          className="max-w-sm w-full bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl p-8 text-center space-y-4"
        >
          <div className="w-12 h-12 rounded-xl bg-[#EFECFB] dark:bg-[#7C5CFF]/20 text-[#34237A] dark:text-[#C5B7FF] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display text-xl font-semibold text-[#161322] dark:text-[#F4F3F9]">
              Yönetim paneli kilitlendi
            </h1>
            <p className="text-[13px] text-[#6B6880] dark:text-[#A8A4BD] leading-relaxed mt-1.5">
              Güvenlik nedeniyle devam etmek için kimliğinizi yeniden doğrulayın.
            </p>
          </div>
          {hasPasswordProvider && (
            <input
              type="password"
              value={unlockPassword}
              onChange={(e) => setUnlockPassword(e.target.value)}
              placeholder="Hesap şifreniz"
              autoComplete="current-password"
              className="w-full h-11 px-3.5 rounded-lg bg-[#FAFAFC] dark:bg-[#0F0D16] border border-[#E0E0EA] dark:border-[#342F4A] text-[13.5px] focus:outline-none focus:ring-2 focus:ring-[#34237A]/25"
            />
          )}
          {unlockError && (
            <p className="text-[12.5px] text-[#DC2626] dark:text-red-400">{unlockError}</p>
          )}
          <div className="space-y-2 pt-1">
            <button
              type="submit"
              disabled={unlockBusy}
              className="w-full h-11 rounded-lg bg-[#34237A] hover:bg-[#291A63] dark:bg-[#7C5CFF] dark:hover:bg-[#6A4AF0] text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-60"
            >
              {unlockBusy
                ? 'Doğrulanıyor...'
                : hasPasswordProvider
                  ? 'Doğrula ve kilidi aç'
                  : 'Google ile yeniden doğrula'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full h-10 rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] text-[13px] font-medium text-[#4D4A61] dark:text-[#C5C1D6] hover:bg-[#F5F5F9] dark:hover:bg-[#221E31] cursor-pointer"
            >
              Uygulamaya dön
            </button>
          </div>
        </form>
      </div>
    );
  }

  const activeNavMeta = NAV_ITEMS.find((i) => i.id === activeTab) ?? NAV_ITEMS[0];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-5 h-16 flex items-center gap-3 border-b border-[#E6E6EE] dark:border-[#2A263B] shrink-0">
        <img
          src="/assets/aistudio/orbit-resmi-tilki-logo_fc5e8412.png"
          alt="Orbit Sohbet"
          className="w-8 h-8 rounded-lg object-cover shrink-0"
        />
        <span className="font-display text-[15px] font-semibold tracking-tight text-[#161322] dark:text-[#F4F3F9] whitespace-nowrap truncate">
          Orbit Yönetim
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Yönetim menüsü">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2.5 h-10 px-3 rounded-lg text-[13.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#EFECFB] dark:bg-[#7C5CFF]/20 text-[#34237A] dark:text-[#C5B7FF]'
                  : 'text-[#5E5B72] dark:text-[#A8A4BD] hover:bg-[#F2F2F6] dark:hover:bg-[#221E31] hover:text-[#161322] dark:hover:text-[#F4F3F9]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'reports' && openReportsCount > 0 && (
                <span className="font-mono tabular-nums text-[11px] font-semibold text-[#D97706] dark:text-amber-400">
                  {openReportsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-[#E6E6EE] dark:border-[#2A263B] space-y-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Avatar src={profile.photoURL} name={profile.displayName} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-[#161322] dark:text-[#F4F3F9] truncate">
              {profile.displayName}
            </p>
            <p className="text-[11.5px] text-[#6B6880] dark:text-[#A8A4BD] truncate">
              {access.isOwner ? 'Ana Yönetici' : access.role === 'moderator' ? 'Moderatör' : 'Yönetici'}
            </p>
          </div>
        </div>
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              setPanelLocked(true);
              setUnlockError(null);
              setUnlockPassword('');
              setMobileNavOpen(false);
            }}
            className="w-full h-9 px-3 rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] text-[12.5px] font-medium text-[#34237A] dark:text-[#C5B7FF] hover:bg-[#EFECFB]/70 dark:hover:bg-[#7C5CFF]/15 flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            Paneli kilitle
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full h-9 px-3 rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] text-[12.5px] font-medium text-[#4D4A61] dark:text-[#C5C1D6] hover:bg-[#F5F5F9] dark:hover:bg-[#221E31] flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Uygulamaya dön
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[70] flex bg-[#F5F5F9] dark:bg-[#0F0D16] text-[#161322] dark:text-[#F4F3F9] overflow-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-white dark:bg-[#181523] border-r border-[#E6E6EE] dark:border-[#2A263B]">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-[75] lg:hidden bg-black/50 backdrop-blur-[1px] flex"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
        >
          <aside className="w-64 max-w-[82vw] h-full bg-white dark:bg-[#181523] border-r border-[#E6E6EE] dark:border-[#2A263B] shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Bar */}
        <header className="h-16 shrink-0 bg-white dark:bg-[#181523] border-b border-[#E6E6EE] dark:border-[#2A263B] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Menüyü aç"
              className="lg:hidden w-9 h-9 rounded-lg flex items-center justify-center text-[#5E5B72] dark:text-[#A8A4BD] hover:bg-[#F2F2F6] dark:hover:bg-[#221E31] cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-[13.5px] min-w-0">
              <span className="text-[#6B6880] dark:text-[#A8A4BD] whitespace-nowrap hidden sm:inline">
                Yönetim Paneli
              </span>
              <span className="text-[#C5C1D6] dark:text-[#4D4768] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display text-[15px] sm:text-[16px] font-semibold text-[#161322] dark:text-[#F4F3F9] truncate whitespace-nowrap">
                {activeNavMeta.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={refreshing || loading}
              onClick={() => void loadAll(true)}
              className="h-9 px-3.5 rounded-lg bg-[#34237A] hover:bg-[#291A63] dark:bg-[#7C5CFF] dark:hover:bg-[#6A4AF0] text-white text-[13px] font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Yenile</span>
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="max-w-[1200px] mx-auto space-y-6">
            {error && (
              <div className="bg-red-50 dark:bg-red-500/15 border border-red-200/80 dark:border-red-500/30 rounded-xl px-4 py-3 text-[13px] text-[#B91C1C] dark:text-red-300 flex items-center justify-between gap-3">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => void loadAll(true)}
                  className="text-[12.5px] font-medium underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Tekrar dene
                </button>
              </div>
            )}

            {loading ? (
              <div className="space-y-5">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[0, 1, 2, 3].map((k) => (
                    <div
                      key={k}
                      className="h-24 rounded-xl bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] animate-pulse"
                    />
                  ))}
                </div>
                <div className="h-72 rounded-xl bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] animate-pulse" />
              </div>
            ) : (
              <>
                {/* ─── OVERVIEW ─── */}
                {activeTab === 'overview' && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                      {[
                        {
                          label: 'Toplam üye',
                          value: counts.usersCount,
                          hint: `${profiles.length} kayıt listelendi`,
                        },
                        {
                          label: 'Yayınlanan gönderi',
                          value: counts.postsCount,
                          hint: `${posts.reduce((acc, p) => acc + p.likesCount, 0)} toplam beğeni`,
                        },
                        {
                          label: 'Hikâyeler',
                          value: counts.storiesCount,
                          hint: `${stories.filter((s) => !isStoryExpired(s)).length} aktif`,
                        },
                        {
                          label: 'Açık şikâyet',
                          value: openReportsCount,
                          hint: `${counts.reportsCount} toplam kayıt`,
                          accent: openReportsCount > 0 ? 'warn' : 'ok',
                        },
                      ].map((kpi) => (
                        <div
                          key={kpi.label}
                          className="bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl p-5"
                        >
                          <p className="text-[12.5px] font-medium text-[#6B6880] dark:text-[#A8A4BD] mb-2">
                            {kpi.label}
                          </p>
                          <p
                            className={`font-display text-3xl font-semibold tabular-nums leading-none ${
                              kpi.accent === 'warn'
                                ? 'text-[#D97706] dark:text-amber-400'
                                : kpi.accent === 'ok'
                                  ? 'text-[#16A34A] dark:text-emerald-400'
                                  : 'text-[#161322] dark:text-[#F4F3F9]'
                            }`}
                          >
                            {kpi.value}
                          </p>
                          <p className="mt-2 text-[12px] text-[#7A778F] dark:text-[#8F8AA8] tabular-nums">
                            {kpi.hint}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
                      {/* Category Distribution */}
                      <section className="lg:col-span-2 bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl p-5">
                        <div className="flex items-center justify-between gap-2 mb-4">
                          <h2 className="font-display text-[15px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                            Kategori dağılımı
                          </h2>
                          <span className="text-[12px] text-[#6B6880] dark:text-[#A8A4BD] tabular-nums">
                            {posts.length} gönderi
                          </span>
                        </div>
                        <div className="space-y-3.5">
                          {categoryStats.map((row) => (
                            <div key={row.category}>
                              <div className="flex items-center justify-between text-[13px] mb-1.5">
                                <span className="text-[#3B3750] dark:text-[#D5D2E3] font-medium">
                                  {row.category}
                                </span>
                                <span className="font-mono tabular-nums text-[12px] text-[#6B6880] dark:text-[#A8A4BD]">
                                  {row.count}
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-[#F1F1F5] dark:bg-[#242034] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#34237A] dark:bg-[#7C5CFF] transition-transform duration-300 origin-left"
                                  style={{ width: `${row.pct}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>

                      {/* Pending Reports Preview */}
                      <section className="lg:col-span-3 bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl overflow-hidden">
                        <div className="px-5 py-4 border-b border-[#E6E6EE] dark:border-[#2A263B] flex items-center justify-between gap-3">
                          <h2 className="font-display text-[15px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                            İncelenmeyi bekleyen şikâyetler
                          </h2>
                          <button
                            type="button"
                            onClick={() => {
                              setReportFilter('open');
                              setActiveTab('reports');
                            }}
                            className="text-[12.5px] font-medium text-[#34237A] dark:text-[#B4A3FF] hover:underline cursor-pointer whitespace-nowrap"
                          >
                            Tümünü gör
                          </button>
                        </div>
                        {reports.filter((r) => (r.status ?? 'open') === 'open').length === 0 ? (
                          <div className="px-5 py-10 text-center">
                            <ShieldCheck className="w-7 h-7 text-[#16A34A] dark:text-emerald-400 mx-auto mb-2" />
                            <p className="text-[13.5px] font-medium text-[#161322] dark:text-[#F4F3F9]">
                              Açık şikâyet bulunmuyor
                            </p>
                            <p className="text-[12.5px] text-[#6B6880] dark:text-[#A8A4BD] mt-1">
                              Yeni kullanıcı bildirimleri bu kuyrukta listelenir.
                            </p>
                          </div>
                        ) : (
                          <div className="divide-y divide-[#EFEFF5] dark:divide-[#262236]">
                            {reports
                              .filter((r) => (r.status ?? 'open') === 'open')
                              .slice(0, 5)
                              .map((r) => {
                                const targetPost = postsById.get(r.postId);
                                return (
                                  <div
                                    key={r.id}
                                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAFAFC] dark:hover:bg-[#1E1A2C] transition-colors"
                                  >
                                    <div className="min-w-0">
                                      <p className="text-[13.5px] font-medium text-[#161322] dark:text-[#F4F3F9] truncate">
                                        {r.reason}
                                      </p>
                                      <p className="text-[12px] text-[#6B6880] dark:text-[#A8A4BD] truncate mt-0.5">
                                        {targetPost
                                          ? `@${targetPost.authorUsername} · ${targetPost.content.slice(0, 65)}`
                                          : `Gönderi ID: ${r.postId}`}
                                        {' · '}
                                        <span className="tabular-nums">{formatShortDate(r.createdAt)}</span>
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReportFilter('open');
                                        setReportSearch(r.postId);
                                        setActiveTab('reports');
                                      }}
                                      className="h-8 px-3 rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] text-[12px] font-medium text-[#3B3750] dark:text-[#D5D2E3] hover:bg-[#F2F2F6] dark:hover:bg-[#221E31] cursor-pointer whitespace-nowrap shrink-0"
                                    >
                                      İncele
                                    </button>
                                  </div>
                                );
                              })}
                          </div>
                        )}
                      </section>
                    </div>

                    {/* Recent Audit Log & Privacy Note */}
                    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
                      <section className="lg:col-span-3 bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl overflow-hidden">
                        <div className="px-5 py-4 border-b border-[#E6E6EE] dark:border-[#2A263B] flex items-center justify-between gap-3">
                          <h2 className="font-display text-[15px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                            Son yönetici işlemleri
                          </h2>
                          <button
                            type="button"
                            onClick={() => setActiveTab('audit')}
                            className="text-[12.5px] font-medium text-[#34237A] dark:text-[#B4A3FF] hover:underline cursor-pointer whitespace-nowrap"
                          >
                            Günlüğe git
                          </button>
                        </div>
                        {auditLogs.length === 0 ? (
                          <div className="px-5 py-8 text-center text-[13px] text-[#6B6880] dark:text-[#A8A4BD]">
                            Henüz kayıtlı yönetici işlemi yok.
                          </div>
                        ) : (
                          <div className="divide-y divide-[#EFEFF5] dark:divide-[#262236]">
                            {auditLogs.slice(0, 6).map((log) => (
                              <div key={log.id} className="px-5 py-3 flex items-start justify-between gap-4">
                                <div className="min-w-0">
                                  <p className="text-[13px] font-medium text-[#161322] dark:text-[#F4F3F9]">
                                    {ACTION_LABELS[log.action] ?? log.action}
                                  </p>
                                  <p className="text-[12px] text-[#6B6880] dark:text-[#A8A4BD] mt-0.5 break-words">
                                    {log.summary}
                                  </p>
                                </div>
                                <span className="text-[11.5px] font-mono tabular-nums text-[#7A778F] whitespace-nowrap shrink-0">
                                  {formatShortDate(log.createdAt)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>

                      <section className="lg:col-span-2 bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl p-5 space-y-3">
                        <div className="flex items-center gap-2.5 text-[#34237A] dark:text-[#B4A3FF]">
                          <Shield className="w-4 h-4 shrink-0" />
                          <h2 className="font-display text-[15px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                            Güvenlik ve gizlilik ilkeleri
                          </h2>
                        </div>
                        <ul className="space-y-2 text-[13px] text-[#5E5B72] dark:text-[#A8A4BD] leading-relaxed">
                          <li>· Tüm yönetim yetkileri sunucu taraflı Firestore kurallarıyla doğrulanır.</li>
                          <li>· Her kritik işlem silinemeyen işlem günlüğüne tarih ve yönetici bilgisiyle yazılır.</li>
                          <li>· Özel grup sohbet mesajları gizlilik ilkesi gereği bu panelde görüntülenmez.</li>
                          <li>· Platform bakım modu açıkken yöneticiler erişim kaybetmez.</li>
                        </ul>
                        <div className="pt-2 border-t border-[#EFEFF5] dark:border-[#262236] flex items-center justify-between text-[12px] text-[#6B6880] dark:text-[#A8A4BD]">
                          <span>Duyuru bandı</span>
                          <span
                            className={`font-medium ${
                              configDraft.announcementEnabled
                                ? 'text-[#16A34A] dark:text-emerald-400'
                                : 'text-[#6B6880] dark:text-[#A8A4BD]'
                            }`}
                          >
                            {configDraft.announcementEnabled ? 'Yayında' : 'Kapalı'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[12px] text-[#6B6880] dark:text-[#A8A4BD]">
                          <span>Bakım modu</span>
                          <span
                            className={`font-medium ${
                              configDraft.maintenanceMode
                                ? 'text-[#DC2626] dark:text-red-400'
                                : 'text-[#6B6880] dark:text-[#A8A4BD]'
                            }`}
                          >
                            {configDraft.maintenanceMode ? 'Aktif' : 'Kapalı'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[12px] text-[#6B6880] dark:text-[#A8A4BD]">
                          <span>Yavaş mod</span>
                          <span
                            className={`font-medium ${
                              configDraft.slowModeSeconds > 0
                                ? 'text-[#D97706] dark:text-amber-400'
                                : 'text-[#6B6880] dark:text-[#A8A4BD]'
                            }`}
                          >
                            {configDraft.slowModeSeconds > 0 ? `${configDraft.slowModeSeconds} sn` : 'Kapalı'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[12px] text-[#6B6880] dark:text-[#A8A4BD]">
                          <span>Paylaşım / Sohbet</span>
                          <span
                            className={`font-medium ${
                              !configDraft.postingOpen || !configDraft.messagingOpen
                                ? 'text-[#DC2626] dark:text-red-400'
                                : 'text-[#16A34A] dark:text-emerald-400'
                            }`}
                          >
                            {configDraft.postingOpen && configDraft.messagingOpen
                              ? 'Açık'
                              : `${configDraft.postingOpen ? 'Paylaşım açık' : 'Paylaşım kapalı'} · ${configDraft.messagingOpen ? 'Sohbet açık' : 'Sohbet kapalı'}`}
                          </span>
                        </div>
                      </section>
                    </div>
                  </div>
                )}

                {/* ─── REPORTS & MODERATION ─── */}
                {activeTab === 'reports' && (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="inline-flex items-center gap-1 p-1 bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-lg self-start overflow-x-auto max-w-full">
                        {(
                          [
                            ['open', 'Açık'],
                            ['resolved', 'Çözüldü'],
                            ['dismissed', 'Reddedildi'],
                            ['all', 'Tümü'],
                          ] as const
                        ).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => setReportFilter(value)}
                            className={`h-8 px-3 rounded-md text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              reportFilter === value
                                ? 'bg-[#34237A] dark:bg-[#7C5CFF] text-white'
                                : 'text-[#5E5B72] dark:text-[#A8A4BD] hover:text-[#161322] dark:hover:text-[#F4F3F9]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="relative w-full sm:w-72">
                        <Search className="w-4 h-4 text-[#8A889E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={reportSearch}
                          onChange={(e) => setReportSearch(e.target.value)}
                          placeholder="Gerekçe, kullanıcı veya gönderi ara..."
                          className="w-full h-10 pl-9 pr-3 rounded-lg bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#34237A]/25 dark:focus:ring-[#7C5CFF]/35"
                        />
                      </div>
                    </div>

                    <div className="bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl overflow-hidden">
                      {filteredReports.length === 0 ? (
                        <div className="px-6 py-14 text-center">
                          <Flag className="w-8 h-8 text-[#A8A4BD] mx-auto mb-2.5" />
                          <p className="text-[14px] font-medium text-[#161322] dark:text-[#F4F3F9]">
                            Bu filtrede şikâyet kaydı yok
                          </p>
                          <p className="text-[12.5px] text-[#6B6880] dark:text-[#A8A4BD] mt-1">
                            Kullanıcılar gönderi bildirdiğinde kayıtlar burada görünür.
                          </p>
                        </div>
                      ) : (
                        <div className="divide-y divide-[#EFEFF5] dark:divide-[#262236]">
                          {filteredReports.map((report) => {
                            const status: PostReportStatus = report.status ?? 'open';
                            const statusMeta = REPORT_STATUS_META[status];
                            const targetPost = postsById.get(report.postId);
                            const reporter = profilesByUid.get(report.reporterId);
                            return (
                              <div key={report.id} className="p-5 space-y-3">
                                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
                                      <span className={`font-semibold ${statusMeta.className}`}>
                                        {statusMeta.label}
                                      </span>
                                      <span aria-hidden="true" className="text-[#C5C1D6]">·</span>
                                      <span className="font-mono tabular-nums text-[#6B6880] dark:text-[#A8A4BD]">
                                        {formatDateTime(report.createdAt)}
                                      </span>
                                      <span aria-hidden="true" className="text-[#C5C1D6]">·</span>
                                      <span className="text-[#6B6880] dark:text-[#A8A4BD]">
                                        Bildiren: {reporter ? `@${reporter.username}` : report.reporterId.slice(0, 10)}
                                      </span>
                                    </div>
                                    <p className="text-[14.5px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                                      {report.reason}
                                    </p>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    {targetPost && status === 'open' && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmState({
                                            title: 'İçeriği sil ve şikâyeti çöz',
                                            description: `@${targetPost.authorUsername} kullanıcısının gönderisi kalıcı olarak silinecek ve bu şikâyet "Çözüldü" olarak işaretlenecek.`,
                                            confirmLabel: 'Sil ve çöz',
                                            tone: 'danger',
                                            noteLabel: 'Moderasyon notu',
                                            notePlaceholder: 'Örn. Topluluk kurallarına aykırı içerik.',
                                            run: async (note) => {
                                              await adminDeletePost({
                                                actor,
                                                post: targetPost,
                                                reason: report.reason,
                                              });
                                              await adminUpdateReportStatus({
                                                actor,
                                                report,
                                                status: 'resolved',
                                                resolutionNote: note || 'Gönderi kaldırıldı.',
                                              });
                                              setPosts((prev) => prev.filter((p) => p.id !== targetPost.id));
                                              setReports((prev) =>
                                                prev.map((item) =>
                                                  item.id === report.id
                                                    ? {
                                                        ...item,
                                                        status: 'resolved',
                                                        reviewedBy: actor.uid,
                                                        resolutionNote: note || 'Gönderi kaldırıldı.',
                                                      }
                                                    : item,
                                                ),
                                              );
                                              showToast('Gönderi silindi ve şikâyet çözüldü.');
                                            },
                                          })
                                        }
                                        className="h-8 px-3 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[12px] font-medium cursor-pointer whitespace-nowrap"
                                      >
                                        İçeriği sil ve çöz
                                      </button>
                                    )}
                                    {status === 'open' && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setConfirmState({
                                              title: 'Şikâyeti çözüldü olarak işaretle',
                                              description: 'Gönderi silinmeden şikâyet "Çözüldü" durumuna alınacaktır.',
                                              confirmLabel: 'Çözüldü işaretle',
                                              tone: 'primary',
                                              noteLabel: 'Moderasyon notu',
                                              run: async (note) => {
                                                await adminUpdateReportStatus({
                                                  actor,
                                                  report,
                                                  status: 'resolved',
                                                  resolutionNote: note,
                                                });
                                                setReports((prev) =>
                                                  prev.map((item) =>
                                                    item.id === report.id
                                                      ? { ...item, status: 'resolved', reviewedBy: actor.uid, resolutionNote: note }
                                                      : item,
                                                  ),
                                                );
                                                showToast('Şikâyet çözüldü olarak işaretlendi.');
                                              },
                                            })
                                          }
                                          className="h-8 px-3 rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] text-[12px] font-medium text-[#16A34A] dark:text-emerald-400 hover:bg-[#F5F5F9] dark:hover:bg-[#221E31] cursor-pointer whitespace-nowrap"
                                        >
                                          Çözüldü
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setConfirmState({
                                              title: 'Şikâyeti reddet',
                                              description: 'İçerik kurallara uygun ise bu şikâyeti reddedebilirsiniz.',
                                              confirmLabel: 'Reddet',
                                              tone: 'primary',
                                              noteLabel: 'Gerekçe notu',
                                              run: async (note) => {
                                                await adminUpdateReportStatus({
                                                  actor,
                                                  report,
                                                  status: 'dismissed',
                                                  resolutionNote: note,
                                                });
                                                setReports((prev) =>
                                                  prev.map((item) =>
                                                    item.id === report.id
                                                      ? { ...item, status: 'dismissed', reviewedBy: actor.uid, resolutionNote: note }
                                                      : item,
                                                  ),
                                                );
                                                showToast('Şikâyet reddedildi.');
                                              },
                                            })
                                          }
                                          className="h-8 px-3 rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] text-[12px] font-medium text-[#5E5B72] dark:text-[#A8A4BD] hover:bg-[#F5F5F9] dark:hover:bg-[#221E31] cursor-pointer whitespace-nowrap"
                                        >
                                          Reddet
                                        </button>
                                      </>
                                    )}
                                    <button
                                      type="button"
                                      aria-label="Şikâyet kaydını sil"
                                      onClick={() =>
                                        setConfirmState({
                                          title: 'Şikâyet kaydını sil',
                                          description: 'Bu kayıt kalıcı olarak silinecek, işlem günlüğüne not düşülecektir.',
                                          confirmLabel: 'Kaydı sil',
                                          tone: 'danger',
                                          run: async () => {
                                            await adminDeleteReport({ actor, report });
                                            setReports((prev) => prev.filter((item) => item.id !== report.id));
                                            showToast('Şikâyet kaydı silindi.');
                                          },
                                        })
                                      }
                                      className="h-8 w-8 rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] flex items-center justify-center text-[#7A778F] hover:text-[#DC2626] dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 cursor-pointer shrink-0"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>

                                {targetPost ? (
                                  <div className="bg-[#FAFAFC] dark:bg-[#12101B] border border-[#EFEFF5] dark:border-[#262236] rounded-lg px-4 py-3 text-[13px]">
                                    <div className="flex items-center gap-2 text-[12px] text-[#6B6880] dark:text-[#A8A4BD] mb-1">
                                      <span className="font-medium text-[#161322] dark:text-[#F4F3F9]">
                                        {targetPost.authorName}
                                      </span>
                                      <span>@{targetPost.authorUsername}</span>
                                      <span aria-hidden="true">·</span>
                                      <span>{targetPost.category}</span>
                                    </div>
                                    <p className="text-[#3B3750] dark:text-[#D5D2E3] whitespace-pre-wrap break-words">
                                      {targetPost.content}
                                    </p>
                                  </div>
                                ) : (
                                  <p className="text-[12.5px] text-[#7A778F] italic">
                                    İlgili gönderi kaldırılmış veya ilk {posts.length} kayıt dışında (ID: {report.postId}).
                                  </p>
                                )}

                                {report.resolutionNote && (
                                  <p className="text-[12px] text-[#5E5B72] dark:text-[#A8A4BD]">
                                    Moderasyon notu: {report.resolutionNote}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ─── POSTS ─── */}
                {activeTab === 'posts' && (
                  <div className="space-y-4">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative w-full sm:w-64">
                          <Search className="w-4 h-4 text-[#8A889E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={postSearch}
                            onChange={(e) => setPostSearch(e.target.value)}
                            placeholder="İçerik, @kullanıcı veya ID..."
                            className="w-full h-10 pl-9 pr-3 rounded-lg bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#34237A]/25 dark:focus:ring-[#7C5CFF]/35"
                          />
                        </div>
                        <select
                          value={postCategory}
                          onChange={(e) => setPostCategory(e.target.value as 'Tümü' | PostCategory)}
                          aria-label="Kategori filtresi"
                          className="h-10 px-3 rounded-lg bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] text-[13px] text-[#161322] dark:text-[#F4F3F9] focus:outline-none cursor-pointer"
                        >
                          <option value="Tümü">Tüm kategoriler</option>
                          {POST_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        <select
                          value={postSort}
                          onChange={(e) => setPostSort(e.target.value as 'newest' | 'likes')}
                          aria-label="Sıralama"
                          className="h-10 px-3 rounded-lg bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] text-[13px] text-[#161322] dark:text-[#F4F3F9] focus:outline-none cursor-pointer"
                        >
                          <option value="newest">En yeni</option>
                          <option value="likes">En çok beğenilen</option>
                        </select>
                      </div>
                      <span className="text-[12.5px] text-[#6B6880] dark:text-[#A8A4BD] tabular-nums whitespace-nowrap">
                        {filteredPosts.length} gönderi
                      </span>
                    </div>

                    <div className="bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl overflow-x-auto">
                      <table className="w-full min-w-[760px] text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#E6E6EE] dark:border-[#2A263B] text-[12px] font-medium text-[#6B6880] dark:text-[#A8A4BD]">
                            <th className="px-4 py-3">Yazar</th>
                            <th className="px-4 py-3">İçerik</th>
                            <th className="px-4 py-3">Kategori</th>
                            <th className="px-4 py-3 text-right">Beğeni</th>
                            <th className="px-4 py-3">Tarih</th>
                            <th className="px-4 py-3 text-right">İşlem</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFEFF5] dark:divide-[#262236] text-[13px]">
                          {filteredPosts.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="px-4 py-12 text-center text-[#6B6880] dark:text-[#A8A4BD]">
                                Eşleşen gönderi bulunamadı.
                              </td>
                            </tr>
                          ) : (
                            filteredPosts.map((post) => (
                              <tr
                                key={post.id}
                                className="hover:bg-[#FAFAFC] dark:hover:bg-[#1E1A2C] transition-colors"
                              >
                                <td className="px-4 py-3 whitespace-nowrap">
                                  <div className="flex items-center gap-2.5">
                                    <Avatar src={post.authorPhotoURL} name={post.authorName} size="sm" />
                                    <div className="min-w-0">
                                      <p className="font-medium text-[#161322] dark:text-[#F4F3F9] truncate max-w-[140px]">
                                        {post.authorName}
                                      </p>
                                      <p className="text-[11.5px] text-[#6B6880] dark:text-[#A8A4BD]">
                                        @{post.authorUsername}
                                      </p>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-4 py-3 max-w-[300px]">
                                  <p className="text-[#3B3750] dark:text-[#D5D2E3] truncate">
                                    {post.content}
                                  </p>
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap text-[#5E5B72] dark:text-[#A8A4BD]">
                                  {post.category}
                                </td>
                                <td className="px-4 py-3 text-right font-mono tabular-nums text-[#3B3750] dark:text-[#D5D2E3]">
                                  {post.likesCount}
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap font-mono tabular-nums text-[12px] text-[#6B6880] dark:text-[#A8A4BD]">
                                  {formatShortDate(post.createdAt)}
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => void openPostInspect(post)}
                                      className="h-8 px-2.5 rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] text-[12px] font-medium text-[#3B3750] dark:text-[#D5D2E3] hover:bg-[#F2F2F6] dark:hover:bg-[#221E31] inline-flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <MessageSquare className="w-3.5 h-3.5" />
                                      Yorumlar
                                    </button>
                                    <button
                                      type="button"
                                      aria-label="Gönderiyi sil"
                                      onClick={() =>
                                        setConfirmState({
                                          title: 'Gönderiyi kalıcı olarak sil',
                                          description: `@${post.authorUsername} kullanıcısının bu gönderisi kaldırılacak ve yazarın gönderi sayacı güncellenecektir.`,
                                          confirmLabel: 'Gönderiyi sil',
                                          tone: 'danger',
                                          noteLabel: 'Silme nedeni',
                                          notePlaceholder: 'Örn. Spam veya kural ihlali',
                                          run: async (note) => {
                                            await adminDeletePost({ actor, post, reason: note });
                                            setPosts((prev) => prev.filter((item) => item.id !== post.id));
                                            if (inspectPost?.id === post.id) setInspectPost(null);
                                            showToast('Gönderi silindi.');
                                          },
                                        })
                                      }
                                      className="h-8 w-8 rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] flex items-center justify-center text-[#7A778F] hover:text-[#DC2626] dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* ─── STORIES ─── */}
                {activeTab === 'stories' && (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="inline-flex items-center gap-1 p-1 bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-lg self-start">
                        {(
                          [
                            ['all', 'Tümü'],
                            ['active', 'Aktif'],
                            ['expired', 'Süresi dolan'],
                          ] as const
                        ).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => setStoryFilter(value)}
                            className={`h-8 px-3 rounded-md text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                              storyFilter === value
                                ? 'bg-[#34237A] dark:bg-[#7C5CFF] text-white'
                                : 'text-[#5E5B72] dark:text-[#A8A4BD] hover:text-[#161322] dark:hover:text-[#F4F3F9]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="relative w-full sm:w-64">
                        <Search className="w-4 h-4 text-[#8A889E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={storySearch}
                          onChange={(e) => setStorySearch(e.target.value)}
                          placeholder="Hikâye veya @kullanıcı ara..."
                          className="w-full h-10 pl-9 pr-3 rounded-lg bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#34237A]/25 dark:focus:ring-[#7C5CFF]/35"
                        />
                      </div>
                    </div>

                    {filteredStories.length === 0 ? (
                      <div className="bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl px-6 py-14 text-center">
                        <ImageIcon className="w-8 h-8 text-[#A8A4BD] mx-auto mb-2.5" />
                        <p className="text-[14px] font-medium text-[#161322] dark:text-[#F4F3F9]">
                          Eşleşen hikâye bulunamadı
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        {filteredStories.map((story) => {
                          const expired = isStoryExpired(story);
                          return (
                            <article
                              key={story.id}
                              className="bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl overflow-hidden flex flex-col"
                            >
                              <div className="h-36 bg-[#1C1638] relative overflow-hidden flex items-center justify-center">
                                {story.imageURL ? (
                                  <img
                                    src={story.imageURL}
                                    alt={story.text || `${story.authorName} hikâyesi`}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <p className="px-4 text-center text-[13.5px] font-medium text-white line-clamp-4">
                                    {story.text || 'Metinsiz hikâye'}
                                  </p>
                                )}
                              </div>
                              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                                <div className="space-y-1.5">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Avatar src={story.authorPhotoURL} name={story.authorName} size="sm" />
                                    <div className="min-w-0 flex-1">
                                      <p className="text-[13px] font-medium text-[#161322] dark:text-[#F4F3F9] truncate">
                                        {story.authorName}
                                      </p>
                                      <p className="text-[11.5px] text-[#6B6880] dark:text-[#A8A4BD] truncate">
                                        @{story.authorUsername} · {VISIBILITY_LABELS[story.visibility]}
                                      </p>
                                    </div>
                                  </div>
                                  {story.text && (
                                    <p className="text-[12.5px] text-[#4D4A61] dark:text-[#C5C1D6] line-clamp-2">
                                      {story.text}
                                    </p>
                                  )}
                                </div>

                                <div className="pt-2.5 border-t border-[#EFEFF5] dark:border-[#262236] flex items-center justify-between gap-2">
                                  <div className="text-[11.5px] text-[#6B6880] dark:text-[#A8A4BD] tabular-nums flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5" />
                                    <span className={expired ? 'text-[#DC2626] dark:text-red-400 font-medium' : ''}>
                                      {expired ? 'Süresi doldu' : 'Aktif'}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>{formatShortDate(story.createdAt)}</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmState({
                                        title: 'Hikâyeyi kalıcı olarak sil',
                                        description: `@${story.authorUsername} kullanıcısının hikâyesi kalıcı olarak kaldırılacak.`,
                                        confirmLabel: 'Hikâyeyi sil',
                                        tone: 'danger',
                                        run: async () => {
                                          await adminDeleteStory({ actor, story });
                                          setStories((prev) => prev.filter((item) => item.id !== story.id));
                                          showToast('Hikâye silindi.');
                                        },
                                      })
                                    }
                                    className="h-8 px-2.5 rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] text-[12px] font-medium text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 cursor-pointer whitespace-nowrap"
                                  >
                                    Sil
                                  </button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* ─── USERS ─── */}
                {activeTab === 'users' && (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="relative w-full sm:w-80">
                        <Search className="w-4 h-4 text-[#8A889E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          placeholder="Ad, @kullanıcı, e-posta veya UID..."
                          className="w-full h-10 pl-9 pr-3 rounded-lg bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#34237A]/25 dark:focus:ring-[#7C5CFF]/35"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={exportUsersCsv}
                        className="h-10 px-3.5 rounded-lg bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] hover:bg-[#F2F2F6] dark:hover:bg-[#221E31] text-[13px] font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap self-start sm:self-auto"
                      >
                        <Download className="w-4 h-4" />
                        CSV indir
                      </button>
                    </div>

                    <div className="bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl overflow-x-auto">
                      <table className="w-full min-w-[820px] text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#E6E6EE] dark:border-[#2A263B] text-[12px] font-medium text-[#6B6880] dark:text-[#A8A4BD]">
                            <th className="px-4 py-3">Kullanıcı</th>
                            <th className="px-4 py-3">E-posta ve sağlayıcı</th>
                            <th className="px-4 py-3">UID</th>
                            <th className="px-4 py-3 text-right">Gönderi</th>
                            <th className="px-4 py-3">Katılım</th>
                            <th className="px-4 py-3 text-right">İşlem</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFEFF5] dark:divide-[#262236] text-[13px]">
                          {filteredUsers.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="px-4 py-12 text-center text-[#6B6880] dark:text-[#A8A4BD]">
                                Eşleşen kullanıcı bulunamadı.
                              </td>
                            </tr>
                          ) : (
                            filteredUsers.map((p) => {
                              const priv = privateUsers.get(p.uid);
                              const isDelegatedAdmin = roles.some((r) => r.uid === p.uid);
                              const isOwnerRow = priv?.email.toLowerCase() === OWNER_ADMIN_EMAIL;
                              return (
                                <tr
                                  key={p.uid}
                                  className="hover:bg-[#FAFAFC] dark:hover:bg-[#1E1A2C] transition-colors"
                                >
                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <div className="flex items-center gap-2.5">
                                      <Avatar src={p.photoURL} name={p.displayName} size="sm" />
                                      <div>
                                        <p className="font-medium text-[#161322] dark:text-[#F4F3F9]">
                                          {p.displayName}
                                          {isOwnerRow && (
                                            <span className="ml-1.5 text-[11px] font-medium text-[#34237A] dark:text-[#B4A3FF]">
                                              · Ana Yönetici
                                            </span>
                                          )}
                                          {!isOwnerRow && isDelegatedAdmin && (
                                            <span className="ml-1.5 text-[11px] font-medium text-[#16A34A] dark:text-emerald-400">
                                              · Yetkili
                                            </span>
                                          )}
                                          {p.isMuted && (
                                            <span className="ml-1.5 text-[11px] font-medium text-[#DC2626] dark:text-red-400">
                                              · Susturuldu
                                            </span>
                                          )}
                                        </p>
                                        <p className="text-[11.5px] text-[#6B6880] dark:text-[#A8A4BD]">
                                          @{p.username}
                                        </p>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <p className="text-[#3B3750] dark:text-[#D5D2E3]">
                                      {priv?.email || '—'}
                                    </p>
                                    <p className="text-[11.5px] text-[#6B6880] dark:text-[#A8A4BD]">
                                      {priv?.authProvider === 'google'
                                        ? 'Google ile giriş'
                                        : priv?.authProvider === 'password'
                                          ? 'E-posta ve şifre'
                                          : 'Bilinmiyor'}
                                    </p>
                                  </td>
                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => copyText(`uid-${p.uid}`, p.uid)}
                                      className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-[#5E5B72] dark:text-[#A8A4BD] hover:text-[#161322] dark:hover:text-[#F4F3F9] cursor-pointer"
                                      title="UID kopyala"
                                    >
                                      <span>{p.uid.slice(0, 10)}…</span>
                                      {copiedKey === `uid-${p.uid}` ? (
                                        <Check className="w-3 h-3 text-[#16A34A]" />
                                      ) : (
                                        <Copy className="w-3 h-3" />
                                      )}
                                    </button>
                                  </td>
                                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#3B3750] dark:text-[#D5D2E3]">
                                    {p.postsCount}
                                  </td>
                                  <td className="px-4 py-3 whitespace-nowrap font-mono tabular-nums text-[12px] text-[#6B6880] dark:text-[#A8A4BD]">
                                    {formatShortDate(p.createdAt)}
                                  </td>
                                  <td className="px-4 py-3 whitespace-nowrap text-right">
                                    <button
                                      type="button"
                                      onClick={() => openUserModeration(p)}
                                      className="h-8 px-3 rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] text-[12px] font-medium text-[#3B3750] dark:text-[#D5D2E3] hover:bg-[#F2F2F6] dark:hover:bg-[#221E31] inline-flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <SlidersHorizontal className="w-3.5 h-3.5" />
                                      Düzenle
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* ─── ROLES & ACCESS ─── */}
                {activeTab === 'roles' && (
                  <div className="space-y-6">
                    <section className="bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#E6E6EE] dark:border-[#2A263B]">
                        <h2 className="font-display text-[15px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                          Ana yönetici
                        </h2>
                        <p className="text-[12.5px] text-[#6B6880] dark:text-[#A8A4BD] mt-0.5">
                          Firestore güvenlik kurallarında tanımlıdır; devredilemez ve kaldırılamaz.
                        </p>
                      </div>
                      <div className="px-5 py-4 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-lg bg-[#EFECFB] dark:bg-[#7C5CFF]/20 text-[#34237A] dark:text-[#B4A3FF] flex items-center justify-center shrink-0">
                            <ShieldCheck className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[14px] font-semibold text-[#161322] dark:text-[#F4F3F9] truncate">
                              {OWNER_ADMIN_EMAIL}
                            </p>
                            <p className="text-[12px] text-[#6B6880] dark:text-[#A8A4BD]">
                              Tam yetkili · Rol yönetimi ve sistem ayarları
                            </p>
                          </div>
                        </div>
                        <span className="text-[12px] font-medium text-[#16A34A] dark:text-emerald-400 whitespace-nowrap">
                          Doğrulanmış sahip
                        </span>
                      </div>
                    </section>

                    {access.isOwner ? (
                      <form
                        onSubmit={handleGrantRole}
                        className="bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl p-5 space-y-4"
                      >
                        <div className="flex items-center gap-2.5">
                          <UserPlus className="w-4 h-4 text-[#34237A] dark:text-[#B4A3FF]" />
                          <h2 className="font-display text-[15px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                            Yeni yönetici veya moderatör ekle
                          </h2>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[12px] font-medium text-[#4D4A61] dark:text-[#C5C1D6] mb-1">
                              Kullanıcı UID
                            </label>
                            <input
                              type="text"
                              required
                              value={newAdminUid}
                              onChange={(e) => setNewAdminUid(e.target.value)}
                              placeholder="Firebase Auth UID"
                              className="w-full h-10 px-3 rounded-lg bg-[#FAFAFC] dark:bg-[#0F0D16] border border-[#E0E0EA] dark:border-[#342F4A] text-[13px] font-mono focus:outline-none focus:ring-2 focus:ring-[#34237A]/25"
                            />
                          </div>
                          <div>
                            <label className="block text-[12px] font-medium text-[#4D4A61] dark:text-[#C5C1D6] mb-1">
                              Açıklama / E-posta
                            </label>
                            <input
                              type="text"
                              value={newAdminLabel}
                              onChange={(e) => setNewAdminLabel(e.target.value.slice(0, 80))}
                              placeholder="Örn. Ayşe (Topluluk moderatörü)"
                              className="w-full h-10 px-3 rounded-lg bg-[#FAFAFC] dark:bg-[#0F0D16] border border-[#E0E0EA] dark:border-[#342F4A] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#34237A]/25"
                            />
                          </div>
                          <div>
                            <label className="block text-[12px] font-medium text-[#4D4A61] dark:text-[#C5C1D6] mb-1">
                              Yetki seviyesi
                            </label>
                            <select
                              value={newAdminRole}
                              onChange={(e) => setNewAdminRole(e.target.value as AdminRoleKind)}
                              className="w-full h-10 px-3 rounded-lg bg-[#FAFAFC] dark:bg-[#0F0D16] border border-[#E0E0EA] dark:border-[#342F4A] text-[13px] focus:outline-none cursor-pointer"
                            >
                              <option value="moderator">Moderatör</option>
                              <option value="admin">Yönetici</option>
                            </select>
                          </div>
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={grantingRole || !newAdminUid.trim()}
                            className="h-10 px-4 rounded-lg bg-[#34237A] hover:bg-[#291A63] dark:bg-[#7C5CFF] dark:hover:bg-[#6A4AF0] text-white text-[13px] font-medium cursor-pointer disabled:opacity-50"
                          >
                            {grantingRole ? 'Kaydediliyor...' : 'Yetki ver'}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/30 rounded-xl px-4 py-3 text-[13px] text-amber-900 dark:text-amber-300 flex items-center gap-2.5">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>Yeni yönetici ekleme ve kaldırma işlemleri yalnızca ana yönetici tarafından yapılabilir.</span>
                      </div>
                    )}

                    <section className="bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#E6E6EE] dark:border-[#2A263B] flex items-center justify-between">
                        <h2 className="font-display text-[15px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                          Atanmış yöneticiler
                        </h2>
                        <span className="text-[12px] text-[#6B6880] dark:text-[#A8A4BD] tabular-nums">
                          {roles.length} kişi
                        </span>
                      </div>
                      {roles.length === 0 ? (
                        <div className="px-5 py-10 text-center text-[13px] text-[#6B6880] dark:text-[#A8A4BD]">
                          Henüz atanmış ek yönetici veya moderatör bulunmuyor.
                        </div>
                      ) : (
                        <div className="divide-y divide-[#EFEFF5] dark:divide-[#262236]">
                          {roles.map((r) => (
                            <div key={r.uid} className="px-5 py-3.5 flex items-center justify-between gap-4">
                              <div className="min-w-0">
                                <p className="text-[13.5px] font-medium text-[#161322] dark:text-[#F4F3F9] truncate">
                                  {r.label || r.uid}
                                </p>
                                <p className="text-[12px] text-[#6B6880] dark:text-[#A8A4BD] font-mono truncate">
                                  {r.uid} · {r.role === 'admin' ? 'Yönetici' : 'Moderatör'} · {formatShortDate(r.createdAt)}
                                </p>
                              </div>
                              {access.isOwner && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmState({
                                      title: 'Yönetici yetkisini kaldır',
                                      description: `${r.label || r.uid} kullanıcısının yönetim paneli erişimi anında sonlandırılacaktır.`,
                                      confirmLabel: 'Yetkiyi kaldır',
                                      tone: 'danger',
                                      run: async () => {
                                        await ownerRevokeAdminRole({ actor, record: r });
                                        setRoles((prev) => prev.filter((item) => item.uid !== r.uid));
                                        showToast('Yetki kaldırıldı.');
                                      },
                                    })
                                  }
                                  className="h-8 px-3 rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] text-[12px] font-medium text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 cursor-pointer whitespace-nowrap"
                                >
                                  Kaldır
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                )}

                {/* ─── SYSTEM CONFIG & ANNOUNCEMENTS ─── */}
                {activeTab === 'config' && (
                  <form onSubmit={handleSaveConfig} className="space-y-6">
                    <section className="bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl p-6 space-y-5">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h2 className="font-display text-[15px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                            Canlı duyuru bandı
                          </h2>
                          <p className="text-[12.5px] text-[#6B6880] dark:text-[#A8A4BD] mt-0.5">
                            Açık olduğunda tüm doğrulanmış üyelerin ekranının üst kısmında görünür.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={configDraft.announcementEnabled}
                          onClick={() =>
                            setConfigDraft((prev) => ({
                              ...prev,
                              announcementEnabled: !prev.announcementEnabled,
                            }))
                          }
                          className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                            configDraft.announcementEnabled
                              ? 'bg-[#34237A] dark:bg-[#7C5CFF]'
                              : 'bg-[#D6D6E0] dark:bg-[#342F4A]'
                          }`}
                        >
                          <span
                            data-keep-light="true"
                            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                              configDraft.announcementEnabled ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="md:col-span-2">
                          <label className="block text-[12px] font-medium text-[#4D4A61] dark:text-[#C5C1D6] mb-1">
                            Duyuru başlığı
                          </label>
                          <input
                            type="text"
                            value={configDraft.announcementTitle}
                            onChange={(e) =>
                              setConfigDraft((prev) => ({
                                ...prev,
                                announcementTitle: e.target.value.slice(0, 80),
                              }))
                            }
                            placeholder="Örn. Planlı güncelleme"
                            className="w-full h-10 px-3 rounded-lg bg-[#FAFAFC] dark:bg-[#0F0D16] border border-[#E0E0EA] dark:border-[#342F4A] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#34237A]/25"
                          />
                        </div>
                        <div>
                          <label className="block text-[12px] font-medium text-[#4D4A61] dark:text-[#C5C1D6] mb-1">
                            Görünüm tonu
                          </label>
                          <select
                            value={configDraft.announcementTone}
                            onChange={(e) =>
                              setConfigDraft((prev) => ({
                                ...prev,
                                announcementTone: e.target.value as AnnouncementTone,
                              }))
                            }
                            className="w-full h-10 px-3 rounded-lg bg-[#FAFAFC] dark:bg-[#0F0D16] border border-[#E0E0EA] dark:border-[#342F4A] text-[13px] focus:outline-none cursor-pointer"
                          >
                            <option value="info">Bilgilendirme</option>
                            <option value="warning">Uyarı</option>
                            <option value="maintenance">Bakım bildirimi</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[12px] font-medium text-[#4D4A61] dark:text-[#C5C1D6] mb-1">
                          Duyuru metni
                        </label>
                        <textarea
                          rows={3}
                          value={configDraft.announcementBody}
                          onChange={(e) =>
                            setConfigDraft((prev) => ({
                              ...prev,
                              announcementBody: e.target.value.slice(0, 320),
                            }))
                          }
                          placeholder="Kullanıcılara gösterilecek kısa ve net açıklama..."
                          className="w-full px-3 py-2 rounded-lg bg-[#FAFAFC] dark:bg-[#0F0D16] border border-[#E0E0EA] dark:border-[#342F4A] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#34237A]/25 resize-none"
                        />
                        <div className="mt-1 text-right text-[11px] font-mono tabular-nums text-[#8A889E]">
                          {configDraft.announcementBody.length}/320
                        </div>
                      </div>

                      {(configDraft.announcementTitle.trim() || configDraft.announcementBody.trim()) && (
                        <div className="pt-2">
                          <p className="text-[11.5px] font-medium text-[#6B6880] dark:text-[#A8A4BD] mb-2">
                            Önizleme
                          </p>
                          <div
                            className={`rounded-lg px-4 py-3 border text-[13px] ${
                              configDraft.announcementTone === 'maintenance'
                                ? 'bg-red-50 dark:bg-red-500/15 border-red-200/80 dark:border-red-500/30 text-[#991B1B] dark:text-red-200'
                                : configDraft.announcementTone === 'warning'
                                  ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-200/80 dark:border-amber-500/30 text-amber-900 dark:text-amber-200'
                                  : 'bg-[#EFECFB] dark:bg-[#7C5CFF]/15 border-[#DFD8F5] dark:border-[#7C5CFF]/30 text-[#291A63] dark:text-[#DDD4FF]'
                            }`}
                          >
                            {configDraft.announcementTitle.trim() && (
                              <p className="font-semibold">{configDraft.announcementTitle}</p>
                            )}
                            {configDraft.announcementBody.trim() && (
                              <p className="mt-0.5 opacity-90">{configDraft.announcementBody}</p>
                            )}
                          </div>
                        </div>
                      )}
                    </section>

                    <section className="bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl divide-y divide-[#EFEFF5] dark:divide-[#262236]">
                      <div className="p-6 flex items-start justify-between gap-4">
                        <div>
                          <h3 className="text-[14.5px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                            Bakım modu
                          </h3>
                          <p className="text-[12.5px] text-[#6B6880] dark:text-[#A8A4BD] mt-1">
                            Etkinleştirildiğinde standart kullanıcılar bakım ekranını görür. Yöneticiler uygulamaya ve bu panele erişmeye devam eder.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={configDraft.maintenanceMode}
                          onClick={() =>
                            setConfigDraft((prev) => ({
                              ...prev,
                              maintenanceMode: !prev.maintenanceMode,
                            }))
                          }
                          className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                            configDraft.maintenanceMode
                              ? 'bg-[#DC2626]'
                              : 'bg-[#D6D6E0] dark:bg-[#342F4A]'
                          }`}
                        >
                          <span
                            data-keep-light="true"
                            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                              configDraft.maintenanceMode ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <div className="p-6 flex items-start justify-between gap-4">
                        <div>
                          <h3 className="text-[14.5px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                            Yeni üye kaydı
                          </h3>
                          <p className="text-[12.5px] text-[#6B6880] dark:text-[#A8A4BD] mt-1">
                            Kapatıldığında yeni profil oluşturma akışı geçici olarak durdurulur.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={configDraft.registrationOpen}
                          onClick={() =>
                            setConfigDraft((prev) => ({
                              ...prev,
                              registrationOpen: !prev.registrationOpen,
                            }))
                          }
                          className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                            configDraft.registrationOpen
                              ? 'bg-[#16A34A]'
                              : 'bg-[#D6D6E0] dark:bg-[#342F4A]'
                          }`}
                        >
                          <span
                            data-keep-light="true"
                            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                              configDraft.registrationOpen ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <div className="p-6 flex items-start justify-between gap-4">
                        <div>
                          <h3 className="text-[14.5px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                            Gönderi, yorum ve hikâye paylaşımı
                          </h3>
                          <p className="text-[12.5px] text-[#6B6880] dark:text-[#A8A4BD] mt-1">
                            Kapatıldığında yöneticiler dışındaki üyeler yeni içerik paylaşamaz veya düzenleyemez.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={configDraft.postingOpen}
                          onClick={() =>
                            setConfigDraft((prev) => ({
                              ...prev,
                              postingOpen: !prev.postingOpen,
                            }))
                          }
                          className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                            configDraft.postingOpen
                              ? 'bg-[#16A34A]'
                              : 'bg-[#DC2626]'
                          }`}
                        >
                          <span
                            data-keep-light="true"
                            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                              configDraft.postingOpen ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <div className="p-6 flex items-start justify-between gap-4">
                        <div>
                          <h3 className="text-[14.5px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                            Sohbet mesajlaşması
                          </h3>
                          <p className="text-[12.5px] text-[#6B6880] dark:text-[#A8A4BD] mt-1">
                            Spam veya saldırı anında özel ve grup mesaj gönderimini tek tuşla durdurur.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={configDraft.messagingOpen}
                          onClick={() =>
                            setConfigDraft((prev) => ({
                              ...prev,
                              messagingOpen: !prev.messagingOpen,
                            }))
                          }
                          className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                            configDraft.messagingOpen
                              ? 'bg-[#16A34A]'
                              : 'bg-[#DC2626]'
                          }`}
                        >
                          <span
                            data-keep-light="true"
                            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                              configDraft.messagingOpen ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                          <h3 className="text-[14.5px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                            Yavaş mod (spam koruması)
                          </h3>
                          <p className="text-[12.5px] text-[#6B6880] dark:text-[#A8A4BD] mt-1">
                            Standart üyelerin arka arkaya gönderi, yorum ve mesaj göndermesi arasındaki minimum bekleme süresi.
                          </p>
                        </div>
                        <select
                          aria-label="Yavaş mod bekleme süresi"
                          value={configDraft.slowModeSeconds}
                          onChange={(e) =>
                            setConfigDraft((prev) => ({
                              ...prev,
                              slowModeSeconds: Number(e.target.value),
                            }))
                          }
                          className="h-10 px-3 rounded-lg bg-[#FAFAFC] dark:bg-[#0F0D16] border border-[#E0E0EA] dark:border-[#342F4A] text-[13px] font-medium focus:outline-none focus:ring-2 focus:ring-[#34237A]/25 cursor-pointer shrink-0"
                        >
                          <option value={0}>Kapalı (varsayılan limitler)</option>
                          <option value={10}>10 saniye</option>
                          <option value={30}>30 saniye</option>
                          <option value={60}>60 saniye</option>
                          <option value={120}>2 dakika</option>
                        </select>
                      </div>
                    </section>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <span className="text-[12px] text-[#6B6880] dark:text-[#A8A4BD] font-mono tabular-nums">
                        {configUpdatedMeta ? `Son kayıt: ${configUpdatedMeta}` : 'Henüz kaydedilmiş yapılandırma yok'}
                      </span>
                      <button
                        type="submit"
                        disabled={savingConfig}
                        className="h-10 px-5 rounded-lg bg-[#34237A] hover:bg-[#291A63] dark:bg-[#7C5CFF] dark:hover:bg-[#6A4AF0] text-white text-[13px] font-medium cursor-pointer disabled:opacity-60 self-end sm:self-auto"
                      >
                        {savingConfig ? 'Kaydediliyor...' : 'Ayarları kaydet'}
                      </button>
                    </div>
                  </form>
                )}

                {/* ─── AUDIT LOG ─── */}
                {activeTab === 'audit' && (
                  <div className="space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative w-full sm:w-64">
                          <Search className="w-4 h-4 text-[#8A889E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={auditSearch}
                            onChange={(e) => setAuditSearch(e.target.value)}
                            placeholder="Özet, yönetici veya ID ara..."
                            className="w-full h-10 pl-9 pr-3 rounded-lg bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#34237A]/25"
                          />
                        </div>
                        <select
                          value={auditActionFilter}
                          onChange={(e) => setAuditActionFilter(e.target.value as 'all' | AdminAuditAction)}
                          aria-label="İşlem türü"
                          className="h-10 px-3 rounded-lg bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] text-[13px] focus:outline-none cursor-pointer"
                        >
                          <option value="all">Tüm işlemler</option>
                          {(Object.keys(ACTION_LABELS) as AdminAuditAction[]).map((k) => (
                            <option key={k} value={k}>
                              {ACTION_LABELS[k]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-2 self-start lg:self-auto">
                        <button
                          type="button"
                          onClick={exportAuditCsv}
                          className="h-10 px-3 rounded-lg bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] hover:bg-[#F2F2F6] dark:hover:bg-[#221E31] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          CSV
                        </button>
                        <button
                          type="button"
                          onClick={exportAuditJson}
                          className="h-10 px-3 rounded-lg bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] hover:bg-[#F2F2F6] dark:hover:bg-[#221E31] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          JSON
                        </button>
                      </div>
                    </div>

                    <div className="bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl overflow-x-auto">
                      <table className="w-full min-w-[760px] text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#E6E6EE] dark:border-[#2A263B] text-[12px] font-medium text-[#6B6880] dark:text-[#A8A4BD]">
                            <th className="px-4 py-3">Tarih</th>
                            <th className="px-4 py-3">Yönetici</th>
                            <th className="px-4 py-3">İşlem</th>
                            <th className="px-4 py-3">Açıklama</th>
                            <th className="px-4 py-3">Hedef ID</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFEFF5] dark:divide-[#262236] text-[13px]">
                          {filteredAuditLogs.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-12 text-center text-[#6B6880] dark:text-[#A8A4BD]">
                                Eşleşen işlem kaydı bulunamadı.
                              </td>
                            </tr>
                          ) : (
                            filteredAuditLogs.map((log) => (
                              <tr key={log.id} className="hover:bg-[#FAFAFC] dark:hover:bg-[#1E1A2C] transition-colors">
                                <td className="px-4 py-3 whitespace-nowrap font-mono tabular-nums text-[12px] text-[#6B6880] dark:text-[#A8A4BD]">
                                  {formatDateTime(log.createdAt)}
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap text-[#161322] dark:text-[#F4F3F9]">
                                  {log.actorLabel}
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap font-medium text-[#34237A] dark:text-[#B4A3FF]">
                                  {ACTION_LABELS[log.action] ?? log.action}
                                </td>
                                <td className="px-4 py-3 max-w-[340px] text-[#3B3750] dark:text-[#D5D2E3] break-words">
                                  {log.summary}
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap font-mono text-[11.5px] text-[#6B6880] dark:text-[#A8A4BD]">
                                  {log.targetId.slice(0, 12)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </main>
      </div>

      {/* Post Comments Inspect Modal */}
      {inspectPost && (
        <div
          className="fixed inset-0 z-[78] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectPost(null);
          }}
        >
          <div className="w-full max-w-lg max-h-[85vh] bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-[#E6E6EE] dark:border-[#2A263B] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-[15px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                  Gönderi ve yorumlar
                </h2>
                <p className="text-[12px] text-[#6B6880] dark:text-[#A8A4BD] truncate">
                  @{inspectPost.authorUsername} · {inspectPost.category}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectPost(null)}
                aria-label="Kapat"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B6880] hover:bg-[#F2F2F6] dark:hover:bg-[#221E31] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <div className="bg-[#FAFAFC] dark:bg-[#12101B] border border-[#EFEFF5] dark:border-[#262236] rounded-lg p-3.5 text-[13.5px] text-[#161322] dark:text-[#F4F3F9] whitespace-pre-wrap break-words">
                {inspectPost.content}
              </div>

              <div className="space-y-2">
                <h3 className="text-[12.5px] font-semibold text-[#6B6880] dark:text-[#A8A4BD]">
                  Yorumlar ({postComments.length})
                </h3>
                {commentsLoading ? (
                  <p className="text-[13px] text-[#6B6880] dark:text-[#A8A4BD] py-6 text-center">
                    Yükleniyor...
                  </p>
                ) : postComments.length === 0 ? (
                  <p className="text-[13px] text-[#6B6880] dark:text-[#A8A4BD] py-6 text-center">
                    Bu gönderide yorum bulunmuyor.
                  </p>
                ) : (
                  <div className="divide-y divide-[#EFEFF5] dark:divide-[#262236] border border-[#EFEFF5] dark:border-[#262236] rounded-lg overflow-hidden">
                    {postComments.map((c) => (
                      <div key={c.id} className="px-3.5 py-3 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[12px] text-[#6B6880] dark:text-[#A8A4BD]">
                            <span className="font-medium text-[#161322] dark:text-[#F4F3F9]">
                              {c.authorName}
                            </span>{' '}
                            @{c.authorUsername} · {formatShortDate(c.createdAt)}
                          </p>
                          <p className="text-[13px] text-[#3B3750] dark:text-[#D5D2E3] mt-0.5 break-words">
                            {c.text}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label="Yorumu sil"
                          onClick={() =>
                            setConfirmState({
                              title: 'Yorumu sil',
                              description: `@${c.authorUsername} kullanıcısının yorumu kalıcı olarak silinecek.`,
                              confirmLabel: 'Yorumu sil',
                              tone: 'danger',
                              run: async () => {
                                await adminDeleteComment({
                                  actor,
                                  postId: inspectPost.id,
                                  comment: c,
                                });
                                setPostComments((prev) => prev.filter((item) => item.id !== c.id));
                                showToast('Yorum silindi.');
                              },
                            })
                          }
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#7A778F] hover:text-[#DC2626] dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* User Moderation Modal */}
      {editUser && (
        <div
          className="fixed inset-0 z-[78] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingUserEdit) setEditUser(null);
          }}
        >
          <div className="w-full max-w-md bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar src={editUser.photoURL} name={editUser.displayName} size="md" />
                <div className="min-w-0">
                  <h2 className="font-display text-[16px] font-semibold text-[#161322] dark:text-[#F4F3F9] truncate">
                    {editUser.displayName}
                  </h2>
                  <p className="text-[12px] text-[#6B6880] dark:text-[#A8A4BD] truncate">
                    @{editUser.username}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={savingUserEdit}
                onClick={() => setEditUser(null)}
                aria-label="Kapat"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B6880] hover:bg-[#F2F2F6] dark:hover:bg-[#221E31] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[12px] font-medium text-[#4D4A61] dark:text-[#C5C1D6] mb-1">
                  Görünen ad
                </label>
                <input
                  type="text"
                  value={editUserName}
                  onChange={(e) => setEditUserName(e.target.value.slice(0, 60))}
                  className="w-full h-10 px-3 rounded-lg bg-[#FAFAFC] dark:bg-[#0F0D16] border border-[#E0E0EA] dark:border-[#342F4A] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#34237A]/25"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#4D4A61] dark:text-[#C5C1D6] mb-1">
                  Biyografi
                </label>
                <textarea
                  rows={2}
                  value={editUserBio}
                  onChange={(e) => setEditUserBio(e.target.value.slice(0, 80))}
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFC] dark:bg-[#0F0D16] border border-[#E0E0EA] dark:border-[#342F4A] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#34237A]/25 resize-none"
                />
              </div>
              <label className="flex items-center gap-2.5 text-[13px] text-[#3B3750] dark:text-[#D5D2E3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editClearPhoto}
                  onChange={(e) => setEditClearPhoto(e.target.checked)}
                  className="rounded border-[#D0D0D8] accent-[#DC2626]"
                />
                <span>Profil fotoğrafını sıfırla</span>
              </label>
              <label className="flex items-center gap-2.5 text-[13px] text-[#3B3750] dark:text-[#D5D2E3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editClearBanner}
                  onChange={(e) => setEditClearBanner(e.target.checked)}
                  className="rounded border-[#D0D0D8] accent-[#DC2626]"
                />
                <span>Profil arka planını sıfırla</span>
              </label>
              {(() => {
                const editPriv = privateUsers.get(editUser.uid);
                const isProtectedMuteTarget =
                  editUser.uid === user.uid ||
                  editPriv?.email.toLowerCase() === OWNER_ADMIN_EMAIL;
                return (
                  <label
                    className={`flex items-start gap-2.5 pt-2 border-t border-[#EFEFF5] dark:border-[#262236] text-[13px] ${
                      isProtectedMuteTarget
                        ? 'opacity-60 cursor-not-allowed text-[#6B6880] dark:text-[#A8A4BD]'
                        : 'text-[#991B1B] dark:text-red-300 cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={isProtectedMuteTarget}
                      checked={isProtectedMuteTarget ? false : editUserMuted}
                      onChange={(e) => setEditUserMuted(e.target.checked)}
                      className="mt-0.5 rounded border-[#D0D0D8] accent-[#DC2626]"
                    />
                    <span>
                      <span className="font-medium block">Hesabı sustur (salt okunur)</span>
                      <span className="text-[11.5px] text-[#6B6880] dark:text-[#A8A4BD]">
                        {isProtectedMuteTarget
                          ? 'Kendi hesabınız veya ana yönetici hesabı susturulamaz.'
                          : 'İşaretlenirse üye içerik okuyabilir ancak gönderi, yorum, hikâye ve mesaj gönderemez.'}
                      </span>
                    </span>
                  </label>
                );
              })()}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingUserEdit}
                onClick={() => setEditUser(null)}
                className="h-10 px-4 rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] text-[13px] font-medium text-[#4D4A61] dark:text-[#C5C1D6] hover:bg-[#F5F5F9] dark:hover:bg-[#221E31] cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={savingUserEdit || editUserName.trim().length < 2}
                onClick={() => void handleSaveUserModeration()}
                className="h-10 px-4 rounded-lg bg-[#34237A] hover:bg-[#291A63] dark:bg-[#7C5CFF] dark:hover:bg-[#6A4AF0] text-white text-[13px] font-medium cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <UserCheck className="w-4 h-4" />
                {savingUserEdit ? 'Kaydediliyor...' : 'Kaydet'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      <AdminConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel ?? 'Onayla'}
        tone={confirmState?.tone ?? 'danger'}
        busy={confirmBusy}
        noteLabel={confirmState?.noteLabel}
        notePlaceholder={confirmState?.notePlaceholder}
        onConfirm={runConfirm}
        onCancel={() => {
          if (!confirmBusy) setConfirmState(null);
        }}
      />

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-[90] px-4 py-2.5 rounded-lg text-[13px] font-medium shadow-lg border ${
            toast.tone === 'err'
              ? 'bg-[#DC2626] border-[#B91C1C] text-white'
              : 'bg-[#161322] dark:bg-[#2A253C] border-[#2A263B] dark:border-[#3F3A56] text-white dark:text-[#F4F3F9]'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
