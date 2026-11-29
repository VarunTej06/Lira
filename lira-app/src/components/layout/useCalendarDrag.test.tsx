import { afterEach, describe, expect, it, vi } from 'vitest';
import type React from 'react';
import { act, useEffect } from 'react';
import { cleanup, mount, q, wait } from '../../test/render';
import { makeIssue } from '../../test/factories';
import type { Issue } from '../../types/issue';

const updateIssue = vi.fn();
vi.mock('../../hooks/useIssues', () => ({ updateIssue: (id: number, c: unknown) => updateIssue(id, c) }));

import { useCalendarDrag } from './useCalendarDrag';

afterEach(() => { cleanup(); updateIssue.mockReset(); vi.restoreAllMocks(); });

let drag: ReturnType<typeof useCalendarDrag>;
function Probe({ issues }: { issues: Issue[] }) {
  const d = useCalendarDrag(issues);
  useEffect(() => { drag = d; });
  return <div data-testid="p">{[...d.byDay.keys()].map(k => `${k}=${d.byDay.get(k)?.length}`).join('|')}#{d.unscheduled.length}#{String(d.draggingId)}#{String(d.dragOverKey)}</div>;
}
const out = () => q('[data-testid="p"]')?.textContent;
const transfer = (id = '') => ({ setData: vi.fn(), getData: () => id, effectAllowed: '', dropEffect: '' });
const evt = (dt: ReturnType<typeof transfer>, extra: object = {}) => ({ preventDefault: vi.fn(), dataTransfer: dt, ...extra }) as unknown as React.DragEvent;
const run = async (fn: () => unknown) => { await act(async () => { await fn(); await wait(0); }); };

describe('useCalendarDrag', () => {
  const a = makeIssue({ id: 11, dueDate: new Date(2026, 5, 3, 9) });
  const b = makeIssue({ id: 12 });

  it('groups tickets by due day and keeps those without a date apart', () => {
    mount(<Probe issues={[a, b]} />);
    expect(out()).toMatch(/^2026-06-03=1#1#/);
  });
  it('remembers the dragged ticket and forgets it when the drag ends', async () => {
    mount(<Probe issues={[a]} />);
    const dt = transfer();
    await run(() => drag.onDragStart(evt(dt), a));
    expect(dt.setData).toHaveBeenCalledWith('text/plain', '11');
    expect(out()).toContain('#11#');
    await run(() => drag.onDragEnd());
    expect(out()).toMatch(/#null#null$/);
  });
  it('ignores a drag of a ticket that has no id', async () => {
    const noId = { ...b, id: undefined } as unknown as Issue;
    mount(<Probe issues={[noId]} />);
    const dt = transfer();
    await run(() => drag.onDragStart(evt(dt), noId));
    expect(dt.setData).not.toHaveBeenCalled();
  });
  it('highlights the day under the pointer and clears it on leaving, but not when moving inside the day', async () => {
    mount(<Probe issues={[a]} />);
    const day = document.createElement('div');
    const child = document.createElement('span');
    day.appendChild(child);
    await run(() => drag.dayProps('2026-06-05').onDragOver(evt(transfer())));
    expect(out()).toMatch(/#2026-06-05$/);
    await run(() => drag.dayProps('2026-06-05').onDragLeave(evt(transfer(), { currentTarget: day, relatedTarget: child })));
    expect(out()).toMatch(/#2026-06-05$/);
    await run(() => drag.dayProps('2026-06-05').onDragLeave(evt(transfer(), { currentTarget: day, relatedTarget: document.body })));
    expect(out()).toMatch(/#null$/);
  });
  it('sets the due date to noon of the drop day and shows it there at once', async () => {
    updateIssue.mockResolvedValue(undefined);
    mount(<Probe issues={[a]} />);
    await run(() => drag.dayProps('2026-06-09').onDrop(evt(transfer('11'))));
    expect(updateIssue).toHaveBeenCalledWith(11, { dueDate: new Date(2026, 5, 9, 12, 0, 0) });
    expect(out()).toMatch(/^2026-06-09=1#0/);
  });
  it('drops the optimistic move again when saving fails', async () => {
    updateIssue.mockRejectedValue(new Error('offline'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mount(<Probe issues={[a]} />);
    await run(() => drag.dayProps('2026-06-09').onDrop(evt(transfer('11'))));
    expect(out()).toMatch(/^2026-06-03=1/);
  });
  it('ignores a drop that carries no ticket id', async () => {
    mount(<Probe issues={[a]} />);
    await run(() => drag.dayProps('2026-06-09').onDrop(evt(transfer(''))));
    expect(updateIssue).not.toHaveBeenCalled();
  });
  it('forgets a drop once the saved ticket shows the same day', async () => {
    updateIssue.mockResolvedValue(undefined);
    const h = mount(<Probe issues={[a]} />);
    await run(() => drag.dayProps('2026-06-09').onDrop(evt(transfer('11'))));
    h.rerender(<Probe issues={[{ ...a, dueDate: new Date(2026, 5, 9, 12) }]} />);
    h.rerender(<Probe issues={[{ ...a, dueDate: new Date(2026, 5, 20, 12) }]} />);
    expect(out()).toMatch(/^2026-06-20=1/);
  });
});
