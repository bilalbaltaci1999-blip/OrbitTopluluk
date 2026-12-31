import { useMemo, useState } from 'react';
import { ChevronLeft, Search, Check, Loader2, AlertCircle, X } from 'lucide-react';
import { mapFirestoreError } from '../lib/firestoreErrors';
import { createGroupChat } from '../services/socialService';
import type { GroupChat, PublicProfile } from '../types';
import { Avatar } from './Avatar';

interface CreateGroupChatViewProps {
  creator: PublicProfile;
  members: PublicProfile[];
  onBack: () => void;
  onChatCreated: (chat: GroupChat) => void;
}

export function CreateGroupChatView({
  creator,
  members,
  onBack,
  onChatCreated,
}: CreateGroupChatViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [groupName, setGroupName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    if (!q) return members;
    return members.filter(
      (m) =>
        m.displayName.toLocaleLowerCase('tr-TR').includes(q) ||
        m.username.toLocaleLowerCase('tr-TR').includes(q),
    );
  }, [members, searchQuery]);

  const toggleMember = (uid: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else if (next.size < 29) next.add(uid);
      return next;
    });
  };

  const handleCreate = async () => {
    if (selectedIds.size === 0 || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const selectedMembers = members.filter((m) => selectedIds.has(m.uid));
      const chat = await createGroupChat({
        creator,
        selectedMembers,
        customName: groupName,
      });
      onChatCreated(chat);
    } catch (err) {
      setError(mapFirestoreError(err, 'Grup sohbeti oluşturulamadı. Lütfen tekrar deneyin.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 h-[100dvh] bg-white lg:bg-[#F5F5F9] lg:p-4 flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]">
      <div className="w-full max-w-[720px] mx-auto flex-1 min-h-0 bg-white lg:border lg:border-[#E6E6EE] lg:rounded-2xl overflow-hidden flex flex-col">
      {/* Header matching reference: Back | Grup sohbeti oluştur | Spacer */}
      <div className="px-3 h-14 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onBack}
          aria-label="Geri dön"
          className="w-9 h-9 flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-full transition-colors cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-6 h-6" strokeWidth={2} />
        </button>

        <h1 className="font-display text-[17px] font-bold text-[#1E1B2E] tracking-tight truncate">
          Grup sohbeti oluştur
        </h1>

        <div className="w-9 shrink-0" aria-hidden="true" />
      </div>

      {/* Search Bar */}
      <div className="px-4 pb-3 shrink-0 space-y-2.5">
        <div className="relative">
          <Search
            className="w-[18px] h-[18px] text-[#8A889E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={2}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Ada veya kullanıcı adına göre arayın"
            className="w-full h-10 pl-10 pr-9 text-sm bg-[#F4F4F7] text-[#1E1B2E] placeholder:text-[#8A889E] rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-[#34237A]/20 focus:border-[#34237A] border border-transparent transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Aramayı temizle"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-[#8A889E] hover:bg-[#E4E4EA] hover:text-[#1E1B2E] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {selectedIds.size > 0 && (
          <input
            type="text"
            value={groupName}
            maxLength={60}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Grup adı (isteğe bağlı)"
            className="w-full h-10 px-3.5 text-sm bg-[#FAFAFC] text-[#1E1B2E] placeholder:text-[#8A889E] rounded-xl border border-[#E6E6EE] outline-none focus:bg-white focus:border-[#34237A] focus:ring-2 focus:ring-[#34237A]/15 transition-colors"
          />
        )}

        {error && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200/80 text-red-800 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Recommended List */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4">
        <h2 className="text-[13px] font-semibold text-[#1E1B2E] pt-1 pb-2.5">
          Önerilen
        </h2>

        {filteredMembers.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#6B6880]">
            {members.length === 0
              ? 'Henüz sohbet başlatabileceğiniz başka üye bulunmuyor.'
              : 'Aramanızla eşleşen üye bulunamadı.'}
          </div>
        ) : (
          <div className="divide-y divide-[#F5F5F9]">
            {filteredMembers.map((member) => {
              const isSelected = selectedIds.has(member.uid);
              return (
                <button
                  key={member.uid}
                  type="button"
                  onClick={() => toggleMember(member.uid)}
                  className="w-full py-2.5 flex items-center gap-3.5 hover:bg-[#FAFAFC] transition-colors text-left cursor-pointer rounded-xl px-1 -mx-1"
                >
                  <Avatar
                    name={member.displayName}
                    src={member.photoURL}
                    size="lg"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] font-semibold text-[#1E1B2E] truncate">
                      {member.displayName}
                    </p>
                    <p className="text-[13px] text-[#7B7891] truncate">
                      @{member.username}
                    </p>
                  </div>
                  <span
                    className={`w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-[#34237A] border-[1.8px] border-[#34237A] text-white'
                        : 'border-[1.8px] border-[#D4D3E3] bg-white'
                    }`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5" strokeWidth={2.75} />}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Primary Action Button */}
      <div className="p-4 border-t border-[#F0F0F5] bg-white shrink-0">
        <button
          type="button"
          onClick={() => void handleCreate()}
          disabled={selectedIds.size === 0 || submitting}
          className="w-full h-12 rounded-full bg-[#34237A] hover:bg-[#291A63] disabled:bg-[#EBEBF2] disabled:text-[#9896A8] text-white text-[15px] font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          {selectedIds.size > 0 ? `Oluştur (${selectedIds.size})` : 'Oluştur'}
        </button>
      </div>
      </div>
    </div>
  );
}
