import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Flag,
  HeartOff,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  MessageSquare,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react';
import type { PostItem, PublicProfile } from '../types';
import {
  fetchPublicMembers,
  getOrCreateDirectChat,
  sendChatMessage,
  submitPostReport,
} from '../services/socialService';
import { Avatar } from './Avatar';
import { CreateGroupChatView } from './CreateGroupChatView';

interface SharePostSheetProps {
  post: PostItem;
  currentUser: PublicProfile;
  onClose: () => void;
  onNotInterested: (postId: string) => void;
  onToast: (message: string) => void;
}

const REPORT_REASONS = [
  'Spam veya yanıltıcı içerik',
  'Taciz veya nefret söylemi',
  'Uygunsuz içerik',
  'Telif hakkı ihlali',
];

export function SharePostSheet({
  post,
  currentUser,
  onClose,
  onNotInterested,
  onToast,
}: SharePostSheetProps) {
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [sendingUid, setSendingUid] = useState<string | null>(null);
  const [sentUids, setSentUids] = useState<Set<string>>(new Set());
  const [reportOpen, setReportOpen] = useState(false);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?post=${post.id}`
      : `https://orbit-topluluk.vercel.app/?post=${post.id}`;
  const shareText = `${post.authorName} (@${post.authorUsername}): "${post.content}"\n${shareUrl}`;

  useEffect(() => {
    let active = true;
    fetchPublicMembers()
      .then((list) => {
        if (active) setMembers(list.filter((m) => m.uid !== currentUser.uid));
      })
      .catch(() => {
        // Keep sheet usable even if member list fails
      })
      .finally(() => {
        if (active) setLoadingMembers(false);
      });
    return () => {
      active = false;
    };
  }, [currentUser.uid]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    if (!q) return members.slice(0, 14);
    return members
      .filter(
        (m) =>
          m.displayName.toLocaleLowerCase('tr-TR').includes(q) ||
          m.username.toLocaleLowerCase('tr-TR').includes(q),
      )
      .slice(0, 14);
  }, [members, search]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      onToast('Bağlantı kopyalandı.');
    } catch {
      onToast('Bağlantı kopyalanamadı.');
    }
    onClose();
  };

  const handleSendToMember = async (target: PublicProfile) => {
    if (sendingUid || sentUids.has(target.uid)) return;
    setSendingUid(target.uid);
    try {
      const chat = await getOrCreateDirectChat(currentUser, target);
      await sendChatMessage({
        chatId: chat.id,
        sender: currentUser,
        text: `Gönderi paylaştı: "${post.content.slice(0, 180)}"\n${shareUrl}`,
      });
      setSentUids((prev) => {
        const next = new Set(prev);
        next.add(target.uid);
        return next;
      });
      onToast(`${target.displayName} kişisine gönderildi.`);
    } catch {
      onToast('Mesaj gönderilemedi.');
    } finally {
      setSendingUid(null);
    }
  };

  const handleSubmitReport = async (reason: string) => {
    if (submittingReport) return;
    setSubmittingReport(true);
    try {
      await submitPostReport({
        postId: post.id,
        reporterId: currentUser.uid,
        reason,
      });
      onToast('Bildiriminiz alındı. Teşekkürler.');
      onClose();
    } catch {
      onToast('Bildirim gönderilemedi.');
    } finally {
      setSubmittingReport(false);
    }
  };

  if (createGroupOpen) {
    return (
      <div className="fixed inset-0 z-[80] bg-white overflow-y-auto">
        <CreateGroupChatView
          creator={currentUser}
          members={members}
          onBack={() => setCreateGroupOpen(false)}
          onChatCreated={(chat) => {
            void sendChatMessage({
              chatId: chat.id,
              sender: currentUser,
              text: `Gönderi paylaştı: "${post.content.slice(0, 180)}"\n${shareUrl}`,
            }).catch(() => {});
            setCreateGroupOpen(false);
            onToast('Grup oluşturuldu ve gönderi paylaşıldı.');
            onClose();
          }}
        />
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Şuna gönder"
      onClick={onClose}
      className="fixed inset-0 z-[70] bg-black/50 flex items-end justify-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[540px] bg-white rounded-t-[24px] pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="relative h-11 px-4 flex items-center justify-center">
          <button
            type="button"
            onClick={() => {
              setSearchOpen((p) => {
                if (p) setSearch('');
                return !p;
              });
            }}
            aria-label="Kişi ara"
            className="absolute left-3 w-8 h-8 rounded-full hover:bg-[#F5F5F9] flex items-center justify-center text-[#12101A] cursor-pointer"
          >
            <Search className="w-5 h-5" strokeWidth={2.1} />
          </button>

          <h2 className="text-[15.5px] font-bold text-[#12101A]">Şuna gönder</h2>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="absolute right-3 w-8 h-8 rounded-full hover:bg-[#F5F5F9] flex items-center justify-center text-[#12101A] cursor-pointer"
          >
            <X className="w-5 h-5" strokeWidth={2.2} />
          </button>
        </div>

        {searchOpen && (
          <div className="px-4 pb-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Arkadaş ara..."
              autoFocus
              className="w-full h-9 px-3.5 rounded-xl bg-[#F4F4F6] text-[13.5px] text-[#12101A] placeholder:text-[#8A889E] outline-none"
            />
          </div>
        )}

        {reportOpen ? (
          <div className="px-4 pt-2 pb-4 space-y-2">
            <p className="text-[13px] font-semibold text-[#6B6880] mb-2">
              Bildirme nedenini seçin
            </p>
            {REPORT_REASONS.map((reason) => (
              <button
                key={reason}
                type="button"
                disabled={submittingReport}
                onClick={() => void handleSubmitReport(reason)}
                className="w-full px-3.5 py-3 rounded-xl bg-[#F7F7FA] hover:bg-[#EFEFF4] text-left text-[14px] font-medium text-[#12101A] cursor-pointer disabled:opacity-50"
              >
                {reason}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              className="w-full mt-2 py-2.5 text-[13.5px] font-semibold text-[#6B6880] hover:text-[#12101A] cursor-pointer"
            >
              Vazgeç
            </button>
          </div>
        ) : (
          <>
            {/* Row 1: Direct Send Members */}
            <div className="px-4 py-3 flex items-start gap-4 overflow-x-auto no-scrollbar">
              {loadingMembers ? (
                <div className="py-4 px-2 flex items-center gap-2 text-xs text-[#8A889E]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Kişiler yükleniyor...</span>
                </div>
              ) : filteredMembers.length === 0 ? (
                <p className="py-4 text-xs text-[#8A889E]">Gönderilecek üye bulunamadı.</p>
              ) : (
                filteredMembers.map((member) => {
                  const isSending = sendingUid === member.uid;
                  const isSent = sentUids.has(member.uid);
                  return (
                    <button
                      key={member.uid}
                      type="button"
                      disabled={isSending || isSent}
                      onClick={() => void handleSendToMember(member)}
                      className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer disabled:opacity-75"
                    >
                      <div className="relative">
                        <Avatar
                          name={member.displayName}
                          src={member.photoURL}
                          size="md"
                        />
                        {isSending && (
                          <span className="absolute inset-0 rounded-full bg-black/45 flex items-center justify-center">
                            <Loader2 className="w-4 h-4 text-white animate-spin" />
                          </span>
                        )}
                        {isSent && (
                          <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-emerald-500 text-white ring-2 ring-white flex items-center justify-center">
                            <Check className="w-3 h-3" strokeWidth={3} />
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-medium text-[#12101A] leading-tight line-clamp-2 text-center w-full">
                        {member.displayName}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="h-px bg-[#F2F2F6] mx-4" />

            {/* Row 2: Share Channels */}
            <div className="px-4 py-3.5 flex items-start gap-4 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-full bg-[#1E88E5] text-white flex items-center justify-center">
                  <Link2 className="w-5 h-5" strokeWidth={2.2} />
                </span>
                <span className="text-[11px] font-medium text-[#12101A] leading-tight text-center">
                  Bağlantıyı kopyala
                </span>
              </button>

              <a
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className="flex flex-col items-center gap-1.5 w-[64px] shrink-0"
              >
                <span className="w-12 h-12 rounded-full bg-[#25D366] text-white flex items-center justify-center">
                  <MessageCircle className="w-5 h-5" strokeWidth={2.2} />
                </span>
                <span className="text-[11px] font-medium text-[#12101A] leading-tight text-center">
                  WhatsApp
                </span>
              </a>

              <a
                href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(post.content)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className="flex flex-col items-center gap-1.5 w-[64px] shrink-0"
              >
                <span className="w-12 h-12 rounded-full bg-gradient-to-tr from-[#2AABEE] to-[#229ED9] text-white flex items-center justify-center">
                  <Send className="w-5 h-5" strokeWidth={2.2} />
                </span>
                <span className="text-[11px] font-medium text-[#12101A] leading-tight text-center">
                  Telegram
                </span>
              </a>

              <a
                href={`sms:?&body=${encodeURIComponent(shareText)}`}
                onClick={onClose}
                className="flex flex-col items-center gap-1.5 w-[64px] shrink-0"
              >
                <span className="w-12 h-12 rounded-full bg-[#34C759] text-white flex items-center justify-center">
                  <MessageSquare className="w-5 h-5" strokeWidth={2.2} />
                </span>
                <span className="text-[11px] font-medium text-[#12101A] leading-tight text-center">
                  SMS
                </span>
              </a>

              <a
                href={`mailto:?subject=${encodeURIComponent('Orbit Sohbet Paylaşımı')}&body=${encodeURIComponent(shareText)}`}
                onClick={onClose}
                className="flex flex-col items-center gap-1.5 w-[64px] shrink-0"
              >
                <span className="w-12 h-12 rounded-full bg-[#0EA5E9] text-white flex items-center justify-center">
                  <Mail className="w-5 h-5" strokeWidth={2.2} />
                </span>
                <span className="text-[11px] font-medium text-[#12101A] leading-tight text-center">
                  E-posta
                </span>
              </a>
            </div>

            {/* Row 3: Utility Actions */}
            <div className="px-4 pt-1 flex items-start gap-4 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-full bg-[#F2F2F5] hover:bg-[#E7E7EE] text-[#4E4B63] flex items-center justify-center transition-colors">
                  <Flag className="w-5 h-5" strokeWidth={2} />
                </span>
                <span className="text-[11px] font-medium text-[#12101A] leading-tight text-center">
                  Bildir
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onNotInterested(post.id);
                  onClose();
                }}
                className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-full bg-[#F2F2F5] hover:bg-[#E7E7EE] text-[#4E4B63] flex items-center justify-center transition-colors">
                  <HeartOff className="w-5 h-5" strokeWidth={2} />
                </span>
                <span className="text-[11px] font-medium text-[#12101A] leading-tight text-center">
                  İlgilenmiyorum
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCreateGroupOpen(true)}
                className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-full bg-[#F2F2F5] hover:bg-[#E7E7EE] text-[#4E4B63] flex items-center justify-center transition-colors">
                  <Users className="w-5 h-5" strokeWidth={2} />
                </span>
                <span className="text-[11px] font-medium text-[#12101A] leading-tight text-center">
                  Grup oluştur
                </span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
