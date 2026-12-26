import { describe, expect, it } from 'vitest';
import { availableAdapters, detectFormat, markdownBlocks } from './index';
import { prepareHar } from './har';
import { plantSequence } from './plantuml';
import { generateMermaidSequence } from '../utils/exportMermaid';
import { calculateSchedules } from '../store/scheduler';

const plant = [
  '@startuml',
  'actor "Web User" as U',
  'participant API',
  'database Store as "Order DB"',
  'queue Events',
  'U -> API ++: Checkout',
  'par Write',
  'API -> Store: Save; order',
  'else Notify',
  'API ->> Events: OrderCreated',
  'end',
  'note over U,API: Result',
  'U <-- API: Accepted',
  'deactivate API',
  '@enduml',
].join('\n');
describe('PlantUML Sequence', () => {
  it('detects a pasted sequence, a file and a Markdown block', async () => {
    expect(detectFormat(plant)).toBe('plantuml');
    expect(detectFormat('A -> B: hi', 'seq.puml')).toBe('plantuml');
    const block = markdownBlocks('```plantuml\nA -> B: Hi\n```')[0];
    expect(detectFormat(block)).toBe('plantuml');
    const doc = await availableAdapters.find((a) => a.id === 'plantuml')!.parse(block);
    expect(doc.logicalData.nodes.map((n) => n.name)).toEqual(['A', 'B']);
  });
  it('retains aliases, roles, notes, parallel branches and message direction', () => {
    const { logicalData: l, visualData: v } = plantSequence(plant);
    expect(l.nodes.map((n) => n.name)).toEqual(['Web User', 'API', 'Order DB', 'Events']);
    expect(l.nodes.map((n) => n.type)).toEqual(['client', 'service', 'database', 'queue']);
    expect(l.edges.map((e) => e.description)).toEqual(['Checkout', 'Save; order', 'OrderCreated', 'Accepted']);
    expect(l.edges[2].isAsync).toBe(true);
    expect(l.edges[3]).toMatchObject({ sourceId: l.nodes[1].id, targetId: l.nodes[0].id });
    expect(Object.values(calculateSchedules(l.sequences, v.timelines, l.edges)).map((t) => t.start)).toEqual([
      0, 1000, 1000, 2000,
    ]);
    expect(Object.values(v.annotations!)[0].body).toBe('Result');
    expect(generateMermaidSequence(l, v).text).toContain('and Notify');
  });
  it('uses preview choices and reports unsupported lines in original coordinates', () => {
    const input =
      '@startuml\nskinparam monochrome true\nalt ok\nClient->API: pay\nelse error\nClient->API: cancel\nend\n@enduml';
    const doc = plantSequence(input);
    expect(doc.diagnostics).toContainEqual({
      line: 2,
      source: 'skinparam monochrome true',
      code: 'unsupportedStatement',
    });
    const selected = plantSequence(input, { choices: { [doc.choices![0].id]: 1 } });
    expect(selected.logicalData.sequences).toHaveLength(1);
    expect(generateMermaidSequence(selected.logicalData, selected.visualData).text).toContain('pay');
  });
  it('rejects preprocessor commands and unsupported document types', () => {
    expect(() => plantSequence('@startuml\n!include remote\n@enduml')).toThrow(/disabled/);
    expect(() => plantSequence('@startuml\nclass Customer\n@enduml')).toThrow();
  });
});

const entry = (url: string, status = 200, ms = '000', page = 'secret-ref') => ({
  pageref: page,
  startedDateTime: '2025-01-01T00:00:00.' + ms + 'Z',
  time: 23.25,
  request: {
    method: 'GET',
    url,
    headers: [{ name: 'Authorization', value: 'secret-header' }],
    cookies: [{ value: 'secret-cookie' }],
    postData: { text: 'secret-body' },
  },
  response: { status, content: { text: 'secret-result' } },
});
const har = JSON.stringify({
  log: {
    entries: [
      entry('https://example.org/api/b', 503, '010'),
      entry('https://person:secret-password@example.org/api/a?token=secret-query#secret-fragment'),
      entry('https://www.google-analytics.com/collect', 200, '010'),
      entry('https://example.org/app.js'),
      entry('https://second.example.org/home', 0, '000', 'other'),
      entry('data:text/plain,secret-data'),
    ],
  },
});
describe('HAR', () => {
  it('detects HAR JSON and exposes only safe request fields', async () => {
    expect(detectFormat(har)).toBe('har');
    const adapter = availableAdapters.find((a) => a.id === 'har')!;
    const doc = await adapter.parse(har);
    expect(JSON.stringify([doc, await adapter.extractMetadata!(har)])).not.toMatch(/secret|person/);
    expect(doc.warnings?.[0]).toContain('1 invalid');
    expect(doc.logicalData.nodes.map((n) => n.name)).toEqual([
      'Browser',
      'example.org',
      'www.google-analytics.com',
    ]);
    expect(doc.logicalData.edges[0].description).toBe('GET /api/a · 200');
  });
  it('preserves request overlaps, timing, status and page separation', () => {
    const prepared = prepareHar(har);
    const { logicalData: l, visualData: v } = prepared.convert();
    expect(
      Object.values(calculateSchedules(l.sequences, v.timelines, l.edges)).map((t) => [t.start, t.end])
    ).toEqual([
      [0, 23.25],
      [10, 33.25],
      [10, 33.25],
    ]);
    expect(l.edges[1].properties).toMatchObject({ status: 503, error: true });
    expect(prepared.convert({ traceId: '2' }).summary).toMatchObject({ matched: 1, errors: 1 });
    expect(prepared.convert({ timing: 'presentation' }).visualData.timelines['span-0'].duration).toBeGreaterThan(
      23.25
    );
  });
  it('combines filters, supports path grouping and keeps empty selections empty', () => {
    const p = prepareHar(har);
    expect(p.convert({ hideStatic: false }).logicalData.edges).toHaveLength(4);
    expect(p.convert({ hideAnalytics: true }).logicalData.edges).toHaveLength(2);
    expect(p.convert({ apiOnly: true, groupByHost: false }).logicalData.nodes).toHaveLength(3);
    expect(p.convert({ failedOnly: true }).logicalData.edges).toHaveLength(1);
    expect(p.convert({ failedOnly: true }).summary?.duration).toBe(23.25);
    expect(p.convert({ traceId: '2', apiOnly: true }).logicalData.nodes).toHaveLength(0);
  });
  it('rejects invalid input without disclosing its contents', () => {
    expect(() => prepareHar('{"secret":')).toThrow(/log.entries/);
    expect(() => prepareHar('{"log":{"entries":[null,{}]}}')).toThrow(/No timed/);
  });
});
