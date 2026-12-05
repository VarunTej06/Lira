import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byText, choose, cleanup, click, mount, q } from '../../test/render';
import { appStorage } from '../../utils/appStorage';
import { TICKET_TEMPLATES_KEY } from '../../utils/ticketTemplates';
import { must } from '../../utils/must';
import { TicketTemplatePicker, type TemplateForm } from './TicketTemplatePicker';

const dialog = vi.hoisted(() => ({ promptDialog: vi.fn(async () => 'Bug report' as string | null), alertDialog: vi.fn(async () => undefined), confirmDialog: vi.fn(async () => true) }));
vi.mock('../common/dialogStore', () => dialog);

const template = { id: 't1', name: 'Login bug', type: 'bug', titlePrefix: '[Login] ', description: '<p>Steps</p>', labels: 'auth', priority: 'high', createdAt: 'now' };
const form = (over: Partial<TemplateForm> = {}): TemplateForm => ({
  type: 'task', title: 'Cannot sign in', description: '', labels: '', priority: 'medium',
  setType: vi.fn(), setTitle: vi.fn(), setDescription: vi.fn(), setLabels: vi.fn(), setPriority: vi.fn(), ...over,
});
const stored = () => JSON.parse(appStorage.get(TICKET_TEMPLATES_KEY) ?? '[]') as { name: string }[];
const select = () => must(q<HTMLSelectElement>('#ticket-template'));

beforeEach(() => { appStorage.remove(TICKET_TEMPLATES_KEY); Object.values(dialog).forEach(f => { f.mockClear(); }); dialog.promptDialog.mockResolvedValue('Bug report'); });
afterEach(cleanup);

describe('TicketTemplatePicker', () => {
  it('says there are no templates yet and offers nothing to fill in', () => {
    mount(<TicketTemplatePicker form={form()} />);
    expect(select().disabled).toBe(true);
    expect(select().textContent).toContain('No templates yet');
    expect(must(byText<HTMLButtonElement>('button', 'Fill in')).disabled).toBe(true);
  });
  it('fills the form from the chosen template, the prefix before the typed title', async () => {
    appStorage.set(TICKET_TEMPLATES_KEY, JSON.stringify([template]));
    const f = form();
    mount(<TicketTemplatePicker form={f} />);
    await choose(select(), 't1');
    await click(byText('button', 'Fill in'));
    expect(f.setType).toHaveBeenCalledWith('bug');
    expect(f.setTitle).toHaveBeenCalledWith('[Login] Cannot sign in');
    expect(f.setDescription).toHaveBeenCalledWith('<p>Steps</p>');
    expect(f.setLabels).toHaveBeenCalledWith('auth');
    expect(f.setPriority).toHaveBeenCalledWith('high');
  });
  it('saves what is filled in under the name given', async () => {
    mount(<TicketTemplatePicker form={form()} />);
    await click(byText('button', 'Save as template'));
    expect(stored().map(t => t.name)).toEqual(['Bug report']);
  });
  it('says why a template was refused and saves nothing, and saves nothing when the name is cancelled', async () => {
    mount(<TicketTemplatePicker form={form({ title: '', description: '', labels: '' })} />);
    await click(byText('button', 'Save as template'));
    expect(dialog.alertDialog).toHaveBeenCalledWith(expect.objectContaining({ message: 'Fill in a title, description or labels first.' }));
    dialog.promptDialog.mockResolvedValue(null);
    await click(byText('button', 'Save as template'));
    expect(stored()).toEqual([]);
  });
  it('deletes the chosen template after asking', async () => {
    appStorage.set(TICKET_TEMPLATES_KEY, JSON.stringify([template]));
    mount(<TicketTemplatePicker form={form()} />);
    await choose(select(), 't1');
    await click(q('button[aria-label="Delete the chosen template"]'));
    expect(dialog.confirmDialog).toHaveBeenCalled();
    expect(stored()).toEqual([]);
  });
});
