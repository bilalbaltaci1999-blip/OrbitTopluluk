import { useEffect, useState } from 'react';
import { sendEmailVerification, signOut, type User } from 'firebase/auth';
import { RefreshCw, LogOut, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { auth } from '../firebase';
import { mapAuthError } from '../lib/authErrors';

interface VerifyEmailScreenProps {
  user: User;
  onVerified: () => void;
}

export function VerifyEmailScreen({ user, onVerified }: VerifyEmailScreenProps) {
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'info' | 'success'; text: string } | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const handleCheckVerified = async () => {
    setChecking(true);
    setFeedback(null);
    try {
      await user.reload();
      await user.getIdToken(true);
      if (auth.currentUser?.emailVerified) {
        onVerified();
      } else {
        setFeedback({
          type: 'info',
          text: 'E-posta adresiniz henüz doğrulanmamış görünüyor. Gelen kutunuzdaki bağlantıya tıklayıp tekrar deneyin.',
        });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: mapAuthError(err).message });
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    setResending(true);
    setFeedback(null);
    try {
      await sendEmailVerification(user);
      setCooldown(60);
      setFeedback({
        type: 'success',
        text: 'Doğrulama e-postası yeniden gönderildi. Spam klasörünü de kontrol etmeyi unutmayın.',
      });
    } catch (err) {
      setFeedback({ type: 'error', text: mapAuthError(err).message });
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F9] flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-[400px] bg-white border border-[#E6E6EE] rounded-2xl p-8 sm:p-9 text-center">
        <div className="flex justify-center mb-6">
          <img
            src="/assets/aistudio/orbit-resmi-tilki-logo_fc5e8412.png"
            alt="Orbit Sohbet"
            className="w-16 h-16 rounded-2xl object-cover ring-4 ring-[#34237A]/10"
          />
        </div>

        <h1 className="font-display text-2xl font-semibold text-[#1E1B2E] mb-2">
          E-postanızı doğrulayın
        </h1>
        <p className="text-[13px] text-[#6B6880] leading-relaxed mb-6">
          <span className="font-medium text-[#1E1B2E]">{user.email}</span> adresine gönderdiğimiz bağlantıya tıkladıktan sonra devam edebilirsiniz.
        </p>

        {feedback && (
          <div
            role="status"
            className={`mb-5 flex items-start gap-2.5 p-3 rounded-xl text-[13px] leading-snug text-left border ${
              feedback.type === 'error'
                ? 'bg-red-50 border-red-200/80 text-red-800'
                : feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200/80 text-emerald-800'
                  : 'bg-[#F3F1FA] border-[#DDD8EE] text-[#2E236C]'
            }`}
          >
            {feedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            onClick={() => void handleCheckVerified()}
            disabled={checking}
            className="w-full h-11 flex items-center justify-center gap-2 bg-[#34237A] hover:bg-[#291A63] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {checking ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            Doğruladım, devam et
          </button>

          <button
            type="button"
            onClick={() => void handleResend()}
            disabled={resending || cooldown > 0}
            className="w-full h-11 px-4 bg-white border border-[#E0E0EA] hover:border-[#C5C3D6] hover:bg-[#FAFAFC] text-[#1E1B2E] text-sm font-medium rounded-xl transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {cooldown > 0
              ? `Tekrar gönder (${cooldown} sn)`
              : resending
                ? 'Gönderiliyor...'
                : 'Bağlantıyı tekrar gönder'}
          </button>

          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="w-full pt-2 inline-flex items-center justify-center gap-1.5 text-[13px] text-[#6B6880] hover:text-[#1E1B2E] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Farklı hesapla giriş yap
          </button>
        </div>
      </div>
    </div>
  );
}
