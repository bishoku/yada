import { expect, it, vi } from 'vitest';
import { history, workspaceContext, Snapshot } from './context';
import { StorageService } from '../storage';
vi.mock('../storage', () => ({ StorageService: { load_diagram: vi.fn() } }));
it('reads saved sources on demand and keeps unsaved active data', async () => {
  const doc = { nodes: [{ id: 'same', name: 'local' }], edges: [], sequences: [] };
  const state = {
    activeDiagramId: 'a',
    currentWorkspace: { path: 'ws' },
    logicalData: doc,
    diagrams: ['a', 'b', 'c'].map((id) => ({ id, name: id })),
  } as unknown as Snapshot;
  const ctx = workspaceContext(state, [], 0, new AbortController().signal);
  expect(await ctx.read('get_diagram_overview', {})).toContain('local');
  expect(StorageService.load_diagram).not.toHaveBeenCalled();
  vi.mocked(StorageService.load_diagram)
    .mockResolvedValueOnce(
      JSON.stringify({
        logical: {
          ...doc,
          edges: [{ id: 'edge', sourceId: 'same', targetId: 'same', description: 'OrderPlaced' }],
        },
      }),
    )
    .mockRejectedValueOnce(Error());
  await ctx.read('search_workspace', { query: 'OrderPlaced' });
  expect(ctx.result().sources).toContainEqual(expect.objectContaining({ diagramId: 'b', id: 'edge' }));
  expect(ctx.result().coverage).toContain('2/3');
});
it('keeps complete recent turns without truncating saved messages', () => {
  const messages = ['user', 'assistant', 'user', 'assistant'].map((sender) => ({
    sender: sender as 'user' | 'assistant',
    id: '',
    text: 'x',
    timestamp: '',
  }));
  expect(history(messages, 110)).toEqual(messages.slice(2));
  expect(messages).toHaveLength(4);
});
it('refreshes other diagrams per question, drops stale references and keeps unrelated document bodies local', async () => {
  const doc = {
    nodes: [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
    ],
    edges: [],
    sequences: [],
  };
  const state = {
    activeDiagramId: 'a',
    currentWorkspace: { path: 'ws' },
    logicalData: doc,
    diagrams: ['a', 'b'].map((id) => ({ id, name: id })),
  } as unknown as Snapshot;
  const next = () => workspaceContext(state, [], 0, new AbortController().signal);
  const load = vi.mocked(StorageService.load_diagram).mockReset();
  for (const description of ['Event v1', 'Event v2']) {
    load.mockResolvedValueOnce(
      JSON.stringify({
        logical: { ...doc, edges: [{ id: 'edge', sourceId: 'a', targetId: 'b', description }] },
        visual: { internal: 'irrelevant' },
      }),
    );
    const ctx = next();
    const hits = JSON.stringify(await ctx.read('search_workspace', { query: 'Event' }));
    expect(hits).toContain(description);
    expect(hits).not.toContain('irrelevant');
    expect(await ctx.read('get_dependencies', { id: 'a' })).toEqual({ direct: [], indirect: [] });
  }
  expect(load).toHaveBeenCalledTimes(2);
  load.mockResolvedValueOnce(
    JSON.stringify({ logical: { ...doc, nodes: [{ id: 'edge', name: 'Reused' }] } }),
  );
  const ctx = next();
  expect(await ctx.reference({ kind: 'edge', id: 'edge', diagramId: 'b', diagramName: 'b' })).toMatchObject({
    unavailable: 'b',
  });
  expect(ctx.result()).toMatchObject({ sources: [], coverage: expect.stringContaining('Partial') });
});
