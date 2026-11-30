import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SelectDropdown } from './Dropdown';
import { byText, cleanup, click, mount, q, qa } from '../../test/render';

afterEach(cleanup);
const options = [{ value: 'a', label: 'Alpha', color: '#111111', bgColor: '#eeeeee' }, { value: 'b', label: 'Beta' }];

describe('SelectDropdown', () => {
  it('shows the chosen option, opens a list on click, and reports a pick then closes', async () => {
    const onChange = vi.fn();
    mount(<SelectDropdown value="a" options={options} onChange={onChange} />);
    expect(q('button')?.textContent).toContain('Alpha');
    expect(qa('button')).toHaveLength(1);
    await click(q('button'));
    expect(qa('button')).toHaveLength(3);
    await click(byText('button', 'Beta'));
    expect(onChange).toHaveBeenCalledWith('b');
    expect(qa('button')).toHaveLength(1);
  });

  it('marks the current option in the open list', async () => {
    mount(<SelectDropdown value="b" options={options} onChange={vi.fn()} />);
    await click(q('button'));
    const [, alpha, beta] = qa('button'); // the first button is the one that opens the list
    expect(beta.textContent).toContain('✓');
    expect(alpha.textContent).not.toContain('✓');
  });

  it('edge case: shows the placeholder when nothing matches the value', () => {
    mount(<SelectDropdown value="zzz" options={options} onChange={vi.fn()} placeholder="Pick one" />);
    expect(q('button')?.textContent).toContain('Pick one');
  });

  it('closes when the person clicks elsewhere', async () => {
    mount(<SelectDropdown value="a" options={options} onChange={vi.fn()} />);
    await click(q('button'));
    expect(qa('button')).toHaveLength(3);
    act(() => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    expect(qa('button')).toHaveLength(1);
  });
});
