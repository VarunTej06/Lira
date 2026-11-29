import { afterEach, describe, expect, it, vi } from 'vitest';
import { appStorage } from './appStorage';
import { readWipEnabled, writeWipEnabled } from './boardWipToggle';

afterEach(() => { appStorage.remove('lira_wip_limits'); appStorage.remove('lira_wip_config'); });

describe('board WIP switch', () => {
  it('is off with nothing saved, on for "true" or any positive limit', () => {
    expect(readWipEnabled()).toBe(false);
    appStorage.set('lira_wip_limits', 'true');
    expect(readWipEnabled()).toBe(true);
    appStorage.set('lira_wip_limits', '{"todo":0}');
    expect(readWipEnabled()).toBe(false);
    appStorage.set('lira_wip_limits', '{"todo":2}');
    expect(readWipEnabled()).toBe(true);
    appStorage.set('lira_wip_limits', '{broken');
    expect(readWipEnabled()).toBe(false);
  });

  it('turning on saves the configured limits, or the defaults, and tells the columns', () => {
    const heard = vi.fn();
    window.addEventListener('lira_wip_limits_changed', heard);
    writeWipEnabled(true);
    expect(appStorage.get('lira_wip_limits')).toBe('{"todo":5,"inprogress":3}');
    appStorage.set('lira_wip_config', '{"limits":{"done":9}}');
    writeWipEnabled(true);
    expect(appStorage.get('lira_wip_limits')).toBe('{"done":9}');
    writeWipEnabled(false);
    expect(appStorage.get('lira_wip_limits')).toBe('{}');
    expect(heard).toHaveBeenCalledTimes(3);
    window.removeEventListener('lira_wip_limits_changed', heard);
  });
});
