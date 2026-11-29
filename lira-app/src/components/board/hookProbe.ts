import { createElement, useEffect } from 'react';
import { mount } from '../../test/render';

/** Runs a hook inside a throw-away component and reports what it returned after every render. */
function Probe<T>({ useHook, onValue }: { useHook: () => T; onValue: (value: T) => void }) {
  const value = useHook();
  useEffect(() => onValue(value));
  return null;
}

/** Mounts a component running `useHook`; `.current` is what the hook returned last. */
export function hookResult<T>(useHook: () => T) {
  const sink = { current: undefined as unknown as T };
  mount(createElement(Probe<T>, { useHook, onValue: value => { sink.current = value; } }));
  return sink;
}
