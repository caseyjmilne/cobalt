import { describe, expect, it } from 'vitest';
import { flowDrop, freeformDrop } from './dropGeometry';

const container = { x: 0, y: 0, width: 400, height: 300 };
// Three stacked rows, 40px tall, 10px apart.
const rows = [
  { x: 20, y: 20, width: 360, height: 40 },
  { x: 20, y: 70, width: 360, height: 40 },
  { x: 20, y: 120, width: 360, height: 40 },
];
// Three columns side by side.
const columns = [
  { x: 0, y: 10, width: 100, height: 50 },
  { x: 120, y: 10, width: 100, height: 50 },
  { x: 240, y: 10, width: 100, height: 50 },
];

describe('flowDrop', () => {
  it.each([
    { y: 5, index: 0, lineY: 20 },
    { y: 39, index: 0, lineY: 20 },
    { y: 41, index: 1, lineY: 70 },
    { y: 95, index: 2, lineY: 120 },
    { y: 150, index: 3, lineY: 160 },
    { y: 290, index: 3, lineY: 160 },
  ])('puts a vertical drop at y=$y at index $index', ({ y, index, lineY }) => {
    const result = flowDrop(rows, container, { x: 100, y }, 'vertical');
    expect(result.index).toBe(index);
    expect(result.line).toEqual({ axis: 'vertical', x: 20, y: lineY, length: 360 });
  });

  it.each([
    { x: 10, index: 0, lineX: 0 },
    { x: 60, index: 1, lineX: 120 },
    { x: 200, index: 2, lineX: 240 },
    { x: 330, index: 3, lineX: 340 },
  ])('puts a horizontal drop at x=$x at index $index', ({ x, index, lineX }) => {
    const result = flowDrop(columns, container, { x, y: 30 }, 'horizontal');
    expect(result.index).toBe(index);
    expect(result.line).toEqual({ axis: 'horizontal', x: lineX, y: 10, length: 50 });
  });

  it('draws the line at the top of an empty container', () => {
    expect(flowDrop([], { x: 10, y: 20, width: 300, height: 120 }, { x: 50, y: 80 }, 'vertical')).toEqual({
      index: 0,
      line: { axis: 'vertical', x: 10, y: 20, length: 300 },
    });
  });
});

describe('freeformDrop', () => {
  it('positions relative to the container, minus where the node was grabbed', () => {
    expect(freeformDrop({ x: 100, y: 50, width: 800, height: 600 }, { x: 260.4, y: 170.6 }, { x: 10, y: 20 })).toEqual({ x: 150, y: 101 });
  });

  it('places the node at the pointer when there is no grab offset', () => {
    expect(freeformDrop({ x: 0, y: 0, width: 800, height: 600 }, { x: 42, y: 7 })).toEqual({ x: 42, y: 7 });
  });
});
