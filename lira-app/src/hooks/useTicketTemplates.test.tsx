import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup } from '../test/render';
import { hookResult } from '../components/board/hookProbe';
import { appStorage } from '../utils/appStorage';
import { TICKET_TEMPLATES_KEY, type TemplateFields } from '../utils/ticketTemplates';
import { useTicketTemplates } from './useTicketTemplates';

const fields: TemplateFields = { type: 'bug', title: '[Bug] ', description: '', labels: 'qa', priority: 'high' };
const stored = () => JSON.parse(appStorage.get(TICKET_TEMPLATES_KEY) ?? '[]') as { name: string }[];

beforeEach(() => appStorage.remove(TICKET_TEMPLATES_KEY));
afterEach(cleanup);

describe('useTicketTemplates', () => {
  it('saves a template to the shared store and lists it', () => {
    const r = hookResult(useTicketTemplates);
    let error: string | undefined = 'not run';
    act(() => { error = r.current.add('Bug report', fields); });
    expect(error).toBeUndefined();
    expect(r.current.templates.map(t => t.name)).toEqual(['Bug report']);
    expect(stored().map(t => t.name)).toEqual(['Bug report']);
  });
  it('returns the reason and saves nothing when a template is refused', () => {
    const r = hookResult(useTicketTemplates);
    let error: string | undefined;
    act(() => { error = r.current.add('  ', fields); });
    expect(error).toBe('Give it a name.');
    expect(stored()).toEqual([]);
  });
  it('ignores stored entries that fail the schema, and deletes a template', () => {
    appStorage.set(TICKET_TEMPLATES_KEY, JSON.stringify([{ id: 'bad', name: 'Bad', type: 'story' }]));
    const r = hookResult(useTicketTemplates);
    expect(r.current.templates).toEqual([]);
    act(() => { r.current.add('Keep', fields); });
    const id = r.current.templates[0].id;
    act(() => r.current.remove(id));
    expect(r.current.templates).toEqual([]);
  });
});
