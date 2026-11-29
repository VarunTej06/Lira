import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, click, mount, q } from '../../../test/render';

const saveToDiskNow = vi.fn();
vi.mock('../../../services/localDiskSync', () => ({ saveToDiskNow: () => saveToDiskNow() }));

import { PcSaveIndicator } from './PcSaveIndicator';

afterEach(() => { cleanup(); saveToDiskNow.mockReset(); });

describe('PcSaveIndicator', () => {
  it('says "PC Saved", "Saving to PC…" or "Save error" for the three states', () => {
    for (const [status, label] of [['synced', 'PC Saved'], ['saving', 'Saving to PC…'], ['error', 'Save error']]) {
      cleanup();
      mount(<PcSaveIndicator status={status} filePath="data/x.json" showToast={vi.fn()} />);
      expect(q('button')?.textContent, status).toContain(label);
    }
  });
  it('names the file in its tooltip', () => {
    mount(<PcSaveIndicator status="synced" filePath="data/x.json" showToast={vi.fn()} />);
    expect(q('button')?.getAttribute('title')).toContain('data/x.json');
  });
  it('saves now on a click and confirms with a success toast', async () => {
    saveToDiskNow.mockResolvedValue(true);
    const showToast = vi.fn();
    mount(<PcSaveIndicator status="synced" filePath="f" showToast={showToast} />);
    await click(q('button'));
    expect(showToast).toHaveBeenCalledWith('Workspace saved to local PC disk (data/spaces/*.json)!', 'success');
  });
  it('reports an error toast when the save fails', async () => {
    saveToDiskNow.mockResolvedValue(false);
    const showToast = vi.fn();
    mount(<PcSaveIndicator status="error" filePath="f" showToast={showToast} />);
    await click(q('button'));
    expect(showToast).toHaveBeenCalledWith('Failed to save to PC disk', 'error');
  });
});
