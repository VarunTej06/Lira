import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { byText, cleanup, click, mount, q, settle } from '../../test/render';
import { ImportTab } from './ImportTab';
import { must } from '../../utils/must';
import { strToU8, zipSync } from 'fflate';

const run = vi.hoisted(() => vi.fn());
const preview = vi.hoisted(() => vi.fn());
vi.mock('../../services/hostedImport', () => ({ importWorkspace: run, previewImport: preview }));

const file = (name: string, json: unknown, path = name) => {
  const f = new File([json instanceof Uint8Array ? new Uint8Array(json) : JSON.stringify(json)], name, { type: 'application/json' });
  Object.defineProperty(f, 'webkitRelativePath', { value: path });
  return f;
};
async function choose(...files: File[]) {
  const input = must(q<HTMLInputElement>('input[type="file"]'));
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  await settle(30);
}
const workspace = { spaces: [{ id: 1, key: 'AAA', name: 'A', icon: 'x', color: '#336699' }], issues: [{ id: 1, spaceId: 1, key: 'AAA-1', title: 'T', type: 'task', status: 'todo', priority: 'medium' }] };

beforeEach(() => { run.mockReset(); preview.mockReset(); preview.mockResolvedValue({ ok: true, skipped: { tickets: 0, objects: 0 }, into: [], editOnly: [] }); });
afterEach(cleanup);

describe('the import tab', () => {
  it('shows nothing to import until files are chosen, and says what it found, with a note for what it did not use', async () => {
    mount(<ImportTab org="o" />);
    expect(q('[role="status"]')).toBeNull();
    await choose(file('lira-workspace.json', workspace), file('settings.json', { theme: 'dark' }));
    expect(must(q('[role="status"]')).textContent).toContain('Found 1 spaces, 1 tickets');
    expect(must(q('[role="status"]')).textContent).toContain('Not used: settings.json');
    expect(preview.mock.calls[0][0]).toBe('o');
    expect(run).not.toHaveBeenCalled(); // nothing is sent until Import is pressed
  });

  it('never reads the secrets folder, backups or files that are not JSON', async () => {
    mount(<ImportTab org="o" />);
    await choose(file('keys.json', workspace, 'data/private/keys.json'), file('old.json.bak', workspace), file('notes.txt', workspace), file('lira-workspace.json', workspace, 'data/lira-workspace.json'));
    expect(must(q('[role="status"]')).textContent).toContain('Found 1 spaces');
    await choose(file('keys.json', workspace, 'data/private/keys.json'));
    expect(q('[role="status"]')).toBeNull();
  });

  it('imports into the organisation on the button, shows progress, then what was made and what was not', async () => {
    run.mockImplementation(async (_o: string, _b: unknown, progress: (d: number, t: number) => void) => { progress(1, 2); return { made: { spaces: 1, tickets: 1, projects: 0, roadmaps: 0, dashboards: 0 }, problems: ['AAA-2: Use at most 500 characters.'], unassigned: { tickets: 2, names: ['Zed Poe'] }, skipped: { tickets: 3, objects: 0 }, statusesMoved: 2 }; });
    mount(<ImportTab org="org-9" />);
    await choose(file('lira-workspace.json', workspace));
    await click(byText('button', 'Import'));
    await settle(30);
    expect(run.mock.calls[0][0]).toBe('org-9');
    expect(must(q('[role="status"]')).textContent).toContain('Imported 1 spaces, 1 tickets');
    expect(must(q('[role="status"]')).textContent).toContain('AAA-2: Use at most 500 characters.');
    expect(must(q('[role="status"]')).textContent).toContain('3 tickets skipped: already imported.');
    expect(must(q('[role="status"]')).textContent).toContain('2 tickets had a status not used here');
    expect(must(q('[role="status"]')).textContent).toContain('2 tickets left unassigned: names not found in this organisation: Zed Poe.');
    expect(byText('button', 'Import')).toBeUndefined();
  });

  it('says before importing that assignee names are matched to people, and lists none when no ticket has an assignee', async () => {
    mount(<ImportTab org="o" />);
    await choose(file('lira-workspace.json', { ...workspace, issues: [{ ...workspace.issues[0], assignee: 'Zed Poe' }] }));
    expect(must(q('[role="status"]')).textContent).toContain('1 assignee names (Zed Poe) are matched to people of this organisation');
    cleanup();
    mount(<ImportTab org="o" />);
    await choose(file('lira-workspace.json', workspace));
    expect(must(q('[role="status"]')).textContent).not.toContain('assignee names');
  });

  it('will not import when there is nothing usable', async () => {
    mount(<ImportTab org="o" />);
    await choose(file('settings.json', { theme: 'dark' }));
    expect(must(byText<HTMLButtonElement>('button', 'Import')).disabled).toBe(true);
  });

  it('reads a zip of the data folder like the files themselves, and says what is already here before importing', async () => {
    preview.mockResolvedValue({ ok: true, skipped: { tickets: 4, objects: 1 }, into: ['AAA'], editOnly: ['BBB'] });
    mount(<ImportTab org="o" />);
    await choose(file('data.zip', zipSync({ 'data/lira-workspace.json': strToU8(JSON.stringify(workspace)) })));
    const text = must(q('[role="status"]')).textContent;
    expect(text).toContain('Found 1 spaces, 1 tickets');
    expect(text).toContain('4 tickets skipped: already imported.');
    expect(text).toContain('Imported into the spaces already here: AAA.');
    expect(text).toContain('Not imported: BBB already here, and importing into a space needs Manage on it.');
    expect(must(q<HTMLInputElement>('input[type="file"]')).accept).toContain('.zip');
  });

  it('error case: says why a damaged zip was refused, and will not import when the server cannot be asked', async () => {
    mount(<ImportTab org="o" />);
    await choose(file('bad.zip', 'not a zip'));
    expect(must(q('[role="status"]')).textContent).toContain('bad.zip is not a zip file.');
    expect(must(byText<HTMLButtonElement>('button', 'Import')).disabled).toBe(true);
    preview.mockResolvedValue({ ok: false, message: 'The server is not answering.' });
    await choose(file('lira-workspace.json', workspace));
    expect(must(q('[role="status"]')).textContent).toContain('Could not check what is already here: The server is not answering.');
    expect(must(byText<HTMLButtonElement>('button', 'Import')).disabled).toBe(true);
  });
});
