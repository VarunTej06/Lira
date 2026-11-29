import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, click, mount, q, qa } from '../../test/render';
import { makeSpace } from '../../test/factories';
import { SprintSpacesPicker } from './SprintSpacesPicker';

afterEach(cleanup);

const SPACES = [makeSpace({ id: 1, name: 'Alpha' }), makeSpace({ id: 2, name: 'Beta' }), makeSpace({ id: 3, name: 'Gamma' })];

function show(value: number[]) {
  const onChange = vi.fn();
  mount(<SprintSpacesPicker spaces={SPACES} value={value} onChange={onChange} />);
  return onChange;
}

describe('SprintSpacesPicker', () => {
  it('an empty selection means every space, with no list to choose from', () => {
    show([]);
    expect(q<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(true);
    expect(qa('input[type="checkbox"]')).toHaveLength(1);
    expect(document.body.textContent).toContain('Every space can add tickets to this sprint.');
  });

  it('unticking All spaces starts with the first space only', async () => {
    const onChange = show([]);
    await click(q('input[type="checkbox"]'));
    expect(onChange).toHaveBeenCalledWith([1]);
  });

  it('ticking All spaces again clears the choice', async () => {
    const onChange = show([1, 2]);
    await click(q('input[type="checkbox"]'));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('adds and removes a space and says how many take part', async () => {
    const onChange = show([1, 2]);
    expect(document.body.textContent).toContain('2 of 3 spaces.');
    const boxes = qa<HTMLInputElement>('input[type="checkbox"]');
    expect(boxes.map(b => b.checked)).toEqual([false, true, true, false]);
    await click(boxes[3]);
    expect(onChange).toHaveBeenLastCalledWith([1, 2, 3]);
    await click(boxes[1]);
    expect(onChange).toHaveBeenLastCalledWith([2]);
  });
});
