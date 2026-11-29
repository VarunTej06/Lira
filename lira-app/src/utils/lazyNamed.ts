import { lazy, type ComponentType } from 'react';

/** `lazy()` for a module that exports the component by name rather than as `default`. */
export function lazyNamed<K extends string, P>(load: () => Promise<Record<K, ComponentType<P>>>, name: K) {
  return lazy(async () => ({ default: (await load())[name] }));
}
