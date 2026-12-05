import { describe, expect, it } from 'vitest';
import { addTemplate, fillFromTemplate, MAX_TEMPLATES, readTemplates, removeTemplate, type TemplateFields, type TicketTemplate } from './ticketTemplates';

const fields = (over: Partial<TemplateFields> = {}): TemplateFields => ({ type: 'bug', title: '[Login] ', description: '<p>Steps</p>', labels: 'auth, web', priority: 'high', ...over });
const tpl = (id: string, name: string): TicketTemplate => ({ id, name, type: 'bug', titlePrefix: '[Login] ', description: '<p>Steps</p>', labels: 'auth', priority: 'high', createdAt: 'now' });

describe('reading stored templates', () => {
  it('keeps whole templates and gives them back unchanged', () => {
    expect(readTemplates([tpl('a', 'Bug report')])).toEqual([tpl('a', 'Bug report')]);
  });
  it('drops anything malformed, of an unknown type or priority, too long, or carrying extra fields', () => {
    const bad: unknown[] = [null, 'x', {}, { ...tpl('a', 'A'), type: 'story' }, { ...tpl('b', 'B'), priority: 'urgent' }, { ...tpl('c', 'C'), name: '' },
      { ...tpl('d', 'D'), description: 'x'.repeat(20001) }, { ...tpl('e', 'E'), evil: '<script>' }, { ...tpl('f', 'F\u0007') }];
    expect(readTemplates(bad)).toEqual([]);
  });
});

describe('saving a template', () => {
  it('saves the fields under a trimmed name, the title as its prefix', () => {
    const r = addTemplate([], '  Bug report ', fields(), 'id1', 'now');
    expect(r.error).toBeUndefined();
    expect(r.list).toEqual([{ id: 'id1', name: 'Bug report', type: 'bug', titlePrefix: '[Login] ', description: '<p>Steps</p>', labels: 'auth, web', priority: 'high', createdAt: 'now' }]);
  });
  it('refuses a blank, long or repeated name, an empty form, and too many templates', () => {
    expect(addTemplate([], ' ', fields(), 'x', 'now').error).toBe('Give it a name.');
    expect(addTemplate([], 'x'.repeat(61), fields(), 'x', 'now').error).toMatch(/at most 60/);
    expect(addTemplate([tpl('a', 'Bug report')], 'bug REPORT', fields(), 'x', 'now').error).toMatch(/exists/);
    expect(addTemplate([], 'Empty', fields({ title: ' ', description: '<p></p>', labels: '' }), 'x', 'now').error).toBe('Fill in a title, description or labels first.');
    const full = Array.from({ length: MAX_TEMPLATES }, (_, i) => tpl(`t${i}`, `T${i}`));
    expect(addTemplate(full, 'One more', fields(), 'x', 'now').error).toMatch(/Delete one first/);
  });
  it('deletes one template by id', () => {
    expect(removeTemplate([tpl('a', 'A'), tpl('b', 'B')], 'a').map(t => t.id)).toEqual(['b']);
  });
});

describe('filling the form from a template', () => {
  it('puts the prefix before what is typed, and sets the other fields', () => {
    expect(fillFromTemplate(tpl('a', 'A'), 'Cannot sign in')).toEqual({ type: 'bug', title: '[Login] Cannot sign in', description: '<p>Steps</p>', labels: 'auth', priority: 'high' });
  });
  it('does not add the prefix twice', () => {
    expect(fillFromTemplate(tpl('a', 'A'), '[Login] Cannot sign in').title).toBe('[Login] Cannot sign in');
  });
});
