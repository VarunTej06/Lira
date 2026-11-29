import { afterEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, press, q, qa, typeInto } from '../../test/render';
import { IssueSubtasks } from './IssueSubtasks';
import type { Subtask } from '../../types/issue';
import { must } from '../../utils/must';

afterEach(cleanup);

const sub = (id: string, title: string, completed = false): Subtask => ({ id, title, completed, createdAt: new Date('2026-11-01T09:00:00') });

describe('IssueSubtasks', () => {
  it('shows the done count and percentage for the child issues', () => {
    mount(<IssueSubtasks subtasks={[sub('a', 'One', true), sub('b', 'Two')]} onUpdate={vi.fn()} />);
    expect(document.body.textContent).toContain('(1/2)');
    expect(document.body.textContent).toContain('50% complete');
  });

  it('toggling a child issue flips only that one', async () => {
    const onUpdate = vi.fn();
    mount(<IssueSubtasks subtasks={[sub('a', 'One'), sub('b', 'Two')]} onUpdate={onUpdate} />);
    await click(q('button[aria-label="Mark done: One"]'));
    expect(onUpdate).toHaveBeenCalledWith([expect.objectContaining({ id: 'a', completed: true }), expect.objectContaining({ id: 'b', completed: false })]);
  });

  it('a done child offers "Mark not done" and deleting removes it', async () => {
    const onUpdate = vi.fn();
    mount(<IssueSubtasks subtasks={[sub('a', 'One', true), sub('b', 'Two')]} onUpdate={onUpdate} />);
    expect(q('button[aria-label="Mark not done: One"]')).not.toBeNull();
    await click(q('button[aria-label="Delete subtask One"]'));
    expect(onUpdate).toHaveBeenCalledWith([expect.objectContaining({ id: 'b' })]);
  });

  it('adds a trimmed child issue with the Add button and closes the field', async () => {
    const onUpdate = vi.fn();
    mount(<IssueSubtasks subtasks={[]} onUpdate={onUpdate} />);
    await click(byText('button', '+ Add first subtask'));
    await typeInto(q<HTMLInputElement>('input'), '  Write docs  ');
    await click(byText('button', 'Add'));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0]).toEqual([expect.objectContaining({ title: 'Write docs', completed: false })]);
    expect(q('input')).toBeNull();
  });

  it('Enter adds from the field', async () => {
    const onUpdate = vi.fn();
    mount(<IssueSubtasks subtasks={[sub('a', 'One')]} onUpdate={onUpdate} />);
    await click(byText('button', /Add child issue/));
    const input = must(q<HTMLInputElement>('input'));
    await typeInto(input, 'Next');
    await press('Enter', input);
    expect(onUpdate.mock.calls[0][0]).toHaveLength(2);
  });

  it('refuses a blank title and does not add anything', async () => {
    const onUpdate = vi.fn();
    mount(<IssueSubtasks subtasks={[]} onUpdate={onUpdate} />);
    await click(byText('button', /Add child issue/));
    await typeInto(q<HTMLInputElement>('input'), '   ');
    await click(byText('button', 'Add'));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(q('input')).not.toBeNull();
  });

  it('Escape and Cancel close the field and forget what was typed', async () => {
    mount(<IssueSubtasks subtasks={[sub('a', 'One')]} onUpdate={vi.fn()} />);
    await click(byText('button', /Add child issue/));
    const input = must(q<HTMLInputElement>('input'));
    await typeInto(input, 'draft');
    await press('Escape', input);
    expect(q('input')).toBeNull();
    await click(byText('button', /Add child issue/));
    expect(must(q<HTMLInputElement>('input')).value).toBe('');
    await click(byText('button', 'Cancel'));
    expect(qa('input')).toHaveLength(0);
  });

  it('an empty list shows no count or progress bar', () => {
    mount(<IssueSubtasks subtasks={[]} onUpdate={vi.fn()} />);
    expect(document.body.textContent).not.toContain('complete');
    expect(byText('button', '+ Add first subtask')).toBeDefined();
  });
});
