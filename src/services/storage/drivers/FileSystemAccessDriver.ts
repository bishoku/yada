import { IStorageDriver, StorageMode } from '../types';
import { folderCall, FolderError } from '../folderAccess';
import { IDBHandleService } from '../idbHandle';

const PREFERENCES_FILE = 'preferences.json';
const GLOBAL_COMPONENTS_DIR = 'components';

const generateId = () => Math.random().toString(36).substring(2, 9);

export class FileSystemAccessDriver implements IStorageDriver {
  public directoryId?: string;
  public sessionOnly = false;
  private grantedUntil = 0;
  private rootHandle: FileSystemDirectoryHandle | null = null;

  constructor(handle?: FileSystemDirectoryHandle) {
    if (handle) {
      this.rootHandle = handle;
    }
  }

  getMode(): StorageMode {
    return 'fs-access';
  }

  public setRootHandle(handle: FileSystemDirectoryHandle) {
    this.rootHandle = handle;
    this.grantedUntil = 0;
  }

  public getRootHandle(): FileSystemDirectoryHandle | null {
    return this.rootHandle;
  }

  public static isSupported(): boolean {
    return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
  }

  public static async selectDirectory(): Promise<FileSystemDirectoryHandle | null> {
    if (!FileSystemAccessDriver.isSupported()) {
      throw new Error('File System Access API is not supported in this browser');
    }
    try {
      const handle = await folderCall<FileSystemDirectoryHandle>((window as any).showDirectoryPicker({
        mode: 'read'
      }), 90_000, 'directory picker');
      return handle;
    } catch (err: any) {
      if (err.name === 'AbortError') return null; // User cancelled
      throw err;
    }
  }

  private async restoreHandle() {
    const [saved] = await folderCall(IDBHandleService.listDirectories(), 10_000, 'restore handle');
    if (saved && !this.rootHandle) {
      this.rootHandle = saved.handle;
      this.directoryId = saved.id;
    }
  }

  public async checkPermission(): Promise<'granted' | 'prompt' | 'denied' | 'no-handle'> {
    if (!this.rootHandle) {
      await this.restoreHandle();
    }
    if (!this.rootHandle) return 'no-handle';

    // Avoid repeating a stalled permission query immediately after the user
    // granted access. The browser checks actual access on every file operation.
    if (Date.now() < this.grantedUntil) return 'granted';
    if ('queryPermission' in this.rootHandle) {
      return folderCall<PermissionState>((this.rootHandle as any).queryPermission({ mode: 'readwrite' }), 10_000, 'queryPermission');
    }
    return 'granted';
  }

  public async requestPermission(): Promise<boolean> {
    if (!this.rootHandle) {
      await this.restoreHandle();
    }
    if (!this.rootHandle) return false;

    if ('requestPermission' in this.rootHandle) {
      const state = await folderCall((this.rootHandle as any).requestPermission({ mode: 'readwrite' }), 30_000, 'requestPermission');
      this.grantedUntil = state === 'granted' ? Date.now() + 15_000 : 0;
      return state === 'granted';
    }
    return true;
  }

  private async ensureRootHandle(): Promise<FileSystemDirectoryHandle> {
    // Startup reads must never trigger a permission dialog without a user gesture.
    if (await this.checkPermission() !== 'granted' || !this.rootHandle) {
      throw new FolderError('permission');
    }
    return this.rootHandle;
  }

  private sanitizePath(inputPath: string): string {
    if (!inputPath) return '';
    // Strip leading slashes
    const cleaned = inputPath.replace(/^[\/\\]+/, '');
    // If absolute path containing .yada, strip up to .yada/
    return cleaned.replace(/^(?:.*\/)?\.yada\//, '');
  }

  // --- Helper Methods for File Operations ---
  private async getDirectoryHandleForPath(root: FileSystemDirectoryHandle, dirPath: string, create = false): Promise<FileSystemDirectoryHandle> {
    const cleaned = this.sanitizePath(dirPath);
    if (!cleaned) return root;
    const parts = cleaned.split(/[\/\\]+/).filter(Boolean);
    let current = root;
    for (const part of parts) {
      current = await folderCall(current.getDirectoryHandle(part, { create }));
    }
    return current;
  }

  private async getFileHandle(root: FileSystemDirectoryHandle, filePath: string, create = false): Promise<FileSystemFileHandle> {
    const cleaned = this.sanitizePath(filePath);
    const parts = cleaned.split(/[\/\\]+/).filter(Boolean);
    const fileName = parts.pop()!;
    const parentDir = parts.length > 0 ? await this.getDirectoryHandleForPath(root, parts.join('/'), create) : root;
    return folderCall(parentDir.getFileHandle(fileName, { create }));
  }

  private async readTextFileByPath(filePath: string): Promise<string> {
    const root = await this.ensureRootHandle();
    const fileHandle = await this.getFileHandle(root, filePath, false);
    const file = await folderCall(fileHandle.getFile());
    return folderCall(file.text());
  }

  private async writeTextFileByPath(filePath: string, content: string): Promise<void> {
    const root = await this.ensureRootHandle();
    const fileHandle = await this.getFileHandle(root, filePath, true);
    const opening = fileHandle.createWritable();
    try {
      const writable = await folderCall(opening);
      await folderCall(writable.write(content));
      await folderCall(writable.close());
    } catch (error) {
      void opening.then(stream => stream.abort()).catch(() => {});
      throw error;
    }
  }

  private async deleteFileByPath(filePath: string): Promise<void> {
    const root = await this.ensureRootHandle();
    const cleaned = this.sanitizePath(filePath);
    const parts = cleaned.split(/[\/\\]+/).filter(Boolean);
    const fileName = parts.pop()!;
    const parentDir = parts.length > 0 ? await this.getDirectoryHandleForPath(root, parts.join('/'), false) : root;
    try {
      await folderCall(parentDir.removeEntry(fileName, { recursive: true }));
    } catch (err: any) {
      if (err.name !== 'NotFoundError') throw err;
    }
  }

  // --- Workspaces ---
  async create_workspace(name: string, description: string): Promise<string> {
    if (!name.trim() || /[\\/]/.test(name) || ['.', '..', '.yada', 'components', 'preferences.json'].includes(name.toLowerCase())) {
      throw new FolderError('invalid');
    }
    const root = await this.ensureRootHandle();
    // getDirectoryHandle(create: true) also opens existing folders. Serialize
    // the probe and creation across YADA tabs, including case-insensitive disks.
    if (typeof navigator !== 'undefined' && navigator.locks) {
      return navigator.locks.request('yada-create-workspace', { ifAvailable: true }, lock => {
        if (!lock) throw new FolderError('busy');
        return this.createNewFolder(root, name, description);
      });
    }
    return this.createNewFolder(root, name, description);
  }

  private async createNewFolder(root: FileSystemDirectoryHandle, name: string, description: string): Promise<string> {
    try {
      await folderCall(root.getDirectoryHandle(name));
      throw new FolderError('exists');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TypeMismatchError') throw new FolderError('exists');
      if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
    }
    const wsPath = name;
    const directory = await folderCall(root.getDirectoryHandle(name, { create: true }));
    await folderCall(directory.getDirectoryHandle('diagrams', { create: true }));

    const now = new Date().toISOString();
    const ws: any = {
      id: generateId(),
      name,
      description,
      createdAt: now,
      lastAccessed: now,
      path: wsPath,
    };

    // Save workspace.json inside workspace directory
    await this.writeTextFileByPath(`${wsPath}/workspace.json`, JSON.stringify(ws, null, 2));

    return JSON.stringify(ws);
  }

  async load_workspace(path: string): Promise<string> {
    const cleanedPath = this.sanitizePath(path);
    const wsFile = `${cleanedPath}/workspace.json`;
    const meta = JSON.parse(await folderCall(this.readTextFileByPath(wsFile)));
    // A moved folder or desktop workspace can contain a stale absolute path.
    return JSON.stringify({ ...meta, path: cleanedPath });
  }

  async save_workspace(metaJson: string): Promise<void> {
    const ws = JSON.parse(metaJson);
    const cleanedPath = this.sanitizePath(ws.path);
    
    ws.lastAccessed = new Date().toISOString();
    delete ws.lastModified;
    await this.writeTextFileByPath(`${cleanedPath}/workspace.json`, JSON.stringify(ws, null, 2));
  }

  async get_recent_workspaces(): Promise<string> {
    const root = await this.ensureRootHandle();
    return folderCall(this.scanWorkspaces(root), 10_000, 'workspace scan');
  }

  private async scanWorkspaces(root: FileSystemDirectoryHandle): Promise<string> {
    const foundWorkspaces: any[] = [];

    // Scan all subdirectories in root for workspace.json
    for await (const entry of (root as any).values()) {
      if (entry.kind !== 'directory') continue;
      try {
        const handle = await entry.getFileHandle('workspace.json');
        const meta = JSON.parse(await (await handle.getFile()).text());
        if (typeof meta?.name === 'string') foundWorkspaces.push({ ...meta, path: entry.name });
      } catch (error) {
        if (error instanceof SyntaxError || (error instanceof DOMException &&
          ['NotFoundError', 'TypeMismatchError'].includes(error.name))) continue;
        throw error;
      }
    }

    foundWorkspaces.sort((a: any, b: any) => new Date(b.lastAccessed || b.createdAt || 0).getTime() - new Date(a.lastAccessed || a.createdAt || 0).getTime());
    return JSON.stringify(foundWorkspaces);
  }

  async delete_workspace(path: string): Promise<void> {
    const cleanedPath = this.sanitizePath(path);
    await this.deleteFileByPath(cleanedPath);
  }

  // --- Diagrams ---
  async save_diagram(path: string, diagramId: string, logicalJson: string, visualJson: string, _diagramFileJson?: string): Promise<void> {
    const cleanedPath = this.sanitizePath(path);
    const logicalVal = JSON.parse(logicalJson);
    const visualVal = JSON.parse(visualJson);

    // Save in exact Tauri format: diagrams/{diagramId}_logical.json and diagrams/{diagramId}_visual.json
    const logicalPath = `${cleanedPath}/diagrams/${diagramId}_logical.json`;
    const visualPath = `${cleanedPath}/diagrams/${diagramId}_visual.json`;

    await this.writeTextFileByPath(logicalPath, JSON.stringify(logicalVal, null, 2));
    await this.writeTextFileByPath(visualPath, JSON.stringify(visualVal, null, 2));
  }

  async load_diagram(path: string, diagramId: string = 'default'): Promise<string> {
    const cleanedPath = this.sanitizePath(path);

    // 1. Try reading Tauri format: diagrams/{diagramId}_logical.json and diagrams/{diagramId}_visual.json
    try {
      const logicalStr = await this.readTextFileByPath(`${cleanedPath}/diagrams/${diagramId}_logical.json`);
      let visualStr = '{"canvas":{"zoom":1,"pan":{"x":0,"y":0}},"layoutNodes":{}}';
      try {
        visualStr = await this.readTextFileByPath(`${cleanedPath}/diagrams/${diagramId}_visual.json`);
      } catch {
        // use default visual
      }

      const payload = {
        schemaVersion: JSON.parse(logicalStr).schemaVersion ?? 1,
        logicalData: JSON.parse(logicalStr),
        visualData: JSON.parse(visualStr),
      };
      return JSON.stringify(payload);
    } catch {
      // fallback to legacy single file
    }

    // 2. Try root logical.json & visual.json (Tauri legacy fallback)
    try {
      const logicalStr = await this.readTextFileByPath(`${cleanedPath}/logical.json`);
      let visualStr = '{"canvas":{"zoom":1,"pan":{"x":0,"y":0}},"layoutNodes":{}}';
      try {
        visualStr = await this.readTextFileByPath(`${cleanedPath}/visual.json`);
      } catch {
        // ignore
      }

      const payload = {
        schemaVersion: JSON.parse(logicalStr).schemaVersion ?? 1,
        logicalData: JSON.parse(logicalStr),
        visualData: JSON.parse(visualStr),
      };
      return JSON.stringify(payload);
    } catch {
      // fallback
    }

    // 3. Try ${diagramId}.json
    return await this.readTextFileByPath(`${cleanedPath}/${diagramId}.json`);
  }

  // --- Preferences ---
  async save_preferences(preferencesJson: string): Promise<void> {
    await this.writeTextFileByPath(PREFERENCES_FILE, preferencesJson);
  }

  async load_preferences(): Promise<string> {
    try {
      return await this.readTextFileByPath(PREFERENCES_FILE);
    } catch {
      return '{}';
    }
  }

  // --- Global Components / Generic Files ---
  async get_global_components_dir(): Promise<string> {
    return GLOBAL_COMPONENTS_DIR;
  }

  async save_text_file(path: string, content: string): Promise<void> {
    const cleanedPath = this.sanitizePath(path);
    await this.writeTextFileByPath(cleanedPath, content);
  }

  async read_text_file(path: string): Promise<string> {
    const cleanedPath = this.sanitizePath(path);
    return await this.readTextFileByPath(cleanedPath);
  }

  async list_json_files_in_dir(dirPath: string): Promise<string[]> {
    const root = await this.ensureRootHandle();
    return folderCall(this.listFiles(root, dirPath), 10_000, 'library scan');
  }

  private async listFiles(root: FileSystemDirectoryHandle, dirPath: string): Promise<string[]> {
    const cleanedPath = this.sanitizePath(dirPath);
    
    try {
      const dirHandle = await this.getDirectoryHandleForPath(root, cleanedPath, false);
      const files: string[] = [];

      for await (const entry of (dirHandle as any).values()) {
        if (entry.kind === 'file' && entry.name.endsWith('.json')) {
          const file = await entry.getFile();
          const content = await file.text();
          files.push(content);
        }
      }
      return files;
    } catch {
      return [];
    }
  }

  async delete_file(path: string): Promise<void> {
    const cleanedPath = this.sanitizePath(path);
    await this.deleteFileByPath(cleanedPath);
  }
}
