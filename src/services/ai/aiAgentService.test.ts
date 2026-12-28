import { it, expect, vi, afterEach } from 'vitest';
import { StorageService } from '../storage';
import { loadChatMemory, clearChatMemory, getChatMemoryPath, runChat } from './aiAgentService';
import { activeProfile } from './profiles';
import type { Snapshot } from './context';
import type { LlmProviderType } from '../../types';
vi.mock('../storage', () => ({
  StorageService: { read_text_file: vi.fn(), delete_file: vi.fn(), save_text_file: vi.fn() },
}));
vi.mock('./cryptoVault', () => ({ decryptCredential: async (k: string) => k }));
afterEach(() => vi.unstubAllGlobals());
const data = {
  logicalData: { nodes: [{ id: 'a', type: 'server', name: 'Order' }], edges: [], sequences: [] },
  activeDiagramId: 'a',
  diagrams: [],
  libraryComponents: [],
  visualData: { layoutNodes: {}, layoutEdges: {}, timelines: {} },
} as unknown as Snapshot;
function run(
  provider: LlmProviderType,
  toolCalling = true,
  streaming = false,
  overrides: Partial<Parameters<typeof runChat>[0]> = {},
) {
  const profile = activeProfile({
    provider,
    model: 'test',
    apiKey: 'key',
    apiUrl: 'https://example.test',
    shortTermMemoryLimit: 20,
    profiles: [
      {
        id: '1',
        name: 'p',
        provider,
        apiKey: 'key',
        apiUrl: 'https://example.test',
        model: 'test',
        toolCalling,
        streaming,
      },
    ],
  });
  return runChat({
    state: data,
    profile,
    text: 'test',
    selection: [],
    time: 0,
    messages: [],
    refs: [],
    onText: vi.fn(),
    onStatus: vi.fn(),
    signal: new AbortController().signal,
    ...overrides,
  });
}
it('retains diagram scoped paths', () =>
  expect(getChatMemoryPath('ws/', 'a')).toBe('ws/diagrams/a_chat_memory.json'));
const result = (content: string) =>
  Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] });
const call = (name: string, args: unknown) =>
  Response.json({
    choices: [
      {
        message: { tool_calls: [{ id: '1', function: { name, arguments: JSON.stringify(args) } }] },
        finish_reason: 'tool_calls',
      },
    ],
  });
it.each(['openrouter', 'custom', 'ollama', 'openai', 'anthropic', 'gemini'] as const)(
  'round trips %s native results',
  async (provider) => {
    const name = 'get_dependencies',
      args = { id: 'a' };
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    if (provider === 'gemini') {
      for (const part of [{ functionCall: { name, args } }, { text: 'ok' }])
        fetch.mockResolvedValueOnce(
          Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [part] } }] }),
        );
    } else if (provider === 'anthropic') {
      for (const block of [
        { type: 'tool_use', id: '1', name, input: args },
        { type: 'text', text: 'ok' },
      ])
        fetch.mockResolvedValueOnce(
          Response.json({ stop_reason: block.type === 'text' ? 'end_turn' : 'tool_use', content: [block] }),
        );
    } else fetch.mockResolvedValueOnce(call(name, args)).mockResolvedValueOnce(result('ok'));
    expect((await run(provider)).reply.text).toBe('ok');
    expect(fetch.mock.calls[1][1].body).toContain('indirect');
  },
);
it.each([false, true])('does not execute JSON in assistant text %s', async (enabled) => {
  const fetch = vi.fn().mockResolvedValue(result('<tool_call>{"updatedLogical":{"nodes":[]}}</tool_call>'));
  vi.stubGlobal('fetch', fetch);
  expect((await run('openrouter', enabled)).plan).toBeUndefined();
  expect(!!JSON.parse(fetch.mock.calls[0][1].body).tools).toBe(enabled);
});
it('rejects disabled or malformed native calls', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(() =>
      call('propose_changes', {
        diagramId: 'a',
        message: 'test',
        operations: [{ op: 'remove', id: 'bad' }],
      }),
    ),
  );
  await expect(run('openai', false)).rejects.toThrow();
  await expect(run('openai')).rejects.toThrow();
});
it('reassembles streamed arguments and rejects interrupted streams', async () => {
  const parts = [
    {
      tool_calls: [
        { index: 0, id: '1', function: { name: 'propose_changes', arguments: '{"diagramId":"a",' } },
      ],
    },
    {
      tool_calls: [
        {
          index: 0,
          function: { arguments: '"message":"ok","operations":[{"op":"add_node","name":"New"}]}' },
        },
      ],
    },
  ];
  const stream = (done: boolean) =>
    new Response(
      parts
        .map(
          (delta, i) =>
            'data: ' +
            JSON.stringify({ choices: [{ delta, finish_reason: done && i === 1 ? 'tool_calls' : null }] }) +
            '\n\n',
        )
        .join(''),
    );
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(stream(false)).mockResolvedValueOnce(stream(true)));
  await expect(run('openai', true, true)).rejects.toThrow();
  expect((await run('openai', true, true)).plan?.logical.nodes).toHaveLength(2);
});
it.each(['anthropic', 'gemini'] as const)('streams %s native text', async (provider) => {
  const data =
    provider === 'anthropic'
      ? [
          { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
          { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'hello' } },
          { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
        ]
      : [{ candidates: [{ content: { parts: [{ text: 'hello' }] }, finishReason: 'STOP' }] }];
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(new Response(data.map((x) => 'data: ' + JSON.stringify(x) + '\r\n\r\n').join(''))),
  );
  expect((await run(provider, false, true)).reply.text).toBe('hello');
});
it('rejects a tool targeting a source diagram', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      call('propose_changes', {
        diagramId: 'other',
        message: 'bad',
        operations: [{ op: 'remove', id: 'a' }],
      }),
    ),
  );
  await expect(run('openai')).rejects.toThrow('Wrong diagram');
});
it('never retries a rejected capability as a text edit', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response('tools unsupported', { status: 400 }));
  vi.stubGlobal('fetch', fetch);
  await expect(run('custom')).rejects.toThrow('Tool Calling');
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('only returns a final reply with streaming off, including native tool rounds', async () => {
  const onText = vi.fn();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(call('get_dependencies', { id: 'a' }))
    .mockResolvedValueOnce(result('done'));
  vi.stubGlobal('fetch', fetch);
  expect((await run('openai', true, false, { onText })).reply.text).toBe('done');
  expect(onText).not.toHaveBeenCalled();
});
it('uses the selected item and parallel steps at request time without following foreign history', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(result('ok'));
  vi.stubGlobal('fetch', fetch);
  const state = {
    ...data,
    logicalData: {
      ...data.logicalData,
      sequences: ['early', 'one', 'two'].map((id, i) => ({ id, stepNumber: i, isAsync: true, edgeId: 'e' })),
    },
    schedules: { early: { start: 0, end: 20 }, one: { start: 20, end: 50 }, two: { start: 15, end: 40 } },
  };
  const answer = await run('custom', true, false, {
    time: 20,
    state,
    text: 'Peki onun durumu?',
    selection: ['a'],
    messages: [
      {
        sender: 'assistant',
        text: 'old',
        timestamp: '',
        id: 'old',
        sources: [{ diagramId: 'b', diagramName: 'other' }],
      },
    ],
  });
  const text = JSON.parse(fetch.mock.calls[0][1].body).messages.at(-1).content;
  const context = JSON.parse(text.split('\n')[1]);
  expect(context.activeSteps.map((s: { id: string }) => s.id)).toEqual(['one', 'two']);
  expect(context.focus[0].name).toBe('Order');
  expect(context.details).toEqual([]);
  expect(answer.reply.coverage).toBe('');
});
it('reduces complete turns for a smaller budget without modifying history', async () => {
  const messages = Array.from({ length: 16 }, (_, i) => ({
    sender: i % 2 ? ('assistant' as const) : ('user' as const),
    id: String(i),
    text: i + '-' + 'x'.repeat(1000),
    timestamp: '',
  }));
  const fetch = vi.fn().mockImplementation(() => result('ok'));
  vi.stubGlobal('fetch', fetch);
  for (const provider of ['openai', 'ollama'] as const) await run(provider, true, false, { messages });
  const turns = fetch.mock.calls.map(([, opts]) => JSON.parse(opts.body).messages.slice(1, -1));
  expect(turns[1].length).toBeLessThan(turns[0].length);
  expect(turns[1].length % 2).toBe(0);
  expect(turns[1].at(-1)?.content).toBe(messages[15].text);
  expect(messages).toHaveLength(16);
});
it('uses the selected context window for different models from the same provider', async () => {
  const messages = Array.from({ length: 18 }, (_, i) => ({
    sender: i % 2 ? ('assistant' as const) : ('user' as const),
    id: String(i),
    text: 'x'.repeat(1000),
    timestamp: '',
  }));
  const fetch = vi.fn().mockImplementation(() => result('ok'));
  vi.stubGlobal('fetch', fetch);
  for (const contextWindow of [8192, 32768]) {
    const profile = {
      id: 'm',
      name: 'test',
      model: String(contextWindow),
      provider: 'custom' as const,
      apiKey: 'fake',
      apiUrl: 'https://example.test',
      contextWindow,
      toolCalling: false,
    };
    await run('custom', false, false, {
      messages,
      profile: activeProfile({ ...profile, profiles: [profile] }),
    });
  }
  const count = fetch.mock.calls.map(([, opts]) => JSON.parse(opts.body).messages.length);
  expect(count[0]).toBeLessThan(count[1]);
});
it('skips damaged entries and clears memory even on adapters without delete', async () => {
  const good = { id: '1', timestamp: 'now', sender: 'user', text: 'q' };
  vi.mocked(StorageService.read_text_file).mockResolvedValueOnce(
    JSON.stringify({ shortTermMessages: [null, good, { ...good, sources: [null] }] }),
  );
  expect((await loadChatMemory('ws', 'a')).shortTermMessages).toEqual([good]);
  vi.mocked(StorageService.delete_file).mockRejectedValueOnce(Error('unsupported'));
  await clearChatMemory('ws', 'a');
  expect(StorageService.save_text_file).toHaveBeenCalledWith(
    getChatMemoryPath('ws', 'a'),
    JSON.stringify({ diagramSummary: '', shortTermMessages: [] }, null, 2),
  );
});
