import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Camera,
  CameraOff,
  Eye,
  Heart,
  Loader2,
  Radio,
  Send,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  adjustLiveViewerCount,
  endLiveStream,
  likeLiveStream,
  sendLiveChatMessage,
  startLiveStream,
  subscribeToLiveChatMessages,
  subscribeToLiveStreamDoc,
  subscribeToLiveStreams,
} from '../services/socialService';
import { LIMITS } from '../lib/validation';
import {
  LIVE_CATEGORIES,
  type LiveCategory,
  type LiveChatMessage,
  type LiveStream,
  type PublicProfile,
} from '../types';
import { Avatar } from './Avatar';

interface LiveStreamsModalProps {
  currentUser: PublicProfile;
  onClose: () => void;
}

type LiveMode = 'discover' | 'setup' | 'room';

function getCategoryBackdrop(category: LiveCategory): string {
  switch (category) {
    case 'Oyun':
      return 'from-[#0D1333] via-[#1D2461] to-[#3B185F]';
    case 'Müzik':
      return 'from-[#2A0E37] via-[#6D1B58] to-[#D83A56]';
    case 'Yemek':
      return 'from-[#2B170A] via-[#7A3410] to-[#C2591B]';
    case 'Sohbet':
      return 'from-[#120F2D] via-[#2D1F66] to-[#114B5F]';
    default:
      return 'from-[#141122] via-[#28224A] to-[#4A2545]';
  }
}

export function LiveStreamsModal({ currentUser, onClose }: LiveStreamsModalProps) {
  const [mode, setMode] = useState<LiveMode>('discover');
  const [streams, setStreams] = useState<LiveStream[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  // Setup state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<LiveCategory>('Sohbet');
  const [starting, setStarting] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  // Active room state
  const [activeStream, setActiveStream] = useState<LiveStream | null>(null);
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [endingStream, setEndingStream] = useState(false);
  const [floatingHearts, setFloatingHearts] = useState<number[]>([]);

  // Optional camera preview when hosting
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const joinedAsViewerIdRef = useRef<string | null>(null);

  const stopCamera = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  const toggleCamera = async () => {
    if (cameraActive) {
      stopCamera();
      return;
    }
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Bu tarayıcıda kamera desteği bulunmuyor.');
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
        audio: false,
      });
      mediaStreamRef.current = media;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = media;
      }
    } catch {
      setCameraError('Kamera izni verilmedi veya cihaz bulunamadı.');
    }
  };

  useEffect(() => {
    if (cameraActive && videoRef.current && mediaStreamRef.current) {
      videoRef.current.srcObject = mediaStreamRef.current;
    }
  }, [cameraActive, mode]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  // Live discover subscription
  useEffect(() => {
    setLoadingList(true);
    setListError(null);
    const unsubscribe = subscribeToLiveStreams(
      (list) => {
        setStreams(list);
        setLoadingList(false);
      },
      () => {
        setListError('Canlı yayınlar yüklenemedi.');
        setLoadingList(false);
      },
    );
    return unsubscribe;
  }, []);

  // Active room live doc + messages subscription + viewer count tracking
  const activeStreamId = activeStream?.id ?? null;
  const isHost = activeStream ? activeStream.hostId === currentUser.uid : false;

  useEffect(() => {
    if (mode !== 'room' || !activeStreamId) return;

    const unsubDoc = subscribeToLiveStreamDoc(activeStreamId, (updated) => {
      if (!updated) return;
      setActiveStream(updated);
    });

    const unsubMsgs = subscribeToLiveChatMessages(activeStreamId, (msgs) => {
      setMessages(msgs);
    });

    if (!isHost && joinedAsViewerIdRef.current !== activeStreamId) {
      joinedAsViewerIdRef.current = activeStreamId;
      void adjustLiveViewerCount(activeStreamId, 1);
    }

    return () => {
      unsubDoc();
      unsubMsgs();
      if (joinedAsViewerIdRef.current === activeStreamId) {
        joinedAsViewerIdRef.current = null;
        void adjustLiveViewerCount(activeStreamId, -1);
      }
    };
  }, [mode, activeStreamId, isHost]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages.length]);

  const handleStartBroadcast = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (starting) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setSetupError('Yayın başlığı yazın.');
      return;
    }
    setSetupError(null);
    setStarting(true);
    try {
      const created = await startLiveStream({
        host: currentUser,
        title: cleanTitle,
        category,
      });
      setActiveStream(created);
      setMessages([]);
      setMode('room');
    } catch {
      setSetupError('Canlı yayın başlatılamadı. Tekrar deneyin.');
    } finally {
      setStarting(false);
    }
  };

  const handleLeaveOrEndRoom = async () => {
    if (!activeStream) {
      stopCamera();
      setMode('discover');
      return;
    }
    if (activeStream.hostId === currentUser.uid) {
      setEndingStream(true);
      try {
        await endLiveStream(activeStream.id);
      } finally {
        setEndingStream(false);
      }
    }
    stopCamera();
    setActiveStream(null);
    setMessages([]);
    setMode('discover');
  };

  const handleSendChat = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activeStream || activeStream.status !== 'live' || sendingChat) return;
    const trimmed = chatText.trim();
    if (!trimmed) return;
    setSendingChat(true);
    setChatText('');
    try {
      await sendLiveChatMessage({
        streamId: activeStream.id,
        sender: currentUser,
        text: trimmed,
      });
    } finally {
      setSendingChat(false);
    }
  };

  const handleTapHeart = () => {
    if (!activeStream || activeStream.status !== 'live') return;
    const id = Date.now() + Math.random();
    setFloatingHearts((prev) => [...prev.slice(-8), id]);
    window.setTimeout(() => {
      setFloatingHearts((prev) => prev.filter((item) => item !== id));
    }, 900);
    void likeLiveStream(activeStream.id).catch(() => undefined);
  };

  const handleCloseAll = () => {
    if (mode === 'room' && activeStream?.hostId === currentUser.uid && activeStream.status === 'live') {
      void endLiveStream(activeStream.id).catch(() => undefined);
    }
    stopCamera();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0B0A12] text-white flex flex-col">
      {mode === 'discover' && (
        <>
          {/* Clean LIVE Discover Header */}
          <header className="px-4 h-14 pt-[env(safe-area-inset-top)] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#FE2C55] text-white text-[11px] font-black tracking-wide">
                <Radio className="w-3 h-3 animate-pulse" />
                LIVE
              </span>
              <h1 className="font-display text-[17px] font-bold tracking-tight truncate">
                Canlı Yayınlar
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setTitle('');
                  setSetupError(null);
                  setCameraError(null);
                  setMode('setup');
                }}
                className="h-9 px-3.5 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Video className="w-3.5 h-3.5" />
                Yayın Aç
              </button>
              <button
                type="button"
                onClick={handleCloseAll}
                aria-label="Kapat"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </header>

          {/* Active Live Broadcasters Grid */}
          <div className="flex-1 overflow-y-auto p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            {loadingList ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center gap-3 text-white/70">
                <Loader2 className="w-7 h-7 animate-spin text-[#FE2C55]" />
                <span className="text-xs font-medium">Canlı yayınlar yükleniyor...</span>
              </div>
            ) : listError ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-6">
                <p className="text-sm font-semibold mb-1">{listError}</p>
                <p className="text-xs text-white/60">Lütfen bağlantınızı kontrol edin.</p>
              </div>
            ) : streams.length === 0 ? (
              <div className="h-full min-h-[340px] flex flex-col items-center justify-center text-center px-6">
                <div className="w-16 h-16 rounded-full bg-[#FE2C55]/15 border border-[#FE2C55]/35 flex items-center justify-center mb-4">
                  <Radio className="w-7 h-7 text-[#FE2C55]" />
                </div>
                <h2 className="font-display text-lg font-bold mb-1">
                  Şu an canlı yayında kimse yok
                </h2>
                <p className="text-xs text-white/65 max-w-xs mb-5">
                  Canlı yayın açarak keşfet listesine çık ve izleyicilerle anlık sohbet et.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTitle('');
                    setSetupError(null);
                    setCameraError(null);
                    setMode('setup');
                  }}
                  className="h-11 px-6 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                  Canlı Yayın Aç
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-w-5xl mx-auto">
                {streams.map((stream) => (
                  <button
                    key={stream.id}
                    type="button"
                    onClick={() => {
                      setActiveStream(stream);
                      setMessages([]);
                      setMode('room');
                    }}
                    className={`group relative aspect-[3/4] rounded-2xl overflow-hidden text-left p-3 flex flex-col justify-between bg-gradient-to-br border border-white/10 hover:border-white/30 transition-all cursor-pointer ${getCategoryBackdrop(
                      stream.category,
                    )}`}
                  >
                    <div className="flex items-center justify-between gap-1.5 z-10">
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FE2C55] text-white text-[10px] font-black tracking-wide">
                        <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                        CANLI
                      </span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/50 backdrop-blur-xs text-[10px] font-semibold text-white tabular-nums">
                        <Eye className="w-3 h-3" />
                        {Math.max(1, stream.viewerCount)}
                      </span>
                    </div>

                    <div className="my-auto flex justify-center z-10">
                      <div className="p-[2.5px] rounded-full bg-gradient-to-tr from-[#FE2C55] to-[#F59E0B] group-hover:scale-105 transition-transform">
                        <div className="p-[2px] rounded-full bg-[#12101A]">
                          <Avatar
                            name={stream.hostName}
                            src={stream.hostPhotoURL}
                            size="lg"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="z-10 space-y-1">
                      <p className="text-[13px] font-bold text-white line-clamp-2 leading-snug drop-shadow">
                        {stream.title}
                      </p>
                      <div className="flex items-center justify-between gap-1.5 text-[11px] text-white/80">
                        <span className="truncate font-medium">{stream.hostName}</span>
                        <span className="px-1.5 py-0.5 rounded bg-white/15 text-[10px] shrink-0">
                          {stream.category}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {mode === 'setup' && (
        <div className="flex-1 flex flex-col max-w-md w-full mx-auto">
          <header className="px-4 h-14 flex items-center justify-between shrink-0">
            <h1 className="font-display text-base font-bold">Canlı Yayın Aç</h1>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setMode('discover');
              }}
              aria-label="Geri"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </header>

          <form
            onSubmit={(e) => void handleStartBroadcast(e)}
            className="flex-1 flex flex-col justify-between p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] gap-4"
          >
            <div className="space-y-4">
              {/* Optional Camera Preview Card */}
              <div
                className={`relative h-56 rounded-2xl overflow-hidden border border-white/15 bg-gradient-to-br flex flex-col items-center justify-center ${getCategoryBackdrop(
                  category,
                )}`}
              >
                {cameraActive ? (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover scale-x-[-1]"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2.5 text-center px-4">
                    <Avatar
                      name={currentUser.displayName}
                      src={currentUser.photoURL}
                      size="xl"
                      className="ring-4 ring-[#FE2C55]"
                    />
                    <p className="text-xs text-white/75">
                      @{currentUser.username} · Keşfet&apos;e çıkmaya hazır
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void toggleCamera()}
                  className="absolute bottom-3 right-3 h-9 px-3 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md text-xs font-semibold inline-flex items-center gap-1.5 border border-white/20 cursor-pointer"
                >
                  {cameraActive ? (
                    <>
                      <CameraOff className="w-3.5 h-3.5" />
                      Kamerayı Kapat
                    </>
                  ) : (
                    <>
                      <Camera className="w-3.5 h-3.5" />
                      Kamera Aç
                    </>
                  )}
                </button>
              </div>

              {cameraError && (
                <p className="text-xs text-amber-300 text-center">{cameraError}</p>
              )}

              <div>
                <label
                  htmlFor="live-title-input"
                  className="block text-xs font-semibold text-white/80 mb-1.5"
                >
                  Yayın Başlığı
                </label>
                <input
                  id="live-title-input"
                  type="text"
                  value={title}
                  maxLength={LIMITS.LIVE_TITLE_MAX}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (setupError) setSetupError(null);
                  }}
                  placeholder="Örn. Gece sohbeti veya soru-cevap..."
                  autoFocus
                  className="w-full h-11 px-4 rounded-xl bg-white/10 border border-white/15 focus:border-[#FE2C55] text-sm text-white placeholder:text-white/45 outline-none"
                />
              </div>

              <div>
                <p className="text-xs font-semibold text-white/80 mb-2">Kategori</p>
                <div className="flex flex-wrap gap-2">
                  {LIVE_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`h-8 px-3.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                        category === cat
                          ? 'bg-white text-[#12101A]'
                          : 'bg-white/10 text-white/80 hover:bg-white/15'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {setupError && (
                <p className="text-xs text-rose-400 font-medium">{setupError}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={starting || !title.trim()}
              className="w-full h-12 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              {starting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Radio className="w-4 h-4" />
              )}
              Canlı Yayına Geç
            </button>
          </form>
        </div>
      )}

      {mode === 'room' && activeStream && (
        <div
          className={`relative flex-1 flex flex-col justify-between overflow-hidden bg-gradient-to-br ${getCategoryBackdrop(
            activeStream.category,
          )}`}
        >
          {/* Live Video Stage for Host if Camera Active */}
          {isHost && cameraActive && (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="absolute inset-0 w-full h-full object-cover scale-x-[-1]"
            />
          )}

          {/* Stage Backdrop if No Camera */}
          {(!isHost || !cameraActive) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center pointer-events-none">
              <div className="p-1 rounded-full bg-gradient-to-tr from-[#FE2C55] to-[#F59E0B] shadow-2xl mb-4">
                <div className="p-1 rounded-full bg-[#0B0A12]">
                  <Avatar
                    name={activeStream.hostName}
                    src={activeStream.hostPhotoURL}
                    size="xl"
                  />
                </div>
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white drop-shadow max-w-sm">
                {activeStream.title}
              </h2>
              <p className="text-xs text-white/75 mt-1">
                {activeStream.category} · @{activeStream.hostUsername}
              </p>
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/80 pointer-events-none" />

          {/* Top Room Overlay */}
          <div className="relative z-20 px-3.5 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 bg-black/45 backdrop-blur-md rounded-full pl-1.5 pr-3 py-1 border border-white/15 min-w-0">
              <Avatar
                name={activeStream.hostName}
                src={activeStream.hostPhotoURL}
                size="sm"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate leading-tight">
                  {activeStream.hostName}
                </p>
                <p className="text-[10px] text-white/75 truncate leading-tight">
                  {activeStream.title}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="h-8 px-2.5 rounded-full bg-black/45 backdrop-blur-md border border-white/15 inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums">
                <Users className="w-3.5 h-3.5 text-white/80" />
                {Math.max(1, activeStream.viewerCount)}
              </span>

              {isHost && activeStream.status === 'live' && (
                <button
                  type="button"
                  onClick={() => void toggleCamera()}
                  aria-label="Kamera değiştir"
                  className="w-8 h-8 rounded-full bg-black/45 backdrop-blur-md border border-white/15 flex items-center justify-center cursor-pointer"
                >
                  {cameraActive ? (
                    <Camera className="w-4 h-4" />
                  ) : (
                    <CameraOff className="w-4 h-4 text-white/70" />
                  )}
                </button>
              )}

              {isHost ? (
                <button
                  type="button"
                  disabled={endingStream}
                  onClick={() => void handleLeaveOrEndRoom()}
                  className="h-8 px-3 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {endingStream ? 'Bitiriliyor...' : 'Yayını Bitir'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleLeaveOrEndRoom()}
                  aria-label="Yayından çık"
                  className="w-8 h-8 rounded-full bg-black/45 backdrop-blur-md border border-white/15 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {activeStream.status === 'ended' && (
            <div className="relative z-30 mx-auto my-auto bg-black/75 backdrop-blur-md border border-white/20 rounded-2xl px-6 py-5 text-center max-w-xs">
              <p className="font-display text-base font-bold mb-1">Canlı yayın sona erdi</p>
              <p className="text-xs text-white/70 mb-4">
                Yayıncı bu yayını sonlandırdı.
              </p>
              <button
                type="button"
                onClick={() => void handleLeaveOrEndRoom()}
                className="h-9 px-5 rounded-full bg-[#FE2C55] text-white text-xs font-bold cursor-pointer"
              >
                Canlı yayınlara dön
              </button>
            </div>
          )}

          {/* Bottom Live Chat & Heart Action */}
          <div className="relative z-20 px-3.5 pb-[calc(0.9rem+env(safe-area-inset-bottom))] space-y-2.5">
            {/* Floating Hearts */}
            <div className="relative h-8 pointer-events-none">
              {floatingHearts.map((hid) => (
                <Heart
                  key={hid}
                  className="w-6 h-6 text-[#FE2C55] fill-[#FE2C55] absolute right-2 bottom-0 animate-ping"
                />
              ))}
            </div>

            {/* Live Messages Feed */}
            <div
              ref={chatScrollRef}
              className="max-h-48 overflow-y-auto space-y-1.5 pr-12 no-scrollbar"
            >
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className="inline-flex items-start gap-2 max-w-full bg-black/40 backdrop-blur-xs rounded-2xl px-3 py-1.5 text-xs"
                >
                  <span className="font-bold text-[#7BE1FF] shrink-0">
                    {msg.senderName}
                  </span>
                  <span className="text-white/95 break-words">{msg.text}</span>
                </div>
              ))}
            </div>

            {/* Bottom Input + Heart Button */}
            <div className="flex items-center gap-2">
              <form
                onSubmit={(e) => void handleSendChat(e)}
                className="flex-1 flex items-center gap-2 bg-black/50 backdrop-blur-md border border-white/20 rounded-full pl-4 pr-1.5 h-10"
              >
                <input
                  type="text"
                  value={chatText}
                  maxLength={LIMITS.LIVE_MESSAGE_MAX}
                  disabled={activeStream.status !== 'live'}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Yorum yaz..."
                  className="flex-1 bg-transparent text-xs text-white placeholder:text-white/55 outline-none"
                />
                {chatText.trim() && (
                  <button
                    type="submit"
                    disabled={sendingChat}
                    aria-label="Gönder"
                    className="w-7 h-7 rounded-full bg-[#FE2C55] text-white flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                )}
              </form>

              <button
                type="button"
                disabled={activeStream.status !== 'live'}
                onClick={handleTapHeart}
                aria-label="Beğeni gönder"
                className="h-10 px-3 rounded-full bg-black/50 backdrop-blur-md border border-white/20 inline-flex items-center gap-1.5 text-xs font-bold text-white cursor-pointer active:scale-95 transition-transform disabled:opacity-50 shrink-0"
              >
                <Heart className="w-4 h-4 text-[#FE2C55] fill-[#FE2C55]" />
                <span className="tabular-nums">{Math.max(0, activeStream.likesCount)}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
