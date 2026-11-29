import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, click, mount, q } from '../test/render';
import { useFocusOnMount } from './useFocusOnMount';

afterEach(cleanup);

function Field({ when, label }: { when?: boolean; label: string }) {
  const focusRef = useFocusOnMount<HTMLInputElement>(when);
  return <input ref={focusRef} aria-label={label} />;
}

function Toggle() {
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(0);
  return (
    <div>
      <button type="button" id="open" onClick={() => setOpen(o => !o)}>open</button>
      <button type="button" id="bump" onClick={() => setN(v => v + 1)}>{n}</button>
      {open && <Field label="editor" />}
    </div>
  );
}

describe('useFocusOnMount', () => {
  it('focuses the element when it mounts', () => {
    mount(<Field label="name" />);
    expect(document.activeElement).toBe(q('input[aria-label="name"]'));
  });

  it('does not focus when told not to', () => {
    mount(<Field label="name" when={false} />);
    expect(document.activeElement).not.toBe(q('input[aria-label="name"]'));
  });

  it('focuses once: a later render of the same element leaves the focus where the person put it', async () => {
    const view = mount(<Field label="name" />);
    const other = document.createElement('button');
    document.body.appendChild(other);
    other.focus();
    view.rerender(<Field label="name" />);
    expect(document.activeElement).toBe(other);
  });

  it('focuses again when the element appears again, as an inline editor does', async () => {
    mount(<Toggle />);
    await click(q('#open'));
    expect(document.activeElement).toBe(q('input[aria-label="editor"]'));
    const bump = q<HTMLButtonElement>('#bump');
    bump?.focus();
    await click(bump); // the editor renders again but is not mounted again, so the focus stays on the button
    expect(document.activeElement).toBe(bump);
    await click(q('#open'));
    await click(q('#open'));
    expect(document.activeElement).toBe(q('input[aria-label="editor"]'));
  });

  it('reads the flag once, at the first render, as autoFocus does', () => {
    const view = mount(<Field label="name" when={false} />);
    view.rerender(<Field label="name" when />);
    expect(document.activeElement).not.toBe(q('input[aria-label="name"]'));
  });
});
