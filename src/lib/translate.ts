// Yalnızca tarayıcının cihaz içi çevirmeni kullanılır; mesaj metni hiçbir servise gönderilmez.
export const ALREADY_TURKISH = 'Bu mesaj zaten Türkçe.';
export const UNSUPPORTED = 'Bu tarayıcı cihaz içi çeviriyi desteklemiyor.';

interface BrowserLanguageDetector {
  detect(text: string): Promise<Array<{ detectedLanguage?: string }>>;
}

interface BrowserTranslator {
  translate(text: string): Promise<string>;
}

interface BrowserTranslationWindow {
  LanguageDetector?: {
    create?: () => Promise<BrowserLanguageDetector>;
  };
  Translator?: {
    create?: (options: {
      sourceLanguage: string;
      targetLanguage: string;
    }) => Promise<BrowserTranslator>;
  };
}

export async function translateToTurkish(text: string): Promise<string> {
  const cleaned = text.trim();
  if (!cleaned) throw new Error('empty-text');
  const win = window as unknown as BrowserTranslationWindow;
  const createDetector = win.LanguageDetector?.create;
  const createTranslator = win.Translator?.create;
  if (typeof createDetector !== 'function' || typeof createTranslator !== 'function') {
    return UNSUPPORTED;
  }
  const detector = await createDetector();
  const [best] = await detector.detect(cleaned);
  const sourceLanguage = best?.detectedLanguage;
  if (!sourceLanguage || sourceLanguage === 'und') throw new Error('unknown-language');
  if (sourceLanguage === 'tr') return ALREADY_TURKISH;
  const translator = await createTranslator({ sourceLanguage, targetLanguage: 'tr' });
  return translator.translate(cleaned);
}
