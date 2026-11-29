import { useMemo, useState, type PointerEvent, type RefObject } from 'react';
import { moveIdea, moveNode, resizeIdea, subtreeIds, type MindNode } from '../../utils/mindmap';

/** An idea being dragged: where the pointer is, how far the idea has moved, and (with Shift) the idea it would be dropped under. */
export interface IdeaDrag { id: string; x: number; y: number; dx: number; dy: number; over: string | null; shift: boolean }

interface Args {
  nodes: MindNode[];
  onChange: (next: MindNode[]) => void;
  /** The zoom of the drawing, so a drag of so many pixels moves an idea by so many units. */
  scale: number;
  /** The element the drawing sits in, to place the label that follows the pointer. */
  wrap: RefObject<HTMLDivElement | null>;
}

/** The idea under the pointer (other than the ones in `blocked`), found by the id each idea carries in the page. */
function ideaUnder(clientX: number, clientY: number, blocked: ReadonlySet<string>): string | null {
  for (const el of document.elementsFromPoint(clientX, clientY)) {
    const id = (el.closest('[data-node-id]') as HTMLElement | null)?.dataset.nodeId;
    if (id && !blocked.has(id)) return id;
  }
  return null;
}

/**
 * Moving an idea (with its branch) and changing its width. While the pointer is down the idea shows where it will land;
 * it is saved when the pointer is let go. `liveNodes` are the ideas as they look right now.
 */
export function useIdeaDrag({ nodes, onChange, scale, wrap }: Args) {
  const [dragIdea, setDragIdea] = useState<IdeaDrag | null>(null);
  const [sizing, setSizing] = useState<{ id: string; w: number } | null>(null);
  const liveNodes = useMemo(() => {
    const moved = dragIdea ? moveIdea(nodes, dragIdea.id, dragIdea.dx, dragIdea.dy) : nodes;
    return sizing ? resizeIdea(moved, sizing.id, sizing.w) : moved;
  }, [nodes, dragIdea, sizing]);

  /** Moves an idea, and with it its branch, wherever the pointer takes it. With Shift held when it is let go over another idea, the branch goes under that idea instead. */
  function beginDrag(e: PointerEvent, id: string) {
    const origin = { x: e.clientX, y: e.clientY };
    const blocked = new Set(subtreeIds(nodes, id));
    const isRoot = nodes.find(n => n.id === id)?.parentId === null;
    let moved = false; let last: IdeaDrag | null = null;
    const move = (m: globalThis.PointerEvent) => {
      if (!moved && Math.hypot(m.clientX - origin.x, m.clientY - origin.y) < 5) return;
      moved = true;
      const r = wrap.current?.getBoundingClientRect();
      last = { id, x: m.clientX - (r?.left ?? 0), y: m.clientY - (r?.top ?? 0), dx: (m.clientX - origin.x) / scale, dy: (m.clientY - origin.y) / scale, over: m.shiftKey ? ideaUnder(m.clientX, m.clientY, blocked) : null, shift: m.shiftKey };
      setDragIdea(last);
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      setDragIdea(null);
      if (!moved || !last) return;
      if (last.over && !isRoot) onChange(moveNode(nodes, id, last.over));
      else onChange(moveIdea(nodes, id, last.dx, last.dy));
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  }

  /** Changes the width of an idea from the handle at its corner; a box on the left grows the other way. */
  function beginResize(e: PointerEvent, id: string, box: { w: number; side?: string } | undefined) {
    const start = { x: e.clientX, w: box?.w ?? 100 };
    let width = start.w; let moved = false;
    const move = (m: globalThis.PointerEvent) => { moved = true; width = start.w + (m.clientX - start.x) / scale * (box?.side === 'left' ? -1 : 1); setSizing({ id, w: width }); };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      setSizing(null);
      if (moved) onChange(resizeIdea(nodes, id, width));
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  }

  return { liveNodes, dragIdea, beginDrag, beginResize };
}
