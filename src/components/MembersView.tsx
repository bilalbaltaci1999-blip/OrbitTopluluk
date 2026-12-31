import { useEffect, useState } from 'react';
import { AlertCircle, Search, X } from 'lucide-react';
import { mapFirestoreError } from '../lib/firestoreErrors';
import { fetchPublicMembers } from '../services/socialService';
import type { PublicProfile } from '../types';
import { Avatar } from './Avatar';

export function MembersView({ currentUserId }: { currentUserId: string }) {
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const list = await fetchPublicMembers();
        if (active) setMembers(list);
      } catch (err) {
        if (active) {
          setError(
            mapFirestoreError(
              err,
              'Üyeler yüklenirken bir bağlantı sorunu oluştu. Lütfen tekrar deneyin.',
            ),
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [retryTick]);

  const filtered = members.filter((m) => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    if (!q) return true;
    return (
      m.displayName.toLocaleLowerCase('tr-TR').includes(q) ||
      m.username.toLocaleLowerCase('tr-TR').includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E6E6EE] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-[#1E1B2E]">Topluluk</h1>
          <p className="text-[13px] text-[#6B6880]">Orbit Sohbet&apos;teki doğrulanmış üyeler</p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-[#9896A8] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="İsim veya kullanıcı adı..."
            className="w-full h-10 pl-9 pr-9 text-sm bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl text-[#1E1B2E] placeholder:text-[#9896A8] focus:outline-none focus:bg-white focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Aramayı temizle"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-[#8A889E] hover:bg-[#EBEBF2] hover:text-[#1E1B2E] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-[#E6E6EE] rounded-2xl p-8 text-center text-[13px] text-[#6B6880]">
          Üyeler yükleniyor...
        </div>
      ) : error ? (
        <div className="bg-white border border-red-200 rounded-2xl p-8 text-center space-y-3">
          <AlertCircle className="w-5 h-5 text-red-600 mx-auto" />
          <p className="text-[13px] text-red-800">{error}</p>
          <button
            type="button"
            onClick={() => setRetryTick((n) => n + 1)}
            className="h-9 px-4 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-xs font-semibold text-red-700 cursor-pointer transition-colors"
          >
            Tekrar dene
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-[#E6E6EE] rounded-2xl p-10 text-center text-[13px] text-[#6B6880]">
          Aramanızla eşleşen üye bulunamadı.
        </div>
      ) : (
        <div className="bg-white border border-[#E6E6EE] rounded-2xl divide-y divide-[#EBEBF2]">
          {filtered.map((member) => (
            <div key={member.uid} className="p-5 flex items-start gap-4">
              <Avatar name={member.displayName} src={member.photoURL} size="lg" />
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-[15px] font-semibold text-[#1E1B2E]">
                    {member.displayName}
                  </span>
                  <span className="text-xs font-mono text-[#7B7891]">
                    @{member.username}
                  </span>
                  {member.uid === currentUserId && (
                    <span className="text-xs text-[#34237A] font-medium">· Siz</span>
                  )}
                </div>
                {member.bio && (
                  <p className="mt-1 text-[13px] text-[#4E4B63] leading-relaxed">{member.bio}</p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#8A889E]">
                  <span className="tabular-nums">{Math.max(0, member.postsCount)} gönderi</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
