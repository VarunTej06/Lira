import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, qa, settle } from '../../../test/render';
import { SystemSettingsModal } from './SystemSettingsModal';
import { getPalette, getTheme } from '../../../utils/theme';
import { must } from '../../../utils/must';

const root = document.documentElement;

beforeEach(() => { localStorage.clear(); root.classList.remove('dark'); delete root.dataset.palette; });
afterEach(cleanup);

const open = () => mount(<SystemSettingsModal isOpen onClose={vi.fn()} importing={false} importStatus={null} onExport={vi.fn()} onImportClick={vi.fn()} />);
const pill = (label: string) => must(byText<HTMLButtonElement>('button[aria-pressed]', label));
const save = () => must(byText<HTMLButtonElement>('button', 'Save'));
const palettes = () => qa('[aria-label="Palette"] button').map(b => b.textContent?.trim());

describe('System settings: theme', () => {
  it('opens on the saved theme with the palettes of that theme, and swaps them when the theme is switched', async () => {
    open();
    expect(pill('Dark').getAttribute('aria-pressed')).toBe('true');
    expect(palettes()).toEqual(['Pace', 'Blackridge']);
    expect(pill('Pace').getAttribute('aria-pressed')).toBe('true');
    await click(pill('Light'));
    expect(palettes()).toEqual(['Sorrel', 'Fawn', 'Mossgrove', 'Tidewell']);
    expect(pill('Sorrel').getAttribute('aria-pressed')).toBe('true');
  });

  it('applies nothing until Save, then saves the theme with the chosen palette', async () => {
    open();
    await click(pill('Light'));
    await click(pill('Mossgrove'));
    expect(getTheme()).toBe('dark');
    await click(save());
    expect(getTheme()).toBe('light');
    expect(getPalette('light')).toBe('mossgrove');
    expect(root.dataset.palette).toBe('mossgrove');
  });

  it('treats a different palette of the same theme as a change to save, in dark and in light', async () => {
    open();
    expect(save().disabled).toBe(true);
    await click(pill('Blackridge'));
    expect(save().disabled).toBe(false);
    await click(save());
    expect(getPalette('dark')).toBe('blackridge');
    expect(root.dataset.palette).toBe('blackridge');
    cleanup();
    localStorage.setItem('lira_theme', 'light');
    open();
    expect(save().disabled).toBe(true);
    await click(pill('Fawn'));
    expect(save().disabled).toBe(false);
  });
});

describe('System settings: backup and a draft that is dropped', () => {
  const show = (props: Partial<React.ComponentProps<typeof SystemSettingsModal>> = {}) =>
    mount(<SystemSettingsModal isOpen onClose={vi.fn()} importing={false} importStatus={null} onExport={vi.fn()} onImportClick={vi.fn()} {...props} />);

  it('shows a failed import in red text with the reason, and a good import in green', () => {
    show({ importStatus: 'Error: this file is not a Liraspaces backup.' });
    const note = must(byText('div', /^Error: this file/));
    expect(note.className).toContain('bg-red-50');
    cleanup();
    show({ importStatus: 'Imported 12 tickets.' });
    expect(must(byText('div', /^Imported 12/)).className).toContain('bg-green-50');
  });

  it('shows no result box before anything was imported', () => {
    show();
    expect(byText('div', /Error|Imported/)).toBeUndefined();
  });

  it('switches the import button off, and says so, while an import is running so it cannot start twice', () => {
    const onImportClick = vi.fn();
    show({ importing: true, onImportClick });
    const button = must(byText<HTMLButtonElement>('button', /Importing dataset/));
    expect(button.disabled).toBe(true);
    button.click();
    expect(onImportClick).not.toHaveBeenCalled();
  });

  it('forgets an unsaved theme choice when the dialog is closed and opened again', async () => {
    const host = show({ isOpen: true });
    await click(pill('Light'));
    expect(pill('Light').getAttribute('aria-pressed')).toBe('true');
    host.rerender(<SystemSettingsModal isOpen={false} onClose={vi.fn()} importing={false} importStatus={null} onExport={vi.fn()} onImportClick={vi.fn()} />);
    await settle(400); // the dialog leaves with a short animation
    host.rerender(<SystemSettingsModal isOpen onClose={vi.fn()} importing={false} importStatus={null} onExport={vi.fn()} onImportClick={vi.fn()} />);
    expect(pill('Dark').getAttribute('aria-pressed')).toBe('true');
    expect(getTheme()).toBe('dark');
  });

  it('falls back to the first palette when the saved one belongs to the other theme', () => {
    localStorage.setItem('lira_dark_palette', 'tidewell');
    show();
    expect(pill('Pace').getAttribute('aria-pressed')).toBe('true');
    expect(save().disabled).toBe(true);
  });
});
