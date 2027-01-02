import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface AdminConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  busy?: boolean;
  noteLabel?: string;
  notePlaceholder?: string;
  noteMaxLength?: number;
  onConfirm: (note: string) => void | Promise<void>;
  onCancel: () => void;
}

export function AdminConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  tone = 'danger',
  busy = false,
  noteLabel,
  notePlaceholder,
  noteMaxLength = 240,
  onConfirm,
  onCancel,
}: AdminConfirmDialogProps) {
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) {
      setNote('');
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-confirm-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className="w-full max-w-md bg-white dark:bg-[#181523] border border-[#E6E6EE] dark:border-[#2A263B] rounded-xl p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 mb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                tone === 'danger'
                  ? 'bg-red-50 dark:bg-red-500/15 text-[#DC2626] dark:text-red-400'
                  : 'bg-[#EFECFB] dark:bg-[#7C5CFF]/20 text-[#34237A] dark:text-[#B4A3FF]'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h2
              id="admin-confirm-title"
              className="font-display text-lg font-semibold text-[#161322] dark:text-[#F4F3F9] leading-tight"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Kapat"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B6880] hover:text-[#161322] dark:hover:text-[#F4F3F9] hover:bg-[#F2F2F6] dark:hover:bg-[#221E31] transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-[13.5px] text-[#5E5B72] dark:text-[#A8A4BD] leading-relaxed mb-5">
          {description}
        </p>

        {noteLabel && (
          <div className="mb-5">
            <label
              htmlFor="admin-confirm-note"
              className="block text-[12px] font-medium text-[#4D4A61] dark:text-[#C5C1D6] mb-1.5"
            >
              {noteLabel}
            </label>
            <textarea
              id="admin-confirm-note"
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, noteMaxLength))}
              placeholder={notePlaceholder ?? 'İsteğe bağlı açıklama...'}
              rows={2}
              className="w-full rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] bg-[#FAFAFC] dark:bg-[#0F0D16] px-3 py-2 text-[13px] text-[#161322] dark:text-[#F4F3F9] focus:outline-none focus:ring-2 focus:ring-[#34237A]/30 dark:focus:ring-[#7C5CFF]/40 resize-none"
            />
            <div className="mt-1 text-right text-[11px] font-mono tabular-nums text-[#8A889E]">
              {note.length}/{noteMaxLength}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-10 px-4 rounded-lg border border-[#E0E0EA] dark:border-[#342F4A] text-[13px] font-medium text-[#4D4A61] dark:text-[#C5C1D6] hover:bg-[#F5F5F9] dark:hover:bg-[#221E31] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            Vazgeç
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm(note)}
            className={`h-10 px-4 rounded-lg text-[13px] font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 ${
              tone === 'danger'
                ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                : 'bg-[#34237A] hover:bg-[#291A63] dark:bg-[#7C5CFF] dark:hover:bg-[#6A4AF0]'
            }`}
          >
            {busy ? 'İşleniyor...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
