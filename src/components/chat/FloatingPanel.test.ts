import { it, expect } from 'vitest';
import { constrain } from './FloatingPanel';
it('keeps a restored chat panel reachable after resizing the window', () => {
  expect(constrain({ x: 780, y: 300, width: 410, height: 580 }, 380, 500)).toEqual({
    x: 0,
    y: 0,
    width: 380,
    height: 500,
  });
  expect(constrain({ x: 800, y: -10, width: 320, height: 400 }, 960, 500)).toEqual({
    x: 640,
    y: 0,
    width: 320,
    height: 400,
  });
});
