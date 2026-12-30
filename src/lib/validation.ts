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
  if (!PATTERNS.HTTPS_URL.test(trimmed)) {
    return 'Lütfen geçerli bir fotoğraf seçin.';
  }
  return null;
}
