// Yalnızca tarayıcının cihaz içi çevirmeni kullanılır; mesaj metni hiçbir servise gönderilmez.
export const ALREADY_TURKISH = 'Bu mesaj zaten Türkçe.';
export const UNSUPPORTED = 'Bu tarayıcı cihaz içi çeviriyi desteklemiyor.';

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function translateToTurkish(text: string): Promise<string> {
  const { LanguageDetector, Translator } = window as any;
  if (!LanguageDetector || !Translator) return UNSUPPORTED;
  const detector = await LanguageDetector.create();
  const [best] = await detector.detect(text);
  const sourceLanguage: string | undefined = best?.detectedLanguage;
  if (!sourceLanguage || sourceLanguage === 'und') throw new Error('unknown-language');
  if (sourceLanguage === 'tr') return ALREADY_TURKISH;
  const translator = await Translator.create({ sourceLanguage, targetLanguage: 'tr' });
  return translator.translate(text);
}
