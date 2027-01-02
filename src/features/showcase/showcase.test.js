import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { buildYadaEmbedUrl, extractPngMetadata } from 'yada-preview';
import { calculateSchedules } from '../../store/scheduler';
import { extractShareData } from '../../utils/shareUtils';
import { examples, exampleFromSearch } from './catalog';
import { projectBlob } from './downloadProject';

function scene(id) {
  return extractPngMetadata(new Uint8Array(readFileSync(`public/showcase/${id}.png`)));
}
describe('portable showcase examples', () => {
  it.each(examples.map(example => example.id))('%s PNG, source project and preview contain the same complete diagram', async id => {
    const png = scene(id);
    const source = JSON.parse(readFileSync(`public/showcase/${id}.json`, 'utf8'));
    const archive = await JSZip.loadAsync(readFileSync(`public/showcase/${id}.dproj`));
    expect(png).toEqual(source);
    expect(JSON.parse(await archive.file('diagram.json').async('string'))).toEqual(png);
    const url = new URL(buildYadaEmbedUrl({ projectData: source, yadaUrl: 'https://example.org/yada/' }));
    expect(url.pathname).toBe('/yada/');
    expect(await extractShareData(url.hash.slice('#share='.length))).toEqual(png);
    const { logicalData: logical, visualData: visual } = png;
    const ids = new Set(logical.nodes.map(node => node.id));
    for (const node of logical.nodes) expect(visual.layoutNodes[node.id]).toBeDefined();
    for (const edge of logical.edges) {
      expect(ids.has(edge.sourceId) && ids.has(edge.targetId)).toBe(true);
      const layout = visual.layoutEdges[edge.id];
      expect(visual.layoutNodes[edge.sourceId].handles?.some(handle => handle.id === layout.sourceHandle)).toBe(true);
      expect(visual.layoutNodes[edge.targetId].handles?.some(handle => handle.id === layout.targetHandle)).toBe(true);
    }
    const schedules = calculateSchedules(logical.sequences, visual.timelines, logical.edges, logical.nodes);
    for (const step of logical.sequences) {
      expect(schedules[step.id].end).toBeGreaterThan(schedules[step.id].start);
      expect(Number.isFinite(schedules[step.id].end)).toBe(true);
    }
  });
  it('finishes the history query before the delayed projection updates the read model', () => {
    const { logicalData: logical, visualData: visual } = scene('checkout');
    const schedule = calculateSchedules(logical.sequences, visual.timelines, logical.edges, logical.nodes);
    expect(schedule.step7.start).toBeLessThan(schedule.step5.end);
    expect(schedule.step7.end).toBeLessThanOrEqual(schedule.step5.start);
  });
  it('waits for inventory compensation before rejecting the order', () => {
    const { logicalData: logical, visualData: visual } = scene('saga');
    const schedule = calculateSchedules(logical.sequences, visual.timelines, logical.edges, logical.nodes);
    expect(schedule.authorize.start).toBeGreaterThanOrEqual(schedule.reserve.end);
    expect(schedule.declined.start).toBeGreaterThanOrEqual(schedule.authorize.end);
    expect(schedule.release.start).toBeGreaterThanOrEqual(schedule.declined.end);
    expect(schedule.failed.start).toBeGreaterThanOrEqual(schedule.release.end);
  });
  it('starts both BFF calls together and returns the outer response after the slower service', () => {
    const { logicalData: logical, visualData: visual } = scene('bff');
    const schedule = calculateSchedules(logical.sequences, visual.timelines, logical.edges, logical.nodes);
    expect(schedule['profile-call'].start).toBe(schedule['catalog-call'].start);
    expect(schedule['catalog-call'].end).toBeGreaterThan(schedule['profile-call'].end);
    expect(schedule.request.end).toBeGreaterThan(schedule['catalog-call'].end);
  });
  it('downloads the edited model as an independent importable project', async () => {
    const original = scene('bff');
    const edited = structuredClone(original);
    edited.logicalData.nodes[0].name = 'My mobile client';
    const blob = await projectBlob(edited, 'My BFF');
    const archive = await JSZip.loadAsync(await blob.arrayBuffer());
    const saved = JSON.parse(await archive.file('diagram.json').async('string'));
    expect(saved.logicalData.nodes[0].name).toBe('My mobile client');
    expect(original.logicalData.nodes[0].name).toBe('Mobile app');
    expect(saved.visualData).toEqual(original.visualData);
  });
  it('supports direct links and falls back safely for unknown examples', () => {
    expect(exampleFromSearch('?example=saga&lang=tr').id).toBe('saga');
    expect(exampleFromSearch('?example=missing').id).toBe('checkout');
  });
});

describe('showcase narration follows real playback', () => {
  it('highlights both parallel calls without highlighting the waiting outer request', async () => {
    const { narrativeIntervals, narrativeState } = await import('./narrative');
    const data = scene('bff');
    const example = examples.find(item => item.id === 'bff');
    const intervals = narrativeIntervals(data.logicalData, data.visualData, example.beats);
    const time = intervals[1][0].start + 100;
    const rows = narrativeState(intervals, time);
    expect(rows.map(row => row.active)).toEqual([false, true, true, false]);
    expect(rows[0].complete).toBe(true);
    const returning = narrativeState(intervals, intervals[3][0].start + 100);
    expect(returning.map(row => row.active)).toEqual([false, false, false, true]);
    expect(returning[1].complete && returning[2].complete).toBe(true);
  });
  it('advances to compensation after payment rejection and resets on replay', async () => {
    const { narrativeIntervals, narrativeState } = await import('./narrative');
    const data = scene('saga');
    const example = examples.find(item => item.id === 'saga');
    const intervals = narrativeIntervals(data.logicalData, data.visualData, example.beats);
    expect(narrativeState(intervals, intervals[3][0].start + 200).map(row => row.active)).toEqual([false,false,false,true]);
    const replay = narrativeState(intervals, 0);
    expect(replay.map(row => row.active)).toEqual([true,false,false,false]);
    expect(replay.every(row => !row.complete)).toBe(true);
  });
  it.each(examples.map(example => example.id))('%s has a valid timing interval for every narrative row', async id => {
    const { narrativeIntervals } = await import('./narrative');
    const example = examples.find(item => item.id === id);
    const data = scene(id);
    expect(example.beats.length).toBe(example.en.steps.length);
    expect(example.beats.length).toBe(example.tr.steps.length);
    for (const ranges of narrativeIntervals(data.logicalData, data.visualData, example.beats)) {
      expect(ranges.length).toBeGreaterThan(0);
      for (const range of ranges) expect(range.end).toBeGreaterThan(range.start);
    }
  });
});

describe('new architecture walkthroughs', () => {
  it('loads and fills the cache before the second request, with no DB call in the hit path', () => {
    const data = scene('cache');
    const schedule = calculateSchedules(data.logicalData.sequences, data.visualData.timelines, data.logicalData.edges, data.logicalData.nodes);
    expect(schedule['database-read'].start).toBeGreaterThanOrEqual(schedule['cache-miss'].end);
    expect(schedule['cache-fill'].start).toBeGreaterThanOrEqual(schedule['database-read'].end);
    expect(schedule['hit-request'].start).toBeGreaterThanOrEqual(schedule['miss-request'].end);
    expect(schedule['cache-hit'].start).toBeGreaterThan(schedule['hit-request'].start);
    expect(schedule['database-read'].end).toBeLessThan(schedule['hit-request'].start);
  });
  it('waits between retries and routes to the DLQ only after the third rejection', () => {
    const data = scene('retry');
    const schedule = calculateSchedules(data.logicalData.sequences, data.visualData.timelines, data.logicalData.edges, data.logicalData.nodes);
    expect(schedule['attempt-1'].start).toBeGreaterThanOrEqual(schedule.publish.end);
    expect(schedule['attempt-2'].start - schedule['reject-1'].end).toBe(1400);
    expect(schedule['attempt-3'].start - schedule['reject-2'].end).toBe(2000);
    expect(schedule['dead-letter'].start).toBeGreaterThanOrEqual(schedule['reject-3'].end);
  });
  it('acknowledges the local commit before the outbox relay publishes, then consumes asynchronously', () => {
    const data = scene('outbox');
    const schedule = calculateSchedules(data.logicalData.sequences, data.visualData.timelines, data.logicalData.edges, data.logicalData.nodes);
    expect(schedule.accepted.start).toBeGreaterThanOrEqual(schedule.commit.end);
    expect(schedule['relay-read'].start).toBeGreaterThan(schedule.accepted.end);
    expect(schedule['event-publish'].start).toBeGreaterThanOrEqual(schedule['relay-read'].end);
    expect(schedule['mark-published'].start).toBeGreaterThanOrEqual(schedule['event-publish'].end);
    expect(schedule.consume.start).toBeGreaterThanOrEqual(schedule['event-publish'].end);
    expect(schedule.consume.start).toBeLessThan(schedule['mark-published'].end);
  });
  it('retains the synthetic OTLP source timings and overlapping spans through the real importer', async () => {
    const { tempoAdapter } = await import('../../adapters/tempoAdapter');
    const source = readFileSync('public/showcase/trace-source.json', 'utf8');
    const imported = await tempoAdapter.parse(source, { timing: 'measured', detail: 'infrastructure', display: 'card' });
    const original = Object.values(imported.visualData.timelines).map(t => [t.measured.start,t.measured.duration]).sort();
    const data = scene('trace');
    expect(Object.values(data.visualData.timelines).map(t => [t.measured.start,t.measured.duration]).sort()).toEqual(original);
    const schedule = calculateSchedules(data.logicalData.sequences, data.visualData.timelines, data.logicalData.edges, data.logicalData.nodes);
    expect(schedule['trace-inventory']).toEqual({ start: 1000, end: 3800 });
    expect(schedule['trace-payment']).toEqual({ start: 1000, end: 7000 });
    expect(schedule['trace-db']).toEqual({ start: 1400, end: 3000 });
  });
});
