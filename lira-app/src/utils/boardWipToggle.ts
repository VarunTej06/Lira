import { appStorage } from './appStorage';

/** Whether the WIP-limit switch on the board menu starts on; a positive saved limit (or the older "true") counts. */
export function readWipEnabled(): boolean {
  try {
    const raw = appStorage.get('lira_wip_limits');
    if (!raw) return false;
    if (raw === 'true') return true;
    if (raw.startsWith('{')) {
      const obj = JSON.parse(raw);
      return Object.values(obj).some((v: unknown) => typeof v === 'number' && v > 0);
    }
    return false;
  } catch { return false; }
}

/** Saves the switch: on restores the configured limits (or 5 / 3), off saves none; columns hear about it by the event. */
export function writeWipEnabled(on: boolean): void {
  try {
    if (on) {
      const raw = appStorage.get('lira_wip_config');
      const parsed = raw ? JSON.parse(raw) : null;
      const limits = parsed?.limits || { todo: 5, inprogress: 3 };
      appStorage.set('lira_wip_limits', JSON.stringify(limits));
    } else {
      appStorage.set('lira_wip_limits', JSON.stringify({}));
    }
    window.dispatchEvent(new Event('lira_wip_limits_changed'));
  } catch { /* storage unavailable: the switch simply does not persist */ }
}
