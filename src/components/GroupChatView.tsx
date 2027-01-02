import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type PointerEvent } from 'react';
import {
  AlertCircle,
  Ban,
  BellOff,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flag,
  Forward,
  Gift,
  Image as ImageIcon,
  ImagePlus,
  Keyboard,
  Languages,
  Reply,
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
  Trash2,
  Undo2,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  renameGroupChat,
  deleteChatMessage,
  sendChatMessage,
  subscribeToChatMessages,
} from '../services/socialService';
import {
  ALERT_SOUND_OPTIONS,
  BUBBLE_THEMES,
  getBubbleTheme,
  getWallpaperOption,
  GREETING_CARDS,
  loadAllChatPrefs,
  loadChatPrefs,
  QUICK_EMOJIS,
  saveChatPrefs,
  WALLPAPER_OPTIONS,
  type ChatPrefs,
} from '../lib/chatPrefs';
import { compressChatImageFile, recompressChatDataImageUrl } from '../lib/imageUpload';
import { mapFirestoreError } from '../lib/firestoreErrors';
import { validatePhotoUrl } from '../lib/validation';
import { buildReplyText, parseReply } from '../lib/chatReply';
import { translateToTurkish } from '../lib/translate';
import type { ChatMessage, GroupChat, PostItem, PublicProfile, StoryItem } from '../types';
import { Avatar } from './Avatar';
import { UserProfileView } from './UserProfileView';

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

interface MediaThumb {
  id: string;
  url: string;
  name: string;
  isLocal: boolean;
  file?: File;
}

interface GroupChatViewProps {
  chat: GroupChat;
  profile: PublicProfile;
  members?: PublicProfile[];
  publicPosts?: PostItem[];
  allChats?: GroupChat[];
  storyMedia?: StoryItem[];
  onBack: () => void;
  onChatUpdated?: (next: GroupChat) => void;
}

const CANCELLED_CALL_TEXT = 'İptal edilen sesli arama';
const SHARED_POST_PREFIX = 'Paylaşılan gönderi — ';
const SHARED_STORY_PREFIX = 'Paylaşılan hikâye — ';
const SHARED_IMAGE_PREFIX = '[IMG]';

interface ParsedImageMessage {
  url: string;
  caption: string;
}

function parseImageMessage(raw: string): ParsedImageMessage | null {
  if (!raw.startsWith(SHARED_IMAGE_PREFIX)) return null;
  const rest = raw.slice(SHARED_IMAGE_PREFIX.length);
  const newlineIdx = rest.indexOf('\n');
  const url = (newlineIdx === -1 ? rest : rest.slice(0, newlineIdx)).trim();
  const caption = newlineIdx === -1 ? '' : rest.slice(newlineIdx + 1).trim();
  if (!url || validatePhotoUrl(url) !== null) {
    return null;
  }
  return { url, caption };
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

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
  allChats = [],
  storyMedia = [],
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
  const [profilePreviewUser, setProfilePreviewUser] = useState<PublicProfile | null>(null);
  const [prefs, setPrefs] = useState<ChatPrefs>(() => loadChatPrefs(profile.uid, chat.id));

  // Search inside chat
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Device thumbnails & quick media picker state
  const [thumbs, setThumbs] = useState<MediaThumb[]>([]);
  const [selectedThumb, setSelectedThumb] = useState<MediaThumb | null>(null);
  const [thumbCaption, setThumbCaption] = useState('');
  const [compressingImage, setCompressingImage] = useState(false);
  const albumInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const thumbUrlsRef = useRef<string[]>([]);

  // Image preview lightbox & forward sheet
  const [previewImage, setPreviewImage] = useState<{ url: string; caption: string } | null>(null);
  const [forwardingMessage, setForwardingMessage] = useState<ChatMessage | null>(null);
  const [forwardingChatId, setForwardingChatId] = useState<string | null>(null);

  // Mesaja basılı tutunca açılan menü
  const [menuMessage, setMenuMessage] = useState<ChatMessage | null>(null);
  const [deletingMessage, setDeletingMessage] = useState(false);
  const hiddenKey = `orbit_hidden_msgs_${profile.uid}_${chat.id}`;
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const pressTimerRef = useRef<number | null>(null);
  const pressStartRef = useRef({ x: 0, y: 0 });
  const longPressedRef = useRef(false);

  useEffect(() => {
    setMenuMessage(null);
    try {
      setHiddenIds(new Set(JSON.parse(localStorage.getItem(hiddenKey) ?? '[]') as string[]));
    } catch {
      setHiddenIds(new Set());
    }
  }, [hiddenKey]);

  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const styleKey = `orbit_msg_style_${profile.uid}_${chat.id}`;
  const [msgStyles, setMsgStyles] = useState<Record<string, ChatPrefs['bubble']>>({});

  useEffect(() => {
    setReplyTo(null);
    try {
      setMsgStyles(JSON.parse(localStorage.getItem(styleKey) ?? '{}'));
    } catch {
      setMsgStyles({});
    }
  }, [styleKey]);

  const handleStyleMessage = (msg: ChatMessage, bubble: ChatPrefs['bubble']) => {
    const next = { ...msgStyles, [msg.id]: bubble };
    setMsgStyles(next);
    try {
      localStorage.setItem(styleKey, JSON.stringify(next));
    } catch {
      // Depolama kapalıysa yalnızca bu oturumda kalır.
    }
    setMenuMessage(null);
  };

  const describeMessage = (raw: string) => {
    const { body } = parseReply(raw);
    const img = parseImageMessage(body);
    return img ? img.caption || 'Fotoğraf' : body;
  };

  const translatableText = (raw: string) => {
    const { body } = parseReply(raw);
    const img = parseImageMessage(body);
    if (img) return img.caption;
    return body.replace(SHARED_POST_PREFIX, '').replace(SHARED_STORY_PREFIX, '');
  };

  // Çeviriler sohbetin içinde, mesajın altında gösterilir
  const [translations, setTranslations] = useState<Record<string, string>>({});

  const handleTranslate = async (msg: ChatMessage) => {
    setMenuMessage(null);
    const remove = () =>
      setTranslations((prev) => {
        const next = { ...prev };
        delete next[msg.id];
        return next;
      });
    if (translations[msg.id]) {
      remove();
      return;
    }
    setTranslations((prev) => ({ ...prev, [msg.id]: 'Çevriliyor...' }));
    try {
      const result = await translateToTurkish(translatableText(msg.text));
      setTranslations((prev) => ({ ...prev, [msg.id]: result }));
    } catch {
      remove();
      setToast('Bu mesaj çevrilemedi.');
    }
  };

  const cancelPress = () => {
    if (pressTimerRef.current !== null) window.clearTimeout(pressTimerRef.current);
    pressTimerRef.current = null;
  };

  useEffect(() => cancelPress, []);

  const longPressHandlers = (msg: ChatMessage) => ({
    onPointerDown: (e: PointerEvent) => {
      cancelPress();
      longPressedRef.current = false;
      if (e.button !== 0) return;
      pressStartRef.current = { x: e.clientX, y: e.clientY };
      pressTimerRef.current = window.setTimeout(() => {
        longPressedRef.current = true;
        setMenuMessage(msg);
      }, 450);
    },
    onPointerMove: (e: PointerEvent) => {
      const { x, y } = pressStartRef.current;
      if (Math.hypot(e.clientX - x, e.clientY - y) > 10) cancelPress();
    },
    onPointerUp: cancelPress,
    onPointerLeave: cancelPress,
    onPointerCancel: cancelPress,
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault();
      cancelPress();
      setMenuMessage(msg);
    },
    // Basılı tutma bittiğinde fotoğraf açma / arama gibi dokunma işlemleri tetiklenmesin
    onClickCapture: (e: MouseEvent) => {
      if (!longPressedRef.current) return;
      longPressedRef.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  });

  const handleHideMessage = (msg: ChatMessage) => {
    const next = new Set(hiddenIds).add(msg.id);
    setHiddenIds(next);
    try {
      localStorage.setItem(hiddenKey, JSON.stringify(Array.from(next)));
    } catch {
      // Depolama kapalıysa yalnızca bu oturumda gizli kalır.
    }
    setMenuMessage(null);
  };

  const handleUnsendMessage = async (msg: ChatMessage) => {
    if (deletingMessage) return;
    setDeletingMessage(true);
    try {
      await deleteChatMessage({
        chatId: chat.id,
        messageId: msg.id,
        uid: profile.uid,
        isLast: messages[messages.length - 1]?.id === msg.id,
      });
      setToast('Mesaj herkesten silindi.');
      setMenuMessage(null);
    } catch {
      setToast('Mesaj silinemedi. Lütfen tekrar deneyin.');
    } finally {
      setDeletingMessage(false);
    }
  };

  // Voice dictation state
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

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
    setSendError(null);
    setDrawer(null);
    setSelectedThumb(null);
    setThumbCaption('');
    setEditingName(false);
    setSearchOpen(false);
    setSearchQuery('');
    setForwardingMessage(null);
    setPreviewImage(null);
    setMode('chat');
    setSettingsSheet(null);
  }, [chat.id, chat.name, profile.uid]);

  useEffect(() => {
    return () => {
      thumbUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop error on unmount
      }
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (profilePreviewUser) return;
      if (settingsSheet) setSettingsSheet(null);
      else if (menuMessage) setMenuMessage(null);
      else if (forwardingMessage) setForwardingMessage(null);
      else if (previewImage) setPreviewImage(null);
      else if (drawer) setDrawer(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [profilePreviewUser, settingsSheet, menuMessage, forwardingMessage, previewImage, drawer]);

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
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    const shown = messages.filter((m) => !hiddenIds.has(m.id));
    if (!q) return shown;
    return shown.filter(
      (m) =>
        m.text.toLocaleLowerCase('tr-TR').includes(q) ||
        m.senderName.toLocaleLowerCase('tr-TR').includes(q),
    );
  }, [messages, searchQuery, hiddenIds]);

  const sendDirectText = async (body: string): Promise<boolean> => {
    const trimmed = body.trim();
    if (!trimmed || sending) return false;
    if (prefs.blocked) {
      setToast('Engellenmiş sohbete mesaj gönderilemez.');
      return false;
    }
    setSendError(null);
    setSending(true);
    try {
      await sendChatMessage({ chatId: chat.id, sender: profile, text: trimmed });
      setText('');
      return true;
    } catch (err) {
      setSendError(
        mapFirestoreError(err, 'Mesaj gönderilemedi. Lütfen tekrar deneyin.', {
          isMediaWrite: trimmed.startsWith('[IMG]data:image/'),
        }),
      );
      return false;
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!replyTo || !text.trim()) {
      await sendDirectText(text);
      return;
    }
    const sent = await sendDirectText(
      buildReplyText(replyTo.senderName, describeMessage(replyTo.text), text.slice(0, 1000)),
    );
    if (sent) setReplyTo(null);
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

  const remoteStoryThumbs = useMemo<MediaThumb[]>(() => {
    const seen = new Set<string>();
    const list: MediaThumb[] = [];
    for (const st of storyMedia) {
      if (
        st.visibility === 'public' &&
        st.imageURL &&
        validatePhotoUrl(st.imageURL) === null &&
        !seen.has(st.imageURL)
      ) {
        seen.add(st.imageURL);
        list.push({
          id: `story_${st.id}`,
          url: st.imageURL,
          name: st.text || st.authorName || 'Hikâye görseli',
          isLocal: false,
        });
      }
      if (list.length >= 16) break;
    }
    return list;
  }, [storyMedia]);

  const quickStripThumbs = useMemo<MediaThumb[]>(() => {
    return [...thumbs, ...remoteStoryThumbs];
  }, [thumbs, remoteStoryThumbs]);

  const forwardTargetChats = useMemo(() => {
    const prefsMap = loadAllChatPrefs(profile.uid);
    return allChats.filter((c) => c.id !== chat.id && !prefsMap[c.id]?.blocked);
  }, [allChats, chat.id, profile.uid]);

  const handleMediaSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      setToast('Lütfen galeriden bir fotoğraf seçin.');
      return;
    }
    const added: MediaThumb[] = imageFiles.map((file, idx) => {
      const url = URL.createObjectURL(file);
      thumbUrlsRef.current.push(url);
      return { id: `${Date.now()}_${idx}`, url, name: file.name, isLocal: true, file };
    });
    setThumbs((prev) => {
      const combined = [...added, ...prev];
      const kept = combined.slice(0, 14);
      const dropped = combined.slice(14);
      for (const item of dropped) {
        if (item.isLocal) {
          URL.revokeObjectURL(item.url);
          thumbUrlsRef.current = thumbUrlsRef.current.filter((u) => u !== item.url);
        }
      }
      return kept;
    });
    setSelectedThumb(added[0]);
    setThumbCaption('');
    setDrawer('plus');
  };

  const handleSendSelectedThumb = async (thumb: MediaThumb, caption: string) => {
    if (compressingImage || sending) return;
    let payloadUrl = thumb.url;
    if (thumb.isLocal && thumb.file) {
      setCompressingImage(true);
      try {
        payloadUrl = await compressChatImageFile(thumb.file);
      } catch (err) {
        setToast(
          err instanceof Error
            ? err.message
            : 'Fotoğraf hazırlanamadı. Lütfen tekrar deneyin.',
        );
        return;
      } finally {
        setCompressingImage(false);
      }
    } else if (payloadUrl.startsWith('data:image/') && payloadUrl.length > 175000) {
      setCompressingImage(true);
      try {
        payloadUrl = await recompressChatDataImageUrl(payloadUrl);
      } catch (err) {
        setToast(
          err instanceof Error
            ? err.message
            : 'Fotoğraf boyutu küçültülemedi. Lütfen başka bir görsel seçin.',
        );
        return;
      } finally {
        setCompressingImage(false);
      }
    }
    if (!payloadUrl || validatePhotoUrl(payloadUrl) !== null) {
      setToast('Lütfen galeriden geçerli bir fotoğraf seçin.');
      return;
    }
    const cleanCaption = caption.trim().slice(0, 380);
    const payload = `${SHARED_IMAGE_PREFIX}${payloadUrl}${cleanCaption ? `\n${cleanCaption}` : ''}`;
    const sent = await sendDirectText(payload);
    if (!sent) return;
    setSelectedThumb(null);
    setThumbCaption('');
    setDrawer(null);
  };

  const handleForwardToChat = async (targetChat: GroupChat) => {
    if (!forwardingMessage || forwardingChatId) return;
    setForwardingChatId(targetChat.id);
    try {
      await sendChatMessage({
        chatId: targetChat.id,
        sender: profile,
        text: forwardingMessage.text,
      });
      setToast(`"${targetChat.name}" sohbetine iletildi.`);
      setForwardingMessage(null);
    } catch {
      setToast('Mesaj iletilemedi. Lütfen tekrar deneyin.');
    } finally {
      setForwardingChatId(null);
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    const img = parseImageMessage(msg.text);
    const copyText = img
      ? [img.caption, img.url].filter(Boolean).join('\n')
      : msg.text.startsWith(SHARED_POST_PREFIX)
        ? msg.text.slice(SHARED_POST_PREFIX.length)
        : msg.text.startsWith(SHARED_STORY_PREFIX)
          ? msg.text.slice(SHARED_STORY_PREFIX.length)
          : msg.text;
    try {
      await navigator.clipboard.writeText(copyText);
      setToast('Kopyalandı.');
    } catch {
      setToast('Kopyalanamadı.');
    }
    setForwardingMessage(null);
  };

  const handleVoiceToggle = () => {
    if (prefs.blocked) {
      setToast('Engellenmiş sohbete mesaj gönderilemez.');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setToast('Tarayıcınız sesle yazmayı desteklemiyor. Metin alanını kullanabilirsiniz.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'tr-TR';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setText((prev) =>
            (prev.trim() ? `${prev.trim()} ${transcript}` : transcript).slice(0, 1000),
          );
          inputRef.current?.focus();
        }
      };
      rec.onerror = () => {
        setListening(false);
        setToast('Mikrofon erişilemedi veya ses algılanamadı.');
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setToast('Sesle yazma başlatılamadı.');
    }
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
      <div className="fixed inset-0 z-40 h-[100dvh] bg-white lg:bg-[#F5F5F9] lg:p-4 flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]">
        <div className="flex-1 min-h-0 flex flex-col bg-white lg:max-w-[780px] lg:w-full lg:mx-auto lg:rounded-2xl lg:border lg:border-[#E6E6EE] overflow-hidden">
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

        <div className="flex-1 min-h-0 overflow-y-auto px-5 pb-6">
          {/* Avatar + Editable Chat Name */}
          <div className="flex flex-col items-center text-center pt-1 pb-5">
            {directPartner ? (
              <Avatar
                name={directPartner.displayName}
                src={directPartner.photoURL}
                size="xl"
              />
            ) : (
              <div className="w-24 h-24 rounded-full bg-[#F1F1F3] text-[#1E1B2E] flex items-center justify-center">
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

          {/* Grouped Settings Sections */}
          <div className="space-y-4 mt-3">
            {/* Group 1: Görünüm */}
            <div>
              <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#7B7891]">
                Görünüm
              </p>
              <div className="bg-[#F9F9FC] border border-[#EAEAF1] rounded-2xl divide-y divide-[#EFEFF5] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSettingsSheet('bubble')}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#F1F1F3] text-[#1E1B2E] flex items-center justify-center shrink-0">
                      <Palette className="w-[18px] h-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold text-[#1E1B2E]">
                        Sohbet balonu
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate">
                        {bubbleTheme.label} rengi aktif
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`w-4 h-4 rounded-full ${bubbleTheme.swatchClass}`} />
                    <ChevronRight className="w-4 h-4 text-[#B0AEC0]" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSettingsSheet('wallpaper')}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#FFF1EB] text-[#E56B2E] flex items-center justify-center shrink-0">
                      <PaintRoller className="w-[18px] h-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold text-[#1E1B2E]">
                        Duvar kâğıdı
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate">
                        Arka plan temasını özelleştir
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-medium text-[#7B7891]">{wallpaper.label}</span>
                    <ChevronRight className="w-4 h-4 text-[#B0AEC0]" />
                  </div>
                </button>
              </div>
            </div>

            {/* Group 2: Bildirimler ve sohbet */}
            <div>
              <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#7B7891]">
                Bildirimler ve sohbet
              </p>
              <div className="bg-[#F9F9FC] border border-[#EAEAF1] rounded-2xl divide-y divide-[#EFEFF5] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSettingsSheet('sound')}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#E8F7F7] text-[#0E9FA5] flex items-center justify-center shrink-0">
                      <Music className="w-[18px] h-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold text-[#1E1B2E]">
                        Uyarı sesleri
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate">
                        Gelen mesaj bildirim sesi
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-medium text-[#7B7891]">{soundLabel}</span>
                    <ChevronRight className="w-4 h-4 text-[#B0AEC0]" />
                  </div>
                </button>

                <div className="w-full px-3.5 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#F1F1F5] text-[#1E1B2E] flex items-center justify-center shrink-0">
                      <BellOff className="w-[18px] h-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold text-[#1E1B2E]">
                        Mesajları sessize al
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate">
                        Yeni mesaj bildirimlerini kapat
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.muteMessages}
                    onClick={() => updatePrefs({ muteMessages: !prefs.muteMessages })}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                      prefs.muteMessages ? 'bg-[#34237A]' : 'bg-[#DCDCea]'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        prefs.muteMessages ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="w-full px-3.5 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#F1F1F5] text-[#1E1B2E] flex items-center justify-center shrink-0">
                      <PhoneOff className="w-[18px] h-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold text-[#1E1B2E]">
                        Çağrıları sessize al
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate">
                        Sesli arama uyarılarını sustur
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.muteCalls}
                    onClick={() => updatePrefs({ muteCalls: !prefs.muteCalls })}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                      prefs.muteCalls ? 'bg-[#34237A]' : 'bg-[#DCDCea]'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        prefs.muteCalls ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="w-full px-3.5 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#EEF2FF] text-[#3B5BDB] flex items-center justify-center shrink-0">
                      <Pin className="w-[18px] h-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold text-[#1E1B2E]">
                        Üste sabitle
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate">
                        Gelen kutusunun en üstünde tut
                      </p>
                    </div>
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
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                      prefs.pinned ? 'bg-[#34237A]' : 'bg-[#DCDCea]'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        prefs.pinned ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* Group 3: Güvenlik */}
            <div>
              <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#7B7891]">
                Güvenlik
              </p>
              <div className="bg-[#F9F9FC] border border-[#EAEAF1] rounded-2xl divide-y divide-[#EFEFF5] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSettingsSheet('report')}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                      <Flag className="w-[18px] h-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold text-[#1E1B2E]">Bildir</p>
                      <p className="text-[12px] text-[#7B7891] truncate">
                        Uygunsuz içeriği veya davranışı ilet
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#B0AEC0]" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const nextBlocked = !prefs.blocked;
                    updatePrefs({ blocked: nextBlocked });
                    setToast(
                      nextBlocked
                        ? 'Sohbet engellendi.'
                        : 'Sohbetin engeli kaldırıldı.',
                    );
                  }}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-red-50/70 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#F1F1F3] text-[#1E1B2E] flex items-center justify-center shrink-0">
                      <Ban className="w-[18px] h-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold text-red-600">
                        {prefs.blocked ? 'Engeli kaldır' : 'Engelle'}
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate">
                        {prefs.blocked
                          ? 'Mesajlaşmaya tekrar izin ver'
                          : 'Bu sohbetten mesaj almayı durdur'}
                      </p>
                    </div>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Settings Bottom Sheets */}
        {settingsSheet !== null && (
          <div
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-end justify-center"
            onClick={() => setSettingsSheet(null)}
          >
            {/* More Options Sheet (Grouped List) */}
            {settingsSheet === 'more' && (
              <div
                className="w-full max-w-[520px] bg-[#F4F4F7] rounded-t-3xl px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl max-h-[85dvh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="w-10 h-1 rounded-full bg-[#CFCFD9] mx-auto mb-3" />
                <div className="flex items-center justify-between px-1 mb-3">
                  <h2 className="text-[16px] font-bold text-[#12101A]">Sohbet seçenekleri</h2>
                  <button
                    type="button"
                    onClick={() => setSettingsSheet(null)}
                    aria-label="Kapat"
                    className="w-8 h-8 rounded-full bg-white hover:bg-[#EBEBF2] flex items-center justify-center text-[#5A576C] cursor-pointer shadow-xs"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="bg-white rounded-2xl border border-[#E8E8F0] divide-y divide-[#F2F2F6] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsSheet(null);
                      setNameDraft(chatName);
                      setEditingName(true);
                    }}
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#F1F1F3] text-[#1E1B2E] flex items-center justify-center shrink-0">
                      <Pencil className="w-[17px] h-[17px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-semibold text-[#12101A]">
                        Sohbet adını düzenle
                      </p>
                      <p className="text-[12px] text-[#7B7891] truncate">{chatName}</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsSheet('members')}
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#E8F7F7] text-[#0E9FA5] flex items-center justify-center shrink-0">
                      <Users className="w-[17px] h-[17px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-semibold text-[#12101A]">
                        Katılımcılar
                      </p>
                      <p className="text-[12px] text-[#7B7891] tabular-nums">
                        {chatMembers.length} üye
                      </p>
                    </div>
                  </button>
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
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-red-50/70 cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#F1F1F3] text-[#1E1B2E] flex items-center justify-center shrink-0">
                      <Ban className="w-[17px] h-[17px]" />
                    </span>
                    <span className="text-[14.5px] font-semibold text-red-600">
                      {prefs.blocked ? 'Engeli kaldır' : 'Engelle'}
                    </span>
                  </button>
                </div>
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
                            ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#181523] ring-[#1E1B2E] dark:ring-white'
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
                            ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#181523] ring-[#34237A] dark:ring-[#9E8CFF]'
                            : ''
                        }`}
                      >
                        {prefs.wallpaper === opt.id && (
                          <Check
                            className={`w-5 h-5 ${
                              opt.isDark ? 'text-white' : 'text-[#34237A] dark:text-[#C4B5FD]'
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
                        <Check className="w-4 h-4 text-[#1E1B2E]" strokeWidth={2.5} />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Profili görüntüle / Üyeler */}
            {settingsSheet === 'members' && (
              <div
                className="w-full max-w-[520px] bg-white rounded-t-3xl px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-h-[70dvh] flex flex-col shadow-2xl"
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
                  {chatMembers.map((m) => {
                    const isMe = m.uid === profile.uid;
                    return (
                      <button
                        key={m.uid}
                        type="button"
                        disabled={isMe}
                        onClick={() => {
                          setSettingsSheet(null);
                          setProfilePreviewUser(m);
                        }}
                        className="w-full py-2.5 px-1 flex items-center gap-3 text-left hover:bg-[#FAFAFC] rounded-xl cursor-pointer disabled:cursor-default disabled:hover:bg-transparent"
                      >
                        <Avatar name={m.displayName} src={m.photoURL} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#1E1B2E] truncate">
                            {m.displayName}
                            {isMe ? ' (Sen)' : ''}
                          </p>
                          <p className="text-xs font-mono text-[#7B7891] truncate">
                            @{m.username}
                          </p>
                        </div>
                        {!isMe && (
                          <ChevronRight className="w-4 h-4 text-[#B5B3C4] shrink-0" />
                        )}
                      </button>
                    );
                  })}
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

        {/* Participant Public Profile Modal */}
        {profilePreviewUser && (
          <UserProfileView
            currentUser={profile}
            targetUser={profilePreviewUser}
            members={members}
            onClose={() => setProfilePreviewUser(null)}
          />
        )}
      </div>
    );
  }

  // --- MAIN CHAT VIEW (matching Screenshots 1 & 2) ---
  return (
    <div className="fixed inset-0 z-40 h-[100dvh] bg-white lg:bg-[#F5F5F9] lg:p-4 flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]">
      <div className="flex-1 min-h-0 flex flex-col bg-white lg:max-w-[780px] lg:w-full lg:mx-auto lg:rounded-2xl lg:border lg:border-[#E6E6EE] overflow-hidden">
      <input
        ref={albumInputRef}
        type="file"
        accept="image/*"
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
            <PhoneCall className="w-3.5 h-3.5 text-current animate-pulse" />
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
              <div className="w-8 h-8 rounded-full bg-[#F1F1F3] text-[#1E1B2E] flex items-center justify-center shrink-0">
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
      <div className={`flex-1 min-h-0 overflow-y-auto px-3.5 py-4 space-y-2.5 ${wallpaper.bgClass}`}>
        {loading ? (
          <div className="h-full flex items-center justify-center text-[#6B6880] gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin text-[#8A889E]" />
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
            <div className="w-12 h-12 rounded-full bg-[#F1F1F3] dark:bg-[#221E31] text-[#1E1B2E] dark:text-[#F4F3F9] flex items-center justify-center mb-3">
              <Users className="w-5 h-5" />
            </div>
            <p
              className={`text-sm font-semibold ${
                wallpaper.isDark ? 'text-white' : 'text-[#1E1B2E] dark:text-[#F4F3F9]'
              }`}
            >
              {searchQuery ? 'Sonuç bulunamadı' : 'Sohbet hazır'}
            </p>
            <p className="text-xs text-[#8A889E] dark:text-[#A8A4BD] mt-1">
              {searchQuery
                ? 'Farklı bir kelime deneyebilirsiniz.'
                : 'İlk mesajı yazarak konuşmayı başlatın.'}
            </p>
          </div>
        ) : (
          visibleMessages.map((msg, idx) => {
            const isMine = msg.senderId === profile.uid;
            const prev = idx > 0 ? visibleMessages[idx - 1] : null;
            const curMs = msg.createdAt?.toMillis?.() ?? 0;
            const prevMs = prev?.createdAt?.toMillis?.() ?? 0;
            const showDate = !prev || (curMs > 0 && curMs - prevMs > 30 * 60 * 1000);
            const { reply, body } = parseReply(msg.text);
            const view = { ...msg, text: body };
            const ownTheme = msgStyles[msg.id] ? getBubbleTheme(msgStyles[msg.id]) : null;
            const bubbleColor =
              ownTheme?.bubbleClass ??
              (isMine
                ? bubbleTheme.bubbleClass
                : wallpaper.isDark
                  ? 'bg-[#262334] text-white'
                  : 'bg-[#F1F1F3] dark:bg-[#221E31] text-[#1E1B2E] dark:text-[#F4F3F9]');
            const isColored = isMine || Boolean(ownTheme);
            // Balonun kuyruğu, balonun rengini devralır
            const tail = (
              <span
                aria-hidden="true"
                className={`absolute bottom-0 w-2.5 h-3.5 bg-inherit ${
                  isMine
                    ? '-right-1.5 [clip-path:polygon(0_0,0_100%,100%_100%)]'
                    : '-left-1.5 [clip-path:polygon(100%_0,0_100%,100%_100%)]'
                }`}
              />
            );
            const isCancelledCall = msg.text === CANCELLED_CALL_TEXT;
            const isSharedPost = body.startsWith(SHARED_POST_PREFIX);
            const isSharedStory = body.startsWith(SHARED_STORY_PREFIX);
            const isSharedCard = isSharedPost || isSharedStory;
            const imageData = parseImageMessage(body);

            return (
              <div key={msg.id}>
                {showDate && curMs > 0 && (
                  <p className="text-center text-[11px] font-medium text-[#8A889E] my-3">
                    {formatDateDivider(curMs)}
                  </p>
                )}

                <div
                  {...longPressHandlers(msg)}
                  className={`flex items-end gap-2 select-none [-webkit-touch-callout:none] ${isMine ? 'justify-end' : 'justify-start'}`}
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
                      <span className="w-9 h-9 rounded-full bg-white text-[#1E1B2E] flex items-center justify-center shrink-0">
                        <PhoneOff className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold leading-tight">
                          İptal edilen sesli arama
                        </p>
                        <p className="text-[11px] text-white/85 mt-0.5">
                          Tekrar aramak için dokunun
                        </p>
                      </div>
                    </button>
                  ) : imageData ? (
                    <div
                      className={`flex items-center gap-2 max-w-[85%] ${
                        isMine ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewImage(imageData)}
                        className={`overflow-hidden rounded-2xl text-left cursor-pointer hover:opacity-95 transition-opacity ${
                          isMine
                            ? `${bubbleTheme.bubbleClass}`
                            : wallpaper.isDark
                              ? 'bg-[#262334] text-white'
                              : 'bg-[#F1F1F3] text-[#1E1B2E]'
                        }`}
                      >
                        <img
                          src={imageData.url}
                          alt={imageData.caption || 'Paylaşılan görsel'}
                          referrerPolicy="no-referrer"
                          className="w-[210px] sm:w-[240px] max-h-[240px] object-cover block bg-[#E8E8EE]"
                        />
                        {imageData.caption && (
                          <p className="px-3 py-1.5 text-[13px] leading-snug break-words">
                            {imageData.caption}
                          </p>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setForwardingMessage(view)}
                        aria-label="İlet veya paylaş"
                        title="İlet / Paylaş"
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                          wallpaper.isDark
                            ? 'bg-white/15 hover:bg-white/25 text-white'
                            : 'bg-[#F4F4F6] hover:bg-[#E7E7EC] text-[#1E1B2E]'
                        }`}
                      >
                        <Forward className="w-4 h-4" strokeWidth={1.9} />
                      </button>
                    </div>
                  ) : isSharedCard ? (
                    <div
                      className={`flex items-center gap-2 max-w-[85%] ${
                        isMine ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      <div
                        className={`relative shadow-sm rounded-2xl px-3.5 py-2.5 min-w-0 ${bubbleColor} ${
                          isMine ? 'rounded-br-none' : 'rounded-bl-none'
                        }`}
                      >
                        {tail}
                        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide opacity-80 mb-1">
                          <Play className="w-3 h-3 fill-current" />
                          {isSharedStory ? 'Paylaşılan hikâye' : 'Paylaşılan gönderi'}
                        </div>
                        <p className="text-[13.5px] leading-snug whitespace-pre-wrap break-words">
                          {body.slice(
                            isSharedStory
                              ? SHARED_STORY_PREFIX.length
                              : SHARED_POST_PREFIX.length,
                          )}
                        </p>
                        <p
                          className={`text-[10px] mt-1 tabular-nums text-right ${
                            isColored ? 'text-white/70' : 'text-[#8A889E]'
                          }`}
                        >
                          {formatMessageTime(curMs)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setForwardingMessage(view)}
                        aria-label="İlet veya paylaş"
                        title="İlet / Paylaş"
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                          wallpaper.isDark
                            ? 'bg-white/15 hover:bg-white/25 text-white'
                            : 'bg-[#F4F4F6] hover:bg-[#E7E7EC] text-[#1E1B2E]'
                        }`}
                      >
                        <Forward className="w-4 h-4" strokeWidth={1.9} />
                      </button>
                    </div>
                  ) : (
                    <div
                      className={`relative shadow-sm max-w-[78%] rounded-2xl px-3.5 py-2 ${bubbleColor} ${
                        isMine ? 'rounded-br-none' : 'rounded-bl-none'
                      }`}
                    >
                      {tail}
                      {reply && (
                        <div className="mb-1.5 border-l-2 border-current pl-2 opacity-75">
                          <p className="text-[11px] font-semibold">{reply.name}</p>
                          <p className="text-[12px] line-clamp-2 break-words">{reply.snippet}</p>
                        </div>
                      )}
                      {!isMine && chat.memberIds.length > 2 && (
                        <p className="text-[11px] font-semibold text-[#7C5CFF] mb-0.5">
                          {msg.senderName}
                        </p>
                      )}
                      <p className="text-[14px] leading-relaxed break-words whitespace-pre-wrap">
                        {body}
                      </p>
                      <p
                        className={`text-[10px] mt-0.5 tabular-nums text-right ${
                          isColored ? 'text-white/70' : 'text-[#8A889E]'
                        }`}
                      >
                        {formatMessageTime(curMs)}
                      </p>
                    </div>
                  )}
                </div>
                {translations[msg.id] && (
                  <div className={`mt-1 flex ${isMine ? 'justify-end' : 'justify-start pl-9'}`}>
                    <p className="max-w-[78%] rounded-xl border border-[#E6E6EE] bg-white px-3 py-1.5 text-[13.5px] leading-snug text-[#1E1B2E] whitespace-pre-wrap break-words">
                      {translations[msg.id]}
                    </p>
                  </div>
                )}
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

      {/* Mesaj menüsü */}
      {menuMessage && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-end justify-center"
          onClick={() => setMenuMessage(null)}
        >
          <div
            role="menu"
            className="w-full sm:max-w-[440px] max-h-[80vh] overflow-y-auto bg-white text-[#1E1B2E] rounded-t-2xl px-3 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {menuMessage.text !== CANCELLED_CALL_TEXT &&
              !parseImageMessage(parseReply(menuMessage.text).body) && (
                <div className="px-3 pb-2 mb-1 border-b border-[#EFEFF5] flex items-center justify-between gap-2">
                  <span className="text-xs text-[#6B6880]">Balon rengi</span>
                  <div className="flex gap-2">
                    {BUBBLE_THEMES.map((theme) => (
                      <button
                        key={theme.id}
                        type="button"
                        aria-label={theme.label}
                        onClick={() => handleStyleMessage(menuMessage, theme.id)}
                        className={`w-7 h-7 rounded-full cursor-pointer ${theme.swatchClass}`}
                      />
                    ))}
                  </div>
                </div>
              )}
            {[
              {
                label: 'Yanıtla',
                Icon: Reply,
                run: () => {
                  setReplyTo(menuMessage);
                  setMenuMessage(null);
                  window.setTimeout(() => inputRef.current?.focus(), 0);
                },
              },
              ...(translatableText(menuMessage.text)
                ? [
                    {
                      label: translations[menuMessage.id] ? 'Çeviriyi gizle' : 'Türkçeye çevir',
                      Icon: Languages,
                      run: () => void handleTranslate(menuMessage),
                    },
                  ]
                : []),
              {
                label: parseImageMessage(parseReply(menuMessage.text).body) ? 'Bağlantıyı kopyala' : 'Kopyala',
                Icon: Copy,
                run: () => {
                  void handleCopyMessage({ ...menuMessage, text: parseReply(menuMessage.text).body });
                  setMenuMessage(null);
                },
              },
              {
                label: 'İlet',
                Icon: Forward,
                run: () => {
                  setForwardingMessage({ ...menuMessage, text: parseReply(menuMessage.text).body });
                  setMenuMessage(null);
                },
              },
              {
                label: 'Benden sil',
                Icon: Trash2,
                run: () => handleHideMessage(menuMessage),
              },
              ...(menuMessage.senderId === profile.uid
                ? [
                    {
                      label: 'Herkesten sil',
                      Icon: Undo2,
                      run: () => void handleUnsendMessage(menuMessage),
                    },
                  ]
                : []),
            ].map(({ label, Icon, run }) => (
              <button
                key={label}
                type="button"
                role="menuitem"
                disabled={deletingMessage}
                onClick={run}
                className="w-full px-3 py-3 rounded-xl flex items-center gap-3 text-sm font-medium hover:bg-[#F4F4F7] cursor-pointer disabled:opacity-50"
              >
                <Icon className="w-5 h-5" strokeWidth={1.8} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Selected Media Preview & Send Bar */}
      {drawer === 'plus' && selectedThumb && (
        <div className="px-3 py-2.5 bg-[#FAFAFC] border-t border-[#F0F0F5] flex items-center gap-2.5 shrink-0">
          <div className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-[#E8E8EE] ring-1 ring-[#D8D8E4]">
            <img
              src={selectedThumb.url}
              alt={selectedThumb.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex-1 min-w-0">
            <input
              type="text"
              value={thumbCaption}
              maxLength={380}
              onChange={(e) => setThumbCaption(e.target.value)}
              placeholder="Görsele açıklama ekle (isteğe bağlı)..."
              className="w-full h-8 px-2.5 text-xs bg-white border border-[#E0E0EA] focus:border-[#7C5CFF] rounded-lg outline-none text-[#1E1B2E] placeholder:text-[#8A889E]"
            />
          </div>

          <button
            type="button"
            disabled={sending || compressingImage || prefs.blocked}
            onClick={() => void handleSendSelectedThumb(selectedThumb, thumbCaption)}
            className="h-8 px-3 rounded-lg bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
          >
            {sending || compressingImage ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              'Gönder'
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedThumb(null);
              setThumbCaption('');
            }}
            aria-label="Kapat"
            className="w-7 h-7 rounded-full hover:bg-[#EAEAEF] flex items-center justify-center text-[#6B6880] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Quick Horizontal Media Thumbnail Strip (always visible when '+' tray is open) */}
      {drawer === 'plus' && (
        <div className="px-3 pt-2.5 pb-1.5 bg-white border-t border-[#F0F0F5] flex items-center gap-1.5 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => albumInputRef.current?.click()}
            title="Galeriden fotoğraf seç"
            aria-label="Galeriden fotoğraf seç"
            className="w-14 h-14 sm:w-[60px] sm:h-[60px] rounded-lg bg-[#F4F4F6] hover:bg-[#EAEAEF] border border-dashed border-[#D2D2DE] flex flex-col items-center justify-center gap-0.5 text-[#1E1B2E] shrink-0 cursor-pointer transition-colors"
          >
            <ImagePlus className="w-5 h-5" strokeWidth={1.8} />
            <span className="text-[9px] font-semibold text-[#5E5B70]">Ekle</span>
          </button>

          {quickStripThumbs.map((thumb) => {
            const isSelected = selectedThumb?.id === thumb.id;
            return (
              <div
                key={thumb.id}
                className={`relative w-14 h-14 sm:w-[60px] sm:h-[60px] rounded-lg overflow-hidden shrink-0 bg-[#F1F1F3] transition-all ${
                  isSelected ? 'ring-2 ring-[#7C5CFF] ring-offset-1' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedThumb((prev) => (prev?.id === thumb.id ? null : thumb));
                    setThumbCaption('');
                  }}
                  className="w-full h-full block cursor-pointer"
                  aria-label={thumb.name}
                >
                  <img
                    src={thumb.url}
                    alt={thumb.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
                {isSelected && (
                  <span className="absolute top-1 left-1 w-4 h-4 rounded-full bg-[#7C5CFF] text-white flex items-center justify-center pointer-events-none">
                    <Check className="w-2.5 h-2.5" strokeWidth={3} />
                  </span>
                )}
                {thumb.isLocal && (
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(thumb.url);
                      thumbUrlsRef.current = thumbUrlsRef.current.filter((u) => u !== thumb.url);
                      setThumbs((prev) => prev.filter((item) => item.id !== thumb.id));
                      if (selectedThumb?.id === thumb.id) setSelectedThumb(null);
                    }}
                    aria-label="Kaldır"
                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Bottom Composer Bar (matching Screenshots 1, 2 & Attachment Tray) */}
      {replyTo && (
        <div className="px-4 py-2 border-t border-[#E6E6EE] bg-white flex items-center gap-3 shrink-0">
          <div className="min-w-0 flex-1 border-l-2 border-[#1E1B2E] pl-2">
            <p className="text-[11px] font-semibold text-[#1E1B2E]">{replyTo.senderName}</p>
            <p className="text-xs text-[#6B6880] truncate">{describeMessage(replyTo.text)}</p>
          </div>
          <button
            type="button"
            onClick={() => setReplyTo(null)}
            aria-label="Yanıtı iptal et"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#1E1B2E] hover:bg-[#F5F5F9] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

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
          <Camera className="w-[22px] h-[22px]" strokeWidth={2} />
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
            placeholder={listening ? 'Dinleniyor...' : 'Mesaj...'}
            className="flex-1 min-w-0 bg-transparent text-sm text-[#1E1B2E] placeholder:text-[#8A889E] outline-none disabled:opacity-50"
          />

          <button
            type="button"
            onClick={handleVoiceToggle}
            aria-label={listening ? 'Dinlemeyi durdur' : 'Sesle yaz'}
            title={listening ? 'Dinlemeyi durdur' : 'Sesle yaz'}
            className={`w-7 h-7 flex items-center justify-center rounded-full cursor-pointer shrink-0 transition-colors ${
              listening
                ? 'bg-[#FE2C55] text-white animate-pulse'
                : 'text-[#1E1B2E] hover:opacity-70'
            }`}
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
                setSelectedThumb(null);
                inputRef.current?.focus();
              } else {
                setDrawer('plus');
              }
            }}
            aria-label={drawer === 'plus' ? 'Klavye' : 'Daha fazla'}
            className="w-9 h-9 rounded-full bg-[#1E1B2E] dark:bg-white text-white dark:text-[#12101A] flex items-center justify-center shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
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

      {/* Expanded '+' Attachment Drawer (matching Screenshot 2 & Attachment Tray) */}
      {drawer === 'plus' && (
        <div className="px-4 py-6 sm:py-7 bg-white border-t border-[#F0F0F5] grid grid-cols-4 gap-3 shrink-0">
          <button
            type="button"
            onClick={() => albumInputRef.current?.click()}
            className="flex flex-col items-center gap-2 cursor-pointer group"
          >
            <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#F4F4F6] group-hover:bg-[#EAEAEE] flex items-center justify-center transition-colors">
              <ImageIcon className="w-6 h-6 text-[#1E1B2E]" />
            </span>
            <span className="text-[11px] sm:text-xs font-medium text-[#1E1B2E]">Albüm</span>
          </button>

          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="flex flex-col items-center gap-2 cursor-pointer group"
          >
            <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#F4F4F6] group-hover:bg-[#EAEAEE] flex items-center justify-center transition-colors">
              <Camera className="w-6 h-6 text-[#1E1B2E]" />
            </span>
            <span className="text-[11px] sm:text-xs font-medium text-[#1E1B2E]">Kamera</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawer('greetings')}
            className="flex flex-col items-center gap-2 cursor-pointer group"
          >
            <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#F4F4F6] group-hover:bg-[#EAEAEE] flex items-center justify-center transition-colors">
              <Gift className="w-6 h-6 text-[#1E1B2E]" />
            </span>
            <span className="text-[11px] sm:text-xs font-medium text-[#1E1B2E] text-center leading-tight">
              Tebrik Kartları
            </span>
          </button>

          <button
            type="button"
            onClick={() => setDrawer('sharePost')}
            className="flex flex-col items-center gap-2 cursor-pointer group"
          >
            <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#F4F4F6] group-hover:bg-[#EAEAEE] flex items-center justify-center transition-colors">
              <Play className="w-6 h-6 text-[#1E1B2E] fill-[#1E1B2E]" />
            </span>
            <span className="text-[11px] sm:text-xs font-medium text-[#1E1B2E] text-center leading-tight">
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
      {/* Image Preview Lightbox */}
      {previewImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setPreviewImage(null)}
            aria-label="Kapat"
            className="absolute top-5 right-5 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={previewImage.url}
            alt={previewImage.caption || 'Görsel önizleme'}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[80vh] rounded-2xl object-contain"
          />
          {previewImage.caption && (
            <p
              onClick={(e) => e.stopPropagation()}
              className="mt-3 text-sm text-white/90 text-center max-w-md"
            >
              {previewImage.caption}
            </p>
          )}
        </div>
      )}

      {/* Forward / Share Message Sheet */}
      {forwardingMessage && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-end justify-center"
          onClick={() => !forwardingChatId && setForwardingMessage(null)}
        >
          <div
            className="w-full sm:max-w-[440px] bg-white rounded-t-2xl px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-h-[70vh] flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative flex items-center justify-center mb-3 shrink-0">
              <h2 className="text-[16px] font-bold text-[#1E1B2E]">İlet / Paylaş</h2>
              <button
                type="button"
                onClick={() => setForwardingMessage(null)}
                aria-label="Kapat"
                className="absolute right-0 w-8 h-8 flex items-center justify-center hover:bg-[#F5F5F9] rounded-full cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleCopyMessage(forwardingMessage)}
              className="w-full mb-3 px-3.5 py-2.5 rounded-xl bg-[#F4F4F7] hover:bg-[#EAEAEE] flex items-center gap-2.5 text-sm font-medium text-[#1E1B2E] cursor-pointer shrink-0"
            >
              <Copy className="w-4 h-4 text-[#1E1B2E]" />
              <span>
                {parseImageMessage(forwardingMessage.text)
                  ? 'Bağlantıyı kopyala'
                  : 'Metni kopyala'}
              </span>
            </button>

            <div className="overflow-y-auto divide-y divide-[#F2F2F6]">
              {forwardTargetChats.length === 0 ? (
                <p className="text-xs text-[#6B6880] py-5 text-center">
                  İletilecek başka sohbet bulunmuyor.
                </p>
              ) : (
                forwardTargetChats.map((target) => (
                  <div
                    key={target.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-[#F1F1F3] text-[#1E1B2E] flex items-center justify-center shrink-0">
                        <Users className="w-4 h-4" />
                      </div>
                      <span className="text-sm font-medium text-[#1E1B2E] truncate">
                        {target.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(forwardingChatId)}
                      onClick={() => void handleForwardToChat(target)}
                      className="h-8 px-3.5 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {forwardingChatId === target.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        'Gönder'
                      )}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
