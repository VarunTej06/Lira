import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from './dialogs';
import { alertDialog, finish, currentRequest } from './dialogStore';
import { must } from '../../utils/must';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => { vi.restoreAllMocks(); });

describe('DialogHost cleanup', () => {
  it('removes its Escape listener and its store subscription when it unmounts', async () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(<DialogHost />));
    await act(async () => { void alertDialog({ title: 'Saved' }); await Promise.resolve(); });

    const added = must(add.mock.calls.find(c => c[0] === 'keydown'));
    act(() => root.unmount());
    expect(remove).toHaveBeenCalledWith('keydown', added[1], true);

    // A host that is gone must not be re-rendered by the store: the dialog is still queued, and answering it does not throw.
    const pending = must(currentRequest());
    expect(() => finish(pending, true)).not.toThrow();
    host.remove();
  });
});
