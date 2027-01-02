export interface FriendlyAuthError {
  message: string;
  needsConsoleSetup?: boolean;
}

export function mapAuthError(error: unknown): FriendlyAuthError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        message:
          'E-posta/Şifre girişi bu Firebase projesinde henüz etkin değil. Hemen devam etmek için Google ile giriş yapabilir veya Firebase Konsolu → Authentication → Sign-in method bölümünden E-posta/Şifre sağlayıcısını açabilirsiniz.',
        needsConsoleSetup: true,
      };
    case 'auth/email-already-in-use':
      return { message: 'Bu e-posta adresi zaten başka bir hesapla kayıtlı. Giriş yapmayı deneyin.' };
    case 'auth/account-exists-with-different-credential':
      return { message: 'Bu e-posta adresi farklı bir giriş yöntemiyle kayıtlı. Mevcut yönteminizle giriş yapın.' };
    case 'auth/invalid-email':
      return { message: 'Geçersiz e-posta adresi biçimi.' };
    case 'auth/missing-password':
      return { message: 'Lütfen şifrenizi girin.' };
    case 'auth/weak-password':
      return { message: 'Şifreniz en az 8 karakter uzunluğunda, harf ve rakam içeren güçlü bir şifre olmalı.' };
    case 'auth/user-disabled':
      return { message: 'Bu hesap güvenlik veya kural ihlali nedeniyle askıya alındı.' };
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return { message: 'E-posta adresi veya şifre hatalı. Lütfen kontrol edip tekrar deneyin.' };
    case 'auth/too-many-requests':
      return { message: 'Çok fazla başarısız deneme yapıldı. Güvenliğiniz için lütfen biraz bekleyip tekrar deneyin.' };
    case 'auth/expired-action-code':
    case 'auth/invalid-action-code':
      return { message: 'Bu doğrulama veya sıfırlama bağlantısının süresi dolmuş. Lütfen yeni bir bağlantı isteyin.' };
    case 'auth/popup-closed-by-user':
      return { message: 'Giriş penceresi kapatıldı. Hazır olduğunuzda tekrar deneyin.' };
    case 'auth/popup-blocked':
      return { message: 'Tarayıcı açılır pencereyi engelledi. Lütfen açılır pencerelere izin verip tekrar deneyin.' };
    case 'auth/network-request-failed':
      return { message: 'Ağ bağlantısı kurulamadı. İnternet bağlantınızı kontrol edin.' };
    case 'auth/requires-recent-login':
      return { message: 'Bu işlem için lütfen yeniden giriş yapın.' };
    default:
      return {
        message: 'İşlem sırasında beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.',
      };
  }
}
