import type { MindComment, Link, Shape, TextStyle } from './mindFree';
import { must } from './must';

/** One idea in a storyboard. The first node (no parent) is the central idea. */
export interface MindNode extends TextStyle {
  id: string; parentId: string | null; text: string; collapsed?: boolean; color?: string; note?: string; ticketKey?: string;
  /** Where the person put it: how far it was moved from its automatic place, and a width of their own. Everything under it moves along. */
  dx?: number; dy?: number; w?: number;
}
export interface MindMap { id: string; name: string; nodes: MindNode[]; createdAt: string; updatedAt: string; createdBy?: string; starred?: boolean; shapes?: Shape[]; links?: Link[]; comments?: MindComment[] }

export const MAX_NODES = 2000;
export const MIN_IDEA_W = 64;
export const MAX_IDEA_W = 480;

/** Moves an idea, and with it everything under it, by hand from where it was. */
export const moveIdea = (nodes: readonly MindNode[], id: string, dx: number, dy: number): MindNode[] =>
  nodes.map(n => (n.id === id ? { ...n, dx: Math.round((n.dx ?? 0) + dx), dy: Math.round((n.dy ?? 0) + dy) } : n));

/** A width of the person's own for an idea, kept between a readable and a sensible size. */
export const resizeIdea = (nodes: readonly MindNode[], id: string, w: number): MindNode[] =>
  nodes.map(n => (n.id === id ? { ...n, w: Math.round(Math.min(MAX_IDEA_W, Math.max(MIN_IDEA_W, w))) } : n));

/** Puts every idea back in its automatic place and its automatic width. */
export const tidy = (nodes: readonly MindNode[]): MindNode[] => nodes.map(({ dx: _dx, dy: _dy, w: _w, ...rest }) => rest);

/** True when any idea was moved or resized by hand, so there is something to tidy. */
export const isArranged = (nodes: readonly MindNode[]): boolean => nodes.some(n => n.dx || n.dy || n.w !== undefined);

export const rootOf = (nodes: readonly MindNode[]): MindNode | undefined => nodes.find(n => n.parentId === null);
export const childrenOf = (nodes: readonly MindNode[], id: string): MindNode[] => nodes.filter(n => n.parentId === id);

/** The node and everything under it. */
export function subtreeIds(nodes: readonly MindNode[], id: string): Set<string> {
  const out = new Set<string>([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const n of nodes) if (n.parentId !== null && out.has(n.parentId) && !out.has(n.id)) { out.add(n.id); grew = true; }
  }
  return out;
}

export function newMap(id: string, name: string, now: string, rootId: string, createdBy?: string): MindMap {
  return { id, name, nodes: [{ id: rootId, parentId: null, text: name }], createdAt: now, updatedAt: now, ...(createdBy ? { createdBy } : {}) };
}

/** A new idea under `parentId` (which is opened if it was folded). The map stops growing at MAX_NODES. */
export function addChild(nodes: readonly MindNode[], parentId: string, id: string, text = 'New idea'): MindNode[] {
  if (nodes.length >= MAX_NODES || !nodes.some(n => n.id === parentId)) return [...nodes];
  return [...nodes.map(n => (n.id === parentId && n.collapsed ? { ...n, collapsed: false } : n)), { id, parentId, text }];
}

/** A new idea next to `id`, straight after it among its brothers and sisters. The central idea has no sibling. */
export function addSibling(nodes: readonly MindNode[], id: string, newId: string, text = 'New idea'): MindNode[] {
  const at = nodes.find(n => n.id === id);
  if (!at || at.parentId === null || nodes.length >= MAX_NODES) return [...nodes];
  const out = [...nodes];
  out.splice(out.indexOf(at) + 1, 0, { id: newId, parentId: at.parentId, text });
  return out;
}

/** Removes the idea and everything under it. The central idea cannot be removed. */
export function removeNode(nodes: readonly MindNode[], id: string): MindNode[] {
  const at = nodes.find(n => n.id === id);
  if (!at || at.parentId === null) return [...nodes];
  const gone = subtreeIds(nodes, id);
  return nodes.filter(n => !gone.has(n.id));
}

export const updateNode = (nodes: readonly MindNode[], id: string, patch: Partial<Omit<MindNode, 'id' | 'parentId'>>): MindNode[] =>
  nodes.map(n => (n.id === id ? { ...n, ...patch } : n));

/** Moves an idea, with its branch, under another. Refused (nothing changes) for the central idea, the same parent, or a place inside its own branch. */
export function moveNode(nodes: readonly MindNode[], id: string, parentId: string): MindNode[] {
  const at = nodes.find(n => n.id === id);
  if (!at || at.parentId === null || at.parentId === parentId || subtreeIds(nodes, id).has(parentId) || !nodes.some(n => n.id === parentId)) return [...nodes];
  return [...nodes.filter(n => n.id !== id), { ...at, parentId }].map(n => (n.id === parentId && n.collapsed ? { ...n, collapsed: false } : n));
}

/** Every idea that is not hidden under a folded one. */
export function visibleNodes(nodes: readonly MindNode[]): MindNode[] {
  const hidden = new Set<string>();
  for (const n of nodes) if (n.collapsed) for (const id of subtreeIds(nodes, n.id)) if (id !== n.id) hidden.add(id);
  return nodes.filter(n => !hidden.has(n.id));
}

export const setAllCollapsed = (nodes: readonly MindNode[], collapsed: boolean): MindNode[] =>
  nodes.map(n => (n.parentId !== null && childrenOf(nodes, n.id).length > 0 ? { ...n, collapsed } : n));

let canvas: CanvasRenderingContext2D | null | undefined;
/** How wide a text is when drawn, as the browser measures it; without a browser to measure with, a width worked out from the letters. */
function textWidth(text: string): number {
  if (canvas === undefined) {
    const real = typeof document !== 'undefined' && typeof navigator !== 'undefined' && !/jsdom/i.test(navigator.userAgent);
    canvas = real ? document.createElement('canvas').getContext('2d') : null;
  }
  if (!canvas) return text.length * 7.4;
  canvas.font = '600 14px system-ui, sans-serif'; // the heavier weight, so a bold idea fits too
  return canvas.measureText(text).width;
}

const PAD = 16;
export const MIN_BOX_W = 40;
export const MAX_BOX_W = 260;
/** The width of the box of an idea: the width of its text and a little room either side, so a short word has a short box and its line does not stop short of it. */
export const widthOf = (text: string): number => Math.min(MAX_BOX_W, Math.max(MIN_BOX_W, Math.ceil(textWidth(text)) + PAD));

/** The text cut, with dots, so that it fits a box of the given width. */
export function fitText(text: string, width: number): string {
  const full = textWidth(text);
  if (full + PAD <= width) return text;
  const room = Math.max(0, width - PAD - 14); // the dots take some room
  return `${text.slice(0, Math.max(1, Math.floor(text.length * (room / (full || 1)))))}...`;
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The map as an indented Markdown list, with notes and the linked ticket after each idea. */
export function toOutline(nodes: readonly MindNode[]): string {
  const root = rootOf(nodes);
  if (!root) return '';
  const lines: string[] = [];
  const walk = (n: MindNode, depth: number) => {
    lines.push(`${'  '.repeat(depth)}- ${clean(n.text)}${n.ticketKey ? ` [${n.ticketKey}]` : ''}`);
    if (n.note) for (const line of n.note.split('\n')) lines.push(`${'  '.repeat(depth + 1)}> ${line}`);
    for (const c of childrenOf(nodes, n.id)) walk(c, depth + 1);
  };
  walk(root, 0);
  return lines.join('\n');
}

/**
 * Builds ideas from an indented list (dashes, stars, numbers or plain lines; two spaces or a tab per level). The first line becomes the
 * central idea. A line indented deeper than the one before it goes under it; one that jumps more than a level is treated as one level.
 */
export function fromOutline(text: string, nextId: () => string): MindNode[] {
  const nodes: MindNode[] = [];
  const stack: { level: number; id: string }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const content = clean(raw.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, ''));
    if (!content) continue;
    const level = nodes.length === 0 ? 0 : Math.max(1, Math.floor(must(raw.match(/^[\t ]*/))[0].replace(/\t/g, '  ').length / 2));
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    const id = nextId();
    nodes.push({ id, parentId: stack.length ? stack[stack.length - 1].id : null, text: content.slice(0, 200) });
    stack.push({ level, id });
    if (nodes.length >= MAX_NODES) break;
  }
  return nodes;
}

/** The ideas whose text, note or ticket contains the words (all of them, any case). */
export function searchNodes(nodes: readonly MindNode[], query: string): Set<string> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return new Set();
  return new Set(nodes.filter(n => { const hay = `${n.text} ${n.note ?? ''} ${n.ticketKey ?? ''}`.toLowerCase(); return words.every(w => hay.includes(w)); }).map(n => n.id));
}
