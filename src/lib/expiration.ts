import type { StoryItem } from '../types';

export const EXPIRY_DURATION_HOURS = 24;
export const EXPIRY_DURATION_MS = EXPIRY_DURATION_HOURS * 60 * 60 * 1000;

export interface ExpiringNote {
  text: string;
  createdAt: number;
  expiresAt: number;
}

export function getStoryExpiresAtMs(
  story: Pick<StoryItem, 'createdAt' | 'expiresAt'>,
): number | null {
  const createdMs = story.createdAt?.toMillis?.();
  if (typeof createdMs === 'number' && Number.isFinite(createdMs) && createdMs > 0) {
    return createdMs + EXPIRY_DURATION_MS;
  }
  const expiresMs = story.expiresAt?.toMillis?.();
  if (typeof expiresMs === 'number' && Number.isFinite(expiresMs) && expiresMs > 0) {
    return expiresMs;
  }
  return null;
}

export function isStoryExpired(
  story: Pick<StoryItem, 'createdAt' | 'expiresAt'>,
  nowMs: number = Date.now(),
): boolean {
  const expiresAtMs = getStoryExpiresAtMs(story);
  return expiresAtMs !== null && nowMs >= expiresAtMs;
}

export function formatRemainingTime(
  expiresAtMs: number | null,
  nowMs: number = Date.now(),
): string {
  if (expiresAtMs === null) return `${EXPIRY_DURATION_HOURS}sa kaldı`;
  const remainingMs = expiresAtMs - nowMs;
  if (remainingMs <= 0) return 'Süresi doldu';
  const totalMinutes = Math.ceil(remainingMs / 60000);
  if (totalMinutes < 1) return "1dk'dan az";
  if (totalMinutes < 60) return `${totalMinutes}dk kaldı`;
  const hours = Math.floor(totalMinutes / 60);
  return `${hours}sa kaldı`;
}

export function getNextExpiryDelayMs(
  expiresAtList: Array<number | null>,
  nowMs: number = Date.now(),
): number | null {
  let minDelay: number | null = null;
  for (const exp of expiresAtList) {
    if (exp === null) continue;
    const delay = exp - nowMs;
    if (delay <= 0) {
      return 100;
    }
    if (minDelay === null || delay < minDelay) {
      minDelay = delay;
    }
  }
  if (minDelay === null) return null;
  return Math.min(Math.max(1000, minDelay + 250), EXPIRY_DURATION_MS);
}

export function getProfileNoteKey(uid: string): string {
  return `orbit_profile_note_${uid}`;
}

export function clearExpiringProfileNote(uid: string): void {
  try {
    localStorage.removeItem(getProfileNoteKey(uid));
  } catch {
    // Ignore storage errors
  }
}

export function saveExpiringProfileNote(uid: string, rawText: string): ExpiringNote | null {
  const text = rawText.trim().slice(0, 40);
  if (!text) {
    clearExpiringProfileNote(uid);
    return null;
  }
  const now = Date.now();
  const entry: ExpiringNote = {
    text,
    createdAt: now,
    expiresAt: now + EXPIRY_DURATION_MS,
  };
  try {
    localStorage.setItem(getProfileNoteKey(uid), JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
  return entry;
}

export function loadExpiringProfileNote(
  uid: string,
  nowMs: number = Date.now(),
): ExpiringNote | null {
  try {
    const raw = localStorage.getItem(getProfileNoteKey(uid));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<ExpiringNote>;
      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof parsed.text === 'string' &&
        typeof parsed.expiresAt === 'number'
      ) {
        const text = parsed.text.trim().slice(0, 40);
        if (!text || nowMs >= parsed.expiresAt) {
          localStorage.removeItem(getProfileNoteKey(uid));
          return null;
        }
        return {
          text,
          createdAt:
            typeof parsed.createdAt === 'number'
              ? parsed.createdAt
              : parsed.expiresAt - EXPIRY_DURATION_MS,
          expiresAt: parsed.expiresAt,
        };
      }
    } catch {
      // Legacy plain-string note — migrate with a fresh 24-hour expiration
    }
    const legacy = raw.trim().slice(0, 40);
    if (!legacy) {
      localStorage.removeItem(getProfileNoteKey(uid));
      return null;
    }
    return saveExpiringProfileNote(uid, legacy);
  } catch {
    return null;
  }
}
