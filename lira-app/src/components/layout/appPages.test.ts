import { describe, expect, it } from 'vitest';
import * as pages from './appPages';

describe('appPages', () => {
  it('offers every page as a lazily loaded component', () => {
    const lazy = Object.entries(pages).filter(([name]) => name !== 'PAGE_LOADERS');
    expect(lazy.length).toBe(13);
    for (const [, page] of lazy) expect((page as { $$typeof?: symbol }).$$typeof?.toString()).toBe('Symbol(react.lazy)');
  });
  it('has a loader for each quietly prefetched page that resolves to a module', async () => {
    expect(pages.PAGE_LOADERS).toHaveLength(9);
    const loaded = await Promise.all(pages.PAGE_LOADERS.map(load => load()));
    for (const mod of loaded) expect(Object.keys(mod).length).toBeGreaterThan(0);
  }, 60000);
});
