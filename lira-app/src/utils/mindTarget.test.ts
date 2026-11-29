import { afterEach, describe, expect, it } from 'vitest';
import { boardTarget, ideaElementId } from './mindTarget';

afterEach(() => { document.body.innerHTML = ''; });

const board = () => {
  document.body.innerHTML = `<svg>
    <g data-node-id="n1"><rect id="nodeBox"></rect><g id="plus"><circle id="plusDot"></circle></g></g>
    <g data-shape-id="s1"><text id="shapeText">Hi</text></g>
    <circle id="bend" data-link-handle="bend" data-link-of="l1"></circle>
    <circle id="end" data-link-handle="to" data-link-of="l1"></circle>
    <rect id="empty"></rect>
  </svg>`;
  return (id: string) => document.getElementById(id);
};

describe('ideaElementId', () => {
  it('gives each idea an element id of its own, apart from the editor\'s field ids', () => {
    expect(ideaElementId('a1')).toBe('mind-idea-a1');
    expect(ideaElementId('note')).not.toBe('idea-note');
  });
});

describe('boardTarget', () => {
  it('finds the idea or shape a part belongs to', () => {
    const el = board();
    expect(boardTarget(el('nodeBox'))).toEqual({ kind: 'item', id: 'n1' });
    expect(boardTarget(el('plusDot'))).toEqual({ kind: 'item', id: 'n1' });
    expect(boardTarget(el('shapeText'))).toEqual({ kind: 'item', id: 's1' });
  });

  it('finds the bend handle of a line, and ignores its end handles', () => {
    const el = board();
    expect(boardTarget(el('bend'))).toEqual({ kind: 'bend', linkId: 'l1' });
    expect(boardTarget(el('end'))).toBeNull();
  });

  it('is nothing for empty space or no element', () => {
    const el = board();
    expect(boardTarget(el('empty'))).toBeNull();
    expect(boardTarget(null)).toBeNull();
  });
});
