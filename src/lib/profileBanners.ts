export interface ProfileBannerPreset {
  id: string; // e.g. 'preset:sunset'
  label: string;
  className: string;
  swatchClass: string;
}

export const PROFILE_BANNER_PRESETS: ProfileBannerPreset[] = [
  {
    id: 'preset:indigo',
    label: 'Gece İndigo',
    className: 'bg-gradient-to-br from-[#1B1345] via-[#34237A] to-[#6D55D6]',
    swatchClass: 'bg-gradient-to-br from-[#1B1345] via-[#34237A] to-[#6D55D6]',
  },
  {
    id: 'preset:sunset',
    label: 'Gün Batımı',
    className: 'bg-gradient-to-br from-[#B91C1C] via-[#EA580C] to-[#FBBF24]',
    swatchClass: 'bg-gradient-to-br from-[#B91C1C] via-[#EA580C] to-[#FBBF24]',
  },
  {
    id: 'preset:ocean',
    label: 'Okyanus',
    className: 'bg-gradient-to-br from-[#0C4A6E] via-[#0284C7] to-[#22D3EE]',
    swatchClass: 'bg-gradient-to-br from-[#0C4A6E] via-[#0284C7] to-[#22D3EE]',
  },
  {
    id: 'preset:emerald',
    label: 'Zümrüt',
    className: 'bg-gradient-to-br from-[#064E3B] via-[#059669] to-[#34D399]',
    swatchClass: 'bg-gradient-to-br from-[#064E3B] via-[#059669] to-[#34D399]',
  },
  {
    id: 'preset:rose',
    label: 'Gül',
    className: 'bg-gradient-to-br from-[#881337] via-[#E11D48] to-[#FB7185]',
    swatchClass: 'bg-gradient-to-br from-[#881337] via-[#E11D48] to-[#FB7185]',
  },
  {
    id: 'preset:midnight',
    label: 'Siyah',
    className: 'bg-gradient-to-br from-[#09090B] via-[#1F2937] to-[#4B5563]',
    swatchClass: 'bg-gradient-to-br from-[#09090B] via-[#1F2937] to-[#4B5563]',
  },
  {
    id: 'preset:lavender',
    label: 'Lavanta',
    className: 'bg-gradient-to-br from-[#6D28D9] via-[#A855F7] to-[#F0ABFC]',
    swatchClass: 'bg-gradient-to-br from-[#6D28D9] via-[#A855F7] to-[#F0ABFC]',
  },
  {
    id: 'preset:peach',
    label: 'Şeftali',
    className: 'bg-gradient-to-br from-[#F97316] via-[#FB923C] to-[#FDE68A]',
    swatchClass: 'bg-gradient-to-br from-[#F97316] via-[#FB923C] to-[#FDE68A]',
  },
];

export const PROFILE_BANNER_PRESET_PATTERN =
  /^preset:(indigo|sunset|midnight|emerald|rose|ocean|lavender|peach)$/;

export function isPresetBanner(value?: string | null): boolean {
  return Boolean(value && PROFILE_BANNER_PRESET_PATTERN.test(value));
}

export function getProfileBannerPreset(value?: string | null): ProfileBannerPreset | null {
  if (!value) return null;
  return PROFILE_BANNER_PRESETS.find((p) => p.id === value) ?? null;
}
