import { Platform } from 'react-native';
export { colors } from './colors';

/** Android TV / Apple TV render at ~960x540dp: we scale the 10-foot UI up a bit. */
export const isTV = Platform.isTV;
const k = isTV ? 1 : 0.9;
export const s = (n: number) => Math.round(n * k);

export const spacing = { xs: s(4), sm: s(8), md: s(12), lg: s(18), xl: s(28) };
export const radius = { sm: 8, md: 12, lg: 18, pill: 999 };
export const font = {
  caption: s(11),
  body: s(14),
  title: s(18),
  heading: s(24),
  display: s(34),
};
