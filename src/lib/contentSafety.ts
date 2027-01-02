export type SafetyActionKind = 'post' | 'comment' | 'chat' | 'story';

export class SafetyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SafetyError';
  }
}

export interface RuntimeSafetyConfig {
  postingOpen: boolean;
  messagingOpen: boolean;
  slowModeSeconds: number;
  isAdmin: boolean;
  isMuted: boolean;
}

const DEFAULT_RUNTIME_CONFIG: RuntimeSafetyConfig = {
  postingOpen: true,
  messagingOpen: true,
  slowModeSeconds: 0,
  isAdmin: false,
  isMuted: false,
};

let runtimeConfig: RuntimeSafetyConfig = { ...DEFAULT_RUNTIME_CONFIG };

export function setRuntimeSafetyConfig(patch: Partial<RuntimeSafetyConfig>): void {
  const rawSlow = patch.slowModeSeconds ?? runtimeConfig.slowModeSeconds;
  const clampedSlow = Number.isFinite(rawSlow)
    ? Math.max(0, Math.min(300, Math.round(rawSlow)))
    : 0;
  runtimeConfig = {
    postingOpen: patch.postingOpen ?? runtimeConfig.postingOpen,
    messagingOpen: patch.messagingOpen ?? runtimeConfig.messagingOpen,
    slowModeSeconds: clampedSlow,
    isAdmin: patch.isAdmin ?? runtimeConfig.isAdmin,
    isMuted: patch.isMuted ?? runtimeConfig.isMuted,
  };
}

export function resetRuntimeSafetyConfig(): void {
  runtimeConfig = { ...DEFAULT_RUNTIME_CONFIG };
}

export function getRuntimeSafetyConfig(): RuntimeSafetyConfig {
  return runtimeConfig;
}

// High-risk URL shorteners / IP loggers frequently abused for phishing and tracking
const BLOCKED_LINK_HOSTS = new Set([
  'bit.ly',
  'bitly.com',
  'tinyurl.com',
  'cutt.ly',
  'is.gd',
  'v.gd',
  'rb.gy',
  't.ly',
  'shorturl.at',
  'tiny.cc',
  'ow.ly',
  'rebrand.ly',
  'grabify.link',
  'iplogger.org',
  'iplogger.com',
  'iplogger.ru',
  '2no.co',
  'blasze.tk',
  'blasze.com',
  'ps3cfw.com',
  'yip.su',
  'ezstat.ru',
  'bmwforum.co',
  'free-nitro.com',
  'discord-nitro.com',
  'discordgift.site',
  'dlscord.com',
  'steamcommunlty.com',
  'rnicrosoft.com',
]);

// Invisible / bidi override characters commonly used to spoof links or bypass filters
const BIDI_SPOOF_RE = /[\u202A-\u202E\u2066-\u2069]/;

// Dangerous URL schemes
const DANGEROUS_SCHEME_RE = /\b(javascript|vbscript|file)\s*:|data\s*:\s*text\/html/i;

// URL matcher for http(s), www., or IP-literal links
const URL_EXTRACT_RE = /\b(?:https?:\/\/[^\s<>'"]+|www\.[^\s<>'"]+)/gi;

// Plain domain/hostname matcher for known risky hosts mentioned without scheme
const BARE_DOMAIN_RE = /\b([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?:\/[^\s<>'"]*)?/gi;

// Known phishing / social-engineering patterns in Turkish & English
const PHISHING_TEXT_PATTERNS: RegExp[] = [
  /(?:şifreni|sifreni|parolanı|parolani|doğrulama kodunu|dogrulama kodunu|sms kodunu)\s+(?:bana\s+)?(?:gönder|gonder|yaz|paylaş|paylas|ilet)/i,
  /(?:bedava|ücretsiz|ucretsiz)\s+(?:nitro|takipçi|takipci|robux|uc|elmas|kredi)\s+(?:al|kazan|link|tıkla|tikla)/i,
  /(?:hesabın|hesabin)\s+(?:kapatılacak|kapatilacak|askıya\s+alınacak|askiya\s+alinacak).*?(?:tıkla|tikla|giriş|giris|doğrula|dogrula)/i,
  /(?:send|share|give)\s+(?:me\s+)?your\s+(?:password|verification\s+code|otp)/i,
  /(?:orbit\s*destek|admin\s*ekibi).{0,40}(?:şifre|sifre|kod|kart\s*bilgi)/i,
];

const SPAM_REPEAT_CHAR_RE = /([^\s])\1{29,}/u;
const MENTION_RE = /(?:^|\s)@[a-z0-9_]{2,24}/gi;

const IPV4_HOST_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;

function extractNormalizedHost(rawUrl: string): {
  host: string;
  hasUserInfo: boolean;
  isInsecureHttp: boolean;
  rawPath: string;
} | null {
  const candidate = rawUrl.startsWith('www.') ? `https://${rawUrl}` : rawUrl;
  try {
    const parsed = new URL(candidate);
    return {
      host: parsed.hostname.toLowerCase().replace(/\.$/, ''),
      hasUserInfo: Boolean(parsed.username || parsed.password),
      isInsecureHttp: parsed.protocol === 'http:',
      rawPath: `${parsed.pathname}${parsed.search}`.toLowerCase(),
    };
  } catch {
    return null;
  }
}

function isBlockedHost(host: string): boolean {
  if (!host) return false;
  if (BLOCKED_LINK_HOSTS.has(host)) return true;
  const parts = host.split('.');
  for (let i = 1; i < parts.length - 1; i++) {
    const parent = parts.slice(i).join('.');
    if (BLOCKED_LINK_HOSTS.has(parent)) return true;
  }
  return false;
}

function looksLikePhishingPath(rawPath: string): boolean {
  return /(login|signin|verify|account-check|reset-pass|dogrula|giris-yap|sifre-yenile|free-?nitro|gift-?nitro|claim-?reward)/i.test(
    rawPath,
  );
}

/**
 * Validates user-generated text against phishing URLs, IP loggers, bidi spoofing,
 * credential-harvesting scams, and excessive spam formatting.
 */
export function checkContentSafety(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  if (BIDI_SPOOF_RE.test(trimmed)) {
    return 'Metinde güvenlik nedeniyle izin verilmeyen gizli yönlendirme karakterleri var.';
  }

  if (DANGEROUS_SCHEME_RE.test(trimmed)) {
    return 'Bu tür bağlantılara güvenlik nedeniyle izin verilmiyor.';
  }

  if (SPAM_REPEAT_CHAR_RE.test(trimmed)) {
    return 'Aynı karakterin aşırı tekrarlanmasına spam koruması nedeniyle izin verilmiyor.';
  }

  const mentions = trimmed.match(MENTION_RE) ?? [];
  if (mentions.length > 8) {
    return 'Tek bir paylaşımda en fazla 8 kullanıcı etiketlenebilir.';
  }

  for (const pattern of PHISHING_TEXT_PATTERNS) {
    if (pattern.test(trimmed)) {
      return 'Şüpheli hesap/şifre toplama veya dolandırıcılık ifadesi algılandığı için gönderim engellendi.';
    }
  }

  const urls = trimmed.match(URL_EXTRACT_RE) ?? [];
  for (const rawUrl of urls) {
    const info = extractNormalizedHost(rawUrl);
    if (!info) continue;

    if (info.hasUserInfo) {
      return 'Yanıltıcı kullanıcı bilgisi içeren bağlantılara (@ içeren URL) izin verilmiyor.';
    }

    if (IPV4_HOST_RE.test(info.host)) {
      return 'Doğrudan IP adresine giden bağlantılara güvenlik nedeniyle izin verilmiyor.';
    }

    if (info.host.includes('xn--')) {
      return 'Sahte alan adı riski taşıyan (punycode) bağlantılara izin verilmiyor.';
    }

    if (isBlockedHost(info.host)) {
      return `Şüpheli kısaltılmış veya takip amaçlı bağlantı engellendi (${info.host}). Lütfen doğrudan orijinal adresi paylaşın.`;
    }

    if (info.isInsecureHttp && looksLikePhishingPath(info.rawPath)) {
      return 'Güvensiz (http://) giriş veya doğrulama bağlantıları güvenlik nedeniyle engellendi.';
    }
  }

  // Also catch bare risky domains (e.g. "grabify.link/abc" without https://)
  let bareMatch: RegExpExecArray | null;
  BARE_DOMAIN_RE.lastIndex = 0;
  while ((bareMatch = BARE_DOMAIN_RE.exec(trimmed)) !== null) {
    const host = (bareMatch[1] ?? '').toLowerCase();
    if (isBlockedHost(host)) {
      return `Şüpheli kısaltılmış veya takip amaçlı bağlantı engellendi (${host}). Lütfen doğrudan orijinal adresi paylaşın.`;
    }
    if (host.includes('xn--')) {
      return 'Sahte alan adı riski taşıyan (punycode) bağlantılara izin verilmiyor.';
    }
  }

  return null;
}

interface ActionRule {
  maxCount: number;
  windowMs: number;
  minGapMs: number;
  duplicateWindowMs: number;
  maxDuplicates: number;
  label: string;
}

const ACTION_RULES: Record<SafetyActionKind, ActionRule> = {
  post: {
    maxCount: 4,
    windowMs: 60_000,
    minGapMs: 4_000,
    duplicateWindowMs: 120_000,
    maxDuplicates: 1,
    label: 'gönderi',
  },
  comment: {
    maxCount: 8,
    windowMs: 60_000,
    minGapMs: 2_000,
    duplicateWindowMs: 60_000,
    maxDuplicates: 1,
    label: 'yorum',
  },
  chat: {
    maxCount: 15,
    windowMs: 30_000,
    minGapMs: 600,
    duplicateWindowMs: 20_000,
    maxDuplicates: 2,
    label: 'mesaj',
  },
  story: {
    maxCount: 3,
    windowMs: 120_000,
    minGapMs: 10_000,
    duplicateWindowMs: 180_000,
    maxDuplicates: 1,
    label: 'hikâye',
  },
};

interface ActionLogEntry {
  ts: number;
  sig: string;
}

const STORAGE_PREFIX = 'orbit_safety_rl_v1_';
const memoryLogs = new Map<SafetyActionKind, ActionLogEntry[]>();

function normalizeSignature(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 120);
}

function readActionLogs(kind: SafetyActionKind, now: number): ActionLogEntry[] {
  const rule = ACTION_RULES[kind];
  const keepAfter = now - Math.max(rule.windowMs, rule.duplicateWindowMs, runtimeConfig.slowModeSeconds * 1000, 60_000);
  let entries: ActionLogEntry[] = memoryLogs.get(kind) ?? [];

  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(`${STORAGE_PREFIX}${kind}`);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          entries = parsed.filter(
            (item): item is ActionLogEntry =>
              typeof item === 'object' &&
              item !== null &&
              typeof (item as ActionLogEntry).ts === 'number' &&
              typeof (item as ActionLogEntry).sig === 'string',
          );
        }
      }
    } catch {
      // Fallback to in-memory log when sessionStorage is unavailable
    }
  }

  return entries.filter((item) => item.ts > keepAfter);
}

function writeActionLogs(kind: SafetyActionKind, entries: ActionLogEntry[]): void {
  const trimmed = entries.slice(-40);
  memoryLogs.set(kind, trimmed);
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(`${STORAGE_PREFIX}${kind}`, JSON.stringify(trimmed));
    } catch {
      // Best effort
    }
  }
}

/**
 * Enforces runtime mute/emergency toggles, content safety checks, slow mode,
 * sliding-window rate limits, and duplicate-spam suppression.
 * Throws `SafetyError` with a user-facing Turkish message when blocked.
 */
export function assertActionAllowed(kind: SafetyActionKind, text: string): void {
  if (!runtimeConfig.isAdmin) {
    if (runtimeConfig.isMuted) {
      throw new SafetyError(
        'Hesabınız moderasyon tarafından geçici olarak susturuldu. Paylaşım ve mesaj gönderemezsiniz.',
      );
    }

    if (kind === 'chat' && !runtimeConfig.messagingOpen) {
      throw new SafetyError('Sohbet mesajlaşması güvenlik/bakım nedeniyle geçici olarak durduruldu.');
    }

    if ((kind === 'post' || kind === 'comment' || kind === 'story') && !runtimeConfig.postingOpen) {
      throw new SafetyError('Yeni gönderi, yorum ve hikâye paylaşımları geçici olarak durduruldu.');
    }
  }

  const contentError = checkContentSafety(text);
  if (contentError) {
    throw new SafetyError(contentError);
  }

  // Admins bypass slow mode and duplicate throttling
  if (runtimeConfig.isAdmin) return;

  const now = Date.now();
  const rule = ACTION_RULES[kind];
  const logs = readActionLogs(kind, now);

  const effectiveGapMs = Math.max(rule.minGapMs, runtimeConfig.slowModeSeconds * 1000);
  const last = logs[logs.length - 1];
  if (last && now - last.ts < effectiveGapMs) {
    const waitSec = Math.max(1, Math.ceil((effectiveGapMs - (now - last.ts)) / 1000));
    throw new SafetyError(
      runtimeConfig.slowModeSeconds > 0
        ? `Yavaş mod aktif. Yeni ${rule.label} göndermek için ${waitSec} saniye bekleyin.`
        : `Çok hızlı işlem yapıyorsunuz. Yeni ${rule.label} göndermek için ${waitSec} saniye bekleyin.`,
    );
  }

  const inWindow = logs.filter((entry) => now - entry.ts < rule.windowMs);
  if (inWindow.length >= rule.maxCount) {
    const oldest = inWindow[0];
    const waitSec = Math.max(1, Math.ceil((rule.windowMs - (now - oldest.ts)) / 1000));
    throw new SafetyError(
      `Kısa sürede çok fazla ${rule.label} gönderdiniz. Lütfen ${waitSec} saniye sonra tekrar deneyin.`,
    );
  }

  const sig = normalizeSignature(text);
  if (sig.length >= 6) {
    const dupes = logs.filter(
      (entry) => entry.sig === sig && now - entry.ts < rule.duplicateWindowMs,
    );
    if (dupes.length >= rule.maxDuplicates) {
      throw new SafetyError(
        `Aynı ${rule.label} içeriğini art arda paylaşamazsınız. Lütfen biraz bekleyin veya metni değiştirin.`,
      );
    }
  }
}

export function recordSafeAction(kind: SafetyActionKind, text: string): void {
  const now = Date.now();
  const logs = readActionLogs(kind, now);
  logs.push({ ts: now, sig: normalizeSignature(text) });
  writeActionLogs(kind, logs);
}
