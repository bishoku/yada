import { folderCall } from './folderAccess';

const DB_NAME = 'yada_fs_db';
const STORE_NAME = 'handles';
const HANDLE_KEY = 'root_dir_handle';
const HISTORY_KEY = 'recent_directories';
const INDEX_KEY = 'directory_index';
const directoryKey = (id: string) => 'directory:' + id;
type DirectoryInfo = Pick<SavedDirectory, 'id' | 'label'>;

function directoryIndex(items: SavedDirectory[]): DirectoryInfo[] {
  return items.map(({ id, label }) => ({ id, label }));
}

export interface SavedDirectory {
  id: string;
  handle: FileSystemDirectoryHandle;
  label: string;
}

export function restoreDirectories(saved: SavedDirectory[] | undefined, legacy?: FileSystemDirectoryHandle): SavedDirectory[] {
  // Version 1 stored a single handle. Keep it usable without a database upgrade.
  return saved ?? (legacy ? [{ id: 'original', handle: legacy, label: '' }] : []);
}

export async function rememberDirectory(history: SavedDirectory[], handle: FileSystemDirectoryHandle, knownId?: string) {
  const matches = await Promise.all(history.map(async item => {
    if (knownId) return item.id === knownId;
    if (item.handle.name !== handle.name) return false;
    // An inaccessible old handle must not prevent selecting a different folder.
    try { return await folderCall(handle.isSameEntry(item.handle), 2000); }
    catch { return false; }
  }));
  const existing = history[matches.indexOf(true)];
  const current = { id: existing?.id ?? crypto.randomUUID(), label: existing?.label ?? '', handle };
  return [current, ...history.filter((_, index) => !matches[index])];
}

async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => () => T): Promise<T> {
  const db = await folderCall(IDBHandleService.openDB());
  const tx = db.transaction(STORE_NAME, mode);
  try {
    return await folderCall(new Promise<T>((resolve, reject) => {
      tx.onabort = () => reject(tx.error ?? new Error('Directory storage aborted'));
      const result = run(tx.objectStore(STORE_NAME));
      tx.oncomplete = () => {
        try { resolve(result()); } catch (error) { reject(error); }
      };
    }));
  } catch (error) {
    try { tx.abort(); } catch { /* already finished */ }
    throw error;
  } finally {
    db.close();
  }
}

export const IDBHandleService = {
  openDB: (): Promise<IDBDatabase> => {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },

  listDirectories(): Promise<SavedDirectory[]> {
    return transaction('readonly', store => {
      const keys = store.getAllKeys();
      const values = store.getAll();
      return () => {
        const records = new Map(keys.result.map((key, i) => [key, values.result[i]]));
        const old = restoreDirectories(records.get(HISTORY_KEY), records.get(HANDLE_KEY));
        const index: DirectoryInfo[] | undefined = records.get(INDEX_KEY);
        if (!index) return old;
        return index.flatMap(item => {
          const handle = records.get(directoryKey(item.id)) ?? old.find(entry => entry.id === item.id)?.handle;
          return handle ? [{ ...item, handle }] : [];
        });
      };
    });
  },

  async saveDirectoryHandle(handle: FileSystemDirectoryHandle, knownId?: string): Promise<string> {
    const history = await rememberDirectory(await this.listDirectories(), handle, knownId);
    await transaction('readwrite', store => {
      // Chrome can fail to serialize an old, inaccessible handle (DataError).
      // Only persist a newly picked handle. Switching and labelling update plain metadata.
      if (!knownId) store.put(handle, directoryKey(history[0].id));
      store.put(directoryIndex(history), INDEX_KEY);
      return () => undefined;
    });
    return history[0].id;
  },

  async labelDirectory(id: string, label: string): Promise<void> {
    const history = await this.listDirectories();
    await transaction('readwrite', store => {
      store.put(directoryIndex(history).map(item => item.id === id ? { ...item, label: label.trim() } : item), INDEX_KEY);
      return () => undefined;
    });
  },

  async getDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
    return (await this.listDirectories())[0]?.handle ?? null;
  },

  clearDirectoryHandle(): Promise<void> {
    return transaction('readwrite', store => {
      store.delete(HANDLE_KEY);
      store.delete(HISTORY_KEY);
      store.delete(INDEX_KEY);
      store.delete(IDBKeyRange.bound('directory:', 'directory:\uffff'));
      return () => undefined;
    });
  },
};
