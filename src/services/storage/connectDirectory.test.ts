import { afterEach, expect, it, vi } from 'vitest';
import { StorageService } from '../storage';
import { FileSystemAccessDriver } from './drivers/FileSystemAccessDriver';
import { IDBHandleService } from './idbHandle';

function setupFolder() {
  const requestPermission = vi.fn(async () => 'granted');
  const handle = { name: 'Empty', requestPermission } as unknown as FileSystemDirectoryHandle;
  const picker = vi.fn(async () => handle);
  vi.stubGlobal('window', { showDirectoryPicker: picker });
  vi.stubGlobal('localStorage', { setItem: vi.fn() });
  const save = vi.spyOn(IDBHandleService, 'saveDirectoryHandle').mockResolvedValue('new');
  return { handle, picker, requestPermission, save };
}

afterEach(async () => {
  await StorageService.setStorageMode('localstorage');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('separates choosing an empty directory from the explicit read/write grant', async () => {
  const { picker, handle, requestPermission, save } = setupFolder();
  const chosen = await FileSystemAccessDriver.selectDirectory();
  expect(chosen).toBe(handle);
  expect(picker).toHaveBeenCalledWith({ mode: 'read' });
  expect(requestPermission).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  const connecting = StorageService.connectDirectory(chosen!);
  // The permission call must start on the click stack, before any other await.
  expect(requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
  await connecting;
  expect(save).toHaveBeenCalledTimes(1);
  expect(StorageService.getLocalFolder()?.getRootHandle()).toBe(handle);
});

it('preserves the previous folder on denial and uses a session grant if IndexedDB fails', async () => {
  const { handle, requestPermission, save } = setupFolder();
  await StorageService.connectDirectory(handle);
  const previous = StorageService.getLocalFolder();
  const next = { name: 'Another', requestPermission } as unknown as FileSystemDirectoryHandle;
  requestPermission.mockResolvedValueOnce('denied');
  await expect(StorageService.connectDirectory(next)).rejects.toMatchObject({ code: 'permission' });
  expect(save).toHaveBeenCalledTimes(1);
  expect(StorageService.getLocalFolder()).toBe(previous);
  save.mockRejectedValueOnce(new DOMException('Failed to write blobs', 'DataError'));
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  await StorageService.connectDirectory(next);
  expect(StorageService.getLocalFolder()?.sessionOnly).toBe(true);
  expect(StorageService.getLocalFolder()?.getRootHandle()).toBe(next);
  expect(localStorage.setItem).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalled();
});

it('keeps cancellation distinct from a browser restriction on the picker', async () => {
  const { picker, save } = setupFolder();
  picker.mockRejectedValueOnce(new DOMException('', 'AbortError'));
  expect(await FileSystemAccessDriver.selectDirectory()).toBeNull();
  picker.mockRejectedValueOnce(new DOMException('', 'SecurityError'));
  await expect(FileSystemAccessDriver.selectDirectory()).rejects.toMatchObject({ name: 'SecurityError' });
  expect(save).not.toHaveBeenCalled();
});
