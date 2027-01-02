import type { PublicProfile } from '../types';

export type LinkKey = 'website' | 'instagram' | 'tiktok' | 'youtube' | 'x';

export const PROFILE_LINKS: Array<{ key: LinkKey; label: string; base: string }> = [
  { key: 'website', label: 'Web sitesi', base: '' },
  { key: 'instagram', label: 'Instagram', base: 'https://instagram.com/' },
  { key: 'tiktok', label: 'TikTok', base: 'https://tiktok.com/@' },
  { key: 'youtube', label: 'YouTube', base: 'https://youtube.com/@' },
  { key: 'x', label: 'X', base: 'https://x.com/' },
];

const HANDLE = /^[A-Za-z0-9._-]{1,50}$/;
const WEBSITE = /^https:\/\/[^\s/?#@:]+\.[a-zA-Z][a-zA-Z0-9-]*([/?#]\S*)?$/;

/** Kaydedilecek değeri döndürür; boş dize bağlantıyı kaldırır, null geçersizdir. */
export function normalizeLink(key: LinkKey, raw: string): string | null {
  let value = raw.trim();
  if (!value) return '';
  if (key === 'website') {
    if (!/^[a-z]+:\/\//i.test(value)) value = `https://${value}`;
    return value.length <= 200 && WEBSITE.test(value) ? value : null;
  }
  // Tam profil adresi yapıştırılırsa yalnızca kullanıcı adını al
  value = value
    .replace(/^(https?:\/\/)?(www\.)?(instagram|tiktok|youtube|x|twitter)\.com\//i, '')
    .replace(/^@/, '')
    .replace(/[/?#].*$/, '');
  return HANDLE.test(value) ? value : null;
}

export function getProfileLinks(profile: PublicProfile) {
  return PROFILE_LINKS.flatMap(({ key, label, base }) => {
    const value = profile[key];
    if (!value || normalizeLink(key, value) !== value) return [];
    return [{ key, label, value, href: base + value }];
  });
}
