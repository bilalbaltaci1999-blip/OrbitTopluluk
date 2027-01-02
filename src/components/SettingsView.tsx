import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowLeft,
  Ban,
  Bell,
  Check,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Filter,
  Heart,
  History,
  ImagePlus,
  Info,
  Leaf,
  Loader2,
  LogOut,
  Mail,
  MessageSquareWarning,
  Moon,
  Plus,
  QrCode,
  RotateCcw,
  Scale,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Sun,
  Trash2,
  UserCog,
  UserPlus,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import type { PostItem, PublicProfile } from '../types';
import {
  APP_VERSION,
  SETTINGS_UPDATED_EVENT,
  SUPPORT_EMAIL,
  clearNotInterestedPosts,
  clearSafeLocalCaches,
  getAppearanceLabel,
  getMessageRequestLabel,
  getNotificationsSummary,
  loadAppSettings,
  removeNotInterestedPost,
  saveAppSettings,
  triggerHaptic,
  type AppSettings,
  type AppearanceMode,
  type MessageRequestPolicy,
  type NotificationSettings,
} from '../lib/appSettings';
import { mapFirestoreError } from '../lib/firestoreErrors';
import { loadBlockedMemberIds, setMemberBlocked } from '../lib/memberPrefs';
import { updateUserProfile } from '../services/socialService';
import { Avatar } from './Avatar';

type SettingsPage =
  | 'root'
  | 'not-interested'
  | 'blocked'
  | 'message-requests'
  | 'privacy-policy'
  | 'notifications'
  | 'appearance'
  | 'muted-words'
  | 'report-bug'
  | 'rate-app'
  | 'changelog'
  | 'guidelines'
  | 'terms'
  | 'account-info';

interface SettingsViewProps {
  profile: PublicProfile;
  userEmail: string | null;
  members: PublicProfile[];
  posts: PostItem[];
  publicPosts: PostItem[];
  followingCount?: number;
  followerCount?: number;
  activeStoriesCount?: number;
  onClose: () => void;
  onProfileUpdated: (next: PublicProfile) => void;
  onOpenEditProfile: () => void;
  onOpenEditBanner?: () => void;
  onOpenQr?: () => void;
  onOpenConnections?: () => void;
  onOpenFindPeople?: () => void;
  onOpenStoryComposer?: () => void;
  onOpenProfileViews: () => void;
  onSignOut: () => void;
  isAdmin?: boolean;
  onOpenAdminPanel?: () => void;
}

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}

function ToggleSwitch({ checked, onChange, label, disabled = false }: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[30px] w-[52px] shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
        checked ? 'bg-[#E56B2E]' : 'bg-[#D6D6E0] dark:bg-[#3A354E]'
      }`}
    >
      <span
        data-keep-light="true"
        className={`inline-block h-[24px] w-[24px] rounded-full bg-white transition-transform shadow-sm ${
          checked ? 'translate-x-[25px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

interface SettingsRowProps {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  value?: string;
  trailing?: ReactNode;
  danger?: boolean;
  onClick?: () => void;
}

function SettingsRow({
  icon,
  title,
  subtitle,
  value,
  trailing,
  danger = false,
  onClick,
}: SettingsRowProps) {
  const inner = (
    <>
      <span
        className={`w-6 h-6 flex items-center justify-center shrink-0 ${
          danger ? 'text-red-600 dark:text-red-400' : 'text-[#232032] dark:text-[#EAE8F4]'
        }`}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1 text-left">
        <p
          className={`text-[15px] font-medium leading-snug ${
            danger ? 'text-red-600 dark:text-red-400' : 'text-[#161322] dark:text-[#F4F3F9]'
          }`}
        >
          {title}
        </p>
        {subtitle && (
          <p className="text-[12.5px] text-[#7A778F] dark:text-[#A4A0B9] leading-snug mt-0.5">
            {subtitle}
          </p>
        )}
      </div>
      {value && (
        <span className="text-[13.5px] font-medium text-[#7A778F] dark:text-[#A4A0B9] shrink-0">
          {value}
        </span>
      )}
      {trailing !== undefined
        ? trailing
        : onClick && (
            <ChevronRight className="w-[18px] h-[18px] text-[#9A97AD] dark:text-[#7E7A94] shrink-0" />
          )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full min-h-[54px] px-4 py-3 flex items-center gap-3.5 hover:bg-[#FAFAFC] dark:hover:bg-[#221E31] active:bg-[#F1F1F5] dark:active:bg-[#29243B] transition-colors cursor-pointer"
      >
        {inner}
      </button>
    );
  }

  return <div className="w-full min-h-[54px] px-4 py-3 flex items-center gap-3.5">{inner}</div>;
}

const REPORT_CATEGORIES = [
  'Uygulama hatası',
  'Profil / Hesap',
  'Akış / Gönderiler',
  'Sohbet / Mesajlar',
  'Gizlilik / Güvenlik',
  'Diğer',
];

const CHANGELOG_ITEMS = [
  {
    version: '1.4.0',
    date: 'Ocak 2027',
    notes: [
      'Gelişmiş Ayarlar ekranı eklendi: gizlilik, görünüm, bildirimler, hafif mod ve kelime filtreleme.',
      'Karanlık, açık ve sistem tema desteği tüm ana görünümlere bağlandı.',
      'İlgilenmediğin gönderileri yönetme ve engellenen hesapları görüntüleme eklendi.',
      'Profil görüntüleme geçmişi gizlilik anahtarı doğrudan Ayarlar üzerinden senkronize edildi.',
    ],
  },
  {
    version: '1.3.0',
    date: 'Aralık 2026',
    notes: [
      'Profil bağlantıları (web sitesi ve sosyal medya) eklendi.',
      'Hikâye paylaşımı, öne çıkanlar ve 24 saatlik durum notları iyileştirildi.',
      'Profil düzenleme ve galeri tabanlı avatar / arka plan yükleme akışı yenilendi.',
    ],
  },
  {
    version: '1.2.0',
    date: 'Kasım 2026',
    notes: [
      'Tam ekran dikey akış deneyimi, kategori filtreleri ve çift dokunarak beğenme eklendi.',
      'Topluluk üyeleri arasında grup sohbeti ve takip bağlantıları geliştirildi.',
      'QR kod ile profil paylaşma ve tarama desteği eklendi.',
    ],
  },
];

export function SettingsView({
  profile,
  userEmail,
  members,
  posts,
  publicPosts,
  followingCount = 0,
  followerCount = 0,
  activeStoriesCount = 0,
  onClose,
  onProfileUpdated,
  onOpenEditProfile,
  onOpenEditBanner,
  onOpenQr,
  onOpenConnections,
  onOpenFindPeople,
  onOpenStoryComposer,
  onOpenProfileViews,
  onSignOut,
  isAdmin = false,
  onOpenAdminPanel,
}: SettingsViewProps) {
  const [page, setPage] = useState<SettingsPage>('root');
  const [settings, setSettings] = useState<AppSettings>(() => loadAppSettings(profile.uid));
  const [blockedIds, setBlockedIds] = useState<Set<string>>(() =>
    loadBlockedMemberIds(profile.uid),
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [profileViewsBusy, setProfileViewsBusy] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [confirmUnblockAll, setConfirmUnblockAll] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Muted words form
  const [mutedWordDraft, setMutedWordDraft] = useState('');

  // Bug report form
  const [reportCategory, setReportCategory] = useState(REPORT_CATEGORIES[0]);
  const [reportMessage, setReportMessage] = useState('');

  // Rating form
  const [ratingStars, setRatingStars] = useState<number>(() => settings.rating?.stars ?? 0);
  const [ratingNote, setRatingNote] = useState<string>(() => settings.rating?.note ?? '');

  useEffect(() => {
    const next = loadAppSettings(profile.uid);
    setSettings(next);
    setBlockedIds(loadBlockedMemberIds(profile.uid));
    setRatingStars(next.rating?.stars ?? 0);
    setRatingNote(next.rating?.note ?? '');
  }, [profile.uid]);

  useEffect(() => {
    const onExternalUpdate = (e: Event) => {
      const detail = (e as CustomEvent<{ uid?: string; settings?: AppSettings }>).detail;
      if (detail?.uid === profile.uid && detail.settings) {
        setSettings(detail.settings);
      }
    };
    window.addEventListener(SETTINGS_UPDATED_EVENT, onExternalUpdate);
    return () => window.removeEventListener(SETTINGS_UPDATED_EVENT, onExternalUpdate);
  }, [profile.uid]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (page !== 'root') {
        setPage('root');
        return;
      }
      if (searchOpen) {
        setSearchOpen(false);
        setSearchQuery('');
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [page, searchOpen, onClose]);

  const showToast = (message: string) => setToast(message);

  const updateSettings = (patch: Partial<AppSettings>, feedback?: string) => {
    const next = saveAppSettings(profile.uid, patch);
    setSettings(next);
    triggerHaptic(next.haptics, 10);
    if (feedback) showToast(feedback);
    return next;
  };

  const updateNotification = (key: keyof NotificationSettings, value: boolean) => {
    const next = saveAppSettings(profile.uid, {
      notifications: { ...settings.notifications, [key]: value },
    });
    setSettings(next);
    triggerHaptic(next.haptics, 10);
  };

  const handleToggleProfileViews = async (nextEnabled: boolean) => {
    if (profileViewsBusy) return;
    setProfileViewsBusy(true);
    try {
      await updateUserProfile({
        uid: profile.uid,
        profileViewsEnabled: nextEnabled,
      });
      onProfileUpdated({
        ...profile,
        profileViewsEnabled: nextEnabled,
      });
      triggerHaptic(settings.haptics, 12);
      showToast(
        nextEnabled
          ? 'Profil görüntülemeleri açıldı.'
          : 'Profil görüntülemeleri kapatıldı.',
      );
    } catch (err) {
      showToast(mapFirestoreError(err, 'Ayar güncellenemedi. Lütfen tekrar deneyin.'));
    } finally {
      setProfileViewsBusy(false);
    }
  };

  const handleUnblockMember = (targetUid: string, displayName: string) => {
    setMemberBlocked(profile.uid, targetUid, false);
    setBlockedIds(loadBlockedMemberIds(profile.uid));
    triggerHaptic(settings.haptics, 10);
    showToast(`${displayName} engeli kaldırıldı.`);
  };

  const handleUnblockAll = () => {
    for (const targetUid of Array.from(blockedIds)) {
      setMemberBlocked(profile.uid, targetUid, false);
    }
    setBlockedIds(loadBlockedMemberIds(profile.uid));
    setConfirmUnblockAll(false);
    triggerHaptic(settings.haptics, 12);
    showToast('Tüm hesap engelleri kaldırıldı.');
  };

  const handleSetAllNotifications = (enabled: boolean) => {
    updateSettings(
      {
        notifications: {
          likes: enabled,
          comments: enabled,
          follows: enabled,
          messages: enabled,
          stories: enabled,
          sound: enabled,
        },
      },
      enabled ? 'Tüm bildirimler açıldı.' : 'Tüm bildirimler kapatıldı.',
    );
  };

  const addMutedWordValue = (rawWord: string) => {
    const cleaned = rawWord.trim();
    if (!cleaned) return;
    const exists = settings.mutedWords.some(
      (w) => w.toLocaleLowerCase('tr-TR') === cleaned.toLocaleLowerCase('tr-TR'),
    );
    if (exists) {
      setMutedWordDraft('');
      showToast('Bu kelime zaten listede.');
      return;
    }
    if (settings.mutedWords.length >= 50) {
      showToast('En fazla 50 kelime ekleyebilirsiniz.');
      return;
    }
    updateSettings(
      { mutedWords: [cleaned, ...settings.mutedWords] },
      'Kelime filtreye eklendi.',
    );
    setMutedWordDraft('');
  };

  const handleAddMutedWord = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    addMutedWordValue(mutedWordDraft);
  };

  const handleRemoveMutedWord = (word: string) => {
    updateSettings({
      mutedWords: settings.mutedWords.filter((w) => w !== word),
    });
  };

  const handleDeleteReport = (reportId: string) => {
    updateSettings(
      {
        recentReports: settings.recentReports.filter((r) => r.id !== reportId),
      },
      'Bildirim kaydı silindi.',
    );
  };

  const handleClearReports = () => {
    updateSettings({ recentReports: [] }, 'Kayıtlı bildirimler temizlendi.');
  };

  const handleExportData = () => {
    try {
      const payload = {
        app: 'Orbit Sohbet',
        version: APP_VERSION,
        exportedAt: new Date().toISOString(),
        account: {
          uid: profile.uid,
          email: userEmail,
          displayName: profile.displayName,
          username: profile.username,
          bio: profile.bio ?? '',
          profileViewsEnabled: profile.profileViewsEnabled !== false,
          website: profile.website ?? '',
          instagram: profile.instagram ?? '',
          tiktok: profile.tiktok ?? '',
          youtube: profile.youtube ?? '',
          x: profile.x ?? '',
        },
        settings: {
          appearance: settings.appearance,
          liteMode: settings.liteMode,
          haptics: settings.haptics,
          showOnline: settings.showOnline,
          messageRequests: settings.messageRequests,
          mutedWords: settings.mutedWords,
          notInterestedCount: settings.notInterestedPostIds.length,
          notifications: settings.notifications,
        },
        blockedMemberCount: blockedIds.size,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `orbit-sohbet-verilerim-${profile.username}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      triggerHaptic(settings.haptics, 12);
      showToast('Veriler JSON olarak indirildi.');
    } catch {
      showToast('Dışa aktarma başarısız oldu.');
    }
  };

  const handleClearCache = () => {
    const removed = clearSafeLocalCaches(profile.uid);
    setConfirmClearCache(false);
    triggerHaptic(settings.haptics, 12);
    showToast(
      removed > 0
        ? `${removed} geçici kayıt temizlendi.`
        : 'Temizlenecek geçici veri bulunamadı.',
    );
  };

  const buildReportSummary = (category: string, message: string) =>
    [
      `Orbit Sohbet Sorun Bildirimi (v${APP_VERSION})`,
      `Kullanıcı: @${profile.username}`,
      `Kategori: ${category}`,
      `Tarih: ${new Date().toLocaleString('tr-TR')}`,
      `Açıklama: ${message.trim()}`,
    ].join('\n');

  const handleSaveReport = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = reportMessage.trim();
    if (cleaned.length < 10) {
      showToast('Lütfen sorunu en az 10 karakter ile açıklayın.');
      return;
    }
    const entry = {
      id: `rep_${Date.now()}`,
      category: reportCategory,
      message: cleaned.slice(0, 800),
      createdAt: new Date().toISOString(),
    };
    updateSettings(
      { recentReports: [entry, ...settings.recentReports].slice(0, 10) },
      'Bildirim özetin kaydedildi. E-posta ile de gönderebilirsin.',
    );
    setReportMessage('');
  };

  const handleCopyText = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      triggerHaptic(settings.haptics, 10);
      showToast(msg);
    } catch {
      showToast('Panoya kopyalanamadı.');
    }
  };

  const handleSaveRating = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (ratingStars < 1 || ratingStars > 5) {
      showToast('Lütfen 1 ile 5 arasında bir puan seçin.');
      return;
    }
    updateSettings(
      {
        rating: {
          stars: ratingStars,
          note: ratingNote.trim().slice(0, 400),
          updatedAt: new Date().toISOString(),
        },
      },
      'Değerlendirmen için teşekkürler!',
    );
  };

  const allPostsMap = useMemo(() => {
    const map = new Map<string, PostItem>();
    for (const p of posts) map.set(p.id, p);
    for (const p of publicPosts) map.set(p.id, p);
    return map;
  }, [posts, publicPosts]);

  const blockedEntries = useMemo(() => {
    const memberMap = new Map(members.map((m) => [m.uid, m]));
    return Array.from(blockedIds).map((uid) => ({
      uid,
      member: memberMap.get(uid) ?? null,
    }));
  }, [members, blockedIds]);

  const normalizedSearch = searchQuery.trim().toLocaleLowerCase('tr-TR');
  const matches = (keywords: string) => {
    if (!normalizedSearch) return true;
    return keywords.toLocaleLowerCase('tr-TR').includes(normalizedSearch);
  };

  const pageTitle: Record<SettingsPage, string> = {
    root: 'Ayarlar',
    'not-interested': 'İlgilenmediklerin',
    blocked: 'Engellenen hesaplar',
    'message-requests': 'Mesaj istekleri',
    'privacy-policy': 'Gizlilik politikası',
    notifications: 'Bildirimler',
    appearance: 'Görünüm',
    'muted-words': 'Görmek istemediğin kelimeler',
    'report-bug': 'Sorun bildir',
    'rate-app': "Orbit Sohbet'i değerlendir",
    changelog: 'Sürüm notları',
    guidelines: 'Topluluk kuralları',
    terms: 'Kullanım koşulları',
    'account-info': 'Hesap bilgileri',
  };

  const privacyRowsVisible =
    matches('ilgilenmediklerin gizlenen gönderiler') ||
    matches('engellenen hesaplar engel') ||
    matches('mesaj istekleri sohbet') ||
    matches('profil görüntülemeleri ziyaretçi gizlilik') ||
    matches('çevrimiçi görün aktif durum') ||
    matches('gizlilik politikası');

  const appearanceRowsVisible =
    matches('bildirimler ses') ||
    matches('görünüm tema karanlık açık sistem') ||
    matches('hafif mod animasyon performans') ||
    matches('görmek istemediğin kelimeler filtre sessize') ||
    matches('titreşim haptik');

  const profileRowsVisible =
    matches('profili düzenle isim biyografi fotoğraf') ||
    (Boolean(onOpenEditBanner) && matches('arka planı değiştir kapak banner tema')) ||
    (Boolean(onOpenQr) && matches('qr kodum kod tara'));

  const socialRowsVisible =
    (Boolean(onOpenConnections) && matches('bağlantılar takip takipçi arkadaşlar')) ||
    (Boolean(onOpenFindPeople) && matches('kişileri bulun keşfet üye')) ||
    (Boolean(onOpenStoryComposer) && matches('hikâyeye ekle hikaye paylaş')) ||
    matches('profil bağlantısını kopyala link paylaş');

  const dataRowsVisible =
    matches('profil ziyaretçi geçmişi') ||
    matches('verilerimi dışa aktar json indir') ||
    matches('önbelleği temizle taslak');

  const supportRowsVisible =
    matches('sorun bildir hata destek') ||
    matches('değerlendir puan geri bildirim') ||
    matches('sürüm notları güncelleme') ||
    matches('topluluk kuralları ilkeler güvenlik yaptırım') ||
    matches('kullanım koşulları sözleşme şartlar') ||
    matches('hesap bilgileri e-posta kimlik uid');

  const joinedLabel = profile.createdAt?.toDate
    ? profile.createdAt.toDate().toLocaleDateString('tr-TR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : 'Yeni üye';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={pageTitle[page]}
      className="fixed inset-0 z-50 bg-[#F4F4F7] dark:bg-[#0F0D16] text-[#161322] dark:text-[#F4F3F9] flex flex-col"
    >
      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-[#161322] dark:bg-white text-white dark:text-[#161322] text-xs font-semibold shadow-xl whitespace-nowrap"
        >
          {toast}
        </div>
      )}

      {/* Top Sticky Header */}
      <header className="sticky top-0 z-20 h-14 px-3 sm:px-5 bg-[#F4F4F7]/95 dark:bg-[#0F0D16]/95 backdrop-blur-md border-b border-[#E7E7EF] dark:border-[#232033] flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => {
            setConfirmClearCache(false);
            setConfirmSignOut(false);
            if (page === 'root') onClose();
            else setPage('root');
          }}
          aria-label="Geri"
          className="w-10 h-10 -ml-1 rounded-full flex items-center justify-center text-[#161322] dark:text-[#F4F3F9] hover:bg-[#E7E7EF] dark:hover:bg-[#221E31] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-[21px] h-[21px]" />
        </button>

        <h1 className="font-display text-[17px] font-bold tracking-tight truncate px-2">
          {pageTitle[page]}
        </h1>

        {page === 'root' ? (
          <button
            type="button"
            onClick={() => {
              setSearchOpen((prev) => {
                if (prev) setSearchQuery('');
                return !prev;
              });
            }}
            aria-label="Ayarlarda ara"
            className="w-10 h-10 -mr-1 rounded-full flex items-center justify-center text-[#161322] dark:text-[#F4F3F9] hover:bg-[#E7E7EF] dark:hover:bg-[#221E31] transition-colors cursor-pointer"
          >
            {searchOpen ? <X className="w-[20px] h-[20px]" /> : <Search className="w-[20px] h-[20px]" />}
          </button>
        ) : (
          <div className="w-10 h-10" aria-hidden="true" />
        )}
      </header>

      {/* Search bar (root only) */}
      {page === 'root' && searchOpen && (
        <div className="px-4 pt-3 pb-1 max-w-[560px] w-full mx-auto shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-[#8A889E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ayar ara..."
              autoFocus
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-white dark:bg-[#181523] border border-[#E4E4EE] dark:border-[#2A263B] text-sm text-[#161322] dark:text-[#F4F3F9] placeholder:text-[#8A889E] outline-none focus:border-[#E56B2E]"
            />
          </div>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <div className="max-w-[560px] w-full mx-auto space-y-5">
          {page === 'root' && (
            <>
              {/* Group 1: Privacy & Interactions */}
              {privacyRowsVisible && (
                <section>
                  <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden shadow-[0_1px_2px_rgba(16,13,22,0.03)]">
                    {matches('ilgilenmediklerin gizlenen gönderiler') && (
                      <SettingsRow
                        icon={<EyeOff className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="İlgilenmediklerin"
                        value={
                          settings.notInterestedPostIds.length > 0
                            ? String(settings.notInterestedPostIds.length)
                            : undefined
                        }
                        onClick={() => setPage('not-interested')}
                      />
                    )}

                    {matches('engellenen hesaplar engel') && (
                      <SettingsRow
                        icon={<Ban className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Engellenen hesaplar"
                        value={blockedIds.size > 0 ? String(blockedIds.size) : undefined}
                        onClick={() => setPage('blocked')}
                      />
                    )}

                    {matches('mesaj istekleri sohbet') && (
                      <SettingsRow
                        icon={<Send className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Mesaj istekleri"
                        value={getMessageRequestLabel(settings.messageRequests)}
                        onClick={() => setPage('message-requests')}
                      />
                    )}

                    {matches('profil görüntülemeleri ziyaretçi gizlilik') && (
                      <SettingsRow
                        icon={<Eye className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Profil görüntülemeleri"
                        subtitle="Ziyaretçileri gör ve profil ziyaretlerin kaydedilsin"
                        trailing={
                          <div className="flex items-center gap-2">
                            {profileViewsBusy && (
                              <Loader2 className="w-4 h-4 animate-spin text-[#8A889E]" />
                            )}
                            <ToggleSwitch
                              checked={profile.profileViewsEnabled !== false}
                              onChange={(val) => void handleToggleProfileViews(val)}
                              disabled={profileViewsBusy}
                              label="Profil görüntülemeleri"
                            />
                          </div>
                        }
                      />
                    )}

                    {matches('çevrimiçi görün aktif durum') && (
                      <SettingsRow
                        icon={<UserRound className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Çevrimiçi görün"
                        trailing={
                          <ToggleSwitch
                            checked={settings.showOnline}
                            onChange={(val) => updateSettings({ showOnline: val })}
                            label="Çevrimiçi görün"
                          />
                        }
                      />
                    )}

                    {matches('gizlilik politikası') && (
                      <SettingsRow
                        icon={<FileText className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Gizlilik politikası"
                        onClick={() => setPage('privacy-policy')}
                      />
                    )}
                  </div>
                </section>
              )}

              {/* Group 2: İçerik ve görünüm */}
              {appearanceRowsVisible && (
                <section>
                  <h2 className="px-1.5 pb-2 text-[13.5px] font-semibold text-[#5E5B72] dark:text-[#A4A0B9]">
                    İçerik ve görünüm
                  </h2>
                  <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden shadow-[0_1px_2px_rgba(16,13,22,0.03)]">
                    {matches('bildirimler ses') && (
                      <SettingsRow
                        icon={<Bell className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Bildirimler"
                        value={getNotificationsSummary(settings.notifications)}
                        onClick={() => setPage('notifications')}
                      />
                    )}

                    {matches('görünüm tema karanlık açık sistem') && (
                      <SettingsRow
                        icon={<Moon className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Görünüm"
                        value={getAppearanceLabel(settings.appearance)}
                        onClick={() => setPage('appearance')}
                      />
                    )}

                    {matches('hafif mod animasyon performans') && (
                      <SettingsRow
                        icon={<Leaf className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Hafif mod"
                        subtitle="Hareketler durur, telefon kasmaz"
                        value={settings.liteMode ? 'Açık' : 'Kapalı'}
                        trailing={
                          <ToggleSwitch
                            checked={settings.liteMode}
                            onChange={(val) =>
                              updateSettings(
                                { liteMode: val },
                                val ? 'Hafif mod açıldı.' : 'Hafif mod kapatıldı.',
                              )
                            }
                            label="Hafif mod"
                          />
                        }
                      />
                    )}

                    {matches('görmek istemediğin kelimeler filtre sessize') && (
                      <SettingsRow
                        icon={<Filter className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Görmek istemediğin kelimeler"
                        value={
                          settings.mutedWords.length > 0
                            ? `${settings.mutedWords.length} kelime`
                            : undefined
                        }
                        onClick={() => setPage('muted-words')}
                      />
                    )}

                    {matches('titreşim haptik') && (
                      <SettingsRow
                        icon={<Smartphone className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Titreşim"
                        value={settings.haptics ? 'Açık' : 'Kapalı'}
                        trailing={
                          <ToggleSwitch
                            checked={settings.haptics}
                            onChange={(val) => {
                              updateSettings({ haptics: val });
                              if (val) triggerHaptic(true, 15);
                            }}
                            label="Titreşim"
                          />
                        }
                      />
                    )}
                  </div>
                </section>
              )}

              {/* Group 3: Profil */}
              {profileRowsVisible && (
                <section>
                  <h2 className="px-1.5 pb-2 text-[13.5px] font-semibold text-[#5E5B72] dark:text-[#A4A0B9]">
                    Profil
                  </h2>
                  <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden shadow-[0_1px_2px_rgba(16,13,22,0.03)]">
                    {matches('profili düzenle isim biyografi fotoğraf') && (
                      <SettingsRow
                        icon={<UserCog className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Profili düzenle"
                        onClick={() => {
                          onClose();
                          onOpenEditProfile();
                        }}
                      />
                    )}

                    {onOpenEditBanner && matches('arka planı değiştir kapak banner tema') && (
                      <SettingsRow
                        icon={<ImagePlus className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Arka planı değiştir"
                        onClick={() => {
                          onClose();
                          onOpenEditBanner();
                        }}
                      />
                    )}

                    {onOpenQr && matches('qr kodum kod tara') && (
                      <SettingsRow
                        icon={<QrCode className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="QR kodum"
                        onClick={() => {
                          onClose();
                          onOpenQr();
                        }}
                      />
                    )}
                  </div>
                </section>
              )}

              {/* Group 4: Bağlantılar ve paylaşım */}
              {socialRowsVisible && (
                <section>
                  <h2 className="px-1.5 pb-2 text-[13.5px] font-semibold text-[#5E5B72] dark:text-[#A4A0B9]">
                    Bağlantılar ve paylaşım
                  </h2>
                  <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden shadow-[0_1px_2px_rgba(16,13,22,0.03)]">
                    {onOpenConnections && matches('bağlantılar takip takipçi arkadaşlar') && (
                      <SettingsRow
                        icon={<Users className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Bağlantılar"
                        value={`${followingCount} takip · ${followerCount} takipçi`}
                        onClick={() => {
                          onClose();
                          onOpenConnections();
                        }}
                      />
                    )}

                    {onOpenFindPeople && matches('kişileri bulun keşfet üye') && (
                      <SettingsRow
                        icon={<UserPlus className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Kişileri bulun"
                        onClick={() => {
                          onClose();
                          onOpenFindPeople();
                        }}
                      />
                    )}

                    {onOpenStoryComposer && matches('hikâyeye ekle hikaye paylaş') && (
                      <SettingsRow
                        icon={<Plus className="w-[19px] h-[19px]" strokeWidth={2.1} />}
                        title="Hikâyeye ekle"
                        value={
                          activeStoriesCount > 0 ? `${activeStoriesCount} aktif` : undefined
                        }
                        onClick={() => {
                          onClose();
                          onOpenStoryComposer();
                        }}
                      />
                    )}

                    {matches('profil bağlantısını kopyala link paylaş') && (
                      <SettingsRow
                        icon={<Copy className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Profil bağlantısını kopyala"
                        value={`@${profile.username}`}
                        onClick={() => {
                          const origin =
                            typeof window !== 'undefined' ? window.location.origin : '';
                          void handleCopyText(
                            `${origin}/@${profile.username}`,
                            'Profil bağlantısı kopyalandı.',
                          );
                        }}
                      />
                    )}
                  </div>
                </section>
              )}

              {/* Group 5: Veri ve hesap */}
              {dataRowsVisible && (
                <section>
                  <h2 className="px-1.5 pb-2 text-[13.5px] font-semibold text-[#5E5B72] dark:text-[#A4A0B9]">
                    Veri ve hesap
                  </h2>
                  <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden shadow-[0_1px_2px_rgba(16,13,22,0.03)]">
                    {matches('profil ziyaretçi geçmişi') && (
                      <SettingsRow
                        icon={<History className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Ziyaretçi geçmişi"
                        onClick={() => {
                          onClose();
                          onOpenProfileViews();
                        }}
                      />
                    )}

                    {matches('verilerimi dışa aktar json indir') && (
                      <SettingsRow
                        icon={<Download className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Verilerimi dışa aktar"
                        onClick={handleExportData}
                      />
                    )}

                    {matches('önbelleği temizle taslak') && (
                      <div className="w-full">
                        {confirmClearCache ? (
                          <div className="p-4 space-y-3">
                            <p className="text-[13.5px] font-medium text-[#161322] dark:text-[#F4F3F9]">
                              Hikâye taslakları ve yerel sohbet görünüm kayıtları silinecek. Hesabın etkilenmez.
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmClearCache(false)}
                                className="h-10 rounded-xl bg-[#F0F0F5] dark:bg-[#252136] text-sm font-semibold text-[#161322] dark:text-[#F4F3F9] cursor-pointer"
                              >
                                Vazgeç
                              </button>
                              <button
                                type="button"
                                onClick={handleClearCache}
                                className="h-10 rounded-xl bg-[#E56B2E] hover:bg-[#cf5b21] text-sm font-semibold text-white cursor-pointer"
                              >
                                Temizle
                              </button>
                            </div>
                          </div>
                        ) : (
                          <SettingsRow
                            icon={<Trash2 className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                            title="Önbelleği temizle"
                            onClick={() => setConfirmClearCache(true)}
                          />
                        )}
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Group 4: Destek ve hakkında */}
              {supportRowsVisible && (
                <section>
                  <h2 className="px-1.5 pb-2 text-[13.5px] font-semibold text-[#5E5B72] dark:text-[#A4A0B9]">
                    Destek ve hakkında
                  </h2>
                  <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden shadow-[0_1px_2px_rgba(16,13,22,0.03)]">
                    {matches('sorun bildir hata destek') && (
                      <SettingsRow
                        icon={
                          <MessageSquareWarning className="w-[19px] h-[19px]" strokeWidth={1.85} />
                        }
                        title="Sorun bildir"
                        onClick={() => setPage('report-bug')}
                      />
                    )}

                    {matches('değerlendir puan geri bildirim') && (
                      <SettingsRow
                        icon={<Heart className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Orbit Sohbet'i değerlendir"
                        value={settings.rating ? `${settings.rating.stars}/5` : undefined}
                        onClick={() => setPage('rate-app')}
                      />
                    )}

                    {matches('sürüm notları güncelleme') && (
                      <SettingsRow
                        icon={<Sparkles className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Sürüm notları"
                        value={APP_VERSION}
                        onClick={() => setPage('changelog')}
                      />
                    )}

                    {matches('topluluk kuralları ilkeler güvenlik yaptırım') && (
                      <SettingsRow
                        icon={<ShieldCheck className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Topluluk kuralları"
                        onClick={() => setPage('guidelines')}
                      />
                    )}

                    {matches('kullanım koşulları sözleşme şartlar') && (
                      <SettingsRow
                        icon={<Scale className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Kullanım koşulları"
                        onClick={() => setPage('terms')}
                      />
                    )}

                    {matches('hesap bilgileri e-posta kimlik uid') && (
                      <SettingsRow
                        icon={<Info className="w-[19px] h-[19px]" strokeWidth={1.85} />}
                        title="Hesap bilgileri"
                        onClick={() => setPage('account-info')}
                      />
                    )}
                  </div>
                </section>
              )}

              {!privacyRowsVisible &&
                !appearanceRowsVisible &&
                !profileRowsVisible &&
                !socialRowsVisible &&
                !dataRowsVisible &&
                !supportRowsVisible && (
                  <div className="py-16 text-center text-sm text-[#7A778F] dark:text-[#A4A0B9]">
                    &ldquo;{searchQuery}&rdquo; ile eşleşen ayar bulunamadı.
                  </div>
                )}

              {isAdmin && onOpenAdminPanel && matches('yönetim paneli admin moderasyon sistem') && (
                <section>
                  <h2 className="px-1.5 pb-2 text-[13.5px] font-semibold text-[#5E5B72] dark:text-[#A4A0B9]">
                    Yönetim
                  </h2>
                  <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] overflow-hidden shadow-[0_1px_2px_rgba(16,13,22,0.03)]">
                    <SettingsRow
                      icon={<ShieldCheck className="w-[19px] h-[19px] text-[#34237A] dark:text-[#B4A3FF]" strokeWidth={1.85} />}
                      title="Yönetim Paneli"
                      subtitle="Moderasyon, kullanıcılar, duyuru ve işlem günlüğü"
                      onClick={() => {
                        onClose();
                        onOpenAdminPanel();
                      }}
                    />
                  </div>
                </section>
              )}

              {/* Group 5: Giriş / Çıkış yap */}
              {matches('çıkış yap hesap') && (
                <section>
                  <h2 className="px-1.5 pb-2 text-[13.5px] font-semibold text-[#5E5B72] dark:text-[#A4A0B9]">
                    Giriş
                  </h2>
                  <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] overflow-hidden shadow-[0_1px_2px_rgba(16,13,22,0.03)]">
                    {confirmSignOut ? (
                      <div className="p-4 space-y-3">
                        <p className="text-[14px] font-semibold text-center text-[#161322] dark:text-[#F4F3F9]">
                          Hesabından çıkış yapılsın mı?
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmSignOut(false)}
                            className="h-10 rounded-xl bg-[#F0F0F5] dark:bg-[#252136] text-sm font-semibold text-[#161322] dark:text-[#F4F3F9] cursor-pointer"
                          >
                            Vazgeç
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmSignOut(false);
                              onClose();
                              onSignOut();
                            }}
                            className="h-10 rounded-xl bg-red-600 hover:bg-red-700 text-sm font-semibold text-white cursor-pointer"
                          >
                            Çıkış yap
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSignOut(true)}
                        className="w-full min-h-[54px] px-4 py-3 flex items-center gap-3.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                      >
                        <LogOut className="w-[19px] h-[19px]" strokeWidth={1.9} />
                        <span className="text-[15px] font-semibold">Çıkış yap</span>
                      </button>
                    )}
                  </div>
                </section>
              )}
            </>
          )}

          {/* Sub-page: İlgilenmediklerin */}
          {page === 'not-interested' && (
            <div className="space-y-3.5">
              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[14px] font-bold text-[#161322] dark:text-[#F4F3F9]">
                    Akış tercihi yönetimi
                  </p>
                  <p className="text-[12.5px] text-[#7A778F] dark:text-[#A4A0B9] mt-0.5 leading-snug">
                    &ldquo;İlgilenmiyorum&rdquo; olarak işaretlediğiniz gönderiler bu cihazda akıştan gizlenir.
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[12px] font-bold px-2.5 py-1 rounded-lg bg-[#F2F2F6] dark:bg-[#252136] text-[#5E5B72] dark:text-[#C4C0D6] tabular-nums">
                  {settings.notInterestedPostIds.length}
                </span>
              </div>

              {settings.notInterestedPostIds.length === 0 ? (
                <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-8 text-center space-y-2">
                  <EyeOff className="w-8 h-8 mx-auto text-[#9A97AD]" />
                  <p className="text-sm font-semibold text-[#161322] dark:text-[#F4F3F9]">
                    Gizlenen gönderi bulunmuyor
                  </p>
                  <p className="text-xs text-[#7A778F] dark:text-[#A4A0B9] max-w-xs mx-auto leading-relaxed">
                    Ana akıştaki paylaş menüsünden gizlediğiniz içerikler burada listelenir ve istediğiniz an geri alınabilir.
                  </p>
                </div>
              ) : (
                <>
                  <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden">
                    {settings.notInterestedPostIds.map((postId) => {
                      const post = allPostsMap.get(postId);
                      return (
                        <div key={postId} className="p-4 flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[13px] font-semibold text-[#161322] dark:text-[#F4F3F9] truncate">
                                {post ? `@${post.authorUsername}` : 'Gizlenen gönderi'}
                              </span>
                              {post?.category && (
                                <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded-md bg-[#F2F2F6] dark:bg-[#252136] text-[#6B6880] dark:text-[#C4C0D6]">
                                  {post.category}
                                </span>
                              )}
                            </div>
                            <p className="text-[13px] text-[#6B6880] dark:text-[#A4A0B9] line-clamp-2">
                              {post ? post.content : `Gönderi kimliği: ${postId.slice(0, 14)}…`}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const next = removeNotInterestedPost(profile.uid, postId);
                              setSettings(next);
                              showToast('Gönderi yeniden görünür yapıldı.');
                            }}
                            className="h-8 px-3 rounded-lg bg-[#F0F0F5] dark:bg-[#252136] hover:bg-[#E4E4EE] dark:hover:bg-[#312C45] text-xs font-semibold text-[#161322] dark:text-[#F4F3F9] inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Geri al
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = clearNotInterestedPosts(profile.uid);
                      setSettings(next);
                      showToast('Tüm gizlenen gönderiler geri alındı.');
                    }}
                    className="w-full h-11 rounded-2xl bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                  >
                    Tümünü geri al
                  </button>
                </>
              )}
            </div>
          )}

          {/* Sub-page: Engellenen hesaplar */}
          {page === 'blocked' && (
            <div className="space-y-3.5">
              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[14px] font-bold text-[#161322] dark:text-[#F4F3F9]">
                    Engelleme listesi
                  </p>
                  <p className="text-[12.5px] text-[#7A778F] dark:text-[#A4A0B9] mt-0.5 leading-snug">
                    Engellenen hesaplarla bu cihazda sohbet ve etkileşim kısıtlanır.
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[12px] font-bold px-2.5 py-1 rounded-lg bg-[#F2F2F6] dark:bg-[#252136] text-[#5E5B72] dark:text-[#C4C0D6] tabular-nums">
                  {blockedEntries.length}
                </span>
              </div>

              {blockedEntries.length === 0 ? (
                <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-8 text-center space-y-2">
                  <Ban className="w-8 h-8 mx-auto text-[#9A97AD]" />
                  <p className="text-sm font-semibold text-[#161322] dark:text-[#F4F3F9]">
                    Engellenen hesap bulunmuyor
                  </p>
                  <p className="text-xs text-[#7A778F] dark:text-[#A4A0B9] max-w-xs mx-auto leading-relaxed">
                    Üye profillerinden veya sohbet menüsünden engellediğiniz hesaplar burada yönetilir.
                  </p>
                </div>
              ) : (
                <>
                  <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden">
                    {blockedEntries.map(({ uid, member }) => {
                      const displayLabel = member ? member.displayName : 'Engellenen hesap';
                      return (
                        <div key={uid} className="p-3.5 flex items-center gap-3">
                          <Avatar name={displayLabel} src={member?.photoURL} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="text-[14px] font-semibold truncate">{displayLabel}</p>
                            <p className="text-[12px] font-mono text-[#7A778F] dark:text-[#A4A0B9] truncate">
                              {member ? `@${member.username}` : `Kimlik: ${uid.slice(0, 12)}…`}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleUnblockMember(uid, displayLabel)}
                            className="h-8 px-3 rounded-lg bg-[#F0F0F5] dark:bg-[#252136] hover:bg-[#E4E4EE] dark:hover:bg-[#312C45] text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                          >
                            Engeli kaldır
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {blockedEntries.length > 1 && (
                    <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] overflow-hidden">
                      {confirmUnblockAll ? (
                        <div className="p-4 space-y-3">
                          <p className="text-[13.5px] font-medium text-center text-[#161322] dark:text-[#F4F3F9]">
                            Listede bulunan {blockedEntries.length} hesabın engeli kaldırılsın mı?
                          </p>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmUnblockAll(false)}
                              className="h-10 rounded-xl bg-[#F0F0F5] dark:bg-[#252136] text-sm font-semibold cursor-pointer"
                            >
                              Vazgeç
                            </button>
                            <button
                              type="button"
                              onClick={handleUnblockAll}
                              className="h-10 rounded-xl bg-[#E56B2E] hover:bg-[#cf5b21] text-sm font-semibold text-white cursor-pointer"
                            >
                              Tümünü kaldır
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmUnblockAll(true)}
                          className="w-full h-11 text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                        >
                          Tüm engelleri kaldır
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Sub-page: Mesaj istekleri */}
          {page === 'message-requests' && (
            <div className="space-y-3.5">
              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 space-y-1">
                <p className="text-[14px] font-bold text-[#161322] dark:text-[#F4F3F9]">
                  Yeni sohbet erişim politikası
                </p>
                <p className="text-[12.5px] text-[#7A778F] dark:text-[#A4A0B9] leading-relaxed">
                  Mevcut grup sohbetleriniz etkilenmez; bu ayar yalnızca yeni başlatılan sohbet istekleri için geçerlidir.
                </p>
              </div>

              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden">
                {(
                  [
                    [
                      'everyone',
                      'Herkes',
                      'Topluluktaki tüm doğrulanmış üyeler yeni mesaj isteği gönderebilir.',
                      Users,
                    ],
                    [
                      'following',
                      'Takip ettiklerim',
                      'Yalnızca takip listenizdeki hesaplar doğrudan sohbet başlatabilir.',
                      UserRound,
                    ],
                    [
                      'none',
                      'Kapalı',
                      'Yeni mesaj istekleri devre dışı bırakılır ve sessizce filtrelenir.',
                      ShieldCheck,
                    ],
                  ] as Array<[MessageRequestPolicy, string, string, typeof Users]>
                ).map(([value, label, desc, Icon]) => {
                  const selected = settings.messageRequests === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() =>
                        updateSettings({ messageRequests: value }, `Mesaj istekleri: ${label}`)
                      }
                      className="w-full p-4 flex items-center gap-3.5 text-left hover:bg-[#FAFAFC] dark:hover:bg-[#221E31] cursor-pointer transition-colors"
                    >
                      <span
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-[#FFF1EB] dark:bg-[#E56B2E]/20 text-[#E56B2E]'
                            : 'bg-[#F2F2F6] dark:bg-[#252136] text-[#5E5B72] dark:text-[#C4C0D6]'
                        }`}
                      >
                        <Icon className="w-[18px] h-[18px]" strokeWidth={1.9} />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-[15px] font-semibold">{label}</p>
                        <p className="text-[12.5px] text-[#7A778F] dark:text-[#A4A0B9] mt-0.5 leading-snug">
                          {desc}
                        </p>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 ${
                          selected
                            ? 'bg-[#E56B2E] border-[#E56B2E] text-white'
                            : 'border-[#C9C7D6] dark:border-[#494360]'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setPage('blocked')}
                className="w-full px-4 py-3 rounded-2xl bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] hover:bg-[#FAFAFC] dark:hover:bg-[#221E31] flex items-center justify-between text-[13.5px] font-medium cursor-pointer transition-colors"
              >
                <span className="inline-flex items-center gap-2.5 text-[#161322] dark:text-[#F4F3F9]">
                  <Ban className="w-4 h-4 text-[#7A778F] dark:text-[#A4A0B9]" />
                  Engellenen hesapları yönet
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-[#7A778F] dark:text-[#A4A0B9]">
                  {blockedEntries.length}
                  <ChevronRight className="w-4 h-4" />
                </span>
              </button>
            </div>
          )}

          {/* Sub-page: Bildirimler */}
          {page === 'notifications' && (
            <div className="space-y-3.5">
              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[14px] font-bold text-[#161322] dark:text-[#F4F3F9]">
                      Bildirim durumu
                    </p>
                    <p className="text-[12.5px] text-[#7A778F] dark:text-[#A4A0B9] mt-0.5">
                      Tercihler anlık olarak bu cihaza kaydedilir.
                    </p>
                  </div>
                  <span className="shrink-0 text-[12px] font-semibold px-2.5 py-1 rounded-lg bg-[#F2F2F6] dark:bg-[#252136] text-[#161322] dark:text-[#F4F3F9]">
                    {getNotificationsSummary(settings.notifications)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSetAllNotifications(true)}
                    className="h-9 rounded-xl bg-[#F2F2F6] dark:bg-[#252136] hover:bg-[#E7E7EE] dark:hover:bg-[#312C45] text-xs font-semibold text-[#161322] dark:text-[#F4F3F9] cursor-pointer transition-colors"
                  >
                    Tümünü aç
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetAllNotifications(false)}
                    className="h-9 rounded-xl bg-[#F2F2F6] dark:bg-[#252136] hover:bg-[#E7E7EE] dark:hover:bg-[#312C45] text-xs font-semibold text-[#6B6880] dark:text-[#C4C0D6] cursor-pointer transition-colors"
                  >
                    Tümünü kapat
                  </button>
                </div>
              </div>

              <section className="space-y-2">
                <h3 className="px-1.5 text-[12.5px] font-semibold text-[#5E5B72] dark:text-[#A4A0B9]">
                  Etkileşim bildirimleri
                </h3>
                <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden">
                  {(
                    [
                      ['likes', 'Beğeniler', 'Paylaşımlarınız beğenildiğinde bildir'],
                      ['comments', 'Yorumlar', 'Yeni yorum ve yanıt geldiğinde bildir'],
                      ['follows', 'Yeni takipçiler', 'Bir üye sizi takip ettiğinde bildir'],
                      ['messages', 'Mesajlar', 'Yeni sohbet mesajı ulaştığında bildir'],
                      ['stories', 'Hikâyeler', 'Takip ettikleriniz hikâye paylaştığında bildir'],
                    ] as Array<[keyof NotificationSettings, string, string]>
                  ).map(([key, title, subtitle]) => (
                    <div key={key} className="px-4 py-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium">{title}</p>
                        <p className="text-[12.5px] text-[#7A778F] dark:text-[#A4A0B9] mt-0.5">
                          {subtitle}
                        </p>
                      </div>
                      <ToggleSwitch
                        checked={settings.notifications[key]}
                        onChange={(val) => updateNotification(key, val)}
                        label={title}
                      />
                    </div>
                  ))}
                </div>
              </section>

              <section className="space-y-2">
                <h3 className="px-1.5 text-[12.5px] font-semibold text-[#5E5B72] dark:text-[#A4A0B9]">
                  Uyarı ve ses
                </h3>
                <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] overflow-hidden">
                  <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[15px] font-medium">Bildirim sesi</p>
                      <p className="text-[12.5px] text-[#7A778F] dark:text-[#A4A0B9] mt-0.5">
                        Uygulama içi uyarı seslerini etkinleştir
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={settings.notifications.sound}
                      onChange={(val) => updateNotification('sound', val)}
                      label="Bildirim sesi"
                    />
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* Sub-page: Görünüm */}
          {page === 'appearance' && (
            <div className="space-y-4">
              <p className="text-[13.5px] text-[#6B6880] dark:text-[#A4A0B9] leading-relaxed px-1">
                Orbit Sohbet&apos;in renk temasını seç. &ldquo;Sistem&rdquo; seçeneği cihazının ayarını otomatik takip eder.
              </p>

              {/* Visual Theme Preview Cards */}
              <div className="grid grid-cols-3 gap-2.5">
                {(
                  [
                    ['system', 'Sistem'],
                    ['light', 'Açık'],
                    ['dark', 'Karanlık'],
                  ] as Array<[AppearanceMode, string]>
                ).map(([value, label]) => {
                  const selected = settings.appearance === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => updateSettings({ appearance: value }, `Görünüm: ${label}`)}
                      className={`rounded-2xl p-2 border-2 transition-all text-center cursor-pointer bg-white dark:bg-[#181523] ${
                        selected
                          ? 'border-[#E56B2E] shadow-sm'
                          : 'border-[#E6E6EE] dark:border-[#2A263B] hover:border-[#CFCFD9] dark:hover:border-[#494360]'
                      }`}
                    >
                      <div
                        data-keep-light="true"
                        className="h-[68px] w-full rounded-xl overflow-hidden border border-[#E6E6EE] flex"
                      >
                        {value !== 'dark' && (
                          <div className="flex-1 bg-[#F5F5F9] p-1.5 flex flex-col justify-between">
                            <div className="h-2 w-8 rounded-full bg-[#34237A]/80" />
                            <div className="space-y-1">
                              <div className="h-2.5 w-full rounded-md bg-white border border-[#E6E6EE]" />
                              <div className="h-2.5 w-4/5 rounded-md bg-[#E56B2E]" />
                            </div>
                          </div>
                        )}
                        {value !== 'light' && (
                          <div className="flex-1 bg-[#0F0D16] p-1.5 flex flex-col justify-between">
                            <div className="h-2 w-8 rounded-full bg-[#9E8CFF]" />
                            <div className="space-y-1">
                              <div className="h-2.5 w-full rounded-md bg-[#181523] border border-[#2A263B]" />
                              <div className="h-2.5 w-4/5 rounded-md bg-[#E56B2E]" />
                            </div>
                          </div>
                        )}
                      </div>
                      <span className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                        {label}
                        {selected && <Check className="w-3.5 h-3.5 text-[#E56B2E]" strokeWidth={2.8} />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden">
                {(
                  [
                    [
                      'system',
                      'Sistem',
                      'Cihazının açık veya karanlık ayarını otomatik kullan',
                      Smartphone,
                    ],
                    ['light', 'Açık', 'Gündüz kullanımı için aydınlık arayüz', Sun],
                    ['dark', 'Karanlık', 'Gece göz yormayan koyu arayüz', Moon],
                  ] as Array<[AppearanceMode, string, string, typeof Sun]>
                ).map(([value, label, desc, Icon]) => {
                  const selected = settings.appearance === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => updateSettings({ appearance: value }, `Görünüm: ${label}`)}
                      className="w-full p-4 flex items-center gap-3.5 text-left hover:bg-[#FAFAFC] dark:hover:bg-[#221E31] cursor-pointer"
                    >
                      <span className="w-9 h-9 rounded-xl bg-[#F2F2F6] dark:bg-[#252136] flex items-center justify-center shrink-0">
                        <Icon className="w-[18px] h-[18px]" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-[15px] font-semibold">{label}</p>
                        <p className="text-[12.5px] text-[#7A778F] dark:text-[#A4A0B9] mt-0.5">
                          {desc}
                        </p>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 ${
                          selected
                            ? 'bg-[#E56B2E] border-[#E56B2E] text-white'
                            : 'border-[#C9C7D6] dark:border-[#494360]'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sub-page: Görmek istemediğin kelimeler */}
          {page === 'muted-words' && (() => {
            const suggestions = ['spoiler', 'reklam', 'spam', 'çekiliş', 'bahis'].filter(
              (s) =>
                !settings.mutedWords.some(
                  (w) => w.toLocaleLowerCase('tr-TR') === s.toLocaleLowerCase('tr-TR'),
                ),
            );
            const pct = Math.min(100, Math.round((settings.mutedWords.length / 50) * 100));
            return (
              <div className="space-y-3.5">
                <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[14px] font-bold text-[#161322] dark:text-[#F4F3F9]">
                      Otomatik içerik filtresi
                    </p>
                    <span className="font-mono text-xs font-semibold text-[#5E5B72] dark:text-[#C4C0D6] tabular-nums">
                      {settings.mutedWords.length}/50
                    </span>
                  </div>
                  <p className="text-[12.5px] text-[#7A778F] dark:text-[#A4A0B9] leading-snug">
                    Aşağıdaki kelimeleri içeren gönderiler ana akışınızda otomatik olarak gizlenir.
                  </p>
                  <div className="h-1.5 w-full rounded-full bg-[#F0F0F5] dark:bg-[#252136] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#E56B2E] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <form
                  onSubmit={handleAddMutedWord}
                  className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-3.5 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={mutedWordDraft}
                      onChange={(e) => setMutedWordDraft(e.target.value)}
                      maxLength={32}
                      placeholder="Kelime veya ifade ekle..."
                      className="flex-1 h-10 px-3 rounded-xl bg-[#F4F4F7] dark:bg-[#100E18] text-sm outline-none focus:ring-2 focus:ring-[#E56B2E]/40"
                    />
                    <button
                      type="submit"
                      className="h-10 px-4 rounded-xl bg-[#E56B2E] hover:bg-[#cf5b21] text-white text-sm font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      Ekle
                    </button>
                  </div>

                  {suggestions.length > 0 && (
                    <div className="flex items-center flex-wrap gap-1.5 pt-0.5">
                      <span className="text-[11px] font-semibold text-[#8A889E] mr-1">
                        Hızlı ekle:
                      </span>
                      {suggestions.map((word) => (
                        <button
                          key={word}
                          type="button"
                          onClick={() => addMutedWordValue(word)}
                          className="h-7 px-2.5 rounded-lg bg-[#F4F4F7] dark:bg-[#252136] hover:bg-[#EAEAF2] dark:hover:bg-[#312C45] text-[12px] font-medium text-[#4D4A61] dark:text-[#C4C0D6] inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                          {word}
                        </button>
                      ))}
                    </div>
                  )}
                </form>

                {settings.mutedWords.length === 0 ? (
                  <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-8 text-center space-y-2">
                    <Filter className="w-8 h-8 mx-auto text-[#9A97AD]" />
                    <p className="text-sm font-semibold">Henüz filtrelenen kelime yok</p>
                    <p className="text-xs text-[#7A778F] dark:text-[#A4A0B9]">
                      Eklenen kelimeler anında akışınıza uygulanır.
                    </p>
                  </div>
                ) : (
                  <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      {settings.mutedWords.map((word) => (
                        <span
                          key={word}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F2F2F6] dark:bg-[#252136] text-[13px] font-medium"
                        >
                          {word}
                          <button
                            type="button"
                            onClick={() => handleRemoveMutedWord(word)}
                            aria-label={`${word} kelimesini kaldır`}
                            className="w-4 h-4 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="pt-2 border-t border-[#F0F0F5] dark:border-[#252136] flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          updateSettings({ mutedWords: [] }, 'Tüm kelimeler temizlendi.')
                        }
                        className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                      >
                        Tümünü temizle
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Sub-page: Gizlilik politikası */}
          {page === 'privacy-policy' && (
            <div className="space-y-3.5 text-[13.5px] leading-relaxed text-[#4D4A61] dark:text-[#C4C0D6]">
              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E56B2E]">
                      Yasal Bilgilendirme
                    </p>
                    <h3 className="font-display text-[17px] font-bold text-[#161322] dark:text-[#F4F3F9] mt-0.5 leading-snug">
                      Gizlilik Politikası ve Kişisel Verilerin Korunması
                    </h3>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-semibold px-2 py-1 rounded-lg bg-[#F2F2F6] dark:bg-[#252136] text-[#5E5B72] dark:text-[#C4C0D6]">
                    OS-GP-1.4
                  </span>
                </div>
                <p className="text-[12px] text-[#7A778F] dark:text-[#A4A0B9]">
                  Yürürlük tarihi: 1 Ocak 2027 · 6698 sayılı KVKK ilkeleriyle uyumlu bilgilendirme metni
                </p>
              </div>

              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden">
                {[
                  {
                    title: '1. Veri Sorumlusu ve Kapsam',
                    body: `Bu aydınlatma metni, Orbit Sohbet platformu ("Platform") üzerinde sunulan web ve mobil arayüz hizmetleri kapsamında işlenen kişisel verilerin korunması, saklanması ve kullanıcı haklarının açıklanması amacıyla hazırlanmıştır. Veri sorumlusu iletişim kanalı: ${SUPPORT_EMAIL}.`,
                  },
                  {
                    title: '2. İşlenen Veri Kategorileri',
                    items: [
                      'Kimlik ve Doğrulama Verileri: Doğrulanmış e-posta adresi, benzersiz kullanıcı kimliği (UID), şifrelenmiş oturum belirteçleri ve hesap oluşturulma zamanı.',
                      'Profil Bilgileri: Görünen ad, kullanıcı adı, biyografi, profil fotoğrafı, kapak görseli ve kullanıcının kendi rızasıyla eklediği harici bağlantılar.',
                      'İçerik ve Etkileşim Kayıtları: Paylaşılan gönderiler, yorumlar, beğeniler, hikâyeler, takip ilişkileri, grup sohbeti mesajları ve açık tutulması halinde profil görüntüleme kayıtları.',
                    ],
                  },
                  {
                    title: '3. İşleme Amaçları ve Hukuki Dayanak',
                    body: 'Kişisel veriler; hesabın doğrulanması ve güvenliğinin sağlanması, topluluk ve mesajlaşma işlevlerinin çalıştırılması, kötüye kullanım veya güvenlik ihlallerinin önlenmesi, teknik sorunların giderilmesi ve yasal yükümlülüklerin yerine getirilmesi amaçlarıyla, hizmet sözleşmesinin ifası ve meşru menfaat hukuki sebeplerine dayanılarak işlenir.',
                  },
                  {
                    title: '4. Cihaz İçi Yerel Depolama',
                    body: 'Görünüm teması (açık/karanlık/sistem), hafif mod, titreşim tercihi, filtrelenen kelimeler, gizlenen gönderiler, engellenen üyeler ve hikâye taslakları yalnızca kullanıcının cihazındaki tarayıcı depolama alanında (localStorage) tutulur. Bu veriler ticari profilleme amacıyla kullanılmaz ve Önbelleği temizle seçeneğiyle istenildiği an silinebilir.',
                  },
                  {
                    title: '5. Profil Görüntüleme Geçmişi',
                    body: 'Profil görüntüleme kayıtları karşılıklılık esasına göre çalışır. Bu özellik Ayarlar ekranından kapatıldığında diğer üyelerin kullanıcının profiline yaptığı ziyaretler listelenmez ve kullanıcının diğer profillere gerçekleştirdiği ziyaretler de kayıt altına alınmaz.',
                  },
                  {
                    title: '6. Veri Güvenliği, Aktarım ve Saklama Süresi',
                    body: 'Tüm istemci-sunucu iletişimi TLS/HTTPS şifreleme protokolü ile korunur; kimlik doğrulama ve bulut veri depolama süreçleri Firebase güvenlik kurallarıyla yetkilendirilir. Kişisel veriler reklam ağlarına satılmaz veya ticari amaçla üçüncü taraflara devredilmez. Veriler, hesabın aktif olduğu süre boyunca ve yasal yükümlülüklerin gerektirdiği asgari süre kadar muhafaza edilir.',
                  },
                  {
                    title: '7. Kullanıcı Hakları (KVKK m. 11)',
                    items: [
                      'Kişisel verilerinin işlenip işlenmediğini öğrenme ve işlenmişse buna ilişkin bilgi talep etme.',
                      'Profil ve hesap verilerini düzenleme, düzeltilmesini veya Ayarlar üzerinden JSON biçiminde dışa aktarılmasını isteme.',
                      'Hizmetin sona erdirilmesi kapsamında hesabın ve ilişkili verilerin silinmesini talep etme.',
                      'Otomatik veya manuel kararlara ilişkin itiraz ve şikâyetlerini yazılı olarak iletme.',
                    ],
                  },
                ].map((section) => (
                  <div key={section.title} className="p-4 space-y-2">
                    <h4 className="text-[14.5px] font-bold text-[#161322] dark:text-[#F4F3F9]">
                      {section.title}
                    </h4>
                    {'body' in section && section.body && <p>{section.body}</p>}
                    {'items' in section && section.items && (
                      <ul className="list-disc pl-5 space-y-1.5">
                        {section.items.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>

              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-[13.5px] font-semibold text-[#161322] dark:text-[#F4F3F9]">
                    Veri ve Gizlilik Başvuruları
                  </p>
                  <p className="text-[12px] text-[#7A778F] dark:text-[#A4A0B9]">
                    Talepler en geç 30 gün içinde değerlendirilir.
                  </p>
                </div>
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('[Orbit Sohbet] Gizlilik ve Veri Talebi')}`}
                  className="h-9 px-3.5 rounded-xl bg-[#F2F2F6] dark:bg-[#252136] text-[12.5px] font-semibold text-[#161322] dark:text-[#F4F3F9] inline-flex items-center justify-center gap-1.5 shrink-0 hover:bg-[#E7E7EE] dark:hover:bg-[#312C45] transition-colors"
                >
                  <Mail className="w-3.5 h-3.5" />
                  {SUPPORT_EMAIL}
                </a>
              </div>
            </div>
          )}

          {/* Sub-page: Sorun bildir */}
          {page === 'report-bug' && (
            <div className="space-y-3.5">
              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 space-y-1">
                <p className="text-[14px] font-bold text-[#161322] dark:text-[#F4F3F9]">
                  Teknik destek ve hata bildirimi
                </p>
                <p className="text-[12.5px] text-[#7A778F] dark:text-[#A4A0B9] leading-relaxed">
                  Bildirim özetine sürüm ve kullanıcı bilgileriniz otomatik eklenir. E-posta talepleri genellikle 48 saat içinde ön değerlendirmeye alınır.
                </p>
              </div>

              <form
                onSubmit={handleSaveReport}
                className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 space-y-3.5"
              >
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#5E5B72] dark:text-[#A4A0B9]">
                    Kategori
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {REPORT_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setReportCategory(cat)}
                        className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          reportCategory === cat
                            ? 'bg-[#E56B2E] text-white'
                            : 'bg-[#F2F2F6] dark:bg-[#252136] text-[#4D4A61] dark:text-[#C4C0D6]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#5E5B72] dark:text-[#A4A0B9]">
                    Sorun açıklaması
                  </label>
                  <textarea
                    value={reportMessage}
                    onChange={(e) => setReportMessage(e.target.value)}
                    maxLength={800}
                    rows={4}
                    placeholder="Hangi adımda sorun oluştuğunu ve ekranda ne gördüğünüzü kısaca yazın..."
                    className="w-full p-3 rounded-xl bg-[#F4F4F7] dark:bg-[#100E18] text-sm outline-none focus:ring-2 focus:ring-[#E56B2E]/40 resize-none"
                  />
                  <div className="flex items-center justify-between text-[11px] text-[#8A889E]">
                    <span className="font-mono">
                      v{APP_VERSION} · @{profile.username}
                    </span>
                    <span className="tabular-nums">{reportMessage.length}/800</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        buildReportSummary(reportCategory, reportMessage || '(Açıklama girilmedi)'),
                        'Bildirim özeti kopyalandı.',
                      )
                    }
                    className="h-10 rounded-xl bg-[#F0F0F5] dark:bg-[#252136] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Özeti kopyala
                  </button>
                  <button
                    type="submit"
                    className="h-10 rounded-xl bg-[#E56B2E] hover:bg-[#cf5b21] text-white text-xs font-semibold cursor-pointer"
                  >
                    Kaydet
                  </button>
                </div>

                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                    `[Orbit Sohbet] ${reportCategory}`,
                  )}&body=${encodeURIComponent(
                    buildReportSummary(reportCategory, reportMessage || ''),
                  )}`}
                  className="w-full h-10 rounded-xl border border-[#E6E6EE] dark:border-[#2A263B] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#FAFAFC] dark:hover:bg-[#221E31] transition-colors"
                >
                  <Mail className="w-3.5 h-3.5" />
                  E-posta ile gönder ({SUPPORT_EMAIL})
                </a>
              </form>

              {settings.recentReports.length > 0 && (
                <div className="space-y-2">
                  <div className="px-1.5 flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[#5E5B72] dark:text-[#A4A0B9]">
                      Kaydedilen bildirimler ({settings.recentReports.length})
                    </h3>
                    <button
                      type="button"
                      onClick={handleClearReports}
                      className="text-[11.5px] font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      Tümünü sil
                    </button>
                  </div>
                  <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden">
                    {settings.recentReports.map((rep) => (
                      <div key={rep.id} className="p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold text-[#E56B2E] truncate">
                              {rep.category}
                            </span>
                            <span className="text-[#8A889E] tabular-nums shrink-0">
                              {new Date(rep.createdAt).toLocaleDateString('tr-TR')}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteReport(rep.id)}
                            aria-label="Bildirim kaydını sil"
                            className="w-6 h-6 rounded-md hover:bg-[#F2F2F6] dark:hover:bg-[#252136] text-[#8A889E] hover:text-red-600 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-[13px] text-[#4D4A61] dark:text-[#C4C0D6] break-words">
                          {rep.message}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Sub-page: Değerlendir */}
          {page === 'rate-app' && (() => {
            const starLabels = ['', 'Çok kötü', 'Geliştirilmeli', 'İyi', 'Çok iyi', 'Mükemmel'];
            return (
              <form
                onSubmit={handleSaveRating}
                className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-5 space-y-4 text-center"
              >
                <div className="space-y-1">
                  <h3 className="font-display text-lg font-bold">Orbit Sohbet değerlendirmesi</h3>
                  <p className="text-[13px] text-[#7A778F] dark:text-[#A4A0B9]">
                    Deneyiminizi puanlayın ve geliştirmemize yardımcı olacak görüşlerinizi paylaşın.
                  </p>
                </div>

                <div className="space-y-1.5 py-1">
                  <div className="flex items-center justify-center gap-2">
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = star <= ratingStars;
                      return (
                        <button
                          key={star}
                          type="button"
                          onClick={() => {
                            setRatingStars(star);
                            triggerHaptic(settings.haptics, 8);
                          }}
                          aria-label={`${star} yıldız`}
                          className="p-1.5 cursor-pointer transition-transform active:scale-90"
                        >
                          <Star
                            className={`w-9 h-9 transition-colors ${
                              active
                                ? 'fill-[#E56B2E] text-[#E56B2E]'
                                : 'text-[#CFCFD9] dark:text-[#443F5A]'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs font-semibold text-[#E56B2E] h-4">
                    {ratingStars > 0 ? `${ratingStars}/5 · ${starLabels[ratingStars]}` : ''}
                  </p>
                </div>

                <textarea
                  value={ratingNote}
                  onChange={(e) => setRatingNote(e.target.value)}
                  rows={3}
                  maxLength={400}
                  placeholder="İyileştirmemizi istediğiniz alanları veya önerilerinizi yazabilirsiniz..."
                  className="w-full p-3 rounded-xl bg-[#F4F4F7] dark:bg-[#100E18] text-sm outline-none focus:ring-2 focus:ring-[#E56B2E]/40 resize-none text-left"
                />

                {settings.rating?.updatedAt && (
                  <p className="text-[11.5px] text-[#8A889E]">
                    Son kaydedilen puan: {settings.rating.stars}/5 ·{' '}
                    {new Date(settings.rating.updatedAt).toLocaleDateString('tr-TR')}
                  </p>
                )}

                <div className="space-y-2">
                  <button
                    type="submit"
                    className="w-full h-11 rounded-xl bg-[#E56B2E] hover:bg-[#cf5b21] text-white text-sm font-semibold cursor-pointer"
                  >
                    Değerlendirmeyi kaydet
                  </button>
                  {ratingStars > 0 && (
                    <a
                      href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                        `[Orbit Sohbet] Değerlendirme (${ratingStars}/5)`,
                      )}&body=${encodeURIComponent(
                        `Puan: ${ratingStars}/5 (${starLabels[ratingStars]})\nKullanıcı: @${profile.username}\nSürüm: v${APP_VERSION}\n\n${ratingNote.trim()}`,
                      )}`}
                      className="w-full h-10 rounded-xl border border-[#E6E6EE] dark:border-[#2A263B] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#FAFAFC] dark:hover:bg-[#221E31] transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      E-posta ile ilet
                    </a>
                  )}
                </div>
              </form>
            );
          })()}

          {/* Sub-page: Sürüm notları */}
          {page === 'changelog' && (
            <div className="space-y-3">
              {CHANGELOG_ITEMS.map((release, idx) => (
                <div
                  key={release.version}
                  className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#F0F0F5] dark:border-[#252136]">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#E56B2E]">
                        v{release.version}
                      </span>
                      {idx === 0 && (
                        <span className="text-[10.5px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#FFF1EB] dark:bg-[#E56B2E]/20 text-[#E56B2E]">
                          Güncel
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-medium text-[#7A778F] dark:text-[#A4A0B9]">
                      {release.date}
                    </span>
                  </div>
                  <ul className="space-y-1.5 text-[13.5px] text-[#4D4A61] dark:text-[#C4C0D6] list-disc pl-5 leading-relaxed">
                    {release.notes.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {/* Sub-page: Topluluk kuralları */}
          {page === 'guidelines' && (
            <div className="space-y-3.5 text-[13.5px] leading-relaxed text-[#4D4A61] dark:text-[#C4C0D6]">
              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E56B2E]">
                      Güvenlik ve Davranış İlkeleri
                    </p>
                    <h3 className="font-display text-[17px] font-bold text-[#161322] dark:text-[#F4F3F9] mt-0.5 leading-snug">
                      Orbit Sohbet Topluluk Kuralları
                    </h3>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-semibold px-2 py-1 rounded-lg bg-[#F2F2F6] dark:bg-[#252136] text-[#5E5B72] dark:text-[#C4C0D6]">
                    OS-TK-1.4
                  </span>
                </div>
                <p className="text-[12.5px] text-[#6B6880] dark:text-[#A4A0B9]">
                  Platformu kullanan tüm üyeler, hesap oluşturma anından itibaren bu kurallara uymayı kabul eder. Yürürlük tarihi: 1 Ocak 2027.
                </p>
              </div>

              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden">
                {[
                  {
                    title: '1. Saygı, Nezaket ve İnsan Onuru',
                    body: 'Tüm üyeler birbirine saygılı davranmakla yükümlüdür. Hakaret, aşağılama, tehdit, zorbalık, hedef gösterme, ısrarlı takip (taciz) ve ırk, inanç, cinsiyet, köken, engel veya yönelim temelli nefret söylemi kesinlikle yasaktır.',
                  },
                  {
                    title: '2. Özel Hayatın Gizliliği ve İfşa Yasağı',
                    body: 'Başka bir kişiye ait telefon numarası, açık adres, kimlik veya ödeme bilgisi, özel fotoğraf, ses kaydı ya da özel mesaj ekran görüntülerinin açık rıza olmaksızın paylaşılması (doxxing/ifşa) ağır ihlal kabul edilir.',
                  },
                  {
                    title: '3. Şiddet, İstismar ve Yasa Dışı İçerikler',
                    body: 'Fiziksel şiddete teşvik, kendine zarar vermeye yönlendirme, reşit olmayanların istismarına ilişkin her türlü materyal, tehlikeli/yasa dışı ürün veya hizmet tanıtımı sıfır tolerans kapsamındadır. Tespit edilen içerikler derhal kaldırılır ve gerekli hallerde yetkili makamlara bildirilir.',
                  },
                  {
                    title: '4. Spam, Kimlik Taklidi ve Dolandırıcılık',
                    body: 'Gerçek bir kişi, kurum veya marka kimliğinin izinsiz taklit edilmesi, sahte veya yanıltıcı hesap işletilmesi, oltalama (phishing) bağlantıları, toplu istenmeyen mesajlar, izinsiz ticari reklam ve haksız kazanç/yatırım vaatleri yasaktır.',
                  },
                  {
                    title: '5. Fikri Mülkiyet ve Özgünlük',
                    body: 'Paylaşılan görsel, metin, ses ve bağlantılar üzerindeki telif ve kişilik haklarına riayet edilmelidir. Hak sahibinin izni bulunmayan içeriklerin sahiplenilmesi veya yeniden dağıtılması durumunda içerik yayından kaldırılır.',
                  },
                  {
                    title: '6. Akış, Hikâye ve Grup Sohbeti Düzeni',
                    body: 'Grup sohbetlerinde konuşma akışını bilinçli olarak sabote eden tekrarlı paylaşımlar, yanıltıcı yönlendirmeler ve diğer üyelerin ayrılma veya engelleme hakkına müdahale edilmesi uygunsuz kullanım olarak değerlendirilir.',
                  },
                ].map((rule) => (
                  <div key={rule.title} className="p-4 space-y-1.5">
                    <h4 className="text-[14.5px] font-bold text-[#161322] dark:text-[#F4F3F9]">
                      {rule.title}
                    </h4>
                    <p>{rule.body}</p>
                  </div>
                ))}
              </div>

              {/* Enforcement Tiers */}
              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 space-y-3">
                <h4 className="text-[14.5px] font-bold text-[#161322] dark:text-[#F4F3F9]">
                  7. Yaptırım Düzeyleri
                </h4>
                <div className="space-y-2.5 text-[13px]">
                  <div className="rounded-xl bg-[#FAFAFC] dark:bg-[#221E31] border border-[#EFEFF5] dark:border-[#2F2A42] p-3">
                    <p className="font-semibold text-[#161322] dark:text-[#F4F3F9]">
                      1. Düzey · İçerik Kaldırma ve Uyarı
                    </p>
                    <p className="text-[#6B6880] dark:text-[#A4A0B9] mt-0.5">
                      Hafif veya ilk kez gerçekleşen kural ihlallerinde ilgili içerik kaldırılır ve kullanıcıya yazılı bildirim yapılır.
                    </p>
                  </div>
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-400/25 p-3">
                    <p className="font-semibold text-amber-900 dark:text-amber-300">
                      2. Düzey · Geçici Kısıtlama
                    </p>
                    <p className="text-amber-800/80 dark:text-amber-200/80 mt-0.5">
                      Tekrarlanan veya orta düzey ihlallerde gönderi, hikâye veya mesajlaşma özellikleri geçici olarak kısıtlanır.
                    </p>
                  </div>
                  <div className="rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200/80 dark:border-red-400/25 p-3">
                    <p className="font-semibold text-red-800 dark:text-red-300">
                      3. Düzey · Kalıcı Hesap Kapatma
                    </p>
                    <p className="text-red-800/80 dark:text-red-200/80 mt-0.5">
                      Ağır güvenlik ihlalleri, ifşa, taciz, dolandırıcılık, istismar veya sistematik kural ihlallerinde hesap kalıcı olarak sonlandırılır.
                    </p>
                  </div>
                </div>
              </div>

              {/* Reporting & Appeal */}
              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 space-y-3">
                <div className="space-y-1">
                  <h4 className="text-[14.5px] font-bold text-[#161322] dark:text-[#F4F3F9]">
                    8. İhlal Bildirimi ve İtiraz Süreci
                  </h4>
                  <p className="text-[13px] text-[#6B6880] dark:text-[#A4A0B9]">
                    Kural ihlallerini gönderi/sohbet içi bildirim menüsünden veya e-posta yoluyla iletebilirsiniz. Uygulanan yaptırımlara ilişkin itirazlar, kullanıcı adı, olay tarihi ve açıklama eklenerek gönderildiğinde 48 saat içinde ön değerlendirmeye alınır.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <a
                    href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('[Orbit Sohbet] İhlal Bildirimi')}`}
                    className="h-10 px-3 rounded-xl bg-[#E56B2E] hover:bg-[#cf5b21] text-white text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    İhlal bildir
                  </a>
                  <a
                    href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('[Orbit Sohbet] Yaptırım İtirazı')}`}
                    className="h-10 px-3 rounded-xl bg-[#F2F2F6] dark:bg-[#252136] hover:bg-[#E7E7EE] dark:hover:bg-[#312C45] text-[12.5px] font-semibold text-[#161322] dark:text-[#F4F3F9] inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    İtiraz gönder
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* Sub-page: Kullanım koşulları */}
          {page === 'terms' && (
            <div className="space-y-3.5 text-[13.5px] leading-relaxed text-[#4D4A61] dark:text-[#C4C0D6]">
              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E56B2E]">
                      Hizmet Sözleşmesi
                    </p>
                    <h3 className="font-display text-[17px] font-bold text-[#161322] dark:text-[#F4F3F9] mt-0.5 leading-snug">
                      Orbit Sohbet Kullanım Koşulları
                    </h3>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-semibold px-2 py-1 rounded-lg bg-[#F2F2F6] dark:bg-[#252136] text-[#5E5B72] dark:text-[#C4C0D6]">
                    OS-KK-1.4
                  </span>
                </div>
                <p className="text-[12px] text-[#7A778F] dark:text-[#A4A0B9]">
                  Yürürlük tarihi: 1 Ocak 2027 · Platform erişimi bu koşulların kabulüne bağlıdır
                </p>
              </div>

              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden">
                {[
                  {
                    title: '1. Hizmetin Konusu ve Kabul',
                    body: 'Orbit Sohbet; kullanıcıların profil oluşturmasına, gönderi ve hikâye paylaşmasına, diğer üyeleri takip etmesine ve grup sohbetlerine katılmasına imkân tanıyan bir sosyal iletişim platformudur. Hesap oluşturarak veya platformu kullanarak bu Kullanım Koşulları ile Topluluk Kuralları\'nı kabul etmiş sayılırsınız.',
                  },
                  {
                    title: '2. Hesap Oluşturma ve Güvenlik Sorumluluğu',
                    body: 'Kayıt sırasında doğru ve güncel e-posta bilgisi verilmesi zorunludur. Oturum erişim bilgilerinin gizliliğinden ve hesap üzerinden gerçekleştirilen tüm işlemlerden hesap sahibi sorumludur. Yetkisiz erişim şüphesi halinde derhal destek kanalı üzerinden bildirim yapılmalıdır.',
                  },
                  {
                    title: '3. Kullanıcı İçerikleri ve Kullanım İzni',
                    body: 'Paylaşılan metin, görsel ve diğer içeriklerin mülkiyeti ilgili kullanıcıya aittir. Ancak kullanıcı, platformun çalışabilmesi için gerekli olduğu ölçüde bu içeriklerin akışta, profilde ve sohbet ekranlarında görüntülenmesi ve teknik olarak işlenmesi konusunda münhasır olmayan sınırlı bir lisans tanır.',
                  },
                  {
                    title: '4. Yasaklı Kullanımlar ve Teknik Güvenlik',
                    body: 'Hizmetin altyapısını aşırı yüklemek, güvenlik kurallarını aşmaya çalışmak, yetkisiz veri toplama (scraping), zararlı yazılım veya güvensiz bağlantılar dağıtmak, başkalarının hesaplarına erişmeye teşebbüs etmek kesinlikle yasaktır.',
                  },
                  {
                    title: '5. Hizmet Sürekliliği ve Değişiklikler',
                    body: 'Orbit Sohbet; bakım, güvenlik güncellemesi veya ürün iyileştirmeleri kapsamında özellikleri güncelleme, geçici olarak durdurma veya bu koşulları revize etme hakkını saklı tutar. Önemli değişiklikler yürürlüğe girdiğinde Sürüm notları ve ilgili belge tarihleri güncellenir.',
                  },
                  {
                    title: '6. Sorumluluk Sınırı ve Fesih',
                    body: 'Kullanıcılar tarafından paylaşılan içeriklerin hukuki sorumluluğu öncelikle paylaşan kullanıcıya aittir. Koşulların ihlali halinde hesap erişimi geçici olarak kısıtlanabilir veya kalıcı olarak sonlandırılabilir. Kullanıcılar istedikleri zaman oturumu kapatabilir ve veri silme talebinde bulunabilir.',
                  },
                ].map((clause) => (
                  <div key={clause.title} className="p-4 space-y-1.5">
                    <h4 className="text-[14.5px] font-bold text-[#161322] dark:text-[#F4F3F9]">
                      {clause.title}
                    </h4>
                    <p>{clause.body}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sub-page: Hesap bilgileri */}
          {page === 'account-info' && (
            <div className="space-y-3.5">
              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] p-4 flex items-center gap-3.5">
                <Avatar name={profile.displayName} src={profile.photoURL} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="font-display text-[16px] font-bold text-[#161322] dark:text-[#F4F3F9] truncate">
                    {profile.displayName}
                  </p>
                  <p className="text-[12.5px] font-mono text-[#7A778F] dark:text-[#A4A0B9] truncate mt-0.5">
                    @{profile.username}
                  </p>
                </div>
                <span className="shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300">
                  Doğrulanmış
                </span>
              </div>

              <div className="bg-white dark:bg-[#181523] rounded-2xl border border-[#E6E6EE] dark:border-[#2A263B] divide-y divide-[#F0F0F5] dark:divide-[#252136] overflow-hidden">
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-[13.5px] text-[#7A778F] dark:text-[#A4A0B9]">Ad Soyad</span>
                  <span className="text-[14px] font-semibold truncate">{profile.displayName}</span>
                </div>
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-[13.5px] text-[#7A778F] dark:text-[#A4A0B9]">Kullanıcı adı</span>
                  <span className="text-[14px] font-mono font-semibold truncate">@{profile.username}</span>
                </div>
                {userEmail && (
                  <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                    <span className="text-[13.5px] text-[#7A778F] dark:text-[#A4A0B9]">E-posta</span>
                    <span className="text-[14px] font-medium truncate">{userEmail}</span>
                  </div>
                )}
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-[13.5px] text-[#7A778F] dark:text-[#A4A0B9]">Hesap kimliği</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(profile.uid, 'Hesap kimliği kopyalandı.')}
                    className="inline-flex items-center gap-1.5 font-mono text-[12.5px] font-medium text-[#4D4A61] dark:text-[#C4C0D6] hover:text-[#E56B2E] transition-colors cursor-pointer"
                    title="Hesap kimliğini kopyala"
                  >
                    <span>{profile.uid.slice(0, 10)}…</span>
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-[13.5px] text-[#7A778F] dark:text-[#A4A0B9]">Katılım tarihi</span>
                  <span className="text-[14px] font-medium">{joinedLabel}</span>
                </div>
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-[13.5px] text-[#7A778F] dark:text-[#A4A0B9]">Ziyaretçi kaydı</span>
                  <span className="text-[14px] font-medium">
                    {profile.profileViewsEnabled !== false ? 'Açık' : 'Kapalı'}
                  </span>
                </div>
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-[13.5px] text-[#7A778F] dark:text-[#A4A0B9]">Uygulama sürümü</span>
                  <span className="text-[14px] font-mono">v{APP_VERSION}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleExportData}
                className="w-full h-11 rounded-2xl bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] hover:bg-[#FAFAFC] dark:hover:bg-[#221E31] text-[13.5px] font-semibold text-[#161322] dark:text-[#F4F3F9] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Hesap ve ayar özetini dışa aktar (JSON)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
