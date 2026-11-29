import { afterEach, describe, expect, it, vi } from 'vitest';
import { MIND_COLORS } from '../theme/palette';
import { addChild, newMap, updateNode } from './mindmap';
import { download, fileNameOf, svgToPng, toSvg } from './mindmapExport';
import { newShape, type FreeDoc, type Link, type Shape } from './mindFree';

const colors = { ink: '#111111', paper: '#ffffff', line: '#cccccc', accent: '#0052cc' };
const nodes = () => addChild(addChild(newMap('m', 'Plan', 'now', 'r').nodes, 'r', 'a', 'A'), 'r', 'b', 'B');

describe('the picture of a map', () => {
  it('draws a label for each idea, a card for the central one, and a line from each to its parent, in a picture that holds them all', () => {
    const { svg, width, height } = toSvg(nodes(), colors);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect((svg.match(/<rect /g) ?? []).length).toBe(1 + 1); // the background and the central idea; the others are plain text on their branch
    expect((svg.match(/<path /g) ?? []).length).toBe(2);
    expect((svg.match(/<text /g) ?? []).length).toBe(3);
    expect(width).toBeGreaterThan(200); expect(height).toBeGreaterThan(80);
  });

  it('cannot carry markup from an idea into the file', () => {
    const { svg } = toSvg(updateNode(nodes(), 'a', { text: '<script>alert(1)</script> "x" & \'y\'' }), colors);
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;');
    expect(svg).toContain('&amp;');
    expect(svg).not.toMatch(`${/<text[^>]*>[^<]*<\//.source.replace('/', '')}x`); // no stray tag inside a label
  });

  it('draws a branch in the colour of the idea, or of its branch, and leaves out what is folded away', () => {
    expect(toSvg(updateNode(nodes(), 'a', { color: '#ff0000' }), colors).svg).toContain('stroke="#ff0000"');
    expect(toSvg(nodes(), colors).svg).toContain(`stroke="${MIND_COLORS[0]}"`);
    const folded = updateNode(addChild(nodes(), 'a', 'a1', 'Hidden child'), 'a', { collapsed: true });
    expect(toSvg(folded, colors).svg).not.toContain('Hidden child');
  });

  it('draws an empty map as an empty picture without failing', () => {
    expect(toSvg([], colors).svg).toContain('<svg');
  });
});

describe('file names', () => {
  it('makes a plain name from the map name, and a fallback when nothing is left', () => {
    expect(fileNameOf('Q4 Plan: Roadmap & more!', 'png')).toBe('q4-plan-roadmap-more.png');
    expect(fileNameOf('   ', 'json')).toBe('mind-map.json');
    expect(fileNameOf('../../etc/passwd', 'md')).toBe('etc-passwd.md');
    expect(fileNameOf('x'.repeat(200), 'svg')).toHaveLength(64);
  });
});

describe('the picture of shapes and lines the person drew', () => {
  const shape = (over: Partial<Shape>): Shape => ({ ...newShape('box', 's1', 400, 300), text: 'Hello world', ...over });
  const free = (shapes: Shape[], links: Link[] = []): FreeDoc => ({ shapes, links, comments: [] });

  it('draws a box, an ellipse, a note and loose text, each with its own words and no outline for loose text', () => {
    const doc = free([
      shape({ id: 'b', kind: 'box', text: 'Boxed' }),
      shape({ id: 'e', kind: 'ellipse', text: 'Ovalled', color: '#00aa00' }),
      shape({ id: 'n', kind: 'note', text: 'Noted' }),
      shape({ id: 't', kind: 'text', text: 'Loose', bold: true, italic: true, underline: true }),
    ]);
    const { svg } = toSvg(nodes(), colors, doc);
    expect(svg).toContain('<ellipse');
    expect(svg).toContain('fill="#00aa00"');
    expect(svg).toContain('Boxed'); expect(svg).toContain('Ovalled'); expect(svg).toContain('Noted'); expect(svg).toContain('Loose');
    expect(svg).toContain('font-weight="700" font-style="italic" text-decoration="underline"');
  });

  it('draws a line between two shapes with an arrow head and a dash when asked, and skips a line whose end is missing', () => {
    const a = shape({ id: 'a', x: 0, y: 0 }); const b = shape({ id: 'b', x: 500, y: 400 });
    const links: Link[] = [
      { id: 'l1', from: 'a', to: 'b', arrow: true, dashed: true, color: '#ff00ff' },
      { id: 'l2', from: 'a', to: 'gone', arrow: false },
    ];
    const { svg } = toSvg(nodes(), colors, free([a, b], links));
    expect(svg).toContain('stroke-dasharray="6 4"');
    expect(svg).toContain('<polygon');
    expect(svg).toContain('stroke="#ff00ff"');
    expect((svg.match(/<path /g) ?? []).length).toBe(3); // two branches and the one line that has both ends
    expect(svg).not.toContain('gone');
  });

  it('grows the picture to hold a shape that lies far from the tree, and cannot carry markup from shape text', () => {
    const plain = toSvg(nodes(), colors);
    const far = toSvg(nodes(), colors, free([shape({ x: 3000, y: 2000, text: '<img onerror=x>' })]));
    expect(far.width).toBeGreaterThan(plain.width);
    expect(far.height).toBeGreaterThan(plain.height);
    expect(far.svg).not.toContain('<img');
  });

  it('shortens a long idea with dots so it stays inside its box', () => {
    const long = updateNode(nodes(), 'a', { text: 'word '.repeat(60) });
    expect(toSvg(long, colors).svg).toContain('...');
  });
});

describe('saving the picture', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('download hands the text to the browser as a named file and frees the link', () => {
    const create = vi.fn(() => 'blob:x'); const revoke = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: revoke });
    const clicked: string[] = [];
    const spy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clicked.push(this.download); });
    download('map.svg', 'image/svg+xml', '<svg/>');
    expect(clicked).toEqual(['map.svg']);
    expect(revoke).toHaveBeenCalledWith('blob:x');
    expect(document.querySelector('a[download]')).toBeNull();
    spy.mockRestore();
  });

  it('svgToPng gives nothing when the browser cannot draw the picture', async () => {
    class BrokenImage { onload: (() => void) | null = null; onerror: (() => void) | null = null; set src(_v: string) { queueMicrotask(() => this.onerror?.()); } }
    vi.stubGlobal('Image', BrokenImage);
    expect(await svgToPng('<svg/>', 10, 10)).toBeNull();
  });

  it('svgToPng gives nothing when there is no canvas to draw on, and a file when there is', async () => {
    class GoodImage { onload: (() => void) | null = null; onerror: (() => void) | null = null; set src(_v: string) { queueMicrotask(() => this.onload?.()); } }
    vi.stubGlobal('Image', GoodImage);
    const get = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    get.mockReturnValueOnce(null);
    expect(await svgToPng('<svg/>', 10, 10)).toBeNull();
    const drawn: number[] = [];
    get.mockReturnValueOnce({ scale: (x: number) => drawn.push(x), drawImage: () => drawn.push(0) } as unknown as CanvasRenderingContext2D);
    const png = new Blob(['x'], { type: 'image/png' });
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementationOnce(cb => cb(png));
    expect(await svgToPng('<svg/>', 10, 10)).toBe(png);
    expect(drawn).toEqual([2, 0]);
    vi.restoreAllMocks();
  });
});
