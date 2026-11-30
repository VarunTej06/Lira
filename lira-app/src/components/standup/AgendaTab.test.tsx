import { afterEach, describe, expect, it } from 'vitest';
import { byText, click, cleanup, mount, q, qa } from '../../test/render';
import { makeIssue } from '../../test/factories';
import { buildAgenda } from '../../utils/standupUtils';
import { AgendaTab } from './AgendaTab';
import type { Grouping } from '../../utils/agendaGroups';

afterEach(cleanup);

const many = (status: 'todo' | 'backlog' | 'inprogress', n: number, from: number) =>
  Array.from({ length: n }, (_, k) => makeIssue({ id: from + k, key: `T-${from + k}`, status, updatedAt: new Date(), createdAt: new Date() }));
const state = (groupings: Grouping[], scoped: ReturnType<typeof many>, groups: unknown[] = []) => ({
  agenda: buildAgenda(scoped, scoped), groups, groupings, toggleGroup: () => undefined, spaceOptions: [], spaceIds: [], toggleSpace: () => undefined, clearSpaces: () => undefined, copied: false, copyAgenda: () => undefined, notes: '', changeNotes: () => undefined, openIssue: () => undefined,
}) as unknown as Parameters<typeof AgendaTab>[0];

describe('the agenda of a call lists every open ticket', () => {
  it('shows all the To do, backlog and in progress tickets of the scope, not only the first few', () => {
    const scoped = [...many('todo', 20, 100), ...many('backlog', 25, 200), ...many('inprogress', 12, 300)];
    mount(<AgendaTab {...state(['status'], scoped)} />);
    const keys = qa('.font-mono').map(e => e.textContent);
    expect(scoped.every(i => keys.includes(i.key))).toBe(true);
  });

  it('shows every To do and backlog ticket of a person, not only three', () => {
    const todo = many('todo', 9, 100), backlog = many('backlog', 7, 200);
    const person = { key: 'VY', name: 'Varun', done: [], blocked: [], stale: [], doing: [], next: todo, backlog };
    const group = { id: '/person:VY', kind: 'person', title: 'Varun', issues: [...todo, ...backlog], agenda: buildAgenda([...todo, ...backlog], []), person, children: [] };
    mount(<AgendaTab {...state(['person'], [...todo, ...backlog], [group])} />);
    const keys = qa('button.truncate').map(e => e.textContent ?? '');
    expect([...todo, ...backlog].every(i => keys.some(k => k.includes(i.key)))).toBe(true);
  });
});

describe('the buttons that group the agenda', () => {
  it('shows each grouping as a pressed or unpressed button inside a group named Group the agenda, and reports the one pressed', async () => {
    const toggles: string[] = [];
    const s = { ...state(['space', 'status'], []), toggleGroup: (g: string) => toggles.push(g) } as Parameters<typeof AgendaTab>[0];
    mount(<AgendaTab {...s} />);
    const pressed = qa('fieldset button').map(b => [b.textContent, b.getAttribute('aria-pressed')]);
    expect(pressed).toEqual([['By space', 'true'], ['By person', 'false'], ['By status', 'true']]);
    expect(qa('fieldset legend').map(l => l.textContent)).toEqual(['Group the agenda']);
    await click(byText('button', 'By person'));
    expect(toggles).toEqual(['person']);
  });
  it('edge case: says there is nothing to show when grouped and no ticket is in scope', () => {
    mount(<AgendaTab {...state(['person'], [], [])} />);
    expect(document.body.textContent).toContain('No tickets in this scope.');
  });
  it('edge case: lists the spaces filter only when there is more than one space to choose from', () => {
    const one = { ...state(['status'], []), spaceOptions: [{ value: '1', label: 'Alpha' }] } as Parameters<typeof AgendaTab>[0];
    mount(<AgendaTab {...one} />);
    expect(q('[data-testid=filter-spaces]')).toBeNull();
    cleanup();
    const two = { ...state(['status'], []), spaceOptions: [{ value: '1', label: 'Alpha' }, { value: '2', label: 'Beta' }] } as Parameters<typeof AgendaTab>[0];
    mount(<AgendaTab {...two} />);
    expect(q('[data-testid=filter-spaces]')).not.toBeNull();
  });
});
