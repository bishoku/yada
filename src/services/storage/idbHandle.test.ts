import { expect, it, vi } from 'vitest';
import { IDBHandleService, rememberDirectory, restoreDirectories } from './idbHandle';

function directory(name: string) {
  return { name, isSameEntry: vi.fn(async () => false) } as unknown as FileSystemDirectoryHandle;
}

it('retains the single handle from earlier versions when a new folder is chosen', async () => {
  const original = directory('.yada');
  const next = directory('Work');
  const history = await rememberDirectory(restoreDirectories(undefined, original), next);
  expect(history.map(item => item.handle)).toEqual([next, original]);
  expect(restoreDirectories(history, next)).toEqual(history);
  expect(restoreDirectories(undefined)).toEqual([]);
});

it('keeps different folders with the same name and preserves labels on re-selection', async () => {
  const one = directory('Projects');
  const two = directory('Projects');
  const history = await rememberDirectory([{ id: '1', label: 'Work', handle: one }], two);
  expect(history).toHaveLength(2);
  const selected = directory('Projects');
  vi.mocked(selected.isSameEntry).mockImplementation(async handle => handle === one);
  const updated = await rememberDirectory(history, selected);
  expect(updated).toHaveLength(2);
  expect(updated[0]).toEqual({ id: '1', label: 'Work', handle: selected });
  expect(updated[1].handle).toBe(two);
});

it('reorders remembered locations without probing inactive directories', async () => {
  const one = directory('Projects');
  const two = directory('Projects');
  const history = await rememberDirectory([{ id: '1', label: 'Work', handle: one }], two);
  const updated = await rememberDirectory(history, one, '1');
  expect(updated.map(item => item.handle)).toEqual([one, two]);
  expect(one.isSameEntry).not.toHaveBeenCalled();
});

it('never serializes the legacy handle again when saving, labelling or switching folders', async () => {
  const old = directory('.yada');
  const fresh = directory('Empty');
  const records = new Map<string, unknown>([['root_dir_handle', old]]);
  const store = {
    getAllKeys: () => ({ result: [...records.keys()] }),
    getAll: () => ({ result: [...records.values()] }),
    put(value: unknown, key: string) {
      if (value !== fresh) structuredClone(value); // Fake handles contain non-cloneable functions.
      records.set(key, value);
    },
  };
  const db = {
    close() {},
    transaction() {
      const tx = { objectStore: () => store, oncomplete: () => {} };
      queueMicrotask(() => tx.oncomplete());
      return tx;
    },
  };
  const open = vi.spyOn(IDBHandleService, 'openDB').mockResolvedValue(db as unknown as IDBDatabase);
  try {
    const id = await IDBHandleService.saveDirectoryHandle(fresh);
    expect(await IDBHandleService.getDirectoryHandle()).toBe(fresh);
    await IDBHandleService.labelDirectory(id, 'New project');
    await IDBHandleService.saveDirectoryHandle(old, 'original');
    expect(await IDBHandleService.listDirectories()).toEqual([
      { id: 'original', label: '', handle: old },
      { id, label: 'New project', handle: fresh },
    ]);
    expect(records.get('root_dir_handle')).toBe(old);
  } finally {
    open.mockRestore();
  }
});
