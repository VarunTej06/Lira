import { act, useEffect } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { LIVE_EVENT, type NoteKind } from '../services/hostedLive';
import { cleanup, mount } from '../test/render';
import { useLiveCount } from './useLiveCount';

afterEach(cleanup);

const seen: { count?: number } = {};
function Probe({ kind }: { kind: NoteKind }) {
  const count = useLiveCount(kind);
  useEffect(() => { seen.count = count; });
  return null;
}

const tell = (detail: unknown) => act(() => { window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail })); });

describe('useLiveCount', () => {
  it('starts at 0 and counts each time the server says its kind changed', () => {
    mount(<Probe kind="standup" />);
    expect(seen.count).toBe(0);
    tell('standup');
    tell('standup');
    expect(seen.count).toBe(2);
  });

  it('ignores other kinds, odd details and plain events of the same name', () => {
    mount(<Probe kind="invitation" />);
    tell('standup');
    tell(undefined);
    tell({ kind: 'invitation' });
    act(() => { window.dispatchEvent(new Event(LIVE_EVENT)); });
    expect(seen.count).toBe(0);
  });

  it('stops listening once the screen closes', () => {
    const view = mount(<Probe kind="standup" />);
    view.unmount();
    seen.count = undefined;
    tell('standup');
    expect(seen.count).toBeUndefined();
  });
});
