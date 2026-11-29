import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { cleanup, click, mount, q } from '../../test/render';
import { makeSpace } from '../../test/factories';
import { useAppDialogs } from './useAppDialogs';

afterEach(() => { cleanup(); vi.useRealTimers(); });

const space = makeSpace({ id: 5, name: 'Edit me' });
function Probe() {
  const d = useAppDialogs();
  return (
    <div>
      <span data-testid="s">{[d.paletteOpen, d.showCreateSpace, d.editingSpace?.name ?? '-', d.showCreateSprint, d.showCreateProject, d.showAIChatbot].join('|')}</span>
      <button type="button" data-testid="edit" onClick={() => d.openEditSpace(space)} />
      <button type="button" data-testid="sprint" onClick={() => d.setShowCreateSprint(true)} />
      <button type="button" data-testid="project" onClick={() => d.setShowCreateProject(true)} />
      <button type="button" data-testid="viva" onClick={() => d.setShowAIChatbot(true)} />
      <button type="button" data-testid="pal" onClick={() => d.setPaletteOpen(true)} />
    </div>
  );
}
const state = () => q('[data-testid="s"]')?.textContent;

describe('useAppDialogs', () => {
  it('starts with every dialog closed', () => {
    mount(<Probe />);
    expect(state()).toBe('false|false|-|false|false|false');
  });
  it('opens the space dialog for editing the chosen space', async () => {
    mount(<Probe />);
    await click(q('[data-testid="edit"]'));
    expect(state()).toBe('false|true|Edit me|false|false|false');
  });
  it('opens the other dialogs on request', async () => {
    mount(<Probe />);
    for (const id of ['sprint', 'project', 'viva', 'pal']) await click(q(`[data-testid="${id}"]`));
    expect(state()).toBe('true|false|-|true|true|true');
  });
  it('opens the palette with Ctrl+K', () => {
    mount(<Probe />);
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })); });
    expect(state()?.startsWith('true|')).toBe(true);
  });
  it('fetches the palette quietly after the first screen and stops waiting when unmounted early', () => {
    vi.useFakeTimers();
    const clear = vi.spyOn(window, 'clearTimeout');
    const h = mount(<Probe />);
    h.unmount();
    expect(clear).toHaveBeenCalled();
  });
});
