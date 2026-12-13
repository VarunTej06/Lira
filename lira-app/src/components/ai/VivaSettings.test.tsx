import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VivaSettings } from './VivaSettings';
import { ConnectedSpacesCard, GeminiKeyCard, ModelCard } from './VivaSettingsCards';
import { DEFAULT_SYSTEM_INSTRUCTION, getAiProvider, getConfirmWrites, getGeminiApiKey, getOpenAiConfig, getSystemInstruction, type AiProvider } from '../../services/aiAgentService';
import { byText, cleanup, choose, click, mount, q, qa, typeInto } from '../../test/render';
import { makeSpace } from '../../test/factories';
import { must } from '../../utils/must';

const edition = vi.hoisted(() => ({ hosted: false }));
vi.mock('../../utils/edition', async orig => ({ ...(await orig<typeof import('../../utils/edition')>()), isHosted: () => edition.hosted }));

const spaces = [makeSpace({ id: 1, name: 'Alpha', key: 'ALP' }), makeSpace({ id: 2, name: 'Beta', key: 'BET' })];

function Host({ onBack = vi.fn() }: { onBack?: () => void }) {
  const [provider, setProvider] = useState<AiProvider>('local');
  const [oai, setOai] = useState(getOpenAiConfig());
  const [confirm, setConfirm] = useState(true);
  return <VivaSettings spaces={spaces} activeSpace={spaces[0]} maximized={false} onBack={onBack} provider={provider} setProvider={setProvider} oai={oai} setOai={setOai} confirmWrites={confirm} setConfirmWrites={setConfirm} />;
}

beforeEach(() => { localStorage.clear(); edition.hosted = false; });
afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); });

describe('Viva settings', () => {
  it('lists the connected spaces and goes back to the chat', async () => {
    const onBack = vi.fn();
    mount(<Host onBack={onBack} />);
    expect(document.body.textContent).toContain('Connected spaces (2)');
    expect(document.body.textContent).toContain('[BET]');
    await click(byText('button', /Back to chat/));
    expect(onBack).toHaveBeenCalled();
  });

  it('saves the instruction, key, model choice and confirm switch, and shows Saved for a moment', async () => {
    mount(<Host />);
    await typeInto(q<HTMLTextAreaElement>('#viva-settings-instruction'), 'Be brief');
    await typeInto(q<HTMLInputElement>('#viva-settings-gemini-key'), '  fake-key-for-tests  ');
    await choose(q<HTMLSelectElement>('#viva-provider'), 'openai');
    await typeInto(q<HTMLInputElement>('[aria-label="Base URL"]'), 'http://localhost:1234/v1/');
    await typeInto(q<HTMLInputElement>('[aria-label="Model name"]'), 'tiny');
    await click(q<HTMLInputElement>('input[type="checkbox"]'));
    expect(getSystemInstruction()).toBe(DEFAULT_SYSTEM_INSTRUCTION); // nothing is written until Save
    await click(byText('button', 'Save settings'));
    expect(getSystemInstruction()).toBe('Be brief');
    expect(getGeminiApiKey()).toBe('fake-key-for-tests');
    expect(getAiProvider()).toBe('openai');
    expect(getOpenAiConfig()).toMatchObject({ baseUrl: 'http://localhost:1234/v1', model: 'tiny' });
    expect(getConfirmWrites()).toBe(false);
    expect(document.body.textContent).toContain('Saved');
  });

  it('edge case: a key of only spaces is saved as no key', async () => {
    mount(<Host />);
    await typeInto(q<HTMLInputElement>('#viva-settings-gemini-key'), '   ');
    await click(byText('button', 'Save settings'));
    expect(getGeminiApiKey()).toBe('');
  });

  it('puts the default instruction back straight away on reset', async () => {
    localStorage.setItem('lira_ai_system_instruction', 'Custom');
    mount(<Host />);
    expect(q<HTMLTextAreaElement>('#viva-settings-instruction')?.value).toBe('Custom');
    await click(byText('button', /Reset default/));
    expect(q<HTMLTextAreaElement>('#viva-settings-instruction')?.value).toBe(DEFAULT_SYSTEM_INSTRUCTION);
    expect(getSystemInstruction()).toBe(DEFAULT_SYSTEM_INSTRUCTION);
  });

  it('offers only the server model and no key box in the hosted edition', () => {
    edition.hosted = true;
    mount(<Host />);
    expect(qa('#viva-provider option').map(o => o.getAttribute('value'))).toEqual(['local', 'server']);
    expect(q('#viva-settings-gemini-key')).toBeNull();
  });

  it('hides the confirm switch in the hosted edition, where the server always asks, and shows it in the local one', () => {
    edition.hosted = true;
    mount(<Host />);
    expect(document.body.textContent).not.toContain('Confirm before changing anything');
    cleanup();
    edition.hosted = false;
    mount(<Host />);
    expect(document.body.textContent).toContain('Confirm before changing anything');
  });
});

describe('the settings cards', () => {
  it('shows the Gemini key hidden until Show is pressed', async () => {
    mount(<GeminiKeyCard apiKey="k" setApiKey={vi.fn()} />);
    expect(must(q<HTMLInputElement>('input')).type).toBe('password');
    await click(byText('button', 'Show'));
    expect(must(q<HTMLInputElement>('input')).type).toBe('text');
    expect(byText('button', 'Hide')).toBeTruthy();
  });

  it('shows the model server fields only for an OpenAI-compatible model', () => {
    const base = { hosted: false, setProvider: vi.fn(), oai: { baseUrl: 'u', model: 'm', apiKey: '' }, setOai: vi.fn() };
    mount(<ModelCard {...base} provider="local" />);
    expect(q('[aria-label="Base URL"]')).toBeNull();
    cleanup();
    mount(<ModelCard {...base} provider="openai" />);
    expect(must(q<HTMLInputElement>('[aria-label="API key"]')).type).toBe('password');
  });

  it('edge case: shows no chips for no spaces', () => {
    mount(<ConnectedSpacesCard spaces={[]} activeSpace={undefined} />);
    expect(document.body.textContent).toContain('Connected spaces (0)');
  });
});
