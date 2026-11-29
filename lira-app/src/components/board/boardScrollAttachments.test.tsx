import 'fake-indexeddb/auto';
import { act, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const svc = vi.hoisted(() => ({ confirm: vi.fn(async () => true), update: vi.fn(async () => {}), remove: vi.fn(async () => {}) }));
vi.mock('../common/dialogStore', () => ({ confirmDialog: svc.confirm }));
vi.mock('../../hooks/useIssues', () => ({ updateIssue: svc.update, deleteIssue: svc.remove }));

import { useBoardScroll } from './useBoardScroll';
import { useAttachments } from './useAttachments';
import { AttachmentsDropZone } from './AttachmentsDropZone';
import { CardActions } from './CardActions';
import { SAMPLE_ATTACHMENTS } from './attachmentsData';
import { appStorage } from '../../utils/appStorage';
import { makeIssue } from '../../test/factories';
import { byText, cleanup, click, mount, q, qa, settle, wait } from '../../test/render';
import { hookResult } from './hookProbe';
import { must } from '../../utils/must';

beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); svc.confirm.mockResolvedValue(true); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

function Board({ onReady }: { onReady: (b: { startDrag: () => void; stopDrag: () => void }) => void }) {
  const { boardRef, boardProps, startDrag, stopDrag } = useBoardScroll();
  useEffect(() => { onReady({ startDrag, stopDrag }); }, [onReady, startDrag, stopDrag]);
  return (
    <div ref={boardRef} data-testid="board" {...boardProps}>
      <div data-testid="background" />
      <button type="button" data-testid="inside-button">x</button>
      <div data-rfd-draggable-id="card" data-testid="card" />
    </div>
  );
}

describe('useBoardScroll', () => {
  const setup = () => {
    const sink = { b: undefined as unknown as { startDrag: () => void; stopDrag: () => void } };
    const onReady = (b: typeof sink.b) => { sink.b = b; };
    mount(<Board onReady={onReady} />);
    const board = must(q('[data-testid=board]'));
    board.getBoundingClientRect = () => ({ top: 100, bottom: 600, left: 50, right: 850, width: 800, height: 500, x: 50, y: 100, toJSON: () => ({}) });
    return { board, sink };
  };
  const mouse = (target: EventTarget, type: string, x: number, y: number) =>
    act(async () => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })); });

  it('pans the board when the background is dragged', async () => {
    const { board } = setup();
    board.scrollLeft = 200; board.scrollTop = 100;
    await mouse(must(q('[data-testid=background]')), 'mousedown', 300, 300);
    await mouse(board, 'mousemove', 250, 280);
    expect(board.scrollLeft).toBe(250);
    expect(board.scrollTop).toBe(120);
    await mouse(board, 'mouseup', 250, 280);
    await mouse(board, 'mousemove', 100, 100);
    expect(board.scrollLeft).toBe(250);
  });

  it('does not pan when the press starts on a card or a button', async () => {
    const { board } = setup();
    board.scrollLeft = 200;
    await mouse(must(q('[data-testid=card]')), 'mousedown', 300, 300);
    await mouse(board, 'mousemove', 250, 300);
    await mouse(must(q('[data-testid=inside-button]')), 'mousedown', 300, 300);
    await mouse(board, 'mousemove', 250, 300);
    expect(board.scrollLeft).toBe(200);
  });

  it('stops panning when the pointer leaves the board', async () => {
    const { board } = setup();
    board.scrollLeft = 200;
    await mouse(must(q('[data-testid=background]')), 'mousedown', 300, 300);
    await act(async () => { board.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: null })); });
    await mouse(board, 'mousemove', 100, 300);
    expect(board.scrollLeft).toBe(200);
  });

  it('Alt plus the wheel scrolls sideways, and a plain wheel does not', async () => {
    const { board } = setup();
    const wheel = (altKey: boolean) => act(async () => { board.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, altKey, deltaY: 40 })); });
    await wheel(false);
    expect(board.scrollLeft).toBe(0);
    await wheel(true);
    expect(board.scrollLeft).toBe(40);
  });

  it('scrolls itself while a card is dragged near the bottom edge, and stops when it is dropped', async () => {
    vi.useFakeTimers();
    const { board, sink } = setup();
    await act(async () => { sink.b.startDrag(); });
    await mouse(window, 'mousemove', 400, 595);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(board.scrollTop).toBeGreaterThan(0);
    await mouse(window, 'mouseup', 400, 595);
    const stopped = board.scrollTop;
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(board.scrollTop).toBe(stopped);
  });

  it('scrolls up and left near the top-left edges, and not at all in the middle', async () => {
    vi.useFakeTimers();
    const { board, sink } = setup();
    board.scrollTop = 500; board.scrollLeft = 500;
    await act(async () => { sink.b.startDrag(); });
    await mouse(window, 'mousemove', 450, 350);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(board.scrollTop).toBe(500);
    expect(board.scrollLeft).toBe(500);
    await mouse(window, 'mousemove', 55, 105);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(board.scrollTop).toBeLessThan(500);
    expect(board.scrollLeft).toBeLessThan(500);
  });

  it('does not scroll when no card is being dragged', async () => {
    vi.useFakeTimers();
    const { board } = setup();
    await mouse(window, 'mousemove', 400, 595);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(board.scrollTop).toBe(0);
  });

  it('a card dropped (stopDrag) no longer scrolls the board, and a pan cannot start while a card is dragged', async () => {
    vi.useFakeTimers();
    const { board, sink } = setup();
    await act(async () => { sink.b.startDrag(); });
    await mouse(must(q('[data-testid=background]')), 'mousedown', 300, 300);
    await mouse(board, 'mousemove', 250, 300);
    expect(board.scrollLeft).toBe(0);
    await act(async () => { sink.b.stopDrag(); });
    await mouse(window, 'mousemove', 400, 595);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(board.scrollTop).toBe(0);
  });
});

describe('useAttachments', () => {
  const KEY = 'lira_attachments_1';
  const file = (name: string, type: string) => new File(['abc'], name, { type });
  const list = (...files: File[]) => files as unknown as FileList;
  const setup = (open = true) => hookResult(() => useAttachments(open, KEY));

  it('shows the sample files the first time, and writes them once', async () => {
    const h = setup();
    expect(h.current.attachments).toEqual(SAMPLE_ATTACHMENTS);
    await act(async () => { await wait(0); });
    expect(JSON.parse(must(appStorage.get(KEY)))).toHaveLength(SAMPLE_ATTACHMENTS.length);
  });

  it('shows nothing while the window is closed', () => {
    expect(setup(false).current.attachments).toEqual([]);
  });

  it('leaves an unreadable saved list alone', async () => {
    appStorage.set(KEY, '{broken');
    setup();
    await act(async () => { await wait(0); });
    expect(appStorage.get(KEY)).toBe('{broken');
  });

  it('adds files first, saves them without the preview, and says how many were added', async () => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    const h = setup();
    await act(async () => { h.current.addFiles(list(file('a.png', 'image/png'), file('b.bin', ''))); });
    expect(h.current.attachments.slice(0, 2).map(a => a.name)).toEqual(['a.png', 'b.bin']);
    expect(h.current.attachments[0].previewUrl).toBe('blob:preview');
    expect(h.current.attachments[1]).toMatchObject({ type: 'application/octet-stream' });
    expect(h.current.uploadNote).toBe('Added 2 files!');
    expect(h.current.savedToast).toBe(true);
    const saved = JSON.parse(must(appStorage.get(KEY)));
    expect(saved[0].previewUrl).toBeUndefined();
    await act(async () => { await vi.advanceTimersByTimeAsync(2600); });
    expect(h.current.uploadNote).toBeNull();
    expect(h.current.savedToast).toBe(false);
  });

  it('says "1 file" for a single file', async () => {
    const h = setup();
    await act(async () => { h.current.addFiles(list(file('a.txt', 'text/plain'))); });
    expect(h.current.uploadNote).toBe('Added 1 file!');
  });

  it('ignores an empty drop', async () => {
    const h = setup();
    await act(async () => { h.current.addFiles(null); h.current.addFiles(list()); });
    expect(h.current.uploadNote).toBeNull();
    expect(h.current.attachments).toEqual(SAMPLE_ATTACHMENTS);
  });

  it('removes one file and releases its preview', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    const revoke = vi.fn();
    URL.revokeObjectURL = revoke;
    const h = setup();
    await act(async () => { h.current.addFiles(list(file('a.png', 'image/png'))); });
    const id = h.current.attachments[0].id;
    await act(async () => { h.current.remove(id); });
    expect(h.current.attachments.some(a => a.id === id)).toBe(false);
    expect(revoke).toHaveBeenCalledWith('blob:preview');
  });

  it('clears everything only after the person confirms', async () => {
    const h = setup();
    svc.confirm.mockResolvedValueOnce(false);
    await act(async () => { await h.current.clearAll(); });
    expect(h.current.attachments).toHaveLength(SAMPLE_ATTACHMENTS.length);
    await act(async () => { await h.current.clearAll(); });
    expect(h.current.attachments).toEqual([]);
  });

  it('saves now and shows the confirmation', async () => {
    const h = setup();
    await act(async () => { h.current.saveNow(); });
    expect(h.current.savedToast).toBe(true);
  });

  it('keeps the list on screen when the browser cannot save it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const h = setup();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    await act(async () => { h.current.remove('att-1'); });
    expect(h.current.attachments.map(a => a.id)).toEqual(['att-2']);
  });
});

describe('AttachmentsDropZone', () => {
  it('passes on dropped files and highlights while a file is over it', async () => {
    const onFiles = vi.fn();
    mount(<AttachmentsDropZone onFiles={onFiles} />);
    const zone = must(q('[data-drop-zone]'));
    await act(async () => { zone.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true })); });
    expect(zone.className).toContain('ring-4');
    await act(async () => { zone.dispatchEvent(new Event('dragleave', { bubbles: true, cancelable: true })); });
    expect(zone.className).not.toContain('ring-4');
    const dropped = [new File(['x'], 'x.txt')];
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: dropped } });
    await act(async () => { zone.dispatchEvent(drop); });
    expect(onFiles).toHaveBeenCalledWith(dropped);
  });

  it('opens the file picker from the box, and passes on the chosen files', async () => {
    const onFiles = vi.fn();
    mount(<AttachmentsDropZone onFiles={onFiles} />);
    const input = must(q<HTMLInputElement>('input[type=file]'));
    const open = vi.spyOn(input, 'click').mockImplementation(() => {});
    await click(q('[data-drop-zone]'));
    expect(open).toHaveBeenCalledTimes(1);
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(onFiles).toHaveBeenCalledTimes(1);
  });
});

describe('CardActions', () => {
  const parent = makeIssue({ id: 90, key: 'EP-1', title: 'Big epic', type: 'epic' });
  const show = (over: { hasParent?: boolean; parents?: typeof parent[] } = {}) => {
    const issue = makeIssue({ id: 5, key: 'TST-5', title: 'Fix it', status: 'todo' });
    const onOpen = vi.fn();
    mount(<CardActions issue={issue} hasParent={over.hasParent ?? false} eligibleParents={over.parents ?? [parent]} onOpen={onOpen} />);
    return { issue, onOpen };
  };
  const menu = () => click(q('[aria-label="Card actions"]'));

  it('opens the ticket from the menu and closes the menu', async () => {
    const { issue, onOpen } = show();
    await menu();
    await click(byText('[role=menu] button', 'Open'));
    expect(onOpen).toHaveBeenCalledWith(issue);
    expect(q('[role=menu]')).toBeNull();
  });

  it('sets a new status', async () => {
    show();
    await menu();
    await click(byText('[role=menu] button', 'Done'));
    expect(svc.update).toHaveBeenCalledWith(5, { status: 'done' });
  });

  it('links to a parent and passes the epic along', async () => {
    show();
    await menu();
    await click(byText('[role=menu] button', /Link to parent/));
    await click(byText('button', /EP-1/));
    expect(svc.update).toHaveBeenCalledWith(5, { parentId: 90, epicId: 90 });
  });

  it('hides Link to parent when the ticket already has one or there is none to choose', async () => {
    show({ hasParent: true });
    await menu();
    expect(byText('[role=menu] button', /Link to parent/)).toBeUndefined();
    cleanup();
    show({ parents: [] });
    await menu();
    expect(byText('[role=menu] button', /Link to parent/)).toBeUndefined();
  });

  it('asks before deleting, and deletes on confirmation', async () => {
    show();
    await menu();
    await click(byText('[role=menu] button', 'Delete'));
    expect(document.body.textContent).toContain('TST-5');
    expect(svc.remove).not.toHaveBeenCalled();
    await click(qa('[role=dialog] button').find(b => /^Delete/.test(b.textContent ?? '')));
    await settle(10);
    expect(svc.remove).toHaveBeenCalledWith(5);
  });

  it('keeps the ticket when the delete is cancelled', async () => {
    show();
    await menu();
    await click(byText('[role=menu] button', 'Delete'));
    await click(byText('[role=dialog] button', /Cancel/));
    expect(svc.remove).not.toHaveBeenCalled();
    expect(q('[role=dialog]')).toBeNull();
  });
});
