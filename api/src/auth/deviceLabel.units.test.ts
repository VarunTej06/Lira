import { describe, expect, it } from 'vitest';
import { deviceLabel } from './deviceLabel';

const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

describe('deviceLabel', () => {
  it('names the browser and the system', () => {
    expect(deviceLabel(CHROME_WIN)).toBe('Chrome on Windows');
    expect(deviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15')).toBe('Safari on macOS');
    expect(deviceLabel('Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0')).toBe('Firefox on Linux');
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36')).toBe('Chrome on Android');
    expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')).toBe('Safari on iOS');
  });

  it('tells Edge and Opera apart from the Chrome they also claim to be', () => {
    expect(deviceLabel(`${CHROME_WIN} Edg/130.0.0.0`)).toBe('Edge on Windows');
    expect(deviceLabel(`${CHROME_WIN} OPR/115.0.0.0`)).toBe('Opera on Windows');
  });

  it('still gives something readable for a partly known or unknown agent', () => {
    expect(deviceLabel('curl/8.0')).toBe('Unknown device');
    expect(deviceLabel('SomeApp (Windows NT 10.0)')).toBe('Browser on Windows');
    expect(deviceLabel('Safari/1')).toBe('Safari');
    expect(deviceLabel(undefined)).toBe('Unknown device');
    expect(deviceLabel(null)).toBe('Unknown device');
    expect(deviceLabel('')).toBe('Unknown device');
  });
});
