export const LIMITS = {
  UID_MIN: 1,
  UID_MAX: 128,
  EMAIL_MIN: 3,
  EMAIL_MAX: 254,
  USERNAME_MIN: 3,
  USERNAME_MAX: 24,
  DISPLAY_NAME_MIN: 2,
  DISPLAY_NAME_MAX: 60,
  BIO_MAX: 240,
  LOCATION_MAX: 60,
  PHOTO_URL_MAX: 500,
  AVATAR_DATA_MAX: 50000,
  IMAGE_DATA_MAX: 240000,
  CHAT_MESSAGE_MAX: 200000,
  POST_CONTENT_MIN: 1,
  POST_CONTENT_MAX: 600,
  PASSWORD_MIN: 6,
} as const;

export const PATTERNS = {
  ID: /^[a-zA-Z0-9_-]+$/,
  USERNAME: /^[a-z0-9_]+$/,
  EMAIL: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  HTTPS_URL: /^https:\/\/.*/,
  DATA_IMAGE_URL: /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/,
} as const;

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
  return null;
}

export function validateDisplayName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length < LIMITS.DISPLAY_NAME_MIN) {
    return `Ad soyad en az ${LIMITS.DISPLAY_NAME_MIN} karakter olmalı.`;
  }
  if (trimmed.length > LIMITS.DISPLAY_NAME_MAX) {
    return `Ad soyad en fazla ${LIMITS.DISPLAY_NAME_MAX} karakter olabilir.`;
  }
  return null;
}

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!PATTERNS.EMAIL.test(trimmed) || trimmed.length > LIMITS.EMAIL_MAX) {
    return 'Lütfen geçerli bir e-posta adresi girin.';
  }
  return null;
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

