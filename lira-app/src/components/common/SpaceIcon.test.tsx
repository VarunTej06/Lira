import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, click, mount, q, qa } from '../../test/render';
import { SPACE_ICON_KEYS } from '../../utils/spaceIcon';
import { SpaceIcon, SpaceIconPicker } from './SpaceIcon';
import { must } from '../../utils/must';

afterEach(cleanup);

const drawn = () => q('svg[data-space-icon]')?.getAttribute('data-space-icon');

describe('SpaceIcon', () => {
  it('draws a line icon, never the saved text', () => {
    mount(<SpaceIcon icon="rocket" />);
    expect(drawn()).toBe('rocket');
    expect(document.body.textContent).toBe('');
  });

  it('draws the matching icon for an older emoji, and a folder for anything else', () => {
    mount(<SpaceIcon icon={'\u{1F3C6}'} />);
    expect(drawn()).toBe('trophy');
    cleanup();
    mount(<SpaceIcon icon="<b>x</b>" />);
    expect(drawn()).toBe('folder');
    expect(document.body.textContent).toBe('');
  });

  it('takes the size it is given', () => {
    mount(<SpaceIcon icon="globe" className="w-6 h-6" />);
    expect(must(q('svg[data-space-icon]')).getAttribute('class')).toContain('w-6 h-6');
  });
});

describe('SpaceIconPicker', () => {
  it('offers every icon and marks the chosen one', () => {
    mount(<SpaceIconPicker value="target" onChange={vi.fn()} />);
    expect(qa('button[aria-pressed]')).toHaveLength(SPACE_ICON_KEYS.length);
    expect(qa('button[aria-pressed="true"]').map(b => b.getAttribute('aria-label'))).toEqual(['target']);
  });

  it('marks the matching icon when the space still has an older emoji', () => {
    mount(<SpaceIconPicker value={'\u{1F680}'} onChange={vi.fn()} />);
    expect(must(q('button[aria-pressed="true"]')).getAttribute('aria-label')).toBe('rocket');
  });

  it('reports the name of the icon that is clicked', async () => {
    const onChange = vi.fn();
    mount(<SpaceIconPicker value="folder" onChange={onChange} />);
    await click(q('button[aria-label="shield"]'));
    expect(onChange).toHaveBeenCalledWith('shield');
  });
});

describe('SpaceIcon with nothing or unusable values', () => {
  it('draws the folder when the space has no icon at all, or an empty one', () => {
    for (const icon of [null, undefined, '', '   ']) {
      mount(<SpaceIcon icon={icon} />);
      expect(drawn()).toBe('folder');
      cleanup();
    }
  });

  it('draws the folder for a name that is no longer offered, and for a very long text, without showing the text', () => {
    mount(<SpaceIcon icon="unicorn" />);
    expect(drawn()).toBe('folder');
    cleanup();
    mount(<SpaceIcon icon={'x'.repeat(5000)} />);
    expect(drawn()).toBe('folder');
    expect(document.body.textContent).toBe('');
  });

  it('draws the star for the older name "sparkles", and the matching icon for an emoji carrying the invisible picture mark', () => {
    mount(<SpaceIcon icon="sparkles" />);
    expect(drawn()).toBe('star');
    cleanup();
    mount(<SpaceIcon icon={'\u{26A1}\u{FE0F}'} />);
    expect(drawn()).toBe('zap');
  });

  it('hides the icon from screen readers', () => {
    mount(<SpaceIcon icon="rocket" />);
    expect(must(q('svg[data-space-icon]')).getAttribute('aria-hidden')).toBe('true');
  });
});

describe('SpaceIconPicker with an unknown value', () => {
  it('marks the folder as the chosen one when the space has an icon it does not know', () => {
    mount(<SpaceIconPicker value="unicorn" onChange={vi.fn()} />);
    expect(qa('button[aria-pressed="true"]').map(b => b.getAttribute('aria-label'))).toEqual(['folder']);
  });

  it('still reports a click on the icon that is already chosen, so the caller can replace an unknown value', async () => {
    const onChange = vi.fn();
    mount(<SpaceIconPicker value="unicorn" onChange={onChange} />);
    await click(q('button[aria-label="folder"]'));
    expect(onChange).toHaveBeenCalledWith('folder');
  });
});
