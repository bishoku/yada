import { expect, it } from 'vitest';
import { detectFormat, markdownBlocks } from './index';
import { calculateSchedules } from '../store/scheduler';
import { calculateSchedules as exportSchedules } from '../utils/canvasRenderer';
import { playbackEnd } from '../store/playbackModel';
import { generateMermaidSequence } from '../utils/exportMermaid';
import { prepareTrace } from './tempoAdapter';
import { topology } from './topology';
import { parseMermaidSequence } from './mermaidAdapter';

import sample from '../../example_trace.json?raw';

function resource(
  service: string,
  spanId: string,
  parentSpanId: string,
  start: number,
  attrs: Record<string, string> = {},
  traceId = 'one',
  extra = {}
) {
  const ns = (ms: number) => String(1700000000000000000n + BigInt(ms) * 1000000n);
  return {
    resource: { attributes: [{ key: 'service.name', value: { stringValue: service } }] },
    scopeSpans: [
      {
        spans: [
          {
            spanId,
            parentSpanId,
            traceId,
            startTimeUnixNano: ns(start),
            endTimeUnixNano: ns(start + 10),
            name: service,
            attributes: Object.entries(attrs).map(([key, stringValue]) => ({ key, value: { stringValue } })),
            ...extra,
          },
        ],
      },
    ],
  };
}
const http = { 'http.request.method': 'GET' };
const testData = JSON.stringify({
  resourceSpans: [
    resource('root', 'a', '', 0),
    resource('order.api', 'b', 'a', 5, http),
    resource('order-api', 'c', 'a', 5, http),
    resource('worker', 'a', '', 0, {}, 'two'),
    resource('db', 'd', 'a', 3, {}, 'two'),
  ],
});
it('keeps observed concurrency, unique services and trace boundaries in the editor and renderer', () => {
  const doc = prepareTrace(testData);
  expect(doc.metadata.traces).toHaveLength(2);
  const { logicalData: l, visualData: v } = doc.convert();
  expect(new Set(l.nodes.map((n) => n.id)).size).toBe(3);
  expect(l.edges.map((e) => e.protocol)).toEqual(['HTTP', 'HTTP']);
  const schedule = calculateSchedules(l.sequences, v.timelines, l.edges);
  expect(Object.values(schedule)).toEqual([
    { start: 5, end: 15 },
    { start: 5, end: 15 },
  ]);
  expect(exportSchedules(l, v.timelines).map((s) => [s.start, s.end])).toEqual([
    [5, 15],
    [5, 15],
  ]);
  expect(doc.convert({ traceId: 'two' }).logicalData.nodes.map((n) => n.name)).toEqual(['worker', 'db']);
});
it('does not silently undo an empty filter and keeps optional parent context', () => {
  const doc = prepareTrace(testData);
  const filter = (value: string, context = true) =>
    doc.convert({
      context,
      ast: { logicalOperator: 'AND', rules: [{ id: 'r', field: 'service.name', operator: '=', value }] },
    });
  expect(filter('missing').logicalData.nodes).toHaveLength(0);
  expect(filter('order.api').logicalData.nodes).toHaveLength(2);
  expect(filter('order.api', false).logicalData.nodes).toHaveLength(1);
});
it('supports modern databases, links, missing parents and span errors', () => {
  const raw = JSON.stringify([
    resource('api', 'a', '', 0),
    resource('api', 'b', 'a', 1, { 'db.system.name': 'postgresql', 'db.namespace': 'shop' }),
    resource('worker', 'c', 'gone', 2, {}, 'one', { status: { code: 2 }, links: [{ spanId: 'a' }] }),
  ]);
  const doc = prepareTrace(raw).convert();
  expect(doc.logicalData.nodes.some((n) => n.name === 'postgresql:shop' && n.type === 'database')).toBe(true);
  expect(doc.logicalData.edges.some((e) => e.isAsync)).toBe(true);
  expect(doc.summary).toMatchObject({ missing: 1, errors: 1 });
});
it('keeps the checkout trace at 850ms and separates presentation timing', () => {
  const doc = prepareTrace(sample);
  const { logicalData: l, visualData: v } = doc.convert();
  const schedule = calculateSchedules(l.sequences, v.timelines, l.edges);
  expect(playbackEnd(l.sequences, v.timelines, schedule)).toBe(850);
  const present = doc.convert({ timing: 'presentation' });
  expect(present.visualData.timelines['span-0'].duration).toBeGreaterThan(v.timelines['span-0'].duration);
  expect(present.visualData.timelines['span-0'].measured?.duration).toBe(v.timelines['span-0'].duration);
  expect(l.edges.filter((e) => e.protocol === 'SQL').length).toBeGreaterThan(1);
});
it('imports graph topology without guessing a route and supports explicit repeated hops', async () => {
  const input = 'flowchart TD\nsubgraph Back[Backend]\nA[Orders] -->|Save| B[(Postgres)]\nend\nB --> A';
  const doc = await topology(input);
  expect(doc.logicalData.sequences).toHaveLength(0);
  expect(doc.logicalData.edges[0].description).toBe('Save');
  expect(doc.logicalData.nodes.at(-1)?.type).toBe('database');
  expect(doc.visualData.layoutEdges['link-0'].targetHandle).toBe('top:50');
  expect(doc.visualData.layoutNodes['graph-1'].x).toBe(40);
  const route = await topology(input, { route: ['link-0', 'link-1', 'link-0'], direction: 'RL' });
  expect(route.logicalData.sequences).toHaveLength(3);
  expect(route.visualData.layoutEdges['link-0'].sourceHandle).toBe('left:50');
  expect(route.visualData.layoutEdges['link-1'].sourceHandle).toBe('bottom:50');
});
it('uses architecture ports and group membership', async () => {
  const doc = await topology(
    'architecture-beta\ngroup app(cloud)[Backend]\nservice a(server)[API] in app\nservice b(database)[DB] in app\na:B --> T:b'
  );
  expect(doc.logicalData.nodes[1].parentId).toBe(doc.logicalData.nodes[0].id);
  expect(doc.visualData.layoutEdges['link-0']).toMatchObject({
    sourceHandle: 'bottom:50',
    targetHandle: 'top:50',
  });
});
it('selects parallel branches and loop counts without losing the Mermaid document', () => {
  const src =
    'sequenceDiagram\nparticipant DB@{ "type":"database" }\npar First\nA->>DB: Write\nand Second\nA->>B: Read\nend\nalt OK\nA->>B: done\nelse failed\nloop retry\nA->>B: retry\nend\nend\nopt update\nA->>DB: saved\nend';
  const doc = parseMermaidSequence(src);
  const [a, b, c] = doc.choices!;
  const { logicalData: l, visualData: v } = parseMermaidSequence(src, {
    choices: { [a.id]: 1, [b.id]: 3, [c.id]: 0 },
  });
  expect(l.nodes[0].type).toBe('database');
  expect(l.nodes.some((n) => n.type === 'section')).toBe(false);
  expect(l.sequenceDiagram?.frames).toHaveLength(4);
  expect(Object.values(calculateSchedules(l.sequences, v.timelines, l.edges)).map((t) => t.start)).toEqual([
    0, 0, 1000, 2000, 3000,
  ]);
  const exported = generateMermaidSequence(l, v).text;
  expect(exported).toContain('done');
  expect(exported.match(/: retry/g)).toHaveLength(1);
  expect(parseMermaidSequence(exported).logicalData.nodes[0].type).toBe('database');
});
it('keeps lifecycle statements', () => {
  const result = parseMermaidSequence('sequenceDiagram\ncreate participant B\nA->>B: hi\ndestroy B\nA->>B: bye');
  const text = generateMermaidSequence(result.logicalData, result.visualData).text;
  expect(text).toContain('create participant');
  expect(text).toContain('destroy ');
});
it('recognizes multiple fenced diagrams in Markdown', () => {
  const blocks = markdownBlocks(
    '```mermaid\nflowchart LR\nA-->B\n```\n\n```mermaid\nsequenceDiagram\nA->B: hi\n```'
  );
  expect(blocks.map((b) => detectFormat(b))).toEqual(['mermaid-flowchart', 'mermaid-sequence']);
});

it('keeps unspecified protocols unset and distinguishes Redis from SQL', () => {
  const raw = JSON.stringify([
    resource('api', 'root', '', 0, http),
    resource('worker', 'work', 'root', 1),
    resource('worker', 'cache', 'work', 2, { 'db.system.name': 'redis' }),
  ]);
  expect(
    prepareTrace(raw)
      .convert()
      .logicalData.edges.map((edge) => edge.protocol)
  ).toEqual([undefined, 'redis']);
});
it('reports missing icons and junction substitutions in architecture diagrams', async () => {
  const doc = await topology('architecture-beta\nservice a(custom)[API]\njunction j\na:R -- L:j');
  expect(doc.warnings).toHaveLength(2);
  expect(doc.visualData.layoutEdges['link-0'].showArrow).toBe(false);
});
