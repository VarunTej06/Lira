import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, mount, q } from '../../../test/render';
import { NavToastBanner } from './NavToastBanner';

afterEach(cleanup);

describe('NavToastBanner', () => {
  it('shows the message of a success toast', () => {
    mount(<NavToastBanner toast={{ message: 'Saved it', type: 'success' }} />);
    expect(document.body.textContent).toContain('Saved it');
    expect(q('div > div')?.className).toContain('bg-lira-nav');
  });
  it('shows an error toast in the error colours', () => {
    mount(<NavToastBanner toast={{ message: 'It broke', type: 'error' }} />);
    expect(document.body.textContent).toContain('It broke');
    expect(q('div > div')?.className).toContain('bg-red-900');
  });
});
