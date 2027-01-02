export const LIMITS = {
  UID_MIN: 1,
  UID_MAX: 128,
  EMAIL_MIN: 6,
  EMAIL_MAX: 254,
  USERNAME_MIN: 3,
  USERNAME_MAX: 24,
  DISPLAY_NAME_MIN: 2,
  DISPLAY_NAME_MAX: 60,
  BIO_MAX: 80,
  LOCATION_MAX: 60,
  PHOTO_URL_MAX: 500,
  AVATAR_DATA_MAX: 50000,
  IMAGE_DATA_MAX: 240000,
  CHAT_MESSAGE_MAX: 200000,
  POST_CONTENT_MIN: 1,
  POST_CONTENT_MAX: 600,
  PASSWORD_MIN: 6,
  PASSWORD_REGISTER_MIN: 8,
  PASSWORD_MAX: 128,
} as const;

export const PATTERNS = {
  ID: /^[a-zA-Z0-9_-]+$/,
  USERNAME: /^[a-z0-9_]+$/,
  NEW_USERNAME: /^[a-z0-9][a-z0-9_]*[a-z0-9]$/,
  EMAIL: /^[^\s@.]+(\.[^\s@.]+)*@[^\s@.]+(\.[^\s@.]+)*\.[a-zA-Z]{2,24}$/,
  HTTPS_URL: /^https:\/\/.*/,
  DATA_IMAGE_URL: /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/,
} as const;

// Common throwaway/temporary email domains blocked on new sign-ups to deter fake accounts
export const DISPOSABLE_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  '10minutemail.com',
  '10minutemail.net',
  '10minutemail.org',
  '10minemail.com',
  '20minutemail.com',
  '33mail.com',
  'anonaddy.me',
  'burnermail.io',
  'byom.de',
  'crazymailing.com',
  'deadaddress.com',
  'discard.email',
  'dispostable.com',
  'dropmail.me',
  'emailondeck.com',
  'emailfake.com',
  'fakemail.net',
  'fakeinbox.com',
  'fakemailgenerator.com',
  'filzmail.com',
  'getairmail.com',
  'getnada.com',
  'grr.la',
  'guerrillamail.biz',
  'guerrillamail.com',
  'guerrillamail.de',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'harakirimail.com',
  'inboxalias.com',
  'inboxbear.com',
  'incognitomail.com',
  'incognitomail.net',
  'incognitomail.org',
  'jetable.org',
  'koszmail.pl',
  'mail-temporaire.fr',
  'mailcatch.com',
  'maildrop.cc',
  'mailexpire.com',
  'mailforspam.com',
  'mailhazard.com',
  'mailimate.com',
  'mailinator.com',
  'mailinator.net',
  'mailinator.org',
  'mailinator2.com',
  'mailmetrash.com',
  'mailmoat.com',
  'mailnesia.com',
  'mailnull.com',
  'mailsac.com',
  'mailscrap.com',
  'mailshell.com',
  'mailsiphon.com',
  'mailtothis.com',
  'mailtrash.net',
  'mintemail.com',
  'mohmal.com',
  'mohmal.im',
  'mohmal.in',
  'mytemp.email',
  'mytrashmail.com',
  'nada.email',
  'nospamfor.us',
  'nowmymail.com',
  'objectmail.com',
  'oneoffmail.com',
  'pokemail.net',
  'proxymail.eu',
  'putthisinyourspamdatabase.com',
  'rcpt.at',
  'sharklasers.com',
  'shitmail.me',
  'spam4.me',
  'spamavert.com',
  'spambox.us',
  'spamex.com',
  'spamfree24.org',
  'spamgourmet.com',
  'spamherelots.com',
  'spamhereplease.com',
  'spamhole.com',
  'spaml.com',
  'spaml.de',
  'spamspot.com',
  'temp-mail.io',
  'temp-mail.org',
  'temp-mail.ru',
  'tempail.com',
  'tempemail.biz',
  'tempemail.co.za',
  'tempemail.com',
  'tempemail.net',
  'tempinbox.com',
  'tempmail.com',
  'tempmail.de',
  'tempmail.eu',
  'tempmail.net',
  'tempmail.org',
  'tempmail.plus',
  'tempmailo.com',
  'tempr.email',
  'throwaway.email',
  'throwawaymail.com',
  'tmail.ws',
  'tmpmail.net',
  'tmpmail.org',
  'trash-mail.at',
  'trash-mail.com',
  'trashmail.at',
  'trashmail.com',
  'trashmail.de',
  'trashmail.io',
  'trashmail.me',
  'trashmail.net',
  'trashmail.org',
  'trashymail.com',
  'wegwerfmail.de',
  'wegwerfmail.net',
  'wegwerfmail.org',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'zemail.me',
]);

// Reserved handles blocked to prevent official/admin impersonation
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  'admin',
  'administrator',
  'root',
  'owner',
  'founder',
  'kurucu',
  'mod',
  'moderator',
  'moderasyon',
  'yonetici',
  'yonetim',
  'staff',
  'orbit',
  'orbitsohbet',
  'orbitdestek',
  'orbitapp',
  'orbitadmin',
  'destek',
  'support',
  'help',
  'yardim',
  'iletisim',
  'contact',
  'sistem',
  'system',
  'official',
  'resmi',
  'verified',
  'onayli',
  'security',
  'guvenlik',
  'privacy',
  'gizlilik',
  'noreply',
  'no_reply',
  'api',
  'bot',
  'null',
  'undefined',
  'anonymous',
  'anonim',
  'test',
  'ceo',
]);

const COMMON_WEAK_PASSWORDS: ReadonlySet<string> = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '87654321',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'qwertyui',
  'abcdefgh',
  'a1b2c3d4',
  'sifre123',
  'sifre1234',
  'orbit123',
  'orbit2025',
  'orbit2026',
  'orbit2027',
  'admin123',
  'letmein1',
  'welcome1',
]);

const INVISIBLE_UNICODE_RE = /[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/;

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]/g, '');
}

export function isReservedUsername(username: string): boolean {
  return RESERVED_USERNAMES.has(username.trim().toLowerCase());
}

export function validateUsername(username: string): string | null {
  if (username.length < LIMITS.USERNAME_MIN) {
    return `Kullanıcı adı en az ${LIMITS.USERNAME_MIN} karakter olmalı.`;
  }
  if (username.length > LIMITS.USERNAME_MAX) {
    return `Kullanıcı adı en fazla ${LIMITS.USERNAME_MAX} karakter olabilir.`;
  }
  if (!PATTERNS.USERNAME.test(username)) {
    return 'Yalnızca küçük harf (a-z), rakam ve alt çizgi (_) kullanabilirsiniz.';
  }
  if (!PATTERNS.NEW_USERNAME.test(username)) {
    return 'Kullanıcı adı alt çizgi (_) ile başlayıp bitemez.';
  }
  if (username.includes('__')) {
    return 'Kullanıcı adı art arda iki alt çizgi (__) içeremez.';
  }
  if (isReservedUsername(username)) {
    return 'Bu kullanıcı adı sistem tarafından ayrılmıştır. Lütfen farklı bir ad seçin.';
  }
  return null;
}

export function validateDisplayName(name: string): string | null {
  if (INVISIBLE_UNICODE_RE.test(name)) {
    return 'Ad soyad geçersiz veya görünmez karakterler içeremez.';
  }
  const trimmed = name.trim();
  if (trimmed.length < LIMITS.DISPLAY_NAME_MIN) {
    return `Ad soyad en az ${LIMITS.DISPLAY_NAME_MIN} karakter olmalı.`;
  }
  if (trimmed.length > LIMITS.DISPLAY_NAME_MAX) {
    return `Ad soyad en fazla ${LIMITS.DISPLAY_NAME_MAX} karakter olabilir.`;
  }
  if (!/\p{L}/u.test(trimmed)) {
    return 'Ad soyad en az bir harf içermeli.';
  }
  if (/^(.)\1+$/u.test(trimmed.replace(/\s+/g, ''))) {
    return 'Lütfen gerçekçi bir görünen ad girin.';
  }
  return null;
}

export function extractEmailDomain(email: string): string {
  const trimmed = email.trim().toLowerCase();
  const atIndex = trimmed.lastIndexOf('@');
  if (atIndex === -1) return '';
  return trimmed.slice(atIndex + 1);
}

export function isDisposableEmail(email: string): boolean {
  const domain = extractEmailDomain(email);
  if (!domain) return false;
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true;
  const parts = domain.split('.');
  for (let i = 1; i < parts.length - 1; i++) {
    const parent = parts.slice(i).join('.');
    if (DISPOSABLE_EMAIL_DOMAINS.has(parent)) return true;
  }
  return false;
}

export function validateEmail(
  email: string,
  options?: { blockDisposable?: boolean },
): string | null {
  const trimmed = email.trim();
  if (trimmed.length < LIMITS.EMAIL_MIN || trimmed.length > LIMITS.EMAIL_MAX) {
    return 'Lütfen geçerli bir e-posta adresi girin.';
  }
  if (INVISIBLE_UNICODE_RE.test(trimmed) || !PATTERNS.EMAIL.test(trimmed)) {
    return 'Lütfen geçerli bir e-posta adresi girin.';
  }
  const [localPart = '', domainPart = ''] = trimmed.split('@');
  if (localPart.length === 0 || localPart.length > 64) {
    return 'Lütfen geçerli bir e-posta adresi girin.';
  }
  const domainLabels = domainPart.split('.');
  if (
    domainLabels.length < 2 ||
    domainLabels.some((label) => !label || label.startsWith('-') || label.endsWith('-'))
  ) {
    return 'Lütfen geçerli bir e-posta adresi girin.';
  }
  const shouldBlockDisposable = options?.blockDisposable ?? true;
  if (shouldBlockDisposable && isDisposableEmail(trimmed)) {
    return 'Geçici veya tek kullanımlık e-posta adresleriyle kayıt olunamaz. Lütfen kalıcı bir e-posta adresi kullanın.';
  }
  return null;
}

export function validateNewPassword(
  password: string,
  context?: { email?: string; username?: string },
): string | null {
  if (password.length < LIMITS.PASSWORD_REGISTER_MIN) {
    return `Şifre en az ${LIMITS.PASSWORD_REGISTER_MIN} karakter olmalı.`;
  }
  if (password.length > LIMITS.PASSWORD_MAX) {
    return `Şifre en fazla ${LIMITS.PASSWORD_MAX} karakter olabilir.`;
  }
  const hasLetter = /[a-zA-ZçğıöşüÇĞİÖŞÜ]/.test(password);
  const hasDigitOrSymbol = /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password);
  if (!hasLetter || !hasDigitOrSymbol) {
    return 'Şifreniz en az bir harf ve bir rakam (veya sembol) içermeli.';
  }
  const lower = password.toLowerCase();
  if (COMMON_WEAK_PASSWORDS.has(lower)) {
    return 'Bu şifre çok yaygın ve tahmin edilebilir. Lütfen daha güçlü bir şifre seçin.';
  }
  const emailPrefix = context?.email?.trim().toLowerCase().split('@')[0] ?? '';
  if (emailPrefix.length >= 4 && lower.includes(emailPrefix)) {
    return 'Şifreniz e-posta adresinizi içermemeli.';
  }
  const cleanUser = context?.username ? normalizeUsername(context.username) : '';
  if (cleanUser.length >= 4 && lower.includes(cleanUser)) {
    return 'Şifreniz kullanıcı adınızı içermemeli.';
  }
  return null;
}

export function getPasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
} {
  if (!password) return { score: 0, label: '' };
  let points = 0;
  if (password.length >= LIMITS.PASSWORD_REGISTER_MIN) points += 1;
  if (password.length >= 12) points += 1;
  if (/[a-zçğıöşü]/.test(password) && /[A-ZÇĞİÖŞÜ]/.test(password)) points += 1;
  if (/[0-9]/.test(password)) points += 1;
  if (/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password)) points += 1;
  if (COMMON_WEAK_PASSWORDS.has(password.toLowerCase())) {
    points = Math.min(points, 1);
  }
  const score = Math.min(4, Math.max(1, points)) as 1 | 2 | 3 | 4;
  const labels: Record<1 | 2 | 3 | 4, string> = {
    1: 'Zayıf',
    2: 'Orta',
    3: 'Güçlü',
    4: 'Çok güçlü',
  };
  return { score, label: labels[score] };
}

type RateLimitAction = 'login' | 'register' | 'reset';
const memoryRateMap = new Map<string, number[]>();

function readAttemptTimestamps(key: string): number[] {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
      }
    }
  } catch {
    // Fallback to in-memory map
  }
  return memoryRateMap.get(key) ?? [];
}

function writeAttemptTimestamps(key: string, values: number[]): void {
  memoryRateMap.set(key, values);
  try {
    window.sessionStorage.setItem(key, JSON.stringify(values));
  } catch {
    // Ignore storage quota errors
  }
}

export function checkAuthRateLimit(
  action: RateLimitAction,
  maxAttempts: number,
  windowMs: number,
): { allowed: boolean; retryAfterSec: number } {
  const key = `orbit_auth_rl_${action}`;
  const now = Date.now();
  const active = readAttemptTimestamps(key).filter((ts) => now - ts < windowMs);
  writeAttemptTimestamps(key, active);
  if (active.length < maxAttempts) {
    return { allowed: true, retryAfterSec: 0 };
  }
  const oldest = active[0] ?? now;
  const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
  return { allowed: false, retryAfterSec };
}

export function recordAuthAttempt(action: RateLimitAction, windowMs: number): void {
  const key = `orbit_auth_rl_${action}`;
  const now = Date.now();
  const active = readAttemptTimestamps(key).filter((ts) => now - ts < windowMs);
  active.push(now);
  writeAttemptTimestamps(key, active);
}

export function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > LIMITS.PHOTO_URL_MAX) return false;
  if (/\s|[\u0000-\u001F\u007F]/.test(trimmed)) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password || parsed.port) return false;

  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes('.')) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return false;
  }
  if (host.includes(':') || host.startsWith('[') || host.endsWith(']')) {
    return false;
  }
  // Reject raw IPv4 literals (loopback, link-local metadata, private LAN ranges)
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return false;
  }
  const labels = host.split('.');
  const tld = labels[labels.length - 1] ?? '';
  if (!/^[a-z][a-z0-9-]*$/.test(tld)) return false;
  return true;
}

export function validatePhotoUrl(url: string, maxDataLength: number = LIMITS.IMAGE_DATA_MAX): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (PATTERNS.DATA_IMAGE_URL.test(trimmed)) {
    if (trimmed.length > maxDataLength) {
      return 'Fotoğraf boyutu çok büyük. Lütfen başka bir fotoğraf seçin.';
    }
    return null;
  }
  if (trimmed.length > LIMITS.PHOTO_URL_MAX) {
    return `Görsel bağlantısı en fazla ${LIMITS.PHOTO_URL_MAX} karakter olabilir.`;
  }
  if (!isSafeExternalHttpsUrl(trimmed)) {
    return 'Lütfen geçerli bir fotoğraf seçin.';
  }
  return null;
}

export const IDENTITY_CHANGE_COOLDOWN_DAYS = 7;
export const IDENTITY_CHANGE_COOLDOWN_MS = IDENTITY_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

export interface IdentityCooldownStatus {
  canChange: boolean;
  nextAllowedAt: Date | null;
  remainingLabel: string;
}

export function getIdentityChangeCooldown(
  lastChanged: { toDate?: () => Date; toMillis?: () => number } | null | undefined,
  nowMs: number = Date.now(),
): IdentityCooldownStatus {
  if (!lastChanged) {
    return { canChange: true, nextAllowedAt: null, remainingLabel: '' };
  }
  const lastMs =
    typeof lastChanged.toMillis === 'function'
      ? lastChanged.toMillis()
      : typeof lastChanged.toDate === 'function'
        ? lastChanged.toDate().getTime()
        : NaN;
  if (!Number.isFinite(lastMs)) {
    return { canChange: true, nextAllowedAt: null, remainingLabel: '' };
  }

  const nextMs = lastMs + IDENTITY_CHANGE_COOLDOWN_MS;
  const remainingMs = nextMs - nowMs;
  if (remainingMs <= 0) {
    return { canChange: true, nextAllowedAt: null, remainingLabel: '' };
  }

  const totalMinutes = Math.max(1, Math.ceil(remainingMs / 60000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  let remainingLabel: string;
  if (days > 0) {
    remainingLabel = hours > 0 ? `${days} gün ${hours} saat` : `${days} gün`;
  } else if (hours > 0) {
    remainingLabel = minutes > 0 ? `${hours} saat ${minutes} dakika` : `${hours} saat`;
  } else {
    remainingLabel = `${minutes} dakika`;
  }

  return {
    canChange: false,
    nextAllowedAt: new Date(nextMs),
    remainingLabel,
  };
}
