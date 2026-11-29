import type { CSSProperties } from 'react';
import { PALETTE } from '../theme/palette';

/**
 * The badge colours that change in dark mode. Status, priority and type badges are painted with inline styles, which no
 * stylesheet rule can beat without `!important`, so the inline value is a CSS variable instead: the variable holds the
 * light colour in `:root` and the dark one under `.dark` (index.css).
 */
const FOREGROUND: Readonly<Record<string, string>> = {
  [PALETTE.textStrong]: 'var(--tone-strong-fg)',
  [PALETTE.brand]: 'var(--tone-info-fg)',
  [PALETTE.successText]: 'var(--tone-success-fg)',
  [PALETTE.critical]: 'var(--tone-critical-fg)',
  [PALETTE.textMuted]: 'var(--tone-muted-fg)',
};

const BACKGROUND: Readonly<Record<string, string>> = {
  [PALETTE.brandBg]: 'var(--tone-info-bg)',
  [PALETTE.border]: 'var(--tone-neutral-bg)',
  [PALETTE.surfaceMuted]: 'var(--tone-muted-bg)',
  [PALETTE.successBg]: 'var(--tone-success-bg)',
  [PALETTE.criticalBg]: 'var(--tone-critical-bg)',
  [PALETTE.warningBg]: 'var(--tone-warning-bg)',
};

const lookup = (table: Readonly<Record<string, string>>, color: string | undefined) => (color === undefined ? undefined : (table[color.toUpperCase()] ?? color));

/** A text colour for inline use: the theme variable when the colour has a dark counterpart, the colour itself otherwise. */
export const toneColor = (color: string | undefined) => lookup(FOREGROUND, color);

/** A background colour for inline use, as `toneColor`. */
export const toneBackground = (color: string | undefined) => lookup(BACKGROUND, color);

/** The inline style of a badge. */
export const toneStyle = (color: string | undefined, background: string | undefined): CSSProperties => ({ color: toneColor(color), backgroundColor: toneBackground(background) });
