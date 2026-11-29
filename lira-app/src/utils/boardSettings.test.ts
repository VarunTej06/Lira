import { afterEach, describe, expect, it, vi } from 'vitest';
import { appStorage } from './appStorage';
import { DEFAULT_BOARD_SETTINGS, readBoardSettings, writeBoardSettings } from './boardSettings';

afterEach(() => { appStorage.remove('lira_board_settings'); appStorage.remove('lira_board_settings_7'); });

describe('board settings', () => {
  it('start from the defaults, also when the saved text is broken', () => {
    expect(readBoardSettings('lira_board_settings_7')).toEqual(DEFAULT_BOARD_SETTINGS);
    appStorage.set('lira_board_settings_7', '{broken');
    expect(readBoardSettings('lira_board_settings_7')).toEqual(DEFAULT_BOARD_SETTINGS);
  });

  it('prefer the space\'s own, then the shared ones, and fill missing keys from the defaults', () => {
    appStorage.set('lira_board_settings', '{"density":"compact"}');
    expect(readBoardSettings('lira_board_settings_7').density).toBe('compact');
    appStorage.set('lira_board_settings_7', '{"showDueDate":false}');
    expect(readBoardSettings('lira_board_settings_7')).toEqual({ ...DEFAULT_BOARD_SETTINGS, showDueDate: false });
  });

  it('are saved under both keys and announced', () => {
    const heard = vi.fn();
    window.addEventListener('lira_board_settings_changed', heard);
    writeBoardSettings('lira_board_settings_7', { ...DEFAULT_BOARD_SETTINGS, density: 'compact' });
    expect(JSON.parse(appStorage.get('lira_board_settings_7') ?? '{}').density).toBe('compact');
    expect(JSON.parse(appStorage.get('lira_board_settings') ?? '{}').density).toBe('compact');
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener('lira_board_settings_changed', heard);
  });
});
