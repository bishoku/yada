import { afterEach, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReactFlowProvider } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { useAppStore } from '../../store/useAppStore';
import type { VisualNode } from '../../types';

const initial = useAppStore.getInitialState();
const original = {...initial};
afterEach(() => { Object.assign(initial, original); });
function renderNode(visual: Partial<VisualNode>) {
  initial.visualData = { ...original.visualData, layoutNodes: { a: { id: 'a', x: 0, y: 0, theme: 'indigo', ...visual } } };
  return renderToStaticMarkup(<ReactFlowProvider><BaseNode id="a" data={{ name: 'Client', type: 'client' }} /></ReactFlowProvider>);
}

// Markup fingerprints recorded before adding the card layout.
it('keeps existing horizontal, vertical, filled and icon layouts unchanged', () => {
  const cases: Partial<VisualNode>[] = [{}, { rotation: 90, width: 52, height: 224 },
    { displayMode: 'default', customStyles: { borderOnly: false, backgroundColor: '#123456' } },
    ...(['none', 'bottom', 'left', 'right', 'top'] as const).map(iconLabelPosition =>
      ({ displayMode: 'icon-only' as const, customStyles: { iconLabelPosition } }))];
  expect(cases.map(visual => {
    let hash = 2166136261;
    for (const char of renderNode(visual).split('yada-node-card').at(-1)!) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    return (hash >>> 0).toString(16);
  })).toMatchInlineSnapshot(`
    [
      "2bf8eb16",
      "409614ec",
      "7d00bcea",
      "67637c2",
      "218c28cc",
      "d2df486a",
      "21693305",
      "c17c34c3",
    ]
  `);
});

it('renders the starter card with a monitor above one client label', () => {
  const html = renderNode({ displayMode: 'card' });
  expect(html).toContain('yada-component-tile');
  expect(html).toMatch(/lucide-monitor.*>Client</);
  expect(html.match(/>Client</g)).toHaveLength(1);
});

it('uses a visible accent on neutral cards converted from a white component', () => {
  expect(renderNode({ displayMode: 'card', theme: 'white' })).toMatch(/stroke="#4f46e5"/);
});
