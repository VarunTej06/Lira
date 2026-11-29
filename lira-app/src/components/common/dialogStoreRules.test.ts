import { describe, expect, it } from 'vitest';
import { alertDialog, chooseDialog, confirmDialog, confirmLabelFor, currentRequest, dismissAnswer, finish, promptDialog, type Request } from './dialogStore';
import { must } from '../../utils/must';

const req = (kind: Request['kind'], extra: Partial<Request> = {}) => ({ title: 't', kind, resolve: () => {}, ...extra }) as Request;

describe('dismissAnswer', () => {
  it('counts an alert as seen, a prompt as no text, and a confirm as "no"', () => {
    expect(dismissAnswer(req('alert'))).toBe(true);
    expect(dismissAnswer(req('prompt'))).toBeNull();
    expect(dismissAnswer(req('confirm'))).toBe(false);
  });
});

describe('confirmLabelFor', () => {
  it('uses the label the caller chose', () => {
    expect(confirmLabelFor(req('confirm', { confirmLabel: 'Discard changes' }), 'danger')).toBe('Discard changes');
  });
  it('says OK for an alert, Delete for a risky question, Confirm for any other', () => {
    expect(confirmLabelFor(req('alert'), 'default')).toBe('OK');
    expect(confirmLabelFor(req('confirm'), 'danger')).toBe('Delete');
    expect(confirmLabelFor(req('confirm'), 'default')).toBe('Confirm');
    expect(confirmLabelFor(req('prompt'), 'default')).toBe('Confirm');
  });
});

describe('dismissAnswer and confirmLabelFor for a question with two answers', () => {
  it('counts a dismissed choice as not made', () => {
    expect(dismissAnswer(req('choose'))).toBeNull();
  });
  it('says Confirm, or Delete when risky, for a choice without a chosen label', () => {
    expect(confirmLabelFor(req('choose'), 'default')).toBe('Confirm');
    expect(confirmLabelFor(req('choose'), 'danger')).toBe('Delete');
  });
  it('keeps a chosen label even on a risky alert', () => {
    expect(confirmLabelFor(req('alert', { confirmLabel: 'Got it' }), 'danger')).toBe('Got it');
  });
});

describe('answers when a dialog is dismissed instead of answered', () => {
  it('a dismissed confirm resolves to false, a dismissed prompt to null, a dismissed choice to null, and the queue is left empty', async () => {
    const answers = [confirmDialog({ title: 'a' }), promptDialog({ title: 'b' }), chooseDialog({ title: 'c', altLabel: 'x' })];
    for (let i = 0; i < 3; i++) {
      const next = must(currentRequest());
      finish(next, dismissAnswer(next));
    }
    expect(await Promise.all(answers)).toEqual([false, null, null]);
    expect(currentRequest()).toBeUndefined();
  });

  it('a prompt answered with text gives the text, and a prompt answered with something else gives null', async () => {
    const typed = promptDialog({ title: 'Rename' });
    finish(must(currentRequest()), 'Roadmap 2');
    const odd = promptDialog({ title: 'Rename' });
    finish(must(currentRequest()), true);
    expect([await typed, await odd]).toEqual(['Roadmap 2', null]);
  });

  it('a prompt needs text unless the caller says otherwise', () => {
    void promptDialog({ title: 'a' });
    const first = must(currentRequest());
    void promptDialog({ title: 'b', required: false });
    finish(first, null);
    const second = must(currentRequest());
    expect(first.kind === 'prompt' && first.required).toBe(true);
    expect(second.kind === 'prompt' && second.required).toBe(false);
    finish(second, null);
  });

  it('dialogs asked at once are shown one after the other, in order', () => {
    void confirmDialog({ title: 'first' });
    void alertDialog({ title: 'second' });
    expect(must(currentRequest()).title).toBe('first');
    finish(must(currentRequest()), true);
    expect(must(currentRequest()).title).toBe('second');
    finish(must(currentRequest()), true);
    expect(currentRequest()).toBeUndefined();
  });
});
