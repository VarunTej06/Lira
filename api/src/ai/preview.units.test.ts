import { describe, expect, it } from 'vitest';
import type { ProposedChange } from './actions';
import { answerFor, editedKeys, MAX_PENDING_PREVIEWS, namedKeys, PREVIEW_MINUTES, PreviewConflict, refusalFor, summaryLine, summaryOf } from './preview';

const status: ProposedChange = { kind: 'set_status', ticket: 'WEB-1', status: 'done' };
const create: ProposedChange = { kind: 'create_ticket', spaceKey: 'WEB', type: 'bug', title: 'Fix the login' };
const subtasks: ProposedChange = { kind: 'add_subtasks', ticket: 'WEB-7', titles: ['One', 'Two', 'Three'] };

describe('the lines a person confirms', () => {
  it('say what each kind of change does, written by the server from the change', () => {
    expect(summaryOf([status, create, { ...create, parentKey: 'WEB-3' }, subtasks])).toEqual([
      'Move WEB-1 to Done', "Create bug 'Fix the login' in WEB", "Create bug 'Fix the login' in WEB under WEB-3", "Add 3 subtasks to WEB-7: 'One', 'Two', 'Three'",
    ]);
  });
  it('use the name the app shows for a status, and the text as given for one it does not know', () => {
    expect(summaryLine({ ...status, status: 'inprogress' })).toBe('Move WEB-1 to In Progress');
    expect(summaryLine({ ...status, status: 'blocked' })).toBe('Move WEB-1 to blocked');
  });
  it('say "1 subtask" for one', () => {
    expect(summaryLine({ ...subtasks, titles: ['Only'] })).toBe("Add 1 subtask to WEB-7: 'Only'");
  });
  it('edge case: a hostile title stays plain text, with control characters and line breaks flattened and nothing interpreted', () => {
    const hostile = '<img src=x onerror=alert(1)>\n**bold** [click](javascript:alert(1))\u0007';
    const line = summaryLine({ ...create, title: hostile });
    expect(line).toBe("Create bug '<img src=x onerror=alert(1)> **bold** [click](javascript:alert(1))' in WEB");
    expect(line).not.toMatch(/\p{Cc}/u);
  });
  it('edge case: a very long title is cut to 200 characters', () => {
    expect(summaryLine({ ...create, title: 'x'.repeat(200) })).toBe(`Create bug '${'x'.repeat(200)}' in WEB`);
  });
});

describe('which tickets a preview names', () => {
  it('pins the versions of the tickets it edits, once each, and not of a new ticket or its parent', () => {
    expect(editedKeys([status, create, { ...create, parentKey: 'WEB-3' }, subtasks, { ...status, status: 'todo' }])).toEqual(['WEB-1', 'WEB-7']);
  });
  it('reads every ticket it names, parents included, once each', () => {
    expect(namedKeys([status, { ...create, parentKey: 'WEB-3' }, subtasks, { ...create, parentKey: 'WEB-1' }])).toEqual(['WEB-1', 'WEB-3', 'WEB-7']);
  });
  it('edge case: a preview of only new tickets names none', () => {
    expect(editedKeys([create])).toEqual([]);
    expect(namedKeys([create])).toEqual([]);
  });
});

describe('what a message answers with', () => {
  const expiresAt = new Date('2026-12-12T10:10:00.000Z');
  it('gives the stored preview, with the lines rendered from the kept changes', () => {
    expect(answerFor('ok', [status], [{ index: 1, reason: 'read_only' }], { id: 'p1', expiresAt })).toEqual({
      reply: 'ok', preview: { id: 'p1', summary: ['Move WEB-1 to Done'], changes: [status], dropped: [{ index: 1, reason: 'read_only' }], expiresAt: '2026-12-12T10:10:00.000Z' },
    });
  });
  it('explains, with a code, that the person has too many waiting, and carries no preview', () => {
    const answer = answerFor('ok', [status], [], 'too_many');
    expect(answer.preview).toBeUndefined();
    expect(answer.notice).toMatchObject({ code: 'ai_too_many_previews' });
    expect(answer.notice?.message).toContain(String(MAX_PENDING_PREVIEWS));
  });
  it('gives only the words when nothing was proposed, and the dropped ones when everything proposed was dropped', () => {
    expect(answerFor('ok', [], [], null)).toEqual({ reply: 'ok' });
    expect(answerFor('ok', [], [{ index: 0, reason: 'unknown_ticket' }], null)).toEqual({ reply: 'ok', dropped: [{ index: 0, reason: 'unknown_ticket' }] });
  });
});

describe('why a preview cannot be confirmed', () => {
  it('is not found when the person has no such preview', () => {
    expect(refusalFor(undefined)).toMatchObject({ http: 404, outcome: 'unknown' });
  });
  it('is expired, 410, for one past its time (pending or already marked), naming the minutes', () => {
    for (const status of ['pending', 'expired']) expect(refusalFor({ status }), status).toMatchObject({ http: 410, code: 'ai_preview_expired', outcome: 'expired' });
    expect(refusalFor({ status: 'pending' }).message).toContain(`${PREVIEW_MINUTES} minutes`);
  });
  it('is used, 409, for one already applied or cancelled, and a conflict for one that found tickets changed', () => {
    for (const status of ['applied', 'cancelled']) expect(refusalFor({ status }), status).toMatchObject({ http: 409, code: 'ai_preview_used' });
    expect(refusalFor({ status: 'conflict' })).toMatchObject({ http: 409, code: 'ai_preview_conflict' });
  });
  it('error: a conflict names the tickets that changed and is a 409', () => {
    const e = new PreviewConflict(['WEB-1', 'WEB-7']);
    expect(e.getStatus()).toBe(409);
    expect(e.getResponse()).toMatchObject({ code: 'ai_preview_conflict', tickets: ['WEB-1', 'WEB-7'] });
  });
});
