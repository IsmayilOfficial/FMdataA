import { ReactNode, createContext, useContext, useMemo } from 'react';
import {
  ColorPaletteOption,
  GlobalColorScheme,
  GlobalColorSchemeId,
  getGlobalColorScheme,
  getPalette,
  isGlobalColorSchemeId,
  resolveSchemePalette,
} from '../utils/palettes';

export interface RechartsThemeContextValue {
  schemeId: GlobalColorSchemeId;
  scheme: GlobalColorScheme;
  isDark: boolean;
  palette: ColorPaletteOption;
  gridStroke: string;
  axisTickColor: string;
  trendStroke: string;
  setSchemeId: (id: GlobalColorSchemeId) => void;
  resolveVisualPalette: (visualPaletteId?: string) => ColorPaletteOption;
}

const DEFAULT_SCHEME = getGlobalColorScheme('modern');
const DEFAULT_CONTEXT_VALUE: RechartsThemeContextValue = {
  schemeId: 'modern',
  scheme: DEFAULT_SCHEME,
  isDark: false,
  palette: resolveSchemePalette(DEFAULT_SCHEME, false),
  gridStroke: '#f1f5f9',
  axisTickColor: '#64748b',
  trendStroke: DEFAULT_SCHEME.trendColor,
  setSchemeId: () => {},
  resolveVisualPalette: (visualPaletteId?: string) =>
    !visualPaletteId || visualPaletteId === 'theme' || isGlobalColorSchemeId(visualPaletteId)
      ? resolveSchemePalette(getGlobalColorScheme(visualPaletteId), false)
      : getPalette(visualPaletteId),
};

const RechartsThemeContext = createContext<RechartsThemeContextValue>(DEFAULT_CONTEXT_VALUE);

interface RechartsThemeProviderProps {
  schemeId: GlobalColorSchemeId;
  isDark: boolean;
  onChangeSchemeId: (id: GlobalColorSchemeId) => void;
  children: ReactNode;
}

export function RechartsThemeProvider({
  schemeId,
  isDark,
  onChangeSchemeId,
  children,
}: RechartsThemeProviderProps) {
  const value = useMemo<RechartsThemeContextValue>(() => {
    const scheme = getGlobalColorScheme(schemeId);
    const palette = resolveSchemePalette(scheme, isDark);
    const gridStroke =
      scheme.id === 'monochrome'
        ? isDark
          ? '#27272a'
          : '#e2e8f0'
        : isDark
          ? '#1e293b'
          : '#f1f5f9';
    const axisTickColor =
      scheme.id === 'monochrome'
        ? isDark
          ? '#a1a1aa'
          : '#475569'
        : isDark
          ? '#94a3b8'
          : '#64748b';
    const trendStroke = isDark && scheme.darkTrendColor ? scheme.darkTrendColor : scheme.trendColor;

    const resolveVisualPalette = (visualPaletteId?: string): ColorPaletteOption => {
      if (!visualPaletteId || visualPaletteId === 'theme' || visualPaletteId === scheme.id) {
        return palette;
      }
      if (isGlobalColorSchemeId(visualPaletteId)) {
        return resolveSchemePalette(getGlobalColorScheme(visualPaletteId), isDark);
      }
      return getPalette(visualPaletteId);
    };

    return {
      schemeId: scheme.id,
      scheme,
      isDark,
      palette,
      gridStroke,
      axisTickColor,
      trendStroke,
      setSchemeId: onChangeSchemeId,
      resolveVisualPalette,
    };
  }, [schemeId, isDark, onChangeSchemeId]);

  return (
    <RechartsThemeContext.Provider value={value}>{children}</RechartsThemeContext.Provider>
  );
}

export function useRechartsTheme(): RechartsThemeContextValue {
  return useContext(RechartsThemeContext);
}
