import { useState, type FormEvent } from 'react';
import { AtSign, Camera, ChevronRight, Globe, Loader2, Music2, Play } from 'lucide-react';
import { getProfileLinks, normalizeLink, PROFILE_LINKS, type LinkKey } from '../lib/profileLinks';
import { updateProfileLink } from '../services/socialService';
import type { PublicProfile } from '../types';

const ICONS = { website: Globe, instagram: Camera, tiktok: Music2, youtube: Play, x: AtSign };

export function ProfileLinksList({ profile }: { profile: PublicProfile }) {
  const links = getProfileLinks(profile);
  if (links.length === 0) return null;
  return (
    <div className="flex flex-wrap justify-center gap-2 px-4 py-2">
      {links.map(({ key, label, value, href }) => {
        const Icon = ICONS[key];
        return (
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            title={label}
            className="h-8 max-w-full px-3 rounded-full border border-[#E6E6EE] bg-white text-[#1E1B2E] text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
            <span className="truncate">{key === 'website' ? value.replace('https://', '') : value}</span>
          </a>
        );
      })}
    </div>
  );
}

export function ProfileLinksEditor({
  profile,
  onProfileUpdated,
}: {
  profile: PublicProfile;
  onProfileUpdated: (next: PublicProfile) => void;
}) {
  const [editing, setEditing] = useState<LinkKey | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: FormEvent, key: LinkKey) => {
    e.preventDefault();
    const value = normalizeLink(key, draft);
    if (value === null) {
      setError(key === 'website' ? 'Geçerli bir site adresi girin.' : 'Geçerli bir kullanıcı adı girin.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateProfileLink(profile.uid, key, value);
      onProfileUpdated({ ...profile, [key]: value });
      setEditing(null);
    } catch {
      setError('Kaydedilemedi. Lütfen daha sonra tekrar deneyin.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <h2 className="px-5 sm:px-6 pt-5 pb-2 text-[13px] font-medium text-[#8A889E]">Bağlantılar</h2>
      <div className="mx-3 sm:mx-4 bg-white rounded-2xl overflow-hidden divide-y divide-[#F2F2F6] text-[#1E1B2E]">
        {PROFILE_LINKS.map(({ key, label }) => {
          const Icon = ICONS[key];
          return (
            <div key={key}>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setError(null);
                  setDraft(profile[key] ?? '');
                  setEditing(editing === key ? null : key);
                }}
                className="w-full px-4 sm:px-5 py-4 flex items-center gap-3 text-left hover:bg-[#FAFAFC] cursor-pointer"
              >
                <Icon className="w-5 h-5 shrink-0" strokeWidth={1.8} />
                <span className="text-[14px]">{label}</span>
                <span className="flex-1 min-w-0 truncate text-right text-[14px] text-[#8A889E]">
                  {profile[key] || 'Ekle'}
                </span>
                <ChevronRight className="w-4 h-4 text-[#A5A3B5] shrink-0" />
              </button>
              {editing === key && (
                <form onSubmit={(e) => void handleSave(e, key)} className="px-4 sm:px-5 pb-4">
                  <div className="flex gap-2">
                    <input
                      autoFocus
                      value={draft}
                      maxLength={200}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={key === 'website' ? 'ornek.com' : 'kullanıcı adı'}
                      aria-label={label}
                      className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#F4F4F7] text-[14px] outline-none"
                    />
                    <button
                      type="submit"
                      disabled={saving}
                      className="h-10 px-4 rounded-xl bg-[#1E1B2E] dark:bg-white text-white dark:text-[#12101A] text-sm font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Kaydet'}
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs text-[#8A889E]">Boş bırakıp kaydedersen kaldırılır.</p>
                  {error && <p className="mt-1.5 text-xs text-red-700 dark:text-red-400">{error}</p>}
                </form>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
