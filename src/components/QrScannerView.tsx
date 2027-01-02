import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import jsQR from 'jsqr';
import {
  ChevronLeft,
  Flashlight,
  Image as ImageIcon,
  Loader2,
  QrCode,
  X,
} from 'lucide-react';
import type { PublicProfile } from '../types';
import {
  fetchPublicMembers,
  followMember,
  recordProfileView,
} from '../services/socialService';
import { Avatar } from './Avatar';

interface QrScannerViewProps {
  profile: PublicProfile;
  onClose: () => void;
  onOpenMyQr: () => void;
}

function extractUsernameFromQr(raw: string): string | null {
  const trimmed = raw.trim();
  const atMatch = trimmed.match(/@([a-z0-9_]{3,24})/i);
  if (atMatch?.[1]) return atMatch[1].toLowerCase();
  if (/^[a-z0-9_]{3,24}$/i.test(trimmed)) return trimmed.toLowerCase();
  return null;
}

export function QrScannerView({
  profile,
  onClose,
  onOpenMyQr,
}: QrScannerViewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scanTimerRef = useRef<number | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [foundMember, setFoundMember] = useState<PublicProfile | null>(null);
  const [rawResult, setRawResult] = useState<string | null>(null);
  const [followingBusy, setFollowingBusy] = useState(false);
  const [followed, setFollowed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const resolvingRef = useRef(false);
  const foundMemberRef = useRef<PublicProfile | null>(null);

  useEffect(() => {
    resolvingRef.current = resolving;
  }, [resolving]);

  useEffect(() => {
    foundMemberRef.current = foundMember;
  }, [foundMember]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [toast]);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const handleDecoded = useCallback(
    async (data: string) => {
      if (resolvingRef.current || foundMemberRef.current) return;
      const username = extractUsernameFromQr(data);
      if (!username) {
        setRawResult(data.slice(0, 160));
        setToast('Geçerli bir Orbit Sohbet profil QR kodu bulunamadı.');
        return;
      }

      resolvingRef.current = true;
      setResolving(true);
      setRawResult(null);
      try {
        const members = await fetchPublicMembers();
        const match = members.find(
          (m) => m.username.toLowerCase() === username,
        );
        if (!match) {
          setToast(`@${username} kullanıcısı bulunamadı.`);
          return;
        }
        foundMemberRef.current = match;
        setFoundMember(match);
        setFollowed(false);
        if (match.uid !== profile.uid) {
          void recordProfileView(profile, match.uid);
        }
      } catch {
        setToast('Profil sorgulanırken bir sorun oluştu.');
      } finally {
        resolvingRef.current = false;
        setResolving(false);
      }
    },
    [profile],
  );

  useEffect(() => {
    let active = true;
    const startCamera = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (active) {
          setCameraError(
            'Bu cihazda kamera erişimi desteklenmiyor. Galeriden QR görseli seçebilirsiniz.',
          );
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === 'function') {
          const caps = track.getCapabilities() as { torch?: boolean };
          setTorchSupported(Boolean(caps.torch));
        }

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }

        scanTimerRef.current = window.setInterval(() => {
          const v = videoRef.current;
          const canvas = canvasRef.current;
          if (!v || !canvas || v.readyState < 2) return;
          const width = v.videoWidth;
          const height = v.videoHeight;
          if (!width || !height) return;
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(v, 0, 0, width, height);
          const imageData = ctx.getImageData(0, 0, width, height);
          const code = jsQR(imageData.data, width, height, {
            inversionAttempts: 'dontInvert',
          });
          if (code?.data) {
            void handleDecoded(code.data);
          }
        }, 350);
      } catch {
        if (active) {
          setCameraError(
            'Kamera izni verilmedi. Galeriden bir QR görseli seçebilirsiniz.',
          );
        }
      }
    };

    void startCamera();
    return () => {
      active = false;
      stopCamera();
    };
  }, [handleDecoded, stopCamera]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) {
      setToast('Bu cihazda kamera ışığı kontrolü desteklenmiyor.');
      return;
    }
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setToast('Işık açılamadı.');
    }
  };

  const handleGalleryPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setToast('Lütfen galeriden geçerli bir görsel seçin.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setToast('Görsel boyutu en fazla 15 MB olabilir.');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = canvasRef.current ?? document.createElement('canvas');
        const maxSide = 1600;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const imageData = ctx.getImageData(0, 0, targetW, targetH);
        const code = jsQR(imageData.data, targetW, targetH);
        if (code?.data) {
          void handleDecoded(code.data);
        } else {
          setToast('Görselde QR kodu algılanamadı.');
        }
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setToast('Görsel okunamadı. Lütfen başka bir görsel deneyin.');
    };
    img.src = objectUrl;
  };

  const handleFollowFound = async () => {
    if (!foundMember || foundMember.uid === profile.uid || followingBusy) return;
    setFollowingBusy(true);
    try {
      await followMember(profile.uid, foundMember.uid);
      setFollowed(true);
      setToast(`${foundMember.displayName} takip ediliyor.`);
    } catch {
      setToast('Takip işlemi tamamlanamadı.');
    } finally {
      setFollowingBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="QR kodu tara"
      className="fixed inset-0 z-[80] bg-black text-white flex flex-col justify-between overflow-hidden"
    >
      {/* Hidden canvas & file input for decoding */}
      <canvas ref={canvasRef} className="hidden" />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleGalleryPick}
        className="hidden"
      />

      {/* Camera Video Layer */}
      <video
        ref={videoRef}
        muted
        playsInline
        className="absolute inset-0 w-full h-full object-cover opacity-85"
      />
      <div className="absolute inset-0 bg-black/35 pointer-events-none" />

      {toast && (
        <div
          data-keep-light="true"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-[95] px-4 py-2 rounded-full bg-white text-[#12101A] text-xs font-semibold shadow-xl whitespace-nowrap"
        >
          {toast}
        </div>
      )}

      {/* Top Header */}
      <header className="relative z-10 h-14 px-3 pt-[env(safe-area-inset-top)] flex items-center justify-center shrink-0">
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          aria-label="Geri"
          className="absolute left-2 w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/15 cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" strokeWidth={2.2} />
        </button>
        <h1 className="text-[17px] font-bold tracking-tight">Tara</h1>
      </header>

      {/* Center Viewfinder */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6">
        <div className="relative w-64 h-64 sm:w-72 sm:h-72">
          {/* Corner Brackets */}
          <span className="absolute top-0 left-0 w-8 h-8 border-t-[4px] border-l-[4px] border-white rounded-tl-xl" />
          <span className="absolute top-0 right-0 w-8 h-8 border-t-[4px] border-r-[4px] border-white rounded-tr-xl" />
          <span className="absolute bottom-0 left-0 w-8 h-8 border-b-[4px] border-l-[4px] border-white rounded-bl-xl" />
          <span className="absolute bottom-0 right-0 w-8 h-8 border-b-[4px] border-r-[4px] border-white rounded-br-xl" />

          {resolving && (
            <div className="absolute inset-0 flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-white animate-spin" />
            </div>
          )}
        </div>

        {/* Torch Toggle */}
        <button
          type="button"
          onClick={() => void handleToggleTorch()}
          className="mt-6 inline-flex items-center gap-2 text-[14px] font-semibold text-white/95 hover:text-white cursor-pointer"
        >
          <Flashlight
            className={`w-5 h-5 ${torchOn ? 'text-amber-300' : 'text-white'}`}
            strokeWidth={2}
          />
          <span>
            {torchOn ? 'Işığı kapatmak için dokunun' : 'Işık açmak için dokunun'}
          </span>
        </button>

        <p className="mt-3 text-[13px] text-white/80 text-center max-w-xs">
          {cameraError ?? 'Bağlanmak için arkadaşınızın QR kodunu tarayın'}
        </p>

        {rawResult && (
          <p className="mt-2 px-3 py-1 rounded-full bg-white/15 text-[11px] text-white/90 max-w-xs truncate">
            Okunan: {rawResult}
          </p>
        )}
      </div>

      {/* Bottom Controls: QR kodum & Galeri */}
      <footer className="relative z-10 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-4 px-8 flex items-center justify-center gap-20 shrink-0">
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onOpenMyQr();
          }}
          className="flex flex-col items-center gap-2 cursor-pointer group"
        >
          <span className="w-14 h-14 rounded-full bg-white/20 group-hover:bg-white/30 backdrop-blur-sm flex items-center justify-center transition-colors">
            <QrCode className="w-6 h-6 text-white" strokeWidth={2} />
          </span>
          <span className="text-[12.5px] font-semibold text-white/95">
            QR kodum
          </span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex flex-col items-center gap-2 cursor-pointer group"
        >
          <span className="w-14 h-14 rounded-full bg-white/20 group-hover:bg-white/30 backdrop-blur-sm flex items-center justify-center transition-colors">
            <ImageIcon className="w-6 h-6 text-white" strokeWidth={2} />
          </span>
          <span className="text-[12.5px] font-semibold text-white/95">
            Galeri
          </span>
        </button>
      </footer>

      {/* Found Member Modal */}
      {foundMember && (
        <div
          className="fixed inset-0 z-[90] bg-black/60 flex items-center justify-center p-5"
          onClick={() => setFoundMember(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[320px] bg-white text-[#12101A] rounded-2xl p-6 text-center shadow-2xl relative"
          >
            <button
              type="button"
              onClick={() => setFoundMember(null)}
              aria-label="Kapat"
              className="absolute top-3 right-3 w-8 h-8 rounded-full hover:bg-[#F5F5F9] flex items-center justify-center text-[#5A576C] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex justify-center mb-3">
              <Avatar
                name={foundMember.displayName}
                src={foundMember.photoURL}
                size="lg"
              />
            </div>
            <h2 className="text-lg font-bold">{foundMember.displayName}</h2>
            <p className="text-xs font-mono text-[#7B7891] mt-0.5">
              @{foundMember.username}
            </p>
            {foundMember.bio && (
              <p className="mt-3 text-[13px] text-[#4E4B63] leading-relaxed">
                {foundMember.bio}
              </p>
            )}
            {foundMember.uid !== profile.uid ? (
              <button
                type="button"
                disabled={followingBusy || followed}
                onClick={() => void handleFollowFound()}
                className={`mt-5 w-full h-10 rounded-xl text-sm font-semibold cursor-pointer inline-flex items-center justify-center gap-2 ${
                  followed
                    ? 'bg-[#F1F1F4] text-[#12101A]'
                    : 'bg-[#FE2C55] hover:bg-[#E4254B] text-white'
                }`}
              >
                {followingBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                {followed ? 'Takip ediliyor' : 'Takip Et'}
              </button>
            ) : (
              <p className="mt-4 text-xs text-[#7B7891]">Bu sizin kendi profiliniz.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
