import { afterEach, beforeEach, expect, it } from 'vitest';
import { useAppStore } from '../../store/useAppStore';
import { createStarterDiagram } from '../onboarding/starterDiagram';
import { cardSize, dropSize } from './nodeAppearance';

const get = useAppStore.getState;
const initial = get();
const client = 'starter-client';
const api = 'starter-api';
const legacy = { id: client, x: 20, y: 50, width: 296, height: 78, theme: 'white',
  customStyles: { productIcon: 'react', borderOnly: false }, handles: [] };
beforeEach(() => {
  const doc = createStarterDiagram('en');
  delete doc.visualData.canvas.defaultDisplayMode;
  doc.visualData.layoutNodes[client] = legacy;
  doc.logicalData.nodes.push({ id: 'group', type: 'section', name: 'Group' });
  doc.visualData.layoutNodes.group = { id: 'group', x: 0, y: 0 };
  useAppStore.setState(doc);
});
afterEach(() => { useAppStore.setState(initial, true); });

it('keeps custom dimensions through preview and return to the original layout', () => {
  for (const mode of ['card', 'icon-only', 'default'] as const) {
    get().updateNodeDetails(client, 'Client', 'client', 'white', undefined, mode, 0, legacy.customStyles, {}, legacy);
  }
  expect(get().visualData.layoutNodes[client]).toMatchObject(legacy);
});

it('changes a mixed selection in one undo step, retaining centres and skipping sections', () => {
  const before = get().visualData;
  get().applyNodeAppearance([client, api, 'group'], 'icon-only');
  const after = get().visualData;
  expect(after.layoutNodes[client]).toMatchObject({ x: 108, y: 41, width: 120, height: 96, displayMode: 'icon-only' });
  expect(after.layoutNodes[api].displayMode).toBe('icon-only');
  expect(after.layoutNodes.group).toBe(before.layoutNodes.group);
  get().undo();
  expect(get().visualData).toEqual(before);
  get().redo();
  expect(get().visualData).toEqual(after);
});

it('copies appearance without replacing product, ports, identity, links or timing', () => {
  const { logicalData, visualData } = get();
  get().copyNodeStyle(api);
  get().applyNodeAppearance([client], get().styleClipboard!);
  const next = get().visualData;
  expect(next.layoutNodes[client]).toMatchObject({ ...cardSize, theme: 'emerald', displayMode: 'card',
    customStyles: { productIcon: 'react' }, handles: [] });
  expect(next.layoutEdges).toBe(visualData.layoutEdges);
  expect(next.timelines).toBe(visualData.timelines);
  expect(get().logicalData).toBe(logicalData);
});

it('applies a document default only to future components with no explicit mode', () => {
  const before = get().visualData.layoutNodes;
  get().setDefaultDisplayMode('card');
  expect(get().visualData.layoutNodes).toBe(before);
  expect(JSON.parse(JSON.stringify(get().visualData)).canvas.defaultDisplayMode).toBe('card');
  get().addNode({ id: 'a', type: 'client', name: 'A' }, { id: 'a', x: 0, y: 0 });
  get().addNode({ id: 'b', type: 'server', name: 'B' }, { id: 'b', x: 0, y: 0, displayMode: 'default' });
  expect(get().visualData.layoutNodes.a).toMatchObject({ ...cardSize, displayMode: 'card' });
  expect(get().visualData.layoutNodes.b.displayMode).toBe('default');
  expect(dropSize('section', 'card')).toEqual(dropSize('section'));
  expect(dropSize('client')).toEqual({ width: 224, height: 52 });
});

it('blocks appearance edits in read-only diagrams', () => {
  useAppStore.setState({ isReadOnly: true });
  const before = get().visualData;
  get().setDefaultDisplayMode('card');
  get().applyNodeAppearance([client], 'card');
  expect(get().visualData).toBe(before);
});
