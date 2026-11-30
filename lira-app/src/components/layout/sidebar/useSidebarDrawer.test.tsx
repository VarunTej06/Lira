import { afterEach, describe, expect, it } from 'vitest';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { cleanup, click, mount, press, q } from '../../../test/render';
import { useSidebarDrawer } from './useSidebarDrawer';

afterEach(cleanup);

function Probe({ phone }: { phone: boolean }) {
  const [open, setOpen] = useSidebarDrawer(phone);
  const navigate = useNavigate();
  return (
    <div>
      <span data-testid="s">{open ? 'open' : 'closed'}</span>
      <button type="button" data-testid="open" onClick={() => setOpen(true)} />
      <button type="button" data-testid="go" onClick={() => navigate('/other')} />
    </div>
  );
}
const state = () => q('[data-testid="s"]')?.textContent;

describe('useSidebarDrawer', () => {
  it('is closed at first and opens on request', async () => {
    mount(<MemoryRouter><Probe phone /></MemoryRouter>);
    expect(state()).toBe('closed');
    await click(q('[data-testid="open"]'));
    expect(state()).toBe('open');
  });
  it('closes on Escape on a phone', async () => {
    mount(<MemoryRouter><Probe phone /></MemoryRouter>);
    await click(q('[data-testid="open"]'));
    await press('Escape');
    expect(state()).toBe('closed');
  });
  it('edge case: ignores Escape when not on a phone', async () => {
    mount(<MemoryRouter><Probe phone={false} /></MemoryRouter>);
    await click(q('[data-testid="open"]'));
    await press('Escape');
    expect(state()).toBe('open');
  });
  it('stays open for a key other than Escape on a phone', async () => {
    mount(<MemoryRouter><Probe phone /></MemoryRouter>);
    await click(q('[data-testid="open"]'));
    await press('a');
    expect(state()).toBe('open');
  });
  it('closes when the person goes somewhere else', async () => {
    mount(<MemoryRouter><Probe phone /></MemoryRouter>);
    await click(q('[data-testid="open"]'));
    await click(q('[data-testid="go"]'));
    expect(state()).toBe('closed');
  });
});
