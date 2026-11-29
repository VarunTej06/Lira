import { afterEach, describe, expect, it, vi } from 'vitest';
import type React from 'react';
import { cleanup, click, mount, q, wait } from '../../../test/render';
import type { Space } from '../../../types/space';
import { currentRequest, finish } from '../../common/dialogStore';

const deleteSpace = vi.fn();
vi.mock('../../../hooks/useSpaces', () => ({ deleteSpace: (id: number) => deleteSpace(id) }));

import { useSpaceRowActions } from './useSpaceRowActions';

afterEach(() => { cleanup(); deleteSpace.mockReset(); });

const space = (over: Partial<Space> = {}) => ({ id: 4, key: 'AAA', name: 'Alpha', ...over }) as Space;

function Probe({ setMenu, target }: { setMenu: (id: number | null) => void; target: Space }) {
  const a = useSpaceRowActions(setMenu);
  return (
    <div>
      <span data-testid="stars">{[...a.starredIds].join(',')}</span>
      <button type="button" data-testid="star" onClick={e => a.toggleStar(4, e as unknown as React.MouseEvent)} />
      <button type="button" data-testid="del" onClick={e => { void a.handleDelete(target, e as unknown as React.MouseEvent); }} />
    </div>
  );
}
const stars = () => q('[data-testid="stars"]')?.textContent;

describe('useSpaceRowActions', () => {
  it('stars and un-stars a space and closes the menu each time', async () => {
    const setMenu = vi.fn();
    mount(<Probe setMenu={setMenu} target={space()} />);
    await click(q('[data-testid="star"]'));
    expect(stars()).toBe('4');
    await click(q('[data-testid="star"]'));
    expect(stars()).toBe('');
    expect(setMenu).toHaveBeenCalledTimes(2);
    expect(setMenu).toHaveBeenCalledWith(null);
  });
  it('deletes the space once the person confirms', async () => {
    mount(<Probe setMenu={vi.fn()} target={space()} />);
    await click(q('[data-testid="del"]'));
    const req = currentRequest();
    expect(req?.title).toBe('Delete space');
    if (req) finish(req, true);
    await wait(5);
    expect(deleteSpace).toHaveBeenCalledWith(4);
  });
  it('keeps the space when the person cancels the confirmation', async () => {
    mount(<Probe setMenu={vi.fn()} target={space()} />);
    await click(q('[data-testid="del"]'));
    const req = currentRequest();
    if (req) finish(req, false);
    await wait(5);
    expect(deleteSpace).not.toHaveBeenCalled();
  });
  it('does nothing for a space without an id', async () => {
    mount(<Probe setMenu={vi.fn()} target={space({ id: 0 })} />);
    await click(q('[data-testid="del"]'));
    expect(currentRequest()).toBeUndefined();
    expect(deleteSpace).not.toHaveBeenCalled();
  });
});
