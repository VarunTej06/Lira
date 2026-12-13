import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrgVivaSettings } from './OrgVivaSettings';
import { diffSettings, draftOf, parseBudget, problems } from './useOrgVivaSettings';
import type { AiSettingsResult, AiSettingsView } from '../../services/aiSettingsApi';
import { byText, cleanup, click, mount, q, qa, settle, typeInto } from '../../test/render';
import { setActiveOrg, setOrganisations } from '../../utils/hostedOrg';
import { must } from '../../utils/must';

const edition = vi.hoisted(() => ({ hosted: true }));
vi.mock('../../utils/edition', async orig => ({ ...(await orig<typeof import('../../utils/edition')>()), isHosted: () => edition.hosted }));
const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock('../../services/aiSettingsApi', async orig => ({ ...(await orig<typeof import('../../services/aiSettingsApi')>()), getAiSettings: api.get, putAiSettings: api.put }));

const VIEW: AiSettingsView = {
  enabled: false, writesEnabled: false, provider: null, model: null, monthlyTokenBudget: null, defaultMonthlyTokenBudget: 100000,
  platform: { configured: true, providers: [{ id: 'openai', model: 'gpt-x' }, { id: 'gemini', model: 'gem-y' }] },
};
const ok = (over: Partial<AiSettingsView> = {}): AiSettingsResult => ({ ok: true, view: { ...VIEW, ...over } });
const fail = (kind: 'forbidden' | 'invalid' | 'failed', message: string, fields?: Record<string, string>): AiSettingsResult => ({ ok: false, kind, status: 400, message, fields });
const as = (role: string) => { setActiveOrg('o1', role); setOrganisations([{ orgId: 'o1', orgName: 'Acme', role }]); };
const input = (id: string) => must(q<HTMLInputElement>(`#${id}`));
const box = (label: string) => must(must(byText<HTMLLabelElement>('label', label)).querySelector('input'));
const save = () => byText<HTMLButtonElement>('button', /Save for this workspace|Saving/);

beforeEach(() => { edition.hosted = true; as('owner'); api.get.mockReset(); api.put.mockReset(); api.get.mockResolvedValue(ok()); });
afterEach(() => { cleanup(); setActiveOrg(null); setOrganisations([]); });

describe('Viva for this workspace', () => {
  it('shows a skeleton while loading, then the values', async () => {
    api.get.mockResolvedValue(ok({ enabled: true, provider: 'openai', model: 'gpt-4', monthlyTokenBudget: 500 }));
    mount(<OrgVivaSettings />);
    expect(q('.animate-pulse')).not.toBeNull();
    await settle();
    expect(q('.animate-pulse')).toBeNull();
    expect(box('Turn Viva on for everyone in this workspace').checked).toBe(true);
    expect(qa<HTMLInputElement>('input[type="radio"]').map(r => r.checked)).toEqual([false, true, false]);
    expect(input('org-viva-model').value).toBe('gpt-4');
    expect(input('org-viva-budget').value).toBe('500');
    expect(document.body.textContent).toContain('100,000');
    expect(document.body.textContent).toContain('Model keys are kept on the server');
  });

  it('offers only the server\'s providers as radios in a fieldset, plus the server default', async () => {
    mount(<OrgVivaSettings />);
    await settle();
    expect(qa('fieldset legend').map(l => l.textContent)).toEqual(['Model provider']);
    expect(qa('input[type="radio"]').length).toBe(3);
    expect(document.body.textContent).toContain('openai (gpt-x)');
    expect(document.body.textContent).toContain('Server default');
  });

  it('keeps proposing changes disabled while Viva is off and enables it when Viva is turned on', async () => {
    mount(<OrgVivaSettings />);
    await settle();
    expect(box('Let Viva propose changes (you confirm each one)').disabled).toBe(true);
    expect(document.body.textContent).toContain('Turn Viva on first');
    await click(box('Turn Viva on for everyone in this workspace'));
    expect(box('Let Viva propose changes (you confirm each one)').disabled).toBe(false);
  });

  it('disables the model name until a provider is chosen', async () => {
    mount(<OrgVivaSettings />);
    await settle();
    expect(input('org-viva-model').disabled).toBe(true);
    await click(qa<HTMLInputElement>('input[type="radio"]')[1] ?? null);
    expect(input('org-viva-model').disabled).toBe(false);
  });

  it('clears the model name when a different provider is picked, so a model of one provider is never sent to another', async () => {
    api.get.mockResolvedValue(ok({ enabled: true, provider: 'openai', model: 'gpt-4' }));
    api.put.mockResolvedValue(ok({ enabled: true, provider: 'gemini', model: null }));
    mount(<OrgVivaSettings />);
    await settle();
    await click(qa<HTMLInputElement>('input[type="radio"]')[2] ?? null);
    expect(input('org-viva-model').value).toBe('');
    await click(save());
    expect(api.put).toHaveBeenCalledWith('o1', { provider: 'gemini', model: null });
  });

  it('sends only the changed fields and then says Saved', async () => {
    api.put.mockResolvedValue(ok({ enabled: true, provider: 'gemini' }));
    mount(<OrgVivaSettings />);
    await settle();
    expect(must(save()).disabled).toBe(true);
    await click(box('Turn Viva on for everyone in this workspace'));
    await click(qa<HTMLInputElement>('input[type="radio"]')[2] ?? null);
    await click(save());
    expect(api.put).toHaveBeenCalledWith('o1', { enabled: true, provider: 'gemini' });
    expect(must(q('[role="status"]:not(:empty)')).textContent).toBe('Saved for this workspace.');
    expect(must(save()).disabled).toBe(true);
  });

  it('shows the server\'s field error at the model field', async () => {
    api.get.mockResolvedValue(ok({ provider: 'openai' }));
    api.put.mockResolvedValue(fail('invalid', 'Check the settings.', { model: 'Use letters and digits.' }));
    mount(<OrgVivaSettings />);
    await settle();
    await typeInto(input('org-viva-model'), 'bad name');
    await click(save());
    expect(must(q('#org-viva-model-error')).textContent).toBe('Use letters and digits.');
    expect(input('org-viva-model').getAttribute('aria-invalid')).toBe('true');
  });

  it('explains that only an Owner may raise the budget and blocks Save for an Admin', async () => {
    as('admin');
    mount(<OrgVivaSettings />);
    await settle();
    expect(document.body.textContent).toContain('Only an Owner can set it higher');
    await typeInto(input('org-viva-budget'), '200000');
    expect(must(q('#org-viva-budget-error')).textContent).toContain('Only an Owner can set this above');
    expect(must(save()).disabled).toBe(true);
  });

  it('shows the budget_owner_only answer at the budget field when the server refuses with 403', async () => {
    api.put.mockResolvedValue({ ok: false, kind: 'forbidden', status: 403, message: 'Only an Owner can set the budget above the platform default.' });
    mount(<OrgVivaSettings />);
    await settle();
    await typeInto(input('org-viva-budget'), '200000');
    await click(save());
    expect(must(q('#org-viva-budget-error')).textContent).toContain('Only an Owner');
  });

  it('says Viva is not set up and disables the controls when the server has no provider', async () => {
    api.get.mockResolvedValue(ok({ platform: { configured: false, providers: [] } }));
    mount(<OrgVivaSettings />);
    await settle();
    expect(document.body.textContent).toContain('Viva is not set up on this server');
    expect(box('Turn Viva on for everyone in this workspace').disabled).toBe(true);
    expect(input('org-viva-budget').disabled).toBe(true);
    expect(must(save()).disabled).toBe(true);
  });

  it('shows a loading error with Retry and recovers', async () => {
    api.get.mockResolvedValueOnce(fail('failed', 'Could not reach the server.'));
    mount(<OrgVivaSettings />);
    await settle();
    expect(document.body.textContent).toContain('Could not reach the server.');
    await click(byText('button', 'Retry'));
    await settle();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(q('form')).not.toBeNull();
  });

  it('answers a 403 on load calmly and a rejected save with a form message', async () => {
    api.get.mockResolvedValueOnce(fail('forbidden', 'No.'));
    mount(<OrgVivaSettings />);
    await settle();
    expect(document.body.textContent).toContain('Only an Owner or Admin can change Viva');
    api.get.mockResolvedValue(ok());
    api.put.mockResolvedValue(fail('invalid', 'That model provider is not enabled on this server.'));
    await click(byText('button', 'Retry'));
    await settle();
    await click(box('Turn Viva on for everyone in this workspace'));
    await click(save());
    expect(document.body.textContent).toContain('That model provider is not enabled on this server.');
  });

  it.each(['member', 'viewer'])('is hidden for a %s', async role => {
    as(role);
    mount(<OrgVivaSettings />);
    await settle();
    expect(q('section')).toBeNull();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('is hidden in the local edition', async () => {
    edition.hosted = false;
    mount(<OrgVivaSettings />);
    await settle();
    expect(q('section')).toBeNull();
    expect(api.get).not.toHaveBeenCalled();
  });
});

describe('Viva settings draft rules', () => {
  it('parses the budget: empty is the default, junk and too large are refused', () => {
    expect(parseBudget('')).toBeNull();
    expect(parseBudget(' 42 ')).toBe(42);
    expect(parseBudget('4.5')).toBeUndefined();
    expect(parseBudget('-1')).toBeUndefined();
    expect(parseBudget('2000000000')).toBeUndefined();
  });

  it('diffs only changed fields and clears the model with its provider', () => {
    const view = { ...VIEW, provider: 'openai', model: 'gpt-4' };
    expect(diffSettings(view, draftOf(view))).toEqual({});
    expect(diffSettings(view, { ...draftOf(view), provider: null, model: '' })).toEqual({ provider: null, model: null });
  });

  it('reports a model without a provider and an unreadable budget', () => {
    const d = { ...draftOf(VIEW), model: 'x', budget: 'abc' };
    expect(Object.keys(problems(VIEW, d, true))).toEqual(['monthlyTokenBudget', 'model']);
    expect(problems(VIEW, { ...draftOf(VIEW), budget: '999999' }, true)).toEqual({});
  });
});
