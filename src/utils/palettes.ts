export interface ColorPaletteOption {
  id: string;
  label: string;
  primary: string;
  colors: string[];
}

export type GlobalColorSchemeId = 'modern' | 'corporate' | 'vibrant' | 'monochrome';

export interface GlobalColorScheme {
  id: GlobalColorSchemeId;
  label: string;
  description: string;
  primary: string;
  darkPrimary?: string;
  trendColor: string;
  darkTrendColor?: string;
  colors: string[];
  darkColors?: string[];
}

export const GLOBAL_COLOR_SCHEMES: GlobalColorScheme[] = [
  {
    id: 'modern',
    label: 'Modern',
    description: 'Cobalt blue & sky',
    primary: '#2563eb',
    darkPrimary: '#3b82f6',
    trendColor: '#d97706',
    darkTrendColor: '#f59e0b',
    colors: ['#2563eb', '#0ea5e9', '#6366f1', '#14b8a6', '#f59e0b', '#ec4899'],
  },
  {
    id: 'corporate',
    label: 'Corporate',
    description: 'Executive navy & slate',
    primary: '#1e3a8a',
    darkPrimary: '#60a5fa',
    trendColor: '#b45309',
    darkTrendColor: '#fbbf24',
    colors: ['#1e3a8a', '#334155', '#0f766e', '#0369a1', '#b45309', '#64748b'],
    darkColors: ['#60a5fa', '#94a3b8', '#2dd4bf', '#38bdf8', '#fbbf24', '#cbd5e1'],
  },
  {
    id: 'vibrant',
    label: 'Vibrant',
    description: 'High-contrast electric',
    primary: '#7c3aed',
    darkPrimary: '#a78bfa',
    trendColor: '#f97316',
    darkTrendColor: '#fb923c',
    colors: ['#7c3aed', '#ec4899', '#f97316', '#06b6d4', '#10b981', '#eab308'],
  },
  {
    id: 'monochrome',
    label: 'Monochrome',
    description: 'Architectural grayscale',
    primary: '#1e293b',
    darkPrimary: '#e2e8f0',
    trendColor: '#64748b',
    darkTrendColor: '#94a3b8',
    colors: ['#0f172a', '#334155', '#475569', '#64748b', '#94a3b8', '#cbd5e1'],
    darkColors: ['#f8fafc', '#cbd5e1', '#94a3b8', '#64748b', '#475569', '#334155'],
  },
];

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

export function isGlobalColorSchemeId(value: string): value is GlobalColorSchemeId {
  return (
    value === 'modern' ||
    value === 'corporate' ||
    value === 'vibrant' ||
    value === 'monochrome'
  );
}

export function getGlobalColorScheme(schemeId?: string): GlobalColorScheme {
  return GLOBAL_COLOR_SCHEMES.find((s) => s.id === schemeId) ?? GLOBAL_COLOR_SCHEMES[0];
}

export function resolveSchemePalette(
  scheme: GlobalColorScheme,
  isDark: boolean
): ColorPaletteOption {
  return {
    id: scheme.id,
    label: scheme.label,
    primary: isDark && scheme.darkPrimary ? scheme.darkPrimary : scheme.primary,
    colors: isDark && scheme.darkColors ? scheme.darkColors : scheme.colors,
  };
}

export function getPalette(paletteId?: string): ColorPaletteOption {
  return COLOR_PALETTES.find((p) => p.id === paletteId) ?? COLOR_PALETTES[0];
}
