import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Link2,
  ScanLine,
  Share,
  X,
} from 'lucide-react';
import type { PublicProfile } from '../types';
import { Avatar } from './Avatar';
import { QrScannerView } from './QrScannerView';

interface ProfileQrModalProps {
  profile: PublicProfile;
  onClose: () => void;
}

interface QrTheme {
  id: string;
  bgClass: string;
  accentA: string;
  accentB: string;
  eyeAccent: string;
}

const QR_THEMES: QrTheme[] = [
  {
    id: 'amber',
    bgClass:
      'bg-[#090603] bg-[radial-gradient(ellipse_75%_85%_at_50%_50%,_#090603_28%,_#92400E_56%,_#EA8A0C_78%,_#5C2804_100%)]',
    accentA: '#FE2C55',
    accentB: '#38BDF8',
    eyeAccent: '#12101A',
  },
  {
    id: 'indigo',
    bgClass:
      'bg-[#09071C] bg-[radial-gradient(ellipse_75%_85%_at_50%_50%,_#09071C_26%,_#34237A_56%,_#6D28D9_78%,_#1E124A_100%)]',
    accentA: '#E56B2E',
    accentB: '#6366F1',
    eyeAccent: '#34237A',
  },
  {
    id: 'rose',
    bgClass:
      'bg-[#14050B] bg-[radial-gradient(ellipse_75%_85%_at_50%_50%,_#14050B_26%,_#9F1239_56%,_#FE2C55_78%,_#4C0519_100%)]',
    accentA: '#FE2C55',
    accentB: '#FB923C',
    eyeAccent: '#12101A',
  },
  {
    id: 'ocean',
    bgClass:
      'bg-[#030F16] bg-[radial-gradient(ellipse_75%_85%_at_50%_50%,_#030F16_26%,_#0E7490_56%,_#22D3EE_78%,_#083344_100%)]',
    accentA: '#0EA5E9',
    accentB: '#6366F1',
    eyeAccent: '#0E7490',
  },
  {
    id: 'emerald',
    bgClass:
      'bg-[#04120C] bg-[radial-gradient(ellipse_75%_85%_at_50%_50%,_#04120C_26%,_#047857_56%,_#10B981_78%,_#064E3B_100%)]',
    accentA: '#059669',
    accentB: '#38BDF8',
    eyeAccent: '#065F46',
  },
  {
    id: 'berry',
    bgClass:
      'bg-[#140618] bg-[radial-gradient(ellipse_75%_85%_at_50%_50%,_#140618_26%,_#86198F_56%,_#EC4899_78%,_#4A044E_100%)]',
    accentA: '#EC4899',
    accentB: '#8B5CF6',
    eyeAccent: '#12101A',
  },
];

function qrThemeStorageKey(uid: string): string {
  return `orbit_qr_theme_index_${uid}`;
}

function loadInitialThemeIndex(uid: string): number {
  try {
    const raw = localStorage.getItem(qrThemeStorageKey(uid));
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed < QR_THEMES.length) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return 0;
}

function isInFinderZone(row: number, col: number, size: number): boolean {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= size - 7;
  const inBottomLeft = row >= size - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

export function ProfileQrModal({ profile, onClose }: ProfileQrModalProps) {
  const [themeIndex, setThemeIndex] = useState<number>(() =>
    loadInitialThemeIndex(profile.uid),
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const theme = QR_THEMES[themeIndex] ?? QR_THEMES[0];

  const profileUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://orbit-topluluk.vercel.app';
    return `${origin}/@${profile.username}`;
  }, [profile.username]);

  const qrData = useMemo(() => {
    const created = QRCode.create(profileUrl, { errorCorrectionLevel: 'M' });
    const size = created.modules.size;
    const dots: Array<{ r: number; c: number; fill: string }> = [];

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (isInFinderZone(r, c, size)) continue;
        if (!created.modules.get(r, c)) continue;

        // Deterministic subtle accent sparkle matching screenshot aesthetic
        const hash = (r * 31 + c * 17 + r * c) % 29;
        let fill = '#12101A';
        if (hash === 2 || hash === 19) fill = theme.accentA;
        else if (hash === 11 || hash === 23) fill = theme.accentB;
        dots.push({ r, c, fill });
      }
    }

    return { size, dots };
  }, [profileUrl, theme.accentA, theme.accentB]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (optionsOpen) setOptionsOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, optionsOpen]);

  const cycleTheme = () => {
    const next = (themeIndex + 1) % QR_THEMES.length;
    setThemeIndex(next);
    try {
      localStorage.setItem(qrThemeStorageKey(profile.uid), String(next));
    } catch {
      // Ignore storage errors
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(profileUrl);
      setCopiedLink(true);
      setToast('Bağlantı kopyalandı.');
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setToast('Bağlantı kopyalanamadı.');
    }
  };

  const handleShareProfile = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${profile.displayName} — Orbit Sohbet`,
          text: `Orbit Sohbet'te beni @${profile.username} kullanıcı adıyla bul!`,
          url: profileUrl,
        });
        return;
      } catch {
        // Fallback to copy if share cancelled/unavailable
      }
    }
    await handleCopyLink();
  };

  const handleCopyHandle = async () => {
    try {
      await navigator.clipboard.writeText(`@${profile.username}`);
      setCopiedHandle(true);
      setToast('Kullanıcı adı kopyalandı.');
      window.setTimeout(() => setCopiedHandle(false), 1800);
    } catch {
      setToast('Kullanıcı adı kopyalanamadı.');
    }
  };

  const handleDownloadPng = () => {
    try {
      const pxSize = 640;
      const padding = 56;
      const cell = (pxSize - padding * 2) / qrData.size;

      const canvas = document.createElement('canvas');
      canvas.width = pxSize;
      canvas.height = pxSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, pxSize, pxSize);

      // Draw circular data dots
      for (const dot of qrData.dots) {
        const cx = padding + (dot.c + 0.5) * cell;
        const cy = padding + (dot.r + 0.5) * cell;
        ctx.fillStyle = dot.fill;
        ctx.beginPath();
        ctx.arc(cx, cy, cell * 0.44, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw circular finder eyes
      const eyes: Array<[number, number]> = [
        [3.5, 3.5],
        [qrData.size - 3.5, 3.5],
        [3.5, qrData.size - 3.5],
      ];
      for (const [ex, ey] of eyes) {
        const cx = padding + ex * cell;
        const cy = padding + ey * cell;

        ctx.fillStyle = theme.eyeAccent;
        ctx.beginPath();
        ctx.arc(cx, cy, cell * 3.35, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(cx, cy, cell * 2.45, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = theme.eyeAccent;
        ctx.beginPath();
        ctx.arc(cx, cy, cell * 1.45, 0, Math.PI * 2);
        ctx.fill();
      }

      const link = document.createElement('a');
      link.download = `orbit-qr-${profile.username}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      setOptionsOpen(false);
      setToast('QR kodu indirildi.');
    } catch {
      setToast('QR kodu indirilemedi.');
    }
  };

  const finderCenters: Array<[number, number]> = [
    [3.5, 3.5],
    [qrData.size - 3.5, 3.5],
    [3.5, qrData.size - 3.5],
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Profil QR kodu"
      onClick={cycleTheme}
      className={`fixed inset-0 z-[70] flex flex-col justify-between transition-all duration-500 select-none cursor-pointer ${theme.bgClass}`}
    >
      {toast && (
        <div
          data-keep-light="true"
          onClick={(e) => e.stopPropagation()}
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[90] px-4 py-2 rounded-full bg-white text-[#12101A] text-xs font-semibold shadow-xl cursor-default"
        >
          {toast}
        </div>
      )}

      {/* Top Bar */}
      <header className="h-14 px-3 sm:px-5 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          aria-label="Geri"
          className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-6 h-6" strokeWidth={2.1} />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setScannerOpen(true);
          }}
          aria-label="QR kodu tara"
          title="QR kodu tara"
          className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
        >
          <ScanLine className="w-[22px] h-[22px]" strokeWidth={2} />
        </button>
      </header>

      {/* Center QR Card + Action Buttons */}
      <div className="flex-1 flex flex-col items-center justify-center px-5">
        <div
          data-keep-light="true"
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[300px] cursor-default"
        >
          {/* Floating White Card */}
          <div className="bg-white rounded-[28px] px-6 pt-12 pb-5 shadow-[0_24px_70px_rgba(0,0,0,0.45)] flex flex-col items-center text-center relative mt-9">
            {/* Overlapping Avatar */}
            <div className="absolute -top-11 left-1/2 -translate-x-1/2 rounded-full p-[3px] bg-white shadow-md">
              <Avatar name={profile.displayName} src={profile.photoURL} size="lg" />
            </div>

            <h2 className="font-display text-[19px] font-bold text-[#12101A] tracking-tight leading-snug max-w-full truncate">
              {profile.displayName}
            </h2>
            <p className="text-[13px] text-[#7B7891] mt-0.5 truncate max-w-full">
              @{profile.username}
            </p>

            {/* Real Scannable Dotted SVG QR Code */}
            <div className="mt-4 w-[210px] h-[210px] bg-white flex items-center justify-center">
              <svg
                viewBox={`-1 -1 ${qrData.size + 2} ${qrData.size + 2}`}
                className="w-full h-full"
                role="img"
                aria-label={`@${profile.username} için QR kodu`}
              >
                <rect
                  x={-1}
                  y={-1}
                  width={qrData.size + 2}
                  height={qrData.size + 2}
                  fill="#FFFFFF"
                />
                {qrData.dots.map((dot) => (
                  <circle
                    key={`${dot.r}_${dot.c}`}
                    cx={dot.c + 0.5}
                    cy={dot.r + 0.5}
                    r={0.44}
                    fill={dot.fill}
                  />
                ))}
                {finderCenters.map(([cx, cy]) => (
                  <g key={`${cx}_${cy}`}>
                    <circle cx={cx} cy={cy} r={3.35} fill={theme.eyeAccent} />
                    <circle cx={cx} cy={cy} r={2.45} fill="#FFFFFF" />
                    <circle cx={cx} cy={cy} r={1.45} fill={theme.eyeAccent} />
                  </g>
                ))}
              </svg>
            </div>

            {/* App Brand Footer */}
            <div className="mt-3 flex items-center justify-center gap-1.5">
              <img
                src="/assets/aistudio/orbit-resmi-tilki-logo_fc5e8412.png"
                alt=""
                className="w-4 h-4 rounded-sm object-cover"
              />
              <span className="text-[12.5px] font-bold text-[#12101A] tracking-tight">
                Orbit Sohbet
              </span>
            </div>
          </div>

          {/* Two Action Buttons Below Card */}
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="h-[68px] rounded-[20px] bg-white hover:bg-[#F7F7FA] text-[#12101A] shadow-lg flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {copiedLink ? (
                <Check className="w-5 h-5 text-[#0E9FA5]" strokeWidth={2.3} />
              ) : (
                <Link2 className="w-5 h-5" strokeWidth={2} />
              )}
              <span className="text-[12.5px] font-semibold">
                {copiedLink ? 'Kopyalandı' : 'Bağlantıyı kopyala'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleShareProfile()}
              className="h-[68px] rounded-[20px] bg-white hover:bg-[#F7F7FA] text-[#12101A] shadow-lg flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Share className="w-5 h-5" strokeWidth={2} />
              <span className="text-[12.5px] font-semibold">Profili Paylaş</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Tap-to-Change Hint + Quick Download */}
      <footer className="pb-[calc(1.75rem+env(safe-area-inset-bottom))] pt-4 text-center shrink-0 flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOptionsOpen(true);
          }}
          className="px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 text-[11.5px] font-semibold text-white/90 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          İndir veya kopyala
        </button>
        <p className="text-[13px] font-medium text-white/85">
          Tarzı değiştirmek için arka plana dokunun
        </p>
      </footer>

      {/* Options Sheet */}
      {optionsOpen && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setOptionsOpen(false);
          }}
          className="fixed inset-0 z-[80] bg-black/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4 cursor-default"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] mx-auto bg-[#F5F5F8] rounded-t-3xl sm:rounded-3xl px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 shadow-2xl max-h-[85dvh] overflow-y-auto"
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-[#CFCFD9] mx-auto mb-3" />
            <div className="flex items-center justify-between px-1 mb-3">
              <div>
                <h3 className="text-[16px] font-bold text-[#12101A]">QR Seçenekleri</h3>
                <p className="text-[12px] text-[#7B7891]">@{profile.username}</p>
              </div>
              <button
                type="button"
                onClick={() => setOptionsOpen(false)}
                aria-label="Kapat"
                className="w-8 h-8 rounded-full bg-white hover:bg-[#EBEBF2] flex items-center justify-center text-[#5A576C] cursor-pointer shadow-xs"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-[#EAEAF1] divide-y divide-[#F2F2F6] overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setOptionsOpen(false);
                  handleDownloadPng();
                }}
                className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
              >
                <span className="w-9 h-9 rounded-xl bg-[#EFECFB] text-[#34237A] flex items-center justify-center shrink-0">
                  <Download className="w-[18px] h-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-semibold text-[#12101A] leading-snug">
                    Görsel olarak indir
                  </p>
                  <p className="text-[12px] text-[#7B7891] truncate">
                    PNG formatında cihazına kaydet
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyHandle()}
                className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
              >
                <span className="w-9 h-9 rounded-xl bg-[#E8F7F7] text-[#0E9FA5] flex items-center justify-center shrink-0">
                  {copiedHandle ? (
                    <Check className="w-[18px] h-[18px]" />
                  ) : (
                    <Copy className="w-[18px] h-[18px]" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-semibold text-[#12101A] leading-snug">
                    {copiedHandle ? 'Kullanıcı adı kopyalandı' : 'Kullanıcı adını kopyala'}
                  </p>
                  <p className="text-[12px] text-[#7B7891] font-mono truncate">
                    @{profile.username}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOptionsOpen(false);
                  setScannerOpen(true);
                }}
                className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[#FAFAFC] transition-colors cursor-pointer"
              >
                <span className="w-9 h-9 rounded-xl bg-[#FFF1EB] text-[#E56B2E] flex items-center justify-center shrink-0">
                  <ScanLine className="w-[18px] h-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-semibold text-[#12101A] leading-snug">
                    Kamerayla QR tara
                  </p>
                  <p className="text-[12px] text-[#7B7891] truncate">
                    Başka bir üyenin kodunu okut
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live QR Scanner View */}
      {scannerOpen && (
        <QrScannerView
          profile={profile}
          onClose={() => setScannerOpen(false)}
          onOpenMyQr={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}
