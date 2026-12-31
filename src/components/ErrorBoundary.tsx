import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, AlertCircle } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let displayMessage = 'Beklenmeyen bir hata oluştu. Lütfen sayfayı yenileyin.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed.error?.toLowerCase().includes('quota exceeded')) {
        displayMessage =
          'Günlük veritabanı kullanım kotasına ulaşıldı. Kota gece yarısı (Pasifik saati) yenilenir.';
      } else if (parsed.error?.toLowerCase().includes('permission')) {
        displayMessage = 'Bu işlem için yetkiniz bulunmuyor veya oturum doğrulaması eksik.';
      }
    } catch {
      // Keep generic user-facing error message without exposing internal details
    }

    return { hasError: true, message: displayMessage };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled application error:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F5F5F9] px-6 py-12">
          <div className="w-full max-w-[400px] bg-white border border-[#E6E6EE] rounded-2xl p-8 text-center">
            <div className="w-12 h-12 rounded-xl bg-red-50 text-red-700 flex items-center justify-center mx-auto mb-5">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h1 className="font-display text-xl font-semibold text-[#1E1B2E] mb-2">
              Bir sorun oluştu
            </h1>
            <p className="text-[13px] text-[#6B6880] leading-relaxed mb-6">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 h-11 px-5 text-sm font-medium text-white bg-[#34237A] hover:bg-[#291A63] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Sayfayı Yenile
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
