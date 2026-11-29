import { appStorage } from './appStorage';

export interface WipLimitsConfig {
  enabled: boolean;
  limits: { backlog: number; todo: number; inprogress: number; done: number };
}

/** 0 means unlimited. */
export const DEFAULT_WIP_CONFIG: WipLimitsConfig = {
  enabled: false,
  limits: { backlog: 0, todo: 5, inprogress: 3, done: 0 },
};

/** The WIP settings to show: the saved limits if any, else the saved config, else the defaults. */
export function readWipConfig(): WipLimitsConfig {
  try {
    const savedLimits = appStorage.get('lira_wip_limits');
    const savedConfig = appStorage.get('lira_wip_config');
    if (savedLimits?.startsWith('{')) {
      const parsedLimits = JSON.parse(savedLimits);
      const hasLimits = Object.values(parsedLimits).some((v: unknown) => typeof v === 'number' && v > 0);
      return { enabled: hasLimits, limits: { ...DEFAULT_WIP_CONFIG.limits, ...parsedLimits } };
    }
    return savedConfig ? { ...DEFAULT_WIP_CONFIG, ...JSON.parse(savedConfig) } : DEFAULT_WIP_CONFIG;
  } catch {
    return DEFAULT_WIP_CONFIG;
  }
}

/** Saves the settings; the board columns only see limits while the switch is on. They are told by the event. */
export function writeWipConfig(config: WipLimitsConfig): void {
  appStorage.set('lira_wip_config', JSON.stringify(config));
  appStorage.set('lira_wip_limits', JSON.stringify(config.enabled ? config.limits : {}));
  window.dispatchEvent(new Event('lira_wip_limits_changed'));
}
