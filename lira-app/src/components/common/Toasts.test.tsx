import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { byText, cleanup, click, mount, q, qa } from '../../test/render';
import { ToastsHost } from './Toasts';
import { clearToasts, pushToast } from './toastStore';
import { must } from '../../utils/must';

afterEach(() => { act(() => { clearToasts(); }); cleanup(); });

describe('the popup area', () => {
  it('renders nothing when there are no popups', () => {
    mount(<ToastsHost onView={vi.fn()} />);
    expect(q('ul')).toBeNull();
  });

  it('announces a success politely and a malware alert urgently, the alert with its detail', () => {
    mount(<ToastsHost onView={vi.fn()} />);
    act(() => { pushToast({ kind: 'success', text: 'notes.docx uploaded' }); pushToast({ kind: 'danger', text: 'Malware detected in setup.zip', detail: 'It was not added.' }); });
    expect(must(q('[role="status"]')).textContent).toContain('notes.docx uploaded');
    expect(must(q('[role="alert"]')).textContent).toContain('It was not added.');
  });

  it('opens the ticket from View and closes that popup', async () => {
    const onView = vi.fn();
    mount(<ToastsHost onView={onView} />);
    act(() => { pushToast({ kind: 'success', text: 'notes.docx uploaded', view: { ticketId: 7 } }); });
    await click(must(byText('button', 'View')));
    expect(onView).toHaveBeenCalledWith(7);
    expect(qa('li')).toHaveLength(0);
  });

  it('closes an alert with its labelled Close button', async () => {
    mount(<ToastsHost onView={vi.fn()} />);
    act(() => { pushToast({ kind: 'warning', text: 'logs.zip could not be checked' }); });
    await click(must(q('button[aria-label="Close: logs.zip could not be checked"]')));
    expect(qa('li')).toHaveLength(0);
  });
});
