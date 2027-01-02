import { useEffect, useMemo, useState } from 'react';
import {
  AtSign,
  Check,
  Download,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  MessageSquareText,
  Repeat2,
  Search,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  createGroupChat,
  fetchUserChats,
  sendChatMessage,
} from '../services/socialService';
import { loadAllChatPrefs, loadChatPrefs } from '../lib/chatPrefs';
import { mapFirestoreError } from '../lib/firestoreErrors';
import type { GroupChat, PublicProfile, StoryItem } from '../types';
import { Avatar } from './Avatar';

export const SHARED_STORY_PREFIX = 'Paylaşılan hikâye — ';

interface StoryShareSheetProps {
  story: StoryItem;
  currentUser: PublicProfile;
  members: PublicProfile[];
  isMine: boolean;
  busy: boolean;
  onClose: () => void;
  onToast: (message: string) => void;
  onDownload: () => void;
  onRepostToStory: () => void;
  onConvertToPost: () => void;
  onOpenSettings?: () => void;
  onOpenDelete?: () => void;
}

function InstagramMark() {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6 text-white" fill="none" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
      <circle cx="17.2" cy="6.8" r="1.2" fill="currentColor" />
    </svg>
  );
}

export function StoryShareSheet({
  story,
  currentUser,
  members,
  isMine,
  busy,
  onClose,
  onToast,
  onDownload,
  onRepostToStory,
  onConvertToPost,
  onOpenSettings,
  onOpenDelete,
}: StoryShareSheetProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [existingChats, setExistingChats] = useState<GroupChat[]>([]);
  const [sendingUid, setSendingUid] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    const loadChats = async () => {
      try {
        const list = await fetchUserChats(currentUser.uid);
        if (active) setExistingChats(list);
      } catch {
        // Non-blocking: we can still create a chat on demand
      }
    };
    void loadChats();
    return () => {
      active = false;
    };
  }, [currentUser.uid]);

  const isPublicStory = story.visibility === 'public';
  const isPrivateStory = story.visibility === 'private';

  const chatPrefsMap = useMemo(
    () => loadAllChatPrefs(currentUser.uid),
    [currentUser.uid],
  );

  const allowedViewerSet = useMemo(
    () => new Set(story.allowedViewerIds ?? []),
    [story.allowedViewerIds],
  );

  const blockedMemberIds = useMemo(() => {
    const blocked = new Set<string>();
    for (const c of existingChats) {
      if (c.memberIds.length === 2 && chatPrefsMap[c.id]?.blocked) {
        const partner = c.memberIds.find((id) => id !== currentUser.uid);
        if (partner) blocked.add(partner);
      }
    }
    return blocked;
  }, [existingChats, chatPrefsMap, currentUser.uid]);

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://orbit-topluluk.vercel.app';
  const shareUrl = `${origin}/@${story.authorUsername}?story=${encodeURIComponent(story.id)}`;
  const shareSnippet = story.text.trim()
    ? story.text.trim().slice(0, 140)
    : `${story.authorName} adlı üyenin hikâyesi`;
  const fullShareText = `${story.authorName} (@${story.authorUsername}) — Orbit Sohbet hikâyesi:\n"${shareSnippet}"\n${shareUrl}`;

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(fullShareText)}`;
  const smsHref = `sms:?body=${encodeURIComponent(fullShareText)}`;

  const recipients = useMemo(() => {
    if (isPrivateStory) return [];
    const base = members.filter((m) => {
      if (m.uid === currentUser.uid) return false;
      if (blockedMemberIds.has(m.uid)) return false;
      if (!isPublicStory && !allowedViewerSet.has(m.uid)) return false;
      return true;
    });
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    if (!q) return base;
    return base.filter(
      (m) =>
        m.displayName.toLocaleLowerCase('tr-TR').includes(q) ||
        m.username.toLocaleLowerCase('tr-TR').includes(q),
    );
  }, [
    members,
    currentUser.uid,
    blockedMemberIds,
    isPrivateStory,
    isPublicStory,
    allowedViewerSet,
    searchQuery,
  ]);

  const handleSendToMember = async (member: PublicProfile) => {
    if (sendingUid || sentIds.has(member.uid)) return;
    if (isPrivateStory) {
      onToast('Yalnızca size özel hikâyeler başkalarına gönderilemez.');
      return;
    }
    if (!isPublicStory && !allowedViewerSet.has(member.uid)) {
      onToast('Bu hikâye yalnızca izin verilen izleyicilere gönderilebilir.');
      return;
    }
    setSendingUid(member.uid);
    try {
      let targetChat = existingChats.find(
        (c) =>
          c.memberIds.length === 2 &&
          c.memberIds.includes(currentUser.uid) &&
          c.memberIds.includes(member.uid),
      );
      if (targetChat && loadChatPrefs(currentUser.uid, targetChat.id).blocked) {
        onToast('Engellenmiş sohbete hikâye gönderilemez.');
        return;
      }
      if (!targetChat) {
        targetChat = await createGroupChat({
          creator: currentUser,
          selectedMembers: [member],
          customName: '',
        });
        setExistingChats((prev) => [targetChat!, ...prev]);
      }

      const payloadText = isPublicStory
        ? `${SHARED_STORY_PREFIX}${story.authorName} (@${story.authorUsername}):\n${shareSnippet}\n${shareUrl}`
        : `${SHARED_STORY_PREFIX}${story.authorName} (@${story.authorUsername}):\n${shareSnippet}`;
      await sendChatMessage({
        chatId: targetChat.id,
        sender: currentUser,
        text: payloadText,
      });

      setSentIds((prev) => {
        const next = new Set(prev);
        next.add(member.uid);
        return next;
      });
      onToast(`${member.displayName} adlı üyeye gönderildi.`);
    } catch (err) {
      onToast(mapFirestoreError(err, 'Hikâye gönderilemedi. Lütfen tekrar deneyin.'));
    } finally {
      setSendingUid(null);
    }
  };

  const handleCopyText = async (text: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(message);
    } catch {
      onToast('Kopyalanamadı.');
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${story.authorName} — Orbit Sohbet Hikâyesi`,
          text: `${story.authorName} (@${story.authorUsername}): ${shareSnippet}`,
          url: shareUrl,
        });
        onClose();
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    await handleCopyText(fullShareText, 'Paylaşım metni ve bağlantı kopyalandı.');
  };

  return (
    <div
      className="w-full bg-white text-[#12101A] rounded-t-3xl pt-3.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Header: Search | Şuna gönder | Close */}
      <div className="relative px-4 mb-4 flex items-center justify-between gap-2 min-h-[36px]">
        {searchOpen ? (
          <div className="flex-1 flex items-center gap-2 bg-[#F2F2F6] rounded-full px-3 h-9">
            <Search className="w-4 h-4 text-[#7B7891] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Kişi ara..."
              autoFocus
              className="flex-1 min-w-0 bg-transparent text-sm text-[#12101A] placeholder:text-[#8A889E] outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSearchOpen(false);
              }}
              aria-label="Aramayı kapat"
              className="w-5 h-5 rounded-full flex items-center justify-center text-[#7B7891] hover:text-[#12101A] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Kişi ara"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#12101A] hover:bg-[#F4F4F7] cursor-pointer"
            >
              <Search className="w-5 h-5" strokeWidth={2} />
            </button>
            <h2 className="text-[16px] font-bold text-[#12101A] tracking-tight">
              Şuna gönder
            </h2>
          </>
        )}

        <button
          type="button"
          onClick={onClose}
          aria-label="Kapat"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#12101A] hover:bg-[#F4F4F7] cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" strokeWidth={2} />
        </button>
      </div>

      {!isPublicStory && (
        <div className="mx-4 mb-3 px-3.5 py-2.5 rounded-xl bg-[#F5F4FB] border border-[#E5E2F5] flex items-center gap-2 text-[12px] text-[#3B3750]">
          <Lock className="w-3.5 h-3.5 text-[#34237A] shrink-0" />
          <span>
            {isPrivateStory
              ? 'Bu hikâye yalnızca size görünür. Dışa aktarma ve paylaşım kapalıdır.'
              : 'Kısıtlı hikâye: yalnızca görüntüleme izni olan kişilere gönderilebilir.'}
          </span>
        </div>
      )}

      {/* Row 1: Direct Send to Members / Friends */}
      {!isPrivateStory && (
        <div className="px-4 pb-4 border-b border-[#F2F2F6]">
          {recipients.length === 0 ? (
            <p className="py-3 text-center text-xs text-[#8A889E]">
              {searchQuery
                ? 'Aramanızla eşleşen kişi bulunamadı.'
                : 'Gönderilebilecek izinli üye henüz bulunmuyor.'}
            </p>
          ) : (
            <div className="flex items-start gap-3.5 overflow-x-auto pb-1">
              {recipients.map((member) => {
                const isSending = sendingUid === member.uid;
                const isSent = sentIds.has(member.uid);
                return (
                  <button
                    key={member.uid}
                    type="button"
                    disabled={isSending || isSent}
                    onClick={() => void handleSendToMember(member)}
                    className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group disabled:cursor-default"
                  >
                    <span className="relative">
                      <Avatar
                        name={member.displayName}
                        src={member.photoURL}
                        size="lg"
                        className="ring-1 ring-[#EAEAEF] group-hover:opacity-90 transition-opacity"
                      />
                      {(isSending || isSent) && (
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center absolute -bottom-0.5 -right-0.5 ring-2 ring-white ${
                            isSent
                              ? 'bg-emerald-500 text-white'
                              : 'bg-[#12101A] dark:bg-white text-white dark:text-[#12101A]'
                          }`}
                        >
                          {isSending ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Check className="w-3 h-3" strokeWidth={3} />
                          )}
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] leading-tight text-[#12101A] text-center line-clamp-2 w-full">
                      {isSent ? 'Gönderildi' : member.displayName}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Row 2: External Share Channels (public stories only) */}
      {isPublicStory && (
        <div className="px-4 py-4 border-b border-[#F2F2F6] flex items-start gap-3.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => void handleCopyText(shareUrl, 'Hikâye bağlantısı kopyalandı.')}
            className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group"
          >
            <span className="w-[52px] h-[52px] rounded-full bg-[#3B82F6] group-hover:bg-[#2563EB] text-white flex items-center justify-center transition-colors shadow-xs">
              <Link2 className="w-6 h-6" strokeWidth={2.2} />
            </span>
            <span className="text-[11px] leading-tight text-[#12101A] text-center">
              Bağlantıyı kopyala
            </span>
          </button>

          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onToast('WhatsApp paylaşımı açılıyor...')}
            className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group"
          >
            <span className="w-[52px] h-[52px] rounded-full bg-[#25D366] group-hover:bg-[#1EBE5D] text-white flex items-center justify-center transition-colors shadow-xs">
              <MessageCircle className="w-6 h-6 fill-white text-[#25D366]" strokeWidth={1.6} />
            </span>
            <span className="text-[11px] leading-tight text-[#12101A] text-center">
              WhatsApp
            </span>
          </a>

          <button
            type="button"
            onClick={() =>
              void handleCopyText(
                fullShareText,
                'Bağlantı kopyalandı. Instagram’da yapıştırıp paylaşabilirsiniz.',
              )
            }
            className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group"
          >
            <span className="w-[52px] h-[52px] rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] group-hover:brightness-95 flex items-center justify-center transition-all shadow-xs">
              <InstagramMark />
            </span>
            <span className="text-[11px] leading-tight text-[#12101A] text-center">
              Instagram
            </span>
          </button>

          <a
            href={smsHref}
            className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group"
          >
            <span className="w-[52px] h-[52px] rounded-full bg-[#22C55E] group-hover:bg-[#16A34A] text-white flex items-center justify-center transition-colors shadow-xs">
              <MessageSquareText className="w-5 h-5" strokeWidth={2.2} />
            </span>
            <span className="text-[11px] leading-tight text-[#12101A] text-center">
              SMS
            </span>
          </a>

          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group"
          >
            <span className="w-[52px] h-[52px] rounded-full bg-[#0EA5E9] group-hover:bg-[#0284C7] text-white flex items-center justify-center transition-colors shadow-xs">
              <Share2 className="w-5 h-5" strokeWidth={2.2} />
            </span>
            <span className="text-[11px] leading-tight text-[#12101A] text-center">
              Diğer
            </span>
          </button>
        </div>
      )}

      {/* Row 3: Utility Actions */}
      <div className="px-4 pt-4 flex items-start gap-3.5 overflow-x-auto">
        {isPublicStory && (
          <button
            type="button"
            disabled={busy}
            onClick={onRepostToStory}
            className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group disabled:opacity-50"
          >
            <span className="w-[52px] h-[52px] rounded-full bg-[#F1F1F4] group-hover:bg-[#E6E6EC] flex items-center justify-center transition-colors">
              {busy ? (
                <Loader2 className="w-5 h-5 animate-spin text-[#12101A]" />
              ) : (
                <Repeat2 className="w-5 h-5 text-[#12101A]" strokeWidth={2} />
              )}
            </span>
            <span className="text-[11px] leading-tight text-[#12101A] text-center">
              Hikâyemde paylaş
            </span>
          </button>
        )}

        {(isPublicStory || isMine) && (
          <button
            type="button"
            onClick={onDownload}
            className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group"
          >
            <span className="w-[52px] h-[52px] rounded-full bg-[#F1F1F4] group-hover:bg-[#E6E6EC] flex items-center justify-center transition-colors">
              <Download className="w-5 h-5 text-[#12101A]" strokeWidth={2} />
            </span>
            <span className="text-[11px] leading-tight text-[#12101A] text-center">
              Kaydet
            </span>
          </button>
        )}

        {isMine && onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group"
          >
            <span className="w-[52px] h-[52px] rounded-full bg-[#F1F1F4] group-hover:bg-[#E6E6EC] flex items-center justify-center transition-colors">
              <Lock className="w-5 h-5 text-[#12101A]" strokeWidth={2} />
            </span>
            <span className="text-[11px] leading-tight text-[#12101A] text-center">
              Gizlilik
            </span>
          </button>
        )}

        {isPublicStory && (
          <button
            type="button"
            disabled={busy}
            onClick={onConvertToPost}
            className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group disabled:opacity-50"
          >
            <span className="w-[52px] h-[52px] rounded-full bg-[#F1F1F4] group-hover:bg-[#E6E6EC] flex items-center justify-center transition-colors">
              <Sparkles className="w-5 h-5 text-[#12101A]" strokeWidth={2} />
            </span>
            <span className="text-[11px] leading-tight text-[#12101A] text-center">
              Gönderi yap
            </span>
          </button>
        )}

        {!isMine && (
          <button
            type="button"
            onClick={() =>
              void handleCopyText(
                `@${story.authorUsername}`,
                `@${story.authorUsername} kopyalandı.`,
              )
            }
            className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group"
          >
            <span className="w-[52px] h-[52px] rounded-full bg-[#F1F1F4] group-hover:bg-[#E6E6EC] flex items-center justify-center transition-colors">
              <AtSign className="w-5 h-5 text-[#12101A]" strokeWidth={2} />
            </span>
            <span className="text-[11px] leading-tight text-[#12101A] text-center">
              Kullanıcı adı
            </span>
          </button>
        )}

        {isMine && onOpenDelete && (
          <button
            type="button"
            onClick={onOpenDelete}
            className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group"
          >
            <span className="w-[52px] h-[52px] rounded-full bg-[#F1F1F4] group-hover:bg-red-50 flex items-center justify-center transition-colors">
              <Trash2
                className="w-5 h-5 text-[#12101A] group-hover:text-red-600"
                strokeWidth={2}
              />
            </span>
            <span className="text-[11px] leading-tight text-[#12101A] text-center">
              Sil
            </span>
          </button>
        )}
      </div>

      {/* Home Indicator Bar */}
      <div className="mt-4 flex justify-center">
        <span aria-hidden="true" className="w-28 h-1 rounded-full bg-[#D9D9E2]" />
      </div>
    </div>
  );
}
