import { afterEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, q, qa, typeInto } from '../../test/render';
import { makeIssue, makeSpace } from '../../test/factories';
import type { Project } from '../../types/project';
import { AppCommandPalette, type PaletteActions } from './AppCommandPalette';

afterEach(cleanup);

const project: Project = { id: 'p1', name: 'Payments revamp', key: 'PAY', description: '', lead: '', spaceId: 1, createdAt: '' };
const actions = (): PaletteActions => ({ go: vi.fn(), openIssue: vi.fn(), createTicket: vi.fn(), createIn: vi.fn(), createSpace: vi.fn() });
const show = (a: PaletteActions) => mount(
  <AppCommandPalette onClose={vi.fn()} actions={a}
    data={{ spaces: [makeSpace({ id: 7, key: 'CERT', name: 'Certificates' })], projects: [project], sprintKeys: ['2026-12'], issues: [makeIssue({ id: 1, key: 'CERT-4', title: 'Renew the cert' })] }} />,
);
const options = () => qa('[role="option"]').map(o => o.textContent ?? '');

describe('AppCommandPalette', () => {
  it('jumps to a project found by name', async () => {
    const a = actions();
    show(a);
    await typeInto(q<HTMLInputElement>('input'), 'payments');
    await click(byText('[role="option"]', /Payments revamp/));
    expect(a.go).toHaveBeenCalledWith('/projects/p1');
  });
  it('offers "Create a bug in CERT" for a typed command and opens the create flow there', async () => {
    const a = actions();
    show(a);
    await typeInto(q<HTMLInputElement>('input'), 'create bug in ce');
    expect(options()).toContainEqual(expect.stringContaining('Create a bug in CERT'));
    await click(byText('[role="option"]', /Create a bug in CERT/));
    expect(a.createIn).toHaveBeenCalledWith('bug', 7);
  });
  it('offers no create command for a space that does not exist', async () => {
    show(actions());
    await typeInto(q<HTMLInputElement>('input'), 'create bug in nope');
    expect(options().some(o => o.includes('Create a bug'))).toBe(false);
  });
});
