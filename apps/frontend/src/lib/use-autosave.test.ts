import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutosave } from './use-autosave';

describe('useAutosave', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** The server: what it holds, each answer let go by hand. */
  const setup = () => {
    const server = { held: 'A', answers: [] as ((ok?: boolean) => Promise<void>)[] };
    const onError = vi.fn();
    const save = (value: string) =>
      new Promise<void>((resolve, reject) => {
        server.answers.push(async (ok = true) => {
          if (ok) server.held = value;
          await act(async () => (ok ? resolve() : reject(new Error('refused'))));
        });
      });
    const hook = renderHook(
      ({ value }) =>
        useAutosave({
          value,
          same: (a, b) => a === b,
          ready: (next) => next !== '',
          save,
          onError,
        }),
      { initialProps: { value: 'A' } },
    );
    const write = (value: string) => hook.rerender({ value });
    const wait = () => act(() => vi.advanceTimersByTimeAsync(600));
    return { ...hook, server, onError, write, wait };
  };

  it('saves nothing until something changes, then a moment after', async () => {
    const { result, server, write, wait } = setup();
    await wait();
    expect(server.answers).toHaveLength(0);
    write('B');
    expect(result.current.state).toBe('saving');
    await wait();
    await server.answers[0]();
    expect([server.held, result.current.state]).toEqual(['B', 'saved']);
  });

  it('a change undone while it is on its way is undone on the server too', async () => {
    const { result, server, write, wait } = setup();
    write('B');
    await wait();
    write('A');
    await server.answers[0]();
    expect([server.held, result.current.state]).toEqual(['B', 'saving']);
    await server.answers[1]();
    expect([server.held, result.current.state]).toEqual(['A', 'saved']);
  });

  it('says nothing is on its way once the change cannot be saved', async () => {
    const { result, server, write, wait } = setup();
    write('B');
    expect(result.current.state).toBe('saving');
    write('');
    expect(result.current.state).toBe('idle');
    await wait();
    expect(server.answers).toHaveLength(0);
  });

  it('is sent at once when asked, and says whether it is there', async () => {
    const { result, server, write, onError } = setup();
    write('B');
    const there = result.current.flush();
    await server.answers[0]();
    expect(await there).toBe(true);
    write('C');
    const refused = result.current.flush();
    await server.answers[1](false);
    expect(await refused).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe('idle');
    // What cannot be saved yet waits.
    write('');
    expect(await result.current.flush()).toBe(false);
    expect(server.answers).toHaveLength(2);
  });

  it('what is left is sent when the page is left', () => {
    const { server, write, unmount } = setup();
    write('B');
    unmount();
    expect(server.answers).toHaveLength(1);
  });
});
