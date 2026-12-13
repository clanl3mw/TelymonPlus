/**
 * Telymon+ brand palette.
 * Source: logo.svg from the Telymon+ icon pack. Every color the app uses comes from here,
 * so re-theming the app means editing only this file.
 */
export const colors = {
  /** Logo background, main app background */
  background: '#0B0F19',
  /** Slightly lifted surfaces: sidebar, cards, inputs */
  surface: '#121826',
  surfaceRaised: '#1A2233',
  /** Logo outline, hairlines and dividers */
  border: '#2B3444',
  /** "+" of the logo: primary actions, focus ring, selected state */
  primary: '#2563EB',
  /** Signal waves of the logo: highlights, live indicators, links */
  accent: '#60A5FA',
  /** The "T" of the logo */
  text: '#FFFFFF',
  textMuted: '#94A3B8',
  textDim: '#64748B',
  danger: '#EF4444',
  favorite: '#FBBF24',
  /** Translucent layers over video */
  overlay: 'rgba(11, 15, 25, 0.78)',
  overlayStrong: 'rgba(11, 15, 25, 0.92)',
} as const;
