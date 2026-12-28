import { expect, it } from 'vitest';
import { analyze } from './graph';
const doc = {
  schemaVersion: 2,
  nodes: ['a', 'b', 'c', 'd', 'section'].map((id) => ({ id, name: id, type: id })),
  edges: ['ab', 'bc'].map((id) => ({ id, sourceId: id[0], targetId: id[1], isAsync: false })),
  sequences: [],
};
it('separates directed reachability and impact', () => {
  expect(analyze(doc, 'get_dependencies', 'a')).toEqual({ direct: ['b'], indirect: ['c'] });
  expect(analyze(doc, 'analyze_impact', 'b')).toMatchObject({
    direct: ['a'],
    incoming: [doc.edges[0]],
    outgoing: [doc.edges[1]],
  });
  expect(analyze(doc, 'find_path', 'c', 'a')).toEqual({ paths: [] });
  expect(analyze(doc, 'find_disconnected_nodes')).toEqual([doc.nodes[3]]);
});
it('terminates on cycles', () => {
  const cycle = { ...doc, edges: [...doc.edges, { id: 'ca', sourceId: 'c', targetId: 'a', isAsync: true }] };
  expect(analyze(cycle, 'detect_cycles')).toEqual({
    edgeIds: [['ab', 'bc', 'ca']],
    cycles: [['a', 'b', 'c', 'a']],
  });
  expect(analyze(cycle, 'get_dependencies', 'a')).toEqual({ direct: ['b'], indirect: ['c'] });
});
