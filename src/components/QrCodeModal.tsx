import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { ChevronLeft, Link2, ScanLine, Share2 } from 'lucide-react';
import type { PublicProfile } from '../types';
import { Avatar } from './Avatar';
import { buildProfileShareUrl } from './InviteFriendsSheet';

interface QrCodeModalProps {
  profile: PublicProfile;
  onClose: () => void;
  onOpenScanner: () => void;
}

const QR_BACKDROPS = [
  { id: 'amber', className: 'bg-gradient-to-b from-[#3A1E08] via-[#6D3B14] to-[#261306]' },
  { id: 'indigo', className: 'bg-gradient-to-b from-[#1B1345] via-[#34237A] to-[#120D2D]' },
  { id: 'ocean', className: 'bg-gradient-to-b from-[#082032] via-[#0E5E6F] to-[#061826]' },
  { id: 'crimson', className: 'bg-gradient-to-b from-[#3B0A1A] via-[#9E1946] to-[#240610]' },
  { id: 'emerald', className: 'bg-gradient-to-b from-[#062C22] via-[#0F766E] to-[#041E17]' },
  { id: 'obsidian', className: 'bg-gradient-to-b from-[#18181B] via-[#27272A] to-[#09090B]' },
] as const;

function drawStyledQrToCanvas(canvas: HTMLCanvasElement, text: string): void {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const modules = qr.modules;
  const count = modules.size;
  const size = 560;
  const quiet = 16;
  const cell = (size - quiet * 2) / count;

  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  const isFinderArea = (r: number, c: number) =>
    (r < 7 && c < 7) ||
    (r < 7 && c >= count - 7) ||
    (r >= count - 7 && c < 7);

  // Subtle deterministic accent dots in Orbit brand palette for IMG_2947 look
  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (isFinderArea(r, c)) continue;
      if (!modules.get(r, c)) continue;

      const cx = quiet + (c + 0.5) * cell;
      const cy = quiet + (r + 0.5) * cell;
      const hash = (r * 31 + c * 17) % 29;
      if (hash === 0) ctx.fillStyle = '#FE2C55';
      else if (hash === 1) ctx.fillStyle = '#22C1F1';
      else ctx.fillStyle = '#12101A';

      ctx.beginPath();
      ctx.arc(cx, cy, cell * 0.44, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Draw crisp circular finder eyes matching IMG_2947 aesthetic
  const drawFinder = (startR: number, startC: number) => {
    const cx = quiet + (startC + 3.5) * cell;
    const cy = quiet + (startR + 3.5) * cell;

    // Subtle cyan/rose offset halo
    ctx.beginPath();
    ctx.arc(cx - cell * 0.14, cy, cell * 3.15, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(34, 193, 241, 0.55)';
    ctx.lineWidth = cell * 0.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx + cell * 0.14, cy, cell * 3.15, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(254, 44, 85, 0.55)';
    ctx.lineWidth = cell * 0.4;
    ctx.stroke();

    // Outer dark ring
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 3.0, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#12101A';
    ctx.lineWidth = cell * 0.78;
    ctx.stroke();

    // Inner dark dot
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 1.48, 0, Math.PI * 2);
    ctx.fillStyle = '#12101A';
    ctx.fill();
  };

  drawFinder(0, 0);
  drawFinder(0, count - 7);
  drawFinder(count - 7, 0);
}

export function QrCodeModal({
  profile,
  onClose,
  onOpenScanner,
}: QrCodeModalProps) {
  const [themeIndex, setThemeIndex] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const shareUrl = buildProfileShareUrl(profile.username);
  const currentTheme = QR_BACKDROPS[themeIndex];

  useEffect(() => {
    if (!canvasRef.current) return;
    drawStyledQrToCanvas(canvasRef.current, shareUrl);
  }, [shareUrl]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const cycleTheme = () => {
    setThemeIndex((prev) => (prev + 1) % QR_BACKDROPS.length);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setToast('Bağlantı kopyalandı');
    } catch {
      setToast(`@${profile.username}`);
    }
  };

  const handleShareProfile = async () => {
    const shareText = `Orbit Sohbet'te benimle bağlantı kur: @${profile.username}`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${profile.displayName} (@${profile.username})`,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard copy if user dismissed or iframe blocked share
      }
    }
    await handleCopyLink();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Profil QR kodu"
      onClick={cycleTheme}
      className={`fixed inset-0 z-[70] ${currentTheme.className} text-white flex flex-col justify-between transition-colors duration-300 select-none overflow-hidden`}
    >
      {toast && (
        <div
          role="status"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[80] px-5 py-2.5 rounded-xl bg-black/75 backdrop-blur-md text-white text-[13px] font-semibold shadow-xl whitespace-nowrap"
        >
          {toast}
        </div>
      )}

      {/* Top Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="h-14 pt-[env(safe-area-inset-top)] px-3 flex items-center justify-between shrink-0"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Geri"
          className="w-10 h-10 rounded-full hover:bg-white/15 flex items-center justify-center text-white transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" strokeWidth={2.2} />
        </button>

        <button
          type="button"
          onClick={onOpenScanner}
          aria-label="QR kodu tara"
          title="QR kodu tara"
          className="w-10 h-10 rounded-full hover:bg-white/15 flex items-center justify-center text-white transition-colors cursor-pointer"
        >
          <ScanLine className="w-5 h-5" strokeWidth={2.1} />
        </button>
      </div>

      {/* Center QR Card matching IMG_2947 */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-4">
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[330px] flex flex-col items-center"
        >
          <div className="relative w-full bg-white text-[#12101A] rounded-[28px] pt-14 pb-6 px-6 shadow-2xl flex flex-col items-center">
            {/* Overlapping Avatar */}
            <div className="absolute -top-11 left-1/2 -translate-x-1/2 p-1 rounded-full bg-white shadow-md">
              <Avatar
                name={profile.displayName}
                src={profile.photoURL}
                size="xl"
                className="w-[82px] h-[82px]"
              />
            </div>

            <h2 className="font-display text-[20px] font-extrabold tracking-tight text-[#12101A] text-center truncate max-w-full">
              {profile.displayName}
            </h2>
            <p className="text-[14px] text-[#7B7891] font-medium mt-0.5 truncate max-w-full">
              @{profile.username}
            </p>

            <div className="mt-4 w-full max-w-[232px] aspect-square flex items-center justify-center">
              <canvas
                ref={canvasRef}
                aria-label={`@${profile.username} profil QR kodu`}
                className="w-full h-full object-contain rounded-xl"
              />
            </div>

            <div className="mt-3 flex items-center gap-1.5">
              <img
                src="/assets/aistudio/orbit-resmi-tilki-logo_fc5e8412.png"
                alt=""
                className="w-5 h-5 rounded-md object-cover"
              />
              <span className="font-display text-[14px] font-bold tracking-tight text-[#12101A]">
                Orbit Sohbet
              </span>
            </div>
          </div>

          {/* Action Buttons matching IMG_2947 */}
          <div className="w-full grid grid-cols-2 gap-3 mt-4">
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="bg-white hover:bg-white/95 text-[#12101A] rounded-2xl py-3.5 px-3 shadow-lg flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-transform active:scale-[0.98]"
            >
              <Link2 className="w-5 h-5 -rotate-45" strokeWidth={2.2} />
              <span className="text-[12px] font-bold">Bağlantıyı kopyala</span>
            </button>

            <button
              type="button"
              onClick={() => void handleShareProfile()}
              className="bg-white hover:bg-white/95 text-[#12101A] rounded-2xl py-3.5 px-3 shadow-lg flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-transform active:scale-[0.98]"
            >
              <Share2 className="w-5 h-5" strokeWidth={2.2} />
              <span className="text-[12px] font-bold">Profili Paylaş</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Tap-to-Change-Style Hint */}
      <div className="pb-[calc(1.5rem+env(safe-area-inset-bottom))] px-4 text-center shrink-0">
        <p className="text-[13px] font-medium text-white/75">
          Tarzı değiştirmek için arka plana dokunun
        </p>
      </div>
    </div>
  );
}
