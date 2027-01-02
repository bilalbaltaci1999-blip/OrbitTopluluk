export type BubbleThemeId = 'indigo' | 'blue' | 'rose' | 'emerald' | 'dark';
export type WallpaperId = 'white' | 'lavender' | 'cream' | 'night';
export type AlertSoundId = 'default' | 'soft' | 'silent';

export interface ChatPrefs {
  bubble: BubbleThemeId;
  wallpaper: WallpaperId;
  alertSound: AlertSoundId;
  muteMessages: boolean;
  muteCalls: boolean;
  pinned: boolean;
  blocked: boolean;
}

export const DEFAULT_CHAT_PREFS: ChatPrefs = {
  bubble: 'indigo',
  wallpaper: 'white',
  alertSound: 'default',
  muteMessages: false,
  muteCalls: false,
  pinned: false,
  blocked: false,
};

export const BUBBLE_THEMES: Array<{
  id: BubbleThemeId;
  label: string;
  swatchClass: string;
  bubbleClass: string;
}> = [
  {
    id: 'indigo',
    label: 'Mor',
    swatchClass: 'bg-[#7C5CFF]',
    bubbleClass: 'bg-[#7C5CFF] text-white',
  },
  {
    id: 'blue',
    label: 'Mavi',
    swatchClass: 'bg-[#2563EB]',
    bubbleClass: 'bg-[#2563EB] text-white',
  },
  {
    id: 'rose',
    label: 'Gül',
    swatchClass: 'bg-[#FE2C55]',
    bubbleClass: 'bg-[#FE2C55] text-white',
  },
  {
    id: 'emerald',
    label: 'Zümrüt',
    swatchClass: 'bg-[#059669]',
    bubbleClass: 'bg-[#059669] text-white',
  },
  {
    id: 'dark',
    label: 'Gece',
    swatchClass: 'bg-[#1E1B2E] dark:bg-[#463F63]',
    bubbleClass: 'bg-[#1E1B2E] dark:bg-[#3A3354] text-white',
  },
];

export const WALLPAPER_OPTIONS: Array<{
  id: WallpaperId;
  label: string;
  swatchClass: string;
  bgClass: string;
  isDark: boolean;
}> = [
  {
    id: 'white',
    label: 'Varsayılan',
    swatchClass: 'bg-white dark:bg-[#191625] border border-[#E0E0EA] dark:border-[#3A354E]',
    bgClass: 'bg-white dark:bg-[#0F0D16]',
    isDark: false,
  },
  {
    id: 'lavender',
    label: 'Lavanta',
    swatchClass: 'bg-[#F3F1FA] dark:bg-[#241D40] border border-[#DFD8F5] dark:border-[#42366E]',
    bgClass: 'bg-[#F3F1FA] dark:bg-[#161227]',
    isDark: false,
  },
  {
    id: 'cream',
    label: 'Krem',
    swatchClass: 'bg-[#FBF8F3] dark:bg-[#2A2218] border border-[#EAE2D4] dark:border-[#4A3B28]',
    bgClass: 'bg-[#FBF8F3] dark:bg-[#1A1510]',
    isDark: false,
  },
  {
    id: 'night',
    label: 'Gece',
    swatchClass: 'bg-[#12101A] border border-[#2C283B]',
    bgClass: 'bg-[#12101A]',
    isDark: true,
  },
];

export const ALERT_SOUND_OPTIONS: Array<{ id: AlertSoundId; label: string }> = [
  { id: 'default', label: 'Varsayılan' },
  { id: 'soft', label: 'Yumuşak' },
  { id: 'silent', label: 'Sessiz' },
];

export const GREETING_CARDS = [
  { id: 'hi', emoji: '👋', label: 'Selam!', text: '👋 Selam! Nasılsın?' },
  { id: 'congrats', emoji: '🎉', label: 'Tebrikler', text: '🎉 Tebrikler! Harika haber.' },
  { id: 'heart', emoji: '❤️', label: 'Teşekkürler', text: '❤️ Çok teşekkür ederim!' },
  { id: 'cake', emoji: '🎂', label: 'İyi ki doğdun', text: '🎂 İyi ki doğdun, nice mutlu yıllara!' },
  { id: 'fire', emoji: '🔥', label: 'Süper', text: '🔥 Bu gerçekten harika olmuş!' },
  { id: 'star', emoji: '✨', label: 'Bol şans', text: '✨ Sana bol şans diliyorum!' },
];

export const QUICK_EMOJIS = ['😀', '😂', '❤️', '🔥', '👏', '🙏', '🎉', '😍', '🤝', '✨', '👌', '😅'];

function storageKey(uid: string): string {
  return `orbit_chat_prefs_${uid}`;
}

export function loadAllChatPrefs(uid: string): Record<string, ChatPrefs> {
  try {
    const raw = localStorage.getItem(storageKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, ChatPrefs>) : {};
  } catch {
    return {};
  }
}

export function loadChatPrefs(uid: string, chatId: string): ChatPrefs {
  const all = loadAllChatPrefs(uid);
  return { ...DEFAULT_CHAT_PREFS, ...(all[chatId] ?? {}) };
}

export function saveChatPrefs(uid: string, chatId: string, next: ChatPrefs): void {
  try {
    const all = loadAllChatPrefs(uid);
    all[chatId] = next;
    localStorage.setItem(storageKey(uid), JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

export function getBubbleTheme(id: BubbleThemeId) {
  return BUBBLE_THEMES.find((t) => t.id === id) ?? BUBBLE_THEMES[0];
}

export function getWallpaperOption(id: WallpaperId) {
  return WALLPAPER_OPTIONS.find((w) => w.id === id) ?? WALLPAPER_OPTIONS[0];
}
