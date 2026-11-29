import { useRef, type RefObject } from 'react';
import { updateShape, type FreeDoc } from '../../utils/mindFree';
import { updateNode, type MindNode } from '../../utils/mindmap';

interface Args {
  nodes: MindNode[];
  free: FreeDoc;
  onChange: (next: MindNode[]) => void;
  onFree: (next: FreeDoc) => void;
  onEditing: (id: string | null) => void;
  /** The drawing, which takes the keyboard back when the typing box closes. */
  board: RefObject<HTMLElement | null>;
}

/**
 * Ends the typing in an idea or a shape and keeps the text. Enter or Escape ends it first; the box then loses focus and asks again,
 * which must not end it twice, so the first ending is remembered. An empty idea keeps its old text; an empty shape keeps a space.
 */
export function useFinishEdit({ nodes, free, onChange, onFree, onEditing, board }: Args) {
  const settled = useRef(false);
  return (id: string, text: string | null, byKey = false) => {
    if (!byKey && settled.current) { settled.current = false; return; }
    settled.current = byKey;
    onEditing(null);
    const idea = nodes.find(n => n.id === id);
    const clean = text?.trim();
    if (clean && idea && clean !== idea.text) onChange(updateNode(nodes, id, { text: clean.slice(0, 200) }));
    else if (text !== null && !idea) onFree(updateShape(free, id, { text: text.trim() ? text : ' ' }));
    board.current?.focus();
  };
}
