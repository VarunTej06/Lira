import type { PointerEvent } from 'react';
import type { FreeDoc, Item } from '../../utils/mindFree';
import { colorOf, connector, strokeOf, type layoutMap } from '../../utils/mindLayout';
import type { MindNode } from '../../utils/mindmap';
import { CommentPins } from './MindComments';
import { MindNodeView } from './MindNodeView';
import { MindShapeLayer } from './MindShapeLayer';
import type { useFreeTools } from './useFreeTools';

interface SceneProps {
  /** The ideas that are not folded away, and all of them (the colour of a branch comes from its ancestors). */
  shown: MindNode[];
  nodes: MindNode[];
  boxes: ReturnType<typeof layoutMap>;
  items: ReadonlyMap<string, Item>;
  free: FreeDoc;
  tools: ReturnType<typeof useFreeTools>;
  selected: string | null;
  editing: string | null;
  readOnly: boolean;
  found: ReadonlySet<string>;
  /** The idea another idea is being dragged over. */
  dropOver: string | null | undefined;
  folded: (id: string) => number;
  onSelect: (id: string | null) => void;
  onShapeDown: (e: PointerEvent, id: string) => void;
  onIdeaDown: (e: PointerEvent, id: string) => void;
  onIdeaResize: (e: PointerEvent, id: string) => void;
  onFinishEdit: (id: string, text: string | null, byKey?: boolean) => void;
  onToggleFold: (id: string) => void;
  onAddChild: (id: string) => void;
}

/** What is drawn inside the zoomed layer: the branch lines, the shapes and lines, the ideas and the comment pins, in that order. */
export function MindScene({ shown, nodes, boxes, items, free, tools, selected, editing, readOnly, found, dropOver, folded, onSelect, onShapeDown, onIdeaDown, onIdeaResize, onFinishEdit, onToggleFold, onAddChild }: SceneProps) {
  return (
    <>
      {shown.map(n => {
        const b = boxes.get(n.id); const p = n.parentId === null ? undefined : boxes.get(n.parentId);
        return b && p ? <path key={`l-${n.id}`} d={connector(p, b)} fill="none" strokeLinecap="round" strokeWidth={strokeOf(b.depth)} stroke={colorOf(nodes, n.id)} className={colorOf(nodes, n.id) ? undefined : 'stroke-lira-border'} /> : null;
      })}
      <MindShapeLayer shapes={tools.live} links={tools.liveLinks} items={items} selected={selected} editing={editing} linkFrom={tools.linkFrom} onShapeDown={onShapeDown}
        onLinkDown={(e, id) => { e.stopPropagation(); onSelect(id); }} onResizeDown={tools.startResize} onLinkHandle={tools.startLinkHandle}
        onFinishEdit={onFinishEdit} />
      {shown.map(n => {
        const b = boxes.get(n.id);
        return b && <MindNodeView key={n.id} node={n} box={b} color={colorOf(nodes, n.id)} selected={selected === n.id} over={dropOver === n.id || tools.linkFrom === n.id} found={found.has(n.id)} editing={editing === n.id} kids={folded(n.id)} readOnly={readOnly}
          onPointerDown={onIdeaDown} onFinishEdit={onFinishEdit} onToggleFold={onToggleFold} onAdd={onAddChild} onResizeDown={onIdeaResize} />;
      })}
      <CommentPins comments={free.comments} items={items} selected={selected} onPin={(e, id) => { e.stopPropagation(); onSelect(id); }} />
    </>
  );
}
