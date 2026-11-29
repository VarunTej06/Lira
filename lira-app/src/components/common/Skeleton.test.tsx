import { afterEach, describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cleanup, mount, q, qa } from '../../test/render';
import { AppSkeleton, PageSkeleton, Skeleton } from './Skeleton';
import { must } from '../../utils/must';

afterEach(cleanup);

describe('Skeleton', () => {
  it('is a grey block that screen readers skip', () => {
    mount(<Skeleton className="h-4 w-10" />);
    const el = must(q('[data-skeleton]'));
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.className).toContain('h-4 w-10');
    expect(el.className).toContain('animate-skeleton');
  });
});

describe('AppSkeleton', () => {
  it('tells screen readers what is loading, as a status, and shows the logo', () => {
    mount(<AppSkeleton label="Loading the workspace" />);
    const status = must(q('[role="status"]'));
    expect(status.textContent).toContain('Loading the workspace');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(q('svg[aria-label="Liraspaces"]')).not.toBeNull();
  });

  it('has the shape of the app: a top bar, a sidebar and four board columns of grey blocks', () => {
    mount(<AppSkeleton label="x" />);
    expect(qa('[data-skeleton]').length).toBeGreaterThan(20);
    expect(qa('[data-skeleton].rounded-md')).toHaveLength(3 + 2 + 3 + 1); // the cards: 3, 2, 3 and 1 per column
  });
});

const css = await readFile(path.join(process.cwd(), 'src/index.css'), 'utf-8');

describe('the skeleton animation', () => {
  it('is defined, and stands still for people who ask for less motion', () => {
    expect(css).toContain('@keyframes skeleton');
    expect(css).toMatch(/\.animate-skeleton\s*\{/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{[^}]*\.animate-skeleton[^}]*animation:\s*none/s);
  });
});

describe('Skeleton edges', () => {
  it('with no class given is still a hidden grey block, with no stray "undefined" in its class', () => {
    mount(<Skeleton />);
    const el = must(q('[data-skeleton]'));
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.className).not.toContain('undefined');
  });

  it('the app skeleton with an empty label still says nothing loud: one status and no visible text', () => {
    mount(<AppSkeleton label="" />);
    expect(qa('[role="status"]')).toHaveLength(1);
    expect(must(q('[role="status"]')).textContent).toBe('');
  });

  it('the page skeleton tells screen readers the page is loading and shows four cards plus a wide block', () => {
    mount(<PageSkeleton />);
    expect(must(q('[role="status"]')).textContent).toContain('Loading the page');
    expect(qa('[data-skeleton].rounded-md')).toHaveLength(5);
  });
});
