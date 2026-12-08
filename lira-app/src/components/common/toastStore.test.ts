import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTO_CLOSE_MS, clearToasts, dismissToast, pushToast, snapshot, subscribe } from './toastStore';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { clearToasts(); vi.useRealTimers(); });

describe('the shared popup store', () => {
  it('closes a success by itself after the set time', () => {
    pushToast({ kind: 'success', text: 'a.pdf uploaded' });
    vi.advanceTimersByTime(AUTO_CLOSE_MS - 1);
    expect(snapshot()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(snapshot()).toHaveLength(0);
  });

  it('keeps a malware alert and a could-not-check warning until they are closed', () => {
    const a = pushToast({ kind: 'danger', text: 'Malware detected in x.zip' });
    pushToast({ kind: 'warning', text: 'y.zip could not be checked' });
    vi.advanceTimersByTime(AUTO_CLOSE_MS * 10);
    expect(snapshot()).toHaveLength(2);
    dismissToast(a);
    expect(snapshot().map(t => t.kind)).toEqual(['warning']);
  });

  it('shows several at once, each with its own id, and tells listeners', () => {
    const heard = vi.fn();
    const stop = subscribe(heard);
    const a = pushToast({ kind: 'success', text: 'one' });
    const b = pushToast({ kind: 'success', text: 'two', view: { ticketId: 3 } });
    expect(a).not.toBe(b);
    expect(snapshot().map(t => t.text)).toEqual(['one', 'two']);
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
  });

  it('ignores closing a popup that is already gone', () => {
    const id = pushToast({ kind: 'success', text: 'one' });
    dismissToast(id);
    dismissToast(id);
    expect(snapshot()).toHaveLength(0);
  });
});
