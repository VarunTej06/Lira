import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PALETTE } from '../theme/palette';
import { toneBackground, toneColor, toneStyle } from './tone';

const read = (file: string) => readFileSync(path.join(process.cwd(), 'src', file), 'utf8');
const css = read('index.css');
/** The tone variables of the rule that opens with `selector`, the one that holds them (the palettes use the same selectors before it). */
const declared = (selector: string) => [...(css.match(new RegExp(`${selector} [{][^}]*--tone-[^}]*[}]`))?.[0].matchAll(/--(tone-[\w-]+):/g) ?? [])].map(m => m[1]).sort();

describe('tone', () => {
  it('turns a colour that has a dark counterpart into its theme variable', () => {
    expect(toneColor(PALETTE.brand)).toBe('var(--tone-info-fg)');
    expect(toneColor(PALETTE.successText)).toBe('var(--tone-success-fg)');
    expect(toneBackground(PALETTE.brandBg)).toBe('var(--tone-info-bg)');
    expect(toneBackground(PALETTE.warningBg)).toBe('var(--tone-warning-bg)');
  });

  it('matches a colour whatever its letter case', () => {
    expect(toneColor('#de350b')).toBe('var(--tone-critical-fg)');
    expect(toneBackground('#e0dfda')).toBe('var(--tone-neutral-bg)');
  });

  it('leaves any other colour, and a missing one, as it is', () => {
    expect(toneColor('#123456')).toBe('#123456');
    expect(toneBackground(PALETTE.brand)).toBe(PALETTE.brand);
    expect(toneColor(PALETTE.brandBg)).toBe(PALETTE.brandBg);
    expect(toneColor(undefined)).toBeUndefined();
    expect(toneBackground(undefined)).toBeUndefined();
  });

  it('builds the inline style of a badge', () => {
    expect(toneStyle(PALETTE.critical, PALETTE.criticalBg)).toEqual({ color: 'var(--tone-critical-fg)', backgroundColor: 'var(--tone-critical-bg)' });
    expect(toneStyle('#123456', '#654321')).toEqual({ color: '#123456', backgroundColor: '#654321' });
  });

  it('only names variables that index.css defines for both light and dark mode', () => {
    const used = [...read('utils/tone.ts').matchAll(/var\(--(tone-[\w-]+)\)/g)].map(m => m[1]);
    const light = declared(':root');
    expect(light).toEqual(declared('[.]dark'));
    expect([...new Set(used)].sort()).toEqual(light);
  });
});
