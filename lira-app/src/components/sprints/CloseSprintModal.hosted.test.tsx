import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, q, settle, typeInto } from '../../test/render';
import { must } from '../../utils/must';
import { makeIssue } from '../../test/factories';

const hosted = vi.hoisted(() => ({
  patch: vi.fn(async () => true), close: vi.fn<() => Promise<number | null>>(async () => 0),
}));
vi.mock('../../utils/edition', () => ({ isHosted: () => true }));
vi.mock('../../utils/celebrate', () => ({ celebrate: vi.fn() }));
vi.mock('../../services/hostedSprints', () => ({
  SPRINTS_EVENT: 'lira-sprints-changed', hostedMeta: () => ({}), hostedPlanned: () => [], hostedDeleted: () => [], hostedDefs: () => ({}),
  refreshHostedSprints: vi.fn(), patchSprint: hosted.patch, deleteHostedSprint: vi.fn(), closeHostedSprint: hosted.close,
}));

import { CloseSprintModal } from './CloseSprintModal';

beforeEach(() => { hosted.patch.mockClear(); hosted.close.mockClear(); });
afterEach(() => { cleanup(); });

const show = async () => {
  const cb = { onClose: vi.fn(), onSaved: vi.fn() };
  mount(<CloseSprintModal isOpen sprint="2026-11" scope="all" list={[makeIssue({ id: 1, status: 'done' })]} keys={['2026-11', '2026-12']} {...cb} />);
  await settle();
  return cb;
};

describe('closing a sprint in the hosted edition', () => {
  it('sends the retrospective in the close request and makes no separate save, which a Member with Manage may not do', async () => {
    const cb = await show();
    await typeInto(must(q<HTMLTextAreaElement>('#retro-well')), 'Pairing');
    await click(byText('button', 'Close sprint'));
    await settle();
    expect(hosted.close).toHaveBeenCalledWith('all', '2026-11', '2026-12', expect.objectContaining({ wentWell: ['Pairing'], didnt: [], actions: [] }));
    expect(hosted.patch).not.toHaveBeenCalled();
    expect(cb.onSaved).toHaveBeenCalledWith(expect.stringContaining('retrospective saved'));
  });

  it('sends no retrospective when none was written (edge case)', async () => {
    await show();
    await click(byText('button', 'Close sprint'));
    await settle();
    expect(hosted.close).toHaveBeenCalledWith('all', '2026-11', '2026-12', undefined);
    expect(hosted.patch).not.toHaveBeenCalled();
  });
});
