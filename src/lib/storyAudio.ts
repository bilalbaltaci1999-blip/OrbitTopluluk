export type StoryAudioProvider = 'direct' | 'youtube' | 'spotify' | 'tiktok';

export interface ParsedStoryAudio {
  provider: StoryAudioProvider;
  label: string;
  sourceURL: string;
  embedURL: string | null;
  mediaId: string | null;
}

const DIRECT_AUDIO_EXT_RE = /\.(mp3|m4a|wav|ogg|aac|flac|webm|opus)(\?|#|$)/i;

function extractYouTubeId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0] ?? '';
    return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
  }
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    const vParam = url.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{6,20}$/.test(vParam)) {
      return vParam;
    }
    const parts = url.pathname.split('/').filter(Boolean);
    const markerIdx = parts.findIndex((p) => p === 'shorts' || p === 'embed' || p === 'live' || p === 'v');
    if (markerIdx !== -1 && parts[markerIdx + 1]) {
      const id = parts[markerIdx + 1];
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }
  }
  return null;
}

function extractSpotifyEmbed(url: URL): { type: string; id: string } | null {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (host !== 'open.spotify.com') return null;

  const parts = url.pathname.split('/').filter(Boolean);
  // Skip optional locale segment like /intl-tr/track/...
  const startIdx = parts[0]?.startsWith('intl-') ? 1 : 0;
  const rawType = parts[startIdx] === 'embed' ? parts[startIdx + 1] : parts[startIdx];
  const rawId = parts[startIdx] === 'embed' ? parts[startIdx + 2] : parts[startIdx + 1];

  const allowedTypes = new Set(['track', 'album', 'playlist', 'episode', 'show']);
  if (!rawType || !rawId || !allowedTypes.has(rawType)) return null;
  if (!/^[a-zA-Z0-9]{10,40}$/.test(rawId)) return null;
  return { type: rawType, id: rawId };
}

function extractTikTokVideoId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (host !== 'tiktok.com' && host !== 'm.tiktok.com') return null;

  const parts = url.pathname.split('/').filter(Boolean);
  const videoIdx = parts.findIndex((p) => p === 'video');
  if (videoIdx !== -1 && parts[videoIdx + 1]) {
    const id = parts[videoIdx + 1];
    return /^\d{10,25}$/.test(id) ? id : null;
  }
  const embedIdx = parts.findIndex((p) => p === 'v2');
  if (embedIdx !== -1 && parts[embedIdx + 1]) {
    const id = parts[embedIdx + 1];
    return /^\d{10,25}$/.test(id) ? id : null;
  }
  return null;
}

/**
 * Parses a story song HTTPS URL into a normalized playback descriptor for
 * YouTube, Spotify, TikTok, or direct audio files (.mp3, .m4a, .wav, etc.).
 */
export function parseStoryAudioURL(rawUrl?: string | null): ParsedStoryAudio | null {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed || !trimmed.startsWith('https://')) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;

  const ytId = extractYouTubeId(parsed);
  if (ytId) {
    return {
      provider: 'youtube',
      label: 'YouTube',
      sourceURL: trimmed,
      mediaId: ytId,
      embedURL: `https://www.youtube.com/embed/${ytId}?autoplay=1&loop=1&playlist=${ytId}&enablejsapi=1&playsinline=1&mute=1&controls=0&rel=0&modestbranding=1`,
    };
  }

  const spotify = extractSpotifyEmbed(parsed);
  if (spotify) {
    return {
      provider: 'spotify',
      label: 'Spotify',
      sourceURL: trimmed,
      mediaId: spotify.id,
      embedURL: `https://open.spotify.com/embed/${spotify.type}/${spotify.id}?utm_source=generator&theme=0`,
    };
  }

  const tiktokId = extractTikTokVideoId(parsed);
  if (tiktokId) {
    return {
      provider: 'tiktok',
      label: 'TikTok',
      sourceURL: trimmed,
      mediaId: tiktokId,
      embedURL: `https://www.tiktok.com/embed/v2/${tiktokId}`,
    };
  }

  // Fallback: direct audio URL (accept known extensions or any non-shortener https stream)
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  if (
    host === 'vm.tiktok.com' ||
    host === 'vt.tiktok.com' ||
    host === 'spotify.link' ||
    host === 'spoti.fi'
  ) {
    return null;
  }

  if (DIRECT_AUDIO_EXT_RE.test(trimmed) || !/(youtube|spotify|tiktok)\./i.test(host)) {
    return {
      provider: 'direct',
      label: 'Ses',
      sourceURL: trimmed,
      mediaId: null,
      embedURL: null,
    };
  }

  return null;
}

export function validateStoryAudioInput(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith('https://')) {
    return 'Bağlantı https:// ile başlamalıdır.';
  }
  if (trimmed.length > 500) {
    return 'Bağlantı en fazla 500 karakter olabilir.';
  }
  const parsed = parseStoryAudioURL(trimmed);
  if (!parsed) {
    return 'Geçerli bir YouTube, Spotify, TikTok (tam video linki) veya doğrudan ses (.mp3/.m4a) bağlantısı girin.';
  }
  return null;
}
