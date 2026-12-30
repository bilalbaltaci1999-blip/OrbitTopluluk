import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Ban,
  BellOff,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Flag,
  Gift,
  Image as ImageIcon,
  Keyboard,
  Loader2,
  Mic,
  MicOff,
  Minimize2,
  MoreHorizontal,
  Music,
  PaintRoller,
  Palette,
  Pencil,
  Phone,
  PhoneCall,
  PhoneOff,
  Pin,
  Play,
  Plus,
  Search,
  Send,
  Smile,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  renameGroupChat,
  sendChatMessage,
  subscribeToChatMessages,
} from '../services/socialService';
import {
  ALERT_SOUND_OPTIONS,
  BUBBLE_THEMES,
  getBubbleTheme,
  getWallpaperOption,
  GREETING_CARDS,
  loadChatPrefs,
  QUICK_EMOJIS,
  saveChatPrefs,
  WALLPAPER_OPTIONS,
  type ChatPrefs,
} from '../lib/chatPrefs';
import type { ChatMessage, GroupChat, PostItem, PublicProfile } from '../types';
import { Avatar } from './Avatar';

type ChatScreenMode = 'chat' | 'settings';
type DrawerTab = null | 'plus' | 'emoji' | 'greetings' | 'sharePost';
type SettingsSheet =
  | null
  | 'bubble'
  | 'wallpaper'
  | 'sound'
  | 'members'
  | 'more'
  | 'report';

interface LocalThumb {
  id: string;
  url: string;
  name: string;
}

interface GroupChatViewProps {
  chat: GroupChat;
  profile: PublicProfile;
  members?: PublicProfile[];
  publicPosts?: PostItem[];
  onBack: () => void;
  onChatUpdated?: (next: GroupChat) => void;
}

const CANCELLED_CALL_TEXT = 'İptal edilen sesli arama';
const SHARED_POST_PREFIX = 'Paylaşılan gönderi — ';

function formatMessageTime(ms?: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}

function formatDateDivider(ms?: number): string {
  if (!ms) return '';
  const date = new Date(ms);
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();
  const time = date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  if (isToday) return `Bugün ${time}`;
  return `${date.toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'short',
  })} ${time}`;
}

export function GroupChatView({
  chat,
  profile,
  members = [],
  publicPosts = [],
  onBack,
  onChatUpdated,
}: GroupChatViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [chatName, setChatName] = useState(chat.name);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(chat.name);
  const [savingName, setSavingName] = useState(false);

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [mode, setMode] = useState<ChatScreenMode>('chat');
  const [drawer, setDrawer] = useState<DrawerTab>(null);
  const [settingsSheet, setSettingsSheet] = useState<SettingsSheet>(null);
  const [prefs, setPrefs] = useState<ChatPrefs>(() => loadChatPrefs(profile.uid, chat.id));

  // Search inside chat
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Device thumbnails selected in chat
  const [thumbs, setThumbs] = useState<LocalThumb[]>([]);
  const albumInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const thumbUrlsRef = useRef<string[]>([]);

  // Voice call overlay state
  const [callState, setCallState] = useState<'idle' | 'active' | 'minimized'>('idle');
  const [callSpeaker, setCallSpeaker] = useState(true);
  const [callMuted, setCallMuted] = useState(false);
  const [reportReason, setReportReason] = useState('Rahatsız edici içerik');

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setChatName(chat.name);
    setNameDraft(chat.name);
    setPrefs(loadChatPrefs(profile.uid, chat.id));
  }, [chat.id, chat.name, profile.uid]);

  useEffect(() => {
    return () => {
      thumbUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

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
    if (!searchOpen) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, searchOpen]);

  const updatePrefs = (patch: Partial<ChatPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveChatPrefs(profile.uid, chat.id, next);
      return next;
    });
  };

  const bubbleTheme = getBubbleTheme(prefs.bubble);
  const wallpaper = getWallpaperOption(prefs.wallpaper);

  const directPartner = useMemo(() => {
    if (chat.memberIds.length !== 2) return null;
    const partnerId = chat.memberIds.find((id) => id !== profile.uid);
    return members.find((m) => m.uid === partnerId) ?? null;
  }, [chat.memberIds, members, profile.uid]);

  const chatMembers = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    map.set(profile.uid, profile);
    for (const m of members) {
      if (chat.memberIds.includes(m.uid)) map.set(m.uid, m);
    }
    return Array.from(map.values());
  }, [chat.memberIds, members, profile]);

  const visibleMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q),
    );
  }, [messages, searchQuery]);

  const sendDirectText = async (body: string) => {
    const trimmed = body.trim();
    if (!trimmed || sending) return;
    if (prefs.blocked) {
      setToast('Engellenmiş sohbete mesaj gönderilemez.');
      return;
    }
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

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await sendDirectText(text);
  };

  const handleStartCall = () => {
    if (prefs.blocked) {
      setToast('Bu sohbet engellendi.');
      return;
    }
    setCallSpeaker(true);
    setCallMuted(false);
    setCallState('active');
    setDrawer(null);
  };

  const handleEndCall = async () => {
    setCallState('idle');
    try {
      await sendChatMessage({
        chatId: chat.id,
        sender: profile,
        text: CANCELLED_CALL_TEXT,
      });
    } catch {
      // Non-blocking call log
    }
  };

  const handleRenameSubmit = async () => {
    const trimmed = nameDraft.trim();
    if (!trimmed || trimmed === chatName) {
      setEditingName(false);
      setNameDraft(chatName);
      return;
    }
    setSavingName(true);
    try {
      const updated = await renameGroupChat(chat.id, trimmed);
      setChatName(updated);
      setNameDraft(updated);
      setEditingName(false);
      onChatUpdated?.({ ...chat, name: updated });
      setToast('Sohbet adı güncellendi.');
    } catch {
      setToast('Sohbet adı güncellenemedi.');
    } finally {
      setSavingName(false);
    }
  };

  const handleMediaSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: LocalThumb[] = Array.from(files).map((file, idx) => {
      const url = URL.createObjectURL(file);
      thumbUrlsRef.current.push(url);
      return { id: `${Date.now()}_${idx}`, url, name: file.name };
    });
    setThumbs((prev) => [...added, ...prev].slice(0, 14));
    setDrawer('plus');
  };

  // --- VOICE CALL OVERLAY (matching Screenshot 3) ---
  if (callState === 'active') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 bg-gradient-to-b from-[#1C1214] via-[#2B1B1D] to-[#120A0C] text-white flex flex-col justify-between px-6 py-8 select-none"
      >
        <div className="relative flex items-center justify-center">
          <button
            type="button"
            onClick={() => setCallState('minimized')}
            aria-label="Aramayı küçült"
            className="absolute left-0 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Minimize2 className="w-5 h-5 text-white" />
          </button>
          <div className="text-center">
            <h2 className="font-display text-[17px] font-bold leading-tight">
              {chatName}
            </h2>
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-white/75">
              <PhoneCall className="w-3.5 h-3.5" />
              Aranıyor...
            </p>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center">
          <div className="relative p-3 rounded-full bg-white/5 ring-1 ring-white/15">
            <div className="animate-pulse rounded-full ring-4 ring-white/10">
              {directPartner ? (
                <Avatar
                  name={directPartner.displayName}
                  src={directPartner.photoURL}
                  size="xl"
                />
              ) : (
                <div className="w-24 h-24 rounded-full bg-white/12 text-white flex items-center justify-center">
                  <Users className="w-10 h-10" />
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="pb-[env(safe-area-inset-bottom)] flex items-center justify-center gap-10">
          <button
            type="button"
            onClick={() => setCallSpeaker((prev) => !prev)}
            className="flex flex-col items-center gap-2 cursor-pointer"
          >
            <span
              className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors ${
                callSpeaker ? 'bg-white text-[#1E1B2E]' : 'bg-white/20 text-white'
              }`}
            >
              {callSpeaker ? (
                <Volume2 className="w-6 h-6" />
              ) : (
                <VolumeX className="w-6 h-6" />
              )}
            </span>
            <span className="text-xs font-medium text-white/90">Hoparlör</span>
          </button>

          <button
            type="button"
            onClick={() => setCallMuted((prev) => !prev)}
            className="flex flex-col items-center gap-2 cursor-pointer"
          >
            <span
              className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors ${
                callMuted ? 'bg-white/20 text-white' : 'bg-white text-[#1E1B2E]'
              }`}
            >
              {callMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            </span>
            <span className="text-xs font-medium text-white/90">
              {callMuted ? 'Sesi aç' : 'Sessize al'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleEndCall()}
            className="flex flex-col items-center gap-2 cursor-pointer"
          >
            <span className="w-14 h-14 rounded-full bg-[#EF4444] hover:bg-[#DC2626] text-white flex items-center justify-center transition-colors">
              <PhoneOff className="w-6 h-6" />
            </span>
            <span className="text-xs font-medium text-white/90">Sonlandır</span>
          </button>
        </div>
      </div>
    );
  }

  // --- CHAT DETAILS / SETTINGS SCREEN (matching Screenshots 4 & 5) ---
  if (mode === 'settings') {
    const soundLabel =
      ALERT_SOUND_OPTIONS.find((s) => s.id === prefs.alertSound)?.label ?? 'Varsayılan';

    return (
      <div className="relative bg-white border border-[#E6E6EE] rounded-2xl overflow-hidden flex flex-col min-h-[540px]">
        {toast && (
          <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-full bg-[#1E1B2E] text-white text-xs font-semibold shadow-lg">
            {toast}
          </div>
        )}

        {/* Top Bar */}
        <div className="px-3 h-14 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={() => {
              setEditingName(false);
              setMode('chat');
            }}
            aria-label="Sohbete dön"
            className="w-9 h-9 flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-full cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={() => setSettingsSheet('more')}
            aria-label="Diğer seçenekler"
            className="w-9 h-9 flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-full cursor-pointer"
          >
            <MoreHorizontal className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-6">
          {/* Avatar + Editable Chat Name */}
          <div className="flex flex-col items-center text-center pt-1 pb-5">
            {directPartner ? (
              <Avatar
                name={directPartner.displayName}
                src={directPartner.photoURL}
                size="xl"
              />
            ) : (
              <div className="w-24 h-24 rounded-full bg-[#EFECFB] text-[#34237A] flex items-center justify-center">
                <Users className="w-10 h-10" />
              </div>
            )}

            {editingName ? (
              <div className="mt-3 flex items-center gap-2">
                <input
                  type="text"
                  value={nameDraft}
                  maxLength={60}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleRenameSubmit();
                    if (e.key === 'Escape') {
                      setEditingName(false);
                      setNameDraft(chatName);
                    }
                  }}
                  autoFocus
                  className="h-9 px-3 text-sm font-semibold text-center border border-[#34237A] rounded-lg outline-none"
                />
                <button
                  type="button"
                  disabled={savingName}
                  onClick={() => void handleRenameSubmit()}
                  className="w-8 h-8 rounded-full bg-[#34237A] text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
                >
                  {savingName ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNameDraft(chatName);
                  setEditingName(true);
                }}
                className="mt-3 inline-flex items-center gap-1.5 text-[18px] font-bold text-[#1E1B2E] hover:opacity-80 cursor-pointer"
              >
                <span>{chatName}</span>
                <Pencil className="w-4 h-4 text-[#8A889E]" />
              </button>
            )}

            {/* Quick Action Circles: Profili görüntüle | Ara */}
            <div className="mt-5 flex items-start justify-center gap-8">
              <button
                type="button"
                onClick={() => setSettingsSheet('members')}
                className="flex flex-col items-center gap-1.5 w-20 cursor-pointer group"
              >
                <span className="w-11 h-11 rounded-full bg-[#F1F1F3] group-hover:bg-[#E7E7EC] flex items-center justify-center transition-colors">
                  <User className="w-5 h-5 text-[#1E1B2E]" />
                </span>
                <span className="text-[11px] font-medium text-[#1E1B2E] leading-tight">
                  Profili görüntüle
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSearchOpen(true);
                  setMode('chat');
                }}
                className="flex flex-col items-center gap-1.5 w-20 cursor-pointer group"
              >
                <span className="w-11 h-11 rounded-full bg-[#F1F1F3] group-hover:bg-[#E7E7EC] flex items-center justify-center transition-colors">
                  <Search className="w-5 h-5 text-[#1E1B2E]" />
                </span>
                <span className="text-[11px] font-medium text-[#1E1B2E] leading-tight">
                  Ara
                </span>
              </button>
            </div>
          </div>

          {/* Settings Rows (matching Screenshot 4) */}
          <div className="divide-y divide-[#F4F4F8] mt-2">
            <button
              type="button"
              onClick={() => setSettingsSheet('bubble')}
              className="w-full py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#FAFAFC] px-1 rounded-lg"
            >
              <div className="flex items-center gap-3.5">
                <Palette className="w-5 h-5 text-[#1E1B2E]" />
                <span className="text-[15px] font-medium text-[#1E1B2E]">
                  Sohbet balonu
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`w-4 h-4 rounded-full ${bubbleTheme.swatchClass}`} />
                <ChevronRight className="w-4 h-4 text-[#B0AEC0]" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSettingsSheet('wallpaper')}
              className="w-full py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#FAFAFC] px-1 rounded-lg"
            >
              <div className="flex items-center gap-3.5">
                <PaintRoller className="w-5 h-5 text-[#1E1B2E]" />
                <span className="text-[15px] font-medium text-[#1E1B2E]">
                  Duvar kâğıdı
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#8A889E]">{wallpaper.label}</span>
                <ChevronRight className="w-4 h-4 text-[#B0AEC0]" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSettingsSheet('sound')}
              className="w-full py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#FAFAFC] px-1 rounded-lg"
            >
              <div className="flex items-center gap-3.5">
                <Music className="w-5 h-5 text-[#1E1B2E]" />
                <span className="text-[15px] font-medium text-[#1E1B2E]">
                  Uyarı sesleri
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#8A889E]">{soundLabel}</span>
                <ChevronRight className="w-4 h-4 text-[#B0AEC0]" />
              </div>
            </button>

            {/* Mesajları sessize al */}
            <div className="w-full py-3.5 px-1 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <BellOff className="w-5 h-5 text-[#1E1B2E]" />
                <span className="text-[15px] font-medium text-[#1E1B2E]">
                  Mesajları sessize al
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.muteMessages}
                onClick={() => updatePrefs({ muteMessages: !prefs.muteMessages })}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                  prefs.muteMessages ? 'bg-[#34237A]' : 'bg-[#E0E0E8]'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    prefs.muteMessages ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Çağrıları sessize al */}
            <div className="w-full py-3.5 px-1 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <PhoneOff className="w-5 h-5 text-[#1E1B2E]" />
                <span className="text-[15px] font-medium text-[#1E1B2E]">
                  Çağrıları sessize al
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.muteCalls}
                onClick={() => updatePrefs({ muteCalls: !prefs.muteCalls })}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                  prefs.muteCalls ? 'bg-[#34237A]' : 'bg-[#E0E0E8]'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    prefs.muteCalls ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Üste sabitle */}
            <div className="w-full py-3.5 px-1 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <Pin className="w-5 h-5 text-[#1E1B2E]" />
                <span className="text-[15px] font-medium text-[#1E1B2E]">
                  Üste sabitle
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.pinned}
                onClick={() => {
                  const nextPinned = !prefs.pinned;
                  updatePrefs({ pinned: nextPinned });
                  setToast(nextPinned ? 'Sohbet üste sabitlendi.' : 'Sabitleme kaldırıldı.');
                }}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                  prefs.pinned ? 'bg-[#34237A]' : 'bg-[#E0E0E8]'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    prefs.pinned ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Bildir */}
            <button
              type="button"
              onClick={() => setSettingsSheet('report')}
              className="w-full py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#FAFAFC] px-1 rounded-lg"
            >
              <div className="flex items-center gap-3.5">
                <Flag className="w-5 h-5 text-[#1E1B2E]" />
                <span className="text-[15px] font-medium text-[#1E1B2E]">Bildir</span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#B0AEC0]" />
            </button>
          </div>
        </div>

        {/* Settings Bottom Sheets */}
        {settingsSheet !== null && (
          <div
            className="fixed inset-0 z-50 bg-black/45 flex items-end"
            onClick={() => setSettingsSheet(null)}
          >
            {/* Engelle Sheet (matching Screenshot 5) */}
            {settingsSheet === 'more' && (
              <div
                className="w-full bg-white rounded-t-2xl px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => {
                    const nextBlocked = !prefs.blocked;
                    updatePrefs({ blocked: nextBlocked });
                    setSettingsSheet(null);
                    setToast(
                      nextBlocked
                        ? 'Sohbet engellendi.'
                        : 'Sohbetin engeli kaldırıldı.',
                    );
                  }}
                  className="w-full py-3.5 px-2 flex items-center gap-3.5 text-left hover:bg-[#F5F5F9] rounded-xl cursor-pointer"
                >
                  <Ban className="w-5 h-5 text-[#1E1B2E]" />
                  <span className="text-[15px] font-medium text-[#1E1B2E]">
                    {prefs.blocked ? 'Engeli kaldır' : 'Engelle'}
                  </span>
                </button>
              </div>
            )}

            {/* Sohbet balonu picker */}
            {settingsSheet === 'bubble' && (
              <div
                className="w-full bg-white rounded-t-2xl px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="relative flex items-center justify-center mb-4">
                  <h2 className="text-[16px] font-bold text-[#1E1B2E]">
                    Sohbet balonu
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSettingsSheet(null)}
                    aria-label="Kapat"
                    className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-3 py-2">
                  {BUBBLE_THEMES.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        updatePrefs({ bubble: opt.id });
                        setSettingsSheet(null);
                      }}
                      className="flex flex-col items-center gap-2 cursor-pointer"
                    >
                      <span
                        className={`w-11 h-11 rounded-full ${opt.swatchClass} flex items-center justify-center ${
                          prefs.bubble === opt.id
                            ? 'ring-2 ring-offset-2 ring-[#1E1B2E]'
                            : ''
                        }`}
                      >
                        {prefs.bubble === opt.id && (
                          <Check className="w-5 h-5 text-white" strokeWidth={2.5} />
                        )}
                      </span>
                      <span className="text-xs font-medium text-[#1E1B2E]">
                        {opt.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Duvar kâğıdı picker */}
            {settingsSheet === 'wallpaper' && (
              <div
                className="w-full bg-white rounded-t-2xl px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="relative flex items-center justify-center mb-4">
                  <h2 className="text-[16px] font-bold text-[#1E1B2E]">
                    Duvar kâğıdı
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSettingsSheet(null)}
                    aria-label="Kapat"
                    className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-3 py-2">
                  {WALLPAPER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        updatePrefs({ wallpaper: opt.id });
                        setSettingsSheet(null);
                      }}
                      className="flex flex-col items-center gap-2 cursor-pointer"
                    >
                      <span
                        className={`w-14 h-20 rounded-xl ${opt.swatchClass} flex items-center justify-center ${
                          prefs.wallpaper === opt.id
                            ? 'ring-2 ring-offset-2 ring-[#34237A]'
                            : ''
                        }`}
                      >
                        {prefs.wallpaper === opt.id && (
                          <Check
                            className={`w-5 h-5 ${
                              opt.isDark ? 'text-white' : 'text-[#34237A]'
                            }`}
                          />
                        )}
                      </span>
                      <span className="text-xs font-medium text-[#1E1B2E]">
                        {opt.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Uyarı sesleri picker */}
            {settingsSheet === 'sound' && (
              <div
                className="w-full bg-white rounded-t-2xl px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="relative flex items-center justify-center mb-4">
                  <h2 className="text-[16px] font-bold text-[#1E1B2E]">
                    Uyarı sesleri
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSettingsSheet(null)}
                    aria-label="Kapat"
                    className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="space-y-1">
                  {ALERT_SOUND_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        updatePrefs({ alertSound: opt.id });
                        setSettingsSheet(null);
                      }}
                      className="w-full py-3 flex items-center justify-between text-left cursor-pointer hover:bg-[#FAFAFC] px-2 rounded-lg"
                    >
                      <span className="text-[15px] font-medium text-[#1E1B2E]">
                        {opt.label}
                      </span>
                      {prefs.alertSound === opt.id && (
                        <Check className="w-4 h-4 text-[#FE2C55]" strokeWidth={2.5} />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Profili görüntüle / Üyeler */}
            {settingsSheet === 'members' && (
              <div
                className="w-full bg-white rounded-t-2xl px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-h-[65vh] flex flex-col shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="relative flex items-center justify-center mb-4 shrink-0">
                  <h2 className="text-[16px] font-bold text-[#1E1B2E]">
                    Katılımcılar ({chatMembers.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSettingsSheet(null)}
                    aria-label="Kapat"
                    className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="overflow-y-auto divide-y divide-[#F2F2F6]">
                  {chatMembers.map((m) => (
                    <div key={m.uid} className="py-2.5 flex items-center gap-3">
                      <Avatar name={m.displayName} src={m.photoURL} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[#1E1B2E] truncate">
                          {m.displayName}
                          {m.uid === profile.uid ? ' (Sen)' : ''}
                        </p>
                        <p className="text-xs font-mono text-[#7B7891] truncate">
                          @{m.username}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Bildir sheet */}
            {settingsSheet === 'report' && (
              <div
                className="w-full bg-white rounded-t-2xl px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="relative flex items-center justify-center mb-4">
                  <h2 className="text-[16px] font-bold text-[#1E1B2E]">Bildir</h2>
                  <button
                    type="button"
                    onClick={() => setSettingsSheet(null)}
                    aria-label="Kapat"
                    className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="space-y-2 mb-4">
                  {[
                    'Rahatsız edici içerik',
                    'Spam veya dolandırıcılık',
                    'Taciz veya zorbalık',
                    'Diğer',
                  ].map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setReportReason(reason)}
                      className="w-full py-2.5 px-2 flex items-center justify-between text-left cursor-pointer"
                    >
                      <span className="text-sm text-[#1E1B2E]">{reason}</span>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center ${
                          reportReason === reason
                            ? 'bg-[#FE2C55]'
                            : 'border-[1.75px] border-[#D0D0D8]'
                        }`}
                      >
                        {reportReason === reason && (
                          <span className="w-2 h-2 rounded-full bg-white" />
                        )}
                      </span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsSheet(null);
                    setToast('Bildiriminiz alındı. Teşekkür ederiz.');
                  }}
                  className="w-full h-11 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-sm font-semibold cursor-pointer"
                >
                  Bildirimi gönder
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // --- MAIN CHAT VIEW (matching Screenshots 1 & 2) ---
  return (
    <div className="relative bg-white border border-[#E6E6EE] rounded-2xl overflow-hidden flex flex-col h-[calc(100vh-128px)] min-h-[500px] max-h-[760px]">
      <input
        ref={albumInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        onChange={(e) => {
          handleMediaSelected(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          handleMediaSelected(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {toast && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-full bg-[#1E1B2E] text-white text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}

      {/* Minimized Voice Call Banner */}
      {callState === 'minimized' && (
        <button
          type="button"
          onClick={() => setCallState('active')}
          className="px-4 py-2 bg-[#1F1215] text-white text-xs font-semibold flex items-center justify-between cursor-pointer shrink-0"
        >
          <span className="inline-flex items-center gap-2">
            <PhoneCall className="w-3.5 h-3.5 text-[#22C55E] animate-pulse" />
            Sesli arama sürüyor · {chatName}
          </span>
          <span className="text-white/75 underline">Aramaya dön</span>
        </button>
      )}

      {/* Chat Header */}
      <div className="px-3 h-14 border-b border-[#F0F0F5] flex items-center justify-between gap-2 shrink-0 bg-white">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            aria-label="Gelen kutusuna dön"
            className="w-9 h-9 flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-full transition-colors cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-6 h-6" strokeWidth={2} />
          </button>

          <button
            type="button"
            onClick={() => setMode('settings')}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            {directPartner ? (
              <Avatar
                name={directPartner.displayName}
                src={directPartner.photoURL}
                size="sm"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#EFECFB] text-[#34237A] flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="font-display text-[15px] font-bold text-[#1E1B2E] truncate leading-tight">
                {chatName}
              </h1>
              {prefs.pinned && (
                <p className="text-[10px] text-[#8A889E] inline-flex items-center gap-1 leading-none">
                  <Pin className="w-2.5 h-2.5" /> Sabitlendi
                </p>
              )}
            </div>
          </button>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={handleStartCall}
            aria-label="Sesli arama başlat"
            title="Sesli arama"
            className="w-9 h-9 flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-full transition-colors cursor-pointer"
          >
            <Phone className="w-[20px] h-[20px]" strokeWidth={1.9} />
          </button>
          <button
            type="button"
            onClick={() => setMode('settings')}
            aria-label="Sohbet ayarları"
            title="Ayarlar"
            className="w-9 h-9 flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] rounded-full transition-colors cursor-pointer"
          >
            <MoreHorizontal className="w-[22px] h-[22px]" />
          </button>
        </div>
      </div>

      {/* Inline Message Search */}
      {searchOpen && (
        <div className="px-3.5 py-2 border-b border-[#F0F0F5] bg-[#FAFAFC] flex items-center gap-2 shrink-0">
          <Search className="w-4 h-4 text-[#8A889E] shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Sohbette ara..."
            autoFocus
            className="flex-1 text-sm bg-transparent outline-none text-[#1E1B2E] placeholder:text-[#8A889E]"
          />
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSearchOpen(false);
            }}
            aria-label="Aramayı kapat"
            className="w-7 h-7 flex items-center justify-center text-[#6B6880] hover:text-[#1E1B2E] rounded-full cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Messages List */}
      <div className={`flex-1 overflow-y-auto px-3.5 py-4 space-y-2.5 ${wallpaper.bgClass}`}>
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
        ) : visibleMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6">
            <div className="w-12 h-12 rounded-full bg-[#EFECFB] text-[#34237A] flex items-center justify-center mb-3">
              <Users className="w-5 h-5" />
            </div>
            <p
              className={`text-sm font-semibold ${
                wallpaper.isDark ? 'text-white' : 'text-[#1E1B2E]'
              }`}
            >
              {searchQuery ? 'Sonuç bulunamadı' : 'Sohbet hazır'}
            </p>
            <p className="text-xs text-[#8A889E] mt-1">
              {searchQuery
                ? 'Farklı bir kelime deneyebilirsin.'
                : 'İlk mesajı yazarak konuşmayı başlat.'}
            </p>
          </div>
        ) : (
          visibleMessages.map((msg, idx) => {
            const isMine = msg.senderId === profile.uid;
            const prev = idx > 0 ? visibleMessages[idx - 1] : null;
            const curMs = msg.createdAt?.toMillis?.() ?? 0;
            const prevMs = prev?.createdAt?.toMillis?.() ?? 0;
            const showDate = !prev || (curMs > 0 && curMs - prevMs > 30 * 60 * 1000);
            const isCancelledCall = msg.text === CANCELLED_CALL_TEXT;
            const isSharedPost = msg.text.startsWith(SHARED_POST_PREFIX);

            return (
              <div key={msg.id}>
                {showDate && curMs > 0 && (
                  <p className="text-center text-[11px] font-medium text-[#8A889E] my-3">
                    {formatDateDivider(curMs)}
                  </p>
                )}

                <div
                  className={`flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}
                >
                  {!isMine && (
                    <Avatar
                      name={msg.senderName}
                      src={msg.senderPhotoURL}
                      size="xs"
                    />
                  )}

                  {isCancelledCall ? (
                    <button
                      type="button"
                      onClick={handleStartCall}
                      className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 flex items-center gap-3 text-left cursor-pointer hover:opacity-95 transition-opacity ${bubbleTheme.bubbleClass}`}
                    >
                      <span className="w-9 h-9 rounded-full bg-white text-[#6C5CE7] flex items-center justify-center shrink-0">
                        <PhoneOff className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold leading-tight">
                          İptal edilen sesli arama
                        </p>
                        <p className="text-[11px] text-white/80 mt-0.5">
                          Tekrar aramak için dokunun
                        </p>
                      </div>
                    </button>
                  ) : isSharedPost ? (
                    <div
                      className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 ${
                        isMine
                          ? `${bubbleTheme.bubbleClass} rounded-br-md`
                          : wallpaper.isDark
                            ? 'bg-[#262334] text-white rounded-bl-md'
                            : 'bg-[#F1F1F3] text-[#1E1B2E] rounded-bl-md'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide opacity-80 mb-1">
                        <Play className="w-3 h-3 fill-current" />
                        Paylaşılan gönderi
                      </div>
                      <p className="text-[13.5px] leading-snug whitespace-pre-wrap break-words">
                        {msg.text.slice(SHARED_POST_PREFIX.length)}
                      </p>
                      <p
                        className={`text-[10px] mt-1 tabular-nums text-right ${
                          isMine ? 'text-white/70' : 'text-[#8A889E]'
                        }`}
                      >
                        {formatMessageTime(curMs)}
                      </p>
                    </div>
                  ) : (
                    <div
                      className={`max-w-[78%] rounded-2xl px-3.5 py-2 ${
                        isMine
                          ? `${bubbleTheme.bubbleClass} rounded-br-md`
                          : wallpaper.isDark
                            ? 'bg-[#262334] text-white rounded-bl-md'
                            : 'bg-[#F1F1F3] text-[#1E1B2E] rounded-bl-md'
                      }`}
                    >
                      {!isMine && chat.memberIds.length > 2 && (
                        <p className="text-[11px] font-semibold text-[#7C5CFF] mb-0.5">
                          {msg.senderName}
                        </p>
                      )}
                      <p className="text-[14px] leading-relaxed break-words whitespace-pre-wrap">
                        {msg.text}
                      </p>
                      <p
                        className={`text-[10px] mt-0.5 tabular-nums text-right ${
                          isMine ? 'text-white/70' : 'text-[#8A889E]'
                        }`}
                      >
                        {formatMessageTime(curMs)}
                      </p>
                    </div>
                  )}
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

      {/* Blocked Banner */}
      {prefs.blocked && (
        <div className="px-4 py-2.5 bg-[#F5F5F9] border-t border-[#E6E6EE] flex items-center justify-between gap-2 text-xs text-[#6B6880] shrink-0">
          <span>Bu sohbeti engellediniz.</span>
          <button
            type="button"
            onClick={() => {
              updatePrefs({ blocked: false });
              setToast('Engel kaldırıldı.');
            }}
            className="font-semibold text-[#34237A] hover:underline cursor-pointer"
          >
            Engeli kaldır
          </button>
        </div>
      )}

      {/* Quick Device Thumbnail Strip (matching Screenshot 2) */}
      {drawer === 'plus' && thumbs.length > 0 && (
        <div className="px-3 pt-2 pb-1.5 bg-white border-t border-[#F0F0F5] flex items-center gap-1.5 overflow-x-auto shrink-0">
          {thumbs.map((thumb) => (
            <div
              key={thumb.id}
              className="relative w-14 h-14 rounded-lg overflow-hidden shrink-0 bg-[#F1F1F3]"
            >
              <img
                src={thumb.url}
                alt={thumb.name}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() =>
                  setThumbs((prev) => prev.filter((item) => item.id !== thumb.id))
                }
                aria-label="Kaldır"
                className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Bottom Composer Bar (matching Screenshots 1 & 2) */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="px-2.5 py-2 border-t border-[#F0F0F5] bg-white flex items-center gap-2 shrink-0"
      >
        <button
          type="button"
          onClick={() => cameraInputRef.current?.click()}
          aria-label="Kamera"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] cursor-pointer shrink-0"
        >
          <Camera className="w-[22px] h-[22px]" strokeWidth={1.9} />
        </button>

        <div className="flex-1 h-10 px-3.5 rounded-full bg-[#F4F4F7] flex items-center gap-1.5 min-w-0">
          <input
            ref={inputRef}
            type="text"
            value={text}
            maxLength={1000}
            disabled={prefs.blocked}
            onFocus={() => drawer === 'plus' && setDrawer(null)}
            onChange={(e) => setText(e.target.value)}
            placeholder="Mesaj..."
            className="flex-1 min-w-0 bg-transparent text-sm text-[#1E1B2E] placeholder:text-[#8A889E] outline-none disabled:opacity-50"
          />

          <button
            type="button"
            onClick={() => setToast('Sesli mesaj için metin alanını kullanabilirsiniz.')}
            aria-label="Sesli mesaj"
            className="w-7 h-7 flex items-center justify-center text-[#1E1B2E] hover:opacity-70 cursor-pointer shrink-0"
          >
            <Mic className="w-[18px] h-[18px]" strokeWidth={1.9} />
          </button>

          <button
            type="button"
            onClick={() => albumInputRef.current?.click()}
            aria-label="Albüm"
            className="w-7 h-7 flex items-center justify-center text-[#1E1B2E] hover:opacity-70 cursor-pointer shrink-0"
          >
            <ImageIcon className="w-[18px] h-[18px]" strokeWidth={1.9} />
          </button>

          <button
            type="button"
            onClick={() => setDrawer((prev) => (prev === 'emoji' ? null : 'emoji'))}
            aria-label="Emoji"
            className="w-7 h-7 flex items-center justify-center text-[#1E1B2E] hover:opacity-70 cursor-pointer shrink-0"
          >
            <Smile className="w-[18px] h-[18px]" strokeWidth={1.9} />
          </button>
        </div>

        {text.trim() ? (
          <button
            type="submit"
            disabled={sending || prefs.blocked}
            aria-label="Gönder"
            className="w-9 h-9 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (drawer === 'plus') {
                setDrawer(null);
                inputRef.current?.focus();
              } else {
                setDrawer('plus');
              }
            }}
            aria-label={drawer === 'plus' ? 'Klavye' : 'Daha fazla'}
            className="w-9 h-9 rounded-full bg-[#1E1B2E] text-white flex items-center justify-center shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
          >
            {drawer === 'plus' ? (
              <Keyboard className="w-[18px] h-[18px]" />
            ) : (
              <Plus className="w-5 h-5" strokeWidth={2.2} />
            )}
          </button>
        )}
      </form>

      {/* Quick Emoji Row */}
      {drawer === 'emoji' && (
        <div className="px-3 py-2.5 bg-white border-t border-[#F0F0F5] flex items-center gap-1.5 overflow-x-auto shrink-0">
          {QUICK_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => setText((prev) => `${prev}${em}`)}
              className="w-9 h-9 rounded-full hover:bg-[#F4F4F7] text-xl flex items-center justify-center shrink-0 cursor-pointer"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {/* Expanded '+' Attachment Drawer (matching Screenshot 2) */}
      {drawer === 'plus' && (
        <div className="px-4 py-5 bg-white border-t border-[#F0F0F5] grid grid-cols-4 gap-3 shrink-0">
          <button
            type="button"
            onClick={() => albumInputRef.current?.click()}
            className="flex flex-col items-center gap-2 cursor-pointer group"
          >
            <span className="w-14 h-14 rounded-full bg-[#F4F4F6] group-hover:bg-[#EAEAEE] flex items-center justify-center transition-colors">
              <ImageIcon className="w-6 h-6 text-[#1E1B2E]" />
            </span>
            <span className="text-[11px] font-medium text-[#1E1B2E]">Albüm</span>
          </button>

          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="flex flex-col items-center gap-2 cursor-pointer group"
          >
            <span className="w-14 h-14 rounded-full bg-[#F4F4F6] group-hover:bg-[#EAEAEE] flex items-center justify-center transition-colors">
              <Camera className="w-6 h-6 text-[#1E1B2E]" />
            </span>
            <span className="text-[11px] font-medium text-[#1E1B2E]">Kamera</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawer('greetings')}
            className="flex flex-col items-center gap-2 cursor-pointer group"
          >
            <span className="w-14 h-14 rounded-full bg-[#F4F4F6] group-hover:bg-[#EAEAEE] flex items-center justify-center transition-colors">
              <Gift className="w-6 h-6 text-[#1E1B2E]" />
            </span>
            <span className="text-[11px] font-medium text-[#1E1B2E] text-center leading-tight">
              Tebrik Kartları
            </span>
          </button>

          <button
            type="button"
            onClick={() => setDrawer('sharePost')}
            className="flex flex-col items-center gap-2 cursor-pointer group"
          >
            <span className="w-14 h-14 rounded-full bg-[#F4F4F6] group-hover:bg-[#EAEAEE] flex items-center justify-center transition-colors">
              <Play className="w-6 h-6 text-[#1E1B2E] fill-[#1E1B2E]" />
            </span>
            <span className="text-[11px] font-medium text-[#1E1B2E] text-center leading-tight">
              Gönderiyi paylaş
            </span>
          </button>
        </div>
      )}

      {/* Tebrik Kartları Picker */}
      {drawer === 'greetings' && (
        <div className="px-4 py-3.5 bg-white border-t border-[#F0F0F5] shrink-0">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-bold text-[#1E1B2E]">Tebrik Kartları</span>
            <button
              type="button"
              onClick={() => setDrawer('plus')}
              className="text-xs font-medium text-[#6B6880] hover:text-[#1E1B2E] cursor-pointer"
            >
              Geri
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {GREETING_CARDS.map((card) => (
              <button
                key={card.id}
                type="button"
                disabled={sending}
                onClick={() => {
                  setDrawer(null);
                  void sendDirectText(card.text);
                }}
                className="py-2.5 px-2 rounded-xl bg-[#F4F4F7] hover:bg-[#E8E6F5] flex flex-col items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
              >
                <span className="text-2xl">{card.emoji}</span>
                <span className="text-[11px] font-medium text-[#1E1B2E] truncate w-full text-center">
                  {card.label}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Gönderiyi Paylaş Picker */}
      {drawer === 'sharePost' && (
        <div className="px-4 py-3.5 bg-white border-t border-[#F0F0F5] max-h-[210px] overflow-y-auto shrink-0">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#1E1B2E]">Gönderiyi paylaş</span>
            <button
              type="button"
              onClick={() => setDrawer('plus')}
              className="text-xs font-medium text-[#6B6880] hover:text-[#1E1B2E] cursor-pointer"
            >
              Geri
            </button>
          </div>
          {publicPosts.length === 0 ? (
            <p className="text-xs text-[#6B6880] py-4 text-center">
              Paylaşılacak topluluk gönderisi bulunamadı.
            </p>
          ) : (
            <div className="space-y-1.5">
              {publicPosts.slice(0, 6).map((post) => (
                <button
                  key={post.id}
                  type="button"
                  disabled={sending}
                  onClick={() => {
                    setDrawer(null);
                    void sendDirectText(
                      `${SHARED_POST_PREFIX}${post.authorName}:\n${post.content}`,
                    );
                  }}
                  className="w-full p-2.5 rounded-xl bg-[#F5F5F9] hover:bg-[#EFECFB] text-left cursor-pointer transition-colors disabled:opacity-50"
                >
                  <p className="text-[11px] font-semibold text-[#34237A] truncate">
                    {post.authorName} · {post.category}
                  </p>
                  <p className="text-xs text-[#1E1B2E] line-clamp-1 mt-0.5">
                    {post.content}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
