import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  CircleDot,
  Download,
  HeartCrack,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  MessageSquare,
  Repeat2,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react';
import {
  createGroupChat,
  createPost,
  fetchUserChats,
  incrementPostShares,
  sendChatMessage,
  submitContentReport,
} from '../services/socialService';
import { LIMITS } from '../lib/validation';
import {
  REPORT_REASON_OPTIONS,
  type GroupChat,
  type PostItem,
  type PublicProfile,
  type ReportReason,
} from '../types';
import { Avatar } from './Avatar';
import { CreateGroupChatView } from './CreateGroupChatView';

interface SharePostSheetProps {
  post: PostItem;
  currentUser: PublicProfile;
  members: PublicProfile[];
  isBookmarked: boolean;
  onClose: () => void;
  onToggleBookmark: (post: PostItem) => Promise<void>;
  onNotInterested: (postId: string) => void;
  onShareCountIncrement: (postId: string) => void;
  onRepostCreated?: (post: PostItem) => void;
}

function downloadPostAsPng(post: PostItem): void {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, '#1B1345');
  grad.addColorStop(0.55, '#34237A');
  grad.addColorStop(1, '#5B45B8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '600 34px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(post.category.toUpperCase(), 80, 120);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 54px system-ui, sans-serif';
  const maxWidth = 920;
  const words = post.content.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  const clipped = lines.slice(0, 11);
  const startY = canvas.height / 2 - ((clipped.length - 1) * 74) / 2;
  clipped.forEach((l, idx) => {
    ctx.fillText(l, 80, startY + idx * 74);
  });

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '600 36px system-ui, sans-serif';
  ctx.fillText(`${post.authorName} (@${post.authorUsername})`, 80, canvas.height - 130);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '500 28px system-ui, sans-serif';
  ctx.fillText('Orbit Sohbet', 80, canvas.height - 82);

  const link = document.createElement('a');
  link.download = `orbit-gonderi-${post.id.slice(0, 8)}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export function SharePostSheet({
  post,
  currentUser,
  members,
  isBookmarked,
  onClose,
  onToggleBookmark,
  onNotInterested,
  onShareCountIncrement,
  onRepostCreated,
}: SharePostSheetProps) {
  const [chats, setChats] = useState<GroupChat[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [sentKeys, setSentKeys] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<string | null>(null);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  const [creatingGroup, setCreatingGroup] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchUserChats(currentUser.uid)
      .then((list) => {
        if (active) setChats(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [currentUser.uid]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [toast]);

  const shareText = `${post.authorName} (@${post.authorUsername}) — "${post.content}"\n${window.location.origin}/?post=${post.id}`;

  const q = searchQuery.trim().toLowerCase();

  const recipients = useMemo(() => {
    const items: Array<
      | { key: string; kind: 'chat'; chat: GroupChat; label: string }
      | { key: string; kind: 'member'; member: PublicProfile; label: string }
    > = [];
    for (const chat of chats) {
      if (!q || chat.name.toLowerCase().includes(q)) {
        items.push({ key: `c_${chat.id}`, kind: 'chat', chat, label: chat.name });
      }
    }
    for (const m of members) {
      if (m.uid === currentUser.uid) continue;
      if (
        !q ||
        m.displayName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q)
      ) {
        items.push({ key: `m_${m.uid}`, kind: 'member', member: m, label: m.displayName });
      }
    }
    return items.slice(0, 16);
  }, [chats, members, currentUser.uid, q]);

  const recordShare = async () => {
    try {
      await incrementPostShares(post.id);
      onShareCountIncrement(post.id);
    } catch {
      // Non-fatal counter error
    }
  };

  const handleSendToRecipient = async (
    item: (typeof recipients)[number],
  ) => {
    if (sendingKey) return;
    setSendingKey(item.key);
    try {
      let targetChatId: string;
      if (item.kind === 'chat') {
        targetChatId = item.chat.id;
      } else {
        const existing = chats.find(
          (c) =>
            c.memberIds.length === 2 &&
            c.memberIds.includes(currentUser.uid) &&
            c.memberIds.includes(item.member.uid),
        );
        if (existing) {
          targetChatId = existing.id;
        } else {
          const created = await createGroupChat({
            creator: currentUser,
            selectedMembers: [item.member],
            customName: item.member.displayName,
          });
          setChats((prev) => [created, ...prev]);
          targetChatId = created.id;
        }
      }
      await sendChatMessage({
        chatId: targetChatId,
        sender: currentUser,
        text: `Gönderi paylaşıldı:\n${post.content.slice(0, 260)}\n— @${post.authorUsername}`,
      });
      await recordShare();
      setSentKeys((prev) => new Set(prev).add(item.key));
      setToast(`${item.label} kişisine gönderildi.`);
    } catch {
      setToast('Gönderi iletilemedi.');
    } finally {
      setSendingKey(null);
    }
  };

  const handleExternalShare = async (channelLabel: string) => {
    if (channelLabel === 'Bağlantıyı kopyala') {
      try {
        await navigator.clipboard.writeText(shareText);
        await recordShare();
        setToast('Gönderi bağlantısı kopyalandı.');
      } catch {
        setToast('Bağlantı kopyalanamadı.');
      }
      return;
    }

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${post.authorName} · Orbit Sohbet`,
          text: shareText,
          url: window.location.origin,
        });
        await recordShare();
        return;
      } catch {
        // Cancelled or unavailable in iframe -> fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(shareText);
      await recordShare();
      setToast(`${channelLabel} için paylaşıma hazır metin kopyalandı.`);
    } catch {
      setToast(`${channelLabel} paylaşımı bu tarayıcıda desteklenmiyor.`);
    }
  };

  const handleRepost = async () => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const reposted = await createPost({
        profile: currentUser,
        content: `↻ @${post.authorUsername}: ${post.content}`.slice(
          0,
          LIMITS.POST_CONTENT_MAX,
        ),
        category: post.category,
        imageURL: post.imageURL,
      });
      await recordShare();
      onRepostCreated?.(reposted);
      setToast('Gönderi profilinde yeniden paylaşıldı.');
      window.setTimeout(onClose, 700);
    } catch {
      setToast('Yeniden paylaşılamadı.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSubmitReport = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submittingReport) return;
    setSubmittingReport(true);
    try {
      await submitContentReport({
        reporterId: currentUser.uid,
        targetType: 'post',
        targetId: post.id,
        reason: reportReason,
        details: reportDetails,
      });
      setReportOpen(false);
      setReportDetails('');
      setToast('Bildiriminiz inceleme için kaydedildi.');
    } catch {
      setToast('Bildirim gönderilemedi.');
    } finally {
      setSubmittingReport(false);
    }
  };

  if (creatingGroup) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center sm:p-4"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full sm:max-w-[440px] max-h-[82vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white"
        >
          <CreateGroupChatView
            creator={currentUser}
            members={members.filter((m) => m.uid !== currentUser.uid)}
            onBack={() => setCreatingGroup(false)}
            onChatCreated={(created) => {
              setChats((prev) => [created, ...prev]);
              setCreatingGroup(false);
              setToast(`"${created.name}" grubu oluşturuldu.`);
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Şuna gönder"
      className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[460px] bg-white text-[#12101A] rounded-t-3xl sm:rounded-2xl pt-3.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl overflow-hidden"
      >
        {/* Header (matching IMG_2941) */}
        <div className="px-4 pb-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen((prev) => !prev)}
            aria-label="Kişi veya grup ara"
            className="w-9 h-9 rounded-full hover:bg-[#F2F2F5] flex items-center justify-center text-[#12101A] cursor-pointer"
          >
            <Search className="w-[20px] h-[20px]" strokeWidth={2.1} />
          </button>

          <h2 className="text-[16px] font-bold text-[#12101A]">Şuna gönder</h2>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-9 h-9 rounded-full bg-[#F2F2F5] hover:bg-[#E6E6EE] flex items-center justify-center text-[#12101A] cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={2.4} />
          </button>
        </div>

        {searchOpen && (
          <div className="px-4 pb-3">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Arkadaş veya grup ara..."
              autoFocus
              className="w-full h-9 px-3.5 text-sm bg-[#F2F2F5] rounded-xl outline-none"
            />
          </div>
        )}

        {/* Row 1: Direct Recipients (Real Firestore Chats + Members) */}
        <div className="px-4 pb-4 flex items-start gap-3 overflow-x-auto border-b border-[#F2F2F6]">
          {recipients.length === 0 ? (
            <p className="py-4 text-xs text-[#8A889E] w-full text-center">
              Gönderilecek üye veya sohbet bulunamadı.
            </p>
          ) : (
            recipients.map((item) => {
              const isSent = sentKeys.has(item.key);
              const isSending = sendingKey === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  disabled={isSending}
                  onClick={() => void handleSendToRecipient(item)}
                  className="flex flex-col items-center gap-1.5 w-[68px] shrink-0 cursor-pointer group disabled:opacity-60"
                >
                  <div className="relative">
                    {item.kind === 'chat' ? (
                      <div className="w-12 h-12 rounded-full bg-[#EFECFB] text-[#34237A] flex items-center justify-center">
                        <Users className="w-5 h-5" />
                      </div>
                    ) : (
                      <Avatar
                        name={item.member.displayName}
                        src={item.member.photoURL}
                        size="lg"
                      />
                    )}
                    {isSent && (
                      <span className="w-5 h-5 rounded-full bg-[#22C55E] text-white ring-2 ring-white flex items-center justify-center absolute -bottom-0.5 -right-0.5">
                        <Check className="w-3 h-3" strokeWidth={3} />
                      </span>
                    )}
                    {isSending && (
                      <span className="inset-0 rounded-full bg-black/40 text-white flex items-center justify-center absolute">
                        <Loader2 className="w-4 h-4 animate-spin" />
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-medium text-[#1E1B2E] text-center leading-tight line-clamp-2 w-full">
                    {item.label}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Row 2: Colored Social Share Buttons (matching IMG_2941) */}
        <div className="px-4 py-4 flex items-start gap-3.5 overflow-x-auto border-b border-[#F2F2F6]">
          {[
            { label: 'Bağlantıyı kopyala', bg: 'bg-[#2D7FF9]', icon: Link2 },
            { label: 'WhatsApp', bg: 'bg-[#25D366]', icon: MessageCircle },
            {
              label: 'Instagram Direct',
              bg: 'bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF]',
              icon: Send,
            },
            { label: 'Status', bg: 'bg-[#25D366]', icon: CircleDot },
            { label: 'SMS', bg: 'bg-[#4ADE80]', icon: MessageSquare },
            { label: 'E-posta', bg: 'bg-[#38BDF8]', icon: Mail },
          ].map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.label}
                type="button"
                onClick={() => void handleExternalShare(action.label)}
                className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group"
              >
                <span
                  className={`w-12 h-12 rounded-full ${action.bg} text-white flex items-center justify-center group-hover:scale-105 transition-transform`}
                >
                  <Icon className="w-5 h-5" strokeWidth={2.2} />
                </span>
                <span className="text-[11px] text-[#3B3750] text-center leading-tight line-clamp-2">
                  {action.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Row 3: Utility Actions (matching IMG_2941) */}
        {!reportOpen ? (
          <div className="px-4 pt-4 flex items-start gap-3.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group"
            >
              <span className="w-12 h-12 rounded-full bg-[#F2F2F5] group-hover:bg-[#E6E6EE] text-[#12101A] flex items-center justify-center transition-colors">
                <AlertTriangle className="w-5 h-5" strokeWidth={2} />
              </span>
              <span className="text-[11px] text-[#3B3750] text-center leading-tight">
                Bildir
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onNotInterested(post.id);
                onClose();
              }}
              className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group"
            >
              <span className="w-12 h-12 rounded-full bg-[#F2F2F5] group-hover:bg-[#E6E6EE] text-[#12101A] flex items-center justify-center transition-colors">
                <HeartCrack className="w-5 h-5" strokeWidth={2} />
              </span>
              <span className="text-[11px] text-[#3B3750] text-center leading-tight break-words">
                İlgilenmiyorum
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                downloadPostAsPng(post);
                setToast('Gönderi kartı PNG olarak indirildi.');
              }}
              className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group"
            >
              <span className="w-12 h-12 rounded-full bg-[#F2F2F5] group-hover:bg-[#E6E6EE] text-[#12101A] flex items-center justify-center transition-colors">
                <Download className="w-5 h-5" strokeWidth={2} />
              </span>
              <span className="text-[11px] text-[#3B3750] text-center leading-tight">
                İndir
              </span>
            </button>

            <button
              type="button"
              onClick={() => setCreatingGroup(true)}
              className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group"
            >
              <span className="w-12 h-12 rounded-full bg-[#F2F2F5] group-hover:bg-[#E6E6EE] text-[#12101A] flex items-center justify-center transition-colors">
                <Users className="w-5 h-5" strokeWidth={2} />
              </span>
              <span className="text-[11px] text-[#3B3750] text-center leading-tight">
                Grup oluştur
              </span>
            </button>

            <button
              type="button"
              disabled={busyAction}
              onClick={() => {
                void onToggleBookmark(post).then(() =>
                  setToast(
                    isBookmarked
                      ? 'Kaydedilenlerden çıkarıldı.'
                      : 'Gönderi kaydedildi.',
                  ),
                );
              }}
              className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group disabled:opacity-60"
            >
              <span
                className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                  isBookmarked
                    ? 'bg-[#FFF7ED] text-[#F59E0B]'
                    : 'bg-[#F2F2F5] group-hover:bg-[#E6E6EE] text-[#12101A]'
                }`}
              >
                <Bookmark
                  className={`w-5 h-5 ${isBookmarked ? 'fill-[#F59E0B]' : ''}`}
                  strokeWidth={2}
                />
              </span>
              <span className="text-[11px] text-[#3B3750] text-center leading-tight">
                {isBookmarked ? 'Kaydedildi' : 'Kaydet'}
              </span>
            </button>

            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleRepost()}
              className="flex flex-col items-center gap-1.5 w-[64px] shrink-0 cursor-pointer group disabled:opacity-60"
            >
              <span className="w-12 h-12 rounded-full bg-[#F2F2F5] group-hover:bg-[#E6E6EE] text-[#12101A] flex items-center justify-center transition-colors">
                {busyAction ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Repeat2 className="w-5 h-5" strokeWidth={2} />
                )}
              </span>
              <span className="text-[11px] text-[#3B3750] text-center leading-tight">
                Yeniden paylaş
              </span>
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmitReport(e)} className="px-4 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#12101A]">Gönderiyi bildir</h3>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="text-xs font-medium text-[#7B7891] hover:text-[#12101A] cursor-pointer"
              >
                Vazgeç
              </button>
            </div>

            <div className="space-y-1.5">
              {REPORT_REASON_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setReportReason(opt.id)}
                  className={`w-full py-2 px-3 rounded-xl text-left text-xs font-medium flex items-center justify-between cursor-pointer ${
                    reportReason === opt.id
                      ? 'bg-[#FFF1F3] text-[#FE2C55]'
                      : 'bg-[#F5F5F9] text-[#1E1B2E]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {reportReason === opt.id && <Check className="w-4 h-4" />}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={reportDetails}
              maxLength={LIMITS.REPORT_DETAILS_MAX}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Ek açıklama (isteğe bağlı)"
              className="w-full h-10 px-3 text-xs bg-[#F5F5F9] rounded-xl outline-none"
            />

            <button
              type="submit"
              disabled={submittingReport}
              className="w-full h-10 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {submittingReport && <Loader2 className="w-4 h-4 animate-spin" />}
              Bildirimi gönder
            </button>
          </form>
        )}

        {toast && (
          <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-[#12101A] text-white text-xs font-semibold shadow-lg">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
