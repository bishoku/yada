import type { LogicalDiagram, LogicalEdge } from '../../types';

export const graphTools = [
  'get_neighbors',
  'get_dependencies',
  'analyze_impact',
  'detect_cycles',
  'find_path',
  'find_disconnected_nodes',
];

export function analyze(doc: LogicalDiagram, tool: string, id = '', target = '') {
  const ids = new Set(doc.nodes.map((n) => n.id));
  const incoming = new Map<string, LogicalEdge[]>(),
    outgoing = new Map<string, LogicalEdge[]>();
  for (const e of doc.edges) {
    if (!ids.has(e.sourceId) || !ids.has(e.targetId)) continue;
    if (!incoming.has(e.targetId)) incoming.set(e.targetId, []);
    if (!outgoing.has(e.sourceId)) outgoing.set(e.sourceId, []);
    incoming.get(e.targetId)!.push(e);
    outgoing.get(e.sourceId)!.push(e);
  }
  if (tool === 'find_disconnected_nodes')
    return doc.nodes.filter((n) => n.type !== 'section' && !incoming.has(n.id) && !outgoing.has(n.id));
  if (tool === 'detect_cycles') {
    // Iterative DFS returns a witness for each back edge, including self-loops.
    const seen = new Set<string>(),
      onPath = new Set<string>(),
      cycles: string[][] = [],
      edgeIds: string[][] = [];
    for (const start of ids) {
      if (seen.has(start)) continue;
      const stack = [{ node: start, index: 0, via: '' }];
      while (stack.length) {
        const frame = stack[stack.length - 1];
        seen.add(frame.node);
        onPath.add(frame.node);
        const edge = outgoing.get(frame.node)?.[frame.index++];
        if (!edge) {
          onPath.delete(frame.node);
          stack.pop();
          continue;
        }
        if (onPath.has(edge.targetId)) {
          const first = stack.findIndex((f) => f.node === edge.targetId);
          edgeIds.push([...stack.slice(first + 1).map((f) => f.via), edge.id]);
          cycles.push([...stack.slice(first).map((f) => f.node), edge.targetId]);
          if (cycles.length >= 50) return { edgeIds, cycles, partial: true };
        } else if (!seen.has(edge.targetId)) stack.push({ node: edge.targetId, index: 0, via: edge.id });
      }
    }
    return { edgeIds, cycles };
  }
  if (!ids.has(id)) throw Error('Unknown node');
  if (tool === 'get_neighbors') return { incoming: incoming.get(id) || [], outgoing: outgoing.get(id) || [] };
  if (tool === 'find_path') {
    if (!ids.has(target)) throw Error('Unknown target');
    const paths: string[][] = [],
      queue = [[id]];
    let budget = 4000;
    for (let i = 0; i < queue.length; i++) {
      const path = queue[i],
        last = path[path.length - 1];
      if (last === target) {
        paths.push(path);
        if (paths.length === 30) return { paths, partial: true };
        continue;
      }
      for (const edge of outgoing.get(last) || []) {
        if (--budget === 0) return { paths, partial: true };
        if (!path.includes(edge.targetId)) queue.push([...path, edge.targetId]);
      }
    }
    return { paths };
  }
  const reverse = tool === 'analyze_impact',
    seen = new Set([id]),
    queue = [id],
    direct: string[] = [],
    indirect: string[] = [];
  for (const current of queue) {
    for (const e of (reverse ? incoming : outgoing).get(current) || []) {
      const next = reverse ? e.sourceId : e.targetId;
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
      (current === id ? direct : indirect).push(next);
    }
  }
  return {
    direct,
    indirect,
    ...(reverse ? { incoming: incoming.get(id) || [], outgoing: outgoing.get(id) || [] } : {}),
  };
}
