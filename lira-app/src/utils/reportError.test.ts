import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportError } from './reportError';

describe('reportError', () => {
  afterEach(() => vi.restoreAllMocks());

  it('logs what was being done with the error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const err = new Error('boom');
    reportError('load the list')(err);
    expect(spy).toHaveBeenCalledWith('[Lira] load the list', err);
  });

  it('turns a rejected promise into a resolved one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(Promise.reject(new Error('x')).catch(reportError('test'))).resolves.toBeUndefined();
  });
});
