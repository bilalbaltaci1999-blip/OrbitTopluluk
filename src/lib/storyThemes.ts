import { validateStoryAudioInput } from './storyAudio';
import { validatePhotoUrl } from './validation';
import type { StoryDraft, StoryTheme } from '../types';

export interface StoryThemeOption {
  id: StoryTheme;
  label: string;
  gradientClass: string;
  swatchClass: string;
}

export const STORY_THEMES: StoryThemeOption[] = [
  {
    id: 'indigo',
    label: 'İndigo',
    gradientClass: 'bg-gradient-to-br from-[#1B1345] via-[#34237A] to-[#5B45B8]',
    swatchClass: 'bg-[#34237A]',
  },
  {
    id: 'sunset',
    label: 'Gün Batımı',
    gradientClass: 'bg-gradient-to-br from-[#C2410C] via-[#E56B2E] to-[#F59E0B]',
    swatchClass: 'bg-[#E56B2E]',
  },
  {
    id: 'midnight',
    label: 'Gece',
    gradientClass: 'bg-gradient-to-br from-[#0B0A12] via-[#1E1B2E] to-[#3B3750]',
    swatchClass: 'bg-[#1E1B2E]',
  },
  {
    id: 'emerald',
    label: 'Zümrüt',
    gradientClass: 'bg-gradient-to-br from-[#064E3B] via-[#0F766E] to-[#10B981]',
    swatchClass: 'bg-[#0F766E]',
  },
  {
    id: 'rose',
    label: 'Gül',
    gradientClass: 'bg-gradient-to-br from-[#881337] via-[#BE123C] to-[#F43F5E]',
    swatchClass: 'bg-[#E11D48]',
  },
];

const VALID_THEMES = new Set<StoryTheme>(STORY_THEMES.map((t) => t.id));

export function getStoryThemeClass(theme: StoryTheme): string {
  return STORY_THEMES.find((t) => t.id === theme)?.gradientClass ?? STORY_THEMES[0].gradientClass;
}

export function loadStoryDrafts(uid: string): StoryDraft[] {
  try {
    const raw = localStorage.getItem(`orbit_story_drafts_${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const safe: StoryDraft[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const d = item as Partial<StoryDraft>;
      if (typeof d.id !== 'string' || !d.id.trim()) continue;
      const safeText = typeof d.text === 'string' ? d.text.slice(0, 280) : '';
      const rawImage = typeof d.imageURL === 'string' ? d.imageURL.trim() : '';
      if (rawImage && validatePhotoUrl(rawImage) !== null) continue;
      if (!safeText.trim() && !rawImage) continue;
      const rawAudio = typeof d.audioURL === 'string' ? d.audioURL.trim() : '';
      const safeAudio =
        rawAudio && validateStoryAudioInput(rawAudio) === null ? rawAudio : '';
      const safeTheme: StoryTheme =
        d.theme && VALID_THEMES.has(d.theme) ? d.theme : 'indigo';
      safe.push({
        id: d.id,
        text: safeText,
        theme: safeTheme,
        imageURL: rawImage,
        audioURL: safeAudio || undefined,
        audioTitle:
          safeAudio && typeof d.audioTitle === 'string'
            ? d.audioTitle.slice(0, 80)
            : undefined,
        savedAt: typeof d.savedAt === 'number' ? d.savedAt : Date.now(),
      });
      if (safe.length >= 20) break;
    }
    return safe;
  } catch {
    return [];
  }
}
