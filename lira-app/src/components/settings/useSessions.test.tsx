import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, click, mount, settle } from '../../test/render';
import { useSessions } from './useSessions';
import { clearToasts, snapshot } from '../common/toastStore';

const go = vi.hoisted(() => vi.fn());
vi.mock('../../utils/navigate', () => ({ goTo: go }));

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function Probe() {
  const s = useSessions();
  return <div><p data-testid="kind">{s.state.kind}</p><p data-testid="busy">{String(s.busy)}</p><button type="button" onClick={s.retry}>retry</button></div>;
}
const text = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.textContent;

beforeEach(() => { clearToasts(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('useSessions', () => {
  it('goes from loading to ready with the list', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, [])));
    mount(<Probe />);
    expect(text('kind')).toBe('loading');
    await settle(20);
    expect(text('kind')).toBe('ready');
    expect(text('busy')).toBe('null');
  });

  it('reports an answer that is not a list as an error, never a crash', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { oops: true })));
    mount(<Probe />);
    await settle(20);
    expect(text('kind')).toBe('error');
  });

  it('reports no connection as an error and reads again on retry', async () => {
    const f = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    vi.stubGlobal('fetch', f);
    mount(<Probe />);
    await settle(20);
    expect(text('kind')).toBe('error');
    await click(document.querySelector('button'));
    await settle(20);
    expect(f).toHaveBeenCalledTimes(2);
    expect(snapshot()).toHaveLength(0);
  });
});
