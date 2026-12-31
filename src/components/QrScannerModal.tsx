import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  Flashlight,
  Image as ImageIcon,
  QrCode,
  Search,
  X,
} from 'lucide-react';

interface DetectedBarcode {
  rawValue: string;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<DetectedBarcode[]>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

interface QrScannerModalProps {
  onClose: () => void;
  onOpenMyQr: () => void;
  onUsernameScanned: (username: string) => void;
}

function extractUsernameFromQr(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const paramU = parsed.searchParams.get('u');
    if (paramU) {
      return paramU.trim().replace(/^@+/, '').toLowerCase();
    }
  } catch {
    // Plain @username or username payload
  }
  const clean = trimmed.replace(/^@+/, '').toLowerCase();
  return /^[a-z0-9_]{3,24}$/.test(clean) ? clean : null;
}

export function QrScannerModal({
  onClose,
  onOpenMyQr,
  onUsernameScanned,
}: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const onUsernameScannedRef = useRef(onUsernameScanned);
  onUsernameScannedRef.current = onUsernameScanned;

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualInput, setManualInput] = useState('');

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Tarayıcınızda kamera erişimi desteklenmiyor. Galeriden QR yükleyebilir veya kullanıcı adı girebilirsiniz.',
        );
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
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setCameraReady(true);
      } catch {
        if (!active) return;
        setCameraError(
          'Kamera izni verilmedi veya cihazda kamera kullanılamıyor. Galeriden QR seçebilir ya da kullanıcı adıyla arayabilirsiniz.',
        );
      }
    };
    void startCamera();
    return () => {
      active = false;
      stopCamera();
    };
  }, [stopCamera]);

  // Continuous QR scanning via BarcodeDetector when supported
  useEffect(() => {
    if (!cameraReady || !window.BarcodeDetector) return;
    let cancelled = false;
    let detector: BarcodeDetectorLike | null = null;
    try {
      detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    } catch {
      return;
    }

    const timer = window.setInterval(() => {
      if (cancelled || !videoRef.current || !detector) return;
      if (videoRef.current.readyState < 2) return;
      void detector
        .detect(videoRef.current)
        .then((codes) => {
          if (cancelled || codes.length === 0) return;
          const username = extractUsernameFromQr(codes[0].rawValue);
          if (username) {
            cancelled = true;
            stopCamera();
            onUsernameScannedRef.current(username);
          }
        })
        .catch(() => undefined);
    }, 600);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [cameraReady, stopCamera]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) {
      setToast('El feneri için kamera açık olmalı.');
      return;
    }
    const capabilities = track.getCapabilities?.() as
      | (MediaTrackCapabilities & { torch?: boolean })
      | undefined;
    if (!capabilities?.torch) {
      setToast('Bu cihazda ışık kontrolü desteklenmiyor.');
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

  const handleGalleryPick = async (file: File | null) => {
    if (!file) return;
    if (!window.BarcodeDetector) {
      setManualOpen(true);
      setToast('Tarayıcı görselden QR okumayı desteklemiyor; kullanıcı adını yazabilirsin.');
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const results = await detector.detect(bitmap);
      bitmap.close?.();
      if (results.length === 0) {
        setToast('Görselde QR kodu bulunamadı.');
        return;
      }
      const username = extractUsernameFromQr(results[0].rawValue);
      if (!username) {
        setToast('Bu QR kodu bir Orbit Sohbet profiline ait değil.');
        return;
      }
      stopCamera();
      onUsernameScanned(username);
    } catch {
      setToast('QR görseli okunamadı.');
    }
  };

  const handleManualSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const username = extractUsernameFromQr(manualInput);
    if (!username) {
      setToast('Geçerli bir kullanıcı adı girin (ör. @orbitsohbet).');
      return;
    }
    stopCamera();
    onUsernameScanned(username);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="QR kodu tara"
      className="fixed inset-0 z-[75] bg-black text-white flex flex-col justify-between overflow-hidden select-none"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          void handleGalleryPick(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Live Camera Feed */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={`absolute inset-0 w-full h-full object-cover ${
          cameraReady ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <div className="absolute inset-0 bg-black/35 pointer-events-none" />

      {toast && (
        <div
          role="status"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[90] max-w-[90vw] px-4 py-2 rounded-xl bg-white text-[#12101A] text-xs font-semibold shadow-xl text-center"
        >
          {toast}
        </div>
      )}

      {/* Top Header matching IMG_2949 */}
      <div className="relative z-20 h-14 pt-[env(safe-area-inset-top)] px-3 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          aria-label="Geri"
          className="w-10 h-10 rounded-full hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" strokeWidth={2.2} />
        </button>

        <h1 className="text-[17px] font-bold tracking-tight">Tara</h1>

        <button
          type="button"
          onClick={() => setManualOpen(true)}
          aria-label="Kullanıcı adıyla ara"
          title="Kullanıcı adıyla ara"
          className="w-10 h-10 rounded-full hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
        >
          <Search className="w-5 h-5" strokeWidth={2.1} />
        </button>
      </div>

      {/* Center Viewfinder with 4 Crisp Corner Brackets matching IMG_2949 */}
      <div className="relative z-20 flex-1 flex flex-col items-center justify-center px-8">
        <div className="relative w-[240px] h-[240px] flex items-center justify-center">
          <span className="absolute top-0 left-0 w-7 h-7 border-t-[4px] border-l-[4px] border-white rounded-tl-xl" />
          <span className="absolute top-0 right-0 w-7 h-7 border-t-[4px] border-r-[4px] border-white rounded-tr-xl" />
          <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[4px] border-l-[4px] border-white rounded-bl-xl" />
          <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[4px] border-r-[4px] border-white rounded-br-xl" />

          {cameraError && (
            <div className="px-4 text-center space-y-2.5">
              <p className="text-xs text-white/80 leading-relaxed">{cameraError}</p>
              <button
                type="button"
                onClick={() => setManualOpen(true)}
                className="h-8 px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
              >
                Kullanıcı adı yaz
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleToggleTorch()}
          className={`mt-7 inline-flex items-center gap-2 text-[14px] font-semibold cursor-pointer transition-opacity ${
            torchOn ? 'text-[#FACC15]' : 'text-white/95 hover:opacity-80'
          }`}
        >
          <Flashlight className="w-4 h-4" strokeWidth={2.2} />
          <span>{torchOn ? 'Işığı kapatmak için dokunun' : 'Işık açmak için dokunun'}</span>
        </button>

        <p className="mt-2.5 text-[13px] text-white/75 text-center max-w-[260px]">
          Bağlanmak için arkadaşınızın QR kodunu tarayın
        </p>
      </div>

      {/* Bottom Controls matching IMG_2949: QR kodum | Galeri */}
      <div className="relative z-20 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-4 px-10 flex items-center justify-around shrink-0">
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onOpenMyQr();
          }}
          className="flex flex-col items-center gap-2 cursor-pointer group"
        >
          <span className="w-14 h-14 rounded-full bg-white/18 group-hover:bg-white/28 backdrop-blur-sm flex items-center justify-center transition-colors">
            <QrCode className="w-6 h-6 text-white" strokeWidth={2} />
          </span>
          <span className="text-[12px] font-semibold text-white">QR kodum</span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex flex-col items-center gap-2 cursor-pointer group"
        >
          <span className="w-14 h-14 rounded-full bg-white/18 group-hover:bg-white/28 backdrop-blur-sm flex items-center justify-center transition-colors">
            <ImageIcon className="w-6 h-6 text-white" strokeWidth={2} />
          </span>
          <span className="text-[12px] font-semibold text-white">Galeri</span>
        </button>
      </div>

      {/* Manual Username Fallback Sheet */}
      {manualOpen && (
        <div
          className="fixed inset-0 z-[85] bg-black/65 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setManualOpen(false)}
        >
          <form
            onSubmit={handleManualSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[380px] bg-white text-[#12101A] rounded-t-3xl sm:rounded-2xl p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl space-y-3"
          >
            <div className="relative flex items-center justify-center">
              <h2 className="text-[16px] font-bold">Kullanıcı adıyla bul</h2>
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                aria-label="Kapat"
                className="w-8 h-8 rounded-full hover:bg-[#F2F2F5] flex items-center justify-center absolute right-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="@kullaniciadi veya profil bağlantısı"
              autoFocus
              className="w-full h-11 px-3.5 text-sm bg-[#F2F2F5] rounded-xl outline-none focus:ring-2 focus:ring-[#FE2C55]/25"
            />
            <button
              type="submit"
              className="w-full h-11 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white text-sm font-semibold cursor-pointer"
            >
              Profili bul
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
