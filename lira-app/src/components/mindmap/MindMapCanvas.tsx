import { useRef, type PointerEvent } from 'react';
import { useElementSize } from '../../hooks/useElementSize';
import { currentTime } from '../../utils/clock';
import { editComment, freeBounds, mergeBounds, removeItem, toggleResolved, type FreeDoc } from '../../utils/mindFree';
import { boundsOf, layoutMap } from '../../utils/mindLayout';
import { ideaElementId } from '../../utils/mindTarget';
import { addChild, childrenOf, searchNodes, subtreeIds, updateNode, visibleNodes, type MindNode } from '../../utils/mindmap';
import { CommentOverlay } from './MindComments';
import { MindControls } from './MindControls';
import { MindScene } from './MindScene';
import { useFinishEdit } from './useFinishEdit';
import { itemsOf } from '../../utils/mindItems';
import { handleBoardDoubleClick, handleMindKey, type KeyContext, type StyleKey } from './mindKeys';
import { useIdeaDrag } from './useIdeaDrag';
import { useMindWheel } from './useMindWheel';
import { useFreeTools, type Tool } from './useFreeTools';
import { LEFT_INSET, useMindView } from './useMindView';

export type { StyleKey } from './mindKeys';

interface Props {
  nodes: MindNode[];
  onChange: (next: MindNode[]) => void;
  free: FreeDoc;
  onFree: (next: FreeDoc) => void;
  tool: Tool;
  onTool: (tool: Tool) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** The idea or shape whose text is being typed, if any, kept by the page so that its tools can start an edit too. */
  editing: string | null;
  onEditing: (id: string | null) => void;
  /** Bold, italic or underline for what is selected, from the keys. */
  onStyle: (key: StyleKey) => void;
  author: string;
  query: string;
  readOnly?: boolean;
}

const uid = (): string => crypto.randomUUID();
const HINTS: Partial<Record<Tool, string>> = {
  box: 'Click on the board to put a box there. Esc stops.', ellipse: 'Click on the board to put an ellipse there. Esc stops.', note: 'Click on the board to put a sticky note there. Esc stops.',
  text: 'Click on the board to write text there. Esc stops.', comment: 'Click an idea, a shape or a spot to leave a comment. Esc stops.',
};

/**
 * The drawing of a storyboard: the central idea in the middle with branches either side, each branch in its own colour, and over it a free-form
 * layer of boxes, ellipses, sticky notes, text, lines, arrows and comments. Panned by dragging the background, zoomed with the wheel or a
 * pinch (only the drawing zooms, never the page), an idea dragged onto another to move its branch there.
 */
export function MindMapCanvas({ nodes, onChange, free, onFree, tool, onTool, onUndo, onRedo, canUndo, canRedo, selected, onSelect, editing, onEditing, onStyle, author, query, readOnly = false }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  /** The drawing: it takes the keyboard focus, as a tree whose items are the ideas. */
  const board = useRef<HTMLDivElement>(null);
  const size = useElementSize(wrap);
  const { view, startPan, zoomBy, fitTo } = useMindView();
  const originX = size.w / 2 + LEFT_INSET / 2;
  const originY = size.h / 2;
  const { liveNodes, dragIdea, beginDrag, beginResize } = useIdeaDrag({ nodes, onChange, scale: view.k, wrap });
  const boxes = layoutMap(liveNodes);
  const shown = visibleNodes(liveNodes);
  const found = searchNodes(nodes, query);
  const byId = new Map(nodes.map(n => [n.id, n]));
  const toPoint = (cx: number, cy: number) => { const r = wrap.current?.getBoundingClientRect(); return { x: (cx - (r?.left ?? 0) - originX - view.x) / view.k, y: (cy - (r?.top ?? 0) - originY - view.y) / view.k }; };
  const toScreen = (p: { x: number; y: number }) => ({ x: originX + view.x + p.x * view.k, y: originY + view.y + p.y * view.k });
  const tools = useFreeTools({ free, onFree, tool, onTool, onSelect, onEditing, scale: view.k, toPoint, items: itemsOf(boxes, free.shapes), author, readOnly });
  const items = itemsOf(boxes, tools.live);

  useMindWheel({ wrap, zoomBy, originX, originY });
  /** Adds an idea and opens it for typing; from a press of the pointer the box opens a moment later, because the browser moves focus during the press itself. */
  function addUnder(make: (list: MindNode[], id: string) => MindNode[], fromPointer = false) {
    const id = uid(); const next = make(nodes, id);
    if (next.length === nodes.length) return;
    onChange(next); onSelect(id);
    if (fromPointer) window.setTimeout(() => onEditing(id), 0); else onEditing(id);
  }
  const keyContext: KeyContext = {
    nodes, free, boxes, selected, editing, tool, busy: !!(tools.linkFrom || tools.composer), readOnly, cancelTool: tools.cancel,
    onChange, onFree, onSelect, onEditing, onUndo, onRedo, onStyle, addUnder,
  };
  function startDrag(e: PointerEvent, id: string) {
    e.stopPropagation();
    if (tools.onItem(id, e.clientX, e.clientY)) return;
    onSelect(id);
    if (readOnly || editing) return;
    beginDrag(e, id);
  }
  function startIdeaResize(e: PointerEvent, id: string) {
    e.stopPropagation();
    if (!readOnly) beginResize(e, id, boxes.get(id));
  }

  const finishEdit = useFinishEdit({ nodes, free, onChange, onFree, onEditing, board });
  const folded = (id: string) => (byId.get(id)?.collapsed ? subtreeIds(nodes, id).size - 1 : childrenOf(nodes, id).length);
  const shapeDown = (e: PointerEvent, id: string) => { e.stopPropagation(); if (tools.onItem(id, e.clientX, e.clientY)) return; onSelect(id); tools.startMove(e, id); };
  const toggleFold = (id: string) => onChange(updateNode(nodes, id, { collapsed: !byId.get(id)?.collapsed }));
  const addChildOf = (id: string) => { onSelect(id); addUnder((list, n) => addChild(list, id, n), true); };
  const bounds = mergeBounds(boundsOf(boxes), freeBounds(free.shapes));
  const doubleClick = (e: { target: EventTarget }) => handleBoardDoubleClick(e.target, { free, readOnly, onFree, onEditing });
  const activeIdea = selected && shown.some(n => n.id === selected) ? ideaElementId(selected) : undefined;
  const hint = tools.drawing ? 'Now click the item or the spot where the line should end. Esc stops.' : tool === 'line' || tool === 'arrow' ? 'Click the item or the spot where the line should start. Esc stops.' : HINTS[tool];

  return (
    <div ref={wrap} onKeyDown={e => handleMindKey(e, keyContext)} aria-label="Storyboard" role="application" className={`relative flex-1 min-h-0 bg-lira-bg overflow-hidden has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-lira-blue ${tool === 'select' ? '' : 'cursor-crosshair'}`}>
      <div ref={board} tabIndex={0} role="tree" aria-label="Ideas" aria-activedescendant={activeIdea} onDoubleClick={doubleClick} className="w-full h-full outline-none">
      <svg role="none" className="w-full h-full touch-none select-none" onPointerDown={e => { if (e.target === e.currentTarget && tools.onBackground(e.clientX, e.clientY)) return; if (startPan(e)) onSelect(null); }}>
        <title>Storyboard drawing</title>
        <g transform={`translate(${originX + view.x} ${originY + view.y}) scale(${view.k})`}>
          <MindScene
            shown={shown} nodes={nodes} boxes={boxes} items={items} free={free} tools={tools} selected={selected} editing={editing} readOnly={readOnly} found={found}
            dropOver={dragIdea?.over} folded={folded} onSelect={onSelect} onShapeDown={shapeDown} onIdeaDown={startDrag} onIdeaResize={startIdeaResize}
            onFinishEdit={finishEdit} onToggleFold={toggleFold} onAddChild={addChildOf}
          />
        </g>
      </svg>
      </div>
      {hint && <p role="status" className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 text-xs rounded-full px-3 py-1.5 bg-white border border-lira-border text-lira-text">{hint}</p>}
      <CommentOverlay comments={free.comments} selected={selected} composer={tools.composer} items={items} toScreen={toScreen} onSubmit={tools.submitComment} onCancel={tools.cancel}
        onEdit={(id, text) => onFree(editComment(free, id, text, currentTime().toISOString()))} onResolve={id => onFree(toggleResolved(free, id))} onDelete={id => { onFree(removeItem(free, id)); onSelect(null); }} onClose={() => onSelect(null)} />
      <MindControls zoom={view.k} canUndo={canUndo} canRedo={canRedo} onUndo={onUndo} onRedo={onRedo} onZoom={f => zoomBy(f)} onFit={() => fitTo(bounds, size)} />
      {dragIdea?.shift && <span className="pointer-events-none absolute text-xs rounded-lg px-2 py-1 bg-white border border-lira-border text-lira-text" style={{ left: dragIdea.x + 12, top: dragIdea.y + 12 }}>{dragIdea.over ? `Put under ${byId.get(dragIdea.over)?.text}` : 'Drop onto an idea to put this branch under it'}</span>}
    </div>
  );
}
