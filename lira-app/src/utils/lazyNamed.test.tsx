import { Suspense } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, mount, wait } from '../test/render';
import { lazyNamed } from './lazyNamed';

const Hello = () => <p>hello</p>;

describe('lazyNamed', () => {
  afterEach(cleanup);

  it('renders the named export of the loaded module', async () => {
    const Lazy = lazyNamed(() => Promise.resolve({ Hello }), 'Hello');
    const { host } = mount(<Suspense fallback="wait"><Lazy /></Suspense>);
    await wait(20);
    expect(host.textContent).toBe('hello');
  });
});
