import type { StoryTheme } from '../types';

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

export function getStoryThemeClass(theme: StoryTheme): string {
  return STORY_THEMES.find((t) => t.id === theme)?.gradientClass ?? STORY_THEMES[0].gradientClass;
}
