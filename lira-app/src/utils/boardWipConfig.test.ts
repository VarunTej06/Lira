import { afterEach, describe, expect, it, vi } from 'vitest';
import { appStorage } from './appStorage';
import { DEFAULT_WIP_CONFIG, readWipConfig, writeWipConfig } from './boardWipConfig';

afterEach(() => { appStorage.remove('lira_wip_limits'); appStorage.remove('lira_wip_config'); });

describe('readWipConfig', () => {
  it('gives the defaults when nothing is saved or the saved text is broken', () => {
    expect(readWipConfig()).toEqual(DEFAULT_WIP_CONFIG);
    appStorage.set('lira_wip_config', '{broken');
    expect(readWipConfig()).toEqual(DEFAULT_WIP_CONFIG);
  });

  it('reads saved limits first: on when any is above zero, missing columns keep the defaults', () => {
    appStorage.set('lira_wip_limits', '{"todo":9}');
    expect(readWipConfig()).toEqual({ enabled: true, limits: { backlog: 0, todo: 9, inprogress: 3, done: 0 } });
    appStorage.set('lira_wip_limits', '{}');
    expect(readWipConfig().enabled).toBe(false);
  });

  it('falls back to the saved config when no limits are saved', () => {
    appStorage.set('lira_wip_config', '{"enabled":true}');
    expect(readWipConfig()).toEqual({ ...DEFAULT_WIP_CONFIG, enabled: true });
  });
});

describe('writeWipConfig', () => {
  it('saves the config, saves the limits only while on, and tells the columns', () => {
    const heard = vi.fn();
    window.addEventListener('lira_wip_limits_changed', heard);
    writeWipConfig({ ...DEFAULT_WIP_CONFIG, enabled: true });
    expect(appStorage.get('lira_wip_limits')).toBe('{"backlog":0,"todo":5,"inprogress":3,"done":0}');
    writeWipConfig(DEFAULT_WIP_CONFIG);
    expect(appStorage.get('lira_wip_limits')).toBe('{}');
    expect(JSON.parse(appStorage.get('lira_wip_config') ?? '{}').enabled).toBe(false);
    expect(heard).toHaveBeenCalledTimes(2);
    window.removeEventListener('lira_wip_limits_changed', heard);
  });
});
