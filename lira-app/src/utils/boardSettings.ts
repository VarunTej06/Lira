import { appStorage } from './appStorage';

export interface BoardSettingsConfig {
  density: 'comfortable' | 'compact';
  showStoryPoints: boolean;
  showEpicBadge: boolean;
  showDueDate: boolean;
  showAssignee: boolean;
  showPriority: boolean;
  estimationType: 'points' | 'count';
}

export const DEFAULT_BOARD_SETTINGS: BoardSettingsConfig = {
  density: 'comfortable',
  showStoryPoints: true,
  showEpicBadge: true,
  showDueDate: true,
  showAssignee: true,
  showPriority: true,
  estimationType: 'points',
};

/** The settings saved for this space, else the last ones saved anywhere, else the defaults. */
export function readBoardSettings(storageKey: string): BoardSettingsConfig {
  try {
    const saved = appStorage.get(storageKey) || appStorage.get('lira_board_settings');
    return saved ? { ...DEFAULT_BOARD_SETTINGS, ...JSON.parse(saved) } : DEFAULT_BOARD_SETTINGS;
  } catch {
    return DEFAULT_BOARD_SETTINGS;
  }
}

/** Saves for this space and as the shared fallback, then tells the open board. */
export function writeBoardSettings(storageKey: string, config: BoardSettingsConfig): void {
  appStorage.set(storageKey, JSON.stringify(config));
  appStorage.set('lira_board_settings', JSON.stringify(config));
  window.dispatchEvent(new Event('lira_board_settings_changed'));
}
