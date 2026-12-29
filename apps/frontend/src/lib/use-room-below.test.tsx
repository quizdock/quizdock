import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRoomBelow } from './use-room-below';

function Stage({ around }: { around?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  return <div ref={ref}>{useRoomBelow(ref, around)}</div>;
}

describe('useRoomBelow', () => {
  afterEach(() => vi.restoreAllMocks());

  const at = (top: number) =>
    vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ top } as unknown as DOMRect);
  const windowOf = (height: number) =>
    act(() => {
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(height);
      window.dispatchEvent(new Event('resize'));
    });

  it('is what the window leaves under the element, its header as tall as it is', () => {
    at(345);
    render(<Stage />);
    windowOf(720);
    expect(screen.getByText('351')).toBeInTheDocument();
    windowOf(2160);
    expect(screen.getByText('1791')).toBeInTheDocument();
  });

  it('full screen, does not depend on where the element stands', () => {
    at(900);
    render(<Stage around={200} />);
    windowOf(2160);
    expect(screen.getByText('1960')).toBeInTheDocument();
  });
});
