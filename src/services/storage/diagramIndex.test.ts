import { afterEach, expect, it, vi } from 'vitest';
import { StorageService } from '../storage';
import { appendDiagram } from './diagramIndex';
import { useAppStore } from '../../store/useAppStore';
afterEach(() => vi.restoreAllMocks());

it.each([
  'timeout',
  'denied',
  'File not found',
  '{',
  '{"diagrams":null}',
  '{"diagrams":[{"id":"../other","name":"Wrong"}]}',
])('does not write on index failure %s', async (failure) => {
  const read = vi.spyOn(StorageService, 'read_text_file');
  if (failure.startsWith('{')) read.mockResolvedValue(failure);
  else read.mockRejectedValue(new Error(failure));
  const save = vi.spyOn(StorageService, 'save_diagram').mockResolvedValue();
  const write = vi.spyOn(StorageService, 'save_text_file').mockResolvedValue();
  await expect(useAppStore.getState().importPreviewToWorkspace('mock', 'New')).rejects.toThrow();
  expect(save).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});
it('keeps existing metadata and suffixes only the incoming name', async () => {
  const before = { version: 3, diagrams: [{ id: 'default', name: 'Intro', updatedAt: '2026' }] };
  vi.spyOn(StorageService, 'read_text_file').mockResolvedValue(JSON.stringify(before));
  vi.spyOn(StorageService, 'save_diagram').mockResolvedValue();
  const write = vi.spyOn(StorageService, 'save_text_file').mockResolvedValue();
  const id = await appendDiagram('mock', 'Intro', '{}', '{}');
  expect(JSON.parse(write.mock.calls[0][1])).toMatchObject({
    version: 3,
    diagrams: [before.diagrams[0], { name: 'Intro (copy 1)', id }],
  });
});
it('never replaces a concurrently modified index', async () => {
  vi.spyOn(StorageService, 'read_text_file')
    .mockResolvedValueOnce('{"diagrams":[]}')
    .mockResolvedValueOnce('{"diagrams":[],"revision":1}');
  vi.spyOn(StorageService, 'save_diagram').mockResolvedValue();
  const write = vi.spyOn(StorageService, 'save_text_file').mockResolvedValue();
  await expect(appendDiagram('mock', 'Intro', '{}', '{}')).rejects.toThrow(/changed/);
  expect(write).not.toHaveBeenCalled();
});

it('repairs a missing index only on opening a verified legacy diagram', async () => {
  const { openIndex } = await import('./diagramIndex');
  vi.spyOn(StorageService, 'read_text_file').mockRejectedValue(new Error('File not found'));
  const load = vi.spyOn(StorageService, 'load_diagram').mockResolvedValue('{}');
  const write = vi.spyOn(StorageService, 'save_text_file').mockResolvedValue();
  await expect(openIndex('old', 'Title')).rejects.toThrow();
  expect(write).not.toHaveBeenCalled();
  load.mockResolvedValue(JSON.stringify({ logical: { nodes: [], edges: [] } }));
  expect(await openIndex('old', 'Title')).toMatchObject([{ id: 'default', name: 'Title' }]);
  expect(write).toHaveBeenCalledTimes(1);
});
