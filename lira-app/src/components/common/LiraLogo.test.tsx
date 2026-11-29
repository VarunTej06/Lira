import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, mount, q, qa } from '../../test/render';
import { LiraLogo } from './LiraLogo';
import { must } from '../../utils/must';

afterEach(cleanup);

const pages = () => qa<SVGGElement>('[data-logo-page]').map((g) => g.getAttribute('class') ?? '');

describe('LiraLogo', () => {
  it('is a picture named Liraspaces, drawn in the page, with no image file', () => {
    mount(<LiraLogo />);
    expect(must(q('svg[role="img"]')).getAttribute('aria-label')).toBe('Liraspaces');
    expect(q('img')).toBeNull();
  });

  it('settles the left page, then the right, on load, and again on hover', () => {
    mount(<LiraLogo />);
    const [left, right] = pages();
    expect(left).toContain('animate-logo-settle');
    expect(left).toContain('group-hover:animate-logo-settle-again');
    expect(left).toContain('[animation-delay:0s]');
    expect(right).toContain('[animation-delay:0.3s]');
  });

  it('keeps moving while the app starts, can stand still, and respects reduced motion', () => {
    mount(<LiraLogo motion="loop" />);
    expect(pages().every((c) => c.includes('animate-logo-settle-loop'))).toBe(true);
    cleanup();
    mount(<LiraLogo motion="none" />);
    expect(pages().every((c) => !c.includes('animate-logo') && !c.includes('animation-delay'))).toBe(true);
    expect(pages().every((c) => c.includes('motion-reduce:animate-none'))).toBe(true);
  });

  it('takes its size and the colour of the book from the caller, and the hexagon from the text colour', () => {
    mount(<LiraLogo className="w-16 h-16" accentClassName="fill-lira-blue" />);
    expect(must(q('svg')).getAttribute('class')).toBe('w-16 h-16');
    expect(pages().every((c) => c.includes('fill-lira-blue'))).toBe(true);
    expect(must(q('svg > path')).getAttribute('class')).toBe('fill-current');
  });
});

describe('LiraLogo with nothing given', () => {
  it('uses the default size and the gold book, and draws both sides of the book', () => {
    mount(<LiraLogo />);
    expect(must(q('svg')).getAttribute('class')).toBe('w-7 h-7');
    expect(pages()).toHaveLength(2);
    expect(pages().every((c) => c.includes('fill-logo-gold'))).toBe(true);
  });

  it('edge case: an empty size and an empty colour are kept as given, not swapped for the defaults', () => {
    mount(<LiraLogo className="" accentClassName="" />);
    expect(must(q('svg')).getAttribute('class')).toBe('');
    expect(pages().every((c) => !c.includes('fill-logo-gold'))).toBe(true);
  });

  it('draws each side with different shapes, so the two pages never overlap into one', () => {
    mount(<LiraLogo />);
    const [left, right] = qa<SVGGElement>('[data-logo-page]').map((g) => Array.from(g.querySelectorAll('path')).map((p) => p.getAttribute('d')));
    expect(left).toHaveLength(3);
    expect(right).toHaveLength(3);
    expect(left.some((d) => right.includes(d))).toBe(false);
  });
});
