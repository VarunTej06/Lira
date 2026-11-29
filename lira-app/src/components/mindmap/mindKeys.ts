import type { KeyboardEvent } from 'react';
import { moveShape, removeItem, updateLink, type FreeDoc } from '../../utils/mindFree';
import { boardTarget } from '../../utils/mindTarget';
import { neighbourOf } from '../../utils/mindLayout';
import { addChild, addSibling, removeNode, updateNode, type MindNode } from '../../utils/mindmap';
import type { Tool } from './useFreeTools';

export type StyleKey = 'bold' | 'italic' | 'underline';

const ARROWS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' } as const;
const STYLE_KEYS: Record<string, StyleKey> = { b: 'bold', i: 'italic', u: 'underline' };

/** What the keys of the drawing need to know and to call. */
export interface KeyContext {
  nodes: MindNode[];
  free: FreeDoc;
  boxes: Parameters<typeof neighbourOf>[1];
  selected: string | null;
  editing: string | null;
  tool: Tool;
  /** Whether a line or comment is half made, so that Escape has something to stop. */
  busy: boolean;
  readOnly: boolean;
  cancelTool: () => void;
  onChange: (next: MindNode[]) => void;
  onFree: (next: FreeDoc) => void;
  onSelect: (id: string | null) => void;
  onEditing: (id: string | null) => void;
  onUndo: () => void;
  onRedo: () => void;
  onStyle: (key: StyleKey) => void;
  /** Adds an idea made by `make` and opens it for typing. */
  addUnder: (make: (list: MindNode[], id: string) => MindNode[]) => void;
}

/** Keys for a shape, a line or a comment: delete it, write in it, nudge a shape with the arrows (a step of 10, or 1 with Shift). */
function freeKey(e: KeyboardEvent, id: string, c: KeyContext) {
  const arrow = ARROWS[e.key as keyof typeof ARROWS];
  const isShape = c.free.shapes.some(s => s.id === id);
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); c.onFree(removeItem(c.free, id)); c.onSelect(null); }
  else if ((e.key === 'F2' || e.key === 'Enter') && isShape) { e.preventDefault(); c.onEditing(id); }
  else if (arrow && isShape) {
    e.preventDefault();
    const step = e.shiftKey ? 1 : 10;
    c.onFree(moveShape(c.free, id, arrow === 'left' ? -step : arrow === 'right' ? step : 0, arrow === 'up' ? -step : arrow === 'down' ? step : 0));
  }
}

/** Keys for an idea: move between ideas, add one under or beside it, open it, fold it, delete its branch (the central idea stays). */
function ideaKey(e: KeyboardEvent, id: string, c: KeyContext) {
  const arrow = ARROWS[e.key as keyof typeof ARROWS];
  const node = c.nodes.find(n => n.id === id);
  if (arrow) { e.preventDefault(); const next = neighbourOf(c.nodes, c.boxes, id, arrow); if (next) c.onSelect(next); return; }
  if (e.key === 'Tab') { e.preventDefault(); c.addUnder((list, n) => addChild(list, id, n)); }
  else if (e.key === 'Enter') { e.preventDefault(); c.addUnder((list, n) => addSibling(list, id, n)); }
  else if (e.key === 'F2') { e.preventDefault(); c.onEditing(id); }
  else if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    const parent = node?.parentId ?? null;
    if (parent === null) return; // the central idea stays
    c.onChange(removeNode(c.nodes, id)); c.onSelect(parent);
  } else if (e.key === ' ') { e.preventDefault(); c.onChange(updateNode(c.nodes, id, { collapsed: !node?.collapsed })); }
}

/** The keyboard of the drawing: Escape, undo and redo, text styles, then the keys of whatever is selected. */
export function handleMindKey(e: KeyboardEvent, c: KeyContext) {
  const arrow = ARROWS[e.key as keyof typeof ARROWS];
  if (e.key === 'Escape' && (c.tool !== 'select' || c.busy)) { c.cancelTool(); return; }
  if (c.editing || (c.readOnly && !arrow)) return;
  const ctrl = e.ctrlKey || e.metaKey; const lower = e.key.toLowerCase();
  if (ctrl && (lower === 'z' || lower === 'y')) { e.preventDefault(); (lower === 'y' || e.shiftKey ? c.onRedo : c.onUndo)(); return; }
  const id = c.selected;
  if (!id) return;
  if (ctrl && STYLE_KEYS[lower]) { e.preventDefault(); c.onStyle(STYLE_KEYS[lower]); return; }
  if (c.nodes.some(n => n.id === id)) ideaKey(e, id, c); else freeKey(e, id, c);
}

/** One listener for every double click on the drawing: the bend of a line straightens, an idea or a shape opens for typing. */
export function handleBoardDoubleClick(target: EventTarget, c: Pick<KeyContext, 'free' | 'readOnly' | 'onFree' | 'onEditing'>) {
  const hit = boardTarget(target instanceof Element ? target : null);
  if (hit?.kind === 'bend') c.onFree(updateLink(c.free, hit.linkId, { bend: undefined }));
  else if (hit?.kind === 'item' && !c.readOnly) c.onEditing(hit.id);
}
