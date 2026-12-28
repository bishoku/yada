import { it, expect } from 'vitest';
import { prepare } from './changes';
const data = {
  logical: { schemaVersion: 2, nodes: [{ id: 'a', name: 'A', type: 'server' }], edges: [], sequences: [] },
  visual: {
    canvas: { pan: { x: 0, y: 0 }, zoom: 1 },
    layoutNodes: { a: { id: 'a', x: 0, y: 0, theme: 'rose' } },
    layoutEdges: {},
    timelines: {},
    freehandStrokes: {},
  },
};
const add = { op: 'add_node', ref: '$b', name: 'B' };
const link = { op: 'add_edge', ref: '$e', sourceId: 'a', targetId: '$b' };
it('applies only validated edits to an isolated copy', () => {
  const next = prepare(data, [add, link]);
  expect(next.confirm).toBe(false);
  expect(next.visual.freehandStrokes).toEqual({});
  expect(next.visual.layoutNodes.a.theme).toBe('rose');
  expect(() => prepare(data, [add, { ...link, targetId: 'missing' }])).toThrow();
  expect(data.logical.nodes).toHaveLength(1);
});
it('classifies replacement and cascades removal through timelines', () => {
  const next = prepare(data, [add, link, { op: 'add_step', edgeId: '$e', duration: 500 }]);
  expect(next.complex).toBe(true);
  expect(prepare(next, [{ op: 'clear_flow' }]).confirm).toBe(true);
  const removed = prepare(next, [{ op: 'remove', id: 'a' }]);
  expect(removed.confirm).toBe(true);
  expect(removed.visual.timelines).toEqual({});
  expect(next.logical.sequences).toHaveLength(1);
});
it('never connects sections and rejects cyclic or unknown parent references', () => {
  expect(() => prepare(data, [{ ...add, type: 'section' }, link])).toThrow();
  expect(() => prepare(data, [{ op: 'update_node', id: 'a', parentId: 'a' }])).toThrow();
  expect(() => prepare(data, [{ op: 'add_node', name: 'Ghost', parentId: 'missing' }])).toThrow();
});
it('validates layout and keeps notes outside logical nodes', () => {
  const result = prepare(data, [
    { op: 'add_note', name: 'Note', description: 'Body' },
    { op: 'layout', direction: 'LR' },
  ]);
  expect(result.logical.nodes).toHaveLength(1);
  expect(Object.values(result.visual.annotations!)[0].body).toBe('Body');
  expect(result.confirm).toBe(true);
});
it('rejects unknown properties and invalid durations before commit', () => {
  expect(() => prepare(data, [{ ...add, updatedVisual: {} }])).toThrow();
  expect(() => prepare(data, [add, link, { op: 'add_step', edgeId: '$e', duration: -1 }])).toThrow();
});
