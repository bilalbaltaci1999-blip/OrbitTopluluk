import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, Send, Users, Loader2, AlertCircle } from 'lucide-react';
import { sendChatMessage, subscribeToChatMessages } from '../services/socialService';
import type { ChatMessage, GroupChat, PublicProfile } from '../types';
import { Avatar } from './Avatar';

interface GroupChatViewProps {
  chat: GroupChat;
  profile: PublicProfile;
  onBack: () => void;
}

function formatMessageTime(ms?: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}

export function GroupChatView({ chat, profile, onBack }: GroupChatViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLoading(true);
    setLoadError(false);
    const unsub = subscribeToChatMessages(
      chat.id,
      (items) => {
        setMessages(items);
        setLoading(false);
      },
      () => {
        setLoadError(true);
        setLoading(false);
      },
    );
    return unsub;
  }, [chat.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setSendError(null);
    setSending(true);
    try {
      await sendChatMessage({ chatId: chat.id, sender: profile, text: trimmed });
      setText('');
    } catch {
      setSendError('Mesaj gönderilemedi. Lütfen tekrar deneyin.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-white border border-[#E6E6EE] rounded-2xl overflow-hidden flex flex-col h-[calc(100vh-128px)] min-h-[480px] max-h-[720px]">
      {/* Chat Header */}
      <div className="px-3 h-14 border-b border-[#F0F0F5] flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onBack}
          aria-label="Gelen kutusuna dön"
          className="w-9 h-9 flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-full transition-colors cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-6 h-6" strokeWidth={2} />
        </button>

        <div className="w-9 h-9 rounded-full bg-[#EFECFB] text-[#34237A] flex items-center justify-center shrink-0">
          <Users className="w-4 h-4" />
        </div>

        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[15px] font-bold text-[#1E1B2E] truncate leading-tight">
            {chat.name}
          </h1>
          <p className="text-[11px] text-[#7B7891] tabular-nums">
            {chat.memberIds.length} üye
          </p>
        </div>
      </div>

      {/* Messages List */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#FAFAFC]">
        {loading ? (
          <div className="h-full flex items-center justify-center text-[#6B6880] gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin text-[#34237A]" />
            <span>Mesajlar yükleniyor...</span>
          </div>
        ) : loadError ? (
          <div className="h-full flex items-center justify-center text-center px-6">
            <p className="text-sm text-red-700">
              Mesajlar yüklenemedi. Lütfen tekrar deneyin.
            </p>
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6">
            <div className="w-12 h-12 rounded-full bg-[#EFECFB] text-[#34237A] flex items-center justify-center mb-3">
              <Users className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-[#1E1B2E]">Sohbet hazır</p>
            <p className="text-xs text-[#6B6880] mt-1">
              İlk mesajı yazarak konuşmayı başlat.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.senderId === profile.uid;
            return (
              <div
                key={msg.id}
                className={`flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}
              >
                {!isMine && (
                  <Avatar
                    name={msg.senderName}
                    src={msg.senderPhotoURL}
                    size="sm"
                  />
                )}
                <div
                  className={`max-w-[76%] rounded-2xl px-3.5 py-2 ${
                    isMine
                      ? 'bg-[#34237A] text-white rounded-br-md'
                      : 'bg-white border border-[#E6E6EE] text-[#1E1B2E] rounded-bl-md'
                  }`}
                >
                  {!isMine && (
                    <p className="text-[11px] font-semibold text-[#34237A] mb-0.5">
                      {msg.senderName}
                    </p>
                  )}
                  <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
                    {msg.text}
                  </p>
                  <p
                    className={`text-[10px] mt-1 tabular-nums text-right ${
                      isMine ? 'text-white/70' : 'text-[#8A889E]'
                    }`}
                  >
                    {formatMessageTime(msg.createdAt?.toMillis?.())}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Send Error */}
      {sendError && (
        <div className="px-4 py-2 bg-red-50 border-t border-red-200/80 flex items-center gap-2 text-xs text-red-800 shrink-0">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{sendError}</span>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => void handleSend(e)}
        className="p-3 border-t border-[#F0F0F5] bg-white flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={text}
          maxLength={1000}
          onChange={(e) => setText(e.target.value)}
          placeholder="Mesaj yaz..."
          className="flex-1 h-10 px-4 text-sm bg-[#F4F4F7] text-[#1E1B2E] placeholder:text-[#8A889E] rounded-full outline-none focus:bg-white focus:ring-2 focus:ring-[#34237A]/20 focus:border-[#34237A] border border-transparent transition-colors"
        />
        <button
          type="submit"
          disabled={!text.trim() || sending}
          aria-label="Gönder"
          className="w-10 h-10 rounded-full bg-[#34237A] hover:bg-[#291A63] disabled:bg-[#EBEBF2] disabled:text-[#9896A8] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
    </div>
  );
}
