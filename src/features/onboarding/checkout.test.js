import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { afterEach, expect, it } from 'vitest';
import { buildYadaEmbedUrl, extractPngMetadata } from 'yada-preview';
import { extractShareData } from '../../utils/shareUtils';
import { useAppStore } from '../../store/useAppStore';
import { insertStarterDiagram } from './insertStarterDiagram';

const initial = useAppStore.getState();
afterEach(() => useAppStore.setState(initial, true));

it('previews the same checkout project as the README download on the local deployment', async () => {
  const projectData = extractPngMetadata(new Uint8Array(readFileSync('src/features/onboarding/checkout.png')));
  const archive = await JSZip.loadAsync(readFileSync('assets/checkout/checkout.dproj'));
  const checkout = JSON.parse(await archive.file('diagram.json').async('string'));
  expect(projectData).toEqual(checkout);
  const url = new URL(buildYadaEmbedUrl({ projectData, yadaUrl: 'https://example.org/yada/' }));
  expect(url.pathname).toBe('/yada/');
  expect(url.searchParams.get('embed')).toBe('true');
  expect(await extractShareData(url.hash.slice('#share='.length))).toEqual(checkout);
});

it('opens an independent editable checkout in one undo step and refuses to replace it', () => {
  const data = extractPngMetadata(new Uint8Array(readFileSync('src/features/onboarding/checkout.png')));
  useAppStore.setState({ currentWorkspace: { path: 'virtual://example' }, activeDiagramId: 'default' });
  expect(insertStarterDiagram(data)).toBe(true);
  const state = useAppStore.getState();
  expect(state.logicalData).toEqual(data.logicalData);
  expect(state.logicalData).not.toBe(data.logicalData);
  expect(state.visualData.layoutNodes).toEqual(data.visualData.layoutNodes);
  expect(state.schedules.step7.end).toBe(11000);
  expect(state.isReadOnly).toBe(false);
  expect(state.isPlaying).toBe(false);
  expect(insertStarterDiagram(data)).toBe(false);
  state.undo();
  expect(useAppStore.getState().logicalData.nodes).toHaveLength(0);
});
