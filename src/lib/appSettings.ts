export type AppearanceMode = 'system' | 'light' | 'dark';
export type MessageRequestPolicy = 'everyone' | 'following' | 'none';

export interface NotificationSettings {
  likes: boolean;
  comments: boolean;
  follows: boolean;
  messages: boolean;
  stories: boolean;
  sound: boolean;
}

export interface LocalRatingFeedback {
  stars: number;
  note: string;
  updatedAt: string;
}

export interface LocalBugReport {
  id: string;
  category: string;
  message: string;
  createdAt: string;
}

export interface AppSettings {
  appearance: AppearanceMode;
  liteMode: boolean;
  haptics: boolean;
  showOnline: boolean;
  messageRequests: MessageRequestPolicy;
  mutedWords: string[];
  notInterestedPostIds: string[];
  notifications: NotificationSettings;
  rating: LocalRatingFeedback | null;
  recentReports: LocalBugReport[];
}

export const APP_VERSION = '1.4.0';
export const SUPPORT_EMAIL = 'orbitdestek@gmail.com';
export const SETTINGS_UPDATED_EVENT = 'orbit:settings-updated';

const LAST_APPEARANCE_KEY = 'orbit_last_appearance';
const LAST_LITE_MODE_KEY = 'orbit_last_lite_mode';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  appearance: 'system',
  liteMode: false,
  haptics: true,
  showOnline: true,
  messageRequests: 'everyone',
  mutedWords: [],
  notInterestedPostIds: [],
  notifications: {
    likes: true,
    comments: true,
    follows: true,
    messages: true,
    stories: true,
    sound: true,
  },
  rating: null,
  recentReports: [],
};

function getSettingsKey(uid: string): string {
  return `orbit_app_settings_${uid}`;
}

function normalizeStringArray(value: unknown, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase('tr-TR');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
    if (out.length >= maxLen) break;
  }
  return out;
}

function normalizeSettings(raw: Partial<AppSettings> | null | undefined): AppSettings {
  const appearance: AppearanceMode =
    raw?.appearance === 'light' || raw?.appearance === 'dark' || raw?.appearance === 'system'
      ? raw.appearance
      : 'system';

  const messageRequests: MessageRequestPolicy =
    raw?.messageRequests === 'everyone' ||
    raw?.messageRequests === 'following' ||
    raw?.messageRequests === 'none'
      ? raw.messageRequests
      : 'everyone';

  const notifRaw = raw?.notifications;
  const notifications: NotificationSettings = {
    likes: typeof notifRaw?.likes === 'boolean' ? notifRaw.likes : true,
    comments: typeof notifRaw?.comments === 'boolean' ? notifRaw.comments : true,
    follows: typeof notifRaw?.follows === 'boolean' ? notifRaw.follows : true,
    messages: typeof notifRaw?.messages === 'boolean' ? notifRaw.messages : true,
    stories: typeof notifRaw?.stories === 'boolean' ? notifRaw.stories : true,
    sound: typeof notifRaw?.sound === 'boolean' ? notifRaw.sound : true,
  };

  const ratingRaw = raw?.rating;
  const rating: LocalRatingFeedback | null =
    ratingRaw &&
    typeof ratingRaw.stars === 'number' &&
    ratingRaw.stars >= 1 &&
    ratingRaw.stars <= 5 &&
    typeof ratingRaw.updatedAt === 'string'
      ? {
          stars: Math.round(ratingRaw.stars),
          note: typeof ratingRaw.note === 'string' ? ratingRaw.note.slice(0, 400) : '',
          updatedAt: ratingRaw.updatedAt,
        }
      : null;

  const recentReports: LocalBugReport[] = Array.isArray(raw?.recentReports)
    ? raw.recentReports
        .filter(
          (item): item is LocalBugReport =>
            Boolean(item) &&
            typeof item.id === 'string' &&
            typeof item.category === 'string' &&
            typeof item.message === 'string' &&
            typeof item.createdAt === 'string',
        )
        .slice(0, 10)
    : [];

  return {
    appearance,
    liteMode: typeof raw?.liteMode === 'boolean' ? raw.liteMode : false,
    haptics: typeof raw?.haptics === 'boolean' ? raw.haptics : true,
    showOnline: typeof raw?.showOnline === 'boolean' ? raw.showOnline : true,
    messageRequests,
    mutedWords: normalizeStringArray(raw?.mutedWords, 50),
    notInterestedPostIds: normalizeStringArray(raw?.notInterestedPostIds, 200),
    notifications,
    rating,
    recentReports,
  };
}

export function loadAppSettings(uid: string): AppSettings {
  if (typeof window === 'undefined' || !uid) {
    return {
      ...DEFAULT_APP_SETTINGS,
      notifications: { ...DEFAULT_APP_SETTINGS.notifications },
    };
  }
  try {
    const raw = window.localStorage.getItem(getSettingsKey(uid));
    if (!raw) {
      return {
        ...DEFAULT_APP_SETTINGS,
        notifications: { ...DEFAULT_APP_SETTINGS.notifications },
      };
    }
    return normalizeSettings(JSON.parse(raw) as Partial<AppSettings>);
  } catch {
    return {
      ...DEFAULT_APP_SETTINGS,
      notifications: { ...DEFAULT_APP_SETTINGS.notifications },
    };
  }
}

export function resolveEffectiveTheme(appearance: AppearanceMode): 'light' | 'dark' {
  if (appearance === 'dark' || appearance === 'light') return appearance;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function applyAppSettingsToDocument(settings: Pick<AppSettings, 'appearance' | 'liteMode'>): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const resolvedTheme = resolveEffectiveTheme(settings.appearance);

  root.classList.toggle('dark', resolvedTheme === 'dark');
  root.setAttribute('data-theme', resolvedTheme);
  root.setAttribute('data-appearance', settings.appearance);
  root.classList.toggle('orbit-lite-mode', settings.liteMode);
  root.style.colorScheme = resolvedTheme;

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolvedTheme === 'dark' ? '#0F0D16' : '#F5F5F9');
  }

  try {
    window.localStorage.setItem(LAST_APPEARANCE_KEY, settings.appearance);
    window.localStorage.setItem(LAST_LITE_MODE_KEY, settings.liteMode ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export function bootstrapThemeFromLastSession(): void {
  if (typeof window === 'undefined') return;
  try {
    const appearanceRaw = window.localStorage.getItem(LAST_APPEARANCE_KEY);
    const liteRaw = window.localStorage.getItem(LAST_LITE_MODE_KEY);
    const appearance: AppearanceMode =
      appearanceRaw === 'light' || appearanceRaw === 'dark' || appearanceRaw === 'system'
        ? appearanceRaw
        : 'system';
    applyAppSettingsToDocument({ appearance, liteMode: liteRaw === '1' });
  } catch {
    // Ignore storage errors
  }
}

export function saveAppSettings(uid: string, patch: Partial<AppSettings>): AppSettings {
  const current = loadAppSettings(uid);
  const next = normalizeSettings({
    ...current,
    ...patch,
    notifications: patch.notifications
      ? { ...current.notifications, ...patch.notifications }
      : current.notifications,
  });

  if (typeof window !== 'undefined' && uid) {
    try {
      window.localStorage.setItem(getSettingsKey(uid), JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    applyAppSettingsToDocument(next);
    window.dispatchEvent(
      new CustomEvent(SETTINGS_UPDATED_EVENT, {
        detail: { uid, settings: next },
      }),
    );
  }
  return next;
}

export function addNotInterestedPost(uid: string, postId: string): AppSettings {
  const current = loadAppSettings(uid);
  const nextIds = Array.from(new Set([postId, ...current.notInterestedPostIds])).slice(0, 200);
  return saveAppSettings(uid, { notInterestedPostIds: nextIds });
}

export function removeNotInterestedPost(uid: string, postId: string): AppSettings {
  const current = loadAppSettings(uid);
  return saveAppSettings(uid, {
    notInterestedPostIds: current.notInterestedPostIds.filter((id) => id !== postId),
  });
}

export function clearNotInterestedPosts(uid: string): AppSettings {
  return saveAppSettings(uid, { notInterestedPostIds: [] });
}

export function triggerHaptic(enabled: boolean, pattern: number | number[] = 12): void {
  if (!enabled || typeof navigator === 'undefined') return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported vibration APIs
  }
}

export function clearSafeLocalCaches(uid: string): number {
  if (typeof window === 'undefined' || !uid) return 0;
  let removed = 0;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (
        key === `orbit_story_drafts_${uid}` ||
        key.startsWith(`orbit_hidden_msgs_${uid}_`) ||
        key.startsWith(`orbit_msg_style_${uid}_`)
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
      removed += 1;
    }
  } catch {
    // Ignore storage errors
  }
  return removed;
}

export function getAppearanceLabel(mode: AppearanceMode): string {
  switch (mode) {
    case 'light':
      return 'Açık';
    case 'dark':
      return 'Karanlık';
    default:
      return 'Sistem';
  }
}

export function getMessageRequestLabel(policy: MessageRequestPolicy): string {
  switch (policy) {
    case 'following':
      return 'Takip ettiklerim';
    case 'none':
      return 'Kapalı';
    default:
      return 'Herkes';
  }
}

export function getNotificationsSummary(n: NotificationSettings): string {
  const flags = [n.likes, n.comments, n.follows, n.messages, n.stories];
  const onCount = flags.filter(Boolean).length;
  if (onCount === 0) return 'Kapalı';
  if (onCount === flags.length) return n.sound ? 'Açık' : 'Sessiz';
  return `${onCount}/5 açık`;
}

export function contentMatchesMutedWords(content: string, mutedWords: string[]): boolean {
  if (!mutedWords.length || !content) return false;
  const normalizedContent = content.toLocaleLowerCase('tr-TR');
  for (const word of mutedWords) {
    const token = word.trim().toLocaleLowerCase('tr-TR');
    if (token && normalizedContent.includes(token)) return true;
  }
  return false;
}
