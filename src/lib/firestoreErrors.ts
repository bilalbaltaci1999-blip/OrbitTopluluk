interface ParsedFirestoreError {
  error?: unknown;
  code?: unknown;
}

export function mapFirestoreError(
  error: unknown,
  fallback: string,
  options?: { isMediaWrite?: boolean },
): string {
  let rawMessage = '';
  let rawCode = '';

  if (error instanceof Error && error.name === 'SafetyError' && error.message.trim()) {
    return error.message;
  }

  if (typeof error === 'object' && error !== null && 'code' in error) {
    rawCode = String((error as { code: unknown }).code ?? '');
  }

  if (error instanceof Error) {
    const trimmed = error.message.trim();
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as ParsedFirestoreError;
        if (typeof parsed.error === 'string') rawMessage = parsed.error;
        if (typeof parsed.code === 'string' && !rawCode) rawCode = parsed.code;
      } catch {
        rawMessage = error.message;
      }
    } else {
      rawMessage = error.message;
    }
  } else if (typeof error === 'string') {
    rawMessage = error;
  }

  const combined = `${rawCode} ${rawMessage}`.toLowerCase();

  if (
    combined.includes('permission-denied') ||
    combined.includes('missing or insufficient permissions')
  ) {
    if (options?.isMediaWrite) {
      return 'Fotoğraf sunucu güvenlik kurallarına takıldı. Güncel firestore.rules dosyasının Firebase Konsolu’nda yayınlanması gerekiyor.';
    }
    return 'Bu işlem için izin verilmedi. E-posta doğrulamanızı kontrol edip tekrar deneyin.';
  }

  if (combined.includes('unauthenticated')) {
    return 'Oturumunuzun süresi dolmuş görünüyor. Lütfen çıkış yapıp tekrar giriş yapın.';
  }

  if (
    combined.includes('unavailable') ||
    combined.includes('client is offline') ||
    combined.includes('network-request-failed') ||
    combined.includes('failed to fetch')
  ) {
    return 'Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.';
  }

  if (
    combined.includes('invalid-argument') ||
    combined.includes('resource-exhausted') ||
    combined.includes('exceeds the maximum')
  ) {
    return 'Bilgiler veya fotoğraf boyutu sunucu sınırlarını aşıyor. Daha küçük bir fotoğraf deneyin.';
  }

  if (combined.includes('deadline-exceeded')) {
    return 'İşlem zaman aşımına uğradı. Lütfen tekrar deneyin.';
  }

  return fallback;
}
