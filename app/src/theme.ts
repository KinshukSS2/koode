import { useSyncExternalStore } from 'react';
import { Platform, useColorScheme } from 'react-native';

// Aubergine carries the app, hibiscus marks the route and the next action,
// sea green is only ever money saved.
const light = {
  bg: '#FFFFFF', card: '#FFFFFF', soft: '#F3EFF7', line: '#DDD5E6', ink: '#21123A', dim: '#675B78',
  field: '#2B1748', onField: '#FFFFFF', onFieldDim: '#C9BBDD', action: '#CF1F58', accent: '#CF1F58', onAction: '#FFFFFF',
  save: '#0A6E5F', saveSoft: '#DDF2EC', warn: '#8A3B00', warnSoft: '#FFEBD9',
};
const dark: typeof light = {
  bg: '#150B24', card: '#21133A', soft: '#2A1B45', line: '#453461', ink: '#F5F0FB', dim: '#B7A9CB',
  field: '#2B1748', onField: '#FFFFFF', onFieldDim: '#C9BBDD', action: '#D92A64', accent: '#FF7DA6', onAction: '#FFFFFF',
  save: '#7FDCC6', saveSoft: '#143B39', warn: '#FFC48F', warnSoft: '#432510',
};
export type Colors = typeof light;

// In a browser, the page around the app can force a theme with data-theme.
const pageTheme = () => (Platform.OS === 'web' ? document.documentElement.dataset.theme ?? '' : '');
const watchPage = (changed: () => void) => {
  if (Platform.OS !== 'web') return () => {};
  const o = new MutationObserver(changed);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => o.disconnect();
};
export function useColors(): Colors {
  const system = useColorScheme();
  const page = useSyncExternalStore(watchPage, pageTheme, () => '');
  return (page || system) === 'dark' ? dark : light;
}

export const font = {
  regular: 'AnekMalayalam_400Regular', medium: 'AnekMalayalam_500Medium',
  bold: 'AnekMalayalam_700Bold', heavy: 'AnekMalayalam_800ExtraBold',
};
