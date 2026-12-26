import { afterEach, expect, it, vi } from 'vitest';
import { FileSystemAccessDriver } from './FileSystemAccessDriver';
import { IDBHandleService } from '../idbHandle';

function fixture(overrides: Record<string, unknown> = {}) {
  const root = {
    queryPermission: vi.fn(async () => 'granted'),
    requestPermission: vi.fn(async () => 'granted'),
    getDirectoryHandle: vi.fn(),
    ...overrides,
  };
  return { root, driver: new FileSystemAccessDriver(root as unknown as FileSystemDirectoryHandle) };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('does not prompt during startup or write before explicit permission', async () => {
  const { driver, root } = fixture();
  root.queryPermission.mockResolvedValue('prompt');
  expect(await driver.load_preferences()).toBe('{}');
  await expect(driver.get_recent_workspaces()).rejects.toMatchObject({ code: 'permission' });
  expect(root.requestPermission).not.toHaveBeenCalled();
  root.requestPermission.mockResolvedValue('denied');
  expect(await driver.requestPermission()).toBe(false);
  expect(root.requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
  expect(root.getDirectoryHandle).not.toHaveBeenCalled();
});

it('handles a missing remembered folder without falling back to another store', async () => {
  vi.spyOn(IDBHandleService, 'listDirectories').mockResolvedValue([]);
  const driver = new FileSystemAccessDriver();
  expect(await driver.checkPermission()).toBe('no-handle');
  expect(await driver.requestPermission()).toBe(false);
  await expect(driver.create_workspace('A', '')).rejects.toMatchObject({ code: 'permission' });
});

it('releases a stalled prompt and permits a new attempt', async () => {
  vi.useFakeTimers();
  const { root, driver } = fixture();
  root.requestPermission.mockReturnValueOnce(new Promise(() => {}));
  const result = expect(driver.requestPermission()).rejects.toMatchObject({ code: 'timeout' });
  await vi.advanceTimersByTimeAsync(30_000);
  await result;
  expect(await driver.requestPermission()).toBe(true);
});

it('never creates a folder after a late lookup resolves', async () => {
  vi.useFakeTimers();
  let rejectLookup!: (e: Error) => void;
  const { driver, root } = fixture();
  root.getDirectoryHandle.mockReturnValueOnce(new Promise((_, reject) => { rejectLookup = reject; }));
  const result = expect(driver.create_workspace('A', '')).rejects.toMatchObject({ code: 'timeout' });
  await vi.advanceTimersByTimeAsync(10_000);
  await result;
  rejectLookup(new DOMException('', 'NotFoundError'));
  await vi.runAllTimersAsync();
  expect(root.getDirectoryHandle).toHaveBeenCalledTimes(1);
});

it('protects unlisted folders and refuses to treat access errors as missing paths', async () => {
  const { root, driver } = fixture();
  root.getDirectoryHandle.mockResolvedValueOnce({}).mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
  await expect(driver.create_workspace('Request flow example', '')).rejects.toMatchObject({ code: 'exists' });
  await expect(driver.create_workspace('Request flow example', '')).rejects.toMatchObject({ name: 'NotAllowedError' });
  expect(root.getDirectoryHandle.mock.calls).toEqual([['Request flow example'], ['Request flow example']]);
  await expect(driver.create_workspace('../existing', '')).rejects.toMatchObject({ code: 'invalid' });
});

it('does not start a second creation while another tab holds the lock', async () => {
  const { root, driver } = fixture();
  vi.stubGlobal('navigator', { locks: { request: vi.fn((_key, _opts, cb) => cb(null)) } });
  await expect(driver.create_workspace('A', '')).rejects.toMatchObject({ code: 'busy' });
  expect(root.getDirectoryHandle).not.toHaveBeenCalled();
});

it('uses the current directory for moved workspaces while retaining the display name', async () => {
  const meta = { name: 'Renamed', path: '/old/.yada/Old' };
  const entry = {
    name: 'Current', kind: 'directory',
    getFileHandle: async () => ({ getFile: async () => ({ text: async () => JSON.stringify(meta) }) }),
  };
  const { driver } = fixture({ values: async function* () { yield entry; }, getDirectoryHandle: async () => entry });
  const expected = { name: 'Renamed', path: 'Current' };
  expect(JSON.parse(await driver.get_recent_workspaces())).toEqual([expected]);
  expect(JSON.parse(await driver.load_workspace('Current'))).toEqual(expected);
});

it('can recover from an unresponsive query with an explicit grant and rechecks later', async () => {
  vi.useFakeTimers();
  const { driver, root } = fixture();
  root.queryPermission.mockReturnValueOnce(new Promise(() => {})).mockResolvedValue('denied');
  const result = expect(driver.checkPermission()).rejects.toMatchObject({ code: 'timeout' });
  await vi.advanceTimersByTimeAsync(10_000);
  await result;
  expect(await driver.requestPermission()).toBe(true);
  expect(await driver.checkPermission()).toBe('granted');
  await vi.advanceTimersByTimeAsync(15_000);
  expect(await driver.checkPermission()).toBe('denied');
});
