import { useEffect, useState } from 'react';
import {
  Link2,
  Mail,
  MessageCircle,
  MessageSquare,
  Send,
  X,
} from 'lucide-react';
import type { PublicProfile } from '../types';

interface InviteFriendsSheetProps {
  currentUser: PublicProfile;
  onClose: () => void;
  onCopied?: (message: string) => void;
}

export function buildProfileShareUrl(username: string): string {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://orbitsohbet.app';
  return `${origin}/?u=${encodeURIComponent(username)}`;
}

export function InviteFriendsSheet({
  currentUser,
  onClose,
  onCopied,
}: InviteFriendsSheetProps) {
  const [toast, setToast] = useState<string | null>(null);

  const shareUrl = buildProfileShareUrl(currentUser.username);
  const shareText = `Orbit Sohbet'te benimle bağlantı kur: @${currentUser.username}\n${shareUrl}`;
  const encodedText = encodeURIComponent(shareText);
  const encodedSubject = encodeURIComponent(`Orbit Sohbet — @${currentUser.username}`);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const triggerCopy = async (message = 'Bağlantı kopyalandı') => {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      try {
        await navigator.clipboard.writeText(shareText);
      } catch {
        // Clipboard unavailable in restricted context
      }
    }
    setToast(message);
    onCopied?.(message);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kişileri davet edin"
      className="fixed inset-0 z-[70] bg-black/45 flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      {/* Floating top toast pill matching IMG_2948 */}
      {toast && (
        <div
          role="status"
          className="fixed top-10 left-1/2 -translate-x-1/2 z-[80] px-5 py-2.5 rounded-xl bg-[#404045]/92 text-white text-[13px] font-semibold shadow-xl backdrop-blur-sm whitespace-nowrap"
        >
          {toast}
        </div>
      )}

      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[440px] bg-white text-[#12101A] rounded-t-3xl sm:rounded-2xl pt-4 pb-[calc(1.75rem+env(safe-area-inset-bottom))] px-4 shadow-2xl"
      >
        <div className="relative flex items-center justify-center mb-5">
          <h2 className="text-[16px] font-bold tracking-tight">Kişileri davet edin</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-8 h-8 rounded-full bg-[#F2F2F5] hover:bg-[#E7E7EE] flex items-center justify-center absolute right-0 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4 text-[#12101A]" strokeWidth={2.4} />
          </button>
        </div>

        <div className="flex items-start gap-4 overflow-x-auto pb-1 px-1 no-scrollbar">
          {/* 1. Bağlantıyı kopyala */}
          <button
            type="button"
            onClick={() => void triggerCopy('Bağlantı kopyalandı')}
            className="flex flex-col items-center gap-2 w-[68px] shrink-0 cursor-pointer group"
          >
            <span className="w-[54px] h-[54px] rounded-full bg-[#2D7FF9] group-hover:bg-[#1E6FE8] text-white flex items-center justify-center shadow-sm transition-colors">
              <Link2 className="w-6 h-6 -rotate-45" strokeWidth={2.2} />
            </span>
            <span className="text-[11px] font-medium text-[#1E1B2E] text-center leading-tight">
              Bağlantıyı kopyala
            </span>
          </button>

          {/* 2. Instagram Direct (copy invite link & toast) */}
          <button
            type="button"
            onClick={() => void triggerCopy('Bağlantı kopyalandı')}
            className="flex flex-col items-center gap-2 w-[68px] shrink-0 cursor-pointer group"
          >
            <span className="w-[54px] h-[54px] rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white flex items-center justify-center shadow-sm transition-transform group-hover:scale-105">
              <Send className="w-5 h-5" strokeWidth={2.2} />
            </span>
            <span className="text-[11px] font-medium text-[#1E1B2E] text-center leading-tight">
              Instagram Direct
            </span>
          </button>

          {/* 3. WhatsApp */}
          <a
            href={`https://wa.me/?text=${encodedText}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col items-center gap-2 w-[68px] shrink-0 group"
          >
            <span className="w-[54px] h-[54px] rounded-full bg-[#25D366] group-hover:bg-[#1EB958] text-white flex items-center justify-center shadow-sm transition-colors">
              <MessageCircle className="w-6 h-6 fill-white/15" strokeWidth={2.1} />
            </span>
            <span className="text-[11px] font-medium text-[#1E1B2E] text-center leading-tight">
              WhatsApp
            </span>
          </a>

          {/* 4. SMS */}
          <a
            href={`sms:?&body=${encodedText}`}
            className="flex flex-col items-center gap-2 w-[68px] shrink-0 group"
          >
            <span className="w-[54px] h-[54px] rounded-full bg-[#34C759] group-hover:bg-[#2BB24E] text-white flex items-center justify-center shadow-sm transition-colors">
              <MessageSquare className="w-5 h-5 fill-white" strokeWidth={1.8} />
            </span>
            <span className="text-[11px] font-medium text-[#1E1B2E] text-center leading-tight">
              SMS
            </span>
          </a>

          {/* 5. E-posta */}
          <a
            href={`mailto:?subject=${encodedSubject}&body=${encodedText}`}
            className="flex flex-col items-center gap-2 w-[68px] shrink-0 group"
          >
            <span className="w-[54px] h-[54px] rounded-full bg-[#00A8E8] group-hover:bg-[#0094CC] text-white flex items-center justify-center shadow-sm transition-colors">
              <Mail className="w-5 h-5" strokeWidth={2.1} />
            </span>
            <span className="text-[11px] font-medium text-[#1E1B2E] text-center leading-tight">
              E-posta
            </span>
          </a>
        </div>
      </div>
    </div>
  );
}
