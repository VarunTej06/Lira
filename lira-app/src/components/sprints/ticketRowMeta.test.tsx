import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, mount, q, qa } from '../../test/render';
import { makeIssue, makeSpace } from '../../test/factories';
import { ROW_SLOT, type RowSlotName } from './rowSlots';
import { TicketRowMeta } from './ticketRowMeta';
import { TicketRow } from './sprintParts';

afterEach(cleanup);
const slot = (name: string) => q(`[data-slot="${name}"]`);

describe('TicketRowMeta', () => {
  it('draws every slot with its fixed width, even with no sprint, points or space', () => {
    mount(<TicketRowMeta issue={makeIssue()} showSpace sprint={null} />);
    for (const name of ['space', 'sprint', 'priority', 'status', 'points', 'avatar'] as RowSlotName[]) {
      expect(slot(name)?.className, name).toContain(ROW_SLOT[name]);
      expect(slot(name)?.className).toContain('flex-shrink-0');
    }
    expect(slot('sprint')?.textContent).toBe('');
    expect(slot('points')?.textContent).toBe('');
    expect(slot('space')?.textContent).toBe('');
  });

  it('shows the values in their slots when they exist', () => {
    mount(<TicketRowMeta issue={makeIssue({ storyPoints: 5, status: 'inprogress' })} space={makeSpace({ key: 'IG' })} showSpace sprint="Nov" />);
    expect(slot('space')?.textContent).toBe('IG');
    expect(slot('sprint')?.textContent).toBe('Nov');
    expect(slot('points')?.textContent).toBe('5');
    expect(slot('status')?.textContent).toBe('In Progress');
  });

  it('keeps a long status inside its box, truncated, with the full text as a tooltip', () => {
    mount(<TicketRowMeta issue={makeIssue({ status: 'Waiting for the customer to reply' })} sprint={null} />);
    const pill = q('[data-slot="status"] span');
    expect(pill?.className).toContain('truncate');
    expect(pill?.getAttribute('title')).toBe('Waiting for the customer to reply');
  });

  it('leaves the space slot out when the list does not show spaces', () => {
    mount(<TicketRowMeta issue={makeIssue()} sprint={null} />);
    expect(slot('space')).toBeNull();
  });
});

describe('responsive slots', () => {
  it('hides space and sprint below lg and points below md, the same on every row, and keeps the rest', () => {
    expect(ROW_SLOT.space).toContain('hidden lg:flex');
    expect(ROW_SLOT.sprint).toContain('hidden lg:flex');
    expect(ROW_SLOT.points).toContain('hidden md:flex');
    for (const name of ['priority', 'status', 'avatar', 'due'] as RowSlotName[]) expect(ROW_SLOT[name], name).not.toContain('hidden');
  });
});

describe('TicketRow columns', () => {
  it('gives two different tickets the same set of slots with the same widths', () => {
    const a = makeIssue({ status: 'backlog', storyPoints: 3 });
    const b = makeIssue({ status: 'inprogress' });
    mount(<><TicketRow issue={a} sprintOptions={[]} onClick={() => undefined} showSprint /><TicketRow issue={b} sprintOptions={[]} onClick={() => undefined} showSprint /></>);
    const rows = qa('[data-slot]').map(e => `${e.getAttribute('data-slot')}:${e.className}`);
    const half = rows.length / 2;
    expect(rows.slice(0, half)).toEqual(rows.slice(half));
    expect(qa('[data-slot="due"]')).toHaveLength(2);
  });
});
