export interface ColorPaletteOption {
  id: string;
  label: string;
  primary: string;
  colors: string[];
}

export const COLOR_PALETTES: ColorPaletteOption[] = [
  {
    id: 'blue',
    label: 'Cobalt blue',
    primary: '#2563eb',
    colors: ['#2563eb', '#0ea5e9', '#3b82f6', '#6366f1', '#14b8a6', '#f59e0b'],
  },
  {
    id: 'emerald',
    label: 'Forest emerald',
    primary: '#059669',
    colors: ['#059669', '#10b981', '#0d9488', '#2563eb', '#84cc16', '#f59e0b'],
  },
  {
    id: 'amber',
    label: 'Warm amber',
    primary: '#d97706',
    colors: ['#d97706', '#f59e0b', '#ea580c', '#2563eb', '#059669', '#e11d48'],
  },
  {
    id: 'indigo',
    label: 'Deep indigo',
    primary: '#4f46e5',
    colors: ['#4f46e5', '#6366f1', '#2563eb', '#0ea5e9', '#ec4899', '#10b981'],
  },
  {
    id: 'orange',
    label: 'Sunset orange',
    primary: '#ea580c',
    colors: ['#ea580c', '#f97316', '#f59e0b', '#2563eb', '#059669', '#e11d48'],
  },
  {
    id: 'rose',
    label: 'Crimson rose',
    primary: '#e11d48',
    colors: ['#e11d48', '#f43f5e', '#ea580c', '#2563eb', '#0d9488', '#6366f1'],
  },
  {
    id: 'classic',
    label: 'Balanced multi',
    primary: '#2563eb',
    colors: ['#2563eb', '#059669', '#d97706', '#6366f1', '#0ea5e9', '#e11d48', '#14b8a6', '#8b5cf6'],
  },
];

export function getPalette(paletteId?: string): ColorPaletteOption {
  return COLOR_PALETTES.find((p) => p.id === paletteId) ?? COLOR_PALETTES[0];
}
